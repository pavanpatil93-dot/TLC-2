import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import express from 'express';
import {
  ArchiveStatus,
  AvailabilityStatus,
  FurnishingType,
  InventoryTab,
  StandardTransactionType,
  UserRole,
  VerificationStatus,
  type BrokerProfile,
  type PropertyItem,
} from '../src/types/tlc.js';
import { createTlcApiApp, type TlcServerDeps } from '../server/app.js';
import type { AuthenticatedPrincipal } from '../server/roles.js';
import {
  evaluateBrokerListingQuota,
  resolveBrokerAccountListingLimit,
} from '../server/brokerQuota.js';
import {
  buildOwnPropertiesCsv,
  sanitizeCsvCell,
  selectOwnExportableProperties,
} from '../server/propertyExport.js';
import {
  createDeveloperPortalRouter,
  createInMemoryDeveloperPortalStore,
  type DeveloperPortalPrincipal,
  type DeveloperProjectSummary,
} from '../server/developerPortalRoute.js';

function makeCommercialListing(
  id: string,
  submittedById: string,
  overrides: Partial<PropertyItem> = {},
): PropertyItem {
  return {
    id,
    propertyCode: `TLC-${id}`,
    portfolio: 'Commercial',
    tab: InventoryTab.OFFICE_LEASE,
    transactionType: StandardTransactionType.LEASE,
    propertyType: 'Office',
    projectName: 'WTC Pune',
    location: 'Kharadi',
    carpetAreaSqFt: 1500,
    builtUpAreaSqFt: 2000,
    priceOrRent: 140000,
    furnishing: FurnishingType.FURNISHED,
    archiveStatus: ArchiveStatus.ACTIVE,
    availabilityStatus: AvailabilityStatus.AVAILABLE,
    verificationStatus: VerificationStatus.VERIFIED,
    approvalStatus: 'Approved',
    submittedById,
    images: [],
    createdAt: '2026-12-20T00:00:00Z',
    updatedAt: '2026-12-24T00:00:00Z',
    ...overrides,
  };
}

function makeBrokerProfile(overrides: Partial<BrokerProfile> = {}): BrokerProfile {
  return {
    id: 'BRK-P009-1',
    name: 'Verified Partner',
    company: 'Kharadi Commercial LLP',
    phone: '9822012345',
    whatsappPhone: '9822012345',
    email: 'partner@broker.test',
    reraNumber: 'A52100001122',
    segments: ['Commercial'],
    directorySheet: 'Commercial Brokers',
    workingLocations: ['Kharadi'],
    specializations: ['Office Leasing'],
    associatedProjects: ['WTC Pune'],
    contactSharingEnabled: true,
    verificationStatus: 'Verified',
    accessStatus: 'Active',
    claimStatus: 'Approved',
    claimedByAccountId: 'acct-broker-pro',
    membershipTier: 'Pro',
    dataSource: 'Broker Registration',
    createdAt: '2026-12-20',
    updatedAt: '2026-12-24',
    ...overrides,
  };
}

test('P1-01: resolveBrokerAccountListingLimit honors Verified+Active Basic (100) and Pro (250) tiers and fails closed otherwise', () => {
  const profiles: BrokerProfile[] = [
    makeBrokerProfile({
      id: 'BRK-BASIC',
      claimedByAccountId: 'acct-basic',
      verificationStatus: 'Verified',
      accessStatus: 'Active',
      membershipTier: 'Basic',
    }),
    makeBrokerProfile({
      id: 'BRK-PRO',
      claimedByAccountId: 'acct-pro',
      verificationStatus: 'Verified',
      accessStatus: 'Active',
      membershipTier: 'Pro',
    }),
    makeBrokerProfile({
      id: 'BRK-UNVERIFIED',
      claimedByAccountId: 'acct-unverified',
      verificationStatus: 'Pending Verification',
      accessStatus: 'Active',
      membershipTier: 'Pro',
    }),
  ];

  assert.equal(resolveBrokerAccountListingLimit(profiles, 'acct-basic', 50), 100);
  assert.equal(resolveBrokerAccountListingLimit(profiles, 'acct-pro', 50), 250);
  assert.equal(resolveBrokerAccountListingLimit(profiles, 'acct-unverified', 50), 50);
  assert.equal(resolveBrokerAccountListingLimit(profiles, 'acct-unknown', 50), 50);

  const basicListings = Array.from({ length: 55 }, (_, i) =>
    makeCommercialListing(`b-${i}`, 'acct-basic'),
  );
  const quota = evaluateBrokerListingQuota(
    basicListings,
    'acct-basic',
    1,
    resolveBrokerAccountListingLimit(profiles, 'acct-basic', 50),
  );
  assert.equal(quota.activeCount, 55);
  assert.equal(quota.freeLimit, 100);
  assert.equal(quota.remaining, 45);
  assert.equal(quota.allowed, true);
});

test('P1-05 Part A: Own-only property export sanitizes CSV formulas, enforces strict account isolation, and honors Basic/Pro quota on /api/properties/mine', async () => {
  assert.equal(sanitizeCsvCell('=CMD|calc'), `"'=CMD|calc"`);
  assert.equal(sanitizeCsvCell('+SUM(A1:A2)'), `"'+SUM(A1:A2)"`);

  const listings: PropertyItem[] = [
    ...Array.from({ length: 52 }, (_, i) =>
      makeCommercialListing(`pro-${i}`, 'acct-broker-pro', {
        projectName: i === 0 ? '=EVIL_FORMULA()' : 'WTC Pune',
        unitNumber: i === 0 ? 'Unit 401' : `Unit ${i + 1}`,
      }),
    ),
    makeCommercialListing('other-broker-1', 'acct-broker-other', {
      projectName: 'Secret Other Broker Asset',
      ownerPhone: '9999988888',
    }),
    makeCommercialListing('archived-own', 'acct-broker-pro', {
      archiveStatus: ArchiveStatus.ARCHIVED,
    }),
  ];

  const ownOnly = selectOwnExportableProperties(listings, 'acct-broker-pro');
  assert.equal(ownOnly.length, 52);
  assert.ok(ownOnly.every((item) => item.submittedById === 'acct-broker-pro'));
  const csvSample = buildOwnPropertiesCsv(ownOnly.slice(0, 2));
  assert.match(csvSample, /"'=EVIL_FORMULA\(\)"/);
  assert.doesNotMatch(csvSample, /Secret Other Broker Asset/);

  const audits: Array<Record<string, unknown>> = [];
  const principals: Record<string, AuthenticatedPrincipal> = {
    'broker-pro': {
      id: 'acct-broker-pro',
      email: 'pro@broker.test',
      name: 'Pro Broker',
      phone: '9822012345',
      role: UserRole.BROKER,
      status: 'Active',
      division: 'External Portal',
      authProvider: 'email',
      tokenVerified: true,
    },
    'client-1': {
      id: 'acct-client-1',
      email: 'client@test.local',
      name: 'Client User',
      phone: '9822099998',
      role: UserRole.CLIENT,
      status: 'Active',
      division: 'External Portal',
      authProvider: 'email',
      tokenVerified: true,
    },
  };

  const app = createTlcApiApp({
    config: { isProduction: false, resolvedAllowedOrigins: [] },
    authService: {
      verifyAccessToken: async (token: string) => principals[token] ?? null,
    },
    db: {
      isConfigured: () => true,
      listProperties: async () => listings.map((p) => structuredClone(p)),
      listBrokerProfiles: async () => [makeBrokerProfile()],
      recordAuditLog: async (entry: Record<string, unknown>) => {
        audits.push(entry);
      },
    },
    masterSheet: {
      isConfigured: () => false,
      isAuthorizedSheet: () => false,
    },
  } as unknown as TlcServerDeps);

  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const addr = server.address() as { port: number };
  const base = `http://127.0.0.1:${addr.port}`;

  try {
    // 1. Anonymous & Client blocked
    assert.equal((await fetch(`${base}/api/properties/mine/export`)).status, 401);
    assert.equal(
      (await fetch(`${base}/api/properties/mine/export`, { headers: { authorization: 'Bearer client-1' } })).status,
      403,
    );

    // 2. Pro broker /api/properties/mine returns 250 quota limit (52 used -> 198 remaining, allowed: true)
    const mineRes = await fetch(`${base}/api/properties/mine`, {
      headers: { authorization: 'Bearer broker-pro' },
    });
    assert.equal(mineRes.status, 200);
    const mineJson = (await mineRes.json()) as {
      quota: { activeCount: number; freeLimit: number; remaining: number; allowed: boolean };
    };
    assert.equal(mineJson.quota.activeCount, 52);
    assert.equal(mineJson.quota.freeLimit, 250);
    assert.equal(mineJson.quota.remaining, 198);
    assert.equal(mineJson.quota.allowed, true);

    // 3. Broker CSV export downloads strictly own properties & neutralizes formula injection
    const csvRes = await fetch(`${base}/api/properties/mine/export`, {
      headers: { authorization: 'Bearer broker-pro' },
    });
    assert.equal(csvRes.status, 200);
    assert.match(csvRes.headers.get('content-type') || '', /text\/csv/i);
    assert.match(csvRes.headers.get('x-robots-tag') || '', /noindex/i);
    const csvText = await csvRes.text();
    assert.match(csvText, /"'=EVIL_FORMULA\(\)"/);
    assert.doesNotMatch(csvText, /Secret Other Broker Asset/);

    // 4. JSON mode returns count + filename + records audit event
    const jsonRes = await fetch(`${base}/api/properties/mine/export?format=json`, {
      headers: { authorization: 'Bearer broker-pro' },
    });
    assert.equal(jsonRes.status, 200);
    const jsonBody = (await jsonRes.json()) as { ok: boolean; count: number; filename: string };
    assert.equal(jsonBody.ok, true);
    assert.equal(jsonBody.count, 52);
    assert.match(jsonBody.filename, /^tlc-my-properties-\d{4}-\d{2}-\d{2}\.csv$/);
    assert.ok(audits.some((a) => a.action === 'ACCOUNT_OWN_PROPERTIES_EXPORTED'));
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('P1-05 Part B: Developer broker-database export enforces >90% readiness, disables paid downloads, and requires Super Admin approval', async () => {
  const store = createInMemoryDeveloperPortalStore();
  let principal: DeveloperPortalPrincipal | null = null;
  const projects: DeveloperProjectSummary[] = [
    {
      id: 'prj-ready',
      officialName: 'Gera Imperium Alpha',
      division: 'Commercial',
      locality: 'Kharadi',
      developerName: 'Gera Developments',
      reraNumber: 'P52100015242',
      areaRange: '229 - 2,040 sq.ft',
      priceRange: '₹95 - ₹115 / sq.ft',
      configurationsSummary: 'Grade A Offices',
      developerStockStatus: 'Available',
      publicationState: 'Published',
      submittedById: 'dev-ready',
    },
    {
      id: 'prj-incomplete',
      officialName: 'Partial Tower',
      division: 'Commercial',
      locality: 'Baner',
      developerStockStatus: 'Available',
      publicationState: 'Published',
      submittedById: 'dev-incomplete',
    },
  ];
  await store.saveProjectContacts({
    projectId: 'prj-ready',
    actorId: 'dev-ready',
    expectedRevision: 0,
    soldOutTlcRouting: false,
    contacts: [{ id: 'c1', name: 'Sourcing Head', role: 'Sourcing manager', phone: '9822011223' }],
  });

  const app = express();
  app.use(express.json());
  app.use(
    '/api/developer',
    createDeveloperPortalRouter({
      store,
      getPrincipal: () => principal,
      listProjects: async () => projects,
      getProjectById: async (id) => projects.find((p) => p.id === id) ?? null,
    }),
  );

  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const addr = server.address() as { port: number };
  const base = `http://127.0.0.1:${addr.port}`;

  try {
    // 1. Incomplete developer blocked (<90%)
    principal = {
      userId: 'dev-incomplete',
      name: 'Partial Dev',
      role: UserRole.DEVELOPER,
      status: 'Active',
      tokenVerified: true,
    };
    const lowReq = await fetch(`${base}/api/developer/broker-export/requests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        packageCode: 'VERIFIED_CP_ROSTER_EXPORT',
        targetLocalities: ['Baner'],
        businessPurpose: 'Launching new commercial tower channel partner drive',
      }),
    });
    assert.equal(lowReq.status, 403);
    assert.equal(((await lowReq.json()) as { code: string }).code, 'COMPLETENESS_BELOW_THRESHOLD');

    // 2. Complete developer (>90%) can submit export review request while paid download stays strictly disabled
    principal = {
      userId: 'dev-ready',
      name: 'Gera Lead',
      company: 'Gera Developments',
      phone: '9822000011',
      email: 'lead@gera.test',
      reraNumber: 'P52100015242',
      role: UserRole.DEVELOPER,
      status: 'Active',
      tokenVerified: true,
    };
    const statusRes = await fetch(`${base}/api/developer/broker-export/status`);
    assert.equal(statusRes.status, 200);
    const statusJson = (await statusRes.json()) as {
      data: { paidServicesEnabled: boolean; paidExportEnabled: boolean; eligibility: { eligible: boolean } };
    };
    assert.equal(statusJson.data.paidServicesEnabled, false);
    assert.equal(statusJson.data.paidExportEnabled, false);
    assert.equal(statusJson.data.eligibility.eligible, true);

    const createReq = await fetch(`${base}/api/developer/broker-export/requests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        packageCode: 'VERIFIED_CP_ROSTER_EXPORT',
        targetLocalities: ['Kharadi', 'Viman Nagar'],
        segments: ['Commercial'],
        businessPurpose: 'Channel partner empanelment drive for Gera Imperium Alpha',
      }),
    });
    assert.equal(createReq.status, 201);
    const reqJson = (await createReq.json()) as {
      data: { request: { id: string; status: string; paidExportEnabled: boolean } };
    };
    assert.equal(reqJson.data.request.status, 'Pending Super Admin Approval');
    assert.equal(reqJson.data.request.paidExportEnabled, false);

    // 3. Direct paid download fails closed during beta
    const downloadAttempt = await fetch(`${base}/api/developer/broker-export/download`, { method: 'POST' });
    assert.equal(downloadAttempt.status, 403);
    assert.equal(((await downloadAttempt.json()) as { code: string }).code, 'PAID_EXPORT_DISABLED');

    // 4. Developer cannot self-approve; Super Admin approves (still awaiting paid activation)
    const devApprove = await fetch(`${base}/api/developer/broker-export/requests/${reqJson.data.request.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision: 'Approved', reason: 'Self attempt' }),
    });
    assert.equal(devApprove.status, 403);

    principal = {
      userId: 'super-admin-1',
      name: 'TLC Super Admin',
      role: UserRole.SUPER_ADMIN,
      status: 'Active',
      tokenVerified: true,
    };
    const adminApprove = await fetch(`${base}/api/developer/broker-export/requests/${reqJson.data.request.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision: 'Approved', reason: 'Verified >90% developer readiness' }),
    });
    assert.equal(adminApprove.status, 200);
    const approvedJson = (await adminApprove.json()) as {
      data: { request: { status: string; paidExportEnabled: boolean } };
    };
    assert.equal(approvedJson.data.request.status, 'Approved (Awaiting Paid Activation)');
    assert.equal(approvedJson.data.request.paidExportEnabled, false);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('P1-05 UI wiring: MyListingsScreen exposes own-property CSV export and DeveloperPartnerPortalPanel exposes Beta-Gated Broker Export', async () => {
  const [myListings, devPanel] = await Promise.all([
    readFile(new URL('../src/screens/MyListingsScreen.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/components/DeveloperPartnerPortalPanel.tsx', import.meta.url), 'utf8'),
  ]);
  assert.match(myListings, /exportMyPropertiesCsv/);
  assert.match(myListings, /Export My Listings \(CSV\)/);
  assert.match(devPanel, /getDeveloperBrokerExportStatus/);
  assert.match(devPanel, /requestDeveloperBrokerExport/);
  assert.match(devPanel, /Paid Export Disabled/);
});
