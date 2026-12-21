import {
  ArchiveStatus,
  AvailabilityStatus,
  InventoryTab,
  StandardTransactionType,
  VerificationStatus,
  type CommercialSaleInventoryType,
  type CommercialSaleSourceType,
  type PropertyConstructionStatus,
  type PropertyItem,
  type PropertyOccupancyStatus,
} from '../types/tlc.js';
import { isClosedOrArchived, resolveStandardTransactionType } from './calculations.js';

export const TEST_DUMMY_PROPERTY_CODES: ReadonlySet<string> = new Set([
  'TEST-CR-001',
  'TEST-CR-002',
]);

export const UNVERIFIED_PRELEASED_REVIEW_CODES: ReadonlySet<string> = new Set([
  'WA-ABP-I2636-01',
  'WA-ABP-I3298-01',
  'WA-CPP-163A-S',
]);

export const COMMERCIAL_SALE_TABS: ReadonlySet<InventoryTab> = new Set([
  InventoryTab.OFFICE_OUTRIGHT,
  InventoryTab.SHOP_OUTRIGHT,
  InventoryTab.PRE_LEASED,
]);

const CONFIRMED_PUBLIC_AVAILABILITY: ReadonlySet<AvailabilityStatus> = new Set([
  AvailabilityStatus.AVAILABLE,
  AvailabilityStatus.ON_HOLD,
  AvailabilityStatus.UNDER_NEGOTIATION,
  AvailabilityStatus.TOKEN_RECEIVED,
]);

export const UNDER_CONSTRUCTION_STATUSES: ReadonlySet<PropertyConstructionStatus> = new Set([
  'Pre-Launch',
  'New Launch',
  'Under Construction',
]);

export const READY_PROPERTY_STATUSES: ReadonlySet<PropertyConstructionStatus> = new Set([
  'Ready for Possession',
  'Completed / OC Received',
]);

function normalizeCodeUpper(code?: string | null): string {
  return String(code ?? '').trim().toUpperCase();
}

export function isTestOrDummyProperty(
  item: Pick<PropertyItem, 'propertyCode' | 'projectName' | 'remarks'> & { id?: string }
): boolean {
  const code = String(item.propertyCode || '').trim();
  const codeUpper = code.toUpperCase();
  const id = String(item.id || '').trim();
  const project = String(item.projectName || '').trim();
  const remarks = String(item.remarks || '').trim();
  if (TEST_DUMMY_PROPERTY_CODES.has(codeUpper)) return true;
  if (/^TEST[-_\s]/i.test(code)) return true;
  if (/^ms-test[-_\s]/i.test(id)) return true;
  if (/^\s*TEST\s+SAMPLE\b/i.test(project)) return true;
  if (/DUMMY\s+TEST\s+LISTING|SAFE\s+TO\s+DELETE/i.test(remarks)) return true;
  return false;
}

export function isExplicitUnverifiedPreLeasedCode(code?: string | null): boolean {
  return UNVERIFIED_PRELEASED_REVIEW_CODES.has(normalizeCodeUpper(code));
}

export function isFlaggedUnverifiedPreLeased(
  item: Pick<
    PropertyItem,
    'propertyCode' | 'transactionType' | 'tab' | 'verificationStatus' | 'requiresSuperAdminReview'
  >
): boolean {
  if (item.requiresSuperAdminReview === true) return true;
  if (isExplicitUnverifiedPreLeasedCode(item.propertyCode)) {
    // Flagged rows stay blocked until explicitly cleared by Super Admin review (`requiresSuperAdminReview === false` and verified).
    return !(item.requiresSuperAdminReview === false && item.verificationStatus === VerificationStatus.VERIFIED);
  }
  const stdTx = resolveStandardTransactionType(item.transactionType, item.tab);
  return stdTx === StandardTransactionType.PRE_LEASED_SALE && item.verificationStatus !== VerificationStatus.VERIFIED;
}

export function isPreLeasedInvestmentBlockedFromPublic(
  item: Pick<
    PropertyItem,
    'propertyCode' | 'transactionType' | 'tab' | 'verificationStatus' | 'requiresSuperAdminReview' | 'approvalStatus'
  >
): boolean {
  if (isFlaggedUnverifiedPreLeased(item)) return true;
  if (isExplicitUnverifiedPreLeasedCode(item.propertyCode) && item.approvalStatus !== 'Approved') {
    return true;
  }
  return false;
}

export function isCommercialLandOrPlot(
  item: Pick<PropertyItem, 'propertyType' | 'subType'>
): boolean {
  const pt = String(item.propertyType || '').trim();
  const st = String(item.subType || '').trim();
  if (/\b(?:land|plots?)\b/i.test(pt)) return true;
  if (/\b(?:commercial\s+land|commercial\s+plot|land\s*\/\s*plot|na\s+plot|industrial\s+plot|open\s+land)\b/i.test(st)) {
    return true;
  }
  return false;
}

function cleanNormalizedLabel(raw: string | undefined | null): string {
  return String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function isUncertainMarker(v: string): boolean {
  return (
    !v ||
    v === '-' ||
    v === '--' ||
    v === 'n/a' ||
    v === 'na' ||
    v === 'none' ||
    v === 'tbd' ||
    v === 'unknown' ||
    v === 'to confirm' ||
    v === 'to be confirmed' ||
    v === 'pending' ||
    v === 'not confirmed' ||
    v === 'availability to confirm'
  );
}

export function sanitizeOptionalCommercialField(raw: string | undefined | null): string | undefined {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return undefined;
  if (/^(?:-|–|—|n\/?a|na|none|nil|tbd|unknown|to confirm|to be confirmed)$/i.test(trimmed)) {
    return undefined;
  }
  return trimmed;
}

export function normalizeSaleInventoryType(raw: string | undefined | null): CommercialSaleInventoryType {
  const v = cleanNormalizedLabel(raw);
  if (isUncertainMarker(v)) return 'To Confirm';
  if (
    v.includes('developer stock') ||
    v.includes('builder stock') ||
    v === 'developer' ||
    v === 'builder' ||
    v.includes('direct developer') ||
    v.includes('primary')
  ) {
    return 'Developer Stock';
  }
  if (v.includes('resale') || v.includes('secondary')) {
    return 'Resale';
  }
  return 'To Confirm';
}

export function normalizeConstructionStatus(raw: string | undefined | null): PropertyConstructionStatus {
  const v = cleanNormalizedLabel(raw);
  if (isUncertainMarker(v)) return 'To Confirm';
  if (v.includes('pre-launch') || v.includes('pre launch') || v.includes('prelaunch')) {
    return 'Pre-Launch';
  }
  if (v.includes('new launch') || v === 'launch') {
    return 'New Launch';
  }
  if (v.includes('under construction') || v.includes('ongoing') || v === 'wip') {
    return 'Under Construction';
  }
  if (v.includes('ready for possession') || v.includes('ready possession') || v.includes('ready to move')) {
    return 'Ready for Possession';
  }
  if (v.includes('oc received') || v.includes('completed / oc') || v === 'completed') {
    return 'Completed / OC Received';
  }
  return 'To Confirm';
}

export function normalizeSaleSourceType(raw: string | undefined | null): CommercialSaleSourceType {
  const v = cleanNormalizedLabel(raw);
  if (isUncertainMarker(v)) return 'To Confirm';
  if (v.includes('direct owner') || v === 'owner' || v === 'landlord') {
    return 'Direct Owner';
  }
  if (v.includes('channel partner') || v.includes('broker') || v === 'cp') {
    return 'Channel Partner / Broker';
  }
  if (v.includes('developer') || v.includes('builder')) {
    return 'Developer / Builder';
  }
  if (v.includes('corporate') || v.includes('institutional') || v.includes('institution') || v.includes('bank')) {
    return 'Corporate / Institutional';
  }
  return 'To Confirm';
}

export function normalizeOccupancyStatus(raw: string | undefined | null): PropertyOccupancyStatus {
  const v = cleanNormalizedLabel(raw);
  if (isUncertainMarker(v)) return 'To Confirm';
  if (v.includes('tenant occupied') || v.includes('leased') || v.includes('tenanted')) {
    return 'Tenant Occupied';
  }
  if (v.includes('owner occupied') || v.includes('self occupied')) {
    return 'Owner Occupied';
  }
  if (v.includes('vacant') || v.includes('empty')) {
    return 'Vacant';
  }
  if (v.includes('not applicable') || v.includes('n/a') || v.includes('land') || v.includes('under construction')) {
    return 'Not Applicable';
  }
  return 'To Confirm';
}

export function normalizeBuilderStockFlag(raw: string | undefined | null): boolean | undefined {
  const v = cleanNormalizedLabel(raw);
  if (isUncertainMarker(v)) return undefined;
  if (v === 'yes' || v === 'true' || v === 'y' || v === '1') return true;
  if (v === 'no' || v === 'false' || v === 'n' || v === '0') return false;
  return undefined;
}

export function normalizeCommercialSaleTransactionType(
  rawTransaction: string | undefined | null,
  preLeasedFallback = false
): 'Sale' | 'Pre-Leased Sale' {
  const v = cleanNormalizedLabel(rawTransaction);
  if (
    v.includes('pre-leased') ||
    v.includes('pre leased') ||
    v.includes('preleased') ||
    (!v && preLeasedFallback)
  ) {
    return 'Pre-Leased Sale';
  }
  return 'Sale';
}

export type CommercialSaleDynamicFilter =
  | 'All'
  | 'Resale'
  | 'Developer Sales'
  | 'Under Construction'
  | 'Ready Properties'
  | 'Pre-Leased Investments'
  | 'Direct Owner'
  | 'Direct Developer';

export interface CommercialSaleFilterOptions {
  /** Primary sale filter bucket. */
  filter?: CommercialSaleDynamicFilter;
  /** Optional additional sale buckets combined via AND if provided. */
  filters?: readonly CommercialSaleDynamicFilter[];
  /** Optional explicit sale source type filter. */
  saleSourceType?: CommercialSaleSourceType;
  /** Default false: excludes Commercial Land / Plot rows from standard office/retail views. */
  includeLandOrPlot?: boolean;
  /** Default true: enforces verification, approval, availability, and unverified pre-leased blocks. */
  publicOnly?: boolean;
}

export function matchesCommercialSaleBucket(
  item: PropertyItem,
  bucket: CommercialSaleDynamicFilter
): boolean {
  switch (bucket) {
    case 'All':
      return true;
    case 'Resale':
      return item.saleInventoryType === 'Resale';
    case 'Developer Sales':
      return item.saleInventoryType === 'Developer Stock' || item.isBuilderStock === true;
    case 'Under Construction':
      return item.constructionStatus != null && UNDER_CONSTRUCTION_STATUSES.has(item.constructionStatus);
    case 'Ready Properties':
      return item.constructionStatus != null && READY_PROPERTY_STATUSES.has(item.constructionStatus);
    case 'Pre-Leased Investments':
      return (
        item.transactionType === StandardTransactionType.PRE_LEASED_SALE ||
        resolveStandardTransactionType(item.transactionType, item.tab) === StandardTransactionType.PRE_LEASED_SALE
      );
    case 'Direct Owner':
      return item.saleSourceType === 'Direct Owner';
    case 'Direct Developer':
      return item.saleSourceType === 'Developer / Builder';
    default:
      return false;
  }
}

function isCommercialSaleCandidate(item: PropertyItem): boolean {
  if (item.portfolio !== 'Commercial') return false;
  if (COMMERCIAL_SALE_TABS.has(item.tab)) return true;
  const stdTx = resolveStandardTransactionType(item.transactionType, item.tab);
  return stdTx === StandardTransactionType.SALE || stdTx === StandardTransactionType.PRE_LEASED_SALE;
}

function deduplicateByCanonicalIdentity(items: readonly PropertyItem[]): PropertyItem[] {
  const seenIds = new Set<string>();
  const seenCodes = new Set<string>();
  const unique: PropertyItem[] = [];
  for (const item of items) {
    const idKey = String(item.id || '').trim();
    const codeKey = normalizeCodeUpper(item.propertyCode);
    if (idKey && seenIds.has(idKey)) continue;
    if (codeKey && seenCodes.has(codeKey)) continue;
    if (idKey) seenIds.add(idKey);
    if (codeKey) seenCodes.add(codeKey);
    unique.push(item);
  }
  return unique;
}

/**
 * Single-dataset dynamic commercial sale filtering with zero duplicate rows.
 * Enforces test exclusion, Commercial Land / Plot default exclusion, and verification/public gating.
 */
export function filterCommercialSalesInventory(
  items: readonly PropertyItem[],
  options: CommercialSaleFilterOptions = {}
): PropertyItem[] {
  const includeLandOrPlot = options.includeLandOrPlot === true;
  const publicOnly = options.publicOnly !== false;
  const buckets: CommercialSaleDynamicFilter[] = [
    ...(options.filter ? [options.filter] : []),
    ...(options.filters ?? []),
  ];

  const deduped = deduplicateByCanonicalIdentity(items);

  return deduped.filter((item) => {
    if (!isCommercialSaleCandidate(item)) return false;
    if (isTestOrDummyProperty(item)) return false;
    if (isClosedOrArchived(item) || item.sourceMissingFromMasterSheet) return false;
    if (!includeLandOrPlot && isCommercialLandOrPlot(item)) return false;

    if (publicOnly) {
      if (item.archiveStatus !== ArchiveStatus.ACTIVE) return false;
      if (item.approvalStatus !== 'Approved') return false;
      if (item.verificationStatus !== VerificationStatus.VERIFIED) return false;
      if (!CONFIRMED_PUBLIC_AVAILABILITY.has(item.availabilityStatus)) return false;
      if (isPreLeasedInvestmentBlockedFromPublic(item)) return false;
    }

    if (options.saleSourceType && item.saleSourceType !== options.saleSourceType) {
      return false;
    }

    for (const bucket of buckets) {
      if (!matchesCommercialSaleBucket(item, bucket)) {
        return false;
      }
    }

    return true;
  });
}
