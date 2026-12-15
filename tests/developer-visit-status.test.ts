import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readDeveloperVisitStatus,createVisitStatusRepository } from '../server/developerVisitStatus.ts';
const session={id:'acct1',role:'Developer' as any,status:'Active' as const,tokenVerified:true as const};
const fixture={visitId:'v1',evidenceState:'current',acknowledgementState:'none',attendanceRevision:'1',attributionRevision:'2',canRequestAcknowledgement:true,brokerageEligibility:'Not determined',requesterPhone:'fixture-private',evidenceRef:'secret'};
const repo={readVisitStatus:async(actor:string,visit:string)=>actor==='acct1'&&visit==='v1'?fixture:null};
test('explicit response allowlist never returns raw evidence or contacts',async()=>{
 const r=await readDeveloperVisitStatus(repo,session,'v1');
 assert.equal(r.status,200);
 assert.deepEqual(r.body,{visitId:'v1',evidenceState:'current',acknowledgementState:'none',attendanceRevision:'1',attributionRevision:'2',canRequestAcknowledgement:true,brokerageEligibility:'Not determined'});
});
test('other account and missing visit have identical private response',async()=>{
 assert.deepEqual(await readDeveloperVisitStatus(repo,{...session,id:'acct2'},'v1'),await readDeveloperVisitStatus(repo,session,'missing'));
});
test('unauthenticated or inactive or wrong role never queries repository',async()=>{
 const badRepo={readVisitStatus:async()=>{throw new Error('should not query')}};
 for(const s of [null,{...session,status:'Suspended' as const},{...session,role:'Broker' as any},{...session,tokenVerified:false as any}]) {
  const r=await readDeveloperVisitStatus(badRepo,s,'v1');assert.ok([401,404].includes(r.status));
 }
});
test('invalid identifier and injection-like input rejected',async()=>{
 for(const id of [null,{},['v1'],"v1';DROP TABLE", ' v1']) assert.equal((await readDeveloperVisitStatus(repo,session,id)).status,400);
});
test('every result has private no-store and authorization vary',async()=>{
 for(const r of [await readDeveloperVisitStatus(repo,session,'v1'),await readDeveloperVisitStatus(repo,null,'v1'),await readDeveloperVisitStatus(repo,session,'missing'),await readDeveloperVisitStatus(repo,session,null),await readDeveloperVisitStatus({readVisitStatus:async()=>{throw new Error('secret database')}},session,'v1')]){
  assert.equal(r.headers['Cache-Control'],'private, no-store, max-age=0');
  assert.equal(r.headers.Vary,'Authorization, Cookie');
  assert.equal(r.headers.Pragma,'no-cache');
  assert.ok(!JSON.stringify(r.body).includes('secret database'));
 }
});
test('malformed result or mismatched visit fails closed',async()=>{
 for(const row of [{...fixture,visitId:'other'},{...fixture,attendanceRevision:'0'},{...fixture,attributionRevision:'9223372036854775808'},{...fixture,evidenceState:'invented'},{...fixture,brokerageEligibility:'Eligible'},{...fixture,attendanceRevision:null},{...fixture,evidenceState:'revoked',acknowledgementState:'current'}])
  assert.equal((await readDeveloperVisitStatus({readVisitStatus:async()=>row},session,'v1')).status,503);
});
test('historical acknowledgement or reviewer never receives actionable flag',async()=>{
 for(const [actor,row] of [[session,{...fixture,acknowledgementState:'historical'}],[{...session,role:'Admin'},{...fixture}],[session,{...fixture,evidenceState:'revoked'}]] as const){
  const r=await readDeveloperVisitStatus({readVisitStatus:async()=>row},actor,'v1');
  assert.equal(r.status,200);assert.equal((r.body as any).canRequestAcknowledgement,false);
 }
});
test('repository uses parameterized exact actor and visit only',async()=>{
 const db={query:async(sql:string,params:readonly string[])=>{assert.equal(sql,'SELECT tlc_developer_sales.read_visit_status($1::text,$2::text) AS status');assert.deepEqual(params,['acct1','v1']);return {rows:[{status:fixture}]}}};
 assert.equal((await readDeveloperVisitStatus(createVisitStatusRepository(db),session,'v1')).status,200);
});
test('unexpected database row count is sanitized',async()=>{
 const r=await readDeveloperVisitStatus(createVisitStatusRepository({query:async()=>({rows:[]})}),session,'v1');
 assert.deepEqual(r.body,{error:'Visit status unavailable'});assert.equal(r.status,503);
});
