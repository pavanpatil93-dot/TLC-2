import type {Express,RequestHandler} from 'express';
import type {AuthenticatedPrincipal} from './roles.js';
type ReceiptService={
 submit(body:unknown,principal:AuthenticatedPrincipal):Promise<unknown>;
 recoverRequest(key:unknown,principal:AuthenticatedPrincipal):Promise<unknown>;
 status(id:unknown,principal:AuthenticatedPrincipal):Promise<unknown>;
};
export type IntakeSubmissionService=ReceiptService;
// Mount only via a trusted non-production dependency, never via browser or env input.
export function mountIntakeSubmission(app:Express,guard:RequestHandler,service:ReceiptService){
 const handler=(action:(body:any,p:AuthenticatedPrincipal)=>Promise<unknown>):RequestHandler=>async(req,res)=>{
  res.setHeader('Cache-Control','private, no-store');
  try{const receipt=await action(req.body,req.principal!);res.json({ok:true,receipt});}
  catch(e){const err=e as {code?:string;status?:number};const code=typeof err.code==='string'&&/^[A-Z_]+$/.test(err.code)&&[403,404,409,422,503].includes(err.status??0)?err.code:'INTAKE_UNAVAILABLE';res.status(code==='INTAKE_UNAVAILABLE'?503:err.status!).json({ok:false,code,message:'Intake could not complete. Review details or retry.'});}
 };
 app.post('/api/intake/submit',guard,handler((b,p)=>service.submit(b,p)));
 app.post('/api/intake/receipt/recover',guard,handler((b,p)=>service.recoverRequest(b?.requestKey,p)));
 app.post('/api/intake/receipt/status',guard,handler((b,p)=>service.status(b?.id,p)));
}
