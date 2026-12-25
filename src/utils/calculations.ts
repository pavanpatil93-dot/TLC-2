import { isPricePrivate } from './publicPrice.js';
import {
  ArchiveStatus,
  AreaRateBasis,
  AvailabilityStatus,
  FurnishingType,
  InventoryTab,
  PropertyItem,
  StandardTransactionType,
  VerificationAgeState,
  VerificationStatus,
} from '../types/tlc.js';

export const TAB_METADATA: Record<
  InventoryTab,
  { prefix: string; portfolio: 'Commercial' | 'Residential'; isRental: boolean; label: string }
> = {
  [InventoryTab.OFFICE_LEASE]: {
    prefix: 'LO',
    portfolio: 'Commercial',
    isRental: true,
    label: 'Office Lease',
  },
  [InventoryTab.OFFICE_OUTRIGHT]: {
    prefix: 'OO',
    portfolio: 'Commercial',
    isRental: false,
    label: 'Office Sale',
  },
  [InventoryTab.SHOP_LEASE]: {
    prefix: 'LS',
    portfolio: 'Commercial',
    isRental: true,
    label: 'Shop Lease',
  },
  [InventoryTab.SHOP_OUTRIGHT]: {
    prefix: 'SO',
    portfolio: 'Commercial',
    isRental: false,
    label: 'Shop Sale',
  },
  [InventoryTab.PRE_LEASED]: {
    prefix: 'PL',
    portfolio: 'Commercial',
    isRental: false,
    label: 'Pre-Leased',
  },
  [InventoryTab.RESIDENTIAL_RENT]: {
    prefix: 'RR',
    portfolio: 'Residential',
    isRental: true,
    label: 'Residential Rent',
  },
  [InventoryTab.RESIDENTIAL_RESALE]: {
    prefix: 'RS',
    portfolio: 'Residential',
    isRental: false,
    label: 'Residential Resale',
  },
  [InventoryTab.UNDER_CONSTRUCTION]: {
    prefix: 'UC',
    portfolio: 'Residential',
    isRental: false,
    label: 'Under Construction',
  },
};

export function isRentalTab(tab: InventoryTab): boolean {
  return TAB_METADATA[tab]?.isRental ?? false;
}

export function resolveStandardTransactionType(
  transactionType: string,
  tab: InventoryTab
): StandardTransactionType {
  const lower = (transactionType || '').toLowerCase();
  if (tab === InventoryTab.PRE_LEASED || lower.includes('pre-leased') || lower.includes('pre leased')) {
    return StandardTransactionType.PRE_LEASED_SALE;
  }
  if (isRentalTab(tab) || lower.includes('lease') || lower.includes('rent')) {
    return StandardTransactionType.LEASE;
  }
  return StandardTransactionType.SALE;
}

export function normalizeSalePriceInr(raw: number | null | undefined): number {
  if (raw == null || !Number.isFinite(raw) || raw <= 0) return 0;
  if (raw >= 0.25 && raw <= 500) return raw * 10_000_000;
  return raw;
}

export function primaryAmountForProperty(property: PropertyItem): number {
  if (isPricePrivate(property)) return 0;
  const stdTx = resolveStandardTransactionType(property.transactionType, property.tab);
  if (property.portfolio === 'Commercial') {
    // The canonical asking amount is INR; reject contradictory or invalid
    // positive mirrors rather than letting consumers choose different prices.
    const amount = property.priceOrRent;
    const mirror = stdTx === StandardTransactionType.LEASE ? property.rent : property.priceSale;
    if (!Number.isFinite(amount) || amount <= 0) return 0;
    if (mirror != null && mirror !== 0 && mirror !== amount) return 0;
    if (stdTx !== StandardTransactionType.LEASE && property.askingPriceUnit !== 'INR' && amount <= 500) return 0;
    return amount;
  }
  if (stdTx === StandardTransactionType.LEASE) {
    const raw = property.rent && property.rent > 0 ? property.rent : property.priceOrRent;
    return Number.isFinite(raw) && raw > 0 ? raw : 0;
  }
  const raw = property.priceSale && property.priceSale > 0 ? property.priceSale : property.priceOrRent;
  return normalizeSalePriceInr(raw);
}

export function formatIndianCurrency(amount: number, isMonthly = false): string {
  const suffix = isMonthly ? '/mo' : '';
  if (!Number.isFinite(amount) || amount <= 0) return `₹0${suffix}`;
  if (amount >= 10_000_000) {
    const cr = amount / 10_000_000;
    const formatted = Number(cr.toFixed(2)).toString();
    return `₹${formatted} Cr${suffix}`;
  }
  if (amount >= 100_000) {
    const lac = amount / 100_000;
    const formatted = Number(lac.toFixed(2)).toString();
    return `₹${formatted} Lac${suffix}`;
  }
  if (amount >= 1_000) {
    const k = amount / 1_000;
    const formatted = Number(k.toFixed(1)).toString();
    return `₹${formatted}k${suffix}`;
  }
  return `₹${Math.round(amount).toLocaleString('en-IN')}${suffix}`;
}

export function formatIndianCurrencyFull(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return '₹0';
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}

export function formatNumber(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value) || value <= 0) return '0';
  return Number(value.toFixed(2)).toLocaleString('en-IN');
}

export function parseCurrencyInput(input: string): number | null {
  if (!input || !input.trim()) return null;
  const cleaned = input
    .trim()
    .replace(/,/g, '')
    .replace(/₹/g, '')
    .replace(/\b(?:rs\.?|inr)\b/gi, '')
    .replace(/\/\s*mo(?:nth)?|\bper\s+month\b|\bmonthly\b/gi, '')
    .trim();
  if (!cleaned) return null;

  const match = cleaned.match(/([+-]?\d+(?:\.\d+)?)\s*(crores?|cr\.?|lakhs?|lacs?|l\.?|thousands?|k)?/i);
  if (!match) return null;
  const numPart = Number(match[1]);
  if (!Number.isFinite(numPart) || numPart <= 0) return null;
  const unit = (match[2] || '').toLowerCase().replace(/\.$/, '');
  if (unit.startsWith('cr')) return numPart * 10_000_000;
  if (unit === 'l' || unit.startsWith('lac') || unit.startsWith('lakh')) return numPart * 100_000;
  if (unit === 'k' || unit.startsWith('thousand')) return numPart * 1_000;
  return numPart;
}

export function formatRateValue(rate: number | null | undefined): string {
  if (rate == null || !Number.isFinite(rate) || rate <= 0) return 'Not Available';
  if (rate >= 100) {
    return `₹${Math.round(rate).toLocaleString('en-IN')}`;
  }
  return `₹${Number(rate.toFixed(2)).toLocaleString('en-IN')}`;
}

export function calculateRateForBasis(property: PropertyItem, basis: AreaRateBasis): number | null {
  const amount = primaryAmountForProperty(property);
  if (amount <= 0) return null;
  const area = basis === AreaRateBasis.CARPET ? property.carpetAreaSqFt : property.builtUpAreaSqFt ?? 0;
  if (!Number.isFinite(area) || area <= 0) return null;
  return amount / area;
}

export function formatRateForBasis(
  property: PropertyItem,
  basis: AreaRateBasis,
  includeBasisSuffix = true
): string {
  const rate = calculateRateForBasis(property, basis);
  if (rate == null) return 'Not Available';
  const base = `${formatRateValue(rate)} / sq.ft.`;
  return includeBasisSuffix ? `${base} (${basis})` : base;
}

export const DEFAULT_COMMERCIAL_LOADING_PERCENT = 35;
export const APPROVED_LOADING_PRESETS = [25, 30, 35, 40, 45, 50] as const;

export function calculateLoadingPercentage(
  carpetSqFt: number,
  builtUpSqFt: number | null
): number | null {
  if (!builtUpSqFt || !Number.isFinite(builtUpSqFt) || !Number.isFinite(carpetSqFt)) return null;
  if (builtUpSqFt <= carpetSqFt || carpetSqFt <= 0) return null;
  return ((builtUpSqFt - carpetSqFt) / carpetSqFt) * 100;
}

export function calculateBuiltUpFromCarpet(
  carpetSqFt: number,
  loadingPercent: number = DEFAULT_COMMERCIAL_LOADING_PERCENT
): number | null {
  if (!Number.isFinite(carpetSqFt) || carpetSqFt <= 0) return null;
  if (!Number.isFinite(loadingPercent) || loadingPercent < 0 || loadingPercent > 200) return null;
  return Math.round(carpetSqFt * (1 + loadingPercent / 100));
}

export function calculateCarpetFromBuiltUp(
  builtUpSqFt: number,
  loadingPercent: number = DEFAULT_COMMERCIAL_LOADING_PERCENT
): number | null {
  if (!Number.isFinite(builtUpSqFt) || builtUpSqFt <= 0) return null;
  if (!Number.isFinite(loadingPercent) || loadingPercent < 0 || loadingPercent > 200) return null;
  return Math.round(builtUpSqFt / (1 + loadingPercent / 100));
}

export function calculateTotalFromPsf(areaSqFt: number, psfRate: number): number | null {
  if (!Number.isFinite(areaSqFt) || areaSqFt <= 0) return null;
  if (!Number.isFinite(psfRate) || psfRate <= 0) return null;
  return Math.round(areaSqFt * psfRate);
}

export function calculatePsfFromTotal(totalAmount: number, areaSqFt: number): number | null {
  if (!Number.isFinite(totalAmount) || totalAmount <= 0) return null;
  if (!Number.isFinite(areaSqFt) || areaSqFt <= 0) return null;
  return Math.round((totalAmount / areaSqFt) * 100) / 100;
}

export function calculateGrossYield(monthlyRent: number, purchasePrice: number): number | null {
  if (!Number.isFinite(monthlyRent) || !Number.isFinite(purchasePrice)) return null;
  if (monthlyRent <= 0 || purchasePrice <= 0) return null;
  return ((monthlyRent * 12) / purchasePrice) * 100;
}

export function calculateNetRoi(
  monthlyRent: number,
  monthlyMaintenance: number,
  otherAnnualExpenses: number,
  purchasePrice: number
): number | null {
  if (!Number.isFinite(purchasePrice) || purchasePrice <= 0 || monthlyRent <= 0) return null;
  const netAnnual = monthlyRent * 12 - monthlyMaintenance * 12 - otherAnnualExpenses;
  return (netAnnual / purchasePrice) * 100;
}

export function calculateEscalatedRent(
  currentRent: number,
  escalationPercent: number,
  periods = 1
): number {
  let rent = currentRent;
  for (let i = 0; i < periods; i += 1) {
    rent += rent * (escalationPercent / 100);
  }
  return rent;
}

export const MAX_PROPERTY_PHOTOS = 20;
export const MIN_SUBMISSION_COMPLETENESS_PERCENT = 80;

export interface CompletenessBreakdown {
  percent: number;
  completedFields: string[];
  missingFields: string[];
}

export interface SubmissionCompletenessResult extends CompletenessBreakdown {
  minPercent: number;
  ok: boolean;
}

export function computeDetailedCompleteness(property: PropertyItem): CompletenessBreakdown {
  const completed: string[] = [];
  const missing: string[] = [];

  const evaluate = (name: string, present: boolean) => {
    if (present) completed.push(name);
    else missing.push(name);
  };

  const isPlotOrLand = /\b(?:plot|land)\b/i.test(property.propertyType ?? '');

  evaluate('Project / Building', Boolean((property.projectName ?? '').trim()));
  evaluate('Location', Boolean((property.location ?? '').trim()));
  evaluate(
    'Carpet Area',
    (property.carpetAreaSqFt ?? 0) > 0 ||
      (property.builtUpAreaSqFt ?? 0) > 0 ||
      (property.saleableAreaSqFt ?? 0) > 0
  );
  if (!isPlotOrLand) {
    const unitNum = (property.unitNumber ?? '').trim();
    evaluate('Unit Number', Boolean(unitNum && unitNum !== '-'));
  }
  evaluate('Photos', Boolean(property.mediaItems?.length) || (property.images?.length ?? 0) > 0);

  const stdTx = resolveStandardTransactionType(property.transactionType ?? '', property.tab);
  if (stdTx === StandardTransactionType.LEASE) {
    evaluate('Monthly Rent', (property.rent ?? 0) > 0 || (property.priceOrRent ?? 0) > 0);
    evaluate('Deposit', (property.deposit ?? 0) > 0 || Boolean((property.depositText ?? '').trim()));
  } else {
    evaluate('Asking Price', (property.priceSale ?? 0) > 0 || (property.priceOrRent ?? 0) > 0);
  }

  if (property.tab === InventoryTab.PRE_LEASED) {
    evaluate('ROI %', (property.roiPercent ?? 0) > 0);
    evaluate('Tenant Name', Boolean((property.tenantName ?? '').trim()));
  }

  if (property.portfolio === 'Commercial') {
    evaluate('Property Type', Boolean((property.propertyType ?? '').trim()));
    if (!isPlotOrLand) {
      // Unfurnished is a valid, explicit furnishing answer (TLC-CONNECT-MASTER-V1.1 Rule).
      evaluate('Furnishing', Boolean(property.furnishing));
    }
  } else {
    evaluate('BHK Configuration', Boolean((property.bhk ?? '').trim()));
  }

  const total = completed.length + missing.length;
  const percent = total > 0 ? Math.round((completed.length * 100) / total) : 0;
  return { percent, completedFields: completed, missingFields: missing };
}

export function evaluateSubmissionCompleteness(
  property: PropertyItem,
  minPercent = MIN_SUBMISSION_COMPLETENESS_PERCENT
): SubmissionCompletenessResult {
  const breakdown = computeDetailedCompleteness(property);
  return {
    ...breakdown,
    minPercent,
    ok: breakdown.percent >= minPercent,
  };
}

export function hasValidPhoneDigits(raw: string | undefined): boolean {
  if (!raw) return false;
  const digits = raw.replace(/\D/g, '');
  return digits.length >= 10;
}

export function minimumRequiredMissingFields(property: PropertyItem): string[] {
  const missing: string[] = [];
  if (!(property.projectName ?? '').trim()) missing.push('Project / Building');
  if (!(property.location ?? '').trim()) missing.push('Location');
  if (!(property.propertyType ?? '').trim()) missing.push('Property Type');
  if (!(property.transactionType ?? '').trim()) missing.push('Transaction Type');

  const isPlot = (property.propertyType ?? '').toLowerCase().includes('plot');
  if (!isPlot && !(property.unitNumber ?? '').trim() && !(property.floor ?? '').trim()) {
    missing.push('Unit No. or Floor');
  }

  if (
    (property.carpetAreaSqFt ?? 0) <= 0 &&
    (property.builtUpAreaSqFt ?? 0) <= 0 &&
    (property.saleableAreaSqFt ?? 0) <= 0
  ) {
    missing.push('Carpet Area');
  }

  const amount = primaryAmountForProperty(property);
  if (amount <= 0) {
    missing.push(isRentalTab(property.tab) ? 'Monthly Rent' : 'Asking Price');
  }

  if (
    property.availabilityStatus === AvailabilityStatus.NOT_CONFIRMED ||
    property.availabilityStatus === AvailabilityStatus.VERIFICATION_PENDING
  ) {
    missing.push('Confirmed Availability Status');
  }

  if (!(property.possession ?? '').trim()) missing.push('Possession');

  const hasContactName = Boolean(
    (property.ownerName ?? '').trim() ||
      (property.brokerName ?? '').trim() ||
      (property.source ?? '').trim()
  );
  if (!hasContactName) missing.push('Owner / Broker / Source');

  const hasPhone =
    hasValidPhoneDigits(property.ownerPhone) || hasValidPhoneDigits(property.brokerPhone);
  if (!hasPhone) missing.push('Valid 10-digit Contact Phone');

  return missing;
}

export function isClosedOrArchived(property: PropertyItem): boolean {
  if (property.archiveStatus === ArchiveStatus.ARCHIVED) return true;
  return (
    property.availabilityStatus === AvailabilityStatus.SOLD ||
    property.availabilityStatus === AvailabilityStatus.LEASED ||
    property.availabilityStatus === AvailabilityStatus.NOT_AVAILABLE ||
    property.availabilityStatus === AvailabilityStatus.WITHDRAWN
  );
}

export function isStrictlyLive(property: PropertyItem): boolean {
  if (isClosedOrArchived(property)) return false;
  if (property.verificationStatus !== VerificationStatus.VERIFIED) return false;
  return minimumRequiredMissingFields(property).length === 0;
}

export function verificationAgeDays(lastVerifiedDate: string): number | null {
  if (!lastVerifiedDate || !lastVerifiedDate.trim()) return null;
  const parsed = Date.parse(lastVerifiedDate);
  if (Number.isNaN(parsed)) return null;
  const diffMs = Date.now() - parsed;
  return Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
}

export function getVerificationAgeState(
  property: PropertyItem,
  validityDays = 60
): VerificationAgeState {
  if (property.verificationStatus !== VerificationStatus.VERIFIED) {
    return VerificationAgeState.PENDING;
  }
  const age = verificationAgeDays(property.lastVerifiedDate);
  if (age == null || age >= validityDays) {
    return VerificationAgeState.DUE;
  }
  return VerificationAgeState.CURRENT;
}

export function maskPhoneNumber(phone: string | undefined, revealFull: boolean): string {
  if (!phone || !phone.trim() || phone.trim() === '-') return 'Not on file';
  if (revealFull) return phone;
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 6) return '••••••';
  return `${digits.slice(0, 2)}••••${digits.slice(-4)}`;
}

export function generateNextPropertyCode(tab: InventoryTab, existing: PropertyItem[]): string {
  const prefix = TAB_METADATA[tab].prefix;
  let maxNum = 100;
  const regex = new RegExp(`^${prefix}\\s*-?\\s*(\\d+)`, 'i');
  for (const item of existing) {
    const m = item.propertyCode.match(regex);
    if (m) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return `${prefix}-${String(maxNum + 1).padStart(3, '0')}`;
}

export const BrokerageMath = {
  leaseBrokerage(monthlyRent: number, months: number): number {
    return Math.max(0, monthlyRent) * Math.max(0, months);
  },
  saleBrokerage(salePrice: number, percent: number): number {
    return (Math.max(0, salePrice) * Math.max(0, percent)) / 100;
  },
  gstOnBrokerage(brokerage: number, applyGst: boolean, rate = 0.18): number {
    return applyGst ? Math.max(0, brokerage) * rate : 0;
  },
  totalWithGst(brokerage: number, applyGst: boolean): number {
    return brokerage + this.gstOnBrokerage(brokerage, applyGst);
  },
  securityDeposit(monthlyRent: number, depositMonths: number): number {
    return Math.max(0, monthlyRent) * Math.max(0, depositMonths);
  },
};
