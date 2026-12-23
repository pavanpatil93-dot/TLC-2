import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { matchesPublicSearch } from '../src/utils/publicPropertySearch.js';
import {
  makePublicSearchSnapshot,
  readPublicSearch,
  serializePublicSearch,
} from '../src/utils/publicSearchUrl.js';

const read = (rel: string) => readFileSync(new URL('../' + rel, import.meta.url), 'utf8');

test('DEV02 P003 Pune and PCMC spelling/corridor aliases match accurately', () => {
  assert.equal(matchesPublicSearch('keshavnagar office', ['Keshav Nagar', 'Office']), true);
  assert.equal(matchesPublicSearch('wadgaonsheri retail', ['Wadgaon Sheri', 'Retail']), true);
  assert.equal(matchesPublicSearch('wagoli warehouse', ['Wagholi', 'Warehouse']), true);
  assert.equal(matchesPublicSearch('karadi office', ['Kharadi', 'Office']), true);
  assert.equal(matchesPublicSearch('margarpatta office', ['Magarpatta', 'Office']), true);
  assert.equal(matchesPublicSearch('hadpsar shop', ['Hadapsar', 'Shop']), true);
  assert.equal(matchesPublicSearch('sbroad showroom', ['Senapati Bapat Road', 'Showroom']), true);
  assert.equal(matchesPublicSearch('balewadihighstreet office', ['Balewadi', 'Office']), true);
  assert.equal(matchesPublicSearch('pimplesaudagar shop', ['Pimple Saudagar', 'Shop']), true);
  assert.equal(matchesPublicSearch('keshavnagar office', ['Baner', 'Office']), false);
});

test('DEV02 P003 publicSearchUrl round-trips Coworking / Flex property type filter', () => {
  const snap = makePublicSearchSnapshot(
    { locations: ['Kharadi'], includeNearby: true, sortBy: 'Newest' },
    'Coworking / Flex',
    'Lease'
  );
  const hash = serializePublicSearch(snap);
  const parsed = readPublicSearch(hash);
  assert.ok(parsed);
  assert.equal(parsed.propertyType, 'Coworking / Flex');
  assert.equal(parsed.transaction, 'Lease');
  assert.deepEqual(parsed.filters.locations, ['Kharadi']);
});

test('DEV02 P003 Homepage uses matchesPublicSearch and surfaces Compare, Calculators & Market Intelligence', () => {
  const dashboardSource = read('src/screens/DashboardScreen.tsx');
  assert.match(dashboardSource, /matchesPublicSearch\(/);
  assert.match(dashboardSource, /canonicalizeLocation\(/);
  assert.match(dashboardSource, /setRoute\('compare'\)/);
  assert.match(dashboardSource, /setRoute\('brokerage-calc'\)/);
  assert.match(dashboardSource, /setRoute\('pune-intel'\)/);
  assert.match(dashboardSource, /Commercial Calculators/);
  assert.match(dashboardSource, /Market Intelligence/);
});

test('DEV02 P003 ExploreScreen includes Coworking / Flex category pill and PropertyDetailPage exposes sticky mobile Call/WhatsApp/Site Visit bar', () => {
  const exploreSource = read('src/screens/ExploreScreen.tsx');
  assert.match(exploreSource, /Coworking \/ Flex/);
  assert.match(exploreSource, /selectedType === 'Coworking \/ Flex'/);

  const propertyDetailSource = read('src/screens/PropertyDetailPage.tsx');
  assert.match(propertyDetailSource, /Sticky mobile property actions/);
  assert.match(propertyDetailSource, /Call TLC/);
  assert.match(propertyDetailSource, /href=\{callHref\}/);
  assert.match(propertyDetailSource, /href=\{deskLink\}/);
  assert.match(propertyDetailSource, /href="#tlc-property-enquiry"/);
  assert.match(propertyDetailSource, /!isStaff \? ' pb-24 lg:pb-0' : ''/);
});
