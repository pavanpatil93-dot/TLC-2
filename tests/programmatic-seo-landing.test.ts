import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  filterPropertiesForSeoSlug,
  generateProgrammaticSitemapPaths,
  parseProgrammaticCommercialSlug,
} from '../src/utils/programmaticSeoSlug.js';
import { CommercialSeoLandingPage } from '../src/screens/CommercialSeoLandingPage.js';

test('parseProgrammaticCommercialSlug parses asset, tx, locality variants, and project query', () => {
  const s1 = parseProgrammaticCommercialSlug('office-space-for-lease-in-kharadi-pune');
  assert.equal(s1.assetType, 'office');
  assert.equal(s1.transactionType, 'lease');
  assert.equal(s1.locality, 'Kharadi');
  assert.equal(s1.canonicalPath, '/commercial/office-space-for-lease-in-kharadi-pune');
  assert.equal(s1.crossLinks.length, 4);

  const s2 = parseProgrammaticCommercialSlug('pre-leased-showroom-for-sale-in-baner-pune');
  assert.equal(s2.assetType, 'showroom');
  assert.equal(s2.transactionType, 'pre_leased');
  assert.equal(s2.locality, 'Baner');
  assert.match(s2.h1Title, /Pre-Leased Showroom/);

  const s3 = parseProgrammaticCommercialSlug('furnished-office-for-lease-in-hinjawadi-pune');
  assert.equal(s3.locality, 'Hinjewadi');
  assert.equal(s3.furnishing, 'Furnished');

  const s4 = parseProgrammaticCommercialSlug('office-space-for-lease-in-world-trade-center-kharadi-pune');
  assert.equal(s4.locality, 'Kharadi');
  assert.equal(s4.projectQuery, 'World Trade Center');
});

test('generateProgrammaticSitemapPaths emits ONLY non-empty live combinations (Google Doorway protection)', () => {
  const props = [
    {
      id: 'k1',
      propertyCode: 'TLC-1',
      projectName: 'Eon Free Zone',
      location: 'Kharadi',
      propertyType: 'Office',
      transactionType: 'Lease',
      carpetAreaSqFt: 1200,
      priceOrRent: 120_000,
      isPublic: true,
    },
  ];
  const paths = generateProgrammaticSitemapPaths(props);
  assert.ok(paths.includes('/commercial/office-space-for-lease-in-kharadi-pune'));
  // Empty combinations MUST NOT be included
  assert.equal(paths.includes('/commercial/warehouse-for-sale-in-baner-pune'), false);
  assert.equal(paths.includes('/commercial/office-space-for-sale-in-kharadi-pune'), false);
});

test('CommercialSeoLandingPage renders cleanly in Node SSR for both 0-result (noindex) and matched states', () => {
  const emptyHtml = renderToStaticMarkup(
    React.createElement(CommercialSeoLandingPage, {
      slug: 'warehouse-for-sale-in-koregaon-park-pune',
      properties: [],
    })
  );
  assert.match(emptyHtml, /noindex, follow/);
  assert.match(emptyHtml, /Explore Related Pune Markets/);

  const matched = [
    {
      id: 'p1',
      propertyCode: 'TLC-901',
      projectName: 'Gera Imperium Alpha',
      location: 'Vimannagar',
      propertyType: 'Office',
      transactionType: 'Lease',
      carpetAreaSqFt: 1000,
      priceOrRent: 95_000,
      ownerName: 'SECRET_OWNER',
      ownerPhone: '9876543210',
      isPublic: true,
    },
  ];
  const filtered = filterPropertiesForSeoSlug(
    matched,
    parseProgrammaticCommercialSlug('office-space-for-lease-in-viman-nagar-pune')
  );
  assert.equal(filtered.length, 1);

  const html = renderToStaticMarkup(
    React.createElement(CommercialSeoLandingPage, {
      slug: 'office-space-for-lease-in-viman-nagar-pune',
      properties: matched,
    })
  );
  assert.match(html, /Gera Imperium Alpha/);
  assert.match(html, /1 active listing/);
  assert.equal(html.includes('SECRET_OWNER'), false);
  assert.equal(html.includes('9876543210'), false);
});
