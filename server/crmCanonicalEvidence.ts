import { InventoryTab, TLC_ENQUIRY_CONTACT_CONSENT_VERSION, UserRole } from '../src/types/tlc.js';
import { isEnquiryStatus } from './enquiryStatus.js';
import type { CrmSourceEvidence } from './crmFoundationRepository.js';
import type { AuthenticatedPrincipal } from './roles.js';
import { canReviewCrmSources } from './crmSourceReview.js';

type JsonObject = Record<string, unknown>;
export interface CanonicalEnquiryRow {
  id: string; propertyId: string | null; requesterId: string; status: string; payload: unknown;
}
export interface CanonicalPropertyRow { id: string; propertyCode: string; payload: unknown }
export interface CanonicalProjectRow { id: string; payload: unknown }
export interface CanonicalAccountRow {
  id: string; role: string; status: string;
  /** Independent, server-owned scope, not user profile metadata. */
  division: 'Commercial' | 'All Businesses' | 'Residential' | 'External Portal' | null;
}
export interface CanonicalIntakeEvidence {
  sourceId: string; requesterId: string; channel: 'Authenticated Portal' | 'Public Share Link';
  propertyId: string | null; projectId: string | null;
  consentVersion: string; consentAt: string; revoked: boolean;
  /** Only a server-authenticated client session at submission can assert this link. */
  authenticatedClientId: string | null;
}

/**
 * Must be bound to the SAME serializable SQL connection as the ensuing write.
 * All reads must lock authoritative rows against modification until commit.
 * Missing evidence must not be invented from a mutable enquiry payload.
 * Proposed intake/employee-scope evidence has no live schema in this cycle.
 */
export interface CanonicalCrmEvidenceReader {
  lockEnquiry(id: string): Promise<CanonicalEnquiryRow | null>;
  lockProperty(id: string): Promise<CanonicalPropertyRow | null>;
  lockProject(id: string): Promise<CanonicalProjectRow | null>;
  lockAccount(id: string): Promise<CanonicalAccountRow | null>;
  lockIntakeEvidence(id: string): Promise<CanonicalIntakeEvidence | null>;
}
const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
const RESERVED = /^(?:PUBLIC[-_ ]WEB|PUBLIC|GUEST|ANONYMOUS|UNKNOWN|REF(?:[:_-].*)?)$/i;
const TABS = new Set<string>([InventoryTab.OFFICE_LEASE,InventoryTab.OFFICE_OUTRIGHT,InventoryTab.SHOP_LEASE,InventoryTab.SHOP_OUTRIGHT,InventoryTab.PRE_LEASED]);
const STAFF = new Set<string>([UserRole.SUPER_ADMIN,UserRole.ADMIN,UserRole.COMMERCIAL_MANAGER,UserRole.SALES_EXECUTIVE]);
function obj(value: unknown): JsonObject | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as JsonObject : null;
}
function id(value: unknown): value is string {return typeof value==='string' && SAFE_ID.test(value);}
function accountId(value: unknown): value is string {return id(value) && !RESERVED.test(value);}
function optionalId(value: unknown): string | null | undefined {
  return value === undefined || value === null ? null : id(value) ? value : undefined;
}
function consentAt(value: unknown): value is string {
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)) return false;
  const date=new Date(value);return Number.isFinite(date.getTime()) && date.toISOString()===value;
}
function commercialStaff(a:CanonicalAccountRow|null,id:string):boolean {
  return Boolean(a&&a.id===id&&a.status==='Active'&&STAFF.has(a.role)
    &&(a.division==='Commercial'||a.division==='All Businesses'));
}
export async function resolveCanonicalAssignee(reader:CanonicalCrmEvidenceReader, key:string):Promise<boolean>{
  return accountId(key)&&commercialStaff(await reader.lockAccount(key),key);
}
export async function revalidateCanonicalActor(reader:CanonicalCrmEvidenceReader, principal:AuthenticatedPrincipal|null):Promise<boolean>{
  if(!principal||!canReviewCrmSources(principal))return false;
  const a=await reader.lockAccount(principal.id);
  return commercialStaff(a,principal.id)&&a?.role===principal.role&&a.division===principal.division;
}

export type CanonicalEvidenceDecision =
  | {ok:true; evidence:CrmSourceEvidence; identity:'verified-account'|'unconfirmed'}
  | {ok:false; reason:'INVALID_SOURCE'|'ROW_PAYLOAD_CONFLICT'|'COMMERCIAL_SCOPE_UNRESOLVED'|'CONSENT_UNVERIFIED'|'PROVENANCE_UNVERIFIED'|'IDENTITY_REVOKED'};
const reject=(reason:Extract<CanonicalEvidenceDecision,{ok:false}>['reason']):CanonicalEvidenceDecision=>({ok:false,reason});

/** Internal decision, never a public response; no contact/name/note matching. */
export async function resolveCanonicalCrmEvidence(reader:CanonicalCrmEvidenceReader, sourceId:string):Promise<CanonicalEvidenceDecision>{
  if(!id(sourceId))return reject('INVALID_SOURCE');
  const row=await reader.lockEnquiry(sourceId);
  if(!row||row.id!==sourceId)return reject('INVALID_SOURCE');
  const p=obj(row.payload);
  if(!p||p.id!==row.id||p.requesterId!==row.requesterId||typeof row.requesterId!=='string'||!row.requesterId
    ||p.status!==row.status||!isEnquiryStatus(row.status))return reject('ROW_PAYLOAD_CONFLICT');
  const propertyId=optionalId(p.propertyId),projectId=optionalId(p.projectId);
  if(propertyId===undefined||projectId===undefined||propertyId!==row.propertyId)return reject('ROW_PAYLOAD_CONFLICT');
  if(propertyId!==null){
    const property=await reader.lockProperty(propertyId), pp=obj(property?.payload);
    if(!property||property.id!==propertyId||!pp||pp.id!==propertyId||pp.propertyCode!==property.propertyCode
      ||(p.propertyCode!==undefined&&p.propertyCode!==property.propertyCode)
      ||pp.portfolio!=='Commercial'||typeof pp.tab!=='string'||!TABS.has(pp.tab)
      ||optionalId(pp.projectId)===undefined|| (projectId!==null&&projectId!==optionalId(pp.projectId)))
      return reject('COMMERCIAL_SCOPE_UNRESOLVED');
    const linked=optionalId(pp.projectId);
    if(linked){
      const project=await reader.lockProject(linked),jp=obj(project?.payload);
      if(!project||project.id!==linked||!jp||jp.id!==linked||jp.division!=='Commercial')return reject('COMMERCIAL_SCOPE_UNRESOLVED');
    }
  }else{
    if(projectId===null||p.propertyCode!==undefined&&p.propertyCode!==null)return reject('COMMERCIAL_SCOPE_UNRESOLVED');
    const project=await reader.lockProject(projectId),jp=obj(project?.payload);
    if(!project||project.id!==projectId||!jp||jp.id!==projectId||jp.division!=='Commercial')return reject('COMMERCIAL_SCOPE_UNRESOLVED');
  }
  if(p.contactConsent!==true||p.contactConsentVersion!==TLC_ENQUIRY_CONTACT_CONSENT_VERSION||!consentAt(p.contactConsentAt))
    return reject('CONSENT_UNVERIFIED');
  const intake=await reader.lockIntakeEvidence(sourceId);
  if(!intake||intake.sourceId!==sourceId||intake.requesterId!==row.requesterId||intake.propertyId!==propertyId||intake.projectId!==projectId
    ||intake.consentVersion!==p.contactConsentVersion||intake.consentAt!==p.contactConsentAt)
    return reject('PROVENANCE_UNVERIFIED');
  if(intake.revoked!==false)return reject('CONSENT_UNVERIFIED');
  // Historical missing channel remains unconfirmed even if current account exists.
  if(p.submissionChannel!==undefined&&p.submissionChannel!==intake.channel)return reject('PROVENANCE_UNVERIFIED');
  let verifiedAccountId:string|null=null;
  if(intake.channel==='Public Share Link'){
    if(intake.authenticatedClientId!==null||p.requesterRole!==UserRole.GUEST
      ||!(row.requesterId==='PUBLIC-WEB'||row.requesterId.startsWith('REF:')))return reject('PROVENANCE_UNVERIFIED');
  }else if(intake.channel==='Authenticated Portal'){
    if(!accountId(row.requesterId)||p.referringBrokerId!==undefined&&p.referringBrokerId!==null)return reject('PROVENANCE_UNVERIFIED');
    if(intake.authenticatedClientId!==null){
      if(intake.authenticatedClientId!==row.requesterId||p.requesterRole!==UserRole.CLIENT)return reject('PROVENANCE_UNVERIFIED');
      const a=await reader.lockAccount(row.requesterId);
      if(!a||a.id!==row.requesterId||a.role!==UserRole.CLIENT||a.status!=='Active')return reject('IDENTITY_REVOKED');
      if(p.submissionChannel==='Authenticated Portal')verifiedAccountId=a.id;
    }
  }else return reject('PROVENANCE_UNVERIFIED');
  return {ok:true,evidence:{sourceId,segment:'Commercial',consentVerified:true,verifiedAccountId},
    identity:verifiedAccountId?'verified-account':'unconfirmed'};
}
