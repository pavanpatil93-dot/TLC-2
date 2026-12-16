import test from 'node:test';
import assert from 'node:assert/strict';
import { Pool } from 'pg';
import { UserRole } from '../src/types/tlc.js';
import { reconcileRegistration } from '../server/authReconciliation.js';
import { createReconciliationFixtureRepository } from '../server/authReconciliationFixturePg.js';

const uid='00000000-0000-4000-8000-000000000001';
const email='synthetic@example.invalid';
const identity=async()=>({id:uid,email,emailConfirmed:true});
test('disposable PostgreSQL registration reconciliation', {skip:process.env.TLC_AUTH_FIXTURE_PG!=='1'},async t=>{
 const pool=new Pool({host:'127.0.0.1',port:55434,database:'tlc_auth_fixture',user:'auth_fixture',password:'fixture-only-password',ssl:false,max:4,connectionTimeoutMillis:5000});
 const repo=createReconciliationFixtureRepository(pool);
 const count=async(table:'auth_fixture_profiles'|'auth_fixture_audit')=>Number((await pool.query('SELECT count(*) FROM '+table)).rows[0].count);
 const reset=async()=>{await pool.query('TRUNCATE auth_fixture_audit,auth_fixture_profiles,auth_fixture_evidence');await pool.query("INSERT INTO auth_fixture_evidence VALUES ('synthetic-evidence',$1,$2,$3,1,'Approved')",[uid,email,UserRole.OWNER]);};
 try{
  assert.deepEqual((await pool.query('SELECT current_database() AS db,current_user AS usr')).rows[0],{db:'tlc_auth_fixture',usr:'auth_fixture'});
  await pool.query(`CREATE TABLE auth_fixture_evidence(id text PRIMARY KEY,user_id uuid UNIQUE NOT NULL,email text NOT NULL,role text NOT NULL,version integer NOT NULL CHECK(version>0),state text NOT NULL);
  CREATE TABLE auth_fixture_profiles(user_id uuid PRIMARY KEY,email text NOT NULL,role text NOT NULL,status text NOT NULL);
  CREATE TABLE auth_fixture_audit(user_id uuid PRIMARY KEY REFERENCES auth_fixture_profiles(user_id),evidence_id text NOT NULL,evidence_version integer NOT NULL CHECK(evidence_version>0));`);
  await t.test('concurrent connections create one UUID profile and audit',async()=>{
   await reset();const results=await Promise.all([reconcileRegistration(identity,repo),reconcileRegistration(identity,createReconciliationFixtureRepository(pool))]);
   assert.deepEqual(results.map(x=>x.code).sort(),['PROFILE_EXISTS','PROFILE_RECONCILED']);
   assert.equal(await count('auth_fixture_profiles'),1);assert.equal(await count('auth_fixture_audit'),1);
   const profile=(await pool.query('SELECT status FROM auth_fixture_profiles WHERE user_id=$1',[uid])).rows[0];assert.equal(profile.status,'Pending Approval');
   await assert.rejects(pool.query("INSERT INTO auth_fixture_profiles VALUES($1,$2,$3,'Active')",[uid,email,UserRole.OWNER]),(e:unknown)=>(e as {code?:string}).code==='23505');
  });
  await t.test('stale evidence version and revoked evidence refuse insertion',async()=>{
   await reset();await pool.query('UPDATE auth_fixture_evidence SET version=2 WHERE user_id=$1',[uid]);
   const stale=await repo.transaction(uid,tx=>tx.insertIfAbsentWithAudit({userId:uid,email,role:UserRole.OWNER,status:'Pending Approval'},'synthetic-evidence',1));
   assert.equal(stale,null);assert.equal(await count('auth_fixture_profiles'),0);
   await pool.query("UPDATE auth_fixture_evidence SET state='Revoked' WHERE user_id=$1",[uid]);
   assert.equal((await reconcileRegistration(identity,repo)).ok,false);assert.equal(await count('auth_fixture_audit'),0);
  });
  await t.test('audit failure rolls profile insertion back',async()=>{
   await reset();await pool.query("ALTER TABLE auth_fixture_audit ADD CONSTRAINT deny_fixture_audit CHECK(evidence_id<>'synthetic-evidence')");
   try{assert.equal((await reconcileRegistration(identity,repo)).code,'RECONCILIATION_UNCONFIRMED');assert.equal(await count('auth_fixture_profiles'),0);assert.equal(await count('auth_fixture_audit'),0);}
   finally{await pool.query('ALTER TABLE auth_fixture_audit DROP CONSTRAINT deny_fixture_audit');}
  });
  await t.test('existing suspension preserved and mismatched account rejected',async()=>{
   await reset();await pool.query("INSERT INTO auth_fixture_profiles VALUES($1,$2,$3,'Suspended')",[uid,email,UserRole.BROKER]);
   assert.equal((await reconcileRegistration(identity,repo)).code,'PROFILE_EXISTS');
   assert.equal((await reconcileRegistration(async()=>({id:uid,email:'other@example.invalid',emailConfirmed:true}),repo)).ok,false);
   assert.deepEqual((await pool.query('SELECT role,status FROM auth_fixture_profiles WHERE user_id=$1',[uid])).rows[0],{role:UserRole.BROKER,status:'Suspended'});
   assert.equal(await count('auth_fixture_audit'),0);
  });
  await t.test('evidence row lock blocks concurrent revocation until transaction completes',async()=>{
   await reset();await repo.transaction(uid,async tx=>{
    assert.equal((await tx.getApprovedEvidence(uid))?.version,1);
    const other=await pool.connect();try{await other.query('BEGIN');await other.query("SET LOCAL lock_timeout='200ms'");
      await assert.rejects(other.query("UPDATE auth_fixture_evidence SET state='Revoked' WHERE user_id=$1",[uid]),(e:unknown)=>(e as {code?:string}).code==='55P03');
      await other.query('ROLLBACK');
    }finally{other.release();}
   });
   assert.equal((await reconcileRegistration(identity,repo)).code,'PROFILE_RECONCILED');
  });
 }finally{await pool.end();}
});
