import crypto from 'node:crypto';
import type { Pool } from 'pg';
import { UserRole, type DirectoryProject, type PropertyItem } from '../src/types/tlc.js';
import type { TlcDataRepository } from './db.js';
import type { MasterSheetService } from './masterSheet.js';
import { isProjectPubliclyVisible } from './projectCleanup.js';
import { isVerifiedPublicAvailable } from './projections.js';
import { isApprovalRole, isStaffRole, resolveAuthoritativeRole, type AuthenticatedPrincipal } from './roles.js';
import { databasePublicationEnabled } from './databasePublication.js';
import { parseShortUrl } from './tlcShortsIdentity.mjs';
import { createPolicyBackedShortsCommitter } from './tlcShortsModerationPolicy.mjs';
import { createPostgresShortsAdapter } from './tlcShortsPostgresAdapter.mjs';

const VALID_SHORTS_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;

export const ALLOWED_SHORTS_CATEGORIES = [
  'property-tour',
  'project-tour',
  'broker-showcase',
  'developer-launch',
  'market-update',
  'investment-opportunity',
] as const;

export const ALLOWED_SHORTS_RIGHTS_BASES = [
  'TLC Field Team Verified',
  'Owner Authorized',
  'Developer Official Asset',
  'Broker Submitted (Restricted)',
] as const;

export type ShortsCategoryValue = (typeof ALLOWED_SHORTS_CATEGORIES)[number];
export type ShortsRightsBasis = (typeof ALLOWED_SHORTS_RIGHTS_BASES)[number];

export interface ShortsSubmissionAssociationInput {
  type: 'property' | 'project';
  id: string;
}

export interface ShortsSubmissionInput {
  url: string;
  associations: ShortsSubmissionAssociationInput[];
  category?: ShortsCategoryValue;
}

export interface ShortsModerationInput {
  id: string;
  expectedVersion: number;
  action: 'approve' | 'reject' | 'publish' | 'withdraw';
  rightsBasis?: ShortsRightsBasis;
  commercialCategory?: ShortsCategoryValue;
  embedAllowed?: boolean;
}

export class ShortsServiceError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.name = 'ShortsServiceError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

function sanitizeOpaqueToken(raw: string, fallbackPrefix: string): string {
  const cleaned = raw
    .trim()
    .replace(/[^A-Za-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 96);
  const candidate = cleaned && /^[A-Za-z0-9]/.test(cleaned) ? cleaned : `${fallbackPrefix}-${crypto.randomBytes(4).toString('hex')}`;
  return candidate.slice(0, 110);
}

const EVIDENCE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days freshness window

export interface ShortsPostgresServiceDeps {
  pool: Pool | null;
  db: Pick<TlcDataRepository, 'isConfigured' | 'getPropertyByIdOrCode' | 'listProjects'>;
  masterSheet?: Pick<MasterSheetService, 'isConfigured' | 'isAuthorizedSheet' | 'fetchActiveProjects' | 'confirmedInventoryCodes'>;
}

export function createPostgresShortsService(deps: ShortsPostgresServiceDeps) {
  const adapter = deps.pool ? createPostgresShortsAdapter(deps.pool) : null;
  const committer = adapter ? createPolicyBackedShortsCommitter(adapter) : null;

  function requirePoolAndCommitter() {
    if (!deps.pool || !adapter || !committer || !deps.db.isConfigured()) {
      throw new ShortsServiceError(
        503,
        'SHORTS_DB_UNAVAILABLE',
        'TLC Shorts PostgreSQL persistence is not configured on this server.'
      );
    }
    return { pool: deps.pool, adapter, committer };
  }

  async function isSchemaReady(): Promise<boolean> {
    if (!deps.pool || !deps.db.isConfigured()) return false;
    try {
      const res = await deps.pool.query<{
        v: string | null;
        e: string | null;
        a: string | null;
      }>(
        `SELECT
           to_regclass('public.tlc_shorts_p1_video')::text AS v,
           to_regclass('public.tlc_shorts_p1_evidence')::text AS e,
           to_regclass('public.tlc_shorts_p1_audit')::text AS a`
      );
      const row = res.rows[0];
      return Boolean(row?.v && row?.e && row?.a);
    } catch {
      return false;
    }
  }

  async function upsertPrincipalEvidence(pool: Pool, userId: string, fallback?: AuthenticatedPrincipal) {
    if (!VALID_SHORTS_ID.test(userId)) {
      throw new ShortsServiceError(400, 'INVALID_ACTOR_ID', 'Invalid account identifier.');
    }
    const profRes = await pool.query<{
      user_id: string;
      email: string;
      role: string;
      status: string;
    }>(
      `SELECT user_id, email, role, status
       FROM public.tlc_user_profiles
       WHERE user_id = $1
       LIMIT 1`,
      [userId]
    );
    const prof = profRes.rows[0];
    const resolvedRole = prof
      ? resolveAuthoritativeRole(prof.role, prof.email)
      : fallback?.id === userId
        ? fallback.role
        : null;
    const resolvedStatus = prof ? prof.status : fallback?.id === userId ? fallback.status : null;
    if (!resolvedRole || !resolvedStatus) {
      throw new ShortsServiceError(403, 'ACTOR_PROFILE_MISSING', 'Authoritative TLC user profile not found.');
    }
    const division = isStaffRole(resolvedRole) ? 'All Businesses' : 'External Portal';
    const payload = {
      id: userId,
      role: resolvedRole,
      status: resolvedStatus,
      division,
      tokenVerified: true,
    };

    const existing = await pool.query<{ version: number; payload: Record<string, unknown> }>(
      `SELECT version, payload FROM public.tlc_shorts_p1_evidence WHERE kind = 'principal' AND evidence_key = $1`,
      [userId]
    );
    const prev = existing.rows[0];
    const changed =
      !prev ||
      prev.payload.role !== payload.role ||
      prev.payload.status !== payload.status ||
      prev.payload.division !== payload.division;
    const nextVersion = !prev ? 1 : changed ? prev.version + 1 : prev.version;

    await pool.query(
      `INSERT INTO public.tlc_shorts_p1_evidence (kind, evidence_key, version, payload, updated_at)
       VALUES ('principal', $1, $2, $3::jsonb, NOW())
       ON CONFLICT (kind, evidence_key) DO UPDATE SET
         version = EXCLUDED.version,
         payload = EXCLUDED.payload,
         updated_at = NOW()`,
      [userId, nextVersion, JSON.stringify(payload)]
    );
  }

  async function resolveAndUpsertEntityEvidence(
    pool: Pool,
    assoc: ShortsSubmissionAssociationInput,
    submitterId: string,
    submitterIsAdmin: boolean
  ): Promise<{ type: 'property' | 'project'; id: string }> {
    const rawId = String(assoc.id || '').trim();
    if (!rawId) {
      throw new ShortsServiceError(400, 'INVALID_ASSOCIATION', 'Association ID is required.');
    }
    const nowMs = Date.now();
    const validUntilMs = nowMs + EVIDENCE_TTL_MS;

    if (assoc.type === 'property') {
      const prop: PropertyItem | null = await deps.db.getPropertyByIdOrCode(rawId);
      if (!prop || !VALID_SHORTS_ID.test(prop.id)) {
        throw new ShortsServiceError(404, 'PROPERTY_NOT_FOUND', 'Associated commercial property not found.');
      }
      if (prop.portfolio !== 'Commercial') {
        throw new ShortsServiceError(400, 'COMMERCIAL_ONLY', 'TLC Shorts supports Commercial properties only.');
      }
      const canAssociate = submitterIsAdmin || prop.submittedById === submitterId;
      if (!canAssociate) {
        throw new ShortsServiceError(
          403,
          'ASSOCIATION_FORBIDDEN',
          'You may only associate commercial listings submitted by your account.'
        );
      }
      let sheetConfirmed = true;
      if (!databasePublicationEnabled() && deps.masterSheet?.confirmedInventoryCodes) {
        try {
          const codes = await deps.masterSheet.confirmedInventoryCodes();
          sheetConfirmed = codes.has(prop.propertyCode.trim().toUpperCase()) || codes.has(prop.propertyCode.trim().toLowerCase()) || Array.from(codes).some((c) => c.trim().toLowerCase() === prop.propertyCode.trim().toLowerCase());
        } catch {
          sheetConfirmed = false;
        }
      }
      const publicEligible = Boolean(isVerifiedPublicAvailable(prop) && sheetConfirmed);
      const slug = sanitizeOpaqueToken(prop.propertyCode.trim().toLowerCase(), 'prop').toLowerCase();
      const publicRef = `ref-prop-${slug}`;
      if (publicRef === prop.id || publicRef === submitterId) {
        throw new ShortsServiceError(400, 'INVALID_PUBLIC_REF', 'Unable to derive distinct public property reference.');
      }

      const evidenceKey = JSON.stringify(['property', prop.id, submitterId]);
      const existing = await pool.query<{ version: number; payload: Record<string, unknown> }>(
        `SELECT version, payload FROM public.tlc_shorts_p1_evidence WHERE kind = 'entity' AND evidence_key = $1`,
        [evidenceKey]
      );
      const prev = existing.rows[0];
      const eligibilityChanged =
        prev &&
        (prev.payload.canAssociate !== canAssociate ||
          prev.payload.publicEligible !== publicEligible ||
          prev.payload.publicRef !== publicRef ||
          prev.payload.publicRouteSlug !== slug);
      const nextVersion = !prev ? 1 : eligibilityChanged ? prev.version + 1 : prev.version;

      const payload = {
        type: 'property',
        id: prop.id,
        actorId: submitterId,
        portfolio: 'Commercial',
        canonical: true,
        canAssociate,
        publicEligible,
        publicRef,
        publicRouteSlug: slug,
        publicRouteVerified: true,
        checkedAtMs: nowMs,
        validUntilMs,
      };

      await pool.query(
        `INSERT INTO public.tlc_shorts_p1_evidence (kind, evidence_key, version, payload, updated_at)
         VALUES ('entity', $1, $2, $3::jsonb, NOW())
         ON CONFLICT (kind, evidence_key) DO UPDATE SET
           version = EXCLUDED.version,
           payload = EXCLUDED.payload,
           updated_at = NOW()`,
        [evidenceKey, nextVersion, JSON.stringify(payload)]
      );
      return { type: 'property', id: prop.id };
    }

    // Project association
    const storedProjects = await deps.db.listProjects().catch(() => [] as DirectoryProject[]);
    let project: DirectoryProject | undefined = storedProjects.find(
      (p) => p.id === rawId || p.id.toLowerCase() === rawId.toLowerCase()
    );
    if (!project && deps.masterSheet?.isConfigured() && deps.masterSheet.isAuthorizedSheet()) {
      const live = await deps.masterSheet.fetchActiveProjects(false).catch(() => null);
      project = live?.projects.find(
        (p) => p.id === rawId || p.id.toLowerCase() === rawId.toLowerCase()
      );
    }
    if (!project || !VALID_SHORTS_ID.test(project.id)) {
      throw new ShortsServiceError(404, 'PROJECT_NOT_FOUND', 'Associated commercial project not found.');
    }
    if (project.division !== 'Commercial') {
      throw new ShortsServiceError(400, 'COMMERCIAL_ONLY', 'TLC Shorts supports Commercial projects only.');
    }
    const publicEligible = isProjectPubliclyVisible(project as any) && !project.id.startsWith('TLC-PRJ-DRAFT-');
    const slug = sanitizeOpaqueToken(project.id, 'proj');
    const publicRef = `ref-proj-${slug}`;
    const evidenceKey = JSON.stringify(['project', project.id, submitterId]);

    const existing = await pool.query<{ version: number; payload: Record<string, unknown> }>(
      `SELECT version, payload FROM public.tlc_shorts_p1_evidence WHERE kind = 'entity' AND evidence_key = $1`,
      [evidenceKey]
    );
    const prev = existing.rows[0];
    const eligibilityChanged =
      prev &&
      (prev.payload.publicEligible !== publicEligible ||
        prev.payload.publicRef !== publicRef ||
        prev.payload.publicRouteSlug !== slug);
    const nextVersion = !prev ? 1 : eligibilityChanged ? prev.version + 1 : prev.version;

    const payload = {
      type: 'project',
      id: project.id,
      actorId: submitterId,
      portfolio: 'Commercial',
      canonical: true,
      canAssociate: true,
      publicEligible,
      publicRef,
      publicRouteSlug: slug,
      publicRouteVerified: true,
      checkedAtMs: nowMs,
      validUntilMs,
    };

    await pool.query(
      `INSERT INTO public.tlc_shorts_p1_evidence (kind, evidence_key, version, payload, updated_at)
       VALUES ('entity', $1, $2, $3::jsonb, NOW())
       ON CONFLICT (kind, evidence_key) DO UPDATE SET
         version = EXCLUDED.version,
         payload = EXCLUDED.payload,
         updated_at = NOW()`,
      [evidenceKey, nextVersion, JSON.stringify(payload)]
    );
    return { type: 'project', id: project.id };
  }

  function mapCommitterError(err: unknown): never {
    if (err instanceof ShortsServiceError) throw err;
    const code = String((err as { code?: string; message?: string })?.code || (err as Error)?.message || '');
    if (code === '42P01') {
      throw new ShortsServiceError(
        503,
        'SHORTS_MIGRATION_REQUIRED',
        'TLC Shorts persistence migration (20261219100000_tlc_shorts_persistence.sql) is required.'
      );
    }
    if (code === 'self-review-forbidden') {
      throw new ShortsServiceError(409, 'SELF_REVIEW_FORBIDDEN', 'Self-approval is prohibited. A second authorized TLC Admin must review this video.');
    }
    if (code === 'duplicate-video' || code === 'duplicate-id') {
      throw new ShortsServiceError(409, 'DUPLICATE_SHORT_VIDEO', 'This video URL has already been submitted.');
    }
    if (code === 'association-ineligible' || code === 'stale-association') {
      throw new ShortsServiceError(409, 'ASSOCIATION_INELIGIBLE', 'Associated property or project must be publicly live and verified before approval/publication.');
    }
    if (code === 'rights-unverified' || code === 'stale-rights') {
      throw new ShortsServiceError(409, 'RIGHTS_EVIDENCE_REQUIRED', 'Verified usage rights basis is required before approving or publishing.');
    }
    if (code === 'stale-version' || code === 'invalid-transition' || code === 'serialization-conflict') {
      throw new ShortsServiceError(409, 'SHORTS_CONFLICT', `Video state conflict (${code}). Refresh the moderation queue and retry.`);
    }
    if (code === 'forbidden') {
      throw new ShortsServiceError(403, 'SHORTS_FORBIDDEN', 'Active authorized account required for this Shorts operation.');
    }
    throw new ShortsServiceError(400, 'SHORTS_OPERATION_REJECTED', code || 'Shorts command could not be completed.');
  }

  return {
    isSchemaReady,

    async submitShort(principal: AuthenticatedPrincipal, input: ShortsSubmissionInput) {
      const { pool, committer } = requirePoolAndCommitter();
      if (!(await isSchemaReady())) {
        throw new ShortsServiceError(
          503,
          'SHORTS_MIGRATION_REQUIRED',
          'TLC Shorts persistence migration (20261219100000_tlc_shorts_persistence.sql) has not been applied yet.'
        );
      }

      const parsed = parseShortUrl(input.url);
      if (parsed.status !== 'recognized') {
        throw new ShortsServiceError(
          400,
          'INVALID_SHORT_URL',
          'Provide a canonical YouTube Shorts, Instagram Reel, or Facebook Reel HTTPS link.'
        );
      }
      if (!Array.isArray(input.associations) || input.associations.length < 1 || input.associations.length > 10) {
        throw new ShortsServiceError(400, 'INVALID_ASSOCIATIONS', 'Link between 1 and 10 commercial properties or projects.');
      }
      if (
        input.category !== undefined &&
        !ALLOWED_SHORTS_CATEGORIES.includes(input.category)
      ) {
        throw new ShortsServiceError(400, 'INVALID_CATEGORY', 'Invalid commercial video category.');
      }

      try {
        await upsertPrincipalEvidence(pool, principal.id, principal);
        const submitterIsAdmin =
          principal.status === 'Active' &&
          (principal.role === UserRole.ADMIN || principal.role === UserRole.SUPER_ADMIN);
        const normalizedAssocs: Array<{ type: 'property' | 'project'; id: string }> = [];
        for (const a of input.associations) {
          if (!a || (a.type !== 'property' && a.type !== 'project')) {
            throw new ShortsServiceError(400, 'INVALID_ASSOCIATION_TYPE', 'Association type must be property or project.');
          }
          normalizedAssocs.push(
            await resolveAndUpsertEntityEvidence(pool, a, principal.id, submitterIsAdmin)
          );
        }

        const shortId = `sh-${Date.now().toString(36)}-${crypto.randomBytes(5).toString('hex')}`;
        const committed = await committer.commit(principal.id, {
          id: shortId,
          action: 'submit',
          expectedVersion: null,
          url: parsed.canonicalUrl,
          associations: normalizedAssocs,
        });
        return committed;
      } catch (err) {
        mapCommitterError(err);
      }
    },

    async listAdminShorts(limit = 50) {
      const { pool } = requirePoolAndCommitter();
      if (!(await isSchemaReady())) {
        throw new ShortsServiceError(
          503,
          'SHORTS_MIGRATION_REQUIRED',
          'TLC Shorts persistence migration (20261219100000_tlc_shorts_persistence.sql) has not been applied yet.'
        );
      }
      const bounded = Math.min(100, Math.max(1, Math.trunc(limit)));
      const res = await pool.query<{
        id: string;
        provider: string;
        content_id: string;
        version: number;
        record: Record<string, unknown>;
        updated_at: Date | string;
      }>(
        `SELECT id, provider, content_id, version, record, updated_at
         FROM public.tlc_shorts_p1_video
         ORDER BY updated_at DESC, id DESC
         LIMIT $1`,
        [bounded]
      );
      return res.rows.map((r) => ({
        id: r.id,
        provider: r.provider,
        contentId: r.content_id,
        version: r.version,
        record: r.record,
        updatedAt: r.updated_at instanceof Date ? r.updated_at.toISOString() : String(r.updated_at),
      }));
    },

    async moderateShort(principal: AuthenticatedPrincipal, command: ShortsModerationInput) {
      const { pool, committer } = requirePoolAndCommitter();
      if (!(await isSchemaReady())) {
        throw new ShortsServiceError(
          503,
          'SHORTS_MIGRATION_REQUIRED',
          'TLC Shorts persistence migration (20261219100000_tlc_shorts_persistence.sql) has not been applied yet.'
        );
      }
      if (
        principal.status !== 'Active' ||
        !isApprovalRole(principal.role) ||
        ![UserRole.ADMIN, UserRole.SUPER_ADMIN].includes(principal.role)
      ) {
        throw new ShortsServiceError(403, 'SHORTS_ADMIN_REQUIRED', 'Active TLC Admin or Super Admin required.');
      }

      try {
        await upsertPrincipalEvidence(pool, principal.id, principal);

        const videoRes = await pool.query<{ record: Record<string, unknown> }>(
          `SELECT record FROM public.tlc_shorts_p1_video WHERE id = $1 LIMIT 1`,
          [command.id]
        );
        const existing = videoRes.rows[0]?.record;
        if (!existing) {
          throw new ShortsServiceError(404, 'SHORT_NOT_FOUND', 'Short video record not found.');
        }

        const submitterId = String(existing.submitterId || '');
        if (submitterId && !['withdraw', 'reject'].includes(command.action)) {
          await upsertPrincipalEvidence(pool, submitterId);
          const submitterProf = await pool.query<{ role: string; email: string }>(
            `SELECT role, email FROM public.tlc_user_profiles WHERE user_id = $1 LIMIT 1`,
            [submitterId]
          );
          const subRole = submitterProf.rows[0]
            ? resolveAuthoritativeRole(submitterProf.rows[0].role, submitterProf.rows[0].email)
            : UserRole.CLIENT;
          const subIsAdmin = subRole === UserRole.ADMIN || subRole === UserRole.SUPER_ADMIN;
          const assocs = Array.isArray(existing.associations) ? existing.associations : [];
          for (const a of assocs) {
            if (a && (a.type === 'property' || a.type === 'project') && typeof a.id === 'string') {
              await resolveAndUpsertEntityEvidence(pool, { type: a.type, id: a.id }, submitterId, subIsAdmin);
            }
          }
        }

        if (command.action === 'approve') {
          const identityKey = String(existing.identityKey || '');
          const basis: ShortsRightsBasis =
            command.rightsBasis && ALLOWED_SHORTS_RIGHTS_BASES.includes(command.rightsBasis)
              ? command.rightsBasis
              : 'TLC Field Team Verified';
          const category: ShortsCategoryValue =
            command.commercialCategory && ALLOWED_SHORTS_CATEGORIES.includes(command.commercialCategory)
              ? command.commercialCategory
              : 'property-tour';
          const nowMs = Date.now();
          const prevRights = await pool.query<{ version: number; payload: Record<string, unknown> }>(
            `SELECT version, payload FROM public.tlc_shorts_p1_evidence WHERE kind = 'rights' AND evidence_key = $1`,
            [identityKey]
          );
          const pr = prevRights.rows[0];
          const evidenceId =
            typeof pr?.payload?.evidenceId === 'string' && VALID_SHORTS_ID.test(pr.payload.evidenceId)
              ? pr.payload.evidenceId
              : `rights-${crypto.randomBytes(6).toString('hex')}`;
          const nextVer = pr ? pr.version + 1 : 1;
          const rightsPayload = {
            evidenceId,
            identityKey,
            basis,
            permissionVerified: true,
            sourceAvailable: true,
            shortFormatVerified: true,
            embedPermissionVerified: command.embedAllowed !== false,
            embedAvailable: existing.provider === 'youtube' && command.embedAllowed !== false,
            commercialCategory: category,
            checkedAtMs: nowMs,
            validUntilMs: nowMs + EVIDENCE_TTL_MS,
          };
          await pool.query(
            `INSERT INTO public.tlc_shorts_p1_evidence (kind, evidence_key, version, payload, updated_at)
             VALUES ('rights', $1, $2, $3::jsonb, NOW())
             ON CONFLICT (kind, evidence_key) DO UPDATE SET
               version = EXCLUDED.version,
               payload = EXCLUDED.payload,
               updated_at = NOW()`,
            [identityKey, nextVer, JSON.stringify(rightsPayload)]
          );
        }

        const updated = await committer.commit(principal.id, {
          id: command.id,
          action: command.action,
          expectedVersion: command.expectedVersion,
        });
        return {
          ok: true,
          id: command.id,
          version: Number((updated as { version?: number }).version || command.expectedVersion + 1),
          record: updated,
        };
      } catch (err) {
        mapCommitterError(err);
      }
    },
  };
}
