import test from 'node:test';
import assert from 'node:assert/strict';
import { createFixtureClaimRepository } from './fixtures/ownerClaimsPostgres.ts';
function fixture({name='tlc_owner_claim_fixture',commitLost=false}={}) {
  const calls=[];let released;
  const pool={async connect(){return {async query(sql,params){calls.push([sql,params]);if(sql==='SELECT current_database() AS name')return {rows:[{name}],rowCount:1};if(sql==='COMMIT'&&commitLost)throw Error('lost acknowledgement');return {rows:[],rowCount:0};},release(destroy){released=destroy;}};}};
  return {repo:createFixtureClaimRepository(pool),calls,get released(){return released;}};
}
test('fixture adapter rejects other database before transaction or callback',async()=>{const f=fixture({name:'production'});await assert.rejects(f.repo.transaction(async()=>assert.fail('must not execute')),/Fixture database required/);assert.equal(f.calls.length,1);});
test('fixture transaction rolls back on callback failure',async()=>{const f=fixture();await assert.rejects(f.repo.transaction(async()=>{throw Error('fixture audit failure');}),/audit failure/);assert.deepEqual(f.calls.map(x=>x[0]),['SELECT current_database() AS name','BEGIN ISOLATION LEVEL SERIALIZABLE','ROLLBACK']);assert.equal(f.released,false);});
test('ambiguous commit discards connection and never retries',async()=>{const f=fixture({commitLost:true});await assert.rejects(f.repo.transaction(async()=>true),/lost acknowledgement/);assert.deepEqual(f.calls.map(x=>x[0]),['SELECT current_database() AS name','BEGIN ISOLATION LEVEL SERIALIZABLE','COMMIT']);assert.equal(f.released,true);});
