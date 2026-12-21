import { AvailabilityStatus, type PropertyItem } from '../src/types/tlc.js';
import { basicPropertyVerificationMissing } from '../src/utils/basicPropertyVerification.js';
import { uniqueInventoryIdentities } from './confirmedInventory.js';
import { databasePublicEligible } from './databasePublication.js';
import { detectDuplicatePropertyListing } from './propertyDuplicatePolicy.js';
import { isVerifiedPublicAvailable } from './projections.js';

/**
 * Read-only, one-time HE5-0 recovery receipt. Never accept this evidence from a
 * listing payload, browser, or normal create/edit/publish route. Both independent
 * audit events must match the same exact original row revision.
 */
export interface RecoveryPublicationRow {
  payload: PropertyItem;
  recovery_approved: boolean;
}

export const historicalRecoveryPublicationRowsSql = `
  SELECT p.payload, EXISTS (
    SELECT 1 FROM tlc_audit_logs approval
    WHERE approval.action = 'INVENTORY_RECOVERY_PUBLICATION_APPROVED'
      AND approval.actor_id = 'system:inventory-recovery'
      AND approval.actor_role = 'SYSTEM'
      AND approval.resource_type = 'property'
      AND approval.resource_id = p.id
      AND approval.metadata->>'policy' = 'HE5-0-20261221-photos-on-request-v1'
      AND approval.metadata->>'backup' = 'tlc_reset_20261220_1510'
      AND approval.metadata->>'sourceSheetSuffix' = 'HE5-0'
      AND approval.metadata->>'sheetModifiedAt' = '2026-12-21T05:24:56.664Z'
      AND approval.metadata->>'propertyCode' = p.property_code
      AND p.payload->>'propertyCode' = p.property_code
      AND p.payload->>'id' = p.id
      AND approval.metadata->>'payloadSha256' = encode(sha256(convert_to(p.payload::text, 'UTF8')), 'hex')
      AND approval.metadata->>'rowUpdatedEpoch' = extract(epoch FROM p.updated_at)::text
      AND EXISTS (
        SELECT 1 FROM tlc_audit_logs restore
        WHERE restore.action = 'INVENTORY_RECOVERY_RESTORE'
          AND restore.actor_id = 'system:inventory-recovery'
          AND restore.actor_role = 'SYSTEM'
          AND restore.resource_type = 'property'
          AND restore.resource_id = p.id
          AND restore.created_at <= approval.created_at
          AND restore.metadata->>'sourceSheetSuffix' = 'HE5-0'
          AND restore.metadata->>'backup' = 'tlc_reset_20261220_1510'
          AND restore.metadata->>'sheetModifiedAt' = '2026-12-21T05:24:56.664Z'
          AND restore.metadata->>'propertyCode' = p.property_code
          AND restore.metadata->>'originalPayloadDigest' = md5(p.payload::text)
      )
  ) AS recovery_approved
  FROM tlc_properties p ORDER BY p.updated_at DESC
`;

/** Strictly public READ pathway; normal publication readiness is unchanged. */
export function historicalRecoveryReady(item: PropertyItem): boolean {
  return !item.databasePublicationApprovedAt &&
    isVerifiedPublicAvailable(item) &&
    item.availabilityStatus === AvailabilityStatus.AVAILABLE &&
    typeof item.builtUpAreaSqFt === 'number' && Number.isFinite(item.builtUpAreaSqFt) && item.builtUpAreaSqFt > 0 &&
    basicPropertyVerificationMissing(item).every(
      field => field === 'At least one approved property photo with sharing permission'
    );
}

export function databasePublicRowsWithHistoricalRecovery(rows: readonly RecoveryPublicationRow[]): PropertyItem[] {
  const all = rows.map(row => row.payload);
  const recovery = new Set(rows.filter(row => row.recovery_approved === true).map(row => row.payload));
  return uniqueInventoryIdentities(all).filter(item =>
    databasePublicEligible(item) ||
    (recovery.has(item) && historicalRecoveryReady(item) &&
      !detectDuplicatePropertyListing(item, all).some(match => match.severity === 'blocking'))
  );
}
