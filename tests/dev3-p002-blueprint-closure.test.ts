import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import http from 'node:http';
import { createTlcApiApp, type TlcServerDeps } from '../server/app.js';
import {
  DEFAULT_BROKER_FREE_LISTING_LIMIT,
  evaluateBrokerListingQuota,
  isCountableActiveBrokerListing,
} from '../server/brokerQuota.js';
import {
  createBrokerageLedgerRouter,
  createInMemoryBrokerageLedgerStore,
  type PersistentDealRecord,
} from '../server/brokerageLedgerRoute.js';
import { calculateJointBrokerSplit } from '../src/utils/brokerageLedger.js';
import {
  formatProjectForWhatsApp,
  formatPropertyForWhatsApp,
  formatShortlistForWhatsApp,
  sanitizeWhatsAppShareText,
} from '../src/utils/whatsapp.js';
import {
  ArchiveStatus,
  AvailabilityStatus,
  FurnishingType,
  InventoryTab,
  UserRole,
  VerificationStatus,
  type DirectoryProject,
  type PropertyItem,
} from '../src/types/tlc.js';

function makeBrokerListing(idx: number, overrides: Partial<PropertyItem> = {}): PropertyItem {
  return {
    id: `prop-brk-${idx}`,
    propertyCode: `LO-BRK-${idx}`,
    portfolio: 'Commercial',
    tab: InventoryTab.OFFICE_LEASE,
    propertyType: 'Office',
    transactionType: 'Lease',
    projectName: 'EON IT Park',
    location: 'Kharadi',
    carpetAreaSqFt: 1200,
    builtUpAreaSqFt: 1650,
    priceOrRent: 95000,
    rent: 95000,
    priceSale: null,
    askingPriceUnit: 'INR',
    priceMode: 'public',
    furnishing: FurnishingType.WARM_SHELL,
    possession: 'Immediate',
    floor: '4th Floor',
    unitNumber: '402',
    ownerName: 'Private Owner',
    ownerPhone: '9822011223',
    source: 'Broker',
    submittedById: 'broker-1',
    submittedByRole: UserRole.BROKER,
    archiveStatus: ArchiveStatus.ACTIVE,
    availabilityStatus: AvailabilityStatus.AVAILABLE,
    verificationStatus: VerificationStatus.PENDING,
    approvalStatus: 'Pending Review',
    images: [],
    lastUpdated: '2026-12-20',
    ...overrides,
  } as PropertyItem;
}

test('TLC-DEV03-P002: 10-free-listing broker limit enforced on POST/PATCH and exposed via /api/properties/mine', async () => {
  assert.equal(DEFAULT_BROKER_FREE_LISTING_LIMIT, 10);

  const rows = new Map<string, PropertyItem>();
  for (let i = 1; i <= 9; i += 1) {
    const p = makeBrokerListing(i);
    rows.set(p.id, p);
  }
  // Drafts and Sold listings do not consume the 10 active free slots
  const draftProp = makeBrokerListing(90, { approvalStatus: 'Draft' });
  const soldProp = makeBrokerListing(91, { availabilityStatus: AvailabilityStatus.SOLD });
  rows.set(draftProp.id, draftProp);
  rows.set(soldProp.id, soldProp);

  assert.equal(isCountableActiveBrokerListing(draftProp), false);
  assert.equal(isCountableActiveBrokerListing(soldProp), false);
  const initialQuota = evaluateBrokerListingQuota([...rows.values()], 'broker-1', 1);
  assert.equal(initialQuota.activeCount, 9);
  assert.equal(initialQuota.remaining, 1);
  assert.equal(initialQuota.allowed, true);

  const app = createTlcApiApp({
    config: { isProduction: false, isVercel: false, resolvedAllowedOrigins: [] },
    authService: {
      verifyAccessToken: async (token: string) =>
        token === 'brk-token'
          ? {
              id: 'broker-1',
              name: 'Broker One',
              email: 'broker1@example.invalid',
              phone: '9822000001',
              role: UserRole.BROKER,
              status: 'Active',
              tokenVerified: true,
            }
          : null,
    },
    db: {
      isConfigured: () => true,
      listProperties: async () => [...rows.values()],
      getPropertyByIdOrCode: async (id: string) => rows.get(id) ?? null,
      createPropertyWithAudit: async (item: PropertyItem, _audit: unknown, companion?: PropertyItem) => {
        rows.set(item.id, structuredClone(item));
        if (companion) rows.set(companion.id, structuredClone(companion));
        return rows.get(item.id);
      },
      commitPropertyChange: async (_old: PropertyItem, next: PropertyItem) => {
        rows.set(next.id, structuredClone(next));
        return rows.get(next.id);
      },
    },
    masterSheet: {
      isConfigured: () => false,
      isAuthorizedSheet: () => false,
      confirmedInventoryCodes: async () => new Set<string>(),
    },
  } as unknown as TlcServerDeps);

  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const addr = server.address() as { port: number };
  const base = `http://127.0.0.1:${addr.port}`;

  try {
    const authHeaders = {
      'Content-Type': 'application/json',
      Authorization: 'Bearer brk-token',
    };

    const basePayload = {
      portfolio: 'Commercial',
      tab: InventoryTab.OFFICE_LEASE,
      propertyType: 'Office',
      transactionType: 'Lease',
      projectName: 'Panchshil Business Park',
      location: 'Viman Nagar',
      carpetAreaSqFt: 1000,
      builtUpAreaSqFt: 1400,
      priceOrRent: 80000,
      rent: 80000,
      furnishing: FurnishingType.WARM_SHELL,
      possession: 'Immediate',
      floor: '5th Floor',
      unitNumber: '501',
      ownerName: 'Owner A',
      ownerPhone: '9822000099',
    };

    // Paired listing (2 slots) when 9 are active must be blocked cleanly (9 + 2 = 11 > 10)
    const pairedOverRes = await fetch(`${base}/api/properties`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        ...basePayload,
        approvalStatus: 'Pending Review',
        secondListing: {
          amount: 15000000,
          possession: 'Immediate',
        },
      }),
    });
    assert.equal(pairedOverRes.status, 403);
    const pairedOverBody = (await pairedOverRes.json()) as { code: string };
    assert.equal(pairedOverBody.code, 'BROKER_FREE_LISTING_LIMIT_REACHED');

    // 10th single active listing succeeds
    const tenthRes = await fetch(`${base}/api/properties`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify(basePayload),
    });
    assert.equal(tenthRes.status, 201);

    // 11th active listing is blocked with 403 BROKER_FREE_LISTING_LIMIT_REACHED
    const eleventhRes = await fetch(`${base}/api/properties`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify(basePayload),
    });
    assert.equal(eleventhRes.status, 403);
    const eleventhBody = (await eleventhRes.json()) as { code: string; quota: { activeCount: number; freeLimit: number } };
    assert.equal(eleventhBody.code, 'BROKER_FREE_LISTING_LIMIT_REACHED');
    assert.equal(eleventhBody.quota.activeCount, 10);
    assert.equal(eleventhBody.quota.freeLimit, 10);

    // Saving as Draft is still permitted even at 10/10 active listings
    const draftRes = await fetch(`${base}/api/properties`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ ...basePayload, approvalStatus: 'Draft' }),
    });
    assert.equal(draftRes.status, 201);

    // Promoting an existing Draft to Pending Review while at 10/10 is blocked
    const promoteDraftRes = await fetch(`${base}/api/properties/${draftProp.id}`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({ priceOrRent: 96000, rent: 96000 }),
    });
    assert.equal(promoteDraftRes.status, 403);
    assert.equal(((await promoteDraftRes.json()) as { code: string }).code, 'BROKER_FREE_LISTING_LIMIT_REACHED');

    // GET /api/properties/mine exposes accurate broker quota
    const mineRes = await fetch(`${base}/api/properties/mine`, {
      headers: { Authorization: 'Bearer brk-token' },
    });
    assert.equal(mineRes.status, 200);
    const mineJson = (await mineRes.json()) as { quota?: { activeCount: number; freeLimit: number; remaining: number } };
    assert.equal(mineJson.quota?.activeCount, 10);
    assert.equal(mineJson.quota?.freeLimit, 10);
    assert.equal(mineJson.quota?.remaining, 0);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('TLC-DEV03-P002: 50:50 joint-deal split arithmetic, external referral (20% TLC) and settlement gating', async () => {
  // Exact integer paise split on odd net commission
  const oddSplit = calculateJointBrokerSplit({
    brokerageAmount: 100001,
    approvedExpenses: 10000,
    isJointDeal: true,
    hasExternalReferral: true,
    stage: 'Commission Collected',
    gstIncluded: false,
    payments: [{ id: 'p1', receivedAt: '2026-12-20', amount: 100001, reference: 'UTR-1', recordedBy: 'admin' }],
  });
  // Net = 90001 -> coBroker = 45000.50, tlc = 45000.50
  assert.equal(oddSplit.netCommission, 90001);
  assert.equal(oddSplit.tlcShare + oddSplit.coBrokerShare, oddSplit.netCommission);
  assert.equal(oddSplit.coBrokerShare, 45000.5);
  assert.equal(oddSplit.tlcShare, 45000.5);
  assert.equal(oddSplit.externalReferralShare, 9000.1);
  assert.equal(oddSplit.tlcNetRetained, 36000.4);
  assert.equal(oddSplit.settlementEligible, true);

  // Closed Lost zeroes commission shares
  const lostSplit = calculateJointBrokerSplit({
    brokerageAmount: 100000,
    approvedExpenses: 5000,
    isJointDeal: true,
    stage: 'Closed Lost',
  });
  assert.equal(lostSplit.tlcShare, 0);
  assert.equal(lostSplit.coBrokerShare, 0);
  assert.equal(lostSplit.settlementEligible, false);

  // HTTP route computes and returns commissionSplit & rejects invalid approvedExpenses
  const app = express();
  app.use(express.json());
  const store = createInMemoryBrokerageLedgerStore();
  app.use(
    '/api/crm',
    createBrokerageLedgerRouter({
      store,
      getPrincipal: () => ({
        userId: 'admin-1',
        role: UserRole.ADMIN,
        status: 'Active',
        tokenVerified: true,
      }),
    }),
  );
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  const base = `http://127.0.0.1:${addr.port}`;
  try {
    const badExp = await fetch(`${base}/api/crm/deals`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        clientName: 'Acme',
        propertyCode: 'LO-101',
        projectName: 'WTC',
        transaction: 'Lease',
        dealValue: 200000,
        brokerageAmount: 200000,
        approvedExpenses: 250000,
        expectedCloseDate: '2026-12-30',
      }),
    });
    assert.equal(badExp.status, 400);

    const createRes = await fetch(`${base}/api/crm/deals`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        clientName: 'Acme',
        propertyCode: 'LO-101',
        projectName: 'WTC',
        transaction: 'Lease',
        dealValue: 200000,
        brokerageAmount: 200000,
        gstIncluded: false,
        isJointDeal: true,
        coBrokerName: 'Partner Realty',
        approvedExpenses: 20000,
        hasExternalReferral: false,
        stage: 'Commission Collected',
        expectedCloseDate: '2026-12-30',
      }),
    });
    assert.equal(createRes.status, 201);
    const created = (await createRes.json()) as { deal: PersistentDealRecord };
    assert.equal(created.deal.commissionSplit?.netCommission, 180000);
    assert.equal(created.deal.commissionSplit?.tlcShare, 90000);
    assert.equal(created.deal.commissionSplit?.coBrokerShare, 90000);
    assert.equal(created.deal.commissionSplit?.settlementEligible, false);

    const rcptRes = await fetch(`${base}/api/crm/deals/${created.deal.id}/receipts`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ amount: 200000, receivedAt: '2026-12-20', reference: 'UTR-JOINT-1' }),
    });
    assert.equal(rcptRes.status, 201);
    const rcptBody = (await rcptRes.json()) as { deal: PersistentDealRecord };
    assert.equal(rcptBody.deal.commissionSplit?.settlementEligible, true);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('TLC-DEV03-P002: WhatsApp share redaction strips confidential contacts/units and enforces +91 9766880099', () => {
  const secretProp = makeBrokerListing(501, {
    ownerName: 'Ramesh Kulkarni',
    ownerPhone: '9822123456',
    brokerName: 'Suresh Partner',
    brokerPhone: '9811223344',
    unitNumber: 'Unit-808',
    remarks: 'Secret owner distress margin note',
    priceMode: 'private',
    priceOrRent: 145000,
    rent: 145000,
  });
  const secretProject = {
    id: 'prj-sec-1',
    officialName: 'Gera Imperium Alpha',
    developerId: 'dev-1',
    developerName: 'Gera Developments',
    division: 'Commercial',
    category: 'Office',
    subcategory: 'IT Park',
    zone: 'East',
    locality: 'Kharadi',
    reraNumber: 'P52100001234',
    verificationStatus: 'Developer Verified',
    constructionStatus: 'Completed',
    expectedPossession: 'Ready',
    areaRange: '600-5000 sq.ft.',
    priceRange: '₹75,000 - ₹3,00,000/mo',
    configurationsSummary: 'Bare & Warm Shell',
    builderPocName: 'Vikram Deshmukh',
    builderPocPhone: '9890098900',
  } as DirectoryProject;

  const propMsg = formatPropertyForWhatsApp(secretProp);
  assert.ok(propMsg.includes('+91 9766880099'));
  assert.ok(propMsg.includes('Price on Request'));
  for (const leak of ['9822123456', '9811223344', 'Ramesh Kulkarni', 'Suresh Partner', 'Unit-808', 'distress margin', '1,45,000']) {
    assert.equal(propMsg.includes(leak), false, `Leaked ${leak} in property share`);
  }

  const projMsg = formatProjectForWhatsApp(secretProject);
  assert.ok(projMsg.includes('+91 9766880099'));
  assert.equal(projMsg.includes('9890098900'), false);
  assert.equal(projMsg.includes('Vikram Deshmukh'), false);

  const shortlistMsg = formatShortlistForWhatsApp([secretProp]);
  assert.ok(shortlistMsg.includes('+91 9766880099'));
  assert.equal(shortlistMsg.includes('9822123456'), false);

  // Even if someone edits share text manually to inject a private phone/unit/owner or removes footer, sanitizer blocks leaks and restores +91 9766880099
  const tampered = 'Call Ramesh Kulkarni on +91 9822123456 for Unit-808';
  const sanitized = sanitizeWhatsAppShareText(tampered, [secretProp], secretProject);
  assert.equal(sanitized.includes('9822123456'), false);
  assert.equal(sanitized.includes('Ramesh Kulkarni'), false);
  assert.equal(sanitized.includes('Unit-808'), false);
  assert.ok(sanitized.includes('+91 9766880099'));
});
