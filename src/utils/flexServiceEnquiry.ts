import type { EnquiryKind, PropertyEnquiry, PropertyItem, UserRole } from '../types/tlc';

const TLC_DESK_WHATSAPP = '919766880099';

export function normalizeIndianMobileDigits(raw: string): string | null {
  const digits = raw.replace(/\D/g, '');
  const normalized = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
  return normalized.length === 10 ? normalized : null;
}

export interface FlexEnquiryDraft {
  space: PropertyItem | null;
  typeFilter: string;
  seatsNeeded: string;
  preferredDate?: string;
  accountId: string;
  accountRole: UserRole;
  requesterName: string;
  requesterPhone: string;
  contactConsent: boolean;
}

export function buildFlexEnquiryPayload(
  draft: FlexEnquiryDraft
): Omit<PropertyEnquiry, 'id' | 'createdAt' | 'updatedAt' | 'status'> {
  const targetName = draft.space
    ? `${draft.space.projectName || draft.space.propertyCode} (${draft.space.location})`
    : 'Custom Flex / Managed Office Shortlist';
  const seats = draft.seatsNeeded.trim() || '10';
  const name = draft.requesterName.trim();
  const phone = draft.requesterPhone.trim();
  return {
    kind: 'Site Visit' satisfies EnquiryKind,
    propertyId: draft.space?.id || 'flex-desk-request',
    propertyCode: draft.space?.propertyCode || 'TLC-FLEX',
    ...(draft.space?.projectId ? { projectId: draft.space.projectId } : {}),
    projectName: `Flex Tour: ${targetName}`,
    location: draft.space?.location || 'Pune / Mumbai',
    requesterId: draft.accountId,
    requesterName: name,
    requesterPhone: phone,
    requesterRole: draft.accountRole,
    preferredDate: draft.preferredDate?.trim() || undefined,
    message: `Flex Coworking (${draft.typeFilter}, ${seats} seats) · Contact: ${name} (${phone})`,
    contactConsent: draft.contactConsent,
  };
}

export function buildFlexWhatsAppUrl(draft: {
  space: PropertyItem | null;
  typeFilter: string;
  seatsNeeded: string;
  preferredDate?: string;
  requesterName?: string;
  requesterPhone?: string;
}): string {
  const target = draft.space
    ? `${draft.space.projectName || draft.space.propertyCode} (${draft.space.location})`
    : 'Custom Flex / Managed Office Shortlist';
  const lines = [
    'Hi TLC Flex Desk, I would like to arrange a workspace tour / shortlist:',
    `Space: ${target}`,
    `Workspace Type: ${draft.typeFilter}`,
    `Seats Needed: ${draft.seatsNeeded.trim() || '10'}`,
    draft.preferredDate ? `Preferred Date: ${draft.preferredDate}` : '',
    draft.requesterName?.trim() ? `Name: ${draft.requesterName.trim()}` : '',
    draft.requesterPhone?.trim() ? `Phone: ${draft.requesterPhone.trim()}` : '',
  ].filter(Boolean);
  return `https://wa.me/${TLC_DESK_WHATSAPP}?text=${encodeURIComponent(lines.join('\n'))}`;
}

export interface ServiceEnquiryDraft {
  trackId: string;
  trackTitle: string;
  trackCategory: string;
  city: string;
  areaSqft: string;
  associatedProperty?: PropertyItem | null;
  accountId: string;
  accountRole: UserRole;
  companyName: string;
  contactPhone: string;
  contactConsent: boolean;
}

export function buildServiceEnquiryPayload(
  draft: ServiceEnquiryDraft
): Omit<PropertyEnquiry, 'id' | 'createdAt' | 'updatedAt' | 'status'> {
  const company = draft.companyName.trim();
  const phone = draft.contactPhone.trim();
  const area = draft.areaSqft.trim() || '3500';
  const prop = draft.associatedProperty ?? null;
  return {
    kind: 'Property Enquiry' satisfies EnquiryKind,
    propertyId: prop?.id || draft.trackId,
    propertyCode: prop?.propertyCode || 'TLC-SERVICE',
    ...(prop?.projectId ? { projectId: prop.projectId } : {}),
    projectName: prop
      ? `Service Quote: ${draft.trackTitle} (${prop.propertyCode})`
      : `Service Quote: ${draft.trackTitle}`,
    location: prop?.location || (draft.city === 'All' ? 'Pune / Mumbai' : draft.city),
    requesterId: draft.accountId,
    requesterName: company,
    requesterPhone: phone,
    requesterRole: draft.accountRole,
    message: `${draft.trackCategory} · ${area} sq.ft. · City: ${draft.city} · Company: ${company} (${phone})`,
    contactConsent: draft.contactConsent,
  };
}

export function buildServiceWhatsAppUrl(draft: {
  trackTitle: string;
  trackCategory: string;
  city: string;
  areaSqft: string;
  associatedProperty?: PropertyItem | null;
  companyName?: string;
  contactPhone?: string;
}): string {
  const lines = [
    'Hi TLC Commercial Services Desk, I would like a scoped proposal:',
    `Service: ${draft.trackTitle} (${draft.trackCategory})`,
    `City: ${draft.city}`,
    `Office Area: ${draft.areaSqft.trim() || '3500'} sq.ft.`,
    draft.associatedProperty
      ? `Property: ${draft.associatedProperty.propertyCode} · ${draft.associatedProperty.projectName || draft.associatedProperty.location}`
      : '',
    draft.companyName?.trim() ? `Company: ${draft.companyName.trim()}` : '',
    draft.contactPhone?.trim() ? `Phone: ${draft.contactPhone.trim()}` : '',
  ].filter(Boolean);
  return `https://wa.me/${TLC_DESK_WHATSAPP}?text=${encodeURIComponent(lines.join('\n'))}`;
}
