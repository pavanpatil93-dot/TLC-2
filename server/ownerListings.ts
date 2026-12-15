import type { PropertyItem } from '../src/types/tlc.js';
import type { AuthenticatedPrincipal } from './roles.js';

/** Private owner workspace summary; only call with the server-authenticated principal.
 * A submission is not verified legal ownership. Legacy inventory requires an approved claim.
 * No name/contact matching or private contact/media payloads are permitted.
 */
export function selectOwnerListings(principal: AuthenticatedPrincipal, properties: readonly PropertyItem[]) {
  if (principal.role !== 'Property Owner' || principal.status !== 'Active' ||
      principal.tokenVerified !== true || !principal.id.trim()) return [];
  return properties.filter(item =>
    item.submittedById === principal.id && item.portfolio === 'Commercial' &&
    ['Off Lease', 'Off Out', 'Shop Lease', 'Shop Out', 'Pre - Leased'].includes(item.tab)
  ).map(item => ({
    id: item.id,
    propertyCode: item.propertyCode,
    projectName: item.projectName,
    location: item.location,
    propertyType: item.propertyType,
    tab: item.tab,
    carpetAreaSqFt: item.carpetAreaSqFt,
    builtUpAreaSqFt: item.builtUpAreaSqFt,
    priceOrRent: item.priceOrRent,
    availabilityStatus: item.availabilityStatus,
    verificationStatus: item.verificationStatus,
    approvalStatus: item.approvalStatus,
    archiveStatus: item.archiveStatus,
    lastUpdated: item.lastUpdated,
  }));
}
