import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Pool} from 'pg';
import express from 'express';
import {parseIntake,reviewIntake,sealDraft} from '../server/smartIntakeRuntime.mjs';
import {prepareSubmission,createSubmissionService,canonicalCandidates,decryptQueuePayload,AUTHORIZED_SHEET} from '../server/smartIntakeSubmission.mjs';
import {createIntakePostgresStore} from '../server/smartIntakePostgres.mjs';
import {mountIntakeSubmission} from '../server/smartIntakeSubmissionRoutes.ts';
import {createAuthMiddlewares} from '../server/auth.ts';
import {canUseIntake} from '../server/smartIntakeRuntime.mjs';
const secret='aa'.repeat(32), now=Date.now();
const p={id:'fixture-owner-a',role:'Property Owner',status:'Active',tokenVerified:true,division:'External Portal'};
const other={...p,id:'fixture-owner-b'};
const empty={properties:[],projects:[],requirements:[],contacts:[]};
const pdf={id:'file-0',name:'sample.pdf',mime:'application/pdf',base64:Buffer.from('%PDF-1.7 synthetic fixture').toString('base64')};
function draft(principal=p,unit='101',files=[]){
 const d=parseIntake({kind:'listing',text:'Office for lease; rent 55k; built-up 804 sqft',files},principal);
 return reviewIntake(d,[{unitNo:unit,project:'Example',location:'Pune',contactName:'Synthetic',contactPhone:'0000000000'}],principal);
}
function body(principal=p,unit='101',key='fixture-key-000001',files=[]){
 return {token:sealDraft(draft(principal,unit,files),principal.id,secret,now),requestKey:key,files,associations:files.map(f=>({fileId:f.id,recordIndex:0,category:'Brochure',isCover:false}))};
}
test('incomplete draft cannot submit',()=>{const d=parseIntake({kind:'listing',text:'office'},p);assert.throws(()=>prepareSubmission({token:sealDraft(d,p.id,secret),requestKey:'fixture-key-000001'},p,secret),/MISSING_REQUIRED_FIELDS/);});
test('foreign draft denied',()=>assert.throws(()=>prepareSubmission(body(),other,secret),/INVALID_DRAFT/));
test('unauthorized sheet fails closed',()=>assert.throws(()=>createSubmissionService({secret,sheetId:'other'})));
test('existing canonical lease match',()=>assert.deepEqual(canonicalCandidates(draft().records,{...empty,properties:[{portfolio:'Commercial',projectName:' Example ',location:'Pune',unitNumber:'101',transactionType:'Lease'}]}),[true]));
test('canonical commercial project name and locality match',()=>assert.deepEqual(canonicalCandidates([{kind:'project',fields:{project:'Alpha',location:'Kharadi'}}],{...empty,projects:[{officialName:'Alpha',locality:'Kharadi',division:'Commercial'}]}),[true]));
test('missing canonical adapter fails closed',()=>assert.throws(()=>canonicalCandidates(draft().records,{}),/CANONICAL_READ_UNAVAILABLE/));
test('attachment revalidation and encrypted association',()=>{const b=body(p,'101','fixture-key-000002',[pdf]);const x=prepareSubmission(b,p,secret);const payload=decryptQueuePayload(x.encryptedPayload,p.id,secret);assert.equal(payload.associations[0].approval,'pending');assert.equal(payload.attachmentBytes[0].base64,pdf.base64);assert.throws(()=>decryptQueuePayload(x.encryptedPayload,other.id,secret));assert.throws(()=>prepareSubmission({...b,files:[]},p,secret),/ATTACHMENT_MISMATCH/);});
test('PDF cannot be a cover',()=>{const b=body(p,'101','fixture-key-000003',[pdf]);b.associations[0].isCover=true;assert.throws(()=>prepareSubmission(b,p,secret),/INVALID_MEDIA_ASSOCIATION/);});
test('privileged request field denied',()=>assert.throws(()=>prepareSubmission({...body(),published:true},p,secret),/INVALID_REQUEST/));
test('concurrent durable receipt, retry recovery, privacy and rollback using disposable PostgreSQL',async()=>{
 assert.equal(process.env.TLC_SYNTHETIC_INTAKE_DB,'1');
 const pool=new Pool({host:'127.0.0.1',port:55433,database:'tlc_inventory_fixture',user:'tlc_fixture',password:'fixture-only-password',ssl:false,max:5});
 let server;
 try{
  await pool.query(readFileSync(new URL('./fixtures/smart-intake-postgres.sql',import.meta.url),'utf8'));
  const store=createIntakePostgresStore(pool);
  const service=createSubmissionService({store,readCanonical:async()=>empty,secret,sheetId:AUTHORIZED_SHEET});
  const b=body();
  const [a,c]=await Promise.all([service.submit(b,p),service.submit(b,p)]);
  assert.deepEqual(a,c);assert.equal(a.status,'pending_review');assert.equal(a.sync.masterSheet,'blocked_review');assert.equal('duplicateReview' in a,false);
  assert.deepEqual(await service.recoverRequest(b.requestKey,p),a);
  await assert.rejects(service.status(a.id,other),/NOT_FOUND/);
  await assert.rejects(service.submit(body(p,'102'),p),/IDEMPOTENCY_CONFLICT/);
  const second=await service.submit(body(other,'101','fixture-key-000004'),other);
  assert.notEqual(second.id,a.id);
  assert.equal((await pool.query('SELECT duplicate_review FROM tlc_intake_private.receipts WHERE id=$1',[second.id])).rows[0].duplicate_review,true);
  assert.equal((await pool.query('SELECT count(*)::int n FROM tlc_intake_private.audit')).rows[0].n,2);
  assert.equal((await pool.query('SELECT count(*)::int n FROM tlc_intake_private.outbox')).rows[0].n,8);
  // Inject a database constraint failure and confirm the entire candidate rolls back.
  await pool.query("ALTER TABLE tlc_intake_private.audit ADD CONSTRAINT fixture_reject CHECK (actor <> 'fixture-owner-c')");
  const third={...p,id:'fixture-owner-c'};
  await assert.rejects(service.submit(body(third,'999','fixture-key-000005'),third));
  assert.equal((await pool.query('SELECT count(*)::int n FROM tlc_intake_private.receipts')).rows[0].n,2);
  // Real HTTP route with the existing authorization middleware and a synthetic auth provider.
  const app=express();app.use(express.json());const auth=createAuthMiddlewares({verifyAccessToken:async token=>token==='a'?p:token==='b'?other:null});
  app.use(auth.attachPrincipal);mountIntakeSubmission(app,auth.requirePermission(canUseIntake),service);
  server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));});
  const url='http://127.0.0.1:'+server.address().port;
  const post=(path,data,token)=>fetch(url+path,{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(data)});
  assert.equal((await post('/api/intake/receipt/status',{id:a.id})).status,401);
  assert.equal((await post('/api/intake/receipt/status',{id:a.id},'b')).status,404);
  const response=await post('/api/intake/receipt/recover',{requestKey:b.requestKey},'a');assert.equal(response.status,200);assert.equal((await response.json()).receipt.id,a.id);
  const retry=await post('/api/intake/submit',b,'a');assert.equal(retry.status,200);assert.equal((await retry.json()).receipt.id,a.id);
  assert.equal((await post('/api/intake/submit',body(p,'102'),'a')).status,409);
 }finally{
  if(server)await new Promise(resolve=>server.close(resolve));
  await pool.end();
 }
});
