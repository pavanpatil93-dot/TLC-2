import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import {
  ArchiveStatus,
  AvailabilityStatus,
  FurnishingType,
  InventoryTab,
  UserRole,
  VerificationStatus,
  type BrokerProfile,
  type DirectoryProject,
  type PropertyItem,
  type ReverificationRequest,
} from '../src/types/tlc.js';
import { createTlcApiApp, type TlcServerDeps } from '../server/app.js';

const BASE_PROPERTY: PropertyItem = {
  id: 'prop-p012-1',
  propertyCode: 'TLC-P012-001',
  dateAdded: '2026-12-24',
  tab: InventoryTab.OFFICE_LEASE,
  portfolio: 'Commercial',
  transactionType: 'Lease',
  projectId: 'prj-p012-active',
  projectName: 'P012 Commerce Tower',
  location: 'Kharadi',
  towerName: 'Tower A',
  unitNumber: 'Unit 501',
  floor: '5th',
  propertyType: 'Office',
  subType: InventoryTab.OFFICE_LEASE,
  carpetAreaSqFt: 1800,
  builtUpAreaSqFt: 2300,
  priceMode: 'public',
  priceOrRent: 180000,
  askingPriceUnit: 'INR',
  priceSale: null,
  rent: 180000,
  deposit: 720000,
  depositText: '4 months',
  roiPercent: null,
  possession: 'Immediate',
  furnishing: FurnishingType.FURNISHED,
  availabilityStatus: AvailabilityStatus.AVAILABLE,
  verificationStatus: VerificationStatus.PENDING,
  archiveStatus: ArchiveStatus.ACTIVE,
  lastVerifiedDate: '',
  verifiedBy: '',
  ownerName: 'CONFIDENTIAL_OWNER',
  ownerPhone: '9822098222',
  source: 'Broker',
  remarks: 'Pending verification',
  images: [],
  mediaItems: [],
  submittedById: 'broker-1',
  submittedByName: 'Broker One',
  submittedByRole: UserRole.BROKER,
  lastUpdated: '2026-12-24',
  approvalStatus: 'Pending Review',
};

async function startHarness() {
  const prevPropAuth = process.env.TLC_DATABASE_PROPERTY_AUTHORITY;
  const prevProjAuth = process.env.TLC_DATABASE_PROJECT_AUTHORITY;
  process.env.TLC_DATABASE_PROPERTY_AUTHORITY = '1';
  process.env.TLC_DATABASE_PROJECT_AUTHORITY = '1';

  const properties = new Map<string, PropertyItem>([
    [BASE_PROPERTY.id, structuredClone(BASE_PROPERTY)],
    ['prop-p012-archived', { ...structuredClone(BASE_PROPERTY), id: 'prop-p012-archived', propertyCode: 'TLC-P012-ARC', archiveStatus: ArchiveStatus.ARCHIVED }],
    ['prop-p012-closed', { ...structuredClone(BASE_PROPERTY), id: 'prop-p012-closed', propertyCode: 'TLC-P012-CLS', availabilityStatus: AvailabilityStatus.LEASED }],
    ['prop-p012-missing', { ...structuredClone(BASE_PROPERTY), id: 'prop-p012-missing', propertyCode: 'TLC-P012-MSG', sourceMissingFromMasterSheet: true }],
    ['prop-p012-dummy', { ...structuredClone(BASE_PROPERTY), id: 'prop-p012-dummy', propertyCode: 'TEST-CR-999', projectName: 'TEST PROJECT' }],
    ['prop-p012-res', { ...structuredClone(BASE_PROPERTY), id: 'prop-p012-res', propertyCode: 'TLC-P012-RES', portfolio: 'Residential' }],
  ]);

  const reverificationRequests: ReverificationRequest[] = [];

  const projects: DirectoryProject[] = [
    {
      id: 'prj-p012-edited',
      officialName: 'Edited Commercial Hub',
      developerId: '',
      developerName: '',
      division: 'Commercial',
      category: 'Commercial',
      subcategory: 'IT Park',
      zone: 'East Pune',
      locality: 'Kharadi',
      reraNumber: 'P52100091201',
      verificationStatus: 'Pending',
      constructionStatus: 'Ready to Move',
      expectedPossession: 'Immediate',
      areaRange: '1,000 - 5,000 sq.ft.',
      priceRange: 'INR 90 - 110 / sq.ft.',
      configurationsSummary: 'Grade A Offices',
      publicationState: 'Under Review',
    },
    {
      id: 'prj-p012-merged',
      officialName: 'Merged Duplicate Hub',
      developerId: 'dev-1',
      developerName: 'Merged Dev',
      division: 'Commercial',
      category: 'Commercial',
      subcategory: 'IT Park',
      zone: 'East Pune',
      locality: 'Baner',
      reraNumber: 'P52100091202',
      verificationStatus: 'Pending',
      constructionStatus: 'Ready to Move',
      expectedPossession: 'Immediate',
      areaRange: '1,000 - 5,000 sq.ft.',
      priceRange: 'INR 90 - 110 / sq.ft.',
      configurationsSummary: 'Grade A Offices',
      publicationState: 'Under Review',
    },
  ];

  const projectEdits = new Map<string, Partial<DirectoryProject>>([
    ['prj-p012-edited', { developerName: 'Edited Realty LLP', locality: 'Kharadi', officialName: 'Edited Commercial Hub' }],
    ['prj-p012-merged', { mergedIntoProjectId: 'prj-p012-edited' }],
  ]);

  const auditDiffs: Array<{ projectId: string; action: string; changedFields: unknown[] }> = [];
  let brokerDeletes = 0;

  const brokers = new Map<string, BrokerProfile>([
    [
      'BRK-P012',
      {
        id: 'BRK-P012',
        name: 'Test Broker',
        company: 'Pune Commercial Advisors',
        phone: '9822001234',
        email: 'brk@example.invalid',
        verificationStatus: 'Unclaimed',
        accessStatus: 'Active',
        segments: ['Commercial'],
        workingLocations: ['Kharadi'],
        specializations: ['Office'],
        associatedProjects: [],
        contactSharingEnabled: false,
        updatedAt: '2026-12-24',
      },
    ],
  ]);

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
    'admin-unverified': {
      id: 'admin-2',
      email: 'unverified@theleasingcompany.in',
      name: 'Unverified Super Admin',
      phone: '9999999998',
      role: UserRole.SUPER_ADMIN,
      status: 'Active',
      division: 'All Businesses',
      authProvider: 'staff',
      tokenVerified: false,
    },
    'broker-verified': {
      id: 'broker-1',
      email: 'broker@example.invalid',
      name: 'Broker One',
      phone: '9822001111',
      role: UserRole.BROKER,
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
      listProperties: async () => [...properties.values()],
      getPropertyByIdOrCode: async (idOrCode: string) =>
        properties.get(idOrCode) ??
        [...properties.values()].find((p) => p.propertyCode === idOrCode) ??
        null,
      listReverificationRequests: async () => [...reverificationRequests],
      createReverificationRequest: async (req: ReverificationRequest) => {
        reverificationRequests.push(req);
        return req;
      },
      listProjects: async () => projects.map((p) => structuredClone(p)),
      applyProjectEdits: async (rows: DirectoryProject[]) =>
        rows.map((row) => ({ ...row, ...(projectEdits.get(row.id) ?? {}) })),
      saveProjectEdit: async (project: DirectoryProject, changes: Partial<DirectoryProject>) => {
        const merged = { ...(projectEdits.get(project.id) ?? {}), ...changes };
        projectEdits.set(project.id, merged);
        return merged;
      },
      transitionProjectPublicationState: async (id: string, _expected: string, event: { to: string }) => {
        const target = projects.find((p) => p.id === id);
        if (!target) return false;
        target.publicationState = event.to as DirectoryProject['publicationState'];
        return true;
      },
      recordProjectFieldAudit: async (entry: { projectId: string; action: string; changedFields: unknown[] }) => {
        auditDiffs.push(entry);
        return { ...entry, id: auditDiffs.length };
      },
      listUserProfiles: async () => [],
      getAdminDashboardStats: async () => ({
        projectsTotal: 2,
        projectsCommercial: 2,
        projectsResidential: 0,
      }),
      getLatestMasterSheetSync: async () => ({ lastSyncAt: null, lastSyncStatus: 'idle' }),
      searchPrivatePropertyIds: async () => [],
      getBrokerProfile: async (id: string) => brokers.get(id) ?? null,
      listBrokerProfiles: async () => [...brokers.values()],
      upsertBrokerProfile: async (profile: BrokerProfile) => {
        brokers.set(profile.id, profile);
        return profile;
      },
      deleteBrokerProfile: async (id: string) => {
        brokerDeletes++;
        return brokers.delete(id);
      },
      recordAuditLog: async () => undefined,
      commitPropertyChange: async (_old: PropertyItem, next: PropertyItem) => {
        properties.set(next.id, next);
        return next;
      },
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
    reverificationRequests,
    auditDiffs,
    getBrokerDeletes: () => brokerDeletes,
    close: async () => {
      if (prevPropAuth === undefined) delete process.env.TLC_DATABASE_PROPERTY_AUTHORITY;
      else process.env.TLC_DATABASE_PROPERTY_AUTHORITY = prevPropAuth;
      if (prevProjAuth === undefined) delete process.env.TLC_DATABASE_PROJECT_AUTHORITY;
      else process.env.TLC_DATABASE_PROJECT_AUTHORITY = prevProjAuth;
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

test('TLC-DEV01-P012: project publication & PATCH overlay applyProjectEdits and lock merged projects', async () => {
  const srv = await startHarness();
  try {
    // 1. Merged duplicate project cannot be edited or published
    const mergedEdit = await fetch(`${srv.base}/api/admin/projects/prj-p012-merged`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer admin-verified' },
      body: JSON.stringify({ areaRange: '2,000 - 4,000 sq.ft.' }),
    });
    assert.equal(mergedEdit.status, 409);
    assert.equal(((await mergedEdit.json()) as { code?: string }).code, 'PROJECT_MERGED_LOCKED');

    const mergedPub = await fetch(`${srv.base}/api/admin/projects/prj-p012-merged/publication`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer admin-verified' },
      body: JSON.stringify({ action: 'approve', reason: 'https://maharera.mahaonline.gov.in/project' }),
    });
    assert.equal(mergedPub.status, 409);
    assert.equal(((await mergedPub.json()) as { code?: string }).code, 'PROJECT_MERGED_LOCKED');

    // 2. Non-draft DB project whose developerName lives in project_edits passes publication validation
    const okPub = await fetch(`${srv.base}/api/admin/projects/prj-p012-edited/publication`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer admin-verified' },
      body: JSON.stringify({ action: 'approve', reason: 'https://maharera.mahaonline.gov.in/project' }),
    });
    assert.equal(okPub.status, 200);
    assert.equal(((await okPub.json()) as { state?: string }).state, 'Approved');

    // 3. PATCH /api/admin/projects/:id diffs against effective project_edits (same value -> empty changedFields)
    const patchSameDev = await fetch(`${srv.base}/api/admin/projects/prj-p012-edited`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer admin-verified' },
      body: JSON.stringify({ developerName: 'Edited Realty LLP' }),
    });
    assert.equal(patchSameDev.status, 200);
    const lastAudit = srv.auditDiffs.at(-1);
    assert.ok(lastAudit);
    assert.equal(lastAudit.changedFields.length, 0);
  } finally {
    await srv.close();
  }
});

test('TLC-DEV01-P012: POST /api/reverification-requests blocks closed/archived/missing/dummy/residential and duplicate active requests', async () => {
  const srv = await startHarness();
  try {
    for (const invalidId of [
      'prop-p012-archived',
      'prop-p012-closed',
      'prop-p012-missing',
      'prop-p012-dummy',
      'prop-p012-res',
    ]) {
      const res = await fetch(`${srv.base}/api/reverification-requests`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer broker-verified' },
        body: JSON.stringify({ propertyId: invalidId, note: 'Check availability' }),
      });
      assert.equal(res.status, 409, `Expected 409 for ${invalidId}`);
      assert.equal(((await res.json()) as { code?: string }).code, 'INVALID_REVERIFICATION_CANDIDATE');
    }
    assert.equal(srv.reverificationRequests.length, 0);

    // First valid request succeeds
    const first = await fetch(`${srv.base}/api/reverification-requests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer broker-verified' },
      body: JSON.stringify({ propertyId: BASE_PROPERTY.id, note: 'First check' }),
    });
    assert.equal(first.status, 201);
    assert.equal(srv.reverificationRequests.length, 1);

    // Second concurrent/duplicate open request is rejected cleanly with 409
    const dup = await fetch(`${srv.base}/api/reverification-requests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer broker-verified' },
      body: JSON.stringify({ propertyId: BASE_PROPERTY.id, note: 'Duplicate check' }),
    });
    assert.equal(dup.status, 409);
    const dupBody = (await dup.json()) as { code?: string; existingRequest?: { id?: string } };
    assert.equal(dupBody.code, 'REVERIFICATION_ALREADY_REQUESTED');
    assert.equal(dupBody.existingRequest?.id, srv.reverificationRequests[0].id);
    assert.equal(srv.reverificationRequests.length, 1);
  } finally {
    await srv.close();
  }
});

test('TLC-DEV01-P012: Super Admin, broker governance, reverification & sync routes reject tokenVerified=false', async () => {
  const srv = await startHarness();
  try {
    const cases: Array<[string, string, unknown?]> = [
      ['GET', '/api/admin/dashboard-summary'],
      ['GET', '/api/admin/users'],
      ['PATCH', '/api/admin/users/u-1', { status: 'Active' }],
      ['GET', `/api/admin/listing-editor/${BASE_PROPERTY.id}`],
      ['POST', '/api/admin/property-search', { query: 'Kharadi' }],
      ['GET', `/api/admin/cards/${BASE_PROPERTY.id}`],
      ['PATCH', `/api/admin/reverification/${BASE_PROPERTY.id}/approve`, { availabilityStatus: 'Available' }],
      ['PATCH', '/api/admin/brokers/BRK-P012/claim', { decision: 'Rejected', reason: 'test' }],
      ['PATCH', '/api/admin/brokers/BRK-P012/governance', { accessStatus: 'Restricted' }],
      ['POST', '/api/admin/brokers/merge', { primaryId: 'BRK-P012', duplicateId: 'BRK-OTHER' }],
      ['DELETE', '/api/admin/brokers/BRK-P012'],
      ['POST', '/api/admin/sync/master-sheet/dry-run', {}],
      ['POST', `/api/admin/properties/${BASE_PROPERTY.id}/reconfirm`, { action: 'reverification' }],
      ['POST', '/api/admin/sync/master-sheet', {}],
    ];

    for (const [method, path, body] of cases) {
      const res = await fetch(`${srv.base}${path}`, {
        method,
        headers: {
          Authorization: 'Bearer admin-unverified',
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
      assert.equal(res.status, 403, `Expected 403 for unverified token on ${method} ${path}`);
    }
    assert.equal(srv.getBrokerDeletes(), 0);

    // Verified Super Admin succeeds on dashboard-summary & users
    const okDash = await fetch(`${srv.base}/api/admin/dashboard-summary`, {
      headers: { Authorization: 'Bearer admin-verified' },
    });
    assert.equal(okDash.status, 200);
    const okUsers = await fetch(`${srv.base}/api/admin/users`, {
      headers: { Authorization: 'Bearer admin-verified' },
    });
    assert.equal(okUsers.status, 200);
  } finally {
    await srv.close();
  }
});
