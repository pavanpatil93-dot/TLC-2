import {createPublicShortsProjectionPolicy} from './tlcShortsPublicRead.mjs';

export function createShortsAccountLibrary(adapter,{clock=Date.now,resolveAccount}={}){
 // Isolated internal repository contract. Trusted session resolver is supplied
 // by the authorized host; neither account identifiers nor consent proofs come from clients.
 if(typeof adapter?.transaction!=='function'||typeof resolveAccount!=='function'||typeof clock!=='function')throw Error('invalid-library-adapter');
 const policy=createPublicShortsProjectionPolicy({clock});
 const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(x)&&!/\s/.test(x);
 const ver=x=>Number.isSafeInteger(x)&&x>0;
 const rev=x=>Number.isSafeInteger(x)&&x>=0&&x<Number.MAX_SAFE_INTEGER;
 const categories=['property-tour','project-tour','broker-showcase','developer-launch','market-update','investment-opportunity'];
 const exact=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
 const validCategories=x=>Array.isArray(x)&&x.length<=categories.length&&x.every(c=>categories.includes(c))&&new Set(x).size===x.length;
 const empty=()=>({revision:0,savedIds:[],preferences:{enabled:false,categories:[],consentRevision:null}});
 function validState(s){
  return exact(s,['revision','savedIds','preferences'])&&rev(s.revision)&&Array.isArray(s.savedIds)&&s.savedIds.length<=100&&s.savedIds.every(id)&&new Set(s.savedIds).size===s.savedIds.length&&
   exact(s.preferences,['enabled','categories','consentRevision'])&&validCategories(s.preferences.categories)&&
   (s.preferences.enabled===true?ver(s.preferences.consentRevision):s.preferences.enabled===false&&s.preferences.categories.length===0&&s.preferences.consentRevision===null);
 }
 const time=()=>{const n=clock();if(!Number.isSafeInteger(n)||n<0)throw Error('invalid-clock');return n};
 async function authorize(tx,context){
  const a=await resolveAccount(tx,context);
  if(!a||!id(a.accountId)||!id(a.evidenceKey)||!ver(a.version))return null;
  const e=await tx.readEvidence('principal',a.evidenceKey),now=time();
  if(!e||e.accountId!==a.accountId||e.version!==a.version||e.status!=='Active'||e.tokenVerified!==true||!Number.isSafeInteger(e.sessionExpiresAtMs)||now>=e.sessionExpiresAtMs||
   await tx.assertEvidenceVersions([{kind:'principal',key:a.evidenceKey,version:a.version}])!==true)return null;
  const consent=e.personalizationConsent===true&&e.consentPurpose==='shorts-personalization'&&ver(e.consentRevision)&&Number.isSafeInteger(e.consentValidUntilMs)&&now<e.consentValidUntilMs;
  return {accountId:a.accountId,evidenceKey:a.evidenceKey,version:a.version,sessionExpiresAtMs:e.sessionExpiresAtMs,consentRevision:consent?e.consentRevision:null,consentValidUntilMs:consent?e.consentValidUntilMs:null};
 }
 const sameAuth=(a,b)=>!!b&&a.accountId===b.accountId&&a.evidenceKey===b.evidenceKey&&a.version===b.version&&a.consentRevision===b.consentRevision&&a.sessionExpiresAtMs===b.sessionExpiresAtMs&&a.consentValidUntilMs===b.consentValidUntilMs;
 async function state(tx,a){const stored=await tx.readAccountLibrary(a.accountId),s=stored===null?empty():stored;if(!validState(s))throw Error('invalid-library-state');return {revision:s.revision,savedIds:[...s.savedIds],preferences:{...s.preferences,categories:[...s.preferences.categories]}}}
 const publicPrefs=(p,a)=>p.enabled&&p.consentRevision===a.consentRevision&&a.consentRevision!==null&&time()<a.consentValidUntilMs?{enabled:true,categories:[...p.categories]}:{enabled:false,categories:[]};
 async function read(context){
  try{
   const out=await adapter.transaction(async tx=>{
    const a=await authorize(tx,context);if(!a)return null;
    const s=await state(tx,a),items=[];
    // Stable lock order; all saved records bounded at 100. Never reveal withdrawn IDs.
    for(const shortId of [...s.savedIds].sort()){
     const candidate=await policy.project(tx,shortId);
     if(candidate)items.push(candidate);
    }
    const final=await authorize(tx,context);if(!sameAuth(a,final))return null;
    return {a:final,s,items};
   });
   if(!out||time()>=out.a.sessionExpiresAtMs)return null;
   const items=out.items.filter(policy.isFreshCandidate).map(c=>({...c.projection,category:c.category,playback:{mode:'external-link',url:c.projection.sourceUrl}}));
   return {revision:out.s.revision,items,unavailableCount:out.s.savedIds.length-items.length,preferences:publicPrefs(out.s.preferences,out.a)};
  }catch{throw Error('shorts-library-unavailable')}
 }
 async function mutate(input,context){
  const action=input?.action,keys=action==='save'||action==='remove'?['action','expectedRevision','shortId']:['clear-saves','disable-personalization','clear-library','purge-revoked-preferences'].includes(action)?['action','expectedRevision']:action==='set-preferences'?['action','expectedRevision','categories','consent']:null;
  if(!keys||!exact(input,keys)||!rev(input.expectedRevision)||(keys.includes('shortId')&&!id(input.shortId))||
   (action==='set-preferences'&&(input.consent!==true||!validCategories(input.categories))))return null;
  const cmd={action,expectedRevision:input.expectedRevision,shortId:input.shortId,categories:action==='set-preferences'?[...input.categories].sort():null};
  const run=()=>adapter.transaction(async tx=>{
   const a=await authorize(tx,context);if(!a)return null;
   const s=await state(tx,a);
   if(s.revision!==cmd.expectedRevision)return {status:'conflict',revision:s.revision};
   let candidate=null;
   const before=JSON.stringify([s.savedIds,s.preferences]);
   if(cmd.action==='save'){
    candidate=await policy.project(tx,cmd.shortId);if(!candidate)return null;
    if(!s.savedIds.includes(cmd.shortId)){
     if(s.savedIds.length>=100)return {status:'limit',revision:s.revision};
     s.savedIds.push(cmd.shortId);s.savedIds.sort();
    }
   }else if(cmd.action==='remove')s.savedIds=s.savedIds.filter(x=>x!==cmd.shortId);
   else if(cmd.action==='clear-saves')s.savedIds=[];
   else if(cmd.action==='disable-personalization')s.preferences={enabled:false,categories:[],consentRevision:null};
   else if(cmd.action==='clear-library'){
    // Delete content, retain only account-scoped monotonic revision to prevent
    // stale revision-zero requests resurrecting a deleted collection.
    s.savedIds=[];s.preferences={enabled:false,categories:[],consentRevision:null};
   }else if(cmd.action==='purge-revoked-preferences'){
    if(s.preferences.enabled&&(a.consentRevision===null||s.preferences.consentRevision!==a.consentRevision))s.preferences={enabled:false,categories:[],consentRevision:null};
   }
   else{
    if(a.consentRevision===null)return null;
    s.preferences={enabled:true,categories:cmd.categories,consentRevision:a.consentRevision};
   }
   const changed=before!==JSON.stringify([s.savedIds,s.preferences]);
   if(changed){
    const next=s.revision+1;if(!rev(next))throw Error('library-revision-overflow');
    if(await tx.compareAndSetAccountLibrary(a.accountId,s.revision,{...s,revision:next})!==true){const e=Error('serialization-conflict');e.code='serialization-conflict';throw e}
    s.revision=next;
   }
   const final=await authorize(tx,context);
   if(!sameAuth(a,final)||(candidate&&!policy.isFreshCandidate(candidate))){throw Error('library-evidence-changed')}
   return {status:changed?'updated':'unchanged',revision:s.revision};
  });
  for(let n=0;n<3;n++){
   try{return await run()}catch(e){if(e?.code==='serialization-conflict'&&n<2)continue;if(e?.message==='library-evidence-changed')return null;throw Error('shorts-library-unavailable')}
  }
  throw Error('shorts-library-unavailable');
 }
 return Object.freeze({read,mutate});
}
