import React, { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../../src/index.css';
import { OperationalDashboard } from '../../src/components/OperationalDashboard';
import { setInMemoryAccessToken } from '../../src/lib/apiClient';
import { categories, metricKeys, type OperationalSession, type OperationalSessionProvider } from '../../src/lib/operationalDashboardClient';
import { UserRole } from '../../src/types/tlc';

const admin:OperationalSession={accountId:'synthetic-admin',generation:1,role:UserRole.SUPER_ADMIN,status:'Active',division:'Commercial',tokenVerified:true};
let session:OperationalSession|null=admin, generation=1;
const listeners=new Set<()=>void>();
const provider:OperationalSessionProvider={getSession:()=>session,subscribe:fn=>{listeners.add(fn);return()=>{listeners.delete(fn);}}};
setInMemoryAccessToken('fixture-token-1');
const pending=new Map<number,{resolve:(r:Response)=>void;signal:AbortSignal|null;authorization:string|null;cache:RequestCache|undefined}>();
let sequence=0;
const realFetch=window.fetch.bind(window);
window.fetch=(input,init)=>{
  if(typeof input!=='string'||input!=='/api/admin/operational-dashboard')return realFetch(input,init);
  // Intentionally ignore abort when completing: consumer must reject obsolete responses.
  return new Promise(resolve=>pending.set(++sequence,{resolve,signal:init?.signal??null,
    authorization:new Headers(init?.headers).get('Authorization'),cache:init?.cache}));
};
const date='2026-12-16', observedAt='2026-12-16T02:00:00Z';
function report(kind:string){
  const metrics=Object.fromEntries(metricKeys.map(k=>[k,0]));
  const sections=Object.fromEntries(categories.map(k=>[k,{state:'ready',observedAt,actionCount:0,reviewCount:0}]));
  const actions:Array<Record<string,unknown>>=[];
  let amount=0;
  if(kind==='finance'||kind==='many'){
    amount=123456;sections.receivable.actionCount=1;
    actions.push({key:'receivable:invoice-fixture',category:'receivable',recordId:'invoice-fixture',
      reason:'receivable-overdue',priority:1,dueDate:'2026-12-15',outstandingPaise:amount,private:'PRIVATE_LEDGER'});
  }
  if(kind==='many'){
    sections['follow-up'].actionCount=24;
    for(let i=0;i<24;i++)actions.push({key:'follow-up:task-'+i,category:'follow-up',recordId:'task-'+i,
      reason:'follow-up-today',priority:2,dueDate:date,private:'PRIVATE_CONTACT'});
  }
  const base={schemaVersion:1,scope:'Commercial',financialAccess:'permitted',
    inventory:{state:'ready',observedAt,asOfDate:date,staleAfterDays:60,metrics},
    daily:{state:'ready',asOfDate:date,horizonDays:7,sections,actions,
      receivables:{state:'ready',currency:'INR',outstandingPaise:amount,overduePaise:amount}}};
  if(kind==='partial')return {...base,inventory:{state:'unavailable',metrics:null},daily:{...base.daily,state:'partial',
    sections:{...sections,verification:{state:'unavailable',actionCount:null,reviewCount:null}},
    receivables:{state:'unavailable',outstandingPaise:null,overduePaise:null}}};
  return base;
}
const opened:Array<{category:string;recordId:string}>=[];
const fixture={
  pending:()=>Array.from(pending,([id,p])=>({id,aborted:p.signal?.aborted??false,authorization:p.authorization,cache:p.cache})),
  change:(mode:'admin'|'manager'|'readonly'|'logout'|'same')=>{
    generation++;
    session=mode==='logout'?null:{...admin,generation,accountId:mode==='manager'?'synthetic-manager':admin.accountId,
      role:mode==='manager'?UserRole.COMMERCIAL_MANAGER:mode==='readonly'?UserRole.READ_ONLY:UserRole.SUPER_ADMIN};
    setInMemoryAccessToken(session?'fixture-token-'+generation:null);
    for(const fn of listeners)fn();
  },
  complete:(id:number,kind='empty')=>{
    const p=pending.get(id);if(!p)return false;pending.delete(id);
    const status=kind==='unavailable'?503:kind==='denied'?403:kind==='error'?500:200;
    const body=status!==200?{ok:false,message:'PRIVATE_SERVER_ERROR'}:kind==='malformed'?{ok:true,report:{schemaVersion:2}}:{ok:true,report:report(kind)};
    p.resolve(new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}}));return true;
  },
  opened:()=>opened.slice()
};
Object.assign(window,{operationalFixture:fixture});
createRoot(document.getElementById('root')!).render(<StrictMode><main className="mx-auto max-w-6xl p-3 sm:p-6">
  <OperationalDashboard sessionProvider={provider} onOpenAction={(category,recordId)=>opened.push({category,recordId})}/>
</main></StrictMode>);
