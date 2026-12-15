import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { fixture,newPool } from './fixtures/brokerProposalPostgresFixture.mjs';
import { createBrokerProposalService } from '../server/brokerProposalRepository.ts';
import { createBrokerProposalPostgresRepository } from '../server/brokerProposalPostgres.ts';
const r={id:'req-a',requirementCode:'REQ-1',segment:'Commercial',status:'Active',transactionType:'Lease',propertyType:'Office',locations:['Kharadi'],preferredProjects:[],minAreaSqFt:800,maxAreaSqFt:1200,budgetMin:50000,budgetMax:100000,postedByAccountId:'verified-broker-a',contactPhone:'private-phone'};
const p={id:'prop-a',propertyCode:'PROP-1',portfolio:'Commercial',propertyType:'Office',location:'Kharadi',projectName:'Synthetic Park',transactionType:'Lease',tab:'Off Lease',archiveStatus:'Active',availabilityStatus:'Available',verificationStatus:'Verified',approvalStatus:'Approved',carpetAreaSqFt:1000,rent:75000,priceOrRent:75000,priceSale:null,ownerPhone:'private-owner'};
const input={operationId:'op-a',requirementId:r.id,propertyId:p.id,expectedRequirementVersion:1,expectedPropertyVersion:1};
async function setup(t){
 const f=await fixture();t.after(()=>f.close());await f.put('requirements',r);await f.put('properties',p);
 return {...f,service:createBrokerProposalService(f.repo)};
}
test('adapter refuses non-disposable schema and invalid identifier',()=>{
 for(const name of ['public','broker_proposal_test_invalid','x";DROP SCHEMA public;--'])assert.throws(()=>createBrokerProposalPostgresRepository({},name),/Disposable/);
});
test('parameterized transaction creates linked proposal, audit and operation; private details not retained',async t=>{
 const f=await setup(t);const receipt=await f.service.submit('staff-a',input);
 assert.deepEqual(await f.counts(),[1,1,1]);const {rows}=await f.pool.query(`SELECT * FROM ${f.t('proposals')}`);
 assert.equal(rows[0].id,receipt.proposalId);assert.equal(rows[0].amount_inr,75000);
 assert.ok(!JSON.stringify(rows).includes('private-'));
 await assert.rejects(f.service.submit('staff-a',{...input,operationId:"x';DROP"}),{code:'INVALID_INPUT'});
});
test('concurrent identical operations through independent pools converge to one receipt',async t=>{
 const f=await setup(t);const other=newPool();t.after(()=>other.end());const s=createBrokerProposalService(createBrokerProposalPostgresRepository(other,f.schema));
 const results=await Promise.all([f.service.submit('staff-a',input),s.submit('staff-a',input)]);
 assert.deepEqual(results[0],results[1]);assert.deepEqual(await f.counts(),[1,1,1]);
});
test('concurrent distinct operations through independent pools cannot duplicate the proposal',async t=>{
 const f=await setup(t);const other=newPool();t.after(()=>other.end());const s=createBrokerProposalService(createBrokerProposalPostgresRepository(other,f.schema));
 const results=await Promise.allSettled([f.service.submit('staff-a',input),s.submit('staff-b',{...input,operationId:'op-b'})]);
 assert.equal(results.filter(x=>x.status==='fulfilled').length,1);assert.equal(results.find(x=>x.status==='rejected').reason.code,'PROPOSAL_EXISTS');
 assert.deepEqual(await f.counts(),[1,1,1]);
});
test('row and payload mismatches, duplicate codes and stale persisted versions fail closed',async t=>{
 const f=await setup(t);
 await f.put('properties',p,2);await assert.rejects(f.service.submit('staff-a',input),{code:'STALE_EVIDENCE'});
 await f.put('properties',p);await f.pool.query(`UPDATE ${f.t('properties')} SET payload=jsonb_set(payload,'{propertyCode}','"OTHER"') WHERE id=$1`,[p.id]);
 await assert.rejects(f.service.submit('staff-a',input),{code:'EVIDENCE_UNAVAILABLE'});
 await f.put('properties',p);await f.put('properties',{...p,id:'other',propertyCode:'prop-1',availabilityStatus:'Leased'});
 await assert.rejects(f.service.submit('staff-a',input),{code:'EVIDENCE_UNAVAILABLE'});assert.deepEqual(await f.counts(),[0,0,0]);
});
test('actor and evidence revocation are rechecked after lock contention',async t=>{
 const f=await setup(t);const c=await f.pool.connect();
 try{
  await c.query('BEGIN');await c.query(`UPDATE ${f.t('actors')} SET status='Suspended' WHERE id=$1`,['staff-a']);
  const pending=f.service.submit('staff-a',input);const rejection=assert.rejects(pending,{code:'FORBIDDEN'});
  await c.query('COMMIT');await rejection;
  await c.query('BEGIN');await c.query(`UPDATE ${f.t('properties')} SET version=2 WHERE id=$1`,[p.id]);
  const second=assert.rejects(f.service.submit('staff-b',input),{code:'STALE_EVIDENCE'});
  await c.query('COMMIT');await second;
 }finally{await c.query('ROLLBACK').catch(()=>{});c.release();}
 assert.deepEqual(await f.counts(),[0,0,0]);
});
test('failure after proposal or audit or receipt writes rolls back all records',async t=>{
 const f=await setup(t);
 for(const method of ['insertProposal','appendAudit','insertOperation']){
  const repo={transaction:work=>f.repo.transaction(tx=>work({...tx,[method]:async(...args)=>{await tx[method](...args);throw Error('synthetic failure');}}))};
  await assert.rejects(createBrokerProposalService(repo).submit('staff-a',input),/synthetic failure/);assert.deepEqual(await f.counts(),[0,0,0]);
 }
 await f.service.submit('staff-a',input);assert.deepEqual(await f.counts(),[1,1,1]);
});
test('database history survives new pool; immutable audit and operation rows reject mutation',async t=>{
 const f=await setup(t);const first=await f.service.submit('staff-a',input);const other=newPool();t.after(()=>other.end());
 const s=createBrokerProposalService(createBrokerProposalPostgresRepository(other,f.schema));
 assert.deepEqual(await s.submit('staff-a',input),first);
 for(const table of ['proposals','audits','operations'])await assert.rejects(f.pool.query(`DELETE FROM ${f.t(table)}`),/immutable proposal history/);
 assert.deepEqual(await f.counts(),[1,1,1]);
});
test('database canonical indexes reject alternate JSON spacing and case variants; audit receipt foreign keys enforced',async t=>{
 const f=await setup(t);await f.service.submit('staff-a',input);
 const cols='id,requirement_id,property_id,requirement_code,property_code,pair_key,reference_key,requirement_version,property_version,transaction_type,carpet_sqft,amount_inr,actor_id,created_at,status';
 const insert=`INSERT INTO ${f.t('proposals')} (${cols}) VALUES ($1,$2,$3,$4,$5,$6,$7,1,1,'Lease',1000,75000,'staff-a',now(),'Prepared for review')`;
 await assert.rejects(f.pool.query(insert,[randomUUID(),'REQ-A','PROP-A','NEW-R','NEW-P','["req-a", "prop-a"]','["new-r","new-p"]']),{code:'23505'});
 await assert.rejects(f.pool.query(insert,[randomUUID(),'new-r','new-p','req-1','prop-1','["new-r","new-p"]','["req-1", "prop-1"]']),{code:'23505'});
 await assert.rejects(f.pool.query(`INSERT INTO ${f.t('operations')} VALUES ($1,$2,$3,$4)`,['staff-b','orphan','a'.repeat(64),randomUUID()]),{code:'23503'});
 assert.deepEqual(await f.counts(),[1,1,1]);
});
