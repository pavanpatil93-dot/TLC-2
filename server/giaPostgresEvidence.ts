import type { Pool, PoolClient } from 'pg';
import type { PropertyItem } from '../src/types/tlc.js';
import { GIA_SOURCE_SHEET } from './giaStrictEligibility.js';

// Opt-in contracts only. No pool creation, environment lookup, schema creation,
// migration or startup wiring. Caller supplies an authorized isolated pool.
export interface GiaVersionObservation { sheetId:string; version:string; revision:string; }
export interface GiaVersionLedger {
 observe(observation:GiaVersionObservation,signal:AbortSignal):Promise<void>;
 assertCurrent(observation:GiaVersionObservation,signal:AbortSignal):Promise<void>;
}
type Snapshot={items:PropertyItem[];readAt:string;complete:true;rowVersions:Readonly<Record<string,string>>};
type Options={timeoutMs?:number;maxRows?:number};
const unavailable=()=>Error('GIA PostgreSQL evidence unavailable');
const bound=(v:number|undefined,d:number,max:number)=>Number.isFinite(v)&&v!>0?Math.max(1,Math.min(Math.floor(v!),max)):d;
const validVersion=(v:unknown):v is string=>typeof v==='string'&&/^[1-9]\d{0,39}$/.test(v);
const validTime=(v:unknown):v is string=>typeof v==='string'&&Number.isFinite(Date.parse(v));

// Wall-clock deadline includes pool acquisition, SQL and commit. Destroy a
// checked-out connection on timeout/abort so an unfinished transaction cannot
// remain in the pool. Server statement/lock timeouts backstop the client.
async function transaction<T>(pool:Pick<Pool,'connect'>,signal:AbortSignal,timeout:number,readOnly:boolean,work:(client:PoolClient)=>Promise<T>):Promise<T>{
 if(signal.aborted)throw unavailable();
 let client:PoolClient|undefined,closed=false,expired=false;
 const release=(destroy=false)=>{if(client&&!closed){closed=true;client.release(destroy);}};
 let timer:ReturnType<typeof setTimeout>;
 let abort:()=>void=()=>{};
 const limit=new Promise<never>((_,reject)=>{
  abort=()=>{expired=true;release(true);reject(unavailable());};
  timer=setTimeout(abort,timeout);
  signal.addEventListener('abort',abort,{once:true});if(signal.aborted)abort();
 });
 const check=()=>{if(expired||signal.aborted)throw unavailable();};
 const run=async()=>{
  client=await pool.connect();
  if(expired||signal.aborted){release(true);throw unavailable();}
  try{
   await client.query(readOnly?'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY':'BEGIN');
   check();
   await client.query("SELECT set_config('statement_timeout',$1,true),set_config('lock_timeout',$1,true),set_config('idle_in_transaction_session_timeout',$1,true)",[String(timeout)]);
   check();
   const result=await work(client);check();
   await client.query('COMMIT');check();
   return result;
  }catch{
   if(!closed){try{await client.query('ROLLBACK');}catch{release(true);}}
   throw unavailable();
  }finally{release();}
 };
 try{return await Promise.race([run(),limit]);}catch{throw unavailable();}
 finally{clearTimeout(timer!);signal.removeEventListener('abort',abort);}
}

// Requires a separately provisioned ledger table with unique sheet_id,
// numeric(40,0) version, timestamptz modified_at; no DDL here. Atomic UPSERT
// serializes concurrent observers. Replays are idempotent; lower version or
// modification time is rejected, including after process restart.
export function createGiaPostgresVersionLedger(pool:Pick<Pool,'connect'>,options:Options={}):GiaVersionLedger{
 const timeout=bound(options.timeoutMs,3000,15000);
 return {async observe(o,signal){
  if(o?.sheetId!==GIA_SOURCE_SHEET||!validVersion(o.version)||!validTime(o.revision)||Date.parse(o.revision)>Date.now())throw unavailable();
  await transaction(pool,signal,timeout,false,async client=>{
   const r=await client.query(
    "INSERT INTO tlc_gia_source_version_floor(sheet_id,version,modified_at) VALUES($1,$2::numeric,$3::timestamptz) ON CONFLICT(sheet_id) DO UPDATE SET version=EXCLUDED.version,modified_at=EXCLUDED.modified_at WHERE tlc_gia_source_version_floor.version<=EXCLUDED.version AND tlc_gia_source_version_floor.modified_at<=EXCLUDED.modified_at RETURNING version::text",
    [o.sheetId,o.version,o.revision]);
   if(r.rowCount!==1||r.rows[0]?.version!==o.version)throw unavailable();
  });
 },async assertCurrent(o,signal){
  if(o?.sheetId!==GIA_SOURCE_SHEET||!validVersion(o.version)||!validTime(o.revision)||Date.parse(o.revision)>Date.now())throw unavailable();
  await transaction(pool,signal,timeout,true,async client=>{
   const result=await client.query('SELECT 1 FROM tlc_gia_source_version_floor WHERE sheet_id=$1 AND version=$2::numeric AND modified_at=$3::timestamptz',[o.sheetId,o.version,o.revision]);
   if(result.rowCount!==1)throw unavailable();
  });
 }};
}

// Full-population snapshot in a single repeatable-read, read-only transaction.
// Native row version strings preserve microseconds (not JS Date). No filtered
// GIA-only reads, no LIMIT that silently truncates. Oversized reads fail closed.
export function createGiaPostgresSnapshotReader(pool:Pick<Pool,'connect'>,options:Options={}):(signal:AbortSignal)=>Promise<Snapshot>{
 const timeout=bound(options.timeoutMs,4000,15000),maxRows=bound(options.maxRows,100000,100000);
 return signal=>transaction(pool,signal,timeout,true,async client=>{
  const stamp=await client.query("SELECT to_char(transaction_timestamp() AT TIME ZONE 'UTC','YYYY-MM-DD\"T\"HH24:MI:SS.US\"Z\"') AS read_at");
  const readAt=stamp.rows[0]?.read_at;if(!validTime(readAt))throw unavailable();
  const r=await client.query("SELECT id,property_code,verification_status,availability_status,payload,to_char(updated_at AT TIME ZONE 'UTC','YYYY-MM-DD\"T\"HH24:MI:SS.US\"Z\"') AS row_version FROM tlc_properties ORDER BY id LIMIT $1",[maxRows+1]);
  if(r.rows.length>maxRows)throw unavailable();
  const items:PropertyItem[]=[],versions:Record<string,string>=Object.create(null);
  for(const row of r.rows){
   const p=row.payload;
   if(!p||typeof p!=='object'||Array.isArray(p)||typeof row.id!=='string'||!row.id||typeof row.property_code!=='string'||
    p.id!==row.id||p.propertyCode!==row.property_code||p.verificationStatus!==row.verification_status||p.availabilityStatus!==row.availability_status||
    !validTime(row.row_version)||Date.parse(row.row_version)>Date.parse(readAt)||Object.prototype.hasOwnProperty.call(versions,row.id))throw unavailable();
   items.push(p);versions[row.id]=row.row_version;
  }
  return {items,readAt,complete:true,rowVersions:Object.freeze(versions)};
 });
}
