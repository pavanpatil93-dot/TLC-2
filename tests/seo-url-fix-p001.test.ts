import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ArchiveStatus,
  AvailabilityStatus,
  FurnishingType,
  InventoryTab,
  UserRole,
  VerificationStatus,
  type DirectoryProject,
  type PropertyItem,
  type PropertyMediaItem,
} from '../src/types/tlc.js';
import {
  buildDirectorySeoPath,
  buildProjectSeoPath,
  buildPropertySeoPath,
  buildPropertySeoSlug,
  parseDirectorySeoPath,
  resolvePrimaryPropertyCodeFromSlug,
} from '../src/utils/seoUrls.js';
import {
  formatProjectForWhatsApp,
  formatPropertyForWhatsApp,
  formatShortlistForWhatsApp,
  getCanonicalProjectUrl,
  getCanonicalPropertyUrl,
} from '../src/utils/whatsapp.js';
import { createTlcApiApp, type TlcServerDeps } from '../server/app.js';
import { loadServerConfig } from '../server/config.js';
import { buildOgMetadataForRoutePath, injectOgMetaIntoHtml, resolveBinaryCoverImage } from '../server/og.js';
import { sitemap } from '../server/searchPages.js';
import type { TlcDataRepository } from '../server/db.js';
import type { MasterSheetService } from '../server/masterSheet.js';

function makeProp(overrides: Partial<PropertyItem>): PropertyItem {
  return {
    id: overrides.id || 'prop-id-1',
    propertyCode: overrides.propertyCode || 'TLC123',
    dateAdded: '2026-12-24',
    tab: InventoryTab.OFFICE_LEASE,
    portfolio: 'Commercial',
    transactionType: 'Lease',
    projectName: 'Gera Imperium Alpha',
    location: 'Kharadi',
    unitNumber: 'CONFIDENTIAL-UNIT-904B',
    floor: '9',
    propertyType: 'Office',
    subType: 'Commercial',
    carpetAreaSqFt: 1200,
    builtUpAreaSqFt: 1650,
    priceMode: 'public',
    priceOrRent: 165000,
    askingPriceUnit: 'INR',
    priceSale: null,
    rent: 165000,
    deposit: 990000,
    roiPercent: null,
    possession: 'Ready to Move',
    furnishing: FurnishingType.FURNISHED,
    availabilityStatus: AvailabilityStatus.AVAILABLE,
    verificationStatus: VerificationStatus.VERIFIED,
    archiveStatus: ArchiveStatus.ACTIVE,
    approvalStatus: 'Approved',
    lastVerifiedDate: '2026-12-24',
    verifiedBy: 'TLC',
    ownerName: 'SECRET_OWNER_RAJESH',
    ownerPhone: '9822998877',
    brokerName: 'SECRET_BROKER_AMIT',
    brokerPhone: '9811223344',
    source: 'Direct Owner',
    remarks: 'SECRET_INTERNAL_REMARK_KEY_AT_SECURITY',
    images: [],
    mediaItems: [],
    lastUpdated: '2026-12-24T10:00:00Z',
    ...overrides,
  };
}

function makeProj(id: string, officialName: string, locality: string, overrides: Partial<DirectoryProject> = {}): DirectoryProject {
  return {
    id,
    officialName,
    locality,
    division: 'Commercial',
    verificationStatus: 'Developer Verified',
    overviewDescription: `${officialName} is a Grade-A commercial landmark in ${locality}, Pune.`,
    developerName: 'Gera Developments',
    constructionStatus: 'Completed',
    areaRange: '800 - 4,500 sq.ft',
    priceRange: '₹95/sq.ft',
    builderPocName: 'SECRET_BUILDER_POC',
    builderPocPhone: '9765432109',
    ...overrides,
  } as DirectoryProject;
}

const pLeaseOffice = makeProp({
  id: 'id-123',
  propertyCode: 'TLC123',
  projectName: 'Gera Imperium Alpha',
  propertyType: 'Office',
  tab: InventoryTab.OFFICE_LEASE,
  transactionType: 'Lease',
  location: 'Kharadi',
});

const pSaleOffice = makeProp({
  id: 'id-124',
  propertyCode: 'TLC124',
  projectName: 'World Trade Center',
  propertyType: 'Office',
  tab: InventoryTab.OFFICE_OUTRIGHT,
  transactionType: 'Sale',
  location: 'Kharadi',
  priceOrRent: 24000000,
  priceSale: 24000000,
  rent: null,
});

const pLeaseShowroom = makeProp({
  id: 'id-125',
  propertyCode: 'TLC125',
  projectName: 'Nyati Enthral',
  propertyType: 'Showroom',
  tab: InventoryTab.SHOP_LEASE,
  transactionType: 'Lease',
  location: 'Kharadi',
  priceOrRent: 250000,
  rent: 250000,
});

const pPreLeasedOffice = makeProp({
  id: 'id-126',
  propertyCode: 'TLC126',
  projectName: 'DNK Square',
  propertyType: 'Office',
  tab: InventoryTab.PRE_LEASED,
  transactionType: 'Pre-Leased Sale',
  location: 'Viman Nagar',
  priceOrRent: 32000000,
  priceSale: 32000000,
  rent: 210000,
  roiPercent: 7.88,
});

const pSaleViman = makeProp({
  id: 'id-127',
  propertyCode: 'TLC-VN-07',
  projectName: 'DNK Square',
  propertyType: 'Office',
  tab: InventoryTab.OFFICE_OUTRIGHT,
  transactionType: 'Sale',
  location: 'Viman Nagar',
  priceOrRent: 18500000,
  priceSale: 18500000,
  rent: null,
});

const sampleProperties = [pLeaseOffice, pSaleOffice, pLeaseShowroom, pPreLeasedOffice, pSaleViman];
const sampleProjects = [
  makeProj('prj-cp-0197', 'Gera Imperium Alpha', 'Kharadi'),
  makeProj('prj-wtc-01', 'World Trade Center', 'Kharadi'),
  makeProj('prj-nyati-01', 'Nyati Enthral', 'Kharadi'),
  makeProj('prj-dnk-01', 'DNK Square', 'Viman Nagar'),
];

test('TLC-SEO-URL-FIX-P001: Property, Project, and Directory URL builders match exact specification', () => {
  assert.equal(
    buildPropertySeoPath(pLeaseOffice),
    '/property/gera-imperium-alpha-office-for-lease-kharadi-tlc123'
  );
  assert.equal(
    buildPropertySeoPath(pSaleOffice),
    '/property/world-trade-center-office-for-sale-kharadi-tlc124'
  );
  assert.equal(
    buildPropertySeoPath(pLeaseShowroom),
    '/property/nyati-enthral-showroom-for-lease-kharadi-tlc125'
  );
  assert.equal(
    buildPropertySeoPath(pPreLeasedOffice),
    '/property/dnk-square-pre-leased-office-viman-nagar-tlc126'
  );

  // Hyphenated property codes extract cleanly back to exact code
  const hyphenSlug = buildPropertySeoSlug(pSaleViman);
  assert.equal(hyphenSlug, 'dnk-square-office-for-sale-viman-nagar-tlc-vn-07');
  assert.equal(resolvePrimaryPropertyCodeFromSlug(hyphenSlug, []), 'tlc-vn-07');
  assert.equal(
    resolvePrimaryPropertyCodeFromSlug('gera-imperium-alpha-office-for-lease-kharadi-cl-fixture-01', []),
    'cl-fixture-01'
  );
  assert.equal(
    resolvePrimaryPropertyCodeFromSlug('gera-imperium-alpha-office-for-lease-kharadi-tlc123', []),
    'tlc123'
  );
  assert.equal(
    resolvePrimaryPropertyCodeFromSlug('dnk-square-pre-leased-office-viman-nagar-tlc126', []),
    'tlc126'
  );

  // Project URLs: /projects/{project-name}-{location}
  assert.equal(buildProjectSeoPath(sampleProjects[0]), '/projects/gera-imperium-alpha-kharadi');
  assert.equal(buildProjectSeoPath(sampleProjects[3]), '/projects/dnk-square-viman-nagar');

  // Directory URLs
  assert.equal(buildDirectorySeoPath('office-for-lease', 'Kharadi'), '/office-for-lease/kharadi');
  assert.equal(buildDirectorySeoPath('office-for-sale', 'Viman Nagar'), '/office-for-sale/viman-nagar');
  assert.equal(buildDirectorySeoPath('showroom-for-lease', 'Pune'), '/showroom-for-lease/pune');
  assert.equal(buildDirectorySeoPath('pre-leased-properties', 'Pune'), '/pre-leased-properties/pune');

  for (const dirPath of [
    '/office-for-lease/kharadi',
    '/office-for-sale/viman-nagar',
    '/showroom-for-lease/pune',
    '/pre-leased-properties/pune',
  ]) {
    const parsed = parseDirectorySeoPath(dirPath);
    assert.ok(parsed, dirPath);
    assert.equal(parsed.canonicalPath, dirPath);
    assert.equal(parsed.isLegacyRedirect, false);
  }
});

test('TLC-SEO-URL-FIX-P001: WhatsApp sharing and canonical URLs use new slugs and strip all confidential data', () => {
  assert.equal(
    getCanonicalPropertyUrl(pLeaseOffice),
    'https://www.theleasingcompany.in/property/gera-imperium-alpha-office-for-lease-kharadi-tlc123'
  );
  assert.equal(
    getCanonicalProjectUrl(sampleProjects[0]),
    'https://www.theleasingcompany.in/projects/gera-imperium-alpha-kharadi'
  );

  const propWa = formatPropertyForWhatsApp(pLeaseOffice);
  assert.ok(propWa.includes('https://www.theleasingcompany.in/property/gera-imperium-alpha-office-for-lease-kharadi-tlc123'));
  const projWa = formatProjectForWhatsApp(sampleProjects[0], { verifiedUnitsCount: 3 });
  assert.ok(projWa.includes('https://www.theleasingcompany.in/projects/gera-imperium-alpha-kharadi'));
  const shortlistWa = formatShortlistForWhatsApp([pLeaseOffice, pPreLeasedOffice]);
  assert.ok(shortlistWa.includes('/property/gera-imperium-alpha-office-for-lease-kharadi-tlc123'));
  assert.ok(shortlistWa.includes('/property/dnk-square-pre-leased-office-viman-nagar-tlc126'));

  const combined = `${propWa}\n${projWa}\n${shortlistWa}`;
  for (const secret of [
    'CONFIDENTIAL-UNIT-904B',
    'SECRET_OWNER_RAJESH',
    '9822998877',
    'SECRET_BROKER_AMIT',
    '9811223344',
    'SECRET_INTERNAL_REMARK',
    'SECRET_BUILDER_POC',
    '9765432109',
  ]) {
    assert.ok(!combined.includes(secret), `Leaked confidential value: ${secret}`);
  }
});

test('TLC-SEO-URL-FIX-P001: Express 301 redirects, zero redirect loops, OG cover photos, sitemap, and login protection', async (t) => {
  const png1x1 = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZs0AAAAASUVORK5CYII=',
    'base64'
  );
  const approvedCover: PropertyMediaItem = {
    id: 'media-cover-123',
    url: `data:image/png;base64,${png1x1.toString('base64')}`,
    category: 'Building Facade',
    scope: 'PROJECT',
    projectId: 'prj-cp-0197',
    isProjectCover: true,
    approvedForPublic: true,
    approvalStatus: 'Approved',
    watermarked: false,
    addedAt: '2026-12-24',
  };

  const mockDb = {
    isConfigured: () => true,
    listProperties: async () => sampleProperties,
    listProjects: async () => sampleProjects,
    applyProjectEdits: async (rows: DirectoryProject[]) => rows,
    listCentralMedia: async () => [approvedCover],
    getPropertyByIdOrCode: async (idOrCode: string) => {
      const needle = idOrCode.trim().toLowerCase();
      return (
        sampleProperties.find(
          (p) => p.id.toLowerCase() === needle || p.propertyCode.toLowerCase() === needle
        ) ?? null
      );
    },
  } as unknown as TlcDataRepository;

  const mockMs = {
    isConfigured: () => true,
    isAuthorizedSheet: () => true,
    confirmedInventoryCodes: async () =>
      new Set(sampleProperties.map((p) => p.propertyCode.trim().toUpperCase())),
  } as unknown as MasterSheetService;

  const config = loadServerConfig();
  const app = createTlcApiApp({
    config,
    db: mockDb,
    masterSheet: mockMs,
    authService: {
      isConfigured: () => true,
      verifyAccessToken: async (token: string) => {
        if (token === 'valid-client-token') {
          return {
            id: 'client-1',
            email: 'client@example.com',
            name: 'Verified Client',
            phone: '9000000001',
            role: UserRole.CLIENT,
            division: 'Commercial',
            status: 'Active',
            authProvider: 'email',
            tokenVerified: true,
          };
        }
        return null;
      },
    } as unknown as TlcServerDeps['authService'],
  });

  // Attach production-equivalent SPA/OG HTML fallback for canonical /property/:slug and /projects/:slug
  app.get(['/property/:slug', '/projects/:slug'], async (req, res) => {
    const ogMeta = await buildOgMetadataForRoutePath(req.path, req, config, mockDb, mockMs);
    const baseHtml = '<!doctype html><html lang="en"><head><title>TLC</title></head><body><div id="root"></div></body></html>';
    const html = ogMeta ? injectOgMetaIntoHtml(baseHtml, ogMeta) : baseHtml;
    res.status(200).set('Content-Type', 'text/html; charset=utf-8').send(html);
  });

  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  t.after(() => server.close());
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  const base = `http://127.0.0.1:${port}`;

  // 1. Old property URLs -> 301 permanent redirect to descriptive /property/... URL (preserving query params)
  const oldPropRes = await fetch(`${base}/properties/tlc123?ref=tok123`, { redirect: 'manual' });
  assert.equal(oldPropRes.status, 301);
  assert.equal(
    oldPropRes.headers.get('location'),
    '/property/gera-imperium-alpha-office-for-lease-kharadi-tlc123?ref=tok123'
  );

  // Short /property/tlc123 also 301-redirects to full canonical descriptive slug
  const shortPropRes = await fetch(`${base}/property/TLC123`, { redirect: 'manual' });
  assert.equal(shortPropRes.status, 301);
  assert.equal(
    shortPropRes.headers.get('location'),
    '/property/gera-imperium-alpha-office-for-lease-kharadi-tlc123'
  );

  // Following canonical /property/... returns 200 (no redirect loop!) with OG tags, canonical URL, JSON-LD, and zero private leaks
  const canonPropRes = await fetch(`${base}/property/gera-imperium-alpha-office-for-lease-kharadi-tlc123`, {
    redirect: 'manual',
  });
  assert.equal(canonPropRes.status, 200);
  const canonPropHtml = await canonPropRes.text();
  assert.ok(
    canonPropHtml.includes(
      '<link rel="canonical" href="https://www.theleasingcompany.in/property/gera-imperium-alpha-office-for-lease-kharadi-tlc123" />'
    )
  );
  assert.ok(canonPropHtml.includes('property="og:image" content="https://www.theleasingcompany.in/api/og/image/property/tlc123"'));
  assert.ok(canonPropHtml.includes('RealEstateListing'));
  assert.ok(!canonPropHtml.includes('CONFIDENTIAL-UNIT-904B'));
  assert.ok(!canonPropHtml.includes('SECRET_OWNER_RAJESH'));
  assert.ok(!canonPropHtml.includes('9822998877'));

  // 2. Old project URLs -> 301 permanent redirect to /projects/{project-name}-{location}, zero loop
  for (const legacyProj of ['/projects/prj-cp-0197', '/projects/gera-imperium-alpha']) {
    const r = await fetch(`${base}${legacyProj}?ref=abc`, { redirect: 'manual' });
    assert.equal(r.status, 301, legacyProj);
    assert.equal(r.headers.get('location'), '/projects/gera-imperium-alpha-kharadi?ref=abc');
  }
  const canonProjRes = await fetch(`${base}/projects/gera-imperium-alpha-kharadi`, { redirect: 'manual' });
  assert.equal(canonProjRes.status, 200);
  const canonProjHtml = await canonProjRes.text();
  assert.ok(
    canonProjHtml.includes(
      '<link rel="canonical" href="https://www.theleasingcompany.in/projects/gera-imperium-alpha-kharadi" />'
    )
  );
  assert.ok(!canonProjHtml.includes('SECRET_BUILDER_POC'));

  // 3. Directory URLs -> 200 SSR HTML + 301 redirects from legacy /commercial/... routes
  const legacyDirRes = await fetch(`${base}/commercial/office-for-lease-in-kharadi-pune`, { redirect: 'manual' });
  assert.equal(legacyDirRes.status, 301);
  assert.equal(legacyDirRes.headers.get('location'), '/office-for-lease/kharadi');

  for (const dirUrl of [
    '/office-for-lease/kharadi',
    '/office-for-sale/viman-nagar',
    '/showroom-for-lease/pune',
    '/pre-leased-properties/pune',
  ]) {
    const res = await fetch(`${base}${dirUrl}`, { redirect: 'manual' });
    assert.equal(res.status, 200, dirUrl);
    assert.equal(res.headers.get('x-robots-tag'), 'index, follow', dirUrl);
    const body = await res.text();
    assert.ok(body.includes(`<link rel="canonical" href="https://www.theleasingcompany.in${dirUrl}" />`), dirUrl);
    assert.ok(!body.includes('CONFIDENTIAL-UNIT-904B'), dirUrl);
    assert.ok(!body.includes('9822998877'), dirUrl);
  }

  // 4. Approved OG cover photo binary resolution works for both descriptive slugs and codes
  const propCover = await resolveBinaryCoverImage(
    'property',
    'gera-imperium-alpha-office-for-lease-kharadi-tlc123',
    mockDb,
    mockMs
  );
  assert.equal(propCover.isBrandFallback, false);
  assert.deepEqual(propCover.buffer, png1x1);

  const projCover = await resolveBinaryCoverImage('project', 'gera-imperium-alpha-kharadi', mockDb, mockMs);
  assert.equal(projCover.isBrandFallback, false);
  assert.deepEqual(projCover.buffer, png1x1);

  // 5. XML Sitemap uses new canonical URLs exclusively without duplicates
  const sitemapRes = await fetch(`${base}/sitemap.xml`);
  assert.equal(sitemapRes.status, 200);
  const xml = await sitemapRes.text();
  assert.ok(xml.includes('https://www.theleasingcompany.in/property/gera-imperium-alpha-office-for-lease-kharadi-tlc123'));
  assert.ok(xml.includes('https://www.theleasingcompany.in/property/dnk-square-pre-leased-office-viman-nagar-tlc126'));
  assert.ok(xml.includes('https://www.theleasingcompany.in/projects/gera-imperium-alpha-kharadi'));
  assert.ok(xml.includes('https://www.theleasingcompany.in/office-for-lease/kharadi'));
  assert.ok(xml.includes('https://www.theleasingcompany.in/office-for-sale/viman-nagar'));
  assert.ok(xml.includes('https://www.theleasingcompany.in/showroom-for-lease/pune'));
  assert.ok(xml.includes('https://www.theleasingcompany.in/pre-leased-properties/pune'));
  assert.ok(!xml.includes('/properties/tlc123'));
  assert.ok(!xml.includes('/projects/prj-cp-0197'));
  assert.ok(xml.includes('/commercial/office-space-for-lease-in-kharadi-pune'));
  assert.ok(!xml.includes('/commercial/warehouse-for-sale-in-baner-pune'));

  const locMatches = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  assert.equal(new Set(locMatches).size, locMatches.length, 'Sitemap must contain zero duplicate URLs');

  // 6. Login requirement preserved on /api/public/properties/:slug for both code and full SEO slug
  const unauthApi = await fetch(
    `${base}/api/public/properties/gera-imperium-alpha-office-for-lease-kharadi-tlc123`
  );
  assert.equal(unauthApi.status, 401);

  const authedApi = await fetch(
    `${base}/api/public/properties/gera-imperium-alpha-office-for-lease-kharadi-tlc123`,
    { headers: { Authorization: 'Bearer valid-client-token' } }
  );
  assert.equal(authedApi.status, 200);
  const authedPayload = (await authedApi.json()) as { ok: boolean; property: PropertyItem };
  assert.equal(authedPayload.ok, true);
  assert.equal(authedPayload.property.propertyCode, 'TLC123');
  assert.ok(!JSON.stringify(authedPayload).includes('CONFIDENTIAL-UNIT-904B'));
  assert.ok(!JSON.stringify(authedPayload).includes('9822998877'));
});
