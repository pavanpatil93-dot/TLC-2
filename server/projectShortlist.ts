import type { PropertyItem } from '../src/types/tlc.js';
import { AvailabilityStatus } from '../src/types/tlc.js';
import { isVerifiedPublicAvailable } from './projections.js';

/** Validate against the current confirmed inventory supplied by the caller. */
export function validateProjectShortlist(input: unknown, projectId: string, inventory: readonly PropertyItem[]): PropertyItem[] | null {
  if (!projectId || !Array.isArray(input) || input.length < 1 || input.length > 20 ||
      input.some(id => typeof id !== 'string' || !id.trim() || id.length > 128 || id !== id.trim())) return null;
  if (new Set(input).size !== input.length) return null;
  const eligible = inventory.filter(p => p.projectId === projectId &&
    p.availabilityStatus === AvailabilityStatus.AVAILABLE && isVerifiedPublicAvailable(p));
  const selected = input.map(id => {
    const matches = eligible.filter(p => p.id === id);
    return matches.length === 1 ? matches[0] : null;
  });
  return selected.every((p): p is PropertyItem => p !== null) ? selected : null;
}
