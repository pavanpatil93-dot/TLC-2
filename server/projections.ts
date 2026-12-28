import {isPricePrivate,publicPrice} from '../src/utils/publicPrice.js';
import { publicFloor } from './inventoryLocation.js';
import {
  ArchiveStatus,
  InventoryTab,
  AvailabilityStatus,
  BrokerProfile,
  BrokerRequirement,
  PropertyEnquiry,
  PropertyItem,
  PropertyMediaItem,
  UserRole,
  VerificationStatus,
} from '../src/types/tlc.js';
import { AuthenticatedPrincipal, isApprovalRole, isStaffRole } from './roles.js';
import { primaryAmountForProperty } from '../src/utils/calculations.js';

import {
  isCommercialLandOrPlot,
  isPreLeasedInvestmentBlockedFromPublic,
  isTestOrDummyProperty,
} from '../src/utils/commercialSales.js';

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

const COMMERCIAL_TABS = new Set<InventoryTab>([
  InventoryTab.OFFICE_LEASE, InventoryTab.OFFICE_OUTRIGHT, InventoryTab.SHOP_LEASE,
  InventoryTab.SHOP_OUTRIGHT, InventoryTab.PRE_LEASED,
]);

const CONFIRMED_LIVE_AVAILABILITY = new Set<AvailabilityStatus>([
  AvailabilityStatus.AVAILABLE,
  AvailabilityStatus.UNDER_NEGOTIATION,
  AvailabilityStatus.ON_HOLD,
  AvailabilityStatus.TOKEN_RECEIVED,
]);

export function isTestOrDummyListing(
  item: Pick<PropertyItem, 'propertyCode' | 'projectName' | 'remarks'> & { id?: string }
): boolean {
  return isTestOrDummyProperty(item);
}

export function isVerifiedPublicAvailableForView(
  item: PropertyItem,
  options: { includeLandOrPlot?: boolean } = {}
): boolean {
  if (item.portfolio !== 'Commercial' || !COMMERCIAL_TABS.has(item.tab) ||
      item.archiveStatus !== ArchiveStatus.ACTIVE || !item.id?.trim() || !item.propertyCode?.trim()) return false;
  if (isTestOrDummyListing(item)) return false;
  if (isClosedProperty(item)) return false;
  if (item.sourceMissingFromMasterSheet) return false;
  if (item.approvalStatus !== 'Approved') return false;
  // Publication approval and verification are independent. Source provenance,
  // including an approved WhatsApp import, cannot substitute for verification.
  if (item.verificationStatus !== VerificationStatus.VERIFIED) return false;
  if (!CONFIRMED_LIVE_AVAILABILITY.has(item.availabilityStatus)) return false;
  if (isPreLeasedInvestmentBlockedFromPublic(item)) return false;
  if (options.includeLandOrPlot !== true && isCommercialLandOrPlot(item)) return false;
  if (!item.projectName?.trim() || !item.location?.trim()) return false;
  const hasArea =
    Number(item.carpetAreaSqFt || 0) > 0 ||
    Number(item.builtUpAreaSqFt || 0) > 0 ||
    Number(item.saleableAreaSqFt || 0) > 0 ||
    (options.includeLandOrPlot === true &&
      (Number(item.landAreaGuntha || 0) > 0 || Number(item.landAreaAcres || 0) > 0));
  if (!hasArea || !Number.isFinite(item.priceOrRent) || item.priceOrRent <= 0 || primaryAmountForProperty({...item,priceMode:'public'}) !== item.priceOrRent) return false;
  return true;
}

export function isVerifiedPublicAvailable(item: PropertyItem): boolean {
  return isVerifiedPublicAvailableForView(item, { includeLandOrPlot: false });
}

export function isReverificationCandidate(item: PropertyItem): boolean {
  if (isTestOrDummyListing(item)) return false;
  if (isClosedProperty(item)) return false;
  if (item.sourceMissingFromMasterSheet) return false;
  if (item.requiresSuperAdminReview === true) return true;
  return item.verificationStatus !== VerificationStatus.VERIFIED;
}

/** Public projection is an allowlist: unknown persisted JSON fields must never leak. */
const publicPropertyFields = [
  'id','propertyCode','dateAdded','tab','portfolio','transactionType','projectName','location',
  'floor','propertyType','subType','carpetAreaSqFt','builtUpAreaSqFt','saleableAreaSqFt',
  'priceOrRent','askingPriceUnit','priceSale','rent','deposit','depositText','roiPercent','possession',
  'furnishing','availabilityStatus','verificationStatus','archiveStatus','lastVerifiedDate',
  'parking','carParkingCount','twoWheelerParkingCount','parkingCharges','workstations','cabins','conferenceRooms','lockInMonths','escalationText','maintenanceText','maintenanceBasis','maintenanceAmount',
  'googleMapsUrl','brochureName','videoUrl','projectId','developerName','buildingGrade',
  'frontageFt','roadWidthFt','powerLoadKw','ceilingHeightFt','leaseTenureMonths','noticePeriodMonths',
  'rentFreeDays','agreementValue','stampDutyPercent','gstApplicable','gstIncluded','bathrooms','balconies','facing',
  'landAreaGuntha','landAreaAcres','fsiPotential','zoningType','approvalStatus','lastUpdated','isBuilderStock',
  'saleSourceType','saleInventoryType','constructionStatus','occupancyStatus',
  'reraRegistrationNo','reraPossessionDate','constructionMilestone','paymentPlan'
] as const satisfies readonly (keyof PropertyItem)[];

export function isApprovedPropertyMedia(property: PropertyItem, media: PropertyMediaItem): boolean {
  if (!media?.id?.trim() || !property.id || !property.propertyCode) return false;
  if (media.scope && !['UNIT','PROJECT','TOWER'].includes(media.scope)) return false;
  if (media.scope==='TOWER' && (!media.towerName?.trim() || media.towerName.trim()!==property.towerName?.trim())) return false;
  if (media.scope==='PROJECT'||media.scope==='TOWER') {
    if(!property.projectId || media.projectId!==property.projectId) return false;
  } else if (!media.propertyId && !media.propertyCode) return false;
  return media.approvedForPublic === true && media.approvalStatus === 'Approved' &&
    typeof media.url === 'string' && media.url.trim().length > 0 &&
    (media.scope === 'PROJECT' || media.scope === 'TOWER'
      ? !!property.projectId && media.projectId === property.projectId &&
        (media.scope !== 'TOWER' || (!!property.towerName && media.towerName?.trim().toLowerCase() === property.towerName.trim().toLowerCase()))
      : (media.scope === 'UNIT' || !media.scope) &&
        ((!!media.propertyId && media.propertyId === property.id) || (!!media.propertyCode && media.propertyCode === property.propertyCode))) &&
    (!media.propertyId || media.propertyId === property.id) &&
    (!media.propertyCode || media.propertyCode === property.propertyCode) &&
    (!media.projectId || media.projectId === property.projectId);
}

export function projectPublicProperty(item: PropertyItem): PropertyItem {
  const price = publicPrice(item.priceOrRent,item.builtUpAreaSqFt,isPricePrivate(item)?'on-request':'public');
  const hidden = price?.priceMode==='on-request';
  const publicMedia = (item.mediaItems ?? []).filter(m => isApprovedPropertyMedia(item,m)).map(m => ({
    id:m.id, url:m.url.startsWith('data:image/') ? '/api/public/photos/' + encodeURIComponent(item.id) + '/' + encodeURIComponent(m.id) : m.url,
    category:m.category,caption:hidden?undefined:m.caption,displayOrder:m.displayOrder,scope:m.scope,
    projectId:m.projectId,projectName:m.projectName,
    propertyId:m.propertyId,propertyCode:m.propertyCode,isCover:m.isCover,isProjectCover:m.isProjectCover,
    approvedForPublic:true,approvalStatus:'Approved' as const,watermarked:m.watermarked,
    usageRights:m.usageRights,addedAt:m.addedAt
  }));
  const fields=Object.fromEntries(publicPropertyFields.map(key => [key,item[key]]));
  // The public JSON response uses null for withheld amounts. Never mutate the stored row.
  fields.priceMode = hidden ? 'on-request' : 'public';
  if (hidden) Object.assign(fields, {
      priceMode:'on-request',priceOrRent:null,rent:null,priceSale:null,
      deposit:null,depositText:undefined,roiPercent:null,agreementValue:null,
      escalationText:undefined,maintenanceText:undefined,maintenanceBasis:undefined,maintenanceAmount:undefined,stampDutyPercent:null,
      gstIncluded:undefined,askingPriceUnit:undefined,brochureName:undefined
  });
  return {
    ...fields,
    floor: publicFloor(item.floor),
    verifiedBy: item.verificationStatus === VerificationStatus.VERIFIED ? 'TLC' : '',
    unitNumber: '', ownerName: 'TLC Protected Owner', ownerPhone: '', remarks: '',
    source: item.verificationStatus === VerificationStatus.VERIFIED ? 'TLC Verified Inventory' : 'Availability subject to confirmation',
    // No automatic approval of raw legacy image URLs.
    images: publicMedia.filter(m=>!m.scope||m.scope==='UNIT').map(m=>m.url),
    mediaItems: publicMedia.length ? publicMedia : undefined,
  } as PropertyItem;
}

export function resolveAdminCoverImage(
  item: PropertyItem,
  projectCoverById?: ReadonlyMap<string, string>
): { coverImageUrl?: string; coverImageIsProjectFallback?: boolean } {
  const unitMedia = (item.mediaItems ?? []).filter(
    (m) => typeof m?.url === 'string' && m.url.trim().length > 0 && (!m.scope || m.scope === 'UNIT')
  );
  const preferredUnitMedia = unitMedia.find((m) => m.isCover) ?? unitMedia[0];
  if (preferredUnitMedia) {
    const url = preferredUnitMedia.url.startsWith('data:image/')
      ? '/api/public/photos/' + encodeURIComponent(item.id) + '/' + encodeURIComponent(preferredUnitMedia.id)
      : preferredUnitMedia.url;
    return { coverImageUrl: url, coverImageIsProjectFallback: false };
  }
  const directImage = (item.images ?? []).find((u) => typeof u === 'string' && u.trim().length > 0);
  if (directImage && !directImage.startsWith('data:image/')) {
    return { coverImageUrl: directImage, coverImageIsProjectFallback: false };
  }
  if (item.projectId && projectCoverById?.has(item.projectId)) {
    return { coverImageUrl: projectCoverById.get(item.projectId), coverImageIsProjectFallback: true };
  }
  const projectMedia = (item.mediaItems ?? []).find(
    (m) =>
      typeof m?.url === 'string' &&
      m.url.trim().length > 0 &&
      (m.scope === 'PROJECT' || m.scope === 'TOWER') &&
      m.approvedForPublic === true &&
      m.approvalStatus === 'Approved'
  );
  if (projectMedia) {
    const url = projectMedia.url.startsWith('data:image/')
      ? '/api/public/photos/' + encodeURIComponent(item.id) + '/' + encodeURIComponent(projectMedia.id)
      : projectMedia.url;
    return { coverImageUrl: url, coverImageIsProjectFallback: true };
  }
  return {};
}

export function projectAdminInventoryProperty(
  item: PropertyItem,
  projectCoverById?: ReadonlyMap<string, string>
): PropertyItem {
  const base = projectPublicProperty(item);
  const { coverImageUrl, coverImageIsProjectFallback } = resolveAdminCoverImage(item, projectCoverById);
  return {
    ...base,
    floor: item.floor || base.floor,
    unitNumber: item.unitNumber || '',
    ownerName: item.ownerName || item.brokerName || '',
    ownerPhone: item.ownerPhone || item.brokerPhone || '',
    brokerName: item.brokerName,
    brokerPhone: item.brokerPhone,
    source: item.source || 'TLC',
    ...(coverImageUrl ? { coverImageUrl, coverImageIsProjectFallback } : {}),
  };
}

/**
 * Tier 2: Reverification Required Projection for Registered Brokers & Admins.
 * Strips confidential owner name/phone, broker private phone, and exact unit door number for non-vault callers.
 * Vault-authorized active TLC staff receive unitNumber, owner/POC contact details, and coverImageUrl.
 */
export function projectReverificationProperty(
  item: PropertyItem,
  principal: AuthenticatedPrincipal,
  projectCoverById?: ReadonlyMap<string, string>
): PropertyItem & { availabilityRequiresReconfirmation: true } {
  const isAdmin = isStaffRole(principal.role);
  const canRevealVault =
    principal.tokenVerified === true &&
    principal.status === 'Active' &&
    (principal.role === UserRole.SUPER_ADMIN ||
      principal.role === UserRole.ADMIN ||
      principal.role === UserRole.COMMERCIAL_MANAGER ||
      principal.role === UserRole.RESIDENTIAL_MANAGER ||
      principal.role === UserRole.INVENTORY_MANAGER ||
      principal.role === UserRole.SALES_EXECUTIVE);
  const base = canRevealVault
    ? projectAdminInventoryProperty(item, projectCoverById)
    : projectPublicProperty(item);

  return {
    ...base,
    ownerName: canRevealVault
      ? base.ownerName || 'TLC Protected Owner'
      : isAdmin
        ? item.ownerName || 'TLC Protected Owner'
        : 'TLC Protected Owner',
    ownerPhone: canRevealVault ? base.ownerPhone || '' : '',
    brokerPhone: canRevealVault ? item.brokerPhone : undefined,
    unitNumber: canRevealVault ? item.unitNumber || '' : '',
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
    claimRejectionReason: isAdmin || isOwnerOfProfile ? profile.claimRejectionReason : undefined,
    verificationEvidence: isAdmin || isOwnerOfProfile ? profile.verificationEvidence : undefined,
    membershipTier: isAdmin || isOwnerOfProfile ? profile.membershipTier : undefined,
    contactCreditsBalance: isAdmin || isOwnerOfProfile ? profile.contactCreditsBalance : undefined,
    membershipRequest: isAdmin || isOwnerOfProfile ? profile.membershipRequest : undefined,
    creditLedger: isAdmin || isOwnerOfProfile ? profile.creditLedger : undefined,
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
function maskThirdPartyEnquiry(enq: PropertyEnquiry): PropertyEnquiry {
  const { id, kind, propertyId, propertyCode, projectId, projectName, location,
    requesterId, requesterName, requesterRole, requesterCompany, ownerAccountId,
    preferredDate, preferredTime, message, status, createdAt, updatedAt } = enq;
  return { id, kind, propertyId, propertyCode, projectId, projectName, location,
    requesterId: '', requesterName: 'TLC Protected Client', requesterRole, ownerAccountId,
    message: '', status, createdAt, updatedAt };
}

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
        : maskThirdPartyEnquiry(enq)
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
        : maskThirdPartyEnquiry(enq)
    );
}
