import type {Pool,PoolClient} from 'pg';
import {UserRole,type PropertyItem} from '../src/types/tlc.js';
import {decodeSelectionCodes,resolveSelectionScope,type SelectionCodes,type SelectionSnapshot} from '../src/utils/accountSelections.js';
import {createAccountSelectionHandler,SelectionAuthorizationError,validateSelectionAdditions,selectionAdditionCodes,type ServerSelectionRepository,type SelectionTransaction,type SelectionHttpDependencies} from './accountSelectionHttp.js';
import type {AuthenticatedPrincipal} from './roles.js';
import {assertSelectionSchema,validSelectionManifest,type SelectionSchemaManifest} from './accountSelectionSchemaAttestation.js';

export const MAX_SELECTION_COLLISION_ROWS=2048;
export const MAX_SELECTION_KEYS=404;
export const MAX_SELECTION_ROW_BYTES=8192;
const POOL_WAIT_MS=3000;
const TRANSACTION_BUDGET_MS=20000;
// Cooperative deployment fence. Approved migration runners must acquire the
// corresponding exclusive transaction lock before changing schema or grants.
export const SELECTION_DEPLOYMENT_KEY='tlc:selection:deployment:v1';
const canonicalCode=/^[a-z]{2,12}-[a-z0-9-]{1,48}$/;
const empty=():SelectionCodes=>({favorites:[],shortlist:[],compare:[]});
export interface VerifiedSelectionBinding{
  principal:AuthenticatedPrincipal;
  /** Opaque verified session identifier digest, NOT a bearer token or client field.
   * DEV1 must bind to authoritative revocation state; fixture table alone is not auth. */
  sessionDigest:string;
}
export interface PostgresSelectionDependencies{
  pool:Pool;
  authenticate(request:Request):Promise<VerifiedSelectionBinding|null>;
  authorizeWrite:SelectionHttpDependencies['authorizeWrite'];
  /** Required for any proposed production mount; omitted only by old disposable fixtures. */
  schemaManifest?:SelectionSchemaManifest;
}
function assertBinding(binding:VerifiedSelectionBinding){
  const p=binding.principal;
  if(p.tokenVerified!==true||resolveSelectionScope({status:'authenticated',accountId:p.id,accountStatus:p.status}).kind!=='account'||!Object.values(UserRole).includes(p.role)||p.role===UserRole.GUEST||! /^[a-f0-9]{64}$/.test(binding.sessionDigest))throw new SelectionAuthorizationError();
}
function parseSnapshot(row:{account_id:string;version:string;codes:unknown}|undefined,owner:string):SelectionSnapshot|null{
  if(!row)return null;
  const version=Number(row.version),codes=decodeSelectionCodes(row.codes);
  if(row.account_id!==owner||typeof row.version!=='string'||!/^(0|[1-9]\d*)$/.test(row.version)||!Number.isSafeInteger(version)||version<1||version>=Number.MAX_SAFE_INTEGER||!codes)throw Error('Invalid stored selection');
  return {accountId:owner,version,codes};
}
async function assertAuthority(client:PoolClient,owner:string,role:UserRole,digest:string){
  // Lock owner first; concurrent owner updates serialize even before first insert.
  // Never fall back to email matching, guessed role or missing profile.
  const profile=await client.query<{user_id:string;role:string;status:string}>(
    'SELECT user_id, role, status FROM public.tlc_user_profiles WHERE user_id=$1 FOR UPDATE',[owner]);
  if(profile.rowCount!==1||profile.rows[0].user_id!==owner||profile.rows[0].role!==role||profile.rows[0].status!=='Active')throw new SelectionAuthorizationError();
  // Proposal only: this row must be maintained by the authoritative session
  // lifecycle in the same locking domain. Expiry uses wall clock, not tx start.
  const session=await client.query(
    'SELECT account_id FROM public.tlc_selection_session_authority WHERE account_id=$1 AND session_digest=$2 AND revoked_at IS NULL AND expires_at>clock_timestamp() FOR SHARE',[owner,digest]);
  if(session.rowCount!==1)throw new SelectionAuthorizationError();
}
/** A scoped reader requires the reviewed DB writer protocol. Missing or disabled
 * guards fail closed. DDL/privileged bypass must be excluded by operational
 * permissions; these catalog checks are a deployment guard, not a DDL firewall. */
async function assertInventoryProtocol(client:PoolClient){
  // ACCESS SHARE allows ordinary concurrent inventory DML, but prevents TRUNCATE
  // or DROP crossing the validation window.
  await client.query('LOCK TABLE public.tlc_properties IN ACCESS SHARE MODE');
  const check=await client.query<{ready:boolean}>(`SELECT
    EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='public.tlc_properties'::regclass
      AND tgname='tlc_selection_identity_writer_v1' AND tgenabled='A'
      AND tgfoid='public.tlc_selection_identity_writer_v1()'::regprocedure
      AND tgtype=31 AND tgqual IS NULL AND tgattr::text='' AND NOT tgisinternal)
    AND (SELECT count(*)=2 FROM pg_constraint WHERE conrelid='public.tlc_properties'::regclass
      AND conname IN ('tlc_selection_code_domain_v1','tlc_selection_id_domain_v1') AND convalidated AND contype='c')
    AND (SELECT count(*)=3 FROM pg_index i JOIN pg_class c ON c.oid=i.indexrelid
      WHERE i.indrelid='public.tlc_properties'::regclass AND i.indisvalid AND i.indisready
      AND c.relname IN ('tlc_selection_column_code_v1','tlc_selection_payload_code_v1','tlc_selection_payload_id_v1'))
    AS ready`);
  if(check.rows[0]?.ready!==true)throw Error('Scoped inventory protocol unavailable');
}
const codeWhere="lower(property_code COLLATE \"C\")=ANY($1::text[]) OR lower((payload->>'propertyCode') COLLATE \"C\")=ANY($1::text[])";
const idWhere="id=ANY($2::text[]) OR payload->>'id'=ANY($2::text[])";
// Shared exact query texts, also used by EXPLAIN in the disposable benchmark.
export const SELECTION_IDENTITY_SQL=`SELECT id,payload->>'id' AS payload_id FROM public.tlc_properties WHERE ${codeWhere} ORDER BY id LIMIT $2`;
export const SELECTION_COLLISION_SQL=`SELECT id,property_code,verification_status,availability_status,
 CASE WHEN octet_length(payload::text)<=${MAX_SELECTION_ROW_BYTES} THEN payload ELSE NULL END AS payload
 FROM (SELECT id, property_code, verification_status, availability_status,
      jsonb_build_object(
        'id',payload->'id','propertyCode',payload->'propertyCode',
        'portfolio',payload->'portfolio','tab',payload->'tab',
        'projectName',payload->'projectName','location',payload->'location',
        'archiveStatus',payload->'archiveStatus','approvalStatus',payload->'approvalStatus',
        'verificationStatus',payload->'verificationStatus','availabilityStatus',payload->'availabilityStatus',
        'sourceMissingFromMasterSheet',payload->'sourceMissingFromMasterSheet',
        'sourceRef',payload->'sourceRef','remarks',payload->'remarks',
        'priceOrRent',payload->'priceOrRent','transactionType',payload->'transactionType','rent',payload->'rent','priceSale',payload->'priceSale','askingPriceUnit',payload->'askingPriceUnit','carpetAreaSqFt',payload->'carpetAreaSqFt',
        'builtUpAreaSqFt',payload->'builtUpAreaSqFt','saleableAreaSqFt',payload->'saleableAreaSqFt'
      ) AS payload FROM public.tlc_properties WHERE (${codeWhere}) OR (${idWhere}) ORDER BY id LIMIT $3) AS scoped_inventory`;
/** Bound checkout queue time without leaking a late-arriving client. No
 * automatic retry: an ambiguous commit or timeout requires a fresh GET. */
async function acquireClient(pool:Pool):Promise<PoolClient>{
  return new Promise((resolve,reject)=>{
    let expired=false;
    const timer=setTimeout(()=>{expired=true;reject(Error('Selection pool checkout timed out'));},POOL_WAIT_MS);
    pool.connect().then(client=>{clearTimeout(timer);if(expired)client.release();else resolve(client);},err=>{clearTimeout(timer);if(!expired)reject(err);});
  });
}
async function readInventory(client:PoolClient,requested:readonly string[]):Promise<PropertyItem[]>{
  const codes=[...new Set(requested)].sort();
  if(codes.length>MAX_SELECTION_KEYS||codes.some(c=>typeof c!=='string'||!canonicalCode.test(c)))throw Error('Invalid selection inventory scope');
  if(!codes.length)return [];
  await assertInventoryProtocol(client);
  // Shared locks on all requested codes include absent keys. The BEFORE DML
  // trigger obtains exclusive locks on old/new column and payload identities.
  await client.query("SELECT public.tlc_selection_lock_keys_v1($1::text[],true)",[codes.map(c=>'code:'+c)]);
  const identities=await client.query<{id:string;payload_id:string}>(
    SELECTION_IDENTITY_SQL,[codes,MAX_SELECTION_COLLISION_ROWS+1]);
  if(identities.rows.length>MAX_SELECTION_COLLISION_ROWS)throw Error('Inventory collision bound exceeded');
  const ids=[...new Set(identities.rows.flatMap(r=>[r.id,r.payload_id]))].sort();
  // Readers acquire code keys first, then IDs, exactly as the writer trigger.
  // No inventory row FOR UPDATE: a writer waiting on an advisory lock may
  // already hold a row lock. READ COMMITTED sees the last committed row.
  await client.query("SELECT public.tlc_selection_lock_keys_v1($1::text[],true)",[ids.map(id=>'id:'+id)]);
  const result=await client.query<{id:string;property_code:string;verification_status:string;availability_status:string;payload:PropertyItem}>(
    SELECTION_COLLISION_SQL,[codes,ids,MAX_SELECTION_COLLISION_ROWS+1]);
  if(result.rows.length>MAX_SELECTION_COLLISION_ROWS)throw Error('Inventory collision bound exceeded');
  return result.rows.map(row=>{
    const p=row.payload;
    if(!p||p.id!==row.id||p.propertyCode!==row.property_code||p.verificationStatus!==row.verification_status||p.availabilityStatus!==row.availability_status||
       typeof p.projectName!=='string'||typeof p.location!=='string')throw Error('Inconsistent canonical inventory');
    return p;
  });
}
/** A repository is bound to one verified request. No pool is constructed here;
 * no environment lookup, schema installation or automatic DDL. */
export function createPostgresSelectionRepository(pool:Pool,binding:VerifiedSelectionBinding,manifest?:SelectionSchemaManifest):ServerSelectionRepository{
  assertBinding(binding);
  const owner=binding.principal.id,role=binding.principal.role,digest=binding.sessionDigest;
  return {async transaction<T>(requestedOwner:string,operation:(tx:SelectionTransaction)=>Promise<T>):Promise<T>{
    if(requestedOwner!==owner)throw new SelectionAuthorizationError();
    const client=await acquireClient(pool);let broken=false,active=true,replaced=false;
    const deadline=Date.now()+TRANSACTION_BUDGET_MS;
    let scopeKey:string|undefined,snapshot:PropertyItem[]|undefined,failed=false;
    const assertOpen=()=>{if(!active||failed||Date.now()>deadline)throw Error('Selection transaction unavailable');};
    const guarded=async<T>(fn:()=>Promise<T>):Promise<T>=>{assertOpen();try{return await fn();}catch(err){failed=true;throw err;}};
    const load=()=>guarded(async()=>{const r=await client.query<{account_id:string;version:string;codes:unknown}>(
      'SELECT account_id,version::text AS version,codes FROM public.tlc_account_selections WHERE account_id=$1 FOR UPDATE',[owner]);return parseSnapshot(r.rows[0],owner);});
    const inventory=(codes:readonly string[])=>guarded(async()=>{
      // One bounded canonical scope per transaction. Prevent unbounded cached
      // snapshots and out-of-order acquisition of separate key batches.
      if(codes.length>MAX_SELECTION_KEYS)throw Error('Invalid selection inventory scope');
      const scope=[...new Set(codes)].sort(),key=JSON.stringify(scope);
      if(scopeKey!==undefined&&scopeKey!==key)throw Error('Selection inventory scope changed');
      scopeKey=key;snapshot??=await readInventory(client,scope);return structuredClone(snapshot);
    });
    try{
      await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
      await client.query("SET LOCAL lock_timeout = '3s'");
      await client.query("SET LOCAL statement_timeout = '8s'");
      await client.query("SET LOCAL idle_in_transaction_session_timeout = '10s'");
      if(manifest){
        // Shared fence protects against cooperating deployment operations, not
        // arbitrary privileged DDL. The existing bounded lock timeout applies.
        await client.query('SELECT pg_advisory_xact_lock_shared(hashtextextended($1,0))',[SELECTION_DEPLOYMENT_KEY]);
        // Transaction-local owner context derived solely from verified binding.
        await client.query("SELECT set_config('tlc.selection_account',$1,true)",[owner]);
        await assertSelectionSchema(client,manifest);
      }
      await assertAuthority(client,owner,role,digest);
      const result=await operation({load,inventory,replace(expectedVersion,codes){return guarded(async()=>{
        if(replaced)throw Error('One replace per transaction');
        const validated=decodeSelectionCodes(codes);
        if(!validated||!Number.isSafeInteger(expectedVersion)||expectedVersion<0||expectedVersion>=Number.MAX_SAFE_INTEGER-1)throw Error('Invalid selection update');
        await assertAuthority(client,owner,role,digest);
        const current=await load();
        if((current?.version??0)!==expectedVersion)return false;
        const previous=current?.codes??empty(),additions=selectionAdditionCodes(previous,validated);
        if(additions.length&&!validateSelectionAdditions(previous,validated,await inventory(additions)))throw Error('Ineligible selection');
        const write=expectedVersion===0
          ?await client.query('INSERT INTO public.tlc_account_selections(account_id,version,codes) VALUES($1,1,$2::jsonb) ON CONFLICT(account_id) DO NOTHING RETURNING account_id',[owner,JSON.stringify(validated)])
          :await client.query('UPDATE public.tlc_account_selections SET version=version+1,codes=$3::jsonb WHERE account_id=$1 AND version=$2::bigint RETURNING account_id',[owner,String(expectedVersion),JSON.stringify(validated)]);
        if(write.rowCount!==1)return false;
        replaced=true;return true;
      });}});
      // Recheck guard presence and persisted session expiry before commit.
      assertOpen();
      if(scopeKey!==undefined&&scopeKey!=='[]')await assertInventoryProtocol(client);
      if(manifest)await assertSelectionSchema(client,manifest);
      await assertAuthority(client,owner,role,digest);
      assertOpen();
      const committed=await client.query('COMMIT');
      if(committed.command!=='COMMIT')throw Error('Selection commit not confirmed');
      return result;
    }catch(err){try{await client.query('ROLLBACK');}catch{broken=true;}throw err;}
    finally{active=false;client.release(broken);}
  }};
}
/** Creates a request-local binding; no shared mutable owner across requests. */
export function createPostgresAccountSelectionHandler(deps:PostgresSelectionDependencies){
  return async(request:Request)=>{
    let binding:VerifiedSelectionBinding|null=null;
    const handler=createAccountSelectionHandler({
      async authenticate(req){binding=await deps.authenticate(req);return binding?.principal??null;},
      authorizeWrite:deps.authorizeWrite,
      repository:{async transaction(owner,operation){
        if(!binding)throw new SelectionAuthorizationError();
        return createPostgresSelectionRepository(deps.pool,binding,deps.schemaManifest).transaction(owner,operation);
      }}
    });
    return handler(request);
  };
}

/** Only this entrypoint is proposed for production. Explicit offline approval
 * required; the original factory remains for synthetic backwards compatibility. */
export function createAttestedPostgresAccountSelectionHandler(deps:PostgresSelectionDependencies & {schemaManifest:SelectionSchemaManifest}){
  if(!validSelectionManifest(deps.schemaManifest))throw Error('Selection schema approval missing');
  const manifest=Object.freeze({...deps.schemaManifest});
  return createPostgresAccountSelectionHandler({...deps,schemaManifest:manifest});
}
