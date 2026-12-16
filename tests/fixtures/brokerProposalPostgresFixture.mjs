import { Pool } from 'pg';
import { randomUUID } from 'node:crypto';
import { createBrokerProposalPostgresRepository } from '../../server/brokerProposalPostgres.ts';

// Dedicated local CI service only. No DATABASE_URL or runtime credentials.
export function newPool(){
  if(process.env.TLC_BROKER_PROPOSAL_LOCAL_PG_TEST!=='1') throw Error('Disposable PostgreSQL service required');
  return new Pool({connectionString:'postgresql://tlc_test:tlc_test@127.0.0.1:5432/tlc_proposal_test',
    ssl:false,max:8,connectionTimeoutMillis:5000});
}
export async function fixture(){
  const pool=newPool(),schema='broker_proposal_test_'+randomUUID().replace(/-/g,'');
  const q='"'+schema+'"',t=name=>q+'."'+name+'"';
  try{
    await pool.query(`CREATE SCHEMA ${q};
      CREATE TABLE ${t('actors')} (id text PRIMARY KEY, role text NOT NULL,status text NOT NULL,division text NOT NULL);
      CREATE TABLE ${t('requirements')} (id text PRIMARY KEY,code text NOT NULL,version bigint NOT NULL CHECK(version BETWEEN 1 AND 9007199254740991),payload jsonb NOT NULL);
      CREATE TABLE ${t('properties')} (id text PRIMARY KEY,code text NOT NULL,version bigint NOT NULL CHECK(version BETWEEN 1 AND 9007199254740991),payload jsonb NOT NULL);
      CREATE TABLE ${t('proposals')} (
        id uuid PRIMARY KEY, requirement_id text NOT NULL, property_id text NOT NULL, requirement_code text NOT NULL, property_code text NOT NULL,
        pair_key text NOT NULL, reference_key text NOT NULL,
        requirement_version bigint NOT NULL CHECK(requirement_version BETWEEN 1 AND 9007199254740991),
        property_version bigint NOT NULL CHECK(property_version BETWEEN 1 AND 9007199254740991),
        transaction_type text NOT NULL CHECK(transaction_type IN ('Lease','Sale','Pre-Leased')),
        carpet_sqft double precision NOT NULL CHECK(carpet_sqft>0 AND carpet_sqft<'Infinity'::float8),
        amount_inr double precision NOT NULL CHECK(amount_inr>0 AND amount_inr<'Infinity'::float8),
        actor_id text NOT NULL REFERENCES ${t('actors')}(id),created_at timestamptz NOT NULL,
        status text NOT NULL CHECK(status='Prepared for review'),
        CHECK(pair_key::jsonb=jsonb_build_array(lower(requirement_id),lower(property_id))),
        CHECK(reference_key::jsonb=jsonb_build_array(lower(requirement_code),lower(property_code))),
        CHECK(requirement_id=btrim(requirement_id) AND property_id=btrim(property_id) AND requirement_code=btrim(requirement_code) AND property_code=btrim(property_code)),
        UNIQUE(id,actor_id), UNIQUE(id,actor_id,requirement_version,property_version,status,created_at)
      );
      CREATE UNIQUE INDEX broker_proposal_pair_unique ON ${t('proposals')}(lower(requirement_id),lower(property_id));
      CREATE UNIQUE INDEX broker_proposal_reference_unique ON ${t('proposals')}(lower(requirement_code),lower(property_code));
      CREATE TABLE ${t('audits')} (
        id uuid PRIMARY KEY,proposal_id uuid NOT NULL,actor_id text NOT NULL,kind text NOT NULL,
        requirement_version bigint NOT NULL,property_version bigint NOT NULL,occurred_at timestamptz NOT NULL,
        UNIQUE(proposal_id,kind), UNIQUE(proposal_id,actor_id),
        FOREIGN KEY(proposal_id,actor_id,requirement_version,property_version,kind,occurred_at)
          REFERENCES ${t('proposals')}(id,actor_id,requirement_version,property_version,status,created_at)
      );
      CREATE TABLE ${t('operations')} (
        actor_id text NOT NULL,operation_id text NOT NULL,fingerprint text NOT NULL CHECK(fingerprint ~ '^[a-f0-9]{64}$'),
        proposal_id uuid NOT NULL,CONSTRAINT broker_proposal_operation_pk PRIMARY KEY(actor_id,operation_id),
        FOREIGN KEY(proposal_id,actor_id) REFERENCES ${t('audits')}(proposal_id,actor_id)
      );
      CREATE FUNCTION ${q}.deny_mutation() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'immutable proposal history'; END; $$;
      CREATE TRIGGER immutable_proposal BEFORE UPDATE OR DELETE ON ${t('proposals')} FOR EACH ROW EXECUTE FUNCTION ${q}.deny_mutation();
      CREATE TRIGGER immutable_audit BEFORE UPDATE OR DELETE ON ${t('audits')} FOR EACH ROW EXECUTE FUNCTION ${q}.deny_mutation();
      CREATE TRIGGER immutable_operation BEFORE UPDATE OR DELETE ON ${t('operations')} FOR EACH ROW EXECUTE FUNCTION ${q}.deny_mutation();
      INSERT INTO ${t('actors')} VALUES ('staff-a','Admin','Active','Commercial'),('staff-b','Commercial Manager','Active','Commercial'),('broker-a','Broker','Active','External Portal');
    `);
  }catch(e){try{await pool.query('DROP SCHEMA IF EXISTS '+q+' CASCADE');}finally{await pool.end();}throw e;}
  const put=(name,row,version=1)=>pool.query(`INSERT INTO ${t(name)} (id,code,version,payload) VALUES ($1,$2,$3,$4)
    ON CONFLICT(id) DO UPDATE SET code=excluded.code,version=excluded.version,payload=excluded.payload`,
    [row.id,name==='requirements'?row.requirementCode:row.propertyCode,version,JSON.stringify(row)]);
  return {pool,schema,t,put,repo:createBrokerProposalPostgresRepository(pool,schema),
    async counts(){const {rows:[x]}=await pool.query(`SELECT (SELECT count(*)::int FROM ${t('proposals')}) AS p,(SELECT count(*)::int FROM ${t('audits')}) AS a,(SELECT count(*)::int FROM ${t('operations')}) AS o`);return [x.p,x.a,x.o];},
    async close(){try{await pool.query('DROP SCHEMA '+q+' CASCADE');}finally{await pool.end();}}
  };
}
