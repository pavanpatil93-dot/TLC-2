import {revokeMarketingConversion,type RevocationRepository} from './marketingConsentRevocation.js';
// A durable authenticated withdrawal intake must mark pending before this
// worker runs. Pending remains authoritative even if cleanup/receipt fails.
export interface WithdrawalJob {enquiryId:string;eventId:string}
export interface WithdrawalQueue {
  readVerifiedPending(eventId:string):Promise<WithdrawalJob|null>;
  markCompleted(eventId:string,enquiryId:string):Promise<void>;
}
export async function retryWithdrawal(queue:WithdrawalQueue,repo:RevocationRepository,eventId:string,now:Date):Promise<'completed'|'pending'|'unavailable'>{
  if(!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,119}$/.test(eventId))return 'unavailable';
  try{
    const job=await queue.readVerifiedPending(eventId);
    if(!job||job.eventId!==eventId)return 'unavailable';
    if(await revokeMarketingConversion(repo,job.enquiryId,job.eventId,now)!=='revoked')return 'pending';
    await queue.markCompleted(job.eventId,job.enquiryId);
    return 'completed';
  }catch{return 'pending';}
}
