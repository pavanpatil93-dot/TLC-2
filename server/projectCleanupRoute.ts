import express from 'express';
import { UserRole } from '../src/types/tlc.js';
import {
  ProjectCleanupAuditEntry,
  ProjectCleanupRecord,
  ProjectGovernanceUnavailableError,
  transitionProjectGovernanceState,
} from './projectCleanup.js';

export interface ProjectCleanupRepository {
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

  router.get('/governance/audit', handleAuditList);
  router.get('/:id/governance/audit', handleAuditList);

  router.post('/:id/governance', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const principal = requireActiveSuperAdmin(req, res);
    if (!principal) return;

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
