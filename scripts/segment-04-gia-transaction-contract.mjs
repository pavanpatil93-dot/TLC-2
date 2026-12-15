// Isolated integration contract; no live adapter or route wiring.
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
