import express, { type Request, type Response, type NextFunction } from 'express';
import type { AuthenticatedPrincipal } from './roles.js';
import { BrokerProposalError, type createConsentBoundBrokerProposalService } from './brokerProposalRepository.ts';
import type { createProposalLifecycleService } from './brokerProposalLifecycle.ts';
import type { createProposalCandidateService } from './brokerProposalCandidate.ts';
import { createBrokerProposalSubmissionRouter } from './brokerProposalSubmissionHttp.ts';
import { createProposalLifecycleHttpRouter } from './brokerProposalLifecycleHttp.ts';

type Resolver=(req:Request)=>Promise<AuthenticatedPrincipal|null>;
const STAFF=new Set(['Admin','Super Administrator','Commercial Manager','Inventory Manager']);
const ID=/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
const candidateFields=['requirementId','propertyId','requirementCode','propertyCode','requirementVersion','propertyVersion','observedAt','expiresAt'] as const;
function projectCandidate(value:unknown,rid:string,pid:string){
  if(!value||typeof value!=='object')throw Error('Invalid candidate');
  const c=value as Record<string,unknown>;
  if(c.requirementId!==rid||c.propertyId!==pid||
    !['requirementId','propertyId','requirementCode','propertyCode'].every(k=>typeof c[k]==='string'&&ID.test(c[k] as string))||
    !['requirementVersion','propertyVersion'].every(k=>typeof c[k]==='number'&&Number.isSafeInteger(c[k])&&(c[k] as number)>0)||
    typeof c.observedAt!=='number'||typeof c.expiresAt!=='number'||!Number.isFinite(c.observedAt)||!Number.isFinite(c.expiresAt)||
    c.observedAt<=0||c.expiresAt<=Date.now()||c.observedAt>Date.now()||c.expiresAt-c.observedAt!==120000)throw Error('Invalid candidate');
  return Object.fromEntries(candidateFields.map(k=>[k,c[k]]));
}
/** Intentionally unmounted. Explicit method/path dispatch prevents the terminal 404 of
 * one isolated router from shadowing another. Production caller owns verified principal,
 * CSRF/origin, raw-body ordering, database authority and mount prefix.
 */
export function createCombinedBrokerProposalRouter(services:{
  candidate:ReturnType<typeof createProposalCandidateService>;
  submission:ReturnType<typeof createConsentBoundBrokerProposalService>;
  lifecycle:ReturnType<typeof createProposalLifecycleService>;
},resolvePrincipal:Resolver){
  const router=express.Router({caseSensitive:true,strict:true});
  const submit=createBrokerProposalSubmissionRouter(services.submission,resolvePrincipal);
  const lifecycle=createProposalLifecycleHttpRouter(services.lifecycle,resolvePrincipal);
  const fail=(res:Response,status:number,code:string)=>res.status(status).json({ok:false,code});
  router.use((_req,res,next)=>{
    res.setHeader('Cache-Control','private, no-store');res.setHeader('Pragma','no-cache');
    res.setHeader('Vary','Authorization, Cookie');res.setHeader('X-Content-Type-Options','nosniff');next();
  });
  router.get('/proposal-candidates/:requirementId/:propertyId',async(req,res)=>{
    const p=await resolvePrincipal(req);
    if(!p||p.tokenVerified!==true){fail(res,401,'UNAUTHORIZED');return;}
    if(p.status!=='Active'||!STAFF.has(p.role)||!['Commercial','All Businesses'].includes(p.division)){
      fail(res,403,'FORBIDDEN');return;
    }
    const {requirementId,propertyId}=req.params;
    if(!ID.test(requirementId)||!ID.test(propertyId)||Object.keys(req.query).length){
      fail(res,400,'INVALID_INPUT');return;
    }
    const candidate=projectCandidate(await services.candidate.select(p.id,requirementId,propertyId),requirementId,propertyId);
    res.status(200).json({ok:true,candidate});
  });
  router.get('/proposal-operations/:operationId',async(req,res)=>{
    const p=await resolvePrincipal(req);
    if(!p||p.tokenVerified!==true){fail(res,401,'UNAUTHORIZED');return;}
    if(p.status!=='Active'||!STAFF.has(p.role)||!['Commercial','All Businesses'].includes(p.division)){
      fail(res,403,'FORBIDDEN');return;
    }
    const {operationId}=req.params;
    if(!ID.test(operationId)||Object.keys(req.query).length){fail(res,400,'INVALID_INPUT');return;}
    const receipt=await services.submission.recoverConsentBound(p.id,operationId);
    // No committed receipt observed is NOT proof that an in-flight submission failed.
    if(!receipt){fail(res,404,'NOT_FOUND');return;}
    if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(receipt.proposalId)||
      receipt.status!=='Prepared for review'||typeof receipt.createdAt!=='string'||
      !Number.isFinite(Date.parse(receipt.createdAt))||new Date(receipt.createdAt).toISOString()!==receipt.createdAt)
      throw Error('Invalid receipt');
    res.status(200).json({ok:true,receipt:{proposalId:receipt.proposalId,status:receipt.status,createdAt:receipt.createdAt}});
  });
  router.post('/proposals',(req,res,next)=>submit(req,res,next));
  router.get('/proposals/:id',(req,res,next)=>lifecycle(req,res,next));
  router.patch('/proposals/:id',(req,res,next)=>lifecycle(req,res,next));
  router.use((_req,res)=>{fail(res,404,'NOT_FOUND');});
  router.use((err:unknown,_req:Request,res:Response,next:NextFunction)=>{
    if(res.headersSent){next(err);return;}
    const codes:Record<string,number>={FORBIDDEN:403,INVALID_INPUT:400,EVIDENCE_UNAVAILABLE:409,
      STALE_EVIDENCE:409,INELIGIBLE_CANDIDATE:409,PROPOSAL_EXISTS:409,CONSENT_OR_LINKAGE_UNVERIFIED:409};
    if(err instanceof BrokerProposalError&&Object.hasOwn(codes,err.code)){fail(res,codes[err.code],err.code);return;}
    if(err instanceof URIError){fail(res,400,'INVALID_INPUT');return;}
    fail(res,500,'INTERNAL_ERROR');
  });
  return router;
}
