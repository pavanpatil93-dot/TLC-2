import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import http from 'node:http';
import { UserRole } from '../src/types/tlc.js';
import { createBrokerageLedgerRouter, createInMemoryBrokerageLedgerStore, type PersistentDealRecord } from '../server/brokerageLedgerRoute.js';
import { createPostgresBrokerageLedgerStore, ensureBrokerageLedgerSchema } from '../server/brokerageLedgerPostgres.js';

test('Postgres BrokerageLedgerStore executes BEGIN, inserts deal/receipts/audit, and COMMITs', async () => {
  const queries: string[] = [];
  const fakeClient = {
    async query(sql: string) {
      queries.push(sql.trim().split(/\s+/)[0].toUpperCase());
      return { rows: [] };
    },
    release() {},
  };
  const fakePool = {
    async query(sql: string) {
      queries.push(sql.trim().split(/\s+/)[0].toUpperCase());
      return { rows: [] };
    },
    async connect() {
      return fakeClient;
    },
  } as unknown as import('pg').Pool;

  await ensureBrokerageLedgerSchema(fakePool);
  const store = createPostgresBrokerageLedgerStore(fakePool);
  await store.saveDeal({
    id: 'deal_pg_1',
    clientName: 'PG Corp',
    propertyCode: 'TLC-777',
    projectName: 'World Trade Center',
    location: 'Kharadi',
    transaction: 'Lease',
    dealValue: 150000,
    brokerageAmount: 150000,
    gstIncluded: true,
    payments: [{ id: 'p1', receivedAt: '2026-12-18', amount: 50000, reference: 'UTR-PG-1', recordedBy: 'admin_1' }],
    stage: 'LOI / Token',
    expectedCloseDate: '2026-12-31',
    ownerName: 'Owner',
    assignedTo: 'admin_1',
    notes: '',
    updatedAt: '2026-12-18T00:00:00.000Z',
    auditHistory: [{ id: 'a1', dealId: 'deal_pg_1', action: 'deal.created', actorId: 'admin_1', actorRole: UserRole.ADMIN, timestamp: '2026-12-18T00:00:00.000Z', details: {} }],
  });

  assert.ok(queries.includes('BEGIN'));
  assert.ok(queries.includes('INSERT'));
  assert.ok(queries.includes('COMMIT'));
});

test('Reconcile endpoint marks legacy deal reconciled and records audit entry', async () => {
  const app = express();
  app.use(express.json());
  const legacyDeal: PersistentDealRecord = {
    id: 'deal_legacy_1',
    clientName: 'Legacy Corp',
    propertyCode: 'TLC-100',
    projectName: 'Legacy Tower',
    location: 'Baner',
    transaction: 'Sale',
    dealValue: 5000000,
    brokerageAmount: 100000,
    gstIncluded: false,
    stage: 'Registration',
    expectedCloseDate: '2026-12-31',
    ownerName: 'Owner',
    assignedTo: 'admin_1',
    notes: '',
    updatedAt: '2026-12-18T00:00:00.000Z',
    auditHistory: [],
  };
  const store = createInMemoryBrokerageLedgerStore([legacyDeal]);
  app.use('/api/crm', createBrokerageLedgerRouter({ store, getPrincipal: () => ({ userId: 'admin_1', role: UserRole.ADMIN, status: 'Active', tokenVerified: true }) }));

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  try {
    const res = await fetch(`http://127.0.0.1:${addr.port}/api/crm/deals/deal_legacy_1/reconcile`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ note: 'Verified zero receipts' }),
    });
    assert.equal(res.status, 200);
    const body = (await res.json()) as { summary: { unreconciledDeals: number }; deal: PersistentDealRecord };
    assert.equal(body.summary.unreconciledDeals, 0);
    assert.equal(body.deal.auditHistory.at(-1)?.action, 'deal.reconciled');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
