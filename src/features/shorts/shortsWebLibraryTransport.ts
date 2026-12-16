import {libraryPath,libraryCommandPath,type LibraryCommand,type LibraryMutation} from './shortsLibraryContract';
import {validateLibrarySnapshot,type LibraryTransport} from './shortsLibraryController.mjs';
export function createShortsWebLibraryTransport(fetcher:typeof fetch=fetch):LibraryTransport{
 async function request(command:LibraryCommand|null,csrf:string,signal:AbortSignal){
  if(!/^[A-Za-z0-9_.~-]{16,2048}$/.test(csrf)||/\s/.test(csrf)||signal.aborted||(typeof navigator!=='undefined'&&navigator.onLine===false))throw Error('library-unavailable');
  const body=command?JSON.stringify(command):undefined;
  if(body&&body.length>4096)throw Error('library-unavailable');
  const bounded=AbortSignal.any([signal,AbortSignal.timeout(12000)]);
  const r=await fetcher(command?libraryCommandPath(command):libraryPath,{method:command?'POST':'GET',credentials:'same-origin',redirect:'error',cache:'no-store',headers:{Accept:'application/json','x-csrf-token':csrf,...(command?{'content-type':'application/json'}:{})},body,signal:bounded});
  if(r.redirected||bounded.aborted||!/^application\/json(?:;|$)/i.test(r.headers.get('content-type')??'')||!/(?:^|,)\s*no-store(?:\s*,|\s*$)/i.test(r.headers.get('cache-control')??'')||!(r.status===200||(command&&r.status===409)))throw Error('library-unavailable');
  const max=command?8192:1048576,len=r.headers.get('content-length');
  if(len!==null&&(!/^\d+$/.test(len)||Number(len)>max))throw Error('library-unavailable');
  const reader=r.body?.getReader();if(!reader)throw Error('library-unavailable');
  let bytes=0,json='';const decoder=new TextDecoder('utf-8',{fatal:true});
  try{while(true){const x=await reader.read();if(x.done)break;bytes+=x.value.byteLength;if(bytes>max)throw Error('size');json+=decoder.decode(x.value,{stream:true})}json+=decoder.decode()}
  catch{void reader.cancel().catch(()=>{});throw Error('library-unavailable')}finally{reader.releaseLock()}
  if(bounded.aborted)throw Error('library-unavailable');
  return {raw:JSON.parse(json),status:r.status};
 }
 return {
  async read(csrf,signal){try{const {raw}=await request(null,csrf,signal);return validateLibrarySnapshot(raw)}catch{return null}},
  async mutate(command,csrf,signal):Promise<LibraryMutation|null>{try{const {raw,status}=await request(command,csrf,signal);if(!Number.isSafeInteger(raw?.revision)||raw.revision<0||raw.revision>=Number.MAX_SAFE_INTEGER||!(status===200?['updated','unchanged']:['conflict','limit']).includes(raw.status))return null;return {status:raw.status,revision:raw.revision}}catch{return null}}
 };
}
