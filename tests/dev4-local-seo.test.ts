import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {
  listAllValidCommercialSeoRoutes,
  parseCommercialSeoRoute,
} from '../server/seo/localitySeoContent.js';
import {
  buildLocalSeoPageData,
  renderLocalSeoHtml,
} from '../server/seo/localSeoPages.js';
import {
  buildProjectSlugMap,
  isProjectSeoEligible,
  resolveProjectBySlugOrId,
  scrubPublicPlaceholder,
} from '../server/seo/projectSlugs.js';
import { sitemap } from '../server/searchPages.js';
import { buildOgMetadataForRoutePath, injectOgMetaIntoHtml } from '../server/og.js';
import { loadServerConfig } from '../server/config.js';
import type { TlcDataRepository } from '../server/db.js';
import type { MasterSheetService } from '../server/masterSheet.js';
import {
  ArchiveStatus,
  AvailabilityStatus,
  FurnishingType,
  InventoryTab,
  VerificationStatus,
  type DirectoryProject,
  type PropertyItem,
} from '../src/types/tlc.js';

const prop = (id: string, overrides: Partial<PropertyItem> = {}): PropertyItem => ({
  id,
  propertyCode: id,
  dateAdded: '2026-12-24',
  tab: InventoryTab.OFFICE_LEASE,
  portfolio: 'Commercial',
  transactionType: 'Lease',
  projectName: 'EON Free Zone',
  location: 'Kharadi',
  unitNumber: 'UNIT-CONFIDENTIAL-707',
  floor: '7',
  propertyType: 'Office',
  subType: 'Commercial',
  carpetAreaSqFt: 1500,
  builtUpAreaSqFt: 2100,
  priceMode: 'public',
  priceOrRent: 180000,
  askingPriceUnit: 'INR',
  priceSale: null,
  rent: 180000,
  deposit: 1080000,
  roiPercent: null,
  possession: '',
  furnishing: FurnishingType.FURNISHED,
  availabilityStatus: AvailabilityStatus.AVAILABLE,
  verificationStatus: VerificationStatus.VERIFIED,
  archiveStatus: ArchiveStatus.ACTIVE,
  approvalStatus: 'Approved',
  lastVerifiedDate: '2026-12-24',
  verifiedBy: 'Admin',
  ownerName: 'CONFIDENTIAL_OWNER_NAME',
  ownerPhone: '9876501234',
  source: 'Owner',
  remarks: 'INTERNAL_SECRET_REMARK',
  images: [],
  lastUpdated: '2026-12-24',
  ...overrides,
});

const proj = (id: string, officialName: string, locality: string, overrides: Partial<DirectoryProject> = {}): DirectoryProject => ({
  id,
  officialName,
  locality,
  division: 'Commercial',
  verificationStatus: 'Verified',
  overviewDescription: `${officialName} is a verified commercial project in ${locality}.`,
  developerName: 'Verified Developer',
  constructionStatus: 'Ready',
  areaRange: '1,000 - 5,000 sq.ft',
  priceRange: '₹95/sq.ft',
  ...overrides,
} as DirectoryProject);

const sampleProjects: DirectoryProject[] = [
  proj('prj-cp-0197', 'Gera Imperium Alpha', 'Kharadi'),
  proj('prj-wtc-01', 'World Trade Center', 'Kharadi'),
  proj('prj-eon-01', 'EON Free Zone', 'Kharadi'),
  proj('prj-thin-01', 'Thin Unverified Project', 'Kharadi', {
    verificationStatus: 'Needs Review',
    overviewDescription: 'Photograph pending',
    developerName: '',
    constructionStatus: 'Undefined',
    areaRange: '0-0 sq.ft',
    priceRange: 'Null',
  }),
  proj('prj-resi-01', 'Private Residential Tower', 'Baner', { division: 'Residential' }),
];

const sampleProperties: PropertyItem[] = [
  prop('TLC-KH-01', { priceOrRent: 168000, rent: 168000, builtUpAreaSqFt: 2000 }),
  prop('TLC-KH-02', { priceOrRent: 189000, rent: 189000, builtUpAreaSqFt: 2100 }),
  prop('TLC-KH-03', { priceOrRent: 210000, rent: 210000, builtUpAreaSqFt: 2000 }),
  prop('TLC-KH-POR', { priceMode: 'on-request', priceOrRent: 999999, rent: 999999 }),
  prop('TLC-KH-ARCH', { archiveStatus: ArchiveStatus.ARCHIVED }),
  prop('TLC-KH-RESI', { portfolio: 'Residential' }),
];

test('route validation accepts 70 valid Pune SEO combinations and rejects pre-leased-for-lease', () => {
  const all = listAllValidCommercialSeoRoutes();
  assert.equal(all.length, 70);
  const valid = parseCommercialSeoRoute('/commercial/office-for-lease-in-kharadi-pune');
  assert.equal(valid.valid, true);
  assert.equal(parseCommercialSeoRoute('/commercial/pre-leased-office-for-lease-in-kharadi-pune').valid, false);
  assert.equal(parseCommercialSeoRoute('/commercial/pre-leased-office-for-sale-in-kharadi-pune').valid, true);
  assert.equal(parseCommercialSeoRoute('/commercial/office-for-lease-in-unknowncity-pune').valid, false);
});

test('canonical project slugs resolve Gera, WTC, EON, IDs, legacy redirects, and scrub placeholders', () => {
  const slugMap = buildProjectSlugMap(sampleProjects);
  assert.equal(slugMap.get('prj-cp-0197'), 'gera-imperium-alpha-kharadi');
  assert.equal(slugMap.get('prj-wtc-01'), 'world-trade-center-kharadi');
  assert.equal(slugMap.get('prj-eon-01'), 'eon-free-zone-kharadi');

  const byId = resolveProjectBySlugOrId(sampleProjects, 'prj-cp-0197');
  assert.ok(byId);
  assert.equal(byId.isIdRoute, true);
  assert.equal(byId.isLegacySlugRedirect, false);
  assert.equal(byId.canonicalSlug, 'gera-imperium-alpha-kharadi');

  const byLegacy = resolveProjectBySlugOrId(sampleProjects, 'gera-imperium-alpha');
  assert.ok(byLegacy);
  assert.equal(byLegacy.isLegacySlugRedirect, true);
  assert.equal(byLegacy.canonicalSlug, 'gera-imperium-alpha-kharadi');

  assert.equal(scrubPublicPlaceholder('Photograph pending · 0-0 sq.ft · Undefined · Null'), '');
  assert.equal(isProjectSeoEligible(sampleProjects[0]), true);
  assert.equal(isProjectSeoEligible(sampleProjects[3]), false);
  assert.equal(isProjectSeoEligible(sampleProjects[4]), false);
});

test('raw SSR HTML for /commercial/office-for-lease-in-kharadi-pune has H1, canonical, JSON-LD, and zero confidential leaks', () => {
  const parsed = parseCommercialSeoRoute('/commercial/office-for-lease-in-kharadi-pune');
  assert.equal(parsed.valid, true);
  if (!parsed.valid) return;

  const data = buildLocalSeoPageData(parsed, sampleProperties, sampleProjects);
  assert.equal(data.indexable, true);
  assert.equal(data.robots, 'index, follow');
  assert.equal(data.availableCount, 4);
  assert.equal(data.psfSampleSize, 3);
  assert.ok(data.psfRangeLabel?.includes('₹84'));
  assert.equal(data.structuredData.length, 3); // BreadcrumbList, FAQPage, ItemList

  const baseHtml = '<!doctype html><html><head><title>Base</title></head><body><div id="root"></div></body></html>';
  const html = renderLocalSeoHtml(baseHtml, data);
  assert.ok(html.includes('<h1>Commercial Office Spaces for Lease in Kharadi, Pune</h1>'));
  assert.ok(html.includes('<link rel="canonical" href="https://www.theleasingcompany.in/commercial/office-for-lease-in-kharadi-pune" />'));
  assert.ok(html.includes('application/ld+json'));
  assert.ok(!html.includes('UNIT-CONFIDENTIAL-707'));
  assert.ok(!html.includes('CONFIDENTIAL_OWNER_NAME'));
  assert.ok(!html.includes('9876501234'));
  assert.ok(!html.includes('INTERNAL_SECRET_REMARK'));
  assert.ok(!html.includes('999999'));
});

test('empty valid locality page returns noindex, follow and is excluded from sitemap', async () => {
  const parsed = parseCommercialSeoRoute('/commercial/showroom-for-sale-in-mundhwa-pune');
  assert.equal(parsed.valid, true);
  if (!parsed.valid) return;

  const emptyData = buildLocalSeoPageData(parsed, sampleProperties, sampleProjects);
  assert.equal(emptyData.indexable, false);
  assert.equal(emptyData.robots, 'noindex, follow');

  const mockDb = {
    listProperties: async () => sampleProperties,
    listProjects: async () => sampleProjects,
  } as unknown as TlcDataRepository;

  const xml = await sitemap(mockDb);
  assert.ok(xml.includes('/commercial/office-for-lease-in-kharadi-pune'));
  assert.ok(!xml.includes('/commercial/showroom-for-sale-in-mundhwa-pune'));
  assert.ok(xml.includes('/projects/gera-imperium-alpha-kharadi'));
  assert.ok(!xml.includes('prj-thin-01'));
  assert.ok(!xml.includes('prj-resi-01'));
  assert.ok(!xml.includes('tlc-kh-arch'));
  assert.ok(!xml.includes('tlc-kh-resi'));
});

test('raw HTTP server test verifies 200 SSR, 404 invalid route, and 308 legacy redirect without loop', async () => {
  const app = express();
  app.get('/commercial/{*splat}', (req, res) => {
    const parsed = parseCommercialSeoRoute(req.path);
    if (!parsed.valid) {
      res.status(404).send('Not Found');
      return;
    }
    const data = buildLocalSeoPageData(parsed, sampleProperties, sampleProjects);
    const html = renderLocalSeoHtml('<!doctype html><html><head></head><body><div id="root"></div></body></html>', data);
    res.status(200).set('X-Robots-Tag', data.robots).send(html);
  });
  app.get('/projects/:slug', async (req, res) => {
    const resolved = resolveProjectBySlugOrId(sampleProjects, req.params.slug);
    if (resolved?.isLegacySlugRedirect) {
      res.redirect(308, `/projects/${resolved.canonicalSlug}`);
      return;
    }
    const mockDb = { isConfigured: () => true, listProjects: async () => sampleProjects } as unknown as TlcDataRepository;
    const mockMs = { isConfigured: () => false, isAuthorizedSheet: () => false } as unknown as MasterSheetService;
    const meta = await buildOgMetadataForRoutePath(req.path, req, loadServerConfig(), mockDb, mockMs);
    res.status(200).send(meta ? injectOgMetaIntoHtml('<!doctype html><html><head></head><body><div id="root"></div></body></html>', meta) : 'OK');
  });

  const server = app.listen(0);
  try {
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;

    const r200 = await fetch(`http://127.0.0.1:${port}/commercial/office-for-lease-in-kharadi-pune`);
    assert.equal(r200.status, 200);
    assert.equal(r200.headers.get('x-robots-tag'), 'index, follow');

    const rEmpty = await fetch(`http://127.0.0.1:${port}/commercial/showroom-for-sale-in-mundhwa-pune`);
    assert.equal(rEmpty.status, 200);
    assert.equal(rEmpty.headers.get('x-robots-tag'), 'noindex, follow');

    const r404 = await fetch(`http://127.0.0.1:${port}/commercial/pre-leased-office-for-lease-in-kharadi-pune`);
    assert.equal(r404.status, 404);

    const rRedir = await fetch(`http://127.0.0.1:${port}/projects/gera-imperium-alpha`, { redirect: 'manual' });
    assert.equal(rRedir.status, 308);
    assert.equal(rRedir.headers.get('location'), '/projects/gera-imperium-alpha-kharadi');

    const rCanonical = await fetch(`http://127.0.0.1:${port}/projects/gera-imperium-alpha-kharadi`, { redirect: 'manual' });
    assert.equal(rCanonical.status, 200);

    const rId = await fetch(`http://127.0.0.1:${port}/projects/prj-cp-0197`, { redirect: 'manual' });
    assert.equal(rId.status, 200);
    const idBody = await rId.text();
    assert.ok(idBody.includes('https://www.theleasingcompany.in/projects/gera-imperium-alpha-kharadi'));
  } finally {
    server.close();
  }
});
