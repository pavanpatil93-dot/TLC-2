import test from 'node:test';
import assert from 'node:assert/strict';
import {createShortsPublicActions} from '../server/tlcShortsPublicActions.mjs';

function registerActionTests(test,assert,create){
  const copy=x=>JSON.parse(JSON.stringify(x));
  function fixture(provider='youtube'){
    const contentId=provider==='facebook'?'123':'AbCdEf123_-',identityKey=provider+':'+contentId;
    const canonicalUrl=provider==='youtube'?'https://www.youtube.com/watch?v='+contentId:provider==='instagram'?'https://www.instagram.com/reel/'+contentId+'/':'https://www.facebook.com/reel/'+contentId+'/';
    let now=1000,fail=false,expire=false,conflict=false;const evidence=new Map(),writes=[];
    const key=(kind,k)=>JSON.stringify([kind,k]),set=(kind,k,p)=>evidence.set(key(kind,k),{...evidence.get(key(kind,k)),...p});
    const record={id:'s1',provider,contentId,identityKey,canonicalUrl,version:3,submitterId:'owner-private',reviewerId:'admin-private',reviewStatus:'Approved',publicationStatus:'Published',rightsEvidence:{evidenceId:'r1',version:1,basis:'Owner Authorized'},associations:[]};
    const fresh={checkedAtMs:500,validUntilMs:2000};
    set('principal',record.submitterId,{id:record.submitterId,role:'Property Owner',division:'Commercial',status:'Active',tokenVerified:true,version:1});
    set('rights',identityKey,{identityKey,evidenceId:'r1',version:1,basis:'Owner Authorized',permissionVerified:true,sourceAvailable:true,shortFormatVerified:true,embedPermissionVerified:true,embedAvailable:true,...fresh,privateContact:'SECRET'});
    for(const type of ['property','project','broker','developer']){
      const id=type+'-private',publicRef=type+'-public',entityKey=JSON.stringify([type,id,record.submitterId]);
      record.associations.push({type,id,evidenceVersion:1});
      set('entity',entityKey,{type,id,actorId:record.submitterId,portfolio:'Commercial',canonical:true,canAssociate:true,publicEligible:true,publicRef,publicRouteVerified:true,publicRouteSlug:type==='property'?'tlc-lease-001':'prj-cp-001',version:1,...fresh,contact:'SECRET'});
    }
    const read=(kind,k)=>copy(evidence.get(key(kind,k))??null);
    const adapter={async transaction(fn){if(fail)throw Error('SECRET storage');const result=await fn({readVideo:async id=>id===record.id?copy(record):null,readEvidence:async(k,v)=>read(k,v),assertEvidenceVersions:async refs=>!conflict&&refs.every(r=>read(r.kind,r.key)?.version===r.version),insertUnique:()=>writes.push('write')});if(expire)now=2000;return result}};
    return {service:create(adapter,{clock:()=>now}),record,identityKey,set,entity:(type,p)=>set('entity',JSON.stringify([type,type+'-private',record.submitterId]),p),setNow:x=>now=x,fail:()=>fail=true,expire:()=>expire=true,conflict:()=>conflict=true,writes};
  }
  const select=type=>({type,publicRef:type+'-public'});
  test('external fallback default and no provider HTML or private fields',async()=>{const f=fixture(),r=await f.service.resolvePlayback('s1');assert.deepEqual(r,{mode:'external-link',provider:'youtube',url:f.record.canonicalUrl});assert.equal(JSON.stringify(r).includes('SECRET'),false);assert.equal(f.writes.length,0)});
  test('YouTube descriptor requires explicit consent and current verified embed evidence',async()=>{const f=fixture();assert.deepEqual(await f.service.resolvePlayback('s1',{consent:true}),{mode:'consent-gated-youtube-embed',provider:'youtube',embedUrl:'https://www.youtube-nocookie.com/embed/AbCdEf123_-',fallbackUrl:f.record.canonicalUrl});assert.equal((await f.service.resolvePlayback('s1',{consent:'true'})).mode,'external-link');f.set('rights',f.identityKey,{embedPermissionVerified:false});assert.equal((await f.service.resolvePlayback('s1',{consent:true})).mode,'external-link')});
  test('embed unavailable and missing evidence use original canonical fallback',async()=>{const f=fixture();f.set('rights',f.identityKey,{embedAvailable:false});assert.equal((await f.service.resolvePlayback('s1',{consent:true})).mode,'external-link');f.set('rights',f.identityKey,{embedAvailable:undefined});assert.equal((await f.service.resolvePlayback('s1',{consent:true})).mode,'external-link')});
  test('Instagram and Facebook never generate unverified embed descriptors',async()=>{for(const provider of ['instagram','facebook']){const f=fixture(provider);assert.deepEqual(await f.service.resolvePlayback('s1',{consent:true}),{mode:'external-link',provider,url:f.record.canonicalUrl})}});
  test('revoked rights, withdrawal and suspended submitter stop all actions',async()=>{for(const change of [f=>f.set('rights',f.identityKey,{permissionVerified:false,version:2}),f=>f.record.publicationStatus='Withdrawn',f=>f.set('principal',f.record.submitterId,{status:'Suspended',version:2})]){const f=fixture();change(f);assert.equal(await f.service.resolvePlayback('s1',{consent:true}),null);assert.equal(await f.service.resolveAssociation('s1',select('property')),null)}});
  test('property and project paths derived only from verified route evidence',async()=>{const f=fixture();assert.deepEqual(await f.service.resolveAssociation('s1',select('property')),{kind:'canonical-path',type:'property',publicRef:'property-public',path:'/properties/tlc-lease-001'});assert.deepEqual(await f.service.resolveAssociation('s1',select('project')),{kind:'canonical-path',type:'project',publicRef:'project-public',path:'/projects/prj-cp-001'});assert.equal(f.writes.length,0)});
  test('broker and developer return typed public reference without invented route',async()=>{const f=fixture();for(const type of ['broker','developer'])assert.deepEqual(await f.service.resolveAssociation('s1',select(type)),{kind:'public-reference',type,publicRef:type+'-public'})});
  test('foreign, private or extra selection fields fail closed',async()=>{const f=fixture();for(const selection of [{type:'property',publicRef:'other'},{type:'property',publicRef:'property-private'},{type:'property',publicRef:'property-public',path:'/admin'},{type:'unit',publicRef:'property-public'}])assert.equal(await f.service.resolveAssociation('s1',selection),null)});
  test('unsafe or unverified slugs have no internal-ID fallback',async()=>{for(const slug of ['../admin','https://evil.test','//evil.test','x?ref=secret','x%2fadmin','owner-private','UPPERCASE','x\n',undefined]){const f=fixture();f.entity('property',{publicRouteSlug:slug});assert.equal(await f.service.resolveAssociation('s1',select('property')),null)}const f=fixture();f.entity('property',{publicRouteVerified:false});assert.equal(await f.service.resolveAssociation('s1',select('property')),null)});
  test('association revocation or evidence version changes suppress actions',async()=>{const f=fixture();assert.ok(await f.service.resolveAssociation('s1',select('property')));f.entity('property',{publicEligible:false,version:2});assert.equal(await f.service.resolveAssociation('s1',select('property')),null);assert.equal(await f.service.resolvePlayback('s1'),null)});
  test('freshness expiry at commit and read conflicts fail closed',async()=>{const f=fixture();f.expire();assert.equal(await f.service.resolvePlayback('s1',{consent:true}),null);const g=fixture();g.conflict();assert.equal(await g.service.resolveAssociation('s1',select('project')),null)});
  test('generic error does not expose storage details, invalid ID avoids read',async()=>{const f=fixture();f.fail();assert.equal(await f.service.resolvePlayback('../s1'),null);await assert.rejects(f.service.resolvePlayback('s1'),/^Error: public-shorts-action-unavailable$/)});
  test('corrupt stored canonical source cannot be played',async()=>{const f=fixture();f.record.canonicalUrl='https://www.youtube.com/watch?v=AbCdEf123_-&autoplay=1';assert.equal(await f.service.resolvePlayback('s1',{consent:true}),null)});
}
registerActionTests(test,assert,createShortsPublicActions);
