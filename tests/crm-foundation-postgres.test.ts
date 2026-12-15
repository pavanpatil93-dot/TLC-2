import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createCrmFoundationService, CrmFoundationError, type CreateCrmRequirement, type CrmFoundationRepository, type CrmFoundationTransaction } from '../server/crmFoundationRepository';
import { createCrmFoundationPostgresRepository } from '../server/crmFoundationPostgres';
import { fixture, newTestPool, CRM_PG_ENABLED } from './fixtures/crmFoundationPostgresFixture';
import { UserRole } from '../src/types/tlc';
import type { AuthenticatedPrincipal } from '../server/roles';

const admin: AuthenticatedPrincipal={id:'admin-1',role:UserRole.ADMIN,status:'Active',division:'Commercial',name:'Synthetic',
  email:'admin@example.invalid',phone:'',authProvider:'staff',tokenVerified:true};
const input: CreateCrmRequirement={operationId:'op-1',sourceId:'enq-1',transaction:'Lease',description:'Office',assignedToId:'staff-1'};
const code=(value:string)=>(e:unknown)=>e instanceof CrmFoundationError && e.code===value;
const pgCode=(value:string)=>(e:unknown)=>(e as {code?:string}).code===value;
const opts={skip:!CRM_PG_ENABLED,timeout:45000};

test('postgres concurrent retries persist exactly one source, receipt and activity',opts,async()=>{
  const f=await fixture();try{
    const service=createCrmFoundationService(f.repo);
    const receipts=await Promise.all(Array.from({length:4},()=>service.create(admin,input)));
    for(const receipt of receipts)assert.deepEqual(receipt,receipts[0]);
    await assert.rejects(service.create(admin,{...input,operationId:'op-other'}),code('SOURCE_EXISTS'));
    await assert.rejects(service.create(admin,{...input,description:'Changed'}),code('OPERATION_CONFLICT'));
    assert.deepEqual(await f.counts(),{clients:1,requirements:1,activities:1,operations:1});
  }finally{await f.close();}
});
test('postgres concurrent canonical sources share one verified client, not one requirement',opts,async()=>{
  const f=await fixture();try{
    const s=createCrmFoundationService(f.repo);
    const [a,b]=await Promise.all([s.create(admin,input),s.create(admin,{...input,sourceId:'enq-2',operationId:'op-2'})]);
    assert.equal(a.clientId,b.clientId);assert.notEqual(a.requirementId,b.requirementId);
    const [c,d]=await Promise.all([s.create(admin,{...input,sourceId:'enq-3',operationId:'op-3'}),s.create(admin,{...input,sourceId:'enq-4',operationId:'op-4'})]);
    assert.notEqual(c.clientId,d.clientId);
    assert.deepEqual(await f.counts(),{clients:3,requirements:4,activities:4,operations:4});
  }finally{await f.close();}
});
test('postgres distinct concurrent submissions for same source cannot both commit',opts,async()=>{
  const f=await fixture();try{
    const s=createCrmFoundationService(f.repo);
    const outcomes=await Promise.allSettled([s.create(admin,input),s.create(admin,{...input,operationId:'op-2'})]);
    assert.equal(outcomes.filter(x=>x.status==='fulfilled').length,1);
    const rejected=outcomes.find(x=>x.status==='rejected') as PromiseRejectedResult;
    assert.ok(code('SOURCE_EXISTS')(rejected.reason));
    assert.deepEqual(await f.counts(),{clients:1,requirements:1,activities:1,operations:1});
  }finally{await f.close();}
});
test('postgres competing version updates preserve append-only assignment history',opts,async()=>{
  const f=await fixture();try{
    const s=createCrmFoundationService(f.repo),a=await s.create(admin,input);
    const u={operationId:'op-2',requirementId:a.requirementId,expectedVersion:1,description:'Larger office',assignedToId:'staff-2'};
    const outcomes=await Promise.allSettled([s.update(admin,u),s.update(admin,{...u,operationId:'op-3'})]);
    assert.equal(outcomes.filter(x=>x.status==='fulfilled').length,1);
    assert.ok(code('STALE_VERSION')((outcomes.find(x=>x.status==='rejected') as PromiseRejectedResult).reason));
    const read=await s.read(admin,a.requirementId);
    assert.equal(read.requirement.version,2);
    assert.deepEqual(read.activities.map(x=>[x.version,x.previousAssigneeId,x.assignedToId]),[[1,null,'staff-1'],[2,'staff-1','staff-2']]);
    await assert.rejects(f.pool.query('UPDATE '+f.t('activities')+' SET kind=$1 WHERE requirement_id=$2',['Updated',a.requirementId]),/append-only/);
    await assert.rejects(f.pool.query('DELETE FROM '+f.t('operations')+' WHERE actor_id=$1',[admin.id]),/append-only/);
    assert.deepEqual(await f.counts(),{clients:1,requirements:1,activities:2,operations:2});
  }finally{await f.close();}
});
test('postgres transaction failure after writes rolls back client requirement history and receipt',opts,async()=>{
  const f=await fixture();try{
    const failing: CrmFoundationRepository={transaction:<T>(work:(tx:CrmFoundationTransaction)=>Promise<T>)=>f.repo.transaction(async tx=>{
      await work(tx);throw new Error('synthetic before commit failure');
    })};
    const bad=createCrmFoundationService(failing);
    await assert.rejects(bad.create(admin,input),/before commit failure/);
    assert.deepEqual(await f.counts(),{clients:0,requirements:0,activities:0,operations:0});
    const good=createCrmFoundationService(f.repo),a=await good.create(admin,input);
    const before=await good.read(admin,a.requirementId);
    await assert.rejects(bad.update(admin,{operationId:'op-2',requirementId:a.requirementId,expectedVersion:1,description:'Changed',assignedToId:null}),/before commit failure/);
    assert.deepEqual(await good.read(admin,a.requirementId),before);
    assert.deepEqual(await f.counts(),{clients:1,requirements:1,activities:1,operations:1});
  }finally{await f.close();}
});
test('postgres foreign keys reject orphan requirements and inconsistent receipts',opts,async()=>{
  const f=await fixture();try{
    await assert.rejects(f.pool.query('INSERT INTO '+f.t('requirements')+' (id,client_id,source_id,segment,transaction_type,description,version,updated_at) VALUES ($1,$2,$3,$4,$5,$6,1,now())',[randomUUID(),randomUUID(),'enq-1','Commercial','Lease','Office']),pgCode('23503'));
    const s=createCrmFoundationService(f.repo),a=await s.create(admin,input);
    await assert.rejects(f.pool.query('INSERT INTO '+f.t('operations')+' VALUES ($1,$2,$3,$4,$5,$6)',[admin.id,'bad','a'.repeat(64),a.requirementId,a.clientId,99]),pgCode('23503'));
    assert.deepEqual(await f.counts(),{clients:1,requirements:1,activities:1,operations:1});
  }finally{await f.close();}
});
test('postgres current source consent, commercial scope, account and assignee evidence enforced',opts,async()=>{
  const f=await fixture();try{
    const s=createCrmFoundationService(f.repo);
    await assert.rejects(s.create(admin,{...input,sourceId:'residential'}),code('UNVERIFIED_SOURCE'));
    await assert.rejects(s.create(admin,{...input,assignedToId:'external'}),code('INVALID_ASSIGNEE'));
    await f.pool.query('UPDATE '+f.t('source_evidence')+' SET consent_verified=false WHERE source_id=$1',['enq-1']);
    await assert.rejects(s.create(admin,input),code('UNVERIFIED_SOURCE'));
    await f.pool.query('UPDATE '+f.t('verified_accounts')+' SET active=false WHERE account_id=$1',['client-1']);
    await assert.rejects(s.create(admin,{...input,sourceId:'enq-2'}),code('UNVERIFIED_SOURCE'));
    await f.pool.query('UPDATE '+f.t('assignees')+' SET active=false WHERE account_id=$1',['staff-1']);
    await assert.rejects(s.create(admin,{...input,sourceId:'enq-3'}),code('INVALID_ASSIGNEE'));
    await assert.rejects(s.create({...admin,role:UserRole.READ_ONLY},input),code('FORBIDDEN'));
    assert.deepEqual(await f.counts(),{clients:0,requirements:0,activities:0,operations:0});
  }finally{await f.close();}
});
test('postgres source and assignee locks prevent concurrent evidence mutation until transaction finishes',opts,async()=>{
  const f=await fixture();try{
    let ready!:()=>void,release!:()=>void;
    const locked=new Promise<void>(r=>{ready=r;}),gate=new Promise<void>(r=>{release=r;});
    const pending=f.repo.transaction(async tx=>{
      assert.ok(await tx.resolveSource('enq-1'));assert.ok(await tx.isEligibleAssignee('staff-1'));
      ready();await gate;
    });
    void pending.catch(()=>ready());
    await locked;
    try {
      const connection=await f.pool.connect();
      try{
        await connection.query('BEGIN');await connection.query("SET LOCAL lock_timeout='250ms'");
        await assert.rejects(connection.query('UPDATE '+f.t('source_evidence')+' SET consent_verified=false WHERE source_id=$1',['enq-1']),pgCode('55P03'));
        await connection.query('ROLLBACK');await connection.query('BEGIN');await connection.query("SET LOCAL lock_timeout='250ms'");
        await assert.rejects(connection.query('UPDATE '+f.t('assignees')+' SET active=false WHERE account_id=$1',['staff-1']),pgCode('55P03'));
      }finally{await connection.query('ROLLBACK').catch(()=>{});connection.release();}
    }finally{release();await pending;}
  }finally{await f.close();}
});
test('postgres data and original receipt persist across pool and repository recreation',opts,async()=>{
  const f=await fixture();const second=newTestPool();
  try{
    const s=createCrmFoundationService(f.repo),a=await s.create(admin,input);
    await s.update(admin,{operationId:'op-2',requirementId:a.requirementId,expectedVersion:1,description:'Updated office',assignedToId:null});
    const restarted=createCrmFoundationService(createCrmFoundationPostgresRepository(second,f.schema));
    assert.deepEqual(await restarted.create(admin,input),a);
    const read=await restarted.read(admin,a.requirementId);
    assert.equal(read.requirement.version,2);assert.equal(read.requirement.description,'Updated office');assert.equal(read.activities.length,2);
    assert.deepEqual(await f.counts(),{clients:1,requirements:1,activities:2,operations:2});
  }finally{await second.end();await f.close();}
});
