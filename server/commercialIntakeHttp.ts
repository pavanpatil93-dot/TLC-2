import {Router,json,type Request} from 'express';
import {reviewOwnedIntake,type IntakeActor,type IntakeReader,type IntakeDraft,type IntakeResult} from './commercialWhatsAppIntake.js';
import {decodeSelection,saveIntakeDraft,type DraftRepository,type StoredIntake} from './commercialIntakeDraftRepository.js';
export interface IntakeHttpDependencies {
  resolveActor(req:Request):Promise<IntakeActor|null>;
  // Must verify same-origin or equivalent CSRF protection for mutation.
  authorizeWrite(req:Request,actor:IntakeActor):Promise<boolean>;
  readerFor(actor:IntakeActor):Promise<IntakeReader>;
  repositoryFor(actor:IntakeActor):Promise<DraftRepository>;
}
const token=/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,119}$/;
const fields=new Set(['type','transaction','project','locality','furnishing','carpetSqFt','builtUpSqFt','saleableSqFt','monthlyRentInr','salePriceInr','depositInr','depositMonths','workstations','cabins','conferenceRooms','carParking','twoWheelerParking','maintenanceMonthlyInr','maintenanceBuiltUpPsf','maintenanceCarpetPsf','lockInMonths','escalationAnnualPct']);
const labels=new Set(['type','transaction','project','locality','furnishing']);
const safeText=(s:string)=>s.length<=100&&/^[\p{L}\p{M}\p{N} .,&()'-]+$/u.test(s)&&!/(?:\d[\s().-]*){7,}|www\.|wa\.me/i.test(s);
const classifications=new Set(['commercial','residential','multiple-or-conflicting','requirement','unclear']);
const rules=new Set(['explicit_type','explicit_transaction','explicit_area','explicit_money','explicit_label','explicit_furnishing','explicit_count','explicit_duration','explicit_annual_percent','explicit_maintenance_basis']);
const warnings=(a:readonly string[])=>a.filter(x=>/^(?:ambiguous_or_invalid_|invalid_|ambiguous_)[a-zA-Z0-9_]{1,80}$/.test(x)||['split_or_resolve_source','commercial_type_not_explicit','explicit_area_basis_missing','price_transaction_conflict','input_unavailable_or_too_long'].includes(x));
export function publicDraft(d:IntakeDraft){
  if(!classifications.has(d.classification)||d.requiresReview!==true||!d.fields||!Array.isArray(d.evidence)||!Array.isArray(d.warnings))throw Error('invalid_response');
  const clean:Record<string,string|number>={};
  for(const [k,v] of Object.entries(d.fields)){
    if(!fields.has(k))throw Error('invalid_response');
    if(labels.has(k)?typeof v!=='string'||!safeText(v):typeof v!=='number'||!Number.isFinite(v)||v<0||v>1e12)throw Error('invalid_response');
    clean[k]=v;
  }
  if(d.classification!=='commercial'&&Object.keys(clean).length)throw Error('invalid_response');
  const evidence=d.evidence.map(e=>{
    if(!Object.hasOwn(clean,e.field)||clean[e.field]!==e.value||!Number.isSafeInteger(e.line)||e.line<1||e.line>12000||!Number.isSafeInteger(e.segment)||e.segment<1||e.segment>12000||!rules.has(e.rule))throw Error('invalid_response');
    return {field:e.field,value:e.value,line:e.line,segment:e.segment,rule:e.rule};
  });
  if(Object.keys(clean).some(k=>!evidence.some(e=>e.field===k)))throw Error('invalid_response');
  const c=d.completeness,missingAllowed=new Set(['type','transaction','project','locality','area','primaryAmount','monthlyRentalIncome']);
  if(!c||![6,7].includes(c.required)||!Number.isInteger(c.present)||c.present<0||c.present>c.required||c.percent!==Math.round(c.present/c.required*100)||!Array.isArray(c.missing)||c.missing.length!==c.required-c.present||new Set(c.missing).size!==c.missing.length||c.missing.some(x=>!missingAllowed.has(x)))throw Error('invalid_response');
  return {classification:d.classification,fields:clean,evidence,warnings:warnings(d.warnings),completeness:{present:c.present,required:c.required,percent:c.percent,missing:c.missing},requiresReview:true};
}
function publicResult(r:IntakeResult){
  if(!['single','separated','review-required'].includes(r.status)||!Array.isArray(r.drafts)||r.drafts.length>20)throw Error('invalid_response');
  return {status:r.status,drafts:r.drafts.map(publicDraft),warnings:warnings(r.warnings)};
}
function receipt(row:StoredIntake,actor:IntakeActor){
  if(row.accountId!==actor.accountId||!token.test(row.id)||!token.test(row.sourceId)||!token.test(row.sourceVersion)||!Number.isSafeInteger(row.version)||row.version<1||!Number.isSafeInteger(row.draftIndex)||row.draftIndex<0||row.draftIndex>19||row.status!=='Review Required')throw Error('invalid_response');
  const m=row.match;
  if(!['matched','unmatched','ambiguous','unavailable'].includes(m.status))throw Error('invalid_response');
  const match=m.status==='matched'?(token.test(m.projectId)&&token.test(m.revision)?{status:m.status,projectId:m.projectId,revision:m.revision}:(()=>{throw Error('invalid_response');})()):{status:m.status};
  return {id:row.id,sourceId:row.sourceId,sourceVersion:row.sourceVersion,draftIndex:row.draftIndex,version:row.version,status:row.status,draft:publicDraft(row.draft),match};
}
export function createCommercialIntakeRouter(deps:IntakeHttpDependencies){
  const router=Router();
  router.use((_req,res,next)=>{res.set('Cache-Control','private, no-store, max-age=0');res.set('X-Robots-Tag','noindex, nofollow');res.set('Vary','Authorization, Cookie');next();});
  async function authorize(req:Request){const actor=await deps.resolveActor(req);return actor&&actor.tokenVerified===true&&actor.active===true&&actor.canReviewCommercialDrafts===true&&token.test(actor.accountId)?actor:null;}
  router.get('/review/:sourceId',async(req,res)=>{
    try{
      const actor=await authorize(req);if(!actor){res.status(403).json({status:'denied'});return;}
      if(Object.keys(req.query).length||!token.test(req.params.sourceId)){res.status(400).json({status:'invalid'});return;}
      const review=await reviewOwnedIntake(await deps.readerFor(actor),actor,req.params.sourceId);
      if(!review){res.status(404).json({status:'unavailable'});return;}
      res.json({sourceId:review.sourceId,version:review.version,fingerprint:review.fingerprint,result:publicResult(review.result)});
    }catch{res.status(503).json({status:'unavailable'});}
  });
  router.post('/draft',json({limit:'8kb',strict:true}),async(req,res)=>{
    try{
      const actor=await authorize(req);if(!actor||!await deps.authorizeWrite(req,actor)){res.status(403).json({status:'denied'});return;}
      if(!req.is('application/json')||Object.keys(req.query).length){res.status(400).json({status:'invalid'});return;}
      const cmd=decodeSelection(req.body);if(!cmd){res.status(400).json({status:'invalid'});return;}
      const row=await saveIntakeDraft(await deps.repositoryFor(actor),actor,cmd);res.json(receipt(row,actor));
    }catch(e){const code=e instanceof Error?e.message:'';res.status(['stale_source','stale_version','operation_conflict'].includes(code)?409:code==='denied'?403:code==='invalid_draft'?400:503).json({status:['stale_source','stale_version','operation_conflict'].includes(code)?'conflict':'unavailable'});}
  });
  router.use((err:unknown,_req:Request,res:import('express').Response,_next:import('express').NextFunction)=>{res.status(400).json({status:'invalid'});});
  return router;
}
