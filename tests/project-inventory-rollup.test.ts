import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  getProjectLiveInventoryRollup,
  normalizeProjectMatchName,
  type ProjectRollupProjectInput,
  type ProjectRollupPropertyInput,
} from '../src/utils/projectInventoryRollup.ts';
import { ProjectLiveInventorySection } from '../src/components/ProjectLiveInventorySection.tsx';

const WTC_PROJECT: ProjectRollupProjectInput = {
  id: 'CP-0101',
  officialName: 'World Trade Center Kharadi',
  locality: 'Kharadi',
  canonicalSlug: 'world-trade-center-kharadi',
};

test('projectInventoryRollup: matches by projectId and normalized projectName + locality fallback', () => {
  const pool: ProjectRollupPropertyInput[] = [
    {
      id: 'p-id-match',
      propertyCode: 'TLC-WTC-1',
      projectId: 'CP-0101',
      projectName: 'WTC Tower 1',
      location: 'Kharadi',
      propertyType: 'Office',
      transactionType: 'lease',
      carpetAreaSqFt: 2500,
      priceOrRent: 225000,
      status: 'Available',
      isPublic: true,
      updatedAt: '2026-12-20T10:00:00Z',
    },
    {
      id: 'p-name-fallback',
      propertyCode: 'TLC-WTC-2',
      projectId: null,
      projectName: 'World Trade Center Kharadi Tower 4',
      location: 'Kharadi, Pune',
      propertyType: 'Office',
      transactionType: 'sale',
      carpetAreaSqFt: 5000,
      priceSale: 75000000,
      status: 'Available',
      isPublic: true,
      updatedAt: '2026-12-22T10:00:00Z',
    },
    {
      id: 'p-wrong-locality',
      propertyCode: 'TLC-WTC-BANER',
      projectId: null,
      projectName: 'World Trade Center Kharadi',
      location: 'Baner',
      propertyType: 'Office',
      transactionType: 'lease',
      carpetAreaSqFt: 3000,
      priceOrRent: 240000,
      status: 'Available',
      isPublic: true,
    },
    {
      id: 'p-pre-leased',
      propertyCode: 'TLC-WTC-3',
      projectId: 'cp-0101',
      projectName: 'World Trade Center Kharadi',
      location: 'Kharadi',
      propertyType: 'Office',
      transactionType: 'pre_leased',
      carpetAreaSqFt: 4000,
      priceSale: 64000000,
      status: 'Available',
      isPublic: true,
      updatedAt: '2026-12-21T10:00:00Z',
    },
  ];

  assert.equal(normalizeProjectMatchName('World Trade Center, Tower 2, Pune'), 'world trade center 2');

  const rollup = getProjectLiveInventoryRollup(WTC_PROJECT, pool);
  assert.deepEqual(rollup.counts, { all: 3, lease: 1, sale: 1, preLeased: 1 });
  assert.deepEqual(rollup.areaRangeSqft, { min: 2500, max: 5000 });
  assert.deepEqual(rollup.leasePsfRange, { min: 90, max: 90 });
  assert.deepEqual(rollup.salePsfRange, { min: 15000, max: 16000 });
  // Sorted freshest updatedAt first
  assert.deepEqual(
    rollup.activeProperties.map((p) => p.id),
    ['p-name-fallback', 'p-pre-leased', 'p-id-match']
  );
});

test('projectInventoryRollup: excludes archived/sold/leased/closed/private listings and redacts vault PII', () => {
  const pool: ProjectRollupPropertyInput[] = [
    {
      id: 'bad-archived',
      projectId: 'CP-0101',
      archived: true,
      carpetAreaSqFt: 1000,
    },
    {
      id: 'bad-sold',
      projectId: 'CP-0101',
      status: 'Sold',
      carpetAreaSqFt: 1200,
    },
    {
      id: 'bad-leased',
      projectId: 'CP-0101',
      status: 'Leased',
      carpetAreaSqFt: 1500,
    },
    {
      id: 'bad-closed',
      projectId: 'CP-0101',
      listingStatus: 'Closed',
      carpetAreaSqFt: 1800,
    },
    {
      id: 'bad-private',
      projectId: 'CP-0101',
      isPublic: false,
      carpetAreaSqFt: 2000,
    },
    {
      id: 'good-unit',
      propertyCode: 'TLC-WTC-OK',
      projectId: 'CP-0101',
      projectName: 'World Trade Center Kharadi',
      location: 'Kharadi',
      propertyType: 'Office',
      transactionType: 'lease',
      carpetAreaSqFt: 3000,
      priceOrRent: 270000,
      status: 'Available',
      isPublic: true,
      ownerName: 'Private Owner XYZ',
      ownerPhone: '9876543210',
      unitNumber: 'Unit 909-B',
      brokerPhone: '9123456789',
      tenantBrandPrivate: 'Secret MNC',
      privateNotes: 'Off-market negotiation note',
    },
  ];

  const rollup = getProjectLiveInventoryRollup(WTC_PROJECT, pool);
  assert.equal(rollup.counts.all, 1);
  const serialized = JSON.stringify(rollup);
  assert.ok(!serialized.includes('Private Owner XYZ'));
  assert.ok(!serialized.includes('9876543210'));
  assert.ok(!serialized.includes('Unit 909-B'));
  assert.ok(!serialized.includes('9123456789'));
  assert.ok(!serialized.includes('Secret MNC'));
  assert.ok(!serialized.includes('Off-market negotiation note'));

  const html = renderToStaticMarkup(
    React.createElement(ProjectLiveInventorySection, {
      project: WTC_PROJECT,
      allProperties: pool,
    })
  );
  assert.match(html, /Available Spaces in World Trade Center Kharadi/);
  assert.match(html, /For Lease \(1\)/);
  assert.match(html, /href="\/property\//);
  assert.ok(!html.includes('9876543210'));
  assert.ok(!html.includes('Unit 909-B'));
  assert.ok(!html.includes('Private Owner XYZ'));
});

test('ProjectLiveInventorySection: renders Building Waitlist & nearby locality link when 0 active listings exist', () => {
  const html = renderToStaticMarkup(
    React.createElement(ProjectLiveInventorySection, {
      project: WTC_PROJECT,
      allProperties: [],
    })
  );
  assert.match(html, /Currently Fully Occupied \/ Off-Market/);
  assert.match(html, /Join World Trade Center Kharadi Space Waitlist/);
  assert.match(html, /Notify Me When Space Opens in World Trade Center Kharadi/);
  assert.match(html, /Explore Nearby Kharadi Spaces/);
  assert.match(html, /href="\/commercial\/kharadi-office-lease"/);
});
