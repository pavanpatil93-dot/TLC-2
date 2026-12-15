import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {EncryptedSyncStore} from './fixtures/crmEncryptedSyncStore';
import {CrmSyncLifecycle,type VerifiedSyncGrant} from '../src/utils/crmSyncLifecycle';
import type {SyncCommand,SyncSession,SyncOutcome} from '../src/utils/crmSyncOutbox';
const c:SyncCommand={kind:'create',operationId:'op-1',sourceId:'enq-1',transaction:'Lease',description:'Synthetic office',assignedToId:null};
const receipt:SyncOutcome={kind:'http',status:200,body:{ok:true,receipt:{requirementId:'2d4304e7-01b7-4be0-9b37-a4233b0f0002',clientId:'2d4304e7-01b7-4be0-9b37-a4233b0f0001',version:1}}};
function deferred<T>(){let resolve!:(value:T)=>void;const promise=new Promise<T>(r=>{resolve=r;});return {promise,resolve};}
async function harness(){
  const dir=await mkdtemp(join(tmpdir(),'tlc-crm-sync-')),key=randomBytes(32);
  const store=await EncryptedSyncStore.reopen(dir,key);
  let now=1000,epoch=0;
  const grant=(accountId:string):VerifiedSyncGrant=>({accountId,tokenVerified:true,status:'Active',role:'Admin',division:'Commercial',expiresAtMs:5000});
  const sent:{session:SyncSession;credential:string}[]=[];
  let verify=async(token:string):Promise<VerifiedSyncGrant|null>=>token==='one'?grant('admin-1'):token==='two'?grant('admin-2'):null;
  let send=async(_signal:AbortSignal):Promise<SyncOutcome>=>receipt;
  const lifecycle=new CrmSyncLifecycle(store,t=>verify(t),()=> 'epoch-'+ ++epoch,(session,credential,isCurrent)=>({
    session,async send(_dispatch,signal){assert.equal(isCurrent(session),true);sent.push({session,credential});return send(signal);},
    async readRequirement(){throw Error('not used');}
  }),()=>now);
  return {store,lifecycle,sent,grant,setVerify(v:typeof verify){verify=v;},setSend(v:typeof send){send=v;},expire(){now=5000;},
    async close(){try{await lifecycle.logout();}finally{await store.close();await rm(dir,{recursive:true,force:true});key.fill(0);}}};
}
test('verified account identity controls queue, switch revokes old session and keeps separate history',async()=>{
  const h=await harness();try{
    const a=await h.lifecycle.login('one');await a.coordinator.enqueue(c);await a.coordinator.flush('op-1');
    const b=await h.lifecycle.login('two');
    assert.equal(h.store.isCurrent(a.session),false);assert.equal(await h.store.load(b.session),null);
    await assert.rejects(a.coordinator.flush('op-1'),/SESSION_CHANGED/);
    await b.coordinator.enqueue(c);await b.coordinator.flush('op-1');
    const again=await h.lifecycle.login('one');
    assert.equal((await h.store.load(again.session))!.entries[0].state,'acknowledged');
    assert.equal(await again.coordinator.flush('op-1'),'acknowledged');
    assert.deepEqual(h.sent.map(s=>s.credential),['one','two']);
  }finally{await h.close();}
});
test('invalid, expired or unverified grant does not activate storage or dispatch',async()=>{
  const h=await harness();try{
    await assert.rejects(h.lifecycle.login('invalid'),/AUTHORIZATION_REQUIRED/);
    h.setVerify(async()=>({...h.grant('admin-1'),tokenVerified:false} as unknown as VerifiedSyncGrant));
    await assert.rejects(h.lifecycle.login('one'),/AUTHORIZATION_REQUIRED/);
    h.setVerify(async()=>({...h.grant('admin-1'),role:'Broker'} as unknown as VerifiedSyncGrant));
    await assert.rejects(h.lifecycle.login('one'),/AUTHORIZATION_REQUIRED/);
    h.setVerify(async()=>h.grant('admin-1'));h.expire();
    await assert.rejects(h.lifecycle.login('one'),/AUTHORIZATION_REQUIRED/);
    assert.equal(h.sent.length,0);
  }finally{await h.close();}
});
test('logout cancels in-flight response and preserves interrupted operation for next epoch',async()=>{
  const h=await harness();try{
    const a=await h.lifecycle.login('one');await a.coordinator.enqueue(c);
    const started=deferred<AbortSignal>(),late=deferred<SyncOutcome>();
    h.setSend(async signal=>{started.resolve(signal);return late.promise;});
    const pending=a.coordinator.flush('op-1');const signal=await started.promise;
    await h.lifecycle.logout();assert.equal(signal.aborted,true);assert.equal(h.store.isCurrent(a.session),false);
    late.resolve(receipt);await assert.rejects(pending,/SESSION_CHANGED/);
    const b=await h.lifecycle.login('one');await b.coordinator.recover();
    h.setSend(async()=>receipt);assert.equal(await b.coordinator.flush('op-1'),'acknowledged');
    assert.equal((await h.store.load(b.session))!.entries[0].attempt,2);
  }finally{await h.close();}
});
test('late authentication completion after logout cannot activate an old session',async()=>{
  const h=await harness();try{
    const started=deferred<void>(),late=deferred<VerifiedSyncGrant|null>();
    h.setVerify(async()=>{started.resolve();return late.promise;});
    const pending=h.lifecycle.login('one');await started.promise;
    await h.lifecycle.logout();late.resolve(h.grant('admin-1'));
    await assert.rejects(pending,/SESSION_CHANGED/);assert.equal(h.sent.length,0);
  }finally{await h.close();}
});
test('expiry fences existing coordinator before request and failed switch remains logged out',async()=>{
  const h=await harness();try{
    const a=await h.lifecycle.login('one');await a.coordinator.enqueue(c);
    h.expire();await assert.rejects(a.coordinator.flush('op-1'),/SESSION_CHANGED/);
    await assert.rejects(h.lifecycle.login('invalid'),/AUTHORIZATION_REQUIRED/);
    assert.equal(h.store.isCurrent(a.session),false);assert.equal(h.sent.length,0);
  }finally{await h.close();}
});
