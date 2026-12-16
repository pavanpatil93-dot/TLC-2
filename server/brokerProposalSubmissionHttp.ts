import express, { type Request, type Response, type NextFunction } from 'express';
import type { AuthenticatedPrincipal } from './roles.js';
import { BrokerProposalError, type BrokerProposalSubmission, type createConsentBoundBrokerProposalService } from './brokerProposalRepository.ts';

const ID=/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const STAFF=new Set(['Admin','Super Administrator','Commercial Manager','Inventory Manager']);
const strings=new Set(['operationId','requirementId','propertyId']);
const numbers=new Set(['expectedRequirementVersion','expectedPropertyVersion']);
const invalid=():never=>{throw new BrokerProposalError('INVALID_INPUT');};
function decode(raw:Buffer):BrokerProposalSubmission{
  const s=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(raw);
  const token=/"(?:[^"\\\u0000-\u001f]|\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4}))*"/y;
  const number=/(?:0|[1-9][0-9]*)/y;
  let i=0;
  const skip=()=>{while(i<s.length&&/[ \t\r\n]/.test(s[i]))i++;};
  const char=(c:string)=>{skip();if(s[i]!==c)invalid();i++;};
  const read=(re:RegExp):unknown=>{skip();re.lastIndex=i;const m=re.exec(s);if(!m)return invalid();i=re.lastIndex;return JSON.parse(m[0]);};
  const fields=new Map<string,string|number>();char('{');
  for(let n=0;n<5;n++){
    const k=read(token);
    if(typeof k!=='string'||fields.has(k)||(!strings.has(k)&&!numbers.has(k)))return invalid();
    char(':');
    const v=read(strings.has(k)?token:number);
    if(strings.has(k)){
      if(typeof v!=='string'||!ID.test(v))return invalid();
    }else if(typeof v!=='number'||!Number.isSafeInteger(v)||v<1)return invalid();
    fields.set(k,v as string|number);
    if(n<4)char(',');
  }
  char('}');skip();if(i!==s.length)return invalid();
  return {operationId:fields.get('operationId') as string,requirementId:fields.get('requirementId') as string,
    propertyId:fields.get('propertyId') as string,expectedRequirementVersion:fields.get('expectedRequirementVersion') as number,
    expectedPropertyVersion:fields.get('expectedPropertyVersion') as number};
}
function projectReceipt(value:unknown){
  if(!value||typeof value!=='object')throw Error('Invalid receipt');
  const r=value as Record<string,unknown>;
  if(typeof r.proposalId!=='string'||!UUID.test(r.proposalId)||r.status!=='Prepared for review'||
    typeof r.createdAt!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(r.createdAt))throw Error('Invalid receipt');
  const d=new Date(r.createdAt);if(!Number.isFinite(d.getTime())||d.toISOString()!==r.createdAt)throw Error('Invalid receipt');
  return {proposalId:r.proposalId,status:r.status,createdAt:r.createdAt};
}
type Service=ReturnType<typeof createConsentBoundBrokerProposalService>;
/** Unmounted. Caller supplies verified server principal and CSRF/origin enforcement.
 * Install before upstream JSON parsers. No delivery or CRM conversion.
 */
export function createBrokerProposalSubmissionRouter(service:Service,resolvePrincipal:(req:Request)=>Promise<AuthenticatedPrincipal|null>){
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
  const raw=express.raw({type:'application/json',limit:'4kb',inflate:false});
  router.post('/proposals',(req,res,next)=>{
    if(!/^application\/json(?:\s*;\s*charset\s*=\s*(?:utf-8|"utf-8"))?\s*$/i.test(req.headers['content-type']??'')){
      fail(res,415,'UNSUPPORTED_MEDIA_TYPE');return;
    }next();
  },raw,async(req,res)=>{
    if(!Buffer.isBuffer(req.body)){fail(res,400,'INVALID_INPUT');return;}
    let input:BrokerProposalSubmission;
    try{input=decode(req.body);}catch{fail(res,400,'INVALID_INPUT');return;}
    const receipt=projectReceipt(await service.submitConsentBound(res.locals.proposalActor,input));
    res.status(200).json({ok:true,receipt});
  });
  router.use((_req,res)=>{fail(res,404,'NOT_FOUND');});
  router.use((err:unknown,_req:Request,res:Response,next:NextFunction)=>{
    if(res.headersSent){next(err);return;}
    const statuses:Record<string,number>={FORBIDDEN:403,INVALID_INPUT:400,OPERATION_CONFLICT:409,EVIDENCE_UNAVAILABLE:409,
      STALE_EVIDENCE:409,INELIGIBLE_CANDIDATE:409,PROPOSAL_EXISTS:409,CONSENT_OR_LINKAGE_UNVERIFIED:409};
    if(err instanceof BrokerProposalError&&Object.hasOwn(statuses,err.code)){fail(res,statuses[err.code],err.code);return;}
    const type=(err as {type?:string}|null)?.type;
    if(type==='entity.too.large'){fail(res,413,'PAYLOAD_TOO_LARGE');return;}
    if(type==='encoding.unsupported'||type==='charset.unsupported'){fail(res,415,'UNSUPPORTED_MEDIA_TYPE');return;}
    if(type==='entity.parse.failed'||type==='request.aborted'||type==='request.size.invalid'){fail(res,400,'INVALID_INPUT');return;}
    fail(res,500,'INTERNAL_ERROR');
  });
  return router;
}
