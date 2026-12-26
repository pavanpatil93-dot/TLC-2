import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { categories, loadOperationalDashboard, sessionKey, type Action, type Category,
  type DashboardLoad, type OperationalReport, type OperationalSessionProvider } from '../lib/operationalDashboardClient';
import { getInMemoryAccessToken } from '../lib/apiClient';

const categoryLabels:Record<Category,string>={verification:'Property verification','follow-up':'Client follow-ups',
  'site-visit':'Site visits',negotiation:'Negotiations',receivable:'Brokerage receivables'};
const reasonLabels:Record<string,string>={
  'inventory-review':'Review property verification','follow-up-overdue':'Overdue follow-up','follow-up-today':'Follow-up today',
  'follow-up-date-review':'Confirm follow-up date','visit-overdue-review':'Past visit: confirm outcome',
  'visit-today':'Confirmed visit today','visit-upcoming':'Confirmed upcoming visit','visit-date-review':'Confirm visit date',
  'negotiation-overdue':'Overdue negotiation action','negotiation-today':'Negotiation action today','negotiation-review':'Review negotiation',
  'receivable-overdue':'Overdue brokerage','receivable-today':'Brokerage due today','receivable-upcoming':'Upcoming brokerage payment',
  'receivable-date-review':'Confirm payment due date','receivable-evidence-review':'Reconcile financial evidence',
  'source-missing':'Source record missing','pending-submission':'Submission review','verification-required':'Verification required',
  'availability-unconfirmed':'Availability unconfirmed','verification-date-missing':'Verification date missing',
  'verification-overdue':'Verification overdue','verified-unpublished':'Verified but unpublished'
};
const metricCards=[
  ['commercialTotal','Commercial inventory'],['publicEligible','Public eligible'],['verifiedUnpublished','Verified, unpublished'],
  ['availableLease','Verified available · Lease'],['availableSale','Verified available · Sale'],
  ['availablePreLeased','Verified available · Pre-leased']
] as const;
const formatCount=(v:number)=>new Intl.NumberFormat('en-IN').format(v);
const formatMoney=(paise:number)=>{
  const whole=BigInt(paise)/100n,fraction=(BigInt(paise)%100n).toString().padStart(2,'0');
  return '₹'+new Intl.NumberFormat('en-IN').format(whole)+'.'+fraction;
};
const formatDay=(v:string)=>new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeZone:'UTC'}).format(new Date(v+'T00:00:00Z'));
const formatStamp=(v:string)=>new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'}).format(new Date(v))+' IST';
type ViewState=DashboardLoad|{state:'loading'};
type OpenAction=(category:Category,recordId:string)=>void;

function Metric({label,value}:{label:string;value:number|null}){
  return <div className="min-w-0 rounded-xl border border-slate-200 p-3 dark:border-slate-700 sm:p-4">
    <p className="text-xs font-medium text-slate-600 dark:text-slate-300">{label}</p>
    <p className="mt-2 break-words text-xl font-semibold tabular-nums sm:text-2xl">{value===null?'Unavailable':formatCount(value)}</p>
  </div>;
}
function ActionList({actions,onOpenAction}:{actions:Action[];onOpenAction?:OpenAction}){
  const [limit,setLimit]=useState(10);
  const focusIndex=useRef<number|null>(null);
  const list=useRef<HTMLOListElement>(null);
  useLayoutEffect(()=>{
    if(focusIndex.current===null)return;
    const next=list.current?.children.item(focusIndex.current);
    focusIndex.current=null;
    if(next instanceof HTMLElement)next.focus();
  },[limit]);
  return <div className="space-y-3">
    <p className="text-xs text-slate-600 dark:text-slate-300">Showing {formatCount(Math.min(limit,actions.length))} of {formatCount(actions.length)} available actions.</p>
    <ol ref={list} className="divide-y divide-slate-200 rounded-xl border border-slate-200 dark:divide-slate-700 dark:border-slate-700">
      {actions.slice(0,limit).map(a=><li key={a.key} tabIndex={-1} className="flex min-w-0 flex-wrap items-start justify-between gap-3 p-3 focus-visible:outline focus-visible:outline-2 sm:p-4">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-slate-600 dark:text-slate-300">{categoryLabels[a.category]} · P{a.priority}</p>
          <p className="mt-1 break-words text-sm font-semibold">{reasonLabels[a.reason]??'Review action'}</p>
          {a.dueDate&&<p className="mt-1 text-xs">Due {formatDay(a.dueDate)}</p>}
          {a.inventoryReasons?.length&&<p className="mt-1 break-words text-xs text-slate-600 dark:text-slate-300">
            {a.inventoryReasons.map(r=>reasonLabels[r]??'Review required').join(' · ')}
          </p>}
          {a.category==='receivable'&&a.outstandingPaise!==undefined&&
            <p className="mt-1 text-sm font-semibold tabular-nums">{formatMoney(a.outstandingPaise)} outstanding</p>}
        </div>
        {onOpenAction&&<button type="button" className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold focus-visible:outline focus-visible:outline-2 dark:border-slate-600"
          onClick={()=>onOpenAction(a.category,a.recordId)}>Open action<span className="sr-only">: {reasonLabels[a.reason]}</span></button>}
      </li>)}
    </ol>
    {limit<actions.length&&<button type="button" className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium dark:border-slate-600" onClick={()=>{focusIndex.current=limit;setLimit(n=>n+10);}}>Load more ({formatCount(actions.length - limit)} remaining)</button>}
  </div>;
}
function ReportView({report,onOpenAction}:{report:OperationalReport;onOpenAction?:OpenAction}){
  const {inventory,daily}=report, allowedFinance=report.financialAccess==='permitted';
  const actions=daily.actions.filter(a=>allowedFinance||a.category!=='receivable');
  return <>
    <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">Commercial operations · {formatDay(daily.asOfDate)} IST</p>
    {daily.state==='partial'&&<p role="status" className="mt-4 rounded-lg border border-amber-400/60 p-3 text-sm">Some sources are unavailable or restricted. Counts reflect only independently available sections.</p>}
    <div className="mt-5 flex flex-wrap items-baseline justify-between gap-2">
      <h3 className="text-base font-semibold">Inventory snapshot</h3>
      <p className="text-xs text-slate-600 dark:text-slate-300">{inventory.state==='ready'?'Observed '+formatStamp(inventory.observedAt):'Source unavailable'}</p>
    </div>
    <div className="mt-3 grid grid-cols-1 gap-2 min-[380px]:grid-cols-2 lg:grid-cols-3">
      {metricCards.map(([key,label])=><Metric key={key} label={label} value={inventory.state==='ready'?inventory.metrics[key]:null}/>)}
    </div>
    <h3 className="mt-6 text-base font-semibold">Action queues</h3>
    <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">Urgent first · {daily.horizonDays}-day upcoming visit and payment horizon</p>
    <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
      {categories.filter(c => allowedFinance || c !== 'receivable').map(c=>{
        const section=daily.sections[c], restricted=c==='receivable'&&!allowedFinance;
        return <div key={c} className="min-w-0 rounded-xl bg-slate-100 p-3 dark:bg-slate-800">
          <p className="text-sm font-medium">{categoryLabels[c]}</p>
          <p className="mt-1 text-lg font-semibold tabular-nums">{restricted?'Restricted':section.state==='ready'?formatCount(section.actionCount):'Unavailable'}</p>
          {!restricted&&section.state==='ready'&&<p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{formatCount(section.reviewCount)} review actions · {formatStamp(section.observedAt)}</p>}
        </div>;
      })}
    </div>
    {allowedFinance && <div className="mt-6">
      <h3 className="text-base font-semibold">Brokerage receivables</h3>
      {daily.receivables.state!=='ready'?<p className="mt-2 text-sm">Reconciled financial totals unavailable.</p>:
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-700"><p className="text-xs">Outstanding brokerage</p><p className="mt-1 break-words text-xl font-semibold tabular-nums">{formatMoney(daily.receivables.outstandingPaise)}</p></div>
          <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-700"><p className="text-xs">Overdue brokerage</p><p className="mt-1 break-words text-xl font-semibold tabular-nums">{formatMoney(daily.receivables.overduePaise)}</p></div>
        </div>}
    </div>}
    <h3 className="mb-3 mt-6 text-base font-semibold">Prioritized daily actions</h3>
    {actions.length?<ActionList actions={actions} onOpenAction={onOpenAction}/>:
      <p className="text-sm">{daily.state==='ready'?'No actions in the observed sources.':'No actions in available sections; other sources may be unavailable.'}</p>}
  </>;
}
/** Separate presentational boundary for synthetic rendering and future DEV2 mount. */
export function OperationalDashboardView({load,onRefresh,onOpenAction}:{load:ViewState;onRefresh?:()=>void;onOpenAction?:OpenAction}){
  const heading=useId();
  return <section aria-labelledby={heading} aria-busy={load.state==='loading'} className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 id={heading} className="text-xl font-bold tracking-tight">Daily Operational Action Centre</h2>
        <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">Verified source records only</p></div>
      {onRefresh&&<button type="button" disabled={load.state==='loading'} onClick={onRefresh}
        className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium disabled:opacity-50 focus-visible:outline focus-visible:outline-2 dark:border-slate-600">Refresh</button>}
    </div>
    {load.state==='loading'?(
      <div role="status" aria-label="Loading operational data" className="mt-5 space-y-3">
        <div className="grid grid-cols-1 gap-2 min-[380px]:grid-cols-2 lg:grid-cols-3">
          {[0,1,2].map(i=><div key={i} className="h-20 rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse"/>)}
        </div>
        <div className="space-y-2">
          {[0,1,2].map(i=><div key={i} className="h-14 rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse"/>)}
        </div>
      </div>
    ):
      load.state==='ready'?<ReportView report={load.report} onOpenAction={onOpenAction}/>:
      <p role="alert" className="mt-5 text-sm">{load.state==='denied'?'Operational access unavailable for this session. Sign in with an authorized account.':
        load.state==='unavailable'?'Operational sources unavailable. Refresh after source connectivity is restored.':
        load.state==='obsolete'?'Session changed. Refresh after authentication is confirmed.':'Could not validate operational data. Please refresh.'}</p>}
  </section>;
}
function SessionDashboard({provider,expectedKey,onOpenAction}:{provider:OperationalSessionProvider;expectedKey:string;onOpenAction?:OpenAction}){
  const [revision,setRevision]=useState(0);
  const [result,setResult]=useState<{revision:number;load:DashboardLoad}|null>(null);
  useEffect(()=>{
    const controller=new AbortController();let active=true;
    void loadOperationalDashboard(provider,expectedKey,controller.signal).then(load=>{
      if(active&&!controller.signal.aborted&&sessionKey(provider.getSession())===expectedKey)setResult({revision,load});
    });
    return ()=>{active=false;controller.abort();};
  },[provider,expectedKey,revision]);
  const valid=sessionKey(provider.getSession())===expectedKey&&!!getInMemoryAccessToken();
  const load:ViewState=!valid?{state:'denied'}:result?.revision===revision?result.load:{state:'loading'};
  const open:OpenAction|undefined=onOpenAction?(category,recordId)=>{
    if(sessionKey(provider.getSession())===expectedKey&&getInMemoryAccessToken())onOpenAction(category,recordId);
  }:undefined;
  return <OperationalDashboardView load={load} onRefresh={()=>setRevision(n=>n+1)} onOpenAction={open}/>;
}
/** Requires DEV1's verified session provider with synchronous subscription.
 * Remount per authenticated generation; no retained data on logout/account change. */
export function OperationalDashboard({sessionProvider,onOpenAction}:{sessionProvider:OperationalSessionProvider;onOpenAction?:OpenAction}){
  const subscribe=useCallback((listener:()=>void)=>sessionProvider.subscribe(listener),[sessionProvider]);
  const snapshot=useCallback(()=>sessionKey(sessionProvider.getSession()),[sessionProvider]);
  const key=useSyncExternalStore(subscribe,snapshot,()=>null);
  if(!key)return <OperationalDashboardView load={{state:'denied'}}/>;
  return <SessionDashboard key={key} provider={sessionProvider} expectedKey={key} onOpenAction={onOpenAction}/>;
}
