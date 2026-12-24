import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { createTlcApiApp, type TlcServerDeps } from '../server/app.js';
import {
  FLEX_DESK_CODE,
  FLEX_DESK_TARGET_ID,
  SERVICE_DESK_CODE,
  SERVICE_TRACKS,
  resolveDeskEnquiryTarget,
} from '../src/utils/deskEnquiryTargets.js';
import { publicDetailMap } from '../src/utils/publicDetailDiscovery.js';
import { matchesPublicSearch } from '../src/utils/publicPropertySearch.js';
import {
  ArchiveStatus,
  AvailabilityStatus,
  InventoryTab,
  UserRole,
  VerificationStatus,
  type PropertyEnquiry,
  type PropertyItem,
} from '../src/types/tlc.js';
import type { AuthenticatedPrincipal } from '../server/roles.js';

const read = (rel: string) => readFileSync(new URL('../' + rel, import.meta.url), 'utf8');

const activeClient: AuthenticatedPrincipal = {
  id: 'client-dev02-p002',
  role: UserRole.CLIENT,
  status: 'Active',
  tokenVerified: true,
  email: 'client@example.invalid',
  name: 'Synthetic Client',
  phone: '9822012345',
  division: 'Commercial',
  authProvider: 'email',
};

test('resolveDeskEnquiryTarget allowlists Flex and all 15 Commercial Service tracks with server-owned titles', () => {
  const flex = resolveDeskEnquiryTarget(FLEX_DESK_TARGET_ID, FLEX_DESK_CODE, 'Pune');
  assert.deepEqual(flex, {
    propertyId: 'flex-desk-request',
    propertyCode: 'TLC-FLEX',
    projectName: 'TLC Flex & Managed Office Desk',
    location: 'Pune',
  });

  assert.equal(SERVICE_TRACKS.length, 15);
  assert.ok(SERVICE_TRACKS.some((t) => t.category === 'Architecture & Turnkey Design'));
  assert.ok(SERVICE_TRACKS.some((t) => t.category === 'Construction & Base-Build'));
  assert.ok(SERVICE_TRACKS.some((t) => t.category === 'Tax, RERA & Valuation'));
  assert.ok(SERVICE_TRACKS.some((t) => t.category === 'Security & Surveillance'));
  assert.ok(SERVICE_TRACKS.some((t) => t.category === 'Signage & Branding'));
  assert.ok(SERVICE_TRACKS.some((t) => t.category === 'Media & 3D Walkthroughs'));
  assert.ok(SERVICE_TRACKS.some((t) => t.category === 'Managed Offices & Turnkey Suites'));

  for (const track of SERVICE_TRACKS) {
    const resolved = resolveDeskEnquiryTarget(track.id, SERVICE_DESK_CODE, 'Mumbai');
    assert.ok(resolved);
    assert.equal(resolved.propertyId, track.id);
    assert.equal(resolved.propertyCode, SERVICE_DESK_CODE);
    assert.equal(resolved.projectName, `Service Quote: ${track.title}`);
    assert.equal(resolved.location, 'Mumbai');
  }

  assert.equal(resolveDeskEnquiryTarget('track-fitout', SERVICE_DESK_CODE, 'UnknownCity')?.location, 'Pune / Mumbai');
  assert.equal(resolveDeskEnquiryTarget('track-forged', SERVICE_DESK_CODE, 'Pune'), null);
  assert.equal(resolveDeskEnquiryTarget(FLEX_DESK_TARGET_ID, SERVICE_DESK_CODE, 'Pune'), null);
  assert.equal(resolveDeskEnquiryTarget('track-fitout', FLEX_DESK_CODE, 'Pune'), null);
});

test('POST /api/enquiries routes Flex and Commercial Service enquiries securely and rejects invalid requests', async () => {
  const created: PropertyEnquiry[] = [];
  let principal: AuthenticatedPrincipal | null = null;
  const deps = {
    config: { isProduction: false, resolvedAllowedOrigins: [] },
    authService: { verifyAccessToken: async () => principal },
    db: {
      getPropertyByIdOrCode: async () => null,
      listProjects: async () => [],
      listProperties: async () => [],
      createEnquiry: async (enquiry: PropertyEnquiry) => {
        created.push(enquiry);
        return enquiry;
      },
    },
    masterSheet: {
      confirmedInventoryCodes: async () => new Set<string>(),
    },
  } as unknown as TlcServerDeps;

  const server = createTlcApiApp(deps).listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const addr = server.address();
    assert.ok(addr && typeof addr !== 'string');
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    const unauth = await fetch(`${baseUrl}/api/enquiries`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        propertyId: FLEX_DESK_TARGET_ID,
        propertyCode: FLEX_DESK_CODE,
        message: 'Need 15 desks in Kharadi',
        contactConsent: true,
      }),
    });
    assert.equal(unauth.status, 401);

    principal = activeClient;
    const noConsent = await fetch(`${baseUrl}/api/enquiries`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer synthetic' },
      body: JSON.stringify({
        propertyId: FLEX_DESK_TARGET_ID,
        propertyCode: FLEX_DESK_CODE,
        message: 'Need 15 desks in Kharadi',
        contactConsent: false,
      }),
    });
    assert.equal(noConsent.status, 400);

    const forged = await fetch(`${baseUrl}/api/enquiries`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer synthetic' },
      body: JSON.stringify({
        propertyId: 'arbitrary-forged-id',
        propertyCode: 'TLC-FORGED',
        message: 'Should fail closed',
        contactConsent: true,
      }),
    });
    assert.equal(forged.status, 404);

    const flexRes = await fetch(`${baseUrl}/api/enquiries`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer synthetic',
        'Idempotency-Key': 'flex-retry-key-0001',
      },
      body: JSON.stringify({
        kind: 'Site Visit',
        propertyId: FLEX_DESK_TARGET_ID,
        propertyCode: FLEX_DESK_CODE,
        projectName: 'Forged Client Name',
        location: 'Pune',
        message: 'Flex Coworking (Managed Office, 25 seats)',
        contactConsent: true,
      }),
    });
    assert.equal(flexRes.status, 201);
    const flexJson = (await flexRes.json()) as { ok: boolean; enquiry: PropertyEnquiry };
    assert.equal(flexJson.ok, true);
    assert.equal(flexJson.enquiry.propertyId, FLEX_DESK_TARGET_ID);
    assert.equal(flexJson.enquiry.propertyCode, FLEX_DESK_CODE);
    assert.equal(flexJson.enquiry.projectName, 'TLC Flex & Managed Office Desk');

    const svcRes = await fetch(`${baseUrl}/api/enquiries`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer synthetic',
        'Idempotency-Key': 'svc-retry-key-0001',
      },
      body: JSON.stringify({
        kind: 'Property Enquiry',
        propertyId: 'track-architecture',
        propertyCode: SERVICE_DESK_CODE,
        projectName: 'Forged Service Title',
        location: 'Pune',
        message: 'Architecture & Turnkey Design · 4500 sq.ft.',
        contactConsent: true,
      }),
    });
    assert.equal(svcRes.status, 201);
    const svcJson = (await svcRes.json()) as { ok: boolean; enquiry: PropertyEnquiry };
    assert.equal(svcJson.ok, true);
    assert.equal(svcJson.enquiry.propertyId, 'track-architecture');
    assert.equal(svcJson.enquiry.propertyCode, SERVICE_DESK_CODE);
    assert.equal(svcJson.enquiry.projectName, 'Service Quote: Commercial Architecture & Workplace Design');
    assert.equal(created.length, 2);
  } finally {
    server.close();
  }
});

test('publicDetailMap snaps exact building coordinates to approximate ~500m zone', () => {
  const listing: PropertyItem = {
    id: 'prop-map-1',
    propertyCode: 'CLI-1001',
    portfolio: 'Commercial',
    tab: InventoryTab.OFFICE_LEASE,
    projectName: 'EON IT Park',
    location: 'Kharadi',
    propertyType: 'Office',
    transactionType: 'Lease',
    carpetAreaSqFt: 2500,
    builtUpAreaSqFt: 3200,
    priceOrRent: 250000,
    priceMode: 'public',
    furnishing: 'Furnished',
    floor: '5',
    availabilityStatus: AvailabilityStatus.AVAILABLE,
    verificationStatus: VerificationStatus.VERIFIED,
    approvalStatus: 'Approved',
    archiveStatus: ArchiveStatus.ACTIVE,
    source: 'TLC Verified Inventory',
    ownerName: 'TLC Protected Owner',
    ownerPhone: '',
    unitNumber: '',
    remarks: '',
    googleMapsUrl: 'https://www.google.com/maps/search/?api=1&query=18.551234,73.948765',
    lastUpdated: '2026-12-20',
  };

  const result = publicDetailMap(listing, [listing], null);
  assert.ok(result);
  assert.equal(result.kind, 'recorded');
  assert.ok(result.url.includes('18.55%2C73.95'));
  assert.equal(result.url.includes('18.551234'), false);
  assert.equal(result.url.includes('73.948765'), false);
  assert.match(result.label, /Approximate/i);
});

test('expanded Pune search aliases match spelling and corridor variants', () => {
  assert.equal(matchesPublicSearch('koregaonpark office', ['Koregaon Park', 'Office']), true);
  assert.equal(matchesPublicSearch('koregoan office', ['Koregaon Park', 'Office']), true);
  assert.equal(matchesPublicSearch('pcmc warehouse', ['Pimpri Chinchwad', 'Warehouse']), true);
  assert.equal(matchesPublicSearch('banerroad office', ['Baner Road', 'Office']), true);
  assert.equal(matchesPublicSearch('phursungi office', ['Fursungi', 'Office']), true);
  assert.equal(matchesPublicSearch('mg road shop', ['Mahatma Gandhi Road', 'Shop']), true);
});

test('DEV02 P002 routes, homepage shortcuts, Explore filters, Property actions, Flex capacity & Shorts dark CSS remain intact', () => {
  const storeSource = read('src/store/useTlcStore.ts');
  for (const path of ['/flex', '/services', '/compare', '/saved']) {
    assert.ok(storeSource.includes(`'${path}'`), `Expected ${path} route mapping in useTlcStore.ts`);
  }

  const dashboardSource = read('src/screens/DashboardScreen.tsx');
  assert.match(dashboardSource, /Commercial marketplace &amp; tools/);
  assert.match(dashboardSource, /Flex coworking/);
  assert.match(dashboardSource, /Commercial services/);
  assert.match(dashboardSource, /Compare properties/);

  const exploreSource = read('src/screens/ExploreScreen.tsx');
  assert.match(exploreSource, /Include nearby location belts/);
  assert.match(exploreSource, /Clear search text/);
  assert.match(exploreSource, /Disable nearby location belts/);

  const propertyPageSource = read('src/screens/PropertyDetailPage.tsx');
  assert.match(propertyPageSource, /toggleShortlist\(property\.id\)/);
  assert.match(propertyPageSource, /toggleCompare\(property\.id\)/);
  assert.match(propertyPageSource, /Explore Commercial Services/);

  const flexSource = read('src/screens/FlexCoworkingScreen.tsx');
  assert.match(flexSource, /isPublicDiscoveryRow\(p\)/);
  assert.match(flexSource, /p\.workstations < seatsNeeded/);
  assert.match(flexSource, /p\.furnishing \|\| ''/);

  const drawerSource = read('src/components/PropertyDetailDrawer.tsx');
  assert.match(drawerSource, /publicDetailMap\(property,\s*properties,\s*inventoryLoadError\)/);
  assert.match(drawerSource, /isStaff\s*\?\s*\(property\.googleMapsUrl/);
  assert.match(drawerSource, /mapsLabel=\{mapsLabel\}/);

  assert.match(propertyPageSource, /min-h-11 items-center gap-1 font-semibold/);
  assert.match(propertyPageSource, /focus-visible:outline-\[#E96932\]/);

  const shortsCss = read('src/features/shorts/shortsFeed.css');
  assert.match(shortsCss, /\.dark \.tlc-shorts/);
});
