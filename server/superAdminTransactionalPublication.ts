import {randomUUID,createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {ArchiveStatus,AvailabilityStatus,InventoryTab,UserRole,VerificationStatus,type PropertyItem} from '../src/types/tlc.js';
import {resolveAuthoritativeRole,type AuthenticatedPrincipal} from './roles.js';
import {isVerifiedPublicAvailable} from './projections.js';
import {confirmPropertyPublication} from './superAdminPublicationPolicy.js';
import type {PersistedCommercialPriceEvidence} from './superAdminCanonicalInventoryReader.js';

export type PublicationCommand=Readonly<{propertyId:string;expectedVersion:string;action:'publish'|'unpublish'}>;
export type VersionedPublicationRow=Readonly<{version:string;property:PropertyItem}>;
export type PublicationActor=Readonly<{id:string;email:string;role:UserRole;status:string;division:string}>;
export type PublicationSourceEvidence=Readonly<{
  sheetId:string;propertyId:string;propertyCode:string;propertyVersion:string;projectId:string;sourceRef:string;
  revision:string;currentRevision:string;rowDigest:string;disposition:'eligible'|'ineligible';
  capturedAt:number;
}>;
export type PublicationEvidence=Readonly<{source:PublicationSourceEvidence;price:PersistedCommercialPriceEvidence}>;
export type PublicationContinuity=Readonly<{
  propertyId:string;beforeVersion:string;afterVersion:string;sourceRevision:string;
  parentDigest:string;evidence:PublicationEvidence;publicationAuditId:string;
}>;
export type PublicationAudit=Readonly<{id:string;actorId:string;propertyId:string;action:'publish'|'unpublish';
  beforeVersion:string;afterVersion:string;beforeEligible:boolean;afterEligible:boolean;sourceRevision:string|null;
  occurredAt:string;continuityDigest:string|null}>;
/** All methods must use ONE database transaction, with locks held through commit.
 * Lock order actor, property, current source revision/evidence. The source port
 * returns independently persisted evidence, not browser fields or derived payload.
 * readLockedProperty must compare DB identity/status columns to stored payload.
 * No external calls or separate audit transaction inside this contract. */
export interface PublicationTransaction {
  lockActor(id:string):Promise<PublicationActor|null>;
  lockProperty(id:string):Promise<VersionedPublicationRow|null>;
  lockEvidence(row:VersionedPublicationRow):Promise<PublicationEvidence|null>;
  compareAndSet(id:string,expectedVersion:string,next:PropertyItem):Promise<boolean>;
  readLockedProperty(id:string):Promise<VersionedPublicationRow|null>;
  // Re-read independently persisted revision and parent under the original locks.
  // Must not create a new observation, change a source digest or extend freshness.
  appendContinuity(event:PublicationContinuity):Promise<PublicationContinuity|null>;
  readContinuity(propertyId:string,version:string):Promise<PublicationContinuity|null>;
  appendAudit(event:PublicationAudit):Promise<PublicationAudit|null>;
}
export interface PublicationRepository {
  /** Resolve only after successful commit; roll back on ANY thrown error. No retry
   * of ambiguous commit outcomes. Real transaction implementation is a release gate. */
  transaction<T>(work:(tx:PublicationTransaction)=>Promise<T>):Promise<T>;
}
type Failure='INVALID_COMMAND'|'FORBIDDEN'|'NOT_FOUND'|'VERSION_CONFLICT'|'EVIDENCE_REQUIRED'|'INELIGIBLE'|'PERSISTENCE_MISMATCH'|'AUDIT_FAILED'|'CONTINUITY_FAILED'|'UNAVAILABLE';
export type PublicationResult={ok:true;propertyId:string;version:string;publicEligible:boolean;auditId:string}|{ok:false;code:Failure};
class AbortPublication extends Error{constructor(readonly code:Failure){super(code);}}
const fail=(code:Failure):never=>{throw new AbortPublication(code);};
const sheet='1GPHd1AB89yxf6CqvmGKvR68kVUxZ26Eh5xSWD4HE5-0';
const roles=new Set([UserRole.ADMIN,UserRole.SUPER_ADMIN,UserRole.COMMERCIAL_MANAGER,UserRole.INVENTORY_MANAGER]);
const tabs=new Set([InventoryTab.OFFICE_LEASE,InventoryTab.OFFICE_OUTRIGHT,InventoryTab.SHOP_LEASE,InventoryTab.SHOP_OUTRIGHT,InventoryTab.PRE_LEASED]);
const live=new Set([AvailabilityStatus.AVAILABLE,AvailabilityStatus.ON_HOLD,AvailabilityStatus.UNDER_NEGOTIATION,AvailabilityStatus.TOKEN_RECEIVED]);
const id=(v:unknown):v is string=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(v)&&!/^(PUBLIC(?:-WEB)?|GUEST|UNKNOWN|ANONYMOUS)$/i.test(v);
const version=(v:unknown):v is string=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,19)===v.slice(0,19);
const amount=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>0&&v<=Number.MAX_SAFE_INTEGER;
const allowed=(p:AuthenticatedPrincipal|null|undefined):p is AuthenticatedPrincipal=>!!p&&p.tokenVerified===true&&p.status==='Active'&&id(p.id)&&roles.has(p.role)&&['Commercial','All Businesses'].includes(p.division);
function command(raw:unknown):PublicationCommand|null{
  if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;
  const v=raw as Record<string,unknown>;
  if(Object.keys(v).length!==3||!Object.keys(v).every(k=>['propertyId','expectedVersion','action'].includes(k))||
    !id(v.propertyId)||!version(v.expectedVersion)||(v.action!=='publish'&&v.action!=='unpublish'))return null;
  return {propertyId:v.propertyId,expectedVersion:v.expectedVersion,action:v.action};
}
function evidenceValid(row:VersionedPublicationRow,e:PublicationEvidence|null,now:number):e is PublicationEvidence{
  if(!e?.source||!e.price)return false;
  const p=row.property,s=e.source,a=e.price;
  const kind=p.tab===InventoryTab.PRE_LEASED?'pre-leased':p.tab===InventoryTab.OFFICE_LEASE||p.tab===InventoryTab.SHOP_LEASE?'lease':'sale';
  return s.sheetId===sheet&&s.propertyId===p.id&&s.propertyCode===p.propertyCode&&s.propertyVersion===row.version&&
    id(p.projectId)&&s.projectId===p.projectId&&s.sourceRef===p.sourceRef&&
    /^(Commercial (Lease|Resale) Inventory)!R(?:[2-9]|[1-9][0-9]+)$/.test(s.sourceRef)&&
    (kind==='lease'?s.sourceRef.startsWith('Commercial Lease'):s.sourceRef.startsWith('Commercial Resale'))&&
    typeof s.revision==='string'&&s.revision.trim()!==''&&s.revision===s.currentRevision&&/^[a-f0-9]{64}$/.test(s.rowDigest)&&s.disposition==='eligible'&&
    Number.isFinite(s.capturedAt)&&s.capturedAt<=now&&now-s.capturedAt<=15*60*1000&&
    a.propertyId===p.id&&a.propertyCode===p.propertyCode&&a.version===row.version&&a.kind===kind&&a.currency==='INR'&&
    amount(a.priceOrRent)&&p.priceOrRent===a.priceOrRent&&(p.rent??null)===a.rent&&(p.priceSale??null)===a.priceSale&&
    (kind==='lease'?a.rent===a.priceOrRent&&a.priceSale===null:
      a.priceSale===a.priceOrRent&&(kind==='sale'?a.rent===null:a.rent===null||amount(a.rent)));
}
function stable(v:unknown):unknown{
  if(Array.isArray(v))return v.map(stable);
  if(v!==null&&typeof v==='object')return Object.fromEntries(Object.entries(v).sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,x])=>[k,stable(x)]));
  return v;
}
export function publicationEvidenceDigest(value:PublicationEvidence|PublicationContinuity):string{
  return createHash('sha256').update(JSON.stringify(stable(value))).digest('hex');
}
function jsonEqual(a:unknown,b:unknown):boolean{
  return isDeepStrictEqual(JSON.parse(JSON.stringify(a)),JSON.parse(JSON.stringify(b)));
}
/** Proposed management-only publish/unpublish operation. Publish requires an
 * already verified commercial row, explicit confirmed availability, and current
 * independent Sheet and INR evidence. No implicit source restoration, verification,
 * price edits, or non-Sheet publication. Unpublish is permitted despite missing
 * price/source evidence. External origins need separately approved evidence policy.
 * No live adapter or route registration. */
export async function executePublication(repo:PublicationRepository,principal:AuthenticatedPrincipal|null|undefined,
  raw:unknown,clock:()=>Date=()=>new Date()):Promise<PublicationResult>{
  if(!allowed(principal))return {ok:false,code:'FORBIDDEN'};
  const cmd=command(raw);if(!cmd)return {ok:false,code:'INVALID_COMMAND'};
  try{
    return await repo.transaction(async tx=>{
      const actor=await tx.lockActor(principal.id);
      if(!actor||actor.id!==principal.id||actor.email.toLowerCase()!==principal.email.toLowerCase()||
        actor.status!=='Active'||actor.role!==principal.role||actor.division!==principal.division||
        resolveAuthoritativeRole(actor.role,actor.email)!==actor.role)fail('FORBIDDEN');
      const row=await tx.lockProperty(cmd.propertyId);
      if(!row)throw new AbortPublication('NOT_FOUND');
      if(!version(row.version)||row.version!==cmd.expectedVersion)fail('VERSION_CONFLICT');
      const p=row.property;
      if(p.id!==cmd.propertyId||typeof p.propertyCode!=='string'||!p.propertyCode.trim()||
        p.portfolio!=='Commercial'||!tabs.has(p.tab))fail('INELIGIBLE');
      const now=clock();if(!Number.isFinite(now.getTime())||Date.parse(row.version)>now.getTime())fail('UNAVAILABLE');
      const beforeEligible=isVerifiedPublicAvailable(p);
      let sourceRevision:string|null=null;
      let parent:PublicationEvidence|null=null;
      const next:PropertyItem={...structuredClone(p),approvalStatus:cmd.action==='publish'?'Approved':'Pending Review',
        lastUpdated:now.toISOString().slice(0,10)};
      if(cmd.action==='publish'){
        if(p.verificationStatus!==VerificationStatus.VERIFIED||p.archiveStatus!==ArchiveStatus.ACTIVE||
          p.sourceMissingFromMasterSheet||!live.has(p.availabilityStatus)||!isVerifiedPublicAvailable(next))fail('INELIGIBLE');
        const e=await tx.lockEvidence(row);
        const checkedAt=clock().getTime();
        if(!Number.isFinite(checkedAt)||checkedAt<now.getTime()||!evidenceValid(row,e,checkedAt))throw new AbortPublication('EVIDENCE_REQUIRED');
        sourceRevision=e.source.revision;
        parent=structuredClone(e);
      }
      const expectedEligible=cmd.action==='publish';
      if(isVerifiedPublicAvailable(next)!==expectedEligible)fail('INELIGIBLE');
      if(!await tx.compareAndSet(p.id,row.version,next))fail('VERSION_CONFLICT');
      const saved=await tx.readLockedProperty(p.id);
      if(!saved||!version(saved.version)||saved.version<=row.version||
        !jsonEqual(next,saved.property)||!confirmPropertyPublication(next,saved.property).ok||
        isVerifiedPublicAvailable(saved.property)!==expectedEligible)throw new AbortPublication('PERSISTENCE_MISMATCH');
      const auditId='pub-'+randomUUID();
      let continuityDigest:string|null=null;
      let expectedChild:PublicationContinuity|null=null;
      if(parent){
        // Exact readback above proves only approvalStatus and lastUpdated changed.
        // Re-read old evidence, not the newly written property version.
        const current=await tx.lockEvidence(row);
        const checkedAt=clock().getTime();
        if(!Number.isFinite(checkedAt)||checkedAt<now.getTime()||
          !evidenceValid(row,current,checkedAt)||!jsonEqual(parent,current))
          fail('EVIDENCE_REQUIRED');
        const continuity:PublicationContinuity={
          propertyId:p.id,beforeVersion:row.version,afterVersion:saved.version,
          sourceRevision:parent.source.revision,parentDigest:publicationEvidenceDigest(parent),
          publicationAuditId:auditId,evidence:{
            source:{...parent.source,propertyVersion:saved.version},
            price:{...parent.price,version:saved.version}
          }
        };
        const confirmed=await tx.appendContinuity(structuredClone(continuity));
        if(!confirmed||!jsonEqual(continuity,confirmed))fail('CONTINUITY_FAILED');
        // Recheck locked parent and current revision after persistence too.
        const finalParent=await tx.lockEvidence(row);
        const finalTime=clock().getTime();
        if(!Number.isFinite(finalTime)||finalTime<checkedAt||
          !evidenceValid(row,finalParent,finalTime)||!jsonEqual(parent,finalParent))
          fail('EVIDENCE_REQUIRED');
        expectedChild=continuity;
        continuityDigest=publicationEvidenceDigest(continuity);
      }
      const event:PublicationAudit={id:auditId,actorId:principal.id,propertyId:p.id,action:cmd.action,
        beforeVersion:row.version,afterVersion:saved.version,beforeEligible,afterEligible:expectedEligible,sourceRevision,
        occurredAt:now.toISOString(),continuityDigest};
      const audit=await tx.appendAudit(event);
      if(!audit||!jsonEqual(audit,event))fail('AUDIT_FAILED');
      if(parent&&expectedChild){
        const persisted=await tx.readContinuity(p.id,saved.version);
        if(!persisted||!jsonEqual(expectedChild,persisted)||publicationEvidenceDigest(persisted)!==continuityDigest)fail('CONTINUITY_FAILED');
        const finalParent=await tx.lockEvidence(row);
        const finalTime=clock().getTime();
        if(!Number.isFinite(finalTime)||finalTime<now.getTime()||!evidenceValid(row,finalParent,finalTime)||!jsonEqual(parent,finalParent))fail('EVIDENCE_REQUIRED');
      }
      return {ok:true,propertyId:p.id,version:saved.version,publicEligible:expectedEligible,auditId:event.id} as const;
    });
  }catch(e){return {ok:false,code:e instanceof AbortPublication?e.code:'UNAVAILABLE'};}
}
