import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import pg from 'pg';
import {createLibraryHttp,createLibrarySessionResolver} from '../server/tlcShortsLibraryHttp.mjs';
import {createShortsAccountLibrary} from '../server/tlcShortsAccountLibrary.mjs';
import {randomUUID} from 'node:crypto';
import {createServer} from 'node:http';
import {createShortsConversionHttp,createShortsSessionResolvers} from '../server/tlcShortsConversionHttp.mjs';
import {createShortsConversionNodeHandler} from '../server/tlcShortsConversionNode.mjs';
import {createAtomicShortsVisitService} from '../server/tlcShortsAtomicVisit.mjs';
import {createPostgresShortsAdapter} from '../server/tlcShortsPostgresAdapter.mjs';
import {createPolicyBackedShortsCommitter} from '../server/tlcShortsModerationPolicy.mjs';
import {createPublicShortsReader} from '../server/tlcShortsPublicRead.mjs';
import {createPublicShortsFeed} from '../server/tlcShortsPublicFeed.mjs';
import {createShortsCursorCodec} from '../server/tlcShortsCursorCodec.mjs';

test('disposable PostgreSQL transaction contract', {skip:process.env.TLC_SHORTS_DISPOSABLE_PG!=='1'}, async t=>{
 const pool=new pg.Pool({host:'127.0.0.1',port:5432,database:'tlc_shorts_ci',user:'shorts_ci',password:'shorts_ci_fixture_only',max:8,connectionTimeoutMillis:5000,ssl:false});
 const key='youtube:AbCdEf123_-',entityKey=JSON.stringify(['property','p1','owner']);
 const a=createPolicyBackedShortsCommitter(createPostgresShortsAdapter(pool)),b=createPolicyBackedShortsCommitter(createPostgresShortsAdapter(pool));
 const sub=(client,id,url='https://youtube.com/shorts/AbCdEf123_-')=>client.commit('owner',{id,action:'submit',expectedVersion:null,url,associations:[{type:'property',id:'p1'}]});
 const act=(client,id,action,expectedVersion)=>client.commit('admin',{id,action,expectedVersion});
 const evidence=async(kind,k,payload)=>pool.query('INSERT INTO tlc_shorts_p1_evidence(kind,evidence_key,version,payload) VALUES ($1,$2,1,$3::jsonb)',[kind,k,JSON.stringify(payload)]);
 const snapshot=async()=>({videos:(await pool.query('SELECT id,version,record FROM tlc_shorts_p1_video ORDER BY id')).rows,audit:(await pool.query('SELECT video_id,version,actor_id,action,occurred_at FROM tlc_shorts_p1_audit ORDER BY version')).rows});
 const raceFailure=e=>/duplicate-video|stale-version|serialization-conflict/.test(e.message);
 try{
  const target=await pool.query('SELECT current_database() AS db,current_user AS usr');assert.deepEqual(target.rows[0],{db:'tlc_shorts_ci',usr:'shorts_ci'});
  await pool.query(await readFile(new URL('./fixtures/tlc-shorts-postgres-fixture.sql',import.meta.url),'utf8'));
  await evidence('principal','owner',{id:'owner',role:'Property Owner',division:'External Portal',status:'Active',tokenVerified:true});
  await evidence('principal','admin',{id:'admin',role:'Admin',division:'Commercial',status:'Active',tokenVerified:true});
  await evidence('entity',entityKey,{type:'property',id:'p1',actorId:'owner',portfolio:'Commercial',canonical:true,canAssociate:true,publicEligible:true});
  await evidence('rights',key,{identityKey:key,evidenceId:'r1',basis:'Owner Authorized',permissionVerified:true,sourceAvailable:true,shortFormatVerified:true});
  let id;
  await t.test('real parallel connections: one canonical duplicate winner',async()=>{
    const results=await Promise.allSettled([sub(a,'s1'),sub(b,'s2','https://youtu.be/AbCdEf123_-?si=x')]);
    assert.equal(results.filter(x=>x.status==='fulfilled').length,1);assert.ok(raceFailure(results.find(x=>x.status==='rejected').reason));
    id=results.find(x=>x.status==='fulfilled').value.id;
    await assert.rejects(sub(b,'s3'),/duplicate-video/);
    const s=await snapshot();assert.equal(s.videos.length,1);assert.equal(s.audit.length,1);assert.ok(s.audit[0].occurred_at instanceof Date);
  });
  await t.test('parallel CAS moderation commits one version',async()=>{
    const results=await Promise.allSettled([act(a,id,'approve',1),act(b,id,'approve',1)]);
    assert.equal(results.filter(x=>x.status==='fulfilled').length,1);assert.ok(raceFailure(results.find(x=>x.status==='rejected').reason));
    await assert.rejects(act(b,id,'approve',1),/stale-version/);
    const s=await snapshot();assert.equal(s.videos[0].version,2);assert.equal(s.audit.length,2);
  });
  await t.test('stale rights and revoked permission reject publication',async()=>{
    await pool.query("UPDATE tlc_shorts_p1_evidence SET version=2,payload=payload||'{\"permissionVerified\":false}'::jsonb WHERE kind='rights' AND evidence_key=$1",[key]);
    await assert.rejects(act(a,id,'publish',2),/rights-unverified/);assert.equal((await snapshot()).videos[0].version,2);
    // Restore fixture only; production revisions must never decrease.
    await pool.query("UPDATE tlc_shorts_p1_evidence SET version=1,payload=payload||'{\"permissionVerified\":true}'::jsonb WHERE kind='rights' AND evidence_key=$1",[key]);
  });
  await t.test('audit constraint failure rolls back the CAS',async()=>{
    await pool.query("ALTER TABLE tlc_shorts_p1_audit ADD CONSTRAINT fixture_deny_publish CHECK(action<>'publish')");
    await assert.rejects(act(a,id,'publish',2),e=>e.code==='23514');
    const s=await snapshot();assert.equal(s.videos[0].version,2);assert.equal(s.audit.length,2);
    await pool.query('ALTER TABLE tlc_shorts_p1_audit DROP CONSTRAINT fixture_deny_publish');
  });
  await t.test('publication and withdrawal persist across independent committers',async()=>{
    await act(b,id,'publish',2);await act(a,id,'withdraw',3);
    const s=await snapshot();assert.equal(s.videos[0].record.publicationStatus,'Withdrawn');assert.deepEqual(s.audit.map(x=>x.action),['submit','approve','publish','withdraw']);
    await assert.rejects(sub(b,'s4'),/duplicate-video/);
  });
  await t.test('evidence read locks block independent revocation until commit',async()=>{
    const client=await pool.connect();try{
      await client.query('BEGIN');await client.query("SELECT version FROM tlc_shorts_p1_evidence WHERE kind='rights' AND evidence_key=$1 FOR SHARE",[key]);
      const other=await pool.connect();try{
        await other.query('BEGIN');await other.query("SET LOCAL lock_timeout='250ms'");
        await assert.rejects(other.query("UPDATE tlc_shorts_p1_evidence SET version=3 WHERE kind='rights' AND evidence_key=$1",[key]),e=>e.code==='55P03');
        await other.query('ROLLBACK');
      }finally{other.release()}
      await client.query('COMMIT');
    }catch(e){await client.query('ROLLBACK');throw e}finally{client.release()}
  });
  await t.test('real database policy rejects injection, unauthorized correction and supports rejected correction',async()=>{
    const cmd={id:'s5',action:'submit',expectedVersion:null,url:'https://facebook.com/reel/123',associations:[{type:'property',id:'p1'}]};
    await assert.rejects(a.commit('owner',{...cmd,reviewStatus:'Approved'}),/invalid-payload/);
    const r=await a.commit('owner',cmd);assert.equal(r.reviewStatus,'Pending Review');
    await act(a,'s5','reject',1);
    await assert.rejects(b.commit('admin',{id:'s5',action:'replace-associations',expectedVersion:2,associations:cmd.associations}),/not-found/);
    const corrected=await b.commit('owner',{id:'s5',action:'replace-associations',expectedVersion:2,associations:cmd.associations});
    assert.equal(corrected.reviewStatus,'Pending Review');assert.equal(corrected.version,3);
    const result=await pool.query('SELECT action FROM tlc_shorts_p1_audit WHERE video_id=$1 ORDER BY version',['s5']);assert.deepEqual(result.rows.map(x=>x.action),['submit','reject','replace-associations']);
  });
  await t.test('public read revalidates rights and commercial eligibility against committed rows without writes',async()=>{
    const now=1000, fresh={checkedAtMs:500,validUntilMs:2000};
    const reader=createPublicShortsReader(createPostgresShortsAdapter(pool),{clock:()=>now});
    assert.equal(await reader.getPublicShort(id),null); // withdrawn
    const igKey='instagram:AbCdEf123_-';
    await evidence('rights',igKey,{identityKey:igKey,evidenceId:'r2',basis:'Owner Authorized',permissionVerified:true,sourceAvailable:true,shortFormatVerified:true,...fresh});
    await pool.query("UPDATE tlc_shorts_p1_evidence SET version=2,payload=payload||$2::jsonb WHERE kind='entity' AND evidence_key=$1",[entityKey,JSON.stringify({...fresh,publicRef:'listing-public-1',privateContact:'SECRET'})]);
    await sub(a,'s6','https://instagram.com/reel/AbCdEf123_-/');
    assert.equal(await reader.getPublicShort('s6'),null);
    await act(a,'s6','approve',1);await act(a,'s6','publish',2);
    const before=await snapshot();
    assert.deepEqual(await reader.getPublicShort('s6'),{shortId:'s6',provider:'instagram',sourceUrl:'https://www.instagram.com/reel/AbCdEf123_-/',associations:[{type:'property',publicRef:'listing-public-1'}]});
    assert.deepEqual(await snapshot(),before);
    await pool.query("UPDATE tlc_shorts_p1_evidence SET version=3,payload=payload||'{\"publicEligible\":false}'::jsonb WHERE kind='entity' AND evidence_key=$1",[entityKey]);
    assert.equal(await reader.getPublicShort('s6'),null);
    // Independent new published record for rights revocation; monotonic fixture revisions.
    await pool.query("UPDATE tlc_shorts_p1_evidence SET version=4,payload=payload||'{\"publicEligible\":true}'::jsonb WHERE kind='entity' AND evidence_key=$1",[entityKey]);
    const fbKey='facebook:456';
    await evidence('rights',fbKey,{identityKey:fbKey,evidenceId:'r3',basis:'Owner Authorized',permissionVerified:true,sourceAvailable:true,shortFormatVerified:true,...fresh});
    await sub(a,'s7','https://facebook.com/reel/456');await act(a,'s7','approve',1);await act(a,'s7','publish',2);
    assert.ok(await reader.getPublicShort('s7'));
    await pool.query("UPDATE tlc_shorts_p1_evidence SET version=2,payload=payload||'{\"permissionVerified\":false}'::jsonb WHERE kind='rights' AND evidence_key=$1",[fbKey]);
    assert.equal(await reader.getPublicShort('s7'),null);
  });
  await t.test('bounded real database feed filters, paginates and rechecks revocation',async()=>{
    const now=1000,fresh={checkedAtMs:500,validUntilMs:2000};
    const reader=createPublicShortsFeed(createPostgresShortsAdapter(pool),createShortsCursorCodec(Buffer.alloc(32,7)),{clock:()=>now});
    for(const [sid,content,category] of [['s8','800','property-tour'],['s9','900','project-tour'],['sA','901','property-tour']]){
      const k='facebook:'+content;
      await evidence('rights',k,{identityKey:k,evidenceId:'r'+content,basis:'Owner Authorized',permissionVerified:true,sourceAvailable:true,shortFormatVerified:true,commercialCategory:category,...fresh});
      await sub(a,sid,'https://facebook.com/reel/'+content);await act(a,sid,'approve',1);await act(a,sid,'publish',2);
    }
    const before=await snapshot();
    const first=await reader.getPage({limit:1,category:'property-tour',associationType:'property',publicRef:'listing-public-1'});
    assert.deepEqual(first.items.map(x=>x.shortId),['s8']);assert.ok(first.nextCursor);assert.deepEqual(await snapshot(),before);
    await pool.query("UPDATE tlc_shorts_p1_evidence SET version=2,payload=payload||'{\"permissionVerified\":false}'::jsonb WHERE kind='rights' AND evidence_key=$1",['facebook:901']);
    const second=await reader.getPage({limit:1,category:'property-tour',associationType:'property',publicRef:'listing-public-1',cursor:first.nextCursor});
    assert.deepEqual(second.items,[]);assert.equal(second.nextCursor,null);
    assert.deepEqual((await reader.getPage({category:'project-tour'})).items.map(x=>x.shortId),['s9']);
  });
  const visitCommand={shortId:'sVisit',association:{type:'property',publicRef:'listing-public-1'},requestKey:'req-visit',contactConsent:true};
  const visitOpts={clock:()=>1000,newReceiptId:randomUUID,resolveRequester:async(_tx,ctx)=>['a','b'].includes(ctx)?{requesterId:ctx,evidenceKey:'visit-'+ctx,version:1,consentRevision:1}:null,resolveReferral:async()=>({status:'verified',brokerId:'broker-v',evidenceKey:'ref-v',version:1})};
  const visitA=createAtomicShortsVisitService(createPostgresShortsAdapter(pool),visitOpts),visitB=createAtomicShortsVisitService(createPostgresShortsAdapter(pool),visitOpts);
  const visitRows=async()=>({visits:(await pool.query('SELECT requester_id,request_key,receipt_id,plan FROM tlc_shorts_p3_visit ORDER BY requester_id,request_key')).rows,audit:(await pool.query('SELECT receipt_id,requester_id,action FROM tlc_shorts_p3_visit_audit ORDER BY receipt_id')).rows});
  await t.test('atomic visit: real concurrent connections yield one durable receipt and audit',async()=>{
    await pool.query("UPDATE tlc_shorts_p1_evidence SET version=5,payload=payload||'{\"siteVisitEligible\":true}'::jsonb WHERE kind='entity' AND evidence_key=$1",[entityKey]);
    const k='facebook:991';
    await evidence('rights',k,{identityKey:k,evidenceId:'visit-rights',basis:'Owner Authorized',permissionVerified:true,sourceAvailable:true,shortFormatVerified:true,checkedAtMs:500,validUntilMs:2000});
    for(const requesterId of ['a','b'])await evidence('principal','visit-'+requesterId,{requesterId,status:'Active',tokenVerified:true,contactConsent:true,consentPurpose:'shorts-site-visit',consentRevision:1,consentValidUntilMs:2000});
    await evidence('principal','ref-v',{brokerId:'broker-v',status:'Active',referralVerified:true});
    await sub(a,'sVisit','https://facebook.com/reel/991');await act(a,'sVisit','approve',1);await act(a,'sVisit','publish',2);
    const results=await Promise.all([visitA.submit(visitCommand,'a'),visitB.submit(visitCommand,'a')]);
    assert.equal(results[0].receiptId,results[1].receiptId);assert.deepEqual(results.map(r=>r.status).sort(),['accepted','replayed']);
    const rows=await visitRows();assert.equal(rows.visits.length,1);assert.equal(rows.audit.length,1);assert.equal(rows.visits[0].plan.referral.brokerId,'broker-v');
  });
  await t.test('atomic visit: receipt replay after new pool and requester isolation',async()=>{
    const freshPool=new pg.Pool({host:'127.0.0.1',port:5432,database:'tlc_shorts_ci',user:'shorts_ci',password:'shorts_ci_fixture_only',max:2,connectionTimeoutMillis:5000,ssl:false});
    try{const service=createAtomicShortsVisitService(createPostgresShortsAdapter(freshPool),visitOpts);const r=await service.submit(visitCommand,'a');assert.equal(r.status,'replayed');const other=await service.submit(visitCommand,'b');assert.notEqual(other.receiptId,r.receiptId);assert.equal((await visitRows()).visits.length,2)}finally{await freshPool.end()}
  });
  await t.test('atomic visit: changed protected referral conflicts and revoked consent prevents replay',async()=>{
    const other=createAtomicShortsVisitService(createPostgresShortsAdapter(pool),{...visitOpts,resolveReferral:async()=>({status:'none'})});
    assert.equal(await other.submit(visitCommand,'a'),null);
    await pool.query("UPDATE tlc_shorts_p1_evidence SET version=2,payload=payload||'{\"contactConsent\":false}'::jsonb WHERE kind='principal' AND evidence_key='visit-a'");
    assert.equal(await visitA.submit(visitCommand,'a'),null);assert.equal((await visitRows()).visits.length,2);
  });
  await t.test('atomic visit: audit constraint rolls back staged receipt',async()=>{
    const before=await visitRows();
    await pool.query("ALTER TABLE tlc_shorts_p3_visit_audit ADD CONSTRAINT fixture_deny_new CHECK(action<>'site-visit-accepted') NOT VALID");
    try{await assert.rejects(visitB.submit({...visitCommand,requestKey:'req-fail'},'b'),/shorts-visit-unavailable/);assert.deepEqual(await visitRows(),before)}
    finally{await pool.query('ALTER TABLE tlc_shorts_p3_visit_audit DROP CONSTRAINT fixture_deny_new')}
  });
  await t.test('atomic visit: revoked rights prevent new visit or replay',async()=>{
    await pool.query("UPDATE tlc_shorts_p1_evidence SET version=2,payload=payload||'{\"permissionVerified\":false}'::jsonb WHERE kind='rights' AND evidence_key='facebook:991'");
    assert.equal(await visitB.submit(visitCommand,'b'),null);assert.equal(await visitB.submit({...visitCommand,requestKey:'req-new'},'b'),null);assert.equal((await visitRows()).audit.length,2);
  });
  await t.test('authenticated loopback concurrent visits and revoked session replay denial',async()=>{
    const k='facebook:992';await evidence('rights',k,{identityKey:k,evidenceId:'http-rights',basis:'Owner Authorized',permissionVerified:true,sourceAvailable:true,shortFormatVerified:true,checkedAtMs:500,validUntilMs:2000});
    await sub(a,'sHttp','https://facebook.com/reel/992');await act(a,'sHttp','approve',1);await act(a,'sHttp','publish',2);
    await evidence('principal','session-b',{kind:'verified-shorts-session',requesterId:'b',transport:'bearer',status:'Active',tokenVerified:true,expiresAtMs:2000,requesterEvidenceKey:'visit-b',requesterVersion:1,consentRevision:1,referral:{status:'verified',brokerId:'broker-v',evidenceKey:'ref-v',version:1}});
    const visit=createAtomicShortsVisitService(createPostgresShortsAdapter(pool),{...createShortsSessionResolvers({clock:()=>1000}),clock:()=>1000,newReceiptId:randomUUID});
    const http=createShortsConversionHttp({authenticate:async({transport,credential})=>credential==='bearer-fixture-token-1'?{transport,sessionKey:'session-b',requesterId:'b',sessionVersion:1}:null,verifyCsrf:async()=>false,visit});
    const server=createServer(createShortsConversionNodeHandler(http));server.requestTimeout=5000;await new Promise(r=>server.listen(0,'127.0.0.1',r));
    try{
     const url='http://127.0.0.1:'+server.address().port+'/api/shorts/conversion/visit';
     const cmd={...visitCommand,shortId:'sHttp',requestKey:'http-race'};
     const send=()=>fetch(url,{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer bearer-fixture-token-1'},body:JSON.stringify(cmd)});
     const before=await visitRows(),responses=await Promise.all([send(),send()]);assert.deepEqual(responses.map(x=>x.status).sort(),[200,201]);
     const receipts=await Promise.all(responses.map(x=>x.json()));assert.equal(receipts[0].receiptId,receipts[1].receiptId);assert.equal((await visitRows()).visits.length,before.visits.length+1);assert.equal((await visitRows()).audit.length,before.audit.length+1);
     await pool.query("UPDATE tlc_shorts_p1_evidence SET version=2,payload=payload||'{\"status\":\"Suspended\"}'::jsonb WHERE kind='principal' AND evidence_key='session-b'");
     const revoked=await send();assert.equal(revoked.status,409);assert.deepEqual(await revoked.json(),{error:'visit-not-available'});assert.equal((await visitRows()).audit.length,before.audit.length+1);
    }finally{await new Promise(r=>server.close(r))}
  });
  // Independent real connections; no application auth or real account IDs.
  const libraryOpts={clock:()=>1000,resolveAccount:async(_tx,ctx)=>['lib-a','lib-b'].includes(ctx)?{accountId:ctx,evidenceKey:ctx,version:1}:null};
  const libraryA=createShortsAccountLibrary(createPostgresShortsAdapter(pool),libraryOpts),libraryB=createShortsAccountLibrary(createPostgresShortsAdapter(pool),libraryOpts);
  const save=(shortId,expectedRevision)=>({action:'save',shortId,expectedRevision});
  const pref=(expectedRevision,categories=['property-tour'])=>({action:'set-preferences',expectedRevision,categories,consent:true});
  const rawLibrary=async accountId=>(await pool.query('SELECT state FROM tlc_shorts_p5_library WHERE account_id=$1',[accountId])).rows[0]?.state??null;
  await t.test('account library: concurrent first insert and duplicate prevention',async()=>{
    for(const accountId of ['lib-a','lib-b'])await evidence('principal',accountId,{accountId,status:'Active',tokenVerified:true,sessionExpiresAtMs:2000,personalizationConsent:true,consentPurpose:'shorts-personalization',consentRevision:1,consentValidUntilMs:2000});
    const fresh={checkedAtMs:500,validUntilMs:2000};
    for(const [sid,content] of [['sLib1','993'],['sLib2','994']]){
      const k='facebook:'+content;await evidence('rights',k,{identityKey:k,evidenceId:'r'+content,basis:'Owner Authorized',permissionVerified:true,sourceAvailable:true,shortFormatVerified:true,commercialCategory:'property-tour',...fresh});
      await sub(a,sid,'https://facebook.com/reel/'+content);await act(a,sid,'approve',1);await act(a,sid,'publish',2);
    }
    const r=await Promise.all([libraryA.mutate(save('sLib1',0),'lib-a'),libraryB.mutate(save('sLib1',0),'lib-a')]);
    assert.deepEqual(r.map(x=>x.status).sort(),['conflict','updated']);assert.deepEqual((await rawLibrary('lib-a')).savedIds,['sLib1']);assert.equal((await libraryA.mutate(save('sLib1',1),'lib-a')).status,'unchanged');
  });
  await t.test('account library: concurrent preference and save CAS, no lost updates',async()=>{
    const r=await Promise.all([libraryA.mutate(pref(1),'lib-a'),libraryB.mutate(save('sLib2',1),'lib-a')]);assert.deepEqual(r.map(x=>x.status).sort(),['conflict','updated']);
    const s=await rawLibrary('lib-a');assert.equal(s.revision,2);
    if(!s.preferences.enabled)assert.equal((await libraryA.mutate(pref(2),'lib-a')).status,'updated');
    else assert.equal((await libraryB.mutate(save('sLib2',2),'lib-a')).status,'updated');
    assert.deepEqual((await rawLibrary('lib-a')).savedIds,['sLib1','sLib2']);assert.equal((await rawLibrary('lib-a')).preferences.enabled,true);
  });
  await t.test('account library: separate account and independent pool persistence',async()=>{
    assert.equal((await libraryB.read('lib-b')).items.length,0);assert.equal(await libraryA.mutate({...save('sLib2',0),accountId:'lib-a'},'lib-b'),null);
    await libraryB.mutate(save('sLib2',0),'lib-b');
    const freshPool=new pg.Pool({host:'127.0.0.1',port:5432,database:'tlc_shorts_ci',user:'shorts_ci',password:'shorts_ci_fixture_only',max:2,connectionTimeoutMillis:5000,ssl:false});
    try{const fresh=createShortsAccountLibrary(createPostgresShortsAdapter(freshPool),libraryOpts);assert.deepEqual((await fresh.read('lib-a')).items.map(x=>x.shortId),['sLib1','sLib2']);assert.deepEqual((await fresh.read('lib-b')).items.map(x=>x.shortId),['sLib2']);assert.equal((await fresh.read('lib-a')).revision,3)}finally{await freshPool.end()}
  });
  await t.test('account library: revoked consent suppresses and explicit purge erases preferences',async()=>{
    await pool.query("UPDATE tlc_shorts_p1_evidence SET version=2,payload=payload||$2::jsonb WHERE kind='principal' AND evidence_key=$1",['lib-a',JSON.stringify({personalizationConsent:false})]);
    const revoked=createShortsAccountLibrary(createPostgresShortsAdapter(pool),{...libraryOpts,resolveAccount:async(_tx,c)=>c==='lib-a'?{accountId:c,evidenceKey:c,version:2}:null});
    assert.equal(await libraryA.read('lib-a'),null);assert.deepEqual((await revoked.read('lib-a')).preferences,{enabled:false,categories:[]});assert.equal(await revoked.mutate(pref(3),'lib-a'),null);
    assert.deepEqual(await revoked.mutate({action:'purge-revoked-preferences',expectedRevision:3},'lib-a'),{status:'updated',revision:4});assert.deepEqual((await rawLibrary('lib-a')).preferences,{enabled:false,categories:[],consentRevision:null});assert.equal((await revoked.read('lib-a')).items.length,2);
  });
  await t.test('account library: constraint failure rolls back aggregate',async()=>{
    const before=await rawLibrary('lib-b');
    await pool.query("ALTER TABLE tlc_shorts_p5_library ADD CONSTRAINT fixture_library_no_update CHECK(revision=1) NOT VALID");
    try{await assert.rejects(libraryB.mutate(save('sLib1',1),'lib-b'),/shorts-library-unavailable/);assert.deepEqual(await rawLibrary('lib-b'),before)}
    finally{await pool.query('ALTER TABLE tlc_shorts_p5_library DROP CONSTRAINT fixture_library_no_update')}
  });
  await t.test('account library: withdrawal hides DTO and clear removes data without revision reset',async()=>{
    await act(a,'sLib2','withdraw',3);
    const r=await libraryB.read('lib-b');assert.equal(r.items.length,0);assert.equal(r.unavailableCount,1);assert.equal(await libraryB.mutate(save('sLib2',1),'lib-b'),null);
    assert.deepEqual(await libraryB.mutate({action:'clear-library',expectedRevision:1},'lib-b'),{status:'updated',revision:2});
    assert.deepEqual(await rawLibrary('lib-b'),{revision:2,savedIds:[],preferences:{enabled:false,categories:[],consentRevision:null}});
    assert.deepEqual(await libraryB.mutate(save('sLib1',0),'lib-b'),{status:'conflict',revision:2});assert.equal((await rawLibrary('lib-a')).savedIds.length,2);
  });
  await t.test('library authenticated loopback: concurrent CAS, account isolation, consent purge and clear',async()=>{
    for(const accountId of ['http-lib-a','http-lib-b']){
     await evidence('principal',accountId,{accountId,status:'Active',tokenVerified:true,sessionExpiresAtMs:2000,personalizationConsent:true,consentPurpose:'shorts-personalization',consentRevision:1,consentValidUntilMs:2000});
     await evidence('principal','session-'+accountId,{kind:'verified-shorts-library-session',accountId,transport:'bearer',status:'Active',tokenVerified:true,expiresAtMs:2000,accountEvidenceKey:accountId,accountVersion:1});
    }
    const library=createShortsAccountLibrary(createPostgresShortsAdapter(pool),{clock:()=>1000,resolveAccount:createLibrarySessionResolver({clock:()=>1000})});
    const http=createLibraryHttp({authenticate:async({transport,credential})=>{const accountId=credential==='bearer-library-fixture-a'?'http-lib-a':credential==='bearer-library-fixture-b'?'http-lib-b':null;return accountId?{transport,accountId,sessionKey:'session-'+accountId,sessionVersion:1}:null},verifyCsrf:async()=>false,library});
    const server=createServer(createShortsConversionNodeHandler(http));server.requestTimeout=5000;await new Promise(r=>server.listen(0,'127.0.0.1',r));
    try{
     const url='http://127.0.0.1:'+server.address().port+'/api/shorts/account-library';
     const h=who=>({'content-type':'application/json',authorization:'Bearer bearer-library-fixture-'+who});
     const read=who=>fetch(url,{headers:h(who)});
     const send=(q,who='a',path='/commands')=>fetch(url+path,{method:'POST',headers:h(who),body:JSON.stringify(q)});
     const rs=await Promise.all([send(save('sLib1',0)),send(save('sLib1',0))]);assert.deepEqual(rs.map(r=>r.status).sort(),[200,409]);
     assert.deepEqual((await (await read('a')).json()).items.map(x=>x.shortId),['sLib1']);assert.deepEqual((await (await read('b')).json()).items,[]);
     assert.equal((await send({...save('sLib1',0),accountId:'http-lib-a'},'b')).status,400);
     assert.equal((await send(pref(1))).status,200);
     await pool.query("UPDATE tlc_shorts_p1_evidence SET version=2,payload=payload||$2::jsonb WHERE kind='principal' AND evidence_key=$1",['http-lib-a',JSON.stringify({personalizationConsent:false})]);
     await pool.query("UPDATE tlc_shorts_p1_evidence SET version=2,payload=payload||$2::jsonb WHERE kind='principal' AND evidence_key=$1",['session-http-lib-a',JSON.stringify({accountVersion:2})]);
     assert.equal((await read('a')).status,403); // stale verified session revision
     // New verified session version is supplied by a new authorized synthetic middleware.
     const http2=createLibraryHttp({authenticate:async({transport,credential})=>credential==='bearer-library-fixture-a'?{transport,accountId:'http-lib-a',sessionKey:'session-http-lib-a',sessionVersion:2}:null,verifyCsrf:async()=>false,library});
     const contextHeaders=h('a');
     const r=await http2.handle({method:'GET',target:'/api/shorts/account-library',headers:contextHeaders});assert.deepEqual(r.body.preferences,{enabled:false,categories:[]});
     const purge=await http2.handle({method:'POST',target:'/api/shorts/account-library/preferences/purge',headers:contextHeaders,body:JSON.stringify({action:'purge-revoked-preferences',expectedRevision:2})});assert.deepEqual(purge.body,{status:'updated',revision:3});
     const clear=await http2.handle({method:'POST',target:'/api/shorts/account-library/clear',headers:contextHeaders,body:JSON.stringify({action:'clear-library',expectedRevision:3})});assert.deepEqual(clear.body,{status:'updated',revision:4});
     assert.deepEqual(await rawLibrary('http-lib-a'),{revision:4,savedIds:[],preferences:{enabled:false,categories:[],consentRevision:null}});
     assert.equal(await rawLibrary('http-lib-b'),null);
    }finally{await new Promise(r=>server.close(r))}
  });
 }finally{await pool.end()}
});
