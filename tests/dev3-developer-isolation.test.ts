import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { UserRole, type DirectoryProject } from '../src/types/tlc.js';
import {
  createDeveloperPortalRouter,
  createInMemoryDeveloperPortalStore,
  isDeveloperAssociatedWithProject,
} from '../server/developerPortalRoute.js';
import { createProjectManagementRouter } from '../server/projectManagementRoute.js';
import { isApprovalRole, isStaffRole, type AuthenticatedPrincipal } from '../server/roles.js';
import type { TlcDataRepository } from '../server/db.js';
import type { MasterSheetService } from '../server/masterSheet.js';

async function withServer(app: express.Express, fn: (baseUrl: string) => Promise<void>) {
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  try {
    await fn(`http://127.0.0.1:${addr.port}`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

function makeProject(overrides: Partial<DirectoryProject> = {}): DirectoryProject {
  return {
    id: 'prj-panchshil-1',
    officialName: 'Panchshil Tech Park One',
    developerId: 'org-panchshil-1',
    developerName: 'Panchshil Realty',
    division: 'Commercial',
    category: 'Office',
    subcategory: 'IT Park',
    zone: 'East',
    locality: 'Kharadi',
    reraNumber: 'P52100012345',
    verificationStatus: 'Developer Verified',
    constructionStatus: 'Completed',
    expectedPossession: 'Ready',
    areaRange: '5,000 - 25,000 sq.ft.',
    priceRange: '₹95 - ₹115 / sq.ft.',
    configurationsSummary: 'Grade A IT Park',
    developerStockStatus: 'Available',
    publicationState: 'Published',
    builderPocName: 'Private Builder POC',
    builderPocPhone: '9876501111',
    submittedById: 'dev-owner-1',
    authorizedAccountIds: ['dev-authorized-1'],
    ...overrides,
  };
}

test('isDeveloperAssociatedWithProject scopes strictly by verified IDs and never by company/name substring', () => {
  const proj = makeProject();

  assert.equal(
    isDeveloperAssociatedWithProject(proj, {
      userId: 'dev-owner-1',
      role: UserRole.DEVELOPER,
      status: 'Active',
      tokenVerified: true,
    }),
    true,
  );
  assert.equal(
    isDeveloperAssociatedWithProject(proj, {
      userId: 'dev-authorized-1',
      role: UserRole.DEVELOPER,
      status: 'Active',
      tokenVerified: true,
    }),
    true,
  );
  assert.equal(
    isDeveloperAssociatedWithProject(proj, {
      userId: 'dev-org-direct',
      developerId: 'org-panchshil-1',
      role: UserRole.DEVELOPER,
      status: 'Active',
      tokenVerified: true,
    }),
    true,
  );
  assert.equal(
    isDeveloperAssociatedWithProject(
      makeProject({ developerId: 'dev-direct-account', submittedById: undefined, authorizedAccountIds: [] }),
      {
        userId: 'dev-direct-account',
        role: UserRole.DEVELOPER,
        status: 'Active',
        tokenVerified: true,
      },
    ),
    true,
  );

  // Unrelated developer (even with matching company/name substring) is denied
  assert.equal(
    isDeveloperAssociatedWithProject(proj, {
      userId: 'dev-other-panchshil-impostor',
      role: UserRole.DEVELOPER,
      status: 'Active',
      tokenVerified: true,
    }),
    false,
  );
  assert.equal(
    isDeveloperAssociatedWithProject(proj, {
      userId: '',
      role: UserRole.DEVELOPER,
      status: 'Active',
      tokenVerified: true,
    }),
    false,
  );
});

test('Developer Portal HTTP routes enforce 401 anonymous, 403 cross-developer/non-developer/archived, and ID-only scoping', async () => {
  const store = createInMemoryDeveloperPortalStore();
  let currentPrincipal: {
    userId: string;
    developerId?: string;
    role: UserRole;
    status: string;
    tokenVerified: boolean;
  } | null = null;

  const projects: Record<string, DirectoryProject> = {
    'prj-panchshil-1': makeProject(),
    'prj-by-dev-id': makeProject({
      id: 'prj-by-dev-id',
      officialName: 'EON Commercial Tower',
      developerId: 'dev-by-id',
      submittedById: undefined,
      authorizedAccountIds: [],
    }),
    'prj-archived': makeProject({
      id: 'prj-archived',
      officialName: 'Archived Tower',
      publicationState: 'Archived',
      submittedById: 'dev-owner-1',
    }),
  };

  const app = express();
  app.use(express.json());
  app.use(
    '/api/developer',
    createDeveloperPortalRouter({
      store,
      getPrincipal: () => currentPrincipal,
      getProjectById: async (id) => {
        const p = projects[id];
        return p
          ? {
              id: p.id,
              officialName: p.officialName,
              division: p.division,
              developerStockStatus: p.developerStockStatus,
              developerId: p.developerId,
              publicationState: p.publicationState,
              submittedById: p.submittedById,
              authorizedAccountIds: p.authorizedAccountIds,
            }
          : null;
      },
    }),
  );

  await withServer(app, async (base) => {
    // 1. Anonymous (null principal) -> 401 on all developer endpoints
    for (const [method, path, body] of [
      ['GET', '/api/developer/projects/prj-panchshil-1/contacts', undefined],
      ['PUT', '/api/developer/projects/prj-panchshil-1/contacts', { expectedRevision: 0, contacts: [] }],
      ['GET', '/api/developer/claims', undefined],
      ['POST', '/api/developer/claims', { projectId: 'prj-panchshil-1', type: 'Claim', note: 'test' }],
      ['GET', '/api/developer/monetization-status', undefined],
    ] as const) {
      const res = await fetch(`${base}${path}`, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      assert.equal(res.status, 401, `Anonymous ${method} ${path} should return 401`);
    }

    // 2. Pending / Suspended Developer & Non-Developer roles -> 403
    for (const principal of [
      { userId: 'dev-owner-1', role: UserRole.DEVELOPER, status: 'Pending Approval', tokenVerified: true },
      { userId: 'dev-owner-1', role: UserRole.DEVELOPER, status: 'Suspended', tokenVerified: true },
      { userId: 'broker-1', role: UserRole.BROKER, status: 'Active', tokenVerified: true },
      { userId: 'owner-1', role: UserRole.OWNER, status: 'Active', tokenVerified: true },
      { userId: 'client-1', role: UserRole.CLIENT, status: 'Active', tokenVerified: true },
    ]) {
      currentPrincipal = principal;
      const res = await fetch(`${base}/api/developer/projects/prj-panchshil-1/contacts`);
      assert.equal(res.status, 403, `${principal.role} (${principal.status}) should receive 403`);
    }

    // 3. Another active Developer (even with matching company/org prefix) -> 403 on contacts & Correction claims
    currentPrincipal = {
      userId: 'dev-other-2',
      developerId: 'org-other-2',
      role: UserRole.DEVELOPER,
      status: 'Active',
      tokenVerified: true,
    };
    assert.equal((await fetch(`${base}/api/developer/projects/prj-panchshil-1/contacts`)).status, 403);
    assert.equal(
      (
        await fetch(`${base}/api/developer/projects/prj-panchshil-1/contacts`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ expectedRevision: 0, contacts: [] }),
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await fetch(`${base}/api/developer/claims`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            projectId: 'prj-panchshil-1',
            type: 'Correction',
            note: 'Unauthorized correction attempt',
          }),
        })
      ).status,
      403,
    );

    // Unlinked developer may submit a Claim (scoped to self, invisible to other developers)
    const claimRes = await fetch(`${base}/api/developer/claims`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        projectId: 'prj-panchshil-1',
        type: 'Claim',
        note: 'Requesting verification for our project.',
      }),
    });
    assert.equal(claimRes.status, 201);

    // 4. Associated developer via developerId === userId -> 200; cannot see dev-other-2 claims
    currentPrincipal = {
      userId: 'dev-by-id',
      role: UserRole.DEVELOPER,
      status: 'Active',
      tokenVerified: true,
    };
    const byIdGet = await fetch(`${base}/api/developer/projects/prj-by-dev-id/contacts`);
    assert.equal(byIdGet.status, 200);
    const claimsList = (await (await fetch(`${base}/api/developer/claims`)).json()) as {
      data: { claims: unknown[] };
    };
    assert.equal(claimsList.data.claims.length, 0);

    // 5. Archived project denied to associated developer -> 403
    currentPrincipal = {
      userId: 'dev-owner-1',
      role: UserRole.DEVELOPER,
      status: 'Active',
      tokenVerified: true,
    };
    assert.equal((await fetch(`${base}/api/developer/projects/prj-archived/contacts`)).status, 403);
    assert.equal(
      (
        await fetch(`${base}/api/developer/claims`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ projectId: 'prj-archived', type: 'Claim', note: 'Archived claim' }),
        })
      ).status,
      403,
    );
  });
});

test('Project management developer endpoints (/assigned, /developer-proposal, /:id) enforce strict ID isolation and no permission expansion', async () => {
  const projectList: DirectoryProject[] = [
    makeProject({ id: 'prj-panchshil-1', developerName: 'Panchshil Realty', submittedById: 'dev-owner-1' }),
    makeProject({
      id: 'prj-archived-1',
      officialName: 'Archived Panchshil',
      developerName: 'Panchshil Realty',
      submittedById: 'dev-owner-1',
      publicationState: 'Archived',
    }),
  ];

  const mockDb = {
    isConfigured: () => true,
    listProjects: async () => projectList,
    listProperties: async () => [],
    listCentralMedia: async () => [],
    applyProjectEdits: async (rows: DirectoryProject[]) => rows,
    saveProjectEdit: async (project: DirectoryProject, patch: Partial<DirectoryProject>) => {
      Object.assign(project, patch);
      return project;
    },
  } as unknown as TlcDataRepository;

  const mockSheet = {
    isConfigured: () => false,
    isAuthorizedSheet: () => false,
    fetchActiveProjects: async () => ({ projects: [] }),
  } as unknown as MasterSheetService;

  const router = createProjectManagementRouter({
    db: mockDb,
    masterSheet: mockSheet,
    databaseProjectAuthority: true,
    isStaffRole,
    isApprovalRole,
  });

  let currentPrincipal: AuthenticatedPrincipal | null = null;
  const app = express();
  app.use((req, _res, next) => {
    req.principal = currentPrincipal;
    next();
  });
  app.use('/api/admin/projects', router.adminRouter);

  await withServer(app, async (base) => {
    // 1. Anonymous -> 401
    assert.equal((await fetch(`${base}/api/admin/projects/assigned`)).status, 401);
    assert.equal(
      (
        await fetch(`${base}/api/admin/projects/prj-panchshil-1/developer-proposal`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ proposedChanges: { developerStockStatus: 'Sold Out' }, note: 'anon' }),
        })
      ).status,
      401,
    );

    // 2. Another Developer whose company matches developerName substring ("Panchshil Realty") -> empty /assigned & 403 proposal & 403 admin detail
    currentPrincipal = {
      id: 'dev-impostor',
      email: 'impostor@example.invalid',
      name: 'Panchshil Realty',
      phone: '9876543210',
      role: UserRole.DEVELOPER,
      status: 'Active',
      company: 'Panchshil Realty',
      division: 'External Portal',
      authProvider: 'email',
      tokenVerified: true,
    };

    const impostorAssigned = await fetch(`${base}/api/admin/projects/assigned`);
    assert.equal(impostorAssigned.status, 200);
    const impostorJson = (await impostorAssigned.json()) as { count: number; projects: unknown[] };
    assert.equal(impostorJson.count, 0);
    assert.deepEqual(impostorJson.projects, []);

    const impostorProposal = await fetch(`${base}/api/admin/projects/prj-panchshil-1/developer-proposal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ proposedChanges: { expectedPossession: 'Q4 2027' }, note: 'Cross-dev attempt' }),
    });
    assert.equal(impostorProposal.status, 403);

    const impostorAdminDetail = await fetch(`${base}/api/admin/projects/prj-panchshil-1`);
    assert.equal(impostorAdminDetail.status, 403);

    // 3. Broker / Owner -> 403 on /assigned & /developer-proposal
    for (const role of [UserRole.BROKER, UserRole.OWNER, UserRole.CLIENT]) {
      currentPrincipal = { ...currentPrincipal, role };
      assert.equal((await fetch(`${base}/api/admin/projects/assigned`)).status, 403);
      assert.equal(
        (
          await fetch(`${base}/api/admin/projects/prj-panchshil-1/developer-proposal`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ proposedChanges: { expectedPossession: 'Q4 2027' }, note: 'Role check' }),
          })
        ).status,
        403,
      );
    }

    // 4. Assigned owner Developer -> sees only non-archived project, private builder POC stripped, proposal succeeds (202), archived proposal blocked (403)
    currentPrincipal = {
      ...currentPrincipal,
      id: 'dev-owner-1',
      role: UserRole.DEVELOPER,
      company: undefined,
    };
    const ownerAssigned = await fetch(`${base}/api/admin/projects/assigned`);
    assert.equal(ownerAssigned.status, 200);
    const ownerJson = (await ownerAssigned.json()) as {
      count: number;
      projects: Array<Record<string, unknown>>;
    };
    assert.equal(ownerJson.count, 1);
    assert.equal(ownerJson.projects[0].id, 'prj-panchshil-1');
    assert.equal(ownerJson.projects[0].builderPocPhone, undefined);
    assert.equal(ownerJson.projects[0].builderPocName, undefined);

    const archivedProposal = await fetch(`${base}/api/admin/projects/prj-archived-1/developer-proposal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ proposedChanges: { expectedPossession: 'Q4 2027' }, note: 'Archived check' }),
    });
    assert.equal(archivedProposal.status, 403);

    const validProposal = await fetch(`${base}/api/admin/projects/prj-panchshil-1/developer-proposal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ proposedChanges: { developerStockStatus: 'Sold Out' }, note: 'Valid update' }),
    });
    assert.equal(validProposal.status, 202);

    // 5. Whitespace/empty principal.id never matches empty/unset ownership fields
    projectList.push(makeProject({ id: 'prj-empty-owner', submittedById: '', developerId: '' }));
    currentPrincipal = {
      ...currentPrincipal,
      id: '   ',
      role: UserRole.DEVELOPER,
    };
    const blankIdAssigned = await fetch(`${base}/api/admin/projects/assigned`);
    assert.equal(blankIdAssigned.status, 200);
    const blankJson = (await blankIdAssigned.json()) as { count: number; projects: unknown[] };
    assert.equal(blankJson.count, 0);
    const blankIdProposal = await fetch(`${base}/api/admin/projects/prj-empty-owner/developer-proposal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ proposedChanges: { expectedPossession: 'Q4 2027' }, note: 'Blank ID check' }),
    });
    assert.equal(blankIdProposal.status, 403);
  });
});

test('server/app.ts merges DB governance/ownership over sheet rows and wires developerId/publicationState into /api/developer getProjectById', async () => {
  const appSource = await readFile(new URL('../server/app.ts', import.meta.url), 'utf8');
  assert.match(appSource, /createDeveloperPortalRouter\([\s\S]*developerId:\s*target\.developerId/);
  assert.match(appSource, /createDeveloperPortalRouter\([\s\S]*publicationState:\s*target\.publicationState/);
  assert.match(appSource, /createDeveloperPortalRouter\([\s\S]*const dbMatch = stored\.find/);
});
