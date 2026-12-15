import {test} from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {randomBytes} from 'node:crypto';
import {manageCampaign,type CampaignAdminRepository,type CampaignAdminTransaction,type CampaignCommand} from '../server/marketingCampaignAdmin.js';
import {retryWithdrawal,type WithdrawalQueue} from '../server/marketingWithdrawalRetry.js';
import type {RevocationRepository} from '../server/marketingConsentRevocation.js';

const enabled=process.env.TLC_SEGMENT11_SYNTHETIC_PG==='1';
const now=new Date('2026-12-15T10:00:00Z');
const command:CampaignCommand={kind:'create',id:'gia-share',source:'whatsapp',medium:'messaging',startsAt:'2026-12-01T00:00:00Z',endsAt:'2027-01-01T00:00:00Z',expectedVersion:0,eventId:'evt-1'};
async function fixture(){
  if(!enabled)throw Error('fixture_only');
  const config={host:'127.0.0.1',port:55431,user:'tlc_fixture',password:'tlc_fixture',database:'tlc_fixture',connectionTimeoutMillis:5000};
  let pool=new pg.Pool(config);
  const s='s11_admin_'+randomBytes(8).toString('hex');
  await pool.query('CREATE SCHEMA '+s);
  await pool.query(`CREATE TABLE ${s}.campaigns(id text PRIMARY KEY,version integer NOT NULL CHECK(version>0),payload jsonb NOT NULL);
    CREATE TABLE ${s}.history(event_id text PRIMARY KEY,campaign_id text NOT NULL REFERENCES ${s}.campaigns(id),version integer NOT NULL,payload jsonb NOT NULL,UNIQUE(campaign_id,version));
    CREATE FUNCTION ${s}.immutable() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'immutable_history'; END; $$;
    CREATE TRIGGER immutable_history BEFORE UPDATE OR DELETE ON ${s}.history FOR EACH ROW EXECUTE FUNCTION ${s}.immutable();
    CREATE TABLE ${s}.leads(id text PRIMARY KEY,accepted boolean NOT NULL,consent boolean NOT NULL,capture text,revoked_at text);
    CREATE TABLE ${s}.conversions(enquiry_id text PRIMARY KEY REFERENCES ${s}.leads(id));
    CREATE TABLE ${s}.queue(event_id text PRIMARY KEY,enquiry_id text NOT NULL REFERENCES ${s}.leads(id),verified boolean NOT NULL,recorded_at text NOT NULL,completed boolean NOT NULL DEFAULT false);
    INSERT INTO ${s}.leads VALUES ('e-a',true,true,'synthetic-capture',NULL);
    INSERT INTO ${s}.conversions VALUES ('e-a');
    INSERT INTO ${s}.queue VALUES ('withdraw-a','e-a',true,'2026-12-15T09:00:00Z',false)`);
  let failHistory=false,failCleanup=false,failReceipt=false;
  async function transaction<T>(fn:(c:pg.PoolClient)=>Promise<T>):Promise<T>{
    const c=await pool.connect();try{await c.query('BEGIN');await c.query("SET LOCAL lock_timeout='5s'");const result=await fn(c);await c.query('COMMIT');return result;}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
  }
  const admin:CampaignAdminRepository={transaction:fn=>transaction(async c=>{
    const tx:CampaignAdminTransaction={
      verifyActor:async id=>id==='admin'?{accountId:id,active:true,canManageCommercialCampaigns:true}:null,
      lockCampaign:async id=>{await c.query('SELECT pg_advisory_xact_lock(hashtext($1))',[s+':'+id]);return (await c.query(`SELECT payload FROM ${s}.campaigns WHERE id=$1 FOR UPDATE`,[id])).rows[0]?.payload??null;},
      eventExists:async id=>!!(await c.query(`SELECT event_id FROM ${s}.history WHERE event_id=$1`,[id])).rowCount,
      persistVersion:async(prev,next)=>{const r=prev?await c.query(`UPDATE ${s}.campaigns SET version=$1,payload=$2 WHERE id=$3 AND version=$4`,[next.version,JSON.stringify(next),next.id,prev.version]):await c.query(`INSERT INTO ${s}.campaigns VALUES($1,$2,$3) ON CONFLICT(id) DO NOTHING`,[next.id,next.version,JSON.stringify(next)]);return r.rowCount===1;},
      appendHistory:async e=>{if(failHistory)throw Error('injected_history_failure');await c.query(`INSERT INTO ${s}.history VALUES($1,$2,$3,$4)`,[e.eventId,e.current.id,e.current.version,JSON.stringify(e)]);}
    };return fn(tx);
  })};
  const revoke:RevocationRepository={transaction:fn=>transaction(async c=>fn({
    lockVerifiedWithdrawal:async(id,eventId)=>{const lead=(await c.query(`SELECT * FROM ${s}.leads WHERE id=$1 FOR UPDATE`,[id])).rows[0];const q=(await c.query(`SELECT * FROM ${s}.queue WHERE event_id=$1 AND enquiry_id=$2`,[eventId,id])).rows[0];return lead&&q?{enquiryId:id,eventId,authorized:q.verified,eventRecordedAt:q.recorded_at,consentRevokedAt:lead.revoked_at}:null;},
    withdrawAndClearCapture:async(id,_event,at)=>{await c.query(`UPDATE ${s}.leads SET consent=false,capture=NULL,revoked_at=$2 WHERE id=$1`,[id,at]);},
    deleteConversion:async id=>{await c.query(`DELETE FROM ${s}.conversions WHERE enquiry_id=$1`,[id]);if(failCleanup)throw Error('injected_cleanup_failure');}
  }))};
  const queue:WithdrawalQueue={
    readVerifiedPending:async eventId=>{const r=(await pool.query(`SELECT * FROM ${s}.queue WHERE event_id=$1 AND verified AND NOT completed`,[eventId])).rows[0];return r?{enquiryId:r.enquiry_id,eventId:r.event_id}:null;},
    markCompleted:async(eventId,id)=>{if(failReceipt)throw Error('injected_receipt_failure');const r=await pool.query(`UPDATE ${s}.queue SET completed=true WHERE event_id=$1 AND enquiry_id=$2 AND verified`,[eventId,id]);if(r.rowCount!==1)throw Error('missing_event');}
  };
  return {admin,revoke,queue,
    campaigns:async()=>(await pool.query(`SELECT payload FROM ${s}.campaigns`)).rows.map(r=>r.payload),
    history:async()=>(await pool.query(`SELECT payload FROM ${s}.history ORDER BY version`)).rows.map(r=>r.payload),
    immutable:async()=>pool.query(`UPDATE ${s}.history SET payload='{}'`),
    immutableDelete:async()=>pool.query(`DELETE FROM ${s}.history`),
    lead:async()=>(await pool.query(`SELECT * FROM ${s}.leads`)).rows[0],
    conversions:async()=>(await pool.query(`SELECT * FROM ${s}.conversions`)).rowCount,
    pending:async()=>!!(await pool.query(`SELECT * FROM ${s}.queue WHERE NOT completed`)).rowCount,
    failHistory:()=>{failHistory=true;},cleanupFailure:(v:boolean)=>{failCleanup=v;},receiptFailure:(v:boolean)=>{failReceipt=v;},
    reconnect:async()=>{await pool.end();pool=new pg.Pool(config);},close:()=>pool.end()};
}
function scenario(name:string,fn:(f:Awaited<ReturnType<typeof fixture>>)=>Promise<void>){test(name,{skip:!enabled},async()=>{const f=await fixture();try{await fn(f);}finally{await f.close();}});}
const create=(f:Awaited<ReturnType<typeof fixture>>,cmd=command)=>manageCampaign(f.admin,cmd,'admin',now);
scenario('campaign state and immutable history persist across pool reconnect',async f=>{await create(f);await create(f,{kind:'pause',id:command.id,expectedVersion:1,eventId:'evt-2'});await create(f,{kind:'retire',id:command.id,expectedVersion:2,eventId:'evt-3'});await f.reconnect();assert.equal((await f.campaigns())[0].state,'Retired');assert.deepEqual((await f.history()).map(e=>e.current.version),[1,2,3]);await assert.rejects(f.immutable(),/immutable_history/);await assert.rejects(f.immutableDelete(),/immutable_history/);});
scenario('independent concurrent create has one canonical campaign',async f=>{const r=await Promise.allSettled([create(f),create(f,{...command,eventId:'evt-2'})]);assert.equal(r.filter(x=>x.status==='fulfilled').length,1);assert.equal((await f.campaigns()).length,1);assert.equal((await f.history()).length,1);});
scenario('competing pause retire CAS only advances one version',async f=>{await create(f);const r=await Promise.allSettled([create(f,{kind:'pause',id:command.id,expectedVersion:1,eventId:'evt-2'}),create(f,{kind:'retire',id:command.id,expectedVersion:1,eventId:'evt-3'})]);assert.equal(r.filter(x=>x.status==='fulfilled').length,1);assert.equal((await f.campaigns())[0].version,2);assert.equal((await f.history()).length,2);});
scenario('global event uniqueness rolls back concurrent other campaign',async f=>{const r=await Promise.allSettled([create(f),create(f,{...command,id:'other'})]);assert.equal(r.filter(x=>x.status==='fulfilled').length,1);assert.equal((await f.campaigns()).length,1);assert.equal((await f.history()).length,1);});
scenario('unauthorized actor and failed history leave no campaign',async f=>{await assert.rejects(manageCampaign(f.admin,command,'guest',now),/unauthorized/);f.failHistory();await assert.rejects(create(f),/injected_history_failure/);assert.equal((await f.campaigns()).length,0);});
scenario('durable pending withdrawal survives cleanup rollback and reconnect',async f=>{f.cleanupFailure(true);assert.equal(await retryWithdrawal(f.queue,f.revoke,'withdraw-a',now),'pending');await f.reconnect();assert.equal(await f.pending(),true);assert.equal(await f.conversions(),1);assert.equal((await f.lead()).consent,true);f.cleanupFailure(false);assert.equal(await retryWithdrawal(f.queue,f.revoke,'withdraw-a',now),'completed');assert.equal(await f.conversions(),0);assert.equal((await f.lead()).accepted,true);});
scenario('receipt failure survives reconnect and idempotent retry clears pending',async f=>{f.receiptFailure(true);assert.equal(await retryWithdrawal(f.queue,f.revoke,'withdraw-a',now),'pending');await f.reconnect();assert.equal(await f.pending(),true);assert.equal(await f.conversions(),0);assert.equal((await f.lead()).capture,null);f.receiptFailure(false);assert.equal(await retryWithdrawal(f.queue,f.revoke,'withdraw-a',now),'completed');assert.equal(await f.pending(),false);});
scenario('concurrent withdrawal retries preserve accepted lead and one completed event',async f=>{const r=await Promise.all([retryWithdrawal(f.queue,f.revoke,'withdraw-a',now),retryWithdrawal(f.queue,f.revoke,'withdraw-a',now)]);assert.ok(r.includes('completed'));assert.equal(await f.pending(),false);assert.equal(await f.conversions(),0);assert.equal((await f.lead()).accepted,true);});
