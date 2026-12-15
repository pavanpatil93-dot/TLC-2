import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CrmSyncCoordinator,type FencedSyncStorage,type BoundSyncTransport} from '../src/utils/crmSyncCoordinator';
import {emptySyncSnapshot,enqueueSync,beginSync,validateSyncSnapshot,type SyncSnapshot,type SyncSession,type SyncCommand,type SyncDispatch,type SyncOutcome} from '../src/utils/crmSyncOutbox';
const a={accountId:'admin-1',epoch:'epoch-1'},next={...a,epoch:'epoch-2'},b={accountId:'admin-2',epoch:'epoch-3'};
const req='2d4304e7-01b7-4be0-9b37-a4233b0f0002',client='2d4304e7-01b7-4be0-9b37-a4233b0f0001';
const create:SyncCommand={kind:'create',operationId:'op-1',sourceId:'enq-1',transaction:'Lease',description:'Office',assignedToId:null};
const edit:SyncCommand={kind:'update',operationId:'op-2',requirementId:req,expectedVersion:1,description:'Local edit',assignedToId:null};
const receipt=(version=1):SyncOutcome=>({kind:'http',status:200,body:{ok:true,receipt:{requirementId:req,clientId:client,version}}});
const stale:SyncOutcome={kind:'http',status:409,body:{ok:false,code:'STALE_VERSION'}};
const read=(version=2)=>({status:200,body:{ok:true,requirement:{id:req,clientId:client,segment:'Commercial',version,description:'Server edit',assignedToId:null}}});
class Store implements FencedSyncStorage{
  active:SyncSession|null=a;
  rows=new Map<string,SyncSnapshot>();
  current=(s:Readonly<SyncSession>)=>this.active?.accountId===s.accountId&&this.active?.epoch===s.epoch;
  async load(s:Readonly<SyncSession>){if(!this.current(s))throw Error('SESSION_CHANGED');return structuredClone(this.rows.get(s.accountId)??null);}
  async compareAndSet(s:Readonly<SyncSession>,expected:number|null,value:SyncSnapshot){
    if(!this.current(s)||(this.rows.get(s.accountId)?.revision??null)!==expected)return false;
    this.rows.set(s.accountId,structuredClone(value));return true;
  }
}
function harness(store=new Store(),session=a){
  const sent:SyncDispatch[]=[];
  const transport:BoundSyncTransport={session:{...session},
    async send(d){sent.push(structuredClone(d));return receipt();},async readRequirement(){return read();}};
  return {store,sent,transport,coordinator:new CrmSyncCoordinator(session,store,transport,store.current)};
}
function deferred<T>(){let resolve!:(value:T)=>void;const promise=new Promise<T>(r=>{resolve=r;});return {promise,resolve};}
test('snapshot validation rejects foreign scope, unknown fields, duplicate commands and broken state',()=>{
  const s=enqueueSync(emptySyncSnapshot(a.accountId),a,create);
  assert.deepEqual(validateSyncSnapshot(JSON.parse(JSON.stringify(s)),a.accountId),s);
  for(const value of [{...s,accountId:b.accountId},{...s,token:'secret'},{...s,revision:-1},
    {...s,entries:[...s.entries,...s.entries]},
    {...s,entries:[{...s.entries[0],state:'acknowledged'}]},
    {...s,entries:[{...s.entries[0],command:{...create,token:'secret'}}]}]){
    assert.throws(()=>validateSyncSnapshot(value,a.accountId));
  }
});
test('coordinator rejects corrupted persistence without clearing it or sending',async()=>{
  const h=harness();const s=enqueueSync(emptySyncSnapshot(a.accountId),a,create);
  h.store.rows.set(a.accountId,{...s,accountId:b.accountId});
  await assert.rejects(h.coordinator.flush('op-1'),/INVALID_SYNC_STATE/);
  assert.equal(h.sent.length,0);assert.equal(h.store.rows.get(a.accountId)?.accountId,b.accountId);
});
test('transport must be bound to exact session account and epoch',()=>{
  const h=harness();assert.throws(()=>new CrmSyncCoordinator(next,h.store,h.transport,h.store.current),/SESSION_MISMATCH/);
});
test('persisted sending transition precedes dispatch and exact receipt acknowledges once',async()=>{
  const h=harness();await h.coordinator.enqueue(create);
  h.transport.send=async d=>{h.sent.push(d);assert.equal(h.store.rows.get(a.accountId)?.entries[0].state,'sending');return receipt();};
  assert.equal(await h.coordinator.flush('op-1'),'acknowledged');
  assert.equal(await h.coordinator.flush('op-1'),'acknowledged');assert.equal(h.sent.length,1);
  assert.equal(h.store.rows.get(a.accountId)?.entries[0].receipt?.version,1);
});
test('uncertain delivery and restart preserve exact operation payload and key',async()=>{
  const h=harness();await h.coordinator.enqueue(create);
  h.transport.send=async d=>{h.sent.push(d);throw Error('connection lost after commit');};
  assert.equal(await h.coordinator.flush('op-1'),'retry');
  h.coordinator.cancel();h.store.active=next;
  const restarted=harness(h.store,next);assert.equal(await restarted.coordinator.flush('op-1'),'acknowledged');
  assert.deepEqual(restarted.sent[0].body,h.sent[0].body);assert.equal(restarted.sent[0].attempt,2);
});
test('logout aborts transport and fences late acknowledgement; new epoch can recover',async()=>{
  const h=harness();await h.coordinator.enqueue(create);
  const started=deferred<AbortSignal>(),late=deferred<SyncOutcome>();
  h.transport.send=async(d,signal)=>{h.sent.push(d);started.resolve(signal);return late.promise;};
  const pending=h.coordinator.flush('op-1');const signal=await started.promise;
  h.store.active=null;h.coordinator.cancel();assert.equal(signal.aborted,true);
  late.resolve(receipt());await assert.rejects(pending,/SESSION_CHANGED/);
  assert.equal(h.store.rows.get(a.accountId)?.entries[0].state,'sending');
  h.store.active=next;const restarted=harness(h.store,next);
  await restarted.coordinator.recover();assert.equal(await restarted.coordinator.flush('op-1'),'acknowledged');
  assert.deepEqual(restarted.sent[0].body,h.sent[0].body);
});
test('account switch during CAS prevents stale dispatch and keeps queues separate',async()=>{
  const h=harness();await h.coordinator.enqueue(create);
  const original=h.store.compareAndSet.bind(h.store);
  h.store.compareAndSet=async(s,expected,value)=>{h.store.active=b;return original(s,expected,value);};
  await assert.rejects(h.coordinator.flush('op-1'),/SESSION_CHANGED/);assert.equal(h.sent.length,0);
  assert.equal(h.store.rows.get(a.accountId)?.entries[0].state,'queued');assert.equal(h.store.rows.has(b.accountId),false);
  h.store.compareAndSet=original;
  const other=harness(h.store,b);await other.coordinator.enqueue(create);await other.coordinator.flush('op-1');
  assert.equal(h.store.rows.get(a.accountId)?.entries[0].state,'queued');
  assert.equal(h.store.rows.get(b.accountId)?.entries[0].state,'acknowledged');
});
test('CAS contention is bounded; no transport call without committed transition',async()=>{
  const h=harness();await h.coordinator.enqueue(create);let calls=0;
  h.store.compareAndSet=async()=>{calls++;return false;};
  await assert.rejects(h.coordinator.flush('op-1'),/SYNC_STORAGE_CONFLICT/);
  assert.equal(calls,4);assert.equal(h.sent.length,0);
});
test('uncertain retry budget is bounded across coordinator recreation',async()=>{
  const h=harness();await h.coordinator.enqueue(create);
  h.transport.send=async d=>{h.sent.push(d);return {kind:'network-error'};};
  for(let i=1;i<=8;i++)assert.equal(await h.coordinator.flush('op-1'),i===8?'exhausted':'retry');
  h.store.active=next;h.coordinator.cancel();const restarted=harness(h.store,next);
  assert.equal(await restarted.coordinator.flush('op-1'),'exhausted');assert.equal(restarted.sent.length,0);
  assert.equal(h.store.rows.get(a.accountId)?.entries[0].attempt,8);
});
test('recovery does not supersede a live same-epoch sender',async()=>{
  const h=harness();h.store.rows.set(a.accountId,beginSync(enqueueSync(emptySyncSnapshot(a.accountId),a,create),a,'op-1').snapshot);
  await assert.rejects(h.coordinator.recover(),/SYNC_BUSY/);
});
test('stale conflict requires fresh authorized read and explicit reviewed replacement',async()=>{
  const h=harness();await h.coordinator.enqueue(edit);h.transport.send=async()=>stale;
  assert.equal(await h.coordinator.flush('op-2'),'conflict');
  const review=await h.coordinator.reviewConflict('op-2');
  const replacement:SyncCommand={...edit,operationId:'op-3',expectedVersion:2};
  await assert.rejects(h.coordinator.reconcile('op-2',{...review,version:3},replacement),/REVIEW_REQUIRED/);
  const result=await h.coordinator.reconcile('op-2',review,replacement);
  assert.deepEqual(result.entries.map(e=>e.state),['superseded','queued']);
  assert.equal(result.entries[1].command.operationId,'op-3');
});
test('changed server version or denied read prevents conflict reconciliation',async()=>{
  const h=harness();await h.coordinator.enqueue(edit);h.transport.send=async()=>stale;await h.coordinator.flush('op-2');
  const review=await h.coordinator.reviewConflict('op-2');
  h.transport.readRequirement=async()=>read(3);
  await assert.rejects(h.coordinator.reconcile('op-2',review,{...edit,operationId:'op-3',expectedVersion:2}),/REVIEW_STALE/);
  h.transport.readRequirement=async()=>({status:403,body:{ok:false,code:'FORBIDDEN'}});
  await assert.rejects(h.coordinator.reviewConflict('op-2'),/FRESH_AUTHORIZED_VERSION_REQUIRED/);
  assert.equal(h.store.rows.get(a.accountId)?.entries[0].state,'conflict');
});
test('blocked consent never becomes an automatic retry or a version conflict',async()=>{
  const h=harness();await h.coordinator.enqueue(edit);
  h.transport.send=async()=>({kind:'http',status:409,body:{ok:false,code:'UNVERIFIED_SOURCE'}});
  assert.equal(await h.coordinator.flush('op-2'),'blocked');
  await assert.rejects(h.coordinator.resumeAuthorization('op-2'));
  await assert.rejects(h.coordinator.reviewConflict('op-2'),/NOT_RECONCILABLE/);
  assert.equal(await h.coordinator.flush('op-2'),'blocked');
});
