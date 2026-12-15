import {test} from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {once} from 'node:events';
import type {AddressInfo} from 'node:net';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {canonicalFixture} from './fixtures/crmCanonicalPostgresFixture';
import {CRM_PG_ENABLED} from './fixtures/crmFoundationPostgresFixture';
import {EncryptedSyncStore} from './fixtures/crmEncryptedSyncStore';
import {sessionHttpTransport} from './fixtures/crmSessionHttpTransport';
import {CrmSyncCoordinator} from '../src/utils/crmSyncCoordinator';
import {CrmSyncLifecycle} from '../src/utils/crmSyncLifecycle';
import type {SyncCommand,SyncSession} from '../src/utils/crmSyncOutbox';
import {createCrmFoundationHttpRouter} from '../server/crmFoundationHttp';
import type {AuthenticatedPrincipal} from '../server/roles';
import {UserRole} from '../src/types/tlc';
const opts={skip:!CRM_PG_ENABLED,timeout:45000};
const a={accountId:'admin-1',epoch:'epoch-1'},a2={...a,epoch:'epoch-2'};
const create:SyncCommand={kind:'create',operationId:'op-1',sourceId:'enq-1',transaction:'Lease',description:'Synthetic office',assignedToId:'staff-1'};
const principal:AuthenticatedPrincipal={id:'admin-1',role:UserRole.ADMIN,status:'Active',division:'Commercial',name:'Synthetic',email:'admin@example.invalid',phone:'',authProvider:'staff',tokenVerified:true};
async function harness(){
  const f=await canonicalFixture();
  const dir=await mkdtemp(join(tmpdir(),'tlc-crm-sync-')),key=randomBytes(32);
  let store=await EncryptedSyncStore.reopen(dir,key);
  const app=express();let drop=false;
  const sessions=new Map<string,SyncSession>();
  const observed:string[]=[];
  app.use((req,res,next)=>{
    observed.push(req.headers.authorization??'');
    const json=res.json.bind(res);
    res.json=((body:unknown)=>{
      if(drop&&req.method==='POST'&&res.statusCode===200){drop=false;res.destroy();return res;}
      return json(body);
    }) as typeof res.json;
    next();
  });
  app.use('/crm',createCrmFoundationHttpRouter(f.service,async req=>{
    const token=(req.headers.authorization??'').replace(/^Bearer /,'');
    const session=sessions.get(token);
    return session&&session.accountId===principal.id&&store.isCurrent(session)?{...principal}:null;
  }));
  const server=app.listen(0,'127.0.0.1');await once(server,'listening');
  const root='http://127.0.0.1:'+(server.address() as AddressInfo).port+'/crm';
  async function activate(session:SyncSession,token:string){
    await store.activate(session);sessions.set(token,{...session});
    return new CrmSyncCoordinator(session,store,sessionHttpTransport(root,session,token,store.isCurrent),store.isCurrent);
  }
  return {f,root,observed,activate,store:()=>store,dropNext(){drop=true;},
    lifecycle(){
      let epoch=0;
      return new CrmSyncLifecycle(store,async token=>token==='token-one'||token==='token-two'
        ?{accountId:principal.id,tokenVerified:true,status:'Active',role:'Admin',division:'Commercial',expiresAtMs:Date.now()+60000}:null,
        ()=> 'lifecycle-'+ ++epoch,(session,credential,isCurrent)=>{
          sessions.set(credential,{...session});
          return sessionHttpTransport(root,session,credential,isCurrent);
        });
    },
    async reopen(){await store.close();store=await EncryptedSyncStore.reopen(dir,key);},
    async close(){try{await new Promise<void>((resolve,reject)=>server.close(err=>err?reject(err):resolve()));}finally{try{await store.close();await rm(dir,{recursive:true,force:true});key.fill(0);}finally{await f.close();}}}};
}
test('encrypted coordinator commits canonical requirement and preserves receipt on reopen',opts,async()=>{
  const h=await harness();try{
    const c=await h.activate(a,'token-one');await c.enqueue(create);
    assert.equal(await c.flush('op-1'),'acknowledged');
    const saved=await h.store().load(a);
    c.cancel();await h.reopen();
    const next=await h.activate(a2,'token-two');
    assert.equal(await next.flush('op-1'),'acknowledged');
    assert.deepEqual(await h.store().load(a2),saved);
    assert.deepEqual(await h.f.counts(),{clients:1,requirements:1,activities:1,operations:1});
    assert.deepEqual(h.observed,['Bearer token-one']);
  }finally{await h.close();}
});
test('lost HTTP receipt after committed transaction retries original key across encrypted reopen',opts,async()=>{
  const h=await harness();try{
    const c=await h.activate(a,'token-one');await c.enqueue(create);h.dropNext();
    assert.equal(await c.flush('op-1'),'retry');
    assert.deepEqual(await h.f.counts(),{clients:1,requirements:1,activities:1,operations:1});
    const original=(await h.f.pool.query('SELECT requirement_id,client_id,version FROM '+h.f.t('operations'))).rows[0];
    c.cancel();await h.reopen();
    const next=await h.activate(a2,'token-two');assert.equal(await next.flush('op-1'),'acknowledged');
    const entry=(await h.store().load(a2))!.entries[0];
    assert.equal(entry.attempt,2);assert.equal(entry.command.operationId,'op-1');
    assert.deepEqual(entry.receipt,{requirementId:original.requirement_id,clientId:original.client_id,version:Number(original.version)});
    assert.deepEqual(await h.f.counts(),{clients:1,requirements:1,activities:1,operations:1});
    assert.deepEqual(h.observed,['Bearer token-one','Bearer token-two']);
  }finally{await h.close();}
});
test('actual stale version requires fresh review and new explicit operation through HTTP',opts,async()=>{
  const h=await harness();try{
    const c=await h.activate(a,'token-one');await c.enqueue(create);await c.flush('op-1');
    const id=(await h.store().load(a))!.entries[0].receipt!.requirementId;
    const edit:SyncCommand={kind:'update',operationId:'op-2',requirementId:id,expectedVersion:1,description:'Device edit',assignedToId:null};
    await c.enqueue(edit);
    await h.f.service.update(principal,{operationId:'other-device',requirementId:id,expectedVersion:1,description:'Other device edit',assignedToId:'staff-1'});
    assert.equal(await c.flush('op-2'),'conflict');
    const review=await c.reviewConflict('op-2');assert.equal(review.version,2);
    await c.reconcile('op-2',review,{...edit,operationId:'op-3',expectedVersion:2});
    assert.equal(await c.flush('op-3'),'acknowledged');
    const entries=(await h.store().load(a))!.entries;
    assert.deepEqual(entries.map(e=>e.state),['acknowledged','superseded','acknowledged']);
    assert.equal(entries[2].receipt?.version,3);
    assert.deepEqual(await h.f.counts(),{clients:1,requirements:1,activities:3,operations:3});
  }finally{await h.close();}
});
test('revoked source blocks queued replay and account change fences old session transport',opts,async()=>{
  const h=await harness();try{
    const c=await h.activate(a,'token-one');await c.enqueue(create);h.dropNext();assert.equal(await c.flush('op-1'),'retry');
    await h.f.pool.query('UPDATE '+h.f.t('canonical_intake')+' SET revoked=true WHERE source_id=$1',['enq-1']);
    const next=await h.activate(a2,'token-two');
    await assert.rejects(c.flush('op-1'),/SESSION_CHANGED/);
    assert.equal(await next.flush('op-1'),'blocked');
    assert.equal((await h.store().load(a2))!.entries[0].reason,'UNVERIFIED_SOURCE');
    assert.deepEqual(await h.f.counts(),{clients:1,requirements:1,activities:1,operations:1});
  }finally{await h.close();}
});
test('loopback transport bounds stalled response and rejects wrong session or remote origin',async()=>{
  const app=express();app.post('/crm/requirements',(_req,res)=>{res.setHeader('Cache-Control','private, no-store');res.setHeader('Content-Type','application/json');res.flushHeaders();});
  const server=app.listen(0,'127.0.0.1');await once(server,'listening');
  try{
    const root='http://127.0.0.1:'+(server.address() as AddressInfo).port+'/crm';
    assert.throws(()=>sessionHttpTransport('https://example.invalid/crm',a,'token',()=>true),/INVALID_TEST_TRANSPORT/);
    const t=sessionHttpTransport(root,a,'token',()=>true,100);
    const dispatch={accountId:a.accountId,epoch:a.epoch,operationId:'op-1',attempt:1,method:'POST' as const,path:'/requirements',body:{}};
    assert.deepEqual(await t.send(dispatch,new AbortController().signal),{kind:'network-error'});
    await assert.rejects(t.send({...dispatch,epoch:'other'},new AbortController().signal),/SESSION_MISMATCH/);
  }finally{server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));}
});

test('authenticated lifecycle fences old HTTP token and safely replays committed receipt after logout',opts,async()=>{
  const h=await harness();try{
    const lifecycle=h.lifecycle();
    const first=await lifecycle.login('token-one');await first.coordinator.enqueue(create);h.dropNext();
    assert.equal(await first.coordinator.flush('op-1'),'retry');
    await lifecycle.logout();
    const unauthorized=await fetch(h.root+'/requirements',{method:'POST',headers:{Authorization:'Bearer token-one','Content-Type':'application/json'},
      body:JSON.stringify({operationId:'op-1',sourceId:'enq-1',transaction:'Lease',description:'Synthetic office',assignedToId:'staff-1'})});
    assert.equal(unauthorized.status,401);await unauthorized.json();
    await assert.rejects(first.coordinator.flush('op-1'),/SESSION_CHANGED/);
    const second=await lifecycle.login('token-two');assert.equal(await second.coordinator.flush('op-1'),'acknowledged');
    assert.equal((await h.store().load(second.session))!.entries[0].attempt,2);
    assert.deepEqual(await h.f.counts(),{clients:1,requirements:1,activities:1,operations:1});
    await lifecycle.logout();
  }finally{await h.close();}
});
