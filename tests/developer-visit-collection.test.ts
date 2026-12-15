import assert from 'node:assert/strict';
import { test } from 'node:test';
import { listDeveloperVisitStatus,createVisitCollectionRepository } from '../server/developerVisitStatus.ts';
const session={id:'acct1',role:'Developer' as any,status:'Active' as const,tokenVerified:true as const};
const cursor='a'.repeat(64)+':v1';
const item={visitId:'v1',evidenceState:'current',acknowledgementState:'none',attendanceRevision:'1',attributionRevision:'1',canRequestAcknowledgement:true,brokerageEligibility:'Not determined',requesterPhone:'PRIVATE'};
const summary={observedVisits:2,totalVisits:2,currentEvidence:1,currentAcknowledgements:0,historicalAcknowledgements:1,legacyAcknowledgements:0,unacknowledged:1,needsReview:1};
const fixture={projectId:'p1',items:[item],coverage:'complete',nextCursor:cursor,summary,privateSource:'PRIVATE'};
const repo={list:async(actor:string,args:any)=>actor==='acct1'&&args.projectId==='p1'?fixture:null};
const request={projectId:'p1',limit:1};
test('collection projection excludes private fields and preserves accurate complete totals',async()=>{
 const r=await listDeveloperVisitStatus(repo,session,request);
 assert.equal(r.status,200);assert.ok(!JSON.stringify(r.body).includes('PRIVATE'));
 assert.deepEqual((r.body as any).summary,summary);
});
test('missing and unauthorized projects are identical',async()=>{
 assert.deepEqual(await listDeveloperVisitStatus(repo,{...session,id:'acct2'},request),await listDeveloperVisitStatus(repo,session,{...request,projectId:'missing'}));
});
test('invalid limits filters project IDs and cursors fail before lookup',async()=>{
 const never={list:async()=>{assert.fail('unexpected lookup')}};
 for(const input of [{...request,limit:0},{...request,limit:51},{...request,limit:'1'},{...request,limit:1.5},{...request,filter:'bad'},{...request,projectId:'x;drop'},{...request,cursor:'bad'},{...request,cursor:'A'.repeat(64)+':v1'}])
 assert.equal((await listDeveloperVisitStatus(never,session,input)).status,400);
});
test('stale cursor response requires restart and no-store',async()=>{
 const r=await listDeveloperVisitStatus({list:async()=>({error:'stale_cursor'})},session,{...request,cursor});
 assert.equal(r.status,409);assert.equal(r.headers['Cache-Control'],'private, no-store, max-age=0');
});
test('partial coverage never fabricates a total',async()=>{
 const r=await listDeveloperVisitStatus({list:async()=>({...fixture,coverage:'partial',summary:{...summary,totalVisits:null}})},session,request);
 assert.equal(r.status,200);assert.equal((r.body as any).summary.totalVisits,null);
 const bad=await listDeveloperVisitStatus({list:async()=>({...fixture,coverage:'partial'})},session,request);assert.equal(bad.status,503);
});
test('malformed aggregates and scope mismatches fail closed',async()=>{
 for(const data of [{...fixture,projectId:'p2'},{...fixture,summary:{...summary,needsReview:2}},{...fixture,summary:{...summary,totalVisits:99}},{...fixture,summary:{...summary,currentAcknowledgements:3}},{...fixture,nextCursor:'b'.repeat(64)+':other'},{...fixture,items:[item,item]}])
 assert.equal((await listDeveloperVisitStatus({list:async()=>data},session,request)).status,503);
});
test('filter and order mismatch rejected; stale anchor cannot repeat',async()=>{
 assert.equal((await listDeveloperVisitStatus(repo,session,{...request,filter:'historical_acknowledgement'})).status,503);
 assert.equal((await listDeveloperVisitStatus(repo,session,{...request,cursor})).status,503);
 const invalid={...fixture,items:[{...item,visitId:'v2'},item],nextCursor:null};
 assert.equal((await listDeveloperVisitStatus({list:async()=>invalid},session,{...request,limit:2})).status,503);
});
test('reviewer cannot act even if repository returns true',async()=>{
 const r=await listDeveloperVisitStatus(repo,{...session,role:'Admin' as any},request);
 assert.equal(r.status,200);assert.equal((r.body as any).items[0].canRequestAcknowledgement,false);
});
test('private cache headers and generic errors on every response',async()=>{
 for(const r of [await listDeveloperVisitStatus(repo,null,request),await listDeveloperVisitStatus(repo,{...session,status:'Suspended'},request),await listDeveloperVisitStatus(repo,session,{...request,limit:0}),await listDeveloperVisitStatus(repo,session,{...request,projectId:'missing'}),await listDeveloperVisitStatus({list:async()=>{throw Error('secret database')}},session,request),await listDeveloperVisitStatus(repo,session,request)]){
 assert.equal(r.headers['Cache-Control'],'private, no-store, max-age=0');assert.equal(r.headers.Vary,'Authorization, Cookie');assert.ok(!JSON.stringify(r.body).includes('secret database'));
 }
});
test('query parameters bind exact session account, project and cursor',async()=>{
 const db={query:async(sql:string,params:readonly (string|number|null)[])=>{
 assert.equal(sql,'SELECT tlc_developer_sales.list_visit_status($1::text,$2::text,$3::text,$4::integer,$5::text,$6::text) AS status');
 assert.deepEqual(params,['acct1','p1','all',1,'v1','a'.repeat(64)]);
 return {rows:[{status:{...fixture,items:[{...item,visitId:'v2'}],nextCursor:null}}]};
 }};
 assert.equal((await listDeveloperVisitStatus(createVisitCollectionRepository(db),session,{...request,cursor})).status,200);
});
test('authorized empty result is zero, unavailable source is not zero',async()=>{
 const empty={...fixture,items:[],nextCursor:null,summary:{observedVisits:0,totalVisits:0,currentEvidence:0,currentAcknowledgements:0,historicalAcknowledgements:0,legacyAcknowledgements:0,unacknowledged:0,needsReview:0}};
 assert.equal((await listDeveloperVisitStatus({list:async()=>empty},session,request)).status,200);
 assert.equal((await listDeveloperVisitStatus({list:async()=>undefined},session,request)).status,503);
});
