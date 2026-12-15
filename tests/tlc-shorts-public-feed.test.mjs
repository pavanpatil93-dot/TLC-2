import test from 'node:test';
import assert from 'node:assert/strict';
import {createPublicShortsFeed} from '../server/tlcShortsPublicFeed.mjs';
import {createPublicShortsReader} from '../server/tlcShortsPublicRead.mjs';

function registerFeedTests(test,assert,createFeed,createReader){
 const copy=x=>JSON.parse(JSON.stringify(x));
 function fixture(count=5){
  let now=1000,broken=false,invalidIds=null,expire=false;const records=new Map(),evidence=new Map(),tokens=new Map(),queries=[];
  const put=(kind,k,v)=>evidence.set(JSON.stringify([kind,k]),v);
  const patch=(kind,k,p)=>put(kind,k,{...evidence.get(JSON.stringify([kind,k])),...p});
  const fresh={checkedAtMs:500,validUntilMs:10000};
  put('principal','owner',{id:'owner',status:'Active',tokenVerified:true,role:'Property Owner',division:'Commercial',version:1});
  for(let i=1;i<=count;i++){
   const id='s'+String(i).padStart(3,'0'),contentId=String(i),key='facebook:'+contentId,entityId='p'+i,type=i%2?'property':'project';
   records.set(id,{id,version:3,provider:'facebook',contentId,identityKey:key,canonicalUrl:'https://www.facebook.com/reel/'+contentId+'/',submitterId:'owner',reviewerId:'admin',rightsEvidence:{evidenceId:'r'+i,version:1,basis:'Owner Authorized'},associations:[{type,id:entityId,evidenceVersion:1}],reviewStatus:'Approved',publicationStatus:'Published',privateContact:'SECRET'});
   put('rights',key,{identityKey:key,evidenceId:'r'+i,version:1,basis:'Owner Authorized',permissionVerified:true,sourceAvailable:true,shortFormatVerified:true,commercialCategory:i%2?'property-tour':'project-tour',...fresh});
   put('entity',JSON.stringify([type,entityId,'owner']),{type,id:entityId,actorId:'owner',portfolio:'Commercial',canonical:true,canAssociate:true,publicEligible:true,publicRef:'public-'+i,version:1,...fresh});
  }
  const adapter={async transaction(fn){if(broken)throw Error('SECRET');const out=await fn({
    listCandidateIds:async q=>{queries.push(q);return invalidIds??[...records.keys()].sort().filter(x=>q.after===null||x>q.after).slice(0,q.limit)},
    readVideo:async id=>copy(records.get(id)??null),
    readEvidence:async(k,id)=>copy(evidence.get(JSON.stringify([k,id]))??null),
    assertEvidenceVersions:async refs=>refs.every(r=>evidence.get(JSON.stringify([r.kind,r.key]))?.version===r.version)
   });if(expire)now=10000;return out}};
  // Synthetic opaque token store, not production crypto. Production codec tested separately.
  const codec={seal(x){const token='token-'+(tokens.size+1);tokens.set(token,copy(x));return token},open(x){if(!tokens.has(x))throw Error('bad');return copy(tokens.get(x))}};
  return {feed:createFeed(adapter,codec,{clock:()=>now}),reader:createReader(adapter,{clock:()=>now}),records,patch,queries,setNow:x=>now=x,break:()=>broken=true,invalid:x=>invalidIds=x,expire:()=>expire=true};
 }
 test('ordered pages do not repeat or skip eligible records',async()=>{const f=fixture();const a=await f.feed.getPage({limit:2});const b=await f.feed.getPage({limit:2,cursor:a.nextCursor});const c=await f.feed.getPage({limit:2,cursor:b.nextCursor});assert.deepEqual([...a.items,...b.items,...c.items].map(x=>x.shortId),['s001','s002','s003','s004','s005']);assert.equal(c.nextCursor,null);assert.equal(f.queries[0].limit,65)});
 test('category and association filters are exact and combined',async()=>{const f=fixture();const a=await f.feed.getPage({category:'project-tour',associationType:'project',publicRef:'public-2'});assert.deepEqual(a.items.map(x=>x.shortId),['s002']);assert.equal((await f.feed.getPage({category:'property-tour',associationType:'project'})).items.length,0)});
 test('category is explicit; unknown category not inferred',async()=>{const f=fixture(1);f.patch('rights','facebook:1',{commercialCategory:'unapproved'});assert.equal((await f.feed.getPage()).items[0].category,null);assert.equal((await f.feed.getPage({category:'property-tour'})).items.length,0)});
 test('revoked and withdrawn candidates skipped and later page rechecks current rights',async()=>{const f=fixture();const a=await f.feed.getPage({limit:1});f.patch('rights','facebook:2',{permissionVerified:false,version:2});f.records.get('s003').publicationStatus='Withdrawn';const b=await f.feed.getPage({limit:1,cursor:a.nextCursor});assert.deepEqual(b.items.map(x=>x.shortId),['s004']);assert.equal(await f.reader.getPublicShort('s002'),null)});
 test('empty bounded scan may continue without exposing rejected IDs',async()=>{const f=fixture(70);for(let i=1;i<=64;i++)f.records.get('s'+String(i).padStart(3,'0')).publicationStatus='Withdrawn';const a=await f.feed.getPage({limit:2});assert.equal(a.items.length,0);assert.equal(a.nextCursor,'token-1');const b=await f.feed.getPage({limit:2,cursor:a.nextCursor});assert.deepEqual(b.items.map(x=>x.shortId),['s065','s066'])});
 test('cursor tampering expiry and cross-filter reuse rejected',async()=>{const f=fixture();const a=await f.feed.getPage({limit:1});await assert.rejects(f.feed.getPage({limit:1,cursor:a.nextCursor+'x'}),/invalid-feed-query/);await assert.rejects(f.feed.getPage({limit:1,cursor:a.nextCursor,category:'property-tour'}),/invalid-feed-query/);f.setNow(901000);await assert.rejects(f.feed.getPage({limit:1,cursor:a.nextCursor}),/invalid-feed-query/)});
 test('invalid filters, raw internal identifiers as association lookup, and oversized limits rejected or empty',async()=>{const f=fixture();for(const q of [{limit:0},{limit:21},{limit:1.1},{category:'residential'},{publicRef:'p1'},{associationType:'unit'},{sort:'unsafe'}])await assert.rejects(f.feed.getPage(q),/invalid-feed-query/);assert.equal((await f.feed.getPage({associationType:'property',publicRef:'p1'})).items.length,0)});
 test('safe external link only, exact projection no contacts or raw embed',async()=>{const f=fixture(1);const r=(await f.feed.getPage()).items[0];assert.deepEqual(r.playback,{mode:'external-link',url:'https://www.facebook.com/reel/1/'});assert.equal(/SECRET|submitterId|reviewerId|rightsEvidence|iframe/.test(JSON.stringify(r)),false);assert.deepEqual(Object.keys(r).sort(),['associations','category','playback','provider','shortId','sourceUrl'])});
 test('corrupt duplicate provider content suppressed within page',async()=>{const f=fixture(2);const first=f.records.get('s001');f.records.set('s002',{...copy(first),id:'s002'});assert.deepEqual((await f.feed.getPage()).items.map(x=>x.shortId),['s001'])});
 test('malformed unordered duplicate or over-limit candidate ids fail closed',async()=>{const f=fixture();for(const ids of [['s002','s001'],['s001','s001'],['../x'],Array.from({length:66},(_,i)=>'s'+String(i).padStart(3,'0'))]){f.invalid(ids);await assert.rejects(f.feed.getPage(),/public-shorts-feed-unavailable/)}});
 test('storage outage produces generic error without private details',async()=>{const f=fixture();f.break();await assert.rejects(f.feed.getPage(),/^Error: public-shorts-feed-unavailable$/)});
 test('evidence expires during page commit and items are dropped',async()=>{const f=fixture();f.expire();assert.equal((await f.feed.getPage()).items.length,0)});
 test('empty dataset has no cursor',async()=>{const f=fixture(0);assert.deepEqual(await f.feed.getPage(),{items:[],nextCursor:null})});
}
registerFeedTests(test,assert,createPublicShortsFeed,createPublicShortsReader);
