import type {Pool,PoolClient} from 'pg';
import {UserRole,type PropertyItem} from '../src/types/tlc.js';
import {decodeSelectionCodes,resolveSelectionScope,type SelectionCodes,type SelectionSnapshot} from '../src/utils/accountSelections.js';
import {createAccountSelectionHandler,SelectionAuthorizationError,validateSelectionAdditions,type ServerSelectionRepository,type SelectionTransaction,type SelectionHttpDependencies} from './accountSelectionHttp.js';
import type {AuthenticatedPrincipal} from './roles.js';

export const MAX_SELECTION_INVENTORY=20000;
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
async function readInventory(client:PoolClient):Promise<PropertyItem[]>{
  // Conservative initial approach: a SHARE table lock prevents identity,
  // publication and phantom changes until this transaction commits.
  // Not a high-throughput production design; review lock/latency with DEV1.
  await client.query('LOCK TABLE public.tlc_properties IN SHARE MODE');
  const result=await client.query<{id:string;property_code:string;verification_status:string;availability_status:string;payload:PropertyItem}>(
    `SELECT id, property_code, verification_status, availability_status,
      jsonb_build_object(
        'id',payload->'id','propertyCode',payload->'propertyCode',
        'portfolio',payload->'portfolio','tab',payload->'tab',
        'projectName',payload->'projectName','location',payload->'location',
        'archiveStatus',payload->'archiveStatus','approvalStatus',payload->'approvalStatus',
        'verificationStatus',payload->'verificationStatus','availabilityStatus',payload->'availabilityStatus',
        'sourceMissingFromMasterSheet',payload->'sourceMissingFromMasterSheet',
        'sourceRef',payload->'sourceRef','remarks',payload->'remarks',
        'priceOrRent',payload->'priceOrRent','carpetAreaSqFt',payload->'carpetAreaSqFt',
        'builtUpAreaSqFt',payload->'builtUpAreaSqFt','saleableAreaSqFt',payload->'saleableAreaSqFt'
      ) AS payload FROM public.tlc_properties ORDER BY id LIMIT $1`,[MAX_SELECTION_INVENTORY+1]);
  if(result.rows.length>MAX_SELECTION_INVENTORY)throw Error('Inventory snapshot too large');
  return result.rows.map(row=>{
    const p=row.payload;
    // Column/payload disagreement is never silently repaired or substituted.
    if(!p||p.id!==row.id||p.propertyCode!==row.property_code||p.verificationStatus!==row.verification_status||p.availabilityStatus!==row.availability_status||
       typeof p.projectName!=='string'||typeof p.location!=='string')throw Error('Inconsistent canonical inventory');
    return p;
  });
}
/** A repository is bound to one verified request. No pool is constructed here;
 * no environment lookup, schema installation or automatic DDL. */
export function createPostgresSelectionRepository(pool:Pool,binding:VerifiedSelectionBinding):ServerSelectionRepository{
  assertBinding(binding);
  const owner=binding.principal.id,role=binding.principal.role,digest=binding.sessionDigest;
  return {async transaction<T>(requestedOwner:string,operation:(tx:SelectionTransaction)=>Promise<T>):Promise<T>{
    if(requestedOwner!==owner)throw new SelectionAuthorizationError();
    const client=await pool.connect();let broken=false,active=true,replaced=false;
    let snapshot:PropertyItem[]|undefined;
    const assertOpen=()=>{if(!active)throw Error('Transaction closed');};
    const load=async()=>{assertOpen();const r=await client.query<{account_id:string;version:string;codes:unknown}>(
      'SELECT account_id,version::text AS version,codes FROM public.tlc_account_selections WHERE account_id=$1 FOR UPDATE',[owner]);return parseSnapshot(r.rows[0],owner);};
    const inventory=async()=>{assertOpen();snapshot??=await readInventory(client);return structuredClone(snapshot);};
    try{
      await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
      await client.query("SET LOCAL lock_timeout = '3s'");
      await client.query("SET LOCAL statement_timeout = '8s'");
      await client.query("SET LOCAL idle_in_transaction_session_timeout = '10s'");
      await assertAuthority(client,owner,role,digest);
      const result=await operation({load,inventory,async replace(expectedVersion,codes){
        assertOpen();if(replaced)throw Error('One replace per transaction');
        const validated=decodeSelectionCodes(codes);
        if(!validated||!Number.isSafeInteger(expectedVersion)||expectedVersion<0||expectedVersion>=Number.MAX_SAFE_INTEGER-1)throw Error('Invalid selection update');
        await assertAuthority(client,owner,role,digest);
        const current=await load();
        if((current?.version??0)!==expectedVersion)return false;
        if(!validateSelectionAdditions(current?.codes??empty(),validated,await inventory()))throw Error('Ineligible selection');
        const write=expectedVersion===0
          ?await client.query('INSERT INTO public.tlc_account_selections(account_id,version,codes) VALUES($1,1,$2::jsonb) ON CONFLICT(account_id) DO NOTHING RETURNING account_id',[owner,JSON.stringify(validated)])
          :await client.query('UPDATE public.tlc_account_selections SET version=version+1,codes=$3::jsonb WHERE account_id=$1 AND version=$2::bigint RETURNING account_id',[owner,String(expectedVersion),JSON.stringify(validated)]);
        if(write.rowCount!==1)return false;
        replaced=true;return true;
      }});
      // Recheck persisted role/status and session expiry before commit, including reads.
      await assertAuthority(client,owner,role,digest);
      await client.query('COMMIT');return result;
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
        return createPostgresSelectionRepository(deps.pool,binding).transaction(owner,operation);
      }}
    });
    return handler(request);
  };
}
