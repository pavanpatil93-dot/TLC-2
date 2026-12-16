import {createShortsConversionPolicy} from './tlcShortsConversionPolicy.mjs';

export function createAtomicShortsVisitService(adapter,{clock=Date.now,resolveRequester,resolveReferral,newReceiptId}={}){
 // Internal contract only. resolveRequester and resolveReferral receive trusted server
 // context, never a public command. Adapter owns single serializable transaction.
 const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(x)&&!/\s/.test(x);
 const ver=x=>Number.isSafeInteger(x)&&x>0;
 const allowed=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).every(k=>keys.includes(k));
 if(typeof adapter?.transaction!=='function'||typeof resolveRequester!=='function'||typeof resolveReferral!=='function'||typeof newReceiptId!=='function'||typeof clock!=='function')throw Error('invalid-visit-adapter');
 async function submit(input,context){
  if(!allowed(input,['shortId','association','requestKey','contactConsent'])||!id(input.shortId)||!id(input.requestKey)||input.contactConsent!==true||
   !allowed(input.association,['type','publicRef'])||!['property','project'].includes(input.association.type)||!id(input.association.publicRef))return null;
  const command={shortId:input.shortId,association:{type:input.association.type,publicRef:input.association.publicRef},requestKey:input.requestKey,contactConsent:true};
  const run=()=>adapter.transaction(async tx=>{
   const authorize=async()=>{
    const r=await resolveRequester(tx,context);
    if(!r||!id(r.requesterId)||!id(r.evidenceKey)||!ver(r.version)||!ver(r.consentRevision))return null;
    const e=await tx.readEvidence('principal',r.evidenceKey);
    const now=clock();
    if(!e||e.requesterId!==r.requesterId||e.version!==r.version||e.status!=='Active'||e.tokenVerified!==true||e.contactConsent!==true||
     e.consentPurpose!=='shorts-site-visit'||e.consentRevision!==r.consentRevision||!Number.isSafeInteger(now)||!Number.isSafeInteger(e.consentValidUntilMs)||now>=e.consentValidUntilMs||
     await tx.assertEvidenceVersions([{kind:'principal',key:r.evidenceKey,version:r.version}])!==true)return null;
    // Reuse exact Cycle01 eligibility policy inside THIS transaction. No nested
    // database connection or independently committed preflight.
    const policy=createShortsConversionPolicy({transaction:async fn=>fn(tx)},{clock,resolveReferral});
    const plan=await policy.prepareSiteVisit(command,context);
    if(!plan)return null;
    // Canonical tuple of every allowed command field plus server-resolved target,
    // requester/consent revision and protected referral. No free-form contact data.
    const fingerprint=JSON.stringify([1,r.requesterId,r.evidenceKey,r.version,r.consentRevision,command.shortId,command.association.type,command.association.publicRef,command.requestKey,true,plan.target.entityId,plan.target.evidenceVersion,plan.referral?[plan.referral.brokerId,plan.referral.evidenceKey,plan.referral.version]:null]);
    return {r,plan,fingerprint};
   };
   const first=await authorize();if(!first)return null;
   const previous=await tx.readVisitReceipt(first.r.requesterId,command.requestKey);
   let receiptId,status;
   if(previous){
    if(previous.fingerprint!==first.fingerprint||!id(previous.receiptId))return null;
    receiptId=previous.receiptId;status='replayed';
   }else{
    receiptId=newReceiptId();if(!id(receiptId))throw Error('invalid-receipt-id');
    const row={requesterId:first.r.requesterId,requestKey:command.requestKey,fingerprint:first.fingerprint,receiptId,plan:first.plan};
    if(await tx.insertVisitReceipt(row)!==true){const e=Error('serialization-conflict');e.code='serialization-conflict';throw e}
    if(await tx.appendVisitAudit({receiptId,requesterId:first.r.requesterId,action:'site-visit-accepted'})!==true)throw Error('visit-audit-failed');
    status='accepted';
   }
   // Re-run full policy before commit, including time-sensitive evidence.
   const final=await authorize();
   if(!final||final.fingerprint!==first.fingerprint)throw Error('visit-evidence-changed');
   return {receiptId,status};
  });
  // Bounded retry on explicit serialization conflicts only. Each retry re-plans
  // all evidence. Unknown commit outcome is never automatically retried.
  for(let attempt=0;attempt<5;attempt++){
   try{return await run()}catch(e){
    if(e?.code==='serialization-conflict'&&attempt<4)continue;
    if(e?.message==='visit-evidence-changed')return null;
    throw Error('shorts-visit-unavailable');
   }
  }
  throw Error('shorts-visit-unavailable');
 }
 return Object.freeze({submit});
}
