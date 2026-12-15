import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCrmFoundationService, CrmFoundationError, type CreateCrmRequirement } from '../server/crmFoundationRepository';
import { CrmFoundationMemory } from './fixtures/crmFoundationMemory';
import { UserRole } from '../src/types/tlc';
import type { AuthenticatedPrincipal } from '../server/roles';
const admin: AuthenticatedPrincipal = {id:'admin-1',role:UserRole.ADMIN,status:'Active',division:'Commercial',
  name:'Synthetic',email:'admin@example.invalid',phone:'',authProvider:'staff',tokenVerified:true};
const input: CreateCrmRequirement = {operationId:'op-1',sourceId:'enq-1',transaction:'Lease',description:'Office',assignedToId:'staff-1'};
const errorCode = (code:string) => (e:unknown) => e instanceof CrmFoundationError && e.code===code;
function setup() {
  const repo=new CrmFoundationMemory();
  for(const sourceId of ['enq-1','enq-2','enq-3']) repo.sources.set(sourceId,{sourceId,segment:'Commercial',consentVerified:true,verifiedAccountId:'client-1'});
  repo.assignees.add('staff-1');repo.assignees.add('staff-2');
  return {repo,service:createCrmFoundationService(repo)};
}
test('stable UUIDs, source linkage and one initial activity are saved atomically',async()=>{
  const {repo,service}=setup();
  const receipt=await service.create(admin,input);
  const snapshot=repo.snapshot();
  assert.match(receipt.clientId,/^[0-9a-f-]{36}$/);
  assert.match(receipt.requirementId,/^[0-9a-f-]{36}$/);
  assert.equal(snapshot.clients.size,1);assert.equal(snapshot.requirements.size,1);
  assert.equal(snapshot.requirements.get(receipt.requirementId)?.sourceId,'enq-1');
  assert.equal(snapshot.activities[0].actorId,admin.id);assert.equal(snapshot.activities[0].version,1);
  assert.equal(snapshot.operations.size,1);
});
test('one verified client retains distinct requirements and histories',async()=>{
  const {repo,service}=setup();
  const a=await service.create(admin,input),b=await service.create(admin,{...input,operationId:'op-2',sourceId:'enq-2',description:'Showroom'});
  assert.equal(a.clientId,b.clientId);assert.notEqual(a.requirementId,b.requirementId);
  assert.equal(repo.snapshot().requirements.size,2);
  assert.equal((await service.read(admin,a.requirementId)).activities.length,1);
  assert.equal((await service.read(admin,b.requirementId)).requirement.description,'Showroom');
});
test('unconfirmed sources remain separate clients rather than merging by contact',async()=>{
  const {repo,service}=setup();
  for(const sourceId of ['enq-1','enq-2']) repo.sources.set(sourceId,{sourceId,segment:'Commercial',consentVerified:true,verifiedAccountId:null});
  const a=await service.create(admin,input),b=await service.create(admin,{...input,operationId:'op-2',sourceId:'enq-2'});
  assert.notEqual(a.clientId,b.clientId);
});
test('exact replay returns original receipt and conflicting reuse is rejected',async()=>{
  const {repo,service}=setup();
  const first=await service.create(admin,input);
  assert.deepEqual(await service.create(admin,input),first);
  await assert.rejects(service.create(admin,{...input,description:'Different'}),errorCode('OPERATION_CONFLICT'));
  assert.equal(repo.snapshot().activities.length,1);
});
test('concurrent exact retries return one receipt; different operation cannot duplicate source',async()=>{
  const {repo,service}=setup();
  const [a,b]=await Promise.all([service.create(admin,input),service.create(admin,input)]);
  assert.deepEqual(a,b);
  await assert.rejects(service.create(admin,{...input,operationId:'other'}),errorCode('SOURCE_EXISTS'));
  assert.equal(repo.snapshot().requirements.size,1);
});
test('concurrent separate sources for same account use one client',async()=>{
  const {repo,service}=setup();
  const [a,b]=await Promise.all([service.create(admin,input),service.create(admin,{...input,sourceId:'enq-2',operationId:'op-2'})]);
  assert.equal(a.clientId,b.clientId);assert.equal(repo.snapshot().clients.size,1);
});
test('different actors cannot reuse another actor receipt to bypass source uniqueness',async()=>{
  const {service}=setup();await service.create(admin,input);
  await assert.rejects(service.create({...admin,id:'admin-2'},input),errorCode('SOURCE_EXISTS'));
});
test('authorization denies non-management, inactive and out-of-division actors before repository access',async()=>{
  const {repo,service}=setup();
  for(const p of [null,{...admin,status:'Suspended' as const},{...admin,division:'Residential' as const},
    {...admin,role:UserRole.READ_ONLY},{...admin,role:UserRole.CLIENT},{...admin,role:UserRole.BROKER},
    {...admin,role:UserRole.SALES_EXECUTIVE}]){
    await assert.rejects(service.create(p,input),errorCode('FORBIDDEN'));
    await assert.rejects(service.read(p,'req-1'),errorCode('FORBIDDEN'));
    await assert.rejects(service.update(p,{operationId:'op-2',requirementId:'req-1',expectedVersion:1,description:'X',assignedToId:null}),errorCode('FORBIDDEN'));
  }
  assert.equal(repo.calls,0);
});
test('missing, residential, mismatched, unconsented and referral evidence fails closed',async()=>{
  const {repo,service}=setup();
  for(const evidence of [null,{sourceId:'other',segment:'Commercial' as const,consentVerified:true,verifiedAccountId:null},
    {sourceId:'enq-1',segment:'Residential' as const,consentVerified:true,verifiedAccountId:null},
    {sourceId:'enq-1',segment:'Commercial' as const,consentVerified:false,verifiedAccountId:null},
    {sourceId:'enq-1',segment:'Commercial' as const,consentVerified:true,verifiedAccountId:'PUBLIC-WEB'},
    {sourceId:'enq-1',segment:'Commercial' as const,consentVerified:true,verifiedAccountId:'REF-broker'}]){
    if(evidence)repo.sources.set('enq-1',evidence);else repo.sources.delete('enq-1');
    await assert.rejects(service.create(admin,input),errorCode('UNVERIFIED_SOURCE'));
  }
  assert.equal(repo.snapshot().clients.size,0);
});
test('invalid assignee cannot create or change requirements',async()=>{
  const {repo,service}=setup();
  await assert.rejects(service.create(admin,{...input,assignedToId:'external'}),errorCode('INVALID_ASSIGNEE'));
  const a=await service.create(admin,input);
  await assert.rejects(service.update(admin,{operationId:'op-2',requirementId:a.requirementId,expectedVersion:1,description:'X',assignedToId:'external'}),errorCode('INVALID_ASSIGNEE'));
  assert.equal(repo.snapshot().activities.length,1);
});
test('versioned reassignment preserves prior activity and immutable source and client',async()=>{
  const {service}=setup();const a=await service.create(admin,input);
  const update={operationId:'op-2',requirementId:a.requirementId,expectedVersion:1,description:'Larger office',assignedToId:'staff-2'};
  const b=await service.update(admin,update);assert.equal(b.version,2);
  assert.deepEqual(await service.update(admin,update),b);
  const record=await service.read(admin,a.requirementId);
  assert.equal(record.requirement.clientId,a.clientId);assert.equal(record.requirement.sourceId,'enq-1');
  assert.deepEqual(record.activities.map(x=>[x.kind,x.version,x.previousAssigneeId,x.assignedToId]),
    [['Created',1,null,'staff-1'],['Reassigned',2,'staff-1','staff-2']]);
});
test('concurrent updates from same version permit only one and reject stale writer',async()=>{
  const {repo,service}=setup();const a=await service.create(admin,input);
  const u={operationId:'op-2',requirementId:a.requirementId,expectedVersion:1,description:'Updated',assignedToId:'staff-1'};
  const results=await Promise.allSettled([service.update(admin,u),service.update(admin,{...u,operationId:'op-3'})]);
  assert.equal(results.filter(x=>x.status==='fulfilled').length,1);
  const rejected=results.find(x=>x.status==='rejected') as PromiseRejectedResult;
  assert.ok(errorCode('STALE_VERSION')(rejected.reason));
  assert.equal(repo.snapshot().activities.length,2);
});
test('activity and receipt failures roll back creation including new client',async()=>{
  for(const step of ['activity','receipt'] as const){
    const {repo,service}=setup();repo.failAt=step;
    await assert.rejects(service.create(admin,input),/synthetic/);
    const state=repo.snapshot();assert.equal(state.clients.size+state.requirements.size+state.activities.length+state.operations.size,0);
    repo.failAt=null;assert.equal((await service.create(admin,input)).version,1);
  }
});
test('failed update rolls back version, assignment, activity and receipt',async()=>{
  for(const step of ['activity','receipt'] as const){
    const {repo,service}=setup();const a=await service.create(admin,input);const before=repo.snapshot();repo.failAt=step;
    const u={operationId:'op-2',requirementId:a.requirementId,expectedVersion:1,description:'Changed',assignedToId:'staff-2'};
    await assert.rejects(service.update(admin,u),/synthetic/);assert.deepEqual(repo.snapshot(),before);
    repo.failAt=null;assert.equal((await service.update(admin,u)).version,2);
  }
});
test('invalid inputs and missing records never fabricate data',async()=>{
  const {repo,service}=setup();
  await assert.rejects(service.create(admin,{...input,description:' '}),errorCode('INVALID_INPUT'));
  await assert.rejects(service.create(admin,{...input,sourceId:'bad/source'}),errorCode('INVALID_INPUT'));
  await assert.rejects(service.read(admin,'missing'),errorCode('NOT_FOUND'));
  assert.equal(repo.snapshot().requirements.size,0);
});
