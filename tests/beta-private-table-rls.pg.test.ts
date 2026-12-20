import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import pg from 'pg';

const tables = ["tlc_beta_feedback","tlc_intake_invitations","tlc_sourcing_intake_submissions","tlc_developer_project_contacts","tlc_developer_project_claims","tlc_crm_communications"] as const;
const prior = [
  '20261219120000_beta_broker_intake_and_feedback.sql',
  '20261219120500_developer_portal_and_visit_version.sql',
  '20261219121000_crm_whatsapp_communications.sql',
];
const hardening = '20261220122200_beta_private_tables_rls.sql';
const readMigration = (name: string) => readFileSync(new URL('../supabase/migrations/' + name, import.meta.url), 'utf8');

test('six beta tables deny direct Data API roles while preserving server-owner access and existing rows', async () => {
  const url = process.env.PARITY_DATABASE_URL;
  assert.ok(url, 'Isolated local PostgreSQL CI URL required');
  assert.ok(['localhost', '127.0.0.1'].includes(new URL(url).hostname), 'Refusing to test against a non-local database');
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await client.query('BEGIN');
    // These roles and all fixtures exist only in the ephemeral CI transaction.
    await client.query('CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN');
    await client.query('GRANT USAGE ON SCHEMA public TO anon, authenticated');
    for (const name of prior) await client.query(readMigration(name));
    for (const table of tables) {
      await client.query('GRANT ALL PRIVILEGES ON TABLE public.' + table + ' TO anon, authenticated');
    }
    await client.query(`
      INSERT INTO public.tlc_beta_feedback (id, actor_id, actor_role, category, screen, description)
      VALUES ('fixture', 'actor', 'Broker', 'Bug', 'Explore', 'synthetic fixture');
      INSERT INTO public.tlc_intake_invitations (id, token_hash, intake_scope, created_by, created_by_role, expires_at)
      VALUES ('fixture', 'fake-hash', 'All', 'actor', 'Broker', NOW());
      INSERT INTO public.tlc_sourcing_intake_submissions (id, intake_type, reference_code, submitted_by_id, submitted_by_role, title, locality)
      VALUES ('fixture', 'Commercial Property', 'fake-reference', 'actor', 'Broker', 'fixture', 'Pune');
      INSERT INTO public.tlc_developer_project_contacts (project_id, updated_by) VALUES ('fixture', 'actor');
      INSERT INTO public.tlc_developer_project_claims (id, project_id, project_name, developer_id, claim_type, status, note)
      VALUES ('fixture','fixture','fixture','actor','Claim','Submitted','synthetic');
      INSERT INTO public.tlc_crm_communications (id, actor_id, actor_role, target_type, summary)
      VALUES ('fixture','actor','Broker','Property','synthetic');
    `);
    await client.query(readMigration(hardening));
    await client.query(readMigration(hardening)); // idempotent
    for (const table of tables) {
      const qualified = 'public.' + table;
      const state = await client.query('SELECT relrowsecurity, relforcerowsecurity FROM pg_class WHERE oid = $1::regclass', [qualified]);
      assert.deepEqual(state.rows[0], { relrowsecurity: true, relforcerowsecurity: false });
      assert.equal((await client.query('SELECT count(*)::int AS n FROM ' + qualified)).rows[0].n, 1, table + ' preserved row');
      const key = table === 'tlc_developer_project_contacts' ? 'project_id' : 'id';
      assert.equal((await client.query('UPDATE ' + qualified + ' SET ' + key + ' = ' + key + " WHERE " + key + " = 'fixture'")).rowCount, 1, table + ' owner update');
      for (const role of ['anon', 'authenticated']) {
        for (const privilege of ['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) {
          const check = await client.query('SELECT has_table_privilege($1, $2, $3) AS allowed', [role, qualified, privilege]);
          assert.equal(check.rows[0].allowed, false, role + ' ' + privilege + ' ' + table);
        }
        await client.query('SAVEPOINT direct_access');
        await client.query('SET LOCAL ROLE ' + role);
        await assert.rejects(client.query('SELECT * FROM ' + qualified), { code: '42501' });
        await client.query('ROLLBACK TO SAVEPOINT direct_access');
        await client.query('RELEASE SAVEPOINT direct_access');
        // Even an accidental future SELECT grant cannot expose rows without a policy.
        await client.query('GRANT SELECT ON TABLE ' + qualified + ' TO ' + role);
        await client.query('SET LOCAL ROLE ' + role);
        assert.equal((await client.query('SELECT count(*)::int AS n FROM ' + qualified)).rows[0].n, 0);
        await client.query('RESET ROLE');
        await client.query('REVOKE SELECT ON TABLE ' + qualified + ' FROM ' + role);
      }
    }
  } finally {
    await client.query('ROLLBACK');
    await client.end();
  }
});
