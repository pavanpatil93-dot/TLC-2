import { test } from 'node:test';
import assert from 'node:assert/strict';
// Synthetic transaction adapter only; not a live repository, migration or public route.
import { strictGiaPublication, applyMappingContract } from './segment-04-gia-transaction-contract.mjs';
function makeFixture(options={}){
 const clone=x=>JSON.parse(JSON.stringify(x)),rev="2026-12-15T16:54:58.638Z",old="2026-12-14T11:36:42.763879Z",next="2026-12-15T17:00:00Z";
 const rows=[1,2].map(i=>({id:"fixture-"+i,propertyCode:"WA-"+i,sourceRef:"Commercial Lease Inventory!R"+(i+1),projectId:null,updatedAt:old,portfolio:"Commercial",tab:"Off Lease",sourceMissingFromMasterSheet:false,verificationStatus:i===1?"Verified":"Pending",approvalStatus:"Approved",availabilityStatus:"Available",archiveStatus:"Active",nonDummy:true,projectName:"Gera Imperium Alpha",location:"Kharadi",priceOrRent:40000,builtUpAreaSqFt:800,ownerPhone:"PRIVATE"}));
 const source=rows.map(d=>({code:d.propertyCode,ref:d.sourceRef,projectId:"CP-0197",verification:"Confirmed / Verified",approval:"Approved for Publication",availability:"Available"}));
 const batch={sheetId:"1GPHd1AB89yxf6CqvmGKvR68kVUxZ26Eh5xSWD4HE5-0",environment:"TLC2-Staging",revision:rev,proposals:rows.map(d=>({propertyId:d.id,propertyCode:d.propertyCode,sourceRef:d.sourceRef,expectedProjectId:null,expectedUpdatedAt:old,expectedSheetRevision:rev,proposedProjectId:"prj-cp-0197"}))};
 const state=clone(rows);let committed=0,rolledBack=0;
 const adapter={assertAuthorizedAndStrictVisibilityInstalled:async()=>{if(options.denied)throw Error("gate");},transaction:async work=>{
 const staged=clone(state);
 const tx={readFreshSource:async()=>({sheetId:batch.sheetId,revision:options.staleSource?"changed":rev,complete:true,canonicalProjectCount:1,rows:options.duplicateSource?[...source,{...source[0]}]:source}),lockCanonicalProject:async()=>({id:"prj-cp-0197",division:options.wrongDivision?"Residential":"Commercial"}),lockIdentity:async p=>staged.filter(x=>x.id===p.propertyId||x.propertyCode.toUpperCase()===p.propertyCode.toUpperCase()||x.sourceRef===p.sourceRef).map(x=>options.staleRow&&x.id==="fixture-2"?{...x,updatedAt:next}:clone(x)),compareAndSetProjectId:async p=>{
 const x=staged.find(x=>x.id===p.propertyId&&x.updatedAt===p.expectedUpdatedAt&&x.projectId===p.expectedProjectId);
 if(!x||options.failSecond&&p.propertyId==="fixture-2")return {affected:0};
 x.projectId=p.proposedProjectId;x.updatedAt=next;if(options.mutateApproval)x.approvalStatus="Pending Review";
 return {affected:1,row:clone(x)};},readCurrentSourceRevision:async()=>options.drift?"changed":rev};
 try{const result=await work(tx);state.splice(0,state.length,...staged);committed++;return result;}catch(e){rolledBack++;throw e;}
 }};
 return {rows,source,batch,state,adapter,stats:()=>({committed,rolledBack})};
}
const scenarios=[["atomic mapping with pending excluded",{},true,1],["second CAS failure rolls back first",{"failSecond":true},false,0],["stale row rolls back",{"staleRow":true},false,0],["source revision drift rolls back",{"drift":true},false,0],["payload mutation rolls back",{"mutateApproval":true},false,0],["duplicate source blocked",{"duplicateSource":true},false,0],["wrong project division blocked",{"wrongDivision":true},false,0],["authorization or strict route gate denied",{"denied":true},false,0],["initial stale source blocked",{"staleSource":true},false,0]];
for(const [name,opt,ok,count] of scenarios)test(name,async()=>{const f=makeFixture(opt);if(ok){const result=await applyMappingContract(f.batch,f.adapter);assert.equal(result.mapped,2);assert.equal(result.strictStatusCandidates,count);assert.equal(f.stats().committed,1);assert.equal(f.state[1].verificationStatus,'Pending');}else{await assert.rejects(applyMappingContract(f.batch,f.adapter));assert.equal(f.stats().committed,0);assert.ok(f.state.every(x=>x.projectId===null));}});
const policyCases=[["verified available",{},{},true],["pending WA",{"verificationStatus":"Pending"},{},false],["on hold",{"availabilityStatus":"On Hold"},{},false],["negotiation",{"availabilityStatus":"Under Negotiation"},{},false],["token",{"availabilityStatus":"Token Received"},{},false],["missing source",{"sourceMissingFromMasterSheet":null},{},false],["unapproved source",{},{"approval":""},false],["residential tab",{"tab":"Resi Rent"},{},false],["wrong project",{"projectId":"prj-other"},{},false],["zero area",{"builtUpAreaSqFt":0},{},false],["unverified source",{},{"verification":"Availability to Confirm"},false],["unapproved app",{"approvalStatus":"Pending Review"},{},false],["archived",{"archiveStatus":"Archived"},{},false]];
for(const [name,row,src,expected] of policyCases)test(name,()=>{const f=makeFixture();assert.equal(strictGiaPublication({...f.rows[0],projectId:'prj-cp-0197',...row},{...f.source[0],...src},f.batch.revision,f.batch.revision),expected);});
