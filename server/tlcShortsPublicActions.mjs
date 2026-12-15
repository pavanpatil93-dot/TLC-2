import {parseShortUrl} from './tlcShortsIdentity.mjs';
import {createPublicShortsProjectionPolicy} from './tlcShortsPublicRead.mjs';

// TLC-SHORTS-001 P2 cycle 04, independent action adapter.
export function createShortsPublicActions(adapter,{clock=Date.now}={}){
  // Server-only, read-only, no provider requests or route registration. The
  // projection and extra evidence reads share one locked transaction.
  if(typeof adapter?.transaction!=='function'||typeof clock!=='function')throw Error('invalid-actions-adapter');
  const policy=createPublicShortsProjectionPolicy({clock});
  const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(x)&&!/\s/.test(x);
  const types=new Set(['property','project','broker','developer']);
  async function perform(shortId,action){
    if(!id(shortId))return null;
    try{
      const result=await adapter.transaction(async tx=>{
        const candidate=await policy.project(tx,shortId);
        if(!candidate)return null;
        const value=await action(tx,candidate.projection);
        if(!value||!policy.isFreshCandidate(candidate))return null;
        return {candidate,value};
      });
      return result&&policy.isFreshCandidate(result.candidate)?result.value:null;
    }catch{throw Error('public-shorts-action-unavailable')}
  }
  async function resolvePlayback(shortId,{consent=false}={}){
    // Consent is a per-action preference, not proof of provider permission.
    // No iframe construction or player mounting occurs in this service.
    return perform(shortId,async(tx,p)=>{
      const parsed=parseShortUrl(p.sourceUrl);
      if(parsed.status!=='recognized'||parsed.canonicalUrl!==p.sourceUrl||parsed.provider!==p.provider)return null;
      const fallback={mode:'external-link',provider:p.provider,url:p.sourceUrl};
      if(consent!==true||p.provider!=='youtube')return fallback;
      const rights=await tx.readEvidence('rights',parsed.identityKey);
      if(!rights||rights.identityKey!==parsed.identityKey||rights.embedPermissionVerified!==true||rights.embedAvailable!==true)return fallback;
      if(!Number.isSafeInteger(rights.version)||rights.version<1||await tx.assertEvidenceVersions([{kind:'rights',key:parsed.identityKey,version:rights.version}])!==true)return null;
      // Only generate the fixed provider descriptor from the canonical ID.
      // No autoplay, raw HTML, user iframe URL, query parameters or tracking.
      return {mode:'consent-gated-youtube-embed',provider:'youtube',embedUrl:'https://www.youtube-nocookie.com/embed/'+parsed.contentId,fallbackUrl:p.sourceUrl};
    });
  }
  async function resolveAssociation(shortId,selection){
    if(!selection||!types.has(selection.type)||!id(selection.publicRef)||Object.keys(selection).some(k=>!['type','publicRef'].includes(k)))return null;
    // Capture primitive request values before awaiting.
    const {type,publicRef}=selection;
    return perform(shortId,async(tx,p)=>{
      if(!p.associations.some(a=>a.type===type&&a.publicRef===publicRef))return null;
      // Profiles currently lack a verified public route convention. Return
      // only a validated typed reference for a future authorized resolver.
      if(type==='broker'||type==='developer')return {kind:'public-reference',type,publicRef};
      const record=await tx.readVideo(shortId);
      if(!record||record.id!==shortId||!Array.isArray(record.associations))return null;
      for(const a of record.associations){
        if(a.type!==type)continue;
        const key=JSON.stringify([a.type,a.id,record.submitterId]),e=await tx.readEvidence('entity',key);
        if(e?.publicRef!==publicRef)continue;
        if(e.version!==a.evidenceVersion||e.type!==type||e.id!==a.id||e.actorId!==record.submitterId||e.portfolio!=='Commercial'||e.canonical!==true||e.canAssociate!==true||e.publicEligible!==true)return null;
        // Explicit, versioned route evidence is required. No private ID or
        // publicRef fallback, arbitrary URL, referral token or path injection.
        const slug=e.publicRouteSlug;
        if(e.publicRouteVerified!==true||!id(slug)||slug===record.submitterId||slug===record.reviewerId||(type==='property'&&slug!==slug.toLowerCase()))return null;
        if(await tx.assertEvidenceVersions([{kind:'entity',key,version:e.version}])!==true)return null;
        return {kind:'canonical-path',type,publicRef,path:(type==='property'?'/properties/':'/projects/')+slug};
      }
      return null;
    });
  }
  return Object.freeze({resolvePlayback,resolveAssociation});
}
