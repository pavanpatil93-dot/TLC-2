import {test} from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {randomBytes} from 'node:crypto';
import {reviewOwnedIntake,type IntakeActor} from '../server/commercialWhatsAppIntake.js';
import {saveIntakeDraft,type DraftRepository,type DraftTransaction,type DraftSelection} from '../server/commercialIntakeDraftRepository.js';
const enabled=process.env.TLC_SEGMENT11_SYNTHETIC_PG==='1';
const actor:IntakeActor={accountId:'a-1',active:true,tokenVerified:true,canReviewCommercialDrafts:true};
const raw='Office for rent; Project: Sample Park; Location: Kharadi; Carpet: 500 sqft; Monthly rent: 40k';
const snapshot={complete:true,revision:'r1',projects:[{id:'prj-1',officialName:'Sample Park',locality:'Kharadi',division:'Commercial',active:true,identityVerified:true}]} as const;
async function fixture(){
 if(!enabled)throw Error('fixture_only');
 const config={host:'127.0.0.1',port:55431,user:'tlc_fixture',password:'tlc_fixture',database:'tlc_fixture',connectionTimeoutMillis:5000};
 let pool=new pg.Pool(config);
 const s='s11_draft_'+randomBytes(8).toString('hex');
 await pool.query('CREATE SCHEMA '+s);
 await pool.query(`CREATE TABLE ${s}.actors(id text PRIMARY KEY,active boolean NOT NULL); CREATE TABLE ${s}.sources(account_id text REFERENCES ${s}.actors(id),id text,version text NOT NULL,raw text NOT NULL,PRIMARY KEY(account_id,id)); CREATE TABLE ${s}.drafts(account_id text,source_id text,block_index integer CHECK(block_index BETWEEN 0 AND 19),id text UNIQUE NOT NULL,source_version text NOT NULL,version integer CHECK(version>0),payload jsonb NOT NULL,PRIMARY KEY(account_id,source_id,block_index),FOREIGN KEY(account_id,source_id) REFERENCES ${s}.sources(account_id,id)); CREATE TABLE ${s}.receipts(account_id text REFERENCES ${s}.actors(id),operation_id text,payload jsonb NOT NULL,PRIMARY KEY(account_id,operation_id))`);
 await pool.query('INSERT INTO '+s+'.actors VALUES ($1,true),($2,true)',['a-1','a-2']);
 await pool.query('INSERT INTO '+s+'.sources VALUES ($1,$2,$3,$4),($5,$2,$3,$4)',['a-1','source-1','v1',raw,'a-2']);
 let fail=false;
 const repo:DraftRepository={async transaction<T>(fn:(tx:DraftTransaction)=>Promise<T>):Promise<T>{
  const c=await pool.connect();
  try{
   await c.query('BEGIN');await c.query("SET LOCAL lock_timeout='5s'");
   const tx:DraftTransaction={
    verifyActor:async id=>{const a=(await c.query('SELECT * FROM '+s+'.actors WHERE id=$1 FOR UPDATE',[id])).rows[0];return a?{accountId:id,active:a.active,tokenVerified:true,canReviewCommercialDrafts:a.active}:null;},
    readOwnedSource:async(a,id)=>{const r=(await c.query('SELECT * FROM '+s+'.sources WHERE account_id=$1 AND id=$2 FOR SHARE',[a,id])).rows[0];return r?{id,accountId:a,version:r.version,raw:r.raw}:null;},
    readCanonicalSnapshot:async()=>snapshot,
    lockDraft:async(a,id,i)=>(await c.query('SELECT payload FROM '+s+'.drafts WHERE account_id=$1 AND source_id=$2 AND block_index=$3 FOR UPDATE',[a,id,i])).rows[0]?.payload??null,
    readReceipt:async(a,id)=>(await c.query('SELECT payload FROM '+s+'.receipts WHERE account_id=$1 AND operation_id=$2',[a,id])).rows[0]?.payload??null,
    persistDraft:async(prev,next)=>{const args=[next.accountId,next.sourceId,next.draftIndex,next.id,next.sourceVersion,next.version,JSON.stringify(next)];
      const r=prev?await c.query('UPDATE '+s+'.drafts SET version=$6,payload=$7 WHERE account_id=$1 AND source_id=$2 AND block_index=$3 AND id=$4 AND source_version=$5 AND version=$8',[...args,prev.version]):await c.query('INSERT INTO '+s+'.drafts VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING',args);return r.rowCount===1;},
    appendReceipt:async(a,r)=>{await c.query('INSERT INTO '+s+'.receipts VALUES($1,$2,$3)',[a,r.operationId,JSON.stringify(r)]);if(fail)throw Error('injected_receipt_failure');}
   };
   const v=await fn(tx);await c.query('COMMIT');return v;
  }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
 }};
 async function command(a=actor):Promise<DraftSelection>{
  const review=await repo.transaction(tx=>reviewOwnedIntake(tx,a,'source-1'));assert.ok(review);
  return {sourceId:'source-1',version:review.version,fingerprint:review.fingerprint,draftIndex:0,expectedVersion:0,operationId:'op-1'};
 }
 return {repo,command,rows:async()=>(await pool.query('SELECT payload FROM '+s+'.drafts')).rows.map(r=>r.payload),receipts:async()=>(await pool.query('SELECT payload FROM '+s+'.receipts')).rows.map(r=>r.payload),
  change:async()=>pool.query("UPDATE "+s+".sources SET version='v2',raw='Shop for sale; Sale price: 90 lakh' WHERE account_id='a-1'"),
  revoke:async()=>pool.query("UPDATE "+s+".actors SET active=false WHERE id='a-1'"),
  fail:()=>{fail=true;},reconnect:async()=>{await pool.end();pool=new pg.Pool(config);},close:()=>pool.end()};
}
function scenario(name:string,fn:(f:Awaited<ReturnType<typeof fixture>>)=>Promise<void>){test(name,{skip:!enabled},async()=>{const f=await fixture();try{await fn(f);}finally{await f.close();}});}
scenario('durable exact retry across independent pool reconnect',async f=>{const c=await f.command(),a=await saveIntakeDraft(f.repo,actor,c);await f.reconnect();assert.deepEqual(await saveIntakeDraft(f.repo,actor,c),a);assert.equal((await f.rows()).length,1);assert.equal((await f.receipts()).length,1);});
scenario('concurrent identical retries preserve one receipt and draft',async f=>{const c=await f.command(),r=await Promise.all([saveIntakeDraft(f.repo,actor,c),saveIntakeDraft(f.repo,actor,c)]);assert.deepEqual(r[0],r[1]);assert.equal((await f.rows()).length,1);assert.equal((await f.receipts()).length,1);});
scenario('competing operations and stale versions cannot overwrite',async f=>{const c=await f.command();const r=await Promise.allSettled([saveIntakeDraft(f.repo,actor,c),saveIntakeDraft(f.repo,actor,{...c,operationId:'op-2'})]);assert.equal(r.filter(x=>x.status==='fulfilled').length,1);const n=await saveIntakeDraft(f.repo,actor,{...c,operationId:'op-3',expectedVersion:1});assert.equal(n.version,2);assert.equal((await f.receipts()).length,2);});
scenario('changed source block cannot overwrite or replay earlier identity',async f=>{const c=await f.command();await saveIntakeDraft(f.repo,actor,c);await f.change();await assert.rejects(saveIntakeDraft(f.repo,actor,c),/stale_source/);const next=await f.command();await assert.rejects(saveIntakeDraft(f.repo,actor,{...next,expectedVersion:1,operationId:'op-2'}),/stale_source/);assert.equal((await f.rows())[0].draft.fields.type,'Office');});
scenario('account-scoped source and operation IDs remain separate',async f=>{const other={...actor,accountId:'a-2'};const c=await f.command(),d=await f.command(other);await assert.rejects(saveIntakeDraft(f.repo,other,c),/stale_source/);await Promise.all([saveIntakeDraft(f.repo,actor,c),saveIntakeDraft(f.repo,other,d)]);assert.equal((await f.rows()).length,2);assert.equal((await f.receipts()).length,2);});
scenario('persisted permission revocation denies replay',async f=>{const c=await f.command();await saveIntakeDraft(f.repo,actor,c);await f.revoke();await assert.rejects(saveIntakeDraft(f.repo,actor,c),/denied/);assert.equal((await f.rows()).length,1);});
scenario('receipt failure rolls back both durable records',async f=>{const c=await f.command();f.fail();await assert.rejects(saveIntakeDraft(f.repo,actor,c),/injected_receipt_failure/);await f.reconnect();assert.equal((await f.rows()).length,0);assert.equal((await f.receipts()).length,0);});
