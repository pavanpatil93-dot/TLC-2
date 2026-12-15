import test from 'node:test';
import assert from 'node:assert/strict';
import { createFixtureClaimRepository, reconcileFixtureDecision } from './fixtures/ownerClaimsPostgres.ts';
function fixture({name='tlc_owner_claim_fixture',commitLost=false}={}) {
  const calls=[];let released;
  const pool={async connect(){return {async query(sql,params){calls.push([sql,params]);if(sql==='SELECT current_database() AS name')return {rows:[{name}],rowCount:1};if(sql==='COMMIT'&&commitLost)throw Error('lost acknowledgement');return {rows:[],rowCount:0};},release(destroy){released=destroy;}};}};
  return {repo:createFixtureClaimRepository(pool),calls,get released(){return released;}};
}
test('fixture adapter rejects other database before transaction or callback',async()=>{const f=fixture({name:'production'});await assert.rejects(f.repo.transaction(async()=>assert.fail('must not execute')),/Fixture database required/);assert.equal(f.calls.length,1);});
test('fixture transaction rolls back on callback failure',async()=>{const f=fixture();await assert.rejects(f.repo.transaction(async()=>{throw Error('fixture audit failure');}),/audit failure/);assert.deepEqual(f.calls.map(x=>x[0]),['SELECT current_database() AS name','BEGIN ISOLATION LEVEL SERIALIZABLE',"SET LOCAL lock_timeout = '5s'","SET LOCAL statement_timeout = '10s'",'ROLLBACK']);assert.equal(f.released,false);});
test('ambiguous commit discards connection and never retries',async()=>{const f=fixture({commitLost:true});await assert.rejects(f.repo.transaction(async()=>true),/lost acknowledgement/);assert.deepEqual(f.calls.map(x=>x[0]),['SELECT current_database() AS name','BEGIN ISOLATION LEVEL SERIALIZABLE',"SET LOCAL lock_timeout = '5s'","SET LOCAL statement_timeout = '10s'",'COMMIT']);assert.equal(f.released,true);});

const trusted={principal:{id:'staff',role:'Admin',status:'Active',tokenVerified:true},sessionId:'fixture-session',authorityVersion:1};
const request={claimId:'c1',propertyId:'P',expectedPropertyVersion:1,expectedClaimVersion:1,expectedClaimantVersion:1,expectedEvidenceVersion:1,decision:'Approve',reason:'Fixture'};
test('unverified reconciliation principal cannot acquire a database connection',async()=>{let connections=0;const pool={async connect(){connections++;throw Error('unexpected');}};assert.equal(await reconcileFixtureDecision(pool,{...trusted,principal:{...trusted.principal,tokenVerified:false}},request),'unconfirmed');assert.equal(connections,0);});
test('reconciliation connection failure remains unconfirmed',async()=>{const pool={async connect(){throw Error('private connection failure');}};assert.equal(await reconcileFixtureDecision(pool,trusted,request),'unconfirmed');});
