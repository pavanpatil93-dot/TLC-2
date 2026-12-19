import './dev1-site-visits-postgres.test.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { InventoryPostgresFixture, syntheticInventoryPool, type FixtureProperty, type FixtureSetup, FIXTURE_RECEIPT_TTL_MS } from './support/inventory-postgres-fixture.js';
import { recordInventoryRetentionAudit, type SourceEvidence } from '../server/inventoryReconciliationContract.js';

const source:SourceEvidence={code:'CL-FIXTURE',sourceRef:'Commercial Lease Inventory!R2',projectId:'CP-FIXTURE',projectName:'Synthetic Tower',location:'Synthetic Locality',unit:'101',tower:'A',tab:'Off Lease',disposition:'eligible',rowDigest:'a'.repeat(64)};
const property:FixtureProperty={id:'fixture-property',code:source.code,sourceRef:source.sourceRef,projectName:source.projectName!,location:source.location!,unit:source.unit!,tower:source.tower,tab:source.tab!,portfolio:'Commercial',approvalStatus:'Pending Review',verificationStatus:'Pending',archiveStatus:'Active',media:[{id:'fixture-media',approved:false}],ownerPhone:'SYNTHETIC_OWNER',brokerPhone:'SYNTHETIC_BROKER',sourceMissingFromMasterSheet:false};
const now=1700000000000;
async function fixture(fn:(f:InventoryPostgresFixture)=>Promise<void>,sources=[source],properties=[property],options:FixtureSetup={},clock:()=>number=()=>now){
  const pool=syntheticInventoryPool(),f=new InventoryPostgresFixture(pool,clock);
  try{await f.setup(sources,properties,options);await fn(f);}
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

const actors:NonNullable<FixtureSetup['actors']>=[
  {id:'fixture-admin',token:'synthetic-admin-token',active:true,role:'admin'},
  {id:'fixture-owner',token:'synthetic-owner-token',active:true,role:'submitter'},
  {id:'fixture-other',token:'synthetic-other-token',active:true,role:'submitter'},
  {id:'fixture-readonly',token:'synthetic-readonly-token',active:true,role:'readonly'},
  {id:'fixture-inactive',token:'synthetic-inactive-token',active:false,role:'admin'}
];
const directory:NonNullable<FixtureSetup['directory']>=[{id:'CP-FIXTURE',portfolio:'Commercial',status:'Active',version:'p1'}];
const opts:FixtureSetup={actors,directory};
const admin=actors[0].token,owner=actors[1].token;
const priced:FixtureProperty={...property,submittedById:'fixture-owner',priceOrRent:40000,priceSale:null,rent:40000,askingPriceUnit:'INR'};
test('trusted PostgreSQL mapping integrates canonical directory and actor audit',async()=>fixture(async f=>{
  const before=await f.snapshot();
  assert.equal(await f.applyTrustedFixtureMapping(admin,before,property.id,'1','CP-FIXTURE'),'2');
  assert.deepEqual(await f.readProperties(),[{payload:{...property,projectId:'CP-FIXTURE'},version:'2'}]);
  assert.deepEqual(await f.mutationAudits(),[{actor_id:'fixture-admin',property_id:property.id,old_version:'1',new_version:'2',action:'project-link'}]);
},[source],[property],opts));
test('trusted PostgreSQL mapping rejects absent archived residential or duplicate canonical targets',async()=>{
  for(const projects of [[],[{...directory[0],status:'Archived' as const}],[{...directory[0],portfolio:'Residential' as const}],[directory[0],{...directory[0],id:'cp-fixture'}]]){
    await fixture(async f=>{
      const before=await f.snapshot(),records=await f.readProperties();
      await assert.rejects(()=>f.applyTrustedFixtureMapping(admin,before,property.id,'1','CP-FIXTURE'),/active commercial|Duplicate/);
      assert.deepEqual(await f.readProperties(),records);assert.deepEqual(await f.mutationAudits(),[]);
    },[source],[property],{actors,directory:projects});
  }
});
test('trusted mapping requires active administrator and exact current evidence',async()=>fixture(async f=>{
  const before=await f.snapshot();
  for(const token of [owner,actors[2].token,actors[3].token,actors[4].token,'forged'])
    await assert.rejects(()=>f.applyTrustedFixtureMapping(token,before,priced.id,'1','CP-FIXTURE'),/Forbidden/);
  await f.applyFixturePrice(owner,priced.id,'1',{priceOrRent:45000},'edit');
  await assert.rejects(()=>f.applyTrustedFixtureMapping(admin,before,priced.id,'1','CP-FIXTURE'),/Stale full-population/);
  assert.equal((await f.mutationAudits()).length,1);
},[source],[priced],opts));
test('authenticated submitter edits only own pending commercial draft',async()=>fixture(async f=>{
  for(const token of [actors[2].token,actors[3].token,actors[4].token,'forged'])
    await assert.rejects(()=>f.applyFixturePrice(token,priced.id,'1',{priceOrRent:45000},'edit'),/Forbidden/);
  await assert.rejects(()=>f.applyFixturePrice(owner,priced.id,'1',{priceOrRent:45000},'reverify'),/Forbidden/);
  const result=await f.applyFixturePrice(owner,priced.id,'1',{priceOrRent:45000},'edit');
  assert.equal(result.version,'2');assert.equal(result.amounts.rent,45000);
  assert.deepEqual(await f.readProperties(),[{payload:{...priced,priceOrRent:45000,rent:45000},version:'2'}]);
  assert.equal((await f.mutationAudits())[0].actor_id,'fixture-owner');
},[source],[priced],opts));
test('approved or residential records cannot be changed by external submitter',async()=>{
  for(const patch of [{approvalStatus:'Approved',verificationStatus:'Verified'},{portfolio:'Residential' as const},{archiveStatus:'Archived'}]){
    await fixture(async f=>{
      await assert.rejects(()=>f.applyFixturePrice(owner,priced.id,'1',{priceOrRent:45000},'edit'),/Forbidden/);
      assert.deepEqual(await f.mutationAudits(),[]);
    },[source],[{...priced,...patch}],opts);
  }
});
test('price CAS refuses forged identity, provenance and protected fields without audit',async()=>fixture(async f=>{
  const before=await f.readProperties();
  for(const patch of [{id:'other'},{code:'other'},{propertyCode:'other'},{askingPriceUnit:'INR'},{approvalStatus:'Approved'},{media:[]},{ownerPhone:'forged'},{rent:45000}]){
    await assert.rejects(()=>f.applyFixturePrice(admin,priced.id,'1',patch,'reverify'),/Price rejected/);
  }
  await assert.rejects(()=>f.applyFixturePrice(admin,priced.id,'0',{priceOrRent:45000},'reverify'),/Stale price version/);
  assert.deepEqual(await f.readProperties(),before);assert.deepEqual(await f.mutationAudits(),[]);
},[source],[priced],opts));
test('admin reverification price CAS synchronizes preleased sale amount without touching rent or publication',async()=>{
  const investment:FixtureProperty={...priced,tab:'Pre - Leased',priceOrRent:8000000,priceSale:8000000,rent:50000};
  await fixture(async f=>{
    const r=await f.applyFixturePrice(admin,investment.id,'1',{priceOrRent:9000000},'reverify');
    assert.equal(r.amounts.priceSale,9000000);assert.equal(r.amounts.rent,50000);
    assert.deepEqual(await f.readProperties(),[{payload:{...investment,priceOrRent:9000000,priceSale:9000000},version:'2'}]);
    assert.equal((await f.mutationAudits())[0].action,'price-reverify');
  },[source],[investment],opts);
});
test('concurrent price CAS produces one winner and one audit',async()=>fixture(async f=>{
  const results=await Promise.allSettled([f.applyFixturePrice(owner,priced.id,'1',{priceOrRent:45000},'edit'),f.applyFixturePrice(admin,priced.id,'1',{priceOrRent:50000},'reverify')]);
  const winner=results.find(r=>r.status==='fulfilled');assert.ok(winner&&winner.status==='fulfilled');
  assert.equal(results.filter(r=>r.status==='rejected').length,1);
  assert.equal((await f.mutationAudits()).length,1);
  assert.deepEqual(await f.readProperties(),[{payload:{...priced,...winner.value.amounts},version:'2'}]);
},[source],[priced],opts));
test('price rollback after audit preserves original version, payload and empty audit',async()=>fixture(async f=>{
  const before=await f.readProperties();
  await assert.rejects(()=>f.applyFixturePrice(admin,priced.id,'1',{priceOrRent:45000},'reverify',async()=>{throw Error('fixture rollback');}),/fixture rollback/);
  assert.deepEqual(await f.readProperties(),before);assert.deepEqual(await f.mutationAudits(),[]);
  assert.equal((await f.applyFixturePrice(owner,priced.id,'1',{priceOrRent:46000},'edit')).version,'2');
},[source],[priced],opts));
test('trusted mapping rollback after audit leaves price and identity untouched',async()=>fixture(async f=>{
  const before=await f.snapshot(),records=await f.readProperties();
  await assert.rejects(()=>f.applyTrustedFixtureMapping(admin,before,property.id,'1','CP-FIXTURE',async()=>{throw Error('fixture rollback');}),/fixture rollback/);
  assert.deepEqual(await f.readProperties(),records);assert.deepEqual(await f.mutationAudits(),[]);
},[source],[property],opts));

import { createInventoryHttpFixture } from './support/inventory-http-fixture.js';
import { once } from 'node:events';
test('durable price receipt deduplicates concurrent retries and survives pool reconnect',async()=>fixture(async f=>{
  const results=await Promise.all([f.applyFixturePrice(owner,priced.id,'1',{priceOrRent:45000},'edit',undefined,'price-retry'),f.applyFixturePrice(owner,priced.id,'1',{priceOrRent:45000},'edit',undefined,'price-retry')]);
  assert.deepEqual(results[0],results[1]);assert.equal(results[0].version,'2');
  await f.withReconnectedPool(async other=>{
    assert.deepEqual(await other.applyFixturePrice(owner,priced.id,'1',{priceOrRent:45000},'edit',undefined,'price-retry'),results[0]);
    assert.equal(await other.receiptCount(),1);assert.equal((await other.mutationAudits()).length,1);
    assert.deepEqual(await other.readProperties(),[{payload:{...priced,priceOrRent:45000,rent:45000},version:'2'}]);
  });
},[source],[priced],opts));
test('receipt key conflicts across payload version target and operation are rejected',async()=>fixture(async f=>{
  const preflight=await f.snapshot();
  await f.applyFixturePrice(admin,priced.id,'1',{priceOrRent:45000},'reverify',undefined,'same-key');
  for(const [version,raw,mode] of [['1',{priceOrRent:50000},'reverify'],['2',{priceOrRent:45000},'reverify'],['1',{priceOrRent:45000},'edit']] as const)
    await assert.rejects(()=>f.applyFixturePrice(admin,priced.id,version,raw,mode,undefined,'same-key'),/Conflicting request key/);
  await assert.rejects(()=>f.applyTrustedFixtureMapping(admin,preflight,priced.id,'1','CP-FIXTURE',undefined,'same-key'),/Conflicting request key/);
  assert.equal(await f.receiptCount(),1);assert.equal((await f.mutationAudits()).length,1);
},[source],[priced],opts));
test('receipt namespace is actor-scoped and authorization precedes replay',async()=>fixture(async f=>{
  await f.applyFixturePrice(owner,priced.id,'1',{priceOrRent:45000},'edit',undefined,'actor-key');
  await assert.rejects(()=>f.applyFixturePrice(actors[2].token,priced.id,'1',{priceOrRent:45000},'edit',undefined,'actor-key'),/Forbidden/);
  await assert.rejects(()=>f.applyFixturePrice('forged',priced.id,'1',{priceOrRent:45000},'edit',undefined,'actor-key'),/Forbidden/);
  await f.applyFixturePrice(admin,priced.id,'2',{priceOrRent:50000},'edit',undefined,'actor-key');
  const original=await f.applyFixturePrice(owner,priced.id,'1',{priceOrRent:45000},'edit',undefined,'actor-key');
  assert.equal(original.version,'2');assert.equal(original.amounts.rent,45000);
  assert.equal((await f.readScopedFixture(admin,priced.id)).rent,50000);
  assert.equal(await f.receiptCount(),2);assert.equal((await f.mutationAudits()).length,2);
},[source],[priced],opts));
test('mapping receipt deduplicates concurrent requests across independent pools',async()=>fixture(async f=>{
  const preflight=await f.snapshot();
  await f.withReconnectedPool(async other=>{
    const results=await Promise.all([f.applyTrustedFixtureMapping(admin,preflight,property.id,'1','CP-FIXTURE',undefined,'map-retry'),other.applyTrustedFixtureMapping(admin,preflight,property.id,'1','CP-FIXTURE',undefined,'map-retry')]);
    assert.deepEqual(results,['2','2']);
    assert.equal(await other.receiptCount(),1);assert.equal((await other.mutationAudits()).length,1);
    await assert.rejects(()=>other.applyTrustedFixtureMapping(admin,preflight,property.id,'1','CP-WRONG',undefined,'map-retry'),/Conflicting request key/);
  });
  assert.deepEqual(await f.readProperties(),[{payload:{...property,projectId:'CP-FIXTURE'},version:'2'}]);
},[source],[property],opts));
test('request fingerprint ignores JSON object key ordering but not values',async()=>fixture(async f=>{
  const result=await f.applyFixturePrice(owner,priced.id,'1',{priceOrRent:45000,rent:45000},'edit',undefined,'ordered');
  assert.deepEqual(await f.applyFixturePrice(owner,priced.id,'1',{rent:45000,priceOrRent:45000},'edit',undefined,'ordered'),result);
  await assert.rejects(()=>f.applyFixturePrice(owner,priced.id,'1',{rent:46000,priceOrRent:45000},'edit',undefined,'ordered'),/Conflicting request key/);
  assert.equal(await f.receiptCount(),1);
},[source],[priced],opts));
test('failed mutation rolls back audit and leaves request key reusable',async()=>fixture(async f=>{
  const before=await f.readProperties();
  await assert.rejects(()=>f.applyFixturePrice(admin,priced.id,'1',{priceOrRent:45000},'reverify',async()=>{throw Error('fixture rollback');},'rollback-key'),/fixture rollback/);
  assert.deepEqual(await f.readProperties(),before);assert.equal(await f.receiptCount(),0);assert.equal((await f.mutationAudits()).length,0);
  await f.applyFixturePrice(admin,priced.id,'1',{priceOrRent:46000},'reverify',undefined,'rollback-key');
  assert.equal(await f.receiptCount(),1);assert.equal((await f.mutationAudits()).length,1);
},[source],[priced],opts));
async function httpFixture(f:InventoryPostgresFixture,fn:(url:string)=>Promise<void>){
  const server=createInventoryHttpFixture(f,await f.snapshot()).listen(0,'127.0.0.1');
  try{await once(server,'listening');const address=server.address();assert.ok(address&&typeof address!=='string');await fn('http://127.0.0.1:'+address.port);}
  finally{await new Promise<void>((resolve,reject)=>server.close(err=>err?reject(err):resolve()));}
}
async function request(url:string,method:string,token?:string,body?:unknown,key?:string){
  const headers:Record<string,string>={};
  if(token)headers.Authorization='Bearer '+token;
  if(key)headers['Idempotency-Key']=key;
  if(body!==undefined)headers['Content-Type']='application/json';
  const response=await fetch(url,{method,headers,body:body===undefined?undefined:JSON.stringify(body)});
  return {status:response.status,cache:response.headers.get('cache-control'),body:await response.json()};
}
test('HTTP price authorization and redacted readback use actor scope and no-store',async()=>fixture(async f=>httpFixture(f,async url=>{
  const path=url+'/fixture/properties/'+priced.id;
  assert.equal((await request(path,'GET')).status,401);
  assert.equal((await request(path,'GET',actors[2].token)).status,403);
  const input={expectedVersion:'1',mode:'edit',price:{priceOrRent:45000}};
  assert.equal((await request(path+'/price','PATCH',owner,input)).status,400);
  assert.equal((await request(path+'/price','PATCH',actors[2].token,input,'key')).status,403);
  const saved=await request(path+'/price','PATCH',owner,input,'key');
  assert.equal(saved.status,200);assert.equal(saved.cache,'private, no-store');
  const read=await request(path,'GET',owner);
  assert.equal(read.status,200);assert.equal(read.cache,'private, no-store');assert.equal(read.body.item.rent,45000);
  assert.doesNotMatch(JSON.stringify(read.body),/SYNTHETIC_OWNER|SYNTHETIC_BROKER|ownerPhone|brokerPhone|sourceRef|media/);
  assert.equal(await f.receiptCount(),1);
}),[source],[priced],opts));
test('HTTP concurrent price retries return identical receipts and conflict reuse is sanitized',async()=>fixture(async f=>httpFixture(f,async url=>{
  const path=url+'/fixture/properties/'+priced.id+'/price',input={expectedVersion:'1',mode:'edit',price:{priceOrRent:45000}};
  const [a,b]=await Promise.all([request(path,'PATCH',owner,input,'retry'),request(path,'PATCH',owner,input,'retry')]);
  assert.equal(a.status,200);assert.deepEqual(a,b);
  const conflict=await request(path,'PATCH',owner,{...input,price:{priceOrRent:46000}},'retry');
  assert.equal(conflict.status,409);assert.deepEqual(conflict.body,{ok:false,code:'CONFLICT'});
  const forged=await request(path,'PATCH',owner,{expectedVersion:'2',mode:'edit',price:{priceOrRent:46000,askingPriceUnit:'INR'}},'forged');
  assert.equal(forged.status,422);assert.equal(await f.receiptCount(),1);assert.equal((await f.mutationAudits()).length,1);
}),[source],[priced],opts));
test('HTTP mapping uses server preflight only and replays authorized receipt',async()=>fixture(async f=>httpFixture(f,async url=>{
  const path=url+'/fixture/properties/'+property.id,body={expectedVersion:'1',projectId:'CP-FIXTURE'};
  assert.equal((await request(path+'/mapping','POST',owner,body,'map')).status,403);
  assert.equal((await request(path+'/mapping','POST',admin,{...body,evidence:{}},'map')).status,400);
  const a=await request(path+'/mapping','POST',admin,body,'map'),b=await request(path+'/mapping','POST',admin,body,'map');
  assert.equal(a.status,200);assert.deepEqual(a,b);
  assert.equal((await request(path,'GET',admin)).body.item.projectId,'CP-FIXTURE');
  assert.equal(await f.receiptCount(),1);assert.equal((await f.mutationAudits()).length,1);
}),[source],[property],opts));

test('mapping failure after audit and receipt insertion rolls back all three writes',async()=>fixture(async f=>{
  const before=await f.snapshot(),records=await f.readProperties();
  await assert.rejects(()=>f.applyTrustedFixtureMapping(admin,before,property.id,'1','CP-FIXTURE',async()=>{throw Error('fixture rollback');},'map-rollback'),/fixture rollback/);
  assert.deepEqual(await f.readProperties(),records);assert.equal(await f.receiptCount(),0);assert.equal((await f.mutationAudits()).length,0);
  assert.equal(await f.applyTrustedFixtureMapping(admin,before,property.id,'1','CP-FIXTURE',undefined,'map-rollback'),'2');
  assert.equal(await f.receiptCount(),1);assert.equal((await f.mutationAudits()).length,1);
},[source],[property],opts));

import type { TrustedInventoryReader } from '../server/inventoryTrustedEvidence.js';
test('receipt lifecycle expires exact replays and retains compacted uniqueness tombstone',async()=>{
  let time=now;
  await fixture(async f=>{
    const first=await f.applyFixturePrice(owner,priced.id,'1',{priceOrRent:45000},'edit',undefined,'bounded');
    time=now+FIXTURE_RECEIPT_TTL_MS-1;
    assert.deepEqual(await f.applyFixturePrice(owner,priced.id,'1',{priceOrRent:45000},'edit',undefined,'bounded'),first);
    time++;
    await assert.rejects(()=>f.applyFixturePrice(owner,priced.id,'1',{priceOrRent:45000},'edit',undefined,'bounded'),/Expired receipt/);
    assert.equal(await f.compactExpiredReceipts(),1);assert.equal(await f.compactExpiredReceipts(),0);
    await assert.rejects(()=>f.applyFixturePrice(owner,priced.id,'2',{priceOrRent:46000},'edit',undefined,'bounded'),/Conflicting request key/);
    await f.withReconnectedPool(async other=>{
      await assert.rejects(()=>other.applyFixturePrice(owner,priced.id,'1',{priceOrRent:45000},'edit',undefined,'bounded'),/Expired receipt/);
      assert.equal(await other.receiptCount(),1);
    });
    assert.equal((await f.mutationAudits()).length,1);
    assert.equal((await f.readScopedFixture(owner,priced.id)).version,'2');
    time=now; // Compaction cannot be undone by a clock rollback.
    await assert.rejects(()=>f.applyFixturePrice(owner,priced.id,'1',{priceOrRent:45000},'edit',undefined,'bounded'),/Expired receipt/);
  },[source],[priced],opts,()=>time);
});
test('revoked actor and downgraded administrator cannot replay committed receipts',async()=>fixture(async f=>{
  await f.applyFixturePrice(owner,priced.id,'1',{priceOrRent:45000},'edit',undefined,'owner-revoke');
  await f.applyFixturePrice(admin,priced.id,'2',{priceOrRent:46000},'reverify',undefined,'admin-revoke');
  await f.setFixtureActorState('fixture-owner',false,'submitter');
  await f.setFixtureActorState('fixture-admin',true,'readonly');
  await assert.rejects(()=>f.applyFixturePrice(owner,priced.id,'1',{priceOrRent:45000},'edit',undefined,'owner-revoke'),/Forbidden/);
  await assert.rejects(()=>f.applyFixturePrice(admin,priced.id,'2',{priceOrRent:46000},'reverify',undefined,'admin-revoke'),/Forbidden/);
  await assert.rejects(()=>f.readScopedFixture(owner,priced.id,'3'),/Forbidden/);
  assert.equal(await f.receiptCount(),2);assert.equal((await f.mutationAudits()).length,2);
},[source],[priced],opts));
test('mapping replay requires current administrator authority',async()=>fixture(async f=>{
  const preflight=await f.snapshot();
  await f.applyTrustedFixtureMapping(admin,preflight,property.id,'1','CP-FIXTURE',undefined,'revoke-map');
  await f.setFixtureActorState('fixture-admin',false,'admin');
  await assert.rejects(()=>f.applyTrustedFixtureMapping(admin,preflight,property.id,'1','CP-FIXTURE',undefined,'revoke-map'),/Forbidden/);
  assert.equal(await f.receiptCount(),1);assert.equal((await f.mutationAudits()).length,1);
},[source],[property],opts));
test('HTTP historical receipt is not a current version-bound readback',async()=>fixture(async f=>httpFixture(f,async url=>{
  const path=url+'/fixture/properties/'+priced.id,input={expectedVersion:'1',mode:'edit',price:{priceOrRent:45000}};
  const first=await request(path+'/price','PATCH',owner,input,'historical');
  assert.equal(first.status,200);assert.equal((await request(path+'?expectedVersion=2','GET',owner)).status,200);
  await f.applyFixturePrice(admin,priced.id,'2',{priceOrRent:50000},'reverify');
  assert.deepEqual(await request(path+'/price','PATCH',owner,input,'historical'),first);
  const stale=await request(path+'?expectedVersion=2','GET',owner);
  assert.equal(stale.status,409);assert.deepEqual(stale.body,{ok:false,code:'CONFLICT'});
  const latest=await request(path+'?expectedVersion=3','GET',owner);
  assert.equal(latest.status,200);assert.equal(latest.body.item.rent,50000);
  assert.equal((await request(path+'?expectedVersion=bad','GET',owner)).status,400);
}),[source],[priced],opts));
test('HTTP expired receipts return sanitized 410 and cannot recreate writes',async()=>{
  let time=now;
  await fixture(async f=>httpFixture(f,async url=>{
    const path=url+'/fixture/properties/'+priced.id+'/price',input={expectedVersion:'1',mode:'edit',price:{priceOrRent:45000}};
    assert.equal((await request(path,'PATCH',owner,input,'expired-http')).status,200);
    time+=FIXTURE_RECEIPT_TTL_MS;
    const stale=await request(path,'PATCH',owner,input,'expired-http');
    assert.equal(stale.status,410);assert.equal(stale.cache,'private, no-store');
    assert.deepEqual(stale.body,{ok:false,code:'RECEIPT_EXPIRED'});
    assert.equal((await f.mutationAudits()).length,1);
  }),[source],[priced],opts,()=>time);
});
function externalReader(revision:()=>string,projects:()=>NonNullable<FixtureSetup['directory']>=()=>directory):TrustedInventoryReader{
  return {async readSourceRevision(){return revision();},
    async readCanonicalDirectory(){const rev=revision(),rows=projects();return {sheetId:'1GPHd1AB89yxf6CqvmGKvR68kVUxZ26Eh5xSWD4HE5-0',revisionBefore:rev,revisionAfter:rev,capturedAt:now,complete:true,expectedCount:rows.length,projects:structuredClone(rows)};}};
}
test('independent external source revision drift after audit rolls back mapping and receipt',async()=>fixture(async f=>{
  let revision='rev1';const reader=externalReader(()=>revision);
  const preflight=await f.snapshot(),records=await f.readProperties();
  await assert.rejects(()=>f.applyTrustedFixtureMapping(admin,preflight,property.id,'1','CP-FIXTURE',async()=>{revision='rev2';},'external-drift',reader),/revision changed/);
  assert.deepEqual(await f.readProperties(),records);assert.equal(await f.receiptCount(),0);assert.equal((await f.mutationAudits()).length,0);
  revision='rev1';
  assert.equal(await f.applyTrustedFixtureMapping(admin,preflight,property.id,'1','CP-FIXTURE',undefined,'external-drift',reader),'2');
},[source],[property],opts));
test('independent external directory disagreement or read failure blocks mapping',async()=>fixture(async f=>{
  const preflight=await f.snapshot(),records=await f.readProperties();
  const disagreement=externalReader(()=> 'rev1',()=>[{...directory[0],version:'external-v2'}]);
  await assert.rejects(()=>f.applyTrustedFixtureMapping(admin,preflight,property.id,'1','CP-FIXTURE',undefined,'disagree',disagreement),/External directory evidence mismatch/);
  const unavailable:TrustedInventoryReader={...externalReader(()=> 'rev1'),async readSourceRevision(){throw Error('external unavailable');}};
  await assert.rejects(()=>f.applyTrustedFixtureMapping(admin,preflight,property.id,'1','CP-FIXTURE',undefined,'unavailable',unavailable),/external unavailable/);
  assert.deepEqual(await f.readProperties(),records);assert.equal(await f.receiptCount(),0);assert.equal((await f.mutationAudits()).length,0);
},[source],[property],opts));

import { createPostgresRepository } from '../server/db.js';
import type { ServerRuntimeConfig } from '../server/config.js';
import { randomUUID } from 'node:crypto';
import { AvailabilityStatus, VerificationStatus, InventoryTab, type PropertyItem } from '../src/types/tlc.js';
test('actual TLC PostgreSQL repository CAS preserves identity and rejects concurrent stale writes',async()=>{
  // The fixed, explicitly enabled CI database is the sole connection target.
  // The real repository is scoped to a new synthetic search_path.
  const pool=syntheticInventoryPool();
  const schema='runtime_cas_'+randomUUID().replace(/-/g,'');
  const url=new URL('postgresql://tlc_fixture:fixture-only-password@localhost:55433/tlc_inventory_fixture');
  url.searchParams.set('options','-c search_path='+schema);
  const repo=createPostgresRepository({databaseUrl:url.toString(),isVercel:false} as ServerRuntimeConfig);
  try{
    await pool.query('CREATE SCHEMA '+schema);
    await pool.query('CREATE TABLE '+schema+'.tlc_properties (id text PRIMARY KEY, property_code text NOT NULL, verification_status text NOT NULL, availability_status text NOT NULL, payload jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT NOW())');
    const initial={...priced,id:'runtime-synthetic',propertyCode:'RUNTIME-SYNTHETIC',tab:InventoryTab.OFFICE_LEASE,transactionType:'Lease',availabilityStatus:AvailabilityStatus.AVAILABLE,verificationStatus:VerificationStatus.PENDING} as unknown as PropertyItem;
    await pool.query('INSERT INTO '+schema+'.tlc_properties(id,property_code,verification_status,availability_status,payload) VALUES ($1,$2,$3,$4,$5)',[initial.id,initial.propertyCode,initial.verificationStatus,initial.availabilityStatus,JSON.stringify(initial)]);
    const read=await repo.getPropertyByIdOrCode(initial.id);assert.ok(read);
    await assert.rejects(()=>repo.compareAndSetProperty(read,{...read,propertyCode:'REPLACEMENT'}),/Immutable property identity/);
    await assert.rejects(()=>repo.compareAndSetProperty(read,{...read,id:'other-id'}),/Immutable property identity/);
    const a={...read,priceOrRent:45000,rent:45000,verificationStatus:VerificationStatus.VERIFIED};
    const b={...read,priceOrRent:50000,rent:50000,verificationStatus:VerificationStatus.VERIFIED};
    const outcomes=await Promise.all([repo.compareAndSetProperty(read,a),repo.compareAndSetProperty(read,b)]);
    assert.equal(outcomes.filter(Boolean).length,1);assert.equal(outcomes.filter(x=>x===null).length,1);
    const winner=outcomes.find(x=>x!==null);assert.ok(winner);
    const persisted=await repo.getPropertyByIdOrCode(initial.id);
    assert.deepEqual(persisted,winner);
    assert.deepEqual(persisted,{...read,priceOrRent:winner.priceOrRent,rent:winner.rent,verificationStatus:VerificationStatus.VERIFIED});
    const rows=await pool.query('SELECT id,property_code,verification_status,availability_status FROM '+schema+'.tlc_properties');
    assert.deepEqual(rows.rows,[{id:initial.id,property_code:initial.propertyCode,verification_status:'Verified',availability_status:'Available'}]);
  }finally{try{await repo.close();await pool.query('DROP SCHEMA IF EXISTS '+schema+' CASCADE');}finally{await pool.end();}}
});

test('actual property CAS, reverification resolution and required audit commit or roll back together',async()=>{
  const pool=syntheticInventoryPool(),schema='runtime_audit_'+randomUUID().replace(/-/g,'');
  const url=new URL('postgresql://tlc_fixture:fixture-only-password@localhost:55433/tlc_inventory_fixture');
  url.searchParams.set('options','-c search_path='+schema);
  const repo=createPostgresRepository({databaseUrl:url.toString(),isVercel:false} as ServerRuntimeConfig);
  try{
    await pool.query('CREATE SCHEMA '+schema);
    await pool.query('CREATE TABLE '+schema+'.tlc_properties (id text PRIMARY KEY, property_code text NOT NULL, verification_status text NOT NULL, availability_status text NOT NULL, payload jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT NOW())');
    await pool.query('CREATE TABLE '+schema+'.tlc_reverification_requests (id text PRIMARY KEY,property_id text NOT NULL,status text NOT NULL,payload jsonb NOT NULL)');
    await pool.query('CREATE TABLE '+schema+".tlc_audit_logs (actor_id text,actor_email text,actor_role text,action text CHECK(action<>'FAIL'),resource_type text,resource_id text,metadata jsonb,created_at timestamptz)");
    const initial={...priced,id:'runtime-atomic',propertyCode:'RUNTIME-ATOMIC',tab:InventoryTab.OFFICE_LEASE,transactionType:'Lease',availabilityStatus:AvailabilityStatus.AVAILABLE,verificationStatus:VerificationStatus.PENDING} as unknown as PropertyItem;
    await pool.query('INSERT INTO '+schema+'.tlc_properties(id,property_code,verification_status,availability_status,payload) VALUES ($1,$2,$3,$4,$5)',[initial.id,initial.propertyCode,initial.verificationStatus,initial.availabilityStatus,JSON.stringify(initial)]);
    await pool.query('INSERT INTO '+schema+'.tlc_reverification_requests VALUES ($1,$2,$3,$4)',['req-a',initial.id,'Requested',JSON.stringify({id:'req-a',status:'Requested',propertyId:initial.id})]);
    const read=await repo.getPropertyByIdOrCode(initial.id);assert.ok(read);
    const updated={...read,verificationStatus:VerificationStatus.VERIFIED,approvalStatus:'Approved' as const,priceOrRent:45000,rent:45000};
    const audit={actorId:'fixture-admin',actorEmail:'fixture@example.invalid',actorRole:'Admin',action:'APPROVE',resourceType:'property',resourceId:initial.id};
    await assert.rejects(()=>repo.commitPropertyChange(read,updated,{...audit,action:'FAIL'},'Fixture Admin'));
    assert.deepEqual(await repo.getPropertyByIdOrCode(initial.id),read);
    assert.equal((await pool.query('SELECT status FROM '+schema+'.tlc_reverification_requests')).rows[0].status,'Requested');
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM '+schema+'.tlc_audit_logs')).rows[0].n,0);
    const result=await Promise.all([repo.commitPropertyChange(read,updated,audit,'Fixture Admin'),repo.commitPropertyChange(read,updated,audit,'Fixture Admin')]);
    assert.equal(result.filter(Boolean).length,1);assert.equal(result.filter(x=>x===null).length,1);
    assert.deepEqual(await repo.getPropertyByIdOrCode(initial.id),updated);
    assert.equal((await pool.query('SELECT status FROM '+schema+'.tlc_reverification_requests')).rows[0].status,'Completed');
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM '+schema+'.tlc_audit_logs')).rows[0].n,1);
  }finally{try{await repo.close();await pool.query('DROP SCHEMA IF EXISTS '+schema+' CASCADE');}finally{await pool.end();}}
});

test('actual insert-only creation rejects normalized duplicates and rolls back missing audit',async()=>{
  const pool=syntheticInventoryPool(),schema='runtime_insert_'+randomUUID().replace(/-/g,'');
  const url=new URL('postgresql://tlc_fixture:fixture-only-password@localhost:55433/tlc_inventory_fixture');
  url.searchParams.set('options','-c search_path='+schema);
  const repo=createPostgresRepository({databaseUrl:url.toString(),isVercel:false} as ServerRuntimeConfig);
  try{
    await pool.query('CREATE SCHEMA '+schema);
    await pool.query('CREATE TABLE '+schema+'.tlc_properties (id text PRIMARY KEY,property_code text NOT NULL,verification_status text NOT NULL,availability_status text NOT NULL,payload jsonb NOT NULL,updated_at timestamptz NOT NULL DEFAULT NOW())');
    await pool.query('CREATE TABLE '+schema+".tlc_audit_logs (actor_id text,actor_email text,actor_role text,action text CHECK(action<>'FAIL'),resource_type text,resource_id text,metadata jsonb,created_at timestamptz)");
    const a={...priced,id:'insert-a',propertyCode:'INSERT-A',tab:InventoryTab.OFFICE_LEASE,transactionType:'Lease',availabilityStatus:AvailabilityStatus.AVAILABLE,verificationStatus:VerificationStatus.PENDING} as unknown as PropertyItem;
    const b={...a,id:'insert-b',propertyCode:' insert-a '};
    const audit=(id:string,action='CREATE')=>({actorId:'fixture-admin',actorEmail:'fixture@example.invalid',actorRole:'Admin',action,resourceType:'property',resourceId:id});
    await assert.rejects(()=>repo.createPropertyWithAudit(a,audit(a.id,'FAIL')));
    assert.equal(await repo.getPropertyByIdOrCode(a.id),null);
    const result=await Promise.all([repo.createPropertyWithAudit(a,audit(a.id)),repo.createPropertyWithAudit(b,audit(b.id))]);
    assert.equal(result.filter(Boolean).length,1);assert.equal(result.filter(x=>x===null).length,1);
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM '+schema+'.tlc_properties')).rows[0].n,1);
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM '+schema+'.tlc_audit_logs')).rows[0].n,1);
  }finally{try{await repo.close();await pool.query('DROP SCHEMA IF EXISTS '+schema+' CASCADE');}finally{await pool.end();}}
});

import { createAuthSessionLookup } from '../server/authSessionRepository.js';
test('disposable PostgreSQL session lookup is account-bound, revocation-aware and fails closed without schema access',async()=>{
  // Existing fixture helper requires the explicit synthetic CI switch and
  // hardcodes loopback/fixture-only credentials; never uses application URLs.
  const pool=syntheticInventoryPool();
  const c=await pool.connect();
  const account='10000000-0000-4000-8000-000000000001';
  const foreignAccount='10000000-0000-4000-8000-000000000002';
  const session='20000000-0000-4000-8000-000000000001';
  const missing='20000000-0000-4000-8000-000000000002';
  try {
    await c.query('BEGIN');
    // No IF NOT EXISTS or destructive cleanup: unexpected preexisting auth
    // schema aborts this fixture instead of touching existing auth objects.
    await c.query('CREATE SCHEMA auth');
    await c.query('CREATE TABLE auth.sessions (id uuid PRIMARY KEY, user_id uuid NOT NULL)');
    await c.query('INSERT INTO auth.sessions (id,user_id) VALUES ($1,$2)',[session,account]);
    const lookup=createAuthSessionLookup(async(sql,params)=>(await c.query<{live:boolean}>(sql,params)).rows);
    assert.equal(await lookup(session,account),true);
    assert.equal(await lookup(session,foreignAccount),false);
    assert.equal(await lookup(missing,account),false);
    await c.query('SAVEPOINT before_revoke');
    await c.query('DELETE FROM auth.sessions WHERE id=$1',[session]);
    assert.equal(await lookup(session,account),false);
    await c.query('ROLLBACK TO SAVEPOINT before_revoke');
    assert.equal(await lookup(session,account),true);
    await c.query('ROLLBACK');
    assert.equal(await lookup(session,account),false);
  } finally {
    try{await c.query('ROLLBACK');}finally{c.release();await pool.end();}
  }
});

test('DEV03 forced second property insertion rolls back both properties and both audit records',async()=>{
  const pool=syntheticInventoryPool(),schema='dev03_pair_'+randomUUID().replace(/-/g,'');
  const url=new URL('postgresql://tlc_fixture:fixture-only-password@localhost:55433/tlc_inventory_fixture');
  url.searchParams.set('options','-c search_path='+schema);
  const repo=createPostgresRepository({databaseUrl:url.toString(),isVercel:false} as ServerRuntimeConfig);
  try{
    await pool.query('CREATE SCHEMA '+schema);
    await pool.query('CREATE TABLE '+schema+'.tlc_properties (id text PRIMARY KEY,property_code text NOT NULL CHECK(property_code <> \'FAIL-SECOND\'),verification_status text NOT NULL,availability_status text NOT NULL,payload jsonb NOT NULL,updated_at timestamptz NOT NULL DEFAULT NOW())');
    await pool.query('CREATE TABLE '+schema+'.tlc_audit_logs (actor_id text,actor_email text,actor_role text,action text,resource_type text,resource_id text,metadata jsonb,created_at timestamptz)');
    const first={...priced,id:'dev03-first',propertyCode:'DEV03-FIRST',verificationStatus:VerificationStatus.PENDING,availabilityStatus:AvailabilityStatus.NOT_CONFIRMED} as PropertyItem;
    const second={...first,id:'dev03-second',propertyCode:'FAIL-SECOND'} as PropertyItem;
    const audit={actorId:'fixture-owner',actorEmail:'fixture@example.invalid',actorRole:'Owner',
      action:'SUBMIT_PROPERTY',resourceType:'property',resourceId:first.id};
    await assert.rejects(()=>repo.createPropertyWithAudit(first,audit,second),/check constraint/);
    for(const table of ['tlc_properties','tlc_audit_logs'])
      assert.equal((await pool.query('SELECT count(*)::int AS n FROM '+schema+'.'+table)).rows[0].n,0);
    assert.equal(await repo.getPropertyByIdOrCode(first.id),null);
    const retry={...second,propertyCode:'DEV03-SECOND'};
    assert.deepEqual(await repo.createPropertyWithAudit(first,audit,retry),first);
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM '+schema+'.tlc_properties')).rows[0].n,2);
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM '+schema+'.tlc_audit_logs')).rows[0].n,2);
  }finally{try{await repo.close();await pool.query('DROP SCHEMA IF EXISTS '+schema+' CASCADE');}finally{await pool.end();}}
});
