import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  ArchiveStatus,
  AvailabilityStatus,
  FurnishingType,
  InventoryTab,
  VerificationStatus,
  type DirectoryProject,
  type PropertyItem,
} from '../src/types/tlc.js';
import { buildPublicDirectoryEntries } from '../src/utils/projectDirectoryClassifier.js';
import {
  SERVICE_DESK_CODE,
  SERVICE_TRACKS,
  resolveDeskEnquiryTarget,
} from '../src/utils/deskEnquiryTargets.js';

const read = (rel: string) => readFileSync(new URL('../' + rel, import.meta.url), 'utf8');

function makeProject(overrides: Partial<DirectoryProject> = {}): DirectoryProject {
  return {
    id: 'prj-cp-0197',
    officialName: 'Gera Imperium Alpha',
    developerId: 'dev-pune-real-estate-developer',
    developerName: 'Pune Real Estate Developer',
    division: 'Commercial',
    category: 'Commercial',
    subcategory: 'Office Space',
    zone: 'East Pune',
    locality: 'Kharadi',
    reraNumber: 'On Request',
    verificationStatus: 'Portal Listed',
    constructionStatus: 'Ready to Move',
    expectedPossession: 'Ready / Active',
    areaRange: '0-0 sq.ft',
    priceRange: 'Price on Request',
    configurationsSummary: 'Commercial · Office Space',
    publicationState: 'Published',
    ...overrides,
  };
}

function makeVerifiedUnit(overrides: Partial<PropertyItem> = {}): PropertyItem {
  return {
    id: 'ms-cli-0001',
    propertyCode: 'CLI-0001',
    dateAdded: '2026-12-10',
    tab: InventoryTab.OFFICE_LEASE,
    portfolio: 'Commercial',
    transactionType: 'Lease',
    projectName: 'Gera Imperium Alpha',
    location: 'Kharadi',
    unitNumber: '',
    floor: '5th Floor',
    propertyType: 'Office Space',
    subType: 'Furnished',
    carpetAreaSqFt: 1800,
    builtUpAreaSqFt: 2400,
    priceMode: 'public',
    priceOrRent: 192000,
    priceSale: null,
    rent: 192000,
    deposit: 1152000,
    roiPercent: null,
    possession: 'Immediate',
    furnishing: FurnishingType.FURNISHED,
    availabilityStatus: AvailabilityStatus.AVAILABLE,
    verificationStatus: VerificationStatus.VERIFIED,
    archiveStatus: ArchiveStatus.ACTIVE,
    approvalStatus: 'Approved',
    lastVerifiedDate: '2026-12-20',
    verifiedBy: 'TLC Staff',
    ownerName: 'TLC Protected Owner',
    ownerPhone: '',
    source: 'TLC Verified Inventory',
    remarks: '',
    images: [],
    lastUpdated: '2026-12-20',
    ...overrides,
  };
}

test('TLC-DEV02-P007: Portal Listed project with verified live units stays eligible while suppressing zero-unit generic records and placeholder text', () => {
  const gia = makeProject();
  const zeroUnitGeneric = makeProject({
    id: 'prj-zero-generic',
    officialName: 'Unnamed Tower Alpha',
    locality: 'Baner',
  });
  const junkWithUnit = makeProject({
    id: 'prj-junk-copy',
    officialName: 'Prime office space for rent in Kharadi call now!!',
  });

  const result = buildPublicDirectoryEntries(
    [gia, zeroUnitGeneric, junkWithUnit],
    [makeVerifiedUnit()],
    [],
    false
  );

  assert.deepEqual(
    result.availableProjects.map((entry) => entry.project.id),
    ['prj-cp-0197']
  );
  assert.equal(result.availableProjects[0].safeDeveloperName, null);
  assert.equal(result.availableProjects[0].safeReraNumber, null);
  assert.equal(result.availableProjects[0].telemetry.totalUnits, 1);

  assert.deepEqual(
    result.allCommercialBuildings.map((entry) => entry.project.id),
    ['prj-cp-0197']
  );
});

test('TLC-DEV02-P007: DashboardScreen featuredProjects derives from buildPublicDirectoryEntries without requiring Developer Verified only', () => {
  const dashboard = read('src/screens/DashboardScreen.tsx');
  assert.match(dashboard, /buildPublicDirectoryEntries\(projects,\s*browsableProps,\s*centralMediaLibrary,\s*false\)/);
  assert.doesNotMatch(dashboard, /p\.verificationStatus === 'Developer Verified'/);
});

test('TLC-DEV02-P007: Q032 Commercial Services includes Construction, Tax/RERA/Valuation, and Media/3D Walkthroughs in allowlist', () => {
  const expectedIds = ['track-construction', 'track-tax', 'track-media'];
  for (const id of expectedIds) {
    assert.ok(SERVICE_TRACKS.some((track) => track.id === id), `Missing track ${id}`);
    const resolved = resolveDeskEnquiryTarget(id, SERVICE_DESK_CODE, 'Pune');
    assert.ok(resolved);
    assert.equal(resolved.propertyId, id);
    assert.equal(resolved.propertyCode, SERVICE_DESK_CODE);
  }
});

test('TLC-DEV02-P007: StickyEnquiryBookingRail uses Share on WhatsApp label and mobile tests align', () => {
  const rail = read('src/components/StickyEnquiryBookingRail.tsx');
  assert.match(rail, />Share on WhatsApp</);
  assert.doesNotMatch(rail, />Share Pitch</);

  const projectBrowserTest = read('tests/mobile-project-directory-browser.test.py');
  assert.match(projectBrowserTest, /Schedule Site Visit',\s*exact=True\)\.first\.click\(\)/);

  const waBrowserTest = read('tests/mobile-whatsapp-share-browser.test.py');
  assert.match(waBrowserTest, /Continue with email/);
  assert.match(waBrowserTest, /Enter your password/);
});
