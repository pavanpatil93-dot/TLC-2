import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { createFixtureClaimRepository, reconcileFixtureDecision } from './fixtures/ownerClaimsPostgres.ts';
import { executeOwnerClaimDecision } from '../server/ownerClaimsTransaction.ts';
// Deliberately ignore DATABASE_URL and all production integration credentials.
assert.equal(process.env.TLC_OWNER_POSTGRES_FIXTURE,'1','explicit fixture opt-in required');
const pool=new pg.Pool({host:'127.0.0.1',port:5432,database:'tlc_owner_claim_fixture',user:'fixture',password:'fixture-only',max:4});
const repo=createFixtureClaimRepository(pool);
const actor={id:'staff',role:'Admin',status:'Active',tokenVerified:true,version:7,canDecide:true,canReview:false};
const session={principal:actor,sessionId:'staff-session',authorityVersion:7};
const reviewer={...actor,id:'reviewer',version:9,canDecide:false,canReview:true};
const request=(id='c1')=>({claimId:id,propertyId:'P',expectedPropertyVersion:3,expectedClaimVersion:4,expectedClaimantVersion:2,expectedEvidenceVersion:5,decision:'Approve',reason:'Synthetic documentary review'});
before(async()=>{assert.equal((await pool.query('SELECT current_database() AS name')).rows[0].name,'tlc_owner_claim_fixture');await pool.query(await readFile(new URL('./fixtures/ownerClaimsFixture.sql',import.meta.url),'utf8'));});
after(async()=>{await pool.end();});
async function seed(){
  await pool.query('TRUNCATE owner_claim_fixture.review_audit,owner_claim_fixture.intake_audit,owner_claim_fixture.claim_uploads,owner_claim_fixture.audit,owner_claim_fixture.reservations,owner_claim_fixture.evidence,owner_claim_fixture.claims,owner_claim_fixture.sessions,owner_claim_fixture.authorities,owner_claim_fixture.properties');
  const p={id:'P',canonical:true,portfolio:'Commercial',version:3,activeOwnerIds:[],approvedClaimIds:[],submittedById:'original-submitter'};
  await pool.query('INSERT INTO owner_claim_fixture.properties VALUES($1,$2)',[p.id,p]);
  for(const a of [actor,reviewer,...['A','B'].map(id=>({id,role:'Property Owner',status:'Active',tokenVerified:true,version:2,canDecide:false,canReview:false}))])await pool.query('INSERT INTO owner_claim_fixture.authorities VALUES($1,$2)',[a.id,a]);
  await pool.query('INSERT INTO owner_claim_fixture.sessions VALUES($1,$2,$3)',[session.sessionId,actor.id,{id:session.sessionId,accountId:actor.id,active:true}]);
  for(const [id,claimantId] of [['c1','A'],['c2','B']]){await pool.query('INSERT INTO owner_claim_fixture.claims VALUES($1,$2,$3,$4)',[id,'P',claimantId,{id,propertyId:'P',claimantId,status:'Pending Review',version:4}]);await pool.query('INSERT INTO owner_claim_fixture.evidence VALUES($1,$2)',[id,{id:'e-'+id,claimId:id,propertyId:'P',claimantId,version:5,reviewedPropertyVersion:3,reviewedClaimVersion:4,reviewedReviewerVersion:9,status:'Accepted',visibility:'Private',reviewerId:'reviewer'}]);}
}
async function state(){const p=(await pool.query('SELECT payload FROM owner_claim_fixture.properties WHERE id=$1',['P'])).rows[0].payload;const claims=(await pool.query('SELECT payload FROM owner_claim_fixture.claims ORDER BY id')).rows.map(x=>x.payload);const reservations=(await pool.query('SELECT * FROM owner_claim_fixture.reservations')).rows;const audit=(await pool.query('SELECT * FROM owner_claim_fixture.audit')).rows;return {p,claims,reservations,audit};}
test('actual concurrent connections: one canonical approval, one durable audit, no ownership grant',async()=>{await seed();const results=await Promise.all([executeOwnerClaimDecision(repo,session,request()),executeOwnerClaimDecision(repo,session,request('c2'))]);assert.equal(results.filter(x=>x.ok).length,1);const s=await state();assert.equal(s.reservations.length,1);assert.equal(s.audit.length,1);assert.equal(s.p.version,4);assert.equal(s.p.submittedById,'original-submitter');assert.deepEqual(s.p.activeOwnerIds,[]);assert.equal(s.claims.filter(x=>x.status==='Approved').length,1);assert.equal(await reconcileFixtureDecision(repoPool(),session,request(s.reservations[0].claim_id)),'committed');});
function repoPool(){return pool;}
test('database uniqueness and foreign binding reject duplicate and unrelated reservations',async()=>{await seed();await pool.query('INSERT INTO owner_claim_fixture.reservations VALUES($1,$2)',['P','c1']);await assert.rejects(pool.query('INSERT INTO owner_claim_fixture.reservations VALUES($1,$2)',['P','c2']),{code:'23505'});await assert.rejects(pool.query('INSERT INTO owner_claim_fixture.reservations VALUES($1,$2)',['Q','c2']),{code:'23503'});});
test('audit unique constraint failure rolls back reservation and CAS',async()=>{await seed();await pool.query('INSERT INTO owner_claim_fixture.audit VALUES($1,$2,$3,$4,$5,$6,$7)',['c1',5,'P','staff','Rejected',{},{}]);const before=await state();assert.deepEqual(await executeOwnerClaimDecision(repo,session,request()),{ok:false,code:'DECISION_UNCONFIRMED'});assert.deepEqual(await state(),before);});
test('revoked actor, stale evidence and reviewer authority denied with no writes',async()=>{for(const [table,id,key,value] of [['sessions','staff-session','active',false],['evidence','c1','version',6],['authorities','reviewer','canReview',false],['authorities','A','status','Suspended']]){await seed();const column=table==='evidence'?'claim_id':'id';await pool.query(`UPDATE owner_claim_fixture.${table} SET payload=jsonb_set(payload,$2::text[],$3::jsonb) WHERE ${column}=$1`,[id,[key],JSON.stringify(value)]);const before=await state();assert.equal((await executeOwnerClaimDecision(repo,session,request())).ok,false);assert.deepEqual(await state(),before);}});
test('committed acknowledgement loss reconciles exact decision without retry',async()=>{await seed();let commits=0;const wrapped={async connect(){const c=await pool.connect();return {async query(sql,params){const result=await c.query(sql,params);if(sql==='COMMIT'){commits++;throw Error('fixture acknowledgement lost');}return result;},release(destroy){c.release(destroy);}};}};assert.deepEqual(await executeOwnerClaimDecision(createFixtureClaimRepository(wrapped),session,request()),{ok:false,code:'DECISION_UNCONFIRMED'});assert.equal(commits,1);assert.equal(await reconcileFixtureDecision(pool,session,request()),'committed');assert.equal(await reconcileFixtureDecision(pool,{...session,principal:{...actor,id:'wrong-actor'}},request()),'unconfirmed');assert.equal(await reconcileFixtureDecision(pool,session,{...request(),reason:'other'}),'unconfirmed');assert.equal((await state()).audit.length,1);});

// Hold the writer's row lock, then observe the decision connection blocked on it.
// No timing-only assumption: pg_blocking_pids confirms the concurrent dependency.
async function mutationWins(sql,params,lockFragment){
  const writer=await pool.connect();let decision,open=false;
  let signal;const started=new Promise(resolve=>{signal=resolve;});
  try{
    await writer.query('BEGIN');open=true;
    await writer.query(sql,params);
    const writerPid=(await writer.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
    const observed={async connect(){const c=await pool.connect();const pid=(await c.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;return {query(sql,params){const result=c.query(sql,params);if(sql.includes(lockFragment)&&sql.includes('FOR UPDATE'))signal(pid);return result;},release(destroy){c.release(destroy);}};}};
    decision=executeOwnerClaimDecision(createFixtureClaimRepository(observed),session,request());
    let timer;
    const pid=await Promise.race([started,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('decision did not reach dependency lock')),5000);})]).finally(()=>clearTimeout(timer));
    let blocked=false;
    for(let i=0;i<100;i++){
      blocked=(await pool.query('SELECT $1::int = ANY(pg_blocking_pids($2::int)) AS blocked',[writerPid,pid])).rows[0].blocked;
      if(blocked)break;
      await new Promise(resolve=>setTimeout(resolve,20));
    }
    assert.ok(blocked,'decision must be blocked by independent writer');
    await writer.query('COMMIT');open=false;
    const outcome=await decision;
    assert.equal(outcome.ok,false);
    const s=await state();assert.equal(s.reservations.length,0);assert.equal(s.audit.length,0);assert.ok(s.claims.every(c=>c.status==='Pending Review'));assert.equal(s.p.submittedById,'original-submitter');assert.deepEqual(s.p.activeOwnerIds,[]);
  }finally{if(open)await writer.query('ROLLBACK');writer.release();if(decision)await decision;}
}
test('concurrent session revocation wins before approval lock; no decision or audit',async()=>{await seed();await mutationWins("UPDATE owner_claim_fixture.sessions SET payload=jsonb_set(payload,'{active}','false') WHERE id=$1",['staff-session'],'owner_claim_fixture.sessions');});
test('concurrent reviewer permission removal wins before approval lock',async()=>{await seed();await mutationWins("UPDATE owner_claim_fixture.authorities SET payload=jsonb_set(jsonb_set(payload,'{canReview}','false'),'{version}','10') WHERE id=$1",['reviewer'],'owner_claim_fixture.authorities');});
test('concurrent private evidence replacement invalidates the prior reviewed version',async()=>{await seed();await mutationWins("UPDATE owner_claim_fixture.evidence SET payload=jsonb_set(jsonb_set(payload,'{id}',to_jsonb($2::text)),'{version}','6') WHERE claim_id=$1",['c1','replacement-evidence'],'owner_claim_fixture.evidence');});
test('concurrent canonical association invalidation prevents approval',async()=>{await seed();await mutationWins("UPDATE owner_claim_fixture.properties SET payload=jsonb_set(jsonb_set(payload,'{canonical}','false'),'{version}','4') WHERE id=$1",['P'],'owner_claim_fixture.properties');});
test('durable audit visible on a separate database connection and append-only',async()=>{await seed();assert.equal((await executeOwnerClaimDecision(repo,session,request())).ok,true);const independent=new pg.Client({host:'127.0.0.1',port:5432,database:'tlc_owner_claim_fixture',user:'fixture',password:'fixture-only'});await independent.connect();try{const a=(await independent.query('SELECT * FROM owner_claim_fixture.audit WHERE claim_id=$1',['c1'])).rows;assert.equal(a.length,1);assert.equal(a[0].actor_id,'staff');assert.equal(a[0].status,'Approved');assert.equal(a[0].payload.evidenceId,'e-c1');assert.deepEqual(a[0].expected,{property:3,claim:4,claimant:2,evidence:5});await assert.rejects(independent.query('UPDATE owner_claim_fixture.audit SET status=$1 WHERE claim_id=$2',['Rejected','c1']),{code:'55000'});await assert.rejects(independent.query('DELETE FROM owner_claim_fixture.audit WHERE claim_id=$1',['c1']),{code:'55000'});}finally{await independent.end();}assert.equal(await reconcileFixtureDecision(pool,session,request()),'committed');});
test('reconciliation fails closed if canonical approval marker is inconsistent with audit',async()=>{await seed();assert.equal((await executeOwnerClaimDecision(repo,session,request())).ok,true);await pool.query("UPDATE owner_claim_fixture.properties SET payload=jsonb_set(payload,'{approvedClaimIds}','[]') WHERE id=$1",['P']);assert.equal(await reconcileFixtureDecision(pool,session,request()),'unconfirmed');assert.equal((await state()).audit.length,1);});

// Reconciliation is a current-access check, not a fresh approval or retry.
test('committed decision reconciliation denies revoked sessions, stale authority and forged identity',async()=>{
  await seed();assert.equal((await executeOwnerClaimDecision(repo,session,request())).ok,true);
  assert.equal(await reconcileFixtureDecision(pool,session,request()),'committed');
  for(const invalid of [{...session,sessionId:'other-session'},{...session,authorityVersion:8},{...session,principal:{...actor,tokenVerified:false}},{...session,principal:{...actor,id:'reviewer'}}])assert.equal(await reconcileFixtureDecision(pool,invalid,request()),'unconfirmed');
  await pool.query("UPDATE owner_claim_fixture.sessions SET payload=jsonb_set(payload,'{active}','false') WHERE id=$1",[session.sessionId]);
  assert.equal(await reconcileFixtureDecision(pool,session,request()),'unconfirmed');
  await pool.query("UPDATE owner_claim_fixture.sessions SET payload=jsonb_set(payload,'{active}','true') WHERE id=$1",[session.sessionId]);
  await pool.query("UPDATE owner_claim_fixture.authorities SET payload=jsonb_set(jsonb_set(payload,'{canDecide}','false'),'{version}','8') WHERE id=$1",[actor.id]);
  assert.equal(await reconcileFixtureDecision(pool,{...session,authorityVersion:8},request()),'unconfirmed');
  assert.equal((await state()).audit.length,1);
});
// Force a lock cycle: writer holds authority, decision holds property; then writer requests property.
// Either database victim is acceptable, but the winning transaction must be internally consistent.
test('reverse lock order is resolved by PostgreSQL without partial approval or duplicate audit',async()=>{
  await seed();const writer=await pool.connect();let open=false,decision;
  let signal;const reached=new Promise(resolve=>{signal=resolve;});
  try{
    await writer.query('BEGIN');open=true;
    await writer.query("SET LOCAL lock_timeout = '5s'");
    await writer.query("UPDATE owner_claim_fixture.authorities SET payload=jsonb_set(jsonb_set(payload,'{canDecide}','false'),'{version}','8') WHERE id=$1",[actor.id]);
    const writerPid=(await writer.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
    const observed={async connect(){const c=await pool.connect();const pid=(await c.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;return {query(sql,params){const result=c.query(sql,params);if(sql.includes('owner_claim_fixture.authorities')&&sql.includes('FOR UPDATE'))signal(pid);return result;},release(destroy){c.release(destroy);}};}};
    decision=executeOwnerClaimDecision(createFixtureClaimRepository(observed),session,request());
    let timer;const pid=await Promise.race([reached,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('decision did not reach authority lock')),5000);})]).finally(()=>clearTimeout(timer));
    let blocked=false;for(let i=0;i<100;i++){blocked=(await pool.query('SELECT $1::int = ANY(pg_blocking_pids($2::int)) AS blocked',[writerPid,pid])).rows[0].blocked;if(blocked)break;await new Promise(resolve=>setTimeout(resolve,20));}
    assert.ok(blocked,'decision must hold property lock and wait on authority');
    let writerCommitted=false;
    try{await writer.query('SELECT id FROM owner_claim_fixture.properties WHERE id=$1 FOR UPDATE',['P']);await writer.query('COMMIT');open=false;writerCommitted=true;}catch(e){assert.ok(['40P01','55P03'].includes(e.code),String(e));await writer.query('ROLLBACK');open=false;}
    const result=await decision;const s=await state();
    if(writerCommitted)assert.equal(result.ok,false);
    assert.equal(s.audit.length,result.ok?1:0);assert.equal(s.reservations.length,result.ok?1:0);assert.equal(s.claims.filter(c=>c.status==='Approved').length,result.ok?1:0);assert.equal(s.p.version,result.ok?4:3);assert.equal(s.p.submittedById,'original-submitter');assert.deepEqual(s.p.activeOwnerIds,[]);
    assert.equal(await reconcileFixtureDecision(pool,session,request()),result.ok?'committed':'unconfirmed');
  }finally{if(open)await writer.query('ROLLBACK');writer.release();if(decision)await decision;}
});

import { createFixtureIntakeRepository,readFixtureClaimStatuses,reconcileFixtureIntake } from './fixtures/ownerClaimsIntakePostgres.ts';
import { executeClaimIntake } from '../server/ownerClaimsIntake.ts';
const intakeSession=id=>({principal:{id,role:'Property Owner',status:'Active',tokenVerified:true},sessionId:'session-'+id,authorityVersion:2});
const intakeRequest={propertyId:'P',expectedPropertyVersion:3,uploadIds:['U']};
async function seedIntake(){
  await seed();await pool.query('TRUNCATE owner_claim_fixture.review_audit,owner_claim_fixture.intake_audit,owner_claim_fixture.claim_uploads,owner_claim_fixture.audit,owner_claim_fixture.reservations,owner_claim_fixture.evidence,owner_claim_fixture.claims');
  for(const id of ['A','B'])await pool.query('INSERT INTO owner_claim_fixture.sessions VALUES($1,$2,$3)',['session-'+id,id,{id:'session-'+id,accountId:id,active:true}]);
  await pool.query('INSERT INTO owner_claim_fixture.claim_uploads(id,account_id,property_id,payload) VALUES($1,$2,$3,$4)',['U','A','P',{id:'U',accountId:'A',propertyId:'P',version:1,visibility:'Private',inspection:'Clean',state:'Ready'}]);
}
async function intakeState(){return {property:(await pool.query("SELECT payload FROM owner_claim_fixture.properties WHERE id='P'")).rows[0].payload,claims:(await pool.query('SELECT * FROM owner_claim_fixture.claims')).rows,evidence:(await pool.query('SELECT * FROM owner_claim_fixture.evidence')).rows,uploads:(await pool.query('SELECT * FROM owner_claim_fixture.claim_uploads')).rows,audit:(await pool.query('SELECT * FROM owner_claim_fixture.intake_audit')).rows};}
test('intake concurrent clients create exactly one pending claim, private bundle, consumed upload and audit',async()=>{
  await seedIntake();const repo=createFixtureIntakeRepository(pool),s=intakeSession('A');
  const results=await Promise.all([executeClaimIntake(repo,s,intakeRequest),executeClaimIntake(repo,s,intakeRequest)]);
  assert.equal(results.filter(x=>x.ok).length,1);const d=await intakeState();assert.equal(d.claims.length,1);assert.equal(d.evidence.length,1);assert.equal(d.audit.length,1);assert.equal(d.uploads[0].consumed_claim_id,d.claims[0].id);assert.equal(d.uploads[0].payload.state,'Consumed');assert.equal(d.evidence[0].payload.visibility,'Private');assert.equal(d.evidence[0].payload.status,'Pending');assert.equal(d.property.submittedById,'original-submitter');assert.deepEqual(d.property.activeOwnerIds,[]);
  assert.deepEqual(await readFixtureClaimStatuses(pool,s),{ok:true,items:[{id:d.claims[0].id,propertyId:'P',status:'Pending Review',evidenceStatus:'Pending'}]});assert.deepEqual(await readFixtureClaimStatuses(pool,intakeSession('B')),{ok:true,items:[]});
});
test('intake audit failure rolls back claim, evidence and upload consumption',async()=>{
  await seedIntake();const before=await intakeState();const failing={async connect(){const c=await pool.connect();return {query(sql,params){if(sql.startsWith('INSERT INTO owner_claim_fixture.intake_audit'))return c.query('SELECT 1/0');return c.query(sql,params);},release(destroy){c.release(destroy);}};}};
  assert.deepEqual(await executeClaimIntake(createFixtureIntakeRepository(failing),intakeSession('A'),intakeRequest),{ok:false,code:'CLAIM_UNCONFIRMED'});assert.deepEqual(await intakeState(),before);
});
test('intake rejects foreign uploads and revoked session; status rechecks session liveness',async()=>{
  await seedIntake();const repo=createFixtureIntakeRepository(pool),before=await intakeState();assert.equal((await executeClaimIntake(repo,intakeSession('B'),intakeRequest)).ok,false);assert.deepEqual(await intakeState(),before);assert.equal((await executeClaimIntake(repo,intakeSession('A'),intakeRequest)).ok,true);
  await pool.query("UPDATE owner_claim_fixture.sessions SET payload=jsonb_set(payload,'{active}','false') WHERE id=$1",['session-A']);assert.deepEqual(await readFixtureClaimStatuses(pool,intakeSession('A')),{ok:false,code:'FORBIDDEN'});assert.equal((await executeClaimIntake(repo,intakeSession('A'),intakeRequest)).ok,false);
});
test('lost intake COMMIT acknowledgement reconciles exact durable receipt without retry',async()=>{
  await seedIntake();let commits=0;const wrapped={async connect(){const c=await pool.connect();return {async query(sql,params){const result=await c.query(sql,params);if(sql==='COMMIT'){commits++;throw Error('lost acknowledgement');}return result;},release(destroy){c.release(destroy);}};}};
  const s=intakeSession('A');assert.deepEqual(await executeClaimIntake(createFixtureIntakeRepository(wrapped),s,intakeRequest),{ok:false,code:'CLAIM_UNCONFIRMED'});assert.equal(commits,1);const d=await intakeState();assert.equal(d.claims.length,1);assert.equal(d.audit.length,1);assert.deepEqual(await reconcileFixtureIntake(pool,s,intakeRequest),{ok:true,claimId:d.claims[0].id,status:'Pending Review'});assert.deepEqual(await intakeState(),d);
  for(const r of [{...intakeRequest,expectedPropertyVersion:4},{...intakeRequest,uploadIds:['U','other']},{...intakeRequest,propertyId:'other'}])assert.equal((await reconcileFixtureIntake(pool,s,r)).ok,false);
});
test('intake receipt reconciliation rejects other claimant, stale authority and revoked session',async()=>{
  await seedIntake();const s=intakeSession('A');assert.equal((await executeClaimIntake(createFixtureIntakeRepository(pool),s,intakeRequest)).ok,true);for(const invalid of [intakeSession('B'),{...s,sessionId:'session-B'},{...s,authorityVersion:3},{...s,principal:{...s.principal,tokenVerified:false}}])assert.equal((await reconcileFixtureIntake(pool,invalid,intakeRequest)).ok,false);
  await pool.query("UPDATE owner_claim_fixture.sessions SET payload=jsonb_set(payload,'{active}','false') WHERE id=$1",['session-A']);assert.equal((await reconcileFixtureIntake(pool,s,intakeRequest)).ok,false);assert.equal((await intakeState()).audit.length,1);
});
test('intake receipt fails closed after evidence or consumed upload mutation',async()=>{
  for(const mutation of ["UPDATE owner_claim_fixture.evidence SET payload=jsonb_set(payload,'{version}','2')","UPDATE owner_claim_fixture.claim_uploads SET payload=jsonb_set(payload,'{version}','3')","UPDATE owner_claim_fixture.properties SET payload=jsonb_set(payload,'{canonical}','false')"]){await seedIntake();const s=intakeSession('A');assert.equal((await executeClaimIntake(createFixtureIntakeRepository(pool),s,intakeRequest)).ok,true);assert.equal((await reconcileFixtureIntake(pool,s,intakeRequest)).ok,true);await pool.query(mutation);assert.equal((await reconcileFixtureIntake(pool,s,intakeRequest)).ok,false);assert.equal((await intakeState()).audit.length,1);}
});
test('independent concurrent upload inspection mutation wins before intake lock, no partial records',async()=>{
  await seedIntake();const writer=await pool.connect();let open=false,intake;let signal;const reached=new Promise(resolve=>{signal=resolve;});
  try{await writer.query('BEGIN');open=true;await writer.query("UPDATE owner_claim_fixture.claim_uploads SET payload=jsonb_set(jsonb_set(payload,'{inspection}','\"Rejected\"'),'{version}','2') WHERE id=$1",['U']);const writerPid=(await writer.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
    const observed={async connect(){const c=await pool.connect();const pid=(await c.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;return {query(sql,params){const result=c.query(sql,params);if(sql.includes('owner_claim_fixture.claim_uploads')&&sql.includes('FOR UPDATE'))signal(pid);return result;},release(destroy){c.release(destroy);}};}};
    intake=executeClaimIntake(createFixtureIntakeRepository(observed),intakeSession('A'),intakeRequest);let timer;const pid=await Promise.race([reached,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('intake did not reach upload lock')),5000);})]).finally(()=>clearTimeout(timer));let blocked=false;for(let i=0;i<100;i++){blocked=(await pool.query('SELECT $1::int = ANY(pg_blocking_pids($2::int)) AS blocked',[writerPid,pid])).rows[0].blocked;if(blocked)break;await new Promise(resolve=>setTimeout(resolve,20));}assert.ok(blocked,'intake must wait on upload writer');await writer.query('COMMIT');open=false;assert.equal((await intake).ok,false);const d=await intakeState();assert.equal(d.claims.length,0);assert.equal(d.evidence.length,0);assert.equal(d.audit.length,0);assert.equal(d.uploads[0].consumed_claim_id,null);assert.equal(d.uploads[0].payload.inspection,'Rejected');assert.equal(d.property.submittedById,'original-submitter');assert.deepEqual(d.property.activeOwnerIds,[]);
  }finally{if(open)await writer.query('ROLLBACK');writer.release();if(intake)await intake;}
});

import {createFixtureReviewRepository} from './fixtures/ownerClaimsReviewPostgres.ts';
import {executeEvidenceReview} from '../server/ownerClaimsReview.ts';
const reviewSession={principal:reviewer,sessionId:'reviewer-session',authorityVersion:9};
async function seedReview(){await seedIntake();await pool.query('INSERT INTO owner_claim_fixture.sessions VALUES($1,$2,$3)',[reviewSession.sessionId,reviewer.id,{id:reviewSession.sessionId,accountId:reviewer.id,active:true}]);const intake=await executeClaimIntake(createFixtureIntakeRepository(pool),intakeSession('A'),intakeRequest);assert.equal(intake.ok,true);const d=await intakeState();return {propertyId:'P',claimId:intake.claimId,evidenceId:d.evidence[0].payload.id,expectedPropertyVersion:3,expectedClaimVersion:1,expectedClaimantVersion:2,expectedEvidenceVersion:1,outcome:'Accepted',reason:'Fixture review'};}
async function reviewState(){return {...await intakeState(),reviews:(await pool.query('SELECT * FROM owner_claim_fixture.review_audit')).rows};}
test('concurrent private evidence reviews produce one revision and immutable review audit, no ownership grant',async()=>{const r=await seedReview(),repo=createFixtureReviewRepository(pool);const out=await Promise.all([executeEvidenceReview(repo,reviewSession,r),executeEvidenceReview(repo,reviewSession,{...r,outcome:'Rejected'})]);assert.equal(out.filter(x=>x.ok).length,1);const d=await reviewState();assert.equal(d.reviews.length,1);assert.equal(d.evidence[0].payload.version,2);assert.equal(d.evidence[0].payload.status,out.find(x=>x.ok).evidenceStatus);assert.equal(d.claims[0].payload.status,'Pending Review');assert.deepEqual(d.property.activeOwnerIds,[]);assert.equal(d.property.submittedById,'original-submitter');await assert.rejects(pool.query('UPDATE owner_claim_fixture.review_audit SET payload=payload'),{code:'55000'});await assert.rejects(pool.query('DELETE FROM owner_claim_fixture.review_audit'),{code:'55000'});});
test('review audit insertion failure rolls back private evidence revision',async()=>{const r=await seedReview(),before=await reviewState();const failing={async connect(){const c=await pool.connect();return {query(sql,params){if(sql.startsWith('INSERT INTO owner_claim_fixture.review_audit'))return c.query('SELECT 1/0');return c.query(sql,params);},release(destroy){c.release(destroy);}};}};assert.deepEqual(await executeEvidenceReview(createFixtureReviewRepository(failing),reviewSession,r),{ok:false,code:'REVIEW_UNCONFIRMED'});assert.deepEqual(await reviewState(),before);});
test('review rejects stale evidence, revoked reviewer, changed upload and unauthorized role',async()=>{for(const mutation of ["UPDATE owner_claim_fixture.sessions SET payload=jsonb_set(payload,'{active}','false') WHERE id='reviewer-session'","UPDATE owner_claim_fixture.authorities SET payload=jsonb_set(payload,'{canReview}','false') WHERE id='reviewer'","UPDATE owner_claim_fixture.evidence SET payload=jsonb_set(payload,'{version}','2')","UPDATE owner_claim_fixture.claim_uploads SET payload=jsonb_set(payload,'{version}','3')"]){const r=await seedReview();await pool.query(mutation);const before=await reviewState();assert.equal((await executeEvidenceReview(createFixtureReviewRepository(pool),reviewSession,r)).ok,false);assert.deepEqual(await reviewState(),before);}const r=await seedReview();assert.equal((await executeEvidenceReview(createFixtureReviewRepository(pool),intakeSession('A'),r)).ok,false);});
test('accepted review feeds isolated approval policy without mutating provenance or ownership',async()=>{const r=await seedReview();assert.equal((await executeEvidenceReview(createFixtureReviewRepository(pool),reviewSession,r)).ok,true);const approval={claimId:r.claimId,propertyId:'P',expectedPropertyVersion:3,expectedClaimVersion:1,expectedClaimantVersion:2,expectedEvidenceVersion:2,decision:'Approve',reason:'Fixture approval'};assert.equal((await executeOwnerClaimDecision(repo,session,approval)).ok,true);const d=await reviewState();assert.equal(d.claims[0].payload.status,'Approved');assert.equal(d.reviews.length,1);assert.equal(d.property.submittedById,'original-submitter');assert.deepEqual(d.property.activeOwnerIds,[]);});
