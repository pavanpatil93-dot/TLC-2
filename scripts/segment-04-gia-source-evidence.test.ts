import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGiaMasterSheetEvidenceProvider, GIA_READ_SCOPE, GIA_REVISION_SCOPE } from '../server/giaMasterSheetEvidence.js';
import { GIA_SOURCE_SHEET, createGiaPublicReadRepository, strictGiaEligible } from '../server/giaStrictEligibility.js';
const now0=Date.parse('2026-12-15T18:00:00Z'),rev='2026-12-15T17:00:00Z',rev2='2026-12-15T17:30:00Z';
const lease='Commercial Lease Inventory',resale='Commercial Resale Inventory',projects='Commercial Projects';
const header=['Unit ID','Project ID','Verification Status','Publication Approval','Inventory Status'];
const values:any={ [lease]:[header,['WA-1','CP-0197','Confirmed / Verified','Approved for Publication','Available'],[],['OTHER','CP-1000','Availability to Confirm','','Available']], [resale]:[header,['SALE-1','CP-2000','Confirmed / Verified','Approved for Publication','Available']], [projects]:[['Project ID','Project Name','Location'],['CP-0197','Gera Imperium Alpha','Kharadi']] };
const grids=[lease,resale,projects].map(title=>({title,rowCount:100,columnCount:12}));
function fixture(options:any={}){
 let time=now0,revision=rev,auth=0,meta=0,reads=0;
 const transport={authenticate:async(request:any)=>{
  auth++;assert.equal(request.sheetId,GIA_SOURCE_SHEET);assert.deepEqual(request.scopes,[GIA_READ_SCOPE,GIA_REVISION_SCOPE]);assert.equal(request.signal.aborted,false);
  if(options.authFail)throw Error('credential fixture');
  return {
   metadata:async(signal:any)=>{meta++;if(options.metaFail)throw Error('metadata failure');return {sheetId:options.wrongSheet?'other':GIA_SOURCE_SHEET,revision:options.drift&&meta%2===0?rev2:revision,grids:options.grids??grids};},
   readFullGrid:async(g:any,signal:any)=>{reads++;if(options.delay)await new Promise(resolve=>setTimeout(resolve,options.delay));if(options.readFail)throw Error('read failure');return {sheetId:GIA_SOURCE_SHEET,title:g.title,startRow:1,startColumn:1,endRow:options.partial?g.rowCount-1:g.rowCount,endColumn:g.columnCount,complete:true,values:options.values?.[g.title]??values[g.title]};}
  };
 }};
 const provider=createGiaMasterSheetEvidenceProvider(transport as any,{now:()=>time,ttlMs:1000,timeoutMs:options.timeout??1000});
 return {provider,options,counts:()=>({auth,meta,reads}),advance:(ms:number)=>time+=ms,revision:(r:string)=>revision=r};
}
test('authorized full source snapshot retains unrelated rows and exact physical row refs',async()=>{
 const f=fixture(),e=await f.provider();assert.ok(e);assert.equal(e.rows.length,3);assert.equal(e.rows[1].ref,lease+'!R4');assert.equal(e.rows[2].ref,resale+'!R2');assert.equal(e.canonicalProjectCount,1);assert.equal(e.revision,e.currentRevision);assert.equal(e.fetchedAt,new Date(now0).toISOString());assert.deepEqual(f.counts(),{auth:1,meta:2,reads:3});assert.ok(Object.isFrozen(e)&&Object.isFrozen(e.rows)&&Object.isFrozen(e.rows[0]));
});
test('cached data checks authenticated current revision on every acquisition without resetting age',async()=>{
 const f=fixture(),a=await f.provider();f.advance(500);const b=await f.provider();assert.equal(a,b);assert.deepEqual(f.counts(),{auth:2,meta:3,reads:3});
 f.advance(600);const c=await f.provider();assert.notEqual(c,a);assert.equal(c?.fetchedAt,new Date(now0+1100).toISOString());assert.equal(f.counts().reads,6);
});
test('changed revision invalidates cache and refreshes complete data',async()=>{
 const f=fixture();await f.provider();f.revision(rev2);const e=await f.provider();assert.equal(e?.revision,rev2);assert.equal(f.counts().reads,6);
});
test('single-flight concurrent requests share only one authenticated acquisition',async()=>{
 const f=fixture({delay:10});const out=await Promise.all(Array.from({length:20},()=>f.provider()));assert.ok(out[0]);assert.ok(out.every(x=>x===out[0]));assert.deepEqual(f.counts(),{auth:1,meta:2,reads:3});
});
test('authentication failure, wrong sheet, revision drift, partial range and read errors fail closed',async()=>{
 for(const options of [{authFail:true},{wrongSheet:true},{drift:true},{partial:true},{readFail:true}])assert.equal(await fixture(options).provider(),null);
});
test('missing, duplicate and oversized grids fail closed',async()=>{
 for(const gs of [grids.slice(0,2),[...grids,grids[0]],grids.map(g=>({...g,rowCount:999999}))])assert.equal(await fixture({grids:gs}).provider(),null);
});
test('missing and duplicate source headers fail closed',async()=>{
 for(const h of [header.slice(0,4),[...header,'Unit ID']])assert.equal(await fixture({values:{...values,[lease]:[h]}}).provider(),null);
});
test('wrong or duplicate canonical project identity fails closed',async()=>{
 for(const rows of [[values[projects][0],['CP-0197','Other','Kharadi']],[...values[projects],['cp-0197','Gera Imperium Alpha','Kharadi']]])assert.equal(await fixture({values:{...values,[projects]:rows}}).provider(),null);
});
test('cache failure invalidates prior snapshot; no stale-if-error',async()=>{
 const f=fixture();assert.ok(await f.provider());f.options.metaFail=true;assert.equal(await f.provider(),null);f.options.metaFail=false;assert.ok(await f.provider());assert.equal(f.counts().reads,6);
});
test('bounded timeout rejects ignored abort and late completion cannot publish cache',async()=>{
 const f=fixture({delay:65,timeout:15});assert.equal(await f.provider(),null);f.options.delay=0;const e=await f.provider();assert.ok(e);await new Promise(resolve=>setTimeout(resolve,90));assert.equal(await f.provider(),e);assert.equal(f.counts().reads,6);
});
const row:any={id:'fixture-1',propertyCode:'WA-1',sourceRef:lease+'!R2',projectId:'prj-cp-0197',portfolio:'Commercial',tab:'Off Lease',transactionType:'Lease',propertyType:'Office Space',sourceMissingFromMasterSheet:false,verificationStatus:'Verified',approvalStatus:'Approved',availabilityStatus:'Available',archiveStatus:'Active',projectName:'Gera Imperium Alpha',location:'Kharadi',priceOrRent:40000,rent:40000,carpetAreaSqFt:560,builtUpAreaSqFt:800,images:[]};
test('adapter result feeds strict selector; cross-project duplicate rejected before filtering',async()=>{
 const e=await fixture().provider();assert.equal(strictGiaEligible(row,[row],e,now0),true);
 for(const other of [{...row,id:'other',propertyCode:' wa-1 ',projectId:'other',verificationStatus:'Pending'},{...row,id:'other',propertyCode:row.id,sourceRef:lease+'!R9'},{...row,id:'other',propertyCode:'OTHER',sourceRef:row.sourceRef}])assert.equal(strictGiaEligible(row,[row,other],e,now0),false);
});
test('large full-population indexes preserve unrelated inventory and quarantine duplicate GIA',async()=>{
 const current=new Date().toISOString(),e={...await fixture().provider(),fetchedAt:current};
 const others=Array.from({length:5000},(_,i)=>({...row,id:'other-'+i,propertyCode:'OTHER-'+i,sourceRef:lease+'!R'+(i+100),projectId:'other',projectName:'Other Commercial'}));
 const duplicate={...row,id:'conflicting',propertyCode:' wa-1 ',sourceRef:resale+'!R99',projectId:'other',verificationStatus:'Pending'};
 const db:any={listProperties:async()=>[row,...others,duplicate],listCentralMedia:async()=>[]};
 const filtered=await createGiaPublicReadRepository(db,async()=>e as any);
 assert.equal((await filtered.listProperties()).length,5000);assert.equal(await filtered.getPropertyByIdOrCode(row.id),null);assert.equal((await filtered.getPropertyByIdOrCode('OTHER-4999'))?.id,'other-4999');
});
