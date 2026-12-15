import {planEvidenceReview,type EvidenceReviewRepository,type EvidenceReviewTransaction,type EvidenceReviewState,type EvidenceReviewRequest} from '../../server/ownerClaimsReview.ts';
import type {ClaimActorSession,ClaimAuthority} from '../../server/ownerClaimsTransaction.ts';
import type {FixtureClient,FixturePool} from './ownerClaimsPostgres.ts';
// Detached synthetic fixture only; never connect to a live database.
async function load(c:FixtureClient,s:ClaimActorSession,r:EvidenceReviewRequest):Promise<EvidenceReviewState|null>{
  const property=(await c.query('SELECT payload FROM owner_claim_fixture.properties WHERE id=$1 FOR UPDATE',[r.propertyId])).rows[0]?.payload as EvidenceReviewState['property']|undefined;
  const claim=(await c.query('SELECT payload FROM owner_claim_fixture.claims WHERE id=$1 AND property_id=$2 FOR UPDATE',[r.claimId,r.propertyId])).rows[0]?.payload as EvidenceReviewState['claim']|undefined;
  if(!property||!claim)return null;
  const evidence=(await c.query('SELECT payload FROM owner_claim_fixture.evidence WHERE claim_id=$1 FOR UPDATE',[r.claimId])).rows[0]?.payload as EvidenceReviewState['evidence']|undefined;
  const ids=[...new Set([s.principal.id,claim.claimantId])].sort();
  const accounts=new Map((await c.query('SELECT id,payload FROM owner_claim_fixture.authorities WHERE id=ANY($1::text[]) ORDER BY id FOR UPDATE',[ids])).rows.map(x=>[x.id,x.payload as ClaimAuthority]));
  const reviewer=accounts.get(s.principal.id),claimant=accounts.get(claim.claimantId);
  const session=(await c.query('SELECT payload FROM owner_claim_fixture.sessions WHERE id=$1 AND account_id=$2 FOR UPDATE',[s.sessionId,s.principal.id])).rows[0]?.payload as {id:string;accountId:string;active:boolean}|undefined;
  const intakeAudit=(evidence?.originVersion===undefined?await c.query('SELECT payload FROM owner_claim_fixture.intake_audit WHERE claim_id=$1 AND property_id=$2 AND actor_id=$3',[claim.id,property.id,claim.claimantId]):await c.query("SELECT receipt AS payload FROM owner_claim_fixture.replacement_history WHERE claim_id=$1 AND property_id=$2 AND claimant_id=$3 AND evidence_version=$4 AND evidence_id=$5 AND previous_payload->>'id'=receipt->>'previousEvidenceId' AND previous_payload->'version'=receipt->'previousEvidenceVersion'",[claim.id,property.id,claim.claimantId,evidence.originVersion,evidence.id])).rows[0]?.payload as EvidenceReviewState['intakeAudit']|undefined;
  const consumedUploads=(evidence?.originVersion===undefined?await c.query('SELECT payload FROM owner_claim_fixture.claim_uploads WHERE consumed_claim_id=$1 AND property_id=$2 AND account_id=$3 ORDER BY id FOR UPDATE',[claim.id,property.id,claim.claimantId]):await c.query("SELECT payload FROM owner_claim_fixture.claim_uploads WHERE consumed_claim_id=$1 AND property_id=$2 AND account_id=$3 AND payload->>'consumedEvidenceId'=$4 ORDER BY id FOR UPDATE",[claim.id,property.id,claim.claimantId,evidence.id])).rows.map(x=>x.payload as EvidenceReviewState['consumedUploads'][number]);
  if(!evidence||!reviewer||!claimant||!session||!intakeAudit||session.id!==s.sessionId||session.accountId!==reviewer.id)return null;
  return {property,claim,evidence,claimant,reviewer:{...reviewer,sessionId:session.id,sessionActive:session.active},intakeAudit,consumedUploads};
}
export function createFixtureReviewRepository(pool:FixturePool):EvidenceReviewRepository{
  return {async transaction<T>(work:(tx:EvidenceReviewTransaction)=>Promise<T>):Promise<T>{const c=await pool.connect();let begun=false,destroy=false;
    try{if((await c.query('SELECT current_database() AS name')).rows[0]?.name!=='tlc_owner_claim_fixture')throw Error('Fixture database required');await c.query('BEGIN ISOLATION LEVEL SERIALIZABLE');begun=true;await c.query("SET LOCAL lock_timeout = '5s'");await c.query("SET LOCAL statement_timeout = '10s'");let context:{s:ClaimActorSession;r:EvidenceReviewRequest}|null=null;
      const tx:EvidenceReviewTransaction={async loadLocked(s,r){context={s,r};return load(c,s,r);},async commitReview(plan){if(!context)return false;const state=await load(c,context.s,context.r);if(!state)return false;const fresh=planEvidenceReview(context.s,context.r,state);if(!fresh.ok||JSON.stringify(fresh.plan)!==JSON.stringify(plan))return false;
        const updated=await c.query("UPDATE owner_claim_fixture.evidence SET payload=payload || $4::jsonb WHERE claim_id=$1 AND payload->>'id'=$2 AND (payload->>'version')::bigint=$3 AND payload->>'status'='Pending' AND payload->>'visibility'='Private'",[plan.claimId,plan.evidenceId,plan.expectedEvidenceVersion,JSON.stringify({status:plan.outcome,version:plan.nextEvidenceVersion,reviewerId:plan.reviewerId,reviewedReviewerVersion:plan.reviewedReviewerVersion,reviewedPropertyVersion:plan.reviewedPropertyVersion,reviewedClaimVersion:plan.reviewedClaimVersion})]);if(updated.rowCount!==1)return false;
        await c.query('INSERT INTO owner_claim_fixture.review_audit(claim_id,evidence_version,property_id,reviewer_id,payload) VALUES($1,$2,$3,$4,$5::jsonb)',[plan.claimId,plan.nextEvidenceVersion,plan.propertyId,plan.reviewerId,JSON.stringify({action:'OWNER_CLAIM_EVIDENCE_REVIEWED',...plan})]);return true;}};
      const result=await work(tx);try{await c.query('COMMIT');begun=false;}catch(e){destroy=true;throw e;}return result;
    }catch(e){if(begun&&!destroy){try{await c.query('ROLLBACK');}catch{destroy=true;}}throw e;}finally{c.release(destroy);}
  }};
}
