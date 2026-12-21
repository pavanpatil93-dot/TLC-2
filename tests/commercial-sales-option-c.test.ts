import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { parseInventoryTabRows } from '../server/masterSheet.js';
import {
  isReverificationCandidate,
  isTestOrDummyListing,
  isVerifiedPublicAvailable,
  isVerifiedPublicAvailableForView,
  projectPublicProperty,
} from '../server/projections.js';
import { createTlcApiApp, type TlcServerDeps } from '../server/app.js';
import { matchCommercialInventory } from '../server/ai/leadAndMatcher.js';
import { countLinkedPropertiesForProject } from '../server/projectDirectoryV1.js';
import { planCommercialSalesJsonbBackfill } from '../server/commercialSalesBackfill.js';
import {
  filterCommercialSalesInventory,
  isCommercialLandOrPlot,
  isFlaggedUnverifiedPreLeased,
  isTestOrDummyProperty,
} from '../src/utils/commercialSales.js';
import { discoveryRows, isPublicDiscoveryRow, isPublicDiscoveryRowForView } from '../src/utils/publicPropertySearch.js';
import { doesPropertyLinkToProject, isExactCpProjectMatch } from '../src/utils/projectMedia.js';
import { matchPublicProjectProperties } from '../src/utils/projectDirectoryClassifier.js';
import {
  ArchiveStatus,
  AvailabilityStatus,
  FurnishingType,
  InventoryTab,
  VerificationStatus,
  type DirectoryProject,
  type PropertyItem,
} from '../src/types/tlc.js';

const CANONICAL_RESALE_META = {
  tab: InventoryTab.OFFICE_OUTRIGHT,
  portfolio: 'Commercial' as const,
  transactionType: 'Sale',
  propertyType: 'Office',
};

const FULL_RESALE_HEADERS = [
  'Unit ID',
  'Project / Building Name',
  'Location',
  'Asset Type',
  'Total Carpet Area (Sq Ft)',
  'Total Built-Up Area (Sq Ft)',
  'Current Monthly Rent (₹)',
  'Base / Agreement Value (₹)',
  'Inventory Status',
  'Verification Status',
  'Publication Approval',
  'Pre-Leased Status',
  'Project ID',
  'Land Area (Guntha)',
  'Sale Inventory Type', // BD
  'Construction Status', // BE
  'Sale Source Type', // BF
  'Transaction Type', // BG
  'RERA Registration No.', // BH
  'RERA Possession Date', // BI
  'Construction Milestone', // BJ
  'Payment Plan', // BK
  'Occupancy Status', // BL
  'Builder Stock', // BM
  'Last Verified Date', // BN
  'Tenant Name', // BO
  'Monthly Rent', // BP
  'Lock-In Period (Months)', // BQ
  'Escalation Rate (%)', // BR
  'Gross Yield (%)', // BS
  'Owner Name',
  'Owner Phone',
  'Unit Number',
  'Remarks',
];

function makeRow(overrides: Partial<Record<(typeof FULL_RESALE_HEADERS)[number], string>> = {}): string[] {
  const defaults: Record<string, string> = {
    'Unit ID': 'CS-SYNTH-001',
    'Project / Building Name': 'Solitaire Business Hub',
    'Location': 'Viman Nagar',
    'Asset Type': 'Office',
    'Total Carpet Area (Sq Ft)': '1000',
    'Total Built-Up Area (Sq Ft)': '1400',
    'Current Monthly Rent (₹)': '',
    'Base / Agreement Value (₹)': '21000000',
    'Inventory Status': 'Available',
    'Verification Status': 'Verified',
    'Publication Approval': 'Approved',
    'Pre-Leased Status': 'No',
    'Project ID': 'CP-0101',
    'Land Area (Guntha)': '',
    'Sale Inventory Type': 'Resale',
    'Construction Status': 'Completed / OC Received',
    'Sale Source Type': 'Direct Owner',
    'Transaction Type': 'Sale',
    'RERA Registration No.': '',
    'RERA Possession Date': '',
    'Construction Milestone': '',
    'Payment Plan': '',
    'Occupancy Status': 'Vacant',
    'Builder Stock': 'No',
    'Last Verified Date': '2026-12-19',
    'Tenant Name': '',
    'Monthly Rent': '',
    'Lock-In Period (Months)': '',
    'Escalation Rate (%)': '',
    'Gross Yield (%)': '',
    'Owner Name': 'CONFIDENTIAL_OWNER_NAME',
    'Owner Phone': '9890000001',
    'Unit Number': 'CONFIDENTIAL_UNIT_909',
    'Remarks': 'PRIVATE_INTERNAL_REMARK',
  };
  return FULL_RESALE_HEADERS.map((h) => overrides[h] ?? defaults[h] ?? '');
}

function makeBaseProperty(patch: Partial<PropertyItem> = {}): PropertyItem {
  return {
    id: 'prop-base-1',
    propertyCode: 'CS-9001',
    dateAdded: '2026-12-10',
    tab: InventoryTab.OFFICE_OUTRIGHT,
    portfolio: 'Commercial',
    transactionType: 'Sale',
    projectName: 'Solitaire Business Hub',
    projectId: 'prj-cp-0101',
    location: 'Viman Nagar',
    unitNumber: 'PRIVATE_UNIT_505',
    floor: '5',
    propertyType: 'Office',
    subType: 'Commercial Resale Inventory',
    sourceRef: 'Commercial Resale Inventory!R10',
    carpetAreaSqFt: 1000,
    builtUpAreaSqFt: 1400,
    saleableAreaSqFt: null,
    priceOrRent: 21000000,
    askingPriceUnit: 'INR',
    priceSale: 21000000,
    rent: null,
    deposit: null,
    roiPercent: null,
    possession: 'Completed / OC Received',
    furnishing: FurnishingType.WARM_SHELL,
    saleInventoryType: 'Resale',
    constructionStatus: 'Completed / OC Received',
    saleSourceType: 'Direct Owner',
    occupancyStatus: 'Vacant',
    isBuilderStock: false,
    availabilityStatus: AvailabilityStatus.AVAILABLE,
    verificationStatus: VerificationStatus.VERIFIED,
    approvalStatus: 'Approved',
    archiveStatus: ArchiveStatus.ACTIVE,
    lastVerifiedDate: '2026-12-19',
    verifiedBy: 'TLC Master Sheet',
    ownerName: 'PRIVATE_OWNER_DOE',
    ownerPhone: '9999999991',
    brokerName: 'PRIVATE_BROKER_SMITH',
    brokerPhone: '9999999992',
    tenantName: 'PRIVATE_TENANT_CORP',
    source: 'Direct',
    remarks: 'PRIVATE_REMARKS',
    images: [],
    lastUpdated: '2026-12-19',
    isFavorite: false,
    ...patch,
  };
}

function makeCommercialProject(patch: Partial<DirectoryProject> = {}): DirectoryProject {
  return {
    id: 'prj-cp-0101',
    officialName: 'Solitaire Business Hub',
    developerId: 'dev-1',
    developerName: 'Solitaire Group',
    division: 'Commercial',
    category: 'Commercial Offices',
    subcategory: 'Commercial Offices',
    zone: 'East Pune',
    locality: 'Viman Nagar',
    reraNumber: 'P52100001234',
    verificationStatus: 'Developer Verified',
    constructionStatus: 'Completed',
    expectedPossession: 'Ready to Move',
    areaRange: '1000 - 5000 Sq.Ft',
    priceRange: '₹1.5 Cr - ₹7.5 Cr',
    configurationsSummary: 'Commercial Offices',
    publicationState: 'PUBLISHED',
    ...patch,
  };
}

test('parses reconciled BD:BS columns without fabricating values or inferring Completed/OC from RERA Possession Date', () => {
  const resaleRow = makeRow({
    'Unit ID': 'CS-RESALE-1',
    'Sale Inventory Type': 'Resale',
    'Construction Status': '',
    'Sale Source Type': 'Direct Owner',
    'RERA Registration No.': 'P52100012345',
    'RERA Possession Date': 'Dec 2024',
    'Occupancy Status': '',
    'Builder Stock': '',
  });
  const developerRow = makeRow({
    'Unit ID': 'CS-DEV-1',
    'Sale Inventory Type': 'Developer Stock',
    'Construction Status': 'Under Construction',
    'Sale Source Type': 'Developer / Builder',
    'RERA Registration No.': 'P52100099999',
    'RERA Possession Date': 'Jun 2028',
    'Construction Milestone': 'Slab 12 Completed',
    'Payment Plan': '20:70:10 CLP',
    'Occupancy Status': 'Not Applicable',
    'Builder Stock': 'Yes',
  });
  const preLeasedRow = makeRow({
    'Unit ID': 'CS-PRE-1',
    'Pre-Leased Status': 'Yes',
    'Transaction Type': 'Pre-Leased Sale',
    'Sale Inventory Type': 'Resale',
    'Construction Status': 'Completed / OC Received',
    'Sale Source Type': 'Channel Partner / Broker',
    'Occupancy Status': 'Tenant Occupied',
    'Builder Stock': 'No',
    'Tenant Name': 'CONFIDENTIAL_BANK_TENANT',
    'Monthly Rent': '350000',
    'Lock-In Period (Months)': '36',
    'Escalation Rate (%)': '5% yearly',
    'Gross Yield (%)': '7.8',
  });

  const parsed = parseInventoryTabRows(
    'Commercial Resale Inventory',
    [FULL_RESALE_HEADERS, resaleRow, developerRow, preLeasedRow],
    CANONICAL_RESALE_META
  );

  assert.equal(parsed.items.length, 3);

  const [resale, dev, preLeased] = parsed.items;
  assert.equal(resale.saleInventoryType, 'Resale');
  assert.equal(resale.constructionStatus, 'To Confirm');
  assert.notEqual(resale.constructionStatus, 'Completed / OC Received');
  assert.equal(resale.occupancyStatus, 'To Confirm');
  assert.equal(resale.isBuilderStock, undefined);
  assert.equal(resale.reraPossessionDate, 'Dec 2024');
  assert.equal(resale.transactionType, 'Sale');

  assert.equal(dev.saleInventoryType, 'Developer Stock');
  assert.equal(dev.constructionStatus, 'Under Construction');
  assert.equal(dev.saleSourceType, 'Developer / Builder');
  assert.equal(dev.reraRegistrationNo, 'P52100099999');
  assert.equal(dev.reraPossessionDate, 'Jun 2028');
  assert.equal(dev.constructionMilestone, 'Slab 12 Completed');
  assert.equal(dev.paymentPlan, '20:70:10 CLP');
  assert.equal(dev.isBuilderStock, true);

  assert.equal(preLeased.transactionType, 'Pre-Leased Sale');
  assert.equal(preLeased.tab, InventoryTab.PRE_LEASED);
  assert.equal(preLeased.rent, 350000);
  assert.equal(preLeased.lockInMonths, 36);
  assert.equal(preLeased.escalationText, '5% yearly');
  assert.equal(preLeased.roiPercent, 7.8);
  assert.equal(preLeased.tenantName, 'CONFIDENTIAL_BANK_TENANT');
});

test('Inventory Status Available NEVER overrides Verification Status Availability to Confirm, and AW Publication Approval is authoritative', () => {
  const unconfirmedButAvailableAndApproved = makeRow({
    'Unit ID': 'CS-VERIFY-GATE-1',
    'Inventory Status': 'Available',
    'Verification Status': 'Availability to Confirm',
    'Publication Approval': 'Approved',
  });
  const verifiedButAwRejected = makeRow({
    'Unit ID': 'CS-VERIFY-GATE-2',
    'Inventory Status': 'Available',
    'Verification Status': 'Verified',
    'Publication Approval': 'Rejected',
  });
  const verifiedAndApprovedForPublication = makeRow({
    'Unit ID': 'CS-VERIFY-GATE-3',
    'Inventory Status': 'Available',
    'Verification Status': 'Verified',
    'Publication Approval': 'Approved for Publication',
  });

  const parsed = parseInventoryTabRows(
    'Commercial Resale Inventory',
    [
      FULL_RESALE_HEADERS,
      unconfirmedButAvailableAndApproved,
      verifiedButAwRejected,
      verifiedAndApprovedForPublication,
    ],
    CANONICAL_RESALE_META
  );

  assert.equal(parsed.items.length, 3);
  const [gate1, gate2, gate3] = parsed.items;

  assert.equal(gate1.availabilityStatus, AvailabilityStatus.AVAILABLE);
  assert.equal(gate1.verificationStatus, VerificationStatus.PENDING);
  assert.equal(gate1.approvalStatus, 'Approved');
  assert.equal(isVerifiedPublicAvailable(gate1), false);
  assert.equal(isPublicDiscoveryRow(gate1), false);

  assert.equal(gate2.verificationStatus, VerificationStatus.PENDING);
  assert.equal(gate2.approvalStatus, 'Rejected');
  assert.equal(isVerifiedPublicAvailable(gate2), false);

  assert.equal(gate3.verificationStatus, VerificationStatus.VERIFIED);
  assert.equal(gate3.approvalStatus, 'Approved');
  assert.equal(isVerifiedPublicAvailable(gate3), true);
  assert.equal(isPublicDiscoveryRow(projectPublicProperty(gate3)), true);
});

test('3 flagged unverified Pre-Leased rows are forced into Super Admin review and blocked across every public surface & AI matcher', async () => {
  const flaggedCodes = ['WA-ABP-I2636-01', 'WA-ABP-I3298-01', 'WA-CPP-163A-S'];
  const sheetRows = flaggedCodes.map((code) =>
    makeRow({
      'Unit ID': code,
      'Project / Building Name': 'Gera Imperium Rise',
      'Location': 'Viman Nagar',
      'Verification Status': 'Verified', // Even if AH/AW appear permissive, explicit guard blocks!
      'Publication Approval': 'Approved',
      'Pre-Leased Status': 'Yes',
      'Transaction Type': 'Pre-Leased Sale',
      'Current Monthly Rent (₹)': '125000',
      'Monthly Rent': '125000',
      'Gross Yield (%)': '7.4',
    })
  );
  const verifiedPreLeased = makeRow({
    'Unit ID': 'CS-PRE-VERIFIED',
    'Project / Building Name': 'Solitaire Business Hub',
    'Location': 'Viman Nagar',
    'Verification Status': 'Verified',
    'Publication Approval': 'Approved',
    'Pre-Leased Status': 'Yes',
    'Transaction Type': 'Pre-Leased Sale',
    'Monthly Rent': '280000',
    'Gross Yield (%)': '8.2',
  });

  const parsed = parseInventoryTabRows(
    'Commercial Resale Inventory',
    [FULL_RESALE_HEADERS, ...sheetRows, verifiedPreLeased],
    CANONICAL_RESALE_META
  );

  assert.equal(parsed.items.length, 4);
  const flaggedItems = parsed.items.filter((p) => flaggedCodes.includes(p.propertyCode));
  assert.equal(flaggedItems.length, 3);

  for (const item of flaggedItems) {
    assert.equal(item.requiresSuperAdminReview, true);
    assert.equal(item.verificationStatus, VerificationStatus.PENDING);
    assert.equal(item.approvalStatus, 'Pending Review');
    assert.equal(isFlaggedUnverifiedPreLeased(item), true);
    assert.equal(isReverificationCandidate(item), true);
    assert.equal(isVerifiedPublicAvailable(item), false);
    assert.equal(isPublicDiscoveryRow(item), false);
  }

  const preLeasedFiltered = filterCommercialSalesInventory(parsed.items, {
    filter: 'Pre-Leased Investments',
    publicOnly: true,
  });
  assert.deepEqual(
    preLeasedFiltered.map((p) => p.propertyCode),
    ['CS-PRE-VERIFIED']
  );

  const aiMatched = await matchCommercialInventory({
    leadBrief: {
      detectedLanguage: 'en',
      clientNameHint: null,
      clientTypeHint: null,
      assetClass: 'Pre-Leased',
      propertyType: 'Office',
      transaction: 'Pre-Leased',
      locations: ['Viman Nagar'],
      preferredProjects: [],
      minAreaSqFt: null,
      maxAreaSqFt: null,
      targetAreaSqFt: 1200,
      budgetMaxInr: 30000000,
      budgetDisplay: '₹3 Cr',
      furnishingPreference: null,
      urgency: 'Immediate',
      timelineText: null,
      workstationsNeeded: null,
      requirementSummary: 'Pre-leased office in Viman Nagar',
    },
    inventory: parsed.items,
  });
  const matchedCodes = aiMatched.matches.map((c) => c.propertyCode);
  assert.deepEqual(matchedCodes, ['CS-PRE-VERIFIED']);
  for (const code of flaggedCodes) {
    assert.equal(matchedCodes.includes(code), false);
  }
});

test('Commercial Land / Plot rows are excluded from standard views by default and visible only when includeLandOrPlot is true', async () => {
  const landCodes = ['WA-CPP-248A', 'WA-CPP-237A'];
  const landRows = landCodes.map((code) =>
    makeRow({
      'Unit ID': code,
      'Project / Building Name': `Plot ${code}`,
      'Location': 'Kharadi',
      'Asset Type': 'Commercial Land / Plot',
      'Total Carpet Area (Sq Ft)': '',
      'Total Built-Up Area (Sq Ft)': '',
      'Land Area (Guntha)': '10.5',
      'Verification Status': 'Verified',
      'Publication Approval': 'Approved',
      'Occupancy Status': 'Not Applicable',
    })
  );
  const officeRow = makeRow({
    'Unit ID': 'CS-OFFICE-STD',
    'Location': 'Kharadi',
    'Asset Type': 'Office',
  });

  const parsed = parseInventoryTabRows(
    'Commercial Resale Inventory',
    [FULL_RESALE_HEADERS, ...landRows, officeRow],
    CANONICAL_RESALE_META
  );
  assert.equal(parsed.items.length, 3);

  const [land1, land2, office] = parsed.items;
  assert.equal(isCommercialLandOrPlot(land1), true);
  assert.equal(isCommercialLandOrPlot(land2), true);
  assert.equal(land1.landAreaGuntha, 10.5);

  // Default public guards exclude Land/Plot
  assert.equal(isVerifiedPublicAvailable(land1), false);
  assert.equal(isPublicDiscoveryRow(projectPublicProperty(land1)), false);
  assert.equal(isVerifiedPublicAvailable(office), true);

  // Opt-in view includes verified+approved Land/Plot
  assert.equal(isVerifiedPublicAvailableForView(land1, { includeLandOrPlot: true }), true);
  assert.equal(isPublicDiscoveryRowForView(projectPublicProperty(land1), { includeLandOrPlot: true }), true);

  assert.deepEqual(
    filterCommercialSalesInventory(parsed.items).map((p) => p.propertyCode),
    ['CS-OFFICE-STD']
  );
  assert.deepEqual(
    filterCommercialSalesInventory(parsed.items, { includeLandOrPlot: true }).map((p) => p.propertyCode),
    ['WA-CPP-248A', 'WA-CPP-237A', 'CS-OFFICE-STD']
  );

  // API /api/properties/public honors default exclusion + ?includeLandOrPlot=true + ?saleFilter=...
  const deps = {
    config: { isProduction: false, resolvedAllowedOrigins: [] },
    authService: { verifyAccessToken: async () => null },
    db: { listProperties: async () => parsed.items },
    masterSheet: { confirmedInventoryCodes: async () => new Set(parsed.items.map((p) => p.propertyCode)) },
  } as unknown as TlcServerDeps;

  // Keep this route test deterministic when the Render build environment enables
  // database-authoritative publication. This fixture intentionally exercises the
  // legacy Master Sheet confirmation path.
  const previousDatabaseAuthority = process.env.TLC_DATABASE_PROPERTY_AUTHORITY;
  delete process.env.TLC_DATABASE_PROPERTY_AUTHORITY;
  const server = createTlcApiApp(deps).listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const addr = server.address();
    assert.ok(addr && typeof addr !== 'string');

    const defaultRes = await fetch(`http://127.0.0.1:${addr.port}/api/properties/public`);
    assert.equal(defaultRes.status, 200);
    const defaultBody = await defaultRes.json();
    assert.deepEqual(
      defaultBody.items.map((i: PropertyItem) => i.propertyCode),
      ['CS-OFFICE-STD']
    );

    const optInRes = await fetch(`http://127.0.0.1:${addr.port}/api/properties/public?includeLandOrPlot=true`);
    assert.equal(optInRes.status, 200);
    const optInBody = await optInRes.json();
    assert.deepEqual(
      optInBody.items.map((i: PropertyItem) => i.propertyCode),
      ['WA-CPP-248A', 'WA-CPP-237A', 'CS-OFFICE-STD']
    );
  } finally {
    await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
    if (previousDatabaseAuthority === undefined) delete process.env.TLC_DATABASE_PROPERTY_AUTHORITY;
    else process.env.TLC_DATABASE_PROPERTY_AUTHORITY = previousDatabaseAuthority;
  }
});

test('TEST-CR-001 and TEST-CR-002 are excluded everywhere (sheet live output, public, staff views, projects, AI matcher)', async () => {
  const test1 = makeRow({
    'Unit ID': 'TEST-CR-001',
    'Project / Building Name': 'TEST SAMPLE TOWER',
    'Base / Agreement Value (₹)': '1000000',
  });
  const test2 = makeRow({
    'Unit ID': 'TEST-CR-002',
    'Project / Building Name': 'Solitaire Business Hub',
    'Remarks': 'Dummy test listing safe to delete',
  });
  const real = makeRow({
    'Unit ID': 'CS-REAL-001',
    'Project / Building Name': 'Solitaire Business Hub',
  });

  const parsed = parseInventoryTabRows(
    'Commercial Resale Inventory',
    [FULL_RESALE_HEADERS, test1, test2, real],
    CANONICAL_RESALE_META
  );
  assert.deepEqual(
    parsed.items.map((i) => i.propertyCode),
    ['CS-REAL-001']
  );
  assert.equal(parsed.closedRecords.length, 2);

  // Even if synthetic test records exist in DB payload, every downstream filter drops them
  const syntheticTest1 = makeBaseProperty({
    id: 'db-test-1',
    propertyCode: 'TEST-CR-001',
    projectName: 'TEST SAMPLE TOWER',
  });
  const syntheticTest2 = makeBaseProperty({
    id: 'db-test-2',
    propertyCode: 'TEST-CR-002',
    remarks: 'DUMMY TEST LISTING',
  });
  const validProp = makeBaseProperty({ id: 'db-real-1', propertyCode: 'CS-REAL-001' });
  const allProps = [syntheticTest1, syntheticTest2, validProp];
  const project = makeCommercialProject();

  assert.equal(isTestOrDummyProperty(syntheticTest1), true);
  assert.equal(isTestOrDummyListing(syntheticTest2), true);
  assert.equal(isVerifiedPublicAvailable(syntheticTest1), false);
  assert.equal(isVerifiedPublicAvailable(syntheticTest2), false);
  assert.equal(isPublicDiscoveryRow(syntheticTest1), false);
  assert.deepEqual(discoveryRows(allProps, true).map((p) => p.propertyCode), ['CS-REAL-001']);
  assert.deepEqual(filterCommercialSalesInventory(allProps).map((p) => p.propertyCode), ['CS-REAL-001']);
  assert.deepEqual(
    matchPublicProjectProperties(project, allProps, [project], { staffViewer: true }).map((p) => p.propertyCode),
    ['CS-REAL-001']
  );
  assert.equal(countLinkedPropertiesForProject(project, allProps, [project]).length, 1);

  const matched = await matchCommercialInventory({
    leadBrief: {
      detectedLanguage: 'en',
      clientNameHint: null,
      clientTypeHint: null,
      assetClass: 'Office',
      propertyType: 'Office',
      transaction: 'Sale',
      locations: ['Viman Nagar'],
      preferredProjects: [],
      minAreaSqFt: null,
      maxAreaSqFt: null,
      targetAreaSqFt: 1000,
      budgetMaxInr: 25000000,
      budgetDisplay: '₹2.5 Cr',
      furnishingPreference: null,
      urgency: 'Immediate',
      timelineText: null,
      workstationsNeeded: null,
      requirementSummary: 'Buy office 1000 sqft in Viman Nagar',
    },
    inventory: allProps,
  });
  assert.deepEqual(
    matched.matches.map((c) => c.propertyCode),
    ['CS-REAL-001']
  );
});

test('dynamic filters support Resale, Developer Sales, Under Construction, Ready Properties, Direct Owner, Direct Developer with zero duplicates', () => {
  const resaleReadyDirectOwner = makeBaseProperty({
    id: 'p1',
    propertyCode: 'CS-1',
    saleInventoryType: 'Resale',
    constructionStatus: 'Completed / OC Received',
    saleSourceType: 'Direct Owner',
    isBuilderStock: false,
  });
  const devStockUc = makeBaseProperty({
    id: 'p2',
    propertyCode: 'CS-2',
    saleInventoryType: 'Developer Stock',
    constructionStatus: 'Under Construction',
    saleSourceType: 'Developer / Builder',
    isBuilderStock: true,
  });
  const legacyBuilderStockFlag = makeBaseProperty({
    id: 'p3',
    propertyCode: 'CS-3',
    saleInventoryType: 'To Confirm',
    constructionStatus: 'New Launch',
    saleSourceType: 'Developer / Builder',
    isBuilderStock: true,
  });
  const preLeasedReady = makeBaseProperty({
    id: 'p4',
    propertyCode: 'CS-4',
    tab: InventoryTab.PRE_LEASED,
    transactionType: 'Pre-Leased Sale',
    saleInventoryType: 'Resale',
    constructionStatus: 'Ready for Possession',
    saleSourceType: 'Channel Partner / Broker',
    isBuilderStock: false,
  });
  const duplicateCopy = makeBaseProperty({ ...devStockUc }); // Duplicate ID & code

  const dataset = [
    resaleReadyDirectOwner,
    devStockUc,
    legacyBuilderStockFlag,
    preLeasedReady,
    duplicateCopy,
  ];

  assert.deepEqual(
    filterCommercialSalesInventory(dataset, { filter: 'Resale' }).map((p) => p.propertyCode),
    ['CS-1', 'CS-4']
  );
  assert.deepEqual(
    filterCommercialSalesInventory(dataset, { filter: 'Developer Sales' }).map((p) => p.propertyCode),
    ['CS-2', 'CS-3']
  );
  assert.deepEqual(
    filterCommercialSalesInventory(dataset, { filter: 'Under Construction' }).map((p) => p.propertyCode),
    ['CS-2', 'CS-3']
  );
  assert.deepEqual(
    filterCommercialSalesInventory(dataset, { filter: 'Ready Properties' }).map((p) => p.propertyCode),
    ['CS-1', 'CS-4']
  );
  assert.deepEqual(
    filterCommercialSalesInventory(dataset, { filter: 'Pre-Leased Investments' }).map((p) => p.propertyCode),
    ['CS-4']
  );
  assert.deepEqual(
    filterCommercialSalesInventory(dataset, { filter: 'Direct Owner' }).map((p) => p.propertyCode),
    ['CS-1']
  );
  assert.deepEqual(
    filterCommercialSalesInventory(dataset, { filter: 'Direct Developer' }).map((p) => p.propertyCode),
    ['CS-2', 'CS-3']
  );
});

test('privacy allowlist exposes safe BD:BS metadata while strictly redacting owner, broker, tenant, unit and confidential fields', () => {
  const prop = makeBaseProperty({
    propertyCode: 'CS-PRIVACY-1',
    saleInventoryType: 'Developer Stock',
    constructionStatus: 'Under Construction',
    saleSourceType: 'Developer / Builder',
    occupancyStatus: 'Tenant Occupied',
    reraRegistrationNo: 'P52100077777',
    reraPossessionDate: 'Mar 2028',
    constructionMilestone: 'Finishing',
    paymentPlan: 'CLP',
    tenantName: 'SECRET_TENANT_ACME',
    ownerName: 'SECRET_OWNER_PATIL',
    ownerPhone: '9822000000',
    brokerName: 'SECRET_BROKER_KULKARNI',
    brokerPhone: '9822111111',
    unitNumber: 'SECRET_UNIT_1404',
    remarks: 'SECRET_NEGOTIATION_NOTES',
    requiresSuperAdminReview: false,
  });

  const projected = projectPublicProperty(prop);
  const serialized = JSON.stringify(projected);

  assert.equal(projected.saleInventoryType, 'Developer Stock');
  assert.equal(projected.constructionStatus, 'Under Construction');
  assert.equal(projected.saleSourceType, 'Developer / Builder');
  assert.equal(projected.occupancyStatus, 'Tenant Occupied');
  assert.equal(projected.reraRegistrationNo, 'P52100077777');
  assert.equal(projected.reraPossessionDate, 'Mar 2028');
  assert.equal(projected.constructionMilestone, 'Finishing');
  assert.equal(projected.paymentPlan, 'CLP');

  assert.doesNotMatch(
    serialized,
    /SECRET_TENANT_ACME|SECRET_OWNER_PATIL|9822000000|SECRET_BROKER_KULKARNI|9822111111|SECRET_UNIT_1404|SECRET_NEGOTIATION_NOTES/
  );
});

test('backward compatibility: existing Lease, Sale, Pre-Leased and Residential records without BD:BS continue working cleanly', () => {
  const legacyLease = makeBaseProperty({
    id: 'leg-lease',
    propertyCode: 'CL-LEG-1',
    tab: InventoryTab.OFFICE_LEASE,
    transactionType: 'Lease',
    priceSale: null,
    rent: 90000,
    priceOrRent: 90000,
    saleInventoryType: undefined,
    constructionStatus: undefined,
    saleSourceType: undefined,
    occupancyStatus: undefined,
  });
  const legacyPreLeased = makeBaseProperty({
    id: 'leg-pre',
    propertyCode: 'CP-LEG-2',
    tab: InventoryTab.PRE_LEASED,
    transactionType: 'Pre-Leased',
    saleInventoryType: undefined,
    constructionStatus: undefined,
    saleSourceType: undefined,
    occupancyStatus: undefined,
  });
  const residentialRow = makeBaseProperty({
    id: 'res-1',
    propertyCode: 'RL-1',
    portfolio: 'Residential',
    tab: InventoryTab.RESIDENTIAL_RESALE,
    transactionType: 'Sale',
  });

  assert.equal(isVerifiedPublicAvailable(legacyLease), true);
  assert.equal(isVerifiedPublicAvailable(legacyPreLeased), true);
  assert.equal(isVerifiedPublicAvailable(residentialRow), false);
  assert.deepEqual(
    filterCommercialSalesInventory([legacyLease, legacyPreLeased, residentialRow], {
      filter: 'Pre-Leased Investments',
    }).map((p) => p.propertyCode),
    ['CP-LEG-2']
  );
});

test('exact CP-XXXX <-> prj-cp-XXXX matching requires canonical ID, project name, location, and Commercial division', () => {
  const project = makeCommercialProject();
  const exactProp = makeBaseProperty({
    projectId: 'CP-0101',
    projectName: 'Solitaire Business Hub',
    location: 'Vimannagar',
    portfolio: 'Commercial',
  });
  const wrongName = makeBaseProperty({
    projectId: 'CP-0101',
    projectName: 'Completely Different Building',
    location: 'Viman Nagar',
  });
  const wrongLocation = makeBaseProperty({
    projectId: 'CP-0101',
    projectName: 'Solitaire Business Hub',
    location: 'Baner',
  });
  const wrongId = makeBaseProperty({
    projectId: 'CP-0999',
    projectName: 'Solitaire Business Hub',
    location: 'Viman Nagar',
  });
  const residentialProject = makeCommercialProject({ division: 'Residential' });

  assert.equal(isExactCpProjectMatch(exactProp, project), true);
  assert.equal(doesPropertyLinkToProject(exactProp, project, [project]), true);
  assert.equal(isExactCpProjectMatch(wrongName, project), false);
  assert.equal(isExactCpProjectMatch(wrongLocation, project), false);
  assert.equal(isExactCpProjectMatch(wrongId, project), false);
  assert.equal(isExactCpProjectMatch(exactProp, residentialProject), false);
});

test('dry-run Supabase JSONB backfill preserves IDs/sourceRefs/projectIds, avoids deletions, and reconciles before/after counts', () => {
  const project = makeCommercialProject();
  const existingDb = [
    {
      id: 'uuid-db-1',
      propertyCode: 'CS-BF-1',
      payload: makeBaseProperty({
        id: 'uuid-db-1',
        propertyCode: 'CS-BF-1',
        projectId: 'prj-cp-0101',
        sourceRef: 'Commercial Resale Inventory!R20',
        saleInventoryType: undefined,
        constructionStatus: undefined,
        saleSourceType: undefined,
        occupancyStatus: undefined,
      }),
    },
    {
      id: 'uuid-db-2',
      propertyCode: 'CS-BF-2',
      payload: makeBaseProperty({
        id: 'uuid-db-2',
        propertyCode: 'CS-BF-2',
        projectId: undefined,
        sourceRef: 'Commercial Resale Inventory!R21',
        saleInventoryType: undefined,
        constructionStatus: undefined,
        saleSourceType: undefined,
        occupancyStatus: undefined,
      }),
    },
  ];

  const sheetItems = [
    makeBaseProperty({
      id: 'ms-cs-bf-1',
      propertyCode: 'CS-BF-1',
      projectId: 'CP-0999', // Existing projectId on DB record MUST be preserved!
      sourceRef: 'Commercial Resale Inventory!R99', // Existing sourceRef MUST be preserved!
      saleInventoryType: 'Developer Stock',
      constructionStatus: 'Under Construction',
      saleSourceType: 'Developer / Builder',
      occupancyStatus: 'Not Applicable',
      isBuilderStock: true,
      reraRegistrationNo: 'P52100088888',
    }),
    makeBaseProperty({
      id: 'ms-cs-bf-2',
      propertyCode: 'CS-BF-2',
      projectId: 'CP-0101', // Missing on DB record + passes exact CP match -> linked cleanly!
      saleInventoryType: 'Resale',
      constructionStatus: 'Completed / OC Received',
      saleSourceType: 'Direct Owner',
      occupancyStatus: 'Vacant',
      isBuilderStock: false,
    }),
  ];

  const report = planCommercialSalesJsonbBackfill(existingDb, sheetItems, {
    mode: 'in-memory',
    projects: [project],
    excludedTestCodes: ['TEST-CR-001', 'TEST-CR-002'],
  });

  assert.equal(report.dryRunOnly, true);
  assert.equal(report.deletionsCount, 0);
  assert.equal(report.schemaChangesCount, 0);
  assert.equal(report.matchedCount, 2);
  assert.equal(report.updatedCount, 2);
  assert.equal(report.preservedIdsCount, 2);
  assert.equal(report.preservedSourceRefsCount, 2);
  assert.equal(report.preservedProjectIdsCount, 1);
  assert.equal(report.exactCpProjectLinkedCount, 1);
  assert.equal(report.beforeCounts.bySaleInventoryType['Unspecified'], 2);
  assert.equal(report.afterCounts.bySaleInventoryType['Developer Stock'], 1);
  assert.equal(report.afterCounts.bySaleInventoryType['Resale'], 1);

  const patch1 = report.patches.find((p) => p.id === 'uuid-db-1');
  const patch2 = report.patches.find((p) => p.id === 'uuid-db-2');
  assert.ok(patch1 && patch2);
  assert.equal(patch1.projectId, 'prj-cp-0101');
  assert.equal(patch1.jsonbMergePatch.projectId, undefined);
  assert.equal(patch1.sourceRef, 'Commercial Resale Inventory!R20');
  assert.equal(patch2.jsonbMergePatch.projectId, 'prj-cp-0101');
});
