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
import { validateTrustedMapping, type CanonicalProjectEvidence } from '../../server/inventoryTrustedEvidence.js';
import { preparePricePatch, confirmsPersistedPrice, type StoredPriceIdentity } from '../../server/inventoryPriceMutation.js';
import type { CommercialPriceKind } from '../../server/inventoryPricingPolicy.js';

const digest=(v:unknown)=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const SHEET='1GPHd1AB89yxf6CqvmGKvR68kVUxZ26Eh5xSWD4HE5-0';
export interface FixtureActor {
  id:string; token:string; active:boolean; role:'admin'|'submitter'|'readonly';
}
export interface FixtureSetup {
  actors?:FixtureActor[];
  directory?:CanonicalProjectEvidence[];
}
export interface FixtureProperty {
  id:string; code:string; sourceRef:string; projectId?:string; projectName:string;
  location:string; unit:string; tower?:string; tab:string; portfolio:'Commercial'|'Residential';
  approvalStatus:string; verificationStatus:string; archiveStatus:string;
  media:unknown[]; ownerPhone:string; brokerPhone:string; sourceMissingFromMasterSheet:boolean;
  submittedById?:string; priceOrRent?:number; priceSale?:number|null; rent?:number|null; askingPriceUnit?:'INR';
}
export class InventoryPostgresFixture implements InventoryAuditRepository {
  // Generated internally: never interpolate caller-supplied identifiers.
  private readonly schema='inv_fixture_'+randomUUID().replace(/-/g,'');
  constructor(private readonly pool:Pool,private readonly clock:()=>number){}
  async setup(source:SourceEvidence[],properties:FixtureProperty[],options:FixtureSetup={}) {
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
      await c.query('CREATE TABLE '+this.schema+'.actors (id text PRIMARY KEY, token_digest text UNIQUE NOT NULL, active boolean NOT NULL, role text NOT NULL)');
      await c.query('CREATE TABLE '+this.schema+'.directory (id text PRIMARY KEY, payload jsonb NOT NULL)');
      await c.query('CREATE TABLE '+this.schema+'.mutation_audit (id text PRIMARY KEY, actor_id text NOT NULL, property_id text NOT NULL, old_version bigint NOT NULL, new_version bigint NOT NULL, action text NOT NULL, UNIQUE(property_id,new_version))');
      for(const a of options.actors??[])await c.query('INSERT INTO '+this.schema+'.actors VALUES ($1,$2,$3,$4)',[a.id,digest(a.token),a.active,a.role]);
      for(const p of options.directory??[])await c.query('INSERT INTO '+this.schema+'.directory VALUES ($1,$2)',[p.id,JSON.stringify(p)]);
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
      await c.query('LOCK TABLE '+this.schema+'.source_rows, '+this.schema+'.properties, '+this.schema+'.metadata, '+this.schema+'.journal, '+this.schema+'.actors, '+this.schema+'.directory, '+this.schema+'.mutation_audit IN SHARE ROW EXCLUSIVE MODE');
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
  private async authorize(c:PoolClient,token:string,payload:FixtureProperty,action:'edit'|'reverify'|'map'){
    const a=(await c.query('SELECT id,active,role FROM '+this.schema+'.actors WHERE token_digest=$1',[digest(token)])).rows[0];
    if(!a||!a.active||payload.portfolio!=='Commercial'||payload.archiveStatus==='Archived'||
      (a.role!=='admin'&&(action!=='edit'||a.role!=='submitter'||payload.submittedById!==a.id||
        payload.approvalStatus!=='Pending Review'||payload.verificationStatus!=='Pending')))throw Error('Forbidden actor scope');
    return a as {id:string;role:string;active:boolean};
  }
  private async auditMutation(c:PoolClient,actor:string,id:string,oldVersion:string,newVersion:string,action:string){
    await c.query('INSERT INTO '+this.schema+'.mutation_audit VALUES ($1,$2,$3,$4,$5,$6)',[randomUUID(),actor,id,oldVersion,newVersion,action]);
  }
  private async directoryReader(c:PoolClient){
    return {
      readSourceRevision:()=>this.revision(c),
      readCanonicalDirectory:async()=>{
        const rev=await this.revision(c);
        const projects=(await c.query('SELECT payload FROM '+this.schema+'.directory ORDER BY id')).rows.map(r=>r.payload) as CanonicalProjectEvidence[];
        return {sheetId:SHEET,revisionBefore:rev,revisionAfter:await this.revision(c),capturedAt:this.clock(),complete:true as const,expectedCount:projects.length,projects};
      }
    };
  }
  // New authenticated entrypoint; older applyFixtureProjectLink is a test-only
  // primitive retained to exercise the historical contract, not a route.
  applyTrustedFixtureMapping(token:string,expected:InventoryEvidence,id:string,version:string,projectId:string,afterAudit?:()=>Promise<void>){
    return this.locked(async c=>{
      const record=(await c.query('SELECT payload FROM '+this.schema+'.properties WHERE id=$1',[id])).rows[0];
      if(!record)throw Error('Forbidden actor scope');
      const actor=await this.authorize(c,token,record.payload,'map');
      const current=await this.evidence(c);
      if(buildInventoryRetentionPlan(expected,this.clock()).evidenceDigest!==buildInventoryRetentionPlan(current,this.clock()).evidenceDigest)
        throw Error('Stale full-population evidence');
      const reader=await this.directoryReader(c);
      const proposal=await validateTrustedMapping(reader,current,{propertyId:id,expectedVersion:version,projectId},this.clock);
      const saved=await c.query('UPDATE '+this.schema+".properties SET payload=jsonb_set(payload,'{projectId}',to_jsonb($3::text),true), version=version+1 WHERE id=$1 AND version=$2::bigint RETURNING id,code,version::text,payload",[id,version,proposal.projectId]);
      if(saved.rowCount!==1)throw Error('CAS failed');
      const row=saved.rows[0], {projectId:_new,...protectedAfter}=row.payload,{projectId:_old,...protectedBefore}=record.payload;
      if(row.id!==id||row.code!==record.payload.code||row.payload.projectId!==projectId||digest(protectedAfter)!==digest(protectedBefore))throw Error('Protected payload changed');
      await this.auditMutation(c,actor.id,id,version,row.version,'project-link');
      if(afterAudit)await afterAudit();
      // Source/directory remain locked in the synthetic transaction. Real
      // external Google reads cannot be made atomic by these database locks.
      const directory=await reader.readCanonicalDirectory();
      const checked=await validateTrustedMapping(reader,current,{propertyId:id,expectedVersion:version,projectId},this.clock);
      if(checked.directoryDigest!==proposal.directoryDigest||directory.revisionAfter!==proposal.revision)throw Error('Directory drift');
      return row.version as string;
    });
  }
  applyFixturePrice(token:string,id:string,version:string,raw:unknown,mode:'edit'|'reverify',afterAudit?:()=>Promise<void>){
    return this.locked(async c=>{
      const stored=(await c.query('SELECT id,code,version::text,payload FROM '+this.schema+'.properties WHERE id=$1',[id])).rows[0];
      if(!stored)throw Error('Forbidden actor scope');
      const actor=await this.authorize(c,token,stored.payload,mode);
      if(stored.version!==version)throw Error('Stale price version');
      const p=stored.payload as FixtureProperty;
      const kind:CommercialPriceKind|undefined=p.tab==='Off Lease'||p.tab==='Shop Lease'?'lease':p.tab==='Off Out'||p.tab==='Shop Out'?'sale':p.tab==='Pre - Leased'?'pre-leased':undefined;
      if(!kind)throw Error('Unsupported commercial transaction');
      const identity=(row:any):StoredPriceIdentity=>({id:row.id,propertyCode:row.code,version:row.version,kind,
        priceOrRent:row.payload.priceOrRent,priceSale:row.payload.priceSale,rent:row.payload.rent,askingPriceUnit:row.payload.askingPriceUnit});
      // Fixture represents an authenticated, explicitly INR-denominated form.
      // No role, currency, property identity or publication state from body.
      const proposal=preparePricePatch({active:actor.active,canEdit:true,canReverify:actor.role==='admin',kind,explicitINR:true},identity(stored),version,raw,mode);
      if(!proposal.ok)throw Error('Price rejected: '+proposal.reason);
      const saved=await c.query('UPDATE '+this.schema+'.properties SET payload=payload || $3::jsonb, version=version+1 WHERE id=$1 AND version=$2::bigint RETURNING id,code,version::text,payload',[id,version,JSON.stringify(proposal.price.amounts)]);
      if(saved.rowCount!==1)throw Error('Price CAS failed');
      const row=saved.rows[0];
      const protectedFields=(p:any)=>{const {priceOrRent,priceSale,rent,askingPriceUnit,...rest}=p;return rest;};
      if(!confirmsPersistedPrice(proposal,identity(row),kind)||digest(protectedFields(p))!==digest(protectedFields(row.payload)))throw Error('Price readback failed');
      await this.auditMutation(c,actor.id,id,version,row.version,mode==='reverify'?'price-reverify':'price-edit');
      if(afterAudit)await afterAudit();
      return {version:row.version as string,amounts:proposal.price.amounts};
    });
  }
  async mutationAudits(){return (await this.pool.query('SELECT actor_id,property_id,old_version::text,new_version::text,action FROM '+this.schema+'.mutation_audit ORDER BY new_version')).rows;}
  async journalCount(){return Number((await this.pool.query('SELECT count(*) FROM '+this.schema+'.journal')).rows[0].count);}
  async readProperties(){return (await this.pool.query('SELECT payload,version::text FROM '+this.schema+'.properties ORDER BY id')).rows;}
}
