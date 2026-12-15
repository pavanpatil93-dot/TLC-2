import test from 'node:test';
import assert from 'node:assert/strict';
import {createPostgresShortsAdapter} from '../server/tlcShortsPostgresAdapter.mjs';
function registerAdapterUnitTests(test,assert,createAdapter){
  const fixture=(responses={},commitFail=false)=>{
    const calls=[];let released=0;
    const client={async query(sql,args=[]){calls.push([sql,args]);if(commitFail&&sql==='COMMIT')throw Object.assign(Error('conflict'),{code:'40001'});for(const [prefix,response] of Object.entries(responses))if(sql.startsWith(prefix))return response;return {rows:[],rowCount:1}},release(){released++}};
    return {adapter:createAdapter({connect:async()=>client}),calls,released:()=>released};
  };
  test('single transaction begins serializable and commits audit after CAS',async()=>{const f=fixture();await f.adapter.transaction(async tx=>{await tx.compareAndSet('v',1,{id:'v',provider:'youtube',contentId:'id',version:2});await tx.appendAudit({videoId:'v',version:2,actorId:'a',action:'approve'})});assert.equal(f.calls[0][0],'BEGIN ISOLATION LEVEL SERIALIZABLE');assert.match(f.calls[1][0],/WHERE id=\$1 AND version=\$4/);assert.equal(f.calls[2][1][3],'approve');assert.equal(f.calls[3][0],'COMMIT');assert.equal(f.released(),1)});
  test('callback failure rolls back and releases connection',async()=>{const f=fixture();await assert.rejects(f.adapter.transaction(async()=>{throw Error('failed')}),/failed/);assert.deepEqual(f.calls.map(x=>x[0]),['BEGIN ISOLATION LEVEL SERIALIZABLE','ROLLBACK']);assert.equal(f.released(),1)});
  test('commit serialization failure never reports success',async()=>{const f=fixture({},true);await assert.rejects(f.adapter.transaction(async()=>true),/serialization-conflict/);assert.deepEqual(f.calls.map(x=>x[0]),['BEGIN ISOLATION LEVEL SERIALIZABLE','COMMIT','ROLLBACK']);assert.equal(f.released(),1)});
  test('evidence uses row locks and stale revision is denied',async()=>{const f=fixture({'SELECT version, payload':{rows:[{version:2,payload:{version:999,permissionVerified:true}}]},'SELECT version FROM':{rows:[{version:2}]}});await f.adapter.transaction(async tx=>{assert.equal((await tx.readEvidence('rights','key')).version,2);assert.equal(await tx.assertEvidenceVersions([{kind:'rights',key:'key',version:1}]),false)});assert.match(f.calls[1][0],/FOR SHARE/);assert.match(f.calls[2][0],/FOR SHARE/)});
  test('duplicate insert and failed CAS are false, no raw data interpolated',async()=>{const f=fixture({'INSERT INTO tlc_shorts_p1_video':{rowCount:0},'UPDATE tlc_shorts_p1_video':{rowCount:0}});await f.adapter.transaction(async tx=>{const r={id:"v' OR 1=1",provider:'youtube',contentId:'x',version:2};assert.equal(await tx.insertUnique(r),false);assert.equal(await tx.compareAndSet(r.id,1,r),false)});assert.equal(f.calls[1][0].includes("OR 1=1"),false);assert.equal(f.calls[1][1][0],"v' OR 1=1")});
  test('transaction methods cannot be used after commit',async()=>{const f=fixture();let captured;await f.adapter.transaction(async tx=>{captured=tx});await assert.rejects(captured.readVideo('v'),/transaction-closed/);assert.equal(f.calls.length,2)});
}
registerAdapterUnitTests(test,assert,createPostgresShortsAdapter);
