import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {PoolClient,Pool} from 'pg';
import {createSuperAdminRuntime,resolvePublicationLineage,type AuthorizedEvidenceRepository,type EvidenceRecord,type RuntimeApproval} from '../server/superAdminRuntime.js';
import {publicationEvidenceDigest,type PublicationEvidence,type PublicationContinuity,type PublicationAudit} from '../server/superAdminTransactionalPublication.js';
import {UserRole} from '../src/types/tlc.js';
const sheetId='1GPHd1AB89yxf6CqvmGKvR68kVUxZ26Eh5xSWD4HE5-0';
const now=new Date('2026-12-16T00:00:00Z'),v='2026-12-15T23:59:00.000001Z',v2='2026-12-15T23:59:00.000002Z';
const target={id:'prop-a',code:'CP-A',version:v,projectId:'CP-0197',sourceRef:'Commercial Lease Inventory!R2'};
const e:PublicationEvidence={source:{sheetId,propertyId:target.id,propertyCode:target.code,propertyVersion:v,
 projectId:target.projectId,sourceRef:target.sourceRef,revision:'rev-a',currentRevision:'rev-a',rowDigest:'a'.repeat(64),
 disposition:'eligible',capturedAt:now.getTime()-60000},
 price:{propertyId:target.id,propertyCode:target.code,version:v,currency:'INR',kind:'lease',priceOrRent:40000,rent:40000,priceSale:null}};
const child:PublicationContinuity={propertyId:target.id,beforeVersion:v,afterVersion:v2,sourceRevision:'rev-a',
 parentDigest:publicationEvidenceDigest(e),publicationAuditId:'audit-a',
 evidence:{source:{...e.source,propertyVersion:v2},price:{...e.price,version:v2}}};
const audit:PublicationAudit={id:'audit-a',actorId:'admin-a',propertyId:target.id,action:'publish',
 beforeVersion:v,afterVersion:v2,beforeEligible:false,afterEligible:true,sourceRevision:'rev-a',
 occurredAt:now.toISOString(),continuityDigest:publicationEvidenceDigest(child)};
const root:EvidenceRecord={kind:'root',observationId:'observation-a',evidence:e};
const derived:EvidenceRecord={kind:'child',event:child,audit};
const client={} as PoolClient;
function fixture(records:Record<string,EvidenceRecord>={[v]:root,[v2]:derived},revisions=['rev-a','rev-a']){
 let n=0;const reads:Array<{id:string;version:string;mode:string}>=[];
 const repo:AuthorizedEvidenceRepository={
  readRecord:async(c,id,version,mode)=>{assert.equal(c,client);reads.push({id,version,mode});return structuredClone(records[version]??null);},
  readCurrentRevision:async(c,sheet,mode)=>{assert.equal(c,client);assert.equal(sheet,sheetId);return revisions[Math.min(n++,revisions.length-1)];},
  readActor:async()=>null,appendChild:async()=>{throw Error('unexpected write');},readChild:async()=>null
 };
 return {repo,reads};
}
const resolve=(f:ReturnType<typeof fixture>,version=v2,mode:'read'|'lock'='read')=>resolvePublicationLineage(f.repo,client,{...target,version},mode,()=>now);
test('exact root and descendant evidence resolve with original capture and exact version binding',async()=>{
 const f=fixture();assert.deepEqual(await resolve(f),child.evidence);assert.deepEqual(f.reads.map(x=>x.version),[v2,v]);
 assert.deepEqual(await resolve(fixture(),v,'lock'),e);
});
test('missing root, forged parent digest or audit linkage cannot confer authority',async()=>{
 for(const records of [{[v2]:derived},{[v]:root,[v2]:{...derived,event:{...child,parentDigest:'b'.repeat(64)}}},
  {[v]:root,[v2]:{...derived,audit:{...audit,continuityDigest:'b'.repeat(64)}}}]){
  assert.equal(await resolve(fixture(records as Record<string,EvidenceRecord>)),null);
 }
});
test('self-consistent child cannot extend capture time or change price relative to parent',async()=>{
 for(const evidence of [{...child.evidence,source:{...child.evidence.source,capturedAt:now.getTime()}},
  {...child.evidence,price:{...child.evidence.price,priceOrRent:50000,rent:50000}}]){
  const event={...child,evidence};const bad={kind:'child',event,audit:{...audit,continuityDigest:publicationEvidenceDigest(event)}} as const;
  assert.equal(await resolve(fixture({[v]:root,[v2]:bad})),null);
 }
});
test('wrong project, source ref, sheet, revision and stale root deny evidence',async()=>{
 for(const source of [{...e.source,projectId:'other'},{...e.source,sourceRef:'Commercial Lease Inventory!R3'},
  {...e.source,sheetId:'other'},{...e.source,currentRevision:'other'},{...e.source,capturedAt:now.getTime()-900001}]){
  assert.equal(await resolve(fixture({[v]:{...root,evidence:{...e,source}}}),v),null);
 }
});
test('revision changes during read or lock traversal fail closed',async()=>{
 for(const mode of ['read','lock'] as const)assert.equal(await resolve(fixture(undefined,['rev-a','rev-b']),v2,mode),null);
});
test('lineage refuses nondecreasing parent version even with matching audit digest',async()=>{
 const event={...child,beforeVersion:v2};const bad={kind:'child',event,audit:{...audit,beforeVersion:v2,continuityDigest:publicationEvidenceDigest(event)}} as const;
 assert.equal(await resolve(fixture({[v2]:bad})),null);
});
test('runtime composition rejects partial dependencies, wrong scope, sheet and shared pool without connecting',()=>{
 let calls=0;const pool={connect:async()=>{calls++;throw Error('no connection');}} as Pick<Pool,'connect'>;
 const approval:RuntimeApproval={scope:'isolated-non-production',sheetId,repositoryContract:'publication-lineage-v1',reviewId:'review-fixture'};
 const deps={approval,inventoryPool:pool,publicationPool:{connect:pool.connect},evidence:fixture().repo};
 for(const bad of [{...deps,approval:{...approval,scope:'production'}},{...deps,approval:{...approval,sheetId:'other'}},
  {...deps,publicationPool:pool},{...deps,evidence:{...deps.evidence,readChild:undefined}}])
  assert.throws(()=>createSuperAdminRuntime(bad as Parameters<typeof createSuperAdminRuntime>[0]));
 assert.equal(calls,0);
});
test('explicit composition stays inert and denies anonymous publication without database access',async()=>{
 let calls=0;const pool={connect:async()=>{calls++;throw Error('no connection');}} as Pick<Pool,'connect'>;
 const runtime=createSuperAdminRuntime({approval:{scope:'isolated-non-production',sheetId,repositoryContract:'publication-lineage-v1',reviewId:'review-fixture'},
 inventoryPool:pool,publicationPool:{connect:pool.connect},evidence:fixture().repo});
 assert.deepEqual(await runtime.publish(null,{propertyId:target.id,expectedVersion:v,action:'publish'}),{ok:false,code:'FORBIDDEN'});
 assert.equal(calls,0);assert.equal(Object.isFrozen(runtime),true);
});
