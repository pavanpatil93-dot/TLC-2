import { ArchiveStatus, AvailabilityStatus, InventoryTab, VerificationStatus, type PropertyItem } from '../src/types/tlc.js';
import { isClosedProperty, isTestOrDummyListing, isVerifiedPublicAvailable } from './projections.js';

const commercialTabs = new Set<InventoryTab>([InventoryTab.OFFICE_LEASE, InventoryTab.OFFICE_OUTRIGHT,
  InventoryTab.SHOP_LEASE, InventoryTab.SHOP_OUTRIGHT, InventoryTab.PRE_LEASED]);
type QueueReason = 'source-missing' | 'pending-submission' | 'verification-required' |
  'availability-unconfirmed' | 'verification-date-missing' | 'verification-overdue' | 'verified-unpublished';
type QueueEntry = { propertyId: string; reasons: QueueReason[] };
type Metrics = {
  commercialTotal: number; active: number; closedOrArchived: number;
  publicEligible: number; verifiedPublicEligible: number; pendingVerificationPublicEligible: number;
  verifiedUnpublished: number; unpublishedActive: number;
  availableLease: number; availableSale: number; availablePreLeased: number;
  pendingSubmissions: number; pendingVerification: number; sourceMissing: number;
  availabilityUnconfirmed: number; staleVerification: number; missingVerificationDate: number;
  excludedResidential: number; excludedTest: number;
};
export type InventorySnapshot =
  | { state: 'complete'; records: readonly PropertyItem[]; observedAt: string }
  | { state: 'unavailable' | 'partial'; reason: 'read-failed' | 'not-loaded' | 'incomplete-scope' };
export type OperationalInventoryReport =
  | { state: 'unavailable'; reason: string; metrics: null; queue: null }
  | { state: 'ready'; observedAt: string; asOfDate: string; staleAfterDays: number;
      metrics: Metrics; queue: QueueEntry[] };

const dayMs = 86400000;
function dateOnly(value: unknown): number | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const n = Date.parse(value + 'T00:00:00Z');
  return Number.isFinite(n) && new Date(n).toISOString().slice(0,10) === value ? n : null;
}
function unavailable(reason: string): OperationalInventoryReport {
  return { state: 'unavailable', reason, metrics: null, queue: null };
}
/**
 * Admin-only integration candidate. Caller must establish active staff authorization and
 * complete canonical repository scope, not a filtered page, local fallback or public feed.
 * This counts records, not unique physical units or actual transaction/visitor events.
 * The canonical public eligibility policy is injected by import, not duplicated.
 */
export function buildOperationalInventoryReport(snapshot: InventorySnapshot,
  asOfDate: string, staleAfterDays = 60): OperationalInventoryReport {
  if (snapshot.state !== 'complete') return unavailable(snapshot.reason);
  const asOf = dateOnly(asOfDate);
  if (asOf === null || !Number.isSafeInteger(staleAfterDays) || staleAfterDays < 1 ||
      staleAfterDays > 3650 || !Number.isFinite(Date.parse(snapshot.observedAt)) ||
      !Array.isArray(snapshot.records)) return unavailable('invalid-snapshot');
  const metrics: Metrics = {
    commercialTotal:0,active:0,closedOrArchived:0,publicEligible:0,verifiedPublicEligible:0,
    pendingVerificationPublicEligible:0,verifiedUnpublished:0,unpublishedActive:0,
    availableLease:0,availableSale:0,availablePreLeased:0,pendingSubmissions:0,pendingVerification:0,
    sourceMissing:0,availabilityUnconfirmed:0,staleVerification:0,missingVerificationDate:0,
    excludedResidential:0,excludedTest:0,
  };
  const queue: QueueEntry[] = [];
  const ids = new Set<string>(), codes = new Set<string>();
  try {
    for (const p of snapshot.records) {
      if (!p || typeof p !== 'object') return unavailable('invalid-record');
      if (p.portfolio === 'Residential') { metrics.excludedResidential++; continue; }
      if (p.portfolio !== 'Commercial' || !commercialTabs.has(p.tab)) return unavailable('invalid-classification');
      if (isTestOrDummyListing(p)) { metrics.excludedTest++; continue; }
      if (typeof p.id !== 'string' || !p.id.trim() || typeof p.propertyCode !== 'string' ||
          !p.propertyCode.trim() || !Object.values(AvailabilityStatus).includes(p.availabilityStatus) ||
          !Object.values(VerificationStatus).includes(p.verificationStatus) ||
          !Object.values(ArchiveStatus).includes(p.archiveStatus)) return unavailable('invalid-record');
      if (ids.has(p.id.trim()) || codes.has(p.propertyCode.trim().toUpperCase()))
        return unavailable('duplicate-identity');
      ids.add(p.id.trim()); codes.add(p.propertyCode.trim().toUpperCase());
      metrics.commercialTotal++;
      if (isClosedProperty(p)) { metrics.closedOrArchived++; continue; }
      metrics.active++;
      const reasons: QueueReason[] = [];
      const eligible = isVerifiedPublicAvailable(p);
      if (eligible) {
        metrics.publicEligible++;
        if (p.verificationStatus === VerificationStatus.VERIFIED) metrics.verifiedPublicEligible++;
        else metrics.pendingVerificationPublicEligible++;
        // Strict available counts exclude hold, negotiations, token and pending verification.
        if (p.availabilityStatus === AvailabilityStatus.AVAILABLE &&
            p.verificationStatus === VerificationStatus.VERIFIED) {
          if (p.tab === InventoryTab.PRE_LEASED) metrics.availablePreLeased++;
          else if (p.tab === InventoryTab.OFFICE_LEASE || p.tab === InventoryTab.SHOP_LEASE) metrics.availableLease++;
          else metrics.availableSale++;
        }
      } else metrics.unpublishedActive++;
      if (p.sourceMissingFromMasterSheet) { metrics.sourceMissing++; reasons.push('source-missing'); }
      if (p.approvalStatus === 'Pending Review' || p.approvalStatus === 'Returned for Correction') {
        metrics.pendingSubmissions++; reasons.push('pending-submission');
      }
      if (p.verificationStatus === VerificationStatus.PENDING) {
        metrics.pendingVerification++; reasons.push('verification-required');
      }
      if (p.availabilityStatus === AvailabilityStatus.NOT_CONFIRMED ||
          p.availabilityStatus === AvailabilityStatus.VERIFICATION_PENDING) {
        metrics.availabilityUnconfirmed++; reasons.push('availability-unconfirmed');
      }
      if (p.verificationStatus === VerificationStatus.VERIFIED) {
        const verifiedAt = dateOnly(p.lastVerifiedDate);
        if (verifiedAt === null || verifiedAt > asOf) {
          metrics.missingVerificationDate++; reasons.push('verification-date-missing');
        } else if (asOf - verifiedAt >= staleAfterDays * dayMs) {
          metrics.staleVerification++; reasons.push('verification-overdue');
        }
        if (!eligible) { metrics.verifiedUnpublished++; reasons.push('verified-unpublished'); }
      }
      if (reasons.length) queue.push({propertyId:p.id,reasons});
    }
  } catch { return unavailable('invalid-record'); }
  const priority: QueueReason[] = ['source-missing','pending-submission','verification-required',
    'availability-unconfirmed','verification-date-missing','verification-overdue','verified-unpublished'];
  queue.sort((a,b)=>priority.indexOf(a.reasons[0])-priority.indexOf(b.reasons[0]) ||
    (a.propertyId < b.propertyId ? -1 : a.propertyId > b.propertyId ? 1 : 0));
  return {state:'ready', observedAt:snapshot.observedAt,asOfDate,staleAfterDays,metrics,queue};
}
