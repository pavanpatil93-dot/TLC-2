import {planReplacement,type ReplacementRequest,type ReplacementState,type ReplacementRepository,type ReplacementTransaction} from '../../server/ownerClaimsReplacement.ts';
import type {ClaimActorSession} from '../../server/ownerClaimsTransaction.ts';
import type {FixtureClient,FixturePool} from './ownerClaimsPostgres.ts';
async function load(c:FixtureClient,s:ClaimActorSession,r:ReplacementRequest):Promise<ReplacementState|null>{
  const property=(await c.query('SELECT payload FROM owner_claim_fixture.properties WHERE id=$1 FOR UPDATE',[r.propertyId])).rows[0]?.payload as ReplacementState['property']|undefined;
  const claim=(await c.query('SELECT payload FROM owner_claim_fixture.claims WHERE id=$1 AND property_id=$2 AND claimant_id=$3 FOR UPDATE',[r.claimId,r.propertyId,s.principal.id])).rows[0]?.payload as ReplacementState['claim']|undefined;
  if(!property||!claim)return null;
  const evidence=(await c.query('SELECT payload FROM owner_claim_fixture.evidence WHERE claim_id=$1 FOR UPDATE',[r.claimId])).rows[0]?.payload as ReplacementState['evidence']|undefined;
  const claimant=(await c.query('SELECT payload FROM owner_claim_fixture.authorities WHERE id=$1 FOR UPDATE',[s.principal.id])).rows[0]?.payload as ReplacementState['claimant']|undefined;
  const session=(await c.query('SELECT payload FROM owner_claim_fixture.sessions WHERE id=$1 AND account_id=$2 FOR UPDATE',[s.sessionId,s.principal.id])).rows[0]?.payload as {id:string;accountId:string;active:boolean}|undefined;
  const uploads=await c.query('SELECT payload FROM owner_claim_fixture.claim_uploads WHERE id=ANY($1::text[]) AND consumed_claim_id IS NULL ORDER BY id FOR UPDATE',[r.uploadIds]);
  if(!evidence||!claimant||!session||session.accountId!==claimant.id)return null;
  return {property,claim,claimant,evidence,sessionId:session.id,sessionActive:session.active,uploads:uploads.rows.map(x=>x.payload as ReplacementState['uploads'][number])};
}
export function createFixtureReplacementRepository(pool:FixturePool):ReplacementRepository{return {async transaction<T>(work:(tx:ReplacementTransaction)=>Promise<T>):Promise<T>{
  const c=await pool.connect();let begun=false,destroy=false;
  try{if((await c.query('SELECT current_database() AS name')).rows[0]?.name!=='tlc_owner_claim_fixture')throw Error('Fixture database required');await c.query('BEGIN ISOLATION LEVEL SERIALIZABLE');begun=true;await c.query("SET LOCAL lock_timeout = '5s'");await c.query("SET LOCAL statement_timeout = '10s'");let ctx:{s:ClaimActorSession;r:ReplacementRequest}|null=null;
    const tx:ReplacementTransaction={async loadLocked(s,r){ctx={s,r};return load(c,s,r);},async commitReplacement(p){if(!ctx)return null;const state=await load(c,ctx.s,ctx.r);if(!state)return null;const fresh=planReplacement(ctx.s,ctx.r,state);if(!fresh.ok||JSON.stringify(fresh.plan)!==JSON.stringify(p))return null;
      const evidenceId=String((await c.query('SELECT gen_random_uuid()::text AS id')).rows[0].id);
      const receipt={action:'OWNER_CLAIM_EVIDENCE_REPLACED',actorId:p.claimantId,...p,evidenceId,uploadIds:p.uploads.map(x=>x.id)};
      await c.query('INSERT INTO owner_claim_fixture.replacement_history(claim_id,evidence_version,property_id,claimant_id,evidence_id,previous_payload,receipt) VALUES($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb)',[p.claimId,p.nextEvidenceVersion,p.propertyId,p.claimantId,evidenceId,JSON.stringify(state.evidence),JSON.stringify(receipt)]);
      for(const u of p.uploads){const changed=await c.query("UPDATE owner_claim_fixture.claim_uploads SET consumed_claim_id=$5,payload=payload || $6::jsonb WHERE id=$1 AND account_id=$2 AND property_id=$3 AND (payload->>'version')::bigint=$4 AND consumed_claim_id IS NULL AND payload->>'state'='Ready' AND payload->>'visibility'='Private' AND payload->>'inspection'='Clean'",[u.id,p.claimantId,p.propertyId,u.version,p.claimId,JSON.stringify({state:'Consumed',version:u.version+1,consumedEvidenceId:evidenceId})]);if(changed.rowCount!==1)return null;}
      const claim=await c.query("UPDATE owner_claim_fixture.claims SET payload=jsonb_set(payload,'{version}',to_jsonb($5::bigint)) WHERE id=$1 AND property_id=$2 AND claimant_id=$3 AND (payload->>'version')::bigint=$4 AND payload->>'status'='Pending Review'",[p.claimId,p.propertyId,p.claimantId,p.expectedClaimVersion,p.nextClaimVersion]);if(claim.rowCount!==1)return null;
      const replacement={id:evidenceId,claimId:p.claimId,propertyId:p.propertyId,claimantId:p.claimantId,version:p.nextEvidenceVersion,originVersion:p.nextEvidenceVersion,status:'Pending',visibility:'Private',uploads:p.uploads};
      const evidence=await c.query("UPDATE owner_claim_fixture.evidence SET payload=$4::jsonb WHERE claim_id=$1 AND payload->>'id'=$2 AND (payload->>'version')::bigint=$3",[p.claimId,p.previousEvidenceId,p.previousEvidenceVersion,JSON.stringify(replacement)]);if(evidence.rowCount!==1)return null;return {evidenceId};}};
    const result=await work(tx);try{await c.query('COMMIT');begun=false;}catch(e){destroy=true;throw e;}return result;
  }catch(e){if(begun&&!destroy){try{await c.query('ROLLBACK');}catch{destroy=true;}}throw e;}finally{c.release(destroy);}
}};}
