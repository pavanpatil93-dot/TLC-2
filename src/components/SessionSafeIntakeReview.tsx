import React,{useEffect,useRef,useState} from 'react';
import {PropertyIntakeReview,type IntakeReviewModel} from './PropertyIntakeReview';
export interface IntakeSession {accountId:string;generation:string;authorized:boolean}
export interface IntakeTransport {
 load(sourceId:string,signal:AbortSignal):Promise<unknown>;
 save(command:{sourceId:string;version:string;fingerprint:string;draftIndex:number;expectedVersion:number;operationId:string},signal:AbortSignal):Promise<unknown>;
}
const token=/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,119}$/;
const allowedFields=new Set(['type','transaction','project','locality','furnishing','carpetSqFt','builtUpSqFt','saleableSqFt','monthlyRentInr','salePriceInr','depositInr','depositMonths','workstations','cabins','conferenceRooms','carParking','twoWheelerParking','maintenanceMonthlyInr','maintenanceBuiltUpPsf','maintenanceCarpetPsf','lockInMonths','escalationAnnualPct']);
export function decodeIntakeReview(raw:unknown,sourceId:string):IntakeReviewModel|null{
 try{
  if(!raw||typeof raw!=='object')return null;
  const r=raw as IntakeReviewModel;
  if(r.sourceId!==sourceId||!token.test(r.version)||!/^[a-f0-9]{64}$/.test(r.fingerprint)||!['single','separated','review-required'].includes(r.result.status)||!Array.isArray(r.result.drafts)||r.result.drafts.length>20)return null;
  if(r.result.status==='single'&&r.result.drafts.length!==1||r.result.status==='separated'&&r.result.drafts.length<2)return null;
  const drafts=r.result.drafts.map((d: IntakeReviewModel['result']['drafts'][number])=>{
   if(d.requiresReview!==true||!['commercial','residential','multiple-or-conflicting','requirement','unclear'].includes(d.classification)||!d.fields||!Array.isArray(d.evidence)||!Number.isInteger(d.completeness.percent)||d.completeness.percent<0||d.completeness.percent>100||!Array.isArray(d.completeness.missing))throw Error('invalid');
   if(r.result.status!=='review-required'&&d.classification!=='commercial')throw Error('invalid');
   const fields:Record<string,string|number>={};
   for(const [k,v] of Object.entries(d.fields)){
    if(!allowedFields.has(k)||!(typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=1e12||typeof v==='string'&&v.length<=100&&/^[\p{L}\p{M}\p{N} .,&()'-]+$/u.test(v)&&!/(?:\d[\s().-]*){7,}|www\.|wa\.me/i.test(v)))throw Error('invalid');
    fields[k]=v;
   }
   const evidence=d.evidence.map((e: IntakeReviewModel['result']['drafts'][number]['evidence'][number])=>{if(!Object.hasOwn(fields,e.field)||e.value!==fields[e.field]||!Number.isSafeInteger(e.line)||e.line<1||!Number.isSafeInteger(e.segment)||e.segment<1)throw Error('invalid');return {field:e.field,value:e.value,line:e.line,segment:e.segment};});
   if(Object.keys(fields).some(k=>!evidence.some(e=>e.field===k)))throw Error('invalid');
   const missing=d.completeness.missing;if(missing.some((k: string)=>!['type','transaction','project','locality','area','primaryAmount','monthlyRentalIncome'].includes(k)))throw Error('invalid');
   return {classification:d.classification,fields,evidence,completeness:{percent:d.completeness.percent,missing:[...missing]},requiresReview:true};
  });
  return {sourceId:r.sourceId,version:r.version,fingerprint:r.fingerprint,result:{status:r.result.status,drafts}};
 }catch{return null;}
}
function ScopedReview({sourceId,transport}:{sourceId:string;transport:IntakeTransport}){
 const [review,setReview]=useState<IntakeReviewModel|null>(null),[selected,setSelected]=useState(0),[busy,setBusy]=useState(true),[error,setError]=useState(''),[saved,setSaved]=useState(false);
 const operation=useRef<AbortController|null>(null),pending=useRef(false),receipt=useRef<{index:number;operationId:string}|null>(null),mounted=useRef(false);
 useEffect(()=>{
  mounted.current=true;const controller=new AbortController();
  setReview(null);setSelected(0);setError('');setSaved(false);setBusy(true);
  void transport.load(sourceId,controller.signal).then(data=>{
   if(controller.signal.aborted)return;
   const decoded=decodeIntakeReview(data,sourceId);if(!decoded)throw Error('invalid');setReview(decoded);
  }).catch(()=>{if(!controller.signal.aborted)setError('unavailable');}).finally(()=>{if(!controller.signal.aborted)setBusy(false);});
  return ()=>{mounted.current=false;controller.abort();operation.current?.abort();pending.current=false;};
 },[sourceId,transport]);
 function save(){
  if(!review||busy||saved||pending.current||!mounted.current||!['single','separated'].includes(review.result.status)||review.result.drafts[selected]?.classification!=='commercial')return;
  pending.current=true;const controller=new AbortController();operation.current=controller;setBusy(true);setError('');
  if(receipt.current?.index!==selected)receipt.current={index:selected,operationId:crypto.randomUUID()};
  const command={sourceId,version:review.version,fingerprint:review.fingerprint,draftIndex:selected,expectedVersion:0,operationId:receipt.current.operationId};
  void transport.save(command,controller.signal).then(data=>{
   if(controller.signal.aborted||!mounted.current)return;
   const r=data as {sourceId?:unknown;sourceVersion?:unknown;draftIndex?:unknown;version?:unknown;status?:unknown};
   if(!r||r.sourceId!==sourceId||r.sourceVersion!==review.version||r.draftIndex!==selected||r.version!==1||r.status!=='Review Required')throw Error('invalid');
   setSaved(true);
  }).catch(()=>{if(!controller.signal.aborted&&mounted.current)setError('unavailable');}).finally(()=>{if(!controller.signal.aborted&&mounted.current){pending.current=false;setBusy(false);}});
 }
 return <><PropertyIntakeReview review={review} selected={selected} onSelect={i=>{setSelected(i);setSaved(false);setError('');}} onSave={save} busy={busy||saved} error={error}/>{saved&&<p role="status">Private draft saved for review.</p>}</>;
}
// Keyed boundary synchronously removes all previous account/source state.
// Host must supply a trusted session generation on every auth transition.
export function SessionSafeIntakeReview({session,sourceId,transport}:{session:IntakeSession|null;sourceId:string;transport:IntakeTransport}){
 if(!session?.authorized||!token.test(session.accountId)||!token.test(session.generation)||!token.test(sourceId))return <p role="status">Sign in to review a private property draft.</p>;
 return <ScopedReview key={JSON.stringify([session.accountId,session.generation,sourceId])} sourceId={sourceId} transport={transport}/>;
}
