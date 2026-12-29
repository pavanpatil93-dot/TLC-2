import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  buildGoogleMapsMultiStopUrl,
  buildSiteVisitSchedule,
  buildSiteVisitWhatsAppItinerary,
  orderSiteVisitStops,
} from '../src/utils/siteVisitPlanner.js';
import { TlcProvider } from '../src/store/useTlcStore.js';
import { SiteVisitPlannerScreen } from '../src/screens/SiteVisitPlannerScreen.js';

test('orderSiteVisitStops orders Pune stops by nearest-neighbor to prevent zig-zagging', () => {
  const ordered = orderSiteVisitStops([
    {
      id: 'stop-kharadi',
      title: 'World Trade Center Pune',
      locality: 'Kharadi',
      ownerName: 'Secret Owner',
      ownerPhone: '9876543210',
      unitNumber: 'A-1002',
    },
    {
      id: 'stop-baner',
      title: 'Solitaire Business Hub',
      locality: 'Baner',
      brokerPhone: '9123456789',
    },
    {
      id: 'stop-viman',
      title: 'Panchshil Tech Park',
      locality: 'Viman Nagar',
      tenantBrandPrivate: 'Hidden Corp',
    },
  ]);

  assert.deepEqual(
    ordered.map((s) => s.locality),
    ['Kharadi', 'Viman Nagar', 'Baner']
  );

  // Ensure vault fields are strictly stripped
  const raw = JSON.stringify(ordered);
  assert.equal(raw.includes('Secret Owner'), false);
  assert.equal(raw.includes('9876543210'), false);
  assert.equal(raw.includes('A-1002'), false);
  assert.equal(raw.includes('9123456789'), false);
  assert.equal(raw.includes('Hidden Corp'), false);
});

test('buildSiteVisitSchedule rolls arrival/departure times accurately across hours', () => {
  const ordered = orderSiteVisitStops([
    { id: 's1', title: 'Tower A', locality: 'Kharadi', areaLabel: '2,000 sq.ft', priceLabel: '₹1.8L/mo' },
    { id: 's2', title: 'Tower B', locality: 'Viman Nagar', areaLabel: '2,500 sq.ft', priceLabel: '₹2.1L/mo' },
  ]);

  const schedule = buildSiteVisitSchedule(ordered, {
    visitDate: '2026-12-30',
    startTimeHHMM: '10:30',
    minutesPerStop: 45,
    travelBufferMinutes: 25,
  });

  assert.equal(schedule[0].stopNumber, 1);
  assert.equal(schedule[0].arrivalTime, '10:30');
  assert.equal(schedule[0].departureTime, '11:15');
  assert.equal(schedule[1].stopNumber, 2);
  assert.equal(schedule[1].arrivalTime, '11:40');
  assert.equal(schedule[1].departureTime, '12:25');

  const mapsUrl = buildGoogleMapsMultiStopUrl(ordered);
  assert.ok(mapsUrl.startsWith('https://www.google.com/maps/dir/'));
  assert.ok(mapsUrl.includes('Tower%20A'));
  assert.ok(mapsUrl.includes('Tower%20B'));

  const wa = buildSiteVisitWhatsAppItinerary(schedule, mapsUrl, '2026-12-30');
  assert.ok(wa.includes('10:30–11:15'));
  assert.ok(wa.includes('11:40–12:25'));
  assert.ok(wa.includes('Google Maps Multi-Stop Route'));
  assert.ok(wa.includes(mapsUrl));
});

test('SiteVisitPlannerScreen renders cleanly in Node SSR without window/localStorage errors', () => {
  const html = renderToStaticMarkup(
    React.createElement(TlcProvider, null, React.createElement(SiteVisitPlannerScreen))
  );
  assert.ok(html.includes('Commercial Site Visit Itinerary &amp; Route Planner'));
  assert.ok(html.includes('Duration Per Inspection'));
  assert.ok(html.includes('Confirm Tour with TLC Advisor'));
});
