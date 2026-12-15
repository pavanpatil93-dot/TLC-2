import type { PropertyItem } from '../src/types/tlc.js';
import { AvailabilityStatus, VerificationStatus } from '../src/types/tlc.js';
import { isVerifiedPublicAvailable, projectPublicProperty } from './projections.js';

export const GIA_PROJECT_ID = 'prj-cp-0197';
export type GiaTransaction = 'lease' | 'sale' | 'preleased';
function transaction(item: PropertyItem): GiaTransaction | null {
  switch (String(item.transactionType).trim().toLowerCase()) {
    case 'lease': return 'lease';
    case 'sale': return 'sale';
    case 'pre-leased': case 'pre-leased sale': return 'preleased';
    default: return null;
  }
}
// Only canonical associations are trusted. Ambiguous duplicate codes are excluded.
export function selectGiaMandateInventory(items: readonly PropertyItem[], filter?: GiaTransaction): PropertyItem[] {
  const candidates = items.filter(item =>
    item.projectId === GIA_PROJECT_ID &&
    item.verificationStatus === VerificationStatus.VERIFIED &&
    item.availabilityStatus === AvailabilityStatus.AVAILABLE &&
    isVerifiedPublicAvailable(item) && transaction(item) !== null);
  const counts = new Map<string, number>();
  for (const item of candidates) {
    const code = String(item.propertyCode || '').trim().toLowerCase();
    counts.set(code, (counts.get(code) || 0) + 1);
  }
  return candidates.filter(item => {
    const code = String(item.propertyCode || '').trim().toLowerCase();
    return code && counts.get(code) === 1 && (!filter || transaction(item) === filter);
  }).map(projectPublicProperty);
}
