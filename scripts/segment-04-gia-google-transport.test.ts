import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, verify } from 'node:crypto';
import { createGiaGoogleReadTransport } from '../server/giaGoogleReadTransport.js';
import { createGiaMasterSheetEvidenceProvider,GIA_READ_SCOPE,GIA_REVISION_SCOPE } from '../server/giaMasterSheetEvidence.js';
import { GIA_SOURCE_SHEET } from '../server/giaStrictEligibility.js';
import { createTlcApiApp,type TlcServerDeps } from '../server/app.js';

const keys=generateKeyPairSync('rsa',{modulusLength:2048});
const privateKey=keys.privateKey.export({type:'pkcs8',format:'pem'}).toString();
const clientEmail='fixture@synthetic-fixture.iam.gserviceaccount.com';
const scopes=[GIA_READ_SCOPE,GIA_REVISION_SCOPE],canonical='prj-cp-0197';
const tabs=['Commercial Lease Inventory','Commercial Resale Inventory','Commercial Projects'];
const header=['Unit ID','Project ID','Verification Status','Publication Approval','Inventory Status'];
const now0=Date.now(),revision=new Date(now0-60000).toISOString();
const photoBytes=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jS1sAAAAASUVORK5CYII=','base64');
const row:any={id:'fixture-1',propertyCode:'WA-1',sourceRef:tabs[0]+'!R2',projectId:canonical,portfolio:'Commercial',tab:'Off Lease',transactionType:'Lease',propertyType:'Office Space',sourceMissingFromMasterSheet:false,verificationStatus:'Verified',approvalStatus:'Approved',availabilityStatus:'Available',archiveStatus:'Active',projectName:'Gera Imperium Alpha',location:'Kharadi',priceOrRent:40000,rent:40000,carpetAreaSqFt:560,builtUpAreaSqFt:800,images:[],ownerPhone:'PRIVATE_FIXTURE',mediaItems:[{id:'photo',url:'data:image/png;base64,'+photoBytes.toString('base64'),scope:'UNIT',propertyId:'fixture-1',approvedForPublic:true,approvalStatus:'Approved',isCover:true}]};
function mock(options:any={}){
 let now=now0,version='11',tokenCalls=0,driveCalls=0,metaCalls=0,rangeCalls=0;
 const calls:string[]=[];
 const fetcher:any=async(input:string,init:RequestInit)=>{
  const url=new URL(input),method=init.method,headers=new Headers(init.headers);
  calls.push(method+' '+url.hostname+url.pathname);assert.equal(init.redirect,'error');assert.equal(init.cache,'no-store');
  if(options.networkError)throw Error('PRIVATE_FIXTURE upstream detail');
  if(options.hang)await new Promise(resolve=>setTimeout(resolve,80));
  if(url.href==='https://oauth2.googleapis.com/token'){
   tokenCalls++;assert.equal(method,'POST');
   if(options.tokenDelay)await new Promise(resolve=>setTimeout(resolve,options.tokenDelay));
   if(options.badJson)return new Response('{not-json',{headers:{'content-type':'application/json'}});
   if(options.badMime)return new Response('{}',{headers:{'content-type':'text/plain'}});
   const form=new URLSearchParams(String(init.body));assert.equal(form.get('grant_type'),'urn:ietf:params:oauth:grant-type:jwt-bearer');
   const jwt=form.get('assertion')!;const [head,claims,sig]=jwt.split('.');
   assert.equal(JSON.parse(Buffer.from(head,'base64url').toString()).alg,'RS256');
   const payload=JSON.parse(Buffer.from(claims,'base64url').toString());assert.equal(payload.iss,clientEmail);assert.equal(payload.aud,url.href);assert.equal(payload.scope,scopes.join(' '));assert.equal(payload.exp-payload.iat,300);assert.equal(payload.sub,undefined);
   assert.equal(verify('RSA-SHA256',Buffer.from(head+'.'+claims),keys.publicKey,Buffer.from(sig,'base64url')),true);
   return Response.json(options.badToken?{access_token:'PRIVATE_FIXTURE',expires_in:5,token_type:'Bearer'}:{access_token:'synthetic-token-'+tokenCalls,expires_in:120,token_type:'Bearer'});
  }
  assert.equal(method,'GET');assert.match(headers.get('authorization')??'',/^Bearer synthetic-token-/);assert.ok(url.pathname.includes(GIA_SOURCE_SHEET));
  if(options.badApiEnvelope)return Response.json({error:{message:'PRIVATE_FIXTURE'}});
  if(options.apiError)return Response.json({error:'PRIVATE_FIXTURE secret response'},{status:403});
  if(url.hostname==='www.googleapis.com'){
   driveCalls++;
   return Response.json({id:options.wrongDrive?'wrong':GIA_SOURCE_SHEET,mimeType:'application/vnd.google-apps.spreadsheet',trashed:false,modifiedTime:revision,version:options.versionDrift&&driveCalls%2===0?'12':version});
  }
  assert.equal(url.hostname,'sheets.googleapis.com');
  if(!url.pathname.includes('/values/')){
   metaCalls++;
   return Response.json({spreadsheetId:options.wrongSheet?'wrong':GIA_SOURCE_SHEET,sheets:[...tabs,'Residential Rent Inventory'].map(title=>({properties:{title,sheetType:'GRID',gridProperties:{rowCount:100,columnCount:12}}}))});
  }
  rangeCalls++;
  const range=decodeURIComponent(url.pathname.split('/values/')[1]);const title=tabs.find(t=>range==="'"+t+"'!A1:L100");assert.ok(title);assert.equal(url.searchParams.get('majorDimension'),'ROWS');assert.equal(url.searchParams.get('valueRenderOption'),'FORMATTED_VALUE');
  const values=title===tabs[0]?[header,['WA-1','CP-0197','Confirmed / Verified',options.unapproved?'':'Approved for Publication','Available'],[],['OTHER','CP-5000','Availability to Confirm','','Available']]:title===tabs[1]?[header,['SALE-1','CP-2000','Confirmed / Verified','Approved for Publication','Available']]:[['Project ID','Project Name','Location'],['CP-0197','Gera Imperium Alpha','Kharadi']];
  return Response.json({range:options.partial?range.replace('L100','L99'):range,majorDimension:options.columns?'COLUMNS':'ROWS',values});
 };
 const transport=createGiaGoogleReadTransport({clientEmail,privateKey},{fetcher,now:()=>now,timeoutMs:options.timeout??1000});
 const provider=createGiaMasterSheetEvidenceProvider(transport,{now:()=>now,ttlMs:1000,timeoutMs:options.totalTimeout??2000});
 const authenticate=(sheetId=GIA_SOURCE_SHEET,s:string[]=scopes,signal=new AbortController().signal)=>transport.authenticate({sheetId,scopes:s,signal});
 return {transport,provider,authenticate,options,calls,advance:(ms:number)=>now+=ms,version:(v:string)=>version=v,counts:()=>({tokenCalls,driveCalls,metaCalls,rangeCalls})};
}
test('real RS256 signed exchange and authorized complete Google grids produce minimal evidence',async()=>{
 const f=mock(),e=await f.provider();assert.ok(e);assert.equal(e.rows.length,3);assert.equal(e.rows[1].ref,tabs[0]+'!R4');assert.equal(e.rows[2].ref,tabs[1]+'!R2');assert.equal(e.revision,revision);assert.deepEqual(f.counts(),{tokenCalls:1,driveCalls:2,metaCalls:2,rangeCalls:3});assert.ok(f.calls.every(c=>!c.includes('Residential')));
});
test('wrong sheet or elevated scopes rejected before any HTTP request',async()=>{
 const f=mock();await assert.rejects(f.authenticate('other'),/GIA source transport unavailable/);await assert.rejects(f.authenticate(GIA_SOURCE_SHEET,[...scopes,'https://www.googleapis.com/auth/drive']),/GIA source transport unavailable/);assert.equal(f.calls.length,0);
});
test('token expires and refreshes without leaking token into evidence',async()=>{
 const f=mock();assert.ok(await f.provider());f.advance(95000);const e=await f.provider();assert.ok(e);assert.equal(f.counts().tokenCalls,2);assert.doesNotMatch(JSON.stringify(e),/synthetic-token|privateKey/);
});
test('cache still checks Drive version even when modifiedTime is unchanged',async()=>{
 const f=mock();const a=await f.provider();const b=await f.provider();assert.equal(a,b);assert.equal(f.counts().rangeCalls,3);f.version('12');const c=await f.provider();assert.ok(c);assert.notEqual(c,a);assert.equal(f.counts().rangeCalls,6);
});
test('same timestamp with changed Drive version during acquisition fails closed',async()=>assert.equal(await mock({versionDrift:true}).provider(),null));
test('wrong Drive or Sheets identity fails closed',async()=>{for(const o of [{wrongDrive:true},{wrongSheet:true}])assert.equal(await mock(o).provider(),null);});
test('partial returned range or column-major data fails closed',async()=>{for(const o of [{partial:true},{columns:true}])assert.equal(await mock(o).provider(),null);});
test('bad OAuth expiry, HTTP denial and network error sanitized',async()=>{
 for(const o of [{badToken:true},{networkError:true}]){const f=mock(o);await assert.rejects(f.authenticate(),e=>e instanceof Error&&e.message==='GIA source transport unavailable');}
 const f=mock({apiError:true}),s=await f.authenticate();await assert.rejects(s.metadata(new AbortController().signal),e=>e instanceof Error&&e.message==='GIA source transport unavailable');assert.equal(await f.provider(),null);
});
test('timeout bounds ignored-abort mocked fetch and prevents late token caching',async()=>{
 const f=mock({hang:true,timeout:10,totalTimeout:50});assert.equal(await f.provider(),null);f.options.hang=false;assert.ok(await f.provider());await new Promise(resolve=>setTimeout(resolve,100));assert.ok(await f.provider());assert.equal(f.counts().tokenCalls,2);
});
test('invalid service key rejected with sanitized error',()=>{
 assert.throws(()=>createGiaGoogleReadTransport({clientEmail,privateKey:'PRIVATE_FIXTURE'}),e=>e instanceof Error&&e.message==='GIA source transport unavailable');
});
async function expressFixture(t:any,f:ReturnType<typeof mock>,inventory:any[]=[row]){
 const project={id:canonical,officialName:'Gera Imperium Alpha',locality:'Kharadi',division:'Commercial'};
 const enquiries:any[]=[];
 const deps={config:{isProduction:true,isVercel:false,resolvedAllowedOrigins:[]},authService:{},giaSourceEvidence:f.provider,db:{
 isConfigured:()=>true,listProperties:async()=>inventory,listProjects:async()=>[project],applyProjectEdits:async(p:any)=>p,listCentralMedia:async()=>[],getPropertyByIdOrCode:async(id:string)=>inventory.find(p=>p.id===id||p.propertyCode===id)??null,createEnquiry:async(e:any)=>{enquiries.push(e);return e;},recordAuditLog:async()=>{}
 },masterSheet:{isConfigured:()=>false,isAuthorizedSheet:()=>false}} as unknown as TlcServerDeps;
 const server=createTlcApiApp(deps).listen(0,'127.0.0.1');await new Promise<void>((resolve,reject)=>{server.once('listening',resolve);server.once('error',reject);});
 t.after(async()=>{server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));});
 const addr=server.address();if(!addr||typeof addr==='string')throw Error('listener');
 return {enquiries,request:async(path:string,body?:any)=>{const res=await fetch('http://127.0.0.1:'+addr.port+path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:undefined);const ct=res.headers.get('content-type')??'';return {status:res.status,body:ct.includes('json')?await res.json():ct.includes('image')?Buffer.from(await res.arrayBuffer()):await res.text()};}};
}
const direct='/api/public/properties/fixture-1',feed='/api/properties/public',project='/api/public/projects/'+canonical,photo='/api/public/photos/fixture-1/photo',enquiry='/api/enquiries/public';
const body={contactConsent:true,requesterName:'Synthetic Visitor',requesterPhone:'0000000000',propertyId:'fixture-1',kind:'Site Visit'};
test('actual Express consumes signed mocked Google evidence for canonical and alias inventory and enquiry',async t=>{
 const f=mock(),app=await expressFixture(t,f);for(const a of [canonical,'gera-imperium-alpha','gera-imperium-alpha-kharadi']){const res=await app.request('/api/public/projects/'+a);assert.equal(res.status,200);assert.equal(res.body.properties.length,1);assert.doesNotMatch(JSON.stringify(res.body),/PRIVATE_FIXTURE|synthetic-token/);}
 assert.equal((await app.request(direct)).status,200);assert.equal((await app.request(feed)).body.items.length,1);assert.deepEqual((await app.request(photo)).body,photoBytes);assert.equal((await app.request(enquiry,body)).status,201);assert.equal(app.enquiries.length,1);assert.equal(f.counts().tokenCalls,1);
});
test('actual Express revision change to unapproved source revokes direct list photo OG and enquiry',async t=>{
 const f=mock(),app=await expressFixture(t,f);assert.equal((await app.request(direct)).status,200);
 f.version('12');f.options.unapproved=true;
 assert.equal((await app.request(project)).body.properties.length,0);assert.equal((await app.request(direct)).status,404);assert.equal((await app.request(feed)).body.items.length,0);assert.equal((await app.request(photo)).status,404);assert.doesNotMatch((await app.request('/api/og/page/properties/fixture-1')).body,/TLC Verified Listing/);assert.equal((await app.request(enquiry,body)).status,404);assert.equal(app.enquiries.length,0);
});
test('actual Express upstream denial fails closed instead of using old evidence',async t=>{
 const f=mock(),app=await expressFixture(t,f);assert.equal((await app.request(direct)).status,200);f.options.apiError=true;assert.equal((await app.request(direct)).status,404);assert.equal((await app.request(project)).body.properties.length,0);assert.equal((await app.request(enquiry,body)).status,404);assert.equal(app.enquiries.length,0);
});

test('Drive monotonic version rollback remains blocked after explicit invalidation and failure',async()=>{
 const f=mock();assert.ok(await f.provider());f.version('10');assert.equal(await f.provider(),null);
 f.provider.invalidate();assert.equal(await f.provider(),null);f.version('12');assert.ok(await f.provider());
});
test('Drive version compares full decimal precision without Number rounding',async()=>{
 const f=mock();f.version('9007199254740993');assert.ok(await f.provider());f.version('9007199254740992');assert.equal(await f.provider(),null);
 f.version('9007199254740994');assert.ok(await f.provider());
});
test('explicit invalidation discards successful cache without clearing revision floor',async()=>{
 const f=mock();const first=await f.provider();assert.ok(first);f.provider.invalidate();const next=await f.provider();assert.ok(next);assert.notEqual(first,next);assert.equal(f.counts().rangeCalls,6);
});
test('concurrent service-account token acquisition shares one refresh',async()=>{
 const f=mock({tokenDelay:15});
 await Promise.all(Array.from({length:20},()=>f.authenticate()));
 assert.equal(f.counts().tokenCalls,1);
 f.advance(95000);
 await Promise.all(Array.from({length:20},()=>f.authenticate()));
 assert.equal(f.counts().tokenCalls,2);
});
test('cancelled token waiter does not cancel other simultaneous authenticated caller',async()=>{
 const f=mock({tokenDelay:25}),controller=new AbortController();
 const cancelled=f.authenticate(GIA_SOURCE_SHEET,scopes,controller.signal);
 const other=f.authenticate();
 controller.abort();
 await assert.rejects(cancelled,/GIA source transport unavailable/);
 assert.ok(await other);assert.equal(f.counts().tokenCalls,1);
});
test('malformed JSON, wrong MIME and error envelope are sanitized and fail closed',async()=>{
 for(const o of [{badJson:true},{badMime:true},{badApiEnvelope:true}]){const f=mock(o);assert.equal(await f.provider(),null);}
});
test('actual Express rejects rollback to previously approved Drive version',async t=>{
 const f=mock(),app=await expressFixture(t,f);assert.equal((await app.request(direct)).status,200);
 f.version('12');f.options.unapproved=true;assert.equal((await app.request(direct)).status,404);
 f.version('11');f.options.unapproved=false;assert.equal((await app.request(direct)).status,404);
 assert.equal((await app.request(enquiry,body)).status,404);assert.equal(app.enquiries.length,0);
});
