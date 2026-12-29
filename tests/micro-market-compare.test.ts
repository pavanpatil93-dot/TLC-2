import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  buildCompareLocationsShareUrl,
  buildMicroMarketComparison,
  parseHubsFromSearch,
} from '../src/utils/microMarketCompare.js';
import { TlcProvider } from '../src/store/useTlcStore.js';
import { CompareLocationsScreen } from '../src/screens/CompareLocationsScreen.js';

test('buildMicroMarketComparison aggregates lease/sale PSF, selects Best Value & Highest Supply, and redacts vault PII', () => {
  const result = buildMicroMarketComparison(
    [
      {
        id: 'p1',
        locality: 'Kharadi',
        propertyType: 'Office',
        tab: 'Office Lease',
        carpetAreaSqFt: 1000,
        priceOrRent: 90000,
        ownerName: 'Secret Owner',
        ownerPhone: '9876543210',
      },
      {
        id: 'p2',
        locality: 'Kharadi',
        propertyType: 'Retail Shop',
        tab: 'Shop Lease',
        carpetAreaSqFt: 500,
        priceOrRent: 60000,
      },
      {
        id: 'p3',
        locality: 'hinjawadi', // tests alias normalization
        propertyType: 'Office',
        tab: 'Office Lease',
        carpetAreaSqFt: 2000,
        priceOrRent: 120000, // ₹60/sq.ft (lowest median -> Best Value)
        brokerPhone: '9123456789',
      },
      {
        id: 'p4',
        locality: 'Baner',
        propertyType: 'Office',
        tab: 'Office Outright',
        carpetAreaSqFt: 1000,
        priceSale: 16000000, // ₹16,000/sq.ft sale
      },
    ],
    [
      {
        id: 'prj-1',
        officialName: 'World Trade Center Pune',
        locality: 'Kharadi',
        canonicalSlug: 'world-trade-center-pune-kharadi',
        ownerPhone: '9999988888',
        pocPhone: '9888877777',
      },
    ],
    ['Kharadi', 'Baner', 'Hinjawadi']
  );

  assert.equal(result.hubs.length, 3);
  const kharadi = result.hubs.find((h) => h.localitySlug === 'kharadi')!;
  const baner = result.hubs.find((h) => h.localitySlug === 'baner')!;
  const hinjewadi = result.hubs.find((h) => h.localitySlug === 'hinjewadi')!;

  assert.ok(kharadi && baner && hinjewadi);
  assert.equal(kharadi.totalActiveListings, 2);
  assert.equal(kharadi.isHighestSupply, true);
  assert.equal(kharadi.assetBreakdown.officeCount, 1);
  assert.equal(kharadi.assetBreakdown.retailShowroomCount, 1);
  assert.equal(kharadi.topProjects[0].name, 'World Trade Center Pune');

  assert.equal(hinjewadi.locality, 'Hinjewadi');
  assert.equal(hinjewadi.leaseMedianPsf, 60);
  assert.equal(hinjewadi.isBestValue, true);

  assert.equal(baner.saleMedianPsf, 16000);
  assert.equal(baner.leaseMedianPsf, null); // clean fallback when 0 priced lease listings

  const serialized = JSON.stringify(result);
  assert.equal(serialized.includes('Secret Owner'), false);
  assert.equal(serialized.includes('9876543210'), false);
  assert.equal(serialized.includes('9123456789'), false);
  assert.equal(serialized.includes('9999988888'), false);
  assert.equal(serialized.includes('9888877777'), false);
});

test('parseHubsFromSearch and buildCompareLocationsShareUrl round-trip cleanly', () => {
  const hubs = parseHubsFromSearch('?hubs=viman-nagar,kalyani-nagar,magarpatta');
  assert.deepEqual(hubs, ['Viman Nagar', 'Kalyani Nagar', 'Magarpatta']);

  const url = buildCompareLocationsShareUrl('https://www.theleasingcompany.in', hubs);
  assert.equal(
    url,
    'https://www.theleasingcompany.in/compare-locations?hubs=viman-nagar%2Ckalyani-nagar%2Cmagarpatta'
  );
});

test('CompareLocationsScreen renders cleanly in Node SSR without window errors', () => {
  const html = renderToStaticMarkup(
    React.createElement(TlcProvider, null, React.createElement(CompareLocationsScreen))
  );
  assert.ok(html.includes('Compare Pune Commercial Locations'));
  assert.ok(html.includes('Kharadi'));
  assert.ok(html.includes('Baner'));
  assert.ok(html.includes('Hinjewadi'));
  assert.ok(html.includes('Copy Comparison Link'));
});
