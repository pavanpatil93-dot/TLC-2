import { createHash } from 'node:crypto';
import { UserRole, type DirectoryProject, type PropertyEnquiry, type PropertyItem } from '../src/types/tlc.js';
import type { AuthenticatedPrincipal } from './roles.js';
import { findProjectBySlugOrId } from './og.js';
import { isPrivateProjectDraft } from './projectDraft.js';
import { isProjectPubliclyVisible } from './projectCleanup.js';
import { codeKey, uniqueInventoryIdentities } from './confirmedInventory.js';
import { isVerifiedPublicAvailable } from './projections.js';
import { primaryAmountForProperty } from '../src/utils/calculations.js';

export const canManageFollowUps = (p: AuthenticatedPrincipal) =>
  p.tokenVerified === true && p.status === 'Active' && [UserRole.SUPER_ADMIN, UserRole.ADMIN].includes(p.role);

export interface FollowUpInput { requestId: string; note: string; dueDate?: string }
export interface FollowUp { id: string; actorId: string; note: string; dueDate?: string; createdAt: string }
export class FollowUpConflict extends Error {}

export function parseFollowUp(raw: unknown): FollowUpInput | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (Object.keys(r).some(k => !['requestId','note','dueDate'].includes(k)) ||
      typeof r.requestId !== 'string' || !/^[A-Za-z0-9_-]{16,128}$/.test(r.requestId) ||
      typeof r.note !== 'string' || !r.note.trim() || r.note.length > 1000) return null;
  if (r.dueDate !== undefined) {
    if (typeof r.dueDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(r.dueDate)) return null;
    const date = new Date(r.dueDate + 'T00:00:00Z');
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0,10) !== r.dueDate) return null;
  }
  return { requestId:r.requestId, note:r.note.trim(), ...(r.dueDate ? {dueDate:r.dueDate as string} : {}) };
}

export function followUpHistory(payload: PropertyEnquiry): FollowUp[] {
  const raw = (payload as PropertyEnquiry & {tlcFollowUps?:unknown}).tlcFollowUps;
  if (raw === undefined) return [];
  if (!Array.isArray(raw) || raw.length > 200 || raw.some(v => !v || typeof v !== 'object' ||
    typeof v.id !== 'string' || typeof v.actorId !== 'string' || typeof v.createdAt !== 'string' ||
    !parseFollowUp({requestId:v.id,note:v.note,dueDate:v.dueDate}))) throw Error('Invalid follow-up history');
  return raw.map(v=>({id:v.id,actorId:v.actorId,note:v.note,createdAt:v.createdAt,...(v.dueDate?{dueDate:v.dueDate}:{})}));
}

export function appendFollowUp(history: FollowUp[], input: FollowUpInput, actorId: string, now: string) {
  const id = createHash('sha256').update(JSON.stringify([actorId,input.requestId])).digest('hex');
  const previous = history.find(v=>v.id===id);
  if (previous) {
    if (previous.note!==input.note || previous.dueDate!==input.dueDate) throw new FollowUpConflict();
    return history;
  }
  if (history.length >= 200) throw new FollowUpConflict();
  return [...history,{id,actorId,note:input.note,createdAt:now,...(input.dueDate?{dueDate:input.dueDate}:{})}];
}

export function stripEnquiryInternal(e: PropertyEnquiry): PropertyEnquiry {
  const {leadDelivery,retryFingerprint,tlcFollowUps,...safe}=e as PropertyEnquiry & {tlcFollowUps?:unknown};
  return safe;
}

// Canonical IDs take precedence over aliases; ambiguous or private rows fail closed.
export function resolveEnquiryProject(sources: DirectoryProject[], effective: DirectoryProject[], identifier: string) {
  let clean: string;
  try {clean=decodeURIComponent(identifier).trim().toLowerCase();} catch {return null;}
  if (!clean) return null;
  const all = [...sources,...effective];
  const exact = all.filter(p=>p.id.toLowerCase()===clean);
  let candidates: string[];
  try {
    candidates=[...new Set((exact.length?exact:all.filter(p=>findProjectBySlugOrId([p],identifier))).map(p=>p.id))];
  } catch {return null;}
  if(candidates.length!==1) return null;
  const id=candidates[0], before=sources.filter(p=>p.id===id), after=effective.filter(p=>p.id===id);
  if(before.length!==1||after.length!==1||before[0].division!=='Commercial'||after[0].division!=='Commercial'||isPrivateProjectDraft(after[0])||!isProjectPubliclyVisible(after[0] as any)) return null;
  return after[0];
}

// Uses the same identities and verified-public predicate as the actual public API.
export function reconciliationStatus(rows: PropertyItem[], codes: ReadonlySet<string>) {
  const unique=uniqueInventoryIdentities(rows);
  const confirmed=unique.filter(p=>codes.has(codeKey(p.propertyCode)));
  const publicRows=confirmed.filter(isVerifiedPublicAvailable);
  const eligible=unique.filter(isVerifiedPublicAvailable);
  return {
    storedRows:rows.length, identityRejectedRows:rows.length-unique.length,
    sheetConfirmedCodes:codes.size, matchedConfirmedCodes:confirmed.length,
    unmatchedConfirmedCodes:codes.size-confirmed.length,
    confirmedNotPublishable:confirmed.length-publicRows.length,
    eligibleWithoutSheetConfirmation:eligible.filter(p=>!codes.has(codeKey(p.propertyCode))).length,
    publishableRows:publicRows.length,
    confirmedInvalidAmount:confirmed.filter(p=>!Number.isFinite(p.priceOrRent)||p.priceOrRent<=0||primaryAmountForProperty({...p,priceMode:'public'})!==p.priceOrRent).length,
    confirmedMissingBuiltUpArea:confirmed.filter(p=>!Number.isFinite(p.builtUpAreaSqFt)||Number(p.builtUpAreaSqFt)<=0).length,
    inventoryWriteEnabled:false
  };
}
