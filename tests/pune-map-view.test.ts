import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  PUNE_BOUNDS,
  PUNE_MICRO_MARKET_CENTROIDS,
  buildVaultSafeMapPins,
  isValidPuneCoordinate,
  lookupPuneCentroid,
  resolveMapPinCoordinates,
} from '../src/utils/puneMapCoords.js';
import { PuneCommercialMapView } from '../src/components/PuneCommercialMapView.js';

test('resolveMapPinCoordinates accepts valid Pune coords, rejects (0,0) and out-of-bounds, and falls back deterministically', () => {
  assert.equal(isValidPuneCoordinate(18.5515, 73.9472), true);
  assert.equal(isValidPuneCoordinate(0, 0), false);
  assert.equal(isValidPuneCoordinate(28.6139, 77.209), false); // Delhi out of Pune bounds

  const exact = resolveMapPinCoordinates({
    id: 'prop-exact',
    locality: 'Kharadi',
    lat: 18.553,
    lng: 73.949,
  });
  assert.equal(exact.isApproximate, false);
  assert.equal(exact.lat, 18.553);
  assert.equal(exact.lng, 73.949);

  const fallbackZero = resolveMapPinCoordinates({
    id: 'prop-a',
    locality: 'Kharadi',
    lat: 0,
    lng: 0,
  });
  const fallbackSecond = resolveMapPinCoordinates({
    id: 'prop-b',
    locality: 'Kharadi',
    lat: null,
    lng: null,
  });
  assert.equal(fallbackZero.isApproximate, true);
  assert.equal(fallbackSecond.isApproximate, true);
  assert.ok(fallbackZero.lat >= PUNE_BOUNDS.minLat && fallbackZero.lat <= PUNE_BOUNDS.maxLat);
  assert.ok(fallbackZero.lng >= PUNE_BOUNDS.minLng && fallbackZero.lng <= PUNE_BOUNDS.maxLng);
  // Deterministic micro-jitter prevents identical stacking
  assert.notDeepEqual([fallbackZero.lat, fallbackZero.lng], [fallbackSecond.lat, fallbackSecond.lng]);

  // All required Pune/PCMC hubs exist in lookup table
  for (const hub of [
    'kharadi',
    'baner',
    'balewadi',
    'viman nagar',
    'hinjewadi',
    'magarpatta',
    'kalyani nagar',
    'koregaon park',
    'wakad',
    'mundhwa',
    'yerwada',
    'hadapsar',
    'shivajinagar',
    'aundh',
    'pimpri',
    'chinchwad',
    'wagholi',
    'nibm',
    'undri',
    'chakan',
  ]) {
    assert.ok(PUNE_MICRO_MARKET_CENTROIDS[hub], `Missing centroid for ${hub}`);
    assert.ok(lookupPuneCentroid(hub), `lookupPuneCentroid failed for ${hub}`);
  }
});

test('buildVaultSafeMapPins strictly strips owner/CP phone numbers, owner names, and exact unit numbers', () => {
  const pins = buildVaultSafeMapPins([
    {
      id: 'prop-secret-1',
      title: 'Grade-A Office at EON IT Park',
      locality: 'Kharadi',
      lat: 18.5515,
      lng: 73.9472,
      badge: 'Lease',
      priceLabel: '₹1.8L/mo',
      areaLabel: '2,200 sq.ft',
      href: '/property/prop-secret-1',
      imageUrl: 'https://example.com/office.webp',
      ownerName: 'Private Owner',
      ownerPhone: '9876543210',
      owner_name: 'Private Owner Snake',
      owner_phone: '9999988888',
      unitNumber: 'B-904',
      unit_number: 'B-904',
      pocPhone: '9123456789',
      pocName: 'Hidden POC',
      contactPhone: '9111122222',
      contactsVault: { raw: 'classified' },
    },
  ]);

  assert.equal(pins.length, 1);
  const serialized = JSON.stringify(pins[0]);
  assert.equal(serialized.includes('Private Owner'), false);
  assert.equal(serialized.includes('9876543210'), false);
  assert.equal(serialized.includes('9999988888'), false);
  assert.equal(serialized.includes('B-904'), false);
  assert.equal(serialized.includes('9123456789'), false);
  assert.equal(serialized.includes('Hidden POC'), false);
  assert.equal(serialized.includes('classified'), false);
  assert.equal(pins[0].priceLabel, '₹1.8L/mo');
  assert.equal(pins[0].href, '/property/prop-secret-1');
});

test('PuneCommercialMapView renders cleanly in Node SSR without window/document errors', () => {
  const pins = buildVaultSafeMapPins([
    {
      id: 'prj-1',
      title: 'Gera Imperium Alpha',
      locality: 'Kharadi',
      badge: 'Grade A',
      priceLabel: '4 Live Units',
      areaLabel: 'Ready',
      href: '/projects/gera-imperium-alpha-kharadi',
    },
  ]);
  const html = renderToStaticMarkup(
    React.createElement(PuneCommercialMapView, { pins })
  );
  assert.ok(html.includes('Interactive Pune commercial map'));
  assert.ok(html.includes('OpenStreetMap'));
});
