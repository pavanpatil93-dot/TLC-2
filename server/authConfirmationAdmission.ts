import { createHmac, randomUUID } from 'node:crypto';
import type { AuthServiceResult } from './auth.js';
import { parseEmailVerificationCommand } from './authEmailVerification.js';

export type ConfirmationReceipt = 'confirmed'|'invalid'|'unconfirmed';
export type Admission = {kind:'claimed';claimId:string}|{kind:'blocked'}|{kind:'limited';retryAfterSeconds:number};
export interface ConfirmationAdmissionRepository {
  // Must atomically debit the client rate bucket and acquire a unique token digest claim.
  // Use authoritative repository time, not a caller's clock. Claims MUST NOT be
  // reissued automatically after timeout or unknown provider outcome.
  admit(input:{clientDigest:string;tokenDigest:string;claimId:string;limit:number;windowMs:number}):Promise<Admission>;
  // CAS on digest + claimId; completed or abandoned claims cannot be reopened.
  complete(input:{tokenDigest:string;claimId:string;outcome:ConfirmationReceipt}):Promise<boolean>;
}
type Options={
  repository:ConfirmationAdmissionRepository;
  hmacKey:string;
  confirm:(input:unknown)=>Promise<AuthServiceResult>;
  limit?:number;
  windowMs?:number;
};
export type GuardedConfirmationResult={status:number;code:string;retryAfterSeconds?:number};
const unavailable=():GuardedConfirmationResult=>({status:503,code:'EMAIL_VERIFICATION_UNCONFIRMED'});
export function createGuardedConfirmation(options:Options) {
  if(Buffer.byteLength(options.hmacKey,'utf8')<32)throw Error('Confirmation digest key must contain at least 32 bytes');
  const limit=options.limit??5,windowMs=options.windowMs??60_000;
  if(!Number.isSafeInteger(limit)||limit<1||limit>100||!Number.isSafeInteger(windowMs)||windowMs<1000||windowMs>3600000)throw Error('Invalid admission policy');
  const digest=(namespace:string,value:string)=>createHmac('sha256',options.hmacKey).update(namespace).update('\0').update(value).digest('hex');
  return async (input:unknown, trustedClientKey:string):Promise<GuardedConfirmationResult>=>{
    const command=parseEmailVerificationCommand(input);
    if(!command)return {status:400,code:'INVALID_REQUEST'};
    if(!trustedClientKey||trustedClientKey.length>512)return unavailable();
    const tokenDigest=digest('email-confirmation-token',command.tokenHash);
    const clientDigest=digest('email-confirmation-client',trustedClientKey);
    const claimId=randomUUID();
    try{
      const admission=await options.repository.admit({tokenDigest,clientDigest,claimId,limit,windowMs});
      if(admission.kind==='limited')return {status:429,code:'RATE_LIMITED',retryAfterSeconds:Math.max(1,Math.min(3600,Math.ceil(admission.retryAfterSeconds)||1))};
      if(admission.kind==='blocked')return {status:409,code:'CONFIRMATION_ALREADY_ATTEMPTED'};
      if(admission.kind!=='claimed'||admission.claimId!==claimId)return unavailable();
      let outcome:ConfirmationReceipt='unconfirmed';
      try{
        const result=await options.confirm(command);
        if(result.ok&&result.code==='EMAIL_CONFIRMED')outcome='confirmed';
        else if(!result.ok&&result.statusCode===400)outcome='invalid';
      }catch{/* Ambiguous provider outcome is terminal, not automatically retried. */}
      if(!await options.repository.complete({tokenDigest,claimId,outcome}))return unavailable();
      return outcome==='confirmed'?{status:200,code:'EMAIL_CONFIRMED'}:outcome==='invalid'?{status:400,code:'EMAIL_VERIFICATION_INVALID'}:unavailable();
    }catch{return unavailable();}
  };
}
