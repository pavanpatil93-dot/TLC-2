import { ArchiveStatus, type PropertyItem } from '../src/types/tlc.js';
import { basicPropertyVerificationMissing } from '../src/utils/basicPropertyVerification.js';
import { isApprovedPropertyMedia, isVerifiedPublicAvailable } from './projections.js';
import { uniqueInventoryIdentities } from './confirmedInventory.js';

/** Opt-in during staged migration; legacy listings have no approval marker. */
export function databasePublicationEnabled(): boolean {
  return process.env.TLC_DATABASE_PROPERTY_AUTHORITY === '1';
}

/** Opt-in DB-first project directory authority; preserves Master Sheet fallback when unset. */
export function databaseProjectAuthorityEnabled(): boolean {
  return process.env.TLC_DATABASE_PROJECT_AUTHORITY === '1';
}

export function databasePublicationReady(item: PropertyItem): boolean {
  return isVerifiedPublicAvailable(item) && basicPropertyVerificationMissing(item).length === 0 &&
    (item.mediaItems ?? []).some(m => m && (!m.scope || m.scope==='UNIT') && isApprovedPropertyMedia(item,m));
}

export function databasePublicEligible(item: PropertyItem): boolean {
  const stamp = item.databasePublicationApprovedAt;
  return typeof stamp === 'string' && Number.isFinite(Date.parse(stamp)) &&
    Boolean(item.verifiedBy?.trim()) && Boolean(item.lastVerifiedDate?.trim()) &&
    databasePublicationReady(item);
}

export function databasePublicRows(rows: readonly PropertyItem[]): PropertyItem[] {
  return uniqueInventoryIdentities(rows).filter(databasePublicEligible);
}

/** Only called after authenticated staff authorization; require explicit confirmation. */
export function stampDatabaseApproval(item: PropertyItem, actor: string, now = new Date()): boolean {
  if (!actor.trim() || !databasePublicationReady(item)) return false;
  item.verifiedBy = actor;
  item.lastVerifiedDate = now.toISOString().slice(0, 10);
  item.databasePublicationApprovedAt = now.toISOString();
  return true;
}

export function clearDatabaseApproval(item: PropertyItem): void {
  delete item.databasePublicationApprovedAt;
}

export function requiresNewDatabaseApproval(previous: PropertyItem, next: PropertyItem): boolean {
  return previous.archiveStatus === ArchiveStatus.ARCHIVED ||
    !databasePublicEligible(previous) || !databasePublicEligible(next);
}
