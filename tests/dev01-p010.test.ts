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
  type DirectoryProject,
  type PropertyItem,
  type PropertyMediaItem,
} from '../src/types/tlc.js';
import { createTlcApiApp, type TlcServerDeps } from '../server/app.js';

const ACTIVE_PROJECT: DirectoryProject = {
  id: 'prj-p010-alpha',
  officialName: 'Alpha Corporate Park',
  developerId: 'dev-alpha',
  developerName: 'Alpha Realty',
  division: 'Commercial',
  category: 'Commercial',
  subcategory: 'IT Park',
  zone: 'East Pune',
  locality: 'Kharadi',
  reraNumber: 'P52100091001',
  verificationStatus: 'Developer Verified',
  constructionStatus: 'Ready to Move',
  expectedPossession: 'Immediate',
  areaRange: '1,000 - 10,000 sq.ft.',
  priceRange: 'INR 80 - 100 / sq.ft.',
  configurationsSummary: 'Grade A Offices',
  publicationState: 'Published',
};

const MERGED_SOURCE_PROJECT: DirectoryProject = {
  ...ACTIVE_PROJECT,
  id: 'prj-p010-merged',
  officialName: 'Old Alpha Annex',
  reraNumber: 'P52100091002',
};

function makePublicProperty(overrides: Partial<PropertyItem> = {}): PropertyItem {
  return {
    id: 'prop-p010-1',
    propertyCode: 'TLC-P010-001',
    dateAdded: '2026-12-24',
    tab: InventoryTab.OFFICE_LEASE,
    portfolio: 'Commercial',
    transactionType: 'Lease',
    projectId: MERGED_SOURCE_PROJECT.id,
    projectName: MERGED_SOURCE_PROJECT.officialName,
    location: MERGED_SOURCE_PROJECT.locality,
    towerName: 'Tower 1',
    unitNumber: 'Unit 401',
    floor: '4th',
    propertyType: 'Office',
    subType: InventoryTab.OFFICE_LEASE,
    carpetAreaSqFt: 1600,
    builtUpAreaSqFt: 2100,
    priceMode: 'public',
    priceOrRent: 160000,
    askingPriceUnit: 'INR',
    priceSale: null,
    rent: 160000,
    deposit: 640000,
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
    ownerPhone: '9822098221',
    source: 'Direct Owner',
    remarks: 'Ready office',
    images: [],
    mediaItems: [
      {
        id: 'unit-media-p010',
        url: 'https://example.invalid/unit-401.jpg',
        category: 'Office Floor',
        scope: 'UNIT',
        propertyId: 'prop-p010-1',
        propertyCode: 'TLC-P010-001',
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

async function startHarness(projectEdits = new Map<string, Partial<DirectoryProject>>()) {
  const originalPropAuth = process.env.TLC_DATABASE_PROPERTY_AUTHORITY;
  process.env.TLC_DATABASE_PROPERTY_AUTHORITY = '1';

  const projects: DirectoryProject[] = [
    structuredClone(ACTIVE_PROJECT),
    structuredClone(MERGED_SOURCE_PROJECT),
  ];
  const properties: PropertyItem[] = [makePublicProperty({ projectId: undefined })];
  const centralMedia = new Map<string, PropertyMediaItem>([
    [
      'cm-p010-merged',
      {
        id: 'cm-p010-merged',
        url: 'https://example.invalid/merged.jpg',
        category: 'Building Elevation',
        scope: 'PROJECT',
        projectId: MERGED_SOURCE_PROJECT.id,
        projectName: MERGED_SOURCE_PROJECT.officialName,
        approvedForPublic: false,
        approvalStatus: 'Pending Review',
        watermarked: true,
        addedAt: '2026-12-24',
      },
    ],
    [
      'cm-p010-active',
      {
        id: 'cm-p010-active',
        url: 'https://example.invalid/active.jpg',
        category: 'Building Elevation',
        scope: 'PROJECT',
        projectId: ACTIVE_PROJECT.id,
        projectName: ACTIVE_PROJECT.officialName,
        approvedForPublic: false,
        approvalStatus: 'Pending Review',
        isProjectCover: false,
        watermarked: true,
        addedAt: '2026-12-24',
      },
    ],
  ]);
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
    'admin-unverified': {
      id: 'admin-2',
      email: 'unverified@theleasingcompany.in',
      name: 'Unverified Admin',
      phone: '9999999998',
      role: UserRole.SUPER_ADMIN,
      status: 'Active',
      division: 'All Businesses',
      authProvider: 'staff',
      tokenVerified: false,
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
      isConfigured: () => false,
      isAuthorizedSheet: () => false,
      confirmedInventoryCodes: async () => new Set<string>(),
      fetchActiveProjects: async () => ({
        projects: [],
        stats: { totalActiveProjects: 0, commercialProjects: 0, residentialProjects: 0 },
        tabsScanned: [],
        fetchedAt: '',
        sheetId: '',
      }),
    } as any,
    db: {
      isConfigured: () => true,
      listProperties: async () => properties.map((p) => structuredClone(p)),
      listProjects: async () => projects.map((p) => structuredClone(p)),
      applyProjectEdits: async (rows: DirectoryProject[]) =>
        rows.map((row) => ({ ...row, ...(projectEdits.get(row.id) ?? {}) })),
      listCentralMedia: async () => Array.from(centralMedia.values()),
      upsertCentralMedia: async (item: PropertyMediaItem) => {
        centralMedia.set(item.id, item);
        return item;
      },
      setProjectCoverMedia: async () => {
        coverCalls += 1;
      },
      reorderCentralMedia: async (ids: string[]) => ids.length,
      deleteCentralMedia: async (id: string) => centralMedia.delete(id),
      listEnquiries: async () => [],
      listBrokerProfiles: async () => [],
      listDevelopers: async () => [],
      recordAuditLog: async () => {},
    } as any,
  };

  const server = createTlcApiApp(deps).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const base = `http://127.0.0.1:${addr.port}`;

  return {
    base,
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

test('TLC-DEV01-P010: PATCH /api/admin/central-media/:id blocks archived/merged project edits and unapproved covers', async () => {
  const edits = new Map<string, Partial<DirectoryProject>>([
    [MERGED_SOURCE_PROJECT.id, { mergedIntoProjectId: ACTIVE_PROJECT.id, publicationState: 'Archived' }],
  ]);
  const srv = await startHarness(edits);
  try {
    // Merged/archived project via applyProjectEdits cannot have media approved via PATCH
    const mergedRes = await fetch(`${srv.base}/api/admin/central-media/cm-p010-merged`, {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer admin-verified',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ approvalStatus: 'Approved', approvedForPublic: true }),
    });
    assert.equal(mergedRes.status, 409);
    assert.equal((await mergedRes.json()).code, 'PROJECT_MEDIA_LOCKED');

    // Setting isProjectCover=true without approval must not mark cover or call setProjectCoverMedia
    const pendingCoverRes = await fetch(`${srv.base}/api/admin/central-media/cm-p010-active`, {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer admin-verified',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ approvalStatus: 'Pending Review', isProjectCover: true }),
    });
    assert.equal(pendingCoverRes.status, 200);
    const pendingJson = (await pendingCoverRes.json()) as { item: PropertyMediaItem };
    assert.equal(pendingJson.item.isProjectCover, false);
    assert.equal(srv.getCoverCalls(), 0);

    // Approving with isProjectCover=true sets cover and calls setProjectCoverMedia
    const approveCoverRes = await fetch(`${srv.base}/api/admin/central-media/cm-p010-active`, {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer admin-verified',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ approvalStatus: 'Approved', approvedForPublic: true, isProjectCover: true }),
    });
    assert.equal(approveCoverRes.status, 200);
    const approveJson = (await approveCoverRes.json()) as { item: PropertyMediaItem };
    assert.equal(approveJson.item.isProjectCover, true);
    assert.equal(srv.getCoverCalls(), 1);
  } finally {
    await srv.close();
  }
});

test('TLC-DEV01-P010: central-media & project admin routes require tokenVerified === true', async () => {
  const srv = await startHarness();
  try {
    const getMedia = await fetch(`${srv.base}/api/admin/central-media`, {
      headers: { Authorization: 'Bearer admin-unverified' },
    });
    assert.equal(getMedia.status, 403);

    const patchMedia = await fetch(`${srv.base}/api/admin/central-media/cm-p010-active`, {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer admin-unverified',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ caption: 'Unverified' }),
    });
    assert.equal(patchMedia.status, 403);

    const reorderMedia = await fetch(`${srv.base}/api/admin/central-media/reorder`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer admin-unverified',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ orderedIds: ['cm-p010-active'] }),
    });
    assert.equal(reorderMedia.status, 403);

    const deleteMedia = await fetch(`${srv.base}/api/admin/central-media/cm-p010-active`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer admin-unverified' },
    });
    assert.equal(deleteMedia.status, 403);

    const createProject = await fetch(`${srv.base}/api/admin/projects`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer admin-unverified',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ officialName: 'Test Draft', locality: 'Baner', constructionStatus: 'Under Construction' }),
    });
    assert.equal(createProject.status, 403);

    const patchProject = await fetch(`${srv.base}/api/admin/projects/${ACTIVE_PROJECT.id}`, {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer admin-unverified',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ buildingGrade: 'Grade A+' }),
    });
    assert.equal(patchProject.status, 403);
  } finally {
    await srv.close();
  }
});

test('TLC-DEV01-P010: GET /api/public/projects/:idOrSlug hides merged projects and resolves units using applyProjectEdits metadata', async () => {
  const edits = new Map<string, Partial<DirectoryProject>>([
    [MERGED_SOURCE_PROJECT.id, { mergedIntoProjectId: ACTIVE_PROJECT.id, publicationState: 'Archived' }],
    [ACTIVE_PROJECT.id, { alternateName: 'Old Alpha Annex' }],
  ]);
  const srv = await startHarness(edits);
  try {
    // Merged source project is hidden publicly (404)
    const mergedDetail = await fetch(`${srv.base}/api/public/projects/${MERGED_SOURCE_PROJECT.id}`);
    assert.equal(mergedDetail.status, 404);

    // Canonical target project resolves unit matching post-edit alternateName from applyProjectEdits
    const targetDetail = await fetch(`${srv.base}/api/public/projects/${ACTIVE_PROJECT.id}`);
    assert.equal(targetDetail.status, 200);
    const body = (await targetDetail.json()) as {
      properties: Array<{ id: string; propertyCode: string }>;
    };
    assert.equal(body.properties.length, 1);
    assert.equal(body.properties[0]?.id, 'prop-p010-1');
  } finally {
    await srv.close();
  }
});
