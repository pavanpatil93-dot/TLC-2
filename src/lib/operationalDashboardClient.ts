import { apiRequest, getInMemoryAccessToken } from './apiClient';
import { UserRole, type AccountStatus } from '../types/tlc';

export const OPERATIONAL_PATH='/api/admin/operational-dashboard';
export const categories=['verification','follow-up','site-visit','negotiation','receivable'] as const;
export type Category=typeof categories[number];
export const metricKeys=['commercialTotal','active','closedOrArchived','publicEligible','verifiedPublicEligible',
  'pendingVerificationPublicEligible','verifiedUnpublished','unpublishedActive','availableLease','availableSale',
  'availablePreLeased','pendingSubmissions','pendingVerification','sourceMissing','availabilityUnconfirmed',
  'staleVerification','missingVerificationDate','excludedResidential','excludedTest'] as const;
type Metrics=Record<typeof metricKeys[number],number>;
type Section={state:'ready';observedAt:string;actionCount:number;reviewCount:number}
  |{state:'unavailable';reason:'restricted'|'unavailable';actionCount:null;reviewCount:null};
const reasons={
  verification:['inventory-review'], 'follow-up':['follow-up-overdue','follow-up-today','follow-up-date-review'],
  'site-visit':['visit-overdue-review','visit-today','visit-upcoming','visit-date-review'],
  negotiation:['negotiation-overdue','negotiation-today','negotiation-review'],
  receivable:['receivable-overdue','receivable-today','receivable-upcoming','receivable-date-review','receivable-evidence-review']
} as const;
const inventoryReasons=['source-missing','pending-submission','verification-required','availability-unconfirmed',
  'verification-date-missing','verification-overdue','verified-unpublished'] as const;
export type Action={key:string;category:Category;recordId:string;reason:string;priority:1|2|3;dueDate?:string;
  inventoryReasons?:string[];outstandingPaise?:number};
export type OperationalReport={
  inventory:{state:'ready';observedAt:string;asOfDate:string;staleAfterDays:number;metrics:Metrics}
    |{state:'unavailable';metrics:null};
  daily:{state:'ready'|'partial';asOfDate:string;horizonDays:number;sections:Record<Category,Section>;actions:Action[];
    receivables:{state:'ready';outstandingPaise:number;overduePaise:number}
    |{state:'restricted'|'unavailable';outstandingPaise:null;overduePaise:null}};
  financialAccess:'permitted'|'restricted';
};
export type OperationalSession={accountId:string;generation:number;role:UserRole;status:AccountStatus;
  division:'Commercial'|'All Businesses'|'Residential'|'External Portal';tokenVerified:true};
export interface OperationalSessionProvider {
  /** Must return the current server-verified session, not a UI role or local profile. */
  getSession():OperationalSession|null;
  /** Notify synchronously on login/logout/identity/permission/generation changes. */
  subscribe(listener:()=>void):()=>void;
}
const id=/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
export function sessionKey(s:OperationalSession|null):string|null {
  if(!s||s.tokenVerified!==true||s.status!=='Active'||typeof s.accountId!=='string'||!id.test(s.accountId)||
    !Number.isSafeInteger(s.generation)||s.generation<0||
    ![UserRole.ADMIN,UserRole.SUPER_ADMIN,UserRole.COMMERCIAL_MANAGER].includes(s.role)||
    !['Commercial','All Businesses'].includes(s.division))return null;
  return JSON.stringify([s.accountId,s.generation,s.role,s.status,s.division]);
}
const finance=(s:OperationalSession)=>s.role===UserRole.ADMIN||s.role===UserRole.SUPER_ADMIN;
const obj=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v);
const count=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
const day=(v:unknown):v is string=>{
  if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;
  const n=Date.parse(v+'T00:00:00Z');return Number.isFinite(n)&&new Date(n).toISOString().slice(0,10)===v;
};
const stamp=(v:unknown):v is string=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(v)&&Number.isFinite(Date.parse(v));
/** Decode and project only known v1 fields; malformed data fails closed. */
export function decodeOperationalReport(raw:unknown,s:OperationalSession):OperationalReport|null{
  if(!sessionKey(s)||!obj(raw)||raw.schemaVersion!==1||raw.scope!=='Commercial'||
    !['permitted','restricted'].includes(String(raw.financialAccess))||!obj(raw.inventory)||!obj(raw.daily))return null;
  const financialAccess=finance(s)&&raw.financialAccess==='permitted'?'permitted':'restricted';
  const i=raw.inventory,d=raw.daily;
  let inventory:OperationalReport['inventory'];
  if(i.state==='unavailable'&&i.metrics===null)inventory={state:'unavailable',metrics:null};
  else if(i.state==='ready'&&stamp(i.observedAt)&&day(i.asOfDate)&&count(i.staleAfterDays)&&i.staleAfterDays>0&&i.staleAfterDays<=3650&&obj(i.metrics)){
    const m=i.metrics;
    if(!metricKeys.every(k=>count(m[k])))return null;
    const metrics=Object.fromEntries(metricKeys.map(k=>[k,m[k]])) as Metrics;
    if(metrics.commercialTotal!==metrics.active+metrics.closedOrArchived||
      metrics.active!==metrics.publicEligible+metrics.unpublishedActive||
      metrics.publicEligible!==metrics.verifiedPublicEligible+metrics.pendingVerificationPublicEligible||
      metrics.availableLease+metrics.availableSale+metrics.availablePreLeased>metrics.verifiedPublicEligible)return null;
    inventory={state:'ready',observedAt:i.observedAt,asOfDate:i.asOfDate,staleAfterDays:i.staleAfterDays,metrics};
  }else return null;
  if((d.state!=='ready'&&d.state!=='partial')||!day(d.asOfDate)||!count(d.horizonDays)||d.horizonDays>90||
    !obj(d.sections)||!Array.isArray(d.actions)||!obj(d.receivables))return null;
  if(inventory.state==='ready'&&inventory.asOfDate!==d.asOfDate)return null;
  const sections={} as Record<Category,Section>;
  for(const k of categories){
    if(k==='receivable'&&financialAccess==='restricted'){
      sections[k]={state:'unavailable',reason:'restricted',actionCount:null,reviewCount:null};continue;
    }
    const v=d.sections[k];
    if(!obj(v))return null;
    if(v.state==='ready'&&stamp(v.observedAt)&&count(v.actionCount)&&count(v.reviewCount)&&v.reviewCount<=v.actionCount)
      sections[k]={state:'ready',observedAt:v.observedAt,actionCount:v.actionCount,reviewCount:v.reviewCount};
    else if(v.state==='unavailable'&&v.actionCount===null&&v.reviewCount===null)
      sections[k]={state:'unavailable',reason:'unavailable',actionCount:null,reviewCount:null};
    else return null;
  }
  const seen=new Set<string>(),actions:Action[]=[];
  for(const a of d.actions){
    if(!obj(a))return null;
    if(a.category==='receivable'&&financialAccess==='restricted')continue;
    if(typeof a.category!=='string'||!categories.includes(a.category as Category))return null;
    const category=a.category as Category;
    if(typeof a.recordId!=='string'||!id.test(a.recordId)||a.key!==category+':'+a.recordId||
      seen.has(a.key)||typeof a.reason!=='string'||!(reasons[category] as readonly string[]).includes(a.reason)||
      (a.priority!==1&&a.priority!==2&&a.priority!==3)||sections[category].state!=='ready')return null;
    const action:Action={key:a.key,category,recordId:a.recordId,reason:a.reason,priority:a.priority};
    if(a.dueDate!==undefined){if(!day(a.dueDate))return null;action.dueDate=a.dueDate;}
    if(category==='verification'){
      if(!Array.isArray(a.inventoryReasons)||!a.inventoryReasons.length||
        !a.inventoryReasons.every(v=>typeof v==='string'&&(inventoryReasons as readonly string[]).includes(v)))return null;
      action.inventoryReasons=[...new Set(a.inventoryReasons as string[])];
    }
    if(category==='receivable'&&a.outstandingPaise!==undefined){
      if(!count(a.outstandingPaise))return null;action.outstandingPaise=a.outstandingPaise;
    }
    seen.add(a.key);actions.push(action);
  }
  for(const k of categories)if(sections[k].state==='ready'&&sections[k].actionCount!==actions.filter(a=>a.category===k).length)return null;
  const f=d.receivables;
  let receivables:OperationalReport['daily']['receivables'];
  if(financialAccess==='restricted')receivables={state:'restricted',outstandingPaise:null,overduePaise:null};
  else if(f.state==='ready'&&f.currency==='INR'&&count(f.outstandingPaise)&&count(f.overduePaise)&&
    f.overduePaise<=f.outstandingPaise&&sections.receivable.state==='ready')
    receivables={state:'ready',outstandingPaise:f.outstandingPaise,overduePaise:f.overduePaise};
  else if(f.state==='unavailable'&&f.outstandingPaise===null&&f.overduePaise===null)
    receivables={state:'unavailable',outstandingPaise:null,overduePaise:null};
  else return null;
  actions.sort((a,b)=>a.priority-b.priority||(a.dueDate??'9999-12-31').localeCompare(b.dueDate??'9999-12-31')||a.key.localeCompare(b.key));
  return {inventory,financialAccess,daily:{state:d.state==='partial'||inventory.state==='unavailable'||
    Object.values(sections).some(v=>v.state!=='ready')||receivables.state!=='ready'?'partial':'ready',
    asOfDate:d.asOfDate,horizonDays:d.horizonDays,sections,actions,receivables}};
}
export type DashboardLoad={state:'ready';report:OperationalReport}|{state:'denied'|'unavailable'|'error'|'obsolete'};
type Transport=(signal:AbortSignal)=>Promise<{status:number;ok:boolean;data?:unknown}>;
const transport:Transport=signal=>apiRequest<unknown>(OPERATIONAL_PATH,{method:'GET',cache:'no-store',signal},false);
/** No renewal, no storage, no fallback. Reject changed session or token after
 * awaited work, even if a transport ignores abort. */
export async function loadOperationalDashboard(provider:OperationalSessionProvider,expectedKey:string,signal:AbortSignal,
  request:Transport=transport,readToken:()=>string|null=getInMemoryAccessToken):Promise<DashboardLoad>{
  const s=provider.getSession(),token=readToken();
  if(signal.aborted||sessionKey(s)!==expectedKey)return {state:'obsolete'};
  if(!s||!token)return {state:'denied'};
  const current=()=>!signal.aborted&&sessionKey(provider.getSession())===expectedKey&&readToken()===token;
  try{
    const result=await request(signal);
    if(!current())return {state:'obsolete'};
    if(result.status===401||result.status===403)return {state:'denied'};
    if(result.status===503||result.status===404)return {state:'unavailable'};
    if(result.status!==200||!result.ok||!obj(result.data)||result.data.ok!==true)return {state:'error'};
    const report=decodeOperationalReport(result.data.report,s);
    return report?{state:'ready',report}:{state:'error'};
  }catch{return {state:current()?'error':'obsolete'};}
}
