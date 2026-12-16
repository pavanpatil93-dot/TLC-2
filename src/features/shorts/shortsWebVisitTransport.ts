import {shortsVisitPath,type ShortsVisitCommand} from './shortsVisitContract';
import type {VisitSubmit,VisitOutcome} from './shortsVisitController.mjs';
export function createShortsWebVisitTransport(fetcher:typeof fetch=fetch):VisitSubmit{
 const uncertain:VisitOutcome={kind:'uncertain'},blocked:VisitOutcome={kind:'blocked'};
 const id=(x:unknown):x is string=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(x)&&!/\s/.test(x);
 return async(q:ShortsVisitCommand,csrfToken:string,signal:AbortSignal)=>{
  try{
   if(!q||!id(q.shortId)||!id(q.requestKey)||q.contactConsent!==true||!q.association||!['property','project'].includes(q.association.type)||!id(q.association.publicRef)||typeof csrfToken!=='string'||!/^[A-Za-z0-9_.~-]{16,2048}$/.test(csrfToken)||/\s/.test(csrfToken))return blocked;
   if(signal.aborted||(typeof navigator!=='undefined'&&navigator.onLine===false))return uncertain;
   const body=JSON.stringify({shortId:q.shortId,association:{type:q.association.type,publicRef:q.association.publicRef},requestKey:q.requestKey,contactConsent:true});
   const bounded=AbortSignal.any([signal,AbortSignal.timeout(12000)]);
   const r=await fetcher(shortsVisitPath,{method:'POST',credentials:'same-origin',redirect:'error',cache:'no-store',headers:{'content-type':'application/json',Accept:'application/json','x-csrf-token':csrfToken},body,signal:bounded});
   if(r.redirected||bounded.aborted||!/^application\/json(?:;|$)/i.test(r.headers.get('content-type')??'')||!/(?:^|,)\s*no-store(?:\s*,|\s*$)/i.test(r.headers.get('cache-control')??''))return uncertain;
   if([400,401,403,404,405,409,413].includes(r.status))return blocked;
   if(r.status!==200&&r.status!==201)return uncertain;
   const len=r.headers.get('content-length');if(len!==null&&(!/^\d+$/.test(len)||Number(len)>8192))return uncertain;
   const reader=r.body?.getReader();if(!reader)return uncertain;
   let bytes=0,json='';const decoder=new TextDecoder('utf-8',{fatal:true});
   try{while(true){const x=await reader.read();if(x.done)break;bytes+=x.value.byteLength;if(bytes>8192)throw Error('size');json+=decoder.decode(x.value,{stream:true})}json+=decoder.decode()}
   catch{void reader.cancel().catch(()=>{});return uncertain}finally{reader.releaseLock()}
   if(bounded.aborted)return uncertain;
   const raw=JSON.parse(json);
   if(!id(raw?.receiptId)||raw.status!==(r.status===201?'accepted':'replayed'))return uncertain;
   return {kind:'receipt',receipt:{receiptId:raw.receiptId,status:raw.status}};
  }catch{return uncertain}
 }
}
