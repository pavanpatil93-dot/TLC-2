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
} from '../src/types/tlc.js';
import { createTlcApiApp, type TlcServerDeps } from '../server/app.js';
import { validateCommercialTerms } from '../server/propertyTermsPolicy.js';
import { projectPublicProperty } from '../server/projections.js';
import { pairedListing } from '../server/pairedListing.js';
import { detectDuplicatePropertyListing } from '../server/propertyDuplicatePolicy.js';
import { comparisonRows } from '../src/utils/propertyComparison.js';
import { deriveProjectInheritance, applyServerProjectInheritance } from '../src/utils/projectInheritance.js';
import { findPotentialDuplicates } from '../src/utils/propertyIntake.js';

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
  areaRange: '1,200 – 45,000 sq.ft.',
  priceRange: '₹75 – ₹95 / sq.ft.',
  configurationsSummary: 'Grade A Offices',
  parkingRatioDetails: '1 car park per 1,000 sq.ft.',
  powerBackupDetails: '100% DG Backup',
  waterStpDetails: '24x7 Municipal + STP',
  liftDetails: '8 High-Speed Passenger Lifts',
  hvacDetails: 'Central Chiller HVAC',
  towers: ['Tower 1', 'Tower 2', 'Tower 3'],
};

const BASE_PROPERTY: PropertyItem = {
  id: 'prop-base-1',
  propertyCode: 'TLC-INTAKE-001',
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
  ownerName: 'CONFIDENTIAL_OWNER_SHARMA',
  ownerPhone: '9822098220',
  brokerPhone: '9890098900',
  source: 'Direct Owner',
  remarks: 'Prime unit',
  parking: '2 Covered Car Parks',
  maintenanceText: '₹10/sq.ft. CAM',
  gstApplicable: true,
  gstIncluded: false,
  images: [],
  submittedById: 'actor-owner-1',
  submittedByName: 'Owner One',
  submittedByRole: UserRole.OWNER,
  lastUpdated: '2026-12-20',
  approvalStatus: 'Approved',
};

async function startTestServer(initialProperties: PropertyItem[] = [], projects: DirectoryProject[] = [CANONICAL_PROJECT]) {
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
        return null;
      },
    },
    db: {
      isConfigured: () => true,
      listProperties: async () => [...rows.values()],
      listProjects: async () => projects,
      listCentralMedia: async () => [],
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

test('validateCommercialTerms validates GST inclusion consistency, maintenance, and parking cleanly', () => {
  assert.deepEqual(
    validateCommercialTerms({ gstApplicable: true, gstIncluded: true, maintenanceText: ' ₹9/sq.ft. ', parking: ' 2 Covered ' }),
    { ok: true, patch: { gstApplicable: true, gstIncluded: true, maintenanceText: '₹9/sq.ft.', parking: '2 Covered' } }
  );

  // Explicit gstIncluded promotes omitted gstApplicable to true
  assert.deepEqual(validateCommercialTerms({ gstIncluded: false }), {
    ok: true,
    patch: { gstApplicable: true, gstIncluded: false },
  });

  // Turning off gstApplicable clears stale gstIncluded on PATCH
  assert.deepEqual(validateCommercialTerms({ gstApplicable: false }, { gstApplicable: true, gstIncluded: true }), {
    ok: true,
    patch: { gstApplicable: false, gstIncluded: undefined },
  });

  // Contradictory gstApplicable: false + gstIncluded: true fails closed
  const conflict = validateCommercialTerms({ gstApplicable: false, gstIncluded: true });
  assert.equal(conflict.ok, false);
  if (!conflict.ok) assert.equal(conflict.field, 'gstIncluded');

  // PATCH with existing gstApplicable: false rejects gstIncluded: true
  const patchConflict = validateCommercialTerms({ gstIncluded: true }, { gstApplicable: false });
  assert.equal(patchConflict.ok, false);
  if (!patchConflict.ok) assert.equal(patchConflict.field, 'gstIncluded');

  // Empty string or null clears maintenanceText and parking
  assert.deepEqual(validateCommercialTerms({ maintenanceText: '   ', parking: null }), {
    ok: true,
    patch: { maintenanceText: undefined, parking: undefined },
  });

  // Control chars & oversized strings rejected
  assert.equal(validateCommercialTerms({ maintenanceText: 'bad\u0007text' }).ok, false);
  assert.equal(validateCommercialTerms({ parking: 'x'.repeat(501) }).ok, false);
});

test('POST and PATCH /api/properties persist, update, and clear gstIncluded, maintenanceText, and parking for Admin and Owner', async () => {
  const srv = await startTestServer([]);
  try {
    const post = (token: string, body: unknown, extraHeaders: Record<string, string> = {}) =>
      fetch(`${srv.base}/api/properties`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          ...extraHeaders,
        },
        body: JSON.stringify(body),
      });
    const patch = (token: string, id: string, body: unknown) =>
      fetch(`${srv.base}/api/properties/${id}`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      });

    // 1. Contradictory GST rejected for both Admin and Owner
    const badAdmin = await post('admin-token', {
      ...BASE_PROPERTY,
      propertyCode: 'TLC-BAD-GST',
      gstApplicable: false,
      gstIncluded: true,
    });
    assert.equal(badAdmin.status, 400);
    assert.equal((await badAdmin.json()).field, 'gstIncluded');

    const badOwner = await post('owner-token', {
      portfolio: 'Commercial',
      tab: InventoryTab.OFFICE_LEASE,
      transactionType: 'Lease',
      projectName: CANONICAL_PROJECT.officialName,
      location: CANONICAL_PROJECT.locality,
      carpetAreaSqFt: 1200,
      builtUpAreaSqFt: 1600,
      priceOrRent: 120000,
      rent: 120000,
      priceSale: null,
      gstApplicable: false,
      gstIncluded: true,
    });
    assert.equal(badOwner.status, 400);

    // 2. Owner creates listing with GST Included, Maintenance, and Parking
    const createdRes = await post('owner-token', {
      portfolio: 'Commercial',
      tab: InventoryTab.OFFICE_LEASE,
      transactionType: 'Lease',
      projectId: CANONICAL_PROJECT.id,
      projectName: CANONICAL_PROJECT.officialName,
      location: CANONICAL_PROJECT.locality,
      unitNumber: 'Unit 701',
      floor: '7th',
      carpetAreaSqFt: 1400,
      builtUpAreaSqFt: 1850,
      priceOrRent: 148000,
      rent: 148000,
      priceSale: null,
      gstApplicable: true,
      gstIncluded: true,
      maintenanceText: ' ₹12/sq.ft. CAM ',
      parking: ' 3 Covered Car Parks ',
    });
    assert.equal(createdRes.status, 201);
    const createdId = (await createdRes.json()).item.id as string;
    const stored1 = srv.rows.get(createdId)!;
    assert.equal(stored1.gstApplicable, true);
    assert.equal(stored1.gstIncluded, true);
    assert.equal(stored1.maintenanceText, '₹12/sq.ft. CAM');
    assert.equal(stored1.parking, '3 Covered Car Parks');
    // Server-side project inheritance populated blank developerName + facilities from CANONICAL_PROJECT
    assert.equal(stored1.projectId, CANONICAL_PROJECT.id);
    assert.equal(stored1.developerName, CANONICAL_PROJECT.developerName);
    assert.equal(stored1.powerBackupStatus, 'Available');
    assert.equal(stored1.waterSupplyStatus, 'Available');

    // 3. Owner PATCH switches gstIncluded to false (Extra) and updates maintenance & parking
    const patch1 = await patch('owner-token', createdId, {
      gstApplicable: true,
      gstIncluded: false,
      maintenanceText: '₹14/sq.ft. CAM',
      parking: '4 Covered Car Parks',
    });
    assert.equal(patch1.status, 200);
    const stored2 = srv.rows.get(createdId)!;
    assert.equal(stored2.gstIncluded, false);
    assert.equal(stored2.maintenanceText, '₹14/sq.ft. CAM');
    assert.equal(stored2.parking, '4 Covered Car Parks');

    // 4. Owner PATCH clears gstIncluded (null), maintenanceText (empty string), and parking (empty string)
    const patch2 = await patch('owner-token', createdId, {
      gstApplicable: true,
      gstIncluded: null,
      maintenanceText: '',
      parking: '   ',
    });
    assert.equal(patch2.status, 200);
    const stored3 = srv.rows.get(createdId)!;
    assert.equal(stored3.gstApplicable, true);
    assert.equal(stored3.gstIncluded, undefined);
    assert.equal(stored3.maintenanceText, undefined);
    assert.equal(stored3.parking, undefined);

    // 5. Admin PATCH sets gstIncluded: true, then turns off gstApplicable -> stale gstIncluded cleared
    assert.equal((await patch('admin-token', createdId, { gstApplicable: true, gstIncluded: true })).status, 200);
    assert.equal(srv.rows.get(createdId)?.gstIncluded, true);
    assert.equal((await patch('admin-token', createdId, { gstApplicable: false })).status, 200);
    assert.equal(srv.rows.get(createdId)?.gstApplicable, false);
    assert.equal(srv.rows.get(createdId)?.gstIncluded, undefined);
  } finally {
    await srv.close();
  }
});

test('public projection, paired listing, and comparison handle gstIncluded with strict price privacy', () => {
  // Public price mode exposes gstIncluded and maintenanceText
  const publicProj = projectPublicProperty({ ...BASE_PROPERTY, priceMode: 'public', gstApplicable: true, gstIncluded: true });
  assert.equal(publicProj.gstApplicable, true);
  assert.equal(publicProj.gstIncluded, true);
  assert.equal(publicProj.maintenanceText, '₹10/sq.ft. CAM');
  assert.equal(publicProj.parking, '2 Covered Car Parks');

  // On-request price mode redacts gstIncluded and maintenanceText while preserving parking
  const privateProj = projectPublicProperty({ ...BASE_PROPERTY, priceMode: 'on-request', gstApplicable: true, gstIncluded: true });
  assert.equal(privateProj.gstIncluded, undefined);
  assert.equal(privateProj.maintenanceText, undefined);
  assert.equal(privateProj.parking, '2 Covered Car Parks');

  // Paired listing clears primary GST flags on opposite transaction
  const companion = pairedListing(
    { ...BASE_PROPERTY, approvalStatus: 'Pending Review', gstApplicable: true, gstIncluded: true },
    { amount: 25000000, negotiable: 'Yes' }
  );
  assert.ok(companion);
  assert.equal(companion.gstApplicable, undefined);
  assert.equal(companion.gstIncluded, undefined);

  // Comparison rows display clear GST inclusion wording and hide inclusion when private
  const rows = comparisonRows([
    { ...BASE_PROPERTY, id: 'p1', priceMode: 'public', gstApplicable: true, gstIncluded: true },
    { ...BASE_PROPERTY, id: 'p2', priceMode: 'public', gstApplicable: true, gstIncluded: false },
    { ...BASE_PROPERTY, id: 'p3', priceMode: 'public', gstApplicable: true, gstIncluded: undefined },
    { ...BASE_PROPERTY, id: 'p4', priceMode: 'on-request', gstApplicable: true, gstIncluded: true },
  ]);
  const gstRow = rows.find((r) => r.label === 'GST applicability');
  assert.ok(gstRow);
  assert.equal(gstRow.cells[0].text, 'Applicable (Included in asking amount)');
  assert.equal(gstRow.cells[1].text, 'Applicable (Extra / Plus GST)');
  assert.equal(gstRow.cells[2].text, 'Applicable; inclusion not confirmed');
  assert.equal(gstRow.cells[3].text, 'Applicable; inclusion on request');
});

test('Step 04 project inheritance fills empty fields safely without overwriting user entries or fabricating data', () => {
  // Blank form inherits canonical identity, facilities, ready possession, towers, and summary
  const inherited = deriveProjectInheritance(CANONICAL_PROJECT, {
    isRental: true,
    canonicalLocations: ['Kharadi', 'Baner', 'Viman Nagar'],
  });
  assert.equal(inherited.projectId, CANONICAL_PROJECT.id);
  assert.equal(inherited.location, 'Kharadi');
  assert.equal(inherited.developerName, 'Panchshil Realty');
  assert.deepEqual(inherited.towers, ['Tower 1', 'Tower 2', 'Tower 3']);
  assert.equal(inherited.inheritedFields.powerBackupStatus, 'Available');
  assert.equal(inherited.inheritedFields.waterSupplyStatus, 'Available');
  assert.equal(inherited.inheritedFields.possession, 'Immediately');
  assert.ok(inherited.buildingSummary.some((s) => s.label === 'MahaRERA' && s.value === 'P52100012345'));

  // Non-destructive: never overwrites user-entered unit values
  const preserved = deriveProjectInheritance(CANONICAL_PROJECT, {
    isRental: false,
    possession: 'Q4 2027',
    powerBackupStatus: 'Not available',
    waterSupplyStatus: 'Not confirmed',
  });
  assert.equal(preserved.inheritedFields.possession, undefined);
  assert.equal(preserved.inheritedFields.powerBackupStatus, undefined);
  assert.equal(preserved.inheritedFields.waterSupplyStatus, undefined);

  // Server helper preserves explicit user values and ignores negative building notes
  const noBackupProject: DirectoryProject = {
    ...CANONICAL_PROJECT,
    powerBackupDetails: 'None',
    waterStpDetails: 'Not available',
  };
  const serverOut = applyServerProjectInheritance({ developerName: 'Custom Dev' }, noBackupProject);
  assert.equal(serverOut.developerName, 'Custom Dev');
  assert.equal(serverOut.powerBackupStatus, undefined);
  assert.equal(serverOut.waterSupplyStatus, undefined);
});

test('Step 04 duplicate prevention detects normalized unit/code conflicts without leaking PII and respects towers/status', async () => {
  const archivedRow: PropertyItem = {
    ...BASE_PROPERTY,
    id: 'prop-archived-1',
    propertyCode: 'TLC-ARCHIVED-01',
    unitNumber: 'Unit 999',
    archiveStatus: ArchiveStatus.ARCHIVED,
  };
  const pool = [BASE_PROPERTY, archivedRow];

  // Normalized unit ("a-402" vs "Unit A-402") in same tower/project/tab -> blocking
  const unitDup = findPotentialDuplicates(
    {
      propertyCode: 'TLC-NEW-900',
      projectId: CANONICAL_PROJECT.id,
      projectName: 'World Trade Center Pune',
      location: 'Kharadi',
      towerName: 'Tower 1',
      unitNumber: 'a402',
      floor: '4',
      carpetAreaSqFt: 1500,
      tab: InventoryTab.OFFICE_LEASE,
    },
    pool
  );
  assert.equal(unitDup.length, 1);
  assert.equal(unitDup[0].reason, 'Same Project, Unit & Category');
  assert.equal(unitDup[0].severity, 'blocking');

  // Different tower ("Tower 2") with same unit number is NOT a duplicate
  const otherTower = detectDuplicatePropertyListing(
    {
      propertyCode: 'TLC-NEW-901',
      projectId: CANONICAL_PROJECT.id,
      projectName: 'World Trade Center Pune',
      location: 'Kharadi',
      towerName: 'Tower 2',
      unitNumber: 'A-402',
      floor: '4th',
      carpetAreaSqFt: 1500,
      tab: InventoryTab.OFFICE_LEASE,
    },
    pool
  );
  assert.equal(otherTower.length, 0);

  // Archived unit is NOT blocked on unit match, ONLY on exact propertyCode
  const relistArchived = detectDuplicatePropertyListing(
    {
      propertyCode: 'TLC-NEW-902',
      projectId: CANONICAL_PROJECT.id,
      projectName: 'World Trade Center Pune',
      location: 'Kharadi',
      towerName: 'Tower 1',
      unitNumber: '999',
      floor: '4th',
      carpetAreaSqFt: 1500,
      tab: InventoryTab.OFFICE_LEASE,
    },
    pool
  );
  assert.equal(relistArchived.some((m) => m.reason === 'Same Project, Unit & Category'), false);

  const exactArchivedCode = detectDuplicatePropertyListing({ propertyCode: 'tlc-archived-01' }, pool);
  assert.equal(exactArchivedCode[0]?.reason, 'Exact Property Code');
  assert.equal(exactArchivedCode[0]?.severity, 'blocking');

  // HTTP endpoint check-duplicates & enforced POST duplicate prevention leak ZERO PII
  const srv = await startTestServer([BASE_PROPERTY]);
  try {
    // Unauthenticated rejected
    const unauth = await fetch(`${srv.base}/api/properties/check-duplicates`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ propertyCode: 'TLC-INTAKE-001' }),
    });
    assert.equal(unauth.status, 401);

    // Authenticated duplicate check returns sanitized match with zero owner/broker/unit PII
    const checkRes = await fetch(`${srv.base}/api/properties/check-duplicates`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer owner-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        propertyCode: 'TLC-NEW-CHECK',
        projectId: CANONICAL_PROJECT.id,
        projectName: CANONICAL_PROJECT.officialName,
        location: CANONICAL_PROJECT.locality,
        towerName: 'Tower 1',
        unitNumber: 'a402',
        floor: '4',
        carpetAreaSqFt: 1500,
        tab: InventoryTab.OFFICE_LEASE,
      }),
    });
    assert.equal(checkRes.status, 200);
    const checkJson = await checkRes.json();
    assert.equal(checkJson.hasBlocking, true);
    assert.equal(checkJson.matches[0].matchedPropertyCode, BASE_PROPERTY.propertyCode);
    const serialized = JSON.stringify(checkJson);
    assert.doesNotMatch(serialized, /CONFIDENTIAL_OWNER_SHARMA|9822098220|9890098900|Unit A-402/);

    // Enforced POST blocks duplicate unit with 409 and zero writes
    const dupPost = await fetch(`${srv.base}/api/properties`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer owner-token',
        'Content-Type': 'application/json',
        'X-TLC-Enforce-Duplicate-Check': '1',
      },
      body: JSON.stringify({
        portfolio: 'Commercial',
        tab: InventoryTab.OFFICE_LEASE,
        transactionType: 'Lease',
        propertyCode: 'TLC-DUP-UNIT-NEW',
        projectId: CANONICAL_PROJECT.id,
        projectName: CANONICAL_PROJECT.officialName,
        location: CANONICAL_PROJECT.locality,
        towerName: 'Tower 1',
        unitNumber: 'A402',
        carpetAreaSqFt: 1500,
        builtUpAreaSqFt: 2000,
        priceOrRent: 150000,
        rent: 150000,
        priceSale: null,
      }),
    });
    assert.equal(dupPost.status, 409);
    const dupBody = await dupPost.json();
    assert.equal(dupBody.code, 'DUPLICATE_UNIT_LISTING');
    assert.doesNotMatch(JSON.stringify(dupBody), /CONFIDENTIAL_OWNER_SHARMA|9822098220|Unit A-402/);
    assert.equal(srv.rows.size, 1);

    // Admin with explicit X-TLC-Confirm-Distinct-Unit: 1 header can override unit warning (still blocks exact code)
    const exactCodeBlocked = await fetch(`${srv.base}/api/properties`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer admin-token',
        'Content-Type': 'application/json',
        'X-TLC-Enforce-Duplicate-Check': '1',
        'X-TLC-Confirm-Distinct-Unit': '1',
      },
      body: JSON.stringify({
        ...BASE_PROPERTY,
        id: undefined,
        approvalStatus: 'Pending Review',
        verificationStatus: VerificationStatus.PENDING,
      }),
    });
    assert.equal(exactCodeBlocked.status, 409);
    assert.equal((await exactCodeBlocked.json()).code, 'DUPLICATE_PROPERTY_CODE');

    const adminOverride = await fetch(`${srv.base}/api/properties`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer admin-token',
        'Content-Type': 'application/json',
        'X-TLC-Enforce-Duplicate-Check': '1',
        'X-TLC-Confirm-Distinct-Unit': '1',
      },
      body: JSON.stringify({
        ...BASE_PROPERTY,
        id: undefined,
        propertyCode: 'TLC-DISTINCT-UNIT-ADMIN',
        approvalStatus: 'Pending Review',
        verificationStatus: VerificationStatus.PENDING,
      }),
    });
    assert.equal(adminOverride.status, 201);
    assert.equal(srv.rows.size, 2);

    // Non-admin forging X-TLC-Confirm-Distinct-Unit: 1 is still blocked with 409
    const ownerForgedOverride = await fetch(`${srv.base}/api/properties`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer owner-token',
        'Content-Type': 'application/json',
        'X-TLC-Enforce-Duplicate-Check': '1',
        'X-TLC-Confirm-Distinct-Unit': '1',
      },
      body: JSON.stringify({
        portfolio: 'Commercial',
        tab: InventoryTab.OFFICE_LEASE,
        transactionType: 'Lease',
        propertyCode: 'TLC-FORGED-OVERRIDE',
        projectId: CANONICAL_PROJECT.id,
        projectName: CANONICAL_PROJECT.officialName,
        location: CANONICAL_PROJECT.locality,
        towerName: 'Tower 1',
        unitNumber: 'Unit A-402',
        carpetAreaSqFt: 1500,
        builtUpAreaSqFt: 2000,
        priceOrRent: 150000,
        rent: 150000,
        priceSale: null,
      }),
    });
    assert.equal(ownerForgedOverride.status, 409);
    assert.equal((await ownerForgedOverride.json()).code, 'DUPLICATE_UNIT_LISTING');

    // Legitimate distinct unit in Tower 2 saves cleanly without override
    const distinctTowerRes = await fetch(`${srv.base}/api/properties`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer owner-token',
        'Content-Type': 'application/json',
        'X-TLC-Enforce-Duplicate-Check': '1',
      },
      body: JSON.stringify({
        portfolio: 'Commercial',
        tab: InventoryTab.OFFICE_LEASE,
        transactionType: 'Lease',
        propertyCode: 'TLC-TOWER2-UNIT-A402',
        projectId: CANONICAL_PROJECT.id,
        projectName: CANONICAL_PROJECT.officialName,
        location: CANONICAL_PROJECT.locality,
        towerName: 'Tower 2',
        unitNumber: 'Unit A-402',
        floor: '4th Floor',
        carpetAreaSqFt: 1500,
        builtUpAreaSqFt: 2000,
        priceOrRent: 155000,
        rent: 155000,
        priceSale: null,
      }),
    });
    assert.equal(distinctTowerRes.status, 201);
  } finally {
    await srv.close();
  }
});

test('Authenticated workflow acceptance: Create -> GST/Maintenance/Parking -> Project Inheritance -> Duplicate Check -> Save -> Reload -> Edit -> Clear -> Reload & Public On-Request Privacy', async () => {
  const archivedExisting: PropertyItem = {
    ...BASE_PROPERTY,
    id: 'prop-archived-existing',
    propertyCode: 'TLC-ARCHIVED-200',
    towerName: 'Tower 3',
    unitNumber: 'Unit 305',
    archiveStatus: ArchiveStatus.ARCHIVED,
  };
  const publicOnRequestExisting: PropertyItem = {
    ...BASE_PROPERTY,
    id: 'prop-on-request-public',
    propertyCode: 'TLC-PRIVATE-PRICE-01',
    towerName: 'Tower 2',
    unitNumber: 'Unit 808',
    priceMode: 'on-request',
    priceOrRent: 275000,
    rent: 275000,
    deposit: 1100000,
    depositText: '4 months',
    maintenanceText: '₹18/sq.ft. CAM',
    gstApplicable: true,
    gstIncluded: true,
    parking: '5 Covered Car Parks',
    approvalStatus: 'Approved',
    verificationStatus: VerificationStatus.VERIFIED,
    availabilityStatus: AvailabilityStatus.AVAILABLE,
    archiveStatus: ArchiveStatus.ACTIVE,
  };

  const srv = await startTestServer([archivedExisting, publicOnRequestExisting]);
  try {
    // 1. Public unauthenticated GET /api/properties/public must NOT leak price, gstIncluded, maintenanceText, or owner PII for on-request listings
    const publicListRes = await fetch(`${srv.base}/api/properties/public`);
    assert.equal(publicListRes.status, 200);
    const publicListJson = await publicListRes.json();
    const publicItems: Array<Record<string, unknown>> = publicListJson.items ?? publicListJson;
    const onRequestPublic = publicItems.find((p) => p.propertyCode === 'TLC-PRIVATE-PRICE-01');
    assert.ok(onRequestPublic, 'Approved on-request listing should be publicly discoverable');
    assert.equal(onRequestPublic.priceMode, 'on-request');
    assert.equal(onRequestPublic.gstIncluded, undefined);
    assert.equal(onRequestPublic.maintenanceText, undefined);
    assert.equal(onRequestPublic.priceOrRent, null);
    assert.equal(onRequestPublic.rent, null);
    assert.equal(onRequestPublic.deposit, null);
    assert.equal(onRequestPublic.depositText, undefined);
    assert.equal(onRequestPublic.parking, '5 Covered Car Parks');
    assert.doesNotMatch(
      JSON.stringify(onRequestPublic),
      /CONFIDENTIAL_OWNER_SHARMA|9822098220|9890098900|275000|1100000|18\/sq\.ft\./
    );

    // 2. Relisting the same unit as an archived listing passes duplicate check and saves cleanly
    const relistCheck = await fetch(`${srv.base}/api/properties/check-duplicates`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer admin-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        propertyCode: 'TLC-WORKFLOW-305',
        projectId: CANONICAL_PROJECT.id,
        projectName: CANONICAL_PROJECT.officialName,
        location: CANONICAL_PROJECT.locality,
        towerName: 'Tower 3',
        unitNumber: 'Unit 305',
        floor: '3rd Floor',
        carpetAreaSqFt: 1600,
        tab: InventoryTab.OFFICE_LEASE,
      }),
    });
    assert.equal(relistCheck.status, 200);
    assert.equal(relistCheck.headers.get('cache-control'), 'private, no-store');
    const relistCheckJson = await relistCheck.json();
    assert.equal(relistCheckJson.hasBlocking, false);

    // 3. Create Property with explicit unit commercial terms + GST included + Maintenance + Parking + Linked Project
    // Explicit possession ('Q3 2027') and powerBackupStatus ('Not available') must NOT be overwritten by project inheritance
    const createRes = await fetch(`${srv.base}/api/properties`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer admin-token',
        'Content-Type': 'application/json',
        'X-TLC-Enforce-Duplicate-Check': '1',
      },
      body: JSON.stringify({
        portfolio: 'Commercial',
        tab: InventoryTab.OFFICE_LEASE,
        transactionType: 'Lease',
        propertyCode: 'TLC-WORKFLOW-305',
        projectId: CANONICAL_PROJECT.id,
        projectName: CANONICAL_PROJECT.officialName,
        location: CANONICAL_PROJECT.locality,
        towerName: 'Tower 3',
        unitNumber: 'Unit 305',
        floor: '3rd Floor',
        propertyType: 'Office',
        carpetAreaSqFt: 1600,
        builtUpAreaSqFt: 2150,
        priceMode: 'public',
        priceOrRent: 190000,
        rent: 190000,
        priceSale: null,
        deposit: 760000,
        depositText: '4 months',
        gstApplicable: true,
        gstIncluded: true,
        maintenanceText: '₹11/sq.ft. CAM',
        parking: '3 Reserved Covered',
        possession: 'Q3 2027',
        powerBackupStatus: 'Not available',
        availabilityStatus: AvailabilityStatus.AVAILABLE,
        approvalStatus: 'Pending Review',
        verificationStatus: VerificationStatus.PENDING,
        ownerName: 'Workflow Owner',
        ownerPhone: '9811198111',
      }),
    });
    assert.equal(createRes.status, 201);
    const createdItem = (await createRes.json()).item as PropertyItem;

    // 4. Reload (authenticated GET /api/properties/mine & /api/admin/listing-editor/:id) and verify persisted commercial terms + non-overwriting project inheritance
    const reload1Res = await fetch(`${srv.base}/api/admin/listing-editor/${encodeURIComponent(createdItem.id)}`, {
      headers: { Authorization: 'Bearer admin-token' },
    });
    assert.equal(reload1Res.status, 200);
    const reloaded1 = (await reload1Res.json()).item as PropertyItem;
    assert.ok(reloaded1);
    assert.equal(reloaded1.gstApplicable, true);
    assert.equal(reloaded1.gstIncluded, true);
    assert.equal(reloaded1.maintenanceText, '₹11/sq.ft. CAM');
    assert.equal(reloaded1.parking, '3 Reserved Covered');
    assert.equal(reloaded1.towerName, 'Tower 3');
    // Inherited blank fields populated from project, explicit unit fields preserved
    assert.equal(reloaded1.developerName, CANONICAL_PROJECT.developerName);
    assert.equal(reloaded1.waterSupplyStatus, 'Available');
    assert.equal(reloaded1.possession, 'Q3 2027');
    assert.equal(reloaded1.powerBackupStatus, 'Not available');

    // 5. Edit -> Clear optional values (gstIncluded: null, maintenanceText: '', parking: '') -> Save
    const editClearRes = await fetch(`${srv.base}/api/properties/${encodeURIComponent(createdItem.id)}`, {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer admin-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        gstApplicable: true,
        gstIncluded: null,
        maintenanceText: '',
        parking: '',
      }),
    });
    assert.equal(editClearRes.status, 200);

    // 6. Reload again -> verify cleared values stay absent while core unit terms stay intact
    const reload2Res = await fetch(`${srv.base}/api/admin/listing-editor/${encodeURIComponent(createdItem.id)}`, {
      headers: { Authorization: 'Bearer admin-token' },
    });
    assert.equal(reload2Res.status, 200);
    const reloaded2 = (await reload2Res.json()).item as PropertyItem;
    assert.ok(reloaded2);
    assert.equal(reloaded2.gstApplicable, true);
    assert.equal(reloaded2.gstIncluded, undefined);
    assert.equal(reloaded2.maintenanceText, undefined);
    assert.equal(reloaded2.parking, undefined);
    assert.equal(reloaded2.priceOrRent, 190000);
    assert.equal(reloaded2.possession, 'Q3 2027');
    assert.equal(reloaded2.towerName, 'Tower 3');
  } finally {
    await srv.close();
  }
});

