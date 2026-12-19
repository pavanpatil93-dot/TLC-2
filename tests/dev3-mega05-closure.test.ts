import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import http from 'node:http';
import { UserRole } from '../src/types/tlc.js';
import {
  createDeveloperPortalRouter,
  createInMemoryDeveloperPortalStore,
} from '../server/developerPortalRoute.js';
import {
  createPostgresDeveloperPortalStore,
  DEVELOPER_PORTAL_SCHEMA_SQL,
} from '../server/developerPortalPostgres.js';
import {
  createPostgresSiteVisitStore,
  SITE_VISITS_SCHEMA_SQL,
} from '../server/siteVisitsPostgres.js';
import {
  createSiteVisitsRouter,
  SiteVisitConflictError,
} from '../server/siteVisitsRoute.js';
import { createPostgresBrokerageLedgerStore } from '../server/brokerageLedgerPostgres.js';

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

test('Batch C: Developer Portal scoped contacts, cross-developer 403, sold-out TLC routing 409, claims & 10,000 free leads', async () => {
  const store = createInMemoryDeveloperPortalStore();
  let currentRole = UserRole.DEVELOPER;
  let currentUserId = 'dev-1';

  const projects: Record<string, { id: string; officialName: string; division: string; developerStockStatus: string; submittedById: string }> = {
    'prj-active': {
      id: 'prj-active',
      officialName: 'Kharadi Business Bay',
      division: 'Commercial',
      developerStockStatus: 'Active',
      submittedById: 'dev-1',
    },
    'prj-soldout': {
      id: 'prj-soldout',
      officialName: 'Baner Sold Tower',
      division: 'Commercial',
      developerStockStatus: 'Sold Out',
      submittedById: 'dev-1',
    },
  };

  const app = express();
  app.use(express.json());
  app.use(
    '/api/developer',
    createDeveloperPortalRouter({
      store,
      getPrincipal: () => ({ userId: currentUserId, role: currentRole, status: 'Active', tokenVerified: true }),
      getProjectById: async (id) => projects[id] ?? null,
    }),
  );

  await withServer(app, async (base) => {
    // 1. Add and persist POCs
    const put1 = await fetch(`${base}/api/developer/projects/prj-active/contacts`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        expectedRevision: 0,
        contacts: [
          { id: 'p1', name: 'Aarav Kulkarni', role: 'Sourcing manager', phone: '9876543210', email: 'aarav@dev.in' },
        ],
      }),
    });
    assert.equal(put1.status, 200);
    const body1 = (await put1.json()) as { ok: boolean; data: { revision: number; contacts: Array<{ name: string }> } };
    assert.equal(body1.ok, true);
    assert.equal(body1.data.revision, 1);
    assert.equal(body1.data.contacts[0].name, 'Aarav Kulkarni');

    // 2. Inline edit with optimistic revision
    const put2 = await fetch(`${base}/api/developer/projects/prj-active/contacts`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        expectedRevision: 1,
        contacts: [
          { id: 'p1', name: 'Aarav Kulkarni Updated', role: 'Director', phone: '9876543210' },
        ],
      }),
    });
    assert.equal(put2.status, 200);
    const body2 = (await put2.json()) as { data: { revision: number; contacts: Array<{ role: string }> } };
    assert.equal(body2.data.revision, 2);
    assert.equal(body2.data.contacts[0].role, 'Director');

    // 3. Stale revision -> 409
    const stalePut = await fetch(`${base}/api/developer/projects/prj-active/contacts`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ expectedRevision: 0, contacts: [] }),
    });
    assert.equal(stalePut.status, 409);

    // 4. Sold-out project rejects Sourcing manager -> 409
    const soldOutPut = await fetch(`${base}/api/developer/projects/prj-soldout/contacts`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        expectedRevision: 0,
        contacts: [{ id: 'p2', name: 'Sourcing Lead', role: 'Sourcing manager', phone: '9876543211' }],
      }),
    });
    assert.equal(soldOutPut.status, 409);

    // 5. Cross-developer access -> 403 Forbidden
    currentUserId = 'dev-other';
    const crossGet = await fetch(`${base}/api/developer/projects/prj-active/contacts`);
    assert.equal(crossGet.status, 403);
    const crossPut = await fetch(`${base}/api/developer/projects/prj-active/contacts`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ expectedRevision: 2, contacts: [] }),
    });
    assert.equal(crossPut.status, 403);

    // 6. Non-developer role -> 403 Forbidden
    currentRole = UserRole.BROKER;
    const brokerGet = await fetch(`${base}/api/developer/projects/prj-active/contacts`);
    assert.equal(brokerGet.status, 403);

    // 7. Claims & 10,000 free leads status
    currentRole = UserRole.DEVELOPER;
    currentUserId = 'dev-1';
    const claimRes = await fetch(`${base}/api/developer/claims`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ projectId: 'prj-active', type: 'Correction', note: 'Update RERA phase 2' }),
    });
    assert.equal(claimRes.status, 201);
    const monRes = await fetch(`${base}/api/developer/monetization-status`);
    assert.equal(monRes.status, 200);
    const monJson = (await monRes.json()) as { data: { freeLeadThreshold: number; billingActive: boolean } };
    assert.equal(monJson.data.freeLeadThreshold, 10000);
    assert.equal(monJson.data.billingActive, false);
  });
});

test('Batch E: Atomic DB-level optimistic concurrency in siteVisitsPostgres + siteVisitsRoute 409', async () => {
  assert.match(SITE_VISITS_SCHEMA_SQL, /CREATE TABLE IF NOT EXISTS public\.tlc_crm_site_visits/i);
  assert.match(DEVELOPER_PORTAL_SCHEMA_SQL, /CREATE TABLE IF NOT EXISTS tlc_developer_project_contacts/i);

  const mockPool = {
    async query(sql: string) {
      if (sql.includes("COALESCE((visit->>'version')::int, 1) = $5")) {
        return { rowCount: 0, rows: [] }; // simulate concurrent modification
      }
      if (sql.includes('WHERE id = $1')) {
        return {
          rowCount: 1,
          rows: [
            {
              visit: {
                id: 'v1',
                clientName: 'Acme Corp',
                assignedTo: 'tlc-1',
                propertyOrProject: 'Kharadi IT Park',
                visitDateIst: '2026-12-20',
                visitTimeIst: '11:00 AM IST',
                meetingLocation: 'Lobby',
                contactPerson: 'Acme',
                instructions: '',
                status: 'Scheduled',
                version: 2,
                createdBy: 'tlc-1',
                updatedAt: '2026-12-19T00:00:00.000Z',
              },
            },
          ],
        };
      }
      return { rowCount: 0, rows: [] };
    },
  } as unknown as import('pg').Pool;

  const pgStore = createPostgresSiteVisitStore(mockPool);
  await assert.rejects(
    () =>
      pgStore.save(
        {
          id: 'v1',
          clientName: 'Acme Corp',
          assignedTo: 'tlc-1',
          propertyOrProject: 'Kharadi IT Park',
          visitDateIst: '2026-12-20',
          visitTimeIst: '11:00 AM IST',
          meetingLocation: 'Lobby',
          contactPerson: 'Acme',
          instructions: '',
          status: 'Confirmed',
          version: 3,
          createdBy: 'tlc-1',
          updatedAt: new Date().toISOString(),
        },
        2,
      ),
    SiteVisitConflictError,
  );

  // Also test route returning 409 when store throws SiteVisitConflictError
  const app = express();
  app.use(express.json());
  app.use(
    '/api/crm/site-visits',
    createSiteVisitsRouter({
      store: pgStore,
      getPrincipal: () => ({ userId: 'tlc-1', role: UserRole.SUPER_ADMIN, status: 'Active', tokenVerified: true }),
    }),
  );

  await withServer(app, async (base) => {
    const patchRes = await fetch(`${base}/api/crm/site-visits/v1`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'Confirmed', expectedVersion: 2 }),
    });
    assert.equal(patchRes.status, 409);
  });

  // Verify Postgres Developer Portal store uses atomic WHERE revision = $5
  const devSqlCalls: string[] = [];
  const devMockPool = {
    async query(sql: string) {
      devSqlCalls.push(sql);
      return { rows: [] };
    },
  } as unknown as import('pg').Pool;
  const devPgStore = createPostgresDeveloperPortalStore(devMockPool);
  const conflictRes = await devPgStore.saveProjectContacts({
    projectId: 'p1',
    actorId: 'dev-1',
    expectedRevision: 3,
    contacts: [],
    soldOutTlcRouting: false,
  });
  assert.equal(conflictRes.ok, false);
  assert.ok(devSqlCalls.some((s) => s.includes('WHERE project_id = $1 AND revision = $5')));
});

test('Batch F: Brokerage Ledger Postgres saveDeal locks row FOR UPDATE and blocks overpayment', async () => {
  const executedSql: string[] = [];
  let rolledBack = false;
  const mockClient = {
    async query(sql: string) {
      executedSql.push(sql);
      if (sql === 'ROLLBACK') rolledBack = true;
      return { rows: [] };
    },
    release() {},
  };
  const mockPool = {
    async connect() {
      return mockClient;
    },
    async query() {
      return { rows: [] };
    },
  } as unknown as import('pg').Pool;

  const store = createPostgresBrokerageLedgerStore(mockPool);
  await assert.rejects(
    () =>
      store.saveDeal({
        id: 'deal-1',
        clientName: 'Test Client',
        propertyCode: 'TLC-101',
        projectName: 'EON IT Park',
        location: 'Kharadi',
        transaction: 'Lease',
        dealValue: 1000000,
        brokerageAmount: 100000,
        gstIncluded: false,
        brokerageSide: 'Owner',
        payments: [
          { id: 'pay-1', receivedAt: '2026-12-19', amount: 150000, reference: 'UTR-OVERPAY', recordedBy: 'admin' },
        ],
        stage: 'Closed Won',
        expectedCloseDate: '2026-12-30',
        ownerName: 'Owner',
        assignedTo: 'TLC',
        notes: '',
        updatedAt: new Date().toISOString(),
        auditHistory: [],
      }),
    /OVERPAYMENT_NOT_ALLOWED/,
  );
  assert.ok(executedSql.some((s) => s.includes('FOR UPDATE')));
  assert.equal(rolledBack, true);
});
