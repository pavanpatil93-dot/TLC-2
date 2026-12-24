import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import http from 'node:http';
import { UserRole } from '../src/types/tlc.js';
import {
  createDeveloperPortalRouter,
  createInMemoryDeveloperPortalStore,
  type DeveloperPortalPrincipal,
  type DeveloperProjectSummary,
} from '../server/developerPortalRoute.js';

function startTestServer() {
  const store = createInMemoryDeveloperPortalStore();
  const auditLogs: Array<Record<string, unknown>> = [];
  const projects = new Map<string, DeveloperProjectSummary>([
    [
      'prj-gagan-grant-bay',
      {
        id: 'prj-gagan-grant-bay',
        officialName: 'Gagan Grant Bay',
        division: 'Commercial',
        locality: 'Kharadi',
        publicationState: 'Published',
        developerName: 'Gagan Developers',
        authorizedAccountIds: [],
      },
    ],
    [
      'prj-synth-tower',
      {
        id: 'prj-synth-tower',
        officialName: 'Synthetic Tower Alpha',
        division: 'Commercial',
        locality: 'Baner',
        publicationState: 'Published',
        developerName: 'Synthetic Realty',
        authorizedAccountIds: ['existing-dev-0'],
      },
    ],
  ]);

  const profiles = new Map<string, { name: string; company: string; email: string; phone: string; reraNumber: string }>([
    [
      'dev-gagan-1',
      {
        name: 'Gagan Representative',
        company: 'Gagan Developers',
        email: 'rep@gagandevelopers.example',
        phone: '9876543210',
        reraNumber: 'P52100099999',
      },
    ],
    [
      'dev-synth-2',
      {
        name: 'Alpha Rep',
        company: 'Synthetic Realty',
        email: 'alpha@synthetic.example',
        phone: '9876500000',
        reraNumber: 'P52100011111',
      },
    ],
  ]);

  const principals: Record<string, DeveloperPortalPrincipal> = {
    'dev-gagan': {
      userId: 'dev-gagan-1',
      role: UserRole.DEVELOPER,
      status: 'Active',
      tokenVerified: true,
    },
    'dev-synth': {
      userId: 'dev-synth-2',
      role: UserRole.DEVELOPER,
      status: 'Active',
      tokenVerified: true,
    },
    admin: {
      userId: 'admin-1',
      role: UserRole.ADMIN,
      status: 'Active',
      tokenVerified: true,
    },
    broker: {
      userId: 'broker-1',
      role: UserRole.BROKER,
      status: 'Active',
      tokenVerified: true,
    },
    readonly: {
      userId: 'ro-1',
      role: UserRole.READ_ONLY,
      status: 'Active',
      tokenVerified: true,
    },
    super: {
      userId: 'super-1',
      name: 'Super Admin',
      email: 'super@tlc.example',
      role: UserRole.SUPER_ADMIN,
      status: 'Active',
      tokenVerified: true,
    },
  };

  const app = express();
  app.use(express.json());
  app.use(
    '/api/developer',
    createDeveloperPortalRouter({
      store,
      getPrincipal: (req) => {
        const key = String(req.headers['x-test-principal'] || '');
        return principals[key] ?? null;
      },
      getProjectById: async (id) => projects.get(id) ?? null,
      listProjects: async () => Array.from(projects.values()),
      getDeveloperProfileSnapshot: async (userId) => profiles.get(userId) ?? null,
      associateProjectWithDeveloper: async ({ projectId, developerAccountId }) => {
        const proj = projects.get(projectId);
        if (!proj) return { ok: false, status: 404, message: 'Project not found.' };
        const prev = Array.isArray(proj.authorizedAccountIds) ? proj.authorizedAccountIds : [];
        const next = Array.from(new Set([...prev, developerAccountId]));
        projects.set(projectId, {
          ...proj,
          authorizedAccountIds: next,
          developerId: proj.developerId || developerAccountId,
        });
        return { ok: true, authorizedAccountIds: next, developerId: proj.developerId || developerAccountId };
      },
      recordAuditLog: async (entry) => {
        auditLogs.push(entry);
      },
    }),
  );

  const server = http.createServer(app);
  return new Promise<{
    baseUrl: string;
    projects: typeof projects;
    auditLogs: typeof auditLogs;
    store: typeof store;
    close: () => Promise<void>;
  }>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as { port: number };
      resolve({
        baseUrl: `http://127.0.0.1:${addr.port}`,
        projects,
        auditLogs,
        store,
        close: () => new Promise<void>((res) => server.close(() => res())),
      });
    });
  });
}

async function reqJson(
  baseUrl: string,
  path: string,
  options: { method?: string; principal?: string; body?: unknown } = {},
) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (options.principal) headers['x-test-principal'] = options.principal;
  const res = await fetch(`${baseUrl}${path}`, {
    method: options.method || 'GET',
    headers,
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });
  return { status: res.status, json: (await res.json()) as any };
}

test('Gagan Grant Bay claim connects to Super Admin queue without auto-approval and enforces RBAC', async () => {
  const ctx = await startTestServer();
  try {
    // 1. Existing Gagan Grant Bay claim is submitted via the existing developer submission route
    const submit = await reqJson(ctx.baseUrl, '/api/developer/claims', {
      method: 'POST',
      principal: 'dev-gagan',
      body: {
        projectId: 'prj-gagan-grant-bay',
        projectName: 'Gagan Grant Bay',
        type: 'Claim',
        note: 'Authorized Gagan Developers representative requesting project association.',
        verificationDocuments: [
          {
            label: 'Authorization Letter',
            url: 'https://example.com/gagan-grant-bay-auth.pdf',
            type: 'PDF',
          },
          {
            label: 'Malicious Link Ignored',
            url: 'javascript:alert(1)',
          },
        ],
      },
    });
    assert.equal(submit.status, 201);
    assert.equal(submit.json.ok, true);
    const gaganClaim = submit.json.data.claim;
    assert.equal(gaganClaim.status, 'Submitted');
    assert.equal(gaganClaim.projectName, 'Gagan Grant Bay');
    assert.equal(gaganClaim.developerName, 'Gagan Representative');
    assert.equal(gaganClaim.developerCompany, 'Gagan Developers');
    assert.equal(gaganClaim.verificationDocuments[0].url, 'https://example.com/gagan-grant-bay-auth.pdf');
    assert.equal(gaganClaim.verificationDocuments[1].url, undefined);

    // Must NOT auto-approve or auto-associate the project
    assert.deepEqual(ctx.projects.get('prj-gagan-grant-bay')?.authorizedAccountIds, []);

    // 2. Non-Super Admin roles are strictly blocked from admin claim list & review
    const unauth = await reqJson(ctx.baseUrl, '/api/developer/admin/claims');
    assert.equal(unauth.status, 401);
    for (const role of ['dev-gagan', 'admin', 'broker', 'readonly']) {
      const deniedList = await reqJson(ctx.baseUrl, '/api/developer/admin/claims', { principal: role });
      assert.equal(deniedList.status, 403, `${role} must not list admin claims`);
      const deniedReview = await reqJson(ctx.baseUrl, `/api/developer/admin/claims/${gaganClaim.id}/review`, {
        method: 'POST',
        principal: role,
        body: { action: 'approve' },
      });
      assert.equal(deniedReview.status, 403, `${role} must not review claims`);
    }

    // 3. Super Admin sees Gagan Grant Bay claim with pending count = 1, details, docs, and audit history
    const listRes = await reqJson(ctx.baseUrl, '/api/developer/admin/claims', { principal: 'super' });
    assert.equal(listRes.status, 200);
    assert.equal(listRes.json.data.pendingCount, 1);
    assert.equal(listRes.json.data.claims.length, 1);
    assert.equal(listRes.json.data.claims[0].projectName, 'Gagan Grant Bay');
    assert.equal(listRes.json.data.claims[0].status, 'Submitted');
    assert.equal(listRes.json.data.claims[0].auditHistory.length, 1);
    assert.equal(listRes.json.data.claims[0].auditHistory[0].action, 'submitted');

    // 4. Request Documents requires a note and updates status without associating project
    const missingNote = await reqJson(ctx.baseUrl, `/api/developer/admin/claims/${gaganClaim.id}/review`, {
      method: 'POST',
      principal: 'super',
      body: { action: 'request_documents', note: '' },
    });
    assert.equal(missingNote.status, 400);

    const reqDocs = await reqJson(ctx.baseUrl, `/api/developer/admin/claims/${gaganClaim.id}/review`, {
      method: 'POST',
      principal: 'super',
      body: {
        action: 'request_documents',
        note: 'Please upload signed board resolution and MahaRERA authority letter.',
      },
    });
    assert.equal(reqDocs.status, 200);
    assert.equal(reqDocs.json.data.claim.status, 'Documents Requested');
    assert.equal(reqDocs.json.data.claim.auditHistory.length, 2);
    assert.deepEqual(ctx.projects.get('prj-gagan-grant-bay')?.authorizedAccountIds, []);

    // Verify Developer Dashboard sees updated status and Super Admin note
    const devView = await reqJson(ctx.baseUrl, '/api/developer/claims', { principal: 'dev-gagan' });
    assert.equal(devView.status, 200);
    assert.equal(devView.json.data.claims[0].status, 'Documents Requested');
    assert.match(devView.json.data.claims[0].adminNote, /board resolution/i);

    // Gagan Grant Bay claim remains NOT approved
    assert.notEqual(devView.json.data.claims[0].status, 'Approved');
  } finally {
    await ctx.close();
  }
});

test('Super Admin approve associates project, preserves existing accounts, records audit history, and reject blocks re-review', async () => {
  const ctx = await startTestServer();
  try {
    // Claim 1: Approved workflow
    const c1 = await reqJson(ctx.baseUrl, '/api/developer/claims', {
      method: 'POST',
      principal: 'dev-synth',
      body: {
        projectId: 'prj-synth-tower',
        type: 'Claim',
        note: 'Authorized director claim for Synthetic Tower Alpha.',
      },
    });
    assert.equal(c1.status, 201);
    const approveRes = await reqJson(ctx.baseUrl, `/api/developer/admin/claims/${c1.json.data.claim.id}/review`, {
      method: 'POST',
      principal: 'super',
      body: { action: 'approve', note: 'Verified MahaRERA & authorization letter.' },
    });
    assert.equal(approveRes.status, 200);
    assert.equal(approveRes.json.data.claim.status, 'Approved');
    assert.deepEqual(ctx.projects.get('prj-synth-tower')?.authorizedAccountIds, ['existing-dev-0', 'dev-synth-2']);
    assert.equal(approveRes.json.data.claim.auditHistory.length, 3);
    assert.equal(approveRes.json.data.claim.auditHistory[1].action, 'approved');
    assert.equal(approveRes.json.data.claim.auditHistory[2].action, 'project_associated');

    // Developer Dashboard sees Approved
    const devAfterApprove = await reqJson(ctx.baseUrl, '/api/developer/claims', { principal: 'dev-synth' });
    assert.equal(devAfterApprove.json.data.claims[0].status, 'Approved');

    // Re-reviewing an approved claim returns 409 Conflict
    const reReview = await reqJson(ctx.baseUrl, `/api/developer/admin/claims/${c1.json.data.claim.id}/review`, {
      method: 'POST',
      principal: 'super',
      body: { action: 'reject', note: 'Attempted reversal.' },
    });
    assert.equal(reReview.status, 409);

    // Claim 2: Rejected workflow (does not associate)
    const c2 = await reqJson(ctx.baseUrl, '/api/developer/claims', {
      method: 'POST',
      principal: 'dev-gagan',
      body: {
        projectId: 'prj-gagan-grant-bay',
        type: 'Claim',
        note: 'Unverified test claim.',
      },
    });
    const rejectRes = await reqJson(ctx.baseUrl, `/api/developer/admin/claims/${c2.json.data.claim.id}/review`, {
      method: 'POST',
      principal: 'super',
      body: { action: 'reject', note: 'Insufficient authorization evidence.' },
    });
    assert.equal(rejectRes.status, 200);
    assert.equal(rejectRes.json.data.claim.status, 'Rejected');
    assert.deepEqual(ctx.projects.get('prj-gagan-grant-bay')?.authorizedAccountIds, []);

    // Audit log recorded submit + approve + submit + reject
    const actions = ctx.auditLogs.map((a) => a.action);
    assert.ok(actions.includes('DEVELOPER_PROJECT_CLAIM_SUBMITTED'));
    assert.ok(actions.includes('DEVELOPER_PROJECT_CLAIM_APPROVED'));
    assert.ok(actions.includes('DEVELOPER_PROJECT_CLAIM_REJECTED'));
  } finally {
    await ctx.close();
  }
});
