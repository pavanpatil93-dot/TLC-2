import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCommercialPropertyUrl,
  buildCommercialProjectTypeTxHubUrl,
  buildCommercialLocalityHubUrl,
  buildCommercialCityHubUrl,
  buildCommercialProjectHubUrl,
  parseCommercialPath,
  buildCommercialSeoMeta,
  buildCommercialSitemapXml,
} from '../src/utils/globalCommercialSeo.js';

test('all 5 global /commercial/ kebab-case URL patterns omit empty segments cleanly', () => {
  assert.equal(
    buildCommercialPropertyUrl({
      type: 'Office',
      tx: 'Lease',
      project: 'Gera Imperium Alpha',
      locality: 'Kharadi',
      city: 'Pune',
      serial: 'LO101',
    }),
    '/commercial/office-for-lease-gera-imperium-alpha-kharadi-pune-lo101'
  );
  // Standalone unit without a project
  assert.equal(
    buildCommercialPropertyUrl({
      type: 'Shop',
      tx: 'Sale',
      project: null,
      locality: 'Baner',
      city: 'Pune',
      serial: 'SO22',
    }),
    '/commercial/shop-for-sale-baner-pune-so22'
  );
  assert.equal(
    buildCommercialProjectTypeTxHubUrl({
      type: 'Offices',
      tx: 'Lease',
      project: 'Gera Imperium Alpha',
      locality: 'Kharadi',
      city: 'Pune',
    }),
    '/commercial/offices-for-lease-gera-imperium-alpha-kharadi-pune'
  );
  assert.equal(
    buildCommercialLocalityHubUrl({
      type: 'Offices',
      tx: 'Lease',
      locality: 'Bandra Kurla Complex',
      city: 'Mumbai',
    }),
    '/commercial/offices-for-lease-bandra-kurla-complex-mumbai'
  );
  assert.equal(
    buildCommercialCityHubUrl({
      type: 'Offices',
      tx: 'Sale',
      city: 'Bengaluru',
    }),
    '/commercial/offices-for-sale-bengaluru'
  );
  assert.equal(
    buildCommercialProjectHubUrl({
      project: 'World Trade Center',
      locality: 'Kharadi',
      city: 'Pune',
    }),
    '/commercial/project-world-trade-center-kharadi-pune'
  );
});

test('parseCommercialPath parses project hubs and type-for-tx routes globally', () => {
  const proj = parseCommercialPath('/commercial/project-wtc-kharadi-pune');
  assert.deepEqual(proj, { kind: 'project-hub', slug: 'wtc-kharadi-pune' });

  const prop = parseCommercialPath('/commercial/office-for-lease-wtc-kharadi-pune-lo101');
  assert.equal(prop?.kind, 'type-tx');
  if (prop?.kind === 'type-tx') {
    assert.equal(prop.typeSlug, 'office');
    assert.equal(prop.txSlug, 'lease');
    assert.equal(prop.hasSerial, true);
  }
});

test('buildCommercialSeoMeta emits exact title, noindex on empty hubs, and required JSON-LD', () => {
  const hub = buildCommercialSeoMeta({
    path: '/commercial/offices-for-lease-gera-imperium-alpha-kharadi-pune',
    isProperty: false,
    typeLabel: 'Offices',
    txLabel: 'Lease',
    projectLabel: 'Gera Imperium Alpha',
    localityLabel: 'Kharadi',
    cityLabel: 'Pune',
    activeCount: 28,
    itemUrls: ['/commercial/office-for-lease-gera-imperium-alpha-kharadi-pune-lo101'],
  });
  assert.equal(
    hub.title,
    '25+ Offices for Lease in Gera Imperium Alpha, Kharadi, Pune | The Leasing Company'
  );
  assert.equal(hub.robots, 'index,follow');
  assert.deepEqual(
    hub.jsonLd.map((s) => s['@type']),
    ['ItemList', 'BreadcrumbList', 'FAQPage']
  );

  const emptyHub = buildCommercialSeoMeta({
    path: '/commercial/showrooms-for-sale-panaji-goa',
    isProperty: false,
    typeLabel: 'Showrooms',
    txLabel: 'Sale',
    localityLabel: 'Panaji',
    cityLabel: 'Goa',
    activeCount: 0,
  });
  assert.equal(emptyHub.robots, 'noindex,follow');

  const prop = buildCommercialSeoMeta({
    path: '/commercial/office-for-lease-gera-imperium-alpha-kharadi-pune-lo101',
    isProperty: true,
    typeLabel: 'Office',
    txLabel: 'Lease',
    projectLabel: 'Gera Imperium Alpha',
    localityLabel: 'Kharadi',
    cityLabel: 'Pune',
    activeCount: 1,
  });
  assert.deepEqual(
    prop.jsonLd.map((s) => s['@type']),
    ['RealEstateListing', 'BreadcrumbList']
  );
});

test('buildCommercialSitemapXml generates valid sitemap XML with lastmod', () => {
  const xml = buildCommercialSitemapXml([
    { path: '/commercial/offices-for-lease-pune', lastmod: '2026-12-24T12:00:00Z', priority: '0.8' },
  ]);
  assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
  assert.ok(xml.includes('<loc>https://www.theleasingcompany.in/commercial/offices-for-lease-pune</loc>'));
  assert.ok(xml.includes('<lastmod>2026-12-24</lastmod>'));
});
