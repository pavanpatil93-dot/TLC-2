import test from 'node:test';
import assert from 'node:assert/strict';
import {planShortsMutation,createPolicyBackedShortsCommitter} from '../server/tlcShortsModerationPolicy.mjs';

function registerPolicyTests(test,assert,plan,createService){
  const url='https://youtube.com/shorts/AbCdEf123_-',key='youtube:AbCdEf123_-';
  const links=[{type:'property',id:'p1'}];
  const copy=x=>JSON.parse(JSON.stringify(x));
  function fixture(){
    const evidence=new Map();let state={records:{},audit:[]};
    const set=(kind,key,p)=>{const k=JSON.stringify([kind,key]);evidence.set(k,{...evidence.get(k),...p})};
    for(const [id,role,division] of [['owner','Property Owner','External Portal'],['broker','Broker','External Portal'],['dev','Developer','Commercial'],['admin','Admin','Commercial'],['super','Super Administrator','All Businesses'],['readonly','Read-Only','Commercial'],['resi','Admin','Residential']])set('principal',id,{id,role,division,status:'Active',tokenVerified:true,version:1});
    for(const actorId of ['owner','broker','dev','admin'])for(const [type,id] of [['property','p1'],['project','cp1'],['broker','b1'],['developer','d1']])set('entity',JSON.stringify([type,id,actorId]),{type,id,actorId,portfolio:'Commercial',canonical:true,canAssociate:true,publicEligible:true,version:1});
    set('rights',key,{identityKey:key,evidenceId:'r1',basis:'Owner Authorized',permissionVerified:true,sourceAvailable:true,shortFormatVerified:true,version:1});
    const read=async(kind,key)=>copy(evidence.get(JSON.stringify([kind,key]))??null);
    const adapter={async transaction(fn){const staged=copy(state);const result=await fn({
      readVideo:async id=>copy(Object.hasOwn(staged.records,id)?staged.records[id]:null),readEvidence:read,
      insertUnique:async r=>{if(Object.hasOwn(staged.records,r.id)||Object.values(staged.records).some(x=>x.identityKey===r.identityKey))return false;staged.records[r.id]=copy(r);return true},
      compareAndSet:async(id,v,r)=>{if(staged.records[id]?.version!==v)return false;staged.records[id]=copy(r);return true},
      appendAudit:async e=>{staged.audit.push(copy(e));return true},
      assertEvidenceVersions:async refs=>refs.every(r=>evidence.get(JSON.stringify([r.kind,r.key]))?.version===r.version)
    });state=staged;return result}};
    return {service:createService(adapter),set,read,snapshot:()=>copy(state)};
  }
  const submit=(f,actor='owner',extra={})=>f.service.commit(actor,{id:'s1',action:'submit',expectedVersion:null,url,associations:links,...extra});
  const act=(f,action,v,actor='admin',extra={})=>f.service.commit(actor,{id:'s1',action,expectedVersion:v,...extra});
  test('policy creates canonical pending record through durable service',async()=>{const f=fixture(),r=await submit(f);assert.equal(r.identityKey,key);assert.equal(r.submitterId,'owner');assert.equal(r.publicationStatus,'Unpublished');assert.equal(r.associations[0].evidenceVersion,1);assert.equal(f.snapshot().audit.length,1)});
  test('owner broker and developer are supported with scoped evidence',async()=>{for(const actor of ['owner','broker','dev']){const f=fixture();assert.equal((await submit(f,actor,{associations:[{type:'project',id:'cp1'},{type:'broker',id:'b1'},{type:'developer',id:'d1'}]})).associations.length,3)}});
  test('forbidden principal role, division, suspended or unverified fails closed',async()=>{const f=fixture();for(const actor of ['readonly','resi'])await assert.rejects(submit(f,actor),/forbidden/);f.set('principal','owner',{status:'Suspended',version:2});await assert.rejects(submit(f),/forbidden/);f.set('principal','owner',{status:'Active',tokenVerified:false,version:3});await assert.rejects(submit(f),/forbidden/);assert.equal(f.snapshot().audit.length,0)});
  test('request approval identity and private payload fields cannot be injected',async()=>{const f=fixture();for(const k of ['reviewerId','submitterId','rightsEvidence','publicationStatus','identityKey','ownerPhone'])await assert.rejects(submit(f,'owner',{[k]:'x'}),/invalid-payload/);await assert.rejects(submit(f,'owner',{associations:[{type:'property',id:'p1',evidenceVersion:1}]}),/invalid-payload/)});
  test('opaque links and invalid provider cannot be submitted',async()=>{const f=fixture();for(const u of ['https://fb.watch/opaque','https://evil.test/reel/123'])await assert.rejects(submit(f,'owner',{url:u}),/identity-unresolved-or-invalid/)});
  test('association authorization rejects absent or residential evidence and duplicate links',async()=>{const f=fixture();await assert.rejects(submit(f,'owner',{associations:[...links,...links]}),/duplicate-association/);await assert.rejects(submit(f,'owner',{associations:[{type:'project',id:'unknown'}]}),/missing-evidence/);f.set('entity',JSON.stringify(['property','p1','owner']),{portfolio:'Residential',version:2});await assert.rejects(submit(f),/association-forbidden/)});
  test('alias duplicate fails without second audit row',async()=>{const f=fixture();await submit(f);await assert.rejects(submit(f,'owner',{id:'s2',url:'https://youtu.be/AbCdEf123_-?si=x'}),/duplicate-video/);assert.equal(f.snapshot().audit.length,1)});
  test('independent admin review, publish and withdraw through bound policy',async()=>{const f=fixture();await submit(f);await assert.rejects(act(f,'publish',1),/invalid-transition/);await assert.rejects(act(f,'approve',1,'owner'),/forbidden/);const a=await act(f,'approve',1);assert.equal(a.reviewStatus,'Approved');assert.equal(a.publicationStatus,'Unpublished');const p=await act(f,'publish',2);assert.equal(p.publicationStatus,'Published');assert.equal((await act(f,'withdraw',3)).publicationStatus,'Withdrawn');assert.deepEqual(f.snapshot().audit.map(x=>x.action),['submit','approve','publish','withdraw'])});
  test('admin submitter cannot self-review but independent super admin can',async()=>{const f=fixture();await submit(f,'admin');await assert.rejects(act(f,'approve',1),/self-review-forbidden/);assert.equal((await act(f,'approve',1,'super')).reviewerId,'super')});
  test('cross-account correction denied and rejected owner can refresh evidence',async()=>{const f=fixture();await submit(f);await act(f,'reject',1);await assert.rejects(act(f,'replace-associations',2,'broker',{associations:links}),/not-found/);f.set('entity',JSON.stringify(['property','p1','owner']),{version:2});const r=await act(f,'replace-associations',2,'owner',{associations:links});assert.equal(r.associations[0].evidenceVersion,2);assert.equal(r.reviewerId,null);assert.equal((await act(f,'approve',3)).reviewStatus,'Approved')});
  test('permission revocation or stale rights prevents publication and audit',async()=>{const f=fixture();await submit(f);await act(f,'approve',1);const before=f.snapshot();f.set('rights',key,{version:2});await assert.rejects(act(f,'publish',2),/stale-rights/);f.set('rights',key,{permissionVerified:false,version:3});await assert.rejects(act(f,'publish',2),/rights-unverified/);assert.deepEqual(f.snapshot(),before)});
  test('submitter role revocation prevents approval even if association remains',async()=>{const f=fixture();await submit(f);f.set('principal','owner',{role:'Registered Client',version:2});await assert.rejects(act(f,'approve',1),/forbidden/);assert.equal(f.snapshot().audit.length,1)});
  test('withdrawal works after rights and scope revoked',async()=>{const f=fixture();await submit(f);await act(f,'approve',1);await act(f,'publish',2);f.set('rights',key,{permissionVerified:false,version:2});f.set('entity',JSON.stringify(['property','p1','owner']),{canAssociate:false,version:2});assert.equal((await act(f,'withdraw',3)).publicationStatus,'Withdrawn')});
}
registerPolicyTests(test,assert,planShortsMutation,createPolicyBackedShortsCommitter);
