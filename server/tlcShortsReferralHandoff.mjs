import {createPublicShortsProjectionPolicy} from './tlcShortsPublicRead.mjs';

export function createShortsReferralHandoff(adapter,codec,{clock=Date.now,resolveReferral}={}){
 const policy=createPublicShortsProjectionPolicy({clock});
 const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(x)&&!/\s/.test(x);
 const token=x=>typeof x==='string'&&x.length<=2048&&/^[A-Za-z0-9_-]+$/.test(x)&&!/\s/.test(x);
 const ttl=15*60*1000;
 if(typeof adapter?.transaction!=='function'||typeof codec?.seal!=='function'||typeof codec?.open!=='function'||typeof resolveReferral!=='function')throw Error('invalid-handoff-adapter');
 const validRef=r=>r?.status==='verified'&&id(r.brokerId)&&id(r.evidenceKey)&&Number.isSafeInteger(r.version)&&r.version>0;
 async function check(tx,r){
  if(!validRef(r))return false;
  const e=await tx.readEvidence('principal',r.evidenceKey);
  return !!e&&e.version===r.version&&e.status==='Active'&&e.referralVerified===true&&e.brokerId===r.brokerId&&await tx.assertEvidenceVersions([{kind:'principal',key:r.evidenceKey,version:r.version}])===true;
 }
 async function issue(shortId,serverContext){
  if(!id(shortId))return null;
  try{
   const out=await adapter.transaction(async tx=>{
    const c=await policy.project(tx,shortId);if(!c)return null;
    const r=await resolveReferral(tx,serverContext);if(!await check(tx,r))return null;
    const now=clock();if(!Number.isSafeInteger(now)||now<0||now>Number.MAX_SAFE_INTEGER-ttl)return null;
    return {c,payload:{v:1,aud:'shorts-referral',shortId,brokerId:r.brokerId,evidenceKey:r.evidenceKey,version:r.version,issuedAt:now,expiresAt:now+ttl}};
   });
   if(!out||!policy.isFreshCandidate(out.c)||clock()>=out.payload.expiresAt)return null;
   const via=codec.seal(out.payload);if(!token(via))throw Error('codec-contract');
   const canonicalUrl='https://www.theleasingcompany.in/shorts/'+shortId;
   const shareUrl=canonicalUrl+'?via='+via;
   return {shortId,canonicalUrl,shareUrl,whatsappUrl:'https://wa.me/?text='+encodeURIComponent('Explore this commercial property video on The Leasing Company (TLC): '+shareUrl)};
  }catch{throw Error('shorts-referral-unavailable')}
 }
 async function redeem(shortId,via,serverContext){
  if(!id(shortId)||!token(via))return null;
  let p;try{p=codec.open(via)}catch{return null}
  const now=clock();
  if(!p||p.v!==1||p.aud!=='shorts-referral'||p.shortId!==shortId||!Number.isSafeInteger(now)||!Number.isSafeInteger(p.issuedAt)||!Number.isSafeInteger(p.expiresAt)||p.issuedAt<0||p.issuedAt>now||p.expiresAt!==p.issuedAt+ttl||now>=p.expiresAt)return null;
  const r={status:'verified',brokerId:p.brokerId,evidenceKey:p.evidenceKey,version:p.version};
  if(!validRef(r))return null;
  try{
   const out=await adapter.transaction(async tx=>{
    const c=await policy.project(tx,shortId);if(!c||!await check(tx,r))return null;
    const prior=await resolveReferral(tx,serverContext);
    // Preserve any existing trusted referral; never overwrite, merge or downgrade it.
    if(prior?.status!=='none'&&(!validRef(prior)||prior.brokerId!==r.brokerId||prior.evidenceKey!==r.evidenceKey||prior.version!==r.version||!await check(tx,prior)))return null;
    return {c,r};
   });
   return out&&policy.isFreshCandidate(out.c)&&clock()<p.expiresAt?Object.freeze({...out.r}):null;
  }catch{throw Error('shorts-referral-unavailable')}
 }
 return Object.freeze({issue,redeem});
}

export function createShortsVisitHandoff(commitBoundary){
 // Adapter owns one transaction, verified requester scope, fresh consent/evidence,
 // canonical target and idempotency receipt; never accept a caller-built plan.
 if(typeof commitBoundary!=='function')throw Error('invalid-visit-boundary');
 const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(x)&&!/\s/.test(x);
 async function submit(input,context){
  if(!input||typeof input!=='object'||Object.keys(input).some(k=>!['shortId','association','requestKey','contactConsent'].includes(k))||!id(input.shortId)||!id(input.requestKey)||input.contactConsent!==true||
  !input.association||Object.keys(input.association).some(k=>!['type','publicRef'].includes(k))||!['property','project'].includes(input.association.type)||!id(input.association.publicRef))return null;
  const command={shortId:input.shortId,association:{type:input.association.type,publicRef:input.association.publicRef},requestKey:input.requestKey,contactConsent:true};
  try{
   const r=await commitBoundary(command,context);
   if(!r||!id(r.receiptId)||r.requestKey!==command.requestKey||!['accepted','replayed'].includes(r.status))return null;
   return {receiptId:r.receiptId,status:r.status};
  }catch{throw Error('shorts-visit-unavailable')}
 }
 return Object.freeze({submit});
}
