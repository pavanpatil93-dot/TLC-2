import type { OperationalInventoryReport } from './superAdminInventoryMetrics.js';
import type { CrmStage } from '../src/types/tlc.js';

export type OperationalSource<T> =
  | { state:'complete'; observedAt:string; records:readonly T[] }
  | { state:'partial'|'unavailable'; reason:'not-loaded'|'read-failed'|'incomplete-scope' };
type ScopedRecord = { id:string; segment:'Commercial'|'Residential' };
export type FollowUpLead = ScopedRecord & { status:CrmStage; nextFollowUp?:string };
/** Adapter must resolve canonical commercial scope and actual confirmed schedule.
 * Preferred enquiry dates alone are not confirmation evidence. */
export type ScheduledVisit = ScopedRecord & {
  status:'Confirmed'|'Requested'|'Completed'|'Cancelled'; scheduledDate?:string;
};
export type NegotiationRecord = ScopedRecord & {
  status:'Active'|'Closed'|'Cancelled'; nextActionDate?:string;
};
/** Only reconciled, persisted billing/receipt evidence may populate this port.
 * CrmDealItem.brokerageAmount and stage are not a receivables ledger. */
export type ReceivableRecord = ScopedRecord & {
  state:'Open'|'Settled'|'Void'|'Disputed'; currency:'INR'; evidence:'reconciled-ledger'|'unconfirmed';
  billedPaise:number; receivedPaise:number; creditedPaise:number; dueDate?:string;
};
type Category = 'verification'|'follow-up'|'site-visit'|'negotiation'|'receivable';
type Reason = 'inventory-review'|'follow-up-overdue'|'follow-up-today'|'follow-up-date-review'|
  'visit-overdue-review'|'visit-today'|'visit-upcoming'|'visit-date-review'|
  'negotiation-overdue'|'negotiation-today'|'negotiation-review'|
  'receivable-overdue'|'receivable-today'|'receivable-upcoming'|'receivable-date-review'|'receivable-evidence-review';
export type DailyAction = { key:string; category:Category; recordId:string; reason:Reason;
  priority:1|2|3; dueDate?:string; outstandingPaise?:number; inventoryReasons?:string[] };
type Section =
  | { state:'ready'; observedAt:string; actionCount:number; reviewCount:number }
  | { state:'unavailable'; reason:string; actionCount:null; reviewCount:null };
export type DailyActionInput = {
  inventory:OperationalInventoryReport; followUps:OperationalSource<FollowUpLead>;
  visits:OperationalSource<ScheduledVisit>; negotiations:OperationalSource<NegotiationRecord>;
  receivables:OperationalSource<ReceivableRecord>;
};
const dayMs=86400000;
const idPattern=/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
function dateOnly(value:unknown):number|null {
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return null;
  const n=Date.parse(value+'T00:00:00Z');
  return Number.isFinite(n)&&new Date(n).toISOString().slice(0,10)===value?n:null;
}
function unavailable(reason:string):Section{return {state:'unavailable',reason,actionCount:null,reviewCount:null};}
function timestamp(value:unknown):value is string{
  return typeof value==='string'&&/^\d{4}-\d{2}-\d{2}T/.test(value)&&Number.isFinite(Date.parse(value));
}
const leadStatuses=new Set(['New','Contacted','Exploring Market','Details Shared','Site Visit Pending','Site Visit Done','Negotiation','Closed Won','Closed Lost']);
const verificationReasons=new Set(['source-missing','pending-submission','verification-required','availability-unconfirmed','verification-date-missing','verification-overdue','verified-unpublished']);
const order:Category[]=['verification','site-visit','follow-up','negotiation','receivable'];
/** Read-only, admin integration candidate. Caller must authorize an active scoped
 * commercial manager and supply independently complete, canonical server snapshots.
 * No communication, assignment, state changes, or payment inference. */
export function buildDailyOperationalActions(input:DailyActionInput,asOfDate:string,horizonDays=7){
  const asOf=dateOnly(asOfDate);
  if(asOf===null||!Number.isSafeInteger(horizonDays)||horizonDays<0||horizonDays>90)
    return {state:'unavailable' as const,reason:'invalid-business-date-or-horizon',sections:null,actions:null,receivables:null};
  const horizon=asOf+horizonDays*dayMs;
  const sections={} as Record<Category,Section>;
  const actions:DailyAction[]=[];
  const make=(category:Category,recordId:string,reason:Reason,priority:1|2|3,extra:Partial<Pick<DailyAction,'dueDate'|'outstandingPaise'|'inventoryReasons'>>={}):DailyAction=>
    ({key:category+':'+recordId,category,recordId,reason,priority,...extra});
  function collect<T extends ScopedRecord>(category:Category,source:OperationalSource<T>,
    classify:(record:T)=>DailyAction|null|undefined){
    if(source.state!=='complete'){sections[category]=unavailable(source.reason);return;}
    if(!timestamp(source.observedAt)||!Array.isArray(source.records)){sections[category]=unavailable('invalid-source');return;}
    const ids=new Set<string>(), staged:DailyAction[]=[];
    try{
      for(const row of source.records){
        if(!row||typeof row.id!=='string'||!idPattern.test(row.id)||ids.has(row.id)||!['Commercial','Residential'].includes(row.segment)){
          sections[category]=unavailable('invalid-or-duplicate-record');return;
        }
        ids.add(row.id);if(row.segment==='Residential')continue;
        const action=classify(row);
        if(action===undefined){sections[category]=unavailable('invalid-record-state');return;}
        if(action)staged.push(action);
      }
    }catch{sections[category]=unavailable('invalid-source');return;}
    actions.push(...staged);
    sections[category]={state:'ready',observedAt:source.observedAt,actionCount:staged.length,
      reviewCount:staged.filter(a=>a.reason.endsWith('-review')).length};
  }
  if(input.inventory.state!=='ready')sections.verification=unavailable(input.inventory.reason);
  else if(input.inventory.asOfDate!==asOfDate||!timestamp(input.inventory.observedAt))sections.verification=unavailable('inventory-date-mismatch');
  else{
    const ids=new Set<string>(), staged:DailyAction[]=[];
    let invalid=false;
    for(const row of input.inventory.queue){
      if(!row||typeof row.propertyId!=='string'||!idPattern.test(row.propertyId)||ids.has(row.propertyId)||!Array.isArray(row.reasons)||!row.reasons.length||
          row.reasons.some(r=>!verificationReasons.has(r))){invalid=true;break;}
      ids.add(row.propertyId);
      staged.push(make('verification',row.propertyId,'inventory-review',
        row.reasons.includes('source-missing')?1:2,{inventoryReasons:[...new Set(row.reasons)]}));
    }
    if(invalid)sections.verification=unavailable('invalid-or-duplicate-record');
    else{actions.push(...staged);sections.verification={state:'ready',observedAt:input.inventory.observedAt,
      actionCount:staged.length,reviewCount:staged.length};}
  }
  collect('follow-up',input.followUps,row=>{
    if(!leadStatuses.has(row.status))return undefined;
    if(row.status==='Closed Won'||row.status==='Closed Lost')return null;
    const due=dateOnly(row.nextFollowUp);
    if(due===null)return make('follow-up',row.id,'follow-up-date-review',3);
    if(due>asOf)return null;
    return make('follow-up',row.id,due<asOf?'follow-up-overdue':'follow-up-today',due<asOf?1:2,{dueDate:row.nextFollowUp});
  });
  collect('site-visit',input.visits,row=>{
    if(!['Confirmed','Requested','Completed','Cancelled'].includes(row.status))return undefined;
    if(row.status!=='Confirmed')return null;
    const due=dateOnly(row.scheduledDate);
    if(due===null)return make('site-visit',row.id,'visit-date-review',2);
    if(due>horizon)return null;
    return make('site-visit',row.id,due<asOf?'visit-overdue-review':due===asOf?'visit-today':'visit-upcoming',
      due<=asOf?1:3,{dueDate:row.scheduledDate});
  });
  collect('negotiation',input.negotiations,row=>{
    if(!['Active','Closed','Cancelled'].includes(row.status))return undefined;
    if(row.status!=='Active')return null;
    const due=dateOnly(row.nextActionDate);
    if(due===null)return make('negotiation',row.id,'negotiation-review',2);
    if(due>asOf)return make('negotiation',row.id,'negotiation-review',3,{dueDate:row.nextActionDate});
    return make('negotiation',row.id,due<asOf?'negotiation-overdue':'negotiation-today',due<asOf?1:2,{dueDate:row.nextActionDate});
  });
  let outstanding=0, overdue=0, unresolved=false;
  collect('receivable',input.receivables,row=>{
    if(!['Open','Settled','Void','Disputed'].includes(row.state))return undefined;
    if(row.state==='Void')return null;
    const numbers=[row.billedPaise,row.receivedPaise,row.creditedPaise];
    const balance=row.billedPaise-row.receivedPaise-row.creditedPaise;
    if(row.evidence!=='reconciled-ledger'||row.currency!=='INR'||row.state==='Disputed'||
        numbers.some(n=>!Number.isSafeInteger(n)||n<0)||!Number.isSafeInteger(balance)||balance<0||
        (row.state==='Settled'&&balance!==0)){
      unresolved=true;return make('receivable',row.id,'receivable-evidence-review',2);
    }
    if(balance===0)return null;
    outstanding+=balance;
    if(!Number.isSafeInteger(outstanding)){unresolved=true;}
    const due=dateOnly(row.dueDate);
    if(due===null){unresolved=true;return make('receivable',row.id,'receivable-date-review',2,{outstandingPaise:balance});}
    if(due<asOf)overdue+=balance;
    if(!Number.isSafeInteger(overdue))unresolved=true;
    if(due>horizon)return null;
    return make('receivable',row.id,due<asOf?'receivable-overdue':due===asOf?'receivable-today':'receivable-upcoming',
      due<asOf?1:due===asOf?2:3,{dueDate:row.dueDate,outstandingPaise:balance});
  });
  // Partial evidence must not be reported as total outstanding or overdue.
  const receivables=sections.receivable.state==='ready'&&!unresolved
    ? {state:'ready' as const,currency:'INR' as const,outstandingPaise:outstanding,overduePaise:overdue}
    : {state:'unavailable' as const,currency:'INR' as const,outstandingPaise:null,overduePaise:null};
  actions.sort((a,b)=>a.priority-b.priority || (a.dueDate??'9999-12-31').localeCompare(b.dueDate??'9999-12-31') ||
    order.indexOf(a.category)-order.indexOf(b.category)||a.key.localeCompare(b.key));
  return {state:Object.values(sections).every(s=>s.state==='ready')&&!unresolved?'ready' as const:'partial' as const,
    asOfDate,horizonDays,sections,actions,receivables};
}
