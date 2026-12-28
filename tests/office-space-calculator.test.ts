import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  buildMatchingPropertiesUrl,
  calculateOfficeSpaceRequirement,
} from '../src/utils/officeSpaceCalculator.js';
import { TlcProvider } from '../src/store/useTlcStore.js';
import { OfficeSpaceCalculatorScreen } from '../src/screens/OfficeSpaceCalculatorScreen.js';

test('calculateOfficeSpaceRequirement computes accurate area and loading across compact, standard, and spacious presets', () => {
  const compact = calculateOfficeSpaceRequirement({
    workstations: 20,
    density: 'compact',
    executiveCabins: 1,
    conferenceRooms: 1,
    includeReception: true,
    includePantry: false,
    includeServerRoom: false,
    circulationBufferPct: 15,
    loadingPct: 30,
  });
  // base = 20*45 (900) + 130 + 220 + 180 = 1430; circ = round(1430 * 0.15) = 215; net = 1645
  assert.equal(compact.breakdown.workstationsSqft, 900);
  assert.equal(compact.breakdown.cabinsSqft, 130);
  assert.equal(compact.breakdown.meetingRoomsSqft, 220);
  assert.equal(compact.breakdown.commonUtilitySqft, 180);
  assert.equal(compact.breakdown.circulationSqft, 215);
  assert.equal(compact.netCarpetSqft, 1645);
  assert.equal(compact.estimatedBuiltUpSqft, Math.round(1645 * 1.3));
  assert.equal(compact.recommendedMinCarpetSqft, Math.round(1645 * 0.9));
  assert.equal(compact.recommendedMaxCarpetSqft, Math.round(1645 * 1.15));

  const standard = calculateOfficeSpaceRequirement({ workstations: 20, density: 'standard' });
  const spacious = calculateOfficeSpaceRequirement({ workstations: 20, density: 'spacious' });
  assert.ok(standard.netCarpetSqft > compact.breakdown.workstationsSqft);
  assert.ok(spacious.breakdown.workstationsSqft > standard.breakdown.workstationsSqft);
  assert.equal(standard.sqftPerSeat, 60);
  assert.equal(spacious.sqftPerSeat, 80);
});

test('calculateOfficeSpaceRequirement clamps zero, negative, and NaN inputs safely', () => {
  const clamped = calculateOfficeSpaceRequirement({
    workstations: -50,
    executiveCabins: -3,
    conferenceRooms: Number.NaN,
    circulationBufferPct: -20,
    loadingPct: -10,
  });
  assert.equal(clamped.workstations, 0);
  assert.equal(clamped.breakdown.cabinsSqft, 0);
  assert.equal(clamped.breakdown.meetingRoomsSqft, 0);
  assert.equal(clamped.netCarpetSqft, 0);
  assert.equal(clamped.estimatedBuiltUpSqft, 0);
  assert.equal(Number.isNaN(clamped.netCarpetSqft), false);
});

test('buildMatchingPropertiesUrl formats clean office lease query parameters', () => {
  const url = buildMatchingPropertiesUrl('Kharadi', {
    recommendedMinCarpetSqft: 1800,
    recommendedMaxCarpetSqft: 2300,
  });
  assert.equal(
    url,
    '/properties?type=office&txn=lease&locality=kharadi&minArea=1800&maxArea=2300'
  );

  const sanitized = buildMatchingPropertiesUrl('viman-nagar!?', {
    recommendedMinCarpetSqft: 1000,
    recommendedMaxCarpetSqft: 1500,
  });
  assert.equal(
    sanitized,
    '/properties?type=office&txn=lease&locality=viman-nagar&minArea=1000&maxArea=1500'
  );
});

test('OfficeSpaceCalculatorScreen renders cleanly in Node SSR without window errors', () => {
  const html = renderToStaticMarkup(
    React.createElement(TlcProvider, null, React.createElement(OfficeSpaceCalculatorScreen))
  );
  assert.ok(html.includes('Office Space &amp; Seating Calculator'));
  assert.ok(html.includes('Recommended Carpet Area'));
  assert.ok(html.includes('View Matching Pune Offices'));
});
