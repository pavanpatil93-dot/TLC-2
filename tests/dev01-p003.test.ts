import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readdir } from 'node:fs/promises';
import {
  ArchiveStatus,
  AvailabilityStatus,
  FurnishingType,
  InventoryTab,
  UserRole,
  VerificationStatus,
  type DirectoryProject,
  type PropertyItem,
} from '../src/types/tlc.js';
import { createTlcApiApp, type TlcServerDeps } from '../server/app.js';
import { directoryProjects } from '../server/publicDirectory.js';
import { isProjectPubliclyVisible } from '../server/projectCleanup.js';

const CANONICAL_PROJECT: DirectoryProject = {
  id: 'prj-wtc-kharadi',
  officialName: 'World Trade Center Pune',
  developerId: 'dev-panchshil',
  developerName: 'Panchshil Realty',
  division: 'Commercial',
  category: 'Commercial',
  subcategory: 'IT Park',
  zone: 'East Pune',
  locality: 'Kharadi',
  reraNumber: 'P52100012345',
  verificationStatus: 'Developer Verified',
  constructionStatus: 'Ready to Move',
  expectedPossession: 'Immediate',
  powerBackupDetails: '100% DG Backup',
  waterStpDetails: '24x7 Municipal + STP',
  towers: ['Tower 1', 'Tower 2'],
  publicationState: 'Published',
  dataQualityFlagged: false,
};

const MERGED_PROJECT: DirectoryProject = {
  id: 'prj-wtc-dup',
  officialName: 'WTC Tower Duplicate',
  developerId: 'dev-panchshil',
  developerName: 'Panchshil Realty',
  division: 'Commercial',
  category: 'Commercial',
  zone: 'East Pune',
  locality: 'Kharadi',
  verificationStatus: 'Needs Review',
  constructionStatus: 'Ready to Move',
  publicationState: 'Published',
  dataQualityFlagged: true,
  mergedIntoProjectId: 'prj-wtc-kharadi',
};

const EXISTING_UNIT: PropertyItem = {
  id: 'prop-existing-1',
  propertyCode: 'TLC-DEV01-001',
  dateAdded: '2026-12-20',
  tab: InventoryTab.OFFICE_LEASE,
  portfolio: 'Commercial',
  transactionType: 'Lease',
  projectId: CANONICAL_PROJECT.id,
  projectName: CANONICAL_PROJECT.officialName,
  location: CANONICAL_PROJECT.locality,
  towerName: 'Tower 1',
  unitNumber: 'Unit A-402',
  floor: '4th Floor',
  propertyType: 'Office',
  subType: InventoryTab.OFFICE_LEASE,
  carpetAreaSqFt: 1500,
  builtUpAreaSqFt: 2000,
  priceMode: 'public',
  priceOrRent: 150000,
  askingPriceUnit: 'INR',
  priceSale: null,
  rent: 150000,
  deposit: 600000,
  depositText: '4 months',
  roiPercent: null,
  possession: 'Immediately',
  furnishing: FurnishingType.FURNISHED,
  availabilityStatus: AvailabilityStatus.AVAILABLE,
  verificationStatus: VerificationStatus.VERIFIED,
  archiveStatus: ArchiveStatus.ACTIVE,
  lastVerifiedDate: '2026-12-20',
  verifiedBy: 'TLC Admin',
  ownerName: 'CONFIDENTIAL_OWNER',
  ownerPhone: '9822098220',
  source: 'Direct Owner',
  remarks: 'Existing active listing',
  images: [],
  submittedById: 'actor-owner-1',
  submittedByName: 'Owner One',
  submittedByRole: UserRole.OWNER,
  lastUpdated: '2026-12-20',
  approvalStatus: 'Approved',
};

async function startServer(
  initialProperties: PropertyItem[] = [],
  projects: DirectoryProject[] = [CANONICAL_PROJECT, MERGED_PROJECT]
) {
  const rows = new Map<string, PropertyItem>(initialProperties.map((p) => [p.id, structuredClone(p)]));
  const app = createTlcApiApp({
    config: { isProduction: false, resolvedAllowedOrigins: [] },
    authService: {
      verifyAccessToken: async (token: string) => {
        if (token === 'admin-token') {
          return {
            id: 'actor-admin-1',
            email: 'admin@example.invalid',
            name: 'TLC Admin',
            role: UserRole.SUPER_ADMIN,
            status: 'Active',
            tokenVerified: true,
          };
        }
        if (token === 'owner-token') {
          return {
            id: 'actor-owner-1',
            email: 'owner@example.invalid',
            name: 'Owner One',
            role: UserRole.OWNER,
            status: 'Active',
            tokenVerified: true,
          };
        }
        if (token === 'broker-token') {
          return {
            id: 'actor-broker-1',
            email: 'broker@example.invalid',
            name: 'Broker One',
            role: UserRole.BROKER,
            status: 'Active',
            tokenVerified: true,
          };
        }
        return null;
      },
    },
    db: {
      isConfigured: () => true,
      listProperties: async () => [...rows.values()],
      listProjects: async () => projects,
      listCentralMedia: async () => [],
      applyProjectEdits: async (items: DirectoryProject[]) => items,
      getPropertyByIdOrCode: async (idOrCode: string) =>
        [...rows.values()].find((p) => p.id === idOrCode || p.propertyCode === idOrCode) ?? null,
      createPropertyWithAudit: async (item: PropertyItem) => {
        if ([...rows.values()].some((p) => p.propertyCode.toLowerCase() === item.propertyCode.toLowerCase())) {
          return null;
        }
        const persisted = JSON.parse(JSON.stringify(item)) as PropertyItem;
        rows.set(persisted.id, persisted);
        return persisted;
      },
      commitPropertyChange: async (_old: PropertyItem, item: PropertyItem) => {
        const persisted = JSON.parse(JSON.stringify(item)) as PropertyItem;
        rows.set(persisted.id, persisted);
        return persisted;
      },
      recordAuditLog: async () => {},
    },
    masterSheet: {
      isConfigured: () => false,
      isAuthorizedSheet: () => false,
      confirmedInventoryCodes: async () => new Set([...rows.values()].map((p) => p.propertyCode)),
    },
  } as unknown as TlcServerDeps);

  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  return {
    base: `http://127.0.0.1:${address.port}`,
    rows,
    close: async () => {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

test('directoryProjects strips dataQualityFlagged, mergedIntoProjectId and towers from public output and hides merged duplicates', async () => {
  assert.equal(isProjectPubliclyVisible(CANONICAL_PROJECT), true);
  assert.equal(isProjectPubliclyVisible(MERGED_PROJECT), false);

  const anonRows = directoryProjects([CANONICAL_PROJECT, MERGED_PROJECT], false) as Record<string, unknown>[];
  assert.equal(anonRows.length, 1);
  assert.equal(anonRows[0].id, CANONICAL_PROJECT.id);
  assert.equal('dataQualityFlagged' in anonRows[0], false);
  assert.equal('mergedIntoProjectId' in anonRows[0], false);
  assert.equal('towers' in anonRows[0], false);

  const staffRows = directoryProjects([CANONICAL_PROJECT, MERGED_PROJECT], true) as Record<string, unknown>[];
  assert.equal(staffRows.length, 2);
  assert.deepEqual(staffRows[0].towers, ['Tower 1', 'Tower 2']);
  assert.equal(staffRows[1].mergedIntoProjectId, CANONICAL_PROJECT.id);

  const prevFlag = process.env.TLC_DATABASE_PROJECT_AUTHORITY;
  process.env.TLC_DATABASE_PROJECT_AUTHORITY = '1';
  const srv = await startServer([], [CANONICAL_PROJECT, MERGED_PROJECT]);
  try {
    const anonRes = await fetch(`${srv.base}/api/projects`);
    assert.equal(anonRes.status, 200);
    const anonJson = await anonRes.json();
    assert.equal(anonJson.projects.length, 1);
    assert.equal('dataQualityFlagged' in anonJson.projects[0], false);
    assert.equal('mergedIntoProjectId' in anonJson.projects[0], false);

    const mergedDetailRes = await fetch(`${srv.base}/api/public/projects/${MERGED_PROJECT.id}`);
    assert.equal(mergedDetailRes.status, 404);
  } finally {
    await srv.close();
    if (prevFlag === undefined) delete process.env.TLC_DATABASE_PROJECT_AUTHORITY;
    else process.env.TLC_DATABASE_PROJECT_AUTHORITY = prevFlag;
  }
});

test('POST and PATCH /api/properties enforce 12-category commercial subtypes and normalize commercial aliases', async () => {
  const srv = await startServer([]);
  try {
    const post = (token: string, body: unknown) =>
      fetch(`${srv.base}/api/properties`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(body),
      });

    const basePayload = {
      portfolio: 'Commercial',
      tab: InventoryTab.OFFICE_LEASE,
      transactionType: 'Lease',
      projectName: CANONICAL_PROJECT.officialName,
      location: CANONICAL_PROJECT.locality,
      carpetAreaSqFt: 1200,
      priceOrRent: 96000,
      rent: 96000,
      furnishing: FurnishingType.FURNISHED,
    };

    for (const residential of ['Apartment', '3 BHK', 'Villa', 'Flat', 'Residential']) {
      const badRes = await post('broker-token', { ...basePayload, propertyType: residential });
      assert.equal(badRes.status, 400, `Expected ${residential} to be rejected`);
      const badJson = await badRes.json();
      assert.equal(badJson.code, 'INVALID_COMMERCIAL_SUBTYPE');
    }

    const emptyNonDraft = await post('broker-token', { ...basePayload, propertyType: '   ' });
    assert.equal(emptyNonDraft.status, 400);
    assert.equal((await emptyNonDraft.json()).code, 'INVALID_COMMERCIAL_SUBTYPE');

    const aliasRes = await post('broker-token', {
      ...basePayload,
      propertyType: 'Office Space',
      approvalStatus: 'Draft',
    });
    assert.equal(aliasRes.status, 201);
    const aliasJson = await aliasRes.json();
    assert.equal(aliasJson.item.propertyType, 'Office');

    const badPatch = await fetch(`${srv.base}/api/properties/${aliasJson.item.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer broker-token`,
      },
      body: JSON.stringify({ propertyType: '3 BHK Flat' }),
    });
    assert.equal(badPatch.status, 400);
    assert.equal((await badPatch.json()).code, 'INVALID_COMMERCIAL_SUBTYPE');

    const validPatch = await fetch(`${srv.base}/api/properties/${aliasJson.item.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer broker-token`,
      },
      body: JSON.stringify({ propertyType: 'IT Office' }),
    });
    assert.equal(validPatch.status, 200);
    assert.equal((await validPatch.json()).item.propertyType, 'Office');
  } finally {
    await srv.close();
  }
});

test('PATCH /api/properties/:id blocks duplicate units when promoting drafts or editing unit identity, and supports unlinked draft project linking', async () => {
  const prevPropAuth = process.env.TLC_DATABASE_PROPERTY_AUTHORITY;
  process.env.TLC_DATABASE_PROPERTY_AUTHORITY = '1';
  const srv = await startServer([EXISTING_UNIT], [CANONICAL_PROJECT]);
  try {
    // 1. Save an unlinked Draft with the same unit as EXISTING_UNIT (draft saves are allowed)
    const createDraftRes = await fetch(`${srv.base}/api/properties`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer broker-token`,
      },
      body: JSON.stringify({
        portfolio: 'Commercial',
        tab: InventoryTab.OFFICE_LEASE,
        transactionType: 'Lease',
        projectName: CANONICAL_PROJECT.officialName,
        location: CANONICAL_PROJECT.locality,
        towerName: 'Tower 1',
        unitNumber: 'A-402',
        floor: '4',
        propertyType: 'Office',
        carpetAreaSqFt: 1500,
        priceOrRent: 150000,
        rent: 150000,
        furnishing: FurnishingType.FURNISHED,
        approvalStatus: 'Draft',
      }),
    });
    assert.equal(createDraftRes.status, 201);
    const draft = (await createDraftRes.json()).item as PropertyItem;
    assert.equal(draft.approvalStatus, 'Draft');
    assert.equal(draft.projectId, undefined);

    // 2. Attaching a mismatched projectId to the unlinked Draft fails closed with 409
    const badLinkRes = await fetch(`${srv.base}/api/properties/${draft.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer broker-token`,
      },
      body: JSON.stringify({ projectId: 'unknown-project-id' }),
    });
    assert.equal(badLinkRes.status, 409);
    assert.equal((await badLinkRes.json()).code, 'PROJECT_MAPPING_REVIEW_REQUIRED');

    // 3. Attaching the matching canonical projectId to the unlinked Draft succeeds and inherits building metadata
    const goodLinkRes = await fetch(`${srv.base}/api/properties/${draft.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer broker-token`,
      },
      body: JSON.stringify({ projectId: CANONICAL_PROJECT.id, approvalStatus: 'Draft' }),
    });
    assert.equal(goodLinkRes.status, 200);
    const linked = (await goodLinkRes.json()).item as PropertyItem;
    assert.equal(linked.projectId, CANONICAL_PROJECT.id);
    assert.equal(linked.developerName, CANONICAL_PROJECT.developerName);

    // 4. Attempting to re-point an already-linked listing's projectId still fails closed with 409
    const relinkRes = await fetch(`${srv.base}/api/properties/${draft.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer broker-token`,
      },
      body: JSON.stringify({ projectId: 'other-project-id' }),
    });
    assert.equal(relinkRes.status, 409);

    // 5. Promoting the duplicate Draft to Pending Review is blocked with 409 DUPLICATE_UNIT_LISTING
    const promoteDupRes = await fetch(`${srv.base}/api/properties/${draft.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer broker-token`,
      },
      body: JSON.stringify({ remarks: 'Ready for review' }),
    });
    assert.equal(promoteDupRes.status, 409);
    assert.equal((await promoteDupRes.json()).code, 'DUPLICATE_UNIT_LISTING');

    // 6. Changing to a distinct unit number allows promotion to Pending Review
    const promoteDistinctRes = await fetch(`${srv.base}/api/properties/${draft.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer broker-token`,
      },
      body: JSON.stringify({ unitNumber: 'Unit A-405' }),
    });
    assert.equal(promoteDistinctRes.status, 200);
    const promoted = (await promoteDistinctRes.json()).item as PropertyItem;
    assert.equal(promoted.approvalStatus, 'Pending Review');

    // 7. Editing unitNumber back to collide with EXISTING_UNIT is blocked with 409 DUPLICATE_UNIT_LISTING
    const collideRes = await fetch(`${srv.base}/api/properties/${draft.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer broker-token`,
      },
      body: JSON.stringify({ unitNumber: 'Unit A-402' }),
    });
    assert.equal(collideRes.status, 409);
    assert.equal((await collideRes.json()).code, 'DUPLICATE_UNIT_LISTING');

    // 8. Super Admin can override distinct unit check explicitly when confirmed
    const adminOverrideRes = await fetch(`${srv.base}/api/properties/${draft.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer admin-token`,
        'X-TLC-Confirm-Distinct-Unit': '1',
      },
      body: JSON.stringify({ unitNumber: 'Unit A-402' }),
    });
    assert.equal(adminOverrideRes.status, 200);

    // 9. No-op whitespace/casing diff on projectId and propertyCode never triggers 409 even for brokers
    const noOpBrokerRes = await fetch(`${srv.base}/api/properties/${draft.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer broker-token`,
      },
      body: JSON.stringify({
        id: ` ${draft.id} `,
        propertyCode: ` ${draft.propertyCode.toLowerCase()} `,
        projectId: ` ${CANONICAL_PROJECT.id.toUpperCase()} `,
        remarks: 'No-op identity check',
      }),
    });
    assert.equal(noOpBrokerRes.status, 200);

    // 10. Super Admin can map/update projectId and save photos directly without hitting canonical identity 409
    const adminRemapRes = await fetch(`${srv.base}/api/properties/${draft.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer admin-token`,
        'X-TLC-Confirm-Distinct-Unit': '1',
      },
      body: JSON.stringify({
        projectId: CANONICAL_PROJECT.id,
        projectName: CANONICAL_PROJECT.officialName,
        location: CANONICAL_PROJECT.locality,
        propertyCode: `${draft.propertyCode}-REV`,
        mediaItems: [
          {
            id: 'media-admin-1',
            url: 'https://cdn.example.com/office-cover.webp',
            category: 'Actual Office Interiors',
            scope: 'UNIT',
            displayOrder: 0,
            isCover: true,
            approvedForPublic: true,
            approvalStatus: 'Approved',
            watermarked: false,
            addedAt: '2026-12-28',
          },
        ],
      }),
    });
    assert.equal(adminRemapRes.status, 200);
    const remapped = (await adminRemapRes.json()).item as PropertyItem;
    assert.equal(remapped.projectId, CANONICAL_PROJECT.id);
    assert.equal(remapped.mediaItems?.length, 1);
  } finally {
    await srv.close();
    if (prevPropAuth === undefined) delete process.env.TLC_DATABASE_PROPERTY_AUTHORITY;
    else process.env.TLC_DATABASE_PROPERTY_AUTHORITY = prevPropAuth;
  }
});

test('supabase/migrations contains strictly unique migration timestamp prefixes', async () => {
  const files = (await readdir(new URL('../supabase/migrations/', import.meta.url)))
    .filter((f) => f.endsWith('.sql'))
    .sort();
  assert.ok(files.length >= 13);
  const prefixes = files.map((f) => f.split('_')[0]);
  const unique = new Set(prefixes);
  assert.equal(unique.size, prefixes.length, `Duplicate migration timestamp prefixes found: ${files.join(', ')}`);
  assert.equal(files.includes('20261219100000_crm_brokerage_ledger.sql'), false);
  assert.equal(files.includes('20261219093000_crm_brokerage_ledger.sql'), true);
});

test('Master Sheet overlay preserves mergedIntoProjectId and hides merged projects across directory endpoints', async () => {
  const prevProjAuth = process.env.TLC_DATABASE_PROJECT_AUTHORITY;
  delete process.env.TLC_DATABASE_PROJECT_AUTHORITY;
  const liveClean: DirectoryProject = { ...CANONICAL_PROJECT, mergedIntoProjectId: undefined };
  const liveDuplicateWithoutFlag: DirectoryProject = {
    ...MERGED_PROJECT,
    mergedIntoProjectId: undefined,
    dataQualityFlagged: undefined,
  };
  const app = createTlcApiApp({
    config: { isProduction: false, resolvedAllowedOrigins: [] },
    authService: { verifyAccessToken: async () => null },
    db: {
      isConfigured: () => true,
      listProperties: async () => [],
      listProjects: async () => [MERGED_PROJECT],
      listCentralMedia: async () => [],
      applyProjectEdits: async (items: DirectoryProject[]) => items,
    },
    masterSheet: {
      isConfigured: () => true,
      isAuthorizedSheet: () => true,
      fetchActiveProjects: async () => ({
        sheetId: 'HE5-0',
        fetchedAt: new Date().toISOString(),
        tabsScanned: ['Projects'],
        stats: { totalActiveProjects: 2, commercialProjects: 2, residentialProjects: 0 },
        projects: [liveClean, liveDuplicateWithoutFlag],
      }),
    },
  } as unknown as TlcServerDeps);

  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const base = `http://127.0.0.1:${address.port}`;
  try {
    const dirRes = await fetch(`${base}/api/projects`);
    assert.equal(dirRes.status, 200);
    const dirBody = await dirRes.json();
    assert.deepEqual(
      dirBody.projects.map((p: { id: string }) => p.id),
      [CANONICAL_PROJECT.id]
    );

    const searchRes = await fetch(`${base}/api/projects/search?q=WTC`);
    assert.equal(searchRes.status, 200);
    const searchBody = await searchRes.json();
    assert.deepEqual(
      searchBody.items.map((p: { id: string }) => p.id),
      [CANONICAL_PROJECT.id]
    );

    const dupDetailRes = await fetch(`${base}/api/public/projects/${MERGED_PROJECT.id}`);
    assert.equal(dupDetailRes.status, 404);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    if (prevProjAuth !== undefined) process.env.TLC_DATABASE_PROJECT_AUTHORITY = prevProjAuth;
  }
});

test('schema-status and dashboard-summary reject suspended and unverified staff', async () => {
  const app = createTlcApiApp({
    config: { isProduction: false, resolvedAllowedOrigins: [] },
    authService: {
      verifyAccessToken: async (token: string) => {
        if (token === 'suspended-admin') {
          return {
            id: 'admin-susp',
            email: 'susp@example.invalid',
            name: 'Suspended Admin',
            role: UserRole.SUPER_ADMIN,
            status: 'Suspended',
            tokenVerified: true,
          };
        }
        if (token === 'unverified-admin') {
          return {
            id: 'admin-unv',
            email: 'unv@example.invalid',
            name: 'Unverified Admin',
            role: UserRole.SUPER_ADMIN,
            status: 'Active',
            tokenVerified: false,
          };
        }
        if (token === 'active-admin') {
          return {
            id: 'admin-ok',
            email: 'ok@example.invalid',
            name: 'Active Admin',
            role: UserRole.SUPER_ADMIN,
            status: 'Active',
            tokenVerified: true,
          };
        }
        return null;
      },
    },
    db: {
      isConfigured: () => true,
      listProperties: async () => [],
      listProjects: async () => [],
      inspectSchemaReadOnly: async () => ({ existingPublicTables: [], missingRequiredTables: [] }),
      getAdminDashboardStats: async () => ({
        projectsTotal: 0,
        projectsCommercial: 0,
        projectsResidential: 0,
      }),
      getLatestMasterSheetSync: async () => ({ lastSyncAt: null, lastSyncStatus: 'idle' }),
    },
    masterSheet: { isConfigured: () => false, isAuthorizedSheet: () => false },
  } as unknown as TlcServerDeps);

  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const base = `http://127.0.0.1:${address.port}`;
  try {
    assert.equal(
      (await fetch(`${base}/api/admin/schema-status`, { headers: { Authorization: 'Bearer suspended-admin' } })).status,
      403
    );
    assert.equal(
      (await fetch(`${base}/api/admin/schema-status`, { headers: { Authorization: 'Bearer unverified-admin' } })).status,
      403
    );
    assert.equal(
      (await fetch(`${base}/api/admin/schema-status`, { headers: { Authorization: 'Bearer active-admin' } })).status,
      200
    );
    assert.equal(
      (await fetch(`${base}/api/admin/dashboard-summary`, { headers: { Authorization: 'Bearer suspended-admin' } })).status,
      403
    );
    assert.equal(
      (await fetch(`${base}/api/admin/dashboard-summary`, { headers: { Authorization: 'Bearer active-admin' } })).status,
      200
    );
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('GET /api/projects/search counts only verified public inventory for anonymous callers', async () => {
  const unverifiedDraft: PropertyItem = {
    ...EXISTING_UNIT,
    id: 'prop-unverified-draft',
    propertyCode: 'TLC-DEV01-DRAFT-99',
    unitNumber: 'Unit B-909',
    verificationStatus: VerificationStatus.PENDING,
    approvalStatus: 'Draft',
    availabilityStatus: AvailabilityStatus.NOT_CONFIRMED,
  };
  const srv = await startServer([EXISTING_UNIT, unverifiedDraft], [CANONICAL_PROJECT]);
  try {
    const anonRes = await fetch(`${srv.base}/api/projects/search?q=World+Trade+Center`);
    assert.equal(anonRes.status, 200);
    const anonBody = await anonRes.json();
    assert.equal(anonBody.items.length, 1);
    assert.equal(anonBody.items[0].linkedPropertyCount, 1);

    const adminRes = await fetch(`${srv.base}/api/projects/search?q=World+Trade+Center`, {
      headers: { Authorization: 'Bearer admin-token' },
    });
    assert.equal(adminRes.status, 200);
    const adminBody = await adminRes.json();
    assert.equal(adminBody.items.length, 1);
    assert.equal(adminBody.items[0].linkedPropertyCount, 2);
  } finally {
    await srv.close();
  }
});
