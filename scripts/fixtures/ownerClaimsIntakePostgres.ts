import { parseClaimIntakeRequest, planClaimIntake, selectClaimantStatuses, type ClaimIntakeRepository, type ClaimIntakeRequest, type ClaimIntakeState, type ClaimIntakeTransaction, type ClaimStatusRow } from '../../server/ownerClaimsIntake.ts';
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
          await c.query('INSERT INTO owner_claim_fixture.intake_audit(claim_id,property_id,actor_id,payload) VALUES($1,$2,$3,$4::jsonb)',[claimId,plan.propertyId,plan.claimantId,JSON.stringify({...plan.audit,claimId,evidenceId,expectedPropertyVersion:plan.expectedPropertyVersion,uploads:plan.uploads,uploadIds:plan.uploads.map(u=>u.id)})]);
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

/** Read-only recovery of an exact pending intake receipt, not a retry or ownership grant.
 * A subsequent review/replacement or missing historical receipt is conservatively unconfirmed.
 */
export async function reconcileFixtureIntake(pool:FixturePool,s:ClaimActorSession,input:unknown):Promise<{ok:true;claimId:string;status:'Pending Review'}|{ok:false;code:'CLAIM_UNCONFIRMED'}>{
  const denied={ok:false as const,code:'CLAIM_UNCONFIRMED' as const};
  const r=parseClaimIntakeRequest(input);
  if(!r||s.principal.tokenVerified!==true||s.principal.role!=='Property Owner'||s.principal.status!=='Active'||!s.principal.id.trim()||!s.sessionId.trim()||!Number.isSafeInteger(s.authorityVersion)||s.authorityVersion<0)return denied;
  let c:FixtureClient|undefined;let destroy=false;
  try{
    c=await pool.connect();await verify(c);
    // One statement: current authorization and receipt bindings share a snapshot.
    const result=await c.query(`SELECT c.id AS claim_id,c.payload AS claim,e.payload AS evidence,i.payload AS audit,
      (SELECT COALESCE(jsonb_agg(u.payload ORDER BY u.id),'[]'::jsonb) FROM owner_claim_fixture.claim_uploads u
       WHERE u.consumed_claim_id=c.id AND u.account_id=c.claimant_id AND u.property_id=c.property_id) AS uploads
      FROM owner_claim_fixture.authorities a JOIN owner_claim_fixture.sessions s ON s.account_id=a.id AND s.id=$2
      JOIN owner_claim_fixture.claims c ON c.claimant_id=a.id AND c.property_id=$4
      JOIN owner_claim_fixture.properties p ON p.id=c.property_id
      JOIN owner_claim_fixture.evidence e ON e.claim_id=c.id
      JOIN owner_claim_fixture.intake_audit i ON i.claim_id=c.id AND i.property_id=c.property_id AND i.actor_id=a.id
      WHERE a.id=$1 AND a.payload->>'id'=a.id AND a.payload->>'role'='Property Owner' AND a.payload->>'status'='Active'
      AND a.payload->'tokenVerified'='true'::jsonb AND (a.payload->>'version')::bigint=$3
      AND s.payload->>'id'=s.id AND s.payload->>'accountId'=a.id AND s.payload->'active'='true'::jsonb
      AND p.payload->>'id'=p.id AND p.payload->'canonical'='true'::jsonb AND p.payload->>'portfolio'='Commercial'
      AND (p.payload->>'version')::bigint >= $5 AND i.payload->'expectedPropertyVersion'=to_jsonb($5::bigint)
      AND i.payload->'uploadIds' @> $6::jsonb AND i.payload->'uploadIds' <@ $6::jsonb`,[s.principal.id,s.sessionId,s.authorityVersion,r.propertyId,r.expectedPropertyVersion,JSON.stringify(r.uploadIds)]);
    if(result.rows.length!==1)return denied;
    const row=result.rows[0], claim=row.claim as Record<string,unknown>, evidence=row.evidence as Record<string,unknown>, audit=row.audit as Record<string,unknown>;
    const claimId=row.claim_id;
    if(typeof claimId!=='string'||!claimId.trim()||!claim||!evidence||!audit||claim.id!==claimId||claim.propertyId!==r.propertyId||claim.claimantId!==s.principal.id||claim.status!=='Pending Review'||claim.version!==1)return denied;
    if(typeof evidence.id!=='string'||!evidence.id.trim()||evidence.claimId!==claimId||evidence.propertyId!==r.propertyId||evidence.claimantId!==s.principal.id||evidence.visibility!=='Private'||evidence.status!=='Pending'||evidence.version!==1)return denied;
    if(audit.action!=='OWNER_CLAIM_REQUESTED'||audit.actorId!==s.principal.id||audit.propertyId!==r.propertyId||audit.claimId!==claimId||audit.evidenceId!==evidence.id||audit.expectedPropertyVersion!==r.expectedPropertyVersion)return denied;
    const exactIds=(ids:unknown)=>Array.isArray(ids)&&ids.length===r.uploadIds.length&&new Set(ids).size===ids.length&&r.uploadIds.every(id=>ids.includes(id));
    if(!exactIds(audit.uploadIds)||!Array.isArray(audit.uploads)||!Array.isArray(evidence.uploads)||!Array.isArray(row.uploads))return denied;
    const audited=audit.uploads as {id:string;version:number}[], bundle=evidence.uploads as {id:string;version:number}[], consumed=row.uploads as ClaimIntakeState['uploads'][number][];
    if(!exactIds(audited.map(u=>u?.id))||!exactIds(bundle.map(u=>u?.id))||!exactIds(consumed.map(u=>u?.id)))return denied;
    for(const u of audited){
      if(!Number.isSafeInteger(u.version)||u.version<0||u.version>=Number.MAX_SAFE_INTEGER||!bundle.some(b=>b.id===u.id&&b.version===u.version))return denied;
      const stored=consumed.find(b=>b.id===u.id);
      if(!stored||stored.accountId!==s.principal.id||stored.propertyId!==r.propertyId||stored.version!==u.version+1||stored.state!=='Consumed'||stored.visibility!=='Private'||stored.inspection!=='Clean')return denied;
    }
    return {ok:true,claimId,status:'Pending Review'};
  }catch{destroy=true;return denied;}finally{c?.release(destroy);}
}
