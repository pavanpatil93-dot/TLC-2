import assert from 'node:assert/strict';
import {test} from 'node:test';
import {intakeClaimEvidence,decideClaimEvidence,createClaimProvenanceRepository,readDeveloperClaimQueue} from '../server/developerClaims.ts';
const admin={id:'admin1',role:'Admin' as any,status:'Active' as const,tokenVerified:true as const};
const metadata={accountId:'acct6',projectId:'p1',kind:'organization',evidenceRef:'prov-o',sourceNamespace:'vault',sourceRef:'obj-o',contentSha256:'a'.repeat(64),decisionRef:'int-o'};
const repo={intake:async()=> 'received',decide:async()=> 'verified'};
test('intake uses trusted actor and bound metadata and does not return private metadata',async()=>{
 const result=await intakeClaimEvidence({...repo,intake:async(...args:any[])=>{assert.deepEqual(args,['admin1','acct6','p1','organization','prov-o','vault','obj-o','a'.repeat(64),'int-o']);return 'received'}},admin,metadata);
 assert.equal(result.status,201);assert.deepEqual(result.body,{state:'received',ownershipApproved:false});
});
test('intake requires verified active administrator session',async()=>{
 const never={intake:async()=>{assert.fail()},decide:async()=>{assert.fail()}};
 for(const s of [null,{...admin,role:'Developer'},{...admin,status:'Suspended'},{...admin,tokenVerified:false}] as any[])
 assert.ok([401,404].includes((await intakeClaimEvidence(never,s,metadata)).status));
});
test('invalid metadata rejected before repository access',async()=>{
 for(const m of [{...metadata,contentSha256:'bad'},{...metadata,kind:'other'},{...metadata,sourceRef:'https://example.com/private'},{...metadata,accountId:'bad account'}])
 assert.equal((await intakeClaimEvidence({ ...repo,intake:async()=>{assert.fail()}},admin,m)).status,400);
});
test('decision uses server-issued decision reference and explicit CAS',async()=>{
 const r=await decideClaimEvidence({...repo,decide:async(...args:any[])=>{assert.deepEqual(args,['admin1','prov-o','verified','1','server-id']);return 'verified'}},admin,{evidenceRef:'prov-o',action:'verified',expectedRevision:'1'},'server-id');
 assert.deepEqual(r.body,{state:'verified',ownershipApproved:false});
});
test('decision validation denies ownership approval and invalid revisions',async()=>{
 for(const q of [{action:'approved',expectedRevision:'1'},{action:'verified',expectedRevision:'0'},{action:'verified',expectedRevision:'9223372036854775808'}])
 assert.equal((await decideClaimEvidence(repo,admin,{evidenceRef:'prov-o',...q},'server-id')).status,400);
});
test('conflict, stale, denial and errors are private and no-store',async()=>{
 for(const [result,status] of [['conflict',409],['stale',409],['denied',404],['unexpected',503]] as const){
 const r=await decideClaimEvidence({...repo,decide:async()=>result},admin,{evidenceRef:'prov-o',action:'verified',expectedRevision:'1'},'server-id');
 assert.equal(r.status,status);assert.equal(r.headers['Cache-Control'],'private, no-store, max-age=0');
 }
 const r=await intakeClaimEvidence({...repo,intake:async()=>{throw Error('PRIVATE')}},admin,metadata);
 assert.equal(r.status,503);assert.ok(!JSON.stringify(r.body).includes('PRIVATE'));
});
test('repository binds evidence metadata and decision parameters',async()=>{
 const calls:any[]=[];const db=createClaimProvenanceRepository({query:async(sql,params)=>{calls.push([sql,params]);return {rows:[{result:'fixture'}]}}});
 await db.intake('admin1','acct6','p1','organization','prov-o','vault','obj-o','a'.repeat(64),'int-o');
 await db.decide('admin1','prov-o','revoked','2','revoke-o');
 assert.deepEqual(calls.map(x=>x[1]),[['admin1','acct6','p1','organization','prov-o','vault','obj-o','a'.repeat(64),'int-o'],['admin1','prov-o','revoked','2','revoke-o']]);
 assert.ok(calls.every(x=>x[0].includes('$1::text')));
});
test('queue accepts missing provenance diagnostic without exposing identifiers',async()=>{
 const r=await readDeveloperClaimQueue({change:async()=>null,queue:async()=>({projectId:'p1',coverage:'complete',nextAfter:null,items:[{claimId:'c6',revision:'5',status:'pending',organizationEvidence:'missing_provenance',authorityEvidence:'verified',projectCurrent:true,applicantActive:true,ownershipApproved:false,sourceRef:'PRIVATE'}]})},admin,{projectId:'p1'});
 assert.equal(r.status,200);assert.ok(!JSON.stringify(r.body).includes('PRIVATE'));assert.equal((r.body as any).items[0].organizationEvidence,'missing_provenance');
});
