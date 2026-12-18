import { ArchiveStatus, AvailabilityStatus, VerificationStatus, type PropertyItem } from '../../src/types/tlc.js';
import { primaryAmountForProperty, resolveStandardTransactionType } from '../../src/utils/calculations.js';

export interface MarketEvidenceRow {
  location: string;
  projectName: string;
  transaction: string;
  sampleSize: number;
  medianAskingBuiltUpPsf: number | null;
  eligibleListingCount: number;
  suppressed: boolean;
  methodology: 'verified-asking-inventory-not-closed-transactions';
}

/** No synthetic rates, estimates or privileged on-request amounts are permitted. */
export function summarizeVerifiedAskingMarkets(
  properties: readonly PropertyItem[],
  minRateSamples = 3,
): MarketEvidenceRow[] {
  if (!Number.isSafeInteger(minRateSamples) || minRateSamples < 2 || minRateSamples > 100) {
    throw new RangeError('minRateSamples must be an integer from 2 to 100.');
  }
  const groups = new Map<string, { location: string; projectName: string; transaction: string; count: number; rates: number[] }>();
  const seen = new Set<string>();
  for (const property of properties) {
    if (
      property.portfolio !== 'Commercial' ||
      property.approvalStatus !== 'Approved' ||
      property.verificationStatus !== VerificationStatus.VERIFIED ||
      property.availabilityStatus !== AvailabilityStatus.AVAILABLE ||
      property.archiveStatus !== ArchiveStatus.ACTIVE ||
      property.sourceMissingFromMasterSheet ||
      property.priceMode === 'on-request'
    ) continue;
    const identity = property.propertyCode.trim().toLowerCase() || property.id.trim().toLowerCase();
    if (!identity || seen.has(identity)) continue;
    seen.add(identity);
    const location = property.location.trim().replace(/\s+/g, ' ');
    const projectName = property.projectName.trim().replace(/\s+/g, ' ');
    if (!location || !projectName) continue;
    const transaction = resolveStandardTransactionType(property.transactionType, property.tab);
    const key = [location, projectName, transaction].map(v => v.toLowerCase()).join('|');
    const group = groups.get(key) ?? { location, projectName, transaction, count: 0, rates: [] };
    group.count += 1;
    const amount = primaryAmountForProperty(property);
    const builtUp = property.builtUpAreaSqFt;
    if (amount > 0 && builtUp != null && Number.isFinite(builtUp) && builtUp > 0) group.rates.push(amount / builtUp);
    groups.set(key, group);
  }
  return [...groups.values()].map(group => {
    const sorted = group.rates.sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    const suppressed = sorted.length < minRateSamples;
    return {
      location: group.location,
      projectName: group.projectName,
      transaction: group.transaction,
      sampleSize: sorted.length,
      medianAskingBuiltUpPsf: suppressed ? null : (sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2),
      eligibleListingCount: group.count,
      suppressed,
      methodology: 'verified-asking-inventory-not-closed-transactions' as const,
    };
  }).sort((a, b) => b.eligibleListingCount - a.eligibleListingCount || a.projectName.localeCompare(b.projectName));
}
