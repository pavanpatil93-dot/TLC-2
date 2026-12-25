import assert from 'node:assert/strict';
import test from 'node:test';
import type { Request } from 'express';
import {
  ArchiveStatus,
  AvailabilityStatus,
  InventoryTab,
  VerificationStatus,
  type DirectoryProject,
  type PropertyItem,
} from '../src/types/tlc.js';
import {
  buildDynamicLocalitySeoUrls,
  extractDistinctLocalities,
  normalizeCanonicalLocality,
  resolveDynamicLocalitySeoPage,
} from '../src/utils/localitySeoPages.js';
import { buildOgMetadataForRoutePath, injectOgMetaIntoHtml } from '../server/og.js';
import { sitemap } from '../server/searchPages.js';
import type { ServerRuntimeConfig } from '../server/config.js';
import type { TlcDataRepository } from '../server/db.js';
import type { MasterSheetService } from '../server/masterSheet.js';

const NOW = '2026-12-25T10:00:00.000Z';

function makeProject(overrides: Partial<DirectoryProject> & { id: string; officialName: string; locality: string }): DirectoryProject {
  return {
    developerId: 'dev-1',
    developerName: 'Panchshil Realty',
    division: 'Commercial',
    category: 'IT / Commercial Office',
    subcategory: 'Grade A Commercial',
    zone: 'East Pune',
    reraNumber: 'P52100011111',
    verificationStatus: 'Developer Verified',
    constructionStatus: 'Completed',
    expectedPossession: 'Ready to Move',
    areaRange: '1,000 - 10,000 sq.ft',
    priceRange: '₹90 - ₹120/sq.ft',
    configurationsSummary: 'Bare Shell & Furnished Offices',
    builderPocName: 'Confidential Builder POC',
    builderPocPhone: '9888877777',
    publicationState: 'Published',
    ...overrides,
  };
}

function makeProperty(overrides: Partial<PropertyItem> & { id: string; location: string; tab: InventoryTab }): PropertyItem {
  return {
    propertyCode: `TLC-${overrides.id}`,
    dateAdded: '2026-12-25',
    portfolio: 'Commercial',
    transactionType: overrides.tab === InventoryTab.OFFICE_OUTRIGHT ? 'Sale' : 'Lease',
    projectName: 'Sample Tower',
    unitNumber: '601',
    floor: '6',
    propertyType: overrides.tab === InventoryTab.SHOP_LEASE ? 'Retail' : 'Office',
    subType: 'Commercial',
    carpetAreaSqFt: 1000,
    builtUpAreaSqFt: 1350,
    priceOrRent: 135000,
    priceSale: overrides.tab === InventoryTab.OFFICE_OUTRIGHT ? 13500000 : null,
    rent: overrides.tab === InventoryTab.OFFICE_OUTRIGHT ? null : 135000,
    deposit: null,
    roiPercent: null,
    possession: 'Ready to Move',
    furnishing: 'Furnished',
    availabilityStatus: AvailabilityStatus.AVAILABLE,
    verificationStatus: VerificationStatus.VERIFIED,
    archiveStatus: ArchiveStatus.ACTIVE,
    approvalStatus: 'Approved',
    lastVerifiedDate: '2026-12-25',
    verifiedBy: 'TLC Desk',
    ownerName: 'Confidential Owner Name',
    ownerPhone: '9777766666',
    source: 'Direct',
    remarks: '',
    images: [],
    lastUpdated: NOW,
    ...overrides,
  };
}

const FIXTURE_PROJECTS: DirectoryProject[] = [
  makeProject({ id: 'p1', officialName: 'Gera Imperium Alpha', locality: 'Kharadi' }),
  makeProject({ id: 'p2', officialName: 'World Trade Center Pune', locality: 'kharadi' }),
  makeProject({ id: 'p3', officialName: 'Amar Business Zone', locality: 'Baner' }),
  makeProject({ id: 'p4', officialName: 'Hinjewadi Logistics Hub', locality: 'Hinjewadi', category: 'Warehouse & Industrial', subcategory: 'Industrial', priceRange: '' }),
  makeProject({ id: 'p5', officialName: 'Wakad Empty Warehouse', locality: 'Wakad', category: 'Warehouse & Industrial', subcategory: 'Warehouse', priceRange: '' }),
];

const FIXTURE_PROPERTIES: PropertyItem[] = [
  makeProperty({ id: 'u1', location: 'Kharadi Pune', tab: InventoryTab.OFFICE_LEASE, builtUpAreaSqFt: 1000, rent: 100000, priceOrRent: 100000 }),
  makeProperty({ id: 'u2', location: 'Viman Nagar', tab: InventoryTab.SHOP_LEASE, builtUpAreaSqFt: 1000, rent: 150000, priceOrRent: 150000 }),
  makeProperty({ id: 'u3', location: 'Baner', tab: InventoryTab.OFFICE_OUTRIGHT, builtUpAreaSqFt: 1000, priceSale: 12000000, priceOrRent: 12000000 }),
  makeProperty({ id: 'u4', location: 'Magarpatta', tab: InventoryTab.OFFICE_LEASE, priceMode: 'on-request', rent: 999999, priceOrRent: 999999 }),
];

const mockReq = {
  headers: { host: 'www.theleasingcompany.in' },
  protocol: 'https',
} as unknown as Request;

const mockConfig = {
  publicBaseUrl: 'https://www.theleasingcompany.in',
} as unknown as ServerRuntimeConfig;

const mockDb = {
  isConfigured: () => true,
  listProjects: async () => FIXTURE_PROJECTS,
  applyProjectEdits: async (projects: DirectoryProject[]) => projects,
  listProperties: async () => FIXTURE_PROPERTIES,
} as unknown as TlcDataRepository;

const mockMasterSheet = {
  isConfigured: () => false,
  isAuthorizedSheet: () => false,
} as unknown as MasterSheetService;

test('Dynamic discovery derives all distinct localities and normalizes aliases without duplicates', () => {
  assert.deepEqual(normalizeCanonicalLocality('Kharadi Pune'), { name: 'Kharadi', slug: 'kharadi' });
  assert.deepEqual(normalizeCanonicalLocality('kharadi'), { name: 'Kharadi', slug: 'kharadi' });
  assert.deepEqual(normalizeCanonicalLocality('KP'), { name: 'Koregaon Park', slug: 'koregaon-park' });

  const localities = extractDistinctLocalities(FIXTURE_PROJECTS, FIXTURE_PROPERTIES);
  const slugs = localities.map((l) => l.slug);
  assert.ok(slugs.includes('kharadi'));
  assert.ok(slugs.includes('baner'));
  assert.ok(slugs.includes('viman-nagar'));
  assert.ok(slugs.includes('hinjewadi'));
  assert.ok(slugs.includes('wakad'));
  assert.ok(slugs.includes('magarpatta'));
  assert.equal(slugs.filter((s) => s === 'kharadi').length, 1);

  const dynamicUrls = buildDynamicLocalitySeoUrls(FIXTURE_PROJECTS, FIXTURE_PROPERTIES);
  const paths = dynamicUrls.map((u) => u.path);
  assert.ok(paths.includes('/commercial/kharadi-office-lease'));
  assert.ok(paths.includes('/commercial/baner-office-sale'));
  assert.ok(paths.includes('/commercial/viman-nagar-retail-lease'));
  assert.ok(paths.includes('/commercial/hinjewadi-warehouse-lease'));
});

test('Valid SSR #root HTML has H1, canonical, FAQPage + BreadcrumbList JSON-LD, project links, and zero PII/fabricated PSF', async () => {
  const meta = await buildOgMetadataForRoutePath(
    '/commercial/kharadi-office-lease',
    mockReq,
    mockConfig,
    mockDb,
    mockMasterSheet
  );
  assert.ok(meta);
  assert.equal(meta.httpStatus, 200);
  assert.equal(meta.robots, 'index, follow');

  const html = injectOgMetaIntoHtml(
    '<!doctype html><html><head><title>TLC</title></head><body><div id="root"></div></body></html>',
    meta
  );
  assert.ok(html.includes('<h1>Office Space for Lease in Kharadi, Pune</h1>'));
  assert.ok(html.includes('<link rel="canonical" href="https://www.theleasingcompany.in/commercial/kharadi-office-lease"'));
  assert.ok(html.includes('/projects/gera-imperium-alpha-kharadi'));
  assert.ok(html.includes('/projects/world-trade-center-pune-kharadi'));
  assert.ok(html.includes('FAQPage'));
  assert.ok(html.includes('BreadcrumbList'));
  assert.ok(html.includes('₹100/sq.ft/month'));
  assert.ok(!html.includes('Confidential Builder POC'));
  assert.ok(!html.includes('9888877777'));
  assert.ok(!html.includes('Confidential Owner Name'));
  assert.ok(!html.includes('9777766666'));

  // Price on request (Magarpatta) must NOT fabricate or leak PSF
  const magarpatta = resolveDynamicLocalitySeoPage(
    '/commercial/magarpatta-office-lease',
    FIXTURE_PROJECTS,
    FIXTURE_PROPERTIES
  );
  assert.ok(magarpatta);
  assert.equal(magarpatta.verifiedPsfRangeText, null);
});

test('0-listing locality returns noindex, follow and is excluded from sitemap.xml; unknown locality returns 404', async () => {
  // Wakad has only a warehouse project, so wakad-office-lease has 0 active listings
  const emptyMeta = await buildOgMetadataForRoutePath(
    '/commercial/wakad-office-lease',
    mockReq,
    mockConfig,
    mockDb,
    mockMasterSheet
  );
  assert.ok(emptyMeta);
  assert.equal(emptyMeta.httpStatus, 200);
  assert.equal(emptyMeta.robots, 'noindex, follow');
  assert.equal(emptyMeta.noIndex, true);

  const xml = await sitemap(mockDb);
  assert.ok(xml.includes('/commercial/kharadi-office-lease'));
  assert.ok(xml.includes('/commercial/baner-office-sale'));
  assert.ok(xml.includes('/commercial/hinjewadi-warehouse-lease'));
  assert.ok(!xml.includes('/commercial/wakad-office-lease'));

  const unknownMeta = await buildOgMetadataForRoutePath(
    '/commercial/atlantis-office-lease',
    mockReq,
    mockConfig,
    mockDb,
    mockMasterSheet
  );
  assert.ok(unknownMeta);
  assert.equal(unknownMeta.httpStatus, 404);
  assert.equal(unknownMeta.robots, 'noindex, nofollow');
});
