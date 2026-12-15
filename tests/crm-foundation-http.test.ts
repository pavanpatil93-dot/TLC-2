import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { CrmFoundationMemory } from './fixtures/crmFoundationMemory';
import { createCrmFoundationService } from '../server/crmFoundationRepository';
import { createCrmFoundationHttpRouter } from '../server/crmFoundationHttp';
import { UserRole } from '../src/types/tlc';
import type { AuthenticatedPrincipal } from '../server/roles';

const admin:AuthenticatedPrincipal={id:'admin-1',role:UserRole.ADMIN,status:'Active',division:'Commercial',
  name:'Synthetic',email:'admin@example.invalid',phone:'',authProvider:'staff',tokenVerified:true};
const command={operationId:'op-1',sourceId:'enq-1',transaction:'Lease',description:'Synthetic office',assignedToId:null};
type Service=ReturnType<typeof createCrmFoundationService>;
async function harness(transform?:(s:Service)=>Service){
  const repo=new CrmFoundationMemory();
  repo.sources.set('enq-1',{sourceId:'enq-1',segment:'Commercial',consentVerified:true,verifiedAccountId:'client-1'});
  repo.assignees.add('staff-1');
  const base=createCrmFoundationService(repo);
  const app=express();
  app.use('/crm',createCrmFoundationHttpRouter(transform?transform(base):base,async req=>{
    // Synthetic bearer-to-principal mapping ONLY; not a production JWT verifier.
    if(req.headers.authorization==='Bearer test-admin')return {...admin};
    if(req.headers.authorization==='Bearer test-broker')return {...admin,id:'broker-1',role:UserRole.BROKER};
    return null;
  }));
  const server=app.listen(0,'127.0.0.1');await once(server,'listening');
  const root='http://127.0.0.1:'+(server.address() as AddressInfo).port+'/crm';
  async function request(method:string,path:string,body?:unknown,options:{token?:string;raw?:string;media?:string;headers?:Record<string,string>}={}){
    const headers:Record<string,string>={Authorization:'Bearer '+(options.token??'test-admin'),...options.headers};
    if(body!==undefined||options.raw!==undefined)headers['Content-Type']=options.media??'application/json';
    const res=await fetch(root+path,{method,headers,body:options.raw??(body===undefined?undefined:JSON.stringify(body))});
    assert.equal(res.headers.get('cache-control'),'private, no-store');
    assert.equal(res.headers.get('x-content-type-options'),'nosniff');
    return {status:res.status,body:await res.json()};
  }
  const create=()=>request('POST','/requirements',command);
  return {repo,request,create,async close(){await new Promise<void>((resolve,reject)=>server.close(err=>err?reject(err):resolve()));}};
}
test('HTTP create, retrieve, patch and exact replay preserve versions and history',async()=>{
  const f=await harness();try{
    const a=await f.create();assert.equal(a.status,200);assert.equal(a.body.receipt.version,1);
    const id=a.body.receipt.requirementId;
    const u={operationId:'op-2',expectedVersion:1,description:'Revised office',assignedToId:'staff-1'};
    const b=await f.request('PATCH','/requirements/'+id,u);assert.equal(b.status,200);assert.equal(b.body.receipt.version,2);
    assert.deepEqual(await f.request('PATCH','/requirements/'+id,u),b);
    assert.deepEqual(await f.create(),a);
    const read=await f.request('GET','/requirements/'+id);
    assert.equal(read.status,200);assert.equal(read.body.requirement.version,2);
    assert.equal(read.body.activities.length,2);assert.equal(read.body.activities[1].actorId,'admin-1');
    assert.equal(f.repo.snapshot().operations.size,2);
  }finally{await f.close();}
});
test('HTTP authentication and management authorization precede body parsing and storage',async()=>{
  const f=await harness();try{
    assert.deepEqual(await f.request('POST','/requirements',undefined,{raw:'{',token:'invalid'}),{status:401,body:{ok:false,code:'UNAUTHORIZED'}});
    assert.deepEqual(await f.request('POST','/requirements',command,{token:'test-broker'}),{status:403,body:{ok:false,code:'FORBIDDEN'}});
    assert.equal(f.repo.calls,0);
  }finally{await f.close();}
});
test('HTTP forged identity, consent, segment and private fields rejected',async()=>{
  const f=await harness();try{
    for(const extra of [{actorId:'admin-2'},{clientId:'client-1'},{role:UserRole.ADMIN},{segment:'Commercial'},
      {consentVerified:true},{verifiedAccountId:'client-1'},{version:1},{requesterId:'client-1'}]){
      const x=await f.request('POST','/requirements',{...command,...extra});assert.equal(x.status,400);
    }
    const result=await f.request('POST','/requirements',command,{headers:{'x-user-id':'admin-2','x-user-role':'Super Administrator'}});
    assert.equal(result.status,200);assert.equal(f.repo.snapshot().activities[0].actorId,'admin-1');
  }finally{await f.close();}
});
test('HTTP missing fields, arrays, wrong types and invalid IDs fail closed',async()=>{
  const f=await harness();try{
    for(const body of [[],null,{...command,sourceId:'bad/id'},{...command,description:' '},
      {...command,transaction:'Rent'},{...command,assignedToId:123},{...command,assignedToId:undefined}]){
      assert.equal((await f.request('POST','/requirements',body)).status,400);
    }
    assert.equal((await f.request('GET','/requirements/not-a-uuid')).status,400);
    assert.equal(f.repo.calls,0);
  }finally{await f.close();}
});
test('HTTP malformed JSON, unsupported content and oversized request are safe errors',async()=>{
  const f=await harness();try{
    assert.deepEqual(await f.request('POST','/requirements',undefined,{raw:'{"description":'}),{status:400,body:{ok:false,code:'INVALID_JSON'}});
    assert.equal((await f.request('POST','/requirements',command,{media:'text/plain'})).status,415);
    assert.equal((await f.request('POST','/requirements',{...command,description:'x'.repeat(30000)})).status,413);
    assert.equal(f.repo.calls,0);
  }finally{await f.close();}
});
test('HTTP patch route owns requirement identity and requires safe version',async()=>{
  const f=await harness();try{
    const a=await f.create(),path='/requirements/'+a.body.receipt.requirementId;
    const u={operationId:'op-2',expectedVersion:1,description:'Edit',assignedToId:null};
    for(const body of [{...u,requirementId:a.body.receipt.requirementId},{...u,expectedVersion:'1'},{...u,expectedVersion:0},
      {...u,expectedVersion:1.5},{...u,expectedVersion:Number.MAX_SAFE_INTEGER},{...u,sourceId:'enq-2'}]){
      assert.equal((await f.request('PATCH',path,body)).status,400);
    }
    assert.equal(f.repo.snapshot().activities.length,1);
  }finally{await f.close();}
});
test('HTTP stale versions, conflicting keys and duplicate sources map to distinct 409 codes',async()=>{
  const f=await harness();try{
    const a=await f.create(),path='/requirements/'+a.body.receipt.requirementId;
    const u={operationId:'op-2',expectedVersion:1,description:'Edit',assignedToId:null};
    assert.equal((await f.request('PATCH',path,u)).status,200);
    assert.deepEqual(await f.request('PATCH',path,{...u,operationId:'op-3'}),{status:409,body:{ok:false,code:'STALE_VERSION'}});
    assert.deepEqual(await f.request('POST','/requirements',{...command,description:'Conflict'}),{status:409,body:{ok:false,code:'OPERATION_CONFLICT'}});
    assert.deepEqual(await f.request('POST','/requirements',{...command,operationId:'op-4'}),{status:409,body:{ok:false,code:'SOURCE_EXISTS'}});
  }finally{await f.close();}
});
test('HTTP persisted actor revocation and consent revocation prevent reads and replay without deletion',async()=>{
  const f=await harness();try{
    const a=await f.create(),path='/requirements/'+a.body.receipt.requirementId;
    f.repo.actors.set('admin-1',{role:'Admin',division:'Commercial',active:false});
    assert.equal((await f.request('GET',path)).status,403);assert.equal((await f.create()).status,403);
    f.repo.actors.set('admin-1',{role:'Admin',division:'Commercial',active:true});
    f.repo.sources.set('enq-1',{sourceId:'enq-1',segment:'Commercial',consentVerified:false,verifiedAccountId:'client-1'});
    assert.deepEqual(await f.request('GET',path),{status:409,body:{ok:false,code:'UNVERIFIED_SOURCE'}});
    assert.equal((await f.create()).status,409);
    assert.equal((await f.request('PATCH',path,{operationId:'op-2',expectedVersion:1,description:'Edit',assignedToId:null})).status,409);
    assert.equal(f.repo.snapshot().activities.length,1);assert.equal(f.repo.snapshot().operations.size,1);
  }finally{await f.close();}
});
test('HTTP response projections strip undeclared persistence fields',async()=>{
  const f=await harness(s=>({...s,async create(p,c){return {...await s.create(p,c),privateToken:'NEVER_EXPOSE'};},
    async read(p,id){const x=await s.read(p,id);return {requirement:{...x.requirement,ownerPhone:'NEVER_EXPOSE'},
      activities:x.activities.map(a=>({...a,privateNote:'NEVER_EXPOSE'}))};}}));
  try{
    const a=await f.create();assert.equal(a.status,200);
    assert.deepEqual(Object.keys(a.body.receipt).sort(),['clientId','requirementId','version']);
    const b=await f.request('GET','/requirements/'+a.body.receipt.requirementId);
    assert.equal(b.status,200);assert.doesNotMatch(JSON.stringify(b.body),/NEVER_EXPOSE|ownerPhone|privateNote/);
  }finally{await f.close();}
});
test('HTTP invalid internal response fails closed without leaking malformed data',async()=>{
  const f=await harness(s=>({...s,async create(p,c){return {...await s.create(p,c),version:-1};}}));
  try{assert.deepEqual(await f.create(),{status:500,body:{ok:false,code:'INTERNAL_ERROR'}});}
  finally{await f.close();}
});
test('HTTP missing record, invalid assignment and internal failures have safe errors',async()=>{
  const f=await harness();try{
    assert.deepEqual(await f.request('GET','/requirements/00000000-0000-0000-0000-000000000000'),{status:404,body:{ok:false,code:'NOT_FOUND'}});
    assert.deepEqual(await f.request('POST','/requirements',{...command,assignedToId:'unverified-staff'}),{status:400,body:{ok:false,code:'INVALID_ASSIGNEE'}});
    f.repo.failAt='activity';assert.deepEqual(await f.create(),{status:500,body:{ok:false,code:'INTERNAL_ERROR'}});
    assert.equal(f.repo.snapshot().requirements.size,0);
    f.repo.failAt=null;assert.equal((await f.create()).status,200);
  }finally{await f.close();}
});
