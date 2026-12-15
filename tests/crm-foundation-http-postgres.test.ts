import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { canonicalFixture } from './fixtures/crmCanonicalPostgresFixture';
import { CRM_PG_ENABLED } from './fixtures/crmFoundationPostgresFixture';
import { createCrmFoundationHttpRouter } from '../server/crmFoundationHttp';
import { UserRole } from '../src/types/tlc';
import type { AuthenticatedPrincipal } from '../server/roles';
const opts={skip:!CRM_PG_ENABLED,timeout:45000};
const admin:AuthenticatedPrincipal={id:'admin-1',role:UserRole.ADMIN,status:'Active',division:'Commercial',name:'Synthetic',
  email:'admin@example.invalid',phone:'',authProvider:'staff',tokenVerified:true};
const command={operationId:'op-1',sourceId:'enq-1',transaction:'Lease',description:'Synthetic office',assignedToId:'staff-1'};
async function harness(){
  const f=await canonicalFixture();
  const app=express();
  app.use('/crm',createCrmFoundationHttpRouter(f.service,async req=>{
    if(req.headers.authorization==='Bearer synthetic-admin')return {...admin};
    if(req.headers.authorization==='Bearer synthetic-broker')return {...admin,id:'broker-1',role:UserRole.BROKER};
    return null;
  }));
  const server=app.listen(0,'127.0.0.1');
  try{await once(server,'listening');}catch(e){await f.close();throw e;}
  const root='http://127.0.0.1:'+(server.address() as AddressInfo).port+'/crm';
  async function request(method:string,path:string,body?:unknown,raw?:string,token='synthetic-admin'){
    const res=await fetch(root+path,{method,headers:{Authorization:'Bearer '+token,...(body!==undefined||raw!==undefined?{'Content-Type':'application/json'}:{})},
      body:raw??(body===undefined?undefined:JSON.stringify(body))});
    assert.equal(res.headers.get('cache-control'),'private, no-store');
    assert.equal(res.headers.get('pragma'),'no-cache');
    assert.match(res.headers.get('vary')??'',/Authorization/);
    assert.equal(res.headers.get('x-content-type-options'),'nosniff');
    return {status:res.status,body:await res.json()};
  }
  return {...f,request,create:()=>request('POST','/requirements',command),async close(){
    try{await new Promise<void>((resolve,reject)=>server.close(err=>err?reject(err):resolve()));}finally{await f.close();}
  }};
}
test('canonical PG HTTP concurrent exact retries commit one receipt and activity',opts,async()=>{
  const f=await harness();try{
    const results=await Promise.all(Array.from({length:4},()=>f.create()));
    assert.equal(results[0].status,200);for(const r of results)assert.deepEqual(r,results[0]);
    assert.deepEqual(await f.counts(),{clients:1,requirements:1,activities:1,operations:1});
    assert.deepEqual(await f.request('POST','/requirements',{...command,description:'Different'}),{status:409,body:{ok:false,code:'OPERATION_CONFLICT'}});
  }finally{await f.close();}
});
test('canonical PG HTTP distinct concurrent operations cannot duplicate source',opts,async()=>{
  const f=await harness();try{
    const results=await Promise.all([f.create(),f.request('POST','/requirements',{...command,operationId:'other'})]);
    assert.deepEqual(results.map(x=>x.status).sort(),[200,409]);
    assert.equal(results.find(x=>x.status===409)?.body.code,'SOURCE_EXISTS');
    assert.deepEqual(await f.counts(),{clients:1,requirements:1,activities:1,operations:1});
  }finally{await f.close();}
});
test('canonical PG HTTP multiple requirements retain one verified client and distinct histories',opts,async()=>{
  const f=await harness();try{
    const [a,b]=await Promise.all([f.create(),f.request('POST','/requirements',{...command,sourceId:'enq-2',operationId:'op-2'})]);
    assert.equal(a.status,200);assert.equal(b.status,200);
    assert.equal(a.body.receipt.clientId,b.body.receipt.clientId);assert.notEqual(a.body.receipt.requirementId,b.body.receipt.requirementId);
    assert.deepEqual(await f.counts(),{clients:1,requirements:2,activities:2,operations:2});
  }finally{await f.close();}
});
test('canonical PG HTTP competing updates reject stale version and replay original receipt',opts,async()=>{
  const f=await harness();try{
    const a=await f.create(),path='/requirements/'+a.body.receipt.requirementId;
    const update={operationId:'op-2',expectedVersion:1,description:'Updated',assignedToId:null};
    const results=await Promise.all([f.request('PATCH',path,update),f.request('PATCH',path,{...update,operationId:'op-3'})]);
    assert.deepEqual(results.map(x=>x.status).sort(),[200,409]);assert.equal(results.find(x=>x.status===409)?.body.code,'STALE_VERSION');
    const winning=results[0].status===200?update:{...update,operationId:'op-3'};
    assert.deepEqual(await f.request('PATCH',path,winning),results.find(x=>x.status===200));
    assert.deepEqual(await f.create(),a);
    const read=await f.request('GET',path);assert.equal(read.status,200);assert.equal(read.body.requirement.version,2);assert.equal(read.body.activities.length,2);
    assert.deepEqual(await f.counts(),{clients:1,requirements:1,activities:2,operations:2});
  }finally{await f.close();}
});
test('canonical PG HTTP unauthorized and revoked persisted actor cannot access records or replay',opts,async()=>{
  const f=await harness();try{
    const a=await f.create(),path='/requirements/'+a.body.receipt.requirementId;
    assert.equal((await f.request('GET',path,undefined,undefined,'invalid')).status,401);
    assert.equal((await f.request('GET',path,undefined,undefined,'synthetic-broker')).status,403);
    await f.pool.query('UPDATE '+f.t('canonical_accounts')+' SET role=$1 WHERE id=$2',[UserRole.SALES_EXECUTIVE,'admin-1']);
    assert.equal((await f.request('GET',path)).status,403);assert.equal((await f.create()).status,403);
    assert.equal((await f.request('PATCH',path,{operationId:'op-2',expectedVersion:1,description:'Updated',assignedToId:null})).status,403);
    assert.deepEqual(await f.counts(),{clients:1,requirements:1,activities:1,operations:1});
  }finally{await f.close();}
});
test('canonical PG HTTP consent revocation denies access and retry without removing history',opts,async()=>{
  const f=await harness();try{
    const a=await f.create(),path='/requirements/'+a.body.receipt.requirementId;
    await f.pool.query('UPDATE '+f.t('canonical_intake')+' SET revoked=true WHERE source_id=$1',['enq-1']);
    const denied={status:409,body:{ok:false,code:'UNVERIFIED_SOURCE'}};
    assert.deepEqual(await f.create(),denied);assert.deepEqual(await f.request('GET',path),denied);
    assert.deepEqual(await f.request('PATCH',path,{operationId:'op-2',expectedVersion:1,description:'Updated',assignedToId:null}),denied);
    assert.deepEqual(await f.counts(),{clients:1,requirements:1,activities:1,operations:1});
  }finally{await f.close();}
});
test('canonical PG HTTP failed transaction rolls back all records and same key retries',opts,async()=>{
  const f=await harness();try{
    await f.pool.query('ALTER TABLE '+f.t('activities')+' ADD CONSTRAINT synthetic_reject CHECK(version>1)');
    assert.deepEqual(await f.create(),{status:500,body:{ok:false,code:'INTERNAL_ERROR'}});
    assert.deepEqual(await f.counts(),{clients:0,requirements:0,activities:0,operations:0});
    await f.pool.query('ALTER TABLE '+f.t('activities')+' DROP CONSTRAINT synthetic_reject');
    const a=await f.create();assert.equal(a.status,200);assert.deepEqual(await f.create(),a);
    assert.deepEqual(await f.counts(),{clients:1,requirements:1,activities:1,operations:1});
  }finally{await f.close();}
});
test('canonical PG HTTP response exposes only allowlisted fields and no source PII',opts,async()=>{
  const f=await harness();try{
    await f.pool.query("UPDATE "+f.t('canonical_enquiries')+" SET payload=payload || $1::jsonb WHERE id=$2",[JSON.stringify({requesterPhone:'9876543210',message:'PRIVATE_SOURCE_NOTE'}),'enq-1']);
    const a=await f.create();assert.equal(a.status,200);
    assert.deepEqual(Object.keys(a.body.receipt).sort(),['clientId','requirementId','version']);
    const read=await f.request('GET','/requirements/'+a.body.receipt.requirementId);
    assert.equal(read.status,200);assert.doesNotMatch(JSON.stringify(read.body),/9876543210|PRIVATE_SOURCE_NOTE|verifiedAccountId|fingerprint|consentVerified|client-1/);
    assert.deepEqual(Object.keys(read.body.requirement).sort(),['id','clientId','sourceId','segment','transaction','description','assignedToId','version','updatedAt'].sort());
  }finally{await f.close();}
});
test('canonical PG HTTP rejects duplicate JSON member names including escaped aliases before storage',opts,async()=>{
  const f=await harness();try{
    const raw=JSON.stringify(command);
    for(const suffix of [',"sourceId":"enq-2"}',',"\\u0073ourceId":"enq-2"}',',"nested":{"x":1,"x":2}}']){
      assert.deepEqual(await f.request('POST','/requirements',undefined,raw.slice(0,-1)+suffix),{status:400,body:{ok:false,code:'DUPLICATE_JSON_KEY'}});
    }
    assert.deepEqual(await f.counts(),{clients:0,requirements:0,activities:0,operations:0});
    assert.equal((await f.create()).status,200);
  }finally{await f.close();}
});
