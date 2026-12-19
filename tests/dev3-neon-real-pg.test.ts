import test from 'node:test';
import assert from 'node:assert/strict';
import { Pool } from 'pg';
import { BROKERAGE_LEDGER_SCHEMA_SQL, createPostgresBrokerageLedgerStore, ensureBrokerageLedgerSchema } from '../server/brokerageLedgerPostgres.js';
import { createPostgresSiteVisitStore, ensureSiteVisitsSchema, SITE_VISITS_SCHEMA_SQL } from '../server/siteVisitsPostgres.js';
import { createPostgresDeveloperPortalStore, DEVELOPER_PORTAL_SCHEMA_SQL, ensureDeveloperPortalSchema } from '../server/developerPortalPostgres.js';

const NEON_URL = process.env.TEST_DATABASE_URL || process.env.NEON_TEST_DATABASE_URL || '';

test('Real Neon/PostgreSQL integration harness (idempotent migrations, concurrency, restart persistence)', { skip: !NEON_URL ? 'TEST_DATABASE_URL / NEON_TEST_DATABASE_URL not set in sandbox' : false }, async () => {
  const poolA = new Pool({ connectionString: NEON_URL, ssl: NEON_URL.includes('localhost') ? false : { rejectUnauthorized: false }, max: 3 });
  const poolB = new Pool({ connectionString: NEON_URL, ssl: NEON_URL.includes('localhost') ? false : { rejectUnauthorized: false }, max: 3 });

  try {
    // 1. Ordered idempotent schema migrations (run twice to verify idempotency)
    assert.ok(BROKERAGE_LEDGER_SCHEMA_SQL && SITE_VISITS_SCHEMA_SQL && DEVELOPER_PORTAL_SCHEMA_SQL);
    await ensureBrokerageLedgerSchema(poolA);
    await ensureSiteVisitsSchema(poolA);
    await ensureDeveloperPortalSchema(poolA);
    await ensureBrokerageLedgerSchema(poolA);
    await ensureSiteVisitsSchema(poolA);
    await ensureDeveloperPortalSchema(poolA);

    // 2. Site visit atomic concurrency across independent pools
    const visitId = `neon_visit_${Date.now()}`;
    const visitStoreA = createPostgresSiteVisitStore(poolA);
    const visitStoreB = createPostgresSiteVisitStore(poolB);

    await visitStoreA.save({
      id: visitId,
      clientName: 'Neon Concurrency Client',
      assignedTo: 'tlc-1',
      propertyOrProject: 'Kharadi Tech Park',
      visitDateIst: '2026-12-25',
      visitTimeIst: '11:00 AM IST',
      meetingLocation: 'Gate 1',
      contactPerson: 'Manager',
      instructions: '',
      status: 'Scheduled',
      version: 1,
      createdBy: 'tlc-1',
      updatedAt: new Date().toISOString(),
    });

    const loadedA = await visitStoreA.get(visitId);
    const loadedB = await visitStoreB.get(visitId);
    assert.equal(loadedA?.version, 1);
    assert.equal(loadedB?.version, 1);

    await visitStoreA.save({ ...loadedA!, status: 'Confirmed', updatedAt: new Date().toISOString() }, 1);
    await assert.rejects(
      () => visitStoreB.save({ ...loadedB!, status: 'Cancelled', updatedAt: new Date().toISOString() }, 1),
    );

    // 3. Developer contacts persistence across pools (restart simulation)
    const devStoreA = createPostgresDeveloperPortalStore(poolA);
    const devStoreB = createPostgresDeveloperPortalStore(poolB);
    const prjId = `neon_prj_${Date.now()}`;
    const savedContacts = await devStoreA.saveProjectContacts({
      projectId: prjId,
      actorId: 'dev-1',
      expectedRevision: 0,
      contacts: [{ id: 'c1', name: 'POC One', role: 'Sales', phone: '9876543210' }],
      soldOutTlcRouting: false,
    });
    assert.equal(savedContacts.ok, true);
    const reloaded = await devStoreB.getProjectContacts(prjId, false);
    assert.equal(reloaded.contacts.length, 1);
    assert.equal(reloaded.revision, 1);

    // 4. Brokerage ledger persistence
    const ledgerA = createPostgresBrokerageLedgerStore(poolA);
    const ledgerB = createPostgresBrokerageLedgerStore(poolB);
    const dealId = `neon_deal_${Date.now()}`;
    await ledgerA.saveDeal({
      id: dealId,
      clientName: 'Neon Financial Client',
      propertyCode: 'TLC-NEON-1',
      projectName: 'Magarpatta Cybercity',
      location: 'Hadapsar',
      transaction: 'Lease',
      dealValue: 500000,
      brokerageAmount: 50000,
      gstIncluded: true,
      brokerageSide: 'Owner',
      payments: [{ id: `pay_${Date.now()}`, receivedAt: '2026-12-19', amount: 25000, reference: `UTR_${Date.now()}`, recordedBy: 'admin' }],
      stage: 'Deal Won',
      expectedCloseDate: '2026-12-31',
      ownerName: 'Owner',
      assignedTo: 'TLC',
      notes: 'Neon integration check',
      updatedAt: new Date().toISOString(),
      auditHistory: [],
    });
    const fetchedDeal = await ledgerB.getDeal(dealId);
    assert.equal(fetchedDeal?.payments.length, 1);
  } finally {
    await poolA.end();
    await poolB.end();
  }
});
