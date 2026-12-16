import {eligibleOwnerClaim,type ClaimSnapshot} from './ownerClaimsPolicy.ts';
import type {ClaimActorSession} from './ownerClaimsTransaction.ts';
import type {PrivateClaimUpload} from './ownerClaimsIntake.ts';
export interface ReplacementRequest {propertyId:string;claimId:string;evidenceId:string;expectedPropertyVersion:number;expectedClaimVersion:number;expectedEvidenceVersion:number;uploadIds:string[]}
export interface ReplacementState {property:ClaimSnapshot['property'];claim:ClaimSnapshot['claim'];claimant:ClaimSnapshot['claimant'];sessionId:string;sessionActive:boolean;evidence:{id:string;claimId:string;propertyId:string;claimantId:string;version:number;status:string;visibility:string;uploads:{id:string;version:number}[]};uploads:PrivateClaimUpload[]}
const id=(v:unknown):v is string=>typeof v==='string'&&v.length>0&&v.length<=200&&v===v.trim();
const version=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0&&v<Number.MAX_SAFE_INTEGER;
const deny=(code:string)=>({ok:false as const,code});
const owner=(s:ClaimActorSession)=>s.principal.tokenVerified===true&&s.principal.role==='Property Owner'&&s.principal.status==='Active'&&id(s.principal.id)&&id(s.sessionId)&&version(s.authorityVersion);
export function parseReplacement(input:unknown):ReplacementRequest|null{
  if(!input||typeof input!=='object'||Array.isArray(input))return null;const p=input as Record<string,unknown>,keys=['propertyId','claimId','evidenceId','expectedPropertyVersion','expectedClaimVersion','expectedEvidenceVersion','uploadIds'];
  if(Object.keys(p).length!==keys.length||!keys.every(k=>Object.hasOwn(p,k))||!id(p.propertyId)||!id(p.claimId)||!id(p.evidenceId)||!version(p.expectedPropertyVersion)||!version(p.expectedClaimVersion)||!version(p.expectedEvidenceVersion)||!Array.isArray(p.uploadIds)||p.uploadIds.length<1||p.uploadIds.length>5||!p.uploadIds.every(id)||new Set(p.uploadIds).size!==p.uploadIds.length)return null;
  return {propertyId:p.propertyId,claimId:p.claimId,evidenceId:p.evidenceId,expectedPropertyVersion:p.expectedPropertyVersion,expectedClaimVersion:p.expectedClaimVersion,expectedEvidenceVersion:p.expectedEvidenceVersion,uploadIds:[...p.uploadIds]};
}
export function planReplacement(s:ClaimActorSession,input:unknown,state:ReplacementState){
  if(!owner(s))return deny('FORBIDDEN');const r=parseReplacement(input);if(!r)return deny('INVALID_REQUEST');const {property:p,claim:c,claimant:a,evidence:e,uploads:u}=state;
  if(a.id!==s.principal.id||a.version!==s.authorityVersion||state.sessionId!==s.sessionId||state.sessionActive!==true||c.claimantId!==a.id)return deny('FORBIDDEN');
  if(p.id!==r.propertyId||c.id!==r.claimId||c.propertyId!==p.id||e.id!==r.evidenceId||e.claimId!==c.id||e.propertyId!==p.id||e.claimantId!==a.id||!eligibleOwnerClaim(a,p))return deny('CLAIM_INELIGIBLE');
  if(p.version!==r.expectedPropertyVersion||c.version!==r.expectedClaimVersion||e.version!==r.expectedEvidenceVersion)return deny('STALE_VERSION');
  if(c.status!=='Pending Review'||e.visibility!=='Private'||!['Pending','Accepted','Rejected'].includes(e.status)||!Array.isArray(e.uploads))return deny('REPLACEMENT_UNAVAILABLE');
  if(!Array.isArray(u)||u.length!==r.uploadIds.length||new Set(u.map(x=>x.id)).size!==u.length||!r.uploadIds.every(x=>u.some(y=>y.id===x))||u.some(x=>x.accountId!==a.id||x.propertyId!==p.id||x.state!=='Ready'||x.visibility!=='Private'||x.inspection!=='Clean'||!version(x.version)||e.uploads.some(y=>y.id===x.id)))return deny('EVIDENCE_UNAVAILABLE');
  return {ok:true as const,plan:{claimId:c.id,propertyId:p.id,claimantId:a.id,sessionId:s.sessionId,expectedClaimantVersion:a.version,previousEvidenceId:e.id,previousEvidenceVersion:e.version,expectedPropertyVersion:p.version,expectedClaimVersion:c.version,nextClaimVersion:c.version+1,nextEvidenceVersion:e.version+1,uploads:u.map(x=>({id:x.id,version:x.version}))}};
}
export type ReplacementPlan=Extract<ReturnType<typeof planReplacement>,{ok:true}>['plan'];
export interface ReplacementTransaction {loadLocked(s:ClaimActorSession,r:ReplacementRequest):Promise<ReplacementState|null>;commitReplacement(p:ReplacementPlan):Promise<{evidenceId:string}|null>}
export interface ReplacementRepository {transaction<T>(work:(tx:ReplacementTransaction)=>Promise<T>):Promise<T>}
class Stale extends Error{}
export async function executeReplacement(repo:ReplacementRepository,s:ClaimActorSession,input:unknown){
  if(!owner(s))return deny('FORBIDDEN');const r=parseReplacement(input);if(!r)return deny('INVALID_REQUEST');
  try{return await repo.transaction(async tx=>{const state=await tx.loadLocked(s,r);if(!state)return deny('REPLACEMENT_UNAVAILABLE');const p=planReplacement(s,r,state);if(!p.ok)return p;const out=await tx.commitReplacement(p.plan);if(!out||!id(out.evidenceId))throw new Stale();return {ok:true as const,claimId:r.claimId,evidenceId:out.evidenceId,evidenceVersion:p.plan.nextEvidenceVersion,claimVersion:p.plan.nextClaimVersion,evidenceStatus:'Pending' as const};});}catch(e){return deny(e instanceof Stale?'STALE_VERSION':'REPLACEMENT_UNCONFIRMED');}
}
