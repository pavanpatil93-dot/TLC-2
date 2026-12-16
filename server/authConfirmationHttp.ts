import express from 'express';
import { parseEmailVerificationCommand } from './authEmailVerification.js';
import type { AuthService } from './auth.js';
import type { GuardedConfirmationResult } from './authConfirmationAdmission.js';

interface ConfirmationOptions {
  origin: string;
  auth: Pick<AuthService,'confirmEmailVerification'>;
  maxAttempts?: number;
  windowMs?: number;
  now?: () => number;
  // Distributed admission is optional only in this isolated test harness.
  guardedConfirm?: (input:unknown,trustedClientKey:string)=>Promise<GuardedConfirmationResult>;
}
// Isolated candidate harness: do not mount in shared app until security review.
// Token hash is the confirmation credential; no existing login or ambient cookie is required.
export function createEmailConfirmationHarness(options: ConfirmationOptions) {
  const app = express();
  app.disable('x-powered-by');
  app.disable('trust proxy');
  const buckets = new Map<string,{count:number;expires:number}>();
  const now = options.now ?? Date.now;
  const limit = options.maxAttempts ?? 5;
  const windowMs = options.windowMs ?? 60_000;
  app.use((_req,res,next)=>{
    res.set({'Cache-Control':'private, no-store, max-age=0','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'});
    next();
  });
  const path = '/api/auth/verify-email/confirm';
  app.post(path, (req,res,next)=>{
    if(req.get('Origin') !== options.origin || req.get('X-Requested-With') !== 'TLC-Email-Confirmation' ||
       req.get('Sec-Fetch-Site') === 'cross-site') {
      res.status(403).json({ok:false,code:'REQUEST_FORBIDDEN'}); return;
    }
    if(req.originalUrl !== path || req.get('Authorization') || req.get('Cookie')) {
      res.status(400).json({ok:false,code:'INVALID_REQUEST'}); return;
    }
    if(!req.is('application/json') || (req.get('Content-Encoding') && req.get('Content-Encoding') !== 'identity')) {
      res.status(415).json({ok:false,code:'INVALID_CONTENT_TYPE'});return;
    }
    const t=now();
    for(const [key,value] of buckets) if(value.expires<=t) buckets.delete(key);
    const key=req.socket.remoteAddress || 'unknown';
    if(!buckets.has(key) && buckets.size>=1024) {res.status(429).json({ok:false,code:'RATE_LIMITED'});return;}
    const bucket=buckets.get(key) ?? {count:0,expires:t+windowMs};
    if(bucket.count>=limit){res.set('Retry-After',String(Math.max(1,Math.ceil((bucket.expires-t)/1000))));res.status(429).json({ok:false,code:'RATE_LIMITED'});return;}
    bucket.count++; buckets.set(key,bucket);next();
  },express.text({type:'application/json',limit:'2kb',inflate:false}),async(req,res)=>{
    // Exactly two literal JSON keys and string values. Reject duplicate/escaped keys and nested values.
    const raw=typeof req.body==='string'?req.body:'';
    const pattern=/^\s*\{\s*(?:"tokenHash"\s*:\s*"[A-Za-z0-9_-]{16,512}"\s*,\s*"type"\s*:\s*"(?:email|signup)"|"type"\s*:\s*"(?:email|signup)"\s*,\s*"tokenHash"\s*:\s*"[A-Za-z0-9_-]{16,512}")\s*\}\s*$/;
    const command=pattern.test(raw)?parseEmailVerificationCommand(JSON.parse(raw)):null;
    if(!command){res.status(400).json({ok:false,code:'INVALID_REQUEST'});return;}
    try{
      if(options.guardedConfirm){
        // Never trust client-supplied forwarding headers. Production proxy mapping requires review.
        const result=await options.guardedConfirm(command,req.socket.remoteAddress||'unknown');
        const codes:Record<number,string>={200:'EMAIL_CONFIRMED',400:'EMAIL_VERIFICATION_INVALID',409:'CONFIRMATION_ALREADY_ATTEMPTED',429:'RATE_LIMITED',503:'EMAIL_VERIFICATION_UNCONFIRMED'};
        const status=codes[result.status]&&codes[result.status]===result.code?result.status:503;
        if(status===429)res.set('Retry-After',String(Math.max(1,Math.min(3600,Math.ceil(result.retryAfterSeconds??1)||1))));
        res.status(status).json({ok:status===200,code:codes[status]});return;
      }
      const result=await options.auth.confirmEmailVerification(command);
      if(result.ok && result.code==='EMAIL_CONFIRMED') {
        res.status(200).json({ok:true,code:'EMAIL_CONFIRMED'});return;
      }
      if(result.statusCode===400){res.status(400).json({ok:false,code:'EMAIL_VERIFICATION_INVALID'});return;}
      res.status(503).json({ok:false,code:'EMAIL_VERIFICATION_UNCONFIRMED'});
    }catch{res.status(503).json({ok:false,code:'EMAIL_VERIFICATION_UNCONFIRMED'});}
  });
  app.all(path,(_req,res)=>{res.set('Allow','POST').status(405).json({ok:false,code:'METHOD_NOT_ALLOWED'});});
  app.use((err:unknown,_req:express.Request,res:express.Response,_next:express.NextFunction)=>{
    const status=(err as {status?:number})?.status;
    res.status(status===413?413:400).json({ok:false,code:'INVALID_REQUEST'});
  });
  return app;
}
