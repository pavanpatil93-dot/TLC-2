import type { CreateCrmRequirement, UpdateCrmRequirement, CrmOperationReceipt,
  CrmRequirementRecord, CrmFoundationActivity } from './crmFoundationRepository.js';
import { CrmFoundationError } from './crmFoundationRepository.js';

const ID=/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const TX=new Set(['Lease','Sale','Pre-Leased']);
function invalid():never{throw new CrmFoundationError('INVALID_INPUT');}
function record(value:unknown):Record<string,unknown>{
  if(!value||typeof value!=='object'||Array.isArray(value))return invalid();
  return value as Record<string,unknown>;
}
function exact(value:unknown, keys:readonly string[]):Record<string,unknown>{
  const obj=record(value);
  if(Object.keys(obj).length!==keys.length||!keys.every(key=>Object.hasOwn(obj,key)))return invalid();
  return obj;
}
function key(v:unknown):string{if(typeof v!=='string'||!ID.test(v))return invalid();return v;}
export function requirementKey(v:unknown):string{if(typeof v!=='string'||!UUID.test(v))return invalid();return v;}
function description(v:unknown):string{
  if(typeof v!=='string'||!v.trim()||v.trim().length>4000)return invalid();
  return v.trim();
}
function assignee(v:unknown):string|null{return v===null?null:key(v);}
function version(v:unknown, canIncrement=false):number{
  if(typeof v!=='number'||!Number.isSafeInteger(v)||v<1||(canIncrement&&v>=Number.MAX_SAFE_INTEGER))return invalid();return v;
}
function transaction(v:unknown):CreateCrmRequirement['transaction']{
  if(typeof v!=='string'||!TX.has(v))return invalid();return v as CreateCrmRequirement['transaction'];
}
function utc(v:unknown):string{
  if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(v))return invalid();
  const d=new Date(v);if(!Number.isFinite(d.getTime())||d.toISOString()!==v)return invalid();return v;
}
export function decodeCrmCreate(body:unknown):CreateCrmRequirement{
  const b=exact(body,['operationId','sourceId','transaction','description','assignedToId']);
  return {operationId:key(b.operationId),sourceId:key(b.sourceId),transaction:transaction(b.transaction),description:description(b.description),assignedToId:assignee(b.assignedToId)};
}
export function decodeCrmUpdate(pathId:unknown,body:unknown):UpdateCrmRequirement{
  const b=exact(body,['operationId','expectedVersion','description','assignedToId']);
  return {requirementId:requirementKey(pathId),operationId:key(b.operationId),expectedVersion:version(b.expectedVersion,true),description:description(b.description),assignedToId:assignee(b.assignedToId)};
}
/** Explicit projections, never raw persistence payloads. Bad internal data fails closed. */
export class CrmResponseContractError extends Error{constructor(){super('CRM_RESPONSE_CONTRACT');}}
function response<T>(fn:()=>T):T{try{return fn();}catch{throw new CrmResponseContractError();}}
export function projectCrmReceipt(value:unknown, expectedId?:string):CrmOperationReceipt{
  return response(()=>{
    const r=record(value), requirementId=requirementKey(r.requirementId);
    if(expectedId!==undefined&&requirementId!==expectedId)return invalid();
    return {requirementId,clientId:requirementKey(r.clientId),version:version(r.version)};
  });
}
export function projectCrmRead(value:unknown, expectedId:string):{requirement:CrmRequirementRecord;activities:CrmFoundationActivity[]}{
  return response(()=>{
    const result=record(value),r=record(result.requirement),id=requirementKey(r.id);
    if(id!==expectedId||r.segment!=='Commercial'||!Array.isArray(result.activities))return invalid();
    const requirement:CrmRequirementRecord={id,clientId:requirementKey(r.clientId),sourceId:key(r.sourceId),segment:'Commercial',
      transaction:transaction(r.transaction),description:description(r.description),assignedToId:assignee(r.assignedToId),version:version(r.version),updatedAt:utc(r.updatedAt)};
    const seen=new Set<string>();
    const activities:CrmFoundationActivity[]=result.activities.map((value,index)=>{
      const a=record(value),activityId=requirementKey(a.id),kind=a.kind;
      if(a.requirementId!==id||seen.has(activityId)||a.version!==index+1||
        (index===0?kind!=='Created':kind!=='Updated'&&kind!=='Reassigned'))return invalid();
      seen.add(activityId);
      return {id:activityId,requirementId:id,actorId:key(a.actorId),kind:kind as CrmFoundationActivity['kind'],
        version:version(a.version),occurredAt:utc(a.occurredAt),previousAssigneeId:assignee(a.previousAssigneeId),assignedToId:assignee(a.assignedToId)};
    });
    if(activities.length!==requirement.version||activities[activities.length-1]?.assignedToId!==requirement.assignedToId)return invalid();
    return {requirement,activities};
  });
}
