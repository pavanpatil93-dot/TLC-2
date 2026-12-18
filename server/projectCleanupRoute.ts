import express from 'express';
import { UserRole } from '../src/types/tlc.js';
import {
  ProjectCleanupAuditEntry,
  ProjectCleanupRecord,
  transitionProjectGovernanceState,
} from './projectCleanup.js';

export interface ProjectCleanupRepository {
  getProjectForCleanup: (projectId: string) => Promise<ProjectCleanupRecord | null>;
  saveProjectGovernance: (
    project: ProjectCleanupRecord,
    audit: ProjectCleanupAuditEntry
  ) => Promise<void>;
}

export function createProjectCleanupRouter(repo: ProjectCleanupRepository): express.Router {
  const router = express.Router();
  router.use(express.json({ limit: '32kb' }));

  router.post('/:id/governance', async (req, res) => {
    const principal = (req as any).principal;
    if (!principal || principal.tokenVerified !== true) {
      res.status(401).json({ ok: false, code: 'AUTH_REQUIRED', message: 'Authentication required.' });
      return;
    }
    if (principal.role !== UserRole.SUPER_ADMIN || principal.status !== 'Active') {
      res.status(403).json({ ok: false, code: 'FORBIDDEN', message: 'Active Super Admin required.' });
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
      res.status(409).json({
        ok: false,
        code: 'GOVERNANCE_CONFLICT',
        message: err?.message || 'Unable to update project governance state.',
      });
    }
  });

  return router;
}
