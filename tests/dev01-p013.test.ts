import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import {
  UserRole,
  type DirectoryProject,
  type UserProfileRecord,
} from '../src/types/tlc.js';
import { createTlcApiApp, type TlcServerDeps } from '../server/app.js';

async function startP013Harness() {
  const prevProjAuth = process.env.TLC_DATABASE_PROJECT_AUTHORITY;
  process.env.TLC_DATABASE_PROJECT_AUTHORITY = '1';

  const projects: DirectoryProject[] = [
    {
      id: 'prj-p013-canonical',
      officialName: 'Canonical Business Park',
      developerId: '',
      developerName: 'Canonical Developers',
      division: 'Commercial',
      category: 'Commercial',
      subcategory: 'IT Park',
      zone: 'East Pune',
      locality: 'Kharadi',
      reraNumber: 'P52100091301',
      verificationStatus: 'Verified',
      constructionStatus: 'Ready to Move',
      expectedPossession: 'Immediate',
      areaRange: '2,000 - 10,000 sq.ft.',
      priceRange: 'INR 95 - 115 / sq.ft.',
      configurationsSummary: 'Grade A Offices',
      publicationState: 'Under Review',
    },
    {
      id: 'prj-p013-merged',
      officialName: 'Merged Duplicate Park',
      developerId: '',
      developerName: 'Merged Dev',
      division: 'Commercial',
      category: 'Commercial',
      subcategory: 'IT Park',
      zone: 'East Pune',
      locality: 'Kharadi',
      reraNumber: 'P52100091302',
      verificationStatus: 'Pending',
      constructionStatus: 'Ready to Move',
      expectedPossession: 'Immediate',
      areaRange: '1,000 - 5,000 sq.ft.',
      priceRange: 'INR 90 - 110 / sq.ft.',
      configurationsSummary: 'Grade A Offices',
      publicationState: 'Under Review',
    },
    {
      id: 'prj-p013-archived',
      officialName: 'Archived Park',
      developerId: '',
      developerName: 'Archived Dev',
      division: 'Commercial',
      category: 'Commercial',
      subcategory: 'IT Park',
      zone: 'West Pune',
      locality: 'Baner',
      reraNumber: 'P52100091303',
      verificationStatus: 'Pending',
      constructionStatus: 'Ready to Move',
      expectedPossession: 'Immediate',
      areaRange: '1,000 - 5,000 sq.ft.',
      priceRange: 'INR 85 - 105 / sq.ft.',
      configurationsSummary: 'Commercial',
      publicationState: 'Archived',
    },
  ];

  const projectEdits = new Map<string, Partial<DirectoryProject>>([
    ['prj-p013-merged', { mergedIntoProjectId: 'prj-p013-canonical' }],
  ]);

  const userProfiles = new Map<string, UserProfileRecord>([
    [
      'dev-pending-1',
      {
        userId: 'dev-pending-1',
        name: 'Pending Dev',
        email: 'devpending@example.invalid',
        phone: '9822001301',
        role: UserRole.DEVELOPER,
        status: 'Pending Approval',
        company: 'Canonical Developers',
        reraNumber: 'P52100091301',
      },
    ],
  ]);

  let sourcingCalls = 0;

  const principals: Record<string, any> = {
    'admin-verified': {
      id: 'admin-1',
      email: 'admin@theleasingcompany.in',
      name: 'Verified Super Admin',
      phone: '9999999999',
      role: UserRole.SUPER_ADMIN,
      status: 'Active',
      division: 'All Businesses',
      authProvider: 'staff',
      tokenVerified: true,
    },
    'dev-active': {
      id: 'dev-active-1',
      email: 'devactive@example.invalid',
      name: 'Active Dev',
      phone: '9822001302',
      company: 'Canonical Developers',
      role: UserRole.DEVELOPER,
      status: 'Active',
      division: 'External Portal',
      authProvider: 'email',
      tokenVerified: true,
    },
  };

  const app = createTlcApiApp({
    config: { isProduction: false, resolvedAllowedOrigins: [] },
    authService: {
      verifyAccessToken: async (token: string) => principals[token] ?? null,
    },
    db: {
      isConfigured: () => true,
      listProperties: async () => [],
      listCentralMedia: async () => [],
      listProjects: async () => projects.map((p) => structuredClone(p)),
      applyProjectEdits: async (rows: DirectoryProject[]) =>
        rows.map((row) => ({ ...row, ...(projectEdits.get(row.id) ?? {}) })),
      saveProjectEdit: async (project: DirectoryProject, changes: Partial<DirectoryProject>) => {
        const merged = { ...(projectEdits.get(project.id) ?? {}), ...changes };
        projectEdits.set(project.id, merged);
        return merged;
      },
      saveProjectGovernanceFields: async (project: DirectoryProject, patch: Record<string, unknown>) => {
        const merged = { ...(projectEdits.get(project.id) ?? {}), ...patch };
        projectEdits.set(project.id, merged as Partial<DirectoryProject>);
        return merged;
      },
      transitionProjectPublicationState: async (id: string, _expected: string, event: { to: string }) => {
        const target = projects.find((p) => p.id === id);
        if (!target) return false;
        target.publicationState = event.to as DirectoryProject['publicationState'];
        return true;
      },
      recordProjectFieldAudit: async (entry: Record<string, unknown>) => ({ ...entry, id: 1 }),
      listUserProfiles: async () => [...userProfiles.values()],
      getUserProfileById: async (userId: string) => userProfiles.get(userId) ?? null,
      updateUserProfileAccess: async (userId: string, patch: { status?: UserProfileRecord['status'] }) => {
        const existing = userProfiles.get(userId);
        if (!existing) return null;
        const next = { ...existing, ...patch };
        userProfiles.set(userId, next);
        return next;
      },
      sourcing: async () => {
        sourcingCalls += 1;
        return [{ account_id: 'dev-pending-1', state: 'Approved' }];
      },
      recordAuditLog: async () => undefined,
    },
    masterSheet: {
      isConfigured: () => false,
      isAuthorizedSheet: () => false,
      confirmedInventoryCodes: async () => new Set<string>(),
    },
  } as unknown as TlcServerDeps);

  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const base = `http://127.0.0.1:${address.port}`;

  return {
    base,
    projects,
    projectEdits,
    userProfiles,
    getSourcingCalls: () => sourcingCalls,
    close: async () => {
      if (prevProjAuth === undefined) delete process.env.TLC_DATABASE_PROJECT_AUTHORITY;
      else process.env.TLC_DATABASE_PROJECT_AUTHORITY = prevProjAuth;
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

test('TLC-DEV01-P013: projectManagementRoute locks merged projects in action endpoints and bulk-lifecycle', async () => {
  const srv = await startP013Harness();
  try {
    for (const action of ['submit', 'approve', 'publish', 'unpublish']) {
      const res = await fetch(`${srv.base}/api/admin/projects/prj-p013-merged/${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer admin-verified' },
        body: JSON.stringify({ reason: 'https://maharera.mahaonline.gov.in/project' }),
      });
      assert.equal(res.status, 409, `Expected 409 for merged project ${action}`);
      assert.equal(((await res.json()) as { code?: string }).code, 'PROJECT_MERGED_LOCKED');
    }

    const bulkRes = await fetch(`${srv.base}/api/admin/projects/bulk-lifecycle`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer admin-verified' },
      body: JSON.stringify({
        projectIds: ['prj-p013-merged', 'prj-p013-canonical'],
        action: 'approve',
        reason: 'https://maharera.mahaonline.gov.in/project',
      }),
    });
    assert.equal(bulkRes.status, 200);
    const bulkBody = (await bulkRes.json()) as {
      succeeded: string[];
      skipped: Array<{ id: string; reason: string }>;
    };
    assert.deepEqual(bulkBody.succeeded, ['prj-p013-canonical']);
    assert.equal(bulkBody.skipped.length, 1);
    assert.equal(bulkBody.skipped[0].id, 'prj-p013-merged');
    assert.match(bulkBody.skipped[0].reason, /merged duplicate/i);
  } finally {
    await srv.close();
  }
});

test('TLC-DEV01-P013: developer claims & Super Admin association/sourcing approvals block merged or archived projects', async () => {
  const srv = await startP013Harness();
  try {
    // 1. Developer cannot open a claim against a merged duplicate project
    const mergedClaim = await fetch(`${srv.base}/api/developer/claims`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer dev-active' },
      body: JSON.stringify({
        projectId: 'prj-p013-merged',
        type: 'Claim',
        note: 'Claiming merged duplicate',
      }),
    });
    assert.equal(mergedClaim.status, 409);
    assert.equal(((await mergedClaim.json()) as { code?: string }).code, 'PROJECT_MERGED_LOCKED');

    // 2. Super Admin account review with merged/archived projectId aborts before approving user or editing project
    for (const [projId, expectedCode] of [
      ['prj-p013-merged', 'PROJECT_MERGED_LOCKED'],
      ['prj-p013-archived', 'PROJECT_ARCHIVED_LOCKED'],
    ] as const) {
      const reviewRes = await fetch(
        `${srv.base}/api/admin/developer-sales-approvals/account/dev-pending-1/review`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer admin-verified' },
          body: JSON.stringify({ action: 'approve', projectId: projId }),
        }
      );
      assert.equal(reviewRes.status, 409);
      assert.equal(((await reviewRes.json()) as { code?: string }).code, expectedCode);
      assert.equal(srv.userProfiles.get('dev-pending-1')?.status, 'Pending Approval');
    }

    // 3. Super Admin sourcing approval rejects merged/archived project before mutating sourcing state
    for (const [projId, expectedCode] of [
      ['prj-p013-merged', 'PROJECT_MERGED_LOCKED'],
      ['prj-p013-archived', 'PROJECT_ARCHIVED_LOCKED'],
    ] as const) {
      const sourcingRes = await fetch(
        `${srv.base}/api/admin/developer-sales-approvals/sourcing/${projId}/dev-pending-1/review`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer admin-verified' },
          body: JSON.stringify({ action: 'approve', revision: 1 }),
        }
      );
      assert.equal(sourcingRes.status, 409);
      assert.equal(((await sourcingRes.json()) as { code?: string }).code, expectedCode);
    }
    assert.equal(srv.getSourcingCalls(), 0);

    // 4. Approving a claim on a project later merged before review fails cleanly with 409 and leaves claim Submitted
    const validClaimRes = await fetch(`${srv.base}/api/developer/claims`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer dev-active' },
      body: JSON.stringify({
        projectId: 'prj-p013-canonical',
        type: 'Claim',
        note: 'Claiming canonical park',
      }),
    });
    assert.equal(validClaimRes.status, 201);
    const claimId = ((await validClaimRes.json()) as { data: { claim: { id: string } } }).data.claim.id;

    // Simulate canonical project getting merged prior to Super Admin review
    srv.projectEdits.set('prj-p013-canonical', { mergedIntoProjectId: 'prj-p013-target' });
    const approveMergedLater = await fetch(`${srv.base}/api/developer/admin/claims/${claimId}/review`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer admin-verified' },
      body: JSON.stringify({ action: 'approve', note: 'Attempt approve after merge' }),
    });
    assert.equal(approveMergedLater.status, 409);
    const adminClaimsRes = await fetch(`${srv.base}/api/developer/admin/claims`, {
      headers: { Authorization: 'Bearer admin-verified' },
    });
    assert.equal(adminClaimsRes.status, 200);
    const claimsList = ((await adminClaimsRes.json()) as { data: { claims: Array<{ id: string; status: string }> } }).data.claims;
    const targetClaim = claimsList.find((c) => c.id === claimId);
    assert.equal(targetClaim?.status, 'Submitted');
  } finally {
    await srv.close();
  }
});
