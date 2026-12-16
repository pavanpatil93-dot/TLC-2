import express, { type Request, type Response, type NextFunction } from 'express';
import type { AuthenticatedPrincipal } from './roles.js';
import { ProposalLifecycleError, type createProposalLifecycleService, type LifecycleStatus } from './brokerProposalLifecycle.ts';

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const STAFF=new Set(['Admin','Super Administrator','Commercial Manager','Inventory Manager']);
const STATUSES=new Set(['Prepared for review','Reviewed','Rejected','Withdrawn']);
const EDGES:Record<LifecycleStatus,readonly LifecycleStatus[]>={'Prepared for review':['Reviewed','Rejected','Withdrawn'],Reviewed:['Withdrawn'],Rejected:[],Withdrawn:[]};
const isObject=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const isVersion=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=1;
function key(v:unknown):string{
  if(typeof v!=='string'||!UUID.test(v))throw new ProposalLifecycleError('INVALID_INPUT');
  return v;
}
function invalidResponse():never{throw Error('Invalid lifecycle response');}
function projectEvent(v:unknown,proposalId:string){
  if(!isObject(v)||v.proposalId!==proposalId||typeof v.id!=='string'||!UUID.test(v.id)||
    !isVersion(v.revision)||!isVersion(v.previousRevision)||v.revision!==v.previousRevision+1||
    typeof v.fromStatus!=='string'||!STATUSES.has(v.fromStatus)||typeof v.status!=='string'||!STATUSES.has(v.status)||
    !EDGES[v.fromStatus as LifecycleStatus].includes(v.status as LifecycleStatus)||
    typeof v.occurredAt!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(v.occurredAt))return invalidResponse();
  const d=new Date(v.occurredAt);
  if(!Number.isFinite(d.getTime())||d.toISOString()!==v.occurredAt)return invalidResponse();
  return {id:v.id,proposalId,revision:v.revision,previousRevision:v.previousRevision,fromStatus:v.fromStatus,status:v.status,occurredAt:v.occurredAt};
}
function projectRead(v:unknown,proposalId:string){
  if(!isObject(v)||!isObject(v.state)||!isObject(v.state.proposal)||v.state.proposal.id!==proposalId||
     !isVersion(v.state.revision)||typeof v.state.status!=='string'||!STATUSES.has(v.state.status)||!Array.isArray(v.events))return invalidResponse();
  const events=v.events.map(e=>projectEvent(e,proposalId));
  let revision=1,status='Prepared for review';const seen=new Set<string>();
  for(const e of events){
    if(e.previousRevision!==revision||e.fromStatus!==status||seen.has(e.id))return invalidResponse();
    seen.add(e.id);revision=e.revision;status=e.status;
  }
  if(revision!==v.state.revision||status!==v.state.status)return invalidResponse();
  return {proposal:{id:proposalId,revision,status},events};
}

/** Strict flat JSON object: only the two command members, each appearing exactly once.
 * JSON.parse alone cannot detect duplicate members. Decode individual string keys and
 * allow only JSON strings or number tokens for values; nested values are invalid.
 */
function decodeCommand(raw:Buffer,proposalId:string){
  const s=new TextDecoder('utf-8',{fatal:true}).decode(raw);
  const token=/"(?:[^"\\\u0000-\u001f]|\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4}))*"/y;
  const number=/-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?/y;
  let i=0;
  const skip=()=>{while(i<s.length&&/[ \t\r\n]/.test(s[i]))i++;};
  const char=(c:string)=>{skip();if(s[i]!==c)throw new ProposalLifecycleError('INVALID_INPUT');i++;};
  const read=(re:RegExp)=>{skip();re.lastIndex=i;const m=re.exec(s);if(!m)throw new ProposalLifecycleError('INVALID_INPUT');i=re.lastIndex;return JSON.parse(m[0]) as unknown;};
  const fields=new Map<string,unknown>();char('{');
  for(let n=0;n<2;n++){
    const k=read(token);
    if(typeof k!=='string'||!['status','expectedRevision'].includes(k)||fields.has(k))throw new ProposalLifecycleError('INVALID_INPUT');
    char(':');fields.set(k,read(k==='status'?token:number));
    if(n===0)char(',');
  }
  char('}');skip();
  const status=fields.get('status'),expectedRevision=fields.get('expectedRevision');
  if(i!==s.length||!isVersion(expectedRevision)||expectedRevision>=Number.MAX_SAFE_INTEGER||
     typeof status!=='string'||!['Reviewed','Rejected','Withdrawn'].includes(status))throw new ProposalLifecycleError('INVALID_INPUT');
  return {proposalId,status:status as LifecycleStatus,expectedRevision};
}
type Service=ReturnType<typeof createProposalLifecycleService>;
/** Unmounted internal router. Caller must provide verified server principal resolution,
 * CSRF/origin protection for cookie sessions, and mount before any JSON body parser.
 */
export function createProposalLifecycleHttpRouter(service:Service,resolvePrincipal:(req:Request)=>Promise<AuthenticatedPrincipal|null>){
  const router=express.Router();
  const fail=(res:Response,status:number,code:string)=>res.status(status).json({ok:false,code});
  router.use((_req,res,next)=>{
    res.setHeader('Cache-Control','private, no-store');res.setHeader('Pragma','no-cache');
    res.setHeader('Vary','Authorization, Cookie');res.setHeader('X-Content-Type-Options','nosniff');next();
  });
  router.use(async(req,res,next)=>{
    const p=await resolvePrincipal(req);
    if(!p||p.tokenVerified!==true){fail(res,401,'UNAUTHORIZED');return;}
    if(p.status!=='Active'||!STAFF.has(p.role)||!['Commercial','All Businesses'].includes(p.division)){fail(res,403,'FORBIDDEN');return;}
    res.locals.proposalActor=p.id;next();
  });
  router.get('/proposals/:id',async(req,res)=>{
    const id=key(req.params.id);
    res.status(200).json({ok:true,...projectRead(await service.read(res.locals.proposalActor,id),id)});
  });
  const raw=express.raw({type:'application/json',limit:'4kb',inflate:false});
  router.patch('/proposals/:id',(req,res,next)=>{
    if(!/^application\/json(?:\s*;\s*charset\s*=\s*(?:utf-8|"utf-8"))?\s*$/i.test(req.headers['content-type']??'')){
      fail(res,415,'UNSUPPORTED_MEDIA_TYPE');return;
    }next();
  },raw,async(req,res)=>{
    const id=key(req.params.id);
    if(!Buffer.isBuffer(req.body)){fail(res,400,'INVALID_INPUT');return;}
    let input:ReturnType<typeof decodeCommand>;
    try{input=decodeCommand(req.body,id);}catch{fail(res,400,'INVALID_INPUT');return;}
    const event=projectEvent(await service.transition(res.locals.proposalActor,input),id);
    if(event.previousRevision!==input.expectedRevision||event.status!==input.status)return invalidResponse();
    res.status(200).json({ok:true,event});
  });
  router.use((_req,res)=>{fail(res,404,'NOT_FOUND');});
  router.use((err:unknown,_req:Request,res:Response,next:NextFunction)=>{
    if(res.headersSent){next(err);return;}
    const statuses:Record<string,number>={FORBIDDEN:403,INVALID_INPUT:400,NOT_FOUND:404,STALE_REVISION:409,INVALID_TRANSITION:409,CONSENT_OR_LINKAGE_UNVERIFIED:409};
    if(err instanceof ProposalLifecycleError&&Object.hasOwn(statuses,err.code)){fail(res,statuses[err.code],err.code);return;}
    const type=(err as {type?:string}|null)?.type;
    if(type==='entity.too.large'){fail(res,413,'PAYLOAD_TOO_LARGE');return;}
    if(type==='encoding.unsupported'||type==='charset.unsupported'){fail(res,415,'UNSUPPORTED_MEDIA_TYPE');return;}
    if(type==='entity.parse.failed'||type==='request.aborted'||type==='request.size.invalid'){fail(res,400,'INVALID_INPUT');return;}
    fail(res,500,'INTERNAL_ERROR');
  });
  return router;
}
