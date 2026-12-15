import express, { type Request, type Response, type NextFunction } from 'express';
import type { AuthenticatedPrincipal } from './roles.js';
import { canReviewCrmSources } from './crmSourceReview.js';
import { CrmFoundationError, type createCrmFoundationService } from './crmFoundationRepository.js';
import { decodeCrmCreate, decodeCrmUpdate, requirementKey, projectCrmReceipt, projectCrmRead } from './crmFoundationHttpContract.js';

type Service=ReturnType<typeof createCrmFoundationService>;
/** Server-owned verified session resolver. Never construct principals from request bodies or identity headers.
 * This factory is deliberately not mounted in the shared application.
 */
export function createCrmFoundationHttpRouter(service:Service, resolvePrincipal:(request:Request)=>Promise<AuthenticatedPrincipal|null>){
  const router=express.Router();
  const fail=(res:Response,status:number,code:string)=>res.status(status).json({ok:false,code});
  router.use((_req,res,next)=>{
    res.setHeader('Cache-Control','private, no-store');
    res.setHeader('Pragma','no-cache');
    res.setHeader('Vary','Authorization, Cookie');
    res.setHeader('X-Content-Type-Options','nosniff');
    next();
  });
  router.use(async(req,res,next)=>{
    const p=await resolvePrincipal(req);
    if(!p||p.tokenVerified!==true){fail(res,401,'UNAUTHORIZED');return;}
    if(!canReviewCrmSources(p)){fail(res,403,'FORBIDDEN');return;}
    res.locals.crmPrincipal=p;next();
  });
  const json=express.json({strict:true,limit:'24kb',inflate:false,type:'application/json'});
  const media=(req:Request,res:Response,next:NextFunction)=>{
    if(!req.is('application/json')){fail(res,415,'UNSUPPORTED_MEDIA_TYPE');return;}next();
  };
  // Replays and original writes return the same committed receipt and HTTP 200.
  router.post('/requirements',media,json,async(req,res)=>{
    const command=decodeCrmCreate(req.body);
    const receipt=projectCrmReceipt(await service.create(res.locals.crmPrincipal,command));
    res.status(200).json({ok:true,receipt});
  });
  router.get('/requirements/:id',async(req,res)=>{
    const id=requirementKey(req.params.id);
    const result=projectCrmRead(await service.read(res.locals.crmPrincipal,id),id);
    res.status(200).json({ok:true,...result});
  });
  router.patch('/requirements/:id',media,json,async(req,res)=>{
    const command=decodeCrmUpdate(req.params.id,req.body);
    const receipt=projectCrmReceipt(await service.update(res.locals.crmPrincipal,command),command.requirementId);
    res.status(200).json({ok:true,receipt});
  });
  router.use((_req,res)=>{fail(res,404,'NOT_FOUND');});
  router.use((err:unknown,_req:Request,res:Response,next:NextFunction)=>{
    if(res.headersSent){next(err);return;}
    if(err instanceof CrmFoundationError){
      const statuses:Record<CrmFoundationError['code'],number>={FORBIDDEN:403,INVALID_INPUT:400,UNVERIFIED_SOURCE:409,
        SOURCE_EXISTS:409,OPERATION_CONFLICT:409,STALE_VERSION:409,NOT_FOUND:404,INVALID_ASSIGNEE:400};
      fail(res,statuses[err.code]??500,Object.hasOwn(statuses,err.code)?err.code:'INTERNAL_ERROR');return;
    }
    const type=(err as {type?:string}|null)?.type;
    if(type==='entity.too.large'){fail(res,413,'PAYLOAD_TOO_LARGE');return;}
    if(type==='entity.parse.failed'||type==='request.aborted'||type==='request.size.invalid'){fail(res,400,'INVALID_JSON');return;}
    if(type==='encoding.unsupported'||type==='charset.unsupported'){fail(res,415,'UNSUPPORTED_MEDIA_TYPE');return;}
    // No SQL details, stack traces, raw payloads, PII, or session values in errors.
    fail(res,500,'INTERNAL_ERROR');
  });
  return router;
}
