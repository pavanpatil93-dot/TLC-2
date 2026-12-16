import {decodeSelectionCodes,type SelectionCodes,type SelectionRepository,type SelectionSnapshot} from './accountSelections.js';
export interface CapturedSelectionSession {
  accountId:string;
  isCurrent():boolean;
  /** Adapter must capture credentials at dispatch; no cookie fallback, renewal,
   * redirects or retry with a different principal. Fixed endpoint only. */
  request(method:'GET'|'PUT',body?:string):Promise<Response>;
}
const MAX_RESPONSE=32768;
async function readResponse(response:Response):Promise<unknown>{
  if(!response.body||!/^application\/json(?:\s*;.*)?$/i.test(response.headers.get('content-type')??''))throw Error('Invalid selection response');
  const reader=response.body.getReader(),chunks:Uint8Array[]=[];let size=0;
  try{while(true){const part=await reader.read();if(part.done)break;size+=part.value.byteLength;if(size>MAX_RESPONSE){void reader.cancel().catch(()=>{});throw Error('Selection response too large');}chunks.push(part.value);}
    const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length;}
    return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
  }finally{reader.releaseLock();}
}
function snapshot(raw:unknown,owner:string):SelectionSnapshot{
  if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).length!==2)throw Error('Invalid selection response');
  const envelope=raw as {ok?:unknown;snapshot?:SelectionSnapshot};
  const s=envelope.snapshot,c=decodeSelectionCodes(s?.codes);
  if(envelope.ok!==true||!s||Object.keys(s).length!==3||s.accountId!==owner||!Number.isSafeInteger(s.version)||s.version<0||s.version>=Number.MAX_SAFE_INTEGER||!c)throw Error('Invalid selection snapshot');
  return {accountId:owner,version:s.version,codes:c};
}
/** Isolated client repository adapter for the Cycle12 controller. It never
 * serializes the requested account ID or retries a mutation. */
export function createSelectionHttpRepository(capture:()=>CapturedSelectionSession|null):SelectionRepository{
  function bound(owner:string){const session=capture();if(!session||session.accountId!==owner||!session.isCurrent())throw Error('Selection session unavailable');return session;}
  async function send(owner:string,method:'GET'|'PUT',body?:string){
    const session=bound(owner);const response=await session.request(method,body);
    if(!session.isCurrent())throw Error('Selection session changed');
    if(response.status===409&&method==='PUT')return {kind:'conflict'} as const;
    if(response.status!==200)throw Error('Selection service unavailable');
    const result=snapshot(await readResponse(response),owner);
    if(!session.isCurrent())throw Error('Selection session changed');
    return {kind:'saved',snapshot:result} as const;
  }
  return {
    async load(owner){const r=await send(owner,'GET');if(r.kind!=='saved')throw Error('Invalid load response');return r.snapshot;},
    async compareAndSet(owner,expectedVersion,codes:SelectionCodes){
      const validated=decodeSelectionCodes(codes);
      if(!validated||!Number.isSafeInteger(expectedVersion)||expectedVersion<0||expectedVersion>=Number.MAX_SAFE_INTEGER-1)throw Error('Invalid selection update');
      const r=await send(owner,'PUT',JSON.stringify({expectedVersion,codes:validated}));
      if(r.kind==='saved'&&r.snapshot.version!==expectedVersion+1)throw Error('Invalid selection version');
      return r;
    }
  };
}
