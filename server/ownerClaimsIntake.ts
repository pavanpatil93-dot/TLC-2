import { eligibleOwnerClaim, type ClaimSnapshot } from './ownerClaimsPolicy.ts';
import type { ClaimActorSession } from './ownerClaimsTransaction.ts';

type OwnerAccount = ClaimSnapshot['claimant'];
export interface PrivateClaimUpload {
  id: string; accountId: string; propertyId: string; version: number;
  visibility: string; inspection: string; state: string;
}
export interface ClaimIntakeState {
  property: ClaimSnapshot['property']; claimant: OwnerAccount;
  sessionId: string; sessionActive: boolean; hasPendingClaim: boolean;
  uploads: readonly PrivateClaimUpload[];
}
export interface ClaimIntakeRequest { propertyId: string; expectedPropertyVersion: number; uploadIds: string[] }
const id = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 200 && v === v.trim();
const version = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 && v < Number.MAX_SAFE_INTEGER;
const deny = (code: string) => ({ok:false as const,code});
const activeOwner = (s: ClaimActorSession) => s.principal.tokenVerified === true && s.principal.role === 'Property Owner' && s.principal.status === 'Active' && id(s.principal.id) && id(s.sessionId) && version(s.authorityVersion);

/** Strict client input: no claimant ID, ownership status, URLs, review results or audit actor. */
export function parseClaimIntakeRequest(input: unknown): ClaimIntakeRequest | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const p = input as Record<string,unknown>;
  if (Object.keys(p).length !== 3 || !Object.keys(p).every(k=>['propertyId','expectedPropertyVersion','uploadIds'].includes(k))) return null;
  if (!id(p.propertyId) || !version(p.expectedPropertyVersion) || !Array.isArray(p.uploadIds) || p.uploadIds.length < 1 || p.uploadIds.length > 5 || !p.uploadIds.every(id) || new Set(p.uploadIds).size !== p.uploadIds.length) return null;
  return {propertyId:p.propertyId,expectedPropertyVersion:p.expectedPropertyVersion,uploadIds:[...p.uploadIds]};
}

/** All state must be locked server-side, including inspection results; never accept uploaded metadata from request JSON. */
export function planClaimIntake(session: ClaimActorSession, request: ClaimIntakeRequest, state: ClaimIntakeState) {
  if (!parseClaimIntakeRequest(request)) return deny('INVALID_REQUEST');
  const {property,claimant,uploads} = state;
  if (!activeOwner(session) || state.sessionActive !== true || state.sessionId !== session.sessionId || claimant.id !== session.principal.id || claimant.version !== session.authorityVersion) return deny('FORBIDDEN');
  if (property.id !== request.propertyId || !eligibleOwnerClaim(claimant,property)) return deny('CLAIM_INELIGIBLE');
  if (property.version !== request.expectedPropertyVersion) return deny('STALE_VERSION');
  if (state.hasPendingClaim !== false) return deny('CLAIM_ALREADY_PENDING');
  if (uploads.length !== request.uploadIds.length || new Set(uploads.map(u=>u.id)).size !== uploads.length || !request.uploadIds.every(v=>uploads.some(u=>u.id===v))) return deny('EVIDENCE_UNAVAILABLE');
  if (uploads.some(u=>u.accountId!==claimant.id || u.propertyId!==property.id || !version(u.version) || u.visibility!=='Private' || u.inspection!=='Clean' || u.state!=='Ready')) return deny('EVIDENCE_UNAVAILABLE');
  return {ok:true as const,plan:{propertyId:property.id,claimantId:claimant.id,sessionId:session.sessionId,expectedPropertyVersion:property.version,expectedClaimantVersion:claimant.version,
    uploads:uploads.map(u=>({id:u.id,version:u.version})),claimStatus:'Pending Review' as const,evidenceStatus:'Pending' as const,evidenceVisibility:'Private' as const,
    audit:{action:'OWNER_CLAIM_REQUESTED' as const,actorId:claimant.id,propertyId:property.id}}};
}
export type ClaimIntakePlan = Extract<ReturnType<typeof planClaimIntake>,{ok:true}>['plan'];
export interface ClaimIntakeTransaction {
  /** Lock canonical property, account, session, duplicate guard and exact private upload rows. */
  loadLocked(session:ClaimActorSession,request:ClaimIntakeRequest):Promise<ClaimIntakeState|null>;
  /** Allocate claim and evidence-bundle IDs server-side. Recheck all locked versions/authority.
   * Enforce unique pending (property, claimant) and single-use upload IDs in durable storage.
   * Insert pending claim + pending private bundle + audit and consume uploads atomically, or none.
   * Never modify property ownership, public inventory or original submission provenance. */
  commitPending(plan:ClaimIntakePlan):Promise<{status:'created';claimId:string}|{status:'duplicate'|'stale'}>;
}
export interface ClaimIntakeRepository {
  /** Atomic transaction; throw on rollback or ambiguous commit. No automatic retries. */
  transaction<T>(work:(tx:ClaimIntakeTransaction)=>Promise<T>):Promise<T>;
}
class IntakeAbort extends Error { readonly code:string; constructor(code:string){super(code);this.code=code;} }
export async function executeClaimIntake(repo:ClaimIntakeRepository,session:ClaimActorSession,input:unknown) {
  if (!activeOwner(session)) return deny('FORBIDDEN');
  const request=parseClaimIntakeRequest(input);
  if (!request) return deny('INVALID_REQUEST');
  try {
    return await repo.transaction(async tx=>{
      const state=await tx.loadLocked(session,request);
      if (!state) return deny('CLAIM_INELIGIBLE');
      const planned=planClaimIntake(session,request,state);
      if (!planned.ok) return planned;
      const result=await tx.commitPending(planned.plan);
      if (result.status==='duplicate') throw new IntakeAbort('CLAIM_ALREADY_PENDING');
      if (result.status!=='created') throw new IntakeAbort('STALE_VERSION');
      if (!id(result.claimId)) throw Error('Invalid committed claim identity');
      return {ok:true as const,claimId:result.claimId,status:'Pending Review' as const};
    });
  } catch(err) { return deny(err instanceof IntakeAbort ? err.code : 'CLAIM_UNCONFIRMED'); }
}
export interface ClaimStatusRow { id:string; propertyId:string; claimantId:string; status:string; evidenceStatus:string }
/** Use only after fresh server session/authority validation; repository must also scope its read to the claimant. */
export function selectClaimantStatuses(session:ClaimActorSession,rows:readonly ClaimStatusRow[]) {
  if (!activeOwner(session)) return [];
  return rows.filter(r=>r.claimantId===session.principal.id && id(r.id) && id(r.propertyId) && ['Pending Review','Approved','Rejected'].includes(r.status) && ['Pending','Accepted','Rejected'].includes(r.evidenceStatus)).map(r=>({id:r.id,propertyId:r.propertyId,status:r.status,evidenceStatus:r.evidenceStatus}));
}
