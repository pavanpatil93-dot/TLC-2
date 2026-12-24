import crypto from 'node:crypto';
import type { Pool } from 'pg';
import {
  FLEX_WORKSPACE_OFFERING_TYPES,
  SHORTS_REEL_CATEGORIES,
  type CommercialServiceVendor,
  type Dev05ArchiveStatus,
  type Dev05OperationalSummary,
  type Dev05VerificationStatus,
  type FlexAvailabilityStatus,
  type FlexMediaAsset,
  type FlexOperator,
  type FlexPricingUnit,
  type FlexWorkspace,
  type FlexWorkspaceOffering,
  type FlexWorkspaceOfferingType,
  type ShortsPlayableReel,
  type ShortsReelCategory,
  type ShortsReelProvider,
  type ShortsReelPublicationStatus,
  type ShortsReelReviewStatus,
  type ShortsReelSourceKind,
} from '../src/types/dev05.js';
import { SERVICE_CATEGORIES, type ServiceCategory } from '../src/utils/deskEnquiryTargets.js';
import { parseShortUrl } from './tlcShortsIdentity.mjs';

export interface Dev05AuditActor {
  id: string;
  email: string;
  role: string;
}

export interface Dev05AuditRecord {
  id: string;
  actorId: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  resourceType: 'flex_operator' | 'flex_workspace' | 'shorts_reel' | 'service_vendor' | 'enquiry';
  resourceId: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

const VALID_SERVICE_CATEGORIES = new Set<string>(
  SERVICE_CATEGORIES.filter((c) => c !== 'All')
);

const VALID_PRICING_UNITS = new Set<FlexPricingUnit>([
  'per_seat_month',
  'per_cabin_month',
  'per_workspace_month',
  'per_hour',
  'per_day',
  'on_request',
]);

const VALID_FLEX_AVAILABILITY = new Set<FlexAvailabilityStatus>([
  'Available',
  'Limited Seats',
  'Waitlist',
  'Full / Leased',
]);

const VALID_VERIFICATION = new Set<Dev05VerificationStatus>([
  'Verified',
  'Pending',
  'Needs Review',
]);

const VALID_ARCHIVE = new Set<Dev05ArchiveStatus>(['Active', 'Archived']);

/**
 * First-party authorized TLC commercial walkthrough reels built strictly from
 * repository-committed Owner Authorized project photography (/public/project-media/).
 * Zero fabricated claims or unverified third-party embeds.
 */
export const AUTHORIZED_FIRST_PARTY_REELS: readonly ShortsPlayableReel[] = Object.freeze([
  {
    id: 'tlc-reel-auth-0071',
    title: 'Nyati Enthral · Kharadi Commercial Campus Tour',
    caption: 'Owner-authorized exterior & commercial elevation overview in Kharadi IT corridor, Pune.',
    sourceKind: 'tlc_direct_video',
    provider: 'tlc',
    videoUrl: '/shorts-media/tlc-nyati-enthral-tour.mp4',
    thumbnailUrl: '/project-media/tlc-0071.webp',
    durationSeconds: 6,
    category: 'project-tour',
    propertyId: null,
    propertyCode: null,
    projectId: 'prj-cp-0071',
    projectName: 'Nyati Enthral, Kharadi',
    locality: 'Kharadi',
    rightsBasis: 'Owner Authorized',
    reviewStatus: 'Approved',
    publicationStatus: 'Published',
    playableInFeed: true,
    version: 1,
    submitterId: 'system:tlc-media-desk',
    reviewerId: 'system:tlc-rights-verified',
    createdAt: '2026-12-23T12:00:00.000Z',
    updatedAt: '2026-12-23T12:00:00.000Z',
  },
  {
    id: 'tlc-reel-auth-0237',
    title: 'Gagan Avencia · East Pune Commercial Elevation Reel',
    caption: 'Owner-authorized commercial project showcase in Kharadi, East Pune.',
    sourceKind: 'tlc_direct_video',
    provider: 'tlc',
    videoUrl: '/shorts-media/tlc-gagan-avencia-tour.mp4',
    thumbnailUrl: '/project-media/tlc-0237.webp',
    durationSeconds: 6,
    category: 'project-tour',
    propertyId: null,
    propertyCode: null,
    projectId: 'prj-cp-0237',
    projectName: 'Gagan Avencia',
    locality: 'Kharadi',
    rightsBasis: 'Owner Authorized',
    reviewStatus: 'Approved',
    publicationStatus: 'Published',
    playableInFeed: true,
    version: 1,
    submitterId: 'system:tlc-media-desk',
    reviewerId: 'system:tlc-rights-verified',
    createdAt: '2026-12-23T11:55:00.000Z',
    updatedAt: '2026-12-23T11:55:00.000Z',
  },
]);

export function projectPublicFlexOperator(op: FlexOperator): Omit<
  FlexOperator,
  'contactName' | 'contactPhone' | 'contactEmail'
> {
  const { contactName: _cn, contactPhone: _cp, contactEmail: _ce, ...safe } = op;
  return safe;
}

export function projectPublicFlexWorkspace(ws: FlexWorkspace): FlexWorkspace {
  return {
    ...ws,
    contactName: undefined,
    contactPhone: undefined,
    archiveReason: undefined,
    images: (ws.images ?? []).filter(
      (m) => m.approvedForPublic === true && m.approvalStatus === 'Approved'
    ),
    floorPlans: (ws.floorPlans ?? []).filter(
      (m) => m.approvedForPublic === true && m.approvalStatus === 'Approved'
    ),
  };
}

export function projectPublicServiceVendor(v: CommercialServiceVendor): CommercialServiceVendor {
  return {
    ...v,
    contactName: undefined,
    contactPhone: undefined,
    contactEmail: undefined,
    archiveReason: undefined,
  };
}

export function projectPublicReel(reel: ShortsPlayableReel): ShortsPlayableReel {
  return {
    ...reel,
    submitterId: undefined,
    reviewerId: undefined,
  };
}

function slugify(value: string): string {
  return (
    value
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 80) || 'item'
  );
}

function encodeCursor(updatedAt: string, id: string): string {
  return Buffer.from(JSON.stringify({ u: updatedAt, i: id }), 'utf8').toString('base64url');
}

function decodeCursor(cursor: string): { u: string; i: string } | null {
  try {
    const parsed = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (
      parsed &&
      typeof parsed.u === 'string' &&
      typeof parsed.i === 'string' &&
      parsed.u.length > 0 &&
      parsed.i.length > 0
    ) {
      return { u: parsed.u, i: parsed.i };
    }
    return null;
  } catch {
    return null;
  }
}

const MAX_UPLOAD_DATA_URL_LENGTH = 10 * 1024 * 1024; // ~7.5 MB binary video cap

export function validateReelMediaInput(input: {
  sourceKind: ShortsReelSourceKind;
  videoUrl: string;
  thumbnailUrl?: string;
}): {
  ok: true;
  provider: ShortsReelProvider;
  canonicalVideoUrl: string;
  playableInFeed: boolean;
  thumbnailUrl: string;
} | { ok: false; message: string } {
  const rawUrl = (input.videoUrl || '').trim();
  const thumb = (input.thumbnailUrl || '').trim();
  if (!rawUrl) {
    return { ok: false, message: 'Video file or URL is required.' };
  }
  if (
    thumb &&
    !thumb.startsWith('/project-media/') &&
    !thumb.startsWith('/shorts-media/') &&
    !/^https:\/\/[A-Za-z0-9.-]+(?::\d+)?\//.test(thumb) &&
    !/^data:image\/(?:webp|png|jpeg|jpg);base64,[A-Za-z0-9+/=]+$/.test(thumb)
  ) {
    return { ok: false, message: 'Cover thumbnail must be an approved HTTPS or image data URL.' };
  }

  if (input.sourceKind === 'uploaded_video') {
    if (rawUrl.length > MAX_UPLOAD_DATA_URL_LENGTH) {
      return { ok: false, message: 'Uploaded video exceeds maximum 7.5 MB inline limit.' };
    }
    const isDataVideo = /^data:video\/(?:mp4|webm);base64,[A-Za-z0-9+/=]+$/.test(rawUrl);
    const isHostedVideo =
      /^\/shorts-media\/[A-Za-z0-9._-]+\.(?:mp4|webm)$/.test(rawUrl) ||
      /^https:\/\/[A-Za-z0-9.-]+\/[^\s"'<>]+\.(?:mp4|webm)$/.test(rawUrl);
    if (!isDataVideo && !isHostedVideo) {
      return { ok: false, message: 'Uploaded video must be an MP4 or WebM file.' };
    }
    return {
      ok: true,
      provider: 'tlc',
      canonicalVideoUrl: rawUrl,
      playableInFeed: true,
      thumbnailUrl: thumb,
    };
  }

  if (input.sourceKind === 'tlc_direct_video') {
    if (
      !/^\/shorts-media\/[A-Za-z0-9._-]+\.(?:mp4|webm)$/.test(rawUrl) &&
      !/^https:\/\/(?:www\.)?theleasingcompany\.in\/[^\s"'<>]+\.(?:mp4|webm)$/.test(rawUrl)
    ) {
      return {
        ok: false,
        message: 'TLC direct video must reference an authorized /shorts-media/*.mp4 or *.webm asset.',
      };
    }
    return {
      ok: true,
      provider: 'tlc',
      canonicalVideoUrl: rawUrl,
      playableInFeed: true,
      thumbnailUrl: thumb,
    };
  }

  if (input.sourceKind === 'external_reference') {
    // Allow either direct playable HTTPS mp4/webm OR canonical YouTube/Instagram/Facebook Short/Reel
    if (/^https:\/\/[A-Za-z0-9.-]+\/[^\s"'<>]+\.(?:mp4|webm)$/.test(rawUrl)) {
      return {
        ok: true,
        provider: 'tlc',
        canonicalVideoUrl: rawUrl,
        playableInFeed: true,
        thumbnailUrl: thumb,
      };
    }
    const parsed = parseShortUrl(rawUrl);
    if (parsed.status !== 'recognized') {
      return {
        ok: false,
        message:
          'External reference must be a canonical YouTube Short, Instagram Reel, Facebook Reel, or direct HTTPS MP4/WebM URL.',
      };
    }
    return {
      ok: true,
      provider: parsed.provider as ShortsReelProvider,
      canonicalVideoUrl: parsed.canonicalUrl,
      playableInFeed: false,
      thumbnailUrl: thumb,
    };
  }

  return { ok: false, message: 'Unsupported video source kind.' };
}

function sanitizeOfferings(raw: unknown): FlexWorkspaceOffering[] {
  if (!Array.isArray(raw)) return [];
  const validTypes = new Set<string>(FLEX_WORKSPACE_OFFERING_TYPES);
  const out: FlexWorkspaceOffering[] = [];
  for (const item of raw.slice(0, 12)) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    const type = String(o.type || '').trim() as FlexWorkspaceOfferingType;
    if (!validTypes.has(type)) continue;
    const total = Math.max(0, Math.trunc(Number(o.totalSeatsOrUnits) || 0));
    const avail = Math.max(0, Math.min(total || 100000, Math.trunc(Number(o.availableSeatsOrUnits) || 0)));
    const minP = o.minPrice != null && o.minPrice !== '' && Number(o.minPrice) > 0 ? Number(o.minPrice) : null;
    const maxP = o.maxPrice != null && o.maxPrice !== '' && Number(o.maxPrice) > 0 ? Number(o.maxPrice) : null;
    const unit = VALID_PRICING_UNITS.has(o.pricingUnit as FlexPricingUnit)
      ? (o.pricingUnit as FlexPricingUnit)
      : minP || maxP
        ? 'per_seat_month'
        : 'on_request';
    out.push({
      type,
      totalSeatsOrUnits: total,
      availableSeatsOrUnits: avail,
      minPrice: minP,
      maxPrice: maxP && minP && maxP < minP ? minP : maxP,
      pricingUnit: unit,
      ...(typeof o.notes === 'string' && o.notes.trim() ? { notes: o.notes.trim().slice(0, 240) } : {}),
    });
  }
  return out;
}

function sanitizeMediaList(raw: unknown, defaultKind: 'image' | 'floor_plan', isStaffApproved: boolean): FlexMediaAsset[] {
  if (!Array.isArray(raw)) return [];
  const out: FlexMediaAsset[] = [];
  for (const entry of raw.slice(0, 20)) {
    if (typeof entry === 'string' && entry.trim()) {
      out.push({
        id: `fmedia-${crypto.randomBytes(4).toString('hex')}`,
        url: entry.trim(),
        kind: defaultKind,
        approvalStatus: isStaffApproved ? 'Approved' : 'Pending Review',
        approvedForPublic: isStaffApproved,
      });
    } else if (entry && typeof entry === 'object') {
      const m = entry as Record<string, unknown>;
      const url = typeof m.url === 'string' ? m.url.trim() : '';
      if (!url) continue;
      const approvalStatus =
        m.approvalStatus === 'Approved' || m.approvalStatus === 'Rejected'
          ? m.approvalStatus
          : isStaffApproved
            ? 'Approved'
            : 'Pending Review';
      out.push({
        id: typeof m.id === 'string' && m.id.trim() ? m.id.trim() : `fmedia-${crypto.randomBytes(4).toString('hex')}`,
        url,
        caption: typeof m.caption === 'string' ? m.caption.trim().slice(0, 140) : undefined,
        kind: m.kind === 'floor_plan' ? 'floor_plan' : defaultKind,
        approvalStatus,
        approvedForPublic: approvalStatus === 'Approved' && m.approvedForPublic !== false,
      });
    }
  }
  return out;
}

export interface Dev05DomainRepository {
  // Operators
  listOperators(options?: { includeArchived?: boolean; onlyVerified?: boolean }): Promise<FlexOperator[]>;
  upsertOperator(input: Partial<FlexOperator> & { name: string }, actor: Dev05AuditActor): Promise<FlexOperator>;
  // Workspaces
  listWorkspaces(options?: { includeArchived?: boolean; onlyVerified?: boolean }): Promise<FlexWorkspace[]>;
  getWorkspaceById(id: string): Promise<FlexWorkspace | null>;
  createWorkspace(input: Record<string, unknown>, actor: Dev05AuditActor, canVerify: boolean): Promise<FlexWorkspace>;
  updateWorkspace(id: string, patch: Record<string, unknown>, actor: Dev05AuditActor, canVerify: boolean): Promise<FlexWorkspace | null>;
  setWorkspaceArchiveStatus(id: string, archiveStatus: Dev05ArchiveStatus, reason: string | undefined, actor: Dev05AuditActor): Promise<FlexWorkspace | null>;
  // Shorts Playable Reels
  listPublishedReelsPage(query: {
    limit?: number;
    cursor?: string | null;
    category?: ShortsReelCategory | null;
    projectId?: string | null;
    propertyCode?: string | null;
  }): Promise<{ items: ShortsPlayableReel[]; nextCursor: string | null; totalPublishedCount: number }>;
  listAllReelsForAdmin(limit?: number): Promise<ShortsPlayableReel[]>;
  getReelById(id: string): Promise<ShortsPlayableReel | null>;
  submitReel(
    input: {
      title: string;
      caption?: string;
      sourceKind: ShortsReelSourceKind;
      videoUrl: string;
      thumbnailUrl?: string;
      durationSeconds?: number | null;
      category?: ShortsReelCategory;
      propertyId?: string | null;
      propertyCode?: string | null;
      projectId?: string | null;
      projectName?: string;
      locality?: string;
      rightsBasis?: string;
      autoPublishAsStaff?: boolean;
    },
    actor: Dev05AuditActor
  ): Promise<ShortsPlayableReel>;
  moderateReel(
    id: string,
    action: 'approve' | 'reject' | 'publish' | 'archive' | 'restore' | 'remove',
    options: { rightsBasis?: string; category?: ShortsReelCategory; expectedVersion?: number },
    actor: Dev05AuditActor
  ): Promise<ShortsPlayableReel | null>;
  // Commercial Service Vendors
  listVendors(options?: {
    includeArchived?: boolean;
    onlyVerified?: boolean;
    category?: ServiceCategory | 'All';
    city?: 'Pune' | 'Mumbai' | 'All';
    query?: string;
  }): Promise<CommercialServiceVendor[]>;
  getVendorById(id: string): Promise<CommercialServiceVendor | null>;
  createVendor(input: Record<string, unknown>, actor: Dev05AuditActor, canVerify: boolean): Promise<CommercialServiceVendor>;
  updateVendor(id: string, patch: Record<string, unknown>, actor: Dev05AuditActor, canVerify: boolean): Promise<CommercialServiceVendor | null>;
  setVendorArchiveStatus(id: string, archiveStatus: Dev05ArchiveStatus, reason: string | undefined, actor: Dev05AuditActor): Promise<CommercialServiceVendor | null>;
  // Audit & Summary
  recordAudit(
    actor: Dev05AuditActor,
    action: string,
    resourceType: Dev05AuditRecord['resourceType'],
    resourceId: string,
    metadata?: Record<string, unknown>
  ): Promise<void>;
  listRecentAudits(limit?: number): Promise<Dev05AuditRecord[]>;
  getOperationalSummary(): Promise<Dev05OperationalSummary>;
}

export function createDev05DomainRepository(pool: Pool | null = null): Dev05DomainRepository {
  const memOperators = new Map<string, FlexOperator>();
  const memWorkspaces = new Map<string, FlexWorkspace>();
  const memReels = new Map<string, ShortsPlayableReel>();
  const memVendors = new Map<string, CommercialServiceVendor>();
  const memAudits: Dev05AuditRecord[] = [];

  for (const seed of AUTHORIZED_FIRST_PARTY_REELS) {
    memReels.set(seed.id, { ...seed });
  }

  async function recordAudit(
    actor: Dev05AuditActor,
    action: string,
    resourceType: Dev05AuditRecord['resourceType'],
    resourceId: string,
    metadata: Record<string, unknown> = {}
  ): Promise<void> {
    const now = new Date().toISOString();
    const rec: Dev05AuditRecord = {
      id: `aud-${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`,
      actorId: actor.id,
      actorEmail: actor.email || '',
      actorRole: actor.role,
      action,
      resourceType,
      resourceId,
      metadata,
      createdAt: now,
    };
    memAudits.unshift(rec);
    if (memAudits.length > 300) memAudits.length = 300;
    if (pool) {
      try {
        await pool.query(
          `INSERT INTO public.tlc_audit_logs (actor_id, actor_email, actor_role, action, resource_type, resource_id, metadata, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::timestamptz)`,
          [actor.id, actor.email || '', actor.role, action, resourceType, resourceId, JSON.stringify(metadata), now]
        );
      } catch {
        // Non-fatal in isolated unit test pools without tlc_audit_logs
      }
    }
  }

  async function loadSnapshotsFromPg<T extends { id: string; updatedAt: string }>(
    resourceType: Dev05AuditRecord['resourceType']
  ): Promise<T[] | null> {
    if (!pool) return null;
    try {
      const res = await pool.query<{ snapshot: T }>(
        `SELECT DISTINCT ON (resource_id) (metadata->'snapshot') AS snapshot
         FROM public.tlc_audit_logs
         WHERE resource_type = $1
           AND metadata ? 'snapshot'
         ORDER BY resource_id, id DESC`,
        [resourceType]
      );
      return res.rows.map((r) => r.snapshot).filter((s): s is T => Boolean(s && s.id));
    } catch {
      return null;
    }
  }

  async function loadAllOperatorsRaw(): Promise<FlexOperator[]> {
    const pgRows = await loadSnapshotsFromPg<FlexOperator>('flex_operator');
    if (pgRows) {
      return pgRows.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    }
    return Array.from(memOperators.values()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async function loadAllWorkspacesRaw(): Promise<FlexWorkspace[]> {
    const pgRows = await loadSnapshotsFromPg<FlexWorkspace>('flex_workspace');
    if (pgRows) {
      return pgRows.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    }
    return Array.from(memWorkspaces.values()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async function loadAllReelsRaw(): Promise<ShortsPlayableReel[]> {
    const pgRows = await loadSnapshotsFromPg<ShortsPlayableReel>('shorts_reel');
    if (pgRows) {
      const map = new Map<string, ShortsPlayableReel>();
      for (const seed of AUTHORIZED_FIRST_PARTY_REELS) {
        map.set(seed.id, { ...seed });
      }
      for (const row of pgRows) {
        map.set(row.id, row);
      }
      return Array.from(map.values()).sort((a, b) =>
        b.updatedAt === a.updatedAt ? b.id.localeCompare(a.id) : b.updatedAt.localeCompare(a.updatedAt)
      );
    }
    return Array.from(memReels.values()).sort((a, b) =>
      b.updatedAt === a.updatedAt ? b.id.localeCompare(a.id) : b.updatedAt.localeCompare(a.updatedAt)
    );
  }

  async function loadAllVendorsRaw(): Promise<CommercialServiceVendor[]> {
    const pgRows = await loadSnapshotsFromPg<CommercialServiceVendor>('service_vendor');
    if (pgRows) {
      return pgRows.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    }
    return Array.from(memVendors.values()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async function saveOperatorRaw(op: FlexOperator, _actorId: string): Promise<void> {
    memOperators.set(op.id, op);
  }

  async function saveWorkspaceRaw(ws: FlexWorkspace, _actorId: string): Promise<void> {
    memWorkspaces.set(ws.id, ws);
  }

  async function saveReelRaw(reel: ShortsPlayableReel): Promise<void> {
    memReels.set(reel.id, reel);
  }

  async function saveVendorRaw(vendor: CommercialServiceVendor, _actorId: string): Promise<void> {
    memVendors.set(vendor.id, vendor);
  }

  return {
    recordAudit,

    async listRecentAudits(limit = 50) {
      const cap = Math.min(200, Math.max(1, limit));
      if (pool) {
        try {
          const res = await pool.query<{
            id: string | number;
            actor_id: string;
            actor_email: string | null;
            actor_role: string;
            action: string;
            resource_type: Dev05AuditRecord['resourceType'];
            resource_id: string;
            metadata: Record<string, unknown> | null;
            created_at: Date | string;
          }>(
            `SELECT id, actor_id, actor_email, actor_role, action, resource_type, resource_id,
                    (COALESCE(metadata, '{}'::jsonb) - 'snapshot') AS metadata,
                    created_at
             FROM public.tlc_audit_logs
             WHERE resource_type IN ('flex_operator', 'flex_workspace', 'shorts_reel', 'service_vendor', 'enquiry')
             ORDER BY id DESC
             LIMIT $1`,
            [cap]
          );
          return res.rows.map((r) => ({
            id: `aud-pg-${r.id}`,
            actorId: r.actor_id,
            actorEmail: r.actor_email || '',
            actorRole: r.actor_role,
            action: r.action,
            resourceType: r.resource_type,
            resourceId: r.resource_id,
            metadata: r.metadata || {},
            createdAt:
              r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
          }));
        } catch {
          // Fall back to in-memory audit buffer if query fails
        }
      }
      return memAudits.slice(0, cap).map((a) => {
        const { snapshot: _snap, ...restMeta } = a.metadata || {};
        return { ...a, metadata: restMeta };
      });
    },

    async listOperators(options = {}) {
      const all = await loadAllOperatorsRaw();
      return all.filter((op) => {
        if (!options.includeArchived && op.archiveStatus !== 'Active') return false;
        if (options.onlyVerified && op.verificationStatus !== 'Verified') return false;
        return true;
      });
    },

    async upsertOperator(input, actor) {
      const now = new Date().toISOString();
      const all = await loadAllOperatorsRaw();
      const existing = input.id ? all.find((o) => o.id === input.id) : undefined;
      const name = String(input.name || existing?.name || '').trim();
      if (!name) throw new Error('Operator name is required.');
      const brandName = String(input.brandName ?? existing?.brandName ?? name).trim();
      const id = existing?.id || `flex-op-${slugify(brandName)}-${crypto.randomBytes(3).toString('hex')}`;
      const verificationStatus: Dev05VerificationStatus =
        input.verificationStatus && VALID_VERIFICATION.has(input.verificationStatus)
          ? input.verificationStatus
          : existing?.verificationStatus || 'Pending';
      const archiveStatus: Dev05ArchiveStatus =
        input.archiveStatus && VALID_ARCHIVE.has(input.archiveStatus)
          ? input.archiveStatus
          : existing?.archiveStatus || 'Active';

      const next: FlexOperator = {
        id,
        name,
        brandName,
        canonicalSlug: slugify(brandName),
        hqCity: String(input.hqCity ?? existing?.hqCity ?? 'Pune').trim() || 'Pune',
        operatingLocalities: Array.isArray(input.operatingLocalities)
          ? input.operatingLocalities.map((x) => String(x).trim()).filter(Boolean)
          : existing?.operatingLocalities || [],
        websiteUrl: typeof input.websiteUrl === 'string' ? input.websiteUrl.trim() : existing?.websiteUrl,
        description: typeof input.description === 'string' ? input.description.trim() : existing?.description,
        contactName: typeof input.contactName === 'string' ? input.contactName.trim() : existing?.contactName,
        contactPhone: typeof input.contactPhone === 'string' ? input.contactPhone.trim() : existing?.contactPhone,
        contactEmail: typeof input.contactEmail === 'string' ? input.contactEmail.trim() : existing?.contactEmail,
        verificationStatus,
        archiveStatus,
        createdAt: existing?.createdAt || now,
        updatedAt: now,
      };
      await saveOperatorRaw(next, actor.id);
      await recordAudit(
        actor,
        existing ? 'FLEX_OPERATOR_UPDATED' : 'FLEX_OPERATOR_CREATED',
        'flex_operator',
        next.id,
        { name: next.name, brandName: next.brandName, verificationStatus: next.verificationStatus, archiveStatus: next.archiveStatus, snapshot: next }
      );
      return next;
    },

    async listWorkspaces(options = {}) {
      const all = await loadAllWorkspacesRaw();
      return all.filter((ws) => {
        if (!options.includeArchived && ws.archiveStatus !== 'Active') return false;
        if (options.onlyVerified && ws.verificationStatus !== 'Verified') return false;
        return true;
      });
    },

    async getWorkspaceById(id: string) {
      const all = await loadAllWorkspacesRaw();
      return all.find((w) => w.id === id || w.workspaceCode.toLowerCase() === id.toLowerCase()) ?? null;
    },

    async createWorkspace(input, actor, canVerify) {
      const name = String(input.name || '').trim();
      const locality = String(input.locality || '').trim();
      if (!name || !locality) {
        throw new Error('Workspace name and locality are required.');
      }
      const now = new Date().toISOString();
      const id = `flex-ws-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
      const workspaceCode = `FLX-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      const offerings = sanitizeOfferings(input.offerings);
      const validTypes = new Set<string>(FLEX_WORKSPACE_OFFERING_TYPES);
      const rawTypes = Array.isArray(input.workspaceTypes)
        ? input.workspaceTypes
            .map((t) => String(t).trim() as FlexWorkspaceOfferingType)
            .filter((t) => validTypes.has(t))
        : [];
      const mergedTypes = Array.from(new Set([...rawTypes, ...offerings.map((o) => o.type)]));
      if (mergedTypes.length === 0) mergedTypes.push('Managed Office');

      const totalSeatCapacity = Math.max(
        0,
        Math.trunc(
          Number(input.totalSeatCapacity) ||
            offerings.reduce((acc, o) => acc + o.totalSeatsOrUnits, 0)
        )
      );
      const availableSeats = Math.max(
        0,
        Math.min(
          totalSeatCapacity || 100000,
          Math.trunc(
            input.availableSeats !== undefined
              ? Number(input.availableSeats)
              : offerings.reduce((acc, o) => acc + o.availableSeatsOrUnits, 0)
          )
        )
      );

      const minPrice =
        input.minPrice != null && input.minPrice !== '' && Number(input.minPrice) > 0
          ? Number(input.minPrice)
          : null;
      const rawMax =
        input.maxPrice != null && input.maxPrice !== '' && Number(input.maxPrice) > 0
          ? Number(input.maxPrice)
          : null;
      const maxPrice = rawMax && minPrice && rawMax < minPrice ? minPrice : rawMax;
      const pricingUnit: FlexPricingUnit = VALID_PRICING_UNITS.has(input.pricingUnit as FlexPricingUnit)
        ? (input.pricingUnit as FlexPricingUnit)
        : minPrice || maxPrice
          ? 'per_seat_month'
          : 'on_request';

      const verificationStatus: Dev05VerificationStatus =
        canVerify && VALID_VERIFICATION.has(input.verificationStatus as Dev05VerificationStatus)
          ? (input.verificationStatus as Dev05VerificationStatus)
          : canVerify
            ? 'Verified'
            : 'Pending';

      const availabilityStatus: FlexAvailabilityStatus = VALID_FLEX_AVAILABILITY.has(
        input.availabilityStatus as FlexAvailabilityStatus
      )
        ? (input.availabilityStatus as FlexAvailabilityStatus)
        : 'Available';

      const ws: FlexWorkspace = {
        id,
        workspaceCode,
        name,
        operatorId: typeof input.operatorId === 'string' && input.operatorId.trim() ? input.operatorId.trim() : null,
        operatorName: String(input.operatorName || input.brandName || '').trim(),
        brandName: String(input.brandName || input.operatorName || '').trim(),
        projectId: typeof input.projectId === 'string' && input.projectId.trim() ? input.projectId.trim() : null,
        projectName: String(input.projectName || name).trim(),
        linkedPropertyId:
          typeof input.linkedPropertyId === 'string' && input.linkedPropertyId.trim()
            ? input.linkedPropertyId.trim()
            : null,
        linkedPropertyCode:
          typeof input.linkedPropertyCode === 'string' && input.linkedPropertyCode.trim()
            ? input.linkedPropertyCode.trim()
            : null,
        city: input.city === 'Mumbai' ? 'Mumbai' : 'Pune',
        locality,
        workspaceTypes: mergedTypes,
        offerings,
        totalSeatCapacity,
        availableSeats,
        minPrice,
        maxPrice,
        pricingUnit,
        areaSqFt: input.areaSqFt != null && Number(input.areaSqFt) > 0 ? Number(input.areaSqFt) : null,
        cabinsCount: input.cabinsCount != null && Number(input.cabinsCount) >= 0 ? Math.trunc(Number(input.cabinsCount)) : null,
        meetingRoomsCount:
          input.meetingRoomsCount != null && Number(input.meetingRoomsCount) >= 0
            ? Math.trunc(Number(input.meetingRoomsCount))
            : null,
        amenities: Array.isArray(input.amenities)
          ? input.amenities.map((a) => String(a).trim()).filter(Boolean).slice(0, 30)
          : [],
        operatingHours: String(input.operatingHours || 'Mon–Sat · 09:00 – 21:00 IST').trim(),
        images: sanitizeMediaList(input.images, 'image', canVerify),
        floorPlans: sanitizeMediaList(input.floorPlans, 'floor_plan', canVerify),
        description: typeof input.description === 'string' ? input.description.trim().slice(0, 1200) : undefined,
        contactName: typeof input.contactName === 'string' ? input.contactName.trim() : undefined,
        contactPhone: typeof input.contactPhone === 'string' ? input.contactPhone.trim() : undefined,
        availabilityStatus,
        verificationStatus,
        archiveStatus: 'Active',
        version: 1,
        sourceKind: 'flex_workspace',
        createdAt: now,
        updatedAt: now,
      };
      await saveWorkspaceRaw(ws, actor.id);
      await recordAudit(actor, 'FLEX_WORKSPACE_CREATED', 'flex_workspace', ws.id, {
        workspaceCode: ws.workspaceCode,
        name: ws.name,
        locality: ws.locality,
        totalSeatCapacity: ws.totalSeatCapacity,
        availableSeats: ws.availableSeats,
        verificationStatus: ws.verificationStatus,
        snapshot: ws,
      });
      return ws;
    },

    async updateWorkspace(id, patch, actor, canVerify) {
      const existing = await this.getWorkspaceById(id);
      if (!existing) return null;
      const now = new Date().toISOString();
      const offerings = patch.offerings !== undefined ? sanitizeOfferings(patch.offerings) : existing.offerings;
      const validTypes = new Set<string>(FLEX_WORKSPACE_OFFERING_TYPES);
      const workspaceTypes =
        patch.workspaceTypes !== undefined && Array.isArray(patch.workspaceTypes)
          ? Array.from(
              new Set([
                ...patch.workspaceTypes
                  .map((t) => String(t).trim() as FlexWorkspaceOfferingType)
                  .filter((t) => validTypes.has(t)),
                ...offerings.map((o) => o.type),
              ])
            )
          : existing.workspaceTypes;

      const totalSeatCapacity =
        patch.totalSeatCapacity !== undefined
          ? Math.max(0, Math.trunc(Number(patch.totalSeatCapacity) || 0))
          : existing.totalSeatCapacity;
      const availableSeats =
        patch.availableSeats !== undefined
          ? Math.max(0, Math.min(totalSeatCapacity || 100000, Math.trunc(Number(patch.availableSeats) || 0)))
          : Math.min(totalSeatCapacity || 100000, existing.availableSeats);

      const minPrice =
        patch.minPrice !== undefined
          ? patch.minPrice != null && patch.minPrice !== '' && Number(patch.minPrice) > 0
            ? Number(patch.minPrice)
            : null
          : existing.minPrice;
      const rawMax =
        patch.maxPrice !== undefined
          ? patch.maxPrice != null && patch.maxPrice !== '' && Number(patch.maxPrice) > 0
            ? Number(patch.maxPrice)
            : null
          : existing.maxPrice;
      const maxPrice = rawMax && minPrice && rawMax < minPrice ? minPrice : rawMax;
      const pricingUnit: FlexPricingUnit =
        patch.pricingUnit !== undefined && VALID_PRICING_UNITS.has(patch.pricingUnit as FlexPricingUnit)
          ? (patch.pricingUnit as FlexPricingUnit)
          : existing.pricingUnit;

      const availabilityStatus: FlexAvailabilityStatus =
        patch.availabilityStatus !== undefined &&
        VALID_FLEX_AVAILABILITY.has(patch.availabilityStatus as FlexAvailabilityStatus)
          ? (patch.availabilityStatus as FlexAvailabilityStatus)
          : existing.availabilityStatus;

      const verificationStatus: Dev05VerificationStatus =
        canVerify &&
        patch.verificationStatus !== undefined &&
        VALID_VERIFICATION.has(patch.verificationStatus as Dev05VerificationStatus)
          ? (patch.verificationStatus as Dev05VerificationStatus)
          : existing.verificationStatus;

      const next: FlexWorkspace = {
        ...existing,
        name: typeof patch.name === 'string' && patch.name.trim() ? patch.name.trim() : existing.name,
        operatorId:
          patch.operatorId !== undefined
            ? typeof patch.operatorId === 'string' && patch.operatorId.trim()
              ? patch.operatorId.trim()
              : null
            : existing.operatorId,
        operatorName:
          typeof patch.operatorName === 'string' ? patch.operatorName.trim() : existing.operatorName,
        brandName: typeof patch.brandName === 'string' ? patch.brandName.trim() : existing.brandName,
        projectId:
          patch.projectId !== undefined
            ? typeof patch.projectId === 'string' && patch.projectId.trim()
              ? patch.projectId.trim()
              : null
            : existing.projectId,
        projectName:
          typeof patch.projectName === 'string' && patch.projectName.trim()
            ? patch.projectName.trim()
            : existing.projectName,
        city: patch.city === 'Mumbai' ? 'Mumbai' : patch.city === 'Pune' ? 'Pune' : existing.city,
        locality:
          typeof patch.locality === 'string' && patch.locality.trim()
            ? patch.locality.trim()
            : existing.locality,
        workspaceTypes: workspaceTypes.length > 0 ? workspaceTypes : existing.workspaceTypes,
        offerings,
        totalSeatCapacity,
        availableSeats,
        minPrice,
        maxPrice,
        pricingUnit,
        areaSqFt:
          patch.areaSqFt !== undefined
            ? patch.areaSqFt != null && Number(patch.areaSqFt) > 0
              ? Number(patch.areaSqFt)
              : null
            : existing.areaSqFt,
        cabinsCount:
          patch.cabinsCount !== undefined
            ? patch.cabinsCount != null && Number(patch.cabinsCount) >= 0
              ? Math.trunc(Number(patch.cabinsCount))
              : null
            : existing.cabinsCount,
        meetingRoomsCount:
          patch.meetingRoomsCount !== undefined
            ? patch.meetingRoomsCount != null && Number(patch.meetingRoomsCount) >= 0
              ? Math.trunc(Number(patch.meetingRoomsCount))
              : null
            : existing.meetingRoomsCount,
        amenities:
          patch.amenities !== undefined && Array.isArray(patch.amenities)
            ? patch.amenities.map((a) => String(a).trim()).filter(Boolean).slice(0, 30)
            : existing.amenities,
        operatingHours:
          typeof patch.operatingHours === 'string' && patch.operatingHours.trim()
            ? patch.operatingHours.trim()
            : existing.operatingHours,
        images:
          patch.images !== undefined ? sanitizeMediaList(patch.images, 'image', canVerify) : existing.images,
        floorPlans:
          patch.floorPlans !== undefined
            ? sanitizeMediaList(patch.floorPlans, 'floor_plan', canVerify)
            : existing.floorPlans,
        description:
          patch.description !== undefined
            ? typeof patch.description === 'string'
              ? patch.description.trim().slice(0, 1200)
              : undefined
            : existing.description,
        contactName:
          patch.contactName !== undefined
            ? typeof patch.contactName === 'string'
              ? patch.contactName.trim()
              : undefined
            : existing.contactName,
        contactPhone:
          patch.contactPhone !== undefined
            ? typeof patch.contactPhone === 'string'
              ? patch.contactPhone.trim()
              : undefined
            : existing.contactPhone,
        availabilityStatus,
        verificationStatus,
        version: existing.version + 1,
        updatedAt: now,
      };
      await saveWorkspaceRaw(next, actor.id);
      await recordAudit(actor, 'FLEX_WORKSPACE_UPDATED', 'flex_workspace', next.id, {
        workspaceCode: next.workspaceCode,
        availableSeats: next.availableSeats,
        totalSeatCapacity: next.totalSeatCapacity,
        availabilityStatus: next.availabilityStatus,
        verificationStatus: next.verificationStatus,
        version: next.version,
        snapshot: next,
      });
      return next;
    },

    async setWorkspaceArchiveStatus(id, archiveStatus, reason, actor) {
      const existing = await this.getWorkspaceById(id);
      if (!existing) return null;
      const now = new Date().toISOString();
      const next: FlexWorkspace = {
        ...existing,
        archiveStatus,
        archiveReason: archiveStatus === 'Archived' ? reason?.trim() || 'Archived by TLC staff' : undefined,
        version: existing.version + 1,
        updatedAt: now,
      };
      await saveWorkspaceRaw(next, actor.id);
      await recordAudit(
        actor,
        archiveStatus === 'Archived' ? 'FLEX_WORKSPACE_ARCHIVED' : 'FLEX_WORKSPACE_RESTORED',
        'flex_workspace',
        next.id,
        { workspaceCode: next.workspaceCode, reason: next.archiveReason ?? null, version: next.version, snapshot: next }
      );
      return next;
    },

    async listPublishedReelsPage(query) {
      const limit = Math.min(24, Math.max(1, Math.trunc(Number(query.limit) || 12)));
      const all = await loadAllReelsRaw();
      const published = all.filter((r) => {
        if (r.publicationStatus !== 'Published' || r.reviewStatus !== 'Approved') return false;
        if (query.category && r.category !== query.category) return false;
        if (query.projectId && r.projectId?.toLowerCase() !== query.projectId.toLowerCase()) return false;
        if (query.propertyCode && r.propertyCode?.toLowerCase() !== query.propertyCode.toLowerCase()) return false;
        return true;
      });
      const totalPublishedCount = published.length;

      let startIdx = 0;
      if (query.cursor) {
        const decoded = decodeCursor(query.cursor);
        if (!decoded) throw new Error('INVALID_REEL_CURSOR');
        const foundIdx = published.findIndex(
          (r) =>
            r.updatedAt < decoded.u ||
            (r.updatedAt === decoded.u && r.id.localeCompare(decoded.i) < 0)
        );
        if (foundIdx === -1) {
          return { items: [], nextCursor: null, totalPublishedCount };
        }
        startIdx = foundIdx;
      }

      const slice = published.slice(startIdx, startIdx + limit);
      const hasMore = startIdx + limit < published.length;
      const last = slice[slice.length - 1];
      const nextCursor = hasMore && last ? encodeCursor(last.updatedAt, last.id) : null;
      return {
        items: slice.map(projectPublicReel),
        nextCursor,
        totalPublishedCount,
      };
    },

    async listAllReelsForAdmin(limit = 250) {
      const all = await loadAllReelsRaw();
      return all
        .filter((r) => r.publicationStatus !== 'Removed')
        .slice(0, Math.min(500, Math.max(1, limit)));
    },

    async getReelById(id: string) {
      const all = await loadAllReelsRaw();
      return all.find((r) => r.id === id) ?? null;
    },

    async submitReel(input, actor) {
      const title = String(input.title || '').trim();
      if (!title || title.length < 3) {
        throw new Error('Reel title (at least 3 characters) is required.');
      }
      const mediaCheck = validateReelMediaInput({
        sourceKind: input.sourceKind,
        videoUrl: input.videoUrl,
        thumbnailUrl: input.thumbnailUrl,
      });
      if (!mediaCheck.ok) {
        throw new Error(mediaCheck.message);
      }
      const validCats = new Set<string>(SHORTS_REEL_CATEGORIES);
      const category: ShortsReelCategory =
        input.category && validCats.has(input.category) ? input.category : 'project-tour';

      const now = new Date().toISOString();
      const id = `tlc-reel-${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`;
      const autoApprove = input.autoPublishAsStaff === true;
      const reel: ShortsPlayableReel = {
        id,
        title: title.slice(0, 140),
        caption: typeof input.caption === 'string' ? input.caption.trim().slice(0, 400) : undefined,
        sourceKind: input.sourceKind,
        provider: mediaCheck.provider,
        videoUrl: mediaCheck.canonicalVideoUrl,
        thumbnailUrl: mediaCheck.thumbnailUrl,
        durationSeconds:
          input.durationSeconds != null && Number(input.durationSeconds) > 0
            ? Math.min(180, Math.round(Number(input.durationSeconds)))
            : null,
        category,
        propertyId: input.propertyId || null,
        propertyCode: input.propertyCode || null,
        projectId: input.projectId || null,
        projectName: String(input.projectName || '').trim(),
        locality: String(input.locality || 'Pune').trim(),
        rightsBasis: String(input.rightsBasis || 'Owner Authorized').trim(),
        reviewStatus: autoApprove ? 'Approved' : 'Pending Review',
        publicationStatus: autoApprove ? 'Published' : 'Draft',
        playableInFeed: mediaCheck.playableInFeed,
        version: 1,
        submitterId: actor.id,
        reviewerId: autoApprove ? actor.id : null,
        createdAt: now,
        updatedAt: now,
      };
      await saveReelRaw(reel);
      await recordAudit(actor, autoApprove ? 'SHORTS_REEL_PUBLISHED' : 'SHORTS_REEL_SUBMITTED', 'shorts_reel', reel.id, {
        title: reel.title,
        sourceKind: reel.sourceKind,
        provider: reel.provider,
        category: reel.category,
        projectId: reel.projectId,
        propertyCode: reel.propertyCode,
        snapshot: reel,
      });
      return reel;
    },

    async moderateReel(id, action, options, actor) {
      const existing = await this.getReelById(id);
      if (!existing) return null;
      if (
        options.expectedVersion !== undefined &&
        options.expectedVersion !== existing.version
      ) {
        throw new Error('STALE_REEL_VERSION');
      }
      const now = new Date().toISOString();
      let reviewStatus: ShortsReelReviewStatus = existing.reviewStatus;
      let publicationStatus: ShortsReelPublicationStatus = existing.publicationStatus;

      switch (action) {
        case 'approve':
          reviewStatus = 'Approved';
          break;
        case 'reject':
          reviewStatus = 'Rejected';
          publicationStatus = 'Draft';
          break;
        case 'publish':
          reviewStatus = 'Approved';
          publicationStatus = 'Published';
          break;
        case 'archive':
          publicationStatus = 'Archived';
          break;
        case 'restore':
          publicationStatus = reviewStatus === 'Approved' ? 'Published' : 'Draft';
          break;
        case 'remove':
          publicationStatus = 'Removed';
          break;
      }

      const validCats = new Set<string>(SHORTS_REEL_CATEGORIES);
      const next: ShortsPlayableReel = {
        ...existing,
        reviewStatus,
        publicationStatus,
        rightsBasis:
          typeof options.rightsBasis === 'string' && options.rightsBasis.trim()
            ? options.rightsBasis.trim()
            : existing.rightsBasis,
        category:
          options.category && validCats.has(options.category) ? options.category : existing.category,
        reviewerId: actor.id,
        version: existing.version + 1,
        updatedAt: now,
      };
      await saveReelRaw(next);
      await recordAudit(actor, `SHORTS_REEL_${action.toUpperCase()}`, 'shorts_reel', next.id, {
        title: next.title,
        reviewStatus: next.reviewStatus,
        publicationStatus: next.publicationStatus,
        version: next.version,
        snapshot: next,
      });
      return next;
    },

    async listVendors(options = {}) {
      const all = await loadAllVendorsRaw();
      const q = (options.query || '').trim().toLowerCase();
      return all.filter((v) => {
        if (!options.includeArchived && v.archiveStatus !== 'Active') return false;
        if (options.onlyVerified && v.verificationStatus !== 'Verified') return false;
        if (options.category && options.category !== 'All' && !v.categories.includes(options.category)) {
          return false;
        }
        if (options.city && options.city !== 'All' && !v.cities.includes(options.city)) {
          return false;
        }
        if (!q) return true;
        const hay = [
          v.companyName,
          v.brandName,
          v.description,
          ...v.categories,
          ...v.serviceAreas,
          ...v.deliverables,
        ]
          .join(' ')
          .toLowerCase();
        return hay.includes(q);
      });
    },

    async getVendorById(id: string) {
      const all = await loadAllVendorsRaw();
      return all.find((v) => v.id === id || v.vendorCode.toLowerCase() === id.toLowerCase()) ?? null;
    },

    async createVendor(input, actor, canVerify) {
      const companyName = String(input.companyName || '').trim();
      if (!companyName) throw new Error('Vendor company name is required.');
      const rawCats = Array.isArray(input.categories)
        ? input.categories
            .map((c) => String(c).trim() as ServiceCategory)
            .filter((c) => VALID_SERVICE_CATEGORIES.has(c))
        : [];
      if (rawCats.length === 0) {
        throw new Error('At least one approved commercial service category is required.');
      }
      const cities: Array<'Pune' | 'Mumbai'> = Array.isArray(input.cities)
        ? (input.cities.filter((c) => c === 'Pune' || c === 'Mumbai') as Array<'Pune' | 'Mumbai'>)
        : ['Pune'];
      if (cities.length === 0) cities.push('Pune');

      const now = new Date().toISOString();
      const id = `srv-vnd-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
      const vendorCode = `VND-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      const verificationStatus: Dev05VerificationStatus =
        canVerify && VALID_VERIFICATION.has(input.verificationStatus as Dev05VerificationStatus)
          ? (input.verificationStatus as Dev05VerificationStatus)
          : canVerify
            ? 'Verified'
            : 'Pending';

      const vendor: CommercialServiceVendor = {
        id,
        vendorCode,
        companyName,
        brandName: String(input.brandName || companyName).trim(),
        categories: Array.from(new Set(rawCats)),
        serviceAreas: Array.isArray(input.serviceAreas)
          ? input.serviceAreas.map((a) => String(a).trim()).filter(Boolean)
          : cities,
        cities: Array.from(new Set(cities)),
        description: String(input.description || '').trim().slice(0, 1000),
        deliverables: Array.isArray(input.deliverables)
          ? input.deliverables.map((d) => String(d).trim()).filter(Boolean).slice(0, 16)
          : [],
        minProjectSqFt:
          input.minProjectSqFt != null && Number(input.minProjectSqFt) > 0
            ? Math.trunc(Number(input.minProjectSqFt))
            : null,
        indicativeRateLabel:
          typeof input.indicativeRateLabel === 'string' && input.indicativeRateLabel.trim()
            ? input.indicativeRateLabel.trim().slice(0, 120)
            : undefined,
        slaSummary:
          typeof input.slaSummary === 'string' && input.slaSummary.trim()
            ? input.slaSummary.trim().slice(0, 160)
            : undefined,
        completedProjectsCount:
          input.completedProjectsCount != null && Number(input.completedProjectsCount) >= 0
            ? Math.trunc(Number(input.completedProjectsCount))
            : null,
        contactName: typeof input.contactName === 'string' ? input.contactName.trim() : undefined,
        contactPhone: typeof input.contactPhone === 'string' ? input.contactPhone.trim() : undefined,
        contactEmail: typeof input.contactEmail === 'string' ? input.contactEmail.trim() : undefined,
        verificationStatus,
        archiveStatus: 'Active',
        version: 1,
        createdAt: now,
        updatedAt: now,
      };
      await saveVendorRaw(vendor, actor.id);
      await recordAudit(actor, 'SERVICE_VENDOR_CREATED', 'service_vendor', vendor.id, {
        vendorCode: vendor.vendorCode,
        companyName: vendor.companyName,
        categories: vendor.categories,
        verificationStatus: vendor.verificationStatus,
        snapshot: vendor,
      });
      return vendor;
    },

    async updateVendor(id, patch, actor, canVerify) {
      const existing = await this.getVendorById(id);
      if (!existing) return null;
      const now = new Date().toISOString();
      const rawCats =
        patch.categories !== undefined && Array.isArray(patch.categories)
          ? patch.categories
              .map((c) => String(c).trim() as ServiceCategory)
              .filter((c) => VALID_SERVICE_CATEGORIES.has(c))
          : existing.categories;
      const cities: Array<'Pune' | 'Mumbai'> =
        patch.cities !== undefined && Array.isArray(patch.cities)
          ? (patch.cities.filter((c) => c === 'Pune' || c === 'Mumbai') as Array<'Pune' | 'Mumbai'>)
          : existing.cities;

      const verificationStatus: Dev05VerificationStatus =
        canVerify &&
        patch.verificationStatus !== undefined &&
        VALID_VERIFICATION.has(patch.verificationStatus as Dev05VerificationStatus)
          ? (patch.verificationStatus as Dev05VerificationStatus)
          : existing.verificationStatus;

      const next: CommercialServiceVendor = {
        ...existing,
        companyName:
          typeof patch.companyName === 'string' && patch.companyName.trim()
            ? patch.companyName.trim()
            : existing.companyName,
        brandName:
          typeof patch.brandName === 'string' && patch.brandName.trim()
            ? patch.brandName.trim()
            : existing.brandName,
        categories: rawCats.length > 0 ? Array.from(new Set(rawCats)) : existing.categories,
        cities: cities.length > 0 ? Array.from(new Set(cities)) : existing.cities,
        serviceAreas:
          patch.serviceAreas !== undefined && Array.isArray(patch.serviceAreas)
            ? patch.serviceAreas.map((a) => String(a).trim()).filter(Boolean)
            : existing.serviceAreas,
        description:
          typeof patch.description === 'string'
            ? patch.description.trim().slice(0, 1000)
            : existing.description,
        deliverables:
          patch.deliverables !== undefined && Array.isArray(patch.deliverables)
            ? patch.deliverables.map((d) => String(d).trim()).filter(Boolean).slice(0, 16)
            : existing.deliverables,
        minProjectSqFt:
          patch.minProjectSqFt !== undefined
            ? patch.minProjectSqFt != null && Number(patch.minProjectSqFt) > 0
              ? Math.trunc(Number(patch.minProjectSqFt))
              : null
            : existing.minProjectSqFt,
        indicativeRateLabel:
          patch.indicativeRateLabel !== undefined
            ? typeof patch.indicativeRateLabel === 'string' && patch.indicativeRateLabel.trim()
              ? patch.indicativeRateLabel.trim().slice(0, 120)
              : undefined
            : existing.indicativeRateLabel,
        slaSummary:
          patch.slaSummary !== undefined
            ? typeof patch.slaSummary === 'string' && patch.slaSummary.trim()
              ? patch.slaSummary.trim().slice(0, 160)
              : undefined
            : existing.slaSummary,
        contactName:
          patch.contactName !== undefined
            ? typeof patch.contactName === 'string'
              ? patch.contactName.trim()
              : undefined
            : existing.contactName,
        contactPhone:
          patch.contactPhone !== undefined
            ? typeof patch.contactPhone === 'string'
              ? patch.contactPhone.trim()
              : undefined
            : existing.contactPhone,
        contactEmail:
          patch.contactEmail !== undefined
            ? typeof patch.contactEmail === 'string'
              ? patch.contactEmail.trim()
              : undefined
            : existing.contactEmail,
        verificationStatus,
        version: existing.version + 1,
        updatedAt: now,
      };
      await saveVendorRaw(next, actor.id);
      await recordAudit(actor, 'SERVICE_VENDOR_UPDATED', 'service_vendor', next.id, {
        vendorCode: next.vendorCode,
        companyName: next.companyName,
        verificationStatus: next.verificationStatus,
        version: next.version,
        snapshot: next,
      });
      return next;
    },

    async setVendorArchiveStatus(id, archiveStatus, reason, actor) {
      const existing = await this.getVendorById(id);
      if (!existing) return null;
      const now = new Date().toISOString();
      const next: CommercialServiceVendor = {
        ...existing,
        archiveStatus,
        archiveReason: archiveStatus === 'Archived' ? reason?.trim() || 'Archived by TLC staff' : undefined,
        version: existing.version + 1,
        updatedAt: now,
      };
      await saveVendorRaw(next, actor.id);
      await recordAudit(
        actor,
        archiveStatus === 'Archived' ? 'SERVICE_VENDOR_ARCHIVED' : 'SERVICE_VENDOR_RESTORED',
        'service_vendor',
        next.id,
        { vendorCode: next.vendorCode, reason: next.archiveReason ?? null, version: next.version, snapshot: next }
      );
      return next;
    },

    async getOperationalSummary() {
      const [ops, wss, reels, vendors] = await Promise.all([
        loadAllOperatorsRaw(),
        loadAllWorkspacesRaw(),
        loadAllReelsRaw(),
        loadAllVendorsRaw(),
      ]);
      const activeReels = reels.filter((r) => r.publicationStatus !== 'Removed');
      return {
        counts: {
          operatorsTotal: ops.length,
          operatorsVerifiedActive: ops.filter(
            (o) => o.archiveStatus === 'Active' && o.verificationStatus === 'Verified'
          ).length,
          workspacesTotal: wss.length,
          workspacesPublicLive: wss.filter(
            (w) =>
              w.archiveStatus === 'Active' &&
              w.verificationStatus === 'Verified' &&
              w.availabilityStatus !== 'Full / Leased'
          ).length,
          workspacesArchived: wss.filter((w) => w.archiveStatus === 'Archived').length,
          reelsTotal: activeReels.length,
          reelsPublishedPlayable: activeReels.filter(
            (r) =>
              r.publicationStatus === 'Published' &&
              r.reviewStatus === 'Approved' &&
              r.playableInFeed
          ).length,
          reelsPendingModeration: activeReels.filter((r) => r.reviewStatus === 'Pending Review').length,
          vendorsTotal: vendors.length,
          vendorsVerifiedActive: vendors.filter(
            (v) => v.archiveStatus === 'Active' && v.verificationStatus === 'Verified'
          ).length,
          vendorsArchived: vendors.filter((v) => v.archiveStatus === 'Archived').length,
        },
        generatedAt: new Date().toISOString(),
      };
    },
  };
}
