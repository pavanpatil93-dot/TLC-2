import {ArchiveStatus,InventoryTab,UserRole,type PropertyItem} from '../src/types/tlc.js';
import type {AuthenticatedPrincipal} from './roles.js';
import {isVerifiedPublicAvailable} from './projections.js';
import {canonicalShortlistCode,uniqueShortlistInventory} from '../src/utils/publicShortlist.js';
import {decodeSelectionCodes,resolveSelectionScope,type SelectionCodes,type SelectionSnapshot} from '../src/utils/accountSelections.js';

export const ACCOUNT_SELECTION_PATH='/api/account/selections';
export const MAX_SELECTION_BYTES=32768;
/** Persisted authorization can change after initial token verification. */
export class SelectionAuthorizationError extends Error {}
const kinds=['favorites','shortlist','compare'] as const;
const empty=():SelectionCodes=>({favorites:[],shortlist:[],compare:[]});
const tabs=new Set([InventoryTab.OFFICE_LEASE,InventoryTab.OFFICE_OUTRIGHT,InventoryTab.SHOP_LEASE,InventoryTab.SHOP_OUTRIGHT,InventoryTab.PRE_LEASED]);
const finitePositive=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)&&v>0;
const clone=(c:SelectionCodes):SelectionCodes=>({favorites:[...c.favorites],shortlist:[...c.shortlist],compare:[...c.compare]});
export interface SelectionTransaction{
  /** Owner is fixed by the enclosing transaction; no cross-owner query. */
  load():Promise<SelectionSnapshot|null>;
  /** Complete authoritative collision set for the requested canonical codes,
   * including unpublished records and any conflicting column/payload IDs.
   * Publication/source identity changes must be serialized until commit. */
  inventory(codes:readonly string[]):Promise<readonly PropertyItem[]>;
  /** Atomic owner+version CAS; exactly one version increment, no upsert
   * overwriting another account. False means conflict, no write. */
  replace(expectedVersion:number,codes:SelectionCodes):Promise<boolean>;
}
export interface ServerSelectionRepository{
  /** Adapter must commit only on successful transaction completion and roll
   * back on throw. Must enforce the verified owner, recheck active account
   * authorization and serialize conflicting inventory/selection writes. */
  transaction<T>(owner:string,operation:(tx:SelectionTransaction)=>Promise<T>):Promise<T>;
}
export interface SelectionHttpDependencies{
  authenticate(request:Request):Promise<AuthenticatedPrincipal|null>;
  /** Required trusted authorization adapter: verify bearer/session binding and
   * CSRF/origin policy for cookie-backed writes. Never trust raw client IDs. */
  authorizeWrite(request:Request,principal:AuthenticatedPrincipal):Promise<boolean>;
  repository:ServerSelectionRepository;
}
type Update={expectedVersion:number;codes:SelectionCodes};
export function decodeSelectionUpdate(value:unknown):Update|null{
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==2||
    !Object.prototype.hasOwnProperty.call(value,'expectedVersion')||!Object.prototype.hasOwnProperty.call(value,'codes'))return null;
  const v=value as Update;
  const codes=decodeSelectionCodes(v.codes);
  return codes&&Number.isSafeInteger(v.expectedVersion)&&v.expectedVersion>=0&&v.expectedVersion<Number.MAX_SAFE_INTEGER-1?{expectedVersion:v.expectedVersion,codes}:null;
}
function checkedSnapshot(raw:SelectionSnapshot|null,owner:string):SelectionSnapshot{
  if(raw===null)return {accountId:owner,version:0,codes:empty()};
  const codes=decodeSelectionCodes(raw.codes);
  if(raw.accountId!==owner||!Number.isSafeInteger(raw.version)||raw.version<0||raw.version>=Number.MAX_SAFE_INTEGER||!codes)throw Error('Invalid repository snapshot');
  return {accountId:owner,version:raw.version,codes};
}
/** New selections use authoritative server publication rules. Existing unavailable
 * selections may be retained or removed, not reintroduced. No raw listing data
 * leaves this endpoint. Public browsing eligibility is NOT visit eligibility. */
export function selectionAdditionCodes(previous:SelectionCodes,next:SelectionCodes):string[]{
  return [...new Set(kinds.flatMap(k=>next[k].filter(c=>!previous[k].includes(c))))].sort();
}
export function validateSelectionAdditions(previous:SelectionCodes,next:SelectionCodes,inventory:readonly PropertyItem[]):boolean{
  const additions=new Set(selectionAdditionCodes(previous,next));
  if(!additions.size)return true;
  const valid=new Set(uniqueShortlistInventory(inventory).filter(p=>tabs.has(p.tab)&&p.archiveStatus===ArchiveStatus.ACTIVE&&isVerifiedPublicAvailable(p)&&finitePositive(p.priceOrRent)&&[p.carpetAreaSqFt,p.builtUpAreaSqFt,p.saleableAreaSqFt].some(finitePositive)).map(p=>canonicalShortlistCode(p.propertyCode)!));
  return [...additions].every(c=>valid.has(c));
}
const reply=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store, max-age=0','Pragma':'no-cache','Vary':'Authorization, Cookie','X-Content-Type-Options':'nosniff'}});
const error=(status:number,code:string)=>reply(status,{ok:false,code});
/** JSON syntax is validated by JSON.parse; reject repeated object keys globally.
 * The accepted schema has exactly five distinct keys across both objects. */
function parseUniqueJson(raw:string):unknown{
  const tokens=raw.match(/"(?:\\.|[^"\\])*"|[{}\[\]:,]|true|false|null|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g)??[];
  const seen=new Set<string>();
  for(let i=0;i<tokens.length-1;i++)if(tokens[i].startsWith('"')&&tokens[i+1]===':'){
    const key=JSON.parse(tokens[i]) as string;
    if(seen.has(key))throw Error('Duplicate JSON key');
    seen.add(key);
  }
  return JSON.parse(raw);
}
async function readUpdate(request:Request):Promise<{ok:true;update:Update}|{ok:false;status:number;code:string}>{
  const type=(request.headers.get('content-type')??'').trim().toLowerCase();
  if(!/^application\/json(?:\s*;\s*charset=utf-8)?$/.test(type)||!['','identity'].includes((request.headers.get('content-encoding')??'').toLowerCase()))return {ok:false,status:415,code:'UNSUPPORTED_MEDIA'};
  const declared=request.headers.get('content-length');
  if(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)>MAX_SELECTION_BYTES))return {ok:false,status:413,code:'PAYLOAD_TOO_LARGE'};
  if(!request.body)return {ok:false,status:400,code:'INVALID_SELECTION'};
  const reader=request.body.getReader();
  const chunks:Uint8Array[]=[];let size=0;
  try{
    while(true){const result=await reader.read();if(result.done)break;size+=result.value.byteLength;if(size>MAX_SELECTION_BYTES){void reader.cancel().catch(()=>{});return {ok:false,status:413,code:'PAYLOAD_TOO_LARGE'};}chunks.push(result.value);}
    const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length;}
    const update=decodeSelectionUpdate(parseUniqueJson(new TextDecoder('utf-8',{fatal:true}).decode(bytes)));
    return update?{ok:true,update}:{ok:false,status:400,code:'INVALID_SELECTION'};
  }catch{return {ok:false,status:400,code:'INVALID_SELECTION'};}finally{reader.releaseLock();}
}
/** Standalone Fetch-compatible handler, not mounted on the production server.
 * Authentication and mutation protection are mandatory injected adapters.
 * Never passes a request account identifier into the repository. */
export function createAccountSelectionHandler(deps:SelectionHttpDependencies){
  return async(request:Request):Promise<Response>=>{
    try{
      const url=new URL(request.url);
      if(url.pathname!==ACCOUNT_SELECTION_PATH)return error(404,'NOT_FOUND');
      if(url.search)return error(400,'INVALID_REQUEST');
      if(request.method!=='GET'&&request.method!=='PUT')return error(405,'METHOD_NOT_ALLOWED');
      const principal=await deps.authenticate(request);
      if(!principal||principal.tokenVerified!==true)return error(401,'UNAUTHENTICATED');
      const scope=resolveSelectionScope({status:'authenticated',accountId:principal.id,accountStatus:principal.status});
      if(scope.kind!=='account'||!Object.values(UserRole).includes(principal.role)||principal.role===UserRole.GUEST)return error(403,'FORBIDDEN');
      const owner=scope.accountId;
      if(request.method==='GET'){
        const snapshot=await deps.repository.transaction(owner,async tx=>checkedSnapshot(await tx.load(),owner));
        return reply(200,{ok:true,snapshot});
      }
      if(!await deps.authorizeWrite(request,principal))return error(403,'FORBIDDEN');
      const parsed=await readUpdate(request);
      if(!parsed.ok)return error(parsed.status,parsed.code);
      const {expectedVersion,codes}=parsed.update;
      return await deps.repository.transaction(owner,async tx=>{
        const current=checkedSnapshot(await tx.load(),owner);
        if(current.version!==expectedVersion)return error(409,'VERSION_CONFLICT');
        const additions=selectionAdditionCodes(current.codes,codes);
        if(additions.length&&!validateSelectionAdditions(current.codes,codes,await tx.inventory(additions)))return error(422,'INELIGIBLE_SELECTION');
        if(!await tx.replace(expectedVersion,clone(codes)))return error(409,'VERSION_CONFLICT');
        // Read back within the transaction; inconsistent persistence must throw
        // so the repository rolls back rather than acknowledge a false success.
        const saved=checkedSnapshot(await tx.load(),owner);
        if(saved.version!==expectedVersion+1||!kinds.every(k=>saved.codes[k].length===codes[k].length&&saved.codes[k].every((c,i)=>c===codes[k][i])))throw Error('Persistence mismatch');
        return reply(200,{ok:true,snapshot:saved});
      });
    }catch(cause){return cause instanceof SelectionAuthorizationError?error(403,'FORBIDDEN'):error(503,'SELECTIONS_UNAVAILABLE');}
  };
}
