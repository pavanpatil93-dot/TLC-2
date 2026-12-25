import { Router, type Request, type Response } from 'express';
import crypto from 'node:crypto';
import type { Pool } from 'pg';
import {
  UserRole,
  type DirectoryProject,
  type PropertyEnquiry,
} from '../src/types/tlc.js';
import type { AuthenticatedPrincipal } from './roles.js';
import type { TlcDataRepository, UserProfileRecord } from './db.js';
import {
  hashIntakeToken,
  type SourcingIntakeStore,
} from './sourcingIntakeRoute.js';
import {
  DEVELOPER_REP_DESIGNATIONS,
  buildDeveloperRepInvitePath,
  buildDeveloperRepInviteWhatsAppUrl,
  buildLeadTagWhatsAppMessage,
  buildLeadTagWhatsAppUrl,
  formatIstTimestamp,
  generateLeadTagId,
  type DeveloperRepDesignation,
} from '../src/utils/developerRepInvite.js';
import { buildSingleProjectSeoSlug } from '../src/utils/seoUrls.js';

export interface DeveloperRepDirectoryEntry {
  id: string;
  userId?: string;
  name: string;
  mobile: string;
  designation: string;
  developerName?: string;
  projectId?: string;
  projectName?: string;
  matchedProjectDeveloper: boolean;
}

interface ParsedInviteLabelMeta {
  projectId: string;
  projectName: string;
  designation: string;
  repName?: string;
  repPhone?: string;
}

const INVITE_META_PREFIX = 'DEVREP_JSON:';

function encodeInviteLabel(meta: ParsedInviteLabelMeta): string {
  // Keep compact JSON inside the 120..180 char label column safely
  const compact = JSON.stringify({
    p: meta.projectId,
    d: meta.designation,
    n: (meta.repName || '').slice(0, 32) || undefined,
    m: (meta.repPhone || '').slice(0, 10) || undefined,
  });
  return `${INVITE_META_PREFIX}${compact}`;
}

export function decodeDeveloperInviteLabel(label: string): ParsedInviteLabelMeta | null {
  const trimmed = (label || '').trim();
  if (trimmed.startsWith(INVITE_META_PREFIX)) {
    try {
      const parsed = JSON.parse(trimmed.slice(INVITE_META_PREFIX.length)) as {
        p?: string;
        d?: string;
        n?: string;
        m?: string;
      };
      if (parsed && typeof parsed.p === 'string' && parsed.p.trim()) {
        return {
          projectId: parsed.p.trim(),
          projectName: '',
          designation:
            typeof parsed.d === 'string' && parsed.d.trim()
              ? parsed.d.trim()
              : 'Sourcing Manager',
          repName: typeof parsed.n === 'string' ? parsed.n.trim() : undefined,
          repPhone: typeof parsed.m === 'string' ? parsed.m.trim() : undefined,
        };
      }
    } catch {
      // Fall through to regex parser
    }
  }
  // Legacy human-readable label fallback: "Developer Rep Invite (Leasing Manager): Gera (prj-cp-0197) - Name"
  const m = trimmed.match(
    /Developer Rep Invite\s*\(([^)]+)\):\s*(.+?)\s*\(([^)]+)\)(?:\s*-\s*(.+))?$/i
  );
  if (m) {
    return {
      designation: m[1].trim(),
      projectName: m[2].trim(),
      projectId: m[3].trim(),
      repName: m[4]?.trim() || undefined,
    };
  }
  return null;
}

function cleanTenDigitMobile(raw?: string | null): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
  if (digits.length > 10) return digits.slice(-10);
  return digits;
}

const TOKEN_PREFIX = 'tlc_devrep.';

export function createDeveloperRepSessionSigner(secretSeed?: string) {
  const secret =
    (secretSeed && secretSeed.trim()) ||
    process.env.TLC_SESSION_SECRET ||
    process.env.TLC_SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    crypto.randomBytes(32).toString('hex');

  function sign(payloadB64: string): string {
    return crypto.createHmac('sha256', secret).update(payloadB64).digest('base64url');
  }

  return {
    issueToken(params: {
      userId: string;
      email: string;
      name: string;
      phone: string;
      designation: string;
      expiresInSeconds?: number;
    }): { accessToken: string; expiresAt: number } {
      const expiresAt =
        Math.floor(Date.now() / 1000) + (params.expiresInSeconds ?? 7 * 24 * 3600);
      const payloadB64 = Buffer.from(
        JSON.stringify({
          sub: params.userId,
          email: params.email,
          name: params.name,
          phone: params.phone,
          designation: params.designation,
          role: UserRole.DEVELOPER,
          exp: expiresAt,
        }),
        'utf8'
      ).toString('base64url');
      const sig = sign(payloadB64);
      return {
        accessToken: `${TOKEN_PREFIX}${payloadB64}.${sig}`,
        expiresAt,
      };
    },

    async verifyToken(
      rawToken: string,
      db: TlcDataRepository
    ): Promise<AuthenticatedPrincipal | null> {
      const token = (rawToken || '').trim();
      if (!token.startsWith(TOKEN_PREFIX)) return null;
      const rest = token.slice(TOKEN_PREFIX.length);
      const dotIdx = rest.indexOf('.');
      if (dotIdx <= 0) return null;
      const payloadB64 = rest.slice(0, dotIdx);
      const providedSig = rest.slice(dotIdx + 1);
      const expectedSig = sign(payloadB64);
      const a = Buffer.from(providedSig);
      const b = Buffer.from(expectedSig);
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        return null;
      }
      let decoded: {
        sub?: string;
        email?: string;
        name?: string;
        phone?: string;
        designation?: string;
        exp?: number;
      };
      try {
        decoded = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
      } catch {
        return null;
      }
      if (!decoded.sub || typeof decoded.exp !== 'number') return null;
      if (decoded.exp * 1000 <= Date.now()) return null;

      const profile = await db.getUserProfileById(decoded.sub).catch(() => null);
      if (!profile || profile.status !== 'Active' || profile.role !== UserRole.DEVELOPER) {
        return null;
      }

      return {
        id: profile.userId,
        email: profile.email,
        name: profile.name || decoded.name || 'Developer Representative',
        phone: profile.phone || decoded.phone || '',
        role: UserRole.DEVELOPER,
        status: 'Active',
        company: profile.company || decoded.designation || 'Developer Representative',
        reraNumber: profile.reraNumber,
        division: 'Commercial',
        authProvider: 'otp',
        needsOnboarding: false,
        tokenVerified: true,
      };
    },
  };
}

export function createDeveloperRepInviteRouter(deps: {
  db: TlcDataRepository;
  pool?: Pool | null;
  sourcingIntakeStore: SourcingIntakeStore | null;
  sessionSigner: ReturnType<typeof createDeveloperRepSessionSigner>;
  isStaffRole: (role: UserRole) => boolean;
  loadCommercialProjects: () => Promise<DirectoryProject[]>;
  inMemoryLeadTags: Map<string, NonNullable<PropertyEnquiry['developerLeadTag']>>;
}) {
  const router = Router();
  const inMemoryAssignments = new Map<
    string,
    Array<{ userId: string; name: string; mobile: string; designation: string; assignedAt: string }>
  >();

  function requireActiveStaff(req: Request, res: Response): AuthenticatedPrincipal | null {
    const p = req.principal;
    if (!p || !p.tokenVerified) {
      res.status(401).json({ ok: false, code: 'UNAUTHORIZED', message: 'Authentication required.' });
      return null;
    }
    if (p.status !== 'Active' || !deps.isStaffRole(p.role) || p.role === UserRole.READ_ONLY) {
      res.status(403).json({
        ok: false,
        code: 'FORBIDDEN',
        message: 'Only active TLC Admin / Staff can manage Developer Representative invites.',
      });
      return null;
    }
    return p;
  }

  // 1. SEARCH EXISTING 752+ DEVELOPER REPS DIRECTORY (Staff-only, PII never exposed to public/brokers)
  router.get('/api/admin/developer-reps/directory', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const staff = requireActiveStaff(req, res);
    if (!staff) return;

    const q = String(req.query.q || '').trim().toLowerCase();
    const projectId = String(req.query.projectId || '').trim();
    const developerNameParam = String(req.query.developerName || '').trim().toLowerCase();
    const limit = Math.min(80, Math.max(5, Number(req.query.limit) || 30));

    try {
      const projects = await deps.loadCommercialProjects().catch(() => []);
      const targetProject = projectId ? projects.find((p) => p.id === projectId) ?? null : null;
      const targetDevName =
        developerNameParam || (targetProject?.developerName || '').trim().toLowerCase();

      const [developers, profiles, contactRows] = await Promise.all([
        typeof deps.db.listDevelopers === 'function'
          ? deps.db.listDevelopers().catch(() => [])
          : Promise.resolve([]),
        deps.db.listUserProfiles().catch(() => []),
        typeof deps.db.listPrivateProjectContactRows === 'function' && projects.length > 0
          ? deps.db.listPrivateProjectContactRows(projects.map((p) => p.id)).catch(() => [])
          : Promise.resolve([]),
      ]);

      const projectById = new Map(projects.map((p) => [p.id, p]));
      const dedup = new Map<string, DeveloperRepDirectoryEntry>();

      const pushCandidate = (entry: Omit<DeveloperRepDirectoryEntry, 'matchedProjectDeveloper'>) => {
        const cleanMobile = cleanTenDigitMobile(entry.mobile);
        const cleanName = (entry.name || '').trim();
        if (!cleanName || cleanMobile.length !== 10) return;
        const key = `${cleanMobile}|${cleanName.toLowerCase()}`;
        const devLow = (entry.developerName || '').trim().toLowerCase();
        const matched =
          (Boolean(projectId) && entry.projectId === projectId) ||
          (Boolean(targetDevName) &&
            Boolean(devLow) &&
            (devLow.includes(targetDevName) || targetDevName.includes(devLow)));

        const existing = dedup.get(key);
        if (!existing || (matched && !existing.matchedProjectDeveloper)) {
          dedup.set(key, {
            ...entry,
            name: cleanName,
            mobile: cleanMobile,
            matchedProjectDeveloper: matched,
          });
        }
      };

      // Source A: tlc_developers.authorized_reps
      for (const dev of developers) {
        if (dev.archiveStatus === 'Archived') continue;
        for (const rep of dev.authorizedReps || []) {
          pushCandidate({
            id: `dev_${dev.id}_${cleanTenDigitMobile(rep.phone)}`,
            name: rep.name,
            mobile: rep.phone || '',
            designation: rep.role || 'Sourcing Manager',
            developerName: dev.name,
          });
        }
      }

      // Source B: tlc_developer_project_contacts (752+ commercial project contacts)
      for (const row of contactRows as Array<{
        project_id?: string;
        projectId?: string;
        contacts?: Array<{ name?: string; phone?: string; role?: string }>;
      }>) {
        const pid = String(row.project_id || row.projectId || '');
        const proj = projectById.get(pid);
        for (const c of Array.isArray(row.contacts) ? row.contacts : []) {
          pushCandidate({
            id: `pcontact_${pid}_${cleanTenDigitMobile(c.phone)}`,
            name: c.name || '',
            mobile: c.phone || '',
            designation: c.role || 'Sourcing Manager',
            developerName: proj?.developerName,
            projectId: pid || undefined,
            projectName: proj?.officialName,
          });
        }
      }

      // Source C: Active DEVELOPER user profiles
      for (const prof of profiles) {
        if (prof.role !== UserRole.DEVELOPER || prof.status !== 'Active') continue;
        pushCandidate({
          id: `usr_${prof.userId}`,
          userId: prof.userId,
          name: prof.name,
          mobile: prof.phone || '',
          designation: prof.company || 'Sourcing Manager',
          developerName: prof.company,
        });
      }

      let all = Array.from(dedup.values());
      const totalDirectoryCount = all.length;

      if (q) {
        all = all.filter((item) =>
          `${item.name} ${item.mobile} ${item.designation} ${item.developerName || ''} ${item.projectName || ''}`
            .toLowerCase()
            .includes(q)
        );
      }

      all.sort((a, b) => {
        if (a.matchedProjectDeveloper !== b.matchedProjectDeveloper) {
          return a.matchedProjectDeveloper ? -1 : 1;
        }
        return a.name.localeCompare(b.name);
      });

      res.json({
        ok: true,
        totalDirectoryCount,
        count: all.length,
        items: all.slice(0, limit),
      });
    } catch {
      res.json({ ok: true, totalDirectoryCount: 0, count: 0, items: [] });
    }
  });

  // 2. CREATE SINGLE-USE 7-DAY WHATSAPP INVITE FOR A PROJECT (Staff-only)
  router.post('/api/admin/projects/:projectId/developer-invites', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const staff = requireActiveStaff(req, res);
    if (!staff) return;

    if (!deps.sourcingIntakeStore) {
      res.status(503).json({
        ok: false,
        code: 'INVITE_STORE_UNAVAILABLE',
        message: 'Invitation store unavailable.',
      });
      return;
    }

    const projectId = String(req.params.projectId || '').trim();
    const projects = await deps.loadCommercialProjects().catch(() => []);
    const project = projects.find((p) => p.id === projectId);
    if (!project) {
      res.status(404).json({ ok: false, code: 'NOT_FOUND', message: 'Commercial project not found.' });
      return;
    }

    const body = (req.body ?? {}) as {
      designation?: unknown;
      repName?: unknown;
      repPhone?: unknown;
      origin?: unknown;
    };
    const rawDesignation =
      typeof body.designation === 'string' && body.designation.trim()
        ? body.designation.trim()
        : DEVELOPER_REP_DESIGNATIONS[0];
    const designation: DeveloperRepDesignation | string = rawDesignation.slice(0, 48);
    const repName = typeof body.repName === 'string' ? body.repName.trim().slice(0, 80) : '';
    const repPhone = cleanTenDigitMobile(
      typeof body.repPhone === 'string' ? body.repPhone : ''
    );

    const rawToken = `tlc_drep_${crypto.randomBytes(24).toString('hex')}`;
    const tokenHash = hashIntakeToken(rawToken);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 7 * 24 * 3_600_000).toISOString();

    const label = encodeInviteLabel({
      projectId: project.id,
      projectName: project.officialName,
      designation,
      repName: repName || undefined,
      repPhone: repPhone.length === 10 ? repPhone : undefined,
    });

    await deps.sourcingIntakeStore.createInvitation({
      id: `drep_inv_${crypto.randomUUID()}`,
      tokenHash,
      intakeScope: 'Commercial Project',
      createdBy: staff.id,
      createdByRole: staff.role,
      label,
      expiresAt,
      createdAt: now.toISOString(),
    });

    // Optional additive table write (graceful no-op if migration not applied)
    if (deps.pool) {
      await deps.pool
        .query(
          `INSERT INTO public.developer_project_invites (token, project_id, role_label, expires_at, created_by)
           VALUES ($1, $2, $3, $4, $5) ON CONFLICT (token) DO NOTHING`,
          [tokenHash, project.id, designation, expiresAt, staff.id]
        )
        .catch(() => null);
    }

    await deps.db
      .recordAuditLog({
        actorId: staff.id,
        actorEmail: staff.email,
        actorRole: staff.role,
        action: 'DEVELOPER_REP_INVITE_CREATED',
        resourceType: 'project',
        resourceId: project.id,
        metadata: {
          projectId: project.id,
          projectName: project.officialName,
          designation,
          repName: repName || null,
          expiresAt,
        },
      })
      .catch(() => null);

    const origin =
      typeof body.origin === 'string' && /^https?:\/\//i.test(body.origin.trim())
        ? body.origin.trim().replace(/\/+$/, '')
        : `${req.protocol}://${req.get('host') || 'www.theleasingcompany.in'}`;
    const invitePath = buildDeveloperRepInvitePath(rawToken);
    const inviteUrl = `${origin}${invitePath}`;
    const whatsappUrl = buildDeveloperRepInviteWhatsAppUrl({
      projectName: project.officialName,
      inviteUrl,
      designation,
      repName: repName || undefined,
      locality: project.locality,
      phone: repPhone.length === 10 ? `91${repPhone}` : undefined,
    });

    const invitePayload = {
      id: `inv_${tokenHash.slice(0, 12)}`,
      projectId: project.id,
      projectName: project.officialName,
      designation,
      repName: repName || undefined,
      repPhone: repPhone || undefined,
      expiresAt,
      invitePath,
      inviteUrl,
      whatsappUrl,
    };

    res.status(201).json({
      ok: true,
      token: rawToken,
      ...invitePayload,
      invite: invitePayload,
    });
  });

  // 3. LIST & 1-CLICK REVOKE ASSIGNED DEVELOPER REPS ON A PROJECT (Staff-only)
  router.get('/api/admin/projects/:projectId/developer-reps', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const staff = requireActiveStaff(req, res);
    if (!staff) return;

    const projectId = String(req.params.projectId || '').trim();
    const projects = await deps.loadCommercialProjects().catch(() => []);
    const project = projects.find((p) => p.id === projectId);
    if (!project) {
      res.status(404).json({ ok: false, code: 'NOT_FOUND', message: 'Commercial project not found.' });
      return;
    }

    const profiles = await deps.db.listUserProfiles().catch(() => []);
    const authorizedIds = new Set(project.authorizedAccountIds || []);
    const memList = inMemoryAssignments.get(project.id) || [];
    const repsMap = new Map<
      string,
      { userId: string; name: string; mobile: string; designation: string; active: boolean }
    >();

    for (const uid of authorizedIds) {
      const prof = profiles.find((u) => u.userId === uid);
      const mem = memList.find((m) => m.userId === uid);
      if (prof || mem) {
        repsMap.set(uid, {
          userId: uid,
          name: prof?.name || mem?.name || 'Developer Representative',
          mobile: cleanTenDigitMobile(prof?.phone || mem?.mobile || ''),
          designation: mem?.designation || prof?.company || 'Sourcing Manager',
          active: true,
        });
      }
    }

    if (deps.pool) {
      const pgRows = await deps.pool
        .query<{
          user_id: string;
          designation: string;
          mobile: string;
          active: boolean;
        }>(
          `SELECT user_id, designation, mobile, active
           FROM public.developer_project_assignments
           WHERE project_id = $1 AND active = true`,
          [project.id]
        )
        .then((r) => r.rows)
        .catch(() => []);
      for (const row of pgRows) {
        if (!authorizedIds.has(row.user_id) && project.authorizedAccountIds !== undefined) continue;
        const prof = profiles.find((u) => u.userId === row.user_id);
        repsMap.set(row.user_id, {
          userId: row.user_id,
          name: prof?.name || 'Developer Representative',
          mobile: cleanTenDigitMobile(row.mobile || prof?.phone || ''),
          designation: row.designation || prof?.company || 'Sourcing Manager',
          active: Boolean(row.active),
        });
      }
    }

    const reps = Array.from(repsMap.values());
    res.json({ ok: true, projectId: project.id, count: reps.length, reps });
  });

  router.delete('/api/admin/projects/:projectId/developer-reps/:userId', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const staff = requireActiveStaff(req, res);
    if (!staff) return;

    const projectId = String(req.params.projectId || '').trim();
    const targetUserId = String(req.params.userId || '').trim();
    const projects = await deps.loadCommercialProjects().catch(() => []);
    const project = projects.find((p) => p.id === projectId);
    if (!project) {
      res.status(404).json({ ok: false, code: 'NOT_FOUND', message: 'Commercial project not found.' });
      return;
    }

    const nextIds = (project.authorizedAccountIds || []).filter((id) => id !== targetUserId);
    await deps.db.saveProjectEdit(project, {
      authorizedAccountIds: nextIds,
      updatedAt: new Date().toISOString(),
    });

    const prevMem = inMemoryAssignments.get(project.id) || [];
    inMemoryAssignments.set(
      project.id,
      prevMem.filter((m) => m.userId !== targetUserId)
    );

    if (deps.pool) {
      await deps.pool
        .query(
          `UPDATE public.developer_project_assignments
           SET active = false, revoked_at = NOW()
           WHERE project_id = $1 AND user_id = $2`,
          [project.id, targetUserId]
        )
        .catch(() => null);
    }

    await deps.db
      .recordAuditLog({
        actorId: staff.id,
        actorEmail: staff.email,
        actorRole: staff.role,
        action: 'DEVELOPER_REP_REVOKED',
        resourceType: 'project',
        resourceId: project.id,
        metadata: { projectId: project.id, revokedUserId: targetUserId },
      })
      .catch(() => null);

    res.json({ ok: true, projectId: project.id, revokedUserId: targetUserId, authorizedAccountIds: nextIds });
  });

  // 4. PUBLIC 7-DAY SINGLE-USE MAGIC INVITE PREVIEW & ACTIVATION (No email verification friction)
  router.get('/api/public/developer-invites/:token', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    if (!deps.sourcingIntakeStore) {
      res.status(503).json({ ok: false, message: 'Invitation service unavailable.' });
      return;
    }
    const rawToken = String(req.params.token || '').trim();
    if (!rawToken || rawToken.length < 12) {
      res.status(404).json({ ok: false, code: 'INVITE_NOT_FOUND', message: 'Invalid invitation link.' });
      return;
    }
    const tokenHash = hashIntakeToken(rawToken);
    const inv = await deps.sourcingIntakeStore.findInvitationByHash(tokenHash);
    if (!inv) {
      res.status(404).json({ ok: false, code: 'INVITE_NOT_FOUND', message: 'Invitation link not found.' });
      return;
    }
    if (inv.revokedAt) {
      res.status(410).json({
        ok: false,
        code: 'INVITE_ALREADY_USED',
        message: 'This single-use invitation link has already been claimed or revoked.',
      });
      return;
    }
    if (Date.parse(inv.expiresAt) <= Date.now()) {
      res.status(410).json({
        ok: false,
        code: 'INVITE_EXPIRED',
        message: 'This 7-day invitation link has expired. Ask TLC Admin for a fresh invite.',
      });
      return;
    }

    const meta = decodeDeveloperInviteLabel(inv.label);
    if (!meta?.projectId) {
      res.status(404).json({ ok: false, code: 'INVITE_INVALID_SCOPE', message: 'Invitation is not linked to a project.' });
      return;
    }

    const projects = await deps.loadCommercialProjects().catch(() => []);
    const project = projects.find((p) => p.id === meta.projectId);
    if (!project) {
      res.status(404).json({ ok: false, code: 'PROJECT_NOT_FOUND', message: 'Target project no longer exists.' });
      return;
    }

    // Privacy: never return repPhone on unauthenticated GET preview
    res.json({
      ok: true,
      invite: {
        projectId: project.id,
        projectSlug: project.canonicalSlug || buildSingleProjectSeoSlug(project),
        projectName: project.officialName,
        locality: project.locality,
        developerName: project.developerName,
        designation: meta.designation,
        prefillName: meta.repName || '',
        expiresAt: inv.expiresAt,
      },
    });
  });

  const handleDeveloperInviteClaim = async (req: Request, res: Response) => {
    res.set('Cache-Control', 'private, no-store');
    if (!deps.sourcingIntakeStore) {
      res.status(503).json({ ok: false, message: 'Invitation service unavailable.' });
      return;
    }
    const rawToken = String(req.params.token || '').trim();
    if (!rawToken || rawToken.length < 12) {
      res.status(404).json({ ok: false, code: 'INVITE_NOT_FOUND', message: 'Invalid invitation link.' });
      return;
    }
    const tokenHash = hashIntakeToken(rawToken);
    const inv = await deps.sourcingIntakeStore.findInvitationByHash(tokenHash);
    if (!inv) {
      res.status(404).json({ ok: false, code: 'INVITE_NOT_FOUND', message: 'Invitation link not found.' });
      return;
    }
    if (inv.revokedAt) {
      res.status(410).json({
        ok: false,
        code: 'INVITE_ALREADY_USED',
        message: 'This single-use invitation link has already been used.',
      });
      return;
    }
    if (Date.parse(inv.expiresAt) <= Date.now()) {
      res.status(410).json({
        ok: false,
        code: 'INVITE_EXPIRED',
        message: 'This 7-day invitation link has expired.',
      });
      return;
    }

    const meta = decodeDeveloperInviteLabel(inv.label);
    if (!meta?.projectId) {
      res.status(400).json({ ok: false, code: 'INVITE_INVALID_SCOPE', message: 'Invalid project invitation.' });
      return;
    }

    const body = (req.body ?? {}) as { name?: unknown; mobile?: unknown };
    const name =
      (typeof body.name === 'string' && body.name.trim()) ||
      meta.repName ||
      'Developer Representative';
    const mobile = cleanTenDigitMobile(
      (typeof body.mobile === 'string' && body.mobile.trim()) || meta.repPhone || ''
    );
    if (name.length < 2 || !/^[6-9]\d{9}$/.test(mobile)) {
      res.status(400).json({
        ok: false,
        code: 'INVALID_REP_DETAILS',
        message: 'Enter your full name and a valid 10-digit Indian WhatsApp/mobile number.',
      });
      return;
    }

    const projects = await deps.loadCommercialProjects().catch(() => []);
    const project = projects.find((p) => p.id === meta.projectId);
    if (!project) {
      res.status(404).json({ ok: false, code: 'PROJECT_NOT_FOUND', message: 'Assigned project not found.' });
      return;
    }

    if (deps.pool) {
      try {
        const atomicBurn = await deps.pool.query(
          `UPDATE public.developer_project_invites
           SET used_at = NOW()
           WHERE token = $1 AND used_at IS NULL AND expires_at > NOW()
           RETURNING id`,
          [tokenHash]
        );
        if ((atomicBurn.rowCount ?? 0) === 0) {
          const checkRow = await deps.pool
            .query<{ used_at: string | null; expires_at: string }>(
              `SELECT used_at, expires_at FROM public.developer_project_invites WHERE token = $1 LIMIT 1`,
              [tokenHash]
            )
            .catch(() => null);
          const row = checkRow?.rows?.[0];
          if (row) {
            res.status(410).json({
              ok: false,
              code: row.used_at ? 'INVITE_ALREADY_USED' : 'INVITE_EXPIRED',
              message: row.used_at
                ? 'This single-use invitation link has already been used.'
                : 'This 7-day invitation link has expired.',
            });
            return;
          }
        }
      } catch {
        // Graceful fallback if developer_project_invites table is absent in dev/staging
      }
    }

    // Burn single-use token immediately
    const burned = await deps.sourcingIntakeStore.revokeInvitation(inv.id, inv.createdBy, true);
    if (!burned) {
      res.status(410).json({
        ok: false,
        code: 'INVITE_ALREADY_USED',
        message: 'Invitation has already been claimed.',
      });
      return;
    }

    // Reuse existing DEVELOPER profile by mobile if present, else create scoped active profile
    const existingProfiles = await deps.db.listUserProfiles().catch(() => []);
    const matchedProfile = existingProfiles.find(
      (u) => u.role === UserRole.DEVELOPER && cleanTenDigitMobile(u.phone) === mobile
    );

    const userId = matchedProfile?.userId || `devrep_${mobile}`;
    const email =
      matchedProfile?.email || `devrep.${mobile}@partner.theleasingcompany.in`;
    const profileRecord: UserProfileRecord = {
      userId,
      name: name.slice(0, 80),
      email,
      phone: mobile,
      role: UserRole.DEVELOPER,
      status: 'Active',
      company: meta.designation,
      reraNumber: matchedProfile?.reraNumber,
    };
    await deps.db.upsertUserProfile(profileRecord);

    const nextAuthorized = Array.from(
      new Set([...(project.authorizedAccountIds || []), userId])
    );
    await deps.db.saveProjectEdit(project, {
      authorizedAccountIds: nextAuthorized,
      updatedAt: new Date().toISOString(),
    });

    const curMem = inMemoryAssignments.get(project.id) || [];
    inMemoryAssignments.set(project.id, [
      ...curMem.filter((m) => m.userId !== userId),
      {
        userId,
        name: profileRecord.name,
        mobile,
        designation: meta.designation,
        assignedAt: new Date().toISOString(),
      },
    ]);

    if (deps.pool) {
      await deps.pool
        .query(
          `INSERT INTO public.developer_project_assignments (user_id, project_id, designation, mobile, active)
           VALUES ($1, $2, $3, $4, true)
           ON CONFLICT (user_id, project_id)
           DO UPDATE SET designation = EXCLUDED.designation, mobile = EXCLUDED.mobile, active = true, revoked_at = NULL`,
          [userId, project.id, meta.designation, mobile]
        )
        .catch(() => null);
    }

    await deps.db
      .recordAuditLog({
        actorId: userId,
        actorEmail: email,
        actorRole: UserRole.DEVELOPER,
        action: 'DEVELOPER_REP_INVITE_CLAIMED',
        resourceType: 'project',
        resourceId: project.id,
        metadata: {
          projectId: project.id,
          projectName: project.officialName,
          designation: meta.designation,
          invitationId: inv.id,
        },
      })
      .catch(() => null);

    const { accessToken, expiresAt } = deps.sessionSigner.issueToken({
      userId,
      email,
      name: profileRecord.name,
      phone: mobile,
      designation: meta.designation,
    });

    const principal = {
      id: userId,
      email,
      name: profileRecord.name,
      phone: mobile,
      role: UserRole.DEVELOPER,
      status: 'Active' as const,
      company: meta.designation,
      division: 'Commercial' as const,
      authProvider: 'otp' as const,
      needsOnboarding: false,
      emailConfirmed: true,
      tokenVerified: true as const,
    };

    const projectSlug = project.canonicalSlug || buildSingleProjectSeoSlug(project);

    res.json({
      ok: true,
      message: `Access activated for ${project.officialName}.`,
      data: {
        accessToken,
        expiresAt,
        principal,
        projectId: project.id,
        projectSlug,
        projectName: project.officialName,
        designation: meta.designation,
      },
    });
  };

  router.post('/api/public/developer-invites/:token/activate', handleDeveloperInviteClaim);
  router.post('/api/developer-invites/:token/claim', handleDeveloperInviteClaim);

  // 5. 1-CLICK LEAD TAGGING FROM ADMIN ENQUIRIES TO ASSIGNED DEVELOPER REP (Staff-only)
  router.post('/api/admin/enquiries/:id/tag-developer', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const staff = requireActiveStaff(req, res);
    if (!staff) return;

    const enquiryId = String(req.params.id || '').trim();
    const enquiry = await deps.db.getEnquiryById(enquiryId);
    if (!enquiry) {
      res.status(404).json({ ok: false, code: 'NOT_FOUND', message: 'Enquiry not found.' });
      return;
    }

    const body = (req.body ?? {}) as {
      projectId?: unknown;
      developerRepUserId?: unknown;
      repName?: unknown;
      repPhone?: unknown;
      designation?: unknown;
      requirementSummary?: unknown;
    };

    const projects = await deps.loadCommercialProjects().catch(() => []);
    const resolvedProjectId =
      (typeof body.projectId === 'string' && body.projectId.trim()) ||
      enquiry.projectId ||
      '';
    const matchedProject =
      projects.find((p) => p.id === resolvedProjectId) ||
      projects.find(
        (p) =>
          p.officialName.trim().toLowerCase() ===
          (enquiry.projectName || '').trim().toLowerCase()
      ) ||
      null;

    const projectId = matchedProject?.id || resolvedProjectId || 'UNLINKED';
    const projectName = matchedProject?.officialName || enquiry.projectName || 'Commercial Project';

    let repUserId =
      typeof body.developerRepUserId === 'string' && body.developerRepUserId.trim()
        ? body.developerRepUserId.trim()
        : undefined;
    let repName = typeof body.repName === 'string' ? body.repName.trim() : '';
    let repPhone = cleanTenDigitMobile(
      typeof body.repPhone === 'string' ? body.repPhone : ''
    );
    const designation =
      typeof body.designation === 'string' && body.designation.trim()
        ? body.designation.trim()
        : 'Sourcing Manager';

    if (repUserId && (!repName || repPhone.length !== 10)) {
      const prof = await deps.db.getUserProfileById(repUserId).catch(() => null);
      if (prof) {
        if (!repName) repName = prof.name;
        if (repPhone.length !== 10) repPhone = cleanTenDigitMobile(prof.phone);
      }
    }

    if (!repUserId && matchedProject?.authorizedAccountIds?.length) {
      const firstId = matchedProject.authorizedAccountIds[0];
      const prof = await deps.db.getUserProfileById(firstId).catch(() => null);
      if (prof) {
        repUserId = prof.userId;
        if (!repName) repName = prof.name;
        if (repPhone.length !== 10) repPhone = cleanTenDigitMobile(prof.phone);
      }
    }

    if (repPhone.length !== 10) {
      res.status(400).json({
        ok: false,
        code: 'REP_PHONE_REQUIRED',
        message: 'Select an assigned Developer Rep or enter a valid 10-digit WhatsApp number.',
      });
      return;
    }

    const tagId = generateLeadTagId();
    const istTimestamp = formatIstTimestamp();
    const requirementSummary =
      (typeof body.requirementSummary === 'string' && body.requirementSummary.trim()) ||
      [enquiry.kind, enquiry.propertyCode ? `Unit ${enquiry.propertyCode}` : '', enquiry.message]
        .filter(Boolean)
        .join(' · ')
        .slice(0, 240) ||
      `${enquiry.kind} enquiry for ${projectName}`;

    const leadTag: NonNullable<PropertyEnquiry['developerLeadTag']> = {
      tagId,
      projectId,
      projectName,
      developerRepUserId: repUserId,
      repName: repName || 'Developer Representative',
      designation,
      requirementSummary,
      taggedBy: staff.id,
      taggedAt: new Date().toISOString(),
    };

    deps.inMemoryLeadTags.set(enquiry.id, leadTag);

    if (deps.pool) {
      await deps.pool
        .query(
          `UPDATE tlc_enquiries
           SET payload = jsonb_set(payload, '{developerLeadTag}', $2::jsonb, true)
           WHERE id = $1`,
          [enquiry.id, JSON.stringify(leadTag)]
        )
        .catch(() => null);

      await deps.pool
        .query(
          `INSERT INTO public.developer_lead_tags
             (tag_id, enquiry_id, project_id, developer_rep_user_id, client_name, requirement_summary, forwarded_by)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           ON CONFLICT (tag_id) DO NOTHING`,
          [
            tagId,
            enquiry.id,
            projectId,
            repUserId ?? null,
            enquiry.requesterName || 'Client',
            requirementSummary,
            staff.id,
          ]
        )
        .catch(() => null);
    }

    await deps.db
      .recordAuditLog({
        actorId: staff.id,
        actorEmail: staff.email,
        actorRole: staff.role,
        action: 'DEVELOPER_LEAD_TAGGED',
        resourceType: 'enquiry',
        resourceId: enquiry.id,
        metadata: leadTag,
      })
      .catch(() => null);

    const message = buildLeadTagWhatsAppMessage({
      tagId,
      projectName,
      clientName: enquiry.requesterName || 'TLC Verified Client',
      requirementSummary,
      istTimestamp,
    });
    const whatsappUrl = buildLeadTagWhatsAppUrl({
      phone: `91${repPhone}`,
      tagId,
      projectName,
      clientName: enquiry.requesterName || 'TLC Verified Client',
      requirementSummary,
      istTimestamp,
    });

    res.status(201).json({
      ok: true,
      tag: leadTag,
      message,
      whatsappUrl,
    });
  });

  return router;
}
