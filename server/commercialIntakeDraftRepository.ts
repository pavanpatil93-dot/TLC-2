import {randomUUID} from 'node:crypto';
import {reviewOwnedIntake,type IntakeActor,type IntakeReader,type IntakeDraft} from './commercialWhatsAppIntake.js';
export interface CanonicalProject {id:string;officialName:string;locality:string;division:'Commercial'|'Residential';active:boolean;identityVerified:boolean}
export interface CanonicalSnapshot {complete:boolean;revision:string;projects:readonly CanonicalProject[]}
export type Match={status:'unavailable'|'unmatched'|'ambiguous'}|{status:'matched';projectId:string;revision:string};
const token=/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,119}$/;
const norm=(s:string)=>s.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
export function matchCanonicalProject(draft:IntakeDraft,s:CanonicalSnapshot):Match{
  if(s.complete!==true||!token.test(s.revision)||!Array.isArray(s.projects))return {status:'unavailable'};
  const seen=new Set<string>();
  for(const p of s.projects){if(!token.test(p.id)||seen.has(p.id.toLowerCase())||typeof p.officialName!=='string'||typeof p.locality!=='string')return {status:'unavailable'};seen.add(p.id.toLowerCase());}
  if(typeof draft.fields.project!=='string'||typeof draft.fields.locality!=='string')return {status:'unmatched'};
  const candidates=s.projects.filter(p=>norm(p.officialName)===norm(String(draft.fields.project))&&norm(p.locality)===norm(String(draft.fields.locality)));
  if(candidates.length>1)return {status:'ambiguous'};
  const p=candidates[0];return p&&p.division==='Commercial'&&p.active===true&&p.identityVerified===true?{status:'matched',projectId:p.id,revision:s.revision}:{status:'unmatched'};
}
export interface DraftSelection {sourceId:string;version:string;fingerprint:string;draftIndex:number;expectedVersion:number;operationId:string}
export interface StoredIntake {id:string;accountId:string;sourceId:string;sourceVersion:string;draftIndex:number;version:number;fingerprint:string;draft:IntakeDraft;match:Match;status:'Review Required'}
export interface DraftReceipt {operationId:string;fingerprint:string;draft:StoredIntake}
export interface DraftTransaction extends IntakeReader{
  verifyActor(accountId:string):Promise<IntakeActor|null>;
  readCanonicalSnapshot():Promise<CanonicalSnapshot>;
  lockDraft(accountId:string,sourceId:string,index:number):Promise<StoredIntake|null>;
  readReceipt(accountId:string,operationId:string):Promise<DraftReceipt|null>;
  persistDraft(previous:StoredIntake|null,next:StoredIntake):Promise<boolean>;
  appendReceipt(accountId:string,receipt:DraftReceipt):Promise<void>;
}
export interface DraftRepository {transaction<T>(fn:(tx:DraftTransaction)=>Promise<T>):Promise<T>}
export function decodeSelection(v:unknown):DraftSelection|null{
  if(!v||typeof v!=='object'||Array.isArray(v))return null;
  const o=v as Record<string,unknown>,keys=['sourceId','version','fingerprint','draftIndex','expectedVersion','operationId'];
  if(Object.keys(o).length!==keys.length||!keys.every(k=>Object.hasOwn(o,k)))return null;
  if(![o.sourceId,o.version,o.operationId].every(x=>typeof x==='string'&&token.test(x))||typeof o.fingerprint!=='string'||!/^[a-f0-9]{64}$/.test(o.fingerprint)||typeof o.draftIndex!=='number'||!Number.isSafeInteger(o.draftIndex)||o.draftIndex<0||o.draftIndex>19||typeof o.expectedVersion!=='number'||!Number.isSafeInteger(o.expectedVersion)||o.expectedVersion<0||o.expectedVersion>=Number.MAX_SAFE_INTEGER)return null;
  return o as unknown as DraftSelection;
}
export async function saveIntakeDraft(repo:DraftRepository,actor:IntakeActor,cmd:DraftSelection):Promise<StoredIntake>{
  if(!decodeSelection(cmd)||!actor.tokenVerified||!actor.active||!actor.canReviewCommercialDrafts||!token.test(actor.accountId))throw Error('denied');
  return repo.transaction(async tx=>{
    const verified=await tx.verifyActor(actor.accountId);
    if(!verified||verified.accountId!==actor.accountId||!verified.tokenVerified||!verified.active||!verified.canReviewCommercialDrafts)throw Error('denied');
    const review=await reviewOwnedIntake(tx,verified,cmd.sourceId);
    if(!review||review.version!==cmd.version||review.fingerprint!==cmd.fingerprint||review.result.status==='review-required')throw Error('stale_source');
    const draft=review.result.drafts[cmd.draftIndex];if(!draft||draft.classification!=='commercial')throw Error('invalid_draft');
    const fingerprint=JSON.stringify([cmd.sourceId,cmd.version,cmd.fingerprint,cmd.draftIndex,cmd.expectedVersion]);
    const receipt=await tx.readReceipt(actor.accountId,cmd.operationId);
    if(receipt){if(receipt.fingerprint!==fingerprint||receipt.draft.accountId!==actor.accountId)throw Error('operation_conflict');return receipt.draft;}
    const previous=await tx.lockDraft(actor.accountId,cmd.sourceId,cmd.draftIndex);
    if(previous&&(previous.accountId!==actor.accountId||previous.sourceId!==cmd.sourceId||previous.draftIndex!==cmd.draftIndex))throw Error('denied');
    if(previous&&(previous.sourceVersion!==cmd.version||previous.fingerprint!==cmd.fingerprint))throw Error('stale_source');
    if((previous?.version??0)!==cmd.expectedVersion)throw Error('stale_version');
    const match=matchCanonicalProject(draft,await tx.readCanonicalSnapshot());
    const next:StoredIntake={id:previous?.id??randomUUID(),accountId:actor.accountId,sourceId:cmd.sourceId,sourceVersion:cmd.version,draftIndex:cmd.draftIndex,version:cmd.expectedVersion+1,fingerprint:cmd.fingerprint,draft,match,status:'Review Required'};
    if(!await tx.persistDraft(previous,next))throw Error('stale_version');
    await tx.appendReceipt(actor.accountId,{operationId:cmd.operationId,fingerprint,draft:next});
    return next;
  });
}
