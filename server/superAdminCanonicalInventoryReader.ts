import type { Pool, PoolClient } from 'pg';
import { ArchiveStatus, AvailabilityStatus, InventoryTab, UserRole, VerificationStatus, type PropertyItem } from '../src/types/tlc.js';
import { normalizeRole, resolveAuthoritativeRole } from './roles.js';
import type { OperationalSourceReader } from './superAdminOperationalAssembler.js';

type ReadInventory=NonNullable<OperationalSourceReader['readInventory']>;
type Scope=Parameters<ReadInventory>[0];
type Result=Awaited<ReturnType<ReadInventory>>;
type PoolPort=Pick<Pool,'connect'>;
type RawRow={id:unknown;property_code:unknown;verification_status:unknown;availability_status:unknown;version:unknown;payload:unknown};
const roles=new Set([UserRole.SUPER_ADMIN,UserRole.ADMIN,UserRole.COMMERCIAL_MANAGER]);
const tabs=new Set([InventoryTab.OFFICE_LEASE,InventoryTab.OFFICE_OUTRIGHT,InventoryTab.SHOP_LEASE,InventoryTab.SHOP_OUTRIGHT,InventoryTab.PRE_LEASED]);
const idPattern=/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
const reserved=/^(?:PUBLIC[-_ ]WEB|PUBLIC|GUEST|ANONYMOUS|UNKNOWN|REF(?:[:_-].*)?)$/i;
const unavailable=(reason:'read-failed'|'incomplete-scope'):Result=>({state:'unavailable',reason});
const cleanId=(v:unknown):v is string=>typeof v==='string'&&idPattern.test(v)&&!reserved.test(v);
const positive=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>0&&v<=Number.MAX_SAFE_INTEGER;
const microsecond=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/;
const instant=(v:unknown):v is string=>typeof v==='string'&&microsecond.test(v)&&Number.isFinite(Date.parse(v));
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);

/** Stored amount evidence is a proposed contract aligned with Segment03. A legacy
 * numeric amount or a client-supplied unit label is not independent evidence.
 * This is a separate trusted repository port, not proof of provenance by itself. */
export interface PersistedCommercialPriceEvidence {
  propertyId:string; propertyCode:string; version:string;
  currency:'INR'; kind:'lease'|'sale'|'pre-leased';
  priceOrRent:number; rent:number|null; priceSale:number|null;
}
export type PriceEvidenceReader=(client:PoolClient,identities:readonly Readonly<{id:string;code:string;version:string;projectId?:string;sourceRef?:string}>[])=>Promise<readonly PersistedCommercialPriceEvidence[]>;
type Options={maxRows?:number;connectTimeoutMs?:number;readPriceEvidence?:PriceEvidenceReader;authorizeScope?:(client:PoolClient,scope:Scope)=>Promise<boolean>};

function matchesPrice(p:PropertyItem,e:PersistedCommercialPriceEvidence|undefined,version:string):boolean{
  if(!e||e.propertyId!==p.id||e.propertyCode!==p.propertyCode||e.version!==version||e.currency!=='INR')return false;
  const kind=p.tab===InventoryTab.PRE_LEASED?'pre-leased':
    p.tab===InventoryTab.OFFICE_LEASE||p.tab===InventoryTab.SHOP_LEASE?'lease':'sale';
  if(e.kind!==kind||!positive(e.priceOrRent)||p.priceOrRent!==e.priceOrRent)return false;
  const rent=p.rent??null, sale=p.priceSale??null;
  if(rent!==e.rent||sale!==e.priceSale)return false;
  return kind==='lease'?e.rent===e.priceOrRent&&e.priceSale===null:
    e.priceSale===e.priceOrRent&&(kind==='sale'?e.rent===null:e.rent===null||positive(e.rent));
}
/** Acquire bounded pool connection; a late connection is released without querying. */
async function acquire(pool:PoolPort,ms:number):Promise<PoolClient>{
  let expired=false;let timer:ReturnType<typeof setTimeout>|undefined;
  const connection=pool.connect().then(client=>{if(expired){client.release();throw Error('acquisition expired');}return client;});
  try{return await Promise.race([connection,new Promise<never>((_,reject)=>{
    timer=setTimeout(()=>{expired=true;reject(Error('acquisition expired'));},ms);
  })]);}finally{if(timer)clearTimeout(timer);}
}
/**
 * Isolated PostgreSQL adapter candidate. No pool creation, credentials, startup
 * registration, migrations or writes. SQL uses the existing profile/property
 * columns. Full population of commercial records (not public-only) in one
 * read-only repeatable-read transaction. Explicit pool acquisition and SQL
 * timeout; evidence adapter must use the supplied connection and respect budget.
 * No fabricated canonical data. Missing price evidence withholds the inventory
 * section rather than asserting incorrect public/available totals.
 */
export function createOperationalInventoryReader(pool:PoolPort,options:Options={}):ReadInventory{
  const maxRows=options.maxRows??5000,connectTimeoutMs=options.connectTimeoutMs??2000;
  if(!Number.isSafeInteger(maxRows)||maxRows<1||maxRows>10000||
    !Number.isSafeInteger(connectTimeoutMs)||connectTimeoutMs<1||connectTimeoutMs>10000)throw Error('Invalid inventory reader policy');
  return async(scope:Scope):Promise<Result>=>{
    if(!scope||!cleanId(scope.actorId)||scope.segment!=='Commercial'||scope.coverage!=='commercial-management')
      return unavailable('incomplete-scope');
    let client:PoolClient|undefined, begun=false;
    try{
      client=await acquire(pool,connectTimeoutMs);
      await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');begun=true;
      await client.query("SET LOCAL statement_timeout = '2000ms'");
      await client.query("SET LOCAL lock_timeout = '500ms'");
      const profile=await client.query<{user_id:string;email:string;role:string;status:string}>(
        'SELECT user_id,email,role,status FROM tlc_user_profiles WHERE user_id = $1 LIMIT 2',[scope.actorId]);
      const actor=profile.rows[0];
      if(profile.rows.length!==1||!actor||actor.user_id!==scope.actorId||actor.status!=='Active'||
        typeof actor.email!=='string'||!roles.has(normalizeRole(actor.role))||
        resolveAuthoritativeRole(actor.role,actor.email)!==normalizeRole(actor.role)){
        await client.query('ROLLBACK');begun=false;return unavailable('incomplete-scope');
      }
      if(options.authorizeScope&&!await options.authorizeScope(client,scope)){
        await client.query('ROLLBACK');begun=false;return unavailable('incomplete-scope');
      }
      const result=await client.query<RawRow & {observed_at:unknown}>(
        `SELECT id, property_code, verification_status, availability_status,
          to_char(updated_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS version,
          to_char(transaction_timestamp() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS observed_at,
          payload
          FROM tlc_properties WHERE payload->>'portfolio' = $1
          ORDER BY id LIMIT $2`,['Commercial',maxRows+1]);
      // SQL filters only on persisted portfolio; column/payload identity and status
      // are checked independently. Unknown portfolio rows need separate data-quality audit.
      if(result.rows.length>maxRows){await client.query('ROLLBACK');begun=false;return unavailable('incomplete-scope');}
      const stamp=await client.query<{observed_at:unknown}>(
        `SELECT to_char(transaction_timestamp() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS observed_at`);
      const observedAt=stamp.rows[0]?.observed_at;
      if(stamp.rows.length!==1||!instant(observedAt))throw Error('snapshot timestamp');
      const ids=new Set<string>(),codes=new Set<string>(),records:PropertyItem[]=[];
      const versions:Array<Readonly<{id:string;code:string;version:string;projectId?:string;sourceRef?:string}>>=[];
      for(const row of result.rows){
        const p=row.payload;
        if(!record(p)||!cleanId(row.id)||typeof row.property_code!=='string'||!row.property_code.trim()||
          row.property_code!==row.property_code.trim()||p.id!==row.id||p.propertyCode!==row.property_code||
          p.portfolio!=='Commercial'||!tabs.has(p.tab as InventoryTab)||
          p.verificationStatus!==row.verification_status||p.availabilityStatus!==row.availability_status||
          !Object.values(VerificationStatus).includes(p.verificationStatus as VerificationStatus)||
          !Object.values(AvailabilityStatus).includes(p.availabilityStatus as AvailabilityStatus)||
          !Object.values(ArchiveStatus).includes(p.archiveStatus as ArchiveStatus)||
          !instant(row.version)||row.version>observedAt||row.observed_at!==observedAt||
          ids.has(row.id)||codes.has(row.property_code.toUpperCase()))throw Error('canonical row mismatch');
        ids.add(row.id);codes.add(row.property_code.toUpperCase());
        versions.push(Object.freeze({id:row.id,code:row.property_code,version:row.version,
          projectId:typeof p.projectId==='string'?p.projectId:undefined,sourceRef:typeof p.sourceRef==='string'?p.sourceRef:undefined}));
        // Raw rows are never emitted by the dashboard; minimize copied fields even within reader.
        const keys=['id','propertyCode','portfolio','tab','projectName','location','remarks','verificationStatus','availabilityStatus',
          'archiveStatus','approvalStatus','sourceMissingFromMasterSheet','lastVerifiedDate','sourceRef','carpetAreaSqFt','builtUpAreaSqFt',
          'saleableAreaSqFt','priceOrRent','priceSale','rent'] as const;
        const projected=Object.fromEntries(keys.map(k=>[k,p[k]])) as unknown as PropertyItem;
        records.push(projected);
      }
      // For any row that could be counted as published, require independent
      // canonical amount evidence. Do not change approval/verification to hide gaps.
      const publishCandidates=records.filter(p=>p.approvalStatus==='Approved'&&p.archiveStatus!==ArchiveStatus.ARCHIVED&&
        !p.sourceMissingFromMasterSheet&&[AvailabilityStatus.AVAILABLE,AvailabilityStatus.ON_HOLD,AvailabilityStatus.UNDER_NEGOTIATION,AvailabilityStatus.TOKEN_RECEIVED].includes(p.availabilityStatus));
      if(publishCandidates.length){
        if(!options.readPriceEvidence){await client.query('ROLLBACK');begun=false;return unavailable('incomplete-scope');}
        const expected=versions.filter(v=>publishCandidates.some(p=>p.id===v.id));
        const evidence=await options.readPriceEvidence(client,Object.freeze(expected));
        const byId=new Map<string,PersistedCommercialPriceEvidence>();
        if(!Array.isArray(evidence)||evidence.length!==expected.length)throw Error('price evidence population');
        for(const e of evidence){if(!e||byId.has(e.propertyId))throw Error('duplicate price evidence');byId.set(e.propertyId,e);}
        if(publishCandidates.some(p=>!matchesPrice(p,byId.get(p.id),expected.find(v=>v.id===p.id)!.version)))
          throw Error('price evidence mismatch');
      }
      await client.query('COMMIT');begun=false;
      return {state:'complete',source:'inventory',authority:'canonical-repository',scope,observedAt,records};
    }catch{
      if(client&&begun)try{await client.query('ROLLBACK');}catch{client.release(true);client=undefined;}
      return unavailable('read-failed');
    }finally{client?.release();}
  };
}
