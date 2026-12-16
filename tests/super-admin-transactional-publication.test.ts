import {test} from 'node:test';
import assert from 'node:assert/strict';
import {executePublication,type PublicationRepository,type PublicationActor,type PublicationAudit,type PublicationContinuity,publicationEvidenceDigest,type PublicationEvidence,type VersionedPublicationRow} from '../server/superAdminTransactionalPublication.js';
import {UserRole,InventoryTab,AvailabilityStatus,ArchiveStatus,VerificationStatus,type PropertyItem} from '../src/types/tlc.js';
import type {AuthenticatedPrincipal} from '../server/roles.js';
const now=new Date('2026-12-16T00:00:00Z'),v='2026-12-15T18:00:00.000001Z',nextVersion='2026-12-15T18:00:00.000002Z';
const principal:AuthenticatedPrincipal={id:'admin-a',email:'fixture@theleasingcompany.in',name:'Fixture',phone:'',
 role:UserRole.SUPER_ADMIN,status:'Active',division:'Commercial',authProvider:'staff',tokenVerified:true};
const property={id:'prop-a',propertyCode:'CP-A',projectId:'CP-0197',sourceRef:'Commercial Lease Inventory!R2',
 portfolio:'Commercial',tab:InventoryTab.OFFICE_LEASE,projectName:'Tower',location:'Kharadi',builtUpAreaSqFt:800,
 priceOrRent:40000,rent:40000,priceSale:null,verificationStatus:VerificationStatus.VERIFIED,availabilityStatus:AvailabilityStatus.AVAILABLE,
 archiveStatus:ArchiveStatus.ACTIVE,approvalStatus:'Pending Review',ownerPhone:'PRIVATE_PHONE'} as unknown as PropertyItem;
const evidence:PublicationEvidence={source:{sheetId:'1GPHd1AB89yxf6CqvmGKvR68kVUxZ26Eh5xSWD4HE5-0',
 propertyId:property.id,propertyCode:property.propertyCode,propertyVersion:v,projectId:'CP-0197',sourceRef:property.sourceRef!,
 revision:'source-rev',currentRevision:'source-rev',rowDigest:'a'.repeat(64),disposition:'eligible',capturedAt:now.getTime()-1000},
 price:{propertyId:property.id,propertyCode:property.propertyCode,version:v,currency:'INR',kind:'lease',priceOrRent:40000,rent:40000,priceSale:null}};
function fixture(o:{p?:PropertyItem;actor?:PublicationActor|null;e?:PublicationEvidence|null;cas?:boolean;badRead?:boolean;badAudit?:boolean;badContinuity?:boolean;badChildRead?:boolean;revisionDriftAt?:number}={}){
 let row:VersionedPublicationRow={version:v,property:structuredClone(o.p??property)};let audits:PublicationAudit[]=[];let continuity:PublicationContinuity[]=[];let evidenceReads=0;
 const calls:string[]=[];
 const repo:PublicationRepository={async transaction(work){
   calls.push('begin');const old=structuredClone(row),oldAudits=structuredClone(audits),oldContinuity=structuredClone(continuity);
   try{
     const result=await work({
       lockActor:async()=>{calls.push('actor');return o.actor===undefined?principal:o.actor;},
       lockProperty:async()=>{calls.push('property');return structuredClone(row);},
       lockEvidence:async()=>{calls.push('evidence');evidenceReads++;const e=o.e===undefined?structuredClone(evidence):structuredClone(o.e);return e&&evidenceReads===o.revisionDriftAt?{...e,source:{...e.source,currentRevision:'revoked'}}:e;},
       compareAndSet:async(_id,expected,p)=>{calls.push('cas');if(o.cas===false||row.version!==expected)return false;
         row={version:nextVersion,property:structuredClone(p)};return true;},
       readLockedProperty:async()=>{calls.push('readback');return o.badRead?{...row,property:{...row.property,priceOrRent:1}}:structuredClone(row);},
       appendContinuity:async event=>{calls.push('continuity');continuity.push(event);return o.badContinuity?{...event,evidence:{...event.evidence,source:{...event.evidence.source,capturedAt:now.getTime()}}}:event;},
       readContinuity:async()=>{calls.push('child-readback');return o.badChildRead?null:structuredClone(continuity.at(-1)??null);},
       appendAudit:async event=>{calls.push('audit');audits.push(event);return o.badAudit?null:event;}
     });calls.push('commit');return result;
   }catch(e){row=old;audits=oldAudits;continuity=oldContinuity;calls.push('rollback');throw e;}
 }};
 return {repo,calls,row:()=>row,audits:()=>audits,continuity:()=>continuity};
}
const cmd={propertyId:property.id,expectedVersion:v,action:'publish'} as const;
const run=(f:ReturnType<typeof fixture>,raw:unknown=cmd,p:AuthenticatedPrincipal|null=principal)=>executePublication(f.repo,p,raw,()=>now);
test('publish requires canonical evidence then CAS readback and atomic audit',async()=>{
 const f=fixture();const result=await run(f);assert.equal(result.ok,true);if(!result.ok)throw Error(result.code);
 assert.equal(result.publicEligible,true);assert.equal(result.version,nextVersion);
 assert.equal(f.row().property.approvalStatus,'Approved');assert.equal(f.audits().length,1);
 assert.deepEqual(f.calls,['begin','actor','property','evidence','cas','readback','evidence','continuity','evidence','audit','child-readback','evidence','commit']);
 assert.doesNotMatch(JSON.stringify(result),/PRIVATE_|40000|source-rev/);
});
test('unpublish works without price or source evidence, preserves missing-source flag',async()=>{
 const f=fixture({p:{...property,approvalStatus:'Approved',sourceMissingFromMasterSheet:true},e:null});
 const result=await run(f,{...cmd,action:'unpublish'});assert.equal(result.ok,true);
 assert.equal(f.row().property.approvalStatus,'Pending Review');assert.equal(f.row().property.sourceMissingFromMasterSheet,true);
 assert.equal(f.calls.includes('evidence'),false);assert.equal(f.audits()[0].sourceRevision,null);assert.equal(f.audits()[0].continuityDigest,null);assert.equal(f.continuity().length,0);
});
test('client fields and invalid actor are rejected before transaction',async()=>{
 const f=fixture();assert.deepEqual(await run(f,{...cmd,role:'Super Admin'}),{ok:false,code:'INVALID_COMMAND'});
 assert.deepEqual(await run(f,cmd,{...principal,role:UserRole.BROKER}),{ok:false,code:'FORBIDDEN'});
 assert.deepEqual(await run(f,cmd,null),{ok:false,code:'FORBIDDEN'});assert.deepEqual(f.calls,[]);
});
test('persisted revoked role, identity or division is rejected before property lock',async()=>{
 for(const actor of [null,{...principal,status:'Suspended'},{...principal,role:UserRole.ADMIN},{...principal,division:'Residential'}]){
   const f=fixture({actor});assert.deepEqual(await run(f),{ok:false,code:'FORBIDDEN'});
   assert.deepEqual(f.calls,['begin','actor','rollback']);
 }
});
test('stale native version and lost CAS prevent success and audit',async()=>{
 const f=fixture();assert.deepEqual(await run(f,{...cmd,expectedVersion:nextVersion}),{ok:false,code:'VERSION_CONFLICT'});
 const g=fixture({cas:false});assert.deepEqual(await run(g),{ok:false,code:'VERSION_CONFLICT'});
 assert.equal(g.audits().length,0);
});
test('source missing, unverified, archived or closed cannot be promoted',async()=>{
 for(const p of [{...property,sourceMissingFromMasterSheet:true},{...property,verificationStatus:VerificationStatus.PENDING},
   {...property,archiveStatus:ArchiveStatus.ARCHIVED},{...property,availabilityStatus:AvailabilityStatus.LEASED}]){
   const f=fixture({p});assert.deepEqual(await run(f),{ok:false,code:'INELIGIBLE'});assert.equal(f.calls.includes('cas'),false);
 }
});
test('wrong source, stale revision, missing project, stale timestamp and conflicting price fail closed',async()=>{
 for(const e of [null,{...evidence,source:{...evidence.source,sheetId:'other'}},
   {...evidence,source:{...evidence.source,currentRevision:'new'}},{...evidence,source:{...evidence.source,projectId:'other'}},
   {...evidence,source:{...evidence.source,capturedAt:now.getTime()-900001}},
   {...evidence,source:{...evidence.source,capturedAt:now.getTime()+1}},
   {...evidence,price:{...evidence.price,version:nextVersion}},{...evidence,price:{...evidence.price,rent:39999}}]){
   const f=fixture({e});assert.deepEqual(await run(f),{ok:false,code:'EVIDENCE_REQUIRED'});
   assert.equal(f.calls.includes('cas'),false);
 }
});
test('saved payload mismatch rolls back property without audit',async()=>{
 const f=fixture({badRead:true});assert.deepEqual(await run(f),{ok:false,code:'PERSISTENCE_MISMATCH'});
 assert.equal(f.row().version,v);assert.equal(f.row().property.approvalStatus,'Pending Review');assert.equal(f.audits().length,0);
});
test('audit receipt failure rolls back both property and audit',async()=>{
 const f=fixture({badAudit:true});assert.deepEqual(await run(f),{ok:false,code:'AUDIT_FAILED'});
 assert.equal(f.row().version,v);assert.equal(f.audits().length,0);assert.equal(f.continuity().length,0);assert.equal(f.calls.at(-1),'rollback');
});
test('transaction error is sanitized and never reports success before commit',async()=>{
 const repo:PublicationRepository={async transaction(){throw Error('PRIVATE_DATABASE_FAILURE');}};
 assert.deepEqual(await executePublication(repo,principal,cmd,()=>now),{ok:false,code:'UNAVAILABLE'});
});

test('child binds exact next version, unchanged original evidence and audit lineage without refreshing observation',async()=>{
 const f=fixture();assert.equal((await run(f)).ok,true);const [child]=f.continuity();
 assert.equal(child.beforeVersion,v);assert.equal(child.afterVersion,nextVersion);
 assert.equal(child.parentDigest,publicationEvidenceDigest(evidence));
 assert.deepEqual(child.evidence.source,{...evidence.source,propertyVersion:nextVersion});
 assert.deepEqual(child.evidence.price,{...evidence.price,version:nextVersion});
 assert.equal(child.publicationAuditId,f.audits()[0].id);
 assert.equal(f.audits()[0].continuityDigest,publicationEvidenceDigest(child));
});
test('source revision drift at either post-CAS check rolls back property, child and audit',async()=>{
 for(const revisionDriftAt of [2,3,4]){
  const f=fixture({revisionDriftAt});assert.deepEqual(await run(f),{ok:false,code:'EVIDENCE_REQUIRED'});
  assert.equal(f.row().version,v);assert.equal(f.continuity().length,0);assert.equal(f.audits().length,0);
 }
});
test('child readback with extended freshness is denied and rolled back',async()=>{
 const f=fixture({badContinuity:true});assert.deepEqual(await run(f),{ok:false,code:'CONTINUITY_FAILED'});
 assert.equal(f.row().version,v);assert.equal(f.continuity().length,0);assert.equal(f.audits().length,0);
});
test('elapsed evidence freshness during transaction cannot be renewed by continuity',async()=>{
 const f=fixture();let reads=0;
 const result=await executePublication(f.repo,principal,cmd,()=>new Date(now.getTime()+(++reads>=3?900001:0)));
 assert.deepEqual(result,{ok:false,code:'EVIDENCE_REQUIRED'});assert.equal(f.row().version,v);assert.equal(f.continuity().length,0);
});

test('independent persisted child readback failure after audit rolls back all three records',async()=>{
 const f=fixture({badChildRead:true});assert.deepEqual(await run(f),{ok:false,code:'CONTINUITY_FAILED'});
 assert.equal(f.row().version,v);assert.equal(f.continuity().length,0);assert.equal(f.audits().length,0);
});

import express from 'express';
import { once } from 'node:events';
import { mountCandidate, PUBLICATION_PATH } from '../server/superAdminCandidate.js';
import { createAuthMiddlewares, type AuthService } from '../server/auth.js';

test('candidate HTTP binds verified session, rejects alternate writers and confirms committed receipts', async () => {
 const app = express();
 app.use(express.json());
 app.use(createAuthMiddlewares({verifyAccessToken:async()=>principal} as unknown as AuthService).attachPrincipal);
 let f=fixture();
 mountCandidate(app, {
   operationalReader:{readInventory:async()=>{throw Error('unexpected read')}},
   publish:(actor,body)=>run(f,body,actor??null)
 }, {resolveSession:async token=>{
   if(token==='revoked') return null;
   if(token==='fault') throw Error('PRIVATE_PHONE');
   return {sessionId:token==='missing'?'':'s1',principal:token==='other'?{...principal,id:'other'}:principal};
 }});
 const server=app.listen(0,'127.0.0.1');
 try {
   await once(server,'listening');
   const address=server.address();assert.ok(address&&typeof address!=='string');
   const request=async(status:number,token='valid',body:unknown=cmd,path=PUBLICATION_PATH,method='POST')=>{
     const response=await fetch('http://127.0.0.1:'+address.port+path,{method,
       headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},
       body:JSON.stringify(body)});
     const data=await response.text();
     assert.equal(response.status,status);assert.match(response.headers.get('cache-control')??'',/no-store/);
     assert.doesNotMatch(data,/PRIVATE_PHONE|fixture@|stack/);return data;
   };
   await request(401,'');
   for(const token of ['revoked','missing','other'])await request(403,token);
   await request(503,'fault');
   await request(409,'valid',cmd,'/api/admin/cards/prop-a','PATCH');
   await request(409,'valid',cmd,'/api/admin/reverification/prop-a/approve','PATCH');
   await request(400,'valid',{...cmd,actorId:'other'});
   assert.equal(f.calls.length,0);
   await request(409,'valid',{...cmd,expectedVersion:nextVersion});
   assert.equal(f.audits().length,0);
   f=fixture({badAudit:true});await request(503);
   assert.equal(f.row().version,v);assert.equal(f.audits().length,0);assert.equal(f.continuity().length,0);
   f=fixture();const receipt=JSON.parse(await request(200));
   assert.equal(receipt.auditId,f.audits()[0].id);assert.equal(receipt.version,f.row().version);
   assert.equal(receipt.publicEligible,true);assert.equal(f.calls.at(-1),'commit');
   await request(409);assert.equal(f.audits().length,1);
   f=fixture({p:{...property,approvalStatus:'Approved'}});
   assert.equal(JSON.parse(await request(200,'valid',{...cmd,action:'unpublish'})).publicEligible,false);
 } finally {
   server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));
 }
});
