import type { ServerRuntimeConfig } from './config.js';
import { AUTHORIZED_MASTER_SHEET_ID } from './config.js';
import { fetchGoogleAccessToken } from './masterSheet.js';
import type { BrochureRepository, DeliveryDestination, DeliveryJob } from './brochureRepository.js';

const tab='Commercial CRM';
const base='https://sheets.googleapis.com/v4/spreadsheets/';
const REQUIRED:Record<number,string>={0:'Lead ID',1:'Date',3:'Client Name',4:'Company / Brand Name',5:'Country Code',6:'Phone',11:'Email',12:'Lead Source',16:'Preferred Locations',18:'Preferred Projects',33:'Pipeline Stage',37:'Remarks / Action Notes',42:'Created By',43:'Last Updated',52:'Created Timestamp'};
export function crmRow(headers:unknown[],job:DeliveryJob) {
  if(Object.entries(REQUIRED).some(([index,label])=>headers[Number(index)]!==label))throw Error('CRM_SCHEMA_MISMATCH');
  const e=job.payload;
  if(e.id!==job.enquiry_id||e.contactConsent!==true||!e.projectId||!e.requesterId||e.message!=='Website — Brochure Download')throw Error('INVALID_RECEIPT');
  const cells=Array<unknown>(54).fill(null);
  const set=(n:number,v:unknown)=>{cells[n]=v??null;};
  set(0,e.id);set(1,e.createdAt.slice(0,10));set(3,e.requesterName);set(4,e.requesterCompany);
  if(e.requesterPhone){set(5,'+91');set(6,e.requesterPhone);}
  if(e.requesterEmail&&!e.requesterEmail.endsWith('@otp.theleasingcompany.local'))set(11,e.requesterEmail);
  set(12,'Website Brochure Download');set(16,e.location);set(18,e.projectName);
  // Existing CRM pipeline dropdown is not assumed; only canonical source and identifiers.
  set(37,'Project ID: '+e.projectId+' | TLC brochure enquiry');set(42,'TLC Website');set(43,e.updatedAt);set(52,e.createdAt);
  return cells;
}
export function deliveryGateway(env:NodeJS.ProcessEnv,destination:DeliveryDestination){
  if(destination==='commercial_crm_sheet')return null;
  const prefix=destination==='admin_email'?'TLC_BROCHURE_EMAIL':'TLC_BROCHURE_WHATSAPP';
  const raw=env[prefix+'_URL'],token=env[prefix+'_TOKEN'];
  if(!raw||!token||env.TLC_BROCHURE_NOTIFICATION_GATEWAYS_APPROVED!=='true')return null;
  try{const url=new URL(raw);if(url.protocol!=='https:'||url.username||url.password||url.hash||url.search)return null;return {url:url.toString(),token};}catch{return null;}
}
export function createBrochureDelivery(config:ServerRuntimeConfig,repo:BrochureRepository,request:typeof fetch=fetch){
  async function sheetClient(){
    if(config.masterSheetId!==AUTHORIZED_MASTER_SHEET_ID||!config.googleServiceAccountEmail||!config.googlePrivateKey||process.env.TLC_BROCHURE_SHEET_WRITES_ENABLED!=='true')return null;
    const token=await fetchGoogleAccessToken(config.googleServiceAccountEmail,config.googlePrivateKey,true);
    const call=async(range:string,init:RequestInit={},suffix='')=>{
      const url=base+AUTHORIZED_MASTER_SHEET_ID+'/values/'+encodeURIComponent("'"+tab+"'!"+range)+suffix;
      const res=await request(url,{...init,redirect:'error',signal:AbortSignal.timeout(8000),headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'}});
      if(!res.ok)throw Error('SHEET_REQUEST_FAILED');return res.json();
    };
    return call;
  }
  async function findId(call:NonNullable<Awaited<ReturnType<typeof sheetClient>>>,id:string){
    const data=await call('A2:A');
    const matches=(data.values??[]).filter((row:unknown[])=>row[0]===id).length;
    if(matches>1)throw Error('DUPLICATE_LEAD_ID');return matches===1;
  }
  return async(projectId:string,destination:DeliveryDestination)=>{
    const gateway=deliveryGateway(process.env,destination);
    const call=destination==='commercial_crm_sheet'?await sheetClient():null;
    if(!call&&!gateway)return {state:'not_configured'};
    const job=await repo.claimDelivery(projectId,destination);
    if(!job){
      if(call){
        const prior=await repo.pendingSheetReconciliation(projectId);
        if(prior&&await findId(call,prior.enquiry_id)){
          await repo.finishDelivery(prior,true,'reconciled_existing');return {state:'reconciled'};
        }
      }
      return {state:'no_unattempted_job'};
    }
    try{
      if(call){
        const headers=(await call('A1:BB1')).values?.[0]??[];
        const row=crmRow(headers,job);
        if(!await findId(call,job.enquiry_id)){
          // Append once only. Ambiguous responses must be reconciled by ID, never blindly appended again.
          await call('A:BB',{method:'POST',body:JSON.stringify({values:[row]})},':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS');
        }
        if(!await findId(call,job.enquiry_id))throw Error('SHEET_READBACK_FAILED');
      }else{
        // Only reference IDs, not contact PII, go to the configured TLC notification gateway.
        const result=await request(gateway!.url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),headers:{Authorization:'Bearer '+gateway!.token,'Content-Type':'application/json','Idempotency-Key':job.enquiry_id+':'+destination},body:JSON.stringify({event:'brochure_enquiry',enquiryId:job.enquiry_id,projectId:job.payload.projectId})});
        if(!result.ok)throw Error('NOTIFICATION_UNCONFIRMED');
        const ack=await result.json();
        if(ack.accepted!==true||ack.idempotencyKey!==job.enquiry_id+':'+destination)throw Error('NOTIFICATION_UNCONFIRMED');
      }
      await repo.finishDelivery(job,true,'confirmed');return {state:'delivered'};
    }catch{
      await repo.finishDelivery(job,false,'reconciliation_required');return {state:'reconciliation_required'};
    }
  };
}
