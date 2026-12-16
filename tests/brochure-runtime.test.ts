import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {readFileSync} from 'node:fs';
import {Pool} from 'pg';
import express from 'express';
import {createBrochureRepository} from '../server/brochureRepository.js';
import {mountBrochureRoutes} from '../server/brochureRoutes.js';
import {crmRow,deliveryGateway} from '../server/brochureDelivery.js';
import {canSubmitEnquiry} from '../server/enquiryIngressPolicy.js';
import {UserRole,type DirectoryProject} from '../src/types/tlc.js';
import type {AuthenticatedPrincipal} from '../server/roles.js';
const id='prj-fixture',sha='a'.repeat(64),key=id+'/'+sha+'.pdf';
const project={id,officialName:'Synthetic commercial',locality:'Fixture',division:'Commercial',verificationStatus:'Developer Verified'} as DirectoryProject;
const actor={id:'fixture-a',name:'Synthetic',email:'a@example.invalid',phone:'9000000000',role:UserRole.CLIENT,status:'Active',tokenVerified:true,division:'External Portal',authProvider:'email'} as AuthenticatedPrincipal;
const asset={project_id:id,object_key:key,sha256:sha,enabled:true};
const url='postgresql://tlc_fixture:fixture-only-password@127.0.0.1:55434/tlc_brochure_fixture';
test('disposable PostgreSQL concurrent receipt, outbox, rolling boundary and revocation',async()=>{
  assert.equal(process.env.TLC_SYNTHETIC_BROCHURE_DB,'1');
  const pool=new Pool({connectionString:url,ssl:false,max:12});
  try{
    await pool.query("CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE TABLE tlc_enquiries(id text PRIMARY KEY,property_id text,requester_id text,status text,payload jsonb,created_at timestamptz); CREATE TABLE tlc_user_profiles(user_id text PRIMARY KEY,role text,status text);");
    await pool.query(readFileSync(new URL('../db/migrations/dev08_brochures.sql',import.meta.url),'utf8'));
    await pool.query('INSERT INTO tlc_user_profiles VALUES($1,$2,$3)',[actor.id,actor.role,actor.status]);
    const repo=createBrochureRepository(()=>pool);
    await repo.review(id,key,sha,'fixture-admin');
    assert.equal((await repo.get(id))?.enabled,false);
    assert.equal(await repo.setEnabled(id,'b'.repeat(64),true),false);
    assert.equal(await repo.setEnabled(id,sha,true),true);
    const outcomes=await Promise.all(Array.from({length:12},()=>repo.capture(project,asset,actor)));
    assert.ok(outcomes.every(x=>x&&x.enquiryId===outcomes[0]?.enquiryId));
    assert.equal(outcomes.filter(x=>x&&!x.repeated).length,1);
    assert.deepEqual(await repo.counts(id),{enquiries:1,authorizations:12,pending_deliveries:3});
    const claims=await Promise.all(Array.from({length:8},()=>repo.claimDelivery(id,'commercial_crm_sheet')));
    assert.equal(claims.filter(Boolean).length,1);
    await repo.finishDelivery(claims.find(Boolean)!,true,'fixture');assert.equal((await repo.counts(id)).pending_deliveries,2);
    await pool.query("UPDATE tlc_brochure_enquiry_receipts SET created_at=now()-interval '24 hours 1 second'");
    assert.equal((await repo.capture(project,asset,actor))?.repeated,false);
    assert.equal((await repo.counts(id)).enquiries,2);
    await pool.query("UPDATE tlc_user_profiles SET status='Suspended'");
    assert.equal(await repo.capture(project,asset,actor),null);
    await repo.setEnabled(id,sha,false);
    assert.equal(await repo.capture(project,asset,actor),null);
  }finally{await pool.end();}
});
test('HTTP guest, consent, spoofing, admin authorization and durable receipt gate',async()=>{
  const app=express();app.use(express.json());let captures=0;let allowed=true;let principal:AuthenticatedPrincipal|null=null;
  const repo={get:async()=>asset,capture:async()=>{captures++;return allowed?{enquiryId:'fixture',repeated:false}:null;}} as unknown as ReturnType<typeof createBrochureRepository>;
  app.use((req,_res,next)=>{req.principal=principal;next();});
  mountBrochureRoutes(app,{repo,enabled:true,findProject:async()=>project,signer:async()=> 'https://fixture.invalid/temporary',
    canDownload:(req,res,next)=>{if(!canSubmitEnquiry(req.principal)){res.sendStatus(req.principal?403:401);return;}next();},
    canAdmin:(_req,res)=>{res.sendStatus(403);}});
  const server=app.listen(0,'127.0.0.1');
  try{
    await once(server,'listening');const a=server.address();assert.ok(a&&typeof a!=='string');
    const root='http://127.0.0.1:'+a.port;
    const call=(body:unknown)=>fetch(root+'/api/projects/'+id+'/brochure/download',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    assert.equal((await call({contactConsent:true})).status,401);
    principal=actor;assert.equal((await call({contactConsent:true,userId:'spoof'})).status,400);
    assert.equal((await call({contactConsent:false})).status,400);
    assert.equal(captures,0);allowed=false;const blocked=await call({contactConsent:true});assert.equal(blocked.status,409);assert.doesNotMatch(await blocked.text(),/temporary/);
    allowed=true;const ok=await call({contactConsent:true});assert.equal(ok.status,200);assert.equal((await ok.json()).downloadUrl,'https://fixture.invalid/temporary');
    assert.equal((await fetch(root+'/api/admin/projects/'+id+'/brochure')).status,403);
  }finally{await new Promise<void>(resolve=>server.close(()=>resolve()));}
});
test('CRM exact header guard and gateway approval',()=>{
  const h=Array(54).fill('');for(const [i,v] of Object.entries({0:'Lead ID',1:'Date',3:'Client Name',4:'Company / Brand Name',5:'Country Code',6:'Phone',11:'Email',12:'Lead Source',16:'Preferred Locations',18:'Preferred Projects',33:'Pipeline Stage',37:'Remarks / Action Notes',42:'Created By',43:'Last Updated',52:'Created Timestamp'}))h[Number(i)]=v;
  const job={enquiry_id:'fixture',destination:'commercial_crm_sheet',payload:{id:'fixture',contactConsent:true,projectId:id,requesterId:'a',requesterName:'Synthetic',message:'Website — Brochure Download',createdAt:'2026-01-01T00:00:00Z',updatedAt:'2026-01-01T00:00:00Z'}} as Parameters<typeof crmRow>[1];
  assert.equal(crmRow(h,job)[0],'fixture');assert.equal(crmRow(h,job)[12],'Website Brochure Download');
  assert.throws(()=>crmRow([],job));assert.equal(deliveryGateway({},'admin_email'),null);
  assert.equal(deliveryGateway({TLC_BROCHURE_NOTIFICATION_GATEWAYS_APPROVED:'true',TLC_BROCHURE_EMAIL_URL:'http://fixture.invalid',TLC_BROCHURE_EMAIL_TOKEN:'synthetic'},'admin_email'),null);
});
