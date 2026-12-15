import test from 'node:test';
import assert from 'node:assert/strict';
import { createDurableShortsCommitter } from '../server/tlcShortsDurableContract.mjs';

function registerCases(test,assert,createDurableShortsCommitter) {
  const url='https://www.youtube.com/watch?v=AbCdEf123_-',key='youtube:AbCdEf123_-';
  const entityKey=JSON.stringify(['property','p1','owner']);
  const copy=x=>JSON.parse(JSON.stringify(x));
  function fixture(){
    // Synthetic shared serializable store. Independent clients share the queue,
    // staged copy, unique index and audit; no DB or network access.
    let state={videos:{},unique:{},audit:[]},tail=Promise.resolve(),failAudit=false,failCommit=false,mutateEvidence=false;
    const evidence=new Map([
      [JSON.stringify(['principal','owner']),{id:'owner',role:'Property Owner',division:'External Portal',status:'Active',tokenVerified:true,version:1}],
      [JSON.stringify(['principal','admin']),{id:'admin',role:'Admin',division:'Commercial',status:'Active',tokenVerified:true,version:1}],
      [JSON.stringify(['entity',entityKey]),{type:'property',id:'p1',actorId:'owner',portfolio:'Commercial',canonical:true,canAssociate:true,publicEligible:true,version:1}],
      [JSON.stringify(['rights',key]),{identityKey:key,evidenceId:'r1',basis:'Owner Authorized',permissionVerified:true,sourceAvailable:true,shortFormatVerified:true,version:1}]
    ]);
    const change=(kind,id,patch)=>{const k=JSON.stringify([kind,id]);evidence.set(k,{...evidence.get(k),...patch})};
    const adapter={transaction(fn){
      const job=tail.then(async()=>{
        const draft=copy(state),readSet=[];
        const tx={
          async readVideo(id){return Object.hasOwn(draft.videos,id)?copy(draft.videos[id]):null},
          async readEvidence(kind,k){return copy(evidence.get(JSON.stringify([kind,k]))??null)},
          async insertUnique(r){if(Object.hasOwn(draft.videos,r.id)||Object.hasOwn(draft.unique,r.identityKey))return false;draft.videos[r.id]=copy(r);draft.unique[r.identityKey]=r.id;return true},
          async compareAndSet(id,version,r){if(!Object.hasOwn(draft.videos,id)||draft.videos[id].version!==version)return false;draft.videos[id]=copy(r);return true},
          async appendAudit(e){if(failAudit)return false;if(draft.audit.some(a=>a.videoId===e.videoId&&a.version===e.version))return false;draft.audit.push(copy(e));return true},
          async assertEvidenceVersions(refs){readSet.push(...refs);if(mutateEvidence)change('entity',entityKey,{version:2});return refs.every(r=>evidence.get(JSON.stringify([r.kind,r.key]))?.version===r.version)}
        };
        const result=await fn(tx);
        if(failCommit)throw Error('commit-failed');
        // Emulate commit-time serialization failure, including evidence change.
        if(!readSet.every(r=>evidence.get(JSON.stringify([r.kind,r.key]))?.version===r.version))throw Error('serialization-conflict');
        state=draft;return result;
      });
      tail=job.catch(()=>{});return job;
    }};
    // Test planner is deliberately synthetic; production must reuse the P1 policy.
    const planner=async({actorId,command,previous})=>{
      if(command.action==='submit')return {id:command.id,version:1,provider:'youtube',contentId:'AbCdEf123_-',identityKey:key,canonicalUrl:url,submitterId:actorId,associations:[{type:'property',id:'p1',evidenceVersion:1}],reviewStatus:'Pending Review',publicationStatus:'Unpublished',rightsEvidence:null,reviewerId:null};
      const r={...previous,version:previous.version+1};
      if(command.action==='approve'){r.reviewStatus='Approved';r.reviewerId=actorId;r.rightsEvidence={evidenceId:'r1',version:1,basis:'Owner Authorized'}}
      if(command.action==='publish')r.publicationStatus='Published';
      if(command.action==='withdraw')r.publicationStatus='Withdrawn';
      if(command.action==='reject'){r.reviewStatus='Rejected';r.reviewerId=actorId;r.rightsEvidence=null}
      return r;
    };
    return {adapter,planner,a:createDurableShortsCommitter(adapter,planner),b:createDurableShortsCommitter(adapter,planner),snapshot:()=>copy(state),change,setAuditFail:x=>failAudit=x,setCommitFail:x=>failCommit=x,setMutateEvidence:x=>mutateEvidence=x};
  }
  const sub=(f,id='s1')=>f.a.commit('owner',{id,action:'submit',expectedVersion:null});
  const act=(f,action,v,client=f.a,actor='admin')=>client.commit(actor,{id:'s1',action,expectedVersion:v});
  const approved=async f=>{await sub(f);await act(f,'approve',1)};
  test('two independent clients concurrently submit same canonical identity: one wins',async()=>{const f=fixture();const rs=await Promise.allSettled([sub(f),f.b.commit('owner',{id:'s2',action:'submit',expectedVersion:null})]);assert.equal(rs.filter(x=>x.status==='fulfilled').length,1);assert.match(rs.find(x=>x.status==='rejected').reason.message,/duplicate-video/);assert.equal(Object.keys(f.snapshot().videos).length,1);assert.equal(f.snapshot().audit.length,1)});
  test('same row concurrent moderation uses version CAS',async()=>{const f=fixture();await sub(f);const rs=await Promise.allSettled([act(f,'approve',1),act(f,'reject',1,f.b)]);assert.equal(rs.filter(x=>x.status==='fulfilled').length,1);assert.match(rs.find(x=>x.status==='rejected').reason.message,/stale-version/);assert.equal(f.snapshot().videos.s1.version,2);assert.equal(f.snapshot().audit.length,2)});
  test('audit failure rolls back identity reservation, video, and audit',async()=>{const f=fixture();f.setAuditFail(true);await assert.rejects(sub(f),/audit-write-failed/);assert.deepEqual(f.snapshot(),{videos:{},unique:{},audit:[]});f.setAuditFail(false);await sub(f);assert.equal(f.snapshot().audit.length,1)});
  test('commit failure does not report success or persist staged rows',async()=>{const f=fixture();f.setCommitFail(true);await assert.rejects(sub(f),/commit-failed/);assert.deepEqual(f.snapshot(),{videos:{},unique:{},audit:[]});f.setCommitFail(false);await sub(f)});
  test('stale association evidence at publish rolls back',async()=>{const f=fixture();await approved(f);const before=f.snapshot();f.change('entity',entityKey,{version:2});await assert.rejects(act(f,'publish',2),/stale-association/);assert.deepEqual(f.snapshot(),before)});
  test('stale rights evidence at publish rolls back',async()=>{const f=fixture();await approved(f);const before=f.snapshot();f.change('rights',key,{version:2});await assert.rejects(act(f,'publish',2),/stale-rights/);assert.deepEqual(f.snapshot(),before)});
  test('evidence changes after staging before commit rollback all writes',async()=>{const f=fixture();await approved(f);const before=f.snapshot();f.setMutateEvidence(true);await assert.rejects(act(f,'publish',2),/stale-evidence/);assert.deepEqual(f.snapshot(),before)});
  test('revoked permission and suspended submitter cannot publish',async()=>{const f=fixture();await approved(f);f.change('rights',key,{permissionVerified:false,version:2});await assert.rejects(act(f,'publish',2),/stale-rights/);f.change('principal','owner',{status:'Suspended',version:2});await assert.rejects(act(f,'publish',2),/forbidden/);assert.equal(f.snapshot().videos.s1.version,2)});
  test('audit persists across independent adapter clients and withdrawal preserves reservation',async()=>{const f=fixture();await approved(f);await act(f,'publish',2,f.b);await act(f,'withdraw',3);assert.deepEqual(f.snapshot().audit.map(x=>[x.version,x.action]),[[1,'submit'],[2,'approve'],[3,'publish'],[4,'withdraw']]);await assert.rejects(f.b.commit('owner',{id:'s2',action:'submit',expectedVersion:null}),/duplicate-video/)});
  test('malicious planner cannot alter canonical identity or skip review',async()=>{const f=fixture();const bad=createDurableShortsCommitter(f.adapter,async x=>({...await f.planner(x),canonicalUrl:'https://evil.test'}));await assert.rejects(bad.commit('owner',{id:'s1',action:'submit',expectedVersion:null}),/invalid-identity/);const skip=createDurableShortsCommitter(f.adapter,async x=>({...await f.planner(x),publicationStatus:'Published'}));await assert.rejects(skip.commit('owner',{id:'s1',action:'submit',expectedVersion:null}),/invalid-plan/);assert.equal(f.snapshot().audit.length,0)});
  test('nonadmin cannot moderate even with planner approval',async()=>{const f=fixture();await sub(f);await assert.rejects(act(f,'approve',1,f.a,'owner'),/forbidden/);assert.equal(f.snapshot().videos.s1.version,1)});
  test('withdraw works even if source rights and association revoked',async()=>{const f=fixture();await approved(f);await act(f,'publish',2);f.change('entity',entityKey,{canAssociate:false,version:2});f.change('rights',key,{permissionVerified:false,version:2});assert.equal((await act(f,'withdraw',3)).publicationStatus,'Withdrawn')});
  test('audit failure during CAS update leaves previous version and audit intact',async()=>{const f=fixture();await sub(f);const before=f.snapshot();f.setAuditFail(true);await assert.rejects(act(f,'approve',1),/audit-write-failed/);assert.deepEqual(f.snapshot(),before)});
  test('returned record cannot mutate stored state',async()=>{const f=fixture();const r=await sub(f);r.associations[0].id='changed';assert.equal(f.snapshot().videos.s1.associations[0].id,'p1')});
  test('canonical identity reservation survives simulated service reconstruction',async()=>{const f=fixture();await sub(f);const restarted=createDurableShortsCommitter(f.adapter,f.planner);await assert.rejects(restarted.commit('owner',{id:'s2',action:'submit',expectedVersion:null}),/duplicate-video/);assert.equal(f.snapshot().audit.length,1)});
}

registerCases(test, assert, createDurableShortsCommitter);
