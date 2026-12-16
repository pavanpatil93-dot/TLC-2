import { createHash } from 'node:crypto';

export const PARTNER_CONSENT_VERSION = 'tlc-enquiry-partner-v1';
type PartnerRole = 'Broker' | 'Developer';
type Account = { userId: string; role: string; status: string };
type Listing = { id: string; submittedById?: string; submittedByRole?: string };
type Recipient = { accountId: string; role: PartnerRole };
export type LeadDelivery = { version: 1; mode: 'TLC_FIRST' | 'FREE_PARTNER' | 'EXCLUSIVE_PARTNER'; recipient?: Recipient; consentVersion?: typeof PARTNER_CONSENT_VERSION; consentAt?: string };
type Consent = { accepted: true; version: typeof PARTNER_CONSENT_VERSION; accountId: string };
export type ExclusiveEntitlement = { verified: true; active: true; propertyId: string; recipientAccountId: string; recipientRole: PartnerRole };
const tlcFirst = (): LeadDelivery => ({ version: 1, mode: 'TLC_FIRST' });
export function parsePartnerConsent(input: unknown): Consent | undefined {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return undefined;
  const c = input as Record<string, unknown>;
  if (c.accepted !== true || c.version !== PARTNER_CONSENT_VERSION || typeof c.accountId !== 'string' || !c.accountId.trim() || c.accountId.length > 128) return undefined;
  return { accepted: true, version: PARTNER_CONSENT_VERSION, accountId: c.accountId };
}
/** The listing, account and optional entitlement must all be server-resolved, never request-supplied. */
export function planLeadDelivery(listing: Listing | null, account: Account | null, rawConsent: unknown, now: string, exclusive?: ExclusiveEntitlement): LeadDelivery {
  const consent = parsePartnerConsent(rawConsent);
  if (!listing || !account || !consent || !Number.isFinite(Date.parse(now)) || account.status !== 'Active' || !account.userId || consent.accountId !== account.userId) return tlcFirst();
  if (account.role !== 'Broker' && account.role !== 'Developer') return tlcFirst();
  const eligible = exclusive ? exclusive.verified === true && exclusive.active === true && exclusive.propertyId === listing.id && exclusive.recipientAccountId === account.userId && exclusive.recipientRole === account.role : listing.submittedById === account.userId && listing.submittedByRole === account.role;
  if (!eligible) return tlcFirst();
  return { version: 1, mode: exclusive ? 'EXCLUSIVE_PARTNER' : 'FREE_PARTNER', recipient: { accountId: account.userId, role: account.role }, consentVersion: PARTNER_CONSENT_VERSION, consentAt: now };
}
export function canReceivePartnerLead(delivery: LeadDelivery | undefined, principal: {id?: string; role?: string; status?: string; tokenVerified?: boolean}, currentListing: Listing | null): boolean {
  // Exclusive delivery cannot be exposed by this free-listing adapter; it needs a current entitlement check.
  return !!delivery && delivery.version === 1 && delivery.mode === 'FREE_PARTNER' && delivery.consentVersion === PARTNER_CONSENT_VERSION && !!delivery.consentAt && Number.isFinite(Date.parse(delivery.consentAt)) && !!currentListing && principal.tokenVerified === true && principal.status === 'Active' && !!principal.id && (principal.role === 'Broker' || principal.role === 'Developer') && delivery.recipient?.accountId === principal.id && delivery.recipient.role === principal.role && currentListing.submittedById === principal.id && currentListing.submittedByRole === principal.role;
}
type EnquiryIdentity = { requesterId: string; propertyId?: string; projectId?: string; kind: string; message: string; preferredDate?: string; preferredTime?: string; referringBrokerId?: string; leadDelivery?: LeadDelivery; contactConsentVersion?: string };
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
export function validRetryKey(value: unknown): value is string { return typeof value === 'string' && /^[A-Za-z0-9_-]{16,128}$/.test(value); }
export function enquiryFingerprint(e: EnquiryIdentity): string {
  return hash(JSON.stringify([e.requesterId,e.propertyId ?? '',e.projectId ?? '',e.kind,e.message.trim(),e.preferredDate?.trim() ?? '',e.preferredTime?.trim() ?? '',e.referringBrokerId ?? '',e.contactConsentVersion ?? '',e.leadDelivery?.mode ?? 'TLC_FIRST',e.leadDelivery?.recipient?.accountId ?? '',e.leadDelivery?.recipient?.role ?? '',e.leadDelivery?.consentVersion ?? '']));
}
export function enquiryRetryIdentity(e: EnquiryIdentity, key: string | undefined, utcDay: string): {id: string; retryFingerprint: string} {
  if (!e.requesterId || (!e.propertyId && !e.projectId)) throw Error('Missing enquiry identity');
  if (key !== undefined && !validRetryKey(key)) throw Error('Invalid retry key');
  const retryFingerprint = enquiryFingerprint(e);
  // Stable explicit key survives midnight. Legacy clients deduplicate identical requests within one UTC day.
  const id = 'ENQ-R1-' + hash(JSON.stringify([e.requesterId,key === undefined ? 'legacy' : 'explicit',key ?? utcDay,key === undefined ? retryFingerprint : '']));
  return {id,retryFingerprint};
}
export function sameEnquiryReplay(existing: {id: string; requesterId: string; retryFingerprint?: string}, incoming: {id: string; requesterId: string; retryFingerprint?: string}): boolean {
  return existing.id === incoming.id && existing.requesterId === incoming.requesterId && typeof incoming.retryFingerprint === 'string' && /^[a-f0-9]{64}$/.test(incoming.retryFingerprint) && existing.retryFingerprint === incoming.retryFingerprint;
}
export class EnquiryRetryConflict extends Error { constructor(){ super('Enquiry retry key already used for different details.'); this.name = 'EnquiryRetryConflict'; } }
