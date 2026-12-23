import express from 'express';
import type { CleanupReviewRow } from './projectCleanupReview.js';
import { UserRole } from '../src/types/tlc.js';
import {
  ProjectCleanupAuditEntry,
  ProjectCleanupRecord,
  ProjectGovernanceUnavailableError,
  transitionProjectGovernanceState,
} from './projectCleanup.js';
import type { CleanupReviewRow } from './projectCleanupReview.js';

export interface ProjectCleanupRepository {
  listReview?: () => Promise<CleanupReviewRow[]>;
  mutationsEnabled?: boolean;
  getProjectForCleanup: (projectId: string) => Promise<ProjectCleanupRecord | null>;
  saveProjectGovernance: (
    project: ProjectCleanupRecord,
    audit: ProjectCleanupAuditEntry
  ) => Promise<void>;
  listProjectGovernanceAudit?: (
    projectId?: string,
    limit?: number
  ) => Promise<ProjectCleanupAuditEntry[]>;
}

function requireActiveSuperAdmin(
  req: express.Request,
  res: express.Response
): { id?: string; email?: string; role: string; status: string } | null {
  const principal = (req as any).principal;
  if (!principal || principal.tokenVerified !== true) {
    res.status(401).json({ ok: false, code: 'AUTH_REQUIRED', message: 'Authentication required.' });
    return null;
  }
  if (principal.role !== UserRole.SUPER_ADMIN || principal.status !== 'Active') {
    res.status(403).json({ ok: false, code: 'FORBIDDEN', message: 'Active Super Admin required.' });
    return null;
  }
  return principal;
}

export function createProjectCleanupRouter(repo: ProjectCleanupRepository): express.Router {
  const router = express.Router();
  router.use(express.json({ limit: '32kb' }));

  router.get('/cleanup-review', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    if (!requireActiveSuperAdmin(req, res)) return;

    const offset = req.query.offset !== undefined ? Number(req.query.offset) : 0;
    const limit = req.query.limit !== undefined ? Number(req.query.limit) : 50;
    const queue = String(req.query.queue ?? 'all');
    if (
      !Number.isSafeInteger(offset) ||
      offset < 0 ||
      !Number.isSafeInteger(limit) ||
      limit < 1 ||
      limit > 100 ||
      !['all', 'active', 'pending', 'archived', 'duplicates'].includes(queue)
    ) {
      res.status(400).json({ ok: false, code: 'INVALID_PAGE', message: 'Valid offset, limit (1-100), and queue are required.' });
      return;
    }

    if (!repo.listReview) {
      res.status(503).json({
        ok: false,
        code: 'CLEANUP_REVIEW_UNAVAILABLE',
        message: 'Project cleanup review is not configured on this server.',
      });
      return;
    }

    try {
      const all = await repo.listReview();
      const counts = { active: 0, pending: 0, archived: 0, duplicates: 0 };
      for (const row of all) {
        if (row.queue !== 'duplicates') counts[row.queue] += 1;
        if (row.duplicate) counts.duplicates += 1;
      }
      const rows =
        queue === 'all'
          ? all
          : all.filter((row) => (queue === 'duplicates' ? row.duplicate : row.queue === queue));
      res.json({
        ok: true,
        items: rows.slice(offset, offset + limit),
        total: rows.length,
        counts,
        offset,
        limit,
        mutationsEnabled: repo.mutationsEnabled !== false,
      });
    } catch (err: any) {
      if (err instanceof ProjectGovernanceUnavailableError || err?.statusCode === 503) {
        res.status(503).json({
          ok: false,
          code: err?.code || 'GOVERNANCE_UNAVAILABLE',
          message: err?.message || 'Project cleanup review is temporarily unavailable.',
        });
        return;
      }
      res.status(503).json({
        ok: false,
        code: 'CLEANUP_REVIEW_UNAVAILABLE',
        message: 'Unable to load project cleanup review.',
      });
    }
  });

  const handleAuditList = async (req: express.Request, res: express.Response) => {
    res.set('Cache-Control', 'private, no-store');
    if (!requireActiveSuperAdmin(req, res)) return;
    if (!repo.listProjectGovernanceAudit) {
      res.status(503).json({
        ok: false,
        code: 'GOVERNANCE_AUDIT_UNAVAILABLE',
        message: 'Project governance audit history is not configured on this server.',
      });
      return;
    }
    const paramId = typeof req.params.id === 'string' ? req.params.id.trim() : '';
    const queryId = typeof req.query.projectId === 'string' ? req.query.projectId.trim() : '';
    const projectId = paramId || queryId || undefined;
    const rawLimit = req.query.limit !== undefined ? Number(req.query.limit) : 50;
    if (!Number.isFinite(rawLimit) || rawLimit < 1 || rawLimit > 100) {
      res.status(400).json({ ok: false, code: 'INVALID_LIMIT', message: 'limit must be between 1 and 100.' });
      return;
    }
    try {
      const items = await repo.listProjectGovernanceAudit(projectId, Math.trunc(rawLimit));
      res.json({ ok: true, count: items.length, items });
    } catch (err: any) {
      if (err instanceof ProjectGovernanceUnavailableError || err?.statusCode === 503) {
        res.status(503).json({
          ok: false,
          code: err?.code || 'GOVERNANCE_UNAVAILABLE',
          message: err?.message || 'Project governance audit history is temporarily unavailable.',
        });
        return;
      }
      res.status(500).json({
        ok: false,
        code: 'GOVERNANCE_AUDIT_ERROR',
        message: 'Unable to load project governance audit history.',
      });
    }
  };

  router.get('/cleanup-review', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const principal = req.principal;
    if (!principal?.tokenVerified) { res.status(401).json({ok:false,code:'AUTH_REQUIRED'}); return; }
    if (principal.role !== UserRole.SUPER_ADMIN || principal.status !== 'Active') {
      res.status(403).json({ok:false,code:'FORBIDDEN'}); return;
    }
    const offset = Number(req.query.offset ?? 0), limit = Number(req.query.limit ?? 50);
    const queue = req.query.queue ?? 'all';
    if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(limit) ||
        limit < 1 || limit > 100 || !['all','active','pending','archived','duplicates'].includes(String(queue))) {
      res.status(400).json({ok:false,code:'INVALID_PAGE'}); return;
    }
    try {
      if (!repo.listReview) throw Error('Unavailable');
      const all = await repo.listReview();
      const counts = {active:0,pending:0,archived:0,duplicates:0};
      for (const row of all) {
        if (row.queue !== 'duplicates') counts[row.queue]++;
        if (row.duplicate) counts.duplicates++;
      }
      const rows = queue === 'all' ? all : all.filter(row => queue === 'duplicates' ? row.duplicate : row.queue === queue);
      res.json({ok:true,items:rows.slice(offset,offset+limit),total:rows.length,counts,offset,limit,mutationsEnabled:repo.mutationsEnabled !== false});
    } catch {
      res.status(503).json({ok:false,code:'CLEANUP_REVIEW_UNAVAILABLE'});
    }
  });

  router.get('/governance/audit', handleAuditList);
  router.get('/:id/governance/audit', handleAuditList);

  router.post('/:id/governance', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const principal = requireActiveSuperAdmin(req, res);
    if (!principal) return;
    if (repo.mutationsEnabled === false) {
      res.status(503).json({ok:false,code:'GOVERNANCE_UNAVAILABLE',message:'Archive and restore are locked until identity and upload provenance are verified.'});return;
    }

    if (repo.mutationsEnabled === false) {
      res.status(503).json({
        ok: false,
        code: 'GOVERNANCE_UNAVAILABLE',
        message: 'Project governance mutations are disabled until identity and upload provenance are verified.',
      });
      return;
    }

    const projectId = String(req.params.id || '').trim();
    const action = req.body?.action;
    const reason = typeof req.body?.reason === 'string' ? req.body.reason : undefined;

    if (!projectId || !['archive', 'restore', 'verify', 'publish'].includes(action)) {
      res.status(400).json({ ok: false, code: 'INVALID_REQUEST', message: 'Valid projectId and action are required.' });
      return;
    }

    try {
      const existing = await repo.getProjectForCleanup(projectId);
      if (!existing) {
        res.status(404).json({ ok: false, code: 'NOT_FOUND', message: 'Project not found.' });
        return;
      }

      const { project, audit } = transitionProjectGovernanceState(
        existing,
        action,
        principal.id || principal.email || 'super-admin',
        reason
      );

      await repo.saveProjectGovernance(project, audit);
      res.json({ ok: true, project, audit });
    } catch (err: any) {
      if (err instanceof ProjectGovernanceUnavailableError || err?.statusCode === 503) {
        res.status(503).json({
          ok: false,
          code: err?.code || 'GOVERNANCE_UNAVAILABLE',
          message: err?.message || 'Project governance persistence is temporarily unavailable.',
        });
        return;
      }
      res.status(409).json({
        ok: false,
        code: 'GOVERNANCE_CONFLICT',
        message: err?.message || 'Unable to update project governance state.',
      });
    }
  });

  return router;
}
