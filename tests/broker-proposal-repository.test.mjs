import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fixture } from './fixtures/brokerProposalSqlite.mjs';
import { createBrokerProposalService } from '../server/brokerProposalRepository.ts';

const actors=[
  {id:'staff-a',role:'Admin',status:'Active',division:'Commercial'},
  {id:'staff-b',role:'Commercial Manager',status:'Active',division:'All Businesses'},
  {id:'broker-a',role:'Broker',status:'Active',division:'External Portal'},
  {id:'staff-c',role:'Admin',status:'Suspended',division:'Commercial'},
  {id:'staff-d',role:'Admin',status:'Active',division:'Residential'},
];
const requirement={id:'req-a',requirementCode:'REQ-1',segment:'Commercial',status:'Active',transactionType:'Lease',propertyType:'Office',
  locations:['Kharadi'],preferredProjects:[],minAreaSqFt:800,maxAreaSqFt:1200,budgetMin:50000,budgetMax:100000,postedByAccountId:'verified-broker-a',
  contactPhone:'private-phone',publicBrief:'private-brief'};
const property={id:'prop-a',propertyCode:'PROP-1',portfolio:'Commercial',propertyType:'Office',location:'Kharadi',projectName:'Example Park',
  transactionType:'Lease',tab:'Off Lease',archiveStatus:'Active',availabilityStatus:'Available',verificationStatus:'Verified',approvalStatus:'Approved',
  carpetAreaSqFt:1000,rent:75000,priceOrRent:75000,priceSale:null,ownerPhone:'private-owner',unitNumber:'private-unit'};
const input={operationId:'op-a',requirementId:'req-a',propertyId:'prop-a',expectedRequirementVersion:1,expectedPropertyVersion:1};
function setup(t){
  const dir=mkdtempSync(join(tmpdir(),'tlc-proposal-')),path=join(dir,'fixture.db');
  const f=fixture(path);let closed=false;const extras=[];
  for(const actor of actors)f.putActor(actor);
  f.put('requirements',requirement);f.put('properties',property);
  t.after(()=>{for(const extra of extras)extra.close();if(!closed)f.close();rmSync(dir,{recursive:true,force:true});});
  return {f,open(){const other=fixture(path);extras.push(other);return other;},close(){f.close();closed=true;},service:createBrokerProposalService(f.repo)};
}
const rejectsCode=(p,code)=>assert.rejects(p,{code});
test('authoritative transaction produces one proposal, receipt and audit without contact payload',async t=>{
  const {f,service}=setup(t);
  const result=await service.submit('staff-a',input);
  assert.equal(result.status,'Prepared for review');assert.deepEqual(f.counts(),[1,1,1]);
  const row=f.rows('proposals')[0],audit=f.rows('audits')[0];
  assert.equal(row.amountInr,75000);assert.equal(row.carpetSqFt,1000);assert.equal(audit.proposalId,result.proposalId);
  assert.equal(audit.actorId,'staff-a');assert.equal(audit.requirementVersion,1);
  for(const value of ['private-phone','private-owner','private-brief','private-unit'])assert.ok(!JSON.stringify([row,audit,result]).includes(value));
});
test('transactional actor authorization rejects external, residential, inactive and reserved identities',async t=>{
  const {f,service}=setup(t);
  for(const actor of [null,'public-web','guest','broker-a','staff-c','staff-d','unknown-staff'])await rejectsCode(service.submit(actor,input),'FORBIDDEN');
  assert.deepEqual(f.counts(),[0,0,0]);
});
test('operation replays exactly once; changed request conflicts and cross-actor duplicate is denied',async t=>{
  const {f,service}=setup(t);
  const first=await service.submit('staff-a',input);
  assert.deepEqual(await service.submit('staff-a',input),first);
  await rejectsCode(service.submit('staff-a',{...input,expectedPropertyVersion:2}),'OPERATION_CONFLICT');
  await rejectsCode(service.submit('staff-b',input),'PROPOSAL_EXISTS');
  assert.deepEqual(f.counts(),[1,1,1]);
});
test('concurrent identical operation across two connections returns same committed receipt',async t=>{
  const {f,open,service}=setup(t);const other=open();
  const results=await Promise.all([service.submit('staff-a',input),createBrokerProposalService(other.repo).submit('staff-a',input)]);
  assert.deepEqual(results[0],results[1]);assert.deepEqual(f.counts(),[1,1,1]);
});
test('concurrent different operations for same pair create exactly one proposal',async t=>{
  const {f,open,service}=setup(t);const other=open();
  const results=await Promise.allSettled([service.submit('staff-a',input),createBrokerProposalService(other.repo).submit('staff-b',{...input,operationId:'op-b'})]);
  assert.equal(results.filter(x=>x.status==='fulfilled').length,1);
  assert.equal(results.find(x=>x.status==='rejected').reason.code,'PROPOSAL_EXISTS');
  assert.deepEqual(f.counts(),[1,1,1]);
});
test('canonical identity and reference uniqueness survive code changes and rebound references',async t=>{
  const {f,service}=setup(t);await service.submit('staff-a',input);
  f.put('requirements',{...requirement,requirementCode:'REQ-2'},2);f.put('properties',{...property,propertyCode:'PROP-2'},2);
  await rejectsCode(service.submit('staff-a',{...input,operationId:'op-b',expectedRequirementVersion:2,expectedPropertyVersion:2}),'PROPOSAL_EXISTS');
  f.db.exec('DELETE FROM requirements; DELETE FROM properties;');
  f.put('requirements',{...requirement,id:'req-b',requirementCode:'req-1'});f.put('properties',{...property,id:'prop-b',propertyCode:'prop-1'});
  await rejectsCode(service.submit('staff-a',{...input,operationId:'op-c',requirementId:'req-b',propertyId:'prop-b'}),'PROPOSAL_EXISTS');
  assert.deepEqual(f.counts(),[1,1,1]);
});
test('stale version, ambiguous evidence, withdrawn property and closed requirement fail closed',async t=>{
  const {f,service}=setup(t);
  f.put('properties',property,2);await rejectsCode(service.submit('staff-a',input),'STALE_EVIDENCE');
  f.put('properties',property);f.put('properties',{...property,id:'prop-b',propertyCode:'prop-1',availabilityStatus:'Leased'});
  await rejectsCode(service.submit('staff-a',input),'EVIDENCE_UNAVAILABLE');
  f.db.exec("DELETE FROM properties WHERE id='prop-b'");
  f.put('properties',{...property,availabilityStatus:'Leased'});
  await rejectsCode(service.submit('staff-a',input),'INELIGIBLE_CANDIDATE');
  f.put('properties',property);f.put('requirements',{...requirement,status:'Closed'});
  await rejectsCode(service.submit('staff-a',input),'INELIGIBLE_CANDIDATE');
  assert.deepEqual(f.counts(),[0,0,0]);
});
test('rollback after each write and before commit leaves zero partial rows and permits retry',async t=>{
  const {f,service}=setup(t);
  for(const stage of ['proposal','audit','receipt','commit']){
    f.fail(stage);await assert.rejects(service.submit('staff-a',input),new RegExp('synthetic '+stage));
    assert.deepEqual(f.counts(),[0,0,0]);
  }
  f.fail(null);await service.submit('staff-a',input);assert.deepEqual(f.counts(),[1,1,1]);
});
test('receipts and audit survive closing and reopening disposable repository',async t=>{
  const {f,open,service,close}=setup(t);
  const first=await service.submit('staff-a',input),audit=f.rows('audits');close();
  const reopened=open();const next=createBrokerProposalService(reopened.repo);
  assert.deepEqual(await next.submit('staff-a',input),first);assert.deepEqual(reopened.rows('audits'),audit);
  await rejectsCode(next.submit('staff-a',{...input,operationId:'op-b'}),'PROPOSAL_EXISTS');
  assert.deepEqual(reopened.counts(),[1,1,1]);
});
test('revoked actor cannot replay; source withdrawal does not turn historical receipt into new submission',async t=>{
  const {f,service}=setup(t);const first=await service.submit('staff-a',input);
  f.put('properties',{...property,availabilityStatus:'Leased'},2);
  assert.deepEqual(await service.submit('staff-a',input),first);
  f.putActor({...actors[0],status:'Suspended'});
  await rejectsCode(service.submit('staff-a',input),'FORBIDDEN');
  assert.deepEqual(f.counts(),[1,1,1]);
});
test('malformed IDs, versions and reserved ownership fail; database unique and foreign key constraints reject conflicts',async t=>{
  const {f,service}=setup(t);
  for(const patch of [{operationId:'bad id'},{expectedPropertyVersion:0},{expectedRequirementVersion:1.5},{propertyId:' ../x'}])await rejectsCode(service.submit('staff-a',{...input,...patch}),'INVALID_INPUT');
  f.put('requirements',{...requirement,postedByAccountId:'public-web'});
  await rejectsCode(service.submit('staff-a',input),'EVIDENCE_UNAVAILABLE');
  f.put('requirements',requirement);await service.submit('staff-a',input);
  const row=f.rows('proposals')[0];
  assert.throws(()=>f.db.prepare('INSERT INTO proposals VALUES (?,?,?,?)').run('other',row.pairKey,'other-ref','{}'),/UNIQUE/);
  assert.throws(()=>f.db.prepare('INSERT INTO proposals VALUES (?,?,?,?)').run('other','other-pair',row.referenceKey,'{}'),/UNIQUE/);
  assert.throws(()=>f.db.prepare('INSERT INTO audits VALUES (?,?,?,?)').run('orphan','missing','Prepared for review','{}'),/FOREIGN KEY/);
  assert.deepEqual(f.counts(),[1,1,1]);
});
