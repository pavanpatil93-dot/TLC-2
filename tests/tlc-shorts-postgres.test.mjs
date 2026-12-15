import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import pg from 'pg';
import {createPostgresShortsAdapter} from '../server/tlcShortsPostgresAdapter.mjs';
import {createDurableShortsCommitter} from '../server/tlcShortsDurableContract.mjs';

test('disposable PostgreSQL transaction contract', {skip:process.env.TLC_SHORTS_DISPOSABLE_PG!=='1'}, async t=>{
 const pool=new pg.Pool({host:'127.0.0.1',port:5432,database:'tlc_shorts_ci',user:'shorts_ci',password:'shorts_ci_fixture_only',max:8,connectionTimeoutMillis:5000,ssl:false});
 const key='youtube:AbCdEf123_-',entityKey=JSON.stringify(['property','p1','owner']);
 const planner=async({actorId,command,previous})=>{
  if(command.action==='submit')return {id:command.id,version:1,provider:'youtube',contentId:'AbCdEf123_-',identityKey:key,canonicalUrl:'https://www.youtube.com/watch?v=AbCdEf123_-',submitterId:actorId,associations:[{type:'property',id:'p1',evidenceVersion:1}],reviewStatus:'Pending Review',publicationStatus:'Unpublished',rightsEvidence:null,reviewerId:null};
  const r={...previous,version:previous.version+1};
  if(command.action==='approve'){r.reviewStatus='Approved';r.reviewerId=actorId;r.rightsEvidence={evidenceId:'r1',version:1,basis:'Owner Authorized'}}
  if(command.action==='publish')r.publicationStatus='Published';
  if(command.action==='withdraw')r.publicationStatus='Withdrawn';
  return r;
 };
 const a=createDurableShortsCommitter(createPostgresShortsAdapter(pool),planner),b=createDurableShortsCommitter(createPostgresShortsAdapter(pool),planner);
 const sub=(client,id)=>client.commit('owner',{id,action:'submit',expectedVersion:null});
 const act=(client,id,action,expectedVersion)=>client.commit('admin',{id,action,expectedVersion});
 const evidence=async(kind,k,payload)=>pool.query('INSERT INTO tlc_shorts_p1_evidence(kind,evidence_key,version,payload) VALUES ($1,$2,1,$3::jsonb)',[kind,k,JSON.stringify(payload)]);
 const snapshot=async()=>({videos:(await pool.query('SELECT id,version,record FROM tlc_shorts_p1_video ORDER BY id')).rows,audit:(await pool.query('SELECT video_id,version,actor_id,action,occurred_at FROM tlc_shorts_p1_audit ORDER BY version')).rows});
 const raceFailure=e=>/duplicate-video|stale-version|serialization-conflict/.test(e.message);
 try{
  const target=await pool.query('SELECT current_database() AS db,current_user AS usr');assert.deepEqual(target.rows[0],{db:'tlc_shorts_ci',usr:'shorts_ci'});
  await pool.query(await readFile(new URL('./fixtures/tlc-shorts-postgres-fixture.sql',import.meta.url),'utf8'));
  await evidence('principal','owner',{id:'owner',role:'Property Owner',division:'External Portal',status:'Active',tokenVerified:true});
  await evidence('principal','admin',{id:'admin',role:'Admin',division:'Commercial',status:'Active',tokenVerified:true});
  await evidence('entity',entityKey,{type:'property',id:'p1',actorId:'owner',portfolio:'Commercial',canonical:true,canAssociate:true,publicEligible:true});
  await evidence('rights',key,{identityKey:key,evidenceId:'r1',basis:'Owner Authorized',permissionVerified:true,sourceAvailable:true,shortFormatVerified:true});
  let id;
  await t.test('real parallel connections: one canonical duplicate winner',async()=>{
    const results=await Promise.allSettled([sub(a,'s1'),sub(b,'s2')]);
    assert.equal(results.filter(x=>x.status==='fulfilled').length,1);assert.ok(raceFailure(results.find(x=>x.status==='rejected').reason));
    id=results.find(x=>x.status==='fulfilled').value.id;
    await assert.rejects(sub(b,'s3'),/duplicate-video/);
    const s=await snapshot();assert.equal(s.videos.length,1);assert.equal(s.audit.length,1);assert.ok(s.audit[0].occurred_at instanceof Date);
  });
  await t.test('parallel CAS moderation commits one version',async()=>{
    const results=await Promise.allSettled([act(a,id,'approve',1),act(b,id,'approve',1)]);
    assert.equal(results.filter(x=>x.status==='fulfilled').length,1);assert.ok(raceFailure(results.find(x=>x.status==='rejected').reason));
    await assert.rejects(act(b,id,'approve',1),/stale-version/);
    const s=await snapshot();assert.equal(s.videos[0].version,2);assert.equal(s.audit.length,2);
  });
  await t.test('stale rights and revoked permission reject publication',async()=>{
    await pool.query("UPDATE tlc_shorts_p1_evidence SET version=2,payload=payload||'{\"permissionVerified\":false}'::jsonb WHERE kind='rights' AND evidence_key=$1",[key]);
    await assert.rejects(act(a,id,'publish',2),/stale-rights/);assert.equal((await snapshot()).videos[0].version,2);
    // Restore fixture only; production revisions must never decrease.
    await pool.query("UPDATE tlc_shorts_p1_evidence SET version=1,payload=payload||'{\"permissionVerified\":true}'::jsonb WHERE kind='rights' AND evidence_key=$1",[key]);
  });
  await t.test('audit constraint failure rolls back the CAS',async()=>{
    await pool.query("ALTER TABLE tlc_shorts_p1_audit ADD CONSTRAINT fixture_deny_publish CHECK(action<>'publish')");
    await assert.rejects(act(a,id,'publish',2),e=>e.code==='23514');
    const s=await snapshot();assert.equal(s.videos[0].version,2);assert.equal(s.audit.length,2);
    await pool.query('ALTER TABLE tlc_shorts_p1_audit DROP CONSTRAINT fixture_deny_publish');
  });
  await t.test('publication and withdrawal persist across independent committers',async()=>{
    await act(b,id,'publish',2);await act(a,id,'withdraw',3);
    const s=await snapshot();assert.equal(s.videos[0].record.publicationStatus,'Withdrawn');assert.deepEqual(s.audit.map(x=>x.action),['submit','approve','publish','withdraw']);
    await assert.rejects(sub(b,'s4'),/duplicate-video/);
  });
  await t.test('evidence read locks block independent revocation until commit',async()=>{
    const client=await pool.connect();try{
      await client.query('BEGIN');await client.query("SELECT version FROM tlc_shorts_p1_evidence WHERE kind='rights' AND evidence_key=$1 FOR SHARE",[key]);
      const other=await pool.connect();try{
        await other.query('BEGIN');await other.query("SET LOCAL lock_timeout='250ms'");
        await assert.rejects(other.query("UPDATE tlc_shorts_p1_evidence SET version=3 WHERE kind='rights' AND evidence_key=$1",[key]),e=>e.code==='55P03');
        await other.query('ROLLBACK');
      }finally{other.release()}
      await client.query('COMMIT');
    }catch(e){await client.query('ROLLBACK');throw e}finally{client.release()}
  });
 }finally{await pool.end()}
});
