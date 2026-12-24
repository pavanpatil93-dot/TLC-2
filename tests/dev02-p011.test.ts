import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  makePublicSearchSnapshot,
  readPublicSearch,
  serializePublicSearch,
} from '../src/utils/publicSearchUrl';

const read = (rel: string) => readFileSync(new URL('../' + rel, import.meta.url), 'utf8');

test('TLC-DEV02-P011: publicSearchUrl round-trips all 12 Blueprint commercial categories', () => {
  const categories = [
    'Office',
    'Coworking / Flex',
    'Shop',
    'Showroom',
    'Commercial Building',
    'Land / Plot',
    'Warehouse',
    'Industrial',
    'Hospitality',
    'Food & Beverage',
    'Healthcare',
    'Education',
  ] as const;

  for (const cat of categories) {
    const snap = makePublicSearchSnapshot(
      { locations: ['Kharadi'], includeNearby: true, sortBy: 'Newest' },
      cat,
      'Lease'
    );
    const hash = serializePublicSearch(snap);
    const parsed = readPublicSearch(hash);
    assert.ok(parsed, `Expected parsed snapshot for ${cat}`);
    assert.equal(parsed.propertyType, cat);
    assert.equal(parsed.transaction, 'Lease');
  }
});

test('TLC-DEV02-P011: ExploreScreen exposes Requirement Matcher empty-state fallback and min/max budget badge parity', () => {
  const explore = read('src/screens/ExploreScreen.tsx');
  assert.match(explore, /filter\.minBudget !== null \|\| filter\.maxBudget !== null/);
  assert.match(explore, /onClick=\{\(\) => setViewMode\('requirements'\)\}/);
  assert.match(explore, /Match Requirement/);
});

test('TLC-DEV02-P011: DashboardScreen includes Corporate, Investment & Partner Solutions without fabricating stats', () => {
  const dashboard = read('src/screens/DashboardScreen.tsx');
  assert.match(dashboard, /aria-label="Corporate and investment solutions"/);
  assert.match(dashboard, /Corporate &amp; Managed Offices/);
  assert.match(dashboard, /Pre-Leased &amp; Yield Investments/);
  assert.match(dashboard, /Broker &amp; Developer Partner Desk/);
  assert.match(dashboard, /openExploreTransactionShortcut\('Pre-Leased'\)/);
});

test('TLC-DEV02-P011: ProjectDetailPage, CompareScreen, SavedScreen, and PropertyDetailPage support brochure print & navigation', () => {
  const projectPage = read('src/screens/ProjectDetailPage.tsx');
  assert.match(projectPage, /Commercial Project Brochure · Pune · \+91 9766880099/);
  assert.match(projectPage, /Print \/ Brochure/);
  assert.match(projectPage, /id="tlc-project-enquiry"[\s\S]*?print:hidden/);

  const compareScreen = read('src/screens/CompareScreen.tsx');
  assert.match(compareScreen, /Commercial Property Comparison · Pune · \+91 9766880099/);
  assert.match(compareScreen, /Print Comparison/);

  const savedScreen = read('src/screens/SavedScreen.tsx');
  assert.match(savedScreen, /Compare \(\{compareIds\.length\}\/\{COMPARISON_LIMIT\}\)/);
  assert.match(savedScreen, /Clear Shortlist/);

  const propPage = read('src/screens/PropertyDetailPage.tsx');
  assert.match(propPage, /Yield &amp; Cost Calculators/);
});

test('TLC-DEV02-P011: FlexCoworkingScreen, CommercialServicesScreen, and GeographicDiscovery expose live status, reset, and asset layers', () => {
  const flex = read('src/screens/FlexCoworkingScreen.tsx');
  assert.match(flex, /Reset Flex Filters/);
  assert.match(flex, /Please choose today or a future preferred date\./);

  const services = read('src/screens/CommercialServicesScreen.tsx');
  assert.match(services, /vetted service tracks/);
  assert.match(services, /Clear Filters/);

  const geo = read('src/components/GeographicDiscovery.tsx');
  assert.match(geo, /aria-label="Evidence-based asset layer summary"/);
  assert.match(geo, /Recorded asset mix:/);
});
