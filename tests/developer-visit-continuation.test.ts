import assert from 'node:assert/strict';
import { test } from 'node:test';
import { scanDeveloperVisitStatus,createVisitScanRepository } from '../server/developerVisitStatus.ts';
import { startVisitDashboardRequest,settleVisitDashboardRequest,visitDashboardDisplay } from '../src/utils/developerVisitDashboard.ts';
const session={id:'acct1',role:'Developer' as any,status:'Active' as const,tokenVerified:true as const};
const config={secret:new Uint8Array(32).fill(7),now:1000000};
const req={projectId:'p1',limit:1};
const item={visitId:'v1',evidenceState:'current',acknowledgementState:'none',attendanceRevision:'1',attributionRevision:'1',canRequestAcknowledgement:true,brokerageEligibility:'Not determined',requesterPhone:'PRIVATE'};
const summary={observedVisits:1,totalVisits:null,currentEvidence:1,currentAcknowledgements:0,historicalAcknowledgements:0,legacyAcknowledgements:0,unacknowledged:1,needsReview:0};
const page={projectId:'p1',items:[item],coverage:'partial',nextAnchor:'v1',nextAnchorHash:'a'.repeat(64),summary};
const repo={scan:async(actor:string,args:any)=>actor==='acct1'&&args.projectId==='p1'?args.after?{...page,items:[{...item,visitId:'v2'}],nextAnchor:null,nextAnchorHash:null}:page:null};
async function first(){const r=await scanDeveloperVisitStatus(repo,session,req,config);assert.equal(r.status,200);return r.body as any}
test('signed cursor continues and stays partial even when last window ends',async()=>{
 const p=await first();assert.ok(p.nextCursor);assert.ok(!JSON.stringify(p).includes('PRIVATE'));
 const r=await scanDeveloperVisitStatus(repo,session,{...req,cursor:p.nextCursor},config);
 assert.equal(r.status,200);assert.equal((r.body as any).items[0].visitId,'v2');assert.equal((r.body as any).summary.totalVisits,null);
});
test('tampered, cross-account, cross-project, changed-filter and expired cursors rejected before query',async()=>{
 const p=await first();const never={scan:async()=>{assert.fail('unexpected query')}};
 for(const [s,q,c] of [[session,{...req,cursor:p.nextCursor+'x'},config],[{...session,id:'acct2'},{...req,cursor:p.nextCursor},config],[session,{...req,projectId:'p2',cursor:p.nextCursor},config],[session,{...req,filter:'needs_review',cursor:p.nextCursor},config],[session,{...req,limit:2,cursor:p.nextCursor},config],[session,{...req,cursor:p.nextCursor},{...config,now:config.now+300000}],[session,{...req,cursor:p.nextCursor},{...config,secret:new Uint8Array(32).fill(9)}]] as const)
 assert.equal((await scanDeveloperVisitStatus(never,s,q,c)).status,409);
});
test('replayed read is safe but cannot be accumulated as a global total',async()=>{
 const p=await first();const q={...req,cursor:p.nextCursor};
 assert.deepEqual(await scanDeveloperVisitStatus(repo,session,q,config),await scanDeveloperVisitStatus(repo,session,q,config));
 const state=startVisitDashboardRequest(null,'session1:p1:all');
 const settled=settleVisitDashboardRequest(state,state.scope,state.requestId,{kind:'success',page:p});
 assert.equal(visitDashboardDisplay(settled).totalVisits,null);
 assert.equal(settleVisitDashboardRequest(settled,state.scope,state.requestId,{kind:'success',page:p}),settled);
});
test('sparse filter empty page can continue and does not become empty project',async()=>{
 const r=await scanDeveloperVisitStatus({scan:async()=>({...page,items:[]})},session,{...req,filter:'needs_review'},config);
 assert.equal(r.status,200);const p=r.body as any;assert.ok(p.nextCursor);
 const s=startVisitDashboardRequest(null,'scope');const d=visitDashboardDisplay(settleVisitDashboardRequest(s,s.scope,s.requestId,{kind:'success',page:p}));
 assert.equal(d.phase,'partial');assert.equal(d.filteredEmpty,true);assert.equal(d.canContinue,true);
});
test('missing configuration and malformed continuation fail closed',async()=>{
 assert.equal((await scanDeveloperVisitStatus(repo,session,req,{...config,secret:new Uint8Array(4)})).status,503);
 const p=await first();
 for(const raw of [{...page,nextAnchor:'v1'},{...page,nextAnchorHash:'bad'},{...page,coverage:'complete',summary:{...summary,totalVisits:1}}])
 assert.equal((await scanDeveloperVisitStatus({scan:async()=>raw},session,{...req,cursor:p.nextCursor},config)).status,503);
});
test('scope denial and stale source keep private no-store on every outcome',async()=>{
 const p=await first();
 for(const r of [await scanDeveloperVisitStatus(repo,null,req,config),await scanDeveloperVisitStatus(repo,{...session,id:'acct2'},req,config),await scanDeveloperVisitStatus(repo,session,{...req,limit:51},config),await scanDeveloperVisitStatus({scan:async()=>({error:'stale_cursor'})},session,{...req,cursor:p.nextCursor},config),await scanDeveloperVisitStatus({scan:async()=>{throw Error('private detail')}},session,req,config)]){
 assert.equal(r.headers['Cache-Control'],'private, no-store, max-age=0');assert.ok(!JSON.stringify(r.body).includes('private detail'));
 }
});
test('query adapter uses read-only transaction and actual statement timeout command',async()=>{
 const calls:any[]=[];const adapter=createVisitScanRepository({acquire:async(ms)=>{assert.equal(ms,500);return {query:async(sql,params)=>{calls.push([sql,params]);return {rows:[{status:page}]}},release:(destroy)=>calls.push(['release',destroy])}}});
 assert.equal((await scanDeveloperVisitStatus(adapter,session,req,config)).status,200);
 assert.deepEqual(calls.map(x=>x[0]),['BEGIN READ ONLY',"SET LOCAL statement_timeout = '2000ms'","SET LOCAL lock_timeout = '500ms'",'SELECT tlc_developer_sales.scan_visit_status($1::text,$2::text,$3::text,$4::integer,$5::text,$6::text) AS status','COMMIT','release']);
 assert.deepEqual(calls[3][1],['acct1','p1','all',1,null,null]);
});
test('query failure rolls back and releases connection; rollback failure destroys it',async()=>{
 for(const broken of [false,true]){
 const calls:any[]=[];const adapter=createVisitScanRepository({acquire:async()=>({query:async(sql)=>{calls.push(sql);if(sql.startsWith('SELECT')||(broken&&sql==='ROLLBACK'))throw Error('timeout');return {rows:[]}},release:destroy=>calls.push(destroy)})});
 assert.equal((await scanDeveloperVisitStatus(adapter,session,req,config)).status,503);
 assert.deepEqual(calls.slice(-2),['ROLLBACK',broken]);
 }
});
test('dashboard states clear prior data and ignore out-of-order scope or request results',async()=>{
 const p=await first();const a=startVisitDashboardRequest(null,'account1:p1');
 const b=startVisitDashboardRequest(a,'account2:p2');assert.equal(visitDashboardDisplay(b).phase,'loading');
 assert.equal(settleVisitDashboardRequest(b,a.scope,a.requestId,{kind:'success',page:p}),b);
 for(const kind of ['unavailable','stale','error'] as const){const s=settleVisitDashboardRequest(b,b.scope,b.requestId,{kind});assert.equal(visitDashboardDisplay(s).phase,kind);assert.equal(visitDashboardDisplay(s).counts,null)}
 const empty={...p,coverage:'complete',items:[],nextCursor:null,summary:{observedVisits:0,totalVisits:0,currentEvidence:0,currentAcknowledgements:0,historicalAcknowledgements:0,legacyAcknowledgements:0,unacknowledged:0,needsReview:0}};
 const s=settleVisitDashboardRequest(b,b.scope,b.requestId,{kind:'success',page:empty});assert.equal(visitDashboardDisplay(s).phase,'empty');assert.equal(visitDashboardDisplay(s).totalVisits,0);
});
