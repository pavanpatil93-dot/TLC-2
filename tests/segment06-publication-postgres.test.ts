import {test,before,after,beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {Pool} from 'pg';
import {once} from 'node:events';
import express from 'express';
import {createAuthMiddlewares,type AuthService} from '../server/auth.js';
import {createOperationalDashboardRouter,OPERATIONAL_DASHBOARD_PATH} from '../server/superAdminOperationalRoute.js';
import {executePublication,type PublicationEvidence, type PublicationContinuity, publicationEvidenceDigest} from '../server/superAdminTransactionalPublication.js';
import {createSuperAdminRuntime,type AuthorizedEvidenceRepository} from '../server/superAdminRuntime.js';
import {createTransactionalPublicationRepository} from '../server/superAdminPublicationPostgres.js';
import {UserRole,InventoryTab,AvailabilityStatus,ArchiveStatus,VerificationStatus} from '../src/types/tlc.js';
import type {AuthenticatedPrincipal} from '../server/roles.js';
if(process.env.SEGMENT06_DISPOSABLE_PUBLICATION_PG!=='1')throw Error('Requires dedicated disposable publication PostgreSQL fixture');
const pool=new Pool({host:'127.0.0.1',port:55437,database:'publication_fixture',user:'fixture',password:'fixture-only',max:4,connectionTimeoutMillis:2000});
const v='2026-01-01T00:00:00.123456Z';
const principal:AuthenticatedPrincipal={id:'admin-a',email:'fixture@theleasingcompany.in',name:'Fixture',phone:'',
 role:UserRole.SUPER_ADMIN,status:'Active',division:'Commercial',authProvider:'staff',tokenVerified:true};
const p={id:'prop-a',propertyCode:'CP-A',portfolio:'Commercial',tab:InventoryTab.OFFICE_LEASE,projectId:'CP-0197',
 sourceRef:'Commercial Lease Inventory!R2',projectName:'Tower',location:'Kharadi',builtUpAreaSqFt:800,
 priceOrRent:40000,rent:40000,priceSale:null,verificationStatus:VerificationStatus.VERIFIED,
 availabilityStatus:AvailabilityStatus.AVAILABLE,archiveStatus:ArchiveStatus.ACTIVE,approvalStatus:'Pending Review'};
const cmd={propertyId:p.id,expectedVersion:v,action:'publish'} as const;
before(async()=>{
 await pool.query('CREATE TABLE tlc_properties(id text PRIMARY KEY,property_code text NOT NULL,verification_status text NOT NULL,availability_status text NOT NULL,payload jsonb NOT NULL,updated_at timestamptz NOT NULL)');
 await pool.query('CREATE TABLE tlc_audit_logs(actor_id text NOT NULL,actor_email text NOT NULL,actor_role text NOT NULL,action text NOT NULL,resource_type text NOT NULL,resource_id text NOT NULL,metadata jsonb NOT NULL,created_at timestamptz NOT NULL)');
 await pool.query('CREATE UNIQUE INDEX fixture_audit_id ON tlc_audit_logs ((metadata->>\'id\'))');
 await pool.query('CREATE TABLE tlc_user_profiles(user_id text PRIMARY KEY,email text NOT NULL,role text NOT NULL,status text NOT NULL)');
 await pool.query('CREATE TABLE fixture_actors(id text PRIMARY KEY,email text NOT NULL,role text NOT NULL,status text NOT NULL,division text NOT NULL)');
 await pool.query('CREATE TABLE fixture_evidence(property_id text PRIMARY KEY,evidence jsonb NOT NULL,current_revision text NOT NULL)');
 await pool.query('CREATE TABLE fixture_continuity(property_id text NOT NULL, version timestamptz NOT NULL, event jsonb NOT NULL, PRIMARY KEY(property_id,version))');
});
after(async()=>{await pool.end();});
beforeEach(async()=>{
 await pool.query('TRUNCATE tlc_properties,tlc_audit_logs,fixture_actors,fixture_evidence,fixture_continuity,tlc_user_profiles');
 await pool.query('INSERT INTO tlc_properties VALUES($1,$2,$3,$4,$5::jsonb,$6::timestamptz)',[p.id,p.propertyCode,p.verificationStatus,p.availabilityStatus,JSON.stringify(p),v]);
 await pool.query('INSERT INTO tlc_user_profiles VALUES($1,$2,$3,$4)',[principal.id,principal.email,principal.role,principal.status]);
 await pool.query('INSERT INTO fixture_actors VALUES($1,$2,$3,$4,$5)',[principal.id,principal.email,principal.role,principal.status,principal.division]);
 const e:PublicationEvidence={source:{sheetId:'1GPHd1AB89yxf6CqvmGKvR68kVUxZ26Eh5xSWD4HE5-0',
  propertyId:p.id,propertyCode:p.propertyCode,propertyVersion:v,projectId:p.projectId,sourceRef:p.sourceRef,
  revision:'rev-a',currentRevision:'rev-a',rowDigest:'a'.repeat(64),disposition:'eligible',capturedAt:Date.now()-1000},
  price:{propertyId:p.id,propertyCode:p.propertyCode,version:v,currency:'INR',kind:'lease',priceOrRent:40000,rent:40000,priceSale:null}};
 await pool.query('INSERT INTO fixture_evidence VALUES($1,$2::jsonb,$3)',[p.id,JSON.stringify(e),'rev-a']);
});
const repo=createTransactionalPublicationRepository(pool,{
 lockActor:async(client,id)=>(await client.query('SELECT id,email,role,status,division FROM fixture_actors WHERE id=$1 FOR UPDATE',[id])).rows[0]??null,
 lockEvidence:async(client,row)=>{
   const r=(await client.query('SELECT evidence,current_revision FROM fixture_evidence WHERE property_id=$1 FOR UPDATE',[row.property.id])).rows[0];
   if(!r)return null;
   const child=(await client.query('SELECT event FROM fixture_continuity WHERE property_id=$1 AND version=$2::timestamptz FOR SHARE',[row.property.id,row.version])).rows[0]?.event as PublicationContinuity|undefined;
   const e=child?.evidence??r.evidence;
   return {...e,source:{...e.source,currentRevision:r.current_revision}};
 },
 appendContinuity:async(client,event)=>{
   const inserted=await client.query('INSERT INTO fixture_continuity VALUES($1,$2::timestamptz,$3::jsonb) RETURNING event',[event.propertyId,event.afterVersion,JSON.stringify(event)]);
   return inserted.rows[0]?.event??null;
 },
 readContinuity:async(client,id,version)=>(await client.query('SELECT event FROM fixture_continuity WHERE property_id=$1 AND version=$2::timestamptz FOR SHARE',[id,version])).rows[0]?.event??null
 });
async function saved(){return (await pool.query("SELECT payload,to_char(updated_at AT TIME ZONE 'UTC','YYYY-MM-DD\"T\"HH24:MI:SS.US\"Z\"') AS version FROM tlc_properties")).rows[0];}
async function children(){return (await pool.query('SELECT event FROM fixture_continuity')).rows.map(r=>r.event as PublicationContinuity);}
async function audits(){return (await pool.query('SELECT metadata FROM tlc_audit_logs')).rows;}
test('real PostgreSQL CAS and audit commit with exact native revision, then unpublish without evidence',async()=>{
 const r=await executePublication(repo,principal,cmd);assert.equal(r.ok,true);if(!r.ok)throw Error(r.code);
 assert.equal((await saved()).version,r.version);assert.equal((await saved()).payload.approvalStatus,'Approved');
 assert.equal((await audits()).length,1);
 const [child]=await children();assert.equal(child.evidence.source.propertyVersion,r.version);assert.equal(child.evidence.price.version,r.version);
 assert.equal((await audits())[0].metadata.continuityDigest,publicationEvidenceDigest(child));
 await pool.query('DELETE FROM fixture_evidence');
 const u=await executePublication(repo,principal,{...cmd,expectedVersion:r.version,action:'unpublish'});
 assert.equal(u.ok,true);assert.equal((await saved()).payload.approvalStatus,'Pending Review');assert.equal((await audits()).length,2);
});
test('concurrent same-version publish yields one commit and one conflict',async()=>{
 const results=await Promise.all([executePublication(repo,principal,cmd),executePublication(repo,principal,cmd)]);
 assert.equal(results.filter(r=>r.ok).length,1);
 assert.equal(results.filter(r=>!r.ok&&r.code==='VERSION_CONFLICT').length,1);
 assert.equal((await audits()).length,1);
});
test('actual audit insertion failure rolls back canonical property mutation',async()=>{
 await pool.query("ALTER TABLE tlc_audit_logs ADD CONSTRAINT fixture_reject_publish CHECK (action <> 'ADMIN_PUBLISH_PROPERTY')");
 try{
  assert.deepEqual(await executePublication(repo,principal,cmd),{ok:false,code:'UNAVAILABLE'});
  assert.equal((await saved()).version,v);assert.equal((await saved()).payload.approvalStatus,'Pending Review');assert.equal((await audits()).length,0);assert.equal((await children()).length,0);
 }finally{await pool.query('ALTER TABLE tlc_audit_logs DROP CONSTRAINT fixture_reject_publish');}
});
test('database trigger changes saved payload; readback mismatch rolls back mutation',async()=>{
 await pool.query("CREATE FUNCTION fixture_corrupt() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW.payload=jsonb_set(NEW.payload,'{priceOrRent}','1'::jsonb); RETURN NEW; END; $$");
 await pool.query('CREATE TRIGGER fixture_corrupt BEFORE UPDATE ON tlc_properties FOR EACH ROW EXECUTE FUNCTION fixture_corrupt()');
 try{
  assert.deepEqual(await executePublication(repo,principal,cmd),{ok:false,code:'PERSISTENCE_MISMATCH'});
  assert.equal((await saved()).version,v);assert.equal((await saved()).payload.priceOrRent,40000);assert.equal((await audits()).length,0);
 }finally{await pool.query('DROP TRIGGER fixture_corrupt ON tlc_properties');await pool.query('DROP FUNCTION fixture_corrupt()');}
});
test('persisted source revision and actor revocation deny current publication',async()=>{
 await pool.query("UPDATE fixture_evidence SET current_revision='rev-b'");
 assert.deepEqual(await executePublication(repo,principal,cmd),{ok:false,code:'EVIDENCE_REQUIRED'});
 await pool.query("UPDATE fixture_actors SET status='Suspended'");
 assert.deepEqual(await executePublication(repo,principal,cmd),{ok:false,code:'FORBIDDEN'});
 assert.equal((await saved()).version,v);assert.equal((await audits()).length,0);
});

test('failed evidence append rolls back property and leaves no success audit',async()=>{
 await pool.query("ALTER TABLE fixture_continuity ADD CONSTRAINT fixture_reject_child CHECK (false)");
 try{
   assert.deepEqual(await executePublication(repo,principal,cmd),{ok:false,code:'UNAVAILABLE'});
   assert.equal((await saved()).version,v);assert.equal((await audits()).length,0);assert.equal((await children()).length,0);
 }finally{await pool.query('ALTER TABLE fixture_continuity DROP CONSTRAINT fixture_reject_child');}
});
test('new revision can reuse only exact version-bound child without refreshing original capture',async()=>{
 const before=(await pool.query('SELECT evidence FROM fixture_evidence')).rows[0].evidence;
 const first=await executePublication(repo,principal,cmd);assert.equal(first.ok,true);if(!first.ok)throw Error(first.code);
 const second=await executePublication(repo,principal,{...cmd,expectedVersion:first.version});
 assert.equal(second.ok,true);if(!second.ok)throw Error(second.code);
 const list=await children();assert.equal(list.length,2);
 const child=list.find(x=>x.afterVersion===second.version)!;
 assert.equal(child.beforeVersion,first.version);assert.equal(child.evidence.source.capturedAt,before.source.capturedAt);
 assert.equal(child.parentDigest,publicationEvidenceDigest(list.find(x=>x.afterVersion===first.version)!.evidence));
});
test('database trigger changes locked source revision during continuity insert; all changes roll back',async()=>{
 await pool.query("CREATE FUNCTION fixture_drift() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN UPDATE fixture_evidence SET current_revision='rev-b' WHERE property_id=NEW.property_id; RETURN NEW; END; $$");
 await pool.query('CREATE TRIGGER fixture_drift AFTER INSERT ON fixture_continuity FOR EACH ROW EXECUTE FUNCTION fixture_drift()');
 try{
   assert.deepEqual(await executePublication(repo,principal,cmd),{ok:false,code:'EVIDENCE_REQUIRED'});
   assert.equal((await saved()).version,v);assert.equal((await audits()).length,0);assert.equal((await children()).length,0);
   assert.equal((await pool.query('SELECT current_revision FROM fixture_evidence')).rows[0].current_revision,'rev-a');
 }finally{await pool.query('DROP TRIGGER fixture_drift ON fixture_continuity');await pool.query('DROP FUNCTION fixture_drift()');}
});

test('audit trigger corrupts persisted child; final readback rolls back property, evidence and audit',async()=>{
 await pool.query("CREATE FUNCTION fixture_child_corrupt() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN UPDATE fixture_continuity SET event=jsonb_set(event,'{parentDigest}','\"corrupt\"'::jsonb) WHERE property_id=NEW.resource_id; RETURN NEW; END; $$");
 await pool.query('CREATE TRIGGER fixture_child_corrupt AFTER INSERT ON tlc_audit_logs FOR EACH ROW EXECUTE FUNCTION fixture_child_corrupt()');
 try{
   assert.deepEqual(await executePublication(repo,principal,cmd),{ok:false,code:'CONTINUITY_FAILED'});
   assert.equal((await saved()).version,v);assert.equal((await audits()).length,0);assert.equal((await children()).length,0);
 }finally{await pool.query('DROP TRIGGER fixture_child_corrupt ON tlc_audit_logs');await pool.query('DROP FUNCTION fixture_child_corrupt()');}
});

test('composed runtime publishes and resolves the same committed lineage through canonical inventory; revoked division denies reads',async()=>{
 const ports:AuthorizedEvidenceRepository={
  readActor:async(c,id,mode)=>(await c.query('SELECT id,email,role,status,division FROM fixture_actors WHERE id=$1'+(mode==='lock'?' FOR UPDATE':''),[id])).rows[0]??null,
  readCurrentRevision:async(c,_sheet,mode)=>(await c.query('SELECT current_revision FROM fixture_evidence WHERE property_id=$1'+(mode==='lock'?' FOR UPDATE':''),[p.id])).rows[0]?.current_revision??null,
  readRecord:async(c,id,version,mode)=>{
   const base=(await c.query('SELECT evidence FROM fixture_evidence WHERE property_id=$1'+(mode==='lock'?' FOR UPDATE':''),[id])).rows[0]?.evidence;
   if(base?.source.propertyVersion===version)return {kind:'root',observationId:'fixture-observation',evidence:base};
   const event=(await c.query('SELECT event FROM fixture_continuity WHERE property_id=$1 AND version=$2::timestamptz'+(mode==='lock'?' FOR SHARE':''),[id,version])).rows[0]?.event;
   if(!event)return null;
   const audit=(await c.query("SELECT metadata FROM tlc_audit_logs WHERE metadata->>'id'=$1",[event.publicationAuditId])).rows[0]?.metadata;
   return audit?{kind:'child',event,audit}:null;
  },
  appendChild:async(c,event)=>(await c.query('INSERT INTO fixture_continuity VALUES($1,$2::timestamptz,$3::jsonb) RETURNING event',[event.propertyId,event.afterVersion,JSON.stringify(event)])).rows[0]?.event??null,
  readChild:async(c,id,version)=>(await c.query('SELECT event FROM fixture_continuity WHERE property_id=$1 AND version=$2::timestamptz FOR SHARE',[id,version])).rows[0]?.event??null
 };
 const runtime=createSuperAdminRuntime({approval:{scope:'isolated-non-production',sheetId:'1GPHd1AB89yxf6CqvmGKvR68kVUxZ26Eh5xSWD4HE5-0',repositoryContract:'publication-lineage-v1',reviewId:'fixture-review'},
  inventoryPool:{connect:pool.connect.bind(pool)},publicationPool:{connect:pool.connect.bind(pool)},evidence:ports});
 const result=await runtime.publish(principal,cmd);assert.equal(result.ok,true);
 const scope={actorId:principal.id,segment:'Commercial',coverage:'commercial-management'} as const;
 const report=await runtime.operationalReader.readInventory(scope);assert.equal(report.state,'complete');
 if(report.state==='complete')assert.equal(report.records[0].approvalStatus,'Approved');
 const app=express();
 const auth=createAuthMiddlewares({verifyAccessToken:async(token:string)=>token==='fixture-admin'?principal:null} as unknown as AuthService);
 app.use(auth.attachPrincipal);
 app.use(OPERATIONAL_DASHBOARD_PATH,createOperationalDashboardRouter(runtime.operationalReader));
 const server=app.listen(0,'127.0.0.1');
 try{
  await once(server,'listening');const address=server.address();assert.ok(address&&typeof address!=='string');
  const url='http://127.0.0.1:'+address.port+OPERATIONAL_DASHBOARD_PATH;
  const request=async(token?:string)=>{
    const response=await fetch(url,{headers:token?{Authorization:'Bearer '+token}:{}});
    assert.match(response.headers.get('cache-control')??'',/no-store/);
    return {status:response.status,body:await response.json()};
  };
  assert.equal((await request()).status,401);
  const http=await request('fixture-admin');assert.equal(http.status,200);
  assert.equal(http.body.report.inventory.metrics.publicEligible,1);
  assert.equal(http.body.report.daily.receivables.outstandingPaise,null);
  await pool.query("UPDATE fixture_actors SET division='Residential'");
  assert.equal((await runtime.operationalReader.readInventory(scope)).state,'unavailable');
  assert.equal((await request('fixture-admin')).status,503);
  await pool.query("UPDATE fixture_actors SET division='Commercial'");
  await pool.query("UPDATE fixture_evidence SET current_revision='rev-b'");
  assert.equal((await runtime.operationalReader.readInventory(scope)).state,'unavailable');
  const invalid=await request('fixture-admin');assert.equal(invalid.status,503);
  assert.equal(invalid.body.report.inventory.metrics,null);
 }finally{server.closeAllConnections();await new Promise<void>((resolve,reject)=>server.close(err=>err?reject(err):resolve()));}
});
