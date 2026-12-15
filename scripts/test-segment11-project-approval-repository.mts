import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { recordProjectApproval, type ApprovalRepository, type ApprovalTransaction, type ApprovalState, type ApprovalCommand } from '../server/projectApprovalRepository.js';

// Synthetic on-disk SQLite adapter only. No real connection or migration.
// Serial queue models transaction ownership within this adapter, not distributed locking.
function fixture() {
  const dir=mkdtempSync(join(tmpdir(),'tlc-approval-'));
  const path=join(dir,'fixture.sqlite');
  let db=new DatabaseSync(path);
  db.exec("CREATE TABLE state (id TEXT PRIMARY KEY, version INTEGER NOT NULL, source TEXT NOT NULL, stage TEXT NOT NULL, current TEXT); CREATE TABLE audit (event TEXT PRIMARY KEY, project TEXT NOT NULL, payload TEXT NOT NULL); INSERT INTO state VALUES ('p-a',0,'s1','t1',NULL),('p-b',0,'s1','t1',NULL)");
  let tail=Promise.resolve(); let failAudit=false; let failCas=false;
  const state=(id:string):ApprovalState|null=>{
    const r=db.prepare('SELECT * FROM state WHERE id=?').get(id);
    return r?{projectId:String(r.id),version:Number(r.version),sourceRowVersion:String(r.source),stagingRowVersion:String(r.stage),current:r.current?JSON.parse(String(r.current)):null}:null;
  };
  const repo:ApprovalRepository={transaction<T>(fn:(tx:ApprovalTransaction)=>Promise<T>):Promise<T>{
    const result=tail.then(async()=>{
      db.exec('BEGIN IMMEDIATE');
      try {
        const tx:ApprovalTransaction={
          lockProject:async id=>state(id),
          verifyActor:async id=>id==='admin'?{accountId:id,authorized:true}:null,
          verifyEvidence:async c=>c.evidenceRef==='evidence-'+c.projectId,
          eventExists:async e=>!!db.prepare('SELECT event FROM audit WHERE event=?').get(e),
          compareAndSet:async (old,next)=>failCas?0:Number(db.prepare('UPDATE state SET version=?,current=? WHERE id=? AND version=? AND source=? AND stage=?').run(next.version,JSON.stringify(next.current),old.projectId,old.version,old.sourceRowVersion,old.stagingRowVersion).changes),
          appendAudit:async e=>{if(failAudit)throw Error('audit_failure');db.prepare('INSERT INTO audit VALUES (?,?,?)').run(e.eventId,e.projectId,JSON.stringify(e));}
        };
        const v=await fn(tx);db.exec('COMMIT');return v;
      } catch(e){db.exec('ROLLBACK');throw e;}
    });tail=result.then(()=>{},()=>{});return result;
  }};
  return {repo,state,audit:()=>db.prepare('SELECT payload FROM audit ORDER BY rowid').all().map(r=>JSON.parse(String(r.payload))),
    reopen:()=>{db.close();db=new DatabaseSync(path);},failAudit:()=>{failAudit=true;},failCas:()=>{failCas=true;},
    drift:()=>db.prepare("UPDATE state SET source='s2' WHERE id='p-a'").run(),
    close:()=>{db.close();rmSync(dir,{recursive:true,force:true});}};
}
const now=new Date('2026-12-15T10:00:00Z');
const command=(id='p-a',v=0,event='evt1',outcome:'Approved'|'Rejected'='Approved'):ApprovalCommand=>({projectId:id,expectedVersion:v,sourceRowVersion:'s1',stagingRowVersion:'t1',outcome,evidenceRef:'evidence-'+id,eventId:event});
function run(f:ReturnType<typeof fixture>,c=command(),actor='admin'){return recordProjectApproval(f.repo,c,actor,now);}
test('approval and immutable audit survive closing and reopening database',async()=>{const f=fixture();try{assert.deepEqual(await run(f),{projectId:'p-a',version:1,outcome:'Approved'});f.reopen();assert.equal(f.state('p-a')?.current?.outcome,'Approved');assert.equal(f.audit()[0].priorVersion,0);assert.equal(f.audit()[0].decision.actorAccountId,'admin');}finally{f.close();}});
test('revocation persists, retains history and advances version',async()=>{const f=fixture();try{await run(f);await run(f,command('p-a',1,'evt2','Rejected'));f.reopen();assert.equal(f.state('p-a')?.current?.outcome,'Rejected');assert.equal(f.state('p-a')?.version,2);assert.deepEqual(f.audit().map(a=>a.decision.outcome),['Approved','Rejected']);assert.equal(f.audit()[1].previousOutcome,'Approved');}finally{f.close();}});
test('stale approval cannot overwrite revocation',async()=>{const f=fixture();try{await run(f);await run(f,command('p-a',1,'evt2','Rejected'));await assert.rejects(run(f,command('p-a',1,'evt3')),/stale_version/);assert.equal(f.audit().length,2);}finally{f.close();}});
test('simultaneous same-version submissions yield one commit',async()=>{const f=fixture();try{const r=await Promise.allSettled([run(f),run(f,command('p-a',0,'evt2'))]);assert.equal(r.filter(x=>x.status==='fulfilled').length,1);assert.equal(f.audit().length,1);assert.equal(f.state('p-a')?.version,1);}finally{f.close();}});
test('global event replay cannot authorize another project',async()=>{const f=fixture();try{await run(f);await assert.rejects(run(f,command('p-b')),/duplicate_event/);assert.equal(f.state('p-b')?.version,0);}finally{f.close();}});
test('unauthorized account and mismatched evidence cannot change state',async()=>{const f=fixture();try{await assert.rejects(run(f,command(),'guest'),/unauthorized/);await assert.rejects(run(f,{...command(),evidenceRef:'evidence-p-b'}),/invalid_evidence/);assert.equal(f.audit().length,0);assert.equal(f.state('p-a')?.version,0);}finally{f.close();}});
test('source drift and unknown project fail closed',async()=>{const f=fixture();try{f.drift();await assert.rejects(run(f),/stale_version/);await assert.rejects(run(f,command('p-c')),/unknown_project/);assert.equal(f.audit().length,0);}finally{f.close();}});
test('audit persistence failure rolls back decision across restart',async()=>{const f=fixture();try{f.failAudit();await assert.rejects(run(f),/audit_failure/);f.reopen();assert.equal(f.state('p-a')?.version,0);assert.equal(f.state('p-a')?.current,null);assert.equal(f.audit().length,0);}finally{f.close();}});
test('CAS failure never appends audit',async()=>{const f=fixture();try{f.failCas();await assert.rejects(run(f),/cas_failed/);assert.equal(f.audit().length,0);}finally{f.close();}});
test('invalid versions, decision and blank evidence rejected before transaction',async()=>{const f=fixture();try{for(const c of [{...command(),expectedVersion:-1},{...command(),evidenceRef:''},{...command(),outcome:'Pending'}])await assert.rejects(run(f,c as ApprovalCommand),/invalid_command/);assert.equal(f.audit().length,0);}finally{f.close();}});
