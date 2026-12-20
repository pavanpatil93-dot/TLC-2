import { ArchiveStatus, AvailabilityStatus as A, InventoryTab as T, VerificationStatus, type PropertyItem } from '../types/tlc.js';

// Calendar days in Pune. A follow-up never changes publication or availability.
export function reviewDue(p: PropertyItem, now = Date.now()): boolean {
  if (p.portfolio !== 'Commercial' || p.archiveStatus === ArchiveStatus.ARCHIVED ||
      p.sourceMissingFromMasterSheet || [A.SOLD,A.LEASED,A.WITHDRAWN,A.NOT_AVAILABLE].includes(p.availabilityStatus) ||
      p.verificationStatus !== VerificationStatus.VERIFIED) return false;
  const days = p.availabilityStatus === A.TOKEN_RECEIVED ? 2 :
    p.availabilityStatus === A.UNDER_NEGOTIATION ? 3 :
    p.tab === T.PRE_LEASED || /land/i.test(p.propertyType || '') ? 30 :
    [T.OFFICE_LEASE,T.SHOP_LEASE].includes(p.tab) ? 7 : 15;
  const date = p.lastVerifiedDate?.slice(0,10) || '';
  const start = Date.parse(date + 'T00:00:00Z');
  if (!Number.isFinite(start) || new Date(start).toISOString().slice(0,10) !== date) return true;
  const today = Math.floor((now + 19800000) / 86400000);
  const age = today - start / 86400000;
  return age < 0 || age >= days;
}
