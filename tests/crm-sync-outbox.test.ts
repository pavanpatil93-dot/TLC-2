import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptySyncSnapshot,enqueueSync,beginSync,settleSync,recoverSync,resolveSyncConflict,resumeSyncAuthorization,persistSyncTransition,
  type SyncCommand,type SyncSnapshot,type SyncStorage} from '../src/utils/crmSyncOutbox';
const a={accountId:'admin-1',epoch:'session-1'}, fresh={...a,epoch:'session-2'}, other={accountId:'admin-2',epoch:'session-3'};
const req='2d4304e7-01b7-4be0-9b37-a4233b0f0002',client='2d4304e7-01b7-4be0-9b37-a4233b0f0001';
const create:SyncCommand={kind:'create',operationId:'op-1',sourceId:'enq-1',transaction:'Lease',description:'Office',assignedToId:null};
const update:SyncCommand={kind:'update',operationId:'op-2',requirementId:req,expectedVersion:1,description:'Larger office',assignedToId:'staff-1'};
const ok=(version:number,requirementId=req)=>({kind:'http' as const,status:200,body:{ok:true,receipt:{requirementId,clientId:client,version}}});
const error=(status:number,code:string)=>({kind:'http' as const,status,body:{ok:false,code}});
const queued=(c:SyncCommand=create)=>enqueueSync(emptySyncSnapshot(a.accountId),a,c);
test('outbox normalizes immutable command, coalesces exact operation and rejects conflicting keys',()=>{
  const s=queued();assert.equal(enqueueSync(s,a,{...create,description:' Office '}),s);
  assert.throws(()=>enqueueSync(s,a,{...create,description:'Other'}));
  assert.throws(()=>enqueueSync(s,a,{...create,operationId:'different'}));
  assert.throws(()=>enqueueSync(s,other,create));
});
test('wire command contains only allowlisted fields and no session or account credentials',()=>{
  const {dispatch}=beginSync(queued(),a,create.operationId);
  assert.deepEqual(dispatch.body,{operationId:'op-1',sourceId:'enq-1',transaction:'Lease',description:'Office',assignedToId:null});
  const b=beginSync(queued(update),a,update.operationId).dispatch;
  assert.equal(b.method,'PATCH');assert.equal(b.path,'/requirements/'+req);
  assert.deepEqual(b.body,{operationId:'op-2',expectedVersion:1,description:'Larger office',assignedToId:'staff-1'});
});
test('offline uncertain outcome retries identical operation key and command after restart',()=>{
  const first=beginSync(queued(),a,'op-1');
  const uncertain=settleSync(first.snapshot,a,first.dispatch,{kind:'network-error'});
  assert.equal(uncertain.entries[0].state,'retry');
  const second=beginSync(JSON.parse(JSON.stringify(uncertain)),fresh,'op-1');
  assert.deepEqual(second.dispatch.body,first.dispatch.body);assert.equal(second.dispatch.attempt,2);
  const ack=settleSync(second.snapshot,fresh,second.dispatch,ok(1));
  assert.equal(ack.entries[0].state,'acknowledged');assert.equal(ack.entries[0].receipt?.version,1);
});
test('interrupted sending is recovered with same key; old session response ignored',()=>{
  const first=beginSync(queued(),a,'op-1');
  const recovered=recoverSync(first.snapshot,fresh);
  assert.equal(recovered.entries[0].state,'retry');
  const retry=beginSync(recovered,fresh,'op-1');
  assert.equal(settleSync(retry.snapshot,fresh,first.dispatch,ok(1)),retry.snapshot);
  assert.equal(settleSync(emptySyncSnapshot(other.accountId),other,first.dispatch,ok(1)).entries.length,0);
});
test('stale attempt cannot acknowledge current retry in same session',()=>{
  const first=beginSync(queued(),a,'op-1');
  const retry=beginSync(recoverSync(first.snapshot,a),a,'op-1');
  assert.equal(settleSync(retry.snapshot,a,first.dispatch,ok(1)),retry.snapshot);
});
test('invalid, wrong-target and wrong-version receipts never acknowledge',()=>{
  const first=beginSync(queued(update),a,'op-2');
  for(const response of [ok(1),ok(3),ok(2,client),{kind:'http' as const,status:200,body:{ok:true,receipt:{requirementId:req,clientId:client,version:2,private:'secret'}}}]){
    assert.equal(settleSync(first.snapshot,a,first.dispatch,response).entries[0].state,'retry');
  }
});
test('confirmed stale version requires explicit reconciliation with new ID and newer version',()=>{
  const first=beginSync(queued(update),a,'op-2');
  const conflict=settleSync(first.snapshot,a,first.dispatch,error(409,'STALE_VERSION'));
  assert.equal(conflict.entries[0].state,'conflict');
  assert.throws(()=>beginSync(conflict,a,'op-2'));
  assert.throws(()=>resolveSyncConflict(conflict,a,'op-2',{...update,operationId:'op-3',expectedVersion:1}));
  const next=resolveSyncConflict(conflict,a,'op-2',{...update,operationId:'op-3',expectedVersion:2});
  assert.equal(next.revision,conflict.revision+1);
  assert.equal(next.entries[0].state,'superseded');assert.equal(next.entries[1].state,'queued');
  assert.equal(next.entries[0].command.operationId,'op-2');
});
test('revoked consent and source or key conflicts block without automatic replacement',()=>{
  for(const code of ['UNVERIFIED_SOURCE','SOURCE_EXISTS','OPERATION_CONFLICT']){
    const first=beginSync(queued(update),a,'op-2');
    const blocked=settleSync(first.snapshot,a,first.dispatch,error(409,code));
    assert.equal(blocked.entries[0].state,'blocked');
    assert.throws(()=>beginSync(blocked,a,'op-2'));
    assert.throws(()=>resolveSyncConflict(blocked,a,'op-2',{...update,operationId:'op-3',expectedVersion:2}));
    assert.throws(()=>resumeSyncAuthorization(blocked,a,'op-2'));
  }
});
test('explicit reauthentication resumes only same-account authorization-blocked command',()=>{
  const first=beginSync(queued(),a,'op-1');
  const blocked=settleSync(first.snapshot,a,first.dispatch,error(403,'FORBIDDEN'));
  assert.throws(()=>resumeSyncAuthorization(blocked,other,'op-1'));
  const retry=resumeSyncAuthorization(blocked,fresh,'op-1');
  assert.deepEqual(beginSync(retry,fresh,'op-1').dispatch.body,first.dispatch.body);
});
test('transient failures retain command and one in-flight operation at a time',()=>{
  const s=enqueueSync(queued(),a,update);const first=beginSync(s,a,'op-1');
  assert.throws(()=>beginSync(first.snapshot,a,'op-2'));
  for(const status of [408,429,500,503])assert.equal(settleSync(first.snapshot,a,first.dispatch,error(status,'OTHER')).entries[0].state,'retry');
});
class Storage implements SyncStorage{
  rows=new Map<string,SyncSnapshot>();
  async load(id:string){return structuredClone(this.rows.get(id)??null);}
  async compareAndSet(id:string,expected:number|null,next:SyncSnapshot){
    if((this.rows.get(id)?.revision??null)!==expected)return false;
    this.rows.set(id,structuredClone(next));return true;
  }
}
test('atomic CAS permits only one concurrent dispatch; separate account snapshots never mix',async()=>{
  const storage=new Storage();
  await persistSyncTransition(storage,a,s=>({snapshot:enqueueSync(s,a,create)}));
  const results=await Promise.all([persistSyncTransition(storage,a,s=>beginSync(s,a,'op-1')),persistSyncTransition(storage,a,s=>beginSync(s,a,'op-1'))]);
  assert.equal(results.filter(Boolean).length,1);
  assert.equal((await storage.load(a.accountId))?.entries[0].state,'sending');
  assert.equal(await storage.load(other.accountId),null);
  await persistSyncTransition(storage,other,s=>({snapshot:enqueueSync(s,other,create)}));
  assert.equal((await storage.load(other.accountId))?.entries[0].state,'queued');
});
test('lost CAS never returns dispatch and acknowledged receipt is not reissued',async()=>{
  const storage=new Storage();storage.rows.set(a.accountId,queued());
  storage.compareAndSet=async()=>false;
  assert.equal(await persistSyncTransition(storage,a,s=>beginSync(s,a,'op-1')),null);
  const first=beginSync(queued(),a,'op-1');
  const done=settleSync(first.snapshot,a,first.dispatch,ok(1));
  assert.throws(()=>beginSync(done,a,'op-1'));
});
