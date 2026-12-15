import {attributionForLead,type Attribution,type AttributionInput} from './marketingAttribution.js';
import {activeCampaigns,type CampaignSnapshot} from './marketingCampaignRegistry.js';

export interface AcceptedLeadEvidence {
  enquiryId:string;
  accepted:boolean;
  commercial:boolean;
  // Server-confirmed optional marketing attribution consent, not contact consent.
  attributionConsent:boolean;
  consentVersion:string;
  consentRecordedAt:string;
  consentRevokedAt?:string|null;
  withdrawalPending?:boolean; // authoritative adapter must resolve pending intake
  capturedAt:string;
  // Derived from server-validated intake and verified broker attribution; not a request body.
  attribution:AttributionInput;
}
export interface LeadConversion {
  enquiryId:string;
  attribution:Attribution;
  recordedAt:string;
  consentVersion:string;
  registryRevision:string;
}
export interface ConversionTransaction {
  lockAcceptedLead(id:string):Promise<AcceptedLeadEvidence|null>;
  readCampaignSnapshot():Promise<CampaignSnapshot>;
  // DB must enforce UNIQUE(enquiry_id) and atomically insert or report conflict.
  insertOnce(record:LeadConversion):Promise<boolean>;
}
export interface ConversionRepository {
  transaction<T>(fn:(tx:ConversionTransaction)=>Promise<T>):Promise<T>;
}
export type ConversionResult='recorded'|'already-recorded'|'not-eligible'|'unavailable';
// Invoke only after successful canonical enquiry creation, never from a click
// event or arbitrary public request. An attribution failure must not undo a lead.
export async function recordLeadConversion(repository:ConversionRepository,enquiryId:string,now:Date):Promise<ConversionResult>{
  if(!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,119}$/.test(enquiryId)||!Number.isFinite(now.getTime()))return 'not-eligible';
  try{
    return await repository.transaction(async tx=>{
      const evidence=await tx.lockAcceptedLead(enquiryId);
      if(!evidence||evidence.enquiryId!==enquiryId||evidence.accepted!==true||evidence.commercial!==true||
         evidence.attributionConsent!==true||evidence.consentRevokedAt!=null||evidence.withdrawalPending===true||evidence.consentVersion!=='tlc-marketing-attribution-v1')return 'not-eligible';
      const consent=Date.parse(evidence.consentRecordedAt),captured=Date.parse(evidence.capturedAt),time=now.getTime();
      if(!Number.isFinite(consent)||!Number.isFinite(captured)||consent>captured||captured>time||time-captured>24*3600_000)return 'not-eligible';
      if(evidence.attribution.privacyOptOut||evidence.attribution.staff)return 'not-eligible';
      const snapshot=await tx.readCampaignSnapshot();
      // Resolve using capture time, not current campaign start time. Adapter must
      // supply authoritative registry history as of capture, not later edits.
      const attribution=attributionForLead(evidence.attribution,activeCampaigns(snapshot,new Date(captured)),true);
      if(!attribution)return 'not-eligible';
      return await tx.insertOnce({enquiryId,attribution,recordedAt:now.toISOString(),consentVersion:evidence.consentVersion,registryRevision:snapshot.revision})?'recorded':'already-recorded';
    });
  }catch{return 'unavailable';}
}
