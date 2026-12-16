export type PartnerOffer = { role: 'Broker' | 'Developer'; token: string };
export type PartnerConsent = { accepted: true; version: 'tlc-enquiry-partner-v1'; token: string };
export function partnerConsentFor(offer: PartnerOffer | null, accepted: boolean): PartnerConsent | undefined {
  return accepted && offer ? { accepted: true, version: 'tlc-enquiry-partner-v1', token: offer.token } : undefined;
}
const permittedRoles = new Set(['Registered Client','Property Owner','Broker','Developer','Admin','Super Administrator','Sales Executive','Inventory Manager','Commercial Manager','Residential Manager']);
export function canStartEnquiry(authenticated: boolean, status: string, role: string): boolean {
  return authenticated && status === 'Active' && permittedRoles.has(role);
}
/** One attempt per unchanged form and account; no PII is stored in browser storage. */
export function createEnquiryAttempt(newKey: () => string = () => crypto.randomUUID()) {
  let pending: {scope: string; fingerprint: string; key: string} | undefined;
  return {
    key(scope: string, payload: unknown) {
      const fingerprint = JSON.stringify(payload);
      if (!pending || pending.scope !== scope || pending.fingerprint !== fingerprint) pending = { scope, fingerprint, key: newKey() };
      return pending.key;
    },
    clear() { pending = undefined; },
  };
}
