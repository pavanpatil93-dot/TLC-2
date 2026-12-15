/** Cross-platform candidate: pure reducer, no browser storage, tokens or network.
 * Persist each account's snapshot atomically with CAS before sending a command.
 * Transport must bind the captured verified session, never a mutable global token.
 */
export type SyncCommand =
  | {kind:'create';operationId:string;sourceId:string;transaction:'Lease'|'Sale'|'Pre-Leased';description:string;assignedToId:string|null}
  | {kind:'update';operationId:string;requirementId:string;expectedVersion:number;description:string;assignedToId:string|null};
export type SyncReceipt={requirementId:string;clientId:string;version:number};
export type SyncSession={accountId:string;epoch:string};
export type SyncState='queued'|'sending'|'retry'|'blocked'|'conflict'|'acknowledged'|'superseded';
export interface SyncEntry {
  command:SyncCommand;
  state:SyncState;
  attempt:number;
  attemptEpoch:string|null;
  receipt:SyncReceipt|null;
  reason:string|null;
}
export interface SyncSnapshot {accountId:string;revision:number;entries:SyncEntry[]}
export interface SyncStorage {
  /** Must be isolated per authenticated account, encrypted at rest if persisted. */
  load(accountId:string):Promise<SyncSnapshot|null>;
  /** Atomic compare-and-set; expected null means no existing snapshot. */
  compareAndSet(accountId:string,expected:number|null,next:SyncSnapshot):Promise<boolean>;
}
export interface SyncDispatch {accountId:string;epoch:string;operationId:string;attempt:number;method:'POST'|'PATCH';path:string;body:Record<string,unknown>}
const ID=/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const validId=(v:unknown):v is string=>typeof v==='string'&&ID.test(v);
const validUuid=(v:unknown):v is string=>typeof v==='string'&&UUID.test(v);
const positive=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>0;
function ensure(condition:unknown):asserts condition{if(!condition)throw new Error('INVALID_SYNC_STATE');}
function scope(s:SyncSnapshot,session:SyncSession){ensure(validId(session.accountId)&&validId(session.epoch)&&s.accountId===session.accountId);}
function changed(s:SyncSnapshot,entries:SyncEntry[]):SyncSnapshot{ensure(Number.isSafeInteger(s.revision)&&s.revision>=0&&s.revision<Number.MAX_SAFE_INTEGER);return {...s,revision:s.revision+1,entries};}
function normalize(c:SyncCommand):SyncCommand{
  ensure(validId(c.operationId)&&typeof c.description==='string'&&c.description.trim().length>0&&c.description.trim().length<=4000&&(c.assignedToId===null||validId(c.assignedToId)));
  const base={operationId:c.operationId,description:c.description.trim(),assignedToId:c.assignedToId};
  if(c.kind==='create'){
    ensure(validId(c.sourceId)&&['Lease','Sale','Pre-Leased'].includes(c.transaction));
    return {kind:'create',...base,sourceId:c.sourceId,transaction:c.transaction};
  }
  ensure(c.kind==='update'&&validUuid(c.requirementId)&&positive(c.expectedVersion)&&c.expectedVersion<Number.MAX_SAFE_INTEGER);
  return {kind:'update',...base,requirementId:c.requirementId,expectedVersion:c.expectedVersion};
}
const same=(a:SyncCommand,b:SyncCommand)=>JSON.stringify(a)===JSON.stringify(b);
const pending=(s:SyncState)=>s!=='acknowledged'&&s!=='superseded';
export function emptySyncSnapshot(accountId:string):SyncSnapshot{ensure(validId(accountId));return {accountId,revision:0,entries:[]};}
export function enqueueSync(s:SyncSnapshot,session:SyncSession,input:SyncCommand):SyncSnapshot{
  scope(s,session);const command=normalize(input);
  const old=s.entries.find(e=>e.command.operationId===command.operationId);
  if(old){ensure(same(old.command,command));return s;}
  // Only one unsettled command per source or requirement; do not silently coalesce edits.
  ensure(!s.entries.some(e=>pending(e.state)&&(command.kind==='create'
    ?e.command.kind==='create'&&e.command.sourceId===command.sourceId
    :e.command.kind==='update'&&e.command.requirementId===command.requirementId)));
  return changed(s,[...s.entries,{command,state:'queued',attempt:0,attemptEpoch:null,receipt:null,reason:null}]);
}
/** Recover after restart or session change. Old in-flight outcome is uncertain.
 * Never mint a replacement operation ID; retry only with same account and command. */
export function recoverSync(s:SyncSnapshot,session:SyncSession):SyncSnapshot{
  scope(s,session);
  const entries=s.entries.map(e=>e.state==='sending'?{...e,state:'retry' as const,attemptEpoch:null,reason:'UNCERTAIN_DELIVERY'}:e);
  return entries.some((e,i)=>e!==s.entries[i])?changed(s,entries):s;
}
export function beginSync(s:SyncSnapshot,session:SyncSession,operationId:string):{snapshot:SyncSnapshot;dispatch:SyncDispatch}{
  scope(s,session);const e=s.entries.find(x=>x.command.operationId===operationId);
  ensure(e&&(e.state==='queued'||e.state==='retry')&&!s.entries.some(x=>x.state==='sending'));
  ensure(Number.isSafeInteger(e.attempt)&&e.attempt>=0&&e.attempt<Number.MAX_SAFE_INTEGER);
  const attempt=e.attempt+1,c=e.command;
  const body=c.kind==='create'
    ?{operationId:c.operationId,sourceId:c.sourceId,transaction:c.transaction,description:c.description,assignedToId:c.assignedToId}
    :{operationId:c.operationId,expectedVersion:c.expectedVersion,description:c.description,assignedToId:c.assignedToId};
  const snapshot=changed(s,s.entries.map(x=>x===e?{...x,state:'sending',attempt,attemptEpoch:session.epoch,reason:null}:x));
  return {snapshot,dispatch:{accountId:s.accountId,epoch:session.epoch,operationId,attempt,method:c.kind==='create'?'POST':'PATCH',path:c.kind==='create'?'/requirements':'/requirements/'+c.requirementId,body}};
}
function validReceipt(value:unknown,c:SyncCommand):SyncReceipt|null{
  if(!value||typeof value!=='object'||Array.isArray(value))return null;
  const r=value as Record<string,unknown>;
  if(Object.keys(r).length!==3||!validUuid(r.requirementId)||!validUuid(r.clientId)||!positive(r.version))return null;
  if(c.kind==='create'?r.version!==1:r.requirementId!==c.requirementId||r.version!==c.expectedVersion+1)return null;
  return {requirementId:r.requirementId,clientId:r.clientId,version:r.version};
}
export type SyncOutcome={kind:'network-error'}|{kind:'http';status:number;body:unknown};
/** Apply only the exact current attempt in the same account/session. Stale responses ignored. */
export function settleSync(s:SyncSnapshot,session:SyncSession,dispatch:SyncDispatch,outcome:SyncOutcome):SyncSnapshot{
  scope(s,session);
  if(dispatch.accountId!==session.accountId||dispatch.epoch!==session.epoch)return s;
  const e=s.entries.find(x=>x.command.operationId===dispatch.operationId);
  if(!e||e.state!=='sending'||e.attemptEpoch!==session.epoch||e.attempt!==dispatch.attempt)return s;
  let state:SyncState='retry',reason:string|null='UNCERTAIN_DELIVERY',receipt:SyncReceipt|null=null;
  if(outcome.kind==='http'){
    const b=outcome.body&&typeof outcome.body==='object'&&!Array.isArray(outcome.body)?outcome.body as Record<string,unknown>:null;
    if(outcome.status===200&&b?.ok===true&&Object.keys(b).length===2){
      receipt=validReceipt(b.receipt,e.command);
      if(receipt){state='acknowledged';reason=null;}
    }else if(outcome.status===401||outcome.status===403){state='blocked';reason='AUTHORIZATION_REQUIRED';}
    else if(outcome.status===409&&b?.ok===false){
      if(b.code==='STALE_VERSION'&&e.command.kind==='update'){state='conflict';reason='STALE_VERSION';}
      else if(b.code==='SOURCE_EXISTS'||b.code==='OPERATION_CONFLICT'||b.code==='UNVERIFIED_SOURCE'){state='blocked';reason=b.code;}
      else {state='blocked';reason='UNRECOGNIZED_CONFLICT';}
    }else if(outcome.status>=400&&outcome.status<500&&outcome.status!==408&&outcome.status!==429){
      state='blocked';reason='REQUEST_REJECTED';
    }
  }
  return changed(s,s.entries.map(x=>x===e?{...x,state,receipt,reason,attemptEpoch:null}:x));
}
/** Explicit human reconciliation of a confirmed stale version only.
 * Caller must fetch authorized fresh server state and supply a new operation ID.
 * Old command remains as history; never replace uncertain or revoked operations. */
export function resolveSyncConflict(s:SyncSnapshot,session:SyncSession,oldOperationId:string,replacement:SyncCommand):SyncSnapshot{
  scope(s,session);const old=s.entries.find(e=>e.command.operationId===oldOperationId);
  ensure(old&&old.state==='conflict'&&old.reason==='STALE_VERSION'&&old.command.kind==='update');
  const next=normalize(replacement);
  ensure(next.kind==='update'&&next.requirementId===old.command.requirementId&&next.expectedVersion>old.command.expectedVersion&&!s.entries.some(e=>e.command.operationId===next.operationId));
  const retired=changed(s,s.entries.map(e=>e===old?{...e,state:'superseded',reason:'USER_RECONCILED'}:e));
  // One logical CAS transition, not two persisted revisions.
  const result=enqueueSync(retired,session,next);
  return {...result,revision:retired.revision};
}

/** Explicit reauthentication only; revoked source/conflict must not be retried blindly. */
export function resumeSyncAuthorization(s:SyncSnapshot,session:SyncSession,operationId:string):SyncSnapshot{
  scope(s,session);const e=s.entries.find(x=>x.command.operationId===operationId);
  ensure(e&&e.state==='blocked'&&e.reason==='AUTHORIZATION_REQUIRED');
  return changed(s,s.entries.map(x=>x===e?{...x,state:'retry',reason:'REAUTHENTICATED'}:x));
}
/** Commit the exact transition before returning a dispatch. Storage adapters must
 * validate persisted snapshots and isolate accounts; a lost CAS is never a send.
 * Caller must recheck the active session and use a session-bound transport.
 */
export async function persistSyncTransition<T extends {snapshot:SyncSnapshot}>(storage:SyncStorage,session:SyncSession,
  transition:(snapshot:SyncSnapshot)=>T):Promise<T|null>{
  const current=await storage.load(session.accountId);
  const snapshot=current??emptySyncSnapshot(session.accountId);
  scope(snapshot,session);
  const result=transition(snapshot);
  scope(result.snapshot,session);
  if(result.snapshot===snapshot)return result;
  ensure(result.snapshot.revision===snapshot.revision+1);
  return await storage.compareAndSet(session.accountId,current?.revision??null,result.snapshot)?result:null;
}

const states=new Set<SyncState>(['queued','sending','retry','blocked','conflict','acknowledged','superseded']);
const blockedReasons=new Set(['AUTHORIZATION_REQUIRED','SOURCE_EXISTS','OPERATION_CONFLICT','UNVERIFIED_SOURCE','UNRECOGNIZED_CONFLICT','REQUEST_REJECTED']);
function exactRecord(value:unknown,keys:readonly string[]):Record<string,unknown>{
  ensure(value!==null&&typeof value==='object'&&!Array.isArray(value));
  const r=value as Record<string,unknown>;
  ensure(Object.keys(r).length===keys.length&&keys.every(k=>Object.hasOwn(r,k)));return r;
}
/** Reject malformed or foreign-account snapshots; no implicit reset or silent repair. */
export function validateSyncSnapshot(value:unknown,accountId:string):SyncSnapshot{
  const s=exactRecord(value,['accountId','revision','entries']);
  ensure(validId(accountId)&&s.accountId===accountId&&typeof s.revision==='number'&&Number.isSafeInteger(s.revision)&&s.revision>=0&&s.revision<Number.MAX_SAFE_INTEGER);
  ensure(Array.isArray(s.entries)&&s.entries.length<=1000);
  const operations=new Set<string>(),targets=new Set<string>();let sending=0;
  const entries:SyncEntry[]=s.entries.map(value=>{
    const e=exactRecord(value,['command','state','attempt','attemptEpoch','receipt','reason']);
    ensure(e.command!==null&&typeof e.command==='object');
    const kind=(e.command as Record<string,unknown>).kind;
    exactRecord(e.command,kind==='create'?['kind','operationId','sourceId','transaction','description','assignedToId']:
      ['kind','operationId','requirementId','expectedVersion','description','assignedToId']);
    const command=normalize(e.command as SyncCommand);
    ensure(command.description===(e.command as SyncCommand).description&&!operations.has(command.operationId));
    operations.add(command.operationId);
    const state=e.state as SyncState,attempt=e.attempt,epoch=e.attemptEpoch,reason=e.reason;
    ensure(states.has(state)&&typeof attempt==='number'&&Number.isSafeInteger(attempt)&&attempt>=0);
    ensure(state==='sending'?validId(epoch):epoch===null);
    ensure(state==='queued'?attempt===0:attempt>0);
    if(state==='sending')sending++;
    if(pending(state)){
      const target=command.kind==='create'?'source:'+command.sourceId:'requirement:'+command.requirementId;
      ensure(!targets.has(target));targets.add(target);
    }
    let receipt:SyncReceipt|null=null;
    if(state==='acknowledged'){receipt=validReceipt(e.receipt,command);ensure(receipt&&reason===null);}
    else ensure(e.receipt===null);
    if(state==='queued'||state==='sending')ensure(reason===null);
    if(state==='retry')ensure(reason==='UNCERTAIN_DELIVERY'||reason==='REAUTHENTICATED');
    if(state==='blocked')ensure(typeof reason==='string'&&blockedReasons.has(reason));
    if(state==='conflict')ensure(command.kind==='update'&&reason==='STALE_VERSION');
    if(state==='superseded')ensure(command.kind==='update'&&reason==='USER_RECONCILED');
    return {command,state,attempt,attemptEpoch:epoch as string|null,receipt,reason:reason as string|null};
  });
  ensure(sending<=1);
  return {accountId,revision:s.revision,entries};
}
