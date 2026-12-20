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

import { buildCleanupReview } from '../server/projectCleanupReview';
import type { DirectoryProject, PropertyItem } from '../src/types/tlc';

test('cleanup review matches explicit project IDs, alternate names and duplicate names without proposing deletion', () => {
  const project = (id:string, officialName:string, extra:object = {}) => ({id, officialName, division:'Commercial', locality:'Pune', ...extra}) as DirectoryProject;
  const rows = buildCleanupReview([
    project('prj-1','Gera Imperium Alpha',{alternateName:'GIA'}),
    project('prj-2','Gera-Imperium Alpha'),
    project('prj-3','GPT Project',{provenance:'ChatGPT'}),
    project('prj-4','Unknown'),
    project('TLC-PRJ-DRAFT-1','Draft'),
    project('prj-5','Residential',{division:'Residential'}),
  ], [
    {projectName:'GIA'} as PropertyItem,
    {projectId:'prj-1',projectName:'alternate spelling'} as PropertyItem,
  ]);
  assert.equal(rows.length,5);
  assert.equal(rows.find(r=>r.id==='prj-1')?.linkedUnits,2);
  assert.equal(rows.filter(r=>r.duplicate).length,2);
  assert.equal(rows.find(r=>r.id==='prj-3')?.protection,'Protected AI-assisted upload');
  assert.equal(rows.find(r=>r.id==='prj-4')?.provenance,'Unknown');
  assert.equal(rows.find(r=>r.id==='TLC-PRJ-DRAFT-1')?.queue,'pending');
  assert.ok(rows.every(r=>!r.archiveEligible));
  assert.equal(evaluateProjectArchiveEligibility({id:'p',officialName:'Unknown',linkedPropertyCount:0}).eligible,false);
  assert.equal(evaluateProjectArchiveEligibility({id:'prj-1',officialName:'Sheet',linkedPropertyCount:0,provenance:'master-sheet'}).eligible,false);
  assert.throws(()=>transitionProjectGovernanceState({id:'TLC-PRJ-DRAFT-1',officialName:'Draft'},'publish','admin'));
});
test('cleanup HTTP review is private, paginated and refuses mutations without touching records', async () => {
  const app=express(); let reads=0, writes=0;
  app.use((req,_res,next)=>{
    if(req.headers['x-test-role']) (req as any).principal={id:'fixture',role:req.headers['x-test-role'],status:req.headers['x-test-status']??'Active',tokenVerified:true};
    next();
  });
  const items=buildCleanupReview([{id:'prj-1',officialName:'First',division:'Commercial',locality:'Pune'} as DirectoryProject],[]);
  app.use('/api/admin/projects',createProjectCleanupRouter({
    mutationsEnabled:false,
    listReview:async()=>{reads++;return items;},
    getProjectForCleanup:async()=>{throw Error('Must not read for mutation');},
    saveProjectGovernance:async()=>{writes++;},
  }));
  const server=app.listen(0,'127.0.0.1'); await once(server,'listening');
  const addr=server.address();assert.ok(addr&&typeof addr!=='string');
  const base=`http://127.0.0.1:${addr.port}/api/admin/projects`;
  try {
    assert.equal((await fetch(base+'/cleanup-review')).status,401);
    assert.equal((await fetch(base+'/cleanup-review',{headers:{'x-test-role':UserRole.ADMIN}})).status,403);
    assert.equal((await fetch(base+'/cleanup-review',{headers:{'x-test-role':UserRole.SUPER_ADMIN,'x-test-status':'Suspended'}})).status,403);
    const headers={'x-test-role':UserRole.SUPER_ADMIN};
    assert.equal((await fetch(base+'/cleanup-review?limit=101',{headers})).status,400);
    assert.equal(reads,0);
    const result=await fetch(base+'/cleanup-review?limit=1',{headers});
    assert.equal(result.status,200); assert.equal(result.headers.get('cache-control'),'private, no-store');
    assert.equal((await result.json()).total,1);
    assert.equal((await fetch(base+'/prj-1/governance',{method:'POST',headers})).status,503);
    assert.equal(writes,0);
  }finally{server.close();}
});

test('cleanup HTTP review filters queues, computes counts, paginates cleanly, and rejects invalid queues', async () => {
  const app = express();
  app.use((req, _res, next) => {
    if (req.headers['x-test-role']) {
      (req as any).principal = {
        id: 'super-1',
        role: req.headers['x-test-role'],
        status: 'Active',
        tokenVerified: true,
      };
    }
    next();
  });
  const items = buildCleanupReview(
    [
      { id: 'prj-a', officialName: 'Alpha Tower', division: 'Commercial', locality: 'Kharadi' } as DirectoryProject,
      { id: 'prj-b', officialName: 'Alpha-Tower', division: 'Commercial', locality: 'Kharadi' } as DirectoryProject,
      { id: 'TLC-PRJ-DRAFT-1', officialName: 'Beta Park', division: 'Commercial', locality: 'Baner' } as DirectoryProject,
      { id: 'TLC-PRJ-ARCH-1', officialName: 'Old Hub', division: 'Commercial', locality: 'Hinjewadi', publicationState: 'Archived' } as DirectoryProject & { publicationState?: string },
    ],
    []
  );
  app.use(
    '/api/admin/projects',
    createProjectCleanupRouter({
      mutationsEnabled: true,
      listReview: async () => items,
      getProjectForCleanup: async () => null,
      saveProjectGovernance: async () => {},
    })
  );
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const addr = server.address();
  assert.ok(addr && typeof addr !== 'string');
  const base = `http://127.0.0.1:${addr.port}/api/admin/projects`;
  const headers = { 'x-test-role': UserRole.SUPER_ADMIN };
  try {
    assert.equal((await fetch(base + '/cleanup-review?queue=bogus', { headers })).status, 400);
    const dupRes = await fetch(base + '/cleanup-review?queue=duplicates&offset=1&limit=1', { headers });
    assert.equal(dupRes.status, 200);
    const dupJson = await dupRes.json();
    assert.equal(dupJson.total, 2);
    assert.equal(dupJson.items.length, 1);
    assert.deepEqual(dupJson.counts, { active: 2, pending: 1, archived: 1, duplicates: 2 });
    assert.equal(dupJson.mutationsEnabled, true);

    const archRes = await fetch(base + '/cleanup-review?queue=archived', { headers });
    assert.equal(archRes.status, 200);
    const archJson = await archRes.json();
    assert.equal(archJson.total, 1);
    assert.equal(archJson.items[0].id, 'TLC-PRJ-ARCH-1');
  } finally {
    server.close();
  }
});
