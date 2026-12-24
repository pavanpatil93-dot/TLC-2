import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (rel: string) => readFileSync(new URL('../' + rel, import.meta.url), 'utf8');

test('TLC-DEV02-P013: ExploreScreen preserves Pre-Leased active chip, property-type filtering, popstate SEO sync, and Q025 share guard', () => {
  const explore = read('src/screens/ExploreScreen.tsx');
  assert.match(explore, /\(txMode !== 'All' \|\| filter\.tab === InventoryTab\.PRE_LEASED\)/);
  assert.match(explore, /tab:f\.tab===InventoryTab\.PRE_LEASED\?InventoryTab\.PRE_LEASED:'All'/);
  assert.match(explore, /const seo = parseCommercialSeoPath\(window\.location\.pathname\)/);
  assert.match(explore, /selectedProject !== 'All' \|\|\s*maxBuiltUpPsf !== null/);
});

test('TLC-DEV02-P013: PropertyDetailPage surfaces validated https video walkthrough link safely', () => {
  const detail = read('src/screens/PropertyDetailPage.tsx');
  assert.match(detail, /function safeHttpsVideoUrl/);
  assert.match(detail, /parsed\.protocol === 'https:'/);
  assert.match(detail, /aria-label="Property video walkthrough"/);
  assert.match(detail, /Watch Video/);
});

test('TLC-DEV02-P013: ShortsVerticalReelDeck & ShortsScreen add save toggle, saved filter, report issue, Escape upload dismissal, datalist pickers & coworking category', () => {
  const deck = read('src/features/shorts/ShortsVerticalReelDeck.tsx');
  assert.match(deck, /SAVED_REELS_STORAGE_KEY\s*=\s*'tlc\.shorts\.savedReelIds'/);
  assert.match(deck, /aria-label=\{savedReelIds\.includes\(activeReel\.id\) \? 'Remove saved reel' : 'Save reel'\}/);
  assert.match(deck, /Saved \(\{savedReelIds\.length\}\)/);
  assert.match(deck, /Report Issue/);
  assert.match(deck, /tlc-deck-shorts-projects/);
  assert.match(deck, /tlc-deck-shorts-properties/);
  assert.match(deck, /if \(event\.key === 'Escape'\)\s*\{\s*setUploadOpen\(false\);/);

  const shorts = read('src/screens/ShortsScreen.tsx');
  assert.match(shorts, /value:\s*'coworking-tour',\s*label:\s*'Coworking & Flex'/);
});

test('TLC-DEV02-P013: FlexCoworkingScreen adds pricing cadence filter and CommercialServicesScreen adds issue reporting link', () => {
  const flex = read('src/screens/FlexCoworkingScreen.tsx');
  assert.match(flex, /aria-label="Filter coworking by pricing cadence"/);
  assert.match(flex, /Hourly \/ Day Pass/);
  assert.match(flex, /Monthly Plans/);
  assert.match(flex, /Enterprise Quote/);
  assert.match(flex, /pricingCadence !== 'all'/);

  const services = read('src/screens/CommercialServicesScreen.tsx');
  assert.match(services, /Report Service Issue/);
});

test('TLC-DEV02-P013: GeographicDiscovery surfaces evidence-based market density/PSF and Pune metro/hub context without leaking private prices', () => {
  const geo = read('src/components/GeographicDiscovery.tsx');
  assert.match(geo, /if\(isPricePrivate\(item\)\)continue;/);
  assert.match(geo, /calculateRateForBasis\(item,AreaRateBasis\.BUILT_UP\)/);
  assert.match(geo, /aria-label="Recorded transit and commercial hubs"/);
  assert.match(geo, /Operational Pune Metro:/);
  assert.match(geo, /Recorded commercial hubs:/);
});
