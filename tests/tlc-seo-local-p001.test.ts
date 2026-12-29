import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  buildPuneOfficeSeoPageData,
  getActivePuneOfficeSitemapPaths,
  isPuneOfficeSeoCandidatePath,
  parsePuneOfficeSeoPath,
  PUNE_OFFICE_SEO_ROUTES,
  renderPuneOfficeSeoHtml,
} from '../server/seo/puneOfficeSeoLanding.ts';
import {
  ArchiveStatus,
  AvailabilityStatus,
  InventoryTab,
  type PropertyItem,
  VerificationStatus,
} from '../src/types/tlc.ts';

function makeOffice(overrides: Partial<PropertyItem>): PropertyItem {
  return {
    id: 'prop-default',
    propertyCode: 'TLC-OFF-1',
    portfolio: 'Commercial',
    tab: InventoryTab.OFFICE_LEASE,
    transactionType: 'Lease',
    propertyType: 'Office',
    projectName: 'EON Free Zone Tower B',
    location: 'Kharadi, Pune',
    carpetAreaSqFt: 2500,
    builtUpAreaSqFt: 3200,
    priceOrRent: 240000,
    rent: 240000,
    priceSale: 0,
    archiveStatus: ArchiveStatus.ACTIVE,
    approvalStatus: 'Approved',
    availabilityStatus: AvailabilityStatus.AVAILABLE,
    verificationStatus: VerificationStatus.VERIFIED,
    ...overrides,
  } as PropertyItem;
}

test('TLC-SEO-LOCAL-P001: all 14 required Pune routes parse validly and unknown slugs return null', () => {
  assert.equal(PUNE_OFFICE_SEO_ROUTES.length, 14);
  for (const r of PUNE_OFFICE_SEO_ROUTES) {
    assert.equal(isPuneOfficeSeoCandidatePath(r.canonicalPath), true);
    const parsed = parsePuneOfficeSeoPath(r.canonicalPath);
    assert.ok(parsed, `Expected valid parse for ${r.canonicalPath}`);
    assert.equal(parsed.canonicalPath, r.canonicalPath);
  }
  assert.equal(isPuneOfficeSeoCandidatePath('/commercial-office-rent-mars-pune'), true);
  assert.equal(parsePuneOfficeSeoPath('/commercial-office-rent-mars-pune'), null);
  assert.equal(parsePuneOfficeSeoPath('/commercial-office-lease-kharadi-pune'), null);
});

test('TLC-SEO-LOCAL-P001: unique titles/descriptions/intros across all 14 pages with no duplicates', () => {
  const titles = new Set<string>();
  const h1s = new Set<string>();
  const intros = new Set<string>();

  for (const route of PUNE_OFFICE_SEO_ROUTES) {
    const data = buildPuneOfficeSeoPageData(route, [], []);
    assert.ok(!titles.has(data.title), `Duplicate title: ${data.title}`);
    assert.ok(!h1s.has(data.h1), `Duplicate H1: ${data.h1}`);
    assert.ok(!intros.has(data.intro), `Duplicate intro for ${route.canonicalPath}`);
    titles.add(data.title);
    h1s.add(data.h1);
    intros.add(data.intro);
  }
  assert.equal(titles.size, 14);
  assert.equal(h1s.size, 14);
  assert.equal(intros.size, 14);
});

test('TLC-SEO-LOCAL-P001: live filtering, Hinjewadi alias, RealEstateAgent/Offer schema, noindex on 0 listings, and sitemap gating', () => {
  const props: PropertyItem[] = [
    makeOffice({
      id: 'kh-rent-1',
      propertyCode: 'TLC-KH-1',
      location: 'Kharadi, Pune',
      tab: InventoryTab.OFFICE_LEASE,
      transactionType: 'Lease',
    }),
    makeOffice({
      id: 'hj-rent-1',
      propertyCode: 'TLC-HJ-1',
      projectName: 'Rajiv Gandhi Infotech Park Tower',
      location: 'Hinjawadi Phase 1, Pune',
      tab: InventoryTab.OFFICE_LEASE,
      transactionType: 'Lease',
    }),
    makeOffice({
      id: 'bn-sale-1',
      propertyCode: 'TLC-BN-1',
      projectName: 'Baner Business Tower',
      location: 'Baner, Pune',
      tab: InventoryTab.OFFICE_OUTRIGHT,
      transactionType: 'Sale',
      priceOrRent: 38000000,
      rent: 0,
      priceSale: 38000000,
    }),
  ];

  const baseHtml = '<!doctype html><html lang="en"><head><meta charset="UTF-8" /><title>TLC</title></head><body><div id="root"></div></body></html>';

  // Active page -> index, follow + RealEstateAgent/Offer JSON-LD
  const khRoute = parsePuneOfficeSeoPath('/commercial-office-rent-kharadi-pune')!;
  const khData = buildPuneOfficeSeoPageData(khRoute, props, []);
  assert.equal(khData.indexable, true);
  assert.equal(khData.robots, 'index, follow');
  assert.equal(khData.availableCount, 1);
  const khHtml = renderPuneOfficeSeoHtml(baseHtml, khData);
  assert.match(khHtml, /data-seo-ssr="pune-office-local"/);
  assert.match(khHtml, /"@type":"RealEstateAgent"/);
  assert.match(khHtml, /"@type":"Offer"/);
  assert.match(khHtml, /content="index, follow"/);

  // Hinjewadi route matches Hinjawadi spelling alias
  const hjRoute = parsePuneOfficeSeoPath('/commercial-office-rent-hinjewadi-pune')!;
  const hjData = buildPuneOfficeSeoPageData(hjRoute, props, []);
  assert.equal(hjData.availableCount, 1);

  // 0-listing page -> automatic noindex, follow
  const wkRoute = parsePuneOfficeSeoPath('/commercial-office-sale-wakad-pune')!;
  const wkData = buildPuneOfficeSeoPageData(wkRoute, props, []);
  assert.equal(wkData.indexable, false);
  assert.equal(wkData.robots, 'noindex, follow');
  const wkHtml = renderPuneOfficeSeoHtml(baseHtml, wkData);
  assert.match(wkHtml, /<meta name="robots" content="noindex, follow"/);

  // Sitemap includes ONLY active (non-noindex) URLs
  const sitemapPaths = getActivePuneOfficeSitemapPaths(props, []);
  assert.deepEqual(sitemapPaths.sort(), [
    '/commercial-office-rent-hinjewadi-pune',
    '/commercial-office-rent-kharadi-pune',
    '/commercial-office-sale-baner-pune',
  ]);
});

test('Brochure download login gate wires clear sign-in notice and server dedupe', () => {
  const carousel = fs.readFileSync('src/components/BrochurePreviewCarousel.tsx', 'utf8');
  assert.match(carousel, /Sign in to download the project brochure/);
  const route = fs.readFileSync('server/brochureRoute.ts', 'utf8');
  assert.match(route, /LOGIN_REQUIRED/);
  assert.match(route, /INTERVAL '24 hours'/);
  assert.match(route, /brochure_download/);
});
