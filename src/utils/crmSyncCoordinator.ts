import {emptySyncSnapshot,validateSyncSnapshot,enqueueSync,beginSync,settleSync,recoverSync,resolveSyncConflict,resumeSyncAuthorization,
  type SyncSession,type SyncSnapshot,type SyncCommand,type SyncDispatch,type SyncOutcome} from './crmSyncOutbox';

/** Adapter must atomically fence load/CAS by the active authenticated session epoch.
 * Caller must revoke that epoch on logout/switch, and use unique epochs per lifecycle.
 * An old session must not be able to persist after revocation. No tokens in storage.
 */
export interface FencedSyncStorage {
  load(session:Readonly<SyncSession>):Promise<unknown|null>;
  compareAndSet(session:Readonly<SyncSession>,expected:number|null,next:SyncSnapshot):Promise<boolean>;
}
/** Construct only from a verified session; credentials are captured by the adapter,
 * not looked up from a mutable global token. Honor AbortSignal; use private no-store.
 */
export interface BoundSyncTransport {
  readonly session:Readonly<SyncSession>;
  send(dispatch:SyncDispatch,signal:AbortSignal):Promise<SyncOutcome>;
  readRequirement(requirementId:string,signal:AbortSignal):Promise<{status:number;body:unknown}>;
}
export type ConflictReview={operationId:string;requirementId:string;clientId:string;version:number;description:string;assignedToId:string|null};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const ID=/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
function object(v:unknown):Record<string,unknown>|null{return v!==null&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:null;}
function reviewed(response:{status:number;body:unknown},operationId:string,requirementId:string,minimumVersion:number):ConflictReview{
  const b=object(response.body),r=object(b?.requirement);
  if(response.status!==200||b?.ok!==true||!r||r.id!==requirementId||r.segment!=='Commercial'||
    typeof r.clientId!=='string'||!UUID.test(r.clientId)||typeof r.version!=='number'||!Number.isSafeInteger(r.version)||r.version<=minimumVersion||
    typeof r.description!=='string'||!r.description.trim()||r.description.length>4000||
    !(r.assignedToId===null||typeof r.assignedToId==='string'&&ID.test(r.assignedToId)))throw new Error('FRESH_AUTHORIZED_VERSION_REQUIRED');
  return {operationId,requirementId,clientId:r.clientId,version:r.version,description:r.description,assignedToId:r.assignedToId as string|null};
}
const equalSession=(a:Readonly<SyncSession>,b:Readonly<SyncSession>)=>a.accountId===b.accountId&&a.epoch===b.epoch;
const equalReview=(a:ConflictReview,b:ConflictReview)=>a.operationId===b.operationId&&a.requirementId===b.requirementId&&
  a.clientId===b.clientId&&a.version===b.version&&a.description===b.description&&a.assignedToId===b.assignedToId;
const MAX_TOTAL_ATTEMPTS=8;
export class CrmSyncCoordinator{
  private readonly session:Readonly<SyncSession>;
  private readonly aborter=new AbortController();
  private busy=false;
  private readonly reviews=new Map<string,ConflictReview>();
  constructor(session:SyncSession,private readonly storage:FencedSyncStorage,private readonly transport:BoundSyncTransport,
    private readonly isCurrent:(session:Readonly<SyncSession>)=>boolean){
    if(typeof session.accountId!=='string'||typeof session.epoch!=='string'||!ID.test(session.accountId)||!ID.test(session.epoch)||!equalSession(session,transport.session))throw new Error('SESSION_MISMATCH');
    this.session=Object.freeze({...session});
  }
  /** Also call storage adapter's atomic epoch revocation on account transition. */
  cancel(){this.aborter.abort();this.reviews.clear();}
  private check(){
    if(this.aborter.signal.aborted||!this.isCurrent(this.session)||!equalSession(this.session,this.transport.session))throw new Error('SESSION_CHANGED');
  }
  private async load(){
    this.check();const raw=await this.storage.load(this.session);this.check();
    const snapshot=raw===null?emptySyncSnapshot(this.session.accountId):validateSyncSnapshot(raw,this.session.accountId);
    return {expected:raw===null?null:snapshot.revision,snapshot};
  }
  private async mutate<T extends {snapshot:SyncSnapshot}>(fn:(s:SyncSnapshot)=>T):Promise<T>{
    for(let i=0;i<4;i++){
      const {expected,snapshot}=await this.load();
      const result=fn(snapshot);
      if(result.snapshot===snapshot){this.check();return result;}
      if(result.snapshot.revision!==snapshot.revision+1)throw new Error('INVALID_SYNC_STATE');
      const next=validateSyncSnapshot(result.snapshot,this.session.accountId);
      this.check();
      const saved=await this.storage.compareAndSet(this.session,expected,next);
      this.check();if(saved)return result;
    }
    throw new Error('SYNC_STORAGE_CONFLICT');
  }
  private async exclusive<T>(work:()=>Promise<T>):Promise<T>{
    this.check();if(this.busy)throw new Error('SYNC_BUSY');this.busy=true;
    try{return await work();}finally{this.busy=false;}
  }
  async enqueue(command:SyncCommand){return this.exclusive(async()=>(
    await this.mutate(s=>({snapshot:enqueueSync(s,this.session,command)}))).snapshot);}
  /** New session epoch only; never recover another live sender in the same epoch. */
  async recover(){return this.exclusive(async()=>(
    await this.mutate(s=>{
      if(s.entries.some(e=>e.state==='sending'&&e.attemptEpoch===this.session.epoch))throw new Error('SYNC_BUSY');
      return {snapshot:recoverSync(s,this.session)};
    })).snapshot);}
  async resumeAuthorization(operationId:string){return this.exclusive(async()=>(
    await this.mutate(s=>({snapshot:resumeSyncAuthorization(s,this.session,operationId)}))).snapshot);}
  /** Explicit invocation; no background timer. At most one send per call, eight lifetime.
   * Transport should bound request duration and honor Retry-After/backoff; this coordinator
   * stops after any uncertain delivery, so repeated sends require another explicit call.
   */
  async flush(operationId:string):Promise<'acknowledged'|'retry'|'blocked'|'conflict'|'exhausted'>{
    return this.exclusive(async()=>{
      const {snapshot}=await this.load(),entry=snapshot.entries.find(e=>e.command.operationId===operationId);
      if(!entry)throw new Error('UNKNOWN_OPERATION');
      if(entry.state==='acknowledged'||entry.state==='blocked'||entry.state==='conflict')return entry.state;
      if(entry.attempt>=MAX_TOTAL_ATTEMPTS)return 'exhausted';
      const {dispatch}=await this.mutate(s=>{
        const e=s.entries.find(x=>x.command.operationId===operationId);
        if(!e||e.attempt>=MAX_TOTAL_ATTEMPTS)throw new Error('SYNC_RETRY_LIMIT');
        return beginSync(s,this.session,operationId);
      });
      this.check();
      let outcome:SyncOutcome;
      try{outcome=await this.transport.send(dispatch,this.aborter.signal);}
      catch{outcome={kind:'network-error'};}
      this.check();
      const result=await this.mutate(s=>({snapshot:settleSync(s,this.session,dispatch,outcome)}));
      const settled=result.snapshot.entries.find(e=>e.command.operationId===operationId);
      if(!settled||settled.attempt!==dispatch.attempt)throw new Error('SYNC_ATTEMPT_CHANGED');
      if(settled.state==='retry')return settled.attempt>=MAX_TOTAL_ATTEMPTS?'exhausted':'retry';
      if(settled.state==='acknowledged'||settled.state==='blocked'||settled.state==='conflict')return settled.state;
      throw new Error('SYNC_ATTEMPT_CHANGED');
    });
  }
  private async readConflict(operationId:string):Promise<ConflictReview>{
    const {snapshot}=await this.load(),e=snapshot.entries.find(x=>x.command.operationId===operationId);
    if(!e||e.state!=='conflict'||e.command.kind!=='update')throw new Error('NOT_RECONCILABLE');
    const response=await this.transport.readRequirement(e.command.requirementId,this.aborter.signal);this.check();
    return reviewed(response,operationId,e.command.requirementId,e.command.expectedVersion);
  }
  async reviewConflict(operationId:string):Promise<ConflictReview>{
    return this.exclusive(async()=>{
      const review=await this.readConflict(operationId);
      this.reviews.set(operationId,{...review});return {...review};
    });
  }
  /** Requires previously displayed review, explicit user decision and a second authorized read. */
  async reconcile(operationId:string,review:ConflictReview,replacement:SyncCommand):Promise<SyncSnapshot>{
    return this.exclusive(async()=>{
      const original=this.reviews.get(operationId);
      if(!original||!equalReview(original,review)||replacement.kind!=='update'||replacement.requirementId!==original.requirementId||
        replacement.expectedVersion!==original.version)throw new Error('REVIEW_REQUIRED');
      const fresh=await this.readConflict(operationId);
      if(!equalReview(original,fresh)){this.reviews.delete(operationId);throw new Error('REVIEW_STALE');}
      const result=await this.mutate(s=>({snapshot:resolveSyncConflict(s,this.session,operationId,replacement)}));
      this.reviews.delete(operationId);return result.snapshot;
    });
  }
}
