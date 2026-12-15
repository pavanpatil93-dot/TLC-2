import type { Pool, PoolClient } from 'pg';
import { resolveCanonicalCrmEvidence, resolveCanonicalAssignee, revalidateCanonicalActor } from './crmCanonicalEvidence.js';
import { createCanonicalEvidencePostgresReader } from './crmCanonicalEvidencePostgres.js';
import type { CrmFoundationRepository, CrmFoundationTransaction, CrmClientRecord, CrmRequirementRecord,
  CrmFoundationActivity, CrmSourceEvidence, CrmOperationRecord } from './crmFoundationRepository.js';

/**
 * Prototype adapter for the disposable CRM foundation schema only.
 * No connection discovery, DDL or runtime wiring. Production source evidence
 * must be resolved from canonical persisted rows by a reviewed integration.
 * The caller owns the pool. Retried callbacks must have no external effects.
 */
export function createCrmFoundationPostgresRepository(pool: Pool, schema: string, options: { canonicalEvidence?: boolean } = {}): CrmFoundationRepository {
  if (!/^crm_test_[a-f0-9]{32}$/.test(schema)) throw new Error('Disposable CRM schema required');
  const table = (name: string) => '"' + schema + '"."' + name + '"';
  const clients=table('clients'), requirements=table('requirements'), activities=table('activities');
  const operations=table('operations'), sources=table('source_evidence'), assignees=table('assignees');
  const accounts=table('verified_accounts');
  const requirementColumns = 'id, client_id AS "clientId", source_id AS "sourceId", segment, transaction_type AS transaction, description, assigned_to_id AS "assignedToId", version::float8 AS version, updated_at AS "updatedAt"';
  const clientColumns = 'id, verified_account_id AS "verifiedAccountId", created_at AS "createdAt"';
  const activityColumns = 'id, requirement_id AS "requirementId", actor_id AS "actorId", kind, version::float8 AS version, occurred_at AS "occurredAt", previous_assignee_id AS "previousAssigneeId", assigned_to_id AS "assignedToId"';
  const iso = (value: unknown): string => value instanceof Date ? value.toISOString() : String(value);
  const requirement = (row: CrmRequirementRecord): CrmRequirementRecord => ({...row,updatedAt:iso(row.updatedAt)});
  const client = (row: CrmClientRecord): CrmClientRecord => ({...row,createdAt:iso(row.createdAt)});
  const activity = (row: CrmFoundationActivity): CrmFoundationActivity => ({...row,occurredAt:iso(row.occurredAt)});
  function transactionPort(connection: PoolClient): CrmFoundationTransaction {
    const canonical = options.canonicalEvidence === true ? createCanonicalEvidencePostgresReader(connection,schema) : null;
    return {
      async revalidateActor(principal) {
        if(canonical)return revalidateCanonicalActor(canonical,principal);
        // Explicit legacy synthetic fixture authority; never a production fallback.
        return Boolean((await connection.query(`SELECT account_id FROM ${table('test_actors')} WHERE account_id=$1 AND role=$2 AND division=$3 AND active=true FOR SHARE`,[principal.id,principal.role,principal.division])).rowCount);
      },
      async getClient(id) {
        const row=(await connection.query<CrmClientRecord>(`SELECT ${clientColumns} FROM ${clients} WHERE id=$1 FOR SHARE`,[id])).rows[0];
        return row?client(row):null;
      },
      async resolveSource(id) {
        if(canonical){const result=await resolveCanonicalCrmEvidence(canonical,id);return result.ok?result.evidence:null;}
        // A shared row lock prevents consent/scope changes during a write.
        const row = (await connection.query<CrmSourceEvidence>(
          `SELECT source_id AS "sourceId", segment, consent_verified AS "consentVerified", verified_account_id AS "verifiedAccountId" FROM ${sources} WHERE source_id=$1 FOR SHARE`,[id])).rows[0];
        if (!row) return null;
        if (row.verifiedAccountId !== null) {
          const account = await connection.query(`SELECT account_id FROM ${accounts} WHERE account_id=$1 AND active=true FOR SHARE`,[row.verifiedAccountId]);
          if (!account.rowCount) return null;
        }
        return row;
      },
      async isEligibleAssignee(id) {
        if(canonical)return resolveCanonicalAssignee(canonical,id);
        return Boolean((await connection.query(`SELECT account_id FROM ${assignees} WHERE account_id=$1 AND active=true AND commercial=true FOR SHARE`,[id])).rowCount);
      },
      async getOperation(actor,id) {
        const row=(await connection.query<{fingerprint:string; requirementId:string; clientId:string; version:number}>(
          `SELECT fingerprint, requirement_id AS "requirementId", client_id AS "clientId", version::float8 AS version FROM ${operations} WHERE actor_id=$1 AND operation_id=$2`,[actor,id])).rows[0];
        return row ? {fingerprint:row.fingerprint,receipt:{requirementId:row.requirementId,clientId:row.clientId,version:row.version}} : null;
      },
      async insertOperation(actor,id,op:CrmOperationRecord) {
        await connection.query(`INSERT INTO ${operations} (actor_id,operation_id,fingerprint,requirement_id,client_id,version) VALUES ($1,$2,$3,$4,$5,$6)`,[actor,id,op.fingerprint,op.receipt.requirementId,op.receipt.clientId,op.receipt.version]);
      },
      async findClientByVerifiedAccount(id) {
        const row=(await connection.query<CrmClientRecord>(`SELECT ${clientColumns} FROM ${clients} WHERE verified_account_id=$1`,[id])).rows[0];
        return row ? client(row) : null;
      },
      async insertClient(c) {
        await connection.query(`INSERT INTO ${clients} (id,verified_account_id,created_at) VALUES ($1,$2,$3)`,[c.id,c.verifiedAccountId,c.createdAt]);
      },
      async findRequirementBySource(id) {
        const row=(await connection.query<CrmRequirementRecord>(`SELECT ${requirementColumns} FROM ${requirements} WHERE source_id=$1`,[id])).rows[0];
        return row ? requirement(row) : null;
      },
      async getRequirement(id) {
        const row=(await connection.query<CrmRequirementRecord>(`SELECT ${requirementColumns} FROM ${requirements} WHERE id=$1`,[id])).rows[0];
        return row ? requirement(row) : null;
      },
      async insertRequirement(r) {
        await connection.query(`INSERT INTO ${requirements} (id,client_id,source_id,segment,transaction_type,description,assigned_to_id,version,updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,[r.id,r.clientId,r.sourceId,r.segment,r.transaction,r.description,r.assignedToId,r.version,r.updatedAt]);
      },
      async compareAndSetRequirement(expected,r) {
        if (r.version !== expected+1) return false;
        const result=await connection.query(`UPDATE ${requirements} SET description=$1,assigned_to_id=$2,version=$3,updated_at=$4 WHERE id=$5 AND version=$6 AND client_id=$7 AND source_id=$8 AND segment=$9 AND transaction_type=$10`,[r.description,r.assignedToId,r.version,r.updatedAt,r.id,expected,r.clientId,r.sourceId,r.segment,r.transaction]);
        return result.rowCount===1;
      },
      async appendActivity(a) {
        await connection.query(`INSERT INTO ${activities} (id,requirement_id,actor_id,kind,version,occurred_at,previous_assignee_id,assigned_to_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,[a.id,a.requirementId,a.actorId,a.kind,a.version,a.occurredAt,a.previousAssigneeId,a.assignedToId]);
      },
      async listActivities(id) {
        return (await connection.query<CrmFoundationActivity>(`SELECT ${activityColumns} FROM ${activities} WHERE requirement_id=$1 ORDER BY version`,[id])).rows.map(activity);
      },
    };
  }
  return {
    async transaction<T>(work: (tx: CrmFoundationTransaction)=>Promise<T>): Promise<T> {
      for(let attempt=0;attempt<8;attempt++) {
        const connection=await pool.connect();
        let discard=false;
        try {
          await connection.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
          await connection.query("SET LOCAL lock_timeout = '5s'");
          await connection.query("SET LOCAL statement_timeout = '10s'");
          const result=await work(transactionPort(connection));
          await connection.query('COMMIT');
          return result;
        } catch(error) {
          try { await connection.query('ROLLBACK'); } catch { discard=true; }
          const e=error as {code?:string;constraint?:string};
          // Retry only known serialization/deadlock or expected business-key
          // races. Never turn arbitrary unique violations into success.
          const retryable=e.code==='40001'||e.code==='40P01'||(e.code==='23505' &&
            ['crm_verified_account_unique','crm_source_unique','crm_operation_pk'].includes(e.constraint??''));
          if(!retryable || attempt===7 || discard) throw error;
        } finally { connection.release(discard); }
        // Desynchronize contenders after releasing the connection; bounded exponential jitter.
        const ceiling=Math.min(250,10*2**attempt);
        await new Promise<void>(resolve=>setTimeout(resolve,ceiling+Math.floor(Math.random()*ceiling)));
      }
      throw new Error('CRM transaction retry exhausted');
    },
  };
}
