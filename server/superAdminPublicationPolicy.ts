import { AvailabilityStatus, type PropertyItem } from '../src/types/tlc.js';
import { isVerifiedPublicAvailable } from './projections.js';

export type PropertyPublicationConfirmation =
  | { ok: true; publicEligible: boolean }
  | { ok: false; reason: 'missing-record' | 'identity-mismatch' | 'state-mismatch' | 'eligibility-mismatch' | 'invalid-record' };

/**
 * DEV1 integration candidate: compare the intended listing to the repository-returned record
 * before reporting a publication/unpublication success or writing a success audit.
 * Uses canonical public eligibility, not a second publication policy.
 * Does not write to a database, grant permission or perform a rollback.
 */
export function confirmPropertyPublication(
  intended: PropertyItem, saved: PropertyItem | null | undefined
): PropertyPublicationConfirmation {
  if (!saved) return { ok: false, reason: 'missing-record' };
  if (!intended.id || saved.id !== intended.id || saved.propertyCode !== intended.propertyCode) {
    return { ok: false, reason: 'identity-mismatch' };
  }
  if (
    saved.verificationStatus !== intended.verificationStatus ||
    saved.approvalStatus !== intended.approvalStatus ||
    saved.availabilityStatus !== intended.availabilityStatus ||
    saved.archiveStatus !== intended.archiveStatus ||
    saved.portfolio !== intended.portfolio ||
    saved.tab !== intended.tab ||
    Boolean(saved.sourceMissingFromMasterSheet) !== Boolean(intended.sourceMissingFromMasterSheet)
  ) return { ok: false, reason: 'state-mismatch' };
  try {
    const expected = isVerifiedPublicAvailable(intended);
    const actual = isVerifiedPublicAvailable(saved);
    if (expected !== actual) return { ok: false, reason: 'eligibility-mismatch' };
    // An equally eligible record can still contain the wrong transaction,
    // canonical mapping, owner authority, or commercial asking amounts.
    const confirmedFields = [
      'projectId', 'transactionType', 'submittedById', 'sourceRef', 'databasePublicationApprovedAt',
      'priceMode', 'askingPriceUnit', 'priceOrRent', 'rent', 'priceSale',
      'carpetAreaSqFt', 'builtUpAreaSqFt', 'saleableAreaSqFt',
      'gstApplicable','gstIncluded','maintenanceBasis','maintenanceAmount','maintenanceText',
      'carParkingCount','twoWheelerParkingCount','parkingCharges','parking','workstations','cabins','conferenceRooms',
    ] as const satisfies readonly (keyof PropertyItem)[];
    if (confirmedFields.some(field => intended[field] !== saved[field])) {
      return { ok: false, reason: 'state-mismatch' };
    }
    return { ok: true, publicEligible: actual };
  } catch {
    return { ok: false, reason: 'invalid-record' };
  }
}

/**
 * Non-approval-role availability changes may remove a listing from the public feed.
 * A change that would make a previously ineligible record public again needs review.
 * Ownership and account permission checks must still be performed by the API.
 */
export function assessNonAdminAvailabilityChange(
  existing: PropertyItem, requested: unknown
): 'invalid' | 'review-required' | 'no-public-reactivation' {
  if (!Object.values(AvailabilityStatus).some(status => status === requested)) return 'invalid';
  const candidate = { ...existing, availabilityStatus: requested as AvailabilityStatus };
  try {
    return !isVerifiedPublicAvailable(existing) && isVerifiedPublicAvailable(candidate)
      ? 'review-required' : 'no-public-reactivation';
  } catch {
    return 'invalid';
  }
}
