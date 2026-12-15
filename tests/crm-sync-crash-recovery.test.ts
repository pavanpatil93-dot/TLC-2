import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fork} from 'node:child_process';
import {once} from 'node:events';
import {fileURLToPath} from 'node:url';
import {mkdtemp,rm,readFile,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {EncryptedSyncStore,reopenExistingWithKeys} from './fixtures/crmEncryptedSyncStore';
import {emptySyncSnapshot,enqueueSync,beginSync,recoverSync,type SyncCommand} from '../src/utils/crmSyncOutbox';
const a={accountId:'admin-1',epoch:'epoch-1'},a2={...a,epoch:'epoch-2'};
const c:SyncCommand={kind:'create',operationId:'op-1',sourceId:'enq-1',transaction:'Lease',description:'Synthetic office',assignedToId:null};
async function fixture(){
  const dir=await mkdtemp(join(tmpdir(),'tlc-crm-sync-')),key=randomBytes(32);
  return {dir,key,async close(){await rm(dir,{recursive:true,force:true});key.fill(0);}};
}
test('abrupt process termination releases kernel lock and preserves original receipt and interrupted operation', {timeout:20000},async()=>{
  const f=await fixture();
  const child=fork(fileURLToPath(new URL('./fixtures/crmCrashChild.ts',import.meta.url)),[],{execArgv:['--import','tsx'],stdio:['ignore','ignore','ignore','ipc']});
  const exited=once(child,'exit');void exited.catch(()=>{});
  let store:EncryptedSyncStore|undefined;
  try{
    const message=once(child,'message');
    child.send({dir:f.dir,key:f.key.toString('hex')});
    const ready=await Promise.race([message,exited.then(()=>{throw Error('CHILD_EXITED_BEFORE_READY');})]);
    assert.deepEqual(ready[0],{ready:true});
    await assert.rejects(EncryptedSyncStore.reopen(f.dir,f.key),(e:unknown)=>(e as NodeJS.ErrnoException).code==='EEXIST');
    child.kill('SIGKILL');const [,signal]=await exited;assert.equal(signal,'SIGKILL');
    store=await EncryptedSyncStore.reopen(f.dir,f.key,true);
    await assert.rejects(store.activate({accountId:a.accountId,epoch:'child-epoch'}),/SESSION_EPOCH_INVALID/);
    await store.activate(a2);
    const before=(await store.load(a2))!;
    assert.deepEqual(before.entries.map(e=>e.state),['acknowledged','sending']);
    const recovered=recoverSync(before,a2);
    assert.equal(await store.compareAndSet(a2,before.revision,recovered),true);
    const retry=beginSync(recovered,a2,'crash-op');
    assert.equal(retry.dispatch.operationId,'crash-op');assert.equal(retry.dispatch.attempt,2);
    assert.deepEqual(retry.snapshot.entries[0].receipt,before.entries[0].receipt);
  }finally{
    if(child.exitCode===null&&child.signalCode===null)child.kill('SIGKILL');
    await exited.catch(()=>{});await store?.close();await f.close();
  }
});
test('legacy stale lock is never guessed safe or deleted',async()=>{
  const f=await fixture();try{
    const sentinel=join(f.dir,'exclusive.lock');await writeFile(sentinel,'unknown owner');
    await assert.rejects(EncryptedSyncStore.reopen(f.dir,f.key),/LEGACY_LOCK_REVIEW_REQUIRED/);
    assert.equal(await readFile(sentinel,'utf8'),'unknown owner');
  }finally{await f.close();}
});
test('inactive key rotation retains snapshots, denies old key and supports retained-key recovery',async()=>{
  const f=await fixture(),newKey=randomBytes(32);
  let store=await EncryptedSyncStore.reopen(f.dir,f.key);
  try{
    await store.activate(a);const q=enqueueSync(emptySyncSnapshot(a.accountId),a,c);
    await store.compareAndSet(a,null,q);
    await assert.rejects(store.rotateKey(newKey),/KEY_ROTATION_REQUIRES_INACTIVE_STORE/);
    await store.revoke(a);await store.rotateKey(newKey);await store.close();
    await assert.rejects(EncryptedSyncStore.reopen(f.dir,f.key,true),/ENCRYPTED_STORE_INVALID/);
    const recovered=await reopenExistingWithKeys(f.dir,[{id:'previous',key:f.key},{id:'current',key:newKey}]);
    store=recovered.store;assert.equal(recovered.keyId,'current');
    await assert.rejects(store.activate(a),/SESSION_EPOCH_INVALID/);
    await store.activate(a2);assert.deepEqual(await store.load(a2),q);
  }finally{await store.close();newKey.fill(0);await f.close();}
});
test('recovery requires existing authenticated data and never creates an empty replacement',async()=>{
  const f=await fixture();try{
    await assert.rejects(reopenExistingWithKeys(f.dir,[{id:'current',key:f.key}]),(e:unknown)=>(e as NodeJS.ErrnoException).code==='ENOENT');
    await assert.rejects(readFile(join(f.dir,'queue.enc')),(e:unknown)=>(e as NodeJS.ErrnoException).code==='ENOENT');
  }finally{await f.close();}
});
