import { createHash } from 'node:crypto';
import { planLeadDelivery, PARTNER_CONSENT_VERSION, type LeadDelivery } from './enquiryDeliveryPolicy.js';
type Listing = {id: string; submittedById?: string; submittedByRole?: string};
type Account = {userId: string; role: string; status: string};
export function createPartnerOffer(listing: Listing | null, account: Account | null) {
  if (!listing || !account || account.status !== 'Active' || !account.userId || listing.submittedById !== account.userId || listing.submittedByRole !== account.role || (account.role !== 'Broker' && account.role !== 'Developer')) return null;
  const token = createHash('sha256').update(JSON.stringify(['tlc-offer-v1',listing.id,account.userId,account.role])).digest('hex');
  return {role:account.role as 'Broker'|'Developer',token};
}
export class StalePartnerConsent extends Error { constructor(){super('Listing partner changed or is unavailable. Review the consent and try again.');this.name='StalePartnerConsent';} }
/** Token binds the consent to the exact current listing recipient, not an account ID supplied by the browser. It is not an authorization credential. */
export function deliveryFromOffer(listing: Listing | null, account: Account | null, raw: unknown, now: string): LeadDelivery {
  if (raw === undefined) return planLeadDelivery(listing,account,undefined,now);
  const offer = createPartnerOffer(listing,account);
  const c = raw as {accepted?:unknown;version?:unknown;token?:unknown}|null;
  if (!offer || !c || typeof c !== 'object' || Array.isArray(c) || c.accepted !== true || c.version !== PARTNER_CONSENT_VERSION || c.token !== offer.token || !account) throw new StalePartnerConsent();
  return planLeadDelivery(listing,account,{accepted:true,version:PARTNER_CONSENT_VERSION,accountId:account.userId},now);
}
