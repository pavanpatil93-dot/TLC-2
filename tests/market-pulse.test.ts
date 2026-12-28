import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  computePuneMarketPulse,
  normalizePuneLocality,
} from '../src/utils/marketPulse.js';
import { PuneMarketPulseCard } from '../src/components/PuneMarketPulseCard.js';

test('normalizePuneLocality normalizes common Pune spelling variants', () => {
  assert.equal(normalizePuneLocality('Hinjawadi'), 'Hinjewadi');
  assert.equal(normalizePuneLocality('Hinjewadi, Pune'), 'Hinjewadi');
  assert.equal(normalizePuneLocality('Vimannagar'), 'Viman Nagar');
  assert.equal(normalizePuneLocality('viman nagar pune'), 'Viman Nagar');
  assert.equal(normalizePuneLocality('Kharadi'), 'Kharadi');
});

test('computePuneMarketPulse computes min/median/max PSF, filters outliers, and protects vault privacy', () => {
  const rows = computePuneMarketPulse(
    [
      // Kharadi lease: 80, 100, 120 -> median 100
      {
        id: 'k1',
        location: 'Kharadi',
        propertyType: 'Office',
        transactionType: 'Lease',
        carpetAreaSqFt: 1000,
        priceOrRent: 80_000,
        ownerName: 'SECRET_OWNER',
        ownerPhone: '9876543210',
        unitNumber: 'UNIT-909',
      },
      {
        id: 'k2',
        location: 'Kharadi',
        propertyType: 'Office',
        transactionType: 'Lease',
        carpetAreaSqFt: 2000,
        priceOrRent: 200_000,
      },
      {
        id: 'k3',
        location: 'Kharadi',
        propertyType: 'Office',
        transactionType: 'Lease',
        carpetAreaSqFt: 1000,
        priceOrRent: 120_000,
      },
      // Junk outliers (must be filtered out)
      {
        id: 'junk-low',
        location: 'Kharadi',
        propertyType: 'Office',
        transactionType: 'Lease',
        carpetAreaSqFt: 1000,
        priceOrRent: 5_000, // 5 PSF < 10
      },
      {
        id: 'junk-high',
        location: 'Kharadi',
        propertyType: 'Office',
        transactionType: 'Lease',
        carpetAreaSqFt: 100,
        priceOrRent: 300_000, // 3000 PSF > 1500
      },
      // Hinjawadi + Hinjewadi should merge into Hinjewadi (100, 140 -> median 120)
      {
        id: 'h1',
        location: 'Hinjawadi',
        propertyType: 'Office',
        transactionType: 'Lease',
        carpetAreaSqFt: 1000,
        priceOrRent: 100_000,
      },
      {
        id: 'h2',
        location: 'Hinjewadi',
        propertyType: 'Office',
        transactionType: 'Lease',
        carpetAreaSqFt: 1000,
        priceOrRent: 140_000,
      },
      // Sale listing (must not appear in lease pulse)
      {
        id: 's1',
        location: 'Baner',
        propertyType: 'Office',
        transactionType: 'Sale',
        carpetAreaSqFt: 1000,
        priceSale: 15_000_000,
      },
    ],
    { transactionType: 'lease', assetType: 'office' }
  );

  assert.equal(rows.length, 2);
  assert.equal(rows[0].locality, 'Kharadi');
  assert.equal(rows[0].count, 3);
  assert.equal(rows[0].minPsf, 80);
  assert.equal(rows[0].medianPsf, 100);
  assert.equal(rows[0].maxPsf, 120);
  assert.equal(rows[0].totalSqftAvailable, 4000);

  assert.equal(rows[1].locality, 'Hinjewadi');
  assert.equal(rows[1].count, 2);
  assert.equal(rows[1].medianPsf, 120);

  const serialized = JSON.stringify(rows);
  assert.equal(serialized.includes('SECRET_OWNER'), false);
  assert.equal(serialized.includes('9876543210'), false);
  assert.equal(serialized.includes('UNIT-909'), false);
});

test('PuneMarketPulseCard renders cleanly in Node SSR and hides with fewer than 2 localities', () => {
  const emptyHtml = renderToStaticMarkup(
    React.createElement(PuneMarketPulseCard, {
      properties: [
        { location: 'Kharadi', propertyType: 'Office', transactionType: 'Lease', carpetAreaSqFt: 1000, priceOrRent: 95_000 },
      ],
    })
  );
  assert.equal(emptyHtml, '');

  const html = renderToStaticMarkup(
    React.createElement(PuneMarketPulseCard, {
      properties: [
        { location: 'Kharadi', propertyType: 'Office', transactionType: 'Lease', carpetAreaSqFt: 1000, priceOrRent: 95_000 },
        { location: 'Vimannagar', propertyType: 'Retail', transactionType: 'Lease', carpetAreaSqFt: 800, priceOrRent: 120_000 },
      ],
    })
  );
  assert.match(html, /Pune Commercial Rate Pulse/);
  assert.match(html, /Kharadi/);
  assert.match(html, /Viman Nagar/);
  assert.match(html, /Explore Spaces/);
  assert.match(html, /\/properties\?locality=kharadi&amp;txn=lease/);
});
