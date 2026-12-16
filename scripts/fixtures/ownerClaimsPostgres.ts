import {hasLockedReviewReceipt} from './ownerClaimsReviewReceipt.ts';
import { planOwnerClaimDecision, type ClaimDecisionRequest, type ClaimSnapshot } from '../../server/ownerClaimsPolicy.ts';
import type { ClaimActorSession, ClaimAuthority, ClaimTransaction, GuardedClaimDecision, LockedClaimState, TransactionalClaimRepository } from '../../server/ownerClaimsTransaction.ts';

// Detached fixture adapter only. Never import into the live API or pass live credentials.
export interface FixtureClient {
  query(sql: string, params?: unknown[]): Promise<{ rows: Record<string, unknown>[]; rowCount: number | null }>;
  release(destroy?: boolean): void;
}
export interface FixturePool { connect(): Promise<FixtureClient> }
const dbName = 'tlc_owner_claim_fixture';
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
async function verifyFixture(c: FixtureClient) {
  const r = await c.query('SELECT current_database() AS name');
  if (r.rows[0]?.name !== dbName) throw Error('Fixture database required');
}
async function one<T>(c: FixtureClient, sql: string, args: unknown[]): Promise<T | null> {
  const r = await c.query(sql, args);
  if (r.rows.length > 1) throw Error('Ambiguous fixture identity');
  return (r.rows[0]?.payload as T | undefined) ?? null;
}
async function load(c: FixtureClient, propertyId: string, claimId: string, session: ClaimActorSession): Promise<LockedClaimState | null> {
  const property = await one<ClaimSnapshot['property']>(c,'SELECT payload FROM owner_claim_fixture.properties WHERE id=$1 FOR UPDATE',[propertyId]);
  const claim = await one<ClaimSnapshot['claim']>(c,'SELECT payload FROM owner_claim_fixture.claims WHERE id=$1 AND property_id=$2 FOR UPDATE',[claimId,propertyId]);
  if (!property || !claim || property.id !== propertyId || claim.id !== claimId || claim.propertyId !== propertyId) return null;
  const evidence = await one<NonNullable<ClaimSnapshot['evidence']> & { reviewedReviewerVersion: number }>(c,'SELECT payload FROM owner_claim_fixture.evidence WHERE claim_id=$1 FOR UPDATE',[claimId]);
  const ids = [...new Set([session.principal.id,claim.claimantId,...(evidence ? [evidence.reviewerId] : [])])].sort();
  const rows = await c.query('SELECT id,payload FROM owner_claim_fixture.authorities WHERE id=ANY($1::text[]) ORDER BY id FOR UPDATE',[ids]);
  const accounts = new Map(rows.rows.map(r=>[r.id,r.payload as ClaimAuthority]));
  const actor = accounts.get(session.principal.id), claimant = accounts.get(claim.claimantId);
  const reviewer = evidence ? accounts.get(evidence.reviewerId) ?? null : null;
  const sessionRow = await one<{id:string;accountId:string;active:boolean}>(c,'SELECT payload FROM owner_claim_fixture.sessions WHERE id=$1 AND account_id=$2 FOR UPDATE',[session.sessionId,session.principal.id]);
  if (!actor || !claimant || !sessionRow || actor.id !== session.principal.id || claimant.id !== claim.claimantId || sessionRow.id !== session.sessionId || sessionRow.accountId !== actor.id) return null;
  return {snapshot:{property,claim,claimant,evidence},actor:{...actor,sessionId:sessionRow.id,sessionActive:sessionRow.active},reviewer,reviewedReviewerVersion:evidence?.reviewedReviewerVersion ?? null};
}
const requestFrom = (d: GuardedClaimDecision): ClaimDecisionRequest => ({claimId:d.plan.claimId,propertyId:d.plan.propertyId,expectedPropertyVersion:d.plan.expected.property,expectedClaimVersion:d.plan.expected.claim,expectedClaimantVersion:d.plan.expected.claimant,expectedEvidenceVersion:d.plan.expected.evidence,decision:d.plan.status==='Approved'?'Approve':'Reject',reason:d.plan.audit.reason});
function validLocked(s: LockedClaimState, d: GuardedClaimDecision) {
  const {actor,reviewer,snapshot} = s, g=d.guard;
  if (!actor.sessionActive || !actor.canDecide || actor.id!==g.actorId || actor.sessionId!==g.actorSessionId || actor.version!==g.actorVersion) return false;
  const result=planOwnerClaimDecision(actor,requestFrom(d),snapshot);
  if (!result.ok || !same(result.plan,d.plan)) return false;
  if (d.plan.status==='Approved') return reviewer!==null && reviewer.id===g.reviewerId && reviewer.id===snapshot.evidence?.reviewerId && reviewer.version===g.reviewerVersion && reviewer.version===s.reviewedReviewerVersion && reviewer.tokenVerified===true && reviewer.status==='Active' && ['Admin','Super Administrator'].includes(reviewer.role) && reviewer.canReview===true;
  return g.reviewerId===null && g.reviewerVersion===null;
}
export function createFixtureClaimRepository(pool: FixturePool): TransactionalClaimRepository {
  return {async transaction<T>(work:(tx:ClaimTransaction)=>Promise<T>):Promise<T> {
    const c=await pool.connect(); let destroy=false, begun=false;
    try {
      await verifyFixture(c);
      await c.query('BEGIN ISOLATION LEVEL SERIALIZABLE'); begun=true;
      await c.query("SET LOCAL lock_timeout = '5s'");
      await c.query("SET LOCAL statement_timeout = '10s'");
      let session:ClaimActorSession|null=null;
      const tx:ClaimTransaction={
        async loadLocked(propertyId,claimId,s){session=s;return load(c,propertyId,claimId,s);},
        async reserveApproval(propertyId,claimId){const r=await c.query('INSERT INTO owner_claim_fixture.reservations(property_id,claim_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[propertyId,claimId]);return r.rowCount===1;},
        async compareAndSet(d){
          if (!session) return false;
          const s=await load(c,d.plan.propertyId,d.plan.claimId,session);
          if (!s || !validLocked(s,d)) return false;
          const p=d.plan;
          if(p.status==='Approved'&&!await hasLockedReviewReceipt(c,s))return false;
          const property=await c.query("UPDATE owner_claim_fixture.properties SET payload=jsonb_set(jsonb_set(payload,'{version}',to_jsonb($3::int)),'{approvedClaimIds}',CASE WHEN $4::boolean THEN (payload->'approvedClaimIds') || jsonb_build_array($5::text) ELSE payload->'approvedClaimIds' END) WHERE id=$1 AND (payload->>'version')::int=$2",[p.propertyId,p.expected.property,p.nextPropertyVersion,p.status==='Approved',p.claimId]);
          if(property.rowCount!==1)return false;
          const claim=await c.query("UPDATE owner_claim_fixture.claims SET payload=jsonb_set(jsonb_set(payload,'{version}',to_jsonb($3::int)),'{status}',to_jsonb($4::text)) WHERE id=$1 AND (payload->>'version')::int=$2 AND property_id=$5 AND claimant_id=$6 AND payload->>'status'='Pending Review'",[p.claimId,p.expected.claim,p.nextClaimVersion,p.status,p.propertyId,p.claimantId]);
          return claim.rowCount===1;
        },
        async appendAudit(d){const p=d.plan;await c.query('INSERT INTO owner_claim_fixture.audit(claim_id,claim_version,property_id,actor_id,status,expected,payload) VALUES($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb)',[p.claimId,p.nextClaimVersion,p.propertyId,d.guard.actorId,p.status,JSON.stringify(p.expected),JSON.stringify(p.audit)]);},
      };
      const result=await work(tx);
      try {await c.query('COMMIT');begun=false;} catch(e){destroy=true;throw e;}
      return result;
    } catch(e){if(begun&&!destroy){try{await c.query('ROLLBACK');}catch{destroy=true;}}throw e;}
    finally{c.release(destroy);}
  }};
}
/** Internal reconciliation only. Require a current server-verified staff session for the
 * original decision actor; a successful historical decision does not grant current access.
 * This is not an HTTP endpoint or an automatic retry. */
export async function reconcileFixtureDecision(pool:FixturePool, session:ClaimActorSession, request:ClaimDecisionRequest):Promise<'committed'|'unconfirmed'> {
  const principal=session.principal;
  if (principal.tokenVerified!==true || principal.status!=='Active' || !['Admin','Super Administrator'].includes(principal.role) || !principal.id.trim() || !session.sessionId.trim() || !Number.isSafeInteger(session.authorityVersion) || session.authorityVersion<0) return 'unconfirmed';
  let c:FixtureClient|undefined;let destroy=false;
  try{
    c=await pool.connect();
    await verifyFixture(c);
    const expected={property:request.expectedPropertyVersion,claim:request.expectedClaimVersion,claimant:request.expectedClaimantVersion,evidence:request.expectedEvidenceVersion};
    const status=request.decision==='Approve'?'Approved':request.decision==='Reject'?'Rejected':null;
    if(!status)return 'unconfirmed';
    const r=await c.query("SELECT a.claim_id FROM owner_claim_fixture.audit a JOIN owner_claim_fixture.claims c ON c.id=a.claim_id AND c.property_id=a.property_id JOIN owner_claim_fixture.properties p ON p.id=a.property_id JOIN owner_claim_fixture.authorities u ON u.id=a.actor_id JOIN owner_claim_fixture.sessions s ON s.account_id=u.id AND s.id=$9 WHERE u.payload->>'id'=u.id AND u.payload->>'status'='Active' AND u.payload->>'role'=$10 AND u.payload->'tokenVerified'='true'::jsonb AND u.payload->'canDecide'='true'::jsonb AND (u.payload->>'version')::int=$11 AND s.payload->>'id'=s.id AND s.payload->>'accountId'=u.id AND s.payload->'active'='true'::jsonb AND a.claim_id=$1 AND a.claim_version=$2 AND a.property_id=$3 AND a.actor_id=$4 AND a.status=$5 AND a.expected=$6::jsonb AND a.payload->>'reason'=$7 AND c.payload->>'status'=$5 AND (c.payload->>'version')::int=$2 AND (p.payload->>'version')::int >= $8 AND a.payload->>'claimId'=a.claim_id AND a.payload->>'propertyId'=a.property_id AND a.payload->>'actorId'=a.actor_id AND a.payload->>'status'=a.status AND a.payload->>'claimantId'=c.claimant_id AND ($5='Rejected' OR ((p.payload->'approvedClaimIds') ? a.claim_id AND EXISTS(SELECT 1 FROM owner_claim_fixture.reservations r WHERE r.property_id=a.property_id AND r.claim_id=a.claim_id)))",[request.claimId,request.expectedClaimVersion+1,request.propertyId,principal.id,status,JSON.stringify(expected),request.reason.trim(),request.expectedPropertyVersion+1,session.sessionId,principal.role,session.authorityVersion]);
    return r.rows.length===1?'committed':'unconfirmed';
  }catch{destroy=true;return 'unconfirmed';}finally{c?.release(destroy);}
}
