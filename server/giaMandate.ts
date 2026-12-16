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
// Only canonical associations are trusted. Ambiguous duplicate codes and listing IDs are excluded.
export function selectGiaMandateInventory(items: readonly PropertyItem[], filter?: GiaTransaction): PropertyItem[] {
  const candidates = items.filter(item =>
    item.projectId === GIA_PROJECT_ID &&
    item.verificationStatus === VerificationStatus.VERIFIED &&
    item.availabilityStatus === AvailabilityStatus.AVAILABLE &&
    isVerifiedPublicAvailable(item) && transaction(item) !== null);
  const counts = new Map<string, number>();
  const idCounts = new Map<string, number>();
  for (const item of candidates) {
    const code = String(item.propertyCode || '').trim().toLowerCase();
    counts.set(code, (counts.get(code) || 0) + 1);
    if (typeof item.id === 'string') {
      const id = item.id.trim();
      idCounts.set(id, (idCounts.get(id) || 0) + 1);
    }
  }
  return candidates.filter(item => {
    const code = String(item.propertyCode || '').trim().toLowerCase();
    return typeof item.id === 'string' && item.id.length > 0 && item.id.length <= 128 &&
      item.id === item.id.trim() && idCounts.get(item.id) === 1 &&
      code && counts.get(code) === 1 && (!filter || transaction(item) === filter);
  }).map(projectPublicProperty);
}

export function validateGiaShortlist(input: unknown, inventory: readonly PropertyItem[]): PropertyItem[] | null {
  if (!Array.isArray(input) || input.length < 1 || input.length > 20 ||
      input.some(id => typeof id !== 'string' || !id.trim() || id.length > 128)) return null;
  const ids = input.map(id => id.trim());
  if (new Set(ids).size !== ids.length) return null;
  const eligible = selectGiaMandateInventory(inventory);
  const selected = ids.map(id => eligible.find(item => item.id === id));
  return selected.every((item): item is PropertyItem => item !== undefined) ? selected : null;
}
