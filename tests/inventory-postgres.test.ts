import { test } from 'node:test';
import assert from 'node:assert/strict';
import { InventoryPostgresFixture, syntheticInventoryPool, type FixtureProperty } from './support/inventory-postgres-fixture.js';
import { recordInventoryRetentionAudit, type SourceEvidence } from '../server/inventoryReconciliationContract.js';

const source:SourceEvidence={code:'CL-FIXTURE',sourceRef:'Commercial Lease Inventory!R2',projectId:'CP-FIXTURE',projectName:'Synthetic Tower',location:'Synthetic Locality',unit:'101',tower:'A',tab:'Off Lease',disposition:'eligible',rowDigest:'a'.repeat(64)};
const property:FixtureProperty={id:'fixture-property',code:source.code,sourceRef:source.sourceRef,projectName:source.projectName!,location:source.location!,unit:source.unit!,tower:source.tower,tab:source.tab!,portfolio:'Commercial',approvalStatus:'Pending Review',verificationStatus:'Pending',archiveStatus:'Active',media:[{id:'fixture-media',approved:false}],ownerPhone:'SYNTHETIC_OWNER',brokerPhone:'SYNTHETIC_BROKER',sourceMissingFromMasterSheet:false};
const now=1700000000000;
async function fixture(fn:(f:InventoryPostgresFixture)=>Promise<void>,sources=[source],properties=[property]){
  const pool=syntheticInventoryPool(),f=new InventoryPostgresFixture(pool,()=>now);
  try{await f.setup(sources,properties);await fn(f);}
  finally{try{await f.close();}finally{await pool.end();}}
}
test('PostgreSQL audit persists once under concurrent independent transactions',async()=>fixture(async f=>{
  const before=await f.snapshot(),records=await f.readProperties();
  const results=await Promise.all([recordInventoryRetentionAudit(f,before,()=>now),recordInventoryRetentionAudit(f,before,()=>now)]);
  assert.deepEqual(results.map(r=>r.journal).sort(),['already-present','inserted']);
  assert.equal(await f.journalCount(),1);
  assert.deepEqual(await f.readProperties(),records);
}));
test('PostgreSQL CAS maps exact identity and preserves every protected payload field',async()=>fixture(async f=>{
  const before=await f.snapshot();
  assert.equal(await f.applyFixtureProjectLink(before,property.id,'1','CP-FIXTURE'),'2');
  const rows=await f.readProperties();
  assert.equal(rows.length,1);assert.equal(rows[0].version,'2');
  assert.deepEqual(rows[0].payload,{...property,projectId:'CP-FIXTURE'});
  await assert.rejects(()=>f.applyFixtureProjectLink(before,property.id,'1','CP-FIXTURE'),/Stale/);
}));
test('PostgreSQL concurrent CAS has one winner and cannot replace property IDs',async()=>fixture(async f=>{
  const before=await f.snapshot();
  const result=await Promise.allSettled([f.applyFixtureProjectLink(before,property.id,'1','CP-FIXTURE'),f.applyFixtureProjectLink(before,property.id,'1','CP-FIXTURE')]);
  assert.equal(result.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(result.filter(r=>r.status==='rejected').length,1);
  assert.deepEqual(await f.readProperties(),[{payload:{...property,projectId:'CP-FIXTURE'},version:'2'}]);
}));
test('PostgreSQL injected failure rolls back first CAS and competing transaction succeeds',async()=>fixture(async f=>{
  const before=await f.snapshot();
  let entered!:()=>void,release!:()=>void;
  const started=new Promise<void>(r=>{entered=r}),gate=new Promise<void>(r=>{release=r});
  const first=f.applyFixtureProjectLink(before,property.id,'1','CP-FIXTURE',async()=>{entered();await gate;throw Error('synthetic rollback');});
  // Attach rejection handler immediately; both transactions use independent pool clients.
  const checked=assert.rejects(first,/synthetic rollback/);
  await started;
  const second=f.applyFixtureProjectLink(before,property.id,'1','CP-FIXTURE');
  release();
  await checked;assert.equal(await second,'2');
  assert.deepEqual(await f.readProperties(),[{payload:{...property,projectId:'CP-FIXTURE'},version:'2'}]);
}));
test('PostgreSQL version and target evidence reject invalid mapping without mutation',async()=>fixture(async f=>{
  const before=await f.snapshot(),records=await f.readProperties();
  await assert.rejects(()=>f.applyFixtureProjectLink(before,property.id,'2','CP-FIXTURE'),/version conflict/);
  await assert.rejects(()=>f.applyFixtureProjectLink(before,property.id,'1','CP-WRONG'),/Unsafe mapping/);
  await assert.rejects(()=>f.applyFixtureProjectLink(before,'different-id','1','CP-FIXTURE'),/identity/);
  assert.deepEqual(await f.readProperties(),records);
}));
test('PostgreSQL unit-only conflict protects both original records and journal stays aggregate',async()=>fixture(async f=>{
  const before=await f.snapshot(),records=await f.readProperties();
  await assert.rejects(()=>f.applyFixtureProjectLink(before,property.id,'1','CP-FIXTURE'),/Unsafe mapping/);
  const audit=await recordInventoryRetentionAudit(f,before,()=>now);
  assert.equal(audit.record.conflictCount,2);assert.equal(audit.record.retainedCount,2);
  assert.deepEqual(await f.readProperties(),records);
},[source],[property,{...property,id:'other-fixture',code:'OTHER-FIXTURE',sourceRef:'Commercial Lease Inventory!R3'}]));
test('PostgreSQL audit and project CAS serialize with stale evidence rejection',async()=>fixture(async f=>{
  const before=await f.snapshot();
  let entered!:()=>void,release!:()=>void;
  const started=new Promise<void>(r=>{entered=r}),gate=new Promise<void>(r=>{release=r});
  const mapping=f.applyFixtureProjectLink(before,property.id,'1','CP-FIXTURE',async()=>{entered();await gate;});
  await started;
  const audit=assert.rejects(recordInventoryRetentionAudit(f,before,()=>now),/Evidence changed before audit/);
  release();await mapping;await audit;
  assert.equal(await f.journalCount(),0);
}));
