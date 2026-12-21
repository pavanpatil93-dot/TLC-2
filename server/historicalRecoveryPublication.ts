import { AvailabilityStatus, type PropertyItem } from '../src/types/tlc.js';
import { basicPropertyVerificationMissing } from '../src/utils/basicPropertyVerification.js';
import { uniqueInventoryIdentities } from './confirmedInventory.js';
import { databasePublicEligible } from './databasePublication.js';
import { detectDuplicatePropertyListing } from './propertyDuplicatePolicy.js';
import { isVerifiedPublicAvailable } from './projections.js';

/**
 * Read-only, one-time HE5-0 recovery receipt. Never accept this evidence from a
 * listing payload, browser, or normal create/edit/publish route. The trusted restore event must match the original payload.
 */
export interface RecoveryPublicationRow {
  payload: PropertyItem;
  recovery_approved: boolean;
}

export const historicalRecoveryPublicationRowsSql = `
  SELECT p.payload, EXISTS (
    SELECT 1 FROM tlc_audit_logs restore
    WHERE restore.action = 'INVENTORY_RECOVERY_RESTORE'
      AND restore.actor_id = 'system:inventory-recovery'
      AND restore.actor_role = 'SYSTEM'
      AND restore.resource_type = 'property'
      AND restore.resource_id = p.id
      AND restore.metadata->>'sourceSheetSuffix' = 'HE5-0'
      AND restore.metadata->>'backup' = 'tlc_reset_20261220_1510'
      AND restore.metadata->>'propertyCode' = p.property_code
      AND p.payload->>'propertyCode' = p.property_code
      AND p.payload->>'id' = p.id
      AND restore.metadata->>'originalPayloadDigest' = md5(p.payload::text)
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
