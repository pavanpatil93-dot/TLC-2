// Same-origin transport; no auth token, persistent cache or arbitrary endpoint.
import type {ShortsLoader,ShortsQuery} from './shortsFeedController.mjs';
import type {ScopedShortsQuery,ScopedShortsLoader} from './shortsCollection.mjs';
const categories=['property-tour','project-tour','broker-showcase','developer-launch','market-update','investment-opportunity'];
const maxBytes=256*1024;
function createLoader(fetcher:typeof fetch){
 return async (query:ShortsQuery|ScopedShortsQuery,signal:AbortSignal):Promise<unknown>=>{
  try{
   if(!Number.isInteger(query.limit)||query.limit<1||query.limit>20||(query.category!==null&&!categories.includes(query.category))||
      (query.cursor!==null&&(typeof query.cursor!=='string'||query.cursor.length>2048||!/^[A-Za-z0-9_-]+$/.test(query.cursor)||/\s/.test(query.cursor))))throw Error('invalid-query');
   const params=new URLSearchParams({limit:String(query.limit)});
   if(query.category!==null)params.set('category',query.category);
   if(query.cursor!==null)params.set('cursor',query.cursor);
   if('associationType' in query||'publicRef' in query){
    const scoped=query as ScopedShortsQuery;
    if(!['property','project','broker','developer'].includes(scoped.associationType)||typeof scoped.publicRef!=='string'||!/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(scoped.publicRef)||/\s/.test(scoped.publicRef))throw Error('invalid-scope');
    params.set('associationType',scoped.associationType);params.set('publicRef',scoped.publicRef);
   }
   const boundedSignal=AbortSignal.any([signal,AbortSignal.timeout(12000)]);
   const response=await fetcher('/api/public/shorts?'+params.toString(),{method:'GET',credentials:'omit',redirect:'error',cache:'no-store',signal:boundedSignal,headers:{Accept:'application/json'}});
   if(!response.ok||response.redirected||!/^application\/json(?:;|$)/i.test(response.headers.get('content-type')??'')||
      !/(?:^|,)\s*no-store(?:\s*,|\s*$)/i.test(response.headers.get('cache-control')??''))throw Error('invalid-response');
   const length=response.headers.get('content-length');
   if(length!==null&&(!/^\d+$/.test(length)||Number(length)>maxBytes))throw Error('response-too-large');
   const stream=response.body?.getReader();if(!stream)throw Error('missing-body');
   let size=0;const decoder=new TextDecoder('utf-8',{fatal:true});let json='';
   try{while(true){const chunk=await stream.read();if(chunk.done)break;size+=chunk.value.byteLength;if(size>maxBytes)throw Error('response-too-large');json+=decoder.decode(chunk.value,{stream:true})}json+=decoder.decode();}
   catch(e){void stream.cancel().catch(()=>{});throw e}finally{stream.releaseLock()}
   if(boundedSignal.aborted)throw Error('aborted');
   return JSON.parse(json);
  }catch{throw Error('shorts-load-unavailable')}
 }
}

export function createShortsHttpLoader(fetcher:typeof fetch=fetch):ShortsLoader{return createLoader(fetcher)}
export function createShortsCollectionHttpLoader(fetcher:typeof fetch=fetch):ScopedShortsLoader{return createLoader(fetcher)}
