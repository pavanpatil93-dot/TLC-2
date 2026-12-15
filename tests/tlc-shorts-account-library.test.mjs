import test from 'node:test';
import assert from 'node:assert/strict';
import {createShortsAccountLibrary} from '../server/tlcShortsAccountLibrary.mjs';
function register(test,assert,create){
 const copy=x=>JSON.parse(JSON.stringify(x));
 const save=(shortId='s1',expectedRevision=0)=>({action:'save',shortId,expectedRevision});
 const prefs=(expectedRevision=0,categories=['property-tour'])=>({action:'set-preferences',expectedRevision,categories,consent:true});
 function fixture(){
  let now=1000,rows=new Map(),tail=Promise.resolve(),fail=false,expireOnWrite=false,conflicts=0;
  const evidence=new Map(),videos=new Map(),key=(k,v)=>JSON.stringify([k,v]),set=(k,v,p)=>evidence.set(key(k,v),{...evidence.get(key(k,v)),...p});
  for(const accountId of ['a','b'])set('principal','account-'+accountId,{accountId,version:1,status:'Active',tokenVerified:true,sessionExpiresAtMs:2000,personalizationConsent:true,consentPurpose:'shorts-personalization',consentRevision:1,consentValidUntilMs:2000,contact:'SECRET'});
  set('principal','owner',{id:'owner',version:1,status:'Active',tokenVerified:true,role:'Property Owner',division:'Commercial'});
  for(const n of [1,2]){
   const shortId='s'+n,contentId=String(100+n),identityKey='facebook:'+contentId;
   videos.set(shortId,{id:shortId,version:3,provider:'facebook',contentId,identityKey,canonicalUrl:'https://www.facebook.com/reel/'+contentId+'/',submitterId:'owner',reviewerId:'admin',reviewStatus:'Approved',publicationStatus:'Published',rightsEvidence:{evidenceId:'rights-'+n,version:1,basis:'Owner Authorized'},associations:[{type:'property',id:'unit-'+n,evidenceVersion:1}]});
   set('rights',identityKey,{identityKey,evidenceId:'rights-'+n,version:1,basis:'Owner Authorized',permissionVerified:true,sourceAvailable:true,shortFormatVerified:true,checkedAtMs:500,validUntilMs:2000,commercialCategory:'property-tour'});
   set('entity',JSON.stringify(['property','unit-'+n,'owner']),{type:'property',id:'unit-'+n,actorId:'owner',portfolio:'Commercial',canonical:true,canAssociate:true,publicEligible:true,publicRef:'listing-'+n,version:1,checkedAtMs:500,validUntilMs:2000,contact:'SECRET'});
  }
  const read=(k,v)=>copy(evidence.get(key(k,v))??null);
  const adapter={transaction(fn){const job=tail.then(async()=>{
   if(fail)throw Error('SECRET');
   if(conflicts>0){conflicts--;const e=Error('serialization-conflict');e.code='serialization-conflict';throw e}
   const staged=new Map(rows);
   const out=await fn({readEvidence:async(k,v)=>read(k,v),readVideo:async id=>copy(videos.get(id)??null),assertEvidenceVersions:async refs=>refs.every(r=>read(r.kind,r.key)?.version===r.version),
    readAccountLibrary:async a=>copy(staged.get(a)??null),
    compareAndSetAccountLibrary:async(a,expected,next)=>{if((staged.get(a)?.revision??0)!==expected)return false;staged.set(a,copy(next));if(expireOnWrite)now=2000;return true}});
   rows=staged;return out;
  });tail=job.catch(()=>{});return job}};
  const opts={clock:()=>now,resolveAccount:async(_tx,c)=>['a','b'].includes(c)?{accountId:c,evidenceKey:'account-'+c,version:1}:null};
  return {service:create(adapter,opts),second:create(adapter,opts),set,videos,time:x=>now=x,rows:()=>rows,fail:()=>fail=true,expire:()=>expireOnWrite=true,conflict:n=>conflicts=n,seed:(a,x)=>rows.set(a,copy(x))};
 }
 test('authenticated empty library defaults to opt-out and no tracking',async()=>{const f=fixture();assert.deepEqual(await f.service.read('a'),{revision:0,items:[],unavailableCount:0,preferences:{enabled:false,categories:[]}});assert.equal(await f.service.read('unknown'),null)});
 test('save uses fresh eligible projection; duplicate at current revision is unchanged',async()=>{const f=fixture();assert.deepEqual(await f.service.mutate(save(),'a'),{status:'updated',revision:1});assert.deepEqual(await f.service.mutate(save('s1',1),'a'),{status:'unchanged',revision:1});const r=await f.service.read('a');assert.equal(r.items.length,1);assert.equal(r.items[0].shortId,'s1');assert.equal(/SECRET|unit-1|account-a/.test(JSON.stringify(r)),false)});
 test('account isolation and forged scope rejected',async()=>{const f=fixture();assert.equal(await f.service.mutate({...save(),accountId:'b'},'a'),null);assert.equal(await f.service.mutate(save(),'unknown'),null);await f.service.mutate(save(),'a');assert.equal((await f.service.read('b')).items.length,0);assert.equal(f.rows().has('b'),false)});
 test('concurrent same-revision writes permit one update and one conflict',async()=>{const f=fixture();const r=await Promise.all([f.service.mutate(save(),'a'),f.second.mutate(save(),'a')]);assert.deepEqual(r.map(x=>x.status).sort(),['conflict','updated']);assert.equal(f.rows().get('a').savedIds.length,1);assert.equal((await f.second.read('a')).revision,1)});
 test('stale writes cannot overwrite newer preference or save revision',async()=>{const f=fixture();await f.service.mutate(save(),'a');assert.deepEqual(await f.second.mutate(prefs(),'a'),{status:'conflict',revision:1});assert.equal((await f.service.read('a')).preferences.enabled,false)});
 test('withdrawal hides saved DTO and prevents adding; remove and clear still available',async()=>{const f=fixture();await f.service.mutate(save(),'a');f.videos.get('s1').publicationStatus='Withdrawn';const r=await f.service.read('a');assert.equal(r.items.length,0);assert.equal(r.unavailableCount,1);assert.equal(await f.service.mutate(save('s1',1),'a'),null);assert.deepEqual(await f.service.mutate({action:'remove',shortId:'s1',expectedRevision:1},'a'),{status:'updated',revision:2});await f.service.mutate(save('s2',2),'a');assert.equal((await f.service.mutate({action:'clear-saves',expectedRevision:3},'a')).status,'updated');assert.equal((await f.service.read('a')).items.length,0)});
 test('personalization requires explicit command and authoritative current consent',async()=>{const f=fixture();assert.equal(await f.service.mutate({...prefs(),consent:false},'a'),null);assert.equal(await f.service.mutate(prefs(0,['residential']),'a'),null);assert.equal(await f.service.mutate(prefs(0,['property-tour','property-tour']),'a'),null);assert.deepEqual(await f.service.mutate(prefs(0,['project-tour','property-tour']),'a'),{status:'updated',revision:1});assert.deepEqual((await f.service.read('a')).preferences,{enabled:true,categories:['project-tour','property-tour']});f.set('principal','account-b',{personalizationConsent:false});assert.equal(await f.service.mutate(prefs(),'b'),null)});
 test('revoked consent suppresses preferences but not saved list; opt-out clears categories',async()=>{const f=fixture();await f.service.mutate(save(),'a');await f.service.mutate(prefs(1),'a');f.set('principal','account-a',{personalizationConsent:false});const r=await f.service.read('a');assert.equal(r.items.length,1);assert.deepEqual(r.preferences,{enabled:false,categories:[]});assert.equal(await f.service.mutate(prefs(2),'a'),null);assert.equal((await f.service.mutate({action:'disable-personalization',expectedRevision:2},'a')).status,'updated');assert.deepEqual(f.rows().get('a').preferences,{enabled:false,categories:[],consentRevision:null})});
 test('new consent revision does not reactivate old stored preferences',async()=>{const f=fixture();await f.service.mutate(prefs(),'a');f.set('principal','account-a',{consentRevision:2});assert.equal((await f.service.read('a')).preferences.enabled,false);assert.equal((await f.service.mutate(prefs(1),'a')).status,'updated');assert.equal((await f.service.read('a')).preferences.enabled,true)});
 test('expired or revoked session blocks reads and writes',async()=>{const f=fixture();await f.service.mutate(save(),'a');f.time(2000);assert.equal(await f.service.read('a'),null);assert.equal(await f.service.mutate({action:'clear-saves',expectedRevision:1},'a'),null);const g=fixture();g.set('principal','account-a',{status:'Suspended',version:2});assert.equal(await g.service.read('a'),null)});
 test('expiry after staged mutation rolls back account state',async()=>{const f=fixture();f.expire();assert.equal(await f.service.mutate(save(),'a'),null);assert.equal(f.rows().size,0)});
 test('bounded library cap and strict state validation',async()=>{const f=fixture();f.seed('a',{revision:1,savedIds:Array.from({length:100},(_,i)=>'x'+i),preferences:{enabled:false,categories:[],consentRevision:null}});assert.deepEqual(await f.service.mutate(save('s1',1),'a'),{status:'limit',revision:1});const g=fixture();g.seed('a',{revision:1,savedIds:['s1','s1'],preferences:{enabled:false,categories:[],consentRevision:null}});await assert.rejects(g.service.read('a'),/^Error: shorts-library-unavailable$/)});
 test('serialization retry is bounded and outages disclose no storage details',async()=>{const f=fixture();f.conflict(2);assert.equal((await f.service.mutate(save(),'a')).status,'updated');const g=fixture();g.conflict(3);await assert.rejects(g.service.mutate(save(),'a'),/^Error: shorts-library-unavailable$/);g.fail();await assert.rejects(g.service.read('a'),/^Error: shorts-library-unavailable$/)});
}
register(test,assert,createShortsAccountLibrary);
