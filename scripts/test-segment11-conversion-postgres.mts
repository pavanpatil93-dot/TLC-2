import {test} from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {randomBytes} from 'node:crypto';
import {recordLeadConversion,type ConversionRepository,type ConversionTransaction,type AcceptedLeadEvidence} from '../server/marketingConversion.js';
import {revokeMarketingConversion,type RevocationRepository,type RevocationTransaction} from '../server/marketingConsentRevocation.js';
import type {CampaignSnapshot} from '../server/marketingCampaignRegistry.js';
const enabled=process.env.TLC_SEGMENT11_SYNTHETIC_PG==='1';
const now=new Date('2026-12-15T10:00:00Z');
const evidence:AcceptedLeadEvidence={enquiryId:'e-a',accepted:true,commercial:true,attributionConsent:true,consentVersion:'tlc-marketing-attribution-v1',consentRecordedAt:'2026-12-15T09:00:00Z',capturedAt:'2026-12-15T09:01:00Z',attribution:{search:'?utm_source=whatsapp&utm_medium=messaging&utm_campaign=gia-share&extra=synthetic-private',referrer:'',staff:false,privacyOptOut:false,verifiedBrokerReferral:false}};
const registry:CampaignSnapshot={complete:true,revision:'r1',records:[{id:'gia-share',source:'whatsapp',medium:'messaging',state:'Active',version:1,startsAt:'2026-12-01T00:00:00Z',endsAt:'2027-01-01T00:00:00Z'}]};
async function fixture(){
  if(!enabled)throw Error('fixture_only');
  const pool=new pg.Pool({host:'127.0.0.1',port:55431,user:'tlc_fixture',password:'tlc_fixture',database:'tlc_fixture',connectionTimeoutMillis:5000});
  const schema='s11_conv_'+randomBytes(8).toString('hex');
  await pool.query('CREATE SCHEMA '+schema);
  await pool.query(`CREATE TABLE ${schema}.leads(id text PRIMARY KEY,payload jsonb NOT NULL);
  CREATE TABLE ${schema}.conversions(enquiry_id text PRIMARY KEY REFERENCES ${schema}.leads(id),payload jsonb NOT NULL);
  CREATE TABLE ${schema}.withdrawals(event_id text PRIMARY KEY,enquiry_id text NOT NULL,authorized boolean NOT NULL,recorded_at text NOT NULL)`);
  await pool.query(`INSERT INTO ${schema}.leads VALUES($1,$2),($3,$4)`,['e-a',JSON.stringify(evidence),'e-b',JSON.stringify({...evidence,enquiryId:'e-b'})]);
  await pool.query(`INSERT INTO ${schema}.withdrawals VALUES ('evt-a','e-a',true,'2026-12-15T09:30:00Z'),('evt-denied','e-a',false,'2026-12-15T09:30:00Z')`);
  let failDelete=false,failInsert=false;
  async function transaction<T>(fn:(c:pg.PoolClient)=>Promise<T>):Promise<T>{
    const c=await pool.connect();try{await c.query('BEGIN');await c.query("SET LOCAL lock_timeout='5s'");const v=await fn(c);await c.query('COMMIT');return v;}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
  }
  const lock=async(c:pg.PoolClient,id:string)=>(await c.query(`SELECT payload FROM ${schema}.leads WHERE id=$1 FOR UPDATE`,[id])).rows[0]?.payload??null;
  const repo:ConversionRepository={transaction:fn=>transaction(async c=>{
    const tx:ConversionTransaction={lockAcceptedLead:id=>lock(c,id),readCampaignSnapshot:async()=>registry,insertOnce:async row=>{
      const r=await c.query(`INSERT INTO ${schema}.conversions VALUES($1,$2) ON CONFLICT(enquiry_id) DO NOTHING`,[row.enquiryId,JSON.stringify(row)]);
      if(failInsert)throw Error('injected_insert_failure');return r.rowCount===1;
    }};return fn(tx);
  })};
  const revoke:RevocationRepository={transaction:fn=>transaction(async c=>{
    const tx:RevocationTransaction={
      lockVerifiedWithdrawal:async(id,eventId)=>{const lead=await lock(c,id);if(!lead)return null;const e=(await c.query(`SELECT * FROM ${schema}.withdrawals WHERE event_id=$1 AND enquiry_id=$2`,[eventId,id])).rows[0];return e?{enquiryId:id,eventId:e.event_id,authorized:e.authorized,eventRecordedAt:e.recorded_at,consentRevokedAt:lead.consentRevokedAt??null}:null;},
      withdrawAndClearCapture:async(id,_eventId,at)=>{await c.query(`UPDATE ${schema}.leads SET payload=payload || $2::jsonb WHERE id=$1`,[id,JSON.stringify({attributionConsent:false,consentRevokedAt:at,attribution:{search:'',referrer:'',staff:false,privacyOptOut:true,verifiedBrokerReferral:false}})]);},
      deleteConversion:async id=>{await c.query(`DELETE FROM ${schema}.conversions WHERE enquiry_id=$1`,[id]);if(failDelete)throw Error('injected_delete_failure');}
    };return fn(tx);
  })};
  return {repo,revoke,rows:async()=>(await pool.query(`SELECT payload FROM ${schema}.conversions ORDER BY enquiry_id`)).rows.map(r=>r.payload),
    lead:async()=>(await pool.query(`SELECT payload FROM ${schema}.leads WHERE id='e-a'`)).rows[0].payload,
    failDelete:()=>{failDelete=true;},failInsert:()=>{failInsert=true;},close:()=>pool.end()};
}
function scenario(name:string,fn:(f:Awaited<ReturnType<typeof fixture>>)=>Promise<void>){test(name,{skip:!enabled},async()=>{const f=await fixture();try{await fn(f);}finally{await f.close();}});}
scenario('PostgreSQL concurrent same-enquiry conversion inserts exactly once',async f=>{const r=await Promise.all([recordLeadConversion(f.repo,'e-a',now),recordLeadConversion(f.repo,'e-a',now)]);assert.deepEqual(r.sort(),['already-recorded','recorded']);assert.equal((await f.rows()).length,1);assert.doesNotMatch(JSON.stringify(await f.rows()),/synthetic-private|utm_source/);});
scenario('PostgreSQL distinct accepted enquiries remain distinct',async f=>{await Promise.all([recordLeadConversion(f.repo,'e-a',now),recordLeadConversion(f.repo,'e-b',now)]);assert.equal((await f.rows()).length,2);});
scenario('PostgreSQL withdrawal removes conversion and prevents stale retry',async f=>{await recordLeadConversion(f.repo,'e-a',now);assert.equal(await revokeMarketingConversion(f.revoke,'e-a','evt-a',now),'revoked');assert.equal((await f.rows()).length,0);assert.equal((await f.lead()).attribution.search,'');assert.equal(await recordLeadConversion(f.repo,'e-a',now),'not-eligible');assert.equal(await revokeMarketingConversion(f.revoke,'e-a','evt-a',now),'revoked');});
scenario('PostgreSQL competing withdrawal and conversion cannot leave attribution',async f=>{await Promise.all([recordLeadConversion(f.repo,'e-a',now),revokeMarketingConversion(f.revoke,'e-a','evt-a',now)]);assert.equal((await f.rows()).length,0);assert.equal((await f.lead()).attributionConsent,false);assert.equal(await recordLeadConversion(f.repo,'e-a',now),'not-eligible');});
scenario('PostgreSQL unauthorized or wrong-enquiry withdrawal preserves conversion',async f=>{await recordLeadConversion(f.repo,'e-a',now);assert.equal(await revokeMarketingConversion(f.revoke,'e-a','evt-denied',now),'not-authorized');assert.equal(await revokeMarketingConversion(f.revoke,'e-b','evt-a',now),'not-authorized');assert.equal((await f.rows()).length,1);});
scenario('PostgreSQL withdrawal failure rolls back deletion and consent change',async f=>{await recordLeadConversion(f.repo,'e-a',now);f.failDelete();assert.equal(await revokeMarketingConversion(f.revoke,'e-a','evt-a',now),'unavailable');assert.equal((await f.rows()).length,1);assert.equal((await f.lead()).attributionConsent,true);});
scenario('PostgreSQL insertion failure rolls back and leaves accepted lead intact',async f=>{f.failInsert();assert.equal(await recordLeadConversion(f.repo,'e-a',now),'unavailable');assert.equal((await f.rows()).length,0);assert.equal((await f.lead()).accepted,true);});
