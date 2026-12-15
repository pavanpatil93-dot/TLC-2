import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createTlcApiApp, type TlcServerDeps } from '../server/app.js';
import { UserRole, InventoryTab, AvailabilityStatus, ArchiveStatus, VerificationStatus, type AccountStatus, type PropertyItem } from '../src/types/tlc.js';

const fixture = {
  id:'synthetic-admin-property', propertyCode:'CP-SYNTHETIC-ADMIN', portfolio:'Commercial',
  tab:InventoryTab.OFFICE_LEASE, projectName:'Synthetic Tower', location:'Kharadi',
  builtUpAreaSqFt:800, priceOrRent:40000, verificationStatus:VerificationStatus.PENDING,
  approvalStatus:'Pending Review', availabilityStatus:AvailabilityStatus.AVAILABLE,
  archiveStatus:ArchiveStatus.ACTIVE, submittedById:'synthetic-owner',
  ownerName:'PRIVATE_OWNER', ownerPhone:'PRIVATE_OWNER_PHONE', brokerName:'PRIVATE_BROKER',
  brokerPhone:'PRIVATE_BROKER_PHONE', unitNumber:'PRIVATE_UNIT', remarks:'PRIVATE_REMARKS',
  images:[], mediaItems:[],
} as unknown as PropertyItem;
const approval = { verificationStatus:VerificationStatus.VERIFIED, approvalStatus:'Approved' } as const;
const live = {...fixture,...approval};
type Options = { role?:UserRole; status?:AccountStatus; id?:string; existing?:PropertyItem; retainOld?:boolean };
async function withApi(options:Options, run:(request:(path:string, method?:string, body?:object, publish?:boolean, anonymous?:boolean)=>Promise<{status:number; body:any; cache:string|null}>, counters:{reads:number;saves:number;audits:number;searches:number})=>Promise<void>) {
  let stored = structuredClone(options.existing ?? fixture);
  const counters={reads:0,saves:0,audits:0,searches:0};
  const deps = {
    config:{isProduction:false,resolvedAllowedOrigins:[]},
    authService:{verifyAccessToken:async(token:string)=>token==='synthetic' && options.role ? {
      id:options.id ?? 'synthetic-admin', email:'actor@example.invalid', name:'Synthetic actor',
      role:options.role, status:options.status ?? 'Active'
    }:null},
    db:{
      getPropertyByIdOrCode:async(id:string)=>{counters.reads++;return id===stored.id?structuredClone(stored):null;},
      upsertProperty:async(item:PropertyItem)=>{counters.saves++;if(!options.retainOld) stored=structuredClone(item);return structuredClone(stored);},
      listProperties:async()=>[structuredClone(stored)],
      recordAuditLog:async()=>{counters.audits++;},
      searchPrivatePropertyIds:async()=>{counters.searches++;return [stored.id];}
    },
    masterSheet:{}
  } as unknown as TlcServerDeps;
  const server=createTlcApiApp(deps).listen(0,'127.0.0.1');
  try {
    await once(server,'listening');
    const addr=server.address();assert.ok(addr && typeof addr!=='string');
    await run(async(path,method='GET',body,publish=false,anonymous=false)=>{
      const headers:Record<string,string>={'Content-Type':'application/json'};
      if(!anonymous) headers.Authorization='Bearer synthetic';
      if(publish) headers['X-TLC-Publish']='1';
      const res=await fetch('http://127.0.0.1:'+addr.port+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body)});
      return {status:res.status,body:await res.json(),cache:res.headers.get('cache-control')};
    },counters);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve,reject)=>server.close(err=>err?reject(err):resolve()));
  }
}
const propertyPath='/api/properties/'+fixture.id;
for(const [name,options,expected] of [
  ['anonymous',{},401],
  ['read only',{role:UserRole.READ_ONLY},403],
  ['pending admin',{role:UserRole.ADMIN,status:'Pending Approval'},403],
  ['suspended super admin',{role:UserRole.SUPER_ADMIN,status:'Suspended'},403],
  ['client',{role:UserRole.CLIENT},403],
] as [string,Options,number][]) {
  test(name+' cannot create or patch inventory before any data access',async()=>{
    await withApi(options,async(request,c)=>{
      assert.equal((await request('/api/properties','POST',fixture)).status,expected);
      assert.equal((await request(propertyPath,'PATCH',approval,true)).status,expected);
      assert.deepEqual(c,{reads:0,saves:0,audits:0,searches:0});
    });
  });
}
test('owner cannot modify someone else’s property',async()=>{
  await withApi({role:UserRole.OWNER,id:'different-owner'},async(request,c)=>{
    assert.equal((await request(propertyPath,'PATCH',approval,true)).status,403);
    assert.equal(c.saves+c.audits,0);
  });
});
test('owner submission cannot self-approve even with forged approval fields',async()=>{
  await withApi({role:UserRole.OWNER,id:'synthetic-owner'},async(request,c)=>{
    const r=await request('/api/properties','POST',{...fixture,...approval});
    assert.equal(r.status,201);
    assert.equal(r.body.item.verificationStatus,VerificationStatus.PENDING);
    assert.equal(r.body.item.approvalStatus,'Pending Review');
    assert.equal((await request('/api/properties/public','GET',undefined,false,true)).body.count,0);
    assert.doesNotMatch(JSON.stringify(r.body),/PRIVATE_/);
    assert.equal(c.saves,1);
  });
});
test('publish reads persisted mock data through public endpoint and redacts private contacts; unpublish removes it',async()=>{
  await withApi({role:UserRole.SUPER_ADMIN},async(request,c)=>{
    const published=await request(propertyPath,'PATCH',approval,true);
    assert.equal(published.status,200);
    const publicList=await request('/api/properties/public','GET',undefined,false,true);
    assert.equal(publicList.body.count,1);
    assert.equal(publicList.body.items[0].id,fixture.id);
    assert.doesNotMatch(JSON.stringify(publicList.body),/PRIVATE_/);
    const unpublished=await request(propertyPath,'PATCH',{approvalStatus:'Pending Review'});
    assert.equal(unpublished.status,200);
    assert.equal((await request('/api/properties/public','GET',undefined,false,true)).body.count,0);
    assert.equal(c.saves,2);assert.equal(c.audits,2);
  });
});
test('publish rejects repository result that remains unpublished',async()=>{
  await withApi({role:UserRole.SUPER_ADMIN,retainOld:true},async(request,c)=>{
    const r=await request(propertyPath,'PATCH',approval,true);
    assert.equal(r.status,409);assert.equal(r.body.ok,false);
    assert.equal(c.saves,1);assert.equal(c.audits,0);
    assert.equal((await request('/api/properties/public','GET',undefined,false,true)).body.count,0);
  });
});
test('source-missing property cannot be explicitly published',async()=>{
  await withApi({role:UserRole.SUPER_ADMIN,existing:{...fixture,sourceMissingFromMasterSheet:true}},async(request,c)=>{
    assert.equal((await request(propertyPath,'PATCH',approval,true)).status,422);
    assert.equal(c.saves+c.audits,0);
  });
});
test('private card and search routes reject regular admin; authorized super admin can use them without caching',async()=>{
  await withApi({role:UserRole.ADMIN},async(request,c)=>{
    assert.equal((await request('/api/admin/cards/'+fixture.id)).status,403);
    assert.equal((await request('/api/admin/property-search','POST',{query:'PRIVATE_OWNER'})).status,403);
    assert.equal(c.reads+c.searches+c.audits,0);
  });
  await withApi({role:UserRole.SUPER_ADMIN},async(request,c)=>{
    const card=await request('/api/admin/cards/'+fixture.id);
    assert.equal(card.status,200);assert.equal(card.body.vault.ownerPhone,fixture.ownerPhone);
    assert.equal(card.body.vault.brokerPhone,fixture.brokerPhone);
    assert.equal(card.body.vault.unitNumber,fixture.unitNumber);
    assert.match(card.cache??'',/no-store/);
    const search=await request('/api/admin/property-search','POST',{query:'PRIVATE_OWNER'});
    assert.equal(search.status,200);assert.deepEqual(search.body.ids,[fixture.id]);
    assert.match(search.cache??'',/no-store/);assert.equal(c.audits,1);
  });
});
test('unpublish must not report success when repository returns a still-live listing', {todo:'DEV1 shared server/app.ts: confirm returned unpublish state before success'}, async()=>{
  await withApi({role:UserRole.SUPER_ADMIN,existing:live,retainOld:true},async(request)=>{
    const r=await request(propertyPath,'PATCH',{approvalStatus:'Pending Review'});
    assert.ok(r.status>=400,'Unpublish returned success for a still-live record');
  });
});
