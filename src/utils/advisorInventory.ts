import { ArchiveStatus, AvailabilityStatus, VerificationStatus, type PropertyItem } from '../types/tlc.js';
import type { ParsedRequirement } from './matching.js';
import { isPublicDiscoveryRow } from './publicPropertySearch.js';
import { uniqueShortlistInventory } from './publicShortlist.js';

export function advisorEligibleInventory(rows: readonly PropertyItem[], staff: boolean): PropertyItem[] {
  return uniqueShortlistInventory(rows).filter(p => p.portfolio === 'Commercial' &&
    p.archiveStatus === ArchiveStatus.ACTIVE && p.availabilityStatus === AvailabilityStatus.AVAILABLE &&
    p.verificationStatus === VerificationStatus.VERIFIED && p.approvalStatus === 'Approved' &&
    !p.sourceMissingFromMasterSheet && (staff || isPublicDiscoveryRow(p)));
}

export function hasAdvisorCriteria(req: ParsedRequirement): boolean {
  return req.portfolio === 'Commercial' || req.transaction !== 'Any' || req.locations.length > 0 ||
    Boolean(req.targetAreaSqFt || req.targetBudget || req.furnishingHint);
}
