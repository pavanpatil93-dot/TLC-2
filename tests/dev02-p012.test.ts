import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  ArchiveStatus,
  AvailabilityStatus,
  FurnishingType,
  InventoryTab,
  VerificationStatus,
  type PropertyItem,
} from '../src/types/tlc';
import {
  buildPublicSearchIndex,
  isPublicDiscoveryRow,
  isPublicDiscoveryRowForView,
  publicSearchSuggestions,
} from '../src/utils/publicPropertySearch';
import { parseCommercialSeoPath } from '../src/utils/publicSearchUrl';
import { canonicalizeLocation } from '../src/utils/matching';
import { normalizeProjectKey } from '../src/utils/projectMedia';

const read = (rel: string) => readFileSync(new URL('../' + rel, import.meta.url), 'utf8');

function makeLandPlotProperty(overrides: Partial<PropertyItem> = {}): PropertyItem {
  return {
    id: 'prop-land-001',
    propertyCode: 'CL-001',
    portfolio: 'Commercial',
    tab: InventoryTab.OFFICE_OUTRIGHT,
    propertyType: 'Commercial Land / Plot',
    subType: 'Commercial Plot',
    projectName: 'Kharadi Commercial Corner Plot',
    location: 'Kharadi',
    carpetAreaSqFt: 10000,
    builtUpAreaSqFt: 10000,
    furnishing: FurnishingType.BARE_SHELL,
    priceMode: 'public',
    priceOrRent: 120000000,
    priceSale: 120000000,
    rent: null,
    transactionType: 'Sale',
    availabilityStatus: AvailabilityStatus.AVAILABLE,
    verificationStatus: VerificationStatus.VERIFIED,
    approvalStatus: 'Approved',
    archiveStatus: ArchiveStatus.ACTIVE,
    source: 'TLC Verified Inventory',
    ownerName: 'TLC Protected Owner',
    ownerPhone: '',
    unitNumber: '',
    remarks: '',
    lastUpdated: '2026-12-24',
    ...overrides,
  };
}

test('TLC-DEV02-P012: parseCommercialSeoPath maps local SEO routes to Explore filter presets and rejects invalid paths', () => {
  assert.deepEqual(parseCommercialSeoPath('/commercial/office-for-lease-in-kharadi-pune'), {
    propertyType: 'Office',
    transaction: 'Lease',
    location: 'Kharadi',
  });
  assert.deepEqual(parseCommercialSeoPath('/commercial/retail-shop-for-sale-in-viman-nagar-pune/'), {
    propertyType: 'Shop',
    transaction: 'Sale',
    location: 'Viman Nagar',
  });
  assert.deepEqual(parseCommercialSeoPath('/commercial/showroom-for-lease-in-hinjawadi-pune'), {
    propertyType: 'Showroom',
    transaction: 'Lease',
    location: 'Hinjewadi',
  });
  assert.deepEqual(parseCommercialSeoPath('/commercial/pre-leased-office-for-sale-in-koregaon-park-pune'), {
    propertyType: 'Office',
    transaction: 'Pre-Leased',
    location: 'Koregaon Park',
  });
  assert.equal(parseCommercialSeoPath('/commercial/pre-leased-office-for-lease-in-kharadi-pune'), null);
  assert.equal(parseCommercialSeoPath('/commercial/residential-flat-for-sale-in-baner-pune'), null);
  assert.equal(parseCommercialSeoPath('/properties'), null);
});

test('TLC-DEV02-P012: Land / Plot rows remain excluded by default but index & suggest when includeLandOrPlot is true', () => {
  const landPlot = makeLandPlotProperty();
  assert.equal(isPublicDiscoveryRow(landPlot), false);
  assert.equal(isPublicDiscoveryRowForView(landPlot, { includeLandOrPlot: true }), true);

  const defaultIndex = buildPublicSearchIndex([landPlot], canonicalizeLocation, normalizeProjectKey);
  assert.equal(defaultIndex.length, 0);

  const landIndex = buildPublicSearchIndex([landPlot], canonicalizeLocation, normalizeProjectKey, {
    includeLandOrPlot: true,
  });
  assert.equal(landIndex.length, 1);

  const defaultSuggestions = publicSearchSuggestions('Kharadi', landIndex, canonicalizeLocation);
  assert.equal(defaultSuggestions.length, 0);

  const landSuggestions = publicSearchSuggestions('Kharadi', landIndex, canonicalizeLocation, {
    includeLandOrPlot: true,
  });
  assert.ok(landSuggestions.some((s) => s.label === 'Kharadi Commercial Corner Plot'));
});

test('TLC-DEV02-P012: ExploreScreen hydrates /commercial SEO routes and enables Land / Plot view when selected', () => {
  const explore = read('src/screens/ExploreScreen.tsx');
  assert.match(explore, /parseCommercialSeoPath/);
  assert.match(explore, /includeLandOrPlot\s*=\s*!isStaff && publicType === 'Land \/ Plot'/);
  assert.match(explore, /isPublicDiscoveryRowForView\(p,\s*\{\s*includeLandOrPlot\s*\}\)/);
});

test('TLC-DEV02-P012: FlexCoworkingScreen counts combinedDirectoryWorkspaces, resets budget/shortlist, and enforces 44px shortlist tap target', () => {
  const flex = read('src/screens/FlexCoworkingScreen.tsx');
  assert.match(flex, /\{combinedDirectoryWorkspaces\.length\}<\/strong>\s*verified flex workspace/);
  assert.match(flex, /hasActiveFilters\s*&&\s*\(/);
  assert.match(flex, /setMaxBudget\(null\);\s*setShortlistedOnly\(false\);/);
  assert.match(flex, /Shortlist \(\{shortlistedWorkspaceCount\}\)/);
  assert.match(flex, /aria-label=\{saved \? 'Remove from shortlist' : 'Save workspace to shortlist'\}[\s\S]*?min-h-11 min-w-11/);
});

test('TLC-DEV02-P012: CommercialServicesScreen links scope textarea label and surfaces verified vendor count', () => {
  const services = read('src/screens/CommercialServicesScreen.tsx');
  assert.match(services, /scopeField\s*=\s*accessibleField\(modalScope,\s*'service-scope'\)/);
  assert.match(services, /<label \{\.\.\.scopeField\.labelProps\}/);
  assert.match(services, /<textarea[\s\S]*?\{\.\.\.scopeField\.controlProps\}/);
  assert.match(services, /filteredVendors\.length > 0/);
});

test('TLC-DEV02-P012: ShortsVerticalReelDeck enforces Escape modal dismissal, IST date validation, accessible labels, and 44px touch targets', () => {
  const deck = read('src/features/shorts/ShortsVerticalReelDeck.tsx');
  assert.match(deck, /if \(event\.key === 'Escape'\)\s*\{\s*setEnquiryReel\(null\);/);
  assert.match(deck, /Please choose today or a future site visit date\./);
  assert.match(deck, /accessibleField\(modalScope,\s*'reel-enq-name'/);
  assert.match(deck, /accessibleField\(modalScope,\s*'reel-enq-phone'/);
  assert.match(deck, /accessibleField\(modalScope,\s*'reel-enq-date'/);
  assert.match(deck, /aria-label=\{isPlaying \? 'Pause reel' : 'Play reel'\}[\s\S]*?min-h-11 min-w-11/);
  assert.match(deck, /aria-label="Close reel enquiry modal"[\s\S]*?min-h-11 min-w-11/);
});

test('TLC-DEV02-P012: DashboardScreen exposes AI Requirement Match shortcut alongside assistance and footer discovery', () => {
  const dashboard = read('src/screens/DashboardScreen.tsx');
  assert.match(dashboard, /AI Requirement Match/);
  assert.match(dashboard, /AI requirement matcher/);
});
