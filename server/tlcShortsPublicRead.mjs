import {parseShortUrl} from './tlcShortsIdentity.mjs';

// TLC-SHORTS-001 P1 cycle 04. Isolated public read boundary.
export function createPublicShortsProjectionPolicy({clock=Date.now}={}){
  // Internal read-only policy. No network calls, cache or mutation.
  // The adapter must return a single coherent locked/serializable snapshot and resolve
  // only after commit. Evidence is maintained by trusted server processes, never clients.
  const validId=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(x);
  const version=x=>Number.isSafeInteger(x)&&x>0;
  const types=new Set(['property','project','broker','developer']);
  const bases=new Set(['TLC Field Team Verified','Owner Authorized','Developer Official Asset','Broker Submitted (Restricted)']);
  const fresh=(e,now)=>Number.isSafeInteger(now)&&Number.isSafeInteger(e?.checkedAtMs)&&Number.isSafeInteger(e?.validUntilMs)&&e.checkedAtMs>=0&&e.checkedAtMs<=now&&now<e.validUntilMs;
  const active=p=>p?.status==='Active'&&p.tokenVerified===true&&version(p.version)&&(
    (['Admin','Super Administrator'].includes(p.role)&&['Commercial','All Businesses'].includes(p.division))||
    (['Property Owner','Broker','Developer'].includes(p.role)&&['Commercial','External Portal'].includes(p.division)));
  if(typeof clock!=='function')throw Error('invalid-clock');
  const isFreshCandidate=candidate=>Boolean(candidate&&candidate.windows.every(e=>fresh(e,clock())));
  async function project(tx,id){
    if(!validId(id))return null;
    const r=await tx.readVideo(id);
    if(!r||r.id!==id||!version(r.version)||r.reviewStatus!=='Approved'||r.publicationStatus!=='Published'||!validId(r.submitterId)||!validId(r.reviewerId)||r.reviewerId===r.submitterId)return null;
    // Stored canonical identity must still be exact; never return user-supplied URL or HTML.
    const parsed=parseShortUrl(r.canonicalUrl);
    if(parsed.status!=='recognized'||parsed.canonicalUrl!==r.canonicalUrl||parsed.provider!==r.provider||parsed.contentId!==r.contentId||parsed.identityKey!==r.identityKey)return null;
    if(!Array.isArray(r.associations)||r.associations.length<1||r.associations.length>25)return null;
    const refs=[],windows=[],seen=new Set(),publicSeen=new Set(),links=[];
    const read=async(kind,key)=>{
      const e=await tx.readEvidence(kind,key);
      if(!e||!version(e.version))return null;
      refs.push({kind,key,version:e.version});return e;
    };
    const principal=await read('principal',r.submitterId);
    if(!active(principal)||principal.id!==r.submitterId)return null;
    // A revoked submitter, changed association or stale rights hides the whole video.
    // The historical reviewer need not retain a current admin role: approval history
    // is immutable evidence, not a live user session.
    const rights=await read('rights',r.identityKey),approved=r.rightsEvidence;
    if(!rights||!approved||!validId(rights.evidenceId)||rights.identityKey!==r.identityKey||
      rights.evidenceId!==approved.evidenceId||rights.version!==approved.version||rights.basis!==approved.basis||!bases.has(rights.basis)||
      rights.permissionVerified!==true||rights.sourceAvailable!==true||rights.shortFormatVerified!==true||!fresh(rights,clock()))return null;
    windows.push({checkedAtMs:rights.checkedAtMs,validUntilMs:rights.validUntilMs});
    for(const a of r.associations){
      if(!a||!types.has(a.type)||!validId(a.id)||!version(a.evidenceVersion))return null;
      const key=JSON.stringify([a.type,a.id,r.submitterId]);
      if(seen.has(key))return null;seen.add(key);
      const e=await read('entity',key);
      if(!e||e.type!==a.type||e.id!==a.id||e.actorId!==r.submitterId||e.version!==a.evidenceVersion||e.portfolio!=='Commercial'||e.canonical!==true||e.canAssociate!==true||e.publicEligible!==true||!fresh(e,clock()))return null;
      // The evidence source supplies an explicit public-safe reference, never
      // fall back to an internal property/account ID, URL, name or contact.
      if(!validId(e.publicRef)||[r.submitterId,r.reviewerId,a.id].includes(e.publicRef))return null;
      const publicKey=JSON.stringify([a.type,e.publicRef]);
      if(publicSeen.has(publicKey))return null;publicSeen.add(publicKey);
      links.push({type:a.type,publicRef:e.publicRef});
      windows.push({checkedAtMs:e.checkedAtMs,validUntilMs:e.validUntilMs});
    }
    if(await tx.assertEvidenceVersions(refs)!==true||!windows.every(e=>fresh(e,clock())))return null;
    // id must be a server-allocated opaque public Short key before runtime use.
    // No raw provider metadata, creator contact, account ID, rights or unit fields.
    return {projection:{shortId:id,provider:parsed.provider,sourceUrl:parsed.canonicalUrl,associations:links},windows,category:typeof rights.commercialCategory==='string'&&['property-tour','project-tour','broker-showcase','developer-launch','market-update','investment-opportunity'].includes(rights.commercialCategory)?rights.commercialCategory:null};
  }
  return Object.freeze({project,isFreshCandidate});
}
export function createPublicShortsReader(adapter,{clock=Date.now}={}){
  if(typeof adapter?.transaction!=='function'||typeof clock!=='function')throw Error('invalid-read-adapter');
  const policy=createPublicShortsProjectionPolicy({clock});
  async function getPublicShort(id){
    if(typeof id!=='string'||!/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(id))return null;
    try{
      const candidate=await adapter.transaction(tx=>policy.project(tx,id));
      return policy.isFreshCandidate(candidate)?candidate.projection:null;
    }catch{throw Error('public-shorts-read-unavailable')}
  }
  return Object.freeze({getPublicShort});
}
