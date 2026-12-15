import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTlcApiApp, type TlcServerDeps } from '../server/app';
import { strictGiaPublication } from '../scripts/segment-04-gia-transaction-contract.mjs';

// Executed in separate checkout of exact DEV1 PR121 head. No network except loopback;
// all dependencies are synthetic, enquiry writes are captured in memory.
const canonical='prj-cp-0197',revision='2026-12-15T16:54:58.638Z';
const aliases=[canonical,'gera-imperium-alpha','gera-imperium-alpha-kharadi'];
const project={id:canonical,officialName:'Gera Imperium Alpha',locality:'Kharadi',division:'Commercial',builderPocName:'PRIVATE_BUILDER'};
const bytes=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jS1sAAAAASUVORK5CYII=','base64');
const media={id:'unit-photo',url:'data:image/png;base64,'+bytes.toString('base64'),scope:'UNIT',category:'Actual Office Interiors',propertyId:'fixture-1',approvedForPublic:true,approvalStatus:'Approved',isCover:true,sourceAttribution:'PRIVATE_ATTRIBUTION'};
const row={id:'fixture-1',propertyCode:'WA-1',sourceRef:'Commercial Lease Inventory!R2',projectId:canonical,portfolio:'Commercial',tab:'Off Lease',transactionType:'Lease',propertyType:'Office Space',sourceMissingFromMasterSheet:false,verificationStatus:'Verified',approvalStatus:'Approved',availabilityStatus:'Available',archiveStatus:'Active',nonDummy:true,projectName:project.officialName,location:'Kharadi',priceOrRent:40000,rent:40000,carpetAreaSqFt:560,builtUpAreaSqFt:800,images:[],mediaItems:[media],ownerName:'PRIVATE_OWNER',ownerPhone:'PRIVATE_PHONE',unitNumber:'PRIVATE_UNIT',brokerName:'PRIVATE_BROKER',remarks:'PRIVATE_REMARKS'};
const evidence={code:row.propertyCode,ref:row.sourceRef,projectId:'CP-0197',verification:'Confirmed / Verified',approval:'Approved for Publication',availability:'Available'};
const sheetId='1GPHd1AB89yxf6CqvmGKvR68kVUxZ26Eh5xSWD4HE5-0';
const trustedEvidence=()=>({sheetId,revision,currentRevision:revision,fetchedAt:new Date().toISOString(),complete:true,canonicalProjectCount:1,rows:[evidence]});
const validRequest={contactConsent:true,requesterName:'Synthetic Visitor',requesterPhone:'0000000000',kind:'Site Visit'};
async function fixture(t:any,inventory:any[]=[row],central:any[]=[],sourceProvider:any=trustedEvidence,projects:any[]=[project]) {
 const enquiries:any[]=[],audit:any[]=[];
 const deps={config:{isProduction:true,isVercel:false,resolvedAllowedOrigins:[]},authService:{},giaSourceEvidence:sourceProvider===null?undefined:async()=>sourceProvider(),db:{
 isConfigured:()=>true,listProjects:async()=>projects,applyProjectEdits:async(p:any)=>p,listCentralMedia:async()=>central,listProperties:async()=>inventory,
 getPropertyByIdOrCode:async(id:string)=>inventory.find(p=>p.id===id||p.propertyCode.toLowerCase()===id.toLowerCase())??null,
 createEnquiry:async(record:any)=>{enquiries.push(record);return record;},recordAuditLog:async(record:any)=>{audit.push(record);}
 },masterSheet:{isConfigured:()=>false,isAuthorizedSheet:()=>false}} as unknown as TlcServerDeps;
 const server=createTlcApiApp(deps).listen(0,'127.0.0.1');
 await new Promise<void>((resolve,reject)=>{server.once('listening',resolve);server.once('error',reject);});
 t.after(async()=>{server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));});
 const address=server.address();if(!address||typeof address==='string')throw Error('listener');
 const request=async(path:string,body?:any)=>{const res=await fetch('http://127.0.0.1:'+address.port+path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:undefined);const type=res.headers.get('content-type')??'';return {status:res.status,cache:res.headers.get('cache-control'),body:type.includes('json')?await res.json():type.includes('image')?Buffer.from(await res.arrayBuffer()):await res.text()};};
 return {request,enquiries,audit};
}
const safe=(body:any)=>assert.doesNotMatch(JSON.stringify(body),/PRIVATE_/);
const projectPath=(alias:string)=>'/api/public/projects/'+alias;
const direct='/api/public/properties/'+row.id;
const feed='/api/properties/public';
const photo='/api/public/photos/'+row.id+'/'+media.id;
const og='/api/og/page/properties/'+row.id;
const ogImage='/api/og/image/property/'+row.id;
test('actual Express canonical and legacy project API parity and privacy',async t=>{
 const f=await fixture(t);for(const alias of aliases){const r=await f.request(projectPath(alias));assert.equal(r.status,200);assert.equal(r.body.project.id,canonical);assert.deepEqual(r.body.properties.map((p:any)=>p.id),[row.id]);safe(r.body);}
});
test('actual Express canonical and alias OG pages identify leasing mandate',async t=>{
 const f=await fixture(t);for(const alias of aliases){const r=await f.request('/api/og/page/projects/'+alias);assert.equal(r.status,200);assert.match(r.body,/Leasing Mandate/);assert.match(r.body,/projects\/prj-cp-0197/);assert.doesNotMatch(r.body,/exclusive sale/i);}
});
test('actual Express direct ID and code public projection and list redact contacts',async t=>{
 const f=await fixture(t);for(const key of [row.id,row.propertyCode]){const r=await f.request('/api/public/properties/'+key);assert.equal(r.status,200);safe(r.body);assert.match(r.cache??'',/no-store/);}
 const list=await f.request(feed);assert.equal(list.status,200);assert.equal(list.body.items.length,1);safe(list.body);
});
test('actual Express approved photo and property OG image return fixture bytes',async t=>{
 const f=await fixture(t);for(const path of [photo,ogImage]){const r=await f.request(path);assert.equal(r.status,200);assert.deepEqual(r.body,bytes);}
});
test('actual Express valid direct and shortlist enquiries stored only in memory',async t=>{
 const f=await fixture(t);assert.equal((await f.request('/api/enquiries/public',{...validRequest,propertyId:row.id})).status,201);
 assert.equal((await f.request('/api/enquiries/public',{...validRequest,projectId:aliases[1],giaShortlistIds:[row.id]})).status,201);
 assert.equal(f.enquiries.length,2);assert.equal(f.audit.length,2);
});
test('actual Express rejects pending shortlist and closed property direct enquiry',async t=>{
 const f=await fixture(t,[{...row,verificationStatus:'Pending',availabilityStatus:'Withdrawn'}]);
 assert.equal((await f.request('/api/enquiries/public',{...validRequest,projectId:canonical,giaShortlistIds:[row.id]})).status,400);
 assert.equal((await f.request('/api/enquiries/public',{...validRequest,propertyId:row.id})).status,404);
 assert.equal(f.enquiries.length,0);
});
test('actual Express rejects withdrawn public project inventory, detail and photo',async t=>{
 const f=await fixture(t,[{...row,availabilityStatus:'Withdrawn'}]);assert.equal((await f.request(projectPath(canonical))).body.properties.length,0);assert.equal((await f.request(direct)).status,404);assert.equal((await f.request(photo)).status,404);
});
// Characterization of known gaps at PINNED PR121 head: these are observations,
// NOT passing security requirements. Strict mode deliberately fails until fixed.
const enforce=process.env.SEG04_ENFORCE_STRICT==='1';
function observe(t:any,actual:any,desired:any,known:any){
 t.diagnostic('observed='+JSON.stringify(actual)+' desired='+JSON.stringify(desired));
 assert.deepEqual(actual,enforce?desired:known);
}
test('KNOWN GAP: hold status across direct, list, OG, photo and enquiry',async t=>{
 const f=await fixture(t,[{...row,availabilityStatus:'On Hold'}]);
 const p=await f.request(projectPath(canonical)),d=await f.request(direct),l=await f.request(feed),o=await f.request(og),i=await f.request(ogImage),ph=await f.request(photo),e=await f.request('/api/enquiries/public',{...validRequest,propertyId:row.id});
 const actual={project:p.body.properties.length,detail:d.status,feed:l.body.items.length,ogListing:o.body.includes('TLC Verified Listing'),ogUnitImage:Buffer.isBuffer(i.body)&&i.body.equals(bytes),photo:ph.status,enquiry:e.status,writes:f.enquiries.length};
 observe(t,actual,{project:0,detail:404,feed:0,ogListing:false,ogUnitImage:false,photo:404,enquiry:404,writes:0},{project:0,detail:200,feed:1,ogListing:true,ogUnitImage:true,photo:200,enquiry:201,writes:1});
});
test('KNOWN GAP: full-population duplicate includes ineligible cross-project code',async t=>{
 const duplicate={...row,id:'other',propertyCode:' wa-1 ',projectId:'prj-other',verificationStatus:'Pending'};
 const f=await fixture(t,[row,duplicate]);const r=await f.request(projectPath(canonical));observe(t,r.body.properties.length,0,1);
});
test('KNOWN GAP: source approval and revision evidence absent from actual selector',async t=>{
 const f=await fixture(t,[row],[],()=>({...trustedEvidence(),currentRevision:'changed',rows:[{...evidence,approval:''}]}));
 const desired=Number(strictGiaPublication(row,{...evidence,approval:''},revision,'changed'));
 const r=await f.request(projectPath(canonical));observe(t,r.body.properties.length,desired,1);
});
test('KNOWN GAP: unmapped GIA direct property route bypass',async t=>{
 const f=await fixture(t,[{...row,projectId:null}]);const p=await f.request(projectPath(canonical));const d=await f.request(direct);observe(t,{project:p.body.properties.length,detail:d.status},{project:0,detail:404},{project:0,detail:200});
});
test('KNOWN GAP: project OG permits approved tower asset without independent permission evidence',async t=>{
 const tower={...media,id:'tower-photo',projectId:canonical,scope:'TOWER',isProjectCover:true,propertyId:undefined};
 const f=await fixture(t,[row],[tower]);const r=await f.request('/api/og/image/project/'+canonical);
 observe(t,Buffer.isBuffer(r.body)&&r.body.equals(bytes),false,true);
});

if(enforce){
 const verifyBlocked=async(f:any)=>{
  assert.equal((await f.request(projectPath(canonical))).body.properties.length,0);
  for(const key of [row.id,row.propertyCode])assert.equal((await f.request('/api/public/properties/'+key)).status,404);
  assert.equal((await f.request(feed)).body.items.length,0);
  assert.equal((await f.request(photo)).status,404);
  assert.equal((await f.request('/api/enquiries/public',{...validRequest,propertyId:row.id})).status,404);
  assert.equal(f.enquiries.length,0);
 };
 test('strict missing evidence provider fails closed',async t=>verifyBlocked(await fixture(t,[row],[],null)));
 test('strict rejected evidence provider fails closed',async t=>verifyBlocked(await fixture(t,[row],[],()=>{throw Error('fixture unavailable');})));
 test('strict stale snapshot fails closed',async t=>verifyBlocked(await fixture(t,[row],[],()=>({...trustedEvidence(),fetchedAt:new Date(Date.now()-16*60*1000).toISOString()}))));
 test('strict wrong sheet and partial evidence fail closed',async t=>{
  await verifyBlocked(await fixture(t,[row],[],()=>({...trustedEvidence(),sheetId:'wrong'})));
  await verifyBlocked(await fixture(t,[row],[],()=>({...trustedEvidence(),complete:false})));
 });
 test('strict duplicate source evidence fails closed',async t=>verifyBlocked(await fixture(t,[row],[],()=>({...trustedEvidence(),rows:[evidence,{...evidence,code:' wa-1 ',ref:'Commercial Lease Inventory!R9',projectId:'CP-OTHER'}]}))));
 test('strict source approval alone missing fails closed',async t=>verifyBlocked(await fixture(t,[row],[],()=>({...trustedEvidence(),rows:[{...evidence,approval:''}]}))));
 test('strict canonical alias cannot select same-name unrelated project',async t=>{
  const f=await fixture(t,[row],[],trustedEvidence,[{...project,id:'unrelated'},project]);
  for(const a of aliases){const r=await f.request(projectPath(a));assert.equal(r.body.project.id,canonical);}
 });
 test('strict media grant must bind exact canonical project scope and asset URL',async t=>{
  const m={...media,id:'project-photo',projectId:canonical,scope:'PROJECT',isProjectCover:true,propertyId:undefined};
  const no=await fixture(t,[row],[m]);assert.equal((await no.request(projectPath(canonical))).body.centralMedia.length,0);
  const yes=await fixture(t,[row],[m],()=>({...trustedEvidence(),projectMediaGrants:[{assetId:m.id,projectId:canonical,url:m.url,permissionEvidenceId:'synthetic-permission'}]}));
  assert.equal((await yes.request(projectPath(canonical))).body.centralMedia.length,1);
  assert.deepEqual((await yes.request('/api/og/image/project/'+canonical)).body,bytes);
 });
 test('strict non-GIA listing stays on ordinary public policy without provider',async t=>{
  const other={...row,projectId:'other',projectName:'Fixture Other Building',propertyCode:'OTHER-1',sourceRef:'Commercial Lease Inventory!R10'};
  const f=await fixture(t,[other],[],null);assert.equal((await f.request(feed)).body.items.length,1);assert.equal((await f.request(direct)).status,200);
 });
 test('strict ID/code namespace collision rejects direct lookup',async t=>{
  const duplicate={...row,id:'other',propertyCode:row.id,projectId:'other',projectName:'Fixture Other Building',sourceRef:'Commercial Lease Inventory!R10',verificationStatus:'Pending'};
  const f=await fixture(t,[row,duplicate]);assert.equal((await f.request(projectPath(canonical))).body.properties.length,0);assert.equal((await f.request(direct)).status,404);
 });
}
