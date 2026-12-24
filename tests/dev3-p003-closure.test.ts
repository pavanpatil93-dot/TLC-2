import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import express from 'express';
import http from 'node:http';
import {
  ArchiveStatus,
  AvailabilityStatus,
  FurnishingType,
  InventoryTab,
  StandardTransactionType,
  UserRole,
  VerificationStatus,
  type PropertyItem,
} from '../src/types/tlc.js';
import {
  evaluateBrokerListingQuota,
  resolveBrokerFreeListingLimit,
} from '../server/brokerQuota.js';
import {
  createBrokerageLedgerRouter,
  createInMemoryBrokerageLedgerStore,
} from '../server/brokerageLedgerRoute.js';
import {
  createInMemorySiteVisitStore,
  createSiteVisitsRouter,
} from '../server/siteVisitsRoute.js';
import {
  createInMemoryWhatsAppCommStore,
  createWhatsAppCommRouter,
} from '../server/whatsappCommRoute.js';

async function withServer(app: express.Express, fn: (baseUrl: string) => Promise<void>) {
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  try {
    await fn(`http://127.0.0.1:${addr.port}`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

function makeBrokerListing(id: string, submittedById: string, overrides: Partial<PropertyItem> = {}): PropertyItem {
  return {
    id,
    propertyCode: `BRK-${id}`,
    portfolio: 'Commercial',
    tab: InventoryTab.OFFICE_LEASE,
    transactionType: StandardTransactionType.LEASE,
    propertyType: 'Office',
    projectName: 'EON Free Zone',
    location: 'Kharadi',
    carpetAreaSqFt: 1500,
    builtUpAreaSqFt: 2000,
    priceOrRent: 120000,
    furnishing: FurnishingType.FURNISHED,
    archiveStatus: ArchiveStatus.ACTIVE,
    availabilityStatus: AvailabilityStatus.AVAILABLE,
    verificationStatus: VerificationStatus.VERIFIED,
    approvalStatus: 'Approved',
    submittedById,
    images: [],
    createdAt: '2026-12-20T00:00:00Z',
    updatedAt: '2026-12-20T00:00:00Z',
    ...overrides,
  };
}

test('TLC-DEV03-P003: broker quota evaluation supports configurable limit and excludes inactive/draft slots', () => {
  assert.equal(resolveBrokerFreeListingLimit('12'), 12);
  assert.equal(resolveBrokerFreeListingLimit('invalid'), 50);

  const listings: PropertyItem[] = [
    ...Array.from({ length: 50 }, (_, idx) => makeBrokerListing(`a-${idx}`, 'broker-1')),
    makeBrokerListing('draft-1', 'broker-1', { approvalStatus: 'Draft' }),
    makeBrokerListing('sold-1', 'broker-1', { availabilityStatus: AvailabilityStatus.SOLD }),
    makeBrokerListing('arch-1', 'broker-1', { archiveStatus: ArchiveStatus.ARCHIVED }),
    makeBrokerListing('other-1', 'broker-2'),
  ];

  const defaultQuota = evaluateBrokerListingQuota(listings, 'broker-1', 1);
  assert.equal(defaultQuota.activeCount, 50);
  assert.equal(defaultQuota.freeLimit, 50);
  assert.equal(defaultQuota.remaining, 0);
  assert.equal(defaultQuota.allowed, false);
  assert.equal(defaultQuota.paidSlotsEnabled, false);

  const customQuota = evaluateBrokerListingQuota(listings.slice(0, 10), 'broker-1', 1, resolveBrokerFreeListingLimit('12'));
  assert.equal(customQuota.freeLimit, 12);
  assert.equal(customQuota.remaining, 2);
  assert.equal(customQuota.allowed, true);
});

test('TLC-DEV03-P003: brokerage ledger Closed Lost zeroes split and rejects receipts while Closed Won enables settlement', async () => {
  const store = createInMemoryBrokerageLedgerStore();
  const app = express();
  app.use(express.json());
  app.use(
    '/api/crm',
    createBrokerageLedgerRouter({
      store,
      getPrincipal: () => ({
        userId: 'staff-1',
        role: UserRole.COMMERCIAL_MANAGER,
        status: 'Active',
        tokenVerified: true,
      }),
    }),
  );

  await withServer(app, async (base) => {
    const createRes = await fetch(`${base}/api/crm/deals`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        clientName: 'Alpha Tech',
        propertyCode: 'TLC-888',
        projectName: 'Panchshil Tech Park',
        location: 'Kharadi',
        transaction: 'Lease',
        dealValue: 250000,
        brokerageAmount: 250000,
        brokerageSide: 'Split',
        isJointDeal: true,
        coBrokerName: 'Partner Realty',
        approvedExpenses: 10000,
        hasExternalReferral: true,
        gstIncluded: true,
        expectedCloseDate: '2026-12-30',
      }),
    });
    assert.equal(createRes.status, 201);
    const created = (await createRes.json()) as {
      deal: { id: string; commissionSplit: { tlcShareInr: number; partnerBrokerShareInr: number; externalReferralInr: number; tlcNetAfterReferralInr: number; eligibleForSettlement: boolean } };
    };
    assert.equal(created.deal.commissionSplit.tlcShareInr, 120000);
    assert.equal(created.deal.commissionSplit.partnerBrokerShareInr, 120000);
    assert.equal(created.deal.commissionSplit.externalReferralInr, 24000);
    assert.equal(created.deal.commissionSplit.tlcNetAfterReferralInr, 96000);
    assert.equal(created.deal.commissionSplit.eligibleForSettlement, false);

    // Move to Closed Lost -> commission zeroes out and receipt creation is blocked
    const lostRes = await fetch(`${base}/api/crm/deals/${created.deal.id}/stage`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ stage: 'Closed Lost' }),
    });
    assert.equal(lostRes.status, 200);
    const lostBody = (await lostRes.json()) as {
      deal: { stage: string; commissionSplit: { netDistributableInr: number; tlcNetAfterReferralInr: number; eligibleForSettlement: boolean } };
    };
    assert.equal(lostBody.deal.stage, 'Closed Lost');
    assert.equal(lostBody.deal.commissionSplit.netDistributableInr, 0);
    assert.equal(lostBody.deal.commissionSplit.tlcNetAfterReferralInr, 0);
    assert.equal(lostBody.deal.commissionSplit.eligibleForSettlement, false);

    const blockedReceipt = await fetch(`${base}/api/crm/deals/${created.deal.id}/receipts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        amount: 50000,
        receivedAt: '2026-12-23',
        reference: 'UTR-LOST-001',
        side: 'Owner',
      }),
    });
    assert.equal(blockedReceipt.status, 400);

    // Transition to Closed Won + full receipt (250000 + 18% GST = 295000) -> settlement eligible
    const wonRes = await fetch(`${base}/api/crm/deals/${created.deal.id}/stage`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ stage: 'Closed Won' }),
    });
    assert.equal(wonRes.status, 200);

    const fullReceipt = await fetch(`${base}/api/crm/deals/${created.deal.id}/receipts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        amount: 295000,
        receivedAt: '2026-12-23',
        reference: 'UTR-WON-001',
        side: 'Owner',
      }),
    });
    assert.equal(fullReceipt.status, 201);
    const fullBody = (await fullReceipt.json()) as {
      deal: { commissionSplit: { eligibleForSettlement: boolean } };
    };
    assert.equal(fullBody.deal.commissionSplit.eligibleForSettlement, true);
  });
});

test('TLC-DEV03-P003: site visit rescheduling, no-show, and WhatsApp follow-up communication log', async () => {
  const visitStore = createInMemorySiteVisitStore();
  const commStore = createInMemoryWhatsAppCommStore();
  const app = express();
  app.use(express.json());
  const principal = () => ({
    userId: 'brk-77',
    role: UserRole.BROKER,
    status: 'Active',
    tokenVerified: true,
  });
  app.use('/api/crm/site-visits', createSiteVisitsRouter({ store: visitStore, getPrincipal: principal }));
  app.use('/api/crm/communications', createWhatsAppCommRouter({ store: commStore, getPrincipal: principal }));

  await withServer(app, async (base) => {
    const createVisit = await fetch(`${base}/api/crm/site-visits`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        leadId: 'CRM-901',
        clientName: 'Beta Logistics',
        propertyOrProject: 'World Trade Center Kharadi',
        visitDateIst: '2026-12-26',
        visitTimeIst: '11:30 AM IST',
        meetingLocation: 'Tower 3 Lobby',
        contactPerson: 'Beta Logistics',
      }),
    });
    assert.equal(createVisit.status, 201);
    const { visit } = (await createVisit.json()) as { visit: { id: string; version?: number } };

    const resched = await fetch(`${base}/api/crm/site-visits/${visit.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status: 'Rescheduled',
        visitDateIst: '2026-12-27',
        visitTimeIst: '03:00 PM IST',
        expectedVersion: visit.version ?? 1,
      }),
    });
    assert.equal(resched.status, 200);
    const reschedBody = (await resched.json()) as { visit: { status: string; visitDateIst: string; version: number } };
    assert.equal(reschedBody.visit.status, 'Rescheduled');
    assert.equal(reschedBody.visit.visitDateIst, '2026-12-27');

    const noShow = await fetch(`${base}/api/crm/site-visits/${visit.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status: 'No Show',
        expectedVersion: reschedBody.visit.version,
      }),
    });
    assert.equal(noShow.status, 200);

    const logFollowUp = await fetch(`${base}/api/crm/communications`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        leadId: 'CRM-901',
        targetType: 'Follow-Up',
        summary: 'Sent rescheduled visit slot on WhatsApp',
      }),
    });
    assert.equal(logFollowUp.status, 201);

    const listComm = await fetch(`${base}/api/crm/communications?leadId=CRM-901`);
    assert.equal(listComm.status, 200);
    const listBody = (await listComm.json()) as { data: { items: Array<{ targetType: string; deliveryState: string }> } };
    assert.equal(listBody.data.items.length, 1);
    assert.equal(listBody.data.items[0].targetType, 'Follow-Up');
    assert.equal(listBody.data.items[0].deliveryState, 'Share Initiated');
  });
});

test('TLC-DEV03-P003: frontend portal screens wire quota, Closed Lost/Won, site-visit actions, and full project claims', async () => {
  const [roleDash, myListings, dealPipeline, crmWorkspace, apiClient, store] = await Promise.all([
    readFile(new URL('../src/screens/RoleDashboardScreen.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/screens/MyListingsScreen.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/screens/DealPipelineScreen.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/screens/CrmWorkspaceScreen.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/lib/apiClient.ts', import.meta.url), 'utf8'),
    readFile(new URL('../src/store/useTlcStore.ts', import.meta.url), 'utf8'),
  ]);

  assert.match(apiClient, /getMyPropertySummaries[\s\S]*quota\?:/);
  assert.match(store, /ownListingQuota/);
  assert.match(myListings, /ownListingQuota/);
  assert.match(roleDash, /Broker Free Quota:/);
  assert.match(roleDash, /showQuickActions=\{false\}/);
  assert.doesNotMatch(roleDash, /projects\.slice\(0,\s*50\)/);
  assert.match(roleDash, /sortedClaimProjects/);

  assert.match(dealPipeline, /Closed Won/);
  assert.match(dealPipeline, /Closed Lost/);
  assert.match(dealPipeline, /TLC Net Retained/);
  assert.match(dealPipeline, /Receipts locked \(Closed Lost\)/);

  assert.match(crmWorkspace, /listWhatsAppCommunications/);
  assert.match(crmWorkspace, /Save Reschedule/);
  assert.match(crmWorkspace, /'No Show'/);
});
