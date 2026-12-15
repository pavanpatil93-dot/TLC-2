import {
  ArchiveStatus,
  AvailabilityStatus,
  BrokerProfile,
  BrokerRequirement,
  PropertyEnquiry,
  PropertyItem,
  UserRole,
  VerificationStatus,
} from '../src/types/tlc.js';
import { AuthenticatedPrincipal, isApprovalRole, isStaffRole } from './roles.js';

const CLOSED_AVAILABILITY = new Set<AvailabilityStatus>([
  AvailabilityStatus.LEASED,
  AvailabilityStatus.SOLD,
  AvailabilityStatus.NOT_AVAILABLE,
  AvailabilityStatus.WITHDRAWN,
]);

export function isClosedProperty(item: PropertyItem): boolean {
  if (item.archiveStatus === ArchiveStatus.ARCHIVED) return true;
  return CLOSED_AVAILABILITY.has(item.availabilityStatus);
}

const CONFIRMED_LIVE_AVAILABILITY = new Set<AvailabilityStatus>([
  AvailabilityStatus.AVAILABLE,
  AvailabilityStatus.UNDER_NEGOTIATION,
  AvailabilityStatus.ON_HOLD,
  AvailabilityStatus.TOKEN_RECEIVED,
]);

export function isTestOrDummyListing(
  item: Pick<PropertyItem, 'propertyCode' | 'projectName' | 'remarks'>
): boolean {
  const code = String(item.propertyCode || '').trim();
  const project = String(item.projectName || '').trim();
  const remarks = String(item.remarks || '').trim();
  if (/^TEST[-_\s]/i.test(code)) return true;
  if (/^\s*TEST\s+SAMPLE\b/i.test(project)) return true;
  if (/DUMMY\s+TEST\s+LISTING|SAFE\s+TO\s+DELETE/i.test(remarks)) return true;
  return false;
}

export function isVerifiedPublicAvailable(item: PropertyItem): boolean {
  if (item.portfolio !== 'Commercial' || ['Resi Rent', 'Resi Resale', 'Und Const'].includes(item.tab)) return false;
  if (isTestOrDummyListing(item)) return false;
  if (isClosedProperty(item)) return false;
  if (item.sourceMissingFromMasterSheet) return false;
  if (item.approvalStatus !== 'Approved') return false;
  const approvedWhatsApp = item.verificationStatus === VerificationStatus.PENDING &&
    /^WA-/i.test(item.propertyCode) &&
    /^Commercial (Lease|Resale) Inventory!R\d+$/i.test(item.sourceRef || '') &&
    item.availabilityStatus === AvailabilityStatus.AVAILABLE;
  if (item.verificationStatus !== VerificationStatus.VERIFIED && !approvedWhatsApp) return false;
  if (!CONFIRMED_LIVE_AVAILABILITY.has(item.availabilityStatus)) return false;
  if (!item.projectName?.trim() || !item.location?.trim()) return false;
  const hasArea =
    Number(item.carpetAreaSqFt || 0) > 0 ||
    Number(item.builtUpAreaSqFt || 0) > 0 ||
    Number(item.saleableAreaSqFt || 0) > 0;
  if (!hasArea || Number(item.priceOrRent || 0) <= 0) return false;
  return true;
}

export function isReverificationCandidate(item: PropertyItem): boolean {
  if (isTestOrDummyListing(item)) return false;
  if (isClosedProperty(item)) return false;
  if (item.sourceMissingFromMasterSheet) return false;
  return item.verificationStatus !== VerificationStatus.VERIFIED;
}

/**
 * Tier 1: Public / Client / Owner / Broker Confirmed Inventory Projection.
 * Explicitly strips all confidential owner, broker source, private unit/door numbers, and internal remarks.
 */
export function projectPublicProperty(item: PropertyItem): PropertyItem {
  const publicMedia = (item.mediaItems ?? []).filter(
    (m) => m.approvedForPublic && m.approvalStatus === 'Approved'
  ).map(m => m.url.startsWith('data:image/') ? {
    ...m, url: '/api/public/photos/' + encodeURIComponent(item.id) + '/' + encodeURIComponent(m.id)
  } : m);

  return {
    ...item,
    adminFollowUpAt: undefined,
    sourceRef: undefined,
    approvalNote: undefined,
    submittedById: undefined,
    submittedByName: undefined,
    submittedByRole: undefined,
    sourceMissingDetectedAt: undefined,
    verifiedBy: item.verificationStatus === VerificationStatus.VERIFIED ? 'TLC' : '',
    unitNumber: '',
    ownerName: 'TLC Protected Owner',
    ownerPhone: '',
    brokerName: undefined,
    brokerPhone: undefined,
    tenantName: undefined,
    remarks: '',
    source: item.verificationStatus === VerificationStatus.VERIFIED ? 'TLC Verified Inventory' : 'Availability subject to confirmation',
    // Never fall back to the raw legacy array when a reviewed gallery exists.
    images: item.mediaItems?.length ? publicMedia.map(m => m.url) : (item.images ?? []),
    mediaItems: publicMedia.length > 0 ? publicMedia.map(({ uploadedBy, uploadedByRole, approvedBy, sourceAttribution, fileName, checksum, ...media }) => media) : undefined,
  };
}

/**
 * Tier 2: Reverification Required Projection for Registered Brokers & Admins.
 * Strips confidential owner name/phone, broker private phone, and exact unit door number for non-Admin callers.
 */
export function projectReverificationProperty(
  item: PropertyItem,
  principal: AuthenticatedPrincipal
): PropertyItem & { availabilityRequiresReconfirmation: true } {
  const isAdmin = isStaffRole(principal.role);
  const base = projectPublicProperty(item);

  return {
    ...base,
    // Even for admins in list views, confidential owner phones stay in the dedicated audited vault endpoint
    ownerName: isAdmin ? item.ownerName || 'TLC Protected Owner' : 'TLC Protected Owner',
    ownerPhone: '',
    brokerPhone: undefined,
    unitNumber: '',
    source: isAdmin ? item.source || 'Master Sheet' : 'TLC Master Sheet',
    availabilityRequiresReconfirmation: true,
  };
}

/**
 * Tier 3: Audited Admin Confidential Vault Projection.
 * Strictly restricted to verified active TLC internal staff (excluding READ_ONLY).
 */
export interface ConfidentialPropertyVaultRecord {
  adminFollowUpAt?: string;
  propertyId: string;
  propertyCode: string;
  projectName: string;
  location: string;
  towerName?: string;
  unitNumber: string;
  ownerName: string;
  ownerPhone: string;
  brokerName?: string;
  brokerPhone?: string;
  source: string;
  remarks: string;
  accessedBy: string;
  accessedAt: string;
}

export function projectConfidentialPropertyVault(
  item: PropertyItem,
  principal: AuthenticatedPrincipal
): ConfidentialPropertyVaultRecord {
  return {
    propertyId: item.id,
    propertyCode: item.propertyCode,
    projectName: item.projectName,
    location: item.location,
    towerName: item.towerName,
    unitNumber: item.unitNumber || '',
    ownerName: item.ownerName || 'TLC Protected Owner',
    ownerPhone: item.ownerPhone || '',
    brokerName: item.brokerName,
    brokerPhone: item.brokerPhone,
    source: item.source || '',
    remarks: item.remarks || '',
    adminFollowUpAt: principal.role === UserRole.SUPER_ADMIN ? item.adminFollowUpAt : undefined,
    accessedBy: principal.email,
    accessedAt: new Date().toISOString(),
  };
}

/**
 * Broker Directory Projection with Server-Side Contact Privacy Gate.
 * Business phone & WhatsApp numbers are only exposed when:
 *  - Caller is Admin/Approval staff, OR
 *  - Broker profile is Verified + Active + contactSharingEnabled === true.
 * Never leaks unconsented broker or owner numbers.
 */
export function projectBrokerProfile(
  profile: BrokerProfile,
  principal: AuthenticatedPrincipal
): BrokerProfile {
  const isAdmin = isApprovalRole(principal.role);
  const isOwnerOfProfile = profile.claimedByAccountId === principal.id;
  const allowDirectContact = (isAdmin && principal.status === 'Active') || isOwnerOfProfile;

  return {
    ...profile,
    phone: allowDirectContact ? profile.phone : undefined,
    whatsappPhone: allowDirectContact ? profile.whatsappPhone : undefined,
    email: isAdmin || isOwnerOfProfile ? profile.email : undefined,
    claimRequest: isAdmin || isOwnerOfProfile ? profile.claimRequest : undefined,
  };
}

export function projectBrokerRequirement(
  req: BrokerRequirement,
  principal: AuthenticatedPrincipal
): BrokerRequirement {
  const isAdmin = isApprovalRole(principal.role);
  const isPoster = req.postedByAccountId === principal.id;
  if ((isAdmin && principal.status === 'Active') || isPoster) return req;
  return {
    ...req,
    title: `${req.propertyType} — ${req.transactionType}`,
    publicBrief: '',
    postedByBrokerId: undefined,
    postedByAccountId: '',
    postedByName: 'TLC Protected Broker',
    postedByCompany: undefined,
    contactSharingAllowed: false,
    contactPhone: undefined,
    furnishingPreference: undefined,
    possessionTimeline: undefined,
  };
}

/**
 * Ownership-scoped Enquiry Projection.
 * Clients see only their own enquiries; Owners see enquiries on their listings or their own; Admins see all.
 */
export function filterEnquiriesForPrincipal(
  enquiries: PropertyEnquiry[],
  principal: AuthenticatedPrincipal
): PropertyEnquiry[] {
  if (principal.status !== 'Active') return [];
  if (isStaffRole(principal.role) && principal.role !== UserRole.READ_ONLY) {
    return enquiries;
  }
  // Read-only staff may view enquiry records, but must not receive other
  // requesters' direct contact fields in the server response.
  if (principal.role === UserRole.READ_ONLY) {
    return enquiries.map((enq) =>
      enq.requesterId === principal.id
        ? enq
        : { ...enq, requesterPhone: undefined, requesterEmail: undefined }
    );
  }
  return enquiries
    .filter((enq) => {
      if (enq.requesterId === principal.id) return true;
      if (
        (principal.role === UserRole.OWNER || principal.role === UserRole.DEVELOPER) &&
        enq.ownerAccountId === principal.id
      ) {
        return true;
      }
      return false;
    })
    .map((enq) =>
      enq.requesterId === principal.id
        ? enq
        : {
            ...enq,
            requesterPhone: undefined,
            requesterEmail: undefined,
          }
    );
}
