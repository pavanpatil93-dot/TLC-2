import type {BoundSyncTransport} from '../../src/utils/crmSyncCoordinator';
import type {SyncSession,SyncDispatch,SyncOutcome} from '../../src/utils/crmSyncOutbox';
import {assertUniqueJsonMembers} from '../../server/crmStrictJson';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** Loopback-only prototype; credential supplied by synthetic verified-session fixture.
 * No redirects, cookies, global token lookup, logging or persistent credentials.
 */
export function sessionHttpTransport(root:string,session:SyncSession,token:string,
  isCurrent:(session:Readonly<SyncSession>)=>boolean,timeoutMs=5000):BoundSyncTransport{
  const url=new URL(root);
  if(url.protocol!=='http:'||url.hostname!=='127.0.0.1'||!url.port||url.pathname!=='/crm'||url.username||url.password||url.search||url.hash||
    !/^[A-Za-z0-9_-]{1,256}$/.test(token)||!Number.isInteger(timeoutMs)||timeoutMs<10||timeoutMs>15000)throw Error('INVALID_TEST_TRANSPORT');
  const captured=Object.freeze({...session});
  async function call(method:string,path:string,body:unknown,signal:AbortSignal){
    if(!isCurrent(captured)||signal.aborted)throw Error('SESSION_CHANGED');
    const combined=AbortSignal.any([signal,AbortSignal.timeout(timeoutMs)]);
    try{
      const response=await fetch(url.origin+url.pathname+path,{method,body:body===undefined?undefined:JSON.stringify(body),
        headers:{Authorization:'Bearer '+token,Accept:'application/json',...(body===undefined?{}:{'Content-Type':'application/json'})},
        cache:'no-store',redirect:'error',credentials:'omit',signal:combined});
      if(!isCurrent(captured)||combined.aborted)throw Error('SESSION_CHANGED');
      if(!response.headers.get('cache-control')?.toLowerCase().split(',').map(v=>v.trim()).includes('no-store')||
        !response.headers.get('content-type')?.toLowerCase().startsWith('application/json'))throw Error('INVALID_HTTP_RESPONSE');
      const reader=response.body?.getReader();
      if(!reader)throw Error('INVALID_HTTP_RESPONSE');
      const chunks:Uint8Array[]=[];let total=0;
      try{
        for(;;){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>1024*1024)throw Error('RESPONSE_LIMIT');chunks.push(value);}
      }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
      const raw=new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks));
      assertUniqueJsonMembers(raw);
      if(!isCurrent(captured)||combined.aborted)throw Error('SESSION_CHANGED');
      return {status:response.status,body:JSON.parse(raw) as unknown};
    }catch{throw Error('HTTP_OUTCOME_UNCERTAIN');}
  }
  return Object.freeze({session:captured,async send(d:SyncDispatch,signal:AbortSignal):Promise<SyncOutcome>{
    if(d.accountId!==captured.accountId||d.epoch!==captured.epoch||
      !(d.method==='POST'&&d.path==='/requirements'||d.method==='PATCH'&&d.path.startsWith('/requirements/')&&UUID.test(d.path.slice('/requirements/'.length))))throw Error('SESSION_MISMATCH');
    try{return {kind:'http',...await call(d.method,d.path,d.body,signal)};}catch{return {kind:'network-error'};}
  },async readRequirement(id:string,signal:AbortSignal){
    if(!UUID.test(id))throw Error('INVALID_REQUIREMENT_ID');
    return call('GET','/requirements/'+id,undefined,signal);
  }});
}
