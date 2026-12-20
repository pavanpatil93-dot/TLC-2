import { AvailabilityStatus, FurnishingType, type PropertyItem } from '../types/tlc.js';
import { hasValidPhoneDigits, primaryAmountForProperty } from './calculations.js';

const known = (v: unknown) => typeof v === 'string' && v.trim().length > 0;
const phone = (v: unknown) => typeof v === 'string' && hasValidPhoneDigits(v);
const positiveArea = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v > 0;
const confirmed = new Set([AvailabilityStatus.AVAILABLE, AvailabilityStatus.ON_HOLD,
  AvailabilityStatus.UNDER_NEGOTIATION, AvailabilityStatus.TOKEN_RECEIVED]);

/** Basic initial publication checklist. Additional specifications are optional.
 * The server separately checks canonical media identity, role and approval. */
export function basicPropertyVerificationMissing(item: PropertyItem): string[] {
  const missing: string[] = [];
  if (!known(item.projectName)) missing.push('Project / building');
  if (!known(item.location)) missing.push('Location');
  if (!known(item.propertyType)) missing.push('Property category');
  if (!known(item.transactionType)) missing.push('Transaction type');
  if (![item.carpetAreaSqFt,item.builtUpAreaSqFt,item.saleableAreaSqFt].some(positiveArea)) missing.push('Property area');
  if (primaryAmountForProperty({...item,priceMode:'public'}) <= 0) missing.push('Asking price / rent');
  if (!Object.values(FurnishingType).includes(item.furnishing)) missing.push('Furnishing / condition');
  if (!confirmed.has(item.availabilityStatus)) missing.push('Confirmed availability');
  if (!((known(item.ownerName) || known(item.brokerName) || known(item.source)) &&
        (phone(item.ownerPhone) || phone(item.brokerPhone)))) missing.push('Confidential source contact');
  if (!Array.isArray(item.mediaItems) || !item.mediaItems.some(m => m &&
      (!m.scope || m.scope==='UNIT') && m.approvedForPublic === true && m.approvalStatus==='Approved' && known(m.url))) {
    missing.push('At least one approved property photo with sharing permission');
  }
  return missing;
}
