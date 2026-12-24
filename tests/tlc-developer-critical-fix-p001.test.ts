import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createTlcApiApp, type TlcServerDeps } from '../server/app.js';
import {
  UserRole,
  type AccountStatus,
  type BrokerProfile,
  type BrokerRequirement,
  type DirectoryProject,
} from '../src/types/tlc.js';
import {
  canAccessReverificationInventory,
  canAccessRoute,
  canAccessTlcConnect,
} from '../src/utils/permissions.js';
import type { UserProfileRecord } from '../server/db.js';

function createE2ETestServer() {
  const users = new Map<string, UserProfileRecord>([
    [
      'super-1',
      {
        userId: 'super-1',
        email: 'admin@theleasingcompany.in',
        name: 'TLC Super Admin',
        phone: '9766880099',
        role: UserRole.SUPER_ADMIN,
        status: 'Active',
        company: 'The Leasing Company',
      },
    ],
    [
      'dev-pending-1',
      {
        userId: 'dev-pending-1',
        email: 'dev@gagandevelopers.example',
        name: 'Gagan Representative',
        phone: '9822012345',
        role: UserRole.DEVELOPER,
        status: 'Pending Approval',
        company: 'Gagan Developers',
        reraNumber: 'P52100099999',
      },
    ],
    [
      'broker-1',
      {
        userId: 'broker-1',
        email: 'broker@punecommercial.example',
        name: 'Verified Commercial Broker',
        phone: '9822098765',
        role: UserRole.BROKER,
        status: 'Active',
        company: 'Pune Commercial Advisors',
      },
    ],
  ]);

  const projects = new Map<string, DirectoryProject>([
    [
      'prj-gagan-grant-bay',
      {
        id: 'prj-gagan-grant-bay',
        officialName: 'Gagan Grant Bay',
        developerId: 'dev-gagan-org',
        developerName: 'Gagan Developers',
        division: 'Commercial',
        category: 'Commercial',
        subcategory: 'Office Space',
        zone: 'East Pune',
        locality: 'Kharadi',
        reraNumber: 'P52100088888',
        verificationStatus: 'Portal Listed',
        constructionStatus: 'Ready to Move',
        expectedPossession: 'Immediate',
        areaRange: '800 - 12,000 sq.ft.',
        priceRange: '₹85/sq.ft.',
        configurationsSummary: 'Grade A Commercial',
        publicationState: 'Published',
        authorizedAccountIds: [],
      },
    ],
  ]);

  const projectEdits = new Map<string, Partial<DirectoryProject>>();
  const brokerReqs: BrokerRequirement[] = [];
  const auditLogs: Array<Record<string, unknown>> = [];
  const sourcingRows = [
    {
      projectId: 'prj-gagan-grant-bay',
      projectName: 'Gagan Grant Bay',
      locality: 'Kharadi',
      accountId: 'dev-pending-1',
      accountEmail: 'dev@gagandevelopers.example',
      affiliation: 'Gagan Developers Sales Team',
      state: 'Pending' as 'Pending' | 'Approved' | 'Declined' | 'Revoked',
      proposal: 'Project salesperson & sourcing manager access',
      revision: 1,
      updatedAt: new Date().toISOString(),
      lastActor: 'dev-pending-1',
    },
  ];

  const brokerProfiles: BrokerProfile[] = [
    {
      id: 'brk-1',
      name: 'Verified Commercial Broker',
      company: 'Pune Commercial Advisors',
      phone: '9822098765',
      whatsappPhone: '9822098765',
      email: 'broker@punecommercial.example',
      reraNumber: 'A52100011111',
      segments: ['Commercial'],
      directorySheet: 'Commercial Brokers',
      workingLocations: ['Kharadi'],
      specializations: ['Office Leasing'],
      associatedProjects: ['Gagan Grant Bay'],
      contactSharingEnabled: true,
      verificationStatus: 'Verified',
      accessStatus: 'Active',
      claimStatus: 'Approved',
      claimedByAccountId: 'broker-1',
      dataSource: 'Broker Registered',
      createdAt: '2026-12-20',
      updatedAt: '2026-12-20',
    },
  ];

  const getPrincipalFromToken = (token: string) => {
    const map: Record<string, string> = {
      'super-token': 'super-1',
      'dev-token': 'dev-pending-1',
      'broker-token': 'broker-1',
    };
    const uid = map[token];
    if (!uid) return null;
    const u = users.get(uid);
    if (!u) return null;
    return {
      id: u.userId,
      email: u.email,
      name: u.name,
      phone: u.phone,
      role: u.role as UserRole,
      status: u.status as AccountStatus,
      company: u.company,
      reraNumber: u.reraNumber,
      division: u.role === UserRole.SUPER_ADMIN ? ('All Businesses' as const) : ('External Portal' as const),
      authProvider: 'email' as const,
      tokenVerified: true as const,
    };
  };

  const app = createTlcApiApp({
    config: {
      isProduction: false,
      isVercel: false,
      resolvedAllowedOrigins: ['http://127.0.0.1'],
    } as any,
    authService: {
      isConfigured: () => true,
      verifyAccessToken: async (token: string) => getPrincipalFromToken(token),
    } as any,
    masterSheet: {
      isConfigured: () => false,
      isAuthorizedSheet: () => false,
    } as any,
    db: {
      isConfigured: () => true,
      getPool: () => null,
      listProperties: async () => [],
      listProjects: async () => Array.from(projects.values()),
      applyProjectEdits: async (list: DirectoryProject[]) =>
        list.map((p) => ({ ...p, ...(projectEdits.get(p.id) ?? {}) })),
      saveProjectEdit: async (project: DirectoryProject, patch: Partial<DirectoryProject>) => {
        const next = { ...(projectEdits.get(project.id) ?? {}), ...patch };
        projectEdits.set(project.id, next);
        return next;
      },
      saveProjectGovernanceFields: async (project: DirectoryProject, patch: Record<string, unknown>) => {
        const next = { ...(projectEdits.get(project.id) ?? {}), ...(patch as Partial<DirectoryProject>) };
        projectEdits.set(project.id, next);
        return next;
      },
      createProjectDraft: async (draft: DirectoryProject) => {
        projects.set(draft.id, draft);
        return true;
      },
      listCentralMedia: async () => [],
      listEnquiries: async () => [],
      listBrokerProfiles: async () => brokerProfiles,
      listBrokerRequirements: async () => brokerReqs,
      upsertBrokerRequirement: async (rec: BrokerRequirement) => {
        const idx = brokerReqs.findIndex((r) => r.id === rec.id);
        if (idx >= 0) brokerReqs[idx] = rec;
        else brokerReqs.unshift(rec);
        return rec;
      },
      listUserProfiles: async () => Array.from(users.values()),
      getUserProfileById: async (userId: string) => users.get(userId) ?? null,
      updateUserProfileAccess: async (userId: string, patch: { role?: UserRole; status?: AccountStatus }) => {
        const prev = users.get(userId);
        if (!prev) return null;
        const next = {
          ...prev,
          ...(patch.role ? { role: patch.role } : {}),
          ...(patch.status ? { status: patch.status } : {}),
        };
        users.set(userId, next);
        return next;
      },
      listAllSourcingRequests: async () => sourcingRows,
      sourcing: async (project, actor, _email, target, action) => {
        const row = sourcingRows.find((r) => r.projectId === project.id && r.accountId === target);
        if (!row) return [];
        if (action === 'approve') row.state = 'Approved';
        else if (action === 'decline') row.state = 'Declined';
        row.revision += 1;
        row.lastActor = actor;
        return [{ account_id: row.accountId, state: row.state }];
      },
      listApprovalReviewNotes: async () =>
        auditLogs
          .filter((l) => String(l.action || '').startsWith('ADMIN_'))
          .map((l) => ({
            resourceType: String(l.resourceType || ''),
            resourceId: String(l.resourceId || ''),
            action: String(l.action || ''),
            actorId: String(l.actorId || ''),
            actorEmail: String(l.actorEmail || ''),
            note: String((l.metadata as Record<string, unknown> | undefined)?.note || ''),
            createdAt: new Date().toISOString(),
          })),
      recordAuditLog: async (entry: Record<string, unknown>) => {
        auditLogs.unshift(entry);
      },
    } as unknown as TlcServerDeps['db'],
  });

  const server = http.createServer(app);
  return new Promise<{
    baseUrl: string;
    close: () => Promise<void>;
  }>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as { port: number };
      resolve({
        baseUrl: `http://127.0.0.1:${addr.port}`,
        close: () => new Promise<void>((res) => server.close(() => res())),
      });
    });
  });
}

async function api(
  baseUrl: string,
  route: string,
  options: { method?: string; token?: string; body?: unknown } = {},
) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  const res = await fetch(`${baseUrl}${route}`, {
    method: options.method || 'GET',
    headers,
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });
  return { status: res.status, json: (await res.json()) as any };
}

test('TLC-DEVELOPER-CRITICAL-FIX-P001: TLC Connect permissions allow authorized Developers and Brokers without opening login popup', () => {
  assert.equal(canAccessRoute(UserRole.DEVELOPER, 'tlc-connect'), true);
  assert.equal(canAccessTlcConnect(UserRole.DEVELOPER, 'Active'), true);
  assert.equal(canAccessTlcConnect(UserRole.DEVELOPER, 'Suspended'), false);

  assert.equal(canAccessRoute(UserRole.BROKER, 'tlc-connect'), true);
  assert.equal(canAccessTlcConnect(UserRole.BROKER, 'Active'), true);

  assert.equal(canAccessRoute(UserRole.SUPER_ADMIN, 'tlc-connect'), true);
  assert.equal(canAccessRoute(UserRole.GUEST, 'tlc-connect'), false);
  assert.equal(canAccessRoute(UserRole.CLIENT, 'tlc-connect'), false);
  assert.equal(canAccessRoute(UserRole.OWNER, 'tlc-connect'), false);

  // Reverification remains Broker + Staff only (Developers do not call broker reverification APIs)
  assert.equal(canAccessRoute(UserRole.DEVELOPER, 'reverification'), false);
  assert.equal(canAccessReverificationInventory(UserRole.DEVELOPER), false);
});

test('TLC-DEVELOPER-CRITICAL-FIX-P001: Complete E2E workflow — Registration -> Super Admin Approval -> Claim Gagan Grant Bay -> Project Approval -> My Projects -> TLC Connect -> Add Project -> Broker Connect', async () => {
  const srv = await createE2ETestServer();
  try {
    // 1. Before approval, Super Admin sees pending developer registration and sourcing request under Users & Access approvals
    const deniedDev = await api(srv.baseUrl, '/api/admin/developer-sales-approvals', { token: 'dev-token' });
    assert.equal(deniedDev.status, 403);
    const deniedBroker = await api(srv.baseUrl, '/api/admin/developer-sales-approvals', { token: 'broker-token' });
    assert.equal(deniedBroker.status, 403);

    const approvalsBefore = await api(srv.baseUrl, '/api/admin/developer-sales-approvals', { token: 'super-token' });
    assert.equal(approvalsBefore.status, 200);
    assert.equal(approvalsBefore.json.data.counts.pendingDeveloperRegistrations, 1);
    assert.equal(approvalsBefore.json.data.counts.pendingSourcingRequests, 1);
    assert.equal(approvalsBefore.json.data.developerRegistrations[0].email, 'dev@gagandevelopers.example');

    // 2. Super Admin requests documents first (preserves Pending Approval and records review note)
    const reqDocsAcc = await api(
      srv.baseUrl,
      '/api/admin/developer-sales-approvals/account/dev-pending-1/review',
      {
        method: 'POST',
        token: 'super-token',
        body: { action: 'request_documents', note: 'Please share RERA registration certificate.' },
      },
    );
    assert.equal(reqDocsAcc.status, 200);
    assert.equal(reqDocsAcc.json.data.account.approvalState, 'Documents Requested');
    assert.equal(reqDocsAcc.json.data.account.status, 'Pending Approval');

    // 3. Super Admin approves Developer registration -> account becomes Active immediately
    const approveAcc = await api(
      srv.baseUrl,
      '/api/admin/developer-sales-approvals/account/dev-pending-1/review',
      {
        method: 'POST',
        token: 'super-token',
        body: { action: 'approve', note: 'Verified developer credentials.' },
      },
    );
    assert.equal(approveAcc.status, 200);
    assert.equal(approveAcc.json.data.account.status, 'Active');

    // 4. Developer logs in and submits Project Claim for Gagan Grant Bay
    const beforeAssigned = await api(srv.baseUrl, '/api/admin/projects/assigned', { token: 'dev-token' });
    assert.equal(beforeAssigned.status, 200);
    assert.equal(beforeAssigned.json.projects.length, 0);

    const claimRes = await api(srv.baseUrl, '/api/developer/claims', {
      method: 'POST',
      token: 'dev-token',
      body: {
        projectId: 'prj-gagan-grant-bay',
        projectName: 'Gagan Grant Bay',
        type: 'Claim',
        note: 'Authorized Gagan Developers representative claiming Gagan Grant Bay.',
        verificationDocuments: [{ label: 'Authority Letter', url: 'https://example.com/gagan-auth.pdf' }],
      },
    });
    assert.equal(claimRes.status, 201);
    const claimId = claimRes.json.data.claim.id;
    assert.equal(claimRes.json.data.claim.status, 'Submitted');

    // 5. Super Admin sees Gagan Grant Bay claim in Users & Access approvals with counter = 1
    const approvalsWithClaim = await api(srv.baseUrl, '/api/admin/developer-sales-approvals', { token: 'super-token' });
    assert.equal(approvalsWithClaim.status, 200);
    assert.equal(approvalsWithClaim.json.data.counts.pendingProjectClaims, 1);
    assert.equal(approvalsWithClaim.json.data.projectClaims[0].projectName, 'Gagan Grant Bay');

    // 6. Super Admin approves Gagan Grant Bay claim -> grants project-specific permissions immediately
    const approveClaim = await api(srv.baseUrl, `/api/developer/admin/claims/${claimId}/review`, {
      method: 'POST',
      token: 'super-token',
      body: { action: 'approve', note: 'Verified Gagan Grant Bay developer authorization.' },
    });
    assert.equal(approveClaim.status, 200);
    assert.equal(approveClaim.json.data.claim.status, 'Approved');

    // 7. Developer immediately sees Gagan Grant Bay under My Projects (/api/admin/projects/assigned)
    const afterAssigned = await api(srv.baseUrl, '/api/admin/projects/assigned', { token: 'dev-token' });
    assert.equal(afterAssigned.status, 200);
    assert.equal(afterAssigned.json.projects.length, 1);
    assert.equal(afterAssigned.json.projects[0].officialName, 'Gagan Grant Bay');

    // 8. Developer TLC Connect is immediately functional for Gagan Grant Bay (CP Offers + Registration Terms + Readiness)
    const readiness = await api(srv.baseUrl, '/api/developer/readiness', { token: 'dev-token' });
    assert.equal(readiness.status, 200);
    assert.equal(readiness.json.ok, true);

    const cpOffer = await api(srv.baseUrl, '/api/developer/cp-offers', {
      method: 'POST',
      token: 'dev-token',
      body: {
        projectId: 'prj-gagan-grant-bay',
        commissionType: 'SALE_PERCENT',
        commissionValue: 2,
        paymentTerms: 'Within 15 days of agreement',
        notes: 'Valid for TLC-verified channel partners',
        status: 'Active',
      },
    });
    assert.equal(cpOffer.status, 201);
    assert.equal(cpOffer.json.data.offer.projectName, 'Gagan Grant Bay');

    // 9. Authorized Broker sees the Developer's CP Offer in TLC Connect AND can post/read Broker Requirements
    const brokerOffers = await api(srv.baseUrl, '/api/developer/broker-hub/offers', { token: 'broker-token' });
    assert.equal(brokerOffers.status, 200);
    assert.equal(brokerOffers.json.data.offers.length, 1);
    assert.equal(brokerOffers.json.data.offers[0].projectName, 'Gagan Grant Bay');

    const postReq = await api(srv.baseUrl, '/api/broker-requirements', {
      method: 'POST',
      token: 'broker-token',
      body: {
        title: '5,000 sq.ft. Kharadi Grade A Office',
        segment: 'Commercial',
        transactionType: 'Lease',
        propertyType: 'Office',
        locations: ['Kharadi'],
        minAreaSqFt: 4500,
        maxAreaSqFt: 6000,
      },
    });
    assert.equal(postReq.status, 201);
    const listReqs = await api(srv.baseUrl, '/api/broker-requirements', { token: 'broker-token' });
    assert.equal(listReqs.status, 200);
    assert.equal(listReqs.json.items.length, 1);

    // 10. Developer Add Project creates a Draft linked to My Projects & visible in claims/approvals
    const addProj = await api(srv.baseUrl, '/api/developer/projects', {
      method: 'POST',
      token: 'dev-token',
      body: {
        officialName: 'Gagan Commerce Center',
        locality: 'Baner',
        constructionStatus: 'Under Construction',
        reraNumber: 'P52100077777',
      },
    });
    assert.equal(addProj.status, 201);
    assert.equal(addProj.json.data.project.officialName, 'Gagan Commerce Center');
    assert.equal(addProj.json.data.project.publicationState, 'Draft');

    const assignedAfterAdd = await api(srv.baseUrl, '/api/admin/projects/assigned', { token: 'dev-token' });
    assert.equal(assignedAfterAdd.status, 200);
    assert.equal(assignedAfterAdd.json.projects.length, 2);

    // 11. Verify both portals reflect updated approval status immediately
    const devClaims = await api(srv.baseUrl, '/api/developer/claims', { token: 'dev-token' });
    assert.equal(devClaims.status, 200);
    const gaganStatus = devClaims.json.data.claims.find((c: any) => c.id === claimId)?.status;
    assert.equal(gaganStatus, 'Approved');
  } finally {
    await srv.close();
  }
});

test('TLC-DEVELOPER-CRITICAL-FIX-P001: UI wiring check for My Projects, TLC Connect, and Users & Access Approvals', () => {
  const root = process.cwd();
  const projectWs = fs.readFileSync(path.join(root, 'src/components/AdminProjectManagementWorkspace.tsx'), 'utf8');
  const settingsSrc = fs.readFileSync(path.join(root, 'src/screens/SettingsScreen.tsx'), 'utf8');
  const connectSrc = fs.readFileSync(path.join(root, 'src/screens/TlcConnectScreen.tsx'), 'utf8');

  assert.match(projectWs, /useState<'projects' \| 'requests' \| 'reconfirm'>\('projects'\)/);
  assert.match(projectWs, /Claim Project/);
  assert.match(projectWs, /Add Project/);
  assert.match(projectWs, /My Project Requests/);

  assert.match(settingsSrc, /AdminDeveloperSalesApprovalsPanel/);
  assert.match(connectSrc, /DeveloperTlcConnectView/);
});
