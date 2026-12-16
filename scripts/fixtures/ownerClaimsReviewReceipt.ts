import {planEvidenceReview,parseEvidenceReview,type EvidenceReviewState,type EvidenceReviewRequest} from '../../server/ownerClaimsReview.ts';
import type {ClaimActorSession,ClaimAuthority,LockedClaimState} from '../../server/ownerClaimsTransaction.ts';
import type {FixtureClient,FixturePool} from './ownerClaimsPostgres.ts';

type ReviewedEvidence=EvidenceReviewState['evidence'] & {reviewerId:string;reviewedReviewerVersion:number;reviewedPropertyVersion:number;reviewedClaimVersion:number};
export interface ReviewReceiptState extends Omit<EvidenceReviewState,'reviewer'|'evidence'> {
  evidence:ReviewedEvidence; reviewer:ClaimAuthority; reviewAudit:Record<string,unknown>;
}
/** Reconstruct the historic pending review against current locked metadata. Historic session ID
 * is a receipt binding, not a live session assertion. Current reviewer authority is mandatory. */
export function verifyReviewReceipt(state:ReviewReceiptState,requested?:EvidenceReviewRequest):boolean{
  try{
    const {reviewAudit:a,evidence:e,reviewer:v}=state;
    if(!a||a.action!=='OWNER_CLAIM_EVIDENCE_REVIEWED'||e.reviewerId!==v.id||e.reviewedReviewerVersion!==v.version||e.reviewedPropertyVersion!==state.property.version||e.reviewedClaimVersion!==state.claim.version||e.version!==a.nextEvidenceVersion||e.status!==a.outcome||typeof a.reviewerSessionId!=='string')return false;
    const r=parseEvidenceReview({propertyId:a.propertyId,claimId:a.claimId,evidenceId:a.evidenceId,expectedPropertyVersion:a.reviewedPropertyVersion,expectedClaimVersion:a.reviewedClaimVersion,expectedClaimantVersion:a.expectedClaimantVersion,expectedEvidenceVersion:a.expectedEvidenceVersion,outcome:a.outcome,reason:a.reason});
    if(!r||r.expectedEvidenceVersion+1!==e.version)return false;
    if(requested&&!Object.keys(r).every(k=>r[k as keyof EvidenceReviewRequest]===requested[k as keyof EvidenceReviewRequest]))return false;
    const session={principal:v,sessionId:a.reviewerSessionId,authorityVersion:v.version};
    const result=planEvidenceReview(session,r,{...state,evidence:{...e,status:'Pending',version:r.expectedEvidenceVersion},reviewer:{...v,sessionId:session.sessionId,sessionActive:true}});
    if(!result.ok)return false;
    const {uploads,...fields}=result.plan;
    if(!Object.entries(fields).every(([k,value])=>a[k]===value)||!Array.isArray(a.uploads)||a.uploads.length!==uploads.length)return false;
    return uploads.every(u=>a.uploads instanceof Array&&a.uploads.filter(x=>x?.id===u.id&&x?.version===u.version).length===1);
  }catch{return false;}
}
/** Approval path: existing property/claim/evidence/authority locks held; lock consumed uploads too. */
export async function hasLockedReviewReceipt(c:FixtureClient,s:LockedClaimState):Promise<boolean>{
  const {property,claim,claimant,evidence}=s.snapshot;
  if(!evidence||!s.reviewer||evidence.status!=='Accepted')return false;
  const audit=await c.query('SELECT payload FROM owner_claim_fixture.review_audit WHERE claim_id=$1 AND evidence_version=$2 AND property_id=$3 AND reviewer_id=$4',[claim.id,evidence.version,property.id,s.reviewer.id]);
  const origin=(evidence as ReviewedEvidence).originVersion;
  const intake=origin===undefined?await c.query('SELECT payload FROM owner_claim_fixture.intake_audit WHERE claim_id=$1 AND property_id=$2 AND actor_id=$3',[claim.id,property.id,claimant.id]):await c.query("SELECT receipt AS payload FROM owner_claim_fixture.replacement_history WHERE claim_id=$1 AND property_id=$2 AND claimant_id=$3 AND evidence_version=$4 AND evidence_id=$5 AND previous_payload->>'id'=receipt->>'previousEvidenceId' AND previous_payload->'version'=receipt->'previousEvidenceVersion'",[claim.id,property.id,claimant.id,origin,evidence.id]);
  const uploads=origin===undefined?await c.query('SELECT payload FROM owner_claim_fixture.claim_uploads WHERE consumed_claim_id=$1 AND property_id=$2 AND account_id=$3 ORDER BY id FOR UPDATE',[claim.id,property.id,claimant.id]):await c.query("SELECT payload FROM owner_claim_fixture.claim_uploads WHERE consumed_claim_id=$1 AND property_id=$2 AND account_id=$3 AND payload->>'consumedEvidenceId'=$4 ORDER BY id FOR UPDATE",[claim.id,property.id,claimant.id,evidence.id]);
  if(audit.rows.length!==1||intake.rows.length!==1)return false;
  return verifyReviewReceipt({property,claim,claimant,evidence:evidence as ReviewedEvidence,reviewer:s.reviewer,reviewAudit:audit.rows[0].payload as ReviewReceiptState['reviewAudit'],intakeAudit:intake.rows[0].payload as ReviewReceiptState['intakeAudit'],consumedUploads:uploads.rows.map(x=>x.payload as ReviewReceiptState['consumedUploads'][number])});
}
/** Read-only current-session acknowledgement recovery, not a retry. Pending claim only. */
export async function reconcileFixtureReview(pool:FixturePool,s:ClaimActorSession,input:unknown){
  const denied={ok:false as const,code:'REVIEW_UNCONFIRMED' as const};const r=parseEvidenceReview(input);
  if(!r||s.principal.tokenVerified!==true||s.principal.status!=='Active'||!['Admin','Super Administrator'].includes(s.principal.role)||!s.principal.id.trim()||!s.sessionId.trim()||!Number.isSafeInteger(s.authorityVersion)||s.authorityVersion<0)return denied;
  let c:FixtureClient|undefined;let destroy=false;
  try{c=await pool.connect();if((await c.query('SELECT current_database() AS name')).rows[0]?.name!=='tlc_owner_claim_fixture')return denied;
    const result=await c.query(`SELECT p.payload AS property,c.payload AS claim,o.payload AS claimant,e.payload AS evidence,v.payload AS reviewer,a.payload AS "reviewAudit",CASE WHEN e.payload ? 'originVersion' THEN h.receipt ELSE i.payload END AS "intakeAudit",
      (SELECT COALESCE(jsonb_agg(u.payload ORDER BY u.id),'[]'::jsonb) FROM owner_claim_fixture.claim_uploads u WHERE u.consumed_claim_id=c.id AND u.property_id=c.property_id AND u.account_id=c.claimant_id AND (NOT(e.payload ? 'originVersion') OR u.payload->>'consumedEvidenceId'=e.payload->>'id')) AS "consumedUploads"
      FROM owner_claim_fixture.review_audit a JOIN owner_claim_fixture.claims c ON c.id=a.claim_id AND c.property_id=a.property_id
      JOIN owner_claim_fixture.properties p ON p.id=c.property_id JOIN owner_claim_fixture.authorities o ON o.id=c.claimant_id
      JOIN owner_claim_fixture.evidence e ON e.claim_id=c.id LEFT JOIN owner_claim_fixture.intake_audit i ON i.claim_id=c.id AND i.property_id=c.property_id AND i.actor_id=c.claimant_id
      LEFT JOIN owner_claim_fixture.replacement_history h ON h.claim_id=c.id AND h.property_id=c.property_id AND h.claimant_id=c.claimant_id AND h.evidence_version=(e.payload->>'originVersion')::bigint AND h.evidence_id=e.payload->>'id' AND h.previous_payload->>'id'=h.receipt->>'previousEvidenceId' AND h.previous_payload->'version'=h.receipt->'previousEvidenceVersion'
      JOIN owner_claim_fixture.authorities v ON v.id=a.reviewer_id JOIN owner_claim_fixture.sessions s ON s.account_id=v.id AND s.id=$2
      WHERE v.id=$1 AND v.payload->>'id'=v.id AND v.payload->>'role'=$3 AND v.payload->>'status'='Active' AND v.payload->'tokenVerified'='true'::jsonb AND v.payload->'canReview'='true'::jsonb AND (v.payload->>'version')::bigint=$4
      AND s.payload->>'id'=s.id AND s.payload->>'accountId'=v.id AND s.payload->'active'='true'::jsonb AND c.id=$5 AND c.property_id=$6 AND a.evidence_version=$7`,[s.principal.id,s.sessionId,s.principal.role,s.authorityVersion,r.claimId,r.propertyId,r.expectedEvidenceVersion+1]);
    if(result.rows.length!==1||!verifyReviewReceipt(result.rows[0] as unknown as ReviewReceiptState,r))return denied;
    return {ok:true as const,claimId:r.claimId,evidenceStatus:r.outcome,evidenceVersion:r.expectedEvidenceVersion+1};
  }catch{destroy=true;return denied;}finally{c?.release(destroy);}
}
