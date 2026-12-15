import type {ActionLoader,ActionRequest} from './shortsActionController.mjs';
// Fixed same-origin route; no credentials, redirects or cached responses.
export function createShortsActionLoader(fetcher:typeof fetch=fetch):ActionLoader{
 return async(id:string,request:ActionRequest,signal:AbortSignal)=>{
  try{
   const valid=(v:string)=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(v)&&!/\s/.test(v);
   if(!valid(id))throw Error('invalid-id');
   let suffix:string;
   if(request.action==='playback'&&typeof request.consent==='boolean')suffix='playback?consent='+(request.consent?'1':'0');
   else if(request.action==='association'&&['property','project','broker','developer'].includes(request.type)&&valid(request.publicRef))suffix='association?type='+request.type+'&publicRef='+request.publicRef;
   else throw Error('invalid-action');
   const bounded=AbortSignal.any([signal,AbortSignal.timeout(12000)]);
   const r=await fetcher('/api/public/shorts/'+id+'/'+suffix,{method:'GET',credentials:'omit',redirect:'error',cache:'no-store',signal:bounded,headers:{Accept:'application/json'}});
   if(!r.ok||r.redirected||!/^application\/json(?:;|$)/i.test(r.headers.get('content-type')??'')||!/(?:^|,)\s*no-store(?:\s*,|\s*$)/i.test(r.headers.get('cache-control')??''))throw Error('invalid-response');
   const len=r.headers.get('content-length');if(len!==null&&(!/^\d+$/.test(len)||Number(len)>16384))throw Error('too-large');
   const reader=r.body?.getReader();if(!reader)throw Error('missing-body');
   let bytes=0,json='';const decoder=new TextDecoder('utf-8',{fatal:true});
   try{while(true){const x=await reader.read();if(x.done)break;bytes+=x.value.byteLength;if(bytes>16384)throw Error('too-large');json+=decoder.decode(x.value,{stream:true})}json+=decoder.decode()}
   catch(e){void reader.cancel().catch(()=>{});throw e}finally{reader.releaseLock()}
   if(bounded.aborted)throw Error('aborted');return JSON.parse(json);
  }catch{throw Error('shorts-action-unavailable')}
 }
}
