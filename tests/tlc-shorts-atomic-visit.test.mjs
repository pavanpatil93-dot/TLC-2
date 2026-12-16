import test from 'node:test';
import assert from 'node:assert/strict';
import {createAtomicShortsVisitService} from '../server/tlcShortsAtomicVisit.mjs';
function register(test,assert,create){
 const cp=x=>JSON.parse(JSON.stringify(x)),q={shortId:'s1',association:{type:'property',publicRef:'listing-public'},requestKey:'req1',contactConsent:true};
 function fixture(){
  let now=1000,seq=0,rows=new Map(),audit=[],tail=Promise.resolve(),failAudit=false,expireOnInsert=false,conflicts=0;
  const m=new Map(),key=(k,v)=>JSON.stringify([k,v]),set=(k,v,p)=>m.set(key(k,v),{...m.get(key(k,v)),...p}),read=(k,v)=>cp(m.get(key(k,v))??null);
  const record={id:'s1',version:3,provider:'facebook',contentId:'123',identityKey:'facebook:123',canonicalUrl:'https://www.facebook.com/reel/123/',submitterId:'owner',reviewerId:'admin',reviewStatus:'Approved',publicationStatus:'Published',rightsEvidence:{evidenceId:'r1',version:1,basis:'Owner Authorized'},associations:[{type:'property',id:'p1',evidenceVersion:1},{type:'project',id:'p2',evidenceVersion:1}]};
  const fresh={checkedAtMs:500,validUntilMs:2000};
  set('principal','owner',{id:'owner',role:'Property Owner',division:'Commercial',tokenVerified:true,status:'Active',version:1});
  for(const [requesterId,evidenceKey] of [['a','ra'],['b','rb']])set('principal',evidenceKey,{requesterId,status:'Active',tokenVerified:true,contactConsent:true,consentPurpose:'shorts-site-visit',consentRevision:1,consentValidUntilMs:2000,version:1});
  set('principal','ref',{brokerId:'broker',status:'Active',referralVerified:true,version:1});
  set('rights','facebook:123',{identityKey:'facebook:123',evidenceId:'r1',basis:'Owner Authorized',permissionVerified:true,sourceAvailable:true,shortFormatVerified:true,version:1,...fresh});
  for(const [type,id,publicRef] of [['property','p1','listing-public'],['project','p2','project-public']])set('entity',JSON.stringify([type,id,'owner']),{type,id,actorId:'owner',portfolio:'Commercial',canonical:true,canAssociate:true,publicEligible:true,siteVisitEligible:true,publicRef,version:1,...fresh});
  let referral={status:'verified',brokerId:'broker',evidenceKey:'ref',version:1};
  const adapter={transaction(fn){const job=tail.then(async()=>{
   if(conflicts>0){conflicts--;const e=Error('serialization-conflict');e.code='serialization-conflict';throw e}
   const staged=new Map(rows),events=[...audit];
   const out=await fn({readVideo:async id=>id==='s1'?cp(record):null,readEvidence:async(k,v)=>read(k,v),assertEvidenceVersions:async refs=>refs.every(r=>read(r.kind,r.key)?.version===r.version),
    readVisitReceipt:async(a,b)=>cp(staged.get(JSON.stringify([a,b]))??null),
    insertVisitReceipt:async r=>{const k=JSON.stringify([r.requesterId,r.requestKey]);if(staged.has(k))return false;staged.set(k,cp(r));if(expireOnInsert)now=2000;return true},
    appendVisitAudit:async e=>{if(failAudit)return false;events.push(cp(e));return true}});
   rows=staged;audit=events;return out;
  });tail=job.catch(()=>{});return job}};
  const opts={clock:()=>now,resolveRequester:async(_tx,ctx)=>['a','b'].includes(ctx)?{requesterId:ctx,evidenceKey:'r'+ctx,version:1,consentRevision:1}:null,resolveReferral:async()=>referral,newReceiptId:()=> 'receipt-'+(++seq)};
  return {a:create(adapter,opts),b:create(adapter,opts),restart:()=>create(adapter,opts),set,record,rows:()=>[...rows.values()],audit:()=>audit,ref:x=>referral=x,fail:()=>failAudit=true,expire:()=>expireOnInsert=true,conflict:n=>conflicts=n};
 }
 test('same requester concurrent retry creates one receipt and audit',async()=>{const f=fixture(),r=await Promise.all([f.a.submit(q,'a'),f.b.submit(q,'a')]);assert.equal(r[0].receiptId,r[1].receiptId);assert.deepEqual(r.map(x=>x.status).sort(),['accepted','replayed']);assert.equal(f.rows().length,1);assert.equal(f.audit().length,1)});
 test('different requester same key stays isolated; replay survives new service',async()=>{const f=fixture(),a=await f.a.submit(q,'a'),b=await f.b.submit(q,'b');assert.equal(a.receiptId===b.receiptId,false);assert.deepEqual(await f.restart().submit(q,'a'),{receiptId:a.receiptId,status:'replayed'})});
 test('changed target or protected attribution with same request key fails',async()=>{const f=fixture();await f.a.submit(q,'a');assert.equal(await f.a.submit({...q,association:{type:'project',publicRef:'project-public'}},'a'),null);f.ref({status:'none'});assert.equal(await f.a.submit(q,'a'),null);assert.equal(f.audit().length,1)});
 test('spoofed fields, no consent and unverified scope rejected',async()=>{const f=fixture();for(const x of [{...q,requesterId:'a'},{...q,brokerId:'fake'},{...q,contactConsent:false},{...q,association:{...q.association,entityId:'p1'}}])assert.equal(await f.a.submit(x,'a'),null);assert.equal(await f.a.submit(q,'unknown'),null);assert.equal(f.rows().length,0)});
 test('revoked consent or requester cannot replay receipt',async()=>{const f=fixture();await f.a.submit(q,'a');f.set('principal','ra',{contactConsent:false,version:2});assert.equal(await f.a.submit(q,'a'),null);assert.equal(f.rows().length,1)});
 test('revoked rights, referral, or entity prevent fresh acceptance and replay',async()=>{for(const change of [f=>f.set('rights','facebook:123',{permissionVerified:false,version:2}),f=>f.set('principal','ref',{status:'Suspended',version:2}),f=>f.set('entity',JSON.stringify(['property','p1','owner']),{siteVisitEligible:false,version:2})]){const f=fixture();await f.a.submit(q,'a');change(f);assert.equal(await f.a.submit(q,'a'),null);assert.equal(await f.a.submit({...q,requestKey:'req2'},'a'),null);assert.equal(f.rows().length,1)}});
 test('audit failure rolls back receipt and plan',async()=>{const f=fixture();f.fail();await assert.rejects(f.a.submit(q,'a'),/shorts-visit-unavailable/);assert.equal(f.rows().length,0);assert.equal(f.audit().length,0)});
 test('expiry between insert and commit rolls back',async()=>{const f=fixture();f.expire();assert.equal(await f.a.submit(q,'a'),null);assert.equal(f.rows().length,0);assert.equal(f.audit().length,0)});
 test('bounded serialization retries re-plan and receipt excludes private fields',async()=>{const f=fixture();f.conflict(2);const r=await f.a.submit(q,'a');assert.deepEqual(Object.keys(r).sort(),['receiptId','status']);assert.equal(f.rows().length,1);const g=fixture();g.conflict(5);await assert.rejects(g.a.submit(q,'a'),/shorts-visit-unavailable/);assert.equal(g.rows().length,0)});
}
register(test,assert,createAtomicShortsVisitService);
