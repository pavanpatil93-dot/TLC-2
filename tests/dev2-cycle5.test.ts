import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { canAccessRoute } from '../src/utils/permissions.ts';
import { createShortsFeedController } from '../src/features/shorts/shortsFeedController.mjs';
import { buildPublicGeography, type GeographyGroup } from '../src/utils/publicGeography.ts';
import { matchesPublicSearch } from '../src/utils/publicPropertySearch.ts';
import {
  buildApproximateMapUrl,
  buildRecordedPlot,
  toApproximateCoordinates,
} from '../src/utils/geoMap.ts';
import {
  buildFlexEnquiryPayload,
  buildFlexWhatsAppUrl,
  buildServiceEnquiryPayload,
  buildServiceWhatsAppUrl,
  normalizeIndianMobileDigits,
} from '../src/utils/flexServiceEnquiry.ts';
import { UserRole } from '../src/types/tlc.ts';

test('DEV2 public routes are accessible to Guest while internal CRM/upload remain restricted', () => {
  const publicRoutes = ['dashboard', 'explore', 'projects', 'flex', 'shorts', 'services', 'saved'] as const;
  for (const r of publicRoutes) {
    assert.equal(canAccessRoute('Guest', r), true, `Expected Guest access for ${r}`);
  }
  const restrictedRoutes = ['crm', 'upload', 'pipeline'] as const;
  for (const r of restrictedRoutes) {
    assert.equal(canAccessRoute('Guest', r), false, `Expected Guest blocked for ${r}`);
  }
});

test('ShortsFeedController lifecycle transitions cleanly from idle and supports cancel()', async () => {
  const controller = createShortsFeedController(async () => ({ items: [], nextCursor: null }));
  assert.equal(controller.getSnapshot().status, 'idle');
  await controller.refresh();
  assert.notEqual(controller.getSnapshot().status, 'idle');
  controller.cancel();
});

test('GeographicDiscovery buildPublicGeography returns empty summary safely when no coordinates exist', () => {
  const summary = buildPublicGeography([], [], []);
  assert.deepEqual(summary.groups, []);
  assert.deepEqual(summary.markets, []);
  assert.equal(summary.recordedCount, 0);
});

test('DEV2 public search supports curated locality aliases without matching unrelated markets', () => {
  assert.equal(matchesPublicSearch('KP office', ['Koregaon Park','Office']), true);
  assert.equal(matchesPublicSearch('BKC', ['Bandra Kurla Complex']), true);
  assert.equal(matchesPublicSearch('Hinjawadi', ['Hinjewadi']), true);
  assert.equal(matchesPublicSearch('KP-123', ['KP-123']), true);
  assert.equal(matchesPublicSearch('yerwada office', ['Yerawada', 'Office']), true);
  assert.equal(matchesPublicSearch('pimpri warehouse', ['PCMC', 'Warehouse']), true);
  assert.equal(matchesPublicSearch('vimannagar retail', ['Viman Nagar', 'Retail']), true);
  assert.equal(matchesPublicSearch('KP office', ['Kharadi','Office']), false);
  assert.equal(matchesPublicSearch('KP warehouse', ['Koregaon Park','Office']), false);
});

test('DEV2 approximate-pin map snaps exact building coordinates and blocks unverified/conflicting map links', () => {
  const exact = { latitude: 18.551234, longitude: 73.948765 };
  const approx = toApproximateCoordinates(exact);
  assert.deepEqual(approx, { latitude: 18.55, longitude: 73.95 });

  const recordedGroup: GeographyGroup = {
    key: 'canonical:prj-1:Kharadi',
    name: 'EON IT Park',
    market: 'Kharadi',
    items: [],
    locationStatus: 'recorded',
    coordinates: exact,
  };
  const approxUrl = buildApproximateMapUrl(recordedGroup);
  assert.ok(approxUrl && approxUrl.includes('18.55%2C73.95'));
  assert.equal(approxUrl?.includes('18.551234'), false);

  const plot = buildRecordedPlot([recordedGroup]);
  assert.equal(plot.length, 1);
  assert.equal(plot[0].approximate, true);
  assert.deepEqual(plot[0].approximateCoordinates, approx);

  assert.equal(
    buildApproximateMapUrl({ ...recordedGroup, locationStatus: 'conflicting' }),
    null
  );
  assert.equal(
    buildApproximateMapUrl({ ...recordedGroup, locationStatus: 'unreviewed' }),
    null
  );
  assert.equal(
    buildApproximateMapUrl({ ...recordedGroup, locationStatus: 'missing' }),
    null
  );
});

test('DEV2 Flex and Services enquiry builders normalize mobile digits and preserve /api/enquiries contract', () => {
  assert.equal(normalizeIndianMobileDigits('+91 98200 12345'), '9820012345');
  assert.equal(normalizeIndianMobileDigits('12345'), null);

  const flexPayload = buildFlexEnquiryPayload({
    space: null,
    typeFilter: 'Private Cabin',
    seatsNeeded: '25',
    preferredDate: '2026-12-25',
    accountId: 'acc-1',
    accountRole: UserRole.CLIENT,
    requesterName: 'Aarav Shah',
    requesterPhone: '9820012345',
    contactConsent: true,
  });
  assert.equal(flexPayload.kind, 'Site Visit');
  assert.equal(flexPayload.propertyId, 'flex-desk-request');
  assert.equal(flexPayload.propertyCode, 'TLC-FLEX');
  assert.equal(flexPayload.contactConsent, true);
  assert.match(flexPayload.message, /Private Cabin, 25 seats/);

  const servicePayload = buildServiceEnquiryPayload({
    trackId: 'track-fitout',
    trackTitle: 'Turnkey Commercial Fit-Out & Interiors',
    trackCategory: 'Fit-Out & Interiors',
    city: 'Pune',
    areaSqft: '4200',
    associatedProperty: null,
    accountId: 'acc-1',
    accountRole: UserRole.CLIENT,
    companyName: 'Acme Tech',
    contactPhone: '9820012345',
    contactConsent: true,
  });
  assert.equal(servicePayload.kind, 'Property Enquiry');
  assert.equal(servicePayload.propertyId, 'track-fitout');
  assert.equal(servicePayload.propertyCode, 'TLC-SERVICE');
  assert.equal(servicePayload.location, 'Pune');
  assert.equal(servicePayload.contactConsent, true);

  assert.match(
    buildFlexWhatsAppUrl({ space: null, typeFilter: 'All', seatsNeeded: '10' }),
    /^https:\/\/wa\.me\/919766880099\?text=/
  );
  assert.match(
    buildServiceWhatsAppUrl({
      trackTitle: 'Legal',
      trackCategory: 'Legal & Due Diligence',
      city: 'Pune',
      areaSqft: '1500',
    }),
    /^https:\/\/wa\.me\/919766880099\?text=/
  );
});

test('DEV2 ShortsScreen preserves /api/public/shorts/status availability gate and canonical fallback', () => {
  const shortsSource = readFileSync(new URL('../src/screens/ShortsScreen.tsx', import.meta.url), 'utf8');
  assert.match(shortsSource, /\/api\/public\/shorts\/status/);
  assert.match(shortsSource, /Video publication is not available yet\./);
  assert.match(shortsSource, /Retry video availability/);
  assert.match(shortsSource, /available === true \? \(\s*<ShortsFeed/);
  assert.match(shortsSource, /openPropertyPage\(found \?\? slug\)/);
  assert.match(shortsSource, /openProjectPage\(found \?\? slug\)/);
});
