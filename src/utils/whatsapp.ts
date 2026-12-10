import { AreaRateBasis, InventoryTab, PropertyItem } from '../types/tlc';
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
 * - Internal Remarks / Source
 */
export function formatPropertyForWhatsApp(
  property: PropertyItem,
  options: {
    areaBasis?: AreaRateBasis;
    includeCompanyFooter?: boolean;
    customIntro?: string;
  } = {}
): string {
  const { areaBasis = AreaRateBasis.CARPET, includeCompanyFooter = true, customIntro } = options;
  const isRental = isRentalTab(property.tab);
  const amount = primaryAmountForProperty(property);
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
  lines.push(`*Building:* ${property.projectName || 'Prime Commercial Tower'}`);
  lines.push(`*Micro-Market:* ${property.location}`);

  if (property.floor && property.floor !== '-') {
    lines.push(`*Floor:* ${property.floor}`);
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
    lines.push(`*${label}:* ${formatIndianCurrency(amount, isRental)}`);
  }

  const rateText = formatRateForBasis(property, areaBasis, true);
  if (rateText !== 'Not Available') {
    lines.push(`*Indicative Rate:* ${rateText}`);
  }

  if (isRental && (property.deposit || property.depositText)) {
    const dep = property.depositText?.trim() || formatIndianCurrency(property.deposit || 0, false);
    lines.push(`*Security Deposit:* ${dep}`);
  }

  if (property.tab === InventoryTab.PRE_LEASED) {
    if (property.rent && property.rent > 0) {
      lines.push(`*Monthly Rental Yield:* ${formatIndianCurrency(property.rent, true)}`);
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

  if (includeCompanyFooter) {
    lines.push('');
    lines.push('_Shared via The Leasing Company (TLC) — Pune Real Estate Advisory_');
  }

  return lines.join('\n');
}

export function formatShortlistForWhatsApp(
  properties: PropertyItem[],
  areaBasis: AreaRateBasis = AreaRateBasis.CARPET
): string {
  if (!properties.length) return '';
  const intro = `*Curated Shortlist (${properties.length} ${properties.length === 1 ? 'Option' : 'Options'}) — The Leasing Company*`;
  const blocks = properties.map((p, idx) => {
    const isRental = isRentalTab(p.tab);
    const amount = primaryAmountForProperty(p);
    const rate = formatRateForBasis(p, areaBasis, false);
    const parts = [
      `*${idx + 1}. ${p.projectName || p.propertyType}* (${p.location}) · Ref: ${p.propertyCode}`,
      `   Area: ${formatNumber(p.carpetAreaSqFt)} sq.ft. Carpet${p.builtUpAreaSqFt ? ` / ${formatNumber(p.builtUpAreaSqFt)} sq.ft. BUA` : ''}`,
      `   ${isRental ? 'Rent' : 'Price'}: ${formatIndianCurrency(amount, isRental)}${rate !== 'Not Available' ? ` (${rate}/sq.ft.)` : ''}`,
      `   Condition: ${p.furnishing} · Possession: ${p.possession || 'Immediate'}`,
    ];
    return parts.join('\n');
  });

  return [
    intro,
    '',
    ...blocks.flatMap((b) => [b, '']),
    '_Reply with the Ref Code(s) to schedule a guided site visit._',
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
