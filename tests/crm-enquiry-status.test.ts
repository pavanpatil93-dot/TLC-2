import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { createPostgresRepository } from '../server/db';
import { isEnquiryStatus, InvalidEnquiryStatusError } from '../server/enquiryStatus';
import type { ServerRuntimeConfig } from '../server/config';
import type { EnquiryStatus } from '../src/types/tlc';

test('runtime status validator accepts only the four declared statuses', () => {
  for (const value of ['New', 'Site Visit Scheduled', 'In Progress', 'Closed']) {
    assert.equal(isEnquiryStatus(value), true);
  }
  for (const value of [undefined, null, '', 'closed', 'Sold', ' Closed ', 1, {}, ['New']]) {
    assert.equal(isEnquiryStatus(value), false);
  }
});

test('invalid status fails before acquiring a database connection', async () => {
  const repo = createPostgresRepository({} as ServerRuntimeConfig);
  try {
    await assert.rejects(repo.updateEnquiryStatus('synthetic', 'Unknown' as EnquiryStatus),
      InvalidEnquiryStatusError);
  } finally { await repo.close(); }
});

// The integration fixture is only enabled in the dedicated CI service job.
// It never reads TLC database environment variables or accepts a remote URL.
test('PostgreSQL atomic update preserves payload and confirms persisted status',
  { skip: process.env.TLC_CRM_LOCAL_PG_TEST !== '1', timeout: 30000 },
  async () => {
    const url = 'postgresql://tlc_test:tlc_test@localhost:5432/tlc_crm_test?application_name=tlc_crm_status_test';
    const pool = new Pool({ connectionString: url, ssl: false });
    const repo = createPostgresRepository({ databaseUrl: url, isVercel: false } as ServerRuntimeConfig);
    const id = 'synthetic-' + randomUUID();
    const fixture = { id, status: 'New', updatedAt: '2000-01-01', requesterId: 'fixture', message: 'original', nested: { retain: true } };
    try {
      await pool.query('CREATE TABLE IF NOT EXISTS tlc_enquiries (id TEXT PRIMARY KEY, status TEXT NOT NULL, payload JSONB NOT NULL)');
      await pool.query('INSERT INTO tlc_enquiries (id,status,payload) VALUES ($1,$2,$3::jsonb)', [id, 'New', JSON.stringify(fixture)]);

      const updated = await repo.updateEnquiryStatus(id, 'Site Visit Scheduled');
      assert.equal(updated?.status, 'Site Visit Scheduled');
      assert.equal(updated?.updatedAt, new Date().toISOString().slice(0, 10));
      assert.equal(updated?.message, 'original');
      const saved = (await pool.query('SELECT status,payload FROM tlc_enquiries WHERE id=$1', [id])).rows[0];
      assert.equal(saved.status, 'Site Visit Scheduled');
      assert.deepEqual(saved.payload, updated);
      assert.deepEqual(saved.payload.nested, { retain: true });
      assert.equal(await repo.updateEnquiryStatus(id + '-missing', 'Closed'), null);
      await assert.rejects(repo.updateEnquiryStatus(id, 'Invalid' as EnquiryStatus), InvalidEnquiryStatusError);
      assert.equal((await pool.query('SELECT status FROM tlc_enquiries WHERE id=$1',[id])).rows[0].status, 'Site Visit Scheduled');

      // Another writer holds the row lock and updates an unrelated field.
      // Wait until the status update is blocked before releasing the lock.
      const writer = await pool.connect();
      let pending: ReturnType<typeof repo.updateEnquiryStatus> | undefined;
      try {
        await writer.query('BEGIN');
        await writer.query("UPDATE tlc_enquiries SET payload=jsonb_set(payload,'{message}',to_jsonb($2::text),true) WHERE id=$1", [id, 'concurrent edit']);
        pending = repo.updateEnquiryStatus(id, 'In Progress');
        // Attach a handler immediately, then assert the result below.
        void pending.catch(() => {});
        let blocked = false;
        for (let i = 0; i < 100; i++) {
          const result = await pool.query("SELECT 1 FROM pg_stat_activity WHERE application_name='tlc_crm_status_test' AND wait_event_type='Lock' AND query LIKE '%UPDATE tlc_enquiries%'");
          if (result.rowCount) { blocked = true; break; }
          await new Promise(resolve => setTimeout(resolve, 25));
        }
        assert.equal(blocked, true, 'status update must wait on concurrent row lock');
        await writer.query('COMMIT');
        const concurrent = await pending;
        assert.equal(concurrent?.message, 'concurrent edit');
        assert.equal(concurrent?.status, 'In Progress');
        assert.deepEqual((await pool.query('SELECT payload FROM tlc_enquiries WHERE id=$1',[id])).rows[0].payload, concurrent);
      } finally {
        await writer.query('ROLLBACK').catch(() => {});
        writer.release();
        await pending?.catch(() => {});
      }
    } finally {
      try { await pool.query('DELETE FROM tlc_enquiries WHERE id=$1', [id]); }
      finally { await repo.close(); await pool.end(); }
    }
  });
