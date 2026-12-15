import { test } from 'node:test';
import assert from 'node:assert/strict';
// Synthetic transaction adapter only; not a live repository, migration or public route.
export function strictGiaPublication(row, source, revision, currentRevision) {
 const positive=n=>typeof n==="number"&&Number.isFinite(n)&&n>0;
 return !!row&&!!source&&typeof revision==="string"&&revision.length>0&&revision===currentRevision&&row.projectId==="prj-cp-0197"&&source.projectId==="CP-0197"&&row.propertyCode===source.code&&row.sourceRef===source.ref&&row.portfolio==="Commercial"&&["Off Lease","Off Out","Shop Lease","Shop Out","Pre - Leased"].includes(row.tab)&&row.verificationStatus==="Verified"&&row.approvalStatus==="Approved"&&row.availabilityStatus==="Available"&&row.archiveStatus==="Active"&&row.sourceMissingFromMasterSheet===false&&source.verification==="Confirmed / Verified"&&source.approval==="Approved for Publication"&&source.availability==="Available"&&row.nonDummy===true&&typeof row.projectName==="string"&&!!row.projectName.trim()&&typeof row.location==="string"&&!!row.location.trim()&&positive(row.priceOrRent)&&[row.carpetAreaSqFt,row.builtUpAreaSqFt,row.saleableAreaSqFt].some(positive);
}
export async function applyMappingContract(batch, adapter) {
 const fail=msg=>{throw new Error(msg);};
 const stable=v=>v===null||typeof v!=="object"?v:Array.isArray(v)?v.map(stable):Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])]));
 const comparable=row=>{const {projectId,updatedAt,...rest}=row;return JSON.stringify(stable(rest));};
 if(!batch||batch.sheetId!=="1GPHd1AB89yxf6CqvmGKvR68kVUxZ26Eh5xSWD4HE5-0"||batch.environment!=="TLC2-Staging"||!Number.isFinite(Date.parse(batch.revision))||!Array.isArray(batch.proposals)||!batch.proposals.length)fail("invalid-batch");
 const ids=new Set(),codes=new Set(),refs=new Set();
 for(const p of batch.proposals){
   if(!p.propertyId||typeof p.propertyCode!=="string"||!p.propertyCode.trim()||!/^Commercial (Lease|Resale) Inventory!R(?:[2-9]|[1-9]\d+)$/.test(p.sourceRef)||p.proposedProjectId!=="prj-cp-0197"||![null,""].includes(p.expectedProjectId)||!Number.isFinite(Date.parse(p.expectedUpdatedAt))||p.expectedSheetRevision!==batch.revision)fail("invalid-proposal");
   const code=p.propertyCode.trim().toUpperCase();
   if(ids.has(p.propertyId)||codes.has(code)||refs.has(p.sourceRef))fail("duplicate-proposal");
   ids.add(p.propertyId);codes.add(code);refs.add(p.sourceRef);
 }
 // Real adapter must enforce authorization, locks, isolation and rollback; none supplied.
 await adapter.assertAuthorizedAndStrictVisibilityInstalled();
 return adapter.transaction(async tx=>{
   const snapshot=await tx.readFreshSource();
   if(snapshot.sheetId!==batch.sheetId||snapshot.revision!==batch.revision||snapshot.complete!==true||snapshot.canonicalProjectCount!==1)fail("source-revision-or-target");
   const target=await tx.lockCanonicalProject();
   if(target?.id!=="prj-cp-0197"||target.division!=="Commercial")fail("invalid-target");
   const rows=[];
   for(const p of batch.proposals){
     const code=p.propertyCode.trim().toUpperCase();
     const sourceByCode=snapshot.rows.filter(s=>String(s.code??"").trim().toUpperCase()===code);
     const sourceByRef=snapshot.rows.filter(s=>s.ref===p.sourceRef);
     if(sourceByCode.length!==1||sourceByRef.length!==1||sourceByCode[0]!==sourceByRef[0]||sourceByCode[0].code!==p.propertyCode||sourceByCode[0].projectId!=="CP-0197")fail("source-conflict");
     const matches=await tx.lockIdentity(p);
     if(matches.length!==1)fail("identity-conflict");
     const row=matches[0];
     if(row.id!==p.propertyId||row.propertyCode!==p.propertyCode||row.sourceRef!==p.sourceRef||row.portfolio!=="Commercial"||row.sourceMissingFromMasterSheet!==false||(row.projectId??null)!==p.expectedProjectId||row.updatedAt!==p.expectedUpdatedAt)fail("stale-or-conflicting-row");
     rows.push({p,row,source:sourceByCode[0]});
   }
   let eligible=0;
   for(const {p,row,source} of rows){
     const result=await tx.compareAndSetProjectId(p);
     if(result?.affected!==1||!result.row||result.row.projectId!=="prj-cp-0197"||result.row.updatedAt===row.updatedAt||!Number.isFinite(Date.parse(result.row.updatedAt))||comparable(result.row)!==comparable(row))fail("cas-or-payload-mismatch");
     if(strictGiaPublication(result.row,source,batch.revision,snapshot.revision))eligible++;
   }
   if(await tx.readCurrentSourceRevision()!==batch.revision)fail("source-changed-before-commit");
   return {mapped:rows.length,strictStatusCandidates:eligible,publicationChanged:false};
 });
}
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
