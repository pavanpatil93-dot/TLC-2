import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { once } from 'node:events';
import { lifecycleFixture } from './fixtures/brokerProposalLifecycleFixture.mjs';
import { newPool } from './fixtures/brokerProposalPostgresFixture.mjs';
import { createBrokerProposalPostgresRepository } from '../server/brokerProposalPostgres.ts';
import { createConsentBoundBrokerProposalService } from '../server/brokerProposalRepository.ts';
import { createBrokerProposalSubmissionRouter } from '../server/brokerProposalSubmissionHttp.ts';
const input={operationId:'op-a',requirementId:'req-a',propertyId:'prop-a',expectedRequirementVersion:1,expectedPropertyVersion:1};
const staff={id:'staff-a',role:'Admin',status:'Active',division:'Commercial',tokenVerified:true};
async function setup(t,override){
 const f=await lifecycleFixture({skipProposal:true});let server;
 t.after(async()=>{if(server)await new Promise(resolve=>server.close(resolve));await f.close();});
 const repo=createBrokerProposalPostgresRepository(f.pool,f.schema,{canonicalConsent:true});
 const service=createConsentBoundBrokerProposalService(repo);
 const app=express();app.use(createBrokerProposalSubmissionRouter(override?override(f,repo):service,async req=>{
  switch(req.headers.authorization){
   case 'Bearer staff':return staff;
   case 'Bearer other':return {...staff,id:'staff-b',role:'Commercial Manager'};
   case 'Bearer broker':return {...staff,id:'broker-a',role:'Broker',division:'External Portal'};
   case 'Bearer unverified':return {...staff,tokenVerified:false};
   default:return null;
  }
 }));
 server=app.listen(0,'127.0.0.1');await once(server,'listening');
 const url='http://127.0.0.1:'+server.address().port+'/proposals';
 const post=(body=JSON.stringify(input),auth='staff',type='application/json')=>fetch(url,{method:'POST',headers:{authorization:'Bearer '+auth,'content-type':type},body});
 return {...f,repo,service,post,async proofCount(){return (await f.pool.query(`SELECT count(*)::int AS n FROM ${f.t('proposal_consent_proofs')}`)).rows[0].n;}};
}
async function failure(res,status,code){assert.equal(res.status,status);assert.deepEqual(await res.json(),{ok:false,code});assert.equal(res.headers.get('cache-control'),'private, no-store');}
test('strict creation returns minimal receipt and persists proposal, audit, consent proof and operation',async t=>{
 const f=await setup(t),res=await f.post();assert.equal(res.status,200);const body=await res.json();
 assert.deepEqual(Object.keys(body.receipt).sort(),['proposalId','status','createdAt'].sort());assert.equal(body.receipt.status,'Prepared for review');
 assert.deepEqual(await f.counts(),[1,1,1]);assert.equal(await f.proofCount(),1);
 const proof=(await f.pool.query(`SELECT * FROM ${f.t('proposal_consent_proofs')}`)).rows[0];
 assert.equal(proof.proposal_id,body.receipt.proposalId);assert.equal(proof.crm_requirement_id,'crm-req-a');
 for(const secret of ['crm-req-a','enq-a','client-a','broker-a','staff-a'])assert.ok(!JSON.stringify(body).includes(secret));
});
test('anonymous, unverified, broker and revoked staff cannot create',async t=>{
 const f=await setup(t);for(const auth of ['none','unverified'])await failure(await f.post(undefined,auth),401,'UNAUTHORIZED');
 await failure(await f.post(undefined,'broker'),403,'FORBIDDEN');
 await f.pool.query(`UPDATE ${f.t('actors')} SET status='Suspended' WHERE id=$1`,['staff-a']);
 await failure(await f.post(),403,'FORBIDDEN');assert.deepEqual(await f.counts(),[0,0,0]);
});
test('strict payload rejects duplicate or escaped duplicate keys, unknown identity fields, and unsafe revisions',async t=>{
 const f=await setup(t);
 const good=JSON.stringify(input);
 for(const body of [good.replace('"operationId":','"operationId":"other","operationId":'),good.replace('"operationId":','"operationId":"other","operatio\\u006eId":'),good.slice(0,-1)+',"actorId":"staff-b"}',JSON.stringify({...input,expectedPropertyVersion:0}),JSON.stringify({...input,expectedPropertyVersion:1.5}),JSON.stringify({...input,expectedPropertyVersion:'1'}),JSON.stringify({...input,expectedPropertyVersion:9007199254740992}),JSON.stringify({...input,propertyId:'../x'}),'[]',good+'x']){
  await failure(await f.post(body),400,'INVALID_INPUT');
 }assert.deepEqual(await f.counts(),[0,0,0]);
});
test('invalid encoding, excessive body and unsupported media type are rejected',async t=>{
 const f=await setup(t);await failure(await f.post(Buffer.from([0xc3,0x28])),400,'INVALID_INPUT');await failure(await f.post(' '.repeat(5000)),413,'PAYLOAD_TOO_LARGE');
 await failure(await f.post(JSON.stringify(input),'staff','text/plain'),415,'UNSUPPORTED_MEDIA_TYPE');
});
test('identical operation replays committed receipt, changed fingerprint conflicts',async t=>{
 const f=await setup(t);const first=await (await f.post()).json();const second=await (await f.post()).json();assert.deepEqual(first,second);
 await failure(await f.post(JSON.stringify({...input,expectedPropertyVersion:2})),409,'OPERATION_CONFLICT');
 assert.deepEqual(await f.counts(),[1,1,1]);assert.equal(await f.proofCount(),1);
});
test('concurrent requests for same operation return one receipt; distinct operation duplicate denied',async t=>{
 const f=await setup(t);const results=await Promise.all([f.post(),f.post()]);assert.deepEqual(results.map(x=>x.status),[200,200]);
 assert.deepEqual(await results[0].json(),await results[1].json());
 await failure(await f.post(JSON.stringify({...input,operationId:'op-b'}),'other'),409,'PROPOSAL_EXISTS');
 assert.deepEqual(await f.counts(),[1,1,1]);assert.equal(await f.proofCount(),1);
});
test('independent pool replay preserves receipt and proof after consent revocation, not renewed eligibility',async t=>{
 const f=await setup(t);const first=await (await f.post()).json();await f.pool.query(`UPDATE ${f.t('crm_consents')} SET revoked=true`);
 const pool=newPool();t.after(()=>pool.end());const service=createConsentBoundBrokerProposalService(createBrokerProposalPostgresRepository(pool,f.schema,{canonicalConsent:true}));
 assert.deepEqual(await service.submitConsentBound('staff-a',input),first.receipt);assert.equal(await f.proofCount(),1);
 await f.pool.query(`UPDATE ${f.t('actors')} SET status='Suspended' WHERE id='staff-a'`);await failure(await f.post(),403,'FORBIDDEN');
});
test('revoked consent, stale CRM link and mismatched client account block new submission',async t=>{
 const f=await setup(t);
 for(const sql of [`UPDATE ${f.t('crm_consents')} SET revoked=true`,`UPDATE ${f.t('crm_consents')} SET revoked=false; UPDATE ${f.t('crm_links')} SET crm_version=2`,`UPDATE ${f.t('crm_links')} SET crm_version=1; UPDATE ${f.t('crm_consents')} SET client_account_id='broker-a'`]){
  await f.pool.query(sql);await failure(await f.post(),409,'CONSENT_OR_LINKAGE_UNVERIFIED');assert.deepEqual(await f.counts(),[0,0,0]);assert.equal(await f.proofCount(),0);
 }
});
test('stale evidence and ineligible inventory block submission',async t=>{
 const f=await setup(t);await f.put('properties',f.prop,2);await failure(await f.post(),409,'STALE_EVIDENCE');
 await f.put('properties',{...f.prop,availabilityStatus:'Leased'});await failure(await f.post(),409,'INELIGIBLE_CANDIDATE');assert.deepEqual(await f.counts(),[0,0,0]);
});
test('legacy adapter without consent authority fails closed on strict service',async t=>{
 const f=await setup(t,f=>createConsentBoundBrokerProposalService(f.repo));
 await failure(await f.post(),409,'CONSENT_OR_LINKAGE_UNVERIFIED');assert.deepEqual(await f.counts(),[0,0,0]);
});
test('proof write failure rolls back proposal, audit and receipt; HTTP errors sanitized',async t=>{
 const f=await setup(t,(_f,repo)=>createConsentBoundBrokerProposalService({transaction:work=>repo.transaction(tx=>work({...tx,appendConsentProof:async proof=>{await tx.appendConsentProof(proof);throw Error('private SQL failure');}}))}));
 await failure(await f.post(),500,'INTERNAL_ERROR');assert.deepEqual(await f.counts(),[0,0,0]);assert.equal(await f.proofCount(),0);
});
test('legacy receipt cannot be replayed as consent-bound receipt',async t=>{
 const f=await setup(t);const {createBrokerProposalService}=await import('../server/brokerProposalRepository.ts');
 await createBrokerProposalService(f.repo).submit('staff-a',input);
 await failure(await f.post(),409,'OPERATION_CONFLICT');assert.equal(await f.proofCount(),0);
});
test('committed consent proof is immutable',async t=>{
 const f=await setup(t);assert.equal((await f.post()).status,200);
 await assert.rejects(f.pool.query(`DELETE FROM ${f.t('proposal_consent_proofs')}`),/immutable proposal history/);
 await assert.rejects(f.pool.query(`UPDATE ${f.t('proposal_consent_proofs')} SET consent_version='other'`),/immutable proposal history/);
 assert.equal(await f.proofCount(),1);
});
