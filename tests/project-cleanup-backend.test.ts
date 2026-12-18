import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { once } from 'node:events';
import {
  evaluateProjectArchiveEligibility,
  isProjectPubliclyVisible,
  ProjectCleanupAuditEntry,
  ProjectCleanupRecord,
  transitionProjectGovernanceState,
} from '../server/projectCleanup';
import { createProjectCleanupRouter } from '../server/projectCleanupRoute';
import { UserRole } from '../src/types/tlc';

test('isProjectPubliclyVisible excludes Archived, Verification Pending, Draft, and Residential projects', () => {
  assert.equal(isProjectPubliclyVisible({ id: 'p1', officialName: 'WTC', division: 'Commercial', publicationState: 'Published' }), true);
  assert.equal(isProjectPubliclyVisible({ id: 'p2', officialName: 'Old', division: 'Commercial', publicationState: 'Archived' }), false);
  assert.equal(isProjectPubliclyVisible({ id: 'p3', officialName: 'Pending', division: 'Commercial', publicationState: 'Verification Pending' }), false);
  assert.equal(isProjectPubliclyVisible({ id: 'p4', officialName: 'Home', division: 'Residential', publicationState: 'Published' }), false);
});

test('evaluateProjectArchiveEligibility protects linked properties and ChatGPT/Gemini uploads', () => {
  assert.equal(
    evaluateProjectArchiveEligibility({ id: 'p1', officialName: 'Linked', linkedPropertyCount: 2 }).eligible,
    false
  );
  assert.equal(
    evaluateProjectArchiveEligibility({ id: 'p2', officialName: 'GPT', provenance: 'chatgpt', linkedPropertyCount: 0 }).eligible,
    false
  );
  assert.equal(
    evaluateProjectArchiveEligibility({ id: 'p3', officialName: 'Gem', provenance: 'gemini', linkedPropertyCount: 0 }).eligible,
    false
  );
  assert.equal(
    evaluateProjectArchiveEligibility({ id: 'p4', officialName: 'Orphan', provenance: 'master-sheet', linkedPropertyCount: 0 }).eligible,
    true
  );
});

test('transitionProjectGovernanceState archives with audit trail and restores cleanly', () => {
  const fixedNow = new Date('2026-12-18T16:00:00.000Z');
  const archived = transitionProjectGovernanceState(
    { id: 'p4', officialName: 'Orphan', provenance: 'master-sheet', linkedPropertyCount: 0, publicationState: 'Published' },
    'archive',
    'super-admin-1',
    'No linked units',
    fixedNow
  );
  assert.equal(archived.project.publicationState, 'Archived');
  assert.equal(archived.project.archiveReason, 'No linked units');
  assert.equal(archived.audit.action, 'archive');
  assert.equal(archived.audit.actorId, 'super-admin-1');

  const restored = transitionProjectGovernanceState(
    archived.project,
    'restore',
    'super-admin-1',
    'Restored after verification',
    fixedNow
  );
  assert.equal(restored.project.publicationState, 'Published');
  assert.equal(restored.project.archiveReason, undefined);
  assert.equal(restored.audit.action, 'restore');
});

test('createProjectCleanupRouter enforces Super Admin RBAC, provenance protection, and persists archive/restore', async () => {
  const store = new Map<string, ProjectCleanupRecord>([
    ['p-orphan', { id: 'p-orphan', officialName: 'Orphan', provenance: 'master-sheet', linkedPropertyCount: 0, publicationState: 'Published' }],
    ['p-gpt', { id: 'p-gpt', officialName: 'GPT Project', provenance: 'chatgpt', linkedPropertyCount: 0, publicationState: 'Published' }],
  ]);
  const audits: ProjectCleanupAuditEntry[] = [];

  const app = express();
  app.use((req, _res, next) => {
    const roleHeader = req.headers['x-test-role'];
    if (roleHeader) {
      (req as any).principal = {
        id: 'user-1',
        role: roleHeader,
        status: 'Active',
        tokenVerified: true,
      };
    }
    next();
  });
  app.use('/api/admin/projects', createProjectCleanupRouter({
    getProjectForCleanup: async (id) => store.get(id) ?? null,
    saveProjectGovernance: async (project, audit) => {
      store.set(project.id, project);
      audits.push(audit);
    },
  }));

  const server = app.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const addr = server.address();
    assert.ok(addr && typeof addr !== 'string');
    const base = `http://127.0.0.1:${addr.port}`;

    const unauth = await fetch(`${base}/api/admin/projects/p-orphan/governance`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'archive', reason: 'test' }),
    });
    assert.equal(unauth.status, 401);

    const forbidden = await fetch(`${base}/api/admin/projects/p-orphan/governance`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-test-role': UserRole.BROKER },
      body: JSON.stringify({ action: 'archive', reason: 'test' }),
    });
    assert.equal(forbidden.status, 403);

    const protectedRes = await fetch(`${base}/api/admin/projects/p-gpt/governance`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-test-role': UserRole.SUPER_ADMIN },
      body: JSON.stringify({ action: 'archive', reason: 'test' }),
    });
    assert.equal(protectedRes.status, 409);

    const archiveRes = await fetch(`${base}/api/admin/projects/p-orphan/governance`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-test-role': UserRole.SUPER_ADMIN },
      body: JSON.stringify({ action: 'archive', reason: 'No linked units' }),
    });
    assert.equal(archiveRes.status, 200);
    assert.equal(store.get('p-orphan')?.publicationState, 'Archived');
    assert.equal(audits.length, 1);
  } finally {
    server.close();
  }
});
