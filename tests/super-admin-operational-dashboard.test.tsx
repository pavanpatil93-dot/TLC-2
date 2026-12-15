import React from 'react';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { OperationalDashboardView } from '../src/components/OperationalDashboard.js';
import { decodeOperationalReport,loadOperationalDashboard,sessionKey,metricKeys,categories,
  type OperationalSession,type OperationalSessionProvider } from '../src/lib/operationalDashboardClient.js';
import { UserRole } from '../src/types/tlc.js';

const admin:OperationalSession={accountId:'admin-fixture',generation:1,role:UserRole.SUPER_ADMIN,status:'Active',division:'Commercial',tokenVerified:true};
const manager={...admin,accountId:'manager-fixture',generation:2,role:UserRole.COMMERCIAL_MANAGER};
const date='2026-12-16',observedAt='2026-12-15T18:00:00Z';
function fixture(){
  return {schemaVersion:1,scope:'Commercial',financialAccess:'permitted',
    inventory:{state:'ready',observedAt,asOfDate:date,staleAfterDays:60,
      metrics:Object.fromEntries(metricKeys.map(k=>[k,0]))},
    daily:{state:'ready',asOfDate:date,horizonDays:7,
      sections:Object.fromEntries(categories.map(k=>[k,{state:'ready',observedAt,actionCount:0,reviewCount:0}])),
      actions:[] as Array<Record<string,unknown>>,
      receivables:{state:'ready',currency:'INR',outstandingPaise:0,overduePaise:0}}};
}
function financialFixture(){
  const f=fixture();f.daily.receivables.outstandingPaise=123456;f.daily.receivables.overduePaise=123456;
  f.daily.sections.receivable.actionCount=1;
  f.daily.actions.push({key:'receivable:invoice-a',category:'receivable',recordId:'invoice-a',reason:'receivable-overdue',priority:1,dueDate:'2026-12-15',outstandingPaise:123456});
  return f;
}
function decode(raw:unknown,s=admin){
  const report=decodeOperationalReport(raw,s);assert.ok(report);return report;
}
function provider(initial:OperationalSession|null=admin){
  let current=initial;const listeners=new Set<()=>void>();
  const p:OperationalSessionProvider={getSession:()=>current,subscribe:fn=>{listeners.add(fn);return()=>{listeners.delete(fn);}}};
  return {p,set:(s:OperationalSession|null)=>{current=s;for(const fn of listeners)fn();}};
}
const success=(report:unknown=fixture())=>({status:200,ok:true,data:{ok:true,report}});
const key=sessionKey(admin)!;
test('complete observed zero is preserved and renders as a real empty report',()=>{
  const report=decode(fixture());assert.equal(report.inventory.metrics?.commercialTotal,0);
  assert.equal(report.daily.state,'ready');assert.equal(report.daily.receivables.outstandingPaise,0);
  const html=renderToStaticMarkup(<OperationalDashboardView load={{state:'ready',report}}/>);
  assert.match(html,/No actions in the observed sources/);assert.match(html,/₹0\.00/);
  assert.doesNotMatch(html,/Source unavailable/);
});
test('partial inventory and source failures render unavailable instead of fabricated zeros',()=>{
  const f=fixture();
  const raw={...f,inventory:{state:'unavailable',metrics:null},daily:{...f.daily,state:'partial',
    sections:{...f.daily.sections,verification:{state:'unavailable',actionCount:null,reviewCount:null}},
    receivables:{state:'unavailable',outstandingPaise:null,overduePaise:null}}};
  const report=decode(raw);assert.equal(report.inventory.metrics,null);
  const html=renderToStaticMarkup(<OperationalDashboardView load={{state:'ready',report}}/>);
  assert.match(html,/Some sources are unavailable or restricted/);assert.match(html,/Source unavailable/);
  assert.match(html,/Reconciled financial totals unavailable/);assert.doesNotMatch(html,/No actions in the observed sources|₹0\.00/);
});
test('manager strips financial actions and totals even if server returns permitted financial payload',()=>{
  const report=decode(financialFixture(),manager);assert.equal(report.financialAccess,'restricted');
  assert.equal(report.daily.receivables.outstandingPaise,null);assert.equal(report.daily.actions.length,0);
  const html=renderToStaticMarkup(<OperationalDashboardView load={{state:'ready',report}}/>);
  assert.match(html,/Financial access restricted/);assert.doesNotMatch(html,/₹|invoice-a|1,234\.56/);
});
test('verified financial amounts use integer paise and do not expose invoice identity in markup',()=>{
  const report=decode(financialFixture());const html=renderToStaticMarkup(<OperationalDashboardView load={{state:'ready',report}}/>);
  assert.match(html,/₹1,234\.56/);assert.doesNotMatch(html,/invoice-a/);
});
test('explicit decoder strips unexpected internal fields and rejects malformed metrics',()=>{
  const f=fixture();const raw={...f,secret:'PRIVATE_ROOT',inventory:{...f.inventory,metrics:{...f.inventory.metrics,secret:'PRIVATE_METRIC'}},
    daily:{...f.daily,sections:{...f.daily.sections,verification:{...f.daily.sections.verification,secret:'PRIVATE_SECTION'}}}};
  assert.doesNotMatch(JSON.stringify(decode(raw)),/PRIVATE_/);
  for(const value of [-1,1.5,'0',null,Number.MAX_SAFE_INTEGER+1]){
    const bad={...f,inventory:{...f.inventory,metrics:{...f.inventory.metrics,commercialTotal:value}}};
    assert.equal(decodeOperationalReport(bad,admin),null);
  }
  assert.equal(decodeOperationalReport({...f,schemaVersion:2},admin),null);
  assert.equal(decodeOperationalReport({...f,scope:'Residential'},admin),null);
});
test('invalid dates, incoherent counts, duplicate actions and cross-category reasons fail closed',()=>{
  const f=financialFixture();
  assert.equal(decodeOperationalReport({...f,daily:{...f.daily,asOfDate:'2026-02-30'}},admin),null);
  assert.equal(decodeOperationalReport({...f,daily:{...f.daily,actions:[]}},admin),null);
  assert.equal(decodeOperationalReport({...f,daily:{...f.daily,actions:[...f.daily.actions,...f.daily.actions]}},admin),null);
  assert.equal(decodeOperationalReport({...f,daily:{...f.daily,actions:[{...f.daily.actions[0],reason:'visit-today'}]}},admin),null);
  assert.equal(decodeOperationalReport({...f,daily:{...f.daily,receivables:{...f.daily.receivables,overduePaise:123457}}},admin),null);
});
test('prioritized actions are sorted and private extra fields are omitted',()=>{
  const f=fixture();f.daily.sections['follow-up'].actionCount=2;
  f.daily.actions.push({key:'follow-up:b',category:'follow-up',recordId:'b',reason:'follow-up-today',priority:2,dueDate:date,phone:'PRIVATE_PHONE'},
    {key:'follow-up:a',category:'follow-up',recordId:'a',reason:'follow-up-overdue',priority:1,dueDate:'2026-12-15'});
  const report=decode(f);assert.deepEqual(report.daily.actions.map(x=>x.recordId),['a','b']);
  const html=renderToStaticMarkup(<OperationalDashboardView load={{state:'ready',report}}/>);
  assert.ok(html.indexOf('Overdue follow-up')<html.indexOf('Follow-up today'));
  assert.doesNotMatch(html,/PRIVATE_PHONE/);
});
test('loading, denied, unavailable and error states render no private metric values',()=>{
  for(const state of ['loading','denied','unavailable','error','obsolete'] as const){
    const html=renderToStaticMarkup(<OperationalDashboardView load={{state}}/>);
    assert.doesNotMatch(html,/Outstanding brokerage|Commercial inventory|₹/);
    assert.match(html,state==='loading'?/role="status"/:/role="alert"/);
  }
});
test('session keys reject unauthorized accounts and distinguish same-account new generations',()=>{
  assert.equal(sessionKey({...admin,status:'Pending Approval'}),null);
  assert.equal(sessionKey({...admin,role:UserRole.READ_ONLY}),null);
  assert.equal(sessionKey({...admin,division:'Residential'}),null);
  assert.notEqual(sessionKey({...admin,generation:2}),key);
  assert.notEqual(sessionKey(manager),key);
});
test('unauthorized or changed session before fetch never invokes transport',async()=>{
  let calls=0;const {p}=provider(null);const request=async()=>{calls++;return success();};
  assert.equal((await loadOperationalDashboard(p,key,new AbortController().signal,request,()=>null)).state,'obsolete');
  const q=provider();assert.equal((await loadOperationalDashboard(q.p,key,new AbortController().signal,request,()=>null)).state,'denied');
  assert.equal(calls,0);
});
test('late response after account change, same-account generation change or logout is discarded',async()=>{
  for(const next of [manager,{...admin,generation:2},null]){
    const q=provider();let resolve!:(v:ReturnType<typeof success>)=>void;
    const pending=loadOperationalDashboard(q.p,key,new AbortController().signal,()=>new Promise(r=>{resolve=r;}),()=> 'token-a');
    q.set(next);resolve(success(financialFixture()));assert.equal((await pending).state,'obsolete');
  }
});
test('aborted transport and token changes discard even successful private responses',async()=>{
  const q=provider();
  for(const scenario of ['abort','token'] as const){
    const controller=new AbortController();let token='token-a';let resolve!:(v:ReturnType<typeof success>)=>void;
    const pending=loadOperationalDashboard(q.p,key,controller.signal,()=>new Promise(r=>{resolve=r;}),()=>token);
    if(scenario==='abort')controller.abort();else token='token-b';
    resolve(success(financialFixture()));assert.equal((await pending).state,'obsolete');
  }
});
test('HTTP failures and malformed responses do not return stale data or raw server errors',async()=>{
  const q=provider();
  for(const [status,state] of [[401,'denied'],[403,'denied'],[503,'unavailable'],[404,'unavailable'],[500,'error'],[200,'error']] as const){
    const load=await loadOperationalDashboard(q.p,key,new AbortController().signal,
      async()=>({status,ok:status===200,data:{ok:true,report:{message:'PRIVATE_ERROR'}}}),()=> 'token-a');
    assert.deepEqual(load,{state});
  }
  const good=await loadOperationalDashboard(q.p,key,new AbortController().signal,async()=>success(),()=> 'token-a');
  assert.equal(good.state,'ready');
});
