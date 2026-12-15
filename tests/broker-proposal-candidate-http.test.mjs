import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { once } from 'node:events';
import { lifecycleFixture } from './fixtures/brokerProposalLifecycleFixture.mjs';
import { createBrokerProposalPostgresRepository } from '../server/brokerProposalPostgres.ts';
import { createConsentBoundBrokerProposalService } from '../server/brokerProposalRepository.ts';
import { createProposalCandidateService } from '../server/brokerProposalCandidate.ts';
import { createCombinedBrokerProposalRouter } from '../server/brokerProposalRouter.ts';
import { readProposalCandidate, readProposalReceipt, readProposalHistory } from '../src/utils/brokerProposalClient.ts';
const staff={id:'staff-a',role:'Admin',status:'Active',division:'Commercial',tokenVerified:true};
async function setup(t,override){
 const f=await lifecycleFixture({skipProposal:true});let server;
 t.after(async()=>{if(server)await new Promise(resolve=>server.close(resolve));await f.close();});
 const repo=createBrokerProposalPostgresRepository(f.pool,f.schema,{canonicalConsent:true});
 const candidate=createProposalCandidateService(repo);
 const app=express();app.use('/isolated',createCombinedBrokerProposalRouter({
  candidate:override?override(f,candidate):candidate,submission:createConsentBoundBrokerProposalService(repo),lifecycle:f.service
 },async req=>req.headers.authorization==='Bearer staff'?staff:req.headers.authorization==='Bearer other'?{...staff,id:'staff-b',role:'Commercial Manager'}:req.headers.authorization==='Bearer broker'?{...staff,id:'broker-a',role:'Broker',division:'External Portal'}:null));
 server=app.listen(0,'127.0.0.1');await once(server,'listening');
 const base='http://127.0.0.1:'+server.address().port+'/isolated';
 const request=(path,method='GET',body,auth='staff')=>fetch(base+path,{method,headers:{authorization:'Bearer '+auth,'content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
 const select=(auth='staff',path='/proposal-candidates/req-a/prop-a')=>request(path,'GET',undefined,auth);
 const input={operationId:'op-a',requirementId:'req-a',propertyId:'prop-a',expectedRequirementVersion:1,expectedPropertyVersion:1};
 return {...f,request,select,input,async proofs(){return (await f.pool.query(`SELECT count(*)::int AS n FROM ${f.t('proposal_consent_proofs')}`)).rows[0].n;}};
}
async function failure(res,status,code){assert.equal(res.status,status);assert.deepEqual(await res.json(),{ok:false,code});assert.equal(res.headers.get('cache-control'),'private, no-store');}
test('candidate selection returns authoritative revisions and client-compatible minimal projection without writes',async t=>{
 const f=await setup(t),res=await f.select();assert.equal(res.status,200);const b=await res.json();
 assert.equal(b.ok,true);assert.ok(readProposalCandidate(b.candidate,Date.now()));assert.equal(b.candidate.requirementVersion,1);assert.equal(b.candidate.propertyVersion,1);
 assert.equal(b.candidate.expiresAt-b.candidate.observedAt,120000);assert.equal(res.headers.get('cache-control'),'private, no-store');
 for(const secret of ['crm-req-a','client-a','broker-a','enq-a','staff-a'])assert.ok(!JSON.stringify(b).includes(secret));
 assert.deepEqual(await f.counts(),[0,0,0]);assert.equal(await f.proofs(),0);
});
test('candidate selection rejects anonymous, broker and revoked persisted staff',async t=>{
 const f=await setup(t);await failure(await f.select('none'),401,'UNAUTHORIZED');await failure(await f.select('broker'),403,'FORBIDDEN');
 await f.pool.query(`UPDATE ${f.t('actors')} SET status='Suspended' WHERE id='staff-a'`);
 await failure(await f.select(),403,'FORBIDDEN');assert.deepEqual(await f.counts(),[0,0,0]);
});
test('candidate selection rejects unknown IDs, query fields and malformed path parameters',async t=>{
 const f=await setup(t);await failure(await f.select('staff','/proposal-candidates/missing/prop-a'),409,'EVIDENCE_UNAVAILABLE');
 await failure(await f.select('staff','/proposal-candidates/req-a/prop-a?actorId=staff-b'),400,'INVALID_INPUT');
 await failure(await f.select('staff','/proposal-candidates/req-a/bad%20id'),400,'INVALID_INPUT');
});
test('revoked consent and stale CRM linkage fail closed before returning candidate revisions',async t=>{
 const f=await setup(t);await f.pool.query(`UPDATE ${f.t('crm_consents')} SET revoked=true`);
 await failure(await f.select(),409,'CONSENT_OR_LINKAGE_UNVERIFIED');
 await f.pool.query(`UPDATE ${f.t('crm_consents')} SET revoked=false; UPDATE ${f.t('crm_links')} SET crm_version=2`);
 await failure(await f.select(),409,'CONSENT_OR_LINKAGE_UNVERIFIED');assert.deepEqual(await f.counts(),[0,0,0]);
});
test('unavailable inventory and ambiguous canonical code do not produce candidates',async t=>{
 const f=await setup(t);await f.put('properties',{...f.prop,availabilityStatus:'Leased'});
 await failure(await f.select(),409,'INELIGIBLE_CANDIDATE');
 await f.put('properties',f.prop);await f.put('properties',{...f.prop,id:'other',propertyCode:'prop-1'});
 await failure(await f.select(),409,'EVIDENCE_UNAVAILABLE');
});
test('combined router completes selection, create, read, transition and refreshed history without route shadowing',async t=>{
 const f=await setup(t);const candidate=(await (await f.select()).json()).candidate;
 const command={...f.input,expectedRequirementVersion:candidate.requirementVersion,expectedPropertyVersion:candidate.propertyVersion};
 const res=await f.request('/proposals','POST',command);assert.equal(res.status,200);
 const receipt=readProposalReceipt(await res.json());assert.ok(receipt);
 const path='/proposals/'+receipt.proposalId;
 const initial=await f.request(path);assert.equal(initial.status,200);assert.equal(readProposalHistory(await initial.json(),receipt.proposalId).proposal.revision,1);
 const changed=await f.request(path,'PATCH',{status:'Reviewed',expectedRevision:1});assert.equal(changed.status,200);
 const history=readProposalHistory(await (await f.request(path)).json(),receipt.proposalId);assert.equal(history.proposal.status,'Reviewed');
 await failure(await f.select(),409,'PROPOSAL_EXISTS');assert.deepEqual(await f.counts(),[1,1,1]);assert.equal(await f.proofs(),1);
});
test('selection does not reserve or authorize a stale subsequent submission',async t=>{
 const f=await setup(t);assert.equal((await f.select()).status,200);
 await f.put('properties',f.prop,2);await failure(await f.request('/proposals','POST',f.input),409,'STALE_EVIDENCE');
 assert.deepEqual(await f.counts(),[0,0,0]);
});
test('consent revoked after selection independently blocks creation',async t=>{
 const f=await setup(t);assert.equal((await f.select()).status,200);
 await f.pool.query(`UPDATE ${f.t('crm_consents')} SET revoked=true`);
 await failure(await f.request('/proposals','POST',f.input),409,'CONSENT_OR_LINKAGE_UNVERIFIED');assert.equal(await f.proofs(),0);
});
test('combined router retains strict request validation and safe unknown route responses',async t=>{
 const f=await setup(t);await failure(await f.request('/proposals','POST',{...f.input,actorId:'staff-b'}),400,'INVALID_INPUT');
 await failure(await f.request('/proposals','GET'),404,'NOT_FOUND');
 await failure(await f.request('/unrelated'),404,'NOT_FOUND');assert.deepEqual(await f.counts(),[0,0,0]);
});
test('candidate response allowlists fields and rejects mismatched returned identities',async t=>{
 const f=await setup(t,(_f,service)=>({async select(...args){const c=await service.select(...args);return {...c,propertyId:'wrong',private:'secret'};}}));
 await failure(await f.select(),500,'INTERNAL_ERROR');assert.deepEqual(await f.counts(),[0,0,0]);
});
test('canonical lookup finds existing pair independently of stored JSON whitespace',async t=>{
 const f=await setup(t);const q=f.t('proposals');
 await f.pool.query(`INSERT INTO ${q}(id,requirement_id,property_id,requirement_code,property_code,pair_key,reference_key,requirement_version,property_version,transaction_type,carpet_sqft,amount_inr,actor_id,created_at,status) VALUES(gen_random_uuid(),'REQ-A','PROP-A','REQ-1','PROP-1','["req-a", "prop-a"]','["req-1", "prop-1"]',1,1,'Lease',1000,75000,'staff-a',now(),'Prepared for review')`);
 await failure(await f.select(),409,'PROPOSAL_EXISTS');await failure(await f.request('/proposals','POST',f.input),409,'PROPOSAL_EXISTS');
 assert.deepEqual(await f.counts(),[1,0,0]);
});

test('actor-scoped committed receipt recovery is read-only and returns same historical receipt',async t=>{
 const f=await setup(t);const path='/proposal-operations/'+f.input.operationId;
 await failure(await f.request(path),404,'NOT_FOUND');
 const original=await (await f.request('/proposals','POST',f.input)).json();
 const recovered=await f.request(path);assert.equal(recovered.status,200);assert.deepEqual(await recovered.json(),original);
 await failure(await f.request(path,'GET',undefined,'other'),404,'NOT_FOUND');
 await failure(await f.request(path,'GET',undefined,'none'),401,'UNAUTHORIZED');
 assert.deepEqual(await f.counts(),[1,1,1]);assert.equal(await f.proofs(),1);
});
test('historical recovery survives revoked consent but not revoked actor permission',async t=>{
 const f=await setup(t);const original=await (await f.request('/proposals','POST',f.input)).json(),path='/proposal-operations/'+f.input.operationId;
 await f.pool.query(`UPDATE ${f.t('crm_consents')} SET revoked=true`);
 assert.deepEqual(await (await f.request(path)).json(),original);
 await f.pool.query(`UPDATE ${f.t('actors')} SET status='Suspended' WHERE id='staff-a'`);
 await failure(await f.request(path),403,'FORBIDDEN');assert.equal(await f.proofs(),1);
});
test('legacy proposal receipts are not recoverable via strict operation endpoint',async t=>{
 const f=await setup(t);const {createBrokerProposalService}=await import('../server/brokerProposalRepository.ts');
 await createBrokerProposalService(f.repo).submit('staff-a',f.input);
 await failure(await f.request('/proposal-operations/'+f.input.operationId),404,'NOT_FOUND');
 assert.deepEqual(await f.counts(),[1,1,1]);assert.equal(await f.proofs(),0);
});
test('recovery rejects identity query injection and malformed operation path',async t=>{
 const f=await setup(t);await failure(await f.request('/proposal-operations/op-a?actorId=staff-b'),400,'INVALID_INPUT');
 await failure(await f.request('/proposal-operations/bad%20id'),400,'INVALID_INPUT');assert.deepEqual(await f.counts(),[0,0,0]);
});
