import express from 'express';
import { UserRole, type DeveloperProfile, type DirectoryProject } from '../src/types/tlc.js';
import { SEED_DEVELOPERS } from '../src/data/seedPuneIntelligence.js';
import type { TlcDataRepository } from './db.js';
import {
  buildDeveloperSummaries,
  findDuplicateDevelopers,
  parseDeveloperInput,
  sanitizeDeveloperForPublic,
} from './developerDirectory.js';

export interface DeveloperRouterDeps {
  db: TlcDataRepository;
  isStaffRole: (role: UserRole) => boolean;
  isApprovalRole: (role: UserRole) => boolean;
}

export function createDeveloperRouter(deps: DeveloperRouterDeps): {
  publicRouter: express.Router;
  adminRouter: express.Router;
} {
  const publicRouter = express.Router();
  const adminRouter = express.Router();
  adminRouter.use(express.json({ limit: '64kb' }));

  const fallbackDevelopers = new Map<string, DeveloperProfile>(
    SEED_DEVELOPERS.map((d) => [d.id, { ...d, archiveStatus: d.archiveStatus || 'Active' }])
  );

  async function loadDevelopers(): Promise<DeveloperProfile[]> {
    const dbRows =
      deps.db.isConfigured() && typeof deps.db.listDevelopers === 'function'
        ? await deps.db.listDevelopers().catch(() => [])
        : [];
    const byId = new Map<string, DeveloperProfile>(fallbackDevelopers);
    for (const row of dbRows) {
      byId.set(row.id, row);
    }
    return Array.from(byId.values()).sort((a, b) => a.name.localeCompare(b.name));
  }

  async function saveDeveloper(dev: DeveloperProfile): Promise<DeveloperProfile> {
    fallbackDevelopers.set(dev.id, dev);
    if (deps.db.isConfigured() && typeof deps.db.upsertDeveloper === 'function') {
      await deps.db.upsertDeveloper(dev);
    }
    return dev;
  }

  async function loadCommercialProjects(): Promise<DirectoryProject[]> {
    if (!deps.db.isConfigured()) return [];
    const rows = await deps.db.listProjects().catch(() => []);
    return rows.filter((p) => p.division === 'Commercial');
  }

  function requireStaff(req: express.Request, res: express.Response, writable = false) {
    const p = req.principal;
    if (!p || p.tokenVerified !== true) {
      res.status(401).json({ ok: false, code: 'AUTH_REQUIRED', message: 'Authentication required.' });
      return null;
    }
    if (p.status !== 'Active' || !deps.isStaffRole(p.role)) {
      res.status(403).json({ ok: false, code: 'FORBIDDEN', message: 'Authorized TLC staff required.' });
      return null;
    }
    if (writable && p.role === UserRole.READ_ONLY) {
      res.status(403).json({ ok: false, code: 'FORBIDDEN', message: 'Read-only accounts cannot modify developers.' });
      return null;
    }
    return p;
  }

  function requireApproval(req: express.Request, res: express.Response) {
    const p = req.principal;
    if (!p || p.tokenVerified !== true) {
      res.status(401).json({ ok: false, code: 'AUTH_REQUIRED', message: 'Verified session required.' });
      return null;
    }
    if (p.status !== 'Active' || !deps.isApprovalRole(p.role)) {
      res.status(403).json({ ok: false, code: 'FORBIDDEN', message: 'Active TLC Admin or Manager required.' });
      return null;
    }
    return p;
  }

  let publicDevelopersCache: {
    epochKey: string;
    expiresAt: number;
    payload: { ok: true; developers: ReturnType<typeof sanitizeDeveloperForPublic>[] };
  } | null = null;

  adminRouter.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS') {
      publicDevelopersCache = null;
      res.on('finish', () => {
        publicDevelopersCache = null;
      });
    }
    next();
  });

  // Public developer directory (active only, non-PII)
  publicRouter.get('/', async (_req, res) => {
    res.set('Cache-Control', 'public, max-age=120, stale-while-revalidate=600');
    try {
      const canCache = typeof deps.db.getEgressCacheEpoch === 'function';
      const epochKey = canCache ? String(deps.db.getEgressCacheEpoch!('projects')) : '';
      if (
        canCache &&
        publicDevelopersCache &&
        publicDevelopersCache.epochKey === epochKey &&
        Date.now() < publicDevelopersCache.expiresAt
      ) {
        res.json(publicDevelopersCache.payload);
        return;
      }
      const all = await loadDevelopers();
      const developers = all
        .filter((d) => d.archiveStatus !== 'Archived')
        .map(sanitizeDeveloperForPublic);
      const payload = { ok: true as const, developers };
      if (canCache && String(deps.db.getEgressCacheEpoch!('projects')) === epochKey) {
        publicDevelopersCache = {
          epochKey,
          expiresAt: Date.now() + 120_000,
          payload,
        };
      }
      res.json(payload);
    } catch {
      res.set('Cache-Control', 'no-store');
      res.status(503).json({ ok: false, code: 'DEVELOPERS_UNAVAILABLE', developers: [] });
    }
  });

  // Admin developer directory with project counts + duplicate indicators
  adminRouter.get('/', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const principal = requireStaff(req, res);
    if (!principal) return;
    try {
      const [developers, projects] = await Promise.all([loadDevelopers(), loadCommercialProjects()]);
      const summaries = buildDeveloperSummaries(developers, projects);
      res.json({
        ok: true,
        developers: summaries,
        counts: {
          total: developers.filter((d) => d.archiveStatus !== 'Archived').length,
          verified: developers.filter(
            (d) => d.archiveStatus !== 'Archived' && d.verificationStatus === 'Developer Verified'
          ).length,
          needsReview: developers.filter(
            (d) => d.archiveStatus !== 'Archived' && d.verificationStatus !== 'Developer Verified'
          ).length,
          archived: developers.filter((d) => d.archiveStatus === 'Archived').length,
          duplicates: summaries.filter(
            (s) => s.developer.archiveStatus !== 'Archived' && s.duplicateCandidates.length > 0
          ).length,
        },
      });
    } catch {
      res.status(503).json({ ok: false, code: 'DEVELOPERS_UNAVAILABLE' });
    }
  });

  // Create developer
  adminRouter.post('/', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const principal = requireStaff(req, res, true);
    if (!principal) return;

    try {
      const parsed = parseDeveloperInput(req.body);
      if (!parsed.ok) {
        res.status(400).json({ ok: false, code: 'INVALID_DEVELOPER', message: parsed.message });
        return;
      }

      const existingAll = await loadDevelopers();
      const duplicates = findDuplicateDevelopers(parsed.developer, existingAll);
      const confirmDuplicate = req.body?.confirmDuplicate === true;
      if (!confirmDuplicate && duplicates.some((d) => d.score >= 92)) {
        res.status(409).json({
          ok: false,
          code: 'DUPLICATE_DEVELOPER_DETECTED',
          message: 'A matching official developer already exists. Review existing records or confirm distinct entity.',
          duplicates,
        });
        return;
      }

      const verificationStatus =
        deps.isApprovalRole(principal.role) && principal.tokenVerified === true
          ? parsed.developer.verificationStatus
          : 'Needs Review';

      const created = await saveDeveloper({
        ...parsed.developer,
        verificationStatus,
      });

      await deps.db.recordAuditLog({
        actorId: principal.id,
        actorEmail: principal.email,
        actorRole: principal.role,
        action: 'CREATE_DEVELOPER',
        resourceType: 'tlc_developers',
        resourceId: created.id,
        metadata: { name: created.name, verificationStatus: created.verificationStatus },
      });

      res.status(201).json({ ok: true, developer: created, duplicates });
    } catch {
      res.status(503).json({ ok: false, code: 'DEVELOPER_SAVE_FAILED' });
    }
  });

  // Update developer
  adminRouter.patch('/:id', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const principal = requireStaff(req, res, true);
    if (!principal) return;

    const id = String(req.params.id || '').trim();
    if (!id) {
      res.status(400).json({ ok: false, code: 'INVALID_ID', message: 'Developer ID required.' });
      return;
    }

    try {
      const existingAll = await loadDevelopers();
      const existing = existingAll.find((d) => d.id === id);
      if (!existing) {
        res.status(404).json({ ok: false, code: 'NOT_FOUND', message: 'Developer not found.' });
        return;
      }

      const parsed = parseDeveloperInput(req.body, existing);
      if (!parsed.ok) {
        res.status(400).json({ ok: false, code: 'INVALID_DEVELOPER', message: parsed.message });
        return;
      }

      const requestedVerify = req.body?.verificationStatus;
      if (
        requestedVerify !== undefined &&
        requestedVerify !== existing.verificationStatus &&
        (!deps.isApprovalRole(principal.role) || principal.tokenVerified !== true)
      ) {
        res.status(403).json({
          ok: false,
          code: 'FORBIDDEN',
          message: 'Only verified TLC Admins or Managers can change developer verification status.',
        });
        return;
      }

      const saved = await saveDeveloper(parsed.developer);
      await deps.db.recordAuditLog({
        actorId: principal.id,
        actorEmail: principal.email,
        actorRole: principal.role,
        action: 'UPDATE_DEVELOPER',
        resourceType: 'tlc_developers',
        resourceId: saved.id,
        metadata: { name: saved.name, verificationStatus: saved.verificationStatus },
      });

      res.json({ ok: true, developer: saved });
    } catch {
      res.status(503).json({ ok: false, code: 'DEVELOPER_SAVE_FAILED' });
    }
  });

  // Archive developer (reversible)
  adminRouter.post('/:id/archive', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const principal = requireApproval(req, res);
    if (!principal) return;

    const id = String(req.params.id || '').trim();
    const mergedIntoDeveloperId =
      typeof req.body?.mergedIntoDeveloperId === 'string'
        ? req.body.mergedIntoDeveloperId.trim()
        : undefined;
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';

    try {
      const existingAll = await loadDevelopers();
      const existing = existingAll.find((d) => d.id === id);
      if (!existing) {
        res.status(404).json({ ok: false, code: 'NOT_FOUND', message: 'Developer not found.' });
        return;
      }

      const updated: DeveloperProfile = {
        ...existing,
        archiveStatus: 'Archived',
        ...(mergedIntoDeveloperId ? { mergedIntoDeveloperId } : {}),
        updatedAt: new Date().toISOString(),
      };
      await saveDeveloper(updated);
      if (deps.db.isConfigured() && typeof deps.db.setDeveloperArchiveStatus === 'function') {
        await deps.db.setDeveloperArchiveStatus(id, 'Archived', mergedIntoDeveloperId).catch(() => null);
      }

      await deps.db.recordAuditLog({
        actorId: principal.id,
        actorEmail: principal.email,
        actorRole: principal.role,
        action: 'ARCHIVE_DEVELOPER',
        resourceType: 'tlc_developers',
        resourceId: id,
        metadata: { reason, mergedIntoDeveloperId: mergedIntoDeveloperId || null },
      });

      res.json({ ok: true, developer: updated });
    } catch {
      res.status(503).json({ ok: false, code: 'DEVELOPER_ARCHIVE_FAILED' });
    }
  });

  // Restore developer
  adminRouter.post('/:id/restore', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const principal = requireApproval(req, res);
    if (!principal) return;

    const id = String(req.params.id || '').trim();
    try {
      const existingAll = await loadDevelopers();
      const existing = existingAll.find((d) => d.id === id);
      if (!existing) {
        res.status(404).json({ ok: false, code: 'NOT_FOUND', message: 'Developer not found.' });
        return;
      }

      const updated: DeveloperProfile = {
        ...existing,
        archiveStatus: 'Active',
        mergedIntoDeveloperId: undefined,
        updatedAt: new Date().toISOString(),
      };
      await saveDeveloper(updated);
      if (deps.db.isConfigured() && typeof deps.db.setDeveloperArchiveStatus === 'function') {
        await deps.db.setDeveloperArchiveStatus(id, 'Active').catch(() => null);
      }

      await deps.db.recordAuditLog({
        actorId: principal.id,
        actorEmail: principal.email,
        actorRole: principal.role,
        action: 'RESTORE_DEVELOPER',
        resourceType: 'tlc_developers',
        resourceId: id,
      });

      res.json({ ok: true, developer: updated });
    } catch {
      res.status(503).json({ ok: false, code: 'DEVELOPER_RESTORE_FAILED' });
    }
  });

  // Non-destructive duplicate comparison
  adminRouter.post('/duplicates/review', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const principal = requireStaff(req, res);
    if (!principal) return;

    const primaryId = typeof req.body?.primaryId === 'string' ? req.body.primaryId.trim() : '';
    const candidateId = typeof req.body?.candidateId === 'string' ? req.body.candidateId.trim() : '';
    if (!primaryId || !candidateId || primaryId === candidateId) {
      res.status(400).json({ ok: false, code: 'INVALID_COMPARE', message: 'Select two distinct developers to compare.' });
      return;
    }

    try {
      const [developers, projects] = await Promise.all([loadDevelopers(), loadCommercialProjects()]);
      const summaries = buildDeveloperSummaries(developers, projects);
      const primary = summaries.find((s) => s.developer.id === primaryId);
      const candidate = summaries.find((s) => s.developer.id === candidateId);
      if (!primary || !candidate) {
        res.status(404).json({ ok: false, code: 'NOT_FOUND', message: 'Developer record not found.' });
        return;
      }

      res.json({
        ok: true,
        primary,
        candidate,
        nonDestructiveNote:
          'Review canonical developer identity and optionally archive duplicate with mergedIntoDeveloperId; existing linked project references are never deleted.',
      });
    } catch {
      res.status(503).json({ ok: false, code: 'DEVELOPER_COMPARE_FAILED' });
    }
  });

  return { publicRouter, adminRouter };
}
