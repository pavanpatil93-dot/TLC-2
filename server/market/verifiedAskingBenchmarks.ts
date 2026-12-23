import { ArchiveStatus, AvailabilityStatus, VerificationStatus, type PropertyItem } from '../../src/types/tlc.js';
import { primaryAmountForProperty, resolveStandardTransactionType } from '../../src/utils/calculations.js';
import { isPricePrivate } from '../../src/utils/publicPrice.js';

export interface MarketEvidenceRow {
  location: string;
  projectName: string;
  transaction: string;
  sampleSize: number;
  medianAskingBuiltUpPsf: number | null;
  eligibleListingCount: number;
  conflictingDuplicateCount: number;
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
  const groups = new Map<string, { location: string; projectName: string; transaction: string; count: number; conflictingDuplicateCount: number; rates: number[] }>();
  const seen = new Map<string, { amount: number; builtUp: number | null; groupKey: string }>();
  for (const property of properties) {
    if (
      property.portfolio !== 'Commercial' ||
      property.approvalStatus !== 'Approved' ||
      property.verificationStatus !== VerificationStatus.VERIFIED ||
      property.availabilityStatus !== AvailabilityStatus.AVAILABLE ||
      property.archiveStatus !== ArchiveStatus.ACTIVE ||
      property.sourceMissingFromMasterSheet ||
      isPricePrivate(property)
    ) continue;
    const identity = property.propertyCode.trim().toLowerCase() || property.id.trim().toLowerCase();
    if (!identity) continue;
    const location = property.location.trim().replace(/\s+/g, ' ');
    const projectName = property.projectName.trim().replace(/\s+/g, ' ');
    if (!location || !projectName) continue;
    const transaction = resolveStandardTransactionType(property.transactionType, property.tab);
    const key = [location, projectName, transaction].map(v => v.toLowerCase()).join('|');
    const amount = primaryAmountForProperty(property);
    const builtUp = property.builtUpAreaSqFt ?? null;
    const existing = seen.get(identity);
    if (existing) {
      if (existing.amount !== amount || existing.builtUp !== builtUp || existing.groupKey !== key) {
        const existingGroup = groups.get(existing.groupKey);
        if (existingGroup) existingGroup.conflictingDuplicateCount += 1;
      }
      continue;
    }
    seen.set(identity, { amount, builtUp, groupKey: key });
    const group = groups.get(key) ?? { location, projectName, transaction, count: 0, conflictingDuplicateCount: 0, rates: [] };
    group.count += 1;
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
      conflictingDuplicateCount: group.conflictingDuplicateCount,
      suppressed,
      methodology: 'verified-asking-inventory-not-closed-transactions' as const,
    };
  }).sort((a, b) => b.eligibleListingCount - a.eligibleListingCount || a.projectName.localeCompare(b.projectName));
}

function medianOf(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function isEligiblePublicCommercial(property: PropertyItem): boolean {
  return (
    property.portfolio === 'Commercial' &&
    property.approvalStatus === 'Approved' &&
    property.verificationStatus === VerificationStatus.VERIFIED &&
    property.availabilityStatus === AvailabilityStatus.AVAILABLE &&
    property.archiveStatus === ArchiveStatus.ACTIVE &&
    !property.sourceMissingFromMasterSheet &&
    !isPricePrivate(property)
  );
}

export interface LocalityBenchmarkRow {
  location: string;
  transaction: string;
  sampleSize: number;
  medianAskingBuiltUpPsf: number | null;
  eligibleListingCount: number;
  suppressed: boolean;
  methodology: 'verified-asking-inventory-not-closed-transactions';
}

export function summarizeLocalityBenchmarks(
  properties: readonly PropertyItem[],
  minRateSamples = 3,
): LocalityBenchmarkRow[] {
  if (!Number.isSafeInteger(minRateSamples) || minRateSamples < 2 || minRateSamples > 100) {
    throw new RangeError('minRateSamples must be an integer from 2 to 100.');
  }
  const groups = new Map<string, { location: string; transaction: string; count: number; rates: number[] }>();
  const seen = new Set<string>();
  for (const property of properties) {
    if (!isEligiblePublicCommercial(property)) continue;
    const identity = property.propertyCode.trim().toLowerCase() || property.id.trim().toLowerCase();
    if (!identity || seen.has(identity)) continue;
    seen.add(identity);
    const location = property.location.trim().replace(/\s+/g, ' ');
    if (!location) continue;
    const transaction = resolveStandardTransactionType(property.transactionType, property.tab);
    const key = `${location.toLowerCase()}|${transaction.toLowerCase()}`;
    const group = groups.get(key) ?? { location, transaction, count: 0, rates: [] };
    group.count += 1;
    const amount = primaryAmountForProperty(property);
    const builtUp = property.builtUpAreaSqFt;
    if (amount > 0 && builtUp != null && Number.isFinite(builtUp) && builtUp > 0) group.rates.push(amount / builtUp);
    groups.set(key, group);
  }
  return [...groups.values()].map(group => {
    const suppressed = group.rates.length < minRateSamples;
    return {
      location: group.location,
      transaction: group.transaction,
      sampleSize: group.rates.length,
      medianAskingBuiltUpPsf: suppressed ? null : medianOf(group.rates),
      eligibleListingCount: group.count,
      suppressed,
      methodology: 'verified-asking-inventory-not-closed-transactions' as const,
    };
  }).sort((a, b) => b.eligibleListingCount - a.eligibleListingCount || a.location.localeCompare(b.location));
}

export interface CategoryBenchmarkRow {
  category: string;
  transaction: string;
  sampleSize: number;
  medianAskingBuiltUpPsf: number | null;
  eligibleListingCount: number;
  suppressed: boolean;
  methodology: 'verified-asking-inventory-not-closed-transactions';
}

export function summarizeCategoryBenchmarks(
  properties: readonly PropertyItem[],
  minRateSamples = 3,
): CategoryBenchmarkRow[] {
  if (!Number.isSafeInteger(minRateSamples) || minRateSamples < 2 || minRateSamples > 100) {
    throw new RangeError('minRateSamples must be an integer from 2 to 100.');
  }
  const groups = new Map<string, { category: string; transaction: string; count: number; rates: number[] }>();
  const seen = new Set<string>();
  for (const property of properties) {
    if (!isEligiblePublicCommercial(property)) continue;
    const identity = property.propertyCode.trim().toLowerCase() || property.id.trim().toLowerCase();
    if (!identity || seen.has(identity)) continue;
    seen.add(identity);
    const category = (property.propertyType || 'Other Commercial').trim().replace(/\s+/g, ' ');
    const transaction = resolveStandardTransactionType(property.transactionType, property.tab);
    const key = `${category.toLowerCase()}|${transaction.toLowerCase()}`;
    const group = groups.get(key) ?? { category, transaction, count: 0, rates: [] };
    group.count += 1;
    const amount = primaryAmountForProperty(property);
    const builtUp = property.builtUpAreaSqFt;
    if (amount > 0 && builtUp != null && Number.isFinite(builtUp) && builtUp > 0) group.rates.push(amount / builtUp);
    groups.set(key, group);
  }
  return [...groups.values()].map(group => {
    const suppressed = group.rates.length < minRateSamples;
    return {
      category: group.category,
      transaction: group.transaction,
      sampleSize: group.rates.length,
      medianAskingBuiltUpPsf: suppressed ? null : medianOf(group.rates),
      eligibleListingCount: group.count,
      suppressed,
      methodology: 'verified-asking-inventory-not-closed-transactions' as const,
    };
  }).sort((a, b) => b.eligibleListingCount - a.eligibleListingCount || a.category.localeCompare(b.category));
}

export interface SupplyDemandRow {
  location: string;
  transaction: string;
  verifiedSupplyCount: number;
  activeDemandCount: number;
  supplyDemandRatio: number | null;
}

export function summarizeSupplyDemand(
  properties: readonly PropertyItem[],
  requirements: readonly { location?: string; transactionType?: string }[],
): SupplyDemandRow[] {
  const map = new Map<string, { location: string; transaction: string; supply: number; demand: number }>();
  const seen = new Set<string>();
  for (const property of properties) {
    if (!isEligiblePublicCommercial(property)) continue;
    const identity = property.propertyCode.trim().toLowerCase() || property.id.trim().toLowerCase();
    if (!identity || seen.has(identity)) continue;
    seen.add(identity);
    const location = property.location.trim().replace(/\s+/g, ' ');
    if (!location) continue;
    const transaction = resolveStandardTransactionType(property.transactionType, property.tab);
    const key = `${location.toLowerCase()}|${transaction.toLowerCase()}`;
    const row = map.get(key) ?? { location, transaction, supply: 0, demand: 0 };
    row.supply += 1;
    map.set(key, row);
  }
  for (const req of requirements) {
    const location = (req.location ?? '').trim().replace(/\s+/g, ' ');
    const transaction = (req.transactionType ?? '').trim().replace(/\s+/g, ' ');
    if (!location || !transaction) continue;
    const key = `${location.toLowerCase()}|${transaction.toLowerCase()}`;
    const row = map.get(key) ?? { location, transaction, supply: 0, demand: 0 };
    row.demand += 1;
    map.set(key, row);
  }
  return [...map.values()].map(row => ({
    location: row.location,
    transaction: row.transaction,
    verifiedSupplyCount: row.supply,
    activeDemandCount: row.demand,
    supplyDemandRatio: row.demand > 0 ? row.supply / row.demand : null,
  })).sort((a, b) => (b.verifiedSupplyCount + b.activeDemandCount) - (a.verifiedSupplyCount + a.activeDemandCount));
}
