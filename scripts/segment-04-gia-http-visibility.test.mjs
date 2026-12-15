import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { strictGiaPublication } from './segment-04-gia-transaction-contract.mjs';

// Test-only HTTP contract, not the shared Express routes. All decisions share
// one eligibility set; only explicit canonical aliases can identify the project.
const canonical='prj-cp-0197',rev='2026-12-15T16:54:58.638Z';
const aliases=[canonical,'gera-imperium-alpha','gera-imperium-alpha-kharadi'];
const row={id:'fixture-1',propertyCode:'WA-1',sourceRef:'Commercial Lease Inventory!R2',projectId:canonical,portfolio:'Commercial',tab:'Off Lease',sourceMissingFromMasterSheet:false,verificationStatus:'Verified',approvalStatus:'Approved',availabilityStatus:'Available',archiveStatus:'Active',nonDummy:true,projectName:'Gera Imperium Alpha',location:'Kharadi',priceOrRent:40000,builtUpAreaSqFt:800,ownerPhone:'PRIVATE_PHONE',remarks:'PRIVATE_REMARKS'};
const source={code:row.propertyCode,ref:row.sourceRef,projectId:'CP-0197',verification:'Confirmed / Verified',approval:'Approved for Publication',availability:'Available'};
const sheetId='1GPHd1AB89yxf6CqvmGKvR68kVUxZ26Eh5xSWD4HE5-0';
const snapshot={sheetId,revision:rev,currentRevision:rev,complete:true,rows:[source]};
function select(inventory,evidence){
 if(!evidence||evidence.sheetId!==sheetId||evidence.complete!==true||!evidence.revision||evidence.revision!==evidence.currentRevision||!Array.isArray(evidence.rows))return null;
 const norm=v=>String(v??'').trim().toLowerCase();
 const unique=(rows,key,value,normalize=v=>v)=>rows.filter(r=>normalize(r[key])===normalize(value)).length===1;
 return inventory.filter(r=>{
  if(!r.id||!r.propertyCode||!r.sourceRef||!unique(inventory,'id',r.id)||!unique(inventory,'propertyCode',r.propertyCode,norm)||!unique(inventory,'sourceRef',r.sourceRef))return false;
  const matches=evidence.rows.filter(s=>s.code===r.propertyCode&&s.ref===r.sourceRef);
  return matches.length===1&&unique(evidence.rows,'code',r.propertyCode,norm)&&unique(evidence.rows,'ref',r.sourceRef)&&strictGiaPublication(r,matches[0],evidence.revision,evidence.currentRevision);
 }).map(({id,propertyCode,projectId,projectName,location,priceOrRent,builtUpAreaSqFt})=>({id,propertyCode,projectId,projectName,location,priceOrRent,builtUpAreaSqFt}));
}
function dispatch(path,inventory,evidence){
 const m=/^\/(api\/public\/|api\/og\/(?:image\/|page\/))?(projects|properties|project|property)\/([^/?#]+)$/.exec(path);
 if(path==='/api/properties/public'){
  const selected=select(inventory,evidence);return {status:selected===null?503:200,body:{properties:selected??[]}};
 }
 if(!m)return {status:404,body:{ok:false}};
 const [,prefix='',kind,id]=m;
 const image=prefix==='api/og/image/';
 const project=kind==='projects'||kind==='project';
 if(project&&!aliases.includes(id))return {status:404,body:{ok:false}};
 const selected=select(inventory,evidence);
 if(selected===null)return {status:503,body:{ok:false,brandFallback:image}};
 if(project)return {status:200,body:image?{brandFallback:true}:{projectId:canonical,properties:selected}};
 const matches=selected.filter(r=>r.id===id||r.propertyCode===id);
 if(matches.length!==1)return {status:404,body:{ok:false,brandFallback:image}};
 return {status:200,body:image?{brandFallback:true}:{property:matches[0]}};
}
async function fixture(t,inventory=[row],evidence=snapshot){
 const server=createServer((req,res)=>{const result=dispatch(req.url,inventory,evidence);res.writeHead(result.status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(result.body));});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>server.close(resolve)));
 return async path=>{const res=await fetch('http://127.0.0.1:'+server.address().port+path);return {status:res.status,body:await res.json(),cache:res.headers.get('cache-control')};};
}
const projectPaths=aliases.flatMap(a=>['/projects/'+a,'/api/public/projects/'+a,'/api/og/page/projects/'+a]);
const directPaths=[row.id,row.propertyCode].flatMap(id=>['/properties/'+id,'/api/public/properties/'+id,'/api/og/page/properties/'+id,'/api/og/image/property/'+id]);
async function assertBlocked(get){
 for(const path of directPaths){const r=await get(path);assert.ok([404,503].includes(r.status),path);assert.doesNotMatch(JSON.stringify(r.body),/PRIVATE_|priceOrRent/);}
 for(const path of [...projectPaths,'/api/properties/public']){const r=await get(path);assert.ok([200,503].includes(r.status),path);assert.equal(r.body.properties?.length??0,0,path);}
}
test('HTTP canonical and alias project pages, API and OG expose same approved fixture',async t=>{
 const get=await fixture(t);for(const path of projectPaths){const r=await get(path);assert.equal(r.status,200);assert.equal(r.body.properties[0].id,row.id);assert.equal(r.cache,'no-store');assert.doesNotMatch(JSON.stringify(r.body),/PRIVATE_|sourceRef|ownerPhone/);}
 for(const path of directPaths)assert.equal((await get(path)).status,200);
});
const blocked=[
 ['pending WhatsApp',{verificationStatus:'Pending'},snapshot],
 ['on hold',{availabilityStatus:'On Hold'},snapshot],
 ['unmapped canonical identity',{projectId:null},snapshot],
 ['source missing flag',{sourceMissingFromMasterSheet:true},snapshot],
 ['source publication blank',{}, {...snapshot,rows:[{...source,approval:''}]}],
 ['source revision changed',{}, {...snapshot,currentRevision:'changed'}],
 ['unauthorized evidence sheet',{}, {...snapshot,sheetId:'other'}],
 ['partial source snapshot',{}, {...snapshot,complete:false}],
 ['missing source snapshot',{},null]
];
for(const [name,patch,evidence] of blocked)test('HTTP bypass blocked: '+name,async t=>assertBlocked(await fixture(t,[{...row,...patch}],evidence)));
test('HTTP full-population cross-project duplicate blocks all paths',async t=>{
 await assertBlocked(await fixture(t,[row,{...row,id:'other',propertyCode:' wa-1 ',sourceRef:'Commercial Lease Inventory!R8',projectId:'other',verificationStatus:'Pending'}]));
});
test('HTTP duplicate staging ID or source reference blocks all paths',async t=>{
 await assertBlocked(await fixture(t,[row,{...row,propertyCode:'other',projectId:'other'}]));
});
test('HTTP duplicate source evidence blocks all paths',async t=>{
 await assertBlocked(await fixture(t,[row],{...snapshot,rows:[source,{...source,code:' wa-1 ',ref:'Commercial Lease Inventory!R9',projectId:'CP-9999'}]}));
});
test('HTTP project OG image uses brand fallback without permission evidence',async t=>{
 const get=await fixture(t);for(const a of aliases){const result=await get('/api/og/image/project/'+a);assert.deepEqual(result.body,{brandFallback:true});}
});
