import type {PropertyItem} from '../types/tlc.js';
import {canonicalShortlistCode,uniqueShortlistInventory} from './publicShortlist.js';
import {isPublicDiscoveryRow} from './publicPropertySearch.js';

export const SELECTION_LIMITS={favorites:200,shortlist:200,compare:4} as const;
export type SelectionKind=keyof typeof SELECTION_LIMITS;
export type SelectionCodes=Record<SelectionKind,readonly string[]>;
export type SelectionScope={kind:'guest'}|{kind:'account';accountId:string}|{kind:'unresolved'};
export interface SelectionSnapshot {accountId:string;version:number;codes:SelectionCodes;}
export interface SelectionRepository {
  // Implementation must derive owner from authenticated server context and
  // enforce owner + version atomically. The accountId is NOT authentication.
  load(accountId:string):Promise<SelectionSnapshot|null>;
  compareAndSet(accountId:string,expectedVersion:number,codes:SelectionCodes):Promise<{kind:'saved';snapshot:SelectionSnapshot}|{kind:'conflict'}>;
}
export type SelectionState={scope:SelectionScope;status:'unresolved'|'loading'|'ready'|'saving'|'error'|'conflict';version:number;codes:SelectionCodes};
const kinds=['favorites','shortlist','compare'] as const;
const empty=():SelectionCodes=>({favorites:[],shortlist:[],compare:[]});
const accountIdValid=(id:unknown):id is string=>typeof id==='string'&&id.length<=128&&/^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(id)&&!/^(guest|public-web|ref:|anonymous)/i.test(id);
export function resolveSelectionScope(auth:{status:'unresolved'|'guest'|'authenticated';accountId?:unknown;accountStatus?:unknown}):SelectionScope{
  if(auth.status==='guest')return {kind:'guest'};
  if(auth.status==='authenticated'&&auth.accountStatus==='Active'&&accountIdValid(auth.accountId))return {kind:'account',accountId:auth.accountId};
  return {kind:'unresolved'};
}
/** Strict canonical public codes only. Never persist listing objects, raw IDs,
 * owner information, contact data or a guessed account association. */
export function decodeSelectionCodes(value:unknown):SelectionCodes|null{
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==3||!kinds.every(k=>Object.prototype.hasOwnProperty.call(value,k)))return null;
  const out=empty();
  for(const k of kinds){
    const v=(value as Record<string,unknown>)[k];
    if(!Array.isArray(v)||v.length>SELECTION_LIMITS[k])return null;
    const codes:string[]=[];
    for(const raw of v){const code=canonicalShortlistCode(raw);if(!code||raw!==code||codes.includes(code))return null;codes.push(code);}
    out[k]=codes;
  }
  return out;
}
function decodeSnapshot(value:unknown,owner:string):SelectionSnapshot|null{
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==3)return null;
  const v=value as SelectionSnapshot;
  if(v.accountId!==owner||!Number.isSafeInteger(v.version)||v.version<0||v.version>=Number.MAX_SAFE_INTEGER)return null;
  const codes=decodeSelectionCodes(v.codes);
  return codes?{accountId:owner,version:v.version,codes}:null;
}
function cloneCodes(c:SelectionCodes):SelectionCodes{return {favorites:[...c.favorites],shortlist:[...c.shortlist],compare:[...c.compare]};}
export function projectAccountSelections(codes:SelectionCodes,inventory:readonly PropertyItem[]){
  const eligible=uniqueShortlistInventory(inventory).filter(isPublicDiscoveryRow);
  const byCode=new Map(eligible.map(p=>[canonicalShortlistCode(p.propertyCode)!,p]));
  const byKind=(k:SelectionKind)=>codes[k].flatMap(code=>{const p=byCode.get(code);return p?[p]:[];});
  const favorites=byKind('favorites'),shortlist=byKind('shortlist'),compare=byKind('compare');
  const favoritesIds=new Set(favorites.map(p=>p.id));
  // Never inherit the shared inventory's previous isFavorite flag.
  return {favorites,shortlist,compare,properties:eligible.map(p=>({...p,isFavorite:favoritesIds.has(p.id)})),unavailable:{favorites:codes.favorites.length-favorites.length,shortlist:codes.shortlist.length-shortlist.length,compare:codes.compare.length-compare.length}};
}
/** Legacy localStorage record is unowned. Preserve only non-sensitive theme,
 * discard selection IDs instead of assigning them to the next user. */
export function migrateUnownedPreferences(raw:unknown):{theme:'light'|'dark'}{
  let value:unknown=raw;
  if(typeof raw==='string'){try{value=JSON.parse(raw);}catch{return {theme:'light'};}}
  return {theme:value&&typeof value==='object'&&(value as {theme?:unknown}).theme==='dark'?'dark':'light'};
}
/** Per-mounted-provider controller. Guest selections are memory-only and are
 * discarded at auth boundaries. No implicit adoption on sign-in, no browser
 * account cache, and no operation replay under a different account.
 * A durable server-owned repository must still be integrated by DEV1. */
export function createSelectionController(repo:SelectionRepository,onChange:(state:SelectionState)=>void=()=>{}){
  let generation=0;
  let state:SelectionState={scope:{kind:'unresolved'},status:'unresolved',version:0,codes:empty()};
  const snapshot=():SelectionState=>({...state,scope:{...state.scope},codes:cloneCodes(state.codes)});
  const publish=(next:SelectionState)=>{state=next;onChange(snapshot());};
  const clear=(scope:SelectionScope,status:SelectionState['status'])=>publish({scope,status,version:0,codes:empty()});
  async function switchScope(scope:SelectionScope){
    const current=++generation;
    if(scope.kind==='unresolved'||(scope.kind==='account'&&!accountIdValid(scope.accountId))){clear({kind:'unresolved'},'unresolved');return;}
    if(scope.kind==='guest'){clear({kind:'guest'},'ready');return;}
    const owner=scope.accountId;
    clear({kind:'account',accountId:owner},'loading');
    try{
      const raw=await repo.load(owner);
      if(current!==generation)return;
      const data=raw===null?{accountId:owner,version:0,codes:empty()}:decodeSnapshot(raw,owner);
      if(!data){clear({kind:'account',accountId:owner},'error');return;}
      publish({scope:{kind:'account',accountId:owner},status:'ready',version:data.version,codes:data.codes});
    }catch{if(current===generation)clear({kind:'account',accountId:owner},'error');}
  }
  async function change(kind:SelectionKind,rawCode:unknown,action:'add'|'remove',inventory:readonly PropertyItem[],inventoryLoadError:unknown=null):Promise<'saved'|'ignored'|'blocked'|'conflict'|'error'|'stale'>{
    if(!kinds.includes(kind)||!['add','remove'].includes(action)||state.status!=='ready'||state.scope.kind==='unresolved')return 'blocked';
    const code=canonicalShortlistCode(rawCode);
    if(!code)return 'blocked';
    const old=state.codes[kind];
    if(action==='add'){
      if(old.includes(code))return 'ignored';
      if(inventoryLoadError||old.length>=SELECTION_LIMITS[kind]||!uniqueShortlistInventory(inventory).some(p=>canonicalShortlistCode(p.propertyCode)===code&&isPublicDiscoveryRow(p)))return 'blocked';
    }else if(!old.includes(code))return 'ignored';
    const next=cloneCodes(state.codes);
    next[kind]=action==='add'?[...old,code]:old.filter(c=>c!==code);
    if(state.scope.kind==='guest'){publish({...state,codes:next});return 'saved';}
    const owner=state.scope.accountId,current=generation,version=state.version;
    publish({...state,status:'saving'});
    try{
      const res=await repo.compareAndSet(owner,version,cloneCodes(next));
      if(current!==generation)return 'stale';
      if(res.kind==='conflict'){clear({kind:'account',accountId:owner},'conflict');return 'conflict';}
      const saved=decodeSnapshot(res.snapshot,owner);
      if(!saved||saved.version!==version+1||!kinds.every(k=>saved.codes[k].length===next[k].length&&saved.codes[k].every((c,i)=>c===next[k][i]))){clear({kind:'account',accountId:owner},'error');return 'error';}
      publish({scope:{kind:'account',accountId:owner},status:'ready',version:saved.version,codes:saved.codes});return 'saved';
    }catch{if(current!==generation)return 'stale';clear({kind:'account',accountId:owner},'error');return 'error';}
  }
  return {snapshot,switchScope,change};
}
