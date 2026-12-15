import type { Pool, PoolClient } from 'pg';
import { createHash } from 'node:crypto';
import { lockProposalCrmEvidence } from './brokerProposalLifecyclePostgres.ts';
import { readRequirementAuditSnapshot, readRequirementInventorySnapshot } from '../src/utils/brokerPartnerMatch.ts';
import type { BrokerProposalActor, BrokerProposalRecord, BrokerProposalRepository, BrokerProposalTransaction } from './brokerProposalRepository.ts';

/** Disposable-schema adapter only. Caller owns pool; no DDL, credential lookup or runtime wiring. */
export function createBrokerProposalPostgresRepository(pool: Pool, schema: string, options: { canonicalConsent?: boolean } = {}): BrokerProposalRepository {
  if (!/^broker_proposal_test_[a-f0-9]{32}$/.test(schema)) throw new Error('Disposable proposal schema required');
  const t=(name:string)=>'"'+schema+'"."'+name+'"';
  const actors=t('actors'), requirements=t('requirements'), properties=t('properties');
  const proposals=t('proposals'), audits=t('audits'), operations=t('operations');
  const iso=(value:Date|string)=>new Date(value).toISOString();
  type EvidenceRow={id:string; code:string; version:string; payload:unknown};
  const parseVersion=(value:string)=>{const n=Number(value);return Number.isSafeInteger(n)&&n>0?n:null;};
  async function evidenceRow(c:PoolClient, table:string, id:string):Promise<EvidenceRow|null>{
    const found=await c.query<EvidenceRow>(`SELECT id,code,version::text AS version,payload FROM ${table} WHERE lower(btrim(id))=lower($1) FOR SHARE`,[id]);
    if(found.rows.length!==1||found.rows[0].id!==id)return null;
    const row=found.rows[0];
    const codes=await c.query<{id:string}>(`SELECT id FROM ${table} WHERE lower(btrim(code))=lower(btrim($1)) FOR SHARE`,[row.code]);
    return codes.rows.length===1&&codes.rows[0].id===id?row:null;
  }
  function port(c:PoolClient):BrokerProposalTransaction{
    return {
      ...(options.canonicalConsent===true?{
        resolveConsentEvidence: (base:import('./brokerProposalLifecycle.ts').ProposalLifecycleBase)=>lockProposalCrmEvidence(c,schema,base),
        async getConsentOperation(actor:string,op:string){
          const row=(await c.query<{fingerprint:string;proposalId:string;status:'Prepared for review';createdAt:Date|string;rid:string;pid:string;rv:string;pv:string}>(
            `SELECT o.fingerprint,p.id AS "proposalId",p.status,p.created_at AS "createdAt",
              p.requirement_id AS rid,p.property_id AS pid,p.requirement_version::text AS rv,p.property_version::text AS pv
              FROM ${operations} o JOIN ${proposals} p ON p.id=o.proposal_id AND p.actor_id=o.actor_id
              JOIN ${audits} a ON a.proposal_id=p.id AND a.kind=p.status
              JOIN ${t('proposal_consent_proofs')} proof ON proof.proposal_id=p.id
              WHERE o.actor_id=$1 AND o.operation_id=$2`,[actor,op])).rows[0];
          if(!row)return null;
          const rv=parseVersion(row.rv),pv=parseVersion(row.pv);
          if(rv===null||pv===null||row.fingerprint!==createHash('sha256').update(JSON.stringify(['broker-proposal-consent-v1',row.rid,row.pid,rv,pv])).digest('hex'))return null;
          return {fingerprint:row.fingerprint,receipt:{proposalId:row.proposalId,status:row.status,createdAt:iso(row.createdAt)}};
        },
        async appendConsentProof(proof:import('./brokerProposalRepository.ts').BrokerProposalConsentProof){
          await c.query(`INSERT INTO ${t('proposal_consent_proofs')} (proposal_id,crm_requirement_id,crm_requirement_version,consent_source_id,consent_version,consented_at) VALUES ($1,$2,$3,$4,$5,$6)`,
          [proof.proposalId,proof.crmRequirementId,proof.crmRequirementVersion,proof.consentSourceId,proof.consentVersion,proof.consentAt]);
        }
      }:{}),
      async resolveActor(id){
        const row=(await c.query<BrokerProposalActor>(`SELECT id,role,status,division FROM ${actors} WHERE id=$1 FOR SHARE`,[id])).rows[0];
        return row||null;
      },
      async resolveEvidence(rid,pid){
        const r=await evidenceRow(c,requirements,rid),p=await evidenceRow(c,properties,pid);
        if(!r||!p)return null;
        const rv=parseVersion(r.version),pv=parseVersion(p.version);
        const rr=readRequirementAuditSnapshot({ok:true,count:1,items:[r.payload]});
        const pp=readRequirementInventorySnapshot({ok:true,count:1,items:[p.payload]});
        if(rv===null||pv===null||!rr||!pp||rr[0].id!==r.id||rr[0].requirementCode!==r.code||
          pp[0].id!==p.id||pp[0].propertyCode!==p.code)return null;
        return {requirement:rr[0],property:pp[0],requirementVersion:rv,propertyVersion:pv,unambiguous:true};
      },
      async getOperation(actor,op){
        const row=(await c.query<{fingerprint:string;proposalId:string;status:'Prepared for review';createdAt:Date|string}>(
          `SELECT o.fingerprint,p.id AS "proposalId",p.status,p.created_at AS "createdAt"
          FROM ${operations} o JOIN ${proposals} p ON p.id=o.proposal_id AND p.actor_id=o.actor_id
          JOIN ${audits} a ON a.proposal_id=p.id AND a.kind=p.status
          WHERE o.actor_id=$1 AND o.operation_id=$2`,[actor,op])).rows[0];
        return row?{fingerprint:row.fingerprint,receipt:{proposalId:row.proposalId,status:row.status,createdAt:iso(row.createdAt)}}:null;
      },
      async findByPairOrReference(pair,ref){
        const row=(await c.query<BrokerProposalRecord>(`SELECT id,requirement_id AS "requirementId",property_id AS "propertyId",
          requirement_code AS "requirementCode",property_code AS "propertyCode",pair_key AS "pairKey",reference_key AS "referenceKey",
          requirement_version::float8 AS "requirementVersion",property_version::float8 AS "propertyVersion",
          transaction_type AS transaction,carpet_sqft AS "carpetSqFt",amount_inr AS "amountInr",actor_id AS "actorId",
          created_at AS "createdAt",status FROM ${proposals} WHERE (lower(requirement_id),lower(property_id))=($1::jsonb->>0,$1::jsonb->>1)
          OR (lower(requirement_code),lower(property_code))=($2::jsonb->>0,$2::jsonb->>1) LIMIT 1`,[pair,ref])).rows[0];
        return row?{...row,createdAt:iso(row.createdAt)}:null;
      },
      async insertProposal(p){
        await c.query(`INSERT INTO ${proposals} (id,requirement_id,property_id,requirement_code,property_code,pair_key,reference_key,
          requirement_version,property_version,transaction_type,carpet_sqft,amount_inr,actor_id,created_at,status)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
          [p.id,p.requirementId,p.propertyId,p.requirementCode,p.propertyCode,p.pairKey,p.referenceKey,p.requirementVersion,p.propertyVersion,
            p.transaction,p.carpetSqFt,p.amountInr,p.actorId,p.createdAt,p.status]);
      },
      async appendAudit(a){
        await c.query(`INSERT INTO ${audits} (id,proposal_id,actor_id,kind,requirement_version,property_version,occurred_at) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
          [a.id,a.proposalId,a.actorId,a.kind,a.requirementVersion,a.propertyVersion,a.occurredAt]);
      },
      async insertOperation(actor,op,o){
        await c.query(`INSERT INTO ${operations} (actor_id,operation_id,fingerprint,proposal_id) VALUES ($1,$2,$3,$4)`,
          [actor,op,o.fingerprint,o.receipt.proposalId]);
      },
    };
  }
  return {
    async transaction<T>(work:(tx:BrokerProposalTransaction)=>Promise<T>):Promise<T>{
      for(let attempt=0;attempt<5;attempt++){
        const c=await pool.connect();let discard=false;
        try{
          await c.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
          await c.query("SET LOCAL lock_timeout = '5s'");
          await c.query("SET LOCAL statement_timeout = '10s'");
          // Conservative fixture-only lock: prevent evidence phantoms, revocations and updates
          // while resolving identities. A production adapter needs indexed canonical locks.
          await c.query(`LOCK TABLE ${actors},${requirements},${properties} IN SHARE MODE`);
          if(options.canonicalConsent===true)await c.query(`LOCK TABLE ${t('crm_links')},${t('crm_requirements')},${t('crm_clients')},${t('crm_consents')} IN SHARE MODE`);
          const result=await work(port(c));
          await c.query('COMMIT');return result;
        }catch(error){
          try{await c.query('ROLLBACK');}catch{discard=true;}
          const e=error as {code?:string;constraint?:string};
          const retryable=e.code==='40001'||e.code==='40P01'||(e.code==='23505'&&
            ['broker_proposal_pair_unique','broker_proposal_reference_unique','broker_proposal_operation_pk'].includes(e.constraint??''));
          if(!retryable||discard||attempt===4)throw error;
        }finally{c.release(discard);}
      }
      throw new Error('Proposal transaction retry exhausted');
    },
  };
}
