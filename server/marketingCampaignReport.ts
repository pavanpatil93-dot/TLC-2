import type {LeadConversion} from './marketingConversion.js';
import type {LeadChannel,MarketingSource} from './marketingAttribution.js';

export interface HistoricalCampaignKey {id:string;source:MarketingSource;channel:LeadChannel}
export interface CampaignReportSnapshot {
  complete:boolean;
  observedAt:string;
  month:string; // completed calendar month in Asia/Kolkata, YYYY-MM
  // Server-scoped current consent check, including withdrawals after the reporting month.
  rows:readonly (LeadConversion & {currentlyConsented:boolean;commercial:boolean})[];
  historicalCampaigns:readonly HistoricalCampaignKey[];
}
export interface CampaignReportRepository {
  readCompleteMonthlySnapshot(month:string):Promise<CampaignReportSnapshot>;
}
export interface CampaignReportPrincipal {active:boolean;canViewCommercialMarketing:boolean}
export type CampaignReport={status:'unavailable'|'suppressed'}|{status:'available';month:string;observedAt:string;conversions:number;campaigns:readonly {campaignId:string|null;channel:LeadChannel;conversions:number}[]|null};
const sources:Record<string,readonly string[]>={'organic-search':['google','bing'],'paid-search':['google','bing'],social:['instagram','facebook','linkedin'],whatsapp:['whatsapp'],email:['newsletter'],referral:['other'],'broker-link':['broker'],'direct-or-unknown':['direct']};
const id=/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,119}$/;
const campaignId=/^[a-z][a-z0-9_-]{0,39}$/;
const minGroup=5;
function period(month:string):[number,number]|null{
  if(!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month))return null;
  const [y,m]=month.split('-').map(Number),offset=330*60_000;
  return [Date.UTC(y,m-1,1)-offset,Date.UTC(y,m,1)-offset];
}
export function aggregateCampaignReport(s:CampaignReportSnapshot,month:string,now:Date):CampaignReport{
  const bounds=period(month),at=Date.parse(s.observedAt),time=now.getTime();
  if(!bounds||!s.complete||s.month!==month||!Number.isFinite(time)||bounds[1]>time||!Number.isFinite(at)||at<bounds[1]||at>time||time-at>15*60_000)return {status:'unavailable'};
  const groups=new Map<string,{campaignId:string|null;channel:LeadChannel;conversions:number}>();
  const seen=new Set<string>();
  for(const row of s.rows){
    const date=Date.parse(row.recordedAt),a=row.attribution;
    if(!id.test(row.enquiryId)||seen.has(row.enquiryId)||!Number.isFinite(date)||date<bounds[0]||date>=bounds[1]||
      row.commercial!==true||typeof row.currentlyConsented!=='boolean'||row.consentVersion!=='tlc-marketing-attribution-v1'||!row.registryRevision?.trim()||
      !a||!sources[a.channel]?.includes(a.source))return {status:'unavailable'};
    seen.add(row.enquiryId);
    if(a.campaignId!==undefined&&(!campaignId.test(a.campaignId)||!s.historicalCampaigns.some(c=>c.id===a.campaignId&&c.channel===a.channel&&c.source===a.source)))return {status:'unavailable'};
    if(!row.currentlyConsented)continue;
    const key=JSON.stringify([a.campaignId??null,a.channel]);
    const group=groups.get(key)??{campaignId:a.campaignId??null,channel:a.channel,conversions:0};
    group.conversions++;groups.set(key,group);
  }
  const rows=[...groups.values()].sort((a,b)=>b.conversions-a.conversions||String(a.campaignId).localeCompare(String(b.campaignId))||a.channel.localeCompare(b.channel));
  const total=rows.reduce((n,r)=>n+r.conversions,0);
  if(total>0&&total<minGroup)return {status:'suppressed'};
  // Suppress the entire breakdown when any group is small, preventing subtraction
  // from the published total. Restrict repeated snapshots/differencing at API layer.
  return {status:'available',month,observedAt:s.observedAt,conversions:total,campaigns:rows.some(r=>r.conversions<minGroup)?null:rows};
}
export async function readCampaignReport(repo:CampaignReportRepository,principal:CampaignReportPrincipal,month:string,now:Date):Promise<CampaignReport>{
  if(principal.active!==true||principal.canViewCommercialMarketing!==true||!period(month))return {status:'unavailable'};
  try{return aggregateCampaignReport(await repo.readCompleteMonthlySnapshot(month),month,now);}catch{return {status:'unavailable'};}
}
