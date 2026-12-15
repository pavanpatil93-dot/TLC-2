import test from 'node:test';
import assert from 'node:assert/strict';
import {createPublicShortsReader} from '../server/tlcShortsPublicRead.mjs';
import {createShortsRepository} from '../server/tlcShortsRepository.mjs';
import {createPolicyBackedShortsCommitter} from '../server/tlcShortsModerationPolicy.mjs';

function registerReadCases(test,assert,createReader,createReference,createPolicy){
 const key='youtube:AbCdEf123_-',url='https://youtube.com/shorts/AbCdEf123_-',entityKey=JSON.stringify(['property','p1','owner']);
 const copy=x=>JSON.parse(JSON.stringify(x));
 const links=[{type:'property',id:'p1'}];
 function fixture(){
  let now=1000,stale=false,broken=false,expireAtCommit=false;
  const evidence=new Map(),set=(kind,k,p)=>{const idx=JSON.stringify([kind,k]);evidence.set(idx,{...evidence.get(idx),...p})};
  for(const [id,role,division] of [['owner','Property Owner','External Portal'],['admin','Admin','Commercial'],['other','Broker','External Portal'],['resi','Admin','Residential']])set('principal',id,{id,role,division,tokenVerified:true,status:'Active',version:1});
  const freshness={checkedAtMs:500,validUntilMs:2000};
  set('entity',entityKey,{type:'property',id:'p1',actorId:'owner',portfolio:'Commercial',canonical:true,canAssociate:true,publicEligible:true,publicRef:'listing-public-1',version:1,...freshness,ownerPhone:'SECRET'});
  set('rights',key,{identityKey:key,evidenceId:'r1',basis:'Owner Authorized',permissionVerified:true,sourceAvailable:true,shortFormatVerified:true,version:1,...freshness,privateNotes:'SECRET'});
  const read=(kind,k)=>copy(evidence.get(JSON.stringify([kind,k]))??null);
  let record={id:'short-1',version:3,provider:'youtube',contentId:'AbCdEf123_-',identityKey:key,canonicalUrl:'https://www.youtube.com/watch?v=AbCdEf123_-',submitterId:'owner',reviewerId:'admin',rightsEvidence:{evidenceId:'r1',version:1,basis:'Owner Authorized'},associations:[{type:'property',id:'p1',evidenceVersion:1,unitNumber:'SECRET'}],reviewStatus:'Approved',publicationStatus:'Published',ownerPhone:'SECRET',caption:'SECRET',rawUrl:'SECRET'};
  const adapter={async transaction(fn){if(broken)throw Error('SECRET database error');const out=await fn({readVideo:async id=>id===record?.id?copy(record):null,readEvidence:async(k,v)=>read(k,v),assertEvidenceVersions:async refs=>!stale&&refs.every(r=>read(r.kind,r.key)?.version===r.version)});if(expireAtCommit)now=2000;return out}};
  return {reader:createReader(adapter,{clock:()=>now}),set,read,patch:p=>record={...record,...p},setNow:x=>now=x,stale:()=>stale=true,broken:()=>broken=true,expire:()=>expireAtCommit=true};
 }
 test('public projection is explicit and contains no private fields',async()=>{const f=fixture();const r=await f.reader.getPublicShort('short-1');assert.deepEqual(r,{shortId:'short-1',provider:'youtube',sourceUrl:'https://www.youtube.com/watch?v=AbCdEf123_-',associations:[{type:'property',publicRef:'listing-public-1'}]});assert.equal(/SECRET|submitterId|reviewerId|rightsEvidence|evidenceVersion|unitNumber/.test(JSON.stringify(r)),false)});
 test('unknown id and malformed route identifiers are excluded',async()=>{const f=fixture();for(const id of ['missing','../short-1','',null])assert.equal(await f.reader.getPublicShort(id),null)});
 test('pending, rejected, unpublished and withdrawn records are excluded',async()=>{for(const p of [{reviewStatus:'Pending Review'},{reviewStatus:'Rejected'},{publicationStatus:'Unpublished'},{publicationStatus:'Withdrawn'}]){const f=fixture();f.patch(p);assert.equal(await f.reader.getPublicShort('short-1'),null)}});
 test('rights revoked, unavailable, format unknown, changed revision or identity are excluded',async()=>{for(const p of [{permissionVerified:false},{sourceAvailable:false},{shortFormatVerified:false},{version:2},{identityKey:'other'},{evidenceId:'r2'}]){const f=fixture();f.set('rights',key,p);assert.equal(await f.reader.getPublicShort('short-1'),null)}});
 test('rights freshness is mandatory and expires at boundary',async()=>{for(const p of [{checkedAtMs:undefined},{validUntilMs:undefined},{checkedAtMs:1001},{validUntilMs:1000}]){const f=fixture();f.set('rights',key,p);assert.equal(await f.reader.getPublicShort('short-1'),null)}});
 test('commercial canonical association and fresh eligibility are mandatory',async()=>{for(const p of [{portfolio:'Residential'},{canonical:false},{canAssociate:false},{publicEligible:false},{version:2},{actorId:'other'},{validUntilMs:1000}]){const f=fixture();f.set('entity',entityKey,p);assert.equal(await f.reader.getPublicShort('short-1'),null)}});
 test('public association ref must be explicit and must not reuse private identifiers',async()=>{for(const p of [{publicRef:undefined},{publicRef:'p1'},{publicRef:'owner'},{publicRef:'admin'},{publicRef:'https://evil.test'}]){const f=fixture();f.set('entity',entityKey,p);assert.equal(await f.reader.getPublicShort('short-1'),null)}});
 test('suspended, demoted, residential or unverified submitter hidden',async()=>{for(const p of [{status:'Suspended'},{role:'Registered Client'},{division:'Residential'},{tokenVerified:false}]){const f=fixture();f.set('principal','owner',p);assert.equal(await f.reader.getPublicShort('short-1'),null)}});
 test('invalid canonical source, self review and corrupt version hidden',async()=>{for(const p of [{canonicalUrl:'https://evil.test'},{canonicalUrl:'https://youtu.be/AbCdEf123_-'},{reviewerId:'owner'},{version:0},{identityKey:'fake'}]){const f=fixture();f.patch(p);assert.equal(await f.reader.getPublicShort('short-1'),null)}});
 test('one revoked or duplicate association excludes the entire record',async()=>{const f=fixture();f.patch({associations:[{type:'property',id:'p1',evidenceVersion:1},{type:'project',id:'missing',evidenceVersion:1}]});assert.equal(await f.reader.getPublicShort('short-1'),null);f.patch({associations:[{type:'property',id:'p1',evidenceVersion:1},{type:'property',id:'p1',evidenceVersion:1}]});assert.equal(await f.reader.getPublicShort('short-1'),null)});
 test('changed read set and expiration during commit fail closed',async()=>{const f=fixture();f.stale();assert.equal(await f.reader.getPublicShort('short-1'),null);const g=fixture();g.expire();assert.equal(await g.reader.getPublicShort('short-1'),null)});
 test('database outage is generic and cannot disclose private errors',async()=>{const f=fixture();f.broken();await assert.rejects(f.reader.getPublicShort('short-1'),/^Error: public-shorts-read-unavailable$/)});
 test('no cached result survives a later evidence revocation',async()=>{const f=fixture();assert.ok(await f.reader.getPublicShort('short-1'));f.set('rights',key,{permissionVerified:false,version:2});assert.equal(await f.reader.getPublicShort('short-1'),null)});
 // Run identical operations through both independent policy implementations.
 function parity(){
  const f=fixture();let saved=null,audit=[];
  const reference=createReference({resolvePrincipal:id=>f.read('principal',id),resolveEntity:(type,id,actor)=>f.read('entity',JSON.stringify([type,id,actor])),resolveRights:id=>f.read('rights',id)});
  const service=createPolicy({async transaction(fn){let next=saved?copy(saved):null,events=copy(audit);const out=await fn({readVideo:async id=>next?.id===id?copy(next):null,readEvidence:async(k,v)=>f.read(k,v),insertUnique:async r=>{if(next)return false;next=copy(r);return true},compareAndSet:async(id,v,r)=>{if(next?.id!==id||next.version!==v)return false;next=copy(r);return true},appendAudit:async e=>{events.push(e);return true},assertEvidenceVersions:async refs=>refs.every(r=>f.read(r.kind,r.key)?.version===r.version)});saved=next;audit=events;return out}});
  const both=async(actor,action,v,extra={})=>{
   const a=()=>action==='submit'?reference.submit(actor,{url,associations:links,...extra}):action==='replace-associations'?reference.replaceAssociations(actor,'short-1',v,extra.associations):reference.moderate(actor,'short-1',v,action);
   const b=()=>service.commit(actor,{id:'short-1',action,expectedVersion:v,...(action==='submit'?{url,associations:links}:{}),...extra});
   const result=await Promise.allSettled([Promise.resolve().then(a),b()]);
   assert.equal(result[0].status,result[1].status);
   if(result[0].status==='fulfilled')assert.deepEqual(result[0].value,result[1].value);else assert.equal(result[0].reason.code,result[1].reason.code);
   assert.deepEqual(reference.audit('admin'),audit);return result[0];
  };
  return {both,set:f.set};
 }
 test('policy parity: submit, reject, correct, approve, publish, withdraw',async()=>{const f=parity();for(const [actor,action,v,extra] of [['owner','submit',null],['admin','reject',1],['owner','replace-associations',2,{associations:links}],['admin','approve',3],['admin','publish',4],['admin','withdraw',5]])assert.equal((await f.both(actor,action,v,extra)).status,'fulfilled')});
 test('policy parity: unauthorized moderation, self review and stale version',async()=>{const f=parity();await f.both('owner','submit',null);assert.equal((await f.both('owner','approve',1)).status,'rejected');assert.equal((await f.both('admin','publish',1)).status,'rejected');await f.both('admin','approve',1);assert.equal((await f.both('admin','publish',1)).status,'rejected');const g=parity();g.set('entity',JSON.stringify(['property','p1','admin']),{type:'property',id:'p1',actorId:'admin',portfolio:'Commercial',canonical:true,canAssociate:true,publicEligible:true,version:1});await g.both('admin','submit',null);assert.equal((await g.both('admin','approve',1)).status,'rejected')});
 test('policy parity: stale association, revoked rights and demotion fail without audit',async()=>{const f=parity();await f.both('owner','submit',null);f.set('entity',entityKey,{version:2});assert.equal((await f.both('admin','approve',1)).status,'rejected');f.set('entity',entityKey,{version:1});await f.both('admin','approve',1);f.set('rights',key,{permissionVerified:false,version:2});assert.equal((await f.both('admin','publish',2)).status,'rejected');f.set('principal','owner',{role:'Registered Client',version:2});assert.equal((await f.both('admin','publish',2)).status,'rejected')});
}
registerReadCases(test,assert,createPublicShortsReader,createShortsRepository,createPolicyBackedShortsCommitter);
