import { test } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { applyMappingContract } from './segment-04-gia-transaction-contract.mjs';

// Hard-coded loopback CI service only. Never accepts live connection configuration.
const config={host:'127.0.0.1',port:55432,user:'segment04',password:'fixture-only',database:'segment04_fixture',connectionTimeoutMillis:5000};
const rev='2026-12-15T16:54:58.638Z',old='2026-12-14T11:36:42.763879Z',next='2026-12-14T11:36:42.763880Z';
const sheetId='1GPHd1AB89yxf6CqvmGKvR68kVUxZ26Eh5xSWD4HE5-0',canonical='prj-cp-0197';
const rows=[1,2].map(i=>({id:'fixture-'+i,propertyCode:'WA-'+i,sourceRef:'Commercial Lease Inventory!R'+(i+1),projectId:null,updatedAt:old,portfolio:'Commercial',tab:'Off Lease',sourceMissingFromMasterSheet:false,verificationStatus:i===1?'Verified':'Pending',approvalStatus:'Approved',availabilityStatus:'Available',archiveStatus:'Active',nonDummy:true,projectName:'Gera Imperium Alpha',location:'Kharadi',priceOrRent:40000,builtUpAreaSqFt:800,ownerPhone:'PRIVATE_FIXTURE'}));
const source=rows.map(d=>({code:d.propertyCode,ref:d.sourceRef,projectId:'CP-0197',verification:'Confirmed / Verified',approval:'Approved for Publication',availability:'Available'}));
const batch={sheetId,environment:'TLC2-Staging',revision:rev,proposals:rows.map(d=>({propertyId:d.id,propertyCode:d.propertyCode,sourceRef:d.sourceRef,expectedProjectId:null,expectedUpdatedAt:old,expectedSheetRevision:rev,proposedProjectId:canonical}))};
const version="to_char(updated_at AT TIME ZONE 'UTC','YYYY-MM-DD\"T\"HH24:MI:SS.US\"Z\"') AS version";
const decode=x=>({...x.payload,updatedAt:x.version});
let sequence=0;
async function fixture(t,opts={}){
 const db=new pg.Client(config),peer=new pg.Client(config);
 await db.connect();await peer.connect();
 const schema='seg04_fixture_'+process.pid+'_'+(++sequence);
 t.after(async()=>{await peer.query('ROLLBACK').catch(()=>{});await db.query('ROLLBACK').catch(()=>{});await db.query('DROP SCHEMA IF EXISTS '+schema+' CASCADE');await peer.end();await db.end();});
 await db.query('CREATE SCHEMA '+schema);
 for(const c of [db,peer])await c.query('SET search_path TO '+schema+'; SET lock_timeout TO \'500ms\'; SET statement_timeout TO \'5s\'');
 await db.query("CREATE TABLE projects(id text PRIMARY KEY,division text NOT NULL); CREATE TABLE props(id text PRIMARY KEY,code text NOT NULL,ref text NOT NULL UNIQUE,updated_at timestamptz NOT NULL,payload jsonb NOT NULL); CREATE UNIQUE INDEX props_code_unique ON props(lower(btrim(code)));");
 await db.query('INSERT INTO projects VALUES ($1,$2)',[canonical,'Commercial']);
 for(const row of rows)await db.query('INSERT INTO props VALUES($1,$2,$3,$4,$5)',[row.id,row.propertyCode,row.sourceRef,row.updatedAt,row]);
 const all=async()=>(await db.query('SELECT payload,'+version+' FROM props ORDER BY id')).rows.map(decode);
 const adapter={assertAuthorizedAndStrictVisibilityInstalled:async()=>{if(opts.denied)throw Error('denied');},transaction:async work=>{
  await db.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
  try{
   const tx={
    readFreshSource:async()=>({sheetId,revision:rev,complete:true,canonicalProjectCount:1,rows:source}),
    lockCanonicalProject:async()=>(await db.query('SELECT * FROM projects WHERE id=$1 FOR UPDATE',[canonical])).rows[0],
    lockIdentity:async p=>(await db.query('SELECT payload,'+version+' FROM props WHERE id=$1 OR lower(btrim(code))=lower(btrim($2)) OR ref=$3 ORDER BY id FOR UPDATE',[p.propertyId,p.propertyCode,p.sourceRef])).rows.map(decode),
    compareAndSetProjectId:async p=>{
     if(opts.failSecond&&p.propertyId==='fixture-2')return {affected:0};
     if(opts.beforeCas)await opts.beforeCas(peer,p);
     const result=await db.query("UPDATE props SET payload=jsonb_set(jsonb_set(payload,'{projectId}',to_jsonb($1::text)),'{updatedAt}',to_jsonb($2::text)), updated_at=$2::timestamptz WHERE id=$3 AND code=$4 AND ref=$5 AND updated_at=$6::timestamptz AND payload->>'projectId' IS NOT DISTINCT FROM $7::text RETURNING payload,"+version,[p.proposedProjectId,next,p.propertyId,p.propertyCode,p.sourceRef,p.expectedUpdatedAt,p.expectedProjectId]);
     return {affected:result.rowCount,row:result.rows[0]?decode(result.rows[0]):null};
    },
    readCurrentSourceRevision:async()=>opts.drift?'changed':rev
   };
   const result=await work(tx);await db.query('COMMIT');return result;
  }catch(e){await db.query('ROLLBACK');throw e;}
 }};
 return {db,peer,adapter,all};
}
test('PG jsonb CAS retains all protected payload fields and microseconds',async t=>{
 const f=await fixture(t);assert.equal(Date.parse(old),Date.parse(next));
 assert.deepEqual(await applyMappingContract(batch,f.adapter),{mapped:2,strictStatusCandidates:1,publicationChanged:false});
 assert.deepEqual(await f.all(),rows.map(r=>({...r,projectId:canonical,updatedAt:next})));
});
test('PG one-microsecond stale row rejects entire mapping',async t=>{
 const f=await fixture(t);await f.db.query('UPDATE props SET updated_at=$1 WHERE id=$2',[next,'fixture-2']);
 await assert.rejects(applyMappingContract(batch,f.adapter),/stale-or-conflicting-row/);
 assert.ok((await f.all()).every(r=>r.projectId===null));
});
test('PG rollback after second CAS restores actual first update',async t=>{
 const f=await fixture(t,{failSecond:true});await assert.rejects(applyMappingContract(batch,f.adapter),/cas-or-payload-mismatch/);assert.deepEqual(await f.all(),rows);
});
test('PG source drift aborts and rolls back all changes',async t=>{
 const f=await fixture(t,{drift:true});await assert.rejects(applyMappingContract(batch,f.adapter),/source-changed-before-commit/);assert.deepEqual(await f.all(),rows);
});
test('PG independent writer blocked while mapping holds row locks',async t=>{
 let conflicts=0;
 const f=await fixture(t,{beforeCas:async(peer,p)=>{
  await assert.rejects(peer.query('UPDATE props SET updated_at=$1 WHERE id=$2',[next,p.propertyId]),e=>e.code==='55P03');conflicts++;
 }});
 await applyMappingContract(batch,f.adapter);assert.equal(conflicts,2);
});
test('PG serializable stale snapshot cannot overwrite winning transaction',async t=>{
 const f=await fixture(t);await f.peer.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
 await f.peer.query('SELECT updated_at FROM props WHERE id=$1',['fixture-1']);
 await applyMappingContract(batch,f.adapter);
 await assert.rejects(f.peer.query('UPDATE props SET updated_at=$1 WHERE id=$2',[old,'fixture-1']),e=>e.code==='40001');
 await f.peer.query('ROLLBACK');assert.equal((await f.all())[0].projectId,canonical);
});
test('PG normalized code and exact reference uniqueness enforced across projects',async t=>{
 const f=await fixture(t);
 for(const [code,ref] of [[' wa-1 ','Commercial Lease Inventory!R9'],['new',rows[0].sourceRef]]){
  await assert.rejects(f.peer.query('INSERT INTO props VALUES($1,$2,$3,$4,$5)',['phantom',code,ref,old,{projectId:'other'}]),e=>e.code==='23505');
 }
});
test('PG stale replay fails and prior mapping remains committed',async t=>{
 const f=await fixture(t);await applyMappingContract(batch,f.adapter);
 await assert.rejects(applyMappingContract(batch,f.adapter),/stale-or-conflicting-row/);assert.ok((await f.all()).every(r=>r.projectId===canonical));
});
test('PG authorization gate denies without writes',async t=>{
 const f=await fixture(t,{denied:true});await assert.rejects(applyMappingContract(batch,f.adapter),/denied/);assert.deepEqual(await f.all(),rows);
});
