import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  MAX_SHORTLIST_ITEMS,
  addToShortlist,
  buildShortlistWhatsAppSummary,
  clearShortlist,
  isShortlisted,
  loadShortlistIds,
  removeFromShortlist,
  saveShortlistIds,
} from '../src/utils/propertyShortlist.js';
import { PropertyCompareDrawer } from '../src/components/PropertyCompareDrawer.js';

test('shortlist enforces max-4 cap, prevents duplicates, and handles SSR without window/localStorage', () => {
  assert.equal(typeof (globalThis as { window?: unknown }).window, 'undefined');
  assert.deepEqual(loadShortlistIds(), []);
  saveShortlistIds(['p1', 'p2']);

  let ids: string[] = [];
  ids = addToShortlist(ids, 'p1');
  ids = addToShortlist(ids, 'p1'); // duplicate ignored
  assert.deepEqual(ids, ['p1']);
  ids = addToShortlist(ids, 'p2');
  ids = addToShortlist(ids, 'p3');
  ids = addToShortlist(ids, 'p4');
  ids = addToShortlist(ids, 'p5'); // capped at 4
  assert.equal(ids.length, MAX_SHORTLIST_ITEMS);
  assert.deepEqual(ids, ['p1', 'p2', 'p3', 'p4']);
  assert.equal(isShortlisted(ids, 'p2'), true);
  assert.equal(isShortlisted(ids, 'p5'), false);

  ids = removeFromShortlist(ids, 'p2');
  assert.deepEqual(ids, ['p1', 'p3', 'p4']);
  assert.deepEqual(clearShortlist(), []);
});

test('buildShortlistWhatsAppSummary strips all vault PII (ownerPhone, ownerName, unitNumber)', () => {
  const summary = buildShortlistWhatsAppSummary([
    {
      id: 'p1',
      projectName: 'Gera Imperium Alpha',
      location: 'Kharadi',
      propertyType: 'Office',
      transactionType: 'Lease',
      carpetAreaSqFt: 1500,
      priceOrRent: 150000,
      furnishing: 'Plug & Play',
      canonicalUrl: 'https://www.theleasingcompany.in/properties/gera-imperium-alpha-kharadi',
      ownerPhone: '9850011223',
      ownerName: 'Secret Owner',
      unitNumber: '904-PVT',
      tenantBrandPrivate: 'Confidential MNC',
    },
    {
      id: 'p2',
      projectName: 'Solitaire Business Hub 3',
      location: 'Baner',
      propertyType: 'Showroom',
      transactionType: 'Lease',
      carpetAreaSqFt: 4020,
      priceOrRent: 924600,
      furnishing: 'Warm Shell',
      canonicalUrl: 'https://www.theleasingcompany.in/properties/sbh3-baner',
      brokerPhone: '9822099887',
    },
  ]);

  assert.match(summary, /TLC Commercial Property Comparison/);
  assert.match(summary, /Gera Imperium Alpha/);
  assert.match(summary, /Solitaire Business Hub 3/);
  assert.match(summary, /Curated by The Leasing Company \(Pune\)/);
  assert.doesNotMatch(summary, /9850011223/);
  assert.doesNotMatch(summary, /9822099887/);
  assert.doesNotMatch(summary, /Secret Owner/);
  assert.doesNotMatch(summary, /904-PVT/);
  assert.doesNotMatch(summary, /Confidential MNC/);
});

test('PropertyCompareDrawer renders cleanly in Node SSR with tray and comparison table', () => {
  const html = renderToStaticMarkup(
    React.createElement(PropertyCompareDrawer, {
      defaultOpen: true,
      onRemove: () => {},
      onClear: () => {},
      items: [
        {
          id: 'p1',
          projectName: 'WTC Kharadi',
          location: 'Kharadi',
          propertyType: 'Office',
          transactionType: 'Lease',
          carpetAreaSqFt: 2500,
          priceOrRent: 250000,
          furnishing: 'Fully Furnished',
          canonicalUrl: 'https://www.theleasingcompany.in/properties/wtc-kharadi',
        },
      ],
    })
  );
  assert.match(html, /1\/4 Selected/);
  assert.match(html, /Compare Now/);
  assert.match(html, /Share Comparison on WhatsApp/);
  assert.match(html, /Print \/ Save PDF/);
  assert.match(html, /WTC Kharadi/);
});
