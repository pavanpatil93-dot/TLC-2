import {strict as assert} from 'node:assert';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {ArchiveStatus,AvailabilityStatus,InventoryTab,VerificationStatus,UserRole,type PropertyItem} from '../src/types/tlc.ts';
import type {AuthenticatedPrincipal} from '../server/roles.ts';
import {createAccountSelectionHandler,ACCOUNT_SELECTION_PATH,MAX_SELECTION_BYTES,type ServerSelectionRepository} from '../server/accountSelectionHttp.ts';
import type {SelectionSnapshot,SelectionCodes} from '../src/utils/accountSelections.ts';
let count=0;function eq(a:unknown,b:unknown,n:string){assert.deepEqual(a,b,n);count++;}
const empty=():SelectionCodes=>({favorites:[],shortlist:[],compare:[]});
const a={id:'a',propertyCode:'LO-123',portfolio:'Commercial',tab:InventoryTab.OFFICE_LEASE,transactionType:'Lease',projectName:'Synthetic Office',location:'Kharadi',propertyType:'Office',archiveStatus:ArchiveStatus.ACTIVE,availabilityStatus:AvailabilityStatus.AVAILABLE,verificationStatus:VerificationStatus.VERIFIED,approvalStatus:'Approved',ownerName:'PRIVATE OWNER',ownerPhone:'PRIVATE PHONE',unitNumber:'PRIVATE UNIT',remarks:'PRIVATE NOTES',source:'Master',sourceRef:'Commercial Lease Inventory!R2',priceOrRent:60000,rent:60000,builtUpAreaSqFt:1000,carpetAreaSqFt:700,images:[]} as PropertyItem;
const b={...a,id:'b',propertyCode:'LO-456'};
let inventory=[a,b];
const records=new Map<string,SelectionSnapshot>();
let tail=Promise.resolve(),forceMismatch=false,forceCAS=false,fail=false,wrongOwner=false,txCount=0;
const repo:ServerSelectionRepository={
 async transaction(owner,operation){
   // Disposable synthetic serialized transaction, including rollback and owner scope.
   const prev=tail;let release!:()=>void;tail=new Promise(r=>{release=r;});await prev;
   const before=records.get(owner);let staged=before;
   try{
     txCount++;if(fail)throw Error('PRIVATE DATABASE DETAILS');
     const result=await operation({
       async load(){return wrongOwner?{accountId:'other',version:1,codes:empty()}:staged?structuredClone(staged):null;},
       async inventory(){return structuredClone(inventory);},
       async replace(v,codes){if(forceCAS||(staged?.version??0)!==v)return false;staged={accountId:owner,version:v+(forceMismatch?2:1),codes:structuredClone(codes)};return true;}
     });
     if(staged)records.set(owner,staged);return result;
   }finally{release();}
 }
};
function principal(id:string):AuthenticatedPrincipal{return {id,name:'Synthetic',email:'synthetic@example.invalid',phone:'',role:UserRole.CLIENT,status:'Active',division:'Commercial',authProvider:'email',tokenVerified:true};}
const handler=createAccountSelectionHandler({repository:repo,authenticate:async req=>{
  const token=req.headers.get('authorization');
  if(token==='Bearer A')return principal('A');
  if(token==='Bearer B')return principal('B');
  if(token==='Bearer C')return principal('C');
  if(token==='Bearer suspended')return {...principal('S'),status:'Suspended'};
  if(token==='Bearer guest')return {...principal('GUEST'),role:UserRole.GUEST};
  if(token==='Bearer referral')return principal('REF:broker');
  return null;
},authorizeWrite:async req=>req.headers.get('x-fixture-csrf')==='allowed'});
// Real loopback HTTP using synthetic identities only. Production mounting must
// enforce raw-body handling and adapter auth/CSRF; no external requests.
const server=createServer(async(req,res)=>{
  try{
    const headers=new Headers();for(const [k,v] of Object.entries(req.headers)){if(v!==undefined)headers.set(k,Array.isArray(v)?v.join(','):v);}
    const request=new Request('http://127.0.0.1'+req.url,{method:req.method,headers,...(req.method==='GET'||req.method==='HEAD'?{}:{body:Readable.toWeb(req) as ReadableStream<Uint8Array>,duplex:'half'})} as RequestInit);
    const result=await handler(request);res.writeHead(result.status,Object.fromEntries(result.headers));res.end(await result.text());
  }catch{res.writeHead(500);res.end();}
});
import {Readable} from 'node:stream';
server.listen(0,'127.0.0.1');await once(server,'listening');
const addr=server.address();if(!addr||typeof addr==='string')throw Error('listen failed');
const origin='http://127.0.0.1:'+addr.port;
async function call(method:string,who:string|null,body?:unknown,extra:Record<string,string>={},path=ACCOUNT_SELECTION_PATH,raw=false){
 const headers:Record<string,string>={'x-fixture-csrf':'allowed',...extra};
 if(who)headers.authorization='Bearer '+who;
 if(body!==undefined&&!headers['content-type'])headers['content-type']='application/json';
 const res=await fetch(origin+path,{method,headers,...(body!==undefined?{body:raw?String(body):JSON.stringify(body)}:{})});
 return {status:res.status,headers:res.headers,body:await res.json() as any};
}
const put=(who:string,v:number,codes:SelectionCodes)=>call('PUT',who,{expectedVersion:v,codes});
try{
 let result=await call('GET',null);eq(result.status,401,'anonymous denied');eq(result.headers.get('cache-control')?.includes('no-store'),true,'no store errors');eq(txCount,0,'anonymous no repository');
 eq((await call('GET','suspended')).status,403,'suspended');
 eq((await call('GET','guest')).status,403,'guest');
 eq((await call('GET','referral')).status,403,'referral not owner');
 eq((await call('GET','A',undefined,{},ACCOUNT_SELECTION_PATH+'?accountId=B')).status,400,'query override');
 eq((await call('GET','A',undefined,{},ACCOUNT_SELECTION_PATH+'/B')).status,404,'path override');
 eq((await call('POST','A',{})).status,405,'method');
 result=await call('GET','A');eq(result.body.snapshot,{accountId:'A',version:0,codes:empty()},'empty account');
 eq(result.headers.get('vary'),'Authorization, Cookie','vary credentials');
 eq(result.headers.get('cache-control')?.includes('no-store'),true,'no store success');
 eq((await call('PUT','A',{expectedVersion:0,codes:empty(),accountId:'B'})).status,400,'body owner override');
 eq((await call('PUT','A',{expectedVersion:0,codes:empty()},{'x-fixture-csrf':'denied'})).status,403,'mutation protection');
 eq((await call('PUT','A',{}, {'content-type':'text/plain'})).status,415,'media type');
 eq((await call('PUT','A',{}, {'content-encoding':'gzip'})).status,415,'compressed payload');
 eq((await call('PUT','A','x'.repeat(MAX_SELECTION_BYTES+1),{},ACCOUNT_SELECTION_PATH,true)).status,413,'oversize');
 eq((await call('PUT','A','{"expectedVersion":0,"expectedVersion":1,"codes":{"favorites":[],"shortlist":[],"compare":[]}}',{},ACCOUNT_SELECTION_PATH,true)).status,400,'duplicate key');
 eq((await call('PUT','A','{"expectedVersion":0,"codes":{"favorites":[],"shortlist":[],"compare":[],"compare":[]}}',{},ACCOUNT_SELECTION_PATH,true)).status,400,'nested duplicate');
 eq((await call('PUT','A','{broken',{},ACCOUNT_SELECTION_PATH,true)).status,400,'malformed JSON');
 eq((await put('A',-1,empty())).status,400,'negative version');
 eq((await put('A',0,{...empty(),compare:['lo-123','lo-123']})).status,400,'duplicate codes');
 eq((await put('A',0,{...empty(),compare:['LO-123']})).status,400,'noncanonical code');
 eq((await put('A',0,{...empty(),compare:['lo-1','lo-2','lo-3','lo-4','lo-5']})).status,400,'comparison limit');
 eq((await put('A',0,{...empty(),favorites:['lo-999']})).status,422,'unknown code');
 inventory=[a,{...b,approvalStatus:'Draft'}];eq((await put('A',0,{...empty(),favorites:['lo-456']})).status,422,'unpublished');
 inventory=[a,{...b,portfolio:'Residential'}];eq((await put('A',0,{...empty(),favorites:['lo-456']})).status,422,'residential');
 inventory=[a,{...b,availabilityStatus:AvailabilityStatus.SOLD}];eq((await put('A',0,{...empty(),favorites:['lo-456']})).status,422,'sold');
 inventory=[a,b,{...b,id:'duplicate'}];eq((await put('A',0,{...empty(),favorites:['lo-456']})).status,422,'duplicate code');
 inventory=[a,{...b,priceOrRent:Infinity}];eq((await put('A',0,{...empty(),favorites:['lo-456']})).status,422,'nonfinite price');
 inventory=[a,{...b,rent:61000}];eq((await put('A',0,{...empty(),favorites:['lo-456']})).status,422,'contradictory canonical rent denied');
 inventory=[a,b];result=await put('A',0,{...empty(),favorites:['lo-123'],shortlist:['lo-456']});
 eq(result.status,200,'save');
 eq(result.body.snapshot,{accountId:'A',version:1,codes:{...empty(),favorites:['lo-123'],shortlist:['lo-456']}},'snapshot');
 eq(JSON.stringify(result.body).includes('PRIVATE'),false,'no confidential payload');
 eq((await call('GET','B')).body.snapshot.codes,empty(),'B cannot see A');
 eq((await put('B',0,{...empty(),compare:['lo-456']})).status,200,'B independent write');
 eq((await call('GET','A')).body.snapshot.version,1,'A unchanged');
 eq((await put('A',0,empty())).status,409,'stale version');
 inventory=[b];eq((await put('A',1,{...empty(),favorites:['lo-123']})).status,200,'retain unavailable existing favorite');
 eq((await put('A',2,empty())).status,200,'remove unavailable');
 eq((await put('A',3,{...empty(),favorites:['lo-123']})).status,422,'cannot re-add unavailable');
 inventory=[a,b];
 const concurrent=await Promise.all([put('C',0,{...empty(),shortlist:['lo-123']}),put('C',0,{...empty(),shortlist:['lo-456']})]);
 eq(concurrent.map(x=>x.status).sort(),[200,409],'concurrent CAS one winner');
 eq((await call('GET','C')).body.snapshot.version,1,'single version increment');
 forceCAS=true;eq((await put('A',3,{...empty(),compare:['lo-456']})).status,409,'repository CAS conflict');forceCAS=false;
 forceMismatch=true;eq((await put('A',3,{...empty(),compare:['lo-456']})).status,503,'readback mismatch fails');forceMismatch=false;
 eq((await call('GET','A')).body.snapshot.version,3,'rollback preserved version');
 eq((await call('GET','A')).body.snapshot.codes,empty(),'rollback preserved codes');
 wrongOwner=true;eq((await call('GET','A')).status,503,'wrong repository owner');wrongOwner=false;
 fail=true;result=await call('GET','A');eq(result.status,503,'repository failure');eq(JSON.stringify(result.body).includes('PRIVATE'),false,'sanitized failure');fail=false;
 eq((await call('GET','B')).body.snapshot.codes.compare,['lo-456'],'B intact');
 // Stream without Content-Length: limit applies to actual bytes.
 const stream=new ReadableStream({start(controller){controller.enqueue(new Uint8Array(MAX_SELECTION_BYTES+1));controller.close();}});
 const streamed=await fetch(origin+ACCOUNT_SELECTION_PATH,{method:'PUT',headers:{authorization:'Bearer A','x-fixture-csrf':'allowed','content-type':'application/json'},body:stream,duplex:'half'} as RequestInit);
 eq(streamed.status,413,'chunked oversized body');
 const invalidUtf=await fetch(origin+ACCOUNT_SELECTION_PATH,{method:'PUT',headers:{authorization:'Bearer A','x-fixture-csrf':'allowed','content-type':'application/json'},body:new Uint8Array([0xff,0xfe])});
 eq(invalidUtf.status,400,'invalid UTF8');
 console.log(`${count} account selection HTTP assertions passed`);
}finally{server.closeAllConnections();server.close();}
