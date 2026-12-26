import crypto from 'node:crypto';
import express, { type RequestHandler, type Router } from 'express';
import type { Pool } from 'pg';
import {
  UserRole,
  type DirectoryProject,
  type EnquiryKind,
  type EnquiryStatus,
  type PropertyEnquiry,
  type PropertyItem,
} from '../src/types/tlc.js';
import type {
  FlexWorkspaceOfferingType,
  ShortsReelCategory,
  ShortsReelSourceKind,
} from '../src/types/dev05.js';
import {
  SERVICE_TRACKS,
  type ServiceCategory,
} from '../src/utils/deskEnquiryTargets.js';
import {
  deriveFlexWorkspaceFromProperty,
  filterFlexWorkspaces,
} from '../src/utils/flexWorkspaceUtils.js';
import { normalizeIndianMobileDigits } from '../src/utils/flexServiceEnquiry.js';
import type { TlcDataRepository } from './db.js';
import { canSubmitEnquiry } from './enquiryIngressPolicy.js';
import type { MasterSheetService } from './masterSheet.js';
import {
  isApprovalRole,
  isStaffRole,
  type AuthenticatedPrincipal,
} from './roles.js';
import {
  createDev05DomainRepository,
  projectPublicFlexOperator,
  projectPublicFlexWorkspace,
  projectPublicServiceVendor,
  type Dev05AuditActor,
  type Dev05DomainRepository,
} from './dev05DomainRepository.js';

export interface Dev05DomainRouteDeps {
  pool: Pool | null;
  db: TlcDataRepository;
  publicDb: TlcDataRepository;
  masterSheet?: MasterSheetService;
  requirePermission: (
    predicate: (principal: AuthenticatedPrincipal) => boolean,
    forbiddenMessage?: string
  ) => RequestHandler;
  repo?: Dev05DomainRepository;
}

function actorFromPrincipal(p: AuthenticatedPrincipal): Dev05AuditActor {
  return {
    id: p.id,
    email: p.email || '',
    role: p.role,
  };
}

export function createDev05DomainRouter(deps: Dev05DomainRouteDeps): Router {
  const router = express.Router();
  const repo = deps.repo ?? createDev05DomainRepository(deps.pool);
  const { db, publicDb, masterSheet, requirePermission } = deps;

  const requireActiveStaff = requirePermission(
    (p) => p.tokenVerified === true && p.status === 'Active' && isStaffRole(p.role),
    'Active authenticated TLC staff session required.'
  );

  const requireApprovalStaff = requirePermission(
    (p) => p.tokenVerified === true && p.status === 'Active' && isApprovalRole(p.role),
    'Active TLC Admin or Super Admin approval authority required.'
  );

  const requireReelContributor = requirePermission(
    (p) =>
      p.tokenVerified === true &&
      p.status === 'Active' &&
      [
        UserRole.OWNER,
        UserRole.BROKER,
        UserRole.DEVELOPER,
        UserRole.ADMIN,
        UserRole.SUPER_ADMIN,
      ].includes(p.role),
    'Active authenticated Owner, Broker, Developer, or TLC Admin account required.'
  );

  const requireEnquiryUser = requirePermission(
    canSubmitEnquiry,
    'An active authenticated TLC account is required to submit enquiries.'
  );

  async function resolveCommercialAssociation(input: {
    propertyIdOrCode?: string;
    projectId?: string;
  }): Promise<{
    property: PropertyItem | null;
    project: DirectoryProject | null;
  }> {
    let property: PropertyItem | null = null;
    let project: DirectoryProject | null = null;

    if (input.propertyIdOrCode?.trim()) {
      const found = await db.getPropertyByIdOrCode(input.propertyIdOrCode.trim()).catch(() => null);
      if (!found || found.portfolio !== 'Commercial') {
        throw new Error('Associated commercial property was not found.');
      }
      property = found;
    }

    const targetProjectId = input.projectId?.trim() || property?.projectId?.trim() || '';
    if (targetProjectId) {
      const stored = await db.listProjects().catch(() => [] as DirectoryProject[]);
      project =
        stored.find(
          (p) => p.id === targetProjectId || p.id.toLowerCase() === targetProjectId.toLowerCase()
        ) ?? null;
      if (!project && masterSheet?.isConfigured() && masterSheet.isAuthorizedSheet()) {
        const live = await masterSheet.fetchActiveProjects(false).catch(() => null);
        project =
          live?.projects.find(
            (p) => p.id === targetProjectId || p.id.toLowerCase() === targetProjectId.toLowerCase()
          ) ?? null;
      }
      if (input.projectId?.trim() && (!project || project.division !== 'Commercial')) {
        throw new Error('Associated commercial project was not found.');
      }
    }
    return { property, project };
  }

  const publicDev05Cache = new Map<string, { epochKey: string; expiresAt: number; payload: unknown }>();
  const PUBLIC_DEV05_CACHE_MAX = 100;
  let dev05LocalEpoch = 1;

  function readDev05EpochKey(): string {
    const propEpoch =
      typeof publicDb.getEgressCacheEpoch === 'function'
        ? String(publicDb.getEgressCacheEpoch('properties'))
        : 'mem';
    return `${dev05LocalEpoch}:${propEpoch}`;
  }

  function getCachedDev05<T>(key: string): T | undefined {
    const entry = publicDev05Cache.get(key);
    if (!entry) return undefined;
    if (entry.epochKey !== readDev05EpochKey() || Date.now() >= entry.expiresAt) {
      publicDev05Cache.delete(key);
      return undefined;
    }
    publicDev05Cache.delete(key);
    publicDev05Cache.set(key, entry);
    return entry.payload as T;
  }

  function setCachedDev05(key: string, payload: unknown, ttlMs: number, expectedEpoch: string): void {
    if (readDev05EpochKey() !== expectedEpoch) return;
    if (publicDev05Cache.size >= PUBLIC_DEV05_CACHE_MAX) {
      const oldest = publicDev05Cache.keys().next().value;
      if (oldest !== undefined) publicDev05Cache.delete(oldest);
    }
    publicDev05Cache.set(key, {
      epochKey: expectedEpoch,
      expiresAt: Date.now() + ttlMs,
      payload,
    });
  }

  router.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS') {
      dev05LocalEpoch += 1;
      publicDev05Cache.clear();
      res.on('finish', () => {
        dev05LocalEpoch += 1;
        publicDev05Cache.clear();
      });
    }
    next();
  });

  // =========================================================================
  // 1. PUBLIC FLEX & COWORKING DISCOVERY
  // =========================================================================
  router.get('/flex/operators', async (_req, res) => {
    res.set('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    try {
      const cacheKey = 'flex:operators';
      const cached = getCachedDev05<Record<string, unknown>>(cacheKey);
      if (cached) {
        res.json(cached);
        return;
      }
      const epoch = readDev05EpochKey();
      const items = await repo.listOperators({ includeArchived: false, onlyVerified: true });
      const payload = { ok: true, count: items.length, items: items.map(projectPublicFlexOperator) };
      setCachedDev05(cacheKey, payload, 120_000, epoch);
      res.json(payload);
    } catch {
      res.set('Cache-Control', 'no-store');
      res.status(503).json({ ok: false, code: 'FLEX_OPERATORS_UNAVAILABLE' });
    }
  });

  router.get('/flex/workspaces', async (req, res) => {
    res.set('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    try {
      const typeFilter =
        typeof req.query.type === 'string' && req.query.type.trim()
          ? (req.query.type.trim() as 'All' | FlexWorkspaceOfferingType)
          : 'All';
      const locationFilter =
        typeof req.query.locality === 'string' && req.query.locality.trim()
          ? req.query.locality.trim()
          : 'All';
      const cityFilter =
        req.query.city === 'Pune' || req.query.city === 'Mumbai' ? req.query.city : 'All';
      const searchQuery = typeof req.query.q === 'string' ? req.query.q : '';
      const seatsNeeded = req.query.minSeats ? Math.max(1, Number(req.query.minSeats) || 1) : 1;
      const maxBudget =
        req.query.maxBudget && Number(req.query.maxBudget) > 0
          ? Number(req.query.maxBudget)
          : null;
      const cacheKey = `flex:ws:${typeFilter}:${locationFilter}:${cityFilter}:${searchQuery.trim().toLowerCase()}:${seatsNeeded}:${maxBudget ?? ''}`;
      const canCache = typeof publicDb.getEgressCacheEpoch === 'function';
      if (canCache) {
        const cached = getCachedDev05<Record<string, unknown>>(cacheKey);
        if (cached) {
          res.json(cached);
          return;
        }
      }
      const epoch = readDev05EpochKey();
      const [dedicated, publicProps] = await Promise.all([
        repo.listWorkspaces({ includeArchived: false, onlyVerified: true }),
        publicDb.listProperties().catch(() => [] as PropertyItem[]),
      ]);
      const linkedPropIds = new Set(
        dedicated.map((w) => w.linkedPropertyId).filter((v): v is string => Boolean(v))
      );
      const derived = publicProps
        .filter((p) => !linkedPropIds.has(p.id))
        .map((p) => deriveFlexWorkspaceFromProperty(p, false))
        .filter((w): w is NonNullable<typeof w> => Boolean(w));

      const combined = [...dedicated.map(projectPublicFlexWorkspace), ...derived];
      const filtered = filterFlexWorkspaces(combined, {
        typeFilter,
        locationFilter,
        cityFilter,
        searchQuery,
        seatsNeeded,
        maxBudget,
      });
      const payload = { ok: true, count: filtered.length, items: filtered };
      if (canCache) setCachedDev05(cacheKey, payload, 120_000, epoch);
      res.json(payload);
    } catch {
      res.set('Cache-Control', 'no-store');
      res.status(503).json({ ok: false, code: 'FLEX_DIRECTORY_UNAVAILABLE' });
    }
  });

  router.get('/flex/workspaces/:id', async (req, res) => {
    res.set('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    try {
      const id = String(req.params.id || '').trim();
      const cacheKey = `flex:ws:id:${id}`;
      const canCache = typeof publicDb.getEgressCacheEpoch === 'function';
      if (canCache) {
        const cached = getCachedDev05<Record<string, unknown>>(cacheKey);
        if (cached) {
          res.json(cached);
          return;
        }
      }
      const epoch = readDev05EpochKey();
      const ws = await repo.getWorkspaceById(id);
      if (ws && ws.archiveStatus === 'Active' && ws.verificationStatus === 'Verified') {
        const payload = { ok: true, item: projectPublicFlexWorkspace(ws) };
        if (canCache) setCachedDev05(cacheKey, payload, 120_000, epoch);
        res.json(payload);
        return;
      }
      if (id.startsWith('prop-flex-')) {
        const rawPropId = id.slice('prop-flex-'.length);
        const prop = await publicDb.getPropertyByIdOrCode(rawPropId).catch(() => null);
        const derived = prop ? deriveFlexWorkspaceFromProperty(prop, false) : null;
        if (derived) {
          const payload = { ok: true, item: derived };
          if (canCache) setCachedDev05(cacheKey, payload, 120_000, epoch);
          res.json(payload);
          return;
        }
      }
      res.set('Cache-Control', 'no-store');
      res.status(404).json({ ok: false, code: 'WORKSPACE_NOT_FOUND', message: 'Workspace not found.' });
    } catch {
      res.set('Cache-Control', 'no-store');
      res.status(503).json({ ok: false, code: 'FLEX_WORKSPACE_UNAVAILABLE' });
    }
  });

  router.post('/flex/workspaces/:id/enquiries', requireEnquiryUser, async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    try {
      const principal = req.principal!;
      const body = (req.body ?? {}) as Record<string, unknown>;
      if (body.contactConsent !== true) {
        res.status(400).json({
          ok: false,
          code: 'CONTACT_CONSENT_REQUIRED',
          message: 'Explicit contact consent is required.',
        });
        return;
      }
      const requesterName = String(body.requesterName || principal.name || '').trim();
      const phone = normalizeIndianMobileDigits(String(body.requesterPhone || ''));
      if (requesterName.length < 2 || !phone) {
        res.status(400).json({
          ok: false,
          code: 'INVALID_CONTACT',
          message: 'Enter full name and a valid 10-digit mobile number.',
        });
        return;
      }

      const id = String(req.params.id || '').trim();
      const ws = id === 'flex-desk-request' ? null : await repo.getWorkspaceById(id);
      if (
        id !== 'flex-desk-request' &&
        (!ws || ws.archiveStatus !== 'Active' || ws.verificationStatus !== 'Verified')
      ) {
        res.status(404).json({
          ok: false,
          code: 'WORKSPACE_UNAVAILABLE',
          message: 'Selected workspace is not available for public enquiries.',
        });
        return;
      }

      const seats = Math.max(1, Math.trunc(Number(body.seatsNeeded) || 10));
      const workspaceType = String(body.workspaceType || 'Managed Office').trim();
      const preferredDate =
        typeof body.preferredDate === 'string' && body.preferredDate.trim()
          ? body.preferredDate.trim()
          : undefined;
      const kind: EnquiryKind = preferredDate || body.kind === 'Site Visit' ? 'Site Visit' : 'Property Enquiry';
      const now = new Date().toISOString();

      const enquiry: PropertyEnquiry = {
        id: `enq-flex-${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`,
        kind,
        propertyId: ws?.linkedPropertyId || ws?.id || 'flex-desk-request',
        propertyCode: ws?.workspaceCode || 'TLC-FLEX',
        ...(ws?.projectId ? { projectId: ws.projectId } : {}),
        projectName: ws ? `Flex Tour: ${ws.name} (${ws.locality})` : 'TLC Flex & Managed Office Desk',
        location: ws ? `${ws.locality}, ${ws.city}` : 'Pune / Mumbai',
        requesterId: principal.id,
        requesterName,
        requesterPhone: phone,
        requesterEmail: principal.email,
        requesterRole: principal.role,
        preferredDate,
        message:
          typeof body.message === 'string' && body.message.trim()
            ? body.message.trim().slice(0, 600)
            : `Flex Workspace (${workspaceType}, ${seats} seats) · ${ws ? ws.name : 'Shortlist Request'}`,
        contactConsent: true,
        status: 'New',
        createdAt: now,
        updatedAt: now,
      };

      const created = await db.createEnquiry(enquiry);
      await repo.recordAudit(actorFromPrincipal(principal), 'FLEX_WORKSPACE_ENQUIRY_CREATED', 'enquiry', created.id, {
        workspaceId: ws?.id ?? 'flex-desk-request',
        workspaceCode: ws?.workspaceCode ?? 'TLC-FLEX',
        kind,
        seats,
        workspaceType,
      });
      res.status(201).json({ ok: true, item: created });
    } catch {
      res.status(503).json({ ok: false, code: 'FLEX_ENQUIRY_UNAVAILABLE' });
    }
  });

  // =========================================================================
  // 2. TLC SHORTS PLAYABLE REELS (200+ CURSOR FEED, UPLOAD & MODERATION)
  // =========================================================================
  router.get('/public/shorts/reels', async (req, res) => {
    res.set('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    res.set('X-Robots-Tag', 'noindex, nofollow');
    try {
      const limit = req.query.limit ? Number(req.query.limit) : 12;
      const cursor = typeof req.query.cursor === 'string' ? req.query.cursor : null;
      const category =
        typeof req.query.category === 'string' && req.query.category.trim()
          ? (req.query.category.trim() as ShortsReelCategory)
          : null;
      const projectId =
        typeof req.query.projectId === 'string' && req.query.projectId.trim()
          ? req.query.projectId.trim()
          : null;
      const propertyCode =
        typeof req.query.propertyCode === 'string' && req.query.propertyCode.trim()
          ? req.query.propertyCode.trim()
          : null;
      const cacheKey = `shorts:reels:${limit}:${cursor ?? ''}:${category ?? ''}:${projectId ?? ''}:${propertyCode ?? ''}`;
      const cached = getCachedDev05<Record<string, unknown>>(cacheKey);
      if (cached) {
        res.json(cached);
        return;
      }
      const epoch = readDev05EpochKey();

      const page = await repo.listPublishedReelsPage({
        limit,
        cursor,
        category,
        projectId,
        propertyCode,
      });

      const items = [...((page.items ?? []) as unknown as Array<Record<string, unknown>>)];
      if (deps.pool && !cursor) {
        try {
          const ytRes = await deps.pool.query<{ content_id: string; record: Record<string, unknown> }>(
            `SELECT content_id, record
             FROM tlc_shorts_p1_video
             WHERE record->>'approvalStatus' = 'published'
             ORDER BY updated_at DESC`
          );
          const seenIds = new Set(
            items
              .map((it) => String(it.contentId ?? it.videoId ?? it.id ?? ''))
              .filter(Boolean)
          );
          for (const row of ytRes.rows) {
            const vid = String(row.content_id || '');
            if (!vid || seenIds.has(vid)) continue;
            seenIds.add(vid);
            const rec = row.record || {};
            items.push({
              id: String(rec.id ?? `yt-${vid}`),
              provider: 'youtube',
              contentId: vid,
              title: String(rec.title ?? ''),
              channel: String(rec.channel ?? ''),
              attribution: String(rec.attribution ?? ''),
              summary: String(rec.summary ?? ''),
              canonicalUrl: String(rec.canonicalUrl ?? `https://www.youtube.com/watch?v=${vid}`),
              thumbnailUrl: String(rec.thumbnailUrl ?? `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`),
              category: String(rec.category ?? ''),
              isShort: Boolean(rec.isShort),
              format: rec.isShort ? 'short' : 'video',
            });
          }
        } catch {
          // Graceful fallback: return existing reels if query is unavailable
        }
      }

      const payload = { ok: true, ...page, items, count: items.length };
      setCachedDev05(cacheKey, payload, 60_000, epoch);
      res.json(payload);
    } catch (err: any) {
      res.set('Cache-Control', 'no-store');
      if (err?.message === 'INVALID_REEL_CURSOR') {
        res.status(400).json({ ok: false, code: 'INVALID_REEL_CURSOR', message: 'Invalid pagination cursor.' });
        return;
      }
      res.status(503).json({ ok: false, code: 'REELS_FEED_UNAVAILABLE' });
    }
  });

  router.post('/shorts/reels/submissions', requireReelContributor, async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    try {
      const principal = req.principal!;
      const body = (req.body ?? {}) as Record<string, unknown>;
      const propertyIdOrCode =
        typeof body.propertyCode === 'string' && body.propertyCode.trim()
          ? body.propertyCode.trim()
          : typeof body.propertyId === 'string' && body.propertyId.trim()
            ? body.propertyId.trim()
            : '';
      const projectId = typeof body.projectId === 'string' ? body.projectId.trim() : '';

      if (!propertyIdOrCode && !projectId) {
        res.status(400).json({
          ok: false,
          code: 'ASSOCIATION_REQUIRED',
          message: 'Associate each video reel with a canonical commercial property or project.',
        });
        return;
      }

      const { property, project } = await resolveCommercialAssociation({
        propertyIdOrCode: propertyIdOrCode || undefined,
        projectId: projectId || undefined,
      });

      const isAdminActor = isApprovalRole(principal.role);
      if (property && !isAdminActor && property.submittedById && property.submittedById !== principal.id) {
        res.status(403).json({
          ok: false,
          code: 'ASSOCIATION_FORBIDDEN',
          message: 'You may only submit video reels for commercial listings owned by your account.',
        });
        return;
      }

      const sourceKind: ShortsReelSourceKind =
        body.sourceKind === 'uploaded_video' ||
        body.sourceKind === 'tlc_direct_video' ||
        body.sourceKind === 'external_reference'
          ? body.sourceKind
          : 'external_reference';

      if (sourceKind === 'tlc_direct_video' && !isAdminActor) {
        res.status(403).json({
          ok: false,
          code: 'DIRECT_ASSET_ADMIN_ONLY',
          message: 'Only TLC Admin staff may register direct /shorts-media/ assets.',
        });
        return;
      }

      const reel = await repo.submitReel(
        {
          title: String(body.title || ''),
          caption: typeof body.caption === 'string' ? body.caption : undefined,
          sourceKind,
          videoUrl: String(body.videoUrl || ''),
          thumbnailUrl: typeof body.thumbnailUrl === 'string' ? body.thumbnailUrl : '',
          durationSeconds: body.durationSeconds != null ? Number(body.durationSeconds) : null,
          category: typeof body.category === 'string' ? (body.category as ShortsReelCategory) : 'project-tour',
          propertyId: property?.id ?? null,
          propertyCode: property?.propertyCode ?? null,
          projectId: project?.id ?? property?.projectId ?? null,
          projectName: project?.officialName || property?.projectName || '',
          locality: project?.locality || property?.location || 'Pune',
          rightsBasis: typeof body.rightsBasis === 'string' ? body.rightsBasis : 'Owner Authorized',
          autoPublishAsStaff: isAdminActor && body.publishImmediately === true,
        },
        actorFromPrincipal(principal)
      );
      res.status(201).json({ ok: true, item: reel });
    } catch (err: any) {
      res.status(400).json({
        ok: false,
        code: 'REEL_SUBMISSION_REJECTED',
        message: err?.message || 'Unable to submit video reel.',
      });
    }
  });

  router.post('/shorts/reels/:id/enquiries', requireEnquiryUser, async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    try {
      const principal = req.principal!;
      const reel = await repo.getReelById(String(req.params.id || '').trim());
      if (!reel || reel.publicationStatus !== 'Published' || reel.reviewStatus !== 'Approved') {
        res.status(404).json({ ok: false, code: 'REEL_NOT_FOUND', message: 'Published reel not found.' });
        return;
      }
      const body = (req.body ?? {}) as Record<string, unknown>;
      if (body.contactConsent !== true) {
        res.status(400).json({ ok: false, code: 'CONTACT_CONSENT_REQUIRED', message: 'Contact consent required.' });
        return;
      }
      const requesterName = String(body.requesterName || principal.name || '').trim();
      const phone = normalizeIndianMobileDigits(String(body.requesterPhone || ''));
      if (requesterName.length < 2 || !phone) {
        res.status(400).json({
          ok: false,
          code: 'INVALID_CONTACT',
          message: 'Enter full name and a valid 10-digit mobile number.',
        });
        return;
      }
      const now = new Date().toISOString();
      const enquiry: PropertyEnquiry = {
        id: `enq-reel-${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`,
        kind: body.preferredDate ? 'Site Visit' : 'Property Enquiry',
        propertyId: reel.propertyId || 'flex-desk-request',
        propertyCode: reel.propertyCode || 'TLC-REEL',
        ...(reel.projectId ? { projectId: reel.projectId } : {}),
        projectName: reel.projectName ? `Reel Enquiry: ${reel.projectName}` : `Reel Enquiry: ${reel.title}`,
        location: reel.locality || 'Pune',
        requesterId: principal.id,
        requesterName,
        requesterPhone: phone,
        requesterEmail: principal.email,
        requesterRole: principal.role,
        preferredDate: typeof body.preferredDate === 'string' && body.preferredDate.trim() ? body.preferredDate.trim() : undefined,
        message:
          typeof body.message === 'string' && body.message.trim()
            ? body.message.trim().slice(0, 500)
            : `TLC Shorts Enquiry for "${reel.title}" (${reel.projectName || reel.locality})`,
        contactConsent: true,
        status: 'New',
        createdAt: now,
        updatedAt: now,
      };
      const created = await db.createEnquiry(enquiry);
      await repo.recordAudit(actorFromPrincipal(principal), 'SHORTS_REEL_ENQUIRY_CREATED', 'enquiry', created.id, {
        reelId: reel.id,
        projectId: reel.projectId,
        propertyCode: reel.propertyCode,
      });
      res.status(201).json({ ok: true, item: created });
    } catch {
      res.status(503).json({ ok: false, code: 'REEL_ENQUIRY_UNAVAILABLE' });
    }
  });

  // =========================================================================
  // 3. COMMERCIAL SERVICES MARKETPLACE & RFQ
  // =========================================================================
  router.get('/services/vendors', async (req, res) => {
    res.set('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    try {
      const category =
        typeof req.query.category === 'string' && req.query.category.trim()
          ? (req.query.category.trim() as ServiceCategory | 'All')
          : 'All';
      const city =
        req.query.city === 'Pune' || req.query.city === 'Mumbai' ? req.query.city : 'All';
      const query = typeof req.query.q === 'string' ? req.query.q : '';
      const cacheKey = `services:vendors:${category}:${city}:${query.trim().toLowerCase()}`;
      const cached = getCachedDev05<Record<string, unknown>>(cacheKey);
      if (cached) {
        res.json(cached);
        return;
      }
      const epoch = readDev05EpochKey();
      const items = await repo.listVendors({
        includeArchived: false,
        onlyVerified: true,
        category,
        city,
        query,
      });
      const payload = {
        ok: true,
        count: items.length,
        items: items.map(projectPublicServiceVendor),
        serviceTracksCount: SERVICE_TRACKS.length,
      };
      setCachedDev05(cacheKey, payload, 120_000, epoch);
      res.json(payload);
    } catch {
      res.set('Cache-Control', 'no-store');
      res.status(503).json({ ok: false, code: 'SERVICE_VENDORS_UNAVAILABLE' });
    }
  });

  router.post('/services/rfq', requireEnquiryUser, async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    try {
      const principal = req.principal!;
      const body = (req.body ?? {}) as Record<string, unknown>;
      if (body.contactConsent !== true) {
        res.status(400).json({
          ok: false,
          code: 'CONTACT_CONSENT_REQUIRED',
          message: 'Explicit contact consent is required.',
        });
        return;
      }
      const companyName = String(body.companyName || principal.name || '').trim();
      const phone = normalizeIndianMobileDigits(String(body.contactPhone || ''));
      if (companyName.length < 2 || !phone) {
        res.status(400).json({
          ok: false,
          code: 'INVALID_CONTACT',
          message: 'Enter company/contact name and a valid 10-digit mobile number.',
        });
        return;
      }

      const vendorId = typeof body.vendorId === 'string' ? body.vendorId.trim() : '';
      const trackId = typeof body.trackId === 'string' ? body.trackId.trim() : '';
      const vendor = vendorId ? await repo.getVendorById(vendorId) : null;
      if (vendorId && (!vendor || vendor.archiveStatus !== 'Active' || vendor.verificationStatus !== 'Verified')) {
        res.status(404).json({
          ok: false,
          code: 'VENDOR_UNAVAILABLE',
          message: 'Selected service vendor is not available for public RFQ.',
        });
        return;
      }
      const track = trackId ? SERVICE_TRACKS.find((t) => t.id === trackId) ?? null : null;
      if (!vendor && !track) {
        res.status(400).json({
          ok: false,
          code: 'SERVICE_TARGET_REQUIRED',
          message: 'Select a verified commercial service vendor or approved service track.',
        });
        return;
      }

      const associatedPropId =
        typeof body.associatedPropertyId === 'string' && body.associatedPropertyId.trim()
          ? body.associatedPropertyId.trim()
          : '';
      const assocProp = associatedPropId
        ? await publicDb.getPropertyByIdOrCode(associatedPropId).catch(() => null)
        : null;

      const areaSqft = Math.max(100, Math.trunc(Number(body.areaSqft) || 3500));
      const city = body.city === 'Mumbai' ? 'Mumbai' : body.city === 'Pune' ? 'Pune' : 'Pune / Mumbai';
      const categoryLabel =
        (typeof body.category === 'string' && body.category.trim()) ||
        track?.category ||
        vendor?.categories[0] ||
        'Commercial Services';
      const targetLabel = vendor
        ? `Vendor RFQ: ${vendor.brandName || vendor.companyName} (${categoryLabel})`
        : `Service Quote: ${track!.title}`;

      const now = new Date().toISOString();
      const enquiry: PropertyEnquiry = {
        id: `enq-srv-${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`,
        kind: 'Property Enquiry',
        propertyId: assocProp?.id || track?.id || 'track-fitout',
        propertyCode: assocProp?.propertyCode || vendor?.vendorCode || 'TLC-SERVICE',
        ...(assocProp?.projectId ? { projectId: assocProp.projectId } : {}),
        projectName: assocProp ? `${targetLabel} · ${assocProp.propertyCode}` : targetLabel,
        location: assocProp?.location || city,
        requesterId: principal.id,
        requesterName: companyName,
        requesterPhone: phone,
        requesterEmail: principal.email,
        requesterRole: principal.role,
        message: [
          `RFQ · ${categoryLabel}`,
          vendor ? `Vendor: ${vendor.companyName} (${vendor.vendorCode})` : null,
          `Area: ${areaSqft.toLocaleString('en-IN')} sq.ft.`,
          `City: ${city}`,
          typeof body.scopeNotes === 'string' && body.scopeNotes.trim()
            ? `Scope: ${body.scopeNotes.trim().slice(0, 350)}`
            : null,
        ]
          .filter(Boolean)
          .join(' · '),
        contactConsent: true,
        status: 'New',
        createdAt: now,
        updatedAt: now,
      };

      const created = await db.createEnquiry(enquiry);
      await repo.recordAudit(actorFromPrincipal(principal), 'SERVICE_RFQ_CREATED', 'enquiry', created.id, {
        vendorId: vendor?.id ?? null,
        vendorCode: vendor?.vendorCode ?? null,
        trackId: track?.id ?? null,
        category: categoryLabel,
        areaSqft,
        associatedPropertyId: assocProp?.id ?? null,
      });
      res.status(201).json({ ok: true, item: created });
    } catch {
      res.status(503).json({ ok: false, code: 'SERVICE_RFQ_UNAVAILABLE' });
    }
  });

  // =========================================================================
  // 4. OPERATIONAL STAFF & ADMIN MANAGEMENT (RBAC + INDIVIDUAL AUDIT LOGS)
  // =========================================================================
  router.get('/admin/dev05/summary', requireActiveStaff, async (_req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const [summary, recentAudits] = await Promise.all([
      repo.getOperationalSummary(),
      repo.listRecentAudits(30),
    ]);
    res.json({ ok: true, summary, recentAudits });
  });

  router.get('/admin/flex/operators', requireActiveStaff, async (_req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const items = await repo.listOperators({ includeArchived: true });
    res.json({ ok: true, count: items.length, items });
  });

  router.post('/admin/flex/operators', requireActiveStaff, async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    try {
      const principal = req.principal!;
      const body = (req.body ?? {}) as Record<string, unknown>;
      const canVerify = isApprovalRole(principal.role);
      const item = await repo.upsertOperator(
        {
          ...(body as any),
          name: String(body.name || ''),
          verificationStatus: canVerify ? (body.verificationStatus as any) : 'Pending',
        },
        actorFromPrincipal(principal)
      );
      res.status(201).json({ ok: true, item });
    } catch (err: any) {
      res.status(400).json({ ok: false, message: err?.message || 'Invalid operator input.' });
    }
  });

  router.patch('/admin/flex/operators/:id', requireActiveStaff, async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    try {
      const principal = req.principal!;
      const body = (req.body ?? {}) as Record<string, unknown>;
      const canVerify = isApprovalRole(principal.role);
      const payload = { ...body, id: req.params.id } as any;
      if (!canVerify) delete payload.verificationStatus;
      const item = await repo.upsertOperator(payload, actorFromPrincipal(principal));
      res.json({ ok: true, item });
    } catch (err: any) {
      res.status(400).json({ ok: false, message: err?.message || 'Unable to update operator.' });
    }
  });

  router.get('/admin/flex/workspaces', requireActiveStaff, async (_req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const items = await repo.listWorkspaces({ includeArchived: true });
    res.json({ ok: true, count: items.length, items });
  });

  router.post('/admin/flex/workspaces', requireActiveStaff, async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    try {
      const principal = req.principal!;
      const item = await repo.createWorkspace(
        (req.body ?? {}) as Record<string, unknown>,
        actorFromPrincipal(principal),
        isApprovalRole(principal.role)
      );
      res.status(201).json({ ok: true, item });
    } catch (err: any) {
      res.status(400).json({ ok: false, message: err?.message || 'Invalid workspace input.' });
    }
  });

  router.patch('/admin/flex/workspaces/:id', requireActiveStaff, async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    try {
      const principal = req.principal!;
      const item = await repo.updateWorkspace(
        String(req.params.id),
        (req.body ?? {}) as Record<string, unknown>,
        actorFromPrincipal(principal),
        isApprovalRole(principal.role)
      );
      if (!item) {
        res.status(404).json({ ok: false, message: 'Workspace not found.' });
        return;
      }
      res.json({ ok: true, item });
    } catch (err: any) {
      res.status(400).json({ ok: false, message: err?.message || 'Unable to update workspace.' });
    }
  });

  router.post('/admin/flex/workspaces/:id/archive', requireActiveStaff, async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const reason = typeof req.body?.reason === 'string' ? req.body.reason : undefined;
    const item = await repo.setWorkspaceArchiveStatus(
      String(req.params.id),
      'Archived',
      reason,
      actorFromPrincipal(req.principal!)
    );
    if (!item) {
      res.status(404).json({ ok: false, message: 'Workspace not found.' });
      return;
    }
    res.json({ ok: true, item });
  });

  router.post('/admin/flex/workspaces/:id/restore', requireActiveStaff, async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const item = await repo.setWorkspaceArchiveStatus(
      String(req.params.id),
      'Active',
      undefined,
      actorFromPrincipal(req.principal!)
    );
    if (!item) {
      res.status(404).json({ ok: false, message: 'Workspace not found.' });
      return;
    }
    res.json({ ok: true, item });
  });

  router.get('/admin/shorts/reels', requireActiveStaff, async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const limit = req.query.limit ? Number(req.query.limit) : 250;
    const items = await repo.listAllReelsForAdmin(limit);
    res.json({ ok: true, count: items.length, items });
  });

  router.post('/admin/shorts/reels/moderate', requireApprovalStaff, async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const id = String(body.id || '').trim();
      const action = String(body.action || '').trim() as
        | 'approve'
        | 'reject'
        | 'publish'
        | 'archive'
        | 'restore'
        | 'remove';
      if (!id || !['approve', 'reject', 'publish', 'archive', 'restore', 'remove'].includes(action)) {
        res.status(400).json({ ok: false, code: 'INVALID_MODERATION_ACTION' });
        return;
      }
      const item = await repo.moderateReel(
        id,
        action,
        {
          rightsBasis: typeof body.rightsBasis === 'string' ? body.rightsBasis : undefined,
          category: typeof body.category === 'string' ? (body.category as ShortsReelCategory) : undefined,
          expectedVersion:
            body.expectedVersion !== undefined ? Number(body.expectedVersion) : undefined,
        },
        actorFromPrincipal(req.principal!)
      );
      if (!item) {
        res.status(404).json({ ok: false, code: 'REEL_NOT_FOUND', message: 'Reel not found.' });
        return;
      }
      res.json({ ok: true, item });
    } catch (err: any) {
      if (err?.message === 'STALE_REEL_VERSION') {
        res.status(409).json({
          ok: false,
          code: 'STALE_REEL_VERSION',
          message: 'Reel version changed concurrently. Refresh moderation queue and retry.',
        });
        return;
      }
      res.status(400).json({ ok: false, message: err?.message || 'Moderation failed.' });
    }
  });

  router.get('/admin/services/vendors', requireActiveStaff, async (_req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const items = await repo.listVendors({ includeArchived: true });
    res.json({ ok: true, count: items.length, items });
  });

  router.post('/admin/services/vendors', requireActiveStaff, async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    try {
      const principal = req.principal!;
      const item = await repo.createVendor(
        (req.body ?? {}) as Record<string, unknown>,
        actorFromPrincipal(principal),
        isApprovalRole(principal.role)
      );
      res.status(201).json({ ok: true, item });
    } catch (err: any) {
      res.status(400).json({ ok: false, message: err?.message || 'Invalid vendor input.' });
    }
  });

  router.patch('/admin/services/vendors/:id', requireActiveStaff, async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    try {
      const principal = req.principal!;
      const item = await repo.updateVendor(
        String(req.params.id),
        (req.body ?? {}) as Record<string, unknown>,
        actorFromPrincipal(principal),
        isApprovalRole(principal.role)
      );
      if (!item) {
        res.status(404).json({ ok: false, message: 'Vendor not found.' });
        return;
      }
      res.json({ ok: true, item });
    } catch (err: any) {
      res.status(400).json({ ok: false, message: err?.message || 'Unable to update vendor.' });
    }
  });

  router.post('/admin/services/vendors/:id/archive', requireActiveStaff, async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const reason = typeof req.body?.reason === 'string' ? req.body.reason : undefined;
    const item = await repo.setVendorArchiveStatus(
      String(req.params.id),
      'Archived',
      reason,
      actorFromPrincipal(req.principal!)
    );
    if (!item) {
      res.status(404).json({ ok: false, message: 'Vendor not found.' });
      return;
    }
    res.json({ ok: true, item });
  });

  router.post('/admin/services/vendors/:id/restore', requireActiveStaff, async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const item = await repo.setVendorArchiveStatus(
      String(req.params.id),
      'Active',
      undefined,
      actorFromPrincipal(req.principal!)
    );
    if (!item) {
      res.status(404).json({ ok: false, message: 'Vendor not found.' });
      return;
    }
    res.json({ ok: true, item });
  });

  return router;
}
