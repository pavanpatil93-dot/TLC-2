import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readClaimReadiness,submitDeveloperClaim,reviewDeveloperClaim,createClaimRepository } from '../server/developerClaims.ts';
const session={id:'acct6',role:'Developer' as any,status:'Active' as const,tokenVerified:true as const};
const admin={...session,id:'admin1',role:'Admin' as any};
const input={projectId:'p1',organizationRef:'org',authorityRef:'auth'};
const row={projectId:'p1',missingOrganizationEvidence:false,missingAuthorityEvidence:false,claimStatus:'none',claimRevision:null,membershipAlreadyActive:false,canSubmit:true,ownershipApproved:false,privateDocument:'PRIVATE'};
const repo={readiness:async(actor:string,args:any)=>actor==='acct6'&&args.projectId==='p1'?row:null,submit:async()=> 'submitted',review:async()=> 'evidence_reviewed'};
test('readiness only returns explicit minimal fields and no ownership approval',async()=>{
 const r=await readClaimReadiness(repo,session,input);assert.equal(r.status,200);assert.ok(!JSON.stringify(r.body).includes('PRIVATE'));assert.equal((r.body as any).ownershipApproved,false);
});
test('cross-account and unknown project indistinguishable',async()=>{
 assert.deepEqual(await readClaimReadiness(repo,{...session,id:'other'},input),await readClaimReadiness(repo,session,{...input,projectId:'missing'}));
});
test('missing readiness evidence cannot become ready; bad rows fail closed',async()=>{
 const missing={...row,missingAuthorityEvidence:true,canSubmit:false};
 assert.equal((await readClaimReadiness({...repo,readiness:async()=>missing},session,input)).status,200);
 for(const bad of [{...row,ownershipApproved:true},{...row,missingAuthorityEvidence:true},{...row,projectId:'p2'},{...row,claimStatus:'pending'}])
 assert.equal((await readClaimReadiness({...repo,readiness:async()=>bad},session,input)).status,503);
});
test('unauthorized sessions cannot submit or review',async()=>{
 const never={readiness:async()=>{assert.fail()},submit:async()=>{assert.fail()},review:async()=>{assert.fail()}};
 assert.equal((await submitDeveloperClaim(never,null,input,'claim-1')).status,401);
 assert.equal((await submitDeveloperClaim(never,{...session,status:'Suspended'},input,'claim-1')).status,404);
 assert.equal((await reviewDeveloperClaim(never,session,{claimId:'claim-1',decision:'evidence_reviewed',expectedRevision:'1'})).status,404);
});
test('claim submission validates evidence and uses trusted actor and server ID',async()=>{
 const r=await submitDeveloperClaim({...repo,submit:async(actor,id,args)=>{assert.equal(actor,'acct6');assert.equal(id,'server-claim');assert.deepEqual(args,input);return 'submitted'}},session,{...input,actorId:'other',claimId:'spoof'} as any,'server-claim');
 assert.equal(r.status,201);assert.deepEqual(r.body,{claimId:'server-claim',submission:'submitted',ownershipApproved:false});
 assert.equal((await submitDeveloperClaim(repo,session,{...input,authorityRef:null},'claim-1')).status,422);
 assert.equal((await submitDeveloperClaim(repo,session,{...input,authorityRef:'org'},'claim-1')).status,422);
 assert.equal((await submitDeveloperClaim(repo,session,input,'bad id')).status,400);
});
test('duplicate retry and conflicting claim are distinct without disclosure',async()=>{
 assert.equal((await submitDeveloperClaim({...repo,submit:async()=> 'already_submitted'},session,input,'claim-1')).status,200);
 assert.equal((await submitDeveloperClaim({...repo,submit:async()=> 'conflict'},session,input,'claim-1')).status,409);
 assert.equal((await submitDeveloperClaim({...repo,submit:async()=> 'missing_evidence'},session,input,'claim-1')).status,422);
});
test('review permits only explicit evidence review or rejection and valid revision',async()=>{
 const r=await reviewDeveloperClaim(repo,admin,{claimId:'claim-1',decision:'evidence_reviewed',expectedRevision:'1'});
 assert.equal(r.status,200);assert.deepEqual(r.body,{claimId:'claim-1',decision:'evidence_reviewed',ownershipApproved:false});
 for(const q of [{decision:'approved',expectedRevision:'1'},{decision:'rejected',expectedRevision:'0'},{decision:'rejected',expectedRevision:'9223372036854775808'}])
 assert.equal((await reviewDeveloperClaim(repo,admin,{claimId:'claim-1',...q})).status,400);
 assert.equal((await reviewDeveloperClaim({...repo,review:async()=> 'stale'},admin,{claimId:'claim-1',decision:'evidence_reviewed',expectedRevision:'1'})).status,409);
});
test('all outcomes private no-store and sanitized failures',async()=>{
 for(const r of [await readClaimReadiness(repo,null,input),await readClaimReadiness(repo,session,input),await submitDeveloperClaim(repo,session,input,'claim-1'),await submitDeveloperClaim({...repo,submit:async()=>{throw Error('private detail')}},session,input,'claim-1'),await reviewDeveloperClaim(repo,admin,{claimId:'claim-1',decision:'approved',expectedRevision:'1'})]){
 assert.equal(r.headers['Cache-Control'],'private, no-store, max-age=0');assert.equal(r.headers.Vary,'Authorization, Cookie');assert.ok(!JSON.stringify(r.body).includes('private detail'));
 }
});
test('repository parameterizes all exact identities and evidence refs',async()=>{
 const calls:any[]=[];const db=createClaimRepository({query:async(sql,params)=>{calls.push([sql,params]);return {rows:[{result:'fixture'}]}}});
 await db.readiness('acct6',input);await db.submit('acct6','claim-1',input);await db.review('admin1','claim-1','rejected','2');
 assert.deepEqual(calls.map(x=>x[1]),[['acct6','p1','org','auth'],['acct6','claim-1','p1','org','auth'],['admin1','claim-1','rejected','2']]);
 assert.ok(calls.every(x=>x[0].includes('$1::text')));
});
