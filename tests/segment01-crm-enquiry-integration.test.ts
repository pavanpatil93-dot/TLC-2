import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { createTlcApiApp, type TlcServerDeps } from '../server/app.js';
import { createPostgresRepository } from '../server/db.js';
import { isEnquiryStatus, InvalidEnquiryStatusError } from '../server/enquiryStatus.js';
import { enquiryRetryIdentity, EnquiryRetryConflict } from '../server/enquiryDeliveryPolicy.js';
import { filterEnquiriesForPrincipal } from '../server/projections.js';
import { matchPropertiesForLead } from '../src/utils/matching.js';
import { UserRole, InventoryTab, AvailabilityStatus, ArchiveStatus, type EnquiryStatus, type PropertyEnquiry, type CrmLead, type PropertyItem } from '../src/types/tlc.js';
import type { AuthenticatedPrincipal } from '../server/roles.js';
import type { ServerRuntimeConfig } from '../server/config.js';

const actor = (role:UserRole=UserRole.OWNER, status:AuthenticatedPrincipal['status']='Active', id='owner-a'):AuthenticatedPrincipal => ({
  id, role, status, tokenVerified:true, email:id+'@theleasingcompany.in', name:'Synthetic actor',phone:'',division:'Commercial',authProvider:'email'
});
const row = {id:'enq-a',kind:'Property Enquiry',projectName:'Synthetic project',location:'Kharadi',requesterId:'client-a',requesterName:'Synthetic client',requesterRole:UserRole.CLIENT,requesterPhone:'9000000000',requesterEmail:'client@example.invalid',ownerAccountId:'owner-a',message:'Synthetic enquiry',status:'New',createdAt:'2026-01-01',updatedAt:'2026-01-01',privateExtension:'PRIVATE_EXTENSION'} as PropertyEnquiry;
async function request(p:AuthenticatedPrincipal|null, body:unknown, mode:'normal'|'missing'|'error'='normal'){
  let calls=0; let passedActor:AuthenticatedPrincipal|undefined;
  const deps={config:{isProduction:false,resolvedAllowedOrigins:[]},authService:{verifyAccessToken:async()=>p},
    db:{updateEnquiryStatus:async(id:string,status:EnquiryStatus,a:AuthenticatedPrincipal)=>{
      calls++;passedActor=a;
      if(mode==='error')throw Error('PRIVATE_BACKEND_ERROR');
      if(mode==='missing'||(a.role===UserRole.OWNER&&a.id!==row.ownerAccountId))return null;
      return {...row,id,status};
    }},masterSheet:{}} as unknown as TlcServerDeps;
  const server=createTlcApiApp(deps).listen(0,'127.0.0.1');
  try{await once(server,'listening');const addr=server.address();assert.ok(addr&&typeof addr!=='string');
    const res=await fetch('http://127.0.0.1:'+addr.port+'/api/enquiries/enq-a',{method:'PATCH',headers:{'Content-Type':'application/json',Authorization:'Bearer synthetic'},body:JSON.stringify(body)});
    return {status:res.status,body:await res.json(),cache:res.headers.get('cache-control'),calls,passedActor};
  }finally{await new Promise<void>((resolve,reject)=>server.close(err=>err?reject(err):resolve()));}
}
test('strict enum and invalid input rejected without database',async()=>{
  for(const status of ['New','Site Visit Scheduled','In Progress','Closed'])assert.equal(isEnquiryStatus(status),true);
  const repo=createPostgresRepository({} as ServerRuntimeConfig);
  try{for(const status of [null,undefined,'closed','Sold',{},1,' Closed ']){
    assert.equal(isEnquiryStatus(status),false);
    await assert.rejects(repo.updateEnquiryStatus('enq-a',status as EnquiryStatus,actor()),InvalidEnquiryStatusError);
  }}finally{await repo.close();}
});
test('HTTP guest, read-only, suspended, pending and unrelated role denied before repository',async()=>{
  for(const p of [null,actor(UserRole.READ_ONLY),actor(UserRole.ADMIN,'Suspended'),actor(UserRole.OWNER,'Pending Approval'),actor(UserRole.CLIENT),actor(UserRole.BROKER),{...actor(),tokenVerified:false} as unknown as AuthenticatedPrincipal]){
    const result=await request(p,{status:'Closed'});
    assert.equal(result.status,p?403:401);assert.equal(result.calls,0);assert.match(result.cache??'',/no-store/);
  }
});
test('HTTP invalid enum and additional authority fields denied',async()=>{
  for(const body of [{},{status:'Sold'},{status:'Closed',ownerAccountId:'owner-a'},{status:['Closed']},{status:' Closed '}]){
    const r=await request(actor(),body);
    assert.equal(r.status,400);assert.equal(r.calls,0);assert.match(r.cache??'',/no-store/);
  }
});
test('HTTP associated owner receives scoped response without private extension',async()=>{
  const r=await request(actor(),{status:'Closed'});
  assert.equal(r.status,200);assert.equal(r.calls,1);assert.equal(r.passedActor?.id,'owner-a');assert.equal(r.body.enquiry.status,'Closed');
  assert.doesNotMatch(JSON.stringify(r.body),/9000000000|client@example.invalid|PRIVATE_EXTENSION/);assert.match(r.cache??'',/no-store/);
});
test('HTTP missing and unrelated owner use same non-disclosing response',async()=>{
  const x=await request(actor(UserRole.OWNER,'Active','other'),{status:'Closed'});
  const y=await request(actor(),{status:'Closed'},'missing');
  assert.equal(x.status,404);assert.equal(y.status,404);assert.deepEqual(x.body,y.body);
});
test('HTTP internal error does not disclose implementation',async()=>{
  const r=await request(actor(),{status:'Closed'},'error');
  assert.equal(r.status,503);assert.doesNotMatch(JSON.stringify(r.body),/PRIVATE_BACKEND_ERROR/);assert.match(r.cache??'',/no-store/);
});
test('third party enquiry projection drops arbitrary persisted extension',()=>{
  const v=filterEnquiriesForPrincipal([row],actor(UserRole.READ_ONLY,'Active','reader'));
  assert.equal(v.length,1);assert.doesNotMatch(JSON.stringify(v),/PRIVATE_EXTENSION|9000000000|client@example.invalid/);
});
test('unverified commercial amount cannot earn budget qualification',()=>{
  const lead={id:'lead',name:'Synthetic',segment:'Commercial',requirement:'Office investment',propertyType:'Office',transaction:'Pre-Leased',location:'Kharadi',budget:'1 Cr',budgetNumeric:10000000,notes:'',carpetSqFt:500} as CrmLead;
  const p={id:'investment',tab:InventoryTab.PRE_LEASED,transactionType:'Pre-Leased Sale',portfolio:'Commercial',location:'Kharadi',carpetAreaSqFt:500,priceOrRent:10000000,priceSale:20000000,availabilityStatus:AvailabilityStatus.AVAILABLE,archiveStatus:ArchiveStatus.ACTIVE} as PropertyItem;
  const result=matchPropertiesForLead([p],lead)[0];
  assert.ok(result);assert.ok(result.mismatchNotes.includes('Asking price unverified; budget fit unknown'));assert.ok(!result.reasons.some(s=>s.includes('Within target budget')||s.includes('flexibility')));
});

// All PostgreSQL cases use the explicit disposable inventory CI service only.
// No URL from application, staging or production environment is accepted.
async function fixture(fn:(repo:ReturnType<typeof createPostgresRepository>,pool:Pool,owner:AuthenticatedPrincipal)=>Promise<void>){
  assert.equal(process.env.TLC_SYNTHETIC_INVENTORY_DB,'1','Disposable fixture required');
  const schema='enq_fixture_'+randomUUID().replace(/-/g,'');
  const rootUrl='postgresql://tlc_fixture:fixture-only-password@localhost:55433/tlc_inventory_fixture';
  const root=new Pool({connectionString:rootUrl,ssl:false});
  const url=new URL(rootUrl);url.searchParams.set('options','-c search_path='+schema);url.searchParams.set('application_name',schema);
  const pool=new Pool({connectionString:url.toString(),ssl:false});
  const repo=createPostgresRepository({databaseUrl:url.toString(),isVercel:false} as ServerRuntimeConfig);
  const owner=actor();
  try{
    await root.query('CREATE SCHEMA '+schema);
    await pool.query('CREATE TABLE tlc_user_profiles(user_id TEXT PRIMARY KEY,email TEXT NOT NULL,role TEXT NOT NULL,status TEXT NOT NULL)');
    await pool.query('CREATE TABLE tlc_enquiries(id TEXT PRIMARY KEY,status TEXT NOT NULL,payload JSONB NOT NULL,property_id TEXT,requester_id TEXT,created_at TIMESTAMPTZ)');
    await pool.query('INSERT INTO tlc_user_profiles VALUES ($1,$2,$3,$4)',[owner.id,owner.email,owner.role,owner.status]);
    await pool.query('INSERT INTO tlc_enquiries(id,status,payload) VALUES ($1,$2,$3::jsonb)',[row.id,row.status,JSON.stringify(row)]);
    await fn(repo,pool,owner);
  }finally{await repo.close();await pool.end();try{await root.query('DROP SCHEMA IF EXISTS '+schema+' CASCADE');}finally{await root.end();}}
}
test('PostgreSQL current owner update preserves unrelated payload; missing and forged actors denied',()=>fixture(async(repo,pool,owner)=>{
  const result=await repo.updateEnquiryStatus(row.id,'Closed',owner);
  assert.equal(result?.status,'Closed');assert.equal(result?.message,row.message);assert.equal((await pool.query('SELECT payload FROM tlc_enquiries')).rows[0].payload.privateExtension,'PRIVATE_EXTENSION');
  assert.equal(await repo.updateEnquiryStatus('missing','New',owner),null);
  assert.equal(await repo.updateEnquiryStatus(row.id,'New',actor(UserRole.ADMIN,'Active',owner.id)),null);
  assert.equal(await repo.updateEnquiryStatus(row.id,'New',actor(UserRole.OWNER,'Active','other')),null);
  await pool.query("UPDATE tlc_user_profiles SET status='Suspended' WHERE user_id=$1",[owner.id]);
  assert.equal(await repo.updateEnquiryStatus(row.id,'New',owner),null);
  assert.equal((await pool.query('SELECT status FROM tlc_enquiries')).rows[0].status,'Closed');
}));
// Require observable blocking on the competing transaction, rather than
// assuming that starting a promise before COMMIT proves concurrency.
async function waitForBlockedMutation(pool:Pool, blockerPid:number, statement:string) {
  const {rows:[identity]}=await pool.query<{application_name:string}>("SELECT current_setting('application_name') AS application_name");
  const deadline=Date.now()+5000;
  while(Date.now()<deadline){
    const blocked=await pool.query(
      "SELECT pid FROM pg_stat_activity WHERE application_name=$1 AND wait_event_type='Lock' AND $2=ANY(pg_blocking_pids(pid)) AND query LIKE $3",
      [identity.application_name,blockerPid,statement]
    );
    if(blocked.rowCount===1)return;
    await new Promise(resolve=>setTimeout(resolve,25));
  }
  assert.fail('Expected repository mutation to wait on the exact fixture transaction');
}
test('PostgreSQL concurrent owner reassignment denies stale owner mutation',()=>fixture(async(repo,pool,owner)=>{
  const client=await pool.connect();let pending:ReturnType<typeof repo.updateEnquiryStatus>|undefined;
  try{
    await client.query('BEGIN');
    await client.query("UPDATE tlc_enquiries SET payload=jsonb_set(payload,'{ownerAccountId}',to_jsonb($2::text),true) WHERE id=$1",[row.id,'owner-b']);
    pending=repo.updateEnquiryStatus(row.id,'Closed',owner);void pending.catch(()=>{});
    const {rows:[blocker]}=await client.query<{pid:number}>('SELECT pg_backend_pid() AS pid');
    await waitForBlockedMutation(pool,blocker.pid,'%UPDATE tlc_enquiries%');
    await client.query('COMMIT');
    assert.equal(await pending,null);
    const saved=(await pool.query('SELECT status,payload FROM tlc_enquiries')).rows[0];
    assert.equal(saved.status,'New');assert.equal(saved.payload.ownerAccountId,'owner-b');
  }finally{await client.query('ROLLBACK').catch(()=>{});client.release();await pending?.catch(()=>{});}
}));
test('PostgreSQL concurrent unrelated payload edit preserved by status mutation',()=>fixture(async(repo,pool,owner)=>{
  const client=await pool.connect();let pending:ReturnType<typeof repo.updateEnquiryStatus>|undefined;
  try{
    await client.query('BEGIN');
    await client.query("UPDATE tlc_enquiries SET payload=jsonb_set(payload,'{message}',to_jsonb($2::text),true) WHERE id=$1",[row.id,'concurrent edit']);
    pending=repo.updateEnquiryStatus(row.id,'In Progress',owner);void pending.catch(()=>{});
    const {rows:[blocker]}=await client.query<{pid:number}>('SELECT pg_backend_pid() AS pid');
    await waitForBlockedMutation(pool,blocker.pid,'%UPDATE tlc_enquiries%');
    await client.query('COMMIT');
    const result=await pending;assert.equal(result?.message,'concurrent edit');assert.equal(result?.status,'In Progress');
  }finally{await client.query('ROLLBACK').catch(()=>{});client.release();await pending?.catch(()=>{});}
}));
test('PostgreSQL persisted actor revocation committed before mutation denies write',()=>fixture(async(repo,pool,owner)=>{
  const client=await pool.connect();let pending:ReturnType<typeof repo.updateEnquiryStatus>|undefined;
  try{
    await client.query('BEGIN');
    await client.query("UPDATE tlc_user_profiles SET status='Suspended' WHERE user_id=$1",[owner.id]);
    pending=repo.updateEnquiryStatus(row.id,'Closed',owner);void pending.catch(()=>{});
    const {rows:[blocker]}=await client.query<{pid:number}>('SELECT pg_backend_pid() AS pid');
    await waitForBlockedMutation(pool,blocker.pid,'%SELECT email, role, status FROM tlc_user_profiles%');
    await client.query('COMMIT');
    assert.equal(await pending,null);
    assert.equal((await pool.query('SELECT status FROM tlc_enquiries')).rows[0].status,'New');
  }finally{await client.query('ROLLBACK').catch(()=>{});client.release();await pending?.catch(()=>{});}
}));


test('PostgreSQL concurrent retries persist exactly one receipt; conflicting replay is rejected',()=>fixture(async(repo,pool)=>{
  const incoming={...row,propertyId:'p-retry',contactConsent:true,contactConsentVersion:'tlc-enquiry-contact-v1',message:'Synthetic retry'};
  const key='fixture_retry_123456';
  const record={...incoming,...enquiryRetryIdentity(incoming,key,'2026-12-16')};
  const saved=await Promise.all(Array.from({length:8},()=>repo.createEnquiry(record)));
  assert.ok(saved.every(item=>item.id===record.id));
  assert.equal((await pool.query('SELECT id FROM tlc_enquiries WHERE id=$1',[record.id])).rowCount,1);
  const changed={...incoming,message:'Changed request'};
  await assert.rejects(repo.createEnquiry({...changed,...enquiryRetryIdentity(changed,key,'2026-12-16')}),EnquiryRetryConflict);
  const second={...incoming,requesterId:'client-b'};
  const other=await repo.createEnquiry({...second,...enquiryRetryIdentity(second,key,'2026-12-16')});
  assert.notEqual(other.id,record.id);
  assert.equal((await pool.query('SELECT id FROM tlc_enquiries WHERE id=$1',[other.id])).rowCount,1);
  assert.equal((await repo.getEnquiryById(record.id))?.message,'Synthetic retry');
}));
