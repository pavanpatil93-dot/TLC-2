import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,rm,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {EncryptedSyncStore} from './fixtures/crmEncryptedSyncStore';
import {emptySyncSnapshot,enqueueSync,beginSync,type SyncCommand} from '../src/utils/crmSyncOutbox';
const a={accountId:'admin-1',epoch:'epoch-1'},a2={...a,epoch:'epoch-2'},b={accountId:'admin-2',epoch:'epoch-3'};
const c:SyncCommand={kind:'create',operationId:'op-1',sourceId:'enq-1',transaction:'Lease',description:'PRIVATE SYNTHETIC OFFICE',assignedToId:null};
async function fixture(){
  const dir=await mkdtemp(join(tmpdir(),'tlc-crm-sync-'));const key=randomBytes(32);
  return {dir,key,async close(){await rm(dir,{recursive:true,force:true});key.fill(0);}};
}
test('encrypted queue survives exclusive handle close/reopen without plaintext or epoch reuse',async()=>{
  const f=await fixture();let store=await EncryptedSyncStore.reopen(f.dir,f.key);
  try{
    await store.activate(a);
    const snapshot=enqueueSync(emptySyncSnapshot(a.accountId),a,c);
    assert.equal(await store.compareAndSet(a,null,snapshot),true);
    const raw=await readFile(join(f.dir,'queue.enc'));
    assert.equal(raw.includes(Buffer.from(c.description)),false);assert.equal(raw.includes(Buffer.from(a.accountId)),false);
    assert.equal((await stat(join(f.dir,'queue.enc'))).mode&0o777,0o600);
    await store.close();store=await EncryptedSyncStore.reopen(f.dir,f.key);
    await assert.rejects(store.load(a),/SESSION_CHANGED/);
    await assert.rejects(store.activate(a),/SESSION_EPOCH_INVALID/);
    await store.activate(a2);assert.deepEqual(await store.load(a2),snapshot);
  }finally{await store.close();await f.close();}
});
test('wrong key and modified ciphertext fail closed without resetting existing queue',async()=>{
  const f=await fixture();const store=await EncryptedSyncStore.reopen(f.dir,f.key);
  try{
    await store.activate(a);await store.compareAndSet(a,null,enqueueSync(emptySyncSnapshot(a.accountId),a,c));
    await store.close();
    const path=join(f.dir,'queue.enc'),raw=await readFile(path);
    await assert.rejects(EncryptedSyncStore.reopen(f.dir,randomBytes(32)),/ENCRYPTED_STORE_INVALID/);
    assert.deepEqual(await readFile(path),raw);
    const corrupt=Buffer.from(raw);corrupt[corrupt.length-1]^=1;await writeFile(path,corrupt);
    await assert.rejects(EncryptedSyncStore.reopen(f.dir,f.key),/ENCRYPTED_STORE_INVALID/);
    assert.deepEqual(await readFile(path),corrupt);
  }finally{await store.close();await f.close();}
});
test('exclusive open and same-revision CAS prevent two independent dispatches',async()=>{
  const f=await fixture();const store=await EncryptedSyncStore.reopen(f.dir,f.key);
  try{
    await assert.rejects(EncryptedSyncStore.reopen(f.dir,f.key),(e:unknown)=>(e as NodeJS.ErrnoException).code==='EEXIST');
    await store.activate(a);const q=enqueueSync(emptySyncSnapshot(a.accountId),a,c);
    await store.compareAndSet(a,null,q);
    const sending=beginSync(q,a,c.operationId).snapshot;
    const results=await Promise.all([store.compareAndSet(a,q.revision,sending),store.compareAndSet(a,q.revision,sending)]);
    assert.deepEqual(results.sort(),[false,true]);assert.deepEqual(await store.load(a),sending);
  }finally{await store.close();await f.close();}
});
test('activation and revocation fence stale account writes and preserve each queue independently',async()=>{
  const f=await fixture();const store=await EncryptedSyncStore.reopen(f.dir,f.key);
  try{
    await store.activate(a);const q=enqueueSync(emptySyncSnapshot(a.accountId),a,c);
    await store.compareAndSet(a,null,q);
    await store.activate(b);
    assert.equal(await store.compareAndSet(a,q.revision,beginSync(q,a,c.operationId).snapshot),false);
    await assert.rejects(store.load(a),/SESSION_CHANGED/);assert.equal(await store.load(b),null);
    const qb=enqueueSync(emptySyncSnapshot(b.accountId),b,{...c,description:'Other account'});
    await store.compareAndSet(b,null,qb);await store.revoke(b);
    await assert.rejects(store.load(b),/SESSION_CHANGED/);
    await store.activate(a2);assert.deepEqual(await store.load(a2),q);
  }finally{await store.close();await f.close();}
});
