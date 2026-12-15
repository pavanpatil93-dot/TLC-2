import assert from 'node:assert/strict';
import {test} from 'node:test';
import {changeDeveloperClaim,readDeveloperClaimQueue,createClaimLifecycleRepository,readClaimReadiness} from '../server/developerClaims.ts';
const developer={id:'acct6',role:'Developer' as any,status:'Active' as const,tokenVerified:true as const};
const admin={...developer,id:'admin1',role:'Admin' as any};
const input={claimId:'c6',action:'resubmitted',expectedRevision:'2',organizationRef:'new-o6',authorityRef:'new-h6'};
const item={claimId:'c6',revision:'3',status:'pending',organizationEvidence:'stale',authorityEvidence:'missing_verification',projectCurrent:true,applicantActive:true,ownershipApproved:false,accountId:'PRIVATE',evidenceRef:'PRIVATE'};
const page={projectId:'p1',items:[item],nextAfter:'c6',coverage:'partial',secret:'PRIVATE'};
const repo={change:async()=> 'resubmitted',queue:async(actor:string,project:string)=>actor==='admin1'&&project==='p1'?page:null};
test('correction binds verified actor and revision, ignoring caller actor override',async()=>{
 const r=await changeDeveloperClaim({...repo,change:async(...args:any[])=>{assert.deepEqual(args,['acct6','c6','resubmitted','2','new-o6','new-h6']);return 'resubmitted'}},developer,{...input,actorId:'other'} as any);
 assert.equal(r.status,200);assert.deepEqual(r.body,{claimId:'c6',change:'resubmitted',ownershipApproved:false});
});
test('correction validation denies forged revisions and invalid evidence',async()=>{
 for(const rev of ['0','-1','9223372036854775808',2])assert.equal((await changeDeveloperClaim(repo,developer,{...input,expectedRevision:rev})).status,400);
 assert.equal((await changeDeveloperClaim(repo,developer,{...input,authorityRef:'new-o6'})).status,422);
 assert.equal((await changeDeveloperClaim(repo,developer,{...input,action:'approved'})).status,400);
});
test('withdrawal forbids supplied evidence and cannot approve ownership',async()=>{
 assert.equal((await changeDeveloperClaim(repo,developer,{...input,action:'withdrawn'})).status,400);
 const r=await changeDeveloperClaim({...repo,change:async(...args:any[])=>{assert.deepEqual(args,['acct6','c6','withdrawn','3',null,null]);return 'withdrawn'}},developer,{claimId:'c6',action:'withdrawn',expectedRevision:'3'});
 assert.equal(r.status,200);assert.deepEqual(r.body,{claimId:'c6',change:'withdrawn',ownershipApproved:false});
});
test('stale, denied and missing evidence results map to private errors',async()=>{
 for(const [result,status] of [['stale',409],['denied',404],['missing_evidence',422],['unexpected',503]] as const){
 const r=await changeDeveloperClaim({...repo,change:async()=>result},developer,input);assert.equal(r.status,status);assert.equal(r.headers['Cache-Control'],'private, no-store, max-age=0');
 }
});
test('review queue is role scoped and missing project indistinguishable',async()=>{
 assert.equal((await readDeveloperClaimQueue(repo,developer,{projectId:'p1'})).status,404);
 assert.deepEqual(await readDeveloperClaimQueue(repo,{...admin,id:'other'},{projectId:'p1'}),await readDeveloperClaimQueue(repo,admin,{projectId:'p2'}));
});
test('queue projection strips applicant and document data, retains diagnostics',async()=>{
 const r=await readDeveloperClaimQueue(repo,admin,{projectId:'p1',limit:1});
 assert.equal(r.status,200);assert.ok(!JSON.stringify(r.body).includes('PRIVATE'));assert.equal((r.body as any).items[0].organizationEvidence,'stale');assert.equal((r.body as any).nextAfter,'c6');
});
test('queue rejects malformed bounds, cursors, rows and contradictory pages',async()=>{
 for(const limit of [0,51,'1',1.5])assert.equal((await readDeveloperClaimQueue(repo,admin,{projectId:'p1',limit})).status,400);
 assert.equal((await readDeveloperClaimQueue(repo,admin,{projectId:'p1',after:'bad cursor'})).status,400);
 for(const bad of [{...page,projectId:'p2'},{...page,nextAfter:'other'},{...page,items:[{...item,ownershipApproved:true}]},{...page,items:[{...item,organizationEvidence:'unknown'}]},{...page,items:[item,item]}])assert.equal((await readDeveloperClaimQueue({...repo,queue:async()=>bad},admin,{projectId:'p1',limit:1})).status,503);
});
test('queue continuation ordered and stale anchor handled',async()=>{
 const r=await readDeveloperClaimQueue({...repo,queue:async()=>({...page,items:[{...item,claimId:'c7'}],nextAfter:null})},admin,{projectId:'p1',limit:1,after:'c6'});
 assert.equal(r.status,200);
 assert.equal((await readDeveloperClaimQueue(repo,admin,{projectId:'p1',limit:1,after:'c6'})).status,503);
 assert.equal((await readDeveloperClaimQueue({...repo,queue:async()=>({error:'stale_cursor'})},admin,{projectId:'p1',after:'c6'})).status,409);
});
test('withdrawn readiness remains visible without automatic approval',async()=>{
 const r=await readClaimReadiness({readiness:async()=>({projectId:'p1',missingOrganizationEvidence:true,missingAuthorityEvidence:true,claimStatus:'withdrawn',claimRevision:'4',membershipAlreadyActive:false,canSubmit:false,ownershipApproved:false}),submit:async()=>null,review:async()=>null},developer,{projectId:'p1'});
 assert.equal(r.status,200);assert.equal((r.body as any).claimStatus,'withdrawn');
});
test('all responses no-store and private failures sanitized',async()=>{
 for(const r of [await readDeveloperClaimQueue(repo,null,{projectId:'p1'}),await readDeveloperClaimQueue(repo,admin,{projectId:'p1',limit:1}),await changeDeveloperClaim({...repo,change:async()=>{throw Error('PRIVATE')}},developer,input)]){
 assert.equal(r.headers['Cache-Control'],'private, no-store, max-age=0');assert.equal(r.headers.Vary,'Authorization, Cookie');assert.ok(!JSON.stringify(r.body).includes('PRIVATE'));
 }
});
test('repository binds parameters for change and queue',async()=>{
 const calls:any[]=[];const db=createClaimLifecycleRepository({query:async(sql,params)=>{calls.push([sql,params]);return {rows:[{result:'fixture'}]}}});
 await db.change('acct6','c6','withdrawn','4',null,null);await db.queue('admin1','p1',50,'c6');
 assert.deepEqual(calls.map(x=>x[1]),[['acct6','c6','withdrawn','4',null,null],['admin1','p1','50','c6']]);assert.ok(calls.every(x=>x[0].includes('$1::text')));
});
