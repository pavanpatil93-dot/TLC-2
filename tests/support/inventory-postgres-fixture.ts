import { createHash, randomUUID } from 'node:crypto';
import { Pool, type PoolClient } from 'pg';
import { buildInventoryRetentionPlan, type InventoryEvidence, type InventoryAuditRepository,
  type InventoryAuditTransaction, type InventoryAuditRecord, type SourceEvidence, type StagingEvidence } from '../../server/inventoryReconciliationContract.js';

// Disposable synthetic CI database only. No configuration or connection string
// from app/staging/production environments. Never instantiate from runtime.
export function syntheticInventoryPool() {
  if(process.env.TLC_SYNTHETIC_INVENTORY_DB!=='1')throw Error('Synthetic inventory fixture disabled');
  return new Pool({host:'127.0.0.1',port:55433,database:'tlc_inventory_fixture',
    user:'tlc_fixture',password:'fixture-only-password',ssl:false,max:5});
}
const digest=(v:unknown)=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const SHEET='1GPHd1AB89yxf6CqvmGKvR68kVUxZ26Eh5xSWD4HE5-0';
export interface FixtureProperty {
  id:string; code:string; sourceRef:string; projectId?:string; projectName:string;
  location:string; unit:string; tower?:string; tab:string; portfolio:'Commercial'|'Residential';
  approvalStatus:string; verificationStatus:string; archiveStatus:string;
  media:unknown[]; ownerPhone:string; brokerPhone:string; sourceMissingFromMasterSheet:boolean;
}
export class InventoryPostgresFixture implements InventoryAuditRepository {
  // Generated internally: never interpolate caller-supplied identifiers.
  private readonly schema='inv_fixture_'+randomUUID().replace(/-/g,'');
  constructor(private readonly pool:Pool,private readonly clock:()=>number){}
  async setup(source:SourceEvidence[],properties:FixtureProperty[]) {
    const c=await this.pool.connect();
    try {
      await c.query('BEGIN');
      await c.query('CREATE SCHEMA '+this.schema);
      await c.query('CREATE TABLE '+this.schema+'.source_rows (ref text PRIMARY KEY, payload jsonb NOT NULL)');
      await c.query('CREATE TABLE '+this.schema+'.properties (id text PRIMARY KEY, code text NOT NULL, version bigint NOT NULL DEFAULT 1, payload jsonb NOT NULL, CHECK (payload->>\'id\'=id), CHECK (payload->>\'code\'=code))');
      await c.query('CREATE UNIQUE INDEX ON '+this.schema+'.properties (lower(trim(code)))');
      await c.query('CREATE TABLE '+this.schema+'.metadata (singleton boolean PRIMARY KEY CHECK(singleton), revision text NOT NULL)');
      await c.query("INSERT INTO "+this.schema+".metadata VALUES (true,'rev1')");
      await c.query('CREATE TABLE '+this.schema+'.journal (digest text PRIMARY KEY, record jsonb NOT NULL)');
      for(const r of source)await c.query('INSERT INTO '+this.schema+'.source_rows VALUES ($1,$2)',[r.sourceRef,JSON.stringify(r)]);
      for(const r of properties)await c.query('INSERT INTO '+this.schema+'.properties(id,code,payload) VALUES ($1,$2,$3)',[r.id,r.code,JSON.stringify(r)]);
      await c.query('COMMIT');
    }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
  }
  async close(){await this.pool.query('DROP SCHEMA IF EXISTS '+this.schema+' CASCADE');}
  private async locked<T>(fn:(c:PoolClient)=>Promise<T>):Promise<T>{
    const c=await this.pool.connect();
    try {
      await c.query('BEGIN');
      // Full-population table locks block competing row writers and phantoms,
      // including inserts/deletes, until the current transaction commits.
      await c.query('LOCK TABLE '+this.schema+'.source_rows, '+this.schema+'.properties, '+this.schema+'.metadata, '+this.schema+'.journal IN SHARE ROW EXCLUSIVE MODE');
      const result=await fn(c);await c.query('COMMIT');return result;
    }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
  }
  private async revision(c:PoolClient):Promise<string>{
    return (await c.query('SELECT revision FROM '+this.schema+'.metadata')).rows[0].revision;
  }
  private async evidence(c:PoolClient):Promise<InventoryEvidence>{
    const rev=await this.revision(c), time=this.clock();
    const source=(await c.query('SELECT payload FROM '+this.schema+'.source_rows ORDER BY ref')).rows.map(({payload})=>({...payload,rowDigest:digest(payload)})) as SourceEvidence[];
    const staging=(await c.query('SELECT id,code,version::text,payload FROM '+this.schema+'.properties ORDER BY id')).rows.map(r=>{
      const p=r.payload;
      return {id:r.id,code:r.code,version:r.version,payloadDigest:digest(p),sourceRef:p.sourceRef,
        projectId:p.projectId,projectName:p.projectName,location:p.location,unit:p.unit,tower:p.tower,tab:p.tab,portfolio:p.portfolio};
    }) as StagingEvidence[];
    return {sheetId:SHEET,revisionBefore:rev,revisionAfter:await this.revision(c),sourceCapturedAt:time,stagingCapturedAt:time,
      fullSourcePopulation:true,fullStagingPopulation:true,expectedLeaseCount:source.filter(s=>s.sourceRef.startsWith('Commercial Lease')).length,
      expectedResaleCount:source.filter(s=>s.sourceRef.startsWith('Commercial Resale')).length,expectedStagingCount:staging.length,source,staging};
  }
  snapshot(){return this.locked(c=>this.evidence(c));}
  transaction<T>(fn:(tx:InventoryAuditTransaction)=>Promise<T>):Promise<T>{
    return this.locked(c=>fn({
      readLockedEvidence:()=>this.evidence(c),
      readCurrentSourceRevision:()=>this.revision(c),
      appendAuditOnce:async(record:InventoryAuditRecord)=>{
        const result=await c.query('INSERT INTO '+this.schema+'.journal VALUES ($1,$2) ON CONFLICT DO NOTHING',[record.evidenceDigest,JSON.stringify(record)]);
        return result.rowCount===1?'inserted':'already-present';
      }
    }));
  }
  // Synthetic CAS exercise only. Canonical project linkage is the sole permitted
  // field change; no approval, contacts, media, property code or ID writes.
  applyFixtureProjectLink(expected:InventoryEvidence,id:string,expectedVersion:string,projectId:string,afterWrite?:()=>Promise<void>){
    return this.locked(async c=>{
      const before=await this.evidence(c),now=this.clock();
      const proposed=buildInventoryRetentionPlan(expected,now),current=buildInventoryRetentionPlan(before,now);
      if(proposed.evidenceDigest!==current.evidenceDigest)throw Error('Stale full-population evidence');
      const row=before.staging.find(r=>r.id===id);
      if(!row||row.version!==expectedVersion||row.portfolio!=='Commercial'||row.projectId)throw Error('CAS identity/version conflict');
      const source=before.source.find(r=>r.sourceRef===row.sourceRef&&r.code.trim().toLowerCase()===row.code.trim().toLowerCase());
      if(!source||!projectId||source.projectId!==projectId||current.staging.find(r=>r.id===id)?.decision!=='retain-exact')
        throw Error('Unsafe mapping proposal');
      const old=(await c.query('SELECT payload FROM '+this.schema+'.properties WHERE id=$1',[id])).rows[0].payload;
      const saved=await c.query('UPDATE '+this.schema+".properties SET payload=jsonb_set(payload,'{projectId}',to_jsonb($3::text),true), version=version+1 WHERE id=$1 AND version=$2::bigint RETURNING id,code,version::text,payload",[id,expectedVersion,projectId]);
      if(saved.rowCount!==1)throw Error('CAS failed');
      const updated=saved.rows[0], {projectId:ignored,...protectedAfter}=updated.payload, {projectId:oldIgnored,...protectedBefore}=old;
      if(updated.id!==id||updated.code!==row.code||digest(protectedAfter)!==digest(protectedBefore)||
        updated.payload.projectId!==projectId)throw Error('Protected payload changed');
      if(afterWrite)await afterWrite();
      const after=await this.evidence(c);
      if(after.revisionAfter!==before.revisionAfter||after.staging.length!==before.staging.length||
          after.staging.some(r=>r.id!==id&&!before.staging.some(b=>b.id===r.id&&b.version===r.version&&b.payloadDigest===r.payloadDigest)))
        throw Error('Unexpected population change');
      return updated.version as string;
    });
  }
  async journalCount(){return Number((await this.pool.query('SELECT count(*) FROM '+this.schema+'.journal')).rows[0].count);}
  async readProperties(){return (await this.pool.query('SELECT payload,version::text FROM '+this.schema+'.properties ORDER BY id')).rows;}
}
