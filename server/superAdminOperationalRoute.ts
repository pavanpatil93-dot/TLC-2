import { Router, type Request, type Response } from 'express';
import { UserRole } from '../src/types/tlc.js';
import { assembleOperationalSources, canReadOperationalSources, type OperationalSourceReader } from './superAdminOperationalAssembler.js';
import type { AuthenticatedPrincipal } from './roles.js';

type Report = Awaited<ReturnType<typeof assembleOperationalSources>>;
type Options = Omit<Parameters<typeof assembleOperationalSources>[2],'now'> & { clock?:()=>Date };
export const OPERATIONAL_DASHBOARD_PATH='/api/admin/operational-dashboard';
const categories=['verification','follow-up','site-visit','negotiation','receivable'] as const;
const metricKeys=['commercialTotal','active','closedOrArchived','publicEligible','verifiedPublicEligible',
  'pendingVerificationPublicEligible','verifiedUnpublished','unpublishedActive','availableLease','availableSale',
  'availablePreLeased','pendingSubmissions','pendingVerification','sourceMissing','availabilityUnconfirmed',
  'staleVerification','missingVerificationDate','excludedResidential','excludedTest'] as const;
function headers(res:Response){
  res.set('Cache-Control','private, no-store, no-cache, must-revalidate, max-age=0');
  res.set('Pragma','no-cache');
  res.set('Expires','0');
  res.set('X-Content-Type-Options','nosniff');
  res.vary('Authorization');
  res.vary('Cookie');
}
/** Do not use res.json/send here: conditional requests must not reuse a private
 * representation via automatic Express ETag/freshness handling. */
function send(res:Response,status:number,body:unknown){
  res.status(status).type('application/json').end(JSON.stringify(body));
}
function unavailable(reason:string){
  const allowed=['not-loaded','read-failed','incomplete-scope','invalid-snapshot','invalid-record',
    'invalid-classification','duplicate-identity','invalid-source','invalid-or-duplicate-record',
    'invalid-record-state','inventory-date-mismatch','restricted'];
  return allowed.includes(reason)?reason:'source-unavailable';
}
/** Explicit allowlist at each nested boundary; never spread repository payloads.
 * Financial output is independently constrained by the server principal. */
export function projectOperationalDashboard(report:Report,principal:AuthenticatedPrincipal){
  const financialAccess=(principal.role===UserRole.ADMIN||principal.role===UserRole.SUPER_ADMIN)
    && report.financialAccess==='permitted'?'permitted':'restricted';
  const inventory=report.inventory.state==='ready'?{
    state:'ready' as const,observedAt:report.inventory.observedAt,asOfDate:report.inventory.asOfDate,
    staleAfterDays:report.inventory.staleAfterDays,
    metrics:Object.fromEntries(metricKeys.map(key=>[key,report.inventory.state==='ready'?report.inventory.metrics[key]:null])),
  }:{state:'unavailable' as const,reason:unavailable(report.inventory.reason),metrics:null};
  const d=report.daily;
  if(d.state==='unavailable')return {schemaVersion:1,scope:'Commercial',financialAccess,
    inventory,daily:{state:'unavailable',sections:null,actions:null,receivables:null}};
  const sections=Object.fromEntries(categories.map(key=>{
    const s=d.sections[key];
    if(key==='receivable'&&financialAccess==='restricted')
      return [key,{state:'unavailable',reason:'restricted',actionCount:null,reviewCount:null}];
    return [key,s.state==='ready'?{state:'ready',observedAt:s.observedAt,actionCount:s.actionCount,reviewCount:s.reviewCount}
      :{state:'unavailable',reason:unavailable(s.reason),actionCount:null,reviewCount:null}];
  }));
  const actions=d.actions.filter(a=>financialAccess==='permitted'||a.category!=='receivable').map(a=>({
    key:a.key,category:a.category,recordId:a.recordId,reason:a.reason,priority:a.priority,
    ...(a.dueDate!==undefined?{dueDate:a.dueDate}:{}),
    ...(a.category==='verification'&&a.inventoryReasons?{inventoryReasons:a.inventoryReasons.map(r=>r)}:{}),
    ...(financialAccess==='permitted'&&a.category==='receivable'&&a.outstandingPaise!==undefined
      ?{outstandingPaise:a.outstandingPaise}:{})
  }));
  const receivables=financialAccess==='permitted'&&d.receivables.state==='ready'
    ?{state:'ready',currency:'INR',outstandingPaise:d.receivables.outstandingPaise,overduePaise:d.receivables.overduePaise}
    :{state:financialAccess==='restricted'?'restricted':'unavailable',currency:'INR',outstandingPaise:null,overduePaise:null};
  return {schemaVersion:1,scope:'Commercial',financialAccess,inventory,daily:{
    state:financialAccess==='restricted'?'partial':d.state,asOfDate:d.asOfDate,horizonDays:d.horizonDays,
    sections,actions,receivables}};
}
/** Mount only after TLC's verified server principal middleware. No alternate
 * credentials, identity, scope, date or financial access from request inputs.
 * The reader is a trusted server capability; never construct it from a request.
 * This router is not mounted on the existing shared API by this module. */
export function createOperationalDashboardRouter(reader:OperationalSourceReader,options:Options={}){
  const router=Router();
  router.all('/',async(req:Request,res:Response)=>{
    headers(res);
    if(!req.principal)return send(res,401,{ok:false,code:'UNAUTHORIZED'});
    if(!canReadOperationalSources(req.principal))return send(res,403,{ok:false,code:'FORBIDDEN'});
    if(req.method!=='GET'){
      res.set('Allow','GET');
      return send(res,405,{ok:false,code:'METHOD_NOT_ALLOWED'});
    }
    // No query or body selectors; all scope and time policy is server-owned.
    if(Object.keys(req.query).length||req.headers['transfer-encoding']||
      (req.headers['content-length']!==undefined&&req.headers['content-length']!=='0')||
      (req.body!==undefined&&req.body!==null&&(typeof req.body!=='object'||Array.isArray(req.body)||Object.keys(req.body).length)))
      return send(res,400,{ok:false,code:'INVALID_REQUEST'});
    try{
      const report=await assembleOperationalSources(reader,req.principal,{
        now:options.clock?.()??new Date(),observationClock:options.observationClock??options.clock??(()=>new Date()),maxAgeMs:options.maxAgeMs,horizonDays:options.horizonDays,staleAfterDays:options.staleAfterDays
      });
      const body=projectOperationalDashboard(report,req.principal);
      const available=report.daily.state!=='unavailable'&&Object.values(report.daily.sections).some(s=>s.state==='ready');
      if(!available)return send(res,503,{ok:false,code:'SOURCES_UNAVAILABLE',report:body});
      return send(res,200,{ok:true,report:body});
    }catch{
      return send(res,503,{ok:false,code:'OPERATIONAL_DASHBOARD_UNAVAILABLE'});
    }
  });
  return router;
}
