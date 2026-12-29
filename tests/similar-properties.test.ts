import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  findSimilarCommercialProperties,
  isEligiblePublicSimilarCandidate,
  type SimilarPropertyCandidate,
} from '../src/utils/similarProperties.ts';
import { SimilarPropertiesStrip } from '../src/components/SimilarPropertiesStrip.tsx';

const TARGET: SimilarPropertyCandidate = {
  id: 'prop-target',
  propertyCode: 'TLC-KH-001',
  projectName: 'EON Free Zone Tower B',
  location: 'Kharadi, Pune',
  propertyType: 'Office',
  transactionType: 'lease',
  tab: 'Lease',
  carpetAreaSqFt: 3000,
  priceOrRent: 270000,
  status: 'Available',
  isPublic: true,
  archived: false,
};

test('similarProperties: excludes self, archived, leased, sold, closed, and non-public listings', () => {
  const pool: SimilarPropertyCandidate[] = [
    TARGET,
    { ...TARGET, id: 'dup-code', propertyCode: 'tlc-kh-001' },
    { ...TARGET, id: 'archived-1', propertyCode: 'TLC-A1', archived: true },
    { ...TARGET, id: 'leased-1', propertyCode: 'TLC-L1', status: 'Leased' },
    { ...TARGET, id: 'sold-1', propertyCode: 'TLC-S1', status: 'Sold' },
    { ...TARGET, id: 'closed-1', propertyCode: 'TLC-C1', listingStatus: 'Closed' },
    { ...TARGET, id: 'private-1', propertyCode: 'TLC-P1', isPublic: false },
    { ...TARGET, id: 'draft-1', propertyCode: 'TLC-D1', visibility: 'internal' },
    {
      ...TARGET,
      id: 'valid-1',
      propertyCode: 'TLC-KH-002',
      projectName: 'World Trade Center Pune',
      carpetAreaSqFt: 3200,
    },
  ];

  assert.equal(isEligiblePublicSimilarCandidate(pool[2]), false);
  assert.equal(isEligiblePublicSimilarCandidate(pool[3]), false);
  assert.equal(isEligiblePublicSimilarCandidate(pool[6]), false);

  const results = findSimilarCommercialProperties(TARGET, pool, 4);
  assert.equal(results.length, 1);
  assert.equal(results[0].id, 'valid-1');
});

test('similarProperties: ranks exact hub + same deal + same asset + similar size above adjacent corridor', () => {
  const pool: SimilarPropertyCandidate[] = [
    {
      id: 'far-other',
      propertyCode: 'TLC-OT-1',
      projectName: 'Warehouse Hub',
      location: 'Chakan',
      propertyType: 'Warehouse',
      transactionType: 'sale',
      carpetAreaSqFt: 15000,
      status: 'Available',
      isPublic: true,
    },
    {
      id: 'adjacent-office-lease',
      propertyCode: 'TLC-VN-1',
      projectName: 'Solitaire Business Hub Viman Nagar',
      location: 'Viman Nagar',
      propertyType: 'Office',
      transactionType: 'lease',
      carpetAreaSqFt: 3100,
      priceOrRent: 280000,
      status: 'Available',
      isPublic: true,
    },
    {
      id: 'exact-kharadi-office-lease',
      propertyCode: 'TLC-KH-2',
      projectName: 'Gera Imperium Alpha',
      location: 'Kharadi',
      propertyType: 'Office',
      transactionType: 'lease',
      carpetAreaSqFt: 2800,
      priceOrRent: 252000,
      status: 'Available',
      isPublic: true,
    },
    {
      id: 'exact-kharadi-office-large',
      propertyCode: 'TLC-KH-3',
      projectName: 'Panchshil Business Park',
      location: 'Kharadi',
      propertyType: 'Office',
      transactionType: 'lease',
      carpetAreaSqFt: 8500,
      priceOrRent: 765000,
      status: 'Available',
      isPublic: true,
    },
    {
      id: 'exact-kharadi-retail-sale',
      propertyCode: 'TLC-KH-4',
      projectName: 'Kharadi High Street Shop',
      location: 'Kharadi',
      propertyType: 'Retail Shop',
      transactionType: 'sale',
      carpetAreaSqFt: 800,
      priceSale: 22000000,
      status: 'Available',
      isPublic: true,
    },
  ];

  const results = findSimilarCommercialProperties(TARGET, pool, 4);
  assert.equal(results.length, 4);
  assert.equal(results[0].id, 'exact-kharadi-office-lease');
  assert.equal(results[0].score, 100);
  assert.equal(results[0].matchReason, 'Same Hub • Similar Size');

  assert.equal(results[1].id, 'adjacent-office-lease');
  assert.equal(results[1].score, 90);
  assert.ok(results[1].matchReason.includes('Nearby Corridor'));

  assert.equal(results[2].id, 'exact-kharadi-office-large');
  assert.equal(results[2].score, 85);

  assert.equal(results[3].id, 'exact-kharadi-retail-sale');
  assert.equal(results[3].score, 25);
});

test('similarProperties: strictly strips all vault PII from recommendations and SSR markup', () => {
  const secretPool: SimilarPropertyCandidate[] = [
    {
      id: 'vault-check',
      propertyCode: 'TLC-KH-99',
      projectName: 'Gera Imperium Rise',
      location: 'Hinjewadi', // alias test -> Hinjewadi
      propertyType: 'Office',
      transactionType: 'lease',
      carpetAreaSqFt: 2900,
      priceOrRent: 210000,
      status: 'Available',
      isPublic: true,
      ownerName: 'Secret Landlord Name',
      ownerPhone: '9876543210',
      unitNumber: 'Unit 402-A',
      brokerPhone: '9123456789',
      brokerName: 'Secret Channel Partner',
      tenantBrandPrivate: 'Confidential Bank Corp',
      privateNotes: 'Direct owner discount available',
    },
  ];

  const results = findSimilarCommercialProperties(
    { ...TARGET, location: 'Hinjawadi' },
    secretPool,
    4
  );
  assert.equal(results.length, 1);
  const serialized = JSON.stringify(results);
  assert.ok(!serialized.includes('Secret Landlord'));
  assert.ok(!serialized.includes('9876543210'));
  assert.ok(!serialized.includes('Unit 402-A'));
  assert.ok(!serialized.includes('9123456789'));
  assert.ok(!serialized.includes('Secret Channel Partner'));
  assert.ok(!serialized.includes('Confidential Bank Corp'));
  assert.ok(!serialized.includes('Direct owner discount'));

  const html = renderToStaticMarkup(
    React.createElement(SimilarPropertiesStrip, {
      currentProperty: { ...TARGET, location: 'Hinjawadi' },
      allProperties: secretPool,
      heading: 'Similar properties in Hinjewadi',
    })
  );
  assert.match(html, /Similar properties in Hinjewadi/);
  assert.match(html, /href="\/property\//);
  assert.match(html, /Representative Image/);
  assert.ok(!html.includes('9876543210'));
  assert.ok(!html.includes('Unit 402-A'));
  assert.ok(!html.includes('Secret Landlord'));
});

test('SimilarPropertiesStrip: auto-hides cleanly when zero active matches exist', () => {
  const html = renderToStaticMarkup(
    React.createElement(SimilarPropertiesStrip, {
      currentProperty: TARGET,
      allProperties: [TARGET],
    })
  );
  assert.equal(html, '');
});
