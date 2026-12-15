import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createTlcApiApp, type TlcServerDeps } from '../server/app.js';
import { UserRole, InventoryTab, AvailabilityStatus, ArchiveStatus, VerificationStatus, type PropertyItem } from '../src/types/tlc.js';
import type { OperationalSourceReader } from '../server/superAdminOperationalAssembler.js';
import type { OperationalSessionProvider } from '../src/lib/operationalDashboardClient.js';
import * as apiClient from '../src/lib/apiClient.js';

const item={id:'synthetic-prop',propertyCode:'CP-SYNTHETIC',portfolio:'Commercial',tab:InventoryTab.OFFICE_LEASE,
  projectName:'Synthetic Tower',location:'Kharadi',builtUpAreaSqFt:800,priceOrRent:40000,
  archiveStatus:ArchiveStatus.ACTIVE,verificationStatus:VerificationStatus.VERIFIED,approvalStatus:'Approved',
  availabilityStatus:AvailabilityStatus.LEASED,submittedById:'owner-1',sourceRef:'trusted-source',
  sourceMissingFromMasterSheet:false,images:[],mediaItems:[]} as PropertyItem;
const principal=(role:UserRole,id:string)=>({id,role,status:'Active' as const,division:'Commercial' as const,
  tokenVerified:true as const,email:'fixture@example.invalid',phone:'',name:'Fixture',authProvider:'staff' as const});
async function withApp(run:(request:(token:string,path:string,method?:string,body?:object)=>Promise<{status:number;body:any;cache:string|null}>,read:()=>PropertyItem,counts:{writes:number;audits:number;resolved:number;sheetWrites:number})=>Promise<void>,
  operationalReader?:OperationalSourceReader,options:{existing?:PropertyItem;retainOld?:boolean}={}){
  let stored=structuredClone(options.existing??item);const counts={writes:0,audits:0,resolved:0,sheetWrites:0};
  const deps={config:{isProduction:false,resolvedAllowedOrigins:[]},
    authService:{verifyAccessToken:async(token:string)=>token==='admin'?principal(UserRole.SUPER_ADMIN,'admin-1'):
      token==='owner'?principal(UserRole.OWNER,'owner-1'):
      token==='pending'?{...principal(UserRole.ADMIN,'pending-1'),status:'Pending Approval'}:
      token==='residential'?{...principal(UserRole.ADMIN,'residential-1'),division:'Residential'}:null},
    db:{getPropertyByIdOrCode:async(id:string)=>id===stored.id?structuredClone(stored):null,
      listProperties:async()=>[structuredClone(stored)],
      upsertProperty:async(p:PropertyItem)=>{counts.writes++;if(!options.retainOld)stored=structuredClone(p);return structuredClone(stored);},
      getIncompleteInventoryState:async()=>({incompleteRecords:[{tempId:'temp-1',candidateProperty:structuredClone(stored),sourceRef:'trusted-source'}]}),
      resolveReverificationRequestsForProperty:async()=>{counts.resolved++;},
      recordAuditLog:async()=>{counts.audits++;}},masterSheet:{writeVerificationUpdate:async()=>{counts.sheetWrites++;return {ok:true,written:false};}},operationalReader} as unknown as TlcServerDeps;
  const server=createTlcApiApp(deps).listen(0,'127.0.0.1');
  try{
    await once(server,'listening');const addr=server.address();assert.ok(addr&&typeof addr!=='string');
    await run(async(token,path,method='GET',body)=>{
      const res=await fetch('http://127.0.0.1:'+addr.port+path,{method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
        body:body===undefined?undefined:JSON.stringify(body)});
      return {status:res.status,body:await res.json(),cache:res.headers.get('cache-control')};
    },()=>stored,counts);
  }finally{server.closeAllConnections();await new Promise<void>((resolve,reject)=>server.close(e=>e?reject(e):resolve()));}
}
test('candidate actual PATCH prevents nonadmin public reactivation and protects canonical provenance',async()=>{
  await withApp(async(request,read,counts)=>{
    const r=await request('owner','/api/properties/'+item.id,'PATCH',{availabilityStatus:AvailabilityStatus.AVAILABLE,
      sourceRef:'forged',submittedById:'other',sourceMissingFromMasterSheet:false,unknown:'PRIVATE_RAW'});
    assert.equal(r.status,200);assert.equal(read().approvalStatus,'Pending Review');
    assert.equal(read().verificationStatus,VerificationStatus.PENDING);assert.equal(read().sourceRef,'trusted-source');
    assert.equal(read().submittedById,'owner-1');assert.equal((read() as any).unknown,undefined);
    assert.equal(counts.writes,1);assert.equal((await request('','/api/properties/public')).body.count,0);
  });
});
test('candidate actual POST strips client authority and preserves external Draft workflow',async()=>{
  await withApp(async(request,read)=>{
    const r=await request('owner','/api/properties','POST',{...item,approvalStatus:'Draft',propertyCode:'WA-FORGED',
      sourceRef:'Commercial Lease Inventory!R1',projectId:'forged-project',images:['https://example.invalid/private.jpg'],
      mediaItems:[{id:'fake',url:'https://example.invalid/photo.jpg',category:'Office Floor',approvedForPublic:true,
        approvalStatus:'Approved',scope:'PROJECT',uploadedBy:'forged'}]});
    assert.equal(r.status,201);assert.equal(read().approvalStatus,'Draft');
    assert.notEqual(read().propertyCode,'WA-FORGED');assert.equal(read().sourceRef,undefined);
    assert.equal(read().projectId,undefined);assert.equal(read().images,undefined);
    assert.equal(read().mediaItems?.[0].approvalStatus,'Pending Review');assert.equal(read().mediaItems?.[0].scope,'UNIT');
  });
});
test('actual shared app mount denies anonymous/owner and returns unavailable without a real reader',async()=>{
  await withApp(async(request,_read,counts)=>{
    for(const [token,status] of [['invalid',401],['owner',403],['admin',503]] as const){
      const r=await request(token,'/api/admin/operational-dashboard');assert.equal(r.status,status);assert.match(r.cache??'',/no-store/);
    }
    assert.equal(counts.writes+counts.audits,0);
  });
});
test('injected canonical source reaches mounted dashboard with partial states and no fabricated financial counts',async()=>{
  const reader:OperationalSourceReader={readInventory:async scope=>({state:'complete',source:'inventory',authority:'canonical-repository',
    scope,observedAt:new Date().toISOString(),records:[item]})};
  await withApp(async(request,_read,counts)=>{
    const r=await request('admin','/api/admin/operational-dashboard');assert.equal(r.status,200);
    assert.equal(r.body.report.inventory.metrics.commercialTotal,1);assert.equal(r.body.report.daily.state,'partial');
    assert.equal(r.body.report.daily.receivables.outstandingPaise,null);assert.equal(counts.writes+counts.audits,0);
  },reader);
});
test('candidate actual auth client publishes verified session only and invalidates synchronously on transition',async()=>{
  const provider=(apiClient as unknown as {operationalSessionProvider:OperationalSessionProvider}).operationalSessionProvider;
  assert.ok(provider);const oldFetch=globalThis.fetch;const snapshots:Array<ReturnType<OperationalSessionProvider['getSession']>>=[];
  const unsubscribe=provider.subscribe(()=>snapshots.push(provider.getSession()));
  let loginResolve:((r:Response)=>void)|undefined;
  const json=(body:object)=>new Response(JSON.stringify(body),{status:200,headers:{'Content-Type':'application/json'}});
  globalThis.fetch=async(input)=>{
    if(String(input)==='/api/auth/login')return new Promise(resolve=>{loginResolve=resolve;});
    if(String(input)==='/api/auth/logout')return json({ok:true});
    throw Error('Unexpected fixture request');
  };
  try{
    apiClient.setInMemoryAccessToken('raw-token');assert.equal(provider.getSession(),null);
    const first=apiClient.tlcApi.login('fixture@example.invalid','fixture');
    assert.equal(provider.getSession(),null);
    assert.ok(loginResolve);loginResolve(json({ok:true,data:{accessToken:'verified-token',principal:principal(UserRole.SUPER_ADMIN,'admin-1')}}));
    await first;
    const verified=provider.getSession();assert.equal(verified?.accountId,'admin-1');assert.equal(verified?.tokenVerified,true);
    const second=apiClient.tlcApi.login('other@example.invalid','fixture');
    assert.equal(provider.getSession(),null);
    assert.ok(loginResolve);loginResolve(json({ok:true,data:{accessToken:'manager-token',principal:principal(UserRole.COMMERCIAL_MANAGER,'manager-1')}}));
    await second;
    assert.equal(provider.getSession()?.accountId,'manager-1');assert.ok(provider.getSession()!.generation>verified!.generation);
    const out=apiClient.tlcApi.logout();assert.equal(provider.getSession(),null);await out;
    assert.equal(provider.getSession(),null);assert.ok(snapshots.some(s=>s?.accountId==='admin-1'));
  }finally{unsubscribe();apiClient.setInMemoryAccessToken(null);globalThis.fetch=oldFetch;}
});

const reverify='/api/admin/reverification/'+item.id+'/approve';
const reconfirm='/api/admin/properties/'+item.id+'/reconfirm';
const complete='/api/admin/incomplete-inventory/temp-1/complete';
const available={...item,availabilityStatus:AvailabilityStatus.AVAILABLE,verificationStatus:VerificationStatus.PENDING,approvalStatus:'Pending Review'} as PropertyItem;
test('candidate publication routes require active commercial approval before mutation',async()=>{
  await withApp(async(request,_read,c)=>{
    for(const token of ['pending','residential','owner']){
      for(const [path,method] of [[reverify,'PATCH'],[reconfirm,'POST'],[complete,'POST']]){
        assert.equal((await request(token,path,method,{})).status,403);
      }
    }
    assert.deepEqual(c,{writes:0,audits:0,resolved:0,sheetWrites:0});
  });
});
test('reverification preflight rejects missing source and does not invent Available',async()=>{
  await withApp(async(request,_read,c)=>{
    assert.equal((await request('admin',reverify,'PATCH',{})).status,422);
    assert.deepEqual(c,{writes:0,audits:0,resolved:0,sheetWrites:0});
  });
  await withApp(async(request,_read,c)=>{
    assert.equal((await request('admin',reverify,'PATCH',{availabilityStatus:AvailabilityStatus.AVAILABLE})).status,422);
    assert.deepEqual(c,{writes:0,audits:0,resolved:0,sheetWrites:0});
  },undefined,{existing:{...available,sourceMissingFromMasterSheet:true}});
});
test('reverification false saved success blocks resolution, audit and sheet adapter',async()=>{
  await withApp(async(request,_read,c)=>{
    assert.equal((await request('admin',reverify,'PATCH',{})).status,409);
    assert.deepEqual(c,{writes:1,audits:0,resolved:0,sheetWrites:0});
  },undefined,{existing:available,retainOld:true});
});
test('reverification successful persisted readback uses only synthetic downstream adapter',async()=>{
  await withApp(async(request,read,c)=>{
    assert.equal((await request('admin',reverify,'PATCH',{})).status,200);
    assert.equal(read().approvalStatus,'Approved');assert.equal(read().verificationStatus,VerificationStatus.VERIFIED);
    assert.deepEqual(c,{writes:1,audits:1,resolved:1,sheetWrites:1});
  },undefined,{existing:available});
});
test('source-missing reconfirmation cannot self-certify source restoration; review retains provenance',async()=>{
  await withApp(async(request,read,c)=>{
    assert.equal((await request('admin',reconfirm,'POST',{action:'publish',availabilityStatus:AvailabilityStatus.AVAILABLE})).status,422);
    assert.equal(c.writes,0);
    assert.equal((await request('admin',reconfirm,'POST',{action:'reverification',sourceMissingFromMasterSheet:false})).status,200);
    assert.equal(read().sourceMissingFromMasterSheet,true);assert.equal(read().sourceMissingDetectedAt,'2026-12-01');
    assert.equal(read().sourceRef,'trusted-source');assert.equal(c.writes,1);assert.equal(c.audits,1);
  },undefined,{existing:{...available,sourceMissingFromMasterSheet:true,sourceMissingDetectedAt:'2026-12-01'}});
});
test('reconfirm archive returning unchanged record is rejected without success audit',async()=>{
  await withApp(async(request,_read,c)=>{
    assert.equal((await request('admin',reconfirm,'POST',{action:'archive'})).status,409);
    assert.deepEqual(c,{writes:1,audits:0,resolved:0,sheetWrites:0});
  },undefined,{existing:available,retainOld:true});
});
test('incomplete correction cannot override canonical source missing status to publish',async()=>{
  await withApp(async(request,_read,c)=>{
    const result=await request('admin',complete,'POST',{mode:'verify_and_publish',property:{sourceMissingFromMasterSheet:false,sourceRef:'forged'}});
    assert.equal(result.status,422);assert.equal(c.writes,0);assert.equal(c.audits,0);
  },undefined,{existing:{...available,sourceMissingFromMasterSheet:true}});
});
test('incomplete correction cannot report success when returned publication remains pending',async()=>{
  await withApp(async(request,_read,c)=>{
    assert.equal((await request('admin',complete,'POST',{mode:'verify_and_publish',property:{}})).status,409);
    assert.deepEqual(c,{writes:1,audits:0,resolved:0,sheetWrites:0});
  },undefined,{existing:available,retainOld:true});
});
