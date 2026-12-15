// All operations must share the same canonical enquiry lock as recordLeadConversion.
// The adapter resolves an authenticated, persisted withdrawal event independently.
export interface RevocationState {
  enquiryId:string;
  eventId:string;
  authorized:boolean;
  eventRecordedAt:string;
  consentRevokedAt:string|null;
}
export interface RevocationTransaction {
  lockVerifiedWithdrawal(enquiryId:string,eventId:string):Promise<RevocationState|null>;
  withdrawAndClearCapture(enquiryId:string,eventId:string,revokedAt:string):Promise<void>;
  deleteConversion(enquiryId:string):Promise<void>;
}
export interface RevocationRepository {
  transaction<T>(fn:(tx:RevocationTransaction)=>Promise<T>):Promise<T>;
}
const id=/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,119}$/;
export async function revokeMarketingConversion(repository:RevocationRepository,enquiryId:string,eventId:string,now:Date):Promise<'revoked'|'not-authorized'|'unavailable'>{
  if(!id.test(enquiryId)||!id.test(eventId)||!Number.isFinite(now.getTime()))return 'not-authorized';
  try{
    return await repository.transaction(async tx=>{
      const s=await tx.lockVerifiedWithdrawal(enquiryId,eventId);
      if(!s||s.authorized!==true||s.enquiryId!==enquiryId||s.eventId!==eventId)return 'not-authorized';
      const at=Date.parse(s.eventRecordedAt);
      if(!Number.isFinite(at)||at>now.getTime())return 'not-authorized';
      if(s.consentRevokedAt===null)await tx.withdrawAndClearCapture(enquiryId,eventId,s.eventRecordedAt);
      await tx.deleteConversion(enquiryId);
      return 'revoked';
    });
  }catch{return 'unavailable';}
}
