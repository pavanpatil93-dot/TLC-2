import {createPublicShortsProjectionPolicy} from './tlcShortsPublicRead.mjs';

export function createShortsConversionPolicy(adapter,{clock=Date.now,resolveReferral}={}){
 // Internal plan only: caller supplies trusted session referral context, NOT HTTP body.
 // Resolver must read authoritative, revisioned referral evidence within tx.
 const policy=createPublicShortsProjectionPolicy({clock});
 const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(x)&&!/\s/.test(x);
 const allowed=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).every(k=>keys.includes(k));
 if(typeof adapter?.transaction!=='function'||typeof resolveReferral!=='function')throw Error('invalid-conversion-adapter');
 const canonical=idValue=>'https://www.theleasingcompany.in/shorts/'+idValue;
 async function withEligible(shortId,fn){
  if(!id(shortId))return null;
  try{
   const result=await adapter.transaction(async tx=>{
    const c=await policy.project(tx,shortId);if(!c)return null;
    const value=await fn(tx,c.projection);
    return value&&policy.isFreshCandidate(c)?{c,value}:null;
   });
   return result&&policy.isFreshCandidate(result.c)?result.value:null;
  }catch{throw Error('shorts-conversion-unavailable')}
 }
 async function prepareShare(shortId){
  // Public generic share only. No referral tokens, account IDs, or recipient contact.
  // Protected personalized links require a separately authorized opaque handoff.
  return withEligible(shortId,async(_tx,p)=>{
   const url=canonical(p.shortId);
   const text='Explore this commercial property video on The Leasing Company (TLC): '+url;
   return {shortId:p.shortId,canonicalUrl:url,whatsappUrl:'https://wa.me/?text='+encodeURIComponent(text)};
  });
 }
 async function prepareSiteVisit(input,serverContext){
  if(!allowed(input,['shortId','association','contactConsent','requestKey'])||!id(input.shortId)||!id(input.requestKey)||input.contactConsent!==true||
    !allowed(input.association,['type','publicRef'])||!['property','project'].includes(input.association.type)||!id(input.association.publicRef))return null;
  const {shortId,requestKey}=input,{type,publicRef}=input.association;
  return withEligible(shortId,async(tx,p)=>{
   if(!p.associations.some(a=>a.type===type&&a.publicRef===publicRef))return null;
   const record=await tx.readVideo(shortId);
   if(!record||record.id!==shortId||!Array.isArray(record.associations))return null;
   let selected=null;
   for(const a of record.associations){
    if(a.type!==type)continue;
    const key=JSON.stringify([a.type,a.id,record.submitterId]),e=await tx.readEvidence('entity',key);
    if(e?.publicRef!==publicRef)continue;
    if(e.version!==a.evidenceVersion||e.type!==type||e.id!==a.id||e.actorId!==record.submitterId||e.portfolio!=='Commercial'||e.canonical!==true||e.canAssociate!==true||e.publicEligible!==true||e.siteVisitEligible!==true)return null;
    if(await tx.assertEvidenceVersions([{kind:'entity',key,version:e.version}])!==true)return null;
    selected={type,entityId:a.id,evidenceVersion:e.version};break;
   }
   if(!selected)return null;
   // No identity inference from uploader, profile association, or public requester ID.
   // An invalid protected referral is not silently replaced by a different broker.
   const referral=await resolveReferral(tx,serverContext);
   if(!referral||!['none','verified'].includes(referral.status))return null;
   let attribution=null;
   if(referral.status==='verified'){
    if(!id(referral.brokerId)||!id(referral.evidenceKey)||!Number.isSafeInteger(referral.version)||referral.version<1)return null;
    const e=await tx.readEvidence('principal',referral.evidenceKey);
    if(!e||e.version!==referral.version||e.status!=='Active'||e.referralVerified!==true||e.brokerId!==referral.brokerId)return null;
    if(await tx.assertEvidenceVersions([{kind:'principal',key:referral.evidenceKey,version:e.version}])!==true)return null;
    attribution={brokerId:referral.brokerId,evidenceKey:referral.evidenceKey,version:referral.version};
   }
   // Internal only; downstream CRM must recheck all evidence and persist atomically
   // with trusted requester scope + requestKey, explicit consent and attribution.
   return {kind:'Site Visit',source:'TLC_SHORTS',sourceShortId:p.shortId,requestKey,contactConsent:true,target:selected,referral:attribution};
  });
 }
 return Object.freeze({prepareShare,prepareSiteVisit});
}
