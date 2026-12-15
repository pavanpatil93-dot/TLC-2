import {test} from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {randomBytes} from 'node:crypto';
import {recordProjectApproval,type ApprovalRepository,type ApprovalTransaction,type ApprovalCommand} from '../server/projectApprovalRepository.js';

// Disposable CI database only; no application connection settings accepted.
const enabled=process.env.TLC_SEGMENT11_SYNTHETIC_PG==='1';
async function fixture(){
  if(!enabled)throw Error('fixture_only');
  const pool=new pg.Pool({host:'127.0.0.1',port:55431,user:'tlc_fixture',password:'tlc_fixture',database:'tlc_fixture',connectionTimeoutMillis:5000});
  const schema='s11_'+randomBytes(8).toString('hex');
  await pool.query('CREATE SCHEMA '+schema);
  await pool.query(`CREATE TABLE ${schema}.state(id text PRIMARY KEY,version integer NOT NULL,source text NOT NULL,stage text NOT NULL,current jsonb);
  CREATE TABLE ${schema}.audit(event text PRIMARY KEY,project text NOT NULL,payload jsonb NOT NULL);
  INSERT INTO ${schema}.state VALUES ('p-a',0,'s1','t1',NULL),('p-b',0,'s1','t1',NULL)`);
  let failAudit=false;
  const repo:ApprovalRepository={async transaction<T>(fn:(tx:ApprovalTransaction)=>Promise<T>):Promise<T>{
    const c=await pool.connect();
    try{
      await c.query('BEGIN');
      await c.query("SET LOCAL lock_timeout='5s'");
      const tx:ApprovalTransaction={
        lockProject:async id=>{const r=(await c.query(`SELECT * FROM ${schema}.state WHERE id=$1 FOR UPDATE`,[id])).rows[0];return r?{projectId:r.id,version:r.version,sourceRowVersion:r.source,stagingRowVersion:r.stage,current:r.current}:null;},
        verifyActor:async id=>id==='admin'?{accountId:id,authorized:true}:null,
        verifyEvidence:async cmd=>cmd.evidenceRef==='evidence-'+cmd.projectId,
        eventExists:async id=>!!(await c.query(`SELECT event FROM ${schema}.audit WHERE event=$1`,[id])).rowCount,
        compareAndSet:async(old,next)=>(await c.query(`UPDATE ${schema}.state SET version=$1,current=$2 WHERE id=$3 AND version=$4 AND source=$5 AND stage=$6`,[next.version,JSON.stringify(next.current),old.projectId,old.version,old.sourceRowVersion,old.stagingRowVersion])).rowCount??0,
        appendAudit:async e=>{if(failAudit)throw Error('audit_failure');await c.query(`INSERT INTO ${schema}.audit VALUES($1,$2,$3)`,[e.eventId,e.projectId,JSON.stringify(e)]);}
      };
      const result=await fn(tx);await c.query('COMMIT');return result;
    }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
  }};
  return {repo,state:async(id:string)=>(await pool.query(`SELECT * FROM ${schema}.state WHERE id=$1`,[id])).rows[0],
  audit:async()=>(await pool.query(`SELECT payload FROM ${schema}.audit ORDER BY (payload->>'version')::int`)).rows.map(r=>r.payload),
  failAudit:()=>{failAudit=true;},drift:async()=>pool.query(`UPDATE ${schema}.state SET source='s2' WHERE id='p-a'`),
  close:()=>pool.end()};
}
const cmd=(id='p-a',v=0,event='evt1',outcome:'Approved'|'Rejected'='Approved'):ApprovalCommand=>({projectId:id,expectedVersion:v,sourceRowVersion:'s1',stagingRowVersion:'t1',outcome,evidenceRef:'evidence-'+id,eventId:event});
const run=(f:Awaited<ReturnType<typeof fixture>>,c=cmd(),actor='admin')=>recordProjectApproval(f.repo,c,actor,new Date('2026-12-15T10:00:00Z'));
function scenario(name:string,fn:(f:Awaited<ReturnType<typeof fixture>>)=>Promise<void>){test(name,{skip:!enabled},async()=>{const f=await fixture();try{await fn(f);}finally{await f.close();}});}
scenario('independent connections: one same-version writer succeeds',async f=>{const rs=await Promise.allSettled([run(f),run(f,cmd('p-a',0,'evt2'))]);assert.equal(rs.filter(r=>r.status==='fulfilled').length,1);assert.equal((await f.state('p-a')).version,1);assert.equal((await f.audit()).length,1);});
scenario('global event uniqueness across projects rolls back loser',async f=>{const rs=await Promise.allSettled([run(f),run(f,cmd('p-b'))]);assert.equal(rs.filter(r=>r.status==='fulfilled').length,1);assert.equal((await f.state('p-a')).version+(await f.state('p-b')).version,1);assert.equal((await f.audit()).length,1);});
scenario('revocation persists and stale reapproval fails',async f=>{await run(f);await run(f,cmd('p-a',1,'evt2','Rejected'));await assert.rejects(run(f,cmd('p-a',1,'evt3')),/stale_version/);assert.equal((await f.state('p-a')).current.outcome,'Rejected');assert.deepEqual((await f.audit()).map(a=>a.decision.outcome),['Approved','Rejected']);});
scenario('audit failure rolls back state atomically',async f=>{f.failAudit();await assert.rejects(run(f),/audit_failure/);assert.equal((await f.state('p-a')).version,0);assert.equal((await f.state('p-a')).current,null);assert.equal((await f.audit()).length,0);});
scenario('source drift rejects stale evidence',async f=>{await f.drift();await assert.rejects(run(f),/stale_version/);assert.equal((await f.audit()).length,0);});
scenario('untrusted actor and wrong evidence cannot persist',async f=>{await assert.rejects(run(f,cmd(),'guest'),/unauthorized/);await assert.rejects(run(f,{...cmd(),evidenceRef:'evidence-p-b'}),/invalid_evidence/);assert.equal((await f.state('p-a')).version,0);assert.equal((await f.audit()).length,0);});
