import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import http from 'node:http';
import { UserRole } from '../src/types/tlc.js';
import {
  createBrokerageLedgerRouter,
  createInMemoryBrokerageLedgerStore,
  type PersistentDealRecord,
} from '../server/brokerageLedgerRoute.js';
import { BROKERAGE_LEDGER_SCHEMA_SQL } from '../server/brokerageLedgerPostgres.js';

test('Postgres schema defines deals, receipts with unique reference index, and immutable audit table', () => {
  assert.match(BROKERAGE_LEDGER_SCHEMA_SQL, /CREATE TABLE IF NOT EXISTS (?:public\.)?tlc_crm_deals/);
  assert.match(BROKERAGE_LEDGER_SCHEMA_SQL, /CREATE TABLE IF NOT EXISTS (?:public\.)?tlc_crm_deal_receipts/);
  assert.match(BROKERAGE_LEDGER_SCHEMA_SQL, /uq_tlc_crm_deal_receipt_ref/);
  assert.match(BROKERAGE_LEDGER_SCHEMA_SQL, /CREATE TABLE IF NOT EXISTS (?:public\.)?tlc_crm_deal_audit/);
});

test('concurrent duplicate receipt requests are serialized by withDealLock (1 succeeds, 1 rejected)', async () => {
  const app = express();
  app.use(express.json());
  const store = createInMemoryBrokerageLedgerStore();
  app.use(
    '/api/crm',
    createBrokerageLedgerRouter({
      store,
      getPrincipal: () => ({
        userId: 'admin_1',
        role: UserRole.ADMIN,
        status: 'Active',
        tokenVerified: true,
      }),
    }),
  );

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    const createRes = await fetch(`${baseUrl}/api/crm/deals`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        leadId: 'lead_conc_1',
        clientName: 'Concurrent Corp',
        propertyCode: 'TLC-909',
        projectName: 'Solitaire Business Hub',
        transaction: 'Lease',
        dealValue: 200000,
        brokerageAmount: 200000,
        gstIncluded: false,
        expectedCloseDate: '2026-12-31',
      }),
    });
    const { deal } = (await createRes.json()) as { deal: PersistentDealRecord };

    const [r1, r2] = await Promise.all([
      fetch(`${baseUrl}/api/crm/deals/${deal.id}/receipts`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ amount: 50000, receivedAt: '2026-12-18', reference: 'UTR-CONC-1', side: 'Owner' }),
      }),
      fetch(`${baseUrl}/api/crm/deals/${deal.id}/receipts`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ amount: 50000, receivedAt: '2026-12-18', reference: 'utr-conc-1', side: 'Owner' }),
      }),
    ]);

    const statuses = [r1.status, r2.status].sort();
    assert.deepEqual(statuses, [201, 400]);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
