import { ArchiveStatus, AvailabilityStatus, type PropertyItem } from '../src/types/tlc.js';

export const DEFAULT_BROKER_FREE_LISTING_LIMIT = 50;

const INACTIVE_AVAILABILITY = new Set<AvailabilityStatus>([
  AvailabilityStatus.SOLD,
  AvailabilityStatus.LEASED,
  AvailabilityStatus.NOT_AVAILABLE,
  AvailabilityStatus.WITHDRAWN,
]);

export interface BrokerListingQuota {
  activeCount: number;
  freeLimit: number;
  remaining: number;
  allowed: boolean;
  paidSlotsEnabled: boolean;
}

export function resolveBrokerFreeListingLimit(envValue = process.env.TLC_BROKER_FREE_LISTING_LIMIT): number {
  const parsed = Number(envValue);
  if (Number.isInteger(parsed) && parsed > 0 && parsed <= 1000) {
    return parsed;
  }
  return DEFAULT_BROKER_FREE_LISTING_LIMIT;
}

export function isCountableActiveBrokerListing(property: Pick<
  PropertyItem,
  'portfolio' | 'archiveStatus' | 'approvalStatus' | 'availabilityStatus'
>): boolean {
  if (property.portfolio !== 'Commercial') return false;
  if (property.archiveStatus === ArchiveStatus.ARCHIVED) return false;
  if (property.approvalStatus === 'Draft') return false;
  if (INACTIVE_AVAILABILITY.has(property.availabilityStatus)) return false;
  return true;
}

export function evaluateBrokerListingQuota(
  allProperties: readonly PropertyItem[],
  brokerId: string,
  additionalSlots = 1,
  freeLimit = resolveBrokerFreeListingLimit(),
): BrokerListingQuota {
  const cleanId = brokerId.trim();
  const activeCount = cleanId
    ? allProperties.filter(
        (p) => p.submittedById === cleanId && isCountableActiveBrokerListing(p),
      ).length
    : 0;
  const slots = Math.max(0, Math.floor(additionalSlots));
  const remaining = Math.max(0, freeLimit - activeCount);
  return {
    activeCount,
    freeLimit,
    remaining,
    allowed: activeCount + slots <= freeLimit,
    paidSlotsEnabled: false,
  };
}
