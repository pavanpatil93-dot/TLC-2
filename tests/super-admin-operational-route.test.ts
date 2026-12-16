import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import { createAuthMiddlewares, type AuthService } from '../server/auth.js';
import { createOperationalDashboardRouter, OPERATIONAL_DASHBOARD_PATH, projectOperationalDashboard } from '../server/superAdminOperationalRoute.js';
import { assembleOperationalSources, type OperationalSourceReader, type CanonicalFollowUp, type CanonicalReceivable } from '../server/superAdminOperationalAssembler.js';
import type { AuthenticatedPrincipal } from '../server/roles.js';
import { UserRole, InventoryTab, ArchiveStatus, AvailabilityStatus, VerificationStatus, type PropertyItem } from '../src/types/tlc.js';

const now=new Date('2026-12-15T19:00:00Z'), observedAt='2026-12-15T18:00:00Z', date='2026-12-16';
const admin:AuthenticatedPrincipal={id:'admin-fixture',email:'PRIVATE_EMAIL',name:'PRIVATE_NAME',phone:'PRIVATE_PHONE',
  role:UserRole.SUPER_ADMIN,status:'Active',division:'All Businesses',authProvider:'staff',tokenVerified:true};
const manager={...admin,id:'manager-fixture',role:UserRole.COMMERCIAL_MANAGER,division:'Commercial' as const};
const property={id:'property-a',propertyCode:'CP-A',portfolio:'Commercial',tab:InventoryTab.OFFICE_LEASE,
  projectName:'Synthetic tower',location:'Kharadi',archiveStatus:ArchiveStatus.ACTIVE,availabilityStatus:AvailabilityStatus.NOT_CONFIRMED,
  verificationStatus:VerificationStatus.PENDING,approvalStatus:'Pending Review',ownerPhone:'PRIVATE_OWNER'} as PropertyItem;
const follow:CanonicalFollowUp={id:'task-a',segment:'Commercial',status:'Contacted',nextFollowUp:date,taskVersion:1,taskState:'Open',
  taskEvidence:{recordId:'task-a',version:1,evidenceId:'PRIVATE_EVIDENCE'}};
const invoice:CanonicalReceivable={id:'invoice-a',segment:'Commercial',state:'Open',currency:'INR',evidence:'reconciled-ledger',
  billedPaise:100000,receivedPaise:20000,creditedPaise:10000,dueDate:date,ledgerVersion:1,
  reconciliation:{recordId:'invoice-a',version:1,evidenceId:'PRIVATE_LEDGER',kind:'invoice-reconciliation',reconciledAt:observedAt}};
type Scope=Parameters<NonNullable<OperationalSourceReader['readInventory']>>[0];
function envelope<T,K extends 'inventory'|'follow-up'|'visit'|'negotiation'|'receivable'>(scope:Scope,source:K,records:T[]){
  return {state:'complete' as const,source,authority:'canonical-repository' as const,scope,observedAt,records};
}
const empty=():OperationalSourceReader=>({
  readInventory:async s=>envelope(s,'inventory',[]),readFollowUps:async s=>envelope(s,'follow-up',[]),
  readVisits:async s=>envelope(s,'visit',[]),readNegotiations:async s=>envelope(s,'negotiation',[]),
  readReceivables:async s=>envelope(s,'receivable',[]),
});
type HttpResult={status:number; headers:Headers; body:any};
async function withApi(reader:OperationalSourceReader,run:(request:(token?:string,opts?:RequestInit,path?:string)=>Promise<HttpResult>)=>Promise<void>,clock=()=>now){
  const principals:Record<string,AuthenticatedPrincipal>={admin,manager,pending:{...admin,status:'Pending Approval'},
    suspended:{...admin,status:'Suspended'},broker:{...admin,role:UserRole.BROKER},
    readonly:{...admin,role:UserRole.READ_ONLY},residential:{...admin,division:'Residential'}};
  const app=express();
  const auth=createAuthMiddlewares({verifyAccessToken:async(token:string)=>principals[token]??null} as unknown as AuthService);
  app.use(auth.attachPrincipal);
  app.use(OPERATIONAL_DASHBOARD_PATH,createOperationalDashboardRouter(reader,{clock}));
  const server=app.listen(0,'127.0.0.1');
  try{
    await once(server,'listening');const addr=server.address();assert.ok(addr&&typeof addr!=='string');
    await run(async(token,opts={},path=OPERATIONAL_DASHBOARD_PATH)=>{
      const headers=new Headers(opts.headers);if(token)headers.set('Authorization','Bearer '+token);
      const res=await fetch('http://127.0.0.1:'+addr.port+path,{...opts,headers});
      return {status:res.status,headers:res.headers,body:await res.json()};
    });
  }finally{server.closeAllConnections();await new Promise<void>((resolve,reject)=>server.close(err=>err?reject(err):resolve()));}
}
function privateResponse(r:HttpResult){
  assert.match(r.headers.get('cache-control')??'',/private/);assert.match(r.headers.get('cache-control')??'',/no-store/);
  assert.match(r.headers.get('vary')??'',/Authorization/i);assert.match(r.headers.get('vary')??'',/Cookie/i);
  assert.equal(r.headers.get('etag'),null);
}
test('anonymous and invalid sessions receive 401 before repository reads',async()=>{
  let calls=0;await withApi({readInventory:async s=>{calls++;return envelope(s,'inventory',[]);}},async request=>{
    for(const token of [undefined,'invalid']){const r=await request(token,{headers:{'X-Role':'Super Administrator'}});assert.equal(r.status,401);privateResponse(r);}
  });assert.equal(calls,0);
});
test('pending, suspended, external, read-only and residential roles cannot access report',async()=>{
  let calls=0;await withApi({readInventory:async s=>{calls++;return envelope(s,'inventory',[]);}},async request=>{
    for(const token of ['pending','suspended','broker','readonly','residential']){
      const r=await request(token);assert.equal(r.status,403);privateResponse(r);assert.deepEqual(r.body,{ok:false,code:'FORBIDDEN'});
    }
  });assert.equal(calls,0);
});
test('only GET without selectors is accepted; writes and forged query scope rejected before reads',async()=>{
  let calls=0;await withApi({readInventory:async s=>{calls++;return envelope(s,'inventory',[]);}},async request=>{
    for(const method of ['POST','PATCH','PUT','DELETE']){
      const r=await request('admin',{method,headers:{'Content-Type':'application/json'},body:JSON.stringify({actorId:'other'})});
      assert.equal(r.status,405);assert.equal(r.headers.get('allow'),'GET');privateResponse(r);
    }
    const r=await request('admin',{},OPERATIONAL_DASHBOARD_PATH+'?actorId=other&asOfDate=2027-01-01');
    assert.equal(r.status,400);privateResponse(r);
  });assert.equal(calls,0);
});
test('complete authorized empty sources return actual zeros and server-derived IST date',async()=>{
  await withApi(empty(),async request=>{
    const r=await request('admin');assert.equal(r.status,200);privateResponse(r);
    assert.equal(r.body.report.schemaVersion,1);assert.equal(r.body.report.scope,'Commercial');
    assert.equal(r.body.report.daily.asOfDate,date);assert.equal(r.body.report.daily.state,'ready');
    assert.equal(r.body.report.inventory.metrics.commercialTotal,0);assert.equal(r.body.report.daily.receivables.outstandingPaise,0);
    assert.deepEqual(r.body.report.daily.actions,[]);
  });
});
test('real HTTP projection omits raw inventory, contacts, source evidence and actor details',async()=>{
  await withApi({...empty(),readInventory:async s=>envelope(s,'inventory',[property]),
    readFollowUps:async s=>envelope(s,'follow-up',[follow]),readReceivables:async s=>envelope(s,'receivable',[invoice])},async request=>{
    const r=await request('admin');assert.equal(r.status,200);privateResponse(r);
    const report=r.body.report;assert.equal(report.inventory.metrics.commercialTotal,1);
    assert.equal(report.daily.actions.length,3);assert.equal(report.daily.receivables.outstandingPaise,70000);
    assert.equal(report.inventory.queue,undefined);assert.doesNotMatch(JSON.stringify(r.body),/PRIVATE_|admin-fixture|CP-A/);
  });
});
test('commercial manager cannot call financial reader and never receives amounts',async()=>{
  let calls=0;await withApi({...empty(),readReceivables:async s=>{calls++;return envelope(s,'receivable',[invoice]);}},async request=>{
    const r=await request('manager');assert.equal(r.status,200);privateResponse(r);
    assert.equal(r.body.report.financialAccess,'restricted');assert.equal(r.body.report.daily.receivables.state,'restricted');
    assert.equal(r.body.report.daily.receivables.outstandingPaise,null);
    assert.equal(r.body.report.daily.sections.receivable.reason,'restricted');
  });assert.equal(calls,0);
});
test('independent failures return partial report, sanitized error and genuine available actions',async()=>{
  await withApi({...empty(),readInventory:async()=>{throw Error('PRIVATE_DB_SECRET');},
    readFollowUps:async s=>envelope(s,'follow-up',[follow]),readVisits:async()=>({state:'partial',reason:'incomplete-scope'})},async request=>{
    const r=await request('admin');assert.equal(r.status,200);privateResponse(r);
    assert.equal(r.body.report.daily.state,'partial');assert.equal(r.body.report.inventory.metrics,null);
    assert.equal(r.body.report.daily.sections['site-visit'].actionCount,null);assert.equal(r.body.report.daily.actions.length,1);
    assert.doesNotMatch(JSON.stringify(r.body),/PRIVATE_DB_SECRET/);
  });
});
test('all missing sources return 503 with null counts, not fabricated empty metrics',async()=>{
  await withApi({},async request=>{
    const r=await request('admin');assert.equal(r.status,503);privateResponse(r);
    assert.equal(r.body.code,'SOURCES_UNAVAILABLE');assert.equal(r.body.report.inventory.metrics,null);
    for(const s of Object.values(r.body.report.daily.sections) as any[])assert.equal(s.actionCount,null);
    assert.equal(r.body.report.daily.receivables.outstandingPaise,null);
  });
});
test('unexpected server failure returns fixed error without stack or raw exception',async()=>{
  await withApi(empty(),async request=>{
    const r=await request('admin');assert.equal(r.status,503);privateResponse(r);
    assert.deepEqual(r.body,{ok:false,code:'OPERATIONAL_DASHBOARD_UNAVAILABLE'});
  },()=>{throw Error('PRIVATE_CLOCK_ERROR');});
});
test('conditional GET never returns cached 304 or ETag, and another role cannot reuse financial response',async()=>{
  await withApi({...empty(),readReceivables:async s=>envelope(s,'receivable',[invoice])},async request=>{
    const a=await request('admin',{headers:{'If-None-Match':'*'}});assert.equal(a.status,200);privateResponse(a);
    assert.equal(a.body.report.daily.receivables.outstandingPaise,70000);
    const b=await request('manager',{headers:{'If-None-Match':'*'}});assert.equal(b.status,200);privateResponse(b);
    assert.equal(b.body.report.daily.receivables.outstandingPaise,null);
    const c=await request('broker',{headers:{'If-None-Match':'*'}});assert.equal(c.status,403);privateResponse(c);
  });
});
test('explicit nested allowlist resists extra internal fields and independently suppresses finance',async()=>{
  const report=await assembleOperationalSources({...empty(),readInventory:async s=>envelope(s,'inventory',[property]),
    readReceivables:async s=>envelope(s,'receivable',[invoice])},admin,{now});
  if(report.inventory.state!=='ready'||report.daily.state==='unavailable')throw Error('fixture unavailable');
  Object.assign(report,{secret:'PRIVATE_ROOT'});
  Object.assign(report.inventory.metrics,{secret:'PRIVATE_METRIC'});
  Object.assign(report.daily.sections.receivable,{secret:'PRIVATE_SECTION'});
  Object.assign(report.daily.actions[0],{secret:'PRIVATE_ACTION'});
  Object.assign(report.daily.receivables,{secret:'PRIVATE_FINANCE'});
  const projected=projectOperationalDashboard(report,admin);
  assert.doesNotMatch(JSON.stringify(projected),/PRIVATE_/);
  const restricted=projectOperationalDashboard(report,manager);
  assert.equal(restricted.financialAccess,'restricted');assert.doesNotMatch(JSON.stringify(restricted),/invoice-a|70000|PRIVATE_/);
});

import { createTlcApiApp, type TlcServerDeps } from '../server/app.js';
test('actual DEV1 app mounts operational route only with explicit trusted reader; scope and cache policy survive',async()=>{
  let reads=0;
  const reader:OperationalSourceReader={readInventory:async scope=>{
    reads++;assert.equal(scope.actorId,admin.id);assert.equal(scope.segment,'Commercial');
    return {...envelope(scope,'inventory',[]),observedAt:new Date().toISOString()};
  }};
  for(const enabled of [false,true]){
    const deps={config:{isProduction:false,resolvedAllowedOrigins:[]},authService:{verifyAccessToken:async(token:string)=>token==='admin'?admin:token==='broker'?{...admin,role:UserRole.BROKER}:null},db:{},masterSheet:{},...(enabled?{operationalSourceReader:reader}:{})} as unknown as TlcServerDeps;
    const server=createTlcApiApp(deps).listen(0,'127.0.0.1');
    try{
      await once(server,'listening');const addr=server.address();assert.ok(addr&&typeof addr!=='string');
      const url='http://127.0.0.1:'+addr.port+OPERATIONAL_DASHBOARD_PATH;
      for(const [token,status] of [[undefined,enabled?401:404],['broker',enabled?403:404],['admin',enabled?200:404]] as const){
        const res=await fetch(url,{headers:token?{Authorization:'Bearer '+token}:{}});
        assert.equal(res.status,status);const body=await res.json();
        if(enabled){
          assert.match(res.headers.get('cache-control')??'',/no-store/);assert.equal(res.headers.get('etag'),null);
          if(status===200){assert.equal(body.report.inventory.metrics.commercialTotal,0);assert.equal(body.report.daily.receivables.outstandingPaise,null);}
        }
        assert.doesNotMatch(JSON.stringify(body),/PRIVATE_/);
      }
    }finally{server.closeAllConnections();await new Promise<void>((resolve,reject)=>server.close(err=>err?reject(err):resolve()));}
  }
  assert.equal(reads,1);
});

test('actual DEV1 logout route enforces cookie request marker, forwards cookie and clears local cookie even on unconfirmed revocation',async()=>{
  const calls:Array<[string|undefined,string|undefined]>=[];
  const deps={config:{isProduction:false,resolvedAllowedOrigins:[]},authService:{
    verifyAccessToken:async()=>null,
    signOut:async(bearer?:string,cookie?:string)=>{calls.push([bearer,cookie]);return {ok:false,statusCode:503,code:'LOGOUT_UNCONFIRMED',message:'Unconfirmed'};},
  },db:{},masterSheet:{}} as unknown as TlcServerDeps;
  const server=createTlcApiApp(deps).listen(0,'127.0.0.1');
  try{
    await once(server,'listening');const addr=server.address();assert.ok(addr&&typeof addr!=='string');
    const url='http://127.0.0.1:'+addr.port+'/api/auth/logout';
    const denied=await fetch(url,{method:'POST',headers:{Cookie:'tlc_refresh=SYNTHETIC_COOKIE',Authorization:'Bearer STALE_ACCESS'}});
    assert.equal(denied.status,403);await denied.json();assert.equal(calls.length,0);
    const result=await fetch(url,{method:'POST',headers:{Cookie:'tlc_refresh=SYNTHETIC_COOKIE',Authorization:'Bearer STALE_ACCESS','X-Requested-With':'TLC-Session'}});
    assert.equal(result.status,503);assert.deepEqual(calls,[['STALE_ACCESS','SYNTHETIC_COOKIE']]);
    assert.match(result.headers.get('set-cookie')??'',/tlc_refresh=;/);
    assert.match(result.headers.get('cache-control')??'',/no-store/);
    assert.doesNotMatch(JSON.stringify(await result.json()),/SYNTHETIC_COOKIE|STALE_ACCESS/);
  }finally{server.closeAllConnections();await new Promise<void>((resolve,reject)=>server.close(err=>err?reject(err):resolve()));}
});
test('generic permission middleware denies suspended principal even when route-specific predicate permits it',async()=>{
  const app=express();
  const auth=createAuthMiddlewares({verifyAccessToken:async()=>({...admin,status:'Suspended'})} as unknown as AuthService);
  let writes=0;app.use(auth.attachPrincipal);app.post('/fixture',auth.requirePermission(()=>true),(_req,res)=>{writes++;res.json({ok:true});});
  const server=app.listen(0,'127.0.0.1');
  try{
    await once(server,'listening');const addr=server.address();assert.ok(addr&&typeof addr!=='string');
    const res=await fetch('http://127.0.0.1:'+addr.port+'/fixture',{method:'POST',headers:{Authorization:'Bearer synthetic'}});
    assert.equal(res.status,403);await res.json();assert.equal(writes,0);
  }finally{server.closeAllConnections();await new Promise<void>((resolve,reject)=>server.close(err=>err?reject(err):resolve()));}
});

// Run the candidate contracts with the existing disposable route suite.
import './super-admin-runtime.test.js';
import './super-admin-transactional-publication.test.js';
