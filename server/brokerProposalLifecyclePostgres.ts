import type { Pool, PoolClient } from 'pg';
import { auditBrokerRequirements, readRequirementAuditSnapshot, readRequirementInventorySnapshot } from '../src/utils/brokerPartnerMatch.ts';
import type { BrokerProposalActor } from './brokerProposalRepository.ts';
import type { ProposalLifecycleRepository, ProposalLifecycleTransaction, ProposalLifecycleBase, ProposalLifecycleState, ProposalCrmEvidence, ProposalLifecycleEvent, LifecycleStatus } from './brokerProposalLifecycle.ts';

/** Disposable fixture only. No live schema discovery, writes or migration. */
export function createProposalLifecyclePostgresRepository(pool:Pool,schema:string):ProposalLifecycleRepository{
  if(!/^broker_proposal_test_[a-f0-9]{32}$/.test(schema))throw Error('Disposable proposal schema required');
  const t=(n:string)=>'"'+schema+'"."'+n+'"';
  const actors=t('actors'),reqs=t('requirements'),props=t('properties'),proposals=t('proposals'),events=t('lifecycle_events');
  const links=t('crm_links'),crm=t('crm_requirements'),clients=t('crm_clients'),consents=t('crm_consents');
  function port(c:PoolClient):ProposalLifecycleTransaction{
    async function state(id:string):Promise<ProposalLifecycleState|null>{
      const p=(await c.query<ProposalLifecycleBase>(`SELECT id,requirement_id AS "requirementId",property_id AS "propertyId",requirement_version::float8 AS "requirementVersion",property_version::float8 AS "propertyVersion",transaction_type AS transaction FROM ${proposals} WHERE id=$1 FOR UPDATE`,[id])).rows[0];
      if(!p)return null;
      const e=(await c.query<{revision:number;status:LifecycleStatus}>(`SELECT revision::float8 AS revision,status FROM ${events} WHERE proposal_id=$1 ORDER BY revision DESC LIMIT 1`,[id])).rows[0];
      return {proposal:p,revision:e?.revision??1,status:e?.status??'Prepared for review'};
    }
    return {
      async lockActor(id){return (await c.query<BrokerProposalActor>(`SELECT id,role,status,division FROM ${actors} WHERE id=$1 FOR SHARE`,[id])).rows[0]??null;},
      lockState:state,
      async listEvents(id){
        const rows=(await c.query<ProposalLifecycleEvent>(`SELECT id,proposal_id AS "proposalId",revision::float8 AS revision,
          previous_revision::float8 AS "previousRevision",from_status AS "fromStatus",status,actor_id AS "actorId",
          occurred_at AS "occurredAt",crm_requirement_id AS "crmRequirementId",crm_requirement_version::float8 AS "crmRequirementVersion",
          consent_source_id AS "consentSourceId" FROM ${events} WHERE proposal_id=$1 ORDER BY revision`,[id])).rows;
        return rows.map(e=>({...e,occurredAt:new Date(e.occurredAt).toISOString()}));
      },
      lockEvidence:base=>lockProposalCrmEvidence(c,schema,base),
      async compareAndAppend(expected,e){
        if(e.proposalId!==expected.proposal.id||e.previousRevision!==expected.revision||e.revision!==expected.revision+1||e.fromStatus!==expected.status)return false;
        const current=await state(e.proposalId);
        if(!current||current.revision!==expected.revision||current.status!==expected.status)return false;
        const result=await c.query(`INSERT INTO ${events}(id,proposal_id,revision,previous_revision,from_status,status,actor_id,occurred_at,crm_requirement_id,crm_requirement_version,consent_source_id)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,[e.id,e.proposalId,e.revision,e.previousRevision,e.fromStatus,e.status,e.actorId,e.occurredAt,e.crmRequirementId,e.crmRequirementVersion,e.consentSourceId]);
        return result.rowCount===1;
      }
    };
  }
  return {async transaction<T>(work:(tx:ProposalLifecycleTransaction)=>Promise<T>):Promise<T>{
    for(let i=0;i<5;i++){
      const c=await pool.connect();let discard=false;
      try{
        await c.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
        await c.query("SET LOCAL lock_timeout='5s'");await c.query("SET LOCAL statement_timeout='10s'");
        // Fixture-only coarse locks protect against source/identity phantoms and revocations.
        await c.query(`LOCK TABLE ${actors},${reqs},${props},${links},${crm},${clients},${consents} IN SHARE MODE`);
        const result=await work(port(c));await c.query('COMMIT');return result;
      }catch(err){
        try{await c.query('ROLLBACK');}catch{discard=true;}
        const e=err as {code?:string;constraint?:string};
        if(discard||i===4||!(e.code==='40001'||e.code==='40P01'||(e.code==='23505'&&e.constraint==='broker_lifecycle_revision_unique')))throw err;
      }finally{c.release(discard);}
    }
    throw Error('Lifecycle transaction retry exhausted');
  }};
}

/** Same-connection canonical fixture evidence reader used for creation and review. Caller holds evidence locks. */
export async function lockProposalCrmEvidence(c:PoolClient,schema:string,base:ProposalLifecycleBase):Promise<ProposalCrmEvidence|null>{
  if(!/^broker_proposal_test_[a-f0-9]{32}$/.test(schema))throw Error('Disposable proposal schema required');
  const t=(n:string)=>'"'+schema+'"."'+n+'"';
  const actors=t('actors'),reqs=t('requirements'),props=t('properties'),links=t('crm_links'),crm=t('crm_requirements'),clients=t('crm_clients'),consents=t('crm_consents');
        const read=async(table:string,id:string)=>{
          const rows=(await c.query<{id:string;code:string;version:number;payload:unknown}>(`SELECT id,code,version::float8 AS version,payload FROM ${table} WHERE lower(btrim(id))=lower($1) FOR SHARE`,[id])).rows;
          if(rows.length!==1||rows[0].id!==id)return null;
          const row=rows[0];
          const codes=(await c.query<{id:string}>(`SELECT id FROM ${table} WHERE lower(btrim(code))=lower(btrim($1)) FOR SHARE`,[row.code])).rows;
          return codes.length===1&&codes[0].id===id?row:null;
        };
        const r=await read(reqs,base.requirementId),p=await read(props,base.propertyId);
        if(!r||!p||r.version!==base.requirementVersion||p.version!==base.propertyVersion)return null;
        const rr=readRequirementAuditSnapshot({ok:true,count:1,items:[r.payload]}),pp=readRequirementInventorySnapshot({ok:true,count:1,items:[p.payload]});
        if(!rr||!pp||rr[0].id!==r.id||rr[0].requirementCode!==r.code||pp[0].id!==p.id||pp[0].propertyCode!==p.code||
          rr[0].transactionType!==base.transaction||!auditBrokerRequirements(rr,pp).queues.candidates.length)return null;
        const row=(await c.query<ProposalCrmEvidence & {linkedBrokerVersion:number;linkedCrmVersion:number;brokerRole:string;clientRole:string;sourceChannel:string;consentDate:Date|string}>(`
          SELECT l.broker_requirement_id AS "brokerRequirementId",l.broker_version::float8 AS "linkedBrokerVersion",
          l.crm_version::float8 AS "linkedCrmVersion",l.broker_account_id AS "brokerAccountId",
          b.status='Active' AS "brokerAccountActive",b.role AS "brokerRole",
          c.id AS "crmRequirementId",c.version::float8 AS "crmRequirementVersion",c.source_id AS "crmSourceId",
          c.client_id AS "crmClientId",cl.verified_account_id AS "verifiedClientAccountId",
          a.status='Active' AS "clientAccountActive",a.role AS "clientRole",c.segment AS "crmSegment",
          c.transaction_type AS transaction,c.active AS "crmActive",l.verified AS "linkageVerified",
          co.source_id AS "consentSourceId",co.client_account_id AS "consentClientAccountId",
          co.version AS "consentVersion",co.consented_at AS "consentDate",co.revoked,co.channel AS "sourceChannel"
          FROM ${links} l JOIN ${crm} c ON c.id=l.crm_requirement_id
          JOIN ${clients} cl ON cl.id=c.client_id JOIN ${actors} a ON a.id=cl.verified_account_id
          JOIN ${actors} b ON b.id=l.broker_account_id JOIN ${consents} co ON co.source_id=c.source_id
          WHERE l.broker_requirement_id=$1 FOR SHARE OF l,c,cl,a,b,co`,[base.requirementId])).rows[0];
        if(!row||row.linkedBrokerVersion!==r.version||row.linkedCrmVersion!==row.crmRequirementVersion||
          row.brokerAccountId!==rr[0].postedByAccountId||row.brokerRole!=='Broker'||row.clientRole!=='Registered Client'||
          row.sourceChannel!=='Authenticated Portal')return null;
        return {...row,brokerRequirementVersion:r.version,propertyId:p.id,propertyVersion:p.version,consentAt:new Date(row.consentDate).toISOString()};
}
