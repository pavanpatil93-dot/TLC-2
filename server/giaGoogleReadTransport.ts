import { createPrivateKey, sign } from 'node:crypto';
import { GIA_SOURCE_SHEET } from './giaStrictEligibility.js';
import { GIA_READ_SCOPE, GIA_REVISION_SCOPE, type GiaAuthenticatedTransport, type GiaReadSession } from './giaMasterSheetEvidence.js';

// Explicit opt-in construction by server owner only. Never reads process.env,
// writes Google resources, follows redirects or accepts caller-selected endpoints.
const tokenUrl='https://oauth2.googleapis.com/token';
const sheets='https://sheets.googleapis.com/v4/spreadsheets/'+GIA_SOURCE_SHEET;
const drive='https://www.googleapis.com/drive/v3/files/'+GIA_SOURCE_SHEET;
const scopes=[GIA_READ_SCOPE,GIA_REVISION_SCOPE];
const titles=new Set(['Commercial Lease Inventory','Commercial Resale Inventory','Commercial Projects']);
const maxBytes=24*1024*1024;
type Fetcher=typeof fetch;
interface Credentials { clientEmail:string; privateKey:string; }
interface Options { fetcher?:Fetcher; now?:()=>number; timeoutMs?:number; }
const fail=()=>new Error('GIA source transport unavailable');
const b64=(x:unknown)=>Buffer.from(JSON.stringify(x)).toString('base64url');
const obj=(x:unknown):x is Record<string,any>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const column=(n:number)=>{let out='';while(n>0){n--;out=String.fromCharCode(65+n%26)+out;n=Math.floor(n/26);}return out;};
function sameRange(actual:unknown,title:string,end:string){
 return actual===title+'!A1:'+end||actual==="'"+title+"'!A1:"+end;
}
export function createGiaGoogleReadTransport(credentials:Credentials,options:Options={}):GiaAuthenticatedTransport {
 const fetcher=options.fetcher??fetch,now=options.now??Date.now;
 const timeout=Number.isFinite(options.timeoutMs)&&options.timeoutMs!>0?Math.min(15000,Math.max(1,Math.floor(options.timeoutMs!))):4000;
 const email=typeof credentials?.clientEmail==='string'?credentials.clientEmail.trim():'';
 let key:ReturnType<typeof createPrivateKey>;
 try{if(!/^[^\s@]+@[^\s@]+\.gserviceaccount\.com$/.test(email))throw fail();key=createPrivateKey(credentials.privateKey);if(key.asymmetricKeyType!=='rsa')throw fail();}catch{throw fail();}
 let cached:{token:string;expires:number}|null=null;
 let refresh:Promise<string>|null=null;
 let tokenEpoch=0;
 async function request(url:string,init:RequestInit,parent:AbortSignal):Promise<Record<string,any>>{
  if(parent.aborted)throw fail();
  const controller=new AbortController();
  const abort=()=>controller.abort();parent.addEventListener('abort',abort,{once:true});
  let timer:ReturnType<typeof setTimeout>;
  const limit=new Promise<never>((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(fail());},timeout);});
  const cancelled=new Promise<never>((_,reject)=>controller.signal.addEventListener('abort',()=>reject(fail()),{once:true}));
  try{
   const work=(async()=>{
    const res=await fetcher(url,{...init,signal:controller.signal,redirect:'error',cache:'no-store'});
    if(!res.ok||res.redirected||controller.signal.aborted||!/^application\/(?:json|[a-z0-9.+-]+\+json)(?:\s*;|$)/i.test(res.headers.get('content-type')??''))throw fail();
    const length=res.headers.get('content-length');if(length&&(!/^\d+$/.test(length)||!Number.isSafeInteger(Number(length))||Number(length)>maxBytes))throw fail();
    if(!res.body)throw fail();
    const reader=res.body.getReader();let size=0;const chunks:Uint8Array[]=[];
    try{for(;;){const part=await reader.read();if(part.done)break;size+=part.value.byteLength;if(size>maxBytes||controller.signal.aborted)throw fail();chunks.push(part.value);}}finally{if(controller.signal.aborted||size>maxBytes)void reader.cancel().catch(()=>{});reader.releaseLock();}
    if(length!==null&&Number(length)!==size&&!(res.headers.get('content-encoding')??'').trim())throw fail();
    const data:unknown=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));if(!obj(data)||Object.prototype.hasOwnProperty.call(data,'error')||controller.signal.aborted)throw fail();return data;
   })();
   return await Promise.race([work,limit,cancelled]);
  }catch{throw fail();}finally{clearTimeout(timer!);parent.removeEventListener('abort',abort);}
 }
 async function exchangeToken(signal:AbortSignal,epoch:number){
  const iat=Math.floor(now()/1000),unsigned=b64({alg:'RS256',typ:'JWT'})+'.'+b64({iss:email,scope:scopes.join(' '),aud:tokenUrl,iat,exp:iat+300});
  const assertion=unsigned+'.'+sign('RSA-SHA256',Buffer.from(unsigned),key).toString('base64url');
  const issuedAt=now();
  const result=await request(tokenUrl,{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion}).toString()},signal);
  if(signal.aborted||epoch!==tokenEpoch||typeof result.access_token!=='string'||! /^[\x21-\x7e]+$/.test(result.access_token)||result.access_token.length>8192||typeof result.token_type!=='string'||result.token_type.toLowerCase()!=='bearer'||typeof result.expires_in!=='number'||!Number.isInteger(result.expires_in)||result.expires_in<=30||result.expires_in>3600)throw fail();
  if(issuedAt+result.expires_in*1000-now()<=30000)throw fail();
  cached={token:result.access_token,expires:issuedAt+result.expires_in*1000};return cached.token;
 }
 async function accessToken(signal:AbortSignal){
  if(signal.aborted)throw fail();
  if(cached&&cached.expires-now()>30000)return cached.token;
  if(!refresh){
   const epoch=tokenEpoch;
   // Independent bounded exchange: cancellation of one waiter must not cancel others.
   const exchange=exchangeToken(new AbortController().signal,epoch);
   const pending=exchange.finally(()=>{if(refresh===pending)refresh=null;});
   refresh=pending;
  }
  const pending=refresh;
  let abort:()=>void=()=>{};
  try{
   const cancelled=new Promise<never>((_,reject)=>{abort=()=>reject(fail());signal.addEventListener('abort',abort,{once:true});if(signal.aborted)abort();});
   return await Promise.race([pending,cancelled]);
  }catch{throw fail();}finally{signal.removeEventListener('abort',abort);}
 }
 function revokeToken(token:string){if(cached?.token===token){cached=null;tokenEpoch++;}}
 return {
  async authenticate(input):Promise<GiaReadSession>{
   if(input.sheetId!==GIA_SOURCE_SHEET||input.scopes.length!==2||new Set(input.scopes).size!==2||!scopes.every(s=>input.scopes.includes(s))||input.signal.aborted)throw fail();
   try{await accessToken(input.signal);}catch{throw fail();}
   const get=async(url:string,signal:AbortSignal)=>{
    let token:string|undefined;
    try{token=await accessToken(signal);return await request(url,{method:'GET',headers:{authorization:'Bearer '+token,accept:'application/json'}},signal);}catch{if(token&&!signal.aborted)revokeToken(token);throw fail();}
   };
   return {
    async metadata(signal){
     const file=await get(drive+'?'+new URLSearchParams({fields:'id,mimeType,trashed,modifiedTime,version',supportsAllDrives:'true'}),signal);
     if(file.id!==GIA_SOURCE_SHEET||file.mimeType!=='application/vnd.google-apps.spreadsheet'||file.trashed!==false||typeof file.modifiedTime!=='string'||!Number.isFinite(Date.parse(file.modifiedTime))||typeof file.version!=='string'||!/^[1-9]\d{0,39}$/.test(file.version))throw fail();
     const meta=await get(sheets+'?'+new URLSearchParams({fields:'spreadsheetId,sheets(properties(title,sheetType,gridProperties(rowCount,columnCount)))',includeGridData:'false'}),signal);
     if(meta.spreadsheetId!==GIA_SOURCE_SHEET||!Array.isArray(meta.sheets))throw fail();
     const grids=meta.sheets.flatMap((entry:unknown)=>{
      if(!obj(entry)||!obj(entry.properties)||typeof entry.properties.title!=='string')throw fail();
      const p=entry.properties;if(!titles.has(p.title))return [];
      if(p.sheetType!=='GRID'||!obj(p.gridProperties)||!Number.isInteger(p.gridProperties.rowCount)||!Number.isInteger(p.gridProperties.columnCount))throw fail();
      return [{title:p.title,rowCount:p.gridProperties.rowCount,columnCount:p.gridProperties.columnCount}];
     });
     return {sheetId:GIA_SOURCE_SHEET,revision:file.modifiedTime,version:file.version,grids};
    },
    async readFullGrid(grid,signal){
     if(!titles.has(grid.title)||!Number.isInteger(grid.rowCount)||grid.rowCount<1||grid.rowCount>50000||!Number.isInteger(grid.columnCount)||grid.columnCount<1||grid.columnCount>128||grid.rowCount*grid.columnCount>2000000)throw fail();
     const end=column(grid.columnCount)+grid.rowCount,range="'"+grid.title+"'!A1:"+end;
     const body=await get(sheets+'/values/'+encodeURIComponent(range)+'?'+new URLSearchParams({majorDimension:'ROWS',valueRenderOption:'FORMATTED_VALUE'}),signal);
     if(!sameRange(body.range,grid.title,end)||body.majorDimension!=='ROWS'||!Array.isArray(body.values)||body.values.length<1||body.values.length>grid.rowCount||body.values.some((row:unknown)=>!Array.isArray(row)||row.length>grid.columnCount||row.some(v=>typeof v!=='string'&&typeof v!=='boolean'&&!(typeof v==='number'&&Number.isFinite(v)))))throw fail();
     return {sheetId:GIA_SOURCE_SHEET,title:grid.title,startRow:1,startColumn:1,endRow:grid.rowCount,endColumn:grid.columnCount,values:body.values,complete:true};
    }
   };
  }
 };
}
