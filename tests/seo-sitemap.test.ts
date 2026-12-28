import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  ArchiveStatus,
  AvailabilityStatus,
  InventoryTab,
  VerificationStatus,
  type DirectoryProject,
  type PropertyItem,
} from '../src/types/tlc.js';
import {
  applyPageSeoMeta,
  buildVaultSafeProjectJsonLd,
  buildVaultSafePropertyJsonLd,
  stripSeoVaultFields,
} from '../src/utils/seoMeta.js';
import { sitemap } from '../server/searchPages.js';
import type { TlcDataRepository } from '../server/db.js';

test('sitemap() returns valid XML with core routes, published projects, and live properties, excluding drafts/archived', async () => {
  const projects: DirectoryProject[] = [
    {
      id: 'CP-LIVE',
      officialName: 'Gera Imperium Alpha',
      developerId: 'dev-1',
      developerName: 'Gera Developments',
      division: 'Commercial',
      category: 'Office',
      subcategory: 'Grade A',
      zone: 'East Pune',
      locality: 'Kharadi',
      reraNumber: 'P52100000101',
      verificationStatus: 'Developer Verified',
      constructionStatus: 'Completed',
      expectedPossession: 'Ready to Move',
      areaRange: '500-5000',
      priceRange: '₹95/sqft',
      configurationsSummary: 'Offices',
      publicationState: 'Published',
      updatedAt: '2026-12-20T00:00:00Z',
    },
    {
      id: 'CP-DRAFT',
      officialName: 'Secret Draft Tower',
      developerId: 'dev-2',
      developerName: 'Hidden Dev',
      division: 'Commercial',
      category: 'Office',
      subcategory: 'Grade A',
      zone: 'West Pune',
      locality: 'Baner',
      reraNumber: '',
      verificationStatus: 'Pending Review',
      constructionStatus: 'Under Construction',
      expectedPossession: '2028',
      areaRange: '',
      priceRange: '',
      configurationsSummary: '',
      publicationState: 'Draft',
      updatedAt: '2026-12-20T00:00:00Z',
    },
  ];

  const properties: PropertyItem[] = [
    {
      id: 'prop-live-1',
      propertyCode: 'TLC-LIVE-01',
      dateAdded: '2026-12-20',
      tab: InventoryTab.OFFICE_LEASE,
      portfolio: 'Commercial',
      transactionType: 'Lease',
      projectName: 'Gera Imperium Alpha',
      location: 'Kharadi',
      unitNumber: '901-PRIVATE',
      floor: '9th',
      propertyType: 'Office',
      subType: 'IT Office',
      carpetAreaSqFt: 1500,
      builtUpAreaSqFt: 2175,
      saleableAreaSqFt: 0,
      priceOrRent: 150000,
      furnishing: 'Furnished',
      ownerName: 'Private Owner Name',
      ownerPhone: '9850099887',
      availabilityStatus: AvailabilityStatus.AVAILABLE,
      verificationStatus: VerificationStatus.VERIFIED,
      archiveStatus: ArchiveStatus.ACTIVE,
      approvalStatus: 'Approved',
      databasePublicationApprovedAt: '2026-12-20T00:00:00Z',
      lastUpdated: '2026-12-20T00:00:00Z',
      images: [],
    } as PropertyItem,
    {
      id: 'prop-arch-1',
      propertyCode: 'TLC-ARCH-01',
      dateAdded: '2026-01-01',
      tab: InventoryTab.OFFICE_LEASE,
      portfolio: 'Commercial',
      transactionType: 'Lease',
      projectName: 'Archived Building',
      location: 'Baner',
      unitNumber: '101',
      floor: '1st',
      propertyType: 'Office',
      subType: 'Office',
      carpetAreaSqFt: 1000,
      builtUpAreaSqFt: 0,
      saleableAreaSqFt: 0,
      priceOrRent: 100000,
      availabilityStatus: AvailabilityStatus.AVAILABLE,
      verificationStatus: VerificationStatus.PENDING,
      archiveStatus: ArchiveStatus.ARCHIVED,
      approvalStatus: 'Pending Review',
      lastUpdated: '2026-01-01T00:00:00Z',
      images: [],
    } as PropertyItem,
  ];

  const mockDb = {
    listProjects: async () => projects,
    applyProjectEdits: async (rows: DirectoryProject[]) => rows,
    listProperties: async () => properties,
  } as unknown as TlcDataRepository;

  const xml = await sitemap(mockDb);
  assert.match(xml, /^<\?xml version="1\.0" encoding="UTF-8"\?>/);
  assert.match(xml, /<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/);
  assert.match(xml, /https:\/\/www\.theleasingcompany\.in\/<\/loc>/);
  assert.match(xml, /https:\/\/www\.theleasingcompany\.in\/projects<\/loc>/);
  assert.match(xml, /https:\/\/www\.theleasingcompany\.in\/properties<\/loc>/);
  assert.match(xml, /gera-imperium-alpha-kharadi/);
  assert.doesNotMatch(xml, /secret-draft-tower/i);
  assert.doesNotMatch(xml, /TLC-ARCH-01/i);
  assert.doesNotMatch(xml, /9850099887/);
  assert.doesNotMatch(xml, /901-PRIVATE/);
  assert.doesNotMatch(xml, /Private Owner Name/);
});

test('GET /sitemap.xml and GET /robots.txt serve proper headers and disallow admin/share-intake/add/api', async () => {
  const { createTlcApiApp } = await import('../server/app.js');
  const app = createTlcApiApp({
    config: { isProduction: true, resolvedAllowedOrigins: [] },
    authService: { verifyAccessToken: async () => null },
    masterSheet: {
      isConfigured: () => true,
      isAuthorizedSheet: () => true,
      confirmedInventoryCodes: async () => new Set(),
    },
    db: {
      isConfigured: () => true,
      listProjects: async () => [],
      applyProjectEdits: async (r: unknown[]) => r,
      listProperties: async () => [],
    },
  } as any);
  const server = app.listen(0, '127.0.0.1');
  try {
    await new Promise<void>((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
    const addr = server.address() as { port: number };

    const sitemapRes = await fetch(`http://127.0.0.1:${addr.port}/sitemap.xml`);
    assert.equal(sitemapRes.status, 200);
    assert.match(sitemapRes.headers.get('content-type') || '', /application\/xml/i);
    assert.match(sitemapRes.headers.get('cache-control') || '', /max-age=3600/);
    const xml = await sitemapRes.text();
    assert.match(xml, /<urlset/);

    const robotsRes = await fetch(`http://127.0.0.1:${addr.port}/robots.txt`);
    assert.equal(robotsRes.status, 200);
    assert.match(robotsRes.headers.get('content-type') || '', /text\/plain/i);
    const robots = await robotsRes.text();
    assert.match(robots, /Disallow:\s*\/admin/);
    assert.match(robots, /Disallow:\s*\/share-intake/);
    assert.match(robots, /Disallow:\s*\/add/);
    assert.match(robots, /Disallow:\s*\/api\//);
    assert.match(robots, /Sitemap:\s*https:\/\/www\.theleasingcompany\.in\/sitemap\.xml/);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('JSON-LD builders strip all vault PII (ownerPhone, unitNumber, tenantBrandPrivate)', () => {
  const projectSchema = buildVaultSafeProjectJsonLd({
    name: 'Solitaire Business Hub 3',
    locality: 'Baner',
    url: 'https://www.theleasingcompany.in/projects/solitaire-business-hub-3-baner',
    description: 'Grade-A commercial tower in Baner, Pune.',
    developerName: 'Solitaire',
    reraNumber: 'P52100099999',
    imageUrl: 'https://cdn.example.com/sbh3.webp',
    ownerPhone: '9850011223',
    unitNumber: '707',
    tenantBrandPrivate: 'Confidential Bank',
  });
  const projJson = JSON.stringify(projectSchema);
  assert.doesNotMatch(projJson, /9850011223/);
  assert.doesNotMatch(projJson, /707/);
  assert.doesNotMatch(projJson, /Confidential Bank/);
  assert.match(projJson, /CommercialProperty/);
  assert.match(projJson, /P52100099999/);

  const propSchema = buildVaultSafePropertyJsonLd({
    title: 'Solitaire Business Hub 3 — Showroom for Lease',
    locality: 'Baner',
    url: 'https://www.theleasingcompany.in/property/sbh3-showroom-baner',
    description: '4020 sq.ft carpet showroom in Baner.',
    transactionType: 'Lease',
    areaSqFt: 4020,
    priceInr: 924600,
    ownerPhone: '9822099887',
    unitNumber: 'G-01',
    tenantBrandPrivate: 'Secret Tenant Corp',
  });
  const propJson = JSON.stringify(propSchema);
  assert.equal(propSchema['@type'], 'RealEstateListing');
  assert.doesNotMatch(propJson, /9822099887/);
  assert.doesNotMatch(propJson, /G-01/);
  assert.doesNotMatch(propJson, /Secret Tenant Corp/);

  const stripped = stripSeoVaultFields({
    safe: 'ok',
    nested: { ownerPhone: '9999999999', unit_number: '12A', tenant_brand_private: 'XYZ' },
  });
  assert.deepEqual(stripped, { safe: 'ok', nested: {} });
});

test('applyPageSeoMeta emits noindex, follow on empty 0-result views and ExploreScreen wires it', () => {
  const metas = new Map<string, { attr: string; content: string; remove: () => void }>();
  const head = {
    appendChild(el: { _attr?: string; _key?: string; _content?: string; setAttribute(a: string, v: string): void; getAttribute(a: string): string | null; remove(): void }) {
      const k = `${el._attr}:${el._key}`;
      metas.set(k, { attr: el._attr || '', content: el._content || '', remove: () => metas.delete(k) });
    },
  };
  const prevDoc = (globalThis as { document?: unknown }).document;
  (globalThis as { document?: unknown }).document = {
    title: 'Prev',
    head,
    querySelector(sel: string) {
      const m = sel.match(/meta\[(name|property)="([^"]+)"\]/);
      if (!m) return null;
      const entry = metas.get(`${m[1]}:${m[2]}`);
      if (!entry) return null;
      return {
        getAttribute: () => entry.content,
        setAttribute: (_a: string, v: string) => {
          entry.content = v;
        },
        remove: entry.remove,
      };
    },
    createElement() {
      const node = {
        _attr: '',
        _key: '',
        _content: '',
        setAttribute(a: string, v: string) {
          if (a === 'name' || a === 'property') {
            node._attr = a;
            node._key = v;
          } else if (a === 'content') {
            node._content = v;
            const existing = metas.get(`${node._attr}:${node._key}`);
            if (existing) existing.content = v;
          }
        },
        getAttribute(a: string) {
          return a === 'content' ? node._content : null;
        },
        remove() {
          metas.delete(`${node._attr}:${node._key}`);
        },
      };
      return node;
    },
    getElementById: () => null,
  };

  try {
    const cleanup = applyPageSeoMeta({ noindex: true });
    assert.equal(metas.get('name:robots')?.content, 'noindex, follow');
    cleanup();
    assert.equal(metas.get('name:robots'), undefined);
  } finally {
    (globalThis as { document?: unknown }).document = prevDoc;
  }

  const exploreSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/screens/ExploreScreen.tsx'), 'utf8');
  assert.match(exploreSrc, /applyPageSeoMeta\(\{\s*noindex:\s*(?:cascading)?[fF]ilteredProperties\.length\s*===\s*0\s*\}\)/);
});
