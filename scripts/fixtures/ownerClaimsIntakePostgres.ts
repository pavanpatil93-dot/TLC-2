import { planClaimIntake, selectClaimantStatuses, type ClaimIntakeRepository, type ClaimIntakeRequest, type ClaimIntakeState, type ClaimIntakeTransaction, type ClaimStatusRow } from '../../server/ownerClaimsIntake.ts';
import type { ClaimActorSession } from '../../server/ownerClaimsTransaction.ts';
import type { FixtureClient, FixturePool } from './ownerClaimsPostgres.ts';

// Detached synthetic fixture only; never connect to a live database.
async function verify(c:FixtureClient){if((await c.query('SELECT current_database() AS name')).rows[0]?.name!=='tlc_owner_claim_fixture')throw Error('Fixture database required');}
async function load(c:FixtureClient,s:ClaimActorSession,r:ClaimIntakeRequest):Promise<ClaimIntakeState|null>{
  const p=(await c.query('SELECT payload FROM owner_claim_fixture.properties WHERE id=$1 FOR UPDATE',[r.propertyId])).rows[0]?.payload as ClaimIntakeState['property']|undefined;
  const a=(await c.query('SELECT payload FROM owner_claim_fixture.authorities WHERE id=$1 FOR UPDATE',[s.principal.id])).rows[0]?.payload as ClaimIntakeState['claimant']|undefined;
  const session=(await c.query('SELECT payload FROM owner_claim_fixture.sessions WHERE id=$1 AND account_id=$2 FOR UPDATE',[s.sessionId,s.principal.id])).rows[0]?.payload as {id:string;accountId:string;active:boolean}|undefined;
  if(!p||!a||!session||session.accountId!==a.id||a.id!==s.principal.id||session.id!==s.sessionId)return null;
  const pending=await c.query("SELECT id FROM owner_claim_fixture.claims WHERE property_id=$1 AND claimant_id=$2 AND payload->>'status'='Pending Review' FOR UPDATE",[p.id,a.id]);
  const uploads=await c.query('SELECT payload FROM owner_claim_fixture.claim_uploads WHERE id=ANY($1::text[]) ORDER BY id FOR UPDATE',[r.uploadIds]);
  return {property:p,claimant:a,sessionId:session.id,sessionActive:session.active,hasPendingClaim:pending.rows.length>0,uploads:uploads.rows.map(x=>x.payload as ClaimIntakeState['uploads'][number])};
}
export function createFixtureIntakeRepository(pool:FixturePool):ClaimIntakeRepository{
  return {async transaction<T>(work:(tx:ClaimIntakeTransaction)=>Promise<T>):Promise<T>{
    const c=await pool.connect();let begun=false,destroy=false;
    try{
      await verify(c);await c.query('BEGIN ISOLATION LEVEL SERIALIZABLE');begun=true;
      await c.query("SET LOCAL lock_timeout = '5s'");await c.query("SET LOCAL statement_timeout = '10s'");
      let context:{s:ClaimActorSession;r:ClaimIntakeRequest}|null=null;
      const tx:ClaimIntakeTransaction={
        async loadLocked(s,r){context={s,r};return load(c,s,r);},
        async commitPending(plan){
          if(!context)return {status:'stale'};
          const state=await load(c,context.s,context.r);
          if(!state)return {status:'stale'};
          const fresh=planClaimIntake(context.s,context.r,state);
          if(!fresh.ok)return {status:fresh.code==='CLAIM_ALREADY_PENDING'?'duplicate':'stale'};
          if(JSON.stringify(fresh.plan)!==JSON.stringify(plan))return {status:'stale'};
          const ids=(await c.query('SELECT gen_random_uuid()::text AS claim_id,gen_random_uuid()::text AS evidence_id')).rows[0];
          const claimId=String(ids.claim_id),evidenceId=String(ids.evidence_id);
          const created=await c.query('INSERT INTO owner_claim_fixture.claims(id,property_id,claimant_id,payload) VALUES($1,$2,$3,$4::jsonb) ON CONFLICT DO NOTHING',[claimId,plan.propertyId,plan.claimantId,JSON.stringify({id:claimId,propertyId:plan.propertyId,claimantId:plan.claimantId,status:plan.claimStatus,version:1})]);
          if(created.rowCount!==1)return {status:'duplicate'};
          await c.query('INSERT INTO owner_claim_fixture.evidence(claim_id,payload) VALUES($1,$2::jsonb)',[claimId,JSON.stringify({id:evidenceId,claimId,propertyId:plan.propertyId,claimantId:plan.claimantId,version:1,status:plan.evidenceStatus,visibility:plan.evidenceVisibility,uploads:plan.uploads})]);
          for(const u of plan.uploads){
            const consumed=await c.query("UPDATE owner_claim_fixture.claim_uploads SET consumed_claim_id=$5,payload=jsonb_set(jsonb_set(payload,'{state}','\"Consumed\"'),'{version}',to_jsonb($4::bigint+1)) WHERE id=$1 AND account_id=$2 AND property_id=$3 AND (payload->>'version')::bigint=$4 AND consumed_claim_id IS NULL AND payload->>'state'='Ready' AND payload->>'visibility'='Private' AND payload->>'inspection'='Clean'",[u.id,plan.claimantId,plan.propertyId,u.version,claimId]);
            if(consumed.rowCount!==1)return {status:'stale'};
          }
          await c.query('INSERT INTO owner_claim_fixture.intake_audit(claim_id,property_id,actor_id,payload) VALUES($1,$2,$3,$4::jsonb)',[claimId,plan.propertyId,plan.claimantId,JSON.stringify({...plan.audit,claimId,evidenceId,uploadIds:plan.uploads.map(u=>u.id)})]);
          return {status:'created',claimId};
        }
      };
      const result=await work(tx);
      try{await c.query('COMMIT');begun=false;}catch(e){destroy=true;throw e;}
      return result;
    }catch(e){if(begun&&!destroy){try{await c.query('ROLLBACK');}catch{destroy=true;}}throw e;}finally{c.release(destroy);}
  }};
}
/** Fresh session/authority check and claimant scope in one statement. Unavailable is not empty. */
export async function readFixtureClaimStatuses(pool:FixturePool,s:ClaimActorSession){
  if(s.principal.tokenVerified!==true||s.principal.role!=='Property Owner'||s.principal.status!=='Active'||!s.principal.id.trim()||!s.sessionId.trim()||!Number.isSafeInteger(s.authorityVersion)||s.authorityVersion<0)return {ok:false as const,code:'FORBIDDEN'};
  let c:FixtureClient|undefined;
  try{c=await pool.connect();await verify(c);
    const result=await c.query("SELECT c.id,c.property_id,c.claimant_id,c.payload->>'status' AS status,e.payload->>'status' AS evidence_status FROM owner_claim_fixture.authorities a JOIN owner_claim_fixture.sessions s ON s.account_id=a.id AND s.id=$2 LEFT JOIN owner_claim_fixture.claims c ON c.claimant_id=a.id LEFT JOIN owner_claim_fixture.evidence e ON e.claim_id=c.id WHERE a.id=$1 AND a.payload->>'role'='Property Owner' AND a.payload->>'status'='Active' AND a.payload->'tokenVerified'='true'::jsonb AND (a.payload->>'version')::bigint=$3 AND s.payload->'active'='true'::jsonb",[s.principal.id,s.sessionId,s.authorityVersion]);
    if(!result.rows.length)return {ok:false as const,code:'FORBIDDEN'};
    const rows=result.rows.filter(r=>r.id!==null).map(r=>({id:r.id,propertyId:r.property_id,claimantId:r.claimant_id,status:r.status,evidenceStatus:r.evidence_status}) as ClaimStatusRow);
    return {ok:true as const,items:selectClaimantStatuses(s,rows)};
  }catch{return {ok:false as const,code:'CLAIM_UNCONFIRMED'};}finally{c?.release();}
}
