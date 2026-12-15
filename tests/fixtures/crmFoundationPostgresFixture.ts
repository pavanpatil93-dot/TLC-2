import { Pool } from 'pg';
import { randomUUID } from 'node:crypto';
import { createCrmFoundationPostgresRepository } from '../../server/crmFoundationPostgres';
export const CRM_PG_ENABLED = process.env.TLC_CRM_LOCAL_PG_TEST === '1';
const URL = 'postgresql://tlc_test:tlc_test@localhost:5432/tlc_crm_test?application_name=tlc_crm_foundation_test';
export function newTestPool() {
  if (!CRM_PG_ENABLED) throw new Error('Disposable CI database not enabled');
  return new Pool({connectionString:URL,ssl:false,max:8,connectionTimeoutMillis:5000});
}
export async function fixture() {
  const pool=newTestPool(),schema='crm_test_'+randomUUID().replace(/-/g,'');
  const q='"'+schema+'"';
  const t=(name:string)=>q+'."'+name+'"';
  try {
    await pool.query(`CREATE SCHEMA ${q};
      CREATE TABLE ${t('test_actors')} (account_id text PRIMARY KEY,role text NOT NULL,division text NOT NULL,active boolean NOT NULL);
      INSERT INTO ${t('test_actors')} VALUES ('admin-1','Admin','Commercial',true),('admin-2','Admin','Commercial',true);
      CREATE TABLE ${t('verified_accounts')} (account_id text PRIMARY KEY, active boolean NOT NULL);
      CREATE TABLE ${t('assignees')} (account_id text PRIMARY KEY, active boolean NOT NULL, commercial boolean NOT NULL);
      CREATE TABLE ${t('source_evidence')} (
        source_id text PRIMARY KEY, segment text NOT NULL CHECK(segment IN ('Commercial','Residential','Unknown')),
        consent_verified boolean NOT NULL, verified_account_id text REFERENCES ${t('verified_accounts')}(account_id)
      );
      CREATE TABLE ${t('clients')} (
        id uuid PRIMARY KEY, verified_account_id text REFERENCES ${t('verified_accounts')}(account_id),
        created_at timestamptz NOT NULL, CONSTRAINT crm_verified_account_unique UNIQUE(verified_account_id)
      );
      CREATE TABLE ${t('requirements')} (
        id uuid PRIMARY KEY, client_id uuid NOT NULL REFERENCES ${t('clients')}(id),
        source_id text NOT NULL REFERENCES ${t('source_evidence')}(source_id),
        segment text NOT NULL CHECK(segment='Commercial'),
        transaction_type text NOT NULL CHECK(transaction_type IN ('Lease','Sale','Pre-Leased')),
        description text NOT NULL CHECK(length(trim(description)) BETWEEN 1 AND 4000),
        assigned_to_id text REFERENCES ${t('assignees')}(account_id),
        version bigint NOT NULL CHECK(version BETWEEN 1 AND 9007199254740991),
        updated_at timestamptz NOT NULL, CONSTRAINT crm_source_unique UNIQUE(source_id),
        UNIQUE(id,client_id)
      );
      CREATE TABLE ${t('activities')} (
        id uuid PRIMARY KEY, requirement_id uuid NOT NULL REFERENCES ${t('requirements')}(id),
        actor_id text NOT NULL, kind text NOT NULL CHECK(kind IN ('Created','Updated','Reassigned')),
        version bigint NOT NULL CHECK(version BETWEEN 1 AND 9007199254740991), occurred_at timestamptz NOT NULL,
        previous_assignee_id text REFERENCES ${t('assignees')}(account_id),
        assigned_to_id text REFERENCES ${t('assignees')}(account_id),
        UNIQUE(requirement_id,version)
      );
      CREATE TABLE ${t('operations')} (
        actor_id text NOT NULL, operation_id text NOT NULL, fingerprint text NOT NULL CHECK(fingerprint ~ '^[a-f0-9]{64}$'),
        requirement_id uuid NOT NULL, client_id uuid NOT NULL, version bigint NOT NULL,
        CONSTRAINT crm_operation_pk PRIMARY KEY(actor_id,operation_id),
        FOREIGN KEY(requirement_id,client_id) REFERENCES ${t('requirements')}(id,client_id),
        FOREIGN KEY(requirement_id,version) REFERENCES ${t('activities')}(requirement_id,version)
      );
      CREATE FUNCTION ${q}.deny_activity_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'append-only activity'; END; $$;
      CREATE TRIGGER crm_activity_append_only BEFORE UPDATE OR DELETE ON ${t('activities')}
      FOR EACH ROW EXECUTE FUNCTION ${q}.deny_activity_mutation();
      CREATE TRIGGER crm_operation_immutable BEFORE UPDATE OR DELETE ON ${t('operations')}
      FOR EACH ROW EXECUTE FUNCTION ${q}.deny_activity_mutation();
      INSERT INTO ${t('verified_accounts')} VALUES ('client-1',true),('client-2',true);
      INSERT INTO ${t('assignees')} VALUES ('staff-1',true,true),('staff-2',true,true),('external',true,false);
      INSERT INTO ${t('source_evidence')} VALUES ('enq-1','Commercial',true,'client-1'),('enq-2','Commercial',true,'client-1'),
        ('enq-3','Commercial',true,NULL),('enq-4','Commercial',true,NULL),('residential','Residential',true,'client-2');
    `);
  } catch(error) { await pool.end(); throw error; }
  return {pool,schema,t,repo:createCrmFoundationPostgresRepository(pool,schema),
    async counts() {
      const result=await pool.query(`SELECT (SELECT count(*)::int FROM ${t('clients')}) AS clients,
        (SELECT count(*)::int FROM ${t('requirements')}) AS requirements,
        (SELECT count(*)::int FROM ${t('activities')}) AS activities,
        (SELECT count(*)::int FROM ${t('operations')}) AS operations`);
      return result.rows[0] as {clients:number;requirements:number;activities:number;operations:number};
    },
    async close(){try{await pool.query('DROP SCHEMA '+q+' CASCADE');}finally{await pool.end();}}
  };
}
