import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  ArchiveStatus,
  AvailabilityStatus,
  InventoryTab,
  VerificationStatus,
  type PropertyItem,
} from '../src/types/tlc';
import {
  COMPARISON_LIMIT,
  comparisonSelection,
  comparisonShareMessage,
} from '../src/utils/propertyComparison';

const read = (rel: string) => readFileSync(new URL('../' + rel, import.meta.url), 'utf8');

function makePublicListing(overrides: Partial<PropertyItem>): PropertyItem {
  return {
    id: 'prop-1',
    propertyCode: 'COM-101',
    portfolio: 'Commercial',
    tab: InventoryTab.OFFICE_LEASE,
    transactionType: 'Lease',
    propertyType: 'Office',
    projectName: 'EON Free Zone',
    location: 'Kharadi',
    carpetAreaSqFt: 2500,
    builtUpAreaSqFt: 3500,
    priceOrRent: 280000,
    rent: 280000,
    priceMode: 'public',
    archiveStatus: ArchiveStatus.ACTIVE,
    availabilityStatus: AvailabilityStatus.AVAILABLE,
    verificationStatus: VerificationStatus.VERIFIED,
    approvalStatus: 'Approved',
    source: 'TLC Verified Inventory',
    ownerName: 'TLC Protected Owner',
    ownerPhone: '',
    unitNumber: '',
    remarks: '',
    images: [],
    lastUpdated: '2026-12-24',
    ...overrides,
  };
}

test('TLC-DEV02-P010: Property comparison enforces Blueprint V1.0 limit of 3 properties', () => {
  assert.equal(COMPARISON_LIMIT, 3);
  const rows = [
    makePublicListing({ id: 'p1', propertyCode: 'COM-101' }),
    makePublicListing({ id: 'p2', propertyCode: 'COM-102' }),
    makePublicListing({ id: 'p3', propertyCode: 'COM-103' }),
    makePublicListing({ id: 'p4', propertyCode: 'COM-104' }),
  ];
  const selected = comparisonSelection(rows, ['p1', 'p2', 'p3', 'p4']);
  assert.equal(selected.length, 3);
  assert.deepEqual(
    selected.map((p) => p.id),
    ['p1', 'p2', 'p3']
  );
  assert.equal(comparisonShareMessage(rows), null);
  assert.ok(comparisonShareMessage(rows.slice(0, 3))?.includes('COM-103'));

  const store = read('src/store/useTlcStore.ts');
  const compareScreen = read('src/screens/CompareScreen.tsx');
  const explore = read('src/screens/ExploreScreen.tsx');
  assert.match(store, /s\.compareIds\.length >= COMPARISON_LIMIT/);
  assert.match(compareScreen, /Comparing \{items\.length\} of \{COMPARISON_LIMIT\} Properties/);
  assert.match(explore, /Compare \(\{compareIds\.length\}\/\{COMPARISON_LIMIT\}\)/);
});

test('TLC-DEV02-P010: ExploreScreen supports 12-category commercial pills, Q025 frontage/ceiling/power/parking filters, and min-h-11 touch targets', () => {
  const explore = read('src/screens/ExploreScreen.tsx');
  for (const label of ['Industrial', 'Hospitality', 'Food & Beverage', 'Healthcare', 'Education']) {
    assert.ok(explore.includes(label), `Missing commercial category pill: ${label}`);
  }
  assert.match(explore, /Retail frontage/);
  assert.match(explore, /Minimum ceiling height/);
  assert.match(explore, /Minimum power load/);
  assert.match(explore, /Only listings with recorded parking/);
  assert.match(explore, /Remove minimum frontage filter/);
  assert.match(explore, /Remove minimum ceiling height filter/);
  assert.match(explore, /Remove minimum power load filter/);
  assert.match(explore, /Remove parking available filter/);
  assert.match(explore, /inline-flex min-h-11 items-center gap-1\.5 px-3 rounded-md bg-\[#25D366\]/);
  assert.match(explore, /min-h-11 min-w-11 inline-flex items-center justify-center/);
});

test('TLC-DEV02-P010: PropertyDetailPage includes branded print masthead, print:hidden interactive blocks, and privacy-safe micro-market card', () => {
  const propPage = read('src/screens/PropertyDetailPage.tsx');
  assert.match(propPage, /hidden print:flex items-center justify-between border-b-2 border-\[#E96932\]/);
  assert.match(propPage, /aria-label="Location and micro-market context"/);
  assert.match(propPage, /Open Approximate Zone/);
  assert.match(propPage, /Approximate ~500m micro-market zone only/);
  assert.match(propPage, /id="tlc-property-enquiry"[^>]*print:hidden/);
  assert.match(propPage, /Similar properties in \$?\{property\.location\}/);
});

test('TLC-DEV02-P010: GeographicDiscovery highlights active micro-market filter and DashboardScreen empty-state actions meet min-h-11', () => {
  const geo = read('src/components/GeographicDiscovery.tsx');
  assert.match(geo, /Showing micro-market: \{selected\}/);
  assert.match(geo, /title=\{cell\.groups\.map\(g=>g\.name\)\.join\(', '\)\}/);
  const dashboard = read('src/screens/DashboardScreen.tsx');
  assert.match(dashboard, /onClick=\{resetHomeFilters\}\s+className="inline-flex min-h-11 items-center/);
  assert.match(dashboard, /href=\{requirementUrl\}[\s\S]*?inline-flex min-h-11 items-center justify-center/);
});
