import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { once } from 'node:events';
import { lifecycleFixture } from './fixtures/brokerProposalLifecycleFixture.mjs';
import { createProposalLifecycleHttpRouter } from '../server/brokerProposalLifecycleHttp.ts';
const staff={id:'staff-a',role:'Admin',status:'Active',division:'Commercial',tokenVerified:true};
async function setup(t,override){
 const f=await lifecycleFixture();let server;
 t.after(async()=>{if(server)await new Promise(resolve=>server.close(resolve));await f.close();});
 const app=express();
 app.use(createProposalLifecycleHttpRouter(override?override(f):f.service,async req=>{
  switch(req.headers.authorization){
   case 'Bearer staff':return staff;
   case 'Bearer other':return {...staff,id:'staff-b',role:'Commercial Manager'};
   case 'Bearer broker':return {...staff,id:'broker-a',role:'Broker',division:'External Portal'};
   case 'Bearer unverified':return {...staff,tokenVerified:false};
   default:return null;
  }
 }));
 server=app.listen(0,'127.0.0.1');await once(server,'listening');
 const url='http://127.0.0.1:'+server.address().port+'/proposals/'+f.proposalId;
 const get=(auth='staff',path=url)=>fetch(path,{headers:{authorization:'Bearer '+auth}});
 const patch=(body,auth='staff',contentType='application/json',path=url)=>fetch(path,{method:'PATCH',headers:{authorization:'Bearer '+auth,'content-type':contentType},body});
 return {...f,url,get,patch};
}
const cmd=(status='Reviewed',expectedRevision=1)=>JSON.stringify({status,expectedRevision});
async function failure(res,status,code){assert.equal(res.status,status);assert.deepEqual(await res.json(),{ok:false,code});assert.match(res.headers.get('cache-control'),/no-store/);}
test('authenticated GET returns minimal lifecycle state with private no-store cache headers',async t=>{
 const f=await setup(t),res=await f.get();assert.equal(res.status,200);
 assert.deepEqual(await res.json(),{ok:true,proposal:{id:f.proposalId,revision:1,status:'Prepared for review'},events:[]});
 assert.equal(res.headers.get('cache-control'),'private, no-store');assert.match(res.headers.get('vary'),/Authorization/);
});
test('review and historical read allowlist excludes account and CRM linkage identifiers',async t=>{
 const f=await setup(t),res=await f.patch(cmd());assert.equal(res.status,200);const body=await res.json();
 assert.equal(body.event.status,'Reviewed');assert.deepEqual(Object.keys(body.event).sort(),['id','proposalId','revision','previousRevision','fromStatus','status','occurredAt'].sort());
 const get=await f.get(),read=await get.json();assert.equal(read.proposal.revision,2);assert.deepEqual(read.events,[body.event]);
 for(const secret of ['crm-req-a','enq-a','client-a','broker-a','staff-a','req-a','prop-a'])assert.ok(!JSON.stringify(read).includes(secret));
});
test('missing or unverified principal denied; broker cannot access read or mutation',async t=>{
 const f=await setup(t);
 for(const auth of ['none','unverified']){await failure(await f.get(auth),401,'UNAUTHORIZED');await failure(await f.patch(cmd(),auth),401,'UNAUTHORIZED');}
 await failure(await f.get('broker'),403,'FORBIDDEN');await failure(await f.patch(cmd(),'broker'),403,'FORBIDDEN');
 assert.equal((await f.history()).length,0);
});
test('persisted actor revocation blocks both read and mutation despite stale verified session',async t=>{
 const f=await setup(t);await f.pool.query(`UPDATE ${f.t('actors')} SET status='Suspended' WHERE id=$1`,['staff-a']);
 await failure(await f.get(),403,'FORBIDDEN');await failure(await f.patch(cmd()),403,'FORBIDDEN');
});
test('strict flat payload rejects duplicates, escaped duplicates, unknown keys, invalid revisions and malformed JSON',async t=>{
 const f=await setup(t);
 for(const body of ['{"status":"Reviewed","status":"Rejected","expectedRevision":1}','{"status":"Reviewed","st\\u0061tus":"Rejected","expectedRevision":1}','{"status":"Reviewed","expectedRevision":1,"actorId":"staff-b"}','{"status":"Reviewed","expectedRevision":"1"}','{"status":"Reviewed","expectedRevision":1.5}','{"status":"Prepared for review","expectedRevision":1}','{"status":"Reviewed","expectedRevision":0}','{"status":"Reviewed","expectedRevision":1}x','[]','{"status":{"x":1},"expectedRevision":1}']){
  await failure(await f.patch(body),400,'INVALID_INPUT');
 }assert.equal((await f.history()).length,0);
});
test('invalid UTF8, oversized body and wrong media type fail before write',async t=>{
 const f=await setup(t);await failure(await f.patch(Buffer.from([0xc3,0x28])),400,'INVALID_INPUT');
 await failure(await f.patch(' '.repeat(5000)),413,'PAYLOAD_TOO_LARGE');
 await failure(await f.patch(cmd(),'staff','text/plain'),415,'UNSUPPORTED_MEDIA_TYPE');
 assert.equal((await f.history()).length,0);
});
test('stale revision and invalid transition return safe conflict without duplicate event',async t=>{
 const f=await setup(t);assert.equal((await f.patch(cmd())).status,200);
 await failure(await f.patch(cmd()),409,'STALE_REVISION');await failure(await f.patch(cmd('Rejected',2)),409,'INVALID_TRANSITION');
 assert.equal((await f.history()).length,1);
});
test('revoked consent denies review, permits withdrawal and safe historical read',async t=>{
 const f=await setup(t);await f.pool.query(`UPDATE ${f.t('crm_consents')} SET revoked=true`);
 await failure(await f.patch(cmd()),409,'CONSENT_OR_LINKAGE_UNVERIFIED');
 assert.equal((await f.patch(cmd('Withdrawn'))).status,200);assert.equal((await f.get()).status,200);
 assert.equal((await f.history()).length,1);
});
test('competing authenticated HTTP transitions produce one event and one stale conflict',async t=>{
 const f=await setup(t);const responses=await Promise.all([f.patch(cmd()),f.patch(cmd('Rejected'),'other')]);
 assert.deepEqual(responses.map(x=>x.status).sort(),[200,409]);await failure(responses.find(x=>x.status===409),409,'STALE_REVISION');
 assert.equal((await f.history()).length,1);
});
test('unknown proposal and malformed path ID fail safely',async t=>{
 const f=await setup(t);const base=f.url.slice(0,f.url.lastIndexOf('/')+1);
 await failure(await f.get('staff',base+'00000000-0000-0000-0000-000000000001'),404,'NOT_FOUND');
 await failure(await f.get('staff',base+'not-a-uuid'),400,'INVALID_INPUT');
});
test('unexpected errors and malformed response projection never expose internal data',async t=>{
 const f=await setup(t,f=>({...f.service,async read(){return {state:{proposal:{id:f.proposalId},revision:2,status:'Reviewed'},events:[],secret:'private-sql'};},async transition(){throw Error('private-sql');}}));
 await failure(await f.get(),500,'INTERNAL_ERROR');await failure(await f.patch(cmd()),500,'INTERNAL_ERROR');
});
