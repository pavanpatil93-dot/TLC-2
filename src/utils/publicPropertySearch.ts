import { ArchiveStatus, AvailabilityStatus, InventoryTab, VerificationStatus, type PropertyItem } from '../types/tlc.js';

const PUBLIC_TABS = new Set<InventoryTab>([InventoryTab.OFFICE_LEASE, InventoryTab.OFFICE_OUTRIGHT, InventoryTab.SHOP_LEASE, InventoryTab.SHOP_OUTRIGHT, InventoryTab.PRE_LEASED]);
const PUBLIC_AVAILABILITY = new Set<AvailabilityStatus>([AvailabilityStatus.AVAILABLE, AvailabilityStatus.ON_HOLD, AvailabilityStatus.UNDER_NEGOTIATION, AvailabilityStatus.TOKEN_RECEIVED]);

/** Public discovery matches only caller-supplied public fields. No private fields or external services. */
function normalizeSearch(value: string): string { return value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu,' ').trim(); }

export function matchesPublicSearch(query: string, fields: readonly string[]): boolean { const normalized = normalizeSearch(query); if (!normalized) return !query.trim(); const haystack=normalizeSearch(fields.join(' ')); return normalized.split(/\s+/).every(token=>haystack.includes(token)); }

/**
 * Defensive UI boundary for a mixed public/staff workspace. The server remains
 * authoritative; never use this as an authorization or publication decision.
 * Reverification projections must not become public results or shortlist rows.
 */
export function isPublicDiscoveryRow(p: PropertyItem): boolean {
  if (p.portfolio !== 'Commercial' || !PUBLIC_TABS.has(p.tab)) return false;
  if ('availabilityRequiresReconfirmation' in p) return false;
  if (p.archiveStatus !== ArchiveStatus.ACTIVE || p.sourceMissingFromMasterSheet || p.approvalStatus !== 'Approved') return false;
  if (!PUBLIC_AVAILABILITY.has(p.availabilityStatus)) return false;
  if (!p.projectName?.trim() || !p.location?.trim()) return false;
  if (!Number.isFinite(p.priceOrRent) || p.priceOrRent <= 0) return false;
  if (![p.carpetAreaSqFt, p.builtUpAreaSqFt, p.saleableAreaSqFt].some(area => typeof area === 'number' && Number.isFinite(area) && area > 0)) return false;
  if (/^TEST[-_\s]/i.test(p.propertyCode.trim()) || /^\s*TEST\s+SAMPLE\b/i.test(p.projectName)) return false;
  // Public projection shape: reject raw/privileged rows instead of attempting
  // to sanitize them on the client. This is defense in depth, not provenance.
  if (p.ownerName !== 'TLC Protected Owner' || p.ownerPhone !== '' || p.unitNumber !== '' || p.remarks !== '' ||
      p.brokerName || p.brokerPhone || p.tenantName || p.sourceRef || p.approvalNote ||
      p.submittedById || p.submittedByName || p.submittedByRole || p.adminFollowUpAt || p.sourceMissingDetectedAt) return false;
  if (p.verificationStatus === VerificationStatus.VERIFIED) return p.source === 'TLC Verified Inventory';
  // Retain the existing server-approved WhatsApp exception only in its
  // public-projected, explicitly unconfirmed form; never infer it from raw rows.
  return p.verificationStatus === VerificationStatus.PENDING &&
    /^WA-/i.test(p.propertyCode) && p.availabilityStatus === AvailabilityStatus.AVAILABLE &&
    p.source === 'Availability subject to confirmation';
}

export function discoveryRows(rows: readonly PropertyItem[], isStaff: boolean): readonly PropertyItem[] {
  return isStaff ? rows : rows.filter(isPublicDiscoveryRow);
}
