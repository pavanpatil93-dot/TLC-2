import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import {
  ArchiveStatus,
  AvailabilityStatus,
  FurnishingType,
  InventoryTab,
  UserRole,
  VerificationStatus,
  type DirectoryProject,
  type PropertyItem,
  type PropertyMediaItem,
} from '../src/types/tlc.js';
import { createTlcApiApp, type TlcServerDeps } from '../server/app.js';

const BASE_PROJECT_A: DirectoryProject = {
  id: 'prj-p009-alpha',
  officialName: 'Alpha Commercial Plaza',
  developerId: 'dev-alpha',
  developerName: 'Alpha Infra',
  division: 'Commercial',
  category: 'Commercial',
  subcategory: 'IT Park',
  zone: 'East Pune',
  locality: 'Kharadi',
  reraNumber: 'P52100090001',
  verificationStatus: 'Developer Verified',
  constructionStatus: 'Ready to Move',
  expectedPossession: 'Immediate',
  areaRange: '1,000 – 10,000 sq.ft.',
  priceRange: '₹80 – ₹100 / sq.ft.',
  configurationsSummary: 'Grade A Offices',
  publicationState: 'Published',
};

const BASE_PROJECT_B: DirectoryProject = {
  ...BASE_PROJECT_A,
  id: 'prj-p009-beta',
  officialName: 'Beta Business Hub',
  locality: 'Baner',
  zone: 'West Pune',
  reraNumber: 'P52100090002',
};

const ARCHIVED_PROJECT: DirectoryProject = {
  ...BASE_PROJECT_A,
  id: 'prj-p009-archived',
  officialName: 'Archived Tower',
  locality: 'Wakad',
  publicationState: 'Archived',
};

const DRAFT_PROJECT: DirectoryProject = {
  ...BASE_PROJECT_A,
  id: 'TLC-PRJ-DRAFT-P009',
  officialName: 'Unpublished Draft Tower',
  locality: 'Viman Nagar',
  publicationState: 'Draft',
};

function makePublicProperty(overrides: Partial<PropertyItem> = {}): PropertyItem {
  return {
    id: 'prop-p009-1',
    propertyCode: 'TLC-P009-001',
    dateAdded: '2026-12-24',
    tab: InventoryTab.OFFICE_LEASE,
    portfolio: 'Commercial',
    transactionType: 'Lease',
    projectId: BASE_PROJECT_A.id,
    projectName: BASE_PROJECT_A.officialName,
    location: BASE_PROJECT_A.locality,
    towerName: 'Tower A',
    unitNumber: 'Unit 701',
    floor: '7th',
    propertyType: 'Office',
    subType: InventoryTab.OFFICE_LEASE,
    carpetAreaSqFt: 1800,
    builtUpAreaSqFt: 2400,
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
    verificationStatus: VerificationStatus.VERIFIED,
    archiveStatus: ArchiveStatus.ACTIVE,
    lastVerifiedDate: '2026-12-24',
    verifiedBy: 'TLC Admin',
    databasePublicationApprovedAt: '2026-12-24T00:00:00.000Z',
    ownerName: 'CONFIDENTIAL_OWNER',
    ownerPhone: '9822098220',
    source: 'Direct Owner',
    remarks: 'Ready office',
    images: [],
    mediaItems: [
      {
        id: 'unit-media-1',
        url: 'https://example.invalid/unit-701.jpg',
        category: 'Office Floor',
        scope: 'UNIT',
        propertyId: 'prop-p009-1',
        propertyCode: 'TLC-P009-001',
        approvedForPublic: true,
        approvalStatus: 'Approved',
        watermarked: true,
        addedAt: '2026-12-24',
      },
    ],
    submittedById: 'owner-1',
    submittedByName: 'Owner One',
    submittedByRole: UserRole.OWNER,
    lastUpdated: '2026-12-24',
    approvalStatus: 'Approved',
    ...overrides,
  };
}

async function startHarness(options?: {
  projectEdits?: Map<string, Partial<DirectoryProject>>;
  databaseAuthority?: boolean;
}) {
  const originalPropAuth = process.env.TLC_DATABASE_PROPERTY_AUTHORITY;
  if (options?.databaseAuthority) {
    process.env.TLC_DATABASE_PROPERTY_AUTHORITY = '1';
  } else {
    delete process.env.TLC_DATABASE_PROPERTY_AUTHORITY;
  }

  const projects: DirectoryProject[] = [
    structuredClone(BASE_PROJECT_A),
    structuredClone(BASE_PROJECT_B),
    structuredClone(ARCHIVED_PROJECT),
    structuredClone(DRAFT_PROJECT),
  ];
  const properties = new Map<string, PropertyItem>([['prop-p009-1', makePublicProperty()]]);
  const media = new Map<string, PropertyMediaItem>([
    [
      'media-beta-no-id',
      {
        id: 'media-beta-no-id',
        url: 'https://example.invalid/beta-elevation.jpg',
        category: 'Building Elevation',
        scope: 'PROJECT',
        projectName: BASE_PROJECT_B.officialName,
        approvedForPublic: false,
        approvalStatus: 'Pending Review',
        watermarked: true,
        addedAt: '2026-12-24',
      },
    ],
    [
      'media-archived',
      {
        id: 'media-archived',
        url: 'https://example.invalid/archived-elevation.jpg',
        category: 'Building Elevation',
        scope: 'PROJECT',
        projectId: ARCHIVED_PROJECT.id,
        projectName: ARCHIVED_PROJECT.officialName,
        approvedForPublic: false,
        approvalStatus: 'Pending Review',
        watermarked: true,
        addedAt: '2026-12-24',
      },
    ],
  ]);
  const projectEdits = options?.projectEdits ?? new Map<string, Partial<DirectoryProject>>();
  let coverCalls = 0;

  const tokens: Record<string, any> = {
    'admin-verified': {
      id: 'admin-1',
      email: 'admin@theleasingcompany.in',
      name: 'Verified Admin',
      phone: '9999999999',
      role: UserRole.SUPER_ADMIN,
      status: 'Active',
      division: 'All Businesses',
      authProvider: 'staff',
      tokenVerified: true,
    },
    'staff-unverified': {
      id: 'staff-unv',
      email: 'staff@theleasingcompany.in',
      name: 'Unverified Staff',
      phone: '9999999998',
      role: UserRole.COMMERCIAL_MANAGER,
      status: 'Active',
      division: 'All Businesses',
      authProvider: 'staff',
      tokenVerified: false,
    },
    'client-verified': {
      id: 'client-1',
      email: 'client@example.com',
      name: 'Client One',
      phone: '9888888888',
      role: UserRole.CLIENT,
      status: 'Active',
      division: 'External Portal',
      authProvider: 'email',
      tokenVerified: true,
    },
    'broker-verified': {
      id: 'broker-1',
      email: 'broker@example.com',
      name: 'Broker One',
      phone: '9777777777',
      role: UserRole.BROKER,
      status: 'Active',
      division: 'External Portal',
      authProvider: 'email',
      tokenVerified: true,
    },
  };

  const deps: TlcServerDeps = {
    config: {
      nodeEnv: 'test',
      isProduction: false,
      port: 0,
      host: '127.0.0.1',
      resolvedAllowedOrigins: ['http://localhost:5173'],
      databaseUrl: 'postgres://unused',
      googleSheetId: '1GPHd1AB89yxf6CqvmGKvR68kVUxZ26Eh5xSWD4HE5-0',
      googleClientEmail: 'svc@example.invalid',
      googlePrivateKey: '',
      adminBootstrapEmails: [],
      publicSiteUrl: 'https://www.theleasingcompany.in',
      geminiApiKey: '',
      releaseCommit: 'test',
    } as any,
    authService: {
      verifyAccessToken: async (token: string) => tokens[token] ?? null,
    } as any,
    masterSheet: {
      isConfigured: () => true,
      isAuthorizedSheet: () => true,
      confirmedInventoryCodes: async () => new Set(['TLC-P009-001']),
      fetchActiveProjects: async () => ({
        projects: projects.filter((p) => p.id.startsWith('prj-')).map((p) => structuredClone(p)),
        stats: {
          totalActiveProjects: projects.filter((p) => p.id.startsWith('prj-')).length,
          commercialProjects: projects.filter((p) => p.id.startsWith('prj-')).length,
          residentialProjects: 0,
        },
        tabsScanned: [],
        fetchedAt: new Date().toISOString(),
        sheetId: '1GPHd1AB89yxf6CqvmGKvR68kVUxZ26Eh5xSWD4HE5-0',
      }),
    } as any,
    db: {
      isConfigured: () => true,
      listProperties: async () => Array.from(properties.values()),
      getPropertyByIdOrCode: async (idOrCode: string) =>
        Array.from(properties.values()).find(
          (p) => p.id === idOrCode || p.propertyCode === idOrCode
        ) ?? null,
      createPropertyWithAudit: async (item: PropertyItem) => {
        properties.set(item.id, item);
        return item;
      },
      listProjects: async () => projects.map((p) => structuredClone(p)),
      applyProjectEdits: async (rows: DirectoryProject[]) =>
        rows.map((row) => ({ ...row, ...(projectEdits.get(row.id) ?? {}) })),
      listCentralMedia: async () => Array.from(media.values()),
      upsertCentralMedia: async (item: PropertyMediaItem) => {
        media.set(item.id, item);
        return item;
      },
      setProjectCoverMedia: async () => {
        coverCalls += 1;
      },
      listEnquiries: async () => [],
      listBrokerProfiles: async () => [],
      listDevelopers: async () => [],
      recordAuditLog: async () => {},
      recordProjectFieldAudit: async (entry: any) => ({ ...entry, id: 1 }),
    } as any,
  };

  const server = createTlcApiApp(deps).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const base = `http://127.0.0.1:${addr.port}`;

  return {
    base,
    media,
    getCoverCalls: () => coverCalls,
    async close() {
      if (originalPropAuth === undefined) {
        delete process.env.TLC_DATABASE_PROPERTY_AUTHORITY;
      } else {
        process.env.TLC_DATABASE_PROPERTY_AUTHORITY = originalPropAuth;
      }
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

test('CORS preflight permits X-TLC property submission gate headers', async () => {
  const srv = await startHarness();
  try {
    const res = await fetch(`${srv.base}/api/properties`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'http://localhost:5173',
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers':
          'Content-Type, Authorization, X-TLC-Publish, X-TLC-Enforce-Duplicate-Check, X-TLC-Confirm-Distinct-Unit, X-TLC-Enforce-Completeness',
      },
    });
    assert.ok(res.status === 200 || res.status === 204);
    const allowHeaders = (res.headers.get('access-control-allow-headers') || '').toLowerCase();
    for (const h of [
      'x-tlc-publish',
      'x-tlc-enforce-duplicate-check',
      'x-tlc-confirm-distinct-unit',
      'x-tlc-enforce-completeness',
    ]) {
      assert.ok(allowHeaders.includes(h), `Expected ${h} in Access-Control-Allow-Headers: ${allowHeaders}`);
    }
  } finally {
    await srv.close();
  }
});

test('Public property detail and property project linking honor applyProjectEdits governance overlays', async () => {
  const edits = new Map<string, Partial<DirectoryProject>>([
    [BASE_PROJECT_A.id, { mergedIntoProjectId: BASE_PROJECT_B.id, publicationState: 'Archived' }],
  ]);
  const srv = await startHarness({ projectEdits: edits, databaseAuthority: true });
  try {
    const detailRes = await fetch(`${srv.base}/api/public/properties/prop-p009-1`, {
      headers: { Authorization: 'Bearer client-verified' },
    });
    assert.equal(detailRes.status, 200);
    const detailJson = (await detailRes.json()) as { project?: DirectoryProject };
    assert.equal(detailJson.project, undefined);

    const postRes = await fetch(`${srv.base}/api/properties`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer broker-verified',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        portfolio: 'Commercial',
        tab: InventoryTab.OFFICE_LEASE,
        transactionType: 'Lease',
        projectId: BASE_PROJECT_A.id,
        projectName: BASE_PROJECT_A.officialName,
        location: BASE_PROJECT_A.locality,
        propertyType: 'Office',
        carpetAreaSqFt: 1200,
        builtUpAreaSqFt: 1500,
        priceOrRent: 100000,
        rent: 100000,
        furnishing: FurnishingType.FURNISHED,
        ownerName: 'Owner Two',
        ownerPhone: '9822001122',
      }),
    });
    assert.equal(postRes.status, 409);
    assert.equal((await postRes.json()).code, 'PROJECT_MAPPING_REVIEW_REQUIRED');
  } finally {
    await srv.close();
  }
});

test('Project-scoped media approval prevents cross-project hijacking and locks archived projects', async () => {
  const srv = await startHarness();
  try {
    const wrongProjectRes = await fetch(
      `${srv.base}/api/admin/projects/${BASE_PROJECT_A.id}/media/media-beta-no-id/approval`,
      {
        method: 'POST',
        headers: {
          Authorization: 'Bearer admin-verified',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ decision: 'Approved' }),
      }
    );
    assert.equal(wrongProjectRes.status, 404);
    assert.equal((await wrongProjectRes.json()).code, 'MEDIA_NOT_FOUND');

    const matchingProjectRes = await fetch(
      `${srv.base}/api/admin/projects/${BASE_PROJECT_B.id}/media/media-beta-no-id/approval`,
      {
        method: 'POST',
        headers: {
          Authorization: 'Bearer admin-verified',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ decision: 'Approved' }),
      }
    );
    assert.equal(matchingProjectRes.status, 200);
    assert.equal((await matchingProjectRes.json()).media.projectId, BASE_PROJECT_B.id);

    const archivedProjectRes = await fetch(
      `${srv.base}/api/admin/projects/${ARCHIVED_PROJECT.id}/media/media-archived/approval`,
      {
        method: 'POST',
        headers: {
          Authorization: 'Bearer admin-verified',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ decision: 'Approved' }),
      }
    );
    assert.equal(archivedProjectRes.status, 409);
    assert.equal((await archivedProjectRes.json()).code, 'PROJECT_MEDIA_LOCKED');
  } finally {
    await srv.close();
  }
});

test('POST /api/admin/central-media enforces verified approver, locked projects, and cover approval gating', async () => {
  const srv = await startHarness();
  try {
    const draftApproveRes = await fetch(`${srv.base}/api/admin/central-media`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer admin-verified',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        url: 'https://example.invalid/draft-cover.jpg',
        projectId: DRAFT_PROJECT.id,
        projectName: DRAFT_PROJECT.officialName,
        category: 'Building Elevation',
        approvalStatus: 'Approved',
        approvedForPublic: true,
      }),
    });
    assert.equal(draftApproveRes.status, 409);
    assert.equal((await draftApproveRes.json()).code, 'DRAFT_PROJECT_MEDIA_LOCKED');

    const archivedApproveRes = await fetch(`${srv.base}/api/admin/central-media`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer admin-verified',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        url: 'https://example.invalid/archived-cover.jpg',
        projectId: ARCHIVED_PROJECT.id,
        projectName: ARCHIVED_PROJECT.officialName,
        category: 'Building Elevation',
        approvedForPublic: true,
      }),
    });
    assert.equal(archivedApproveRes.status, 409);
    assert.equal((await archivedApproveRes.json()).code, 'PROJECT_MEDIA_LOCKED');

    const pendingCoverRes = await fetch(`${srv.base}/api/admin/central-media`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer admin-verified',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        url: 'https://example.invalid/pending-cover.jpg',
        projectId: BASE_PROJECT_A.id,
        projectName: BASE_PROJECT_A.officialName,
        category: 'Building Elevation',
        approvalStatus: 'Pending Review',
        isProjectCover: true,
      }),
    });
    assert.equal(pendingCoverRes.status, 201);
    const pendingJson = await pendingCoverRes.json();
    assert.equal(pendingJson.item.isProjectCover, false);
    assert.equal(srv.getCoverCalls(), 0);
  } finally {
    await srv.close();
  }
});

test('Staff project and developer routes enforce tokenVerified === true', async () => {
  const srv = await startHarness();
  try {
    const adminProjRes = await fetch(`${srv.base}/api/admin/projects/${BASE_PROJECT_A.id}`, {
      headers: { Authorization: 'Bearer staff-unverified' },
    });
    assert.equal(adminProjRes.status, 401);

    const adminDevRes = await fetch(`${srv.base}/api/admin/developers`, {
      headers: { Authorization: 'Bearer staff-unverified' },
    });
    assert.equal(adminDevRes.status, 401);

    const searchRes = await fetch(`${srv.base}/api/projects/search?publicationState=Draft`, {
      headers: { Authorization: 'Bearer staff-unverified' },
    });
    assert.equal(searchRes.status, 200);
    const searchJson = (await searchRes.json()) as { items: Array<{ id: string }> };
    assert.ok(!searchJson.items.some((p) => p.id === DRAFT_PROJECT.id || p.id === ARCHIVED_PROJECT.id));
  } finally {
    await srv.close();
  }
});
