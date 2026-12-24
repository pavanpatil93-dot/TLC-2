import { isPricePrivate } from './publicPrice';
import { publicFloor } from './publicFloor';
import { AreaRateBasis, DirectoryProject, InventoryTab, PropertyItem } from '../types/tlc';
import {
  formatIndianCurrency,
  formatNumber,
  formatRateForBasis,
  isRentalTab,
  primaryAmountForProperty,
} from './calculations';

/**
 * Generates privacy-safe WhatsApp pitch text for external client or broker sharing.
 * Strictly strips confidential fields:
 * - Owner Name & Contact Number
 * - Broker Name & Contact Number
 * - Exact Unit / Shop / Office Number
 * - Builder POC Phones / Internal Remarks / Source
 */
export interface ShareSenderIdentity {
  accountId?: string;
  refToken?: string;
  name?: string;
  phone?: string;
  company?: string;
  reraNumber?: string;
  role?: string;
}

import { buildPropertyPath, slugifyPropertyToken } from './propertySlug';

export function resolveShareOrigin(): string {
  return 'https://www.theleasingcompany.in';
}

export function getCanonicalPropertyUrl(property: PropertyItem, refToken?: string): string {
  const origin = resolveShareOrigin();
  const base = `${origin}${buildPropertyPath(property)}`;
  if (import.meta.env?.VITE_TLC_ENABLE_PERSONALIZED_REFERRALS === 'true' && refToken && refToken.trim()) {
    return `${base}?ref=${encodeURIComponent(refToken.trim())}`;
  }
  return base;
}

export function getCanonicalProjectUrl(project: DirectoryProject, refToken?: string): string {
  const origin = resolveShareOrigin();
  const nameSlug = slugifyPropertyToken(project.officialName || '');
  const locSlug = slugifyPropertyToken(project.locality || '');
  const fallbackSlug = nameSlug && locSlug && !nameSlug.endsWith(`-${locSlug}`) ? `${nameSlug}-${locSlug}` : nameSlug || project.id;
  const identifier = encodeURIComponent(project.canonicalSlug || fallbackSlug || project.id);
  const base = `${origin}/projects/${identifier}`;
  if (import.meta.env?.VITE_TLC_ENABLE_PERSONALIZED_REFERRALS === 'true' && refToken && refToken.trim()) {
    return `${base}?ref=${encodeURIComponent(refToken.trim())}`;
  }
  return base;
}

export function formatPropertyForWhatsApp(
  property: PropertyItem,
  options: {
    areaBasis?: AreaRateBasis;
    includeCompanyFooter?: boolean;
    customIntro?: string;
    sender?: ShareSenderIdentity;
  } = {}
): string {
  const {
    areaBasis = AreaRateBasis.CARPET,
    includeCompanyFooter = true,
    customIntro,
    sender,
  } = options;
  const isRental = isRentalTab(property.tab);
  const hidden = isPricePrivate(property);
  const amount = hidden ? 0 : primaryAmountForProperty(property);
  // Commercial asking rates use the recorded built-up area, with no carpet fallback.
  const effectiveBasis = property.portfolio === 'Commercial' ? AreaRateBasis.BUILT_UP : areaBasis;
  const lines: string[] = [];

  if (customIntro?.trim()) {
    lines.push(customIntro.trim());
    lines.push('');
  }

  const headerType =
    property.tab === InventoryTab.PRE_LEASED
      ? 'Pre-Leased Investment Opportunity'
      : `${property.propertyType || property.tab} Available for ${isRental ? 'Lease' : 'Sale'}`;

  lines.push(`*${headerType}*`);
  lines.push(`*Ref Code:* ${property.propertyCode}`);
  lines.push(`*Building:* ${property.projectName || 'Not recorded'}`);
  lines.push(`*Micro-Market:* ${property.location}, Pune`);

  const floor = publicFloor(property.floor);
  if (floor) {
    lines.push(`*Floor:* ${floor}`);
  }
  if (property.bhk) {
    lines.push(`*Configuration:* ${property.bhk}`);
  }
  if (property.carpetAreaSqFt > 0) {
    lines.push(`*Carpet Area:* ${formatNumber(property.carpetAreaSqFt)} sq.ft.`);
  }
  if (property.builtUpAreaSqFt && property.builtUpAreaSqFt > 0) {
    lines.push(`*Chargeable / Built-up Area:* ${formatNumber(property.builtUpAreaSqFt)} sq.ft.`);
  }

  if (amount > 0) {
    const label = isRental ? 'Expected Monthly Rent' : 'Asking Price';
    lines.push(`*${label}:* ${`₹${amount.toLocaleString('en-IN')}${isRental ? '/month' : ''}`}`);
  }

  if (hidden) lines.push('Price on Request');
  const rateText = hidden ? 'Not Available' : formatRateForBasis(property, effectiveBasis, true);
  if (rateText !== 'Not Available') {
    lines.push(`*Indicative Rate:* ${rateText}${isRental ? ' / month' : ''}`);
  }

  if (!hidden && isRental && (property.deposit || property.depositText)) {
    const dep = property.deposit && property.deposit > 0 ? `₹${property.deposit.toLocaleString('en-IN')}` : property.depositText?.trim() || 'On request';
    lines.push(`*Security Deposit:* ${dep}`);
  }

  if (!hidden && property.tab === InventoryTab.PRE_LEASED) {
    if (property.rent && property.rent > 0) {
      lines.push(`*Monthly Rental Income:* ${formatIndianCurrency(property.rent, true)}`);
    }
    if (property.roiPercent && property.roiPercent > 0) {
      lines.push(`*Gross ROI:* ${property.roiPercent.toFixed(2)}% p.a.`);
    }
    if (property.lockInMonths) {
      lines.push(`*Lock-In:* ${property.lockInMonths} months`);
    }
    if (property.escalationText) {
      lines.push(`*Escalation:* ${property.escalationText}`);
    }
  }

  if (property.furnishing) {
    lines.push(`*Condition:* ${property.furnishing}`);
  }
  if (property.possession) {
    lines.push(`*Possession:* ${property.possession}`);
  }
  if (property.parking) {
    lines.push(`*Parking:* ${property.parking}`);
  }

  lines.push(`*View Details & Schedule Visit:* ${getCanonicalPropertyUrl(property, sender?.refToken)}`);

  if (import.meta.env?.VITE_TLC_ENABLE_PERSONALIZED_REFERRALS === 'true' && sender && sender.refToken && sender.name) {
    lines.push('');
    const orgLine = sender.company ? ` (${sender.company})` : '';
    const reraLine = sender.reraNumber ? ` · RERA: ${sender.reraNumber}` : '';
    lines.push(`*Shared by:* ${sender.name}${orgLine}${reraLine}`);

  }

  if (includeCompanyFooter) {
    lines.push('');
    lines.push('*Enquiries & Site Visits:* TLC Desk — +91 9766880099');
    lines.push('_Shared via The Leasing Company (TLC) — Pune Real Estate Advisory_');
  }

  return lines.join('\n');
}

export function formatProjectForWhatsApp(
  project: DirectoryProject,
  options: {
    verifiedUnitsCount?: number;
    includeCompanyFooter?: boolean;
    customIntro?: string;
    sender?: ShareSenderIdentity;
  } = {}
): string {
  const {
    verifiedUnitsCount = 0,
    includeCompanyFooter = true,
    customIntro,
    sender,
  } = options;
  const lines: string[] = [];

  if (customIntro?.trim()) {
    lines.push(customIntro.trim());
    lines.push('');
  }

  lines.push(`*${project.officialName}* (${project.division} Project)`);
  lines.push(`*Developer:* ${project.developerName}`);
  lines.push(`*Micro-Market:* ${project.locality}, Pune`);
  lines.push(`*Status:* ${project.constructionStatus} · Possession: ${project.expectedPossession || 'Not recorded'}`);
  if (project.areaRange) {
    lines.push(`*Configurations / Area:* ${project.areaRange}`);
  }
  if (project.priceRange) {
    lines.push(`*Indicative Pricing:* ${project.priceRange}`);
  }
  if (project.reraNumber && project.reraNumber !== 'On Request') {
    lines.push(`*MahaRERA:* ${project.reraNumber}`);
  }
  if (verifiedUnitsCount > 0) {
    lines.push(`*TLC Verified Units Live:* ${verifiedUnitsCount}`);
  }

  lines.push(`*Project Overview & Units:* ${getCanonicalProjectUrl(project, sender?.refToken)}`);

  if (import.meta.env?.VITE_TLC_ENABLE_PERSONALIZED_REFERRALS === 'true' && sender && sender.refToken && sender.name) {
    lines.push('');
    const orgLine = sender.company ? ` (${sender.company})` : '';
    const reraLine = sender.reraNumber ? ` · RERA: ${sender.reraNumber}` : '';
    lines.push(`*Shared by:* ${sender.name}${orgLine}${reraLine}`);

  }

  if (includeCompanyFooter) {
    lines.push('');
    lines.push('*Enquiries & Site Visits:* TLC Desk — +91 9766880099');
    lines.push('_Shared via The Leasing Company (TLC) — Pune Real Estate Advisory_');
  }

  return lines.join('\n');
}

export function formatShortlistForWhatsApp(
  properties: PropertyItem[],
  areaBasis: AreaRateBasis = AreaRateBasis.CARPET,
  sender?: ShareSenderIdentity
): string {
  if (!properties.length) return '';
  const intro = `*Curated Shortlist (${properties.length} ${properties.length === 1 ? 'Option' : 'Options'}) — The Leasing Company*`;
  const blocks = properties.map((p, idx) => {
    const isRental = isRentalTab(p.tab);
    const amount = isPricePrivate(p)?0:primaryAmountForProperty(p);
    const effectiveBasis = p.portfolio === 'Commercial' ? AreaRateBasis.BUILT_UP : areaBasis;
    const rate = isPricePrivate(p)?'Not Available':formatRateForBasis(p, effectiveBasis, true);
    const parts = [
      `*${idx + 1}. ${p.projectName || p.propertyType}* (${p.location}) · Ref: ${p.propertyCode}`,
      `   Area: ${p.carpetAreaSqFt > 0 ? `${formatNumber(p.carpetAreaSqFt)} sq.ft. Carpet` : 'Carpet not recorded'}${p.builtUpAreaSqFt && p.builtUpAreaSqFt > 0 ? ` / ${formatNumber(p.builtUpAreaSqFt)} sq.ft. BUA` : ''}`,
      `   ${isRental ? 'Rent' : 'Price'}: ${amount > 0 ? formatIndianCurrency(amount, isRental) : 'On request'}${rate !== 'Not Available' ? ` · ${rate}${isRental ? ' / month' : ''}` : ''}`,
      `   Condition: ${p.furnishing} · Possession: ${p.possession || 'Not recorded'}`,
      `   Link: ${getCanonicalPropertyUrl(p, sender?.refToken)}`,
    ];
    return parts.join('\n');
  });

  const footerLines: string[] = [];
  if (import.meta.env?.VITE_TLC_ENABLE_PERSONALIZED_REFERRALS === 'true' && sender && sender.refToken && sender.name) {
    const orgLine = sender.company ? ` (${sender.company})` : '';
    footerLines.push(`*Shared by:* ${sender.name}${orgLine}`);
  }
  footerLines.push('*Enquiries & Site Visits:* TLC Desk — +91 9766880099');
  footerLines.push('_Open any link above or reply with Ref Code(s) to schedule a guided site visit._');

  return [
    intro,
    '',
    ...blocks.flatMap((b) => [b, '']),
    ...footerLines,
  ].join('\n');
}

export function buildWhatsAppUrl(text: string, phone?: string): string {
  const encoded = encodeURIComponent(text);
  const digits = (phone || '').replace(/\D/g, '');
  if (digits.length === 10) {
    return `https://wa.me/91${digits}?text=${encoded}`;
  }
  if (digits.length >= 11) {
    return `https://wa.me/${digits}?text=${encoded}`;
  }
  return `https://wa.me/?text=${encoded}`;
}
