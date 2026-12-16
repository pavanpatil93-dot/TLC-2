import { eligibleOwnerClaim, type ClaimSnapshot } from './ownerClaimsPolicy.ts';
import type { ClaimActorSession, ClaimAuthority } from './ownerClaimsTransaction.ts';
import type { PrivateClaimUpload } from './ownerClaimsIntake.ts';

export interface EvidenceReviewRequest {
  propertyId:string; claimId:string; evidenceId:string;
  expectedPropertyVersion:number; expectedClaimVersion:number; expectedClaimantVersion:number; expectedEvidenceVersion:number;
  outcome:'Accepted'|'Rejected'; reason:string;
}
type UploadRef={id:string;version:number};
export interface EvidenceReviewState {
  property:ClaimSnapshot['property']; claim:ClaimSnapshot['claim']; claimant:ClaimSnapshot['claimant'];
  reviewer:ClaimAuthority & {sessionId:string;sessionActive:boolean};
  evidence:{id:string;claimId:string;propertyId:string;claimantId:string;version:number;visibility:string;status:string;originVersion?:number;uploads:UploadRef[]};
  intakeAudit:{action:string;actorId:string;claimId:string;propertyId:string;evidenceId:string;expectedPropertyVersion:number;uploadIds:string[];uploads:UploadRef[];nextClaimVersion?:number;nextEvidenceVersion?:number};
  consumedUploads:PrivateClaimUpload[];
}
const validId=(v:unknown):v is string=>typeof v==='string'&&v.length>0&&v.length<=200&&v===v.trim();
const validVersion=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0&&v<Number.MAX_SAFE_INTEGER;
const deny=(code:string)=>({ok:false as const,code});
const staff=(s:ClaimActorSession)=>s.principal.tokenVerified===true&&s.principal.status==='Active'&&['Admin','Super Administrator'].includes(s.principal.role)&&validId(s.principal.id)&&validId(s.sessionId)&&validVersion(s.authorityVersion);
export function parseEvidenceReview(input:unknown):EvidenceReviewRequest|null {
  if(!input||typeof input!=='object'||Array.isArray(input))return null;
  const p=input as Record<string,unknown>,keys=['propertyId','claimId','evidenceId','expectedPropertyVersion','expectedClaimVersion','expectedClaimantVersion','expectedEvidenceVersion','outcome','reason'];
  if(Object.keys(p).length!==keys.length||!keys.every(k=>Object.hasOwn(p,k)))return null;
  if(!validId(p.propertyId)||!validId(p.claimId)||!validId(p.evidenceId)||!validVersion(p.expectedPropertyVersion)||!validVersion(p.expectedClaimVersion)||!validVersion(p.expectedClaimantVersion)||!validVersion(p.expectedEvidenceVersion)||(p.outcome!=='Accepted'&&p.outcome!=='Rejected')||typeof p.reason!=='string'||!p.reason.trim()||p.reason.length>500)return null;
  return {propertyId:p.propertyId,claimId:p.claimId,evidenceId:p.evidenceId,expectedPropertyVersion:p.expectedPropertyVersion,expectedClaimVersion:p.expectedClaimVersion,expectedClaimantVersion:p.expectedClaimantVersion,expectedEvidenceVersion:p.expectedEvidenceVersion,outcome:p.outcome,reason:p.reason.trim()};
}
/** Review metadata is trusted repository state; never accept reviewer or evidence content from request JSON. */
export function planEvidenceReview(s:ClaimActorSession,input:unknown,state:EvidenceReviewState){
  if(!staff(s))return deny('FORBIDDEN');const r=parseEvidenceReview(input);if(!r)return deny('INVALID_REQUEST');
  const {property:p,claim:c,claimant:a,reviewer:v,evidence:e,intakeAudit:i,consumedUploads:u}=state;
  if(v.id!==s.principal.id||v.id===a.id||v.role!==s.principal.role||v.status!=='Active'||v.tokenVerified!==true||v.canReview!==true||v.sessionActive!==true||v.sessionId!==s.sessionId||v.version!==s.authorityVersion)return deny('FORBIDDEN');
  if(p.id!==r.propertyId||c.id!==r.claimId||e.id!==r.evidenceId||c.propertyId!==p.id||c.claimantId!==a.id||e.claimId!==c.id||e.propertyId!==p.id||e.claimantId!==a.id||p.canonical!==true||p.portfolio!=='Commercial')return deny('IDENTITY_MISMATCH');
  if(!eligibleOwnerClaim(a,p))return deny('CLAIM_INELIGIBLE');
  if(p.version!==r.expectedPropertyVersion||c.version!==r.expectedClaimVersion||a.version!==r.expectedClaimantVersion||e.version!==r.expectedEvidenceVersion)return deny('STALE_VERSION');
  if(c.status!=='Pending Review'||e.status!=='Pending'||e.visibility!=='Private')return deny('REVIEW_NOT_PENDING');
  if(!i||(e.originVersion===undefined ? i.action!=='OWNER_CLAIM_REQUESTED' : (!validVersion(e.originVersion)||e.originVersion!==e.version||i.action!=='OWNER_CLAIM_EVIDENCE_REPLACED'||i.nextEvidenceVersion!==e.originVersion||i.nextClaimVersion!==c.version))||i.actorId!==a.id||i.claimId!==c.id||i.propertyId!==p.id||i.evidenceId!==e.id||i.expectedPropertyVersion!==p.version)return deny('EVIDENCE_INVALID');
  if(!Array.isArray(e.uploads)||!Array.isArray(i.uploads)||!Array.isArray(i.uploadIds)||!Array.isArray(u)||e.uploads.length<1||e.uploads.length>5)return deny('EVIDENCE_INVALID');
  const ids=e.uploads.map(x=>x?.id),exact=(xs:unknown[])=>xs.length===ids.length&&new Set(xs).size===ids.length&&ids.every(id=>xs.includes(id));
  if(!ids.every(validId)||new Set(ids).size!==ids.length||!exact(i.uploadIds)||!exact(i.uploads.map(x=>x?.id))||!exact(u.map(x=>x?.id)))return deny('EVIDENCE_INVALID');
  for(const ref of e.uploads){const stored=u.find(x=>x.id===ref.id);if(!validVersion(ref.version)||!i.uploads.some(x=>x.id===ref.id&&x.version===ref.version)||!stored||stored.accountId!==a.id||stored.propertyId!==p.id||stored.version!==ref.version+1||stored.visibility!=='Private'||stored.inspection!=='Clean'||stored.state!=='Consumed')return deny('EVIDENCE_INVALID');}
  return {ok:true as const,plan:{propertyId:p.id,claimId:c.id,claimantId:a.id,evidenceId:e.id,reviewerId:v.id,reviewerSessionId:s.sessionId,reviewedReviewerVersion:v.version,reviewedPropertyVersion:p.version,reviewedClaimVersion:c.version,expectedClaimantVersion:a.version,expectedEvidenceVersion:e.version,nextEvidenceVersion:e.version+1,outcome:r.outcome,reason:r.reason,uploads:e.uploads.map(x=>({id:x.id,version:x.version}))}};
}
export type EvidenceReviewPlan=Extract<ReturnType<typeof planEvidenceReview>,{ok:true}>['plan'];
export interface EvidenceReviewTransaction {
  loadLocked(s:ClaimActorSession,r:EvidenceReviewRequest):Promise<EvidenceReviewState|null>;
  /** Re-plan under locks, update only private evidence revision, and append audit atomically. */
  commitReview(plan:EvidenceReviewPlan):Promise<boolean>;
}
export interface EvidenceReviewRepository {transaction<T>(work:(tx:EvidenceReviewTransaction)=>Promise<T>):Promise<T>}
class StaleReview extends Error{}
export async function executeEvidenceReview(repo:EvidenceReviewRepository,s:ClaimActorSession,input:unknown){
  if(!staff(s))return deny('FORBIDDEN');const r=parseEvidenceReview(input);if(!r)return deny('INVALID_REQUEST');
  try{return await repo.transaction(async tx=>{const state=await tx.loadLocked(s,r);if(!state)return deny('REVIEW_UNAVAILABLE');const result=planEvidenceReview(s,r,state);if(!result.ok)return result;if(!await tx.commitReview(result.plan))throw new StaleReview();return {ok:true as const,claimId:r.claimId,evidenceStatus:result.plan.outcome,evidenceVersion:result.plan.nextEvidenceVersion};});}catch(e){return deny(e instanceof StaleReview?'STALE_VERSION':'REVIEW_UNCONFIRMED');}
}
