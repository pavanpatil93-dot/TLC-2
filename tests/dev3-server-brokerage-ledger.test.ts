import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import http from 'node:http';
import { UserRole } from '../src/types/tlc.js';
import {
  createBrokerageLedgerRouter,
  createInMemoryBrokerageLedgerStore,
  type BrokerageLedgerPrincipal,
  type PersistentDealRecord,
} from '../server/brokerageLedgerRoute.js';
import {
  BROKER_FREE_ACTIVE_LISTING_LIMIT,
  calculateJointDealSplit,
  evaluateBrokerFreeListingLimit,
} from '../server/brokerageLedgerPostgres.js';
import {
  OFFICIAL_TLC_WHATSAPP_DISPLAY,
  redactWhatsAppShareText,
} from '../src/components/WhatsAppShareModal.js';

function startTestServer(principal: BrokerageLedgerPrincipal | null, initialDeals: PersistentDealRecord[] = []) {
  const app = express();
  app.use(express.json());
  const store = createInMemoryBrokerageLedgerStore(initialDeals);
  app.use('/api/crm', createBrokerageLedgerRouter({ store, getPrincipal: () => principal }));
  const server = http.createServer(app);
  return new Promise<{ url: string; close: () => Promise<void> }>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as { port: number };
      resolve({
        url: `http://127.0.0.1:${addr.port}`,
        close: () => new Promise<void>((res) => server.close(() => res())),
      });
    });
  });
}

test('unauthenticated and non-staff roles are denied access to brokerage ledger', async () => {
  const anon = await startTestServer(null);
  try {
    const res = await fetch(`${anon.url}/api/crm/deals`);
    assert.equal(res.status, 401);
  } finally {
    await anon.close();
  }

  for (const role of [UserRole.GUEST, UserRole.CLIENT, UserRole.OWNER, UserRole.DEVELOPER, UserRole.RESIDENTIAL_MANAGER]) {
    const srv = await startTestServer({ userId: 'u1', role, status: 'Active', tokenVerified: true });
    try {
      const res = await fetch(`${srv.url}/api/crm/deals`);
      assert.equal(res.status, 403, `Expected 403 for role ${role}`);
    } finally {
      await srv.close();
    }
  }

  // Active verified Brokers only receive own/co-brokered deals on GET /api/crm/deals and cannot access staff reconcile
  const brokerSrv = await startTestServer({ userId: 'broker-1', role: UserRole.BROKER, status: 'Active', tokenVerified: true });
  try {
    const dealsRes = await fetch(`${brokerSrv.url}/api/crm/deals`);
    assert.equal(dealsRes.status, 200);
    const body = (await dealsRes.json()) as { deals: unknown[] };
    assert.equal(body.deals.length, 0);

    const reconcileRes = await fetch(`${brokerSrv.url}/api/crm/deals/deal_1/reconcile`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ note: 'Unauthorized' }),
    });
    assert.equal(reconcileRes.status, 403);
  } finally {
    await brokerSrv.close();
  }
});

test('lead-to-deal conversion preserves associations and rejects fabricated amounts', async () => {
  const srv = await startTestServer({
    userId: 'admin_1',
    role: UserRole.ADMIN,
    status: 'Active',
    tokenVerified: true,
  });

  try {
    const badRes = await fetch(`${srv.url}/api/crm/deals`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        leadId: 'lead_1',
        clientName: 'Acme Corp',
        propertyCode: 'TLC-101',
        projectName: 'Panchshil Business Park',
        transaction: 'Lease',
        dealValue: 0,
        brokerageAmount: 100000,
        expectedCloseDate: '2026-12-30',
      }),
    });
    assert.equal(badRes.status, 400);

    const okRes = await fetch(`${srv.url}/api/crm/deals`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        leadId: 'lead_1',
        clientId: 'client_1',
        propertyId: 'prop_1',
        brokerId: 'broker_1',
        clientName: 'Acme Corp',
        propertyCode: 'TLC-101',
        projectName: 'Panchshil Business Park',
        location: 'Viman Nagar',
        transaction: 'Lease',
        dealValue: 250000,
        brokerageAmount: 250000,
        gstIncluded: false,
        expectedCloseDate: '2026-12-30',
      }),
    });
    assert.equal(okRes.status, 201);
    const body = (await okRes.json()) as { deal: PersistentDealRecord };
    assert.equal(body.deal.leadId, 'lead_1');
    assert.equal(body.deal.clientId, 'client_1');
    assert.equal(body.deal.propertyId, 'prop_1');
    assert.equal(body.deal.brokerId, 'broker_1');
    assert.equal(body.deal.auditHistory.length, 1);
    assert.equal(body.deal.auditHistory[0].action, 'deal.created');
  } finally {
    await srv.close();
  }
});

test('partial receipts, GST, duplicate reference prevention, and audit history work end-to-end', async () => {
  const srv = await startTestServer({
    userId: 'comm_mgr_1',
    role: UserRole.COMMERCIAL_MANAGER,
    status: 'Active',
    tokenVerified: true,
  });

  try {
    const createRes = await fetch(`${srv.url}/api/crm/deals`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        leadId: 'lead_2',
        clientName: 'Zenith Tech',
        propertyCode: 'TLC-202',
        projectName: 'EON IT Park',
        location: 'Kharadi',
        transaction: 'Lease',
        dealValue: 100000,
        brokerageAmount: 100000,
        gstIncluded: true,
        expectedCloseDate: '2026-12-31',
      }),
    });
    const { deal } = (await createRes.json()) as { deal: PersistentDealRecord };

    // Stage update does not fabricate receipts
    const stageRes = await fetch(`${srv.url}/api/crm/deals/${deal.id}/stage`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ stage: 'Commission Collected' }),
    });
    assert.equal(stageRes.status, 200);

    // Record partial receipt (50,000 against 118,000 incl. 18% GST)
    const rcpt1 = await fetch(`${srv.url}/api/crm/deals/${deal.id}/receipts`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ amount: 50000, receivedAt: '2026-12-18', reference: 'UTR-001' }),
    });
    assert.equal(rcpt1.status, 201);
    const rcpt1Body = (await rcpt1.json()) as { summary: { totalDue: number; received: number; outstanding: number } };
    assert.equal(rcpt1Body.summary.totalDue, 118000);
    assert.equal(rcpt1Body.summary.received, 50000);
    assert.equal(rcpt1Body.summary.outstanding, 68000);

    // Duplicate reference rejected (case-insensitive)
    const dupRes = await fetch(`${srv.url}/api/crm/deals/${deal.id}/receipts`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ amount: 10000, receivedAt: '2026-12-18', reference: 'utr-001' }),
    });
    assert.equal(dupRes.status, 400);

    // Overpayment rejected
    const overRes = await fetch(`${srv.url}/api/crm/deals/${deal.id}/receipts`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ amount: 70000, receivedAt: '2026-12-18', reference: 'UTR-002' }),
    });
    assert.equal(overRes.status, 400);

    // Audit history has 3 entries: created, stage_updated, receipt.recorded
    const auditRes = await fetch(`${srv.url}/api/crm/deals/${deal.id}/audit`);
    assert.equal(auditRes.status, 200);
    const auditBody = (await auditRes.json()) as { auditHistory: Array<{ action: string }> };
    assert.deepEqual(
      auditBody.auditHistory.map((a) => a.action),
      ['deal.created', 'deal.stage_updated', 'receipt.recorded'],
    );
  } finally {
    await srv.close();
  }
});

test('ledger database failure is sanitized and only returned to verified active staff', async()=>{
  const app=express();
  let principal:BrokerageLedgerPrincipal|null=null;
  const store=createInMemoryBrokerageLedgerStore();
  store.listDeals=async()=>{throw Object.assign(new Error('private SQL details'),{code:'42P01'});};
  app.use('/api/crm',createBrokerageLedgerRouter({store,getPrincipal:()=>principal}));
  const server=app.listen(0,'127.0.0.1');
  await new Promise<void>(resolve=>server.once('listening',resolve));
  const url='http://127.0.0.1:'+(server.address() as {port:number}).port+'/api/crm/deals';
  try {
    assert.equal((await fetch(url)).status,401);
    principal={userId:'fixture',role:UserRole.ADMIN,status:'Active'};
    assert.equal((await fetch(url)).status,403);
    principal={...principal,tokenVerified:true};
    const res=await fetch(url);
    assert.equal(res.status,503);
    assert.equal(res.headers.get('cache-control'),'private, no-store');
    assert.equal((await res.json()).code,'LEDGER_STORAGE_UNAVAILABLE');
  } finally {await new Promise<void>(resolve=>server.close(()=>resolve()));}
});

test('50-free-listing broker limit enforces free quota and paid-entitlement boundary', () => {
  assert.equal(BROKER_FREE_ACTIVE_LISTING_LIMIT, 50);
  assert.deepEqual(evaluateBrokerFreeListingLimit(0), {
    limit: 50,
    activeCount: 0,
    remainingFree: 50,
    withinFreeQuota: true,
    canPublishFreeListing: true,
    requiresPaidEntitlement: false,
  });
  assert.deepEqual(evaluateBrokerFreeListingLimit(49), {
    limit: 50,
    activeCount: 49,
    remainingFree: 1,
    withinFreeQuota: true,
    canPublishFreeListing: true,
    requiresPaidEntitlement: false,
  });
  assert.deepEqual(evaluateBrokerFreeListingLimit(50), {
    limit: 50,
    activeCount: 50,
    remainingFree: 0,
    withinFreeQuota: false,
    canPublishFreeListing: false,
    requiresPaidEntitlement: true,
  });
  assert.equal(evaluateBrokerFreeListingLimit(54).remainingFree, 0);
  assert.throws(() => evaluateBrokerFreeListingLimit(-1));
  assert.throws(() => evaluateBrokerFreeListingLimit(2.5));
});

test('50:50 joint-deal split arithmetic preserves exact paise conservation, expenses, referral, GST, and closure rules', () => {
  // Odd-rupee amount with approved expenses, GST, and full collection
  const split = calculateJointDealSplit({
    grossBrokerageInr: 105001,
    approvedExpensesInr: 5000,
    gstIncluded: true,
    externalReferralApplied: true,
    isClosedWon: true,
    isFullyCollected: true,
  });
  assert.equal(split.netDistributableInr, 100001);
  assert.equal(split.tlcShareInr, 50000.5);
  assert.equal(split.partnerBrokerShareInr, 50000.5);
  assert.equal(split.tlcShareInr + split.partnerBrokerShareInr, split.netDistributableInr);
  assert.equal(split.externalReferralInr, 10000.1);
  assert.equal(split.tlcNetAfterReferralInr, 40000.4);
  assert.equal(split.gstAmountInr, 18900.18);
  assert.equal(split.totalPayableInr, 123901.18);
  assert.equal(split.settlementWindowWorkingDays, 7);
  assert.equal(split.eligibleForSettlement, true);

  // Odd-paise split still conserves total paise without floating-point loss
  const oddPaise = calculateJointDealSplit({
    grossBrokerageInr: 100.01,
    isClosedWon: true,
    isFullyCollected: false,
  });
  assert.equal(oddPaise.tlcShareInr, 50.01);
  assert.equal(oddPaise.partnerBrokerShareInr, 50);
  assert.equal(oddPaise.eligibleForSettlement, false);

  // Unsuccessful closure earns zero commission
  const lostDeal = calculateJointDealSplit({
    grossBrokerageInr: 250000,
    isClosedWon: false,
    isFullyCollected: true,
  });
  assert.equal(lostDeal.totalPayableInr, 0);
  assert.equal(lostDeal.tlcShareInr, 0);
  assert.equal(lostDeal.partnerBrokerShareInr, 0);
  assert.equal(lostDeal.eligibleForSettlement, false);

  assert.throws(() => calculateJointDealSplit({ grossBrokerageInr: 10000, approvedExpensesInr: 15000 }));
});

test('WhatsApp share redaction preserves official TLC Desk +91 9766880099 and strips confidential contacts and unit numbers', () => {
  assert.equal(OFFICIAL_TLC_WHATSAPP_DISPLAY, '+91 9766880099');
  const raw = [
    '*Office Available for Lease*',
    '*Ref Code:* LO-045',
    '*Building:* Gera Imperium Alpha',
    'Contact owner Ramesh Kulkarni on +91 9822001122 or +91 98220 01123 or ramesh@owner.in for Unit A-704',
    '*Enquiries & Site Visits:* TLC Desk — +91 9766880099',
  ].join('\n');

  const redacted = redactWhatsAppShareText(raw, ['9822001122', 'Ramesh Kulkarni', 'Unit A-704']);
  assert.ok(redacted.includes('+91 9766880099'));
  assert.doesNotMatch(redacted, /9822001122|98220\s*01123|ramesh@owner\.in|Ramesh Kulkarni|Unit A-704/i);

  const tampered = redactWhatsAppShareText('Call 98765-43210 directly for Unit 901', ['Unit 901']);
  assert.ok(tampered.includes('+91 9766880099'));
  assert.doesNotMatch(tampered, /98765-43210|Unit 901/i);
});

test('joint-deal split API validates expenses, gates Closed Lost receipts, and returns 409 LEDGER_CONFLICT', async () => {
  const srv = await startTestServer({
    userId: 'admin_joint_1',
    role: UserRole.ADMIN,
    status: 'Active',
    tokenVerified: true,
  });

  try {
    const badExp = await fetch(`${srv.url}/api/crm/deals`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        clientName: 'Acme Corp',
        propertyCode: 'LO-301',
        projectName: 'WTC',
        transaction: 'Lease',
        dealValue: 200000,
        brokerageAmount: 200000,
        approvedExpenses: 250000,
        expectedCloseDate: '2026-12-30',
      }),
    });
    assert.equal(badExp.status, 400);

    const okRes = await fetch(`${srv.url}/api/crm/deals`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        clientName: 'Acme Corp',
        propertyCode: 'LO-301',
        projectName: 'WTC',
        transaction: 'Lease',
        dealValue: 200000,
        brokerageAmount: 200001,
        gstIncluded: false,
        brokerageSide: 'Split',
        isJointDeal: true,
        coBrokerName: 'Partner Realty',
        approvedExpenses: 10000,
        hasExternalReferral: true,
        stage: 'Commission Collected',
        expectedCloseDate: '2026-12-30',
      }),
    });
    assert.equal(okRes.status, 201);
    const created = (await okRes.json()) as {
      deal: PersistentDealRecord & {
        commissionSplit?: {
          netDistributableInr: number;
          tlcShareInr: number;
          partnerBrokerShareInr: number;
          externalReferralInr: number;
          tlcNetAfterReferralInr: number;
          eligibleForSettlement: boolean;
        };
      };
    };
    assert.equal(created.deal.commissionSplit?.netDistributableInr, 190001);
    assert.equal(created.deal.commissionSplit?.tlcShareInr, 95000.5);
    assert.equal(created.deal.commissionSplit?.partnerBrokerShareInr, 95000.5);
    assert.equal(created.deal.commissionSplit?.externalReferralInr, 19000.1);
    assert.equal(created.deal.commissionSplit?.tlcNetAfterReferralInr, 76000.4);
    assert.equal(created.deal.commissionSplit?.eligibleForSettlement, false);

    const rcptRes = await fetch(`${srv.url}/api/crm/deals/${created.deal.id}/receipts`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ amount: 200001, receivedAt: '2026-12-20', reference: 'UTR-JNT-1', side: 'Client' }),
    });
    assert.equal(rcptRes.status, 201);
    const rcptBody = (await rcptRes.json()) as {
      deal: PersistentDealRecord & { commissionSplit?: { eligibleForSettlement: boolean } };
    };
    assert.equal(rcptBody.deal.commissionSplit?.eligibleForSettlement, true);

    const lostRes = await fetch(`${srv.url}/api/crm/deals`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        clientName: 'Lost Deal Corp',
        propertyCode: 'LO-302',
        projectName: 'WTC',
        transaction: 'Lease',
        dealValue: 100000,
        brokerageAmount: 100000,
        stage: 'Closed Lost',
        expectedCloseDate: '2026-12-30',
      }),
    });
    assert.equal(lostRes.status, 201);
    const lostDeal = (await lostRes.json()) as {
      deal: PersistentDealRecord & { commissionSplit?: { tlcShareInr: number; eligibleForSettlement: boolean } };
    };
    assert.equal(lostDeal.deal.commissionSplit?.tlcShareInr, 0);
    assert.equal(lostDeal.deal.commissionSplit?.eligibleForSettlement, false);

    const lostReceipt = await fetch(`${srv.url}/api/crm/deals/${lostDeal.deal.id}/receipts`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ amount: 10000, receivedAt: '2026-12-20', reference: 'UTR-LOST-1' }),
    });
    assert.equal(lostReceipt.status, 400);
  } finally {
    await srv.close();
  }

  // 409 LEDGER_CONFLICT on unique constraint violation (23505)
  const conflictApp = express();
  conflictApp.use(express.json());
  const conflictStore = createInMemoryBrokerageLedgerStore();
  conflictStore.saveDeal = async () => {
    throw Object.assign(new Error('duplicate key value violates unique constraint'), { code: '23505' });
  };
  conflictApp.use(
    '/api/crm',
    createBrokerageLedgerRouter({
      store: conflictStore,
      getPrincipal: () => ({ userId: 'adm-1', role: UserRole.ADMIN, status: 'Active', tokenVerified: true }),
    }),
  );
  const conflictServer = conflictApp.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => conflictServer.once('listening', resolve));
  try {
    const port = (conflictServer.address() as { port: number }).port;
    const res = await fetch(`http://127.0.0.1:${port}/api/crm/deals`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        clientName: 'Conflict Corp',
        propertyCode: 'LO-303',
        projectName: 'WTC',
        transaction: 'Lease',
        dealValue: 100000,
        brokerageAmount: 100000,
        expectedCloseDate: '2026-12-30',
      }),
    });
    assert.equal(res.status, 409);
    const body = (await res.json()) as { code: string };
    assert.equal(body.code, 'LEDGER_CONFLICT');
  } finally {
    await new Promise<void>((resolve) => conflictServer.close(() => resolve()));
  }
});

