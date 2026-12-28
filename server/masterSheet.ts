import { cachedConfirmation, confirmedCodes, ranges as verificationRanges } from './confirmedInventory.js';
import { inventoryLocation } from './inventoryLocation.js';
import crypto from 'node:crypto';
import {
  ArchiveStatus,
  AvailabilityStatus,
  BrokerDirectorySheet,
  BrokerProfile,
  BrokerSegment,
  DirectoryProject,
  FurnishingType,
  InventoryTab,
  PropertyItem,
  VerificationStatus,
} from '../src/types/tlc.js';
import { AUTHORIZED_MASTER_SHEET_ID, ServerRuntimeConfig } from './config.js';
import { isTestOrDummyListing } from './projections.js';
import {
  isCommercialLandOrPlot,
  isExplicitUnverifiedPreLeasedCode,
  normalizeBuilderStockFlag,
  normalizeCommercialSaleTransactionType,
  normalizeConstructionStatus,
  normalizeOccupancyStatus,
  normalizeSaleInventoryType,
  normalizeSaleSourceType,
  sanitizeOptionalCommercialField,
} from '../src/utils/commercialSales.js';

const GOOGLE_OAUTH_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_SHEETS_API_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';

export interface IncompleteInventoryRecord {
  tempId: string;
  sheetTitle: string;
  rowIndex: number;
  sourceRef: string;
  propertyCode: string;
  projectName: string;
  location: string;
  portfolio: 'Commercial' | 'Residential';
  tab: InventoryTab;
  missingFields: string[];
  candidateProperty: PropertyItem;
}

export interface DuplicateLogRecord {
  sheetTitle: string;
  rowIndex: number;
  sourceRef: string;
  propertyCode: string;
  projectName: string;
  reason: 'Duplicate';
  details: string;
}

export interface ClosedInventoryRecord {
  resolvedId: string;
  propertyCode: string;
  projectName: string;
  availabilityStatus: AvailabilityStatus;
  sourceRef: string;
}

export interface BrokerTabBreakdown {
  sheetTitle: string;
  directorySheet: BrokerDirectorySheet;
  detectedHeaders: string[];
  totalRows: number;
  uniqueInTab: number;
  duplicateInTab: number;
  withPhoneCount: number;
}

export interface MasterSheetSyncPayload {
  sheetId: string;
  syncedAt: string;
  tabsScanned: string[];
  properties: PropertyItem[];
  closedRecords: ClosedInventoryRecord[];
  projects: DirectoryProject[];
  brokers: BrokerProfile[];
  incompleteRecords: IncompleteInventoryRecord[];
  duplicateRecords: DuplicateLogRecord[];
  brokerTabBreakdown: BrokerTabBreakdown[];
  stats: {
    totalScannedRows: number;
    totalProperties: number;
    eligibleCount: number;
    createdCount: number;
    updatedCount: number;
    duplicateCount: number;
    intraSheetDuplicateCount: number;
    alreadyInDbDuplicateCount: number;
    incompleteCount: number;
    verifiedProperties: number;
    reverificationProperties: number;
    excludedClosedProperties: number;
    projectsCount: number;
    commercialProjectsCount: number;
    residentialProjectsCount: number;
    brokersCount: number;
    brokersRawCount: number;
    brokersDeduplicatedCount: number;
  };
}

export interface MasterSheetDryRunTabBreakdown {
  sheetTitle: string;
  portfolio: 'Commercial' | 'Residential';
  defaultTab: InventoryTab;
  totalRows: number;
  eligible: number;
  duplicate: number;
  incomplete: number;
  verified: number;
  unverified: number;
  closed: number;
  detectedHeaders: string[];
  issueReasons?: Record<string, number>;
  statusBreakdown?: {
    verificationLabels: Record<string, number>;
    availabilityLabels: Record<string, number>;
  };
}

export interface MasterSheetDryRunSampleIssue {
  sheetTitle: string;
  propertyCode: string;
  projectName: string;
  reason: 'Duplicate' | 'Incomplete' | 'Closed';
  details: string;
}

export interface MasterSheetDryRunPreview {
  sheetIdSuffix: string;
  previewedAt: string;
  tabsScanned: string[];
  projectsSummary: {
    total: number;
    commercial: number;
    residential: number;
  };
  brokersCount: number;
  brokersRawCount: number;
  brokersDeduplicatedCount: number;
  brokerTabBreakdown: BrokerTabBreakdown[];
  summary: {
    totalScannedRows: number;
    eligibleCount: number;
    newEligibleCount: number;
    matchedExistingCount: number;
    duplicateCount: number;
    intraSheetDuplicateCount: number;
    alreadyInDbDuplicateCount: number;
    incompleteCount: number;
    verifiedEligibleCount: number;
    reverificationRequiredCount: number;
    closedExcludedCount: number;
  };
  tabBreakdown: MasterSheetDryRunTabBreakdown[];
  sampleIssues: MasterSheetDryRunSampleIssue[];
}

export interface MasterSheetProjectsPayload {
  sheetId: string;
  fetchedAt: string;
  tabsScanned: string[];
  projects: DirectoryProject[];
  stats: {
    totalActiveProjects: number;
    commercialProjects: number;
    residentialProjects: number;
    excludedInactiveProjects: number;
    publiclyEligibleProjects: number;
    projectTabsBreakdown: {
      commercialTabRows: number;
      commercialTabActiveBeforeDedup: number;
      commercialTabExcludedInactive: number;
      commercialTabUnique: number;
      residentialTabRows: number;
      residentialTabActiveBeforeDedup: number;
      residentialTabExcludedInactive: number;
      residentialTabUnique: number;
      duplicateInProjectTabs: number;
      uniqueFromProjectTabs: number;
      derivedFromInventoryAdded: number;
    };
  };
}

export interface MasterSheetService {
  confirmedInventoryCodes?(): Promise<ReadonlySet<string>>;
  isConfigured(): boolean;
  isAuthorizedSheet(): boolean;
  fetchActiveProjects(forceRefresh?: boolean): Promise<MasterSheetProjectsPayload>;
  previewInventorySync(
    existingProperties?: PropertyItem[],
    existingBrokers?: BrokerProfile[]
  ): Promise<MasterSheetDryRunPreview>;
  syncAll(
    existingProperties?: PropertyItem[],
    existingBrokers?: BrokerProfile[]
  ): Promise<MasterSheetSyncPayload>;
  writeVerificationUpdate(payload: {
    propertyCode: string;
    verificationStatus: VerificationStatus;
    availabilityStatus: AvailabilityStatus;
    verifiedBy: string;
    verifiedDate: string;
  }): Promise<{ ok: boolean; written: boolean; message: string }>;
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function createServiceAccountJwt(
  serviceAccountEmail: string,
  privateKeyPem: string,
  scope: string
): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claimSet = base64UrlEncode(
    JSON.stringify({
      iss: serviceAccountEmail,
      scope,
      aud: GOOGLE_OAUTH_TOKEN_URL,
      iat: nowSec,
      exp: nowSec + 3600,
    })
  );
  const signingInput = `${header}.${claimSet}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(signingInput);
  signer.end();
  const signature = signer.sign(privateKeyPem);
  return `${signingInput}.${base64UrlEncode(signature)}`;
}

async function fetchGoogleAccessToken(
  email: string,
  privateKey: string,
  readWrite: boolean
): Promise<string> {
  const scope = readWrite
    ? 'https://www.googleapis.com/auth/spreadsheets'
    : 'https://www.googleapis.com/auth/spreadsheets.readonly';
  const assertion = createServiceAccountJwt(email, privateKey, scope);

  const response = await fetch(GOOGLE_OAUTH_TOKEN_URL, {
    method: 'POST',
    signal: AbortSignal.timeout(6000),
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });

  if (!response.ok) {
    const payload = await response.json().catch(() => null) as { error?: string; error_description?: string } | null;
    const allowed = ['invalid_grant', 'invalid_client', 'unauthorized_client', 'invalid_scope', 'invalid_request', 'access_denied'];
    const code = allowed.includes(payload?.error ?? '') ? payload!.error : 'unknown';
    const description = typeof payload?.error_description === 'string' ? payload.error_description : '';
    const reason = /invalid jwt signature/i.test(description) ? 'signature_rejected'
      : /account not found|account.*deleted|invalid email/i.test(description) ? 'account_unavailable'
      : /short-lived|reasonable timeframe|iat|clock skew/i.test(description) ? 'token_time_rejected'
      : 'unspecified';
    console.warn('[google-oauth]', { status: response.status, code, reason });
    throw new Error(`Google OAuth token exchange failed (${response.status})`);
  }

  const json = (await response.json()) as { access_token?: string };
  if (!json.access_token) {
    throw new Error('Google OAuth token exchange returned no access_token.');
  }
  return json.access_token;
}

function parseNumeric(raw: string | undefined): number {
  if (!raw) return 0;
  const cleaned = raw.replace(/,/g, '').replace(/[^0-9.]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

function normalizePhone(raw: string | undefined): string {
  if (!raw) return '';
  const parts = String(raw)
    .split(/[,;/|\n]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  for (const part of parts) {
    const digits = part.replace(/\D/g, '').slice(-10);
    if (digits.length === 10 && /^[6-9]\d{9}$/.test(digits)) {
      return digits;
    }
  }
  const fallback = String(raw).replace(/\D/g, '').slice(-10);
  return fallback.length === 10 && /^[6-9]\d{9}$/.test(fallback) ? fallback : '';
}

function inferFurnishing(raw: string | undefined): FurnishingType {
  const v = (raw || '').toLowerCase();
  if (v.includes('plug')) return FurnishingType.PLUG_AND_PLAY;
  if (v.includes('warm')) return FurnishingType.WARM_SHELL;
  if (v.includes('semi')) return FurnishingType.SEMI_FURNISHED;
  if (v.includes('unfurn')) return FurnishingType.UNFURNISHED;
  if (v.includes('bare')) return FurnishingType.BARE_SHELL;
  if (v.includes('furn')) return FurnishingType.FURNISHED;
  return FurnishingType.BARE_SHELL;
}

function inferBuildingGrade(
  raw: string | undefined
): PropertyItem['buildingGrade'] | undefined {
  const v = (raw || '').trim().toLowerCase();
  if (!v) return undefined;
  if (v.includes('a+') || v.includes('grade a plus')) return 'Grade A+';
  if (v.includes('grade a') || v === 'a') return 'Grade A';
  if (v.includes('grade b') || v === 'b') return 'Grade B';
  if (v.includes('boutique')) return 'Boutique';
  return undefined;
}

function inferAvailability(raw: string | undefined, strictCommercial = false): AvailabilityStatus {
  const v = (raw || '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (strictCommercial) {
    // Canonical inventory status is a controlled field, not a free-text remark.
    // Unknown, mixed and negated labels cannot establish availability or closure.
    switch (v) {
      case 'available': case 'active': case 'live': return AvailabilityStatus.AVAILABLE;
      case 'sold': return AvailabilityStatus.SOLD;
      case 'leased': case 'rented': return AvailabilityStatus.LEASED;
      case 'withdrawn': case 'inactive': case 'closed': return AvailabilityStatus.WITHDRAWN;
      case 'not available': case 'unavailable': return AvailabilityStatus.NOT_AVAILABLE;
      case 'on hold': case 'hold': return AvailabilityStatus.ON_HOLD;
      case 'token received': return AvailabilityStatus.TOKEN_RECEIVED;
      case 'under negotiation': case 'negotiation': return AvailabilityStatus.UNDER_NEGOTIATION;
      case 'verification pending': case 'pending verification': return AvailabilityStatus.VERIFICATION_PENDING;
      default: return AvailabilityStatus.NOT_CONFIRMED;
    }
  }
  if (v.includes('sold')) return AvailabilityStatus.SOLD;
  if (v.includes('leased') || v.includes('rented')) return AvailabilityStatus.LEASED;
  if (v.includes('withdraw') || v.includes('inactive') || v.includes('closed')) {
    return AvailabilityStatus.WITHDRAWN;
  }
  if (v.includes('not avail') || v.includes('unavailable')) return AvailabilityStatus.NOT_AVAILABLE;
  if (v.includes('hold')) return AvailabilityStatus.ON_HOLD;
  if (v.includes('token')) return AvailabilityStatus.TOKEN_RECEIVED;
  if (v.includes('negotiat')) return AvailabilityStatus.UNDER_NEGOTIATION;
  if (v.includes('avail') || v.includes('active') || v.includes('live')) {
    return AvailabilityStatus.AVAILABLE;
  }
  return AvailabilityStatus.NOT_CONFIRMED;
}

function inferVerification(raw: string | undefined, lastVerifiedDate: string): VerificationStatus {
  const v = (raw || '').trim().toLowerCase();
  if (
    !v ||
    /(un[\s-]?verif|not[\s\w-]*verif|unconfirmed|to\s*confirm|pending|re[\s-]?verif|reverif|reconfirm|need|await|due|require|hold|to\s+be|expir|stale|reject|review)/i.test(
      v
    )
  ) {
    return VerificationStatus.PENDING;
  }
  const explicitlyVerified = /^(verified|yes|confirmed|approved|ok)(\b|$)/i.test(v);
  if (!explicitlyVerified) {
    return VerificationStatus.PENDING;
  }
  if (lastVerifiedDate) {
    const parsed = Date.parse(lastVerifiedDate);
    if (Number.isFinite(parsed)) {
      const days = (Date.now() - parsed) / (1000 * 60 * 60 * 24);
      if (days > 60) {
        return VerificationStatus.PENDING;
      }
    }
  }
  return VerificationStatus.VERIFIED;
}

function isRentalTransactionTab(tab: InventoryTab): boolean {
  return (
    tab === InventoryTab.OFFICE_LEASE ||
    tab === InventoryTab.SHOP_LEASE ||
    tab === InventoryTab.RESIDENTIAL_RENT
  );
}

function getTabPrefix(sheetTitle: string, tab: InventoryTab): string {
  const t = sheetTitle.toLowerCase();
  if (t.includes('owner extraction')) return 'COE';
  switch (tab) {
    case InventoryTab.OFFICE_LEASE:
      return 'CL';
    case InventoryTab.OFFICE_OUTRIGHT:
      return 'CS';
    case InventoryTab.SHOP_LEASE:
      return 'SL';
    case InventoryTab.SHOP_OUTRIGHT:
      return 'SS';
    case InventoryTab.PRE_LEASED:
      return 'PL';
    case InventoryTab.RESIDENTIAL_RENT:
      return 'RR';
    case InventoryTab.RESIDENTIAL_RESALE:
      return 'RS';
    case InventoryTab.UNDER_CONSTRUCTION:
      return 'UC';
    default:
      return 'MS';
  }
}

function inferTabFromSheetTitle(title: string): {
  tab: InventoryTab;
  portfolio: 'Commercial' | 'Residential';
  transactionType: string;
  propertyType: string;
} | null {
  const t = title.toLowerCase();
  if (
    t.includes('broker') ||
    t.includes('crm') ||
    t.includes('lead') ||
    t.includes('calling') ||
    t.includes('client') ||
    t.includes('enquir') ||
    t.includes('project') ||
    t.includes('audit') ||
    t.includes('log') ||
    t.includes('extraction') ||
    t.includes('closed deal')
  ) {
    return null;
  }
  if (t.includes('under const') || t.includes('under-const') || t.includes('construction')) {
    return {
      tab: InventoryTab.UNDER_CONSTRUCTION,
      portfolio: 'Residential',
      transactionType: 'Sale',
      propertyType: 'Apartment (Under Construction)',
    };
  }
  if (t.includes('pre-leased') || t.includes('preleased') || t.includes('pre leased')) {
    return {
      tab: InventoryTab.PRE_LEASED,
      portfolio: 'Commercial',
      transactionType: 'Pre-Leased',
      propertyType: 'Commercial Investment',
    };
  }
  if (t.includes('shop') && (t.includes('sale') || t.includes('resale') || t.includes('outright'))) {
    return {
      tab: InventoryTab.SHOP_OUTRIGHT,
      portfolio: 'Commercial',
      transactionType: 'Sale',
      propertyType: 'Showroom / Retail Shop',
    };
  }
  if (t.includes('shop') || t.includes('retail') || t.includes('showroom')) {
    return {
      tab: InventoryTab.SHOP_LEASE,
      portfolio: 'Commercial',
      transactionType: 'Lease',
      propertyType: 'Showroom / Retail Shop',
    };
  }
  if (
    t.includes('resi') &&
    (t.includes('sale') || t.includes('resale') || t.includes('outright') || t.includes('buy'))
  ) {
    return {
      tab: InventoryTab.RESIDENTIAL_RESALE,
      portfolio: 'Residential',
      transactionType: 'Sale',
      propertyType: 'Apartment',
    };
  }
  if (t.includes('resi') || t.includes('flat') || t.includes('apartment')) {
    return {
      tab: InventoryTab.RESIDENTIAL_RENT,
      portfolio: 'Residential',
      transactionType: 'Rent',
      propertyType: 'Apartment',
    };
  }
  if (t.includes('office') && (t.includes('sale') || t.includes('resale') || t.includes('outright'))) {
    return {
      tab: InventoryTab.OFFICE_OUTRIGHT,
      portfolio: 'Commercial',
      transactionType: 'Sale',
      propertyType: 'Office',
    };
  }
  if (t.includes('commercial') && (t.includes('sale') || t.includes('resale') || t.includes('outright'))) {
    return {
      tab: InventoryTab.OFFICE_OUTRIGHT,
      portfolio: 'Commercial',
      transactionType: 'Sale',
      propertyType: 'Commercial Office / Retail',
    };
  }
  if (
    t.includes('office') ||
    t.includes('lease') ||
    t.includes('commercial') ||
    t.includes('inventory')
  ) {
    return {
      tab: InventoryTab.OFFICE_LEASE,
      portfolio: 'Commercial',
      transactionType: 'Lease',
      propertyType: 'Office',
    };
  }
  return null;
}

function resolveRowClassification(
  meta: NonNullable<ReturnType<typeof inferTabFromSheetTitle>>,
  rawTransaction: string,
  rawPropertyType: string,
  rent: number,
  salePrice: number
): {
  tab: InventoryTab;
  portfolio: 'Commercial' | 'Residential';
  transactionType: string;
  propertyType: string;
} {
  const txLower = rawTransaction.toLowerCase();
  const ptLower = rawPropertyType.toLowerCase();

  if (meta.tab === InventoryTab.UNDER_CONSTRUCTION) {
    return {
      tab: InventoryTab.UNDER_CONSTRUCTION,
      portfolio: 'Residential',
      transactionType: 'Sale',
      propertyType: rawPropertyType || meta.propertyType,
    };
  }

  if (txLower.includes('pre-leased') || txLower.includes('preleased') || txLower.includes('pre leased')) {
    return {
      tab: InventoryTab.PRE_LEASED,
      portfolio: 'Commercial',
      transactionType: 'Pre-Leased Sale',
      propertyType: rawPropertyType || 'Commercial Investment',
    };
  }

  if (meta.portfolio === 'Residential') {
    const isResiSale =
      meta.tab === InventoryTab.RESIDENTIAL_RESALE ||
      txLower.includes('sale') ||
      txLower.includes('resale') ||
      txLower.includes('outright') ||
      txLower.includes('buy') ||
      (!txLower && salePrice > 0 && rent === 0);
    return {
      tab: isResiSale ? InventoryTab.RESIDENTIAL_RESALE : InventoryTab.RESIDENTIAL_RENT,
      portfolio: 'Residential',
      transactionType: isResiSale ? 'Sale' : 'Rent',
      propertyType: rawPropertyType || meta.propertyType,
    };
  }

  const isShop =
    ptLower.includes('shop') ||
    ptLower.includes('showroom') ||
    ptLower.includes('retail') ||
    meta.tab === InventoryTab.SHOP_LEASE ||
    meta.tab === InventoryTab.SHOP_OUTRIGHT;

  const isSale =
    txLower.includes('sale') ||
    txLower.includes('resale') ||
    txLower.includes('outright') ||
    txLower.includes('buy') ||
    (!txLower &&
      (meta.tab === InventoryTab.OFFICE_OUTRIGHT ||
        meta.tab === InventoryTab.SHOP_OUTRIGHT ||
        (salePrice > 0 && rent === 0)));

  if (isShop) {
    return {
      tab: isSale ? InventoryTab.SHOP_OUTRIGHT : InventoryTab.SHOP_LEASE,
      portfolio: 'Commercial',
      transactionType: isSale ? 'Sale' : 'Lease',
      propertyType: rawPropertyType || 'Showroom / Retail Shop',
    };
  }

  return {
    tab: isSale ? InventoryTab.OFFICE_OUTRIGHT : InventoryTab.OFFICE_LEASE,
    portfolio: 'Commercial',
    transactionType: isSale ? 'Sale' : 'Lease',
    propertyType: rawPropertyType || meta.propertyType,
  };
}

function buildHeaderIndex(headerRow: string[]): Map<string, number> {
  const map = new Map<string, number>();
  headerRow.forEach((cell, idx) => {
    const key = cell.trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (key && !map.has(key)) {
      map.set(key, idx);
    }
  });
  return map;
}

function pickCell(row: string[], headerMap: Map<string, number>, aliases: string[]): string {
  for (const alias of aliases) {
    const exact = headerMap.get(alias);
    if (exact !== undefined && row[exact] !== undefined) {
      const val = String(row[exact]).trim();
      if (val) return val;
    }
  }
  for (const alias of aliases) {
    const wordRe = new RegExp(`(^|\\s)${alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\s|$)`);
    for (const [key, idx] of headerMap.entries()) {
      if (row[idx] === undefined) continue;
      const matched = alias.length <= 3 ? wordRe.test(key) : key.includes(alias);
      if (matched) {
        const val = String(row[idx]).trim();
        if (val) return val;
      }
    }
  }
  return '';
}

function normalizeKey(value: string | undefined | null): string {
  return (value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function buildInventorySignature(item: {
  propertyCode?: string;
  projectName?: string;
  unitNumber?: string;
  location?: string;
  tab?: InventoryTab;
}): { codeKey: string; unitCompositeKey: string | null } {
  const codeKey = normalizeKey(item.propertyCode);
  const unitKey = normalizeKey(item.unitNumber);
  const projKey = normalizeKey(item.projectName);
  const locKey = normalizeKey(item.location);
  return {
    codeKey,
    unitCompositeKey: unitKey && projKey ? `${projKey}|${unitKey}|${locKey}|${item.tab ?? ''}` : null,
  };
}

interface InventoryDedupeState {
  seenCodes: Set<string>;
  seenUnits: Set<string>;
  dbByCode: Map<string, string>;
  dbByUnit: Map<string, string>;
}

interface ParsedInventoryAnalysis {
  items: PropertyItem[];
  tabBreakdown: MasterSheetDryRunTabBreakdown;
  issues: MasterSheetDryRunSampleIssue[];
  incompleteRecords: IncompleteInventoryRecord[];
  duplicateRecords: DuplicateLogRecord[];
  closedRecords: ClosedInventoryRecord[];
  matchedExistingCount: number;
  newEligibleCount: number;
}

export function parseInventoryTabRows(
  sheetTitle: string,
  rows: string[][],
  meta: NonNullable<ReturnType<typeof inferTabFromSheetTitle>>,
  dedupeState?: InventoryDedupeState
): ParsedInventoryAnalysis {
  const detectedHeaders = (rows[0] ?? []).map((h) => String(h || '').trim()).filter(Boolean);
  const issueReasons: Record<string, number> = {};
  const verificationLabels: Record<string, number> = {};
  const availabilityLabels: Record<string, number> = {};
  const recordReason = (label: string) => {
    issueReasons[label] = (issueReasons[label] || 0) + 1;
  };
  const tabBreakdown: MasterSheetDryRunTabBreakdown = {
    sheetTitle,
    portfolio: meta.portfolio,
    defaultTab: meta.tab,
    totalRows: 0,
    eligible: 0,
    duplicate: 0,
    incomplete: 0,
    verified: 0,
    unverified: 0,
    closed: 0,
    detectedHeaders,
    issueReasons,
    statusBreakdown: {
      verificationLabels,
      availabilityLabels,
    },
  };

  if (rows.length < 2) {
    return {
      items: [],
      tabBreakdown,
      issues: [],
      incompleteRecords: [],
      duplicateRecords: [],
      closedRecords: [] as ClosedInventoryRecord[],
      matchedExistingCount: 0,
      newEligibleCount: 0,
    };
  }

  const headerMap = buildHeaderIndex(rows[0]);
  const canonicalLease = sheetTitle === 'Commercial Lease Inventory';
  const canonicalResale = sheetTitle === 'Commercial Resale Inventory';
  const canonicalCommercial = canonicalLease || canonicalResale;
  const exactCell = (row: string[], header: string): string => {
    const index = headerMap.get(header);
    return index === undefined ? '' : String(row[index] ?? '').trim();
  };
  const canonicalPositiveNumber = (row: string[], header: string): number => {
    const value = exactCell(row, header).replace(/^₹\s*/, '').replace(/,/g, '').trim();
    if (!/^\d+(?:\.\d+)?$/.test(value)) return 0;
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  };
  const items: PropertyItem[] = [];
  const issues: MasterSheetDryRunSampleIssue[] = [];
  const incompleteRecords: IncompleteInventoryRecord[] = [];
  const duplicateRecords: DuplicateLogRecord[] = [];
  const closedRecords: ClosedInventoryRecord[] = [];
  let matchedExistingCount = 0;
  let newEligibleCount = 0;
  const tabPrefix = getTabPrefix(sheetTitle, meta.tab);
  const today = new Date().toISOString().slice(0, 10);

  for (let i = 1; i < rows.length; i += 1) {
    const row = rows[i];
    if (!row || row.every((c) => !String(c || '').trim())) continue;
    tabBreakdown.totalRows += 1;

    const projectName = pickCell(row, headerMap, [
      'project building name',
      'society project name',
      'project name',
      'building name',
      'society name',
      'project',
      'building',
      'society',
    ]);
    const location = pickCell(row, headerMap, [
      'location',
      'micro market',
      'locality',
      'sub location',
      'area name',
      'pune zone region',
    ]);
    const rawCode = pickCell(row, headerMap, [
      'unit id',
      'property code',
      'property id',
      'listing id',
      'tlc code',
      'code',
      'ref no',
      'sr no',
      's no',
    ]);
    const code = rawCode
      ? /^\d+$/.test(rawCode)
        ? `${tabPrefix}-${rawCode}`
        : rawCode
      : `${tabPrefix}-R${i + 1}`;

    const carpetAreaSqFt = parseNumeric(
      pickCell(row, headerMap, [
        'total carpet area sq ft',
        'total carpet area',
        'carpet area sq ft',
        'carpet area',
        'carpet sq ft',
        'carpet sqft',
        'ground floor carpet sq ft',
        'carpet',
      ])
    );
    const builtUpAreaSqFt = canonicalCommercial
      ? canonicalPositiveNumber(row, 'total built up area sq ft') || null
      : parseNumeric(
        pickCell(row, headerMap, [
          'total built up area sq ft',
          'total built up area',
          'built up area',
          'built up',
          'builtup',
          'bua',
          'super built up',
        ])
      ) || null;
    const saleableAreaSqFt =
      parseNumeric(pickCell(row, headerMap, ['saleable area', 'saleable', 'chargeable area'])) ||
      null;

    const rawAvailability = canonicalCommercial ? exactCell(row, 'inventory status') : pickCell(row, headerMap, [
      'inventory status',
      'availability status',
      'available status',
      'live status',
      'availability',
    ]);
    const availLabelKey = rawAvailability ? rawAvailability.trim().slice(0, 40) : '(blank)';
    availabilityLabels[availLabelKey] = (availabilityLabels[availLabelKey] || 0) + 1;
    const availabilityStatus = inferAvailability(rawAvailability, canonicalCommercial);

    const earlyRemarks = pickCell(row, headerMap, ['remarks', 'notes', 'description']);
    if (
      isTestOrDummyListing({
        propertyCode: code,
        projectName,
        remarks: earlyRemarks,
      })
    ) {
      tabBreakdown.closed += 1;
      recordReason('Excluded: Test / Dummy Listing');
      const testSlug = code.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
      const matchedTestId =
        (dedupeState?.dbByCode.get(normalizeKey(code))) || `ms-${testSlug}`;
      closedRecords.push({
        resolvedId: matchedTestId,
        propertyCode: code,
        projectName: projectName || 'Test Listing',
        availabilityStatus: AvailabilityStatus.WITHDRAWN,
        sourceRef: `${sheetTitle}!R${i + 1}`,
      });
      if (issues.length < 10) {
        issues.push({
          sheetTitle,
          propertyCode: code,
          projectName: projectName || 'Test Listing',
          reason: 'Closed',
          details: 'Excluded test/dummy listing from live inventory',
        });
      }
      continue;
    }

    if (
      availabilityStatus === AvailabilityStatus.SOLD ||
      availabilityStatus === AvailabilityStatus.LEASED ||
      availabilityStatus === AvailabilityStatus.NOT_AVAILABLE ||
      availabilityStatus === AvailabilityStatus.WITHDRAWN
    ) {
      tabBreakdown.closed += 1;
      recordReason(`Closed: ${availabilityStatus}`);
      const closedSlug = code.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
      const matchedClosedId =
        (dedupeState?.dbByCode.get(normalizeKey(code))) || `ms-${closedSlug}`;
      closedRecords.push({
        resolvedId: matchedClosedId,
        propertyCode: code,
        projectName: projectName || 'Unspecified Project',
        availabilityStatus,
        sourceRef: `${sheetTitle}!R${i + 1}`,
      });
      if (issues.length < 10) {
        issues.push({
          sheetTitle,
          propertyCode: code,
          projectName: projectName || 'Unspecified Project',
          reason: 'Closed',
          details: `Status is ${availabilityStatus}`,
        });
      }
      continue;
    }

    const preLeasedRaw = pickCell(row, headerMap, ['pre leased status', 'pre leased']);
    const isPreLeasedRow = /^(yes|true|y|pre-leased|pre leased|active)$/i.test(preLeasedRaw.trim());
    const explicitTransaction = pickCell(row, headerMap, ['transaction type', 'transaction', 'deal type', 'deal']);
    const rawTransaction =
      explicitTransaction ||
      (isPreLeasedRow ? 'Pre-Leased Sale' : '');
    const rawPropertyType = pickCell(row, headerMap, [
      'asset type',
      'property type',
      'asset class',
      'unit type',
      'configuration',
    ]);
    const rent = canonicalCommercial
      ? canonicalLease
        ? canonicalPositiveNumber(row, 'asking rent month')
        : canonicalPositiveNumber(row, 'current monthly rent') || canonicalPositiveNumber(row, 'monthly rent')
      : parseNumeric(
      pickCell(row, headerMap, [
        'asking rent month',
        'monthly rent',
        'asking rent',
        'current monthly rent',
        'lease rent',
        'rent pm',
        'rent',
      ])
    );
    const salePrice = canonicalCommercial
      ? canonicalResale ? canonicalPositiveNumber(row, 'base agreement value') : 0
      : parseNumeric(
      pickCell(row, headerMap, [
        'base agreement value',
        'agreement value',
        'asking price',
        'sale price',
        'expected price',
        'total price',
        'total all in landing cost',
        'price',
        'budget',
      ])
    );

    const rowMeta = resolveRowClassification(meta, rawTransaction, rawPropertyType, rent, salePrice);
    if (canonicalResale) {
      rowMeta.transactionType = normalizeCommercialSaleTransactionType(
        explicitTransaction,
        isPreLeasedRow || rowMeta.tab === InventoryTab.PRE_LEASED
      );
      if (rowMeta.transactionType === 'Pre-Leased Sale') {
        rowMeta.tab = InventoryTab.PRE_LEASED;
      }
    }
    const isRental = isRentalTransactionTab(rowMeta.tab);
    const priceOrRent = canonicalCommercial
      ? (isRental ? rent : salePrice)
      : (isRental ? rent || salePrice : salePrice || rent);

    const unitNumber = pickCell(row, headerMap, [
      'tower wing unit no',
      'tower wing flat no',
      'unit number',
      'unit no',
      'flat no',
      'office no',
      'shop no',
    ]);

    const sig = buildInventorySignature({
      propertyCode: code,
      projectName,
      unitNumber,
      location,
      tab: rowMeta.tab,
    });

    // Intra-sheet duplicate detection (never silently drops already-imported DB properties during idempotent resync)
    if (dedupeState) {
      const isCodeDup = Boolean(sig.codeKey && dedupeState.seenCodes.has(sig.codeKey));
      const isUnitDup = Boolean(sig.unitCompositeKey && dedupeState.seenUnits.has(sig.unitCompositeKey));
      if (isCodeDup || isUnitDup) {
        tabBreakdown.duplicate += 1;
        const dupDetails = isCodeDup
          ? `Duplicate property code (${code}) within Master Sheet`
          : `Duplicate unit (${projectName} · ${unitNumber}) within Master Sheet`;
        recordReason('Duplicate: Sheet');
        duplicateRecords.push({
          sheetTitle,
          rowIndex: i + 1,
          sourceRef: `${sheetTitle}!R${i + 1}`,
          propertyCode: code,
          projectName: projectName || 'Unspecified Project',
          reason: 'Duplicate',
          details: dupDetails,
        });
        if (issues.length < 10) {
          issues.push({
            sheetTitle,
            propertyCode: code,
            projectName: projectName || 'Unspecified Project',
            reason: 'Duplicate',
            details: dupDetails,
          });
        }
        continue;
      }
      if (sig.codeKey) dedupeState.seenCodes.add(sig.codeKey);
      if (sig.unitCompositeKey) dedupeState.seenUnits.add(sig.unitCompositeKey);
    }

    const ownerName = pickCell(row, headerMap, [
      'owner developer name',
      'owner name',
      'seller name type',
      'contact person',
      'landlord',
      'owner',
    ]);
    const ownerPhone = normalizePhone(
      pickCell(row, headerMap, [
        'owner developer phone',
        'contact phone',
        'owner phone',
        'owner contact',
        'owner name contact',
        'owner mobile',
        'mobile',
      ])
    );
    const brokerName = pickCell(row, headerMap, ['broker name', 'channel partner', 'cp name']);
    const brokerPhone = normalizePhone(
      pickCell(row, headerMap, ['broker phone', 'cp phone', 'cp mobile'])
    );
    const { towerName, floor } = inventoryLocation(row, headerMap);
    const depositText = pickCell(row, headerMap, [
      'total security deposit',
      'security deposit',
      'deposit',
    ]);
    const depositNum = parseNumeric(depositText);
    const source = pickCell(row, headerMap, ['seller type', 'source', 'mandate']) || `Master Sheet · ${sheetTitle}`;
    const remarks = pickCell(row, headerMap, ['remarks', 'notes', 'description']);
    const parking =
      pickCell(row, headerMap, [
        'reserved car parking',
        'car parking allocated',
        'parking bays included',
        'car parking',
        'parking',
        'car park',
      ]) || 'As per availability';
    const bhk = pickCell(row, headerMap, ['configuration', 'bhk', 'config']) || undefined;
    const facing = pickCell(row, headerMap, ['vastu facing', 'facing', 'direction']) || undefined;
    const maintenanceText =
      pickCell(row, headerMap, [
        'maintenance month',
        'monthly maintenance',
        'maintenance included',
        'maintenance',
        'cam',
      ]) || undefined;
    const escalationText =
      pickCell(row, headerMap, ['escalation', 'escalation rate year', 'escalation rate']) ||
      undefined;
    const tenantName =
      pickCell(row, headerMap, ['tenant name internal', 'tenant name', 'tenant', 'lessee', 'company']) || undefined;
    const developerName = pickCell(row, headerMap, ['developer name', 'developer', 'builder']) || undefined;
    const projectId =
      sanitizeOptionalCommercialField(
        pickCell(row, headerMap, ['project id', 'canonical project id', 'building id'])
      ) || undefined;
    const googleMapsUrl = pickCell(row, headerMap, ['google map', 'map link', 'maps']) || undefined;
    const buildingGrade = inferBuildingGrade(pickCell(row, headerMap, ['grade', 'building grade']));

    const workstations = parseNumeric(pickCell(row, headerMap, ['workstation', 'seats'])) || undefined;
    const cabins = parseNumeric(pickCell(row, headerMap, ['cabin'])) || undefined;
    const conferenceRooms = parseNumeric(pickCell(row, headerMap, ['conference', 'meeting room'])) || undefined;
    const leaseTenureMonths =
      parseNumeric(pickCell(row, headerMap, ['lease tenure months', 'lease tenure', 'tenure', 'lease term'])) ||
      undefined;
    const lockInMonths =
      parseNumeric(pickCell(row, headerMap, ['lock in period', 'lock in period months', 'lock in', 'lockin'])) ||
      undefined;
    const rentFreeDays = parseNumeric(pickCell(row, headerMap, ['rent free'])) || undefined;
    const bathrooms =
      parseNumeric(pickCell(row, headerMap, ['attached washroom', 'bathroom', 'washroom', 'toilet'])) ||
      undefined;
    const balconies = parseNumeric(pickCell(row, headerMap, ['balcon'])) || undefined;

    const landAreaGuntha =
      parseNumeric(pickCell(row, headerMap, ['land area guntha', 'guntha'])) || undefined;
    const landAreaAcres =
      parseNumeric(pickCell(row, headerMap, ['land area acres', 'acres', 'acre'])) || undefined;
    const fsiPotential =
      sanitizeOptionalCommercialField(pickCell(row, headerMap, ['fsi potential', 'fsi'])) || undefined;
    const zoningType =
      sanitizeOptionalCommercialField(pickCell(row, headerMap, ['zoning type', 'zoning', 'zone type'])) || undefined;

    const hasHeaderAlias = (aliases: string[]): boolean =>
      aliases.some((alias) => {
        if (headerMap.has(alias)) return true;
        const wordRe = new RegExp(`(^|\\s)${alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\s|$)`);
        for (const key of headerMap.keys()) {
          if (alias.length <= 3 ? wordRe.test(key) : key.includes(alias)) return true;
        }
        return false;
      });

    const isCommercialSaleContext =
      canonicalResale ||
      (rowMeta.portfolio === 'Commercial' &&
        (rowMeta.tab === InventoryTab.OFFICE_OUTRIGHT ||
          rowMeta.tab === InventoryTab.SHOP_OUTRIGHT ||
          rowMeta.tab === InventoryTab.PRE_LEASED));

    const rawSaleInventoryType = pickCell(row, headerMap, ['sale inventory type', 'inventory type']);
    const saleInventoryType =
      rawSaleInventoryType || (isCommercialSaleContext && hasHeaderAlias(['sale inventory type', 'inventory type']))
        ? normalizeSaleInventoryType(rawSaleInventoryType)
        : undefined;

    const rawConstructionStatus = pickCell(row, headerMap, [
      'construction status',
      'oc construction status',
      'construction stage',
    ]);
    const constructionStatus =
      rawConstructionStatus ||
      (isCommercialSaleContext &&
        hasHeaderAlias(['construction status', 'oc construction status', 'construction stage']))
        ? normalizeConstructionStatus(rawConstructionStatus)
        : undefined;

    const rawSaleSourceType = pickCell(row, headerMap, [
      'sale source type',
      'seller type',
      'sale source',
    ]);
    const saleSourceType =
      rawSaleSourceType ||
      (isCommercialSaleContext && hasHeaderAlias(['sale source type', 'seller type', 'sale source']))
        ? normalizeSaleSourceType(rawSaleSourceType)
        : undefined;

    const reraRegistrationNo = sanitizeOptionalCommercialField(
      pickCell(row, headerMap, ['rera registration no', 'maharera no', 'rera number', 'maharera', 'rera id', 'rera'])
    );
    const reraPossessionDate = sanitizeOptionalCommercialField(
      pickCell(row, headerMap, ['rera possession date', 'possession date', 'expected possession'])
    );
    const constructionMilestone = sanitizeOptionalCommercialField(
      pickCell(row, headerMap, ['construction milestone', 'current milestone', 'milestone'])
    );
    const paymentPlan = sanitizeOptionalCommercialField(
      pickCell(row, headerMap, ['payment plan', 'payment schedule', 'payment terms'])
    );

    const rawOccupancyStatus = pickCell(row, headerMap, ['occupancy status', 'occupancy']);
    const occupancyStatus =
      rawOccupancyStatus || (isCommercialSaleContext && hasHeaderAlias(['occupancy status', 'occupancy']))
        ? normalizeOccupancyStatus(rawOccupancyStatus)
        : undefined;

    const rawBuilderStock = pickCell(row, headerMap, ['builder stock', 'is builder stock']);
    const isBuilderStock = rawBuilderStock ? normalizeBuilderStockFlag(rawBuilderStock) : undefined;

    const lastVerifiedDate = pickCell(row, headerMap, [
      'last verified date',
      'last verified',
      'verification date',
      'verified on',
      'verified date',
      'updated date',
    ]);
    const rawVerification = pickCell(row, headerMap, ['verification status', 'verification', 'verified status', 'verified']);
    const verLabelKey = rawVerification ? rawVerification.trim().slice(0, 40) : '(blank)';
    verificationLabels[verLabelKey] = (verificationLabels[verLabelKey] || 0) + 1;
    const inferredVer = inferVerification(rawVerification, lastVerifiedDate);

    // Completeness validation
    const isLandRow = isCommercialLandOrPlot({
      propertyType: rowMeta.propertyType,
      subType: sheetTitle,
    });
    const hasAnyArea =
      carpetAreaSqFt > 0 ||
      (builtUpAreaSqFt ?? 0) > 0 ||
      (saleableAreaSqFt ?? 0) > 0 ||
      (isLandRow && ((landAreaGuntha ?? 0) > 0 || (landAreaAcres ?? 0) > 0));
    const missingFields: string[] = [];
    if (!projectName) missingFields.push('Project Name');
    if (!location) missingFields.push('Location');
    if (!hasAnyArea) {
      missingFields.push('Area (Sq.Ft)');
    }
    if (priceOrRent <= 0) missingFields.push(isRental ? 'Monthly Rent' : 'Asking Price');

    const slug = code.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    const matchedExistingId =
      (sig.codeKey && dedupeState?.dbByCode.get(sig.codeKey)) ||
      (sig.unitCompositeKey && dedupeState?.dbByUnit.get(sig.unitCompositeKey)) ||
      null;
    const resolvedId = matchedExistingId || `ms-${slug}`;

    const rawPublicationApproval = pickCell(row, headerMap, ['publication approval', 'aw publication approval']);
    const hasPubApprovalColumn = hasHeaderAlias(['publication approval', 'aw publication approval']);
    const pubApprovalLower = rawPublicationApproval.trim().toLowerCase();
    const awApproved =
      pubApprovalLower === 'approved' ||
      pubApprovalLower === 'approved for publication' ||
      pubApprovalLower === 'yes';
    const awRejected = /^(?:rejected|blocked|do not publish|denied|no)$/i.test(pubApprovalLower);
    const explicitFlaggedPreLeased = isExplicitUnverifiedPreLeasedCode(code);

    // Strictly enforce: unverified, incomplete, rejected, flagged Pre-Leased, or non-Available properties NEVER auto-publish
    const canVerify =
      missingFields.length === 0 &&
      inferredVer === VerificationStatus.VERIFIED &&
      availabilityStatus === AvailabilityStatus.AVAILABLE &&
      !awRejected &&
      !explicitFlaggedPreLeased;

    // Preserve source approval independently; the public gate still requires verification and approval.
    const canPublishWhatsApp =
      rowMeta.portfolio === 'Commercial' &&
      /^WA-/i.test(code) &&
      missingFields.length === 0 &&
      availabilityStatus === AvailabilityStatus.AVAILABLE &&
      awApproved &&
      !explicitFlaggedPreLeased &&
      !/conflicting information/i.test(remarks);

    const resolvedApprovalStatus = explicitFlaggedPreLeased
      ? 'Pending Review'
      : awRejected
        ? 'Rejected'
        : hasPubApprovalColumn
          ? (awApproved ? 'Approved' : 'Pending Review')
          : (canVerify || canPublishWhatsApp ? 'Approved' : 'Pending Review');

    const finalVerificationStatus =
      canVerify && !explicitFlaggedPreLeased
        ? VerificationStatus.VERIFIED
        : VerificationStatus.PENDING;

    const explicitPossession = pickCell(row, headerMap, [
      'target possession date',
      'possession',
      'handover',
      'available from',
      'oc construction status',
    ]);
    const resolvedPossession =
      explicitPossession ||
      reraPossessionDate ||
      (constructionStatus && constructionStatus !== 'To Confirm'
        ? constructionStatus
        : rowMeta.tab === InventoryTab.UNDER_CONSTRUCTION
          ? 'Under Construction'
          : canonicalResale || (canPublishWhatsApp && !canVerify)
            ? 'To Confirm'
            : 'Immediate');

    const candidateProperty: PropertyItem = {
      id: resolvedId,
      propertyCode: code,
      dateAdded: pickCell(row, headerMap, ['date listed', 'date added', 'date', 'created']) || today,
      tab: rowMeta.tab,
      portfolio: rowMeta.portfolio,
      transactionType: rowMeta.transactionType,
      projectName,
      ...(projectId ? { projectId } : {}),
      location,
      unitNumber,
      towerName,
      floor,
      propertyType: rowMeta.propertyType,
      subType: sheetTitle,
      sourceRef: `${sheetTitle}!R${i + 1}`,
      sourceMissingFromMasterSheet: false,
      sourceMissingDetectedAt: undefined,
      carpetAreaSqFt,
      builtUpAreaSqFt,
      saleableAreaSqFt,
      ...(landAreaGuntha !== undefined ? { landAreaGuntha } : {}),
      ...(landAreaAcres !== undefined ? { landAreaAcres } : {}),
      ...(fsiPotential ? { fsiPotential } : {}),
      ...(zoningType ? { zoningType } : {}),
      priceOrRent,
      ...(canonicalCommercial ? { askingPriceUnit: 'INR' as const } : {}),
      priceSale: isRental ? null : priceOrRent || null,
      rent: isRental ? priceOrRent || null : rent > 0 ? rent : null,
      deposit: depositNum > 0 ? depositNum : null,
      depositText: depositText || undefined,
      roiPercent: parseNumeric(pickCell(row, headerMap, ['gross yield', 'current roi yield', 'roi', 'yield'])) || null,
      possession: resolvedPossession,
      furnishing: inferFurnishing(pickCell(row, headerMap, ['condition furnishing', 'condition fit out', 'furnishing', 'condition'])),
      ...(saleSourceType ? { saleSourceType } : {}),
      ...(saleInventoryType ? { saleInventoryType } : {}),
      ...(constructionStatus ? { constructionStatus } : {}),
      ...(occupancyStatus ? { occupancyStatus } : {}),
      ...(isBuilderStock !== undefined ? { isBuilderStock } : {}),
      ...(reraRegistrationNo ? { reraRegistrationNo } : {}),
      ...(reraPossessionDate ? { reraPossessionDate } : {}),
      ...(constructionMilestone ? { constructionMilestone } : {}),
      ...(paymentPlan ? { paymentPlan } : {}),
      ...(explicitFlaggedPreLeased
        ? {
            requiresSuperAdminReview: true,
            superAdminReviewReason:
              'Flagged unverified Pre-Leased listing requires Super Admin review before publication',
          }
        : {}),
      availabilityStatus,
      verificationStatus: finalVerificationStatus,
      approvalStatus: resolvedApprovalStatus,
      archiveStatus: ArchiveStatus.ACTIVE,
      lastVerifiedDate,
      verifiedBy: finalVerificationStatus === VerificationStatus.VERIFIED ? 'TLC Master Sheet' : '',
      ownerName: ownerName || 'TLC Protected Owner',
      ownerPhone,
      brokerName: brokerName || undefined,
      brokerPhone: brokerPhone || undefined,
      source,
      remarks,
      parking,
      bhk,
      facing,
      maintenanceText,
      escalationText,
      tenantName,
      developerName,
      googleMapsUrl,
      buildingGrade,
      workstations,
      cabins,
      conferenceRooms,
      leaseTenureMonths,
      lockInMonths,
      rentFreeDays,
      bathrooms,
      balconies,
      images: [],
      lastUpdated: today,
      isFavorite: false,
    };

    if (missingFields.length > 0) {
      tabBreakdown.incomplete += 1;
      recordReason(`Incomplete: ${missingFields.join(', ')}`);
      const tempId = `inc-${crypto
        .createHash('sha1')
        .update(`${sheetTitle}|R${i + 1}|${code}`)
        .digest('hex')
        .slice(0, 14)}`;
      incompleteRecords.push({
        tempId,
        sheetTitle,
        rowIndex: i + 1,
        sourceRef: `${sheetTitle}!R${i + 1}`,
        propertyCode: code,
        projectName: projectName || '',
        location: location || '',
        portfolio: rowMeta.portfolio,
        tab: rowMeta.tab,
        missingFields,
        candidateProperty: {
          ...candidateProperty,
          id: resolvedId,
        },
      });
      if (issues.length < 10) {
        issues.push({
          sheetTitle,
          propertyCode: code,
          projectName: projectName || 'Unspecified Project',
          reason: 'Incomplete',
          details: `Missing: ${missingFields.join(', ')}`,
        });
      }
      continue;
    }

    if (matchedExistingId) {
      matchedExistingCount += 1;
    } else {
      newEligibleCount += 1;
    }

    if (canVerify) {
      tabBreakdown.verified += 1;
    } else {
      tabBreakdown.unverified += 1;
    }
    tabBreakdown.eligible += 1;
    items.push(candidateProperty);
  }

  return {
    items,
    tabBreakdown,
    issues,
    incompleteRecords,
    duplicateRecords,
    closedRecords,
    matchedExistingCount,
    newEligibleCount,
  };
}

interface ParsedBrokerEntry {
  profile: BrokerProfile;
  explicitIdKey: string | null;
  phoneKey: string | null;
  nameCompanyKey: string | null;
}

function parseBrokerTabRows(
  sheetTitle: string,
  rows: string[][]
): { entries: ParsedBrokerEntry[]; breakdown: BrokerTabBreakdown } {
  const detectedHeaders = (rows[0] ?? []).map((h) => String(h || '').trim()).filter(Boolean);
  const isResi = sheetTitle.toLowerCase().includes('resi');
  const directorySheet: BrokerDirectorySheet = isResi
    ? 'Residential Brokers'
    : 'Commercial Brokers';
  if (rows.length < 2) {
    return {
      entries: [],
      breakdown: {
        sheetTitle,
        directorySheet,
        detectedHeaders,
        totalRows: 0,
        uniqueInTab: 0,
        duplicateInTab: 0,
        withPhoneCount: 0,
      },
    };
  }

  const headerMap = buildHeaderIndex(rows[0]);
  const defaultSegment: BrokerSegment = isResi ? 'Residential' : 'Commercial';
  const today = new Date().toISOString().slice(0, 10);

  const entries: ParsedBrokerEntry[] = [];
  let nonEmptyRows = 0;
  let withPhoneCount = 0;
  const tabSeenKeys = new Set<string>();
  let duplicateInTab = 0;

  for (let i = 1; i < rows.length; i += 1) {
    const row = rows[i];
    if (!row || row.every((c) => !String(c || '').trim())) continue;
    nonEmptyRows += 1;

    const rawName = pickCell(row, headerMap, [
      'contact person',
      'broker name',
      'channel partner name',
      'cp name',
      'full name',
      'partner',
      'name',
    ]);
    const company = pickCell(row, headerMap, [
      'broker firm name',
      'company name',
      'firm name',
      'company',
      'firm',
      'agency name',
      'agency',
      'organization',
    ]);
    const name = rawName || company;
    if (!name) continue;

    const explicitId = pickCell(row, headerMap, [
      'broker entry id',
      'broker id',
      'cp id',
      'partner id',
      'broker code',
      'cp code',
    ]);
    const phone = normalizePhone(
      pickCell(row, headerMap, [
        'mobile number',
        'contact number',
        'phone number',
        'whatsapp number',
        'phone',
        'mobile',
        'contact',
        'whatsapp',
      ])
    );
    const whatsappPhone =
      normalizePhone(pickCell(row, headerMap, ['whatsapp number', 'whatsapp no', 'whatsapp'])) || phone;
    if (phone) withPhoneCount += 1;

    const email = pickCell(row, headerMap, ['email id', 'email address', 'email']) || undefined;
    const locationsRaw =
      pickCell(row, headerMap, [
        'all active locations search index',
        'working locations',
        'operating locations',
        'preferred locations',
      ]) ||
      [
        pickCell(row, headerMap, ['primary location', 'location', 'area', 'micro market']),
        pickCell(row, headerMap, ['secondary locations']),
      ]
        .filter(Boolean)
        .join(', ');
    const specRaw = pickCell(row, headerMap, [
      'specialization',
      'specialisation',
      'asset class',
      'segment',
      'property type',
      'focus',
    ]);
    const projectsRaw = pickCell(row, headerMap, [
      'associated projects',
      'projects',
      'project',
      'buildings',
    ]);
    const reraNumber =
      pickCell(row, headerMap, ['maharera', 'rera no', 'rera number', 'rera']) || undefined;
    const bio = pickCell(row, headerMap, ['notes', 'remarks', 'bio', 'experience']) || undefined;

    const splitList = (raw: string) =>
      Array.from(
        new Set(
          raw
            .split(/[,;/|]+/g)
            .map((s) => s.trim())
            .filter(Boolean)
        )
      );

    const segments = new Set<BrokerSegment>([defaultSegment]);
    const lowerSpec = specRaw.toLowerCase();
    if (lowerSpec.includes('commercial') || lowerSpec.includes('office') || lowerSpec.includes('retail')) {
      segments.add('Commercial');
    }
    if (lowerSpec.includes('resi') || lowerSpec.includes('bhk') || lowerSpec.includes('flat')) {
      segments.add('Residential');
    }
    if (lowerSpec.includes('land') || lowerSpec.includes('plot')) segments.add('Land');
    if (lowerSpec.includes('pre-leased') || lowerSpec.includes('invest')) {
      segments.add('Pre-Leased / Investment');
    }

    const explicitIdKey = explicitId ? normalizeKey(explicitId) : null;
    const phoneKey = phone || null;
    const normName = normalizeKey(name);
    const normCompany = normalizeKey(company);
    const nameCompanyKey = normName ? `${normName}|${normCompany}` : null;

    const tabDedupKey = phoneKey
      ? `p:${phoneKey}`
      : explicitIdKey
        ? `id:${explicitIdKey}`
        : `nc:${nameCompanyKey}`;
    if (tabSeenKeys.has(tabDedupKey)) {
      duplicateInTab += 1;
    } else {
      tabSeenKeys.add(tabDedupKey);
    }

    const deterministicId = phoneKey
      ? `ms-brk-p-${phoneKey}`
      : explicitIdKey
        ? `ms-brk-id-${explicitIdKey.replace(/\s+/g, '-').slice(0, 40)}`
        : `ms-brk-h-${crypto
            .createHash('sha1')
            .update(`${normName}|${normCompany}|${directorySheet}`)
            .digest('hex')
            .slice(0, 12)}`;

    entries.push({
      explicitIdKey,
      phoneKey,
      nameCompanyKey,
      profile: {
        id: deterministicId,
        name,
        company,
        phone: phone || undefined,
        whatsappPhone: whatsappPhone || undefined,
        email,
        reraNumber,
        segments: Array.from(segments),
        directorySheet,
        workingLocations: splitList(locationsRaw),
        specializations: splitList(specRaw),
        associatedProjects: splitList(projectsRaw),
        bio,
        // Imported directory brokers NEVER become registered website users or auto-verified
        verificationStatus: 'Unclaimed',
        accessStatus: 'Active',
        claimStatus: 'None',
        // Privacy default: protect broker phone numbers via role-based access & explicit opt-in consent
        contactSharingEnabled: false,
        dataSource: 'Master Sheet Snapshot',
        createdAt: today,
        updatedAt: today,
      },
    });
  }

  return {
    entries,
    breakdown: {
      sheetTitle,
      directorySheet,
      detectedHeaders,
      totalRows: nonEmptyRows,
      uniqueInTab: nonEmptyRows - duplicateInTab,
      duplicateInTab,
      withPhoneCount,
    },
  };
}

function mergeBrokerProfiles(base: BrokerProfile, incoming: BrokerProfile): BrokerProfile {
  const segments = Array.from(new Set<BrokerSegment>([...base.segments, ...incoming.segments]));
  const workingLocations = Array.from(
    new Set([...base.workingLocations, ...incoming.workingLocations])
  );
  const specializations = Array.from(
    new Set([...base.specializations, ...incoming.specializations])
  );
  const associatedProjects = Array.from(
    new Set([...base.associatedProjects, ...incoming.associatedProjects])
  );
  const directorySheet: BrokerDirectorySheet =
    base.directorySheet !== incoming.directorySheet
      ? 'Land & Multi-Segment'
      : base.directorySheet;

  return {
    ...base,
    company: base.company || incoming.company,
    phone: base.phone || incoming.phone,
    whatsappPhone: base.whatsappPhone || incoming.whatsappPhone,
    email: base.email || incoming.email,
    reraNumber: base.reraNumber || incoming.reraNumber,
    bio: base.bio || incoming.bio,
    segments,
    directorySheet,
    workingLocations,
    specializations,
    associatedProjects,
    updatedAt: incoming.updatedAt || base.updatedAt,
  };
}

function deduplicateBrokerEntries(
  entries: ParsedBrokerEntry[],
  existingBrokers: BrokerProfile[]
): { brokers: BrokerProfile[]; rawCount: number; deduplicatedRemovedCount: number } {
  const existingByPhone = new Map<string, BrokerProfile>();
  const existingById = new Map<string, BrokerProfile>();
  const existingByNameCompany = new Map<string, BrokerProfile>();

  const managedExisting = existingBrokers.filter(
    (eb) =>
      eb.verificationStatus !== 'Unclaimed' ||
      eb.claimStatus !== 'None' ||
      Boolean(eb.claimedByAccountId) ||
      (Boolean(eb.dataSource) && eb.dataSource !== 'Master Sheet Snapshot')
  );

  for (const eb of managedExisting) {
    existingById.set(eb.id, eb);
    const p = normalizePhone(eb.phone || eb.whatsappPhone);
    if (p && !existingByPhone.has(p)) existingByPhone.set(p, eb);
    const nc = `${normalizeKey(eb.name)}|${normalizeKey(eb.company)}`;
    if (normalizeKey(eb.name) && !existingByNameCompany.has(nc)) {
      existingByNameCompany.set(nc, eb);
    }
  }

  const byId = new Map<string, BrokerProfile>();
  const keyToId = new Map<string, string>();
  let deduplicatedRemovedCount = 0;

  for (const entry of entries) {
    const phoneLookup = entry.phoneKey ? `p:${entry.phoneKey}` : null;
    const explicitLookup = entry.explicitIdKey ? `id:${entry.explicitIdKey}` : null;
    const nameCompLookup = entry.nameCompanyKey ? `nc:${entry.nameCompanyKey}` : null;

    let matchedId =
      (phoneLookup && keyToId.get(phoneLookup)) ||
      (explicitLookup && keyToId.get(explicitLookup)) ||
      (nameCompLookup && entry.profile.company && keyToId.get(nameCompLookup)) ||
      (nameCompLookup && !phoneLookup && !explicitLookup ? keyToId.get(nameCompLookup) : undefined);

    if (!matchedId) {
      const existingMatch =
        (entry.phoneKey && existingByPhone.get(entry.phoneKey)) ||
        existingById.get(entry.profile.id) ||
        (entry.nameCompanyKey && entry.profile.company
          ? existingByNameCompany.get(entry.nameCompanyKey)
          : undefined);
      if (existingMatch) {
        matchedId = existingMatch.id;
      } else {
        matchedId = entry.profile.id;
      }
    }

    const incomingWithMatchedId: BrokerProfile =
      matchedId === entry.profile.id ? entry.profile : { ...entry.profile, id: matchedId };

    if (byId.has(matchedId)) {
      deduplicatedRemovedCount += 1;
      byId.set(matchedId, mergeBrokerProfiles(byId.get(matchedId)!, incomingWithMatchedId));
    } else {
      byId.set(matchedId, incomingWithMatchedId);
    }

    if (phoneLookup) keyToId.set(phoneLookup, matchedId);
    if (explicitLookup) keyToId.set(explicitLookup, matchedId);
    if (nameCompLookup && entry.profile.company) keyToId.set(nameCompLookup, matchedId);
    if (nameCompLookup && !phoneLookup && !explicitLookup) keyToId.set(nameCompLookup, matchedId);
  }

  return {
    brokers: Array.from(byId.values()),
    rawCount: entries.length,
    deduplicatedRemovedCount,
  };
}

function isProjectTabTitle(title: string): boolean {
  const l = title.toLowerCase();
  if (l.includes('crm') || l.includes('client lead') || l.includes('calling') || l.includes('broker')) {
    return false;
  }
  return l.includes('project');
}

function inferProjectDivision(
  rawDivision: string,
  rawCategory: string,
  sheetTitle: string
): 'Commercial' | 'Residential' {
  // Authoritative tab assignment takes precedence so mixed-use/township projects
  // listed in Commercial Projects are not reclassified and dropped as Residential collisions.
  const tabLower = sheetTitle.toLowerCase();
  if (tabLower.includes('commercial')) return 'Commercial';
  if (tabLower.includes('resi')) return 'Residential';

  const combined = `${rawDivision} ${rawCategory}`.toLowerCase();
  if (
    combined.includes('resi') ||
    combined.includes('apartment') ||
    combined.includes('flat') ||
    combined.includes('housing') ||
    combined.includes('villa') ||
    combined.includes('township')
  ) {
    return 'Residential';
  }
  return 'Commercial';
}

function inferConstructionStatus(
  raw: string
): DirectoryProject['constructionStatus'] {
  const l = raw.toLowerCase();
  if (l.includes('under') || l.includes('ongoing') || l.includes('wip')) {
    return 'Under Construction';
  }
  if (l.includes('new') || l.includes('launch') || l.includes('upcoming')) {
    return 'New Launch';
  }
  if (l.includes('oc') || l.includes('complet')) {
    return 'Completed';
  }
  return 'Ready to Move';
}

function inferProjectVerificationLabel(
  raw: string
): DirectoryProject['verificationStatus'] {
  const l = raw.toLowerCase();
  if ((l.includes('verified') && !l.includes('unverified')) || l.includes('rera')) {
    return 'Developer Verified';
  }
  return 'Portal Listed';
}

function isInactiveProjectRow(rawStatus: string, rawActive: string): boolean {
  const combined = `${rawStatus} ${rawActive}`.toLowerCase().trim();
  if (!combined) return false;
  if (combined === 'no' || combined === 'false' || combined === '0') return true;
  return (
    combined.includes('inactive') ||
    combined.includes('archived') ||
    combined.includes('deleted') ||
    combined.includes('duplicate') ||
    combined.includes('discontinued') ||
    combined.includes('do not display') ||
    combined.includes('hidden') ||
    combined.includes('removed')
  );
}

/**
 * Parses dedicated Commercial & Residential Project tabs from the authorized TLC Master Sheet.
 * Displays all active projects WITHOUT mandatory project verification, while strictly
 * omitting any private owner/developer phone numbers or confidential notes.
 */
export function parseProjectTabRows(
  sheetTitle: string,
  rows: string[][]
): { projects: DirectoryProject[]; excludedInactive: number } {
  if (rows.length < 2) return { projects: [], excludedInactive: 0 };
  const headerMap = buildHeaderIndex(rows[0]);
  const projects: DirectoryProject[] = [];
  let excludedInactive = 0;

  for (let i = 1; i < rows.length; i += 1) {
    const row = rows[i];
    if (!row || row.every((c) => !String(c || '').trim())) continue;

    const officialName = pickCell(row, headerMap, [
      'official name',
      'project name',
      'project',
      'building name',
      'building',
      'society name',
      'name',
    ]);
    if (!officialName) continue;

    const statusRaw = pickCell(row, headerMap, [
      'active status',
      'listing status',
      'project status',
      'status',
    ]);
    const activeFlag = pickCell(row, headerMap, ['is active', 'active', 'display', 'show']);
    if (isInactiveProjectRow(statusRaw, activeFlag)) {
      excludedInactive += 1;
      continue;
    }

    const alternateName =
      pickCell(row, headerMap, ['alternate name', 'alias', 'short name', 'also known as']) ||
      undefined;
    const developerName =
      pickCell(row, headerMap, ['developer name', 'developer', 'builder', 'group']) ||
      'Pune Real Estate Developer';
    const rawDivision = pickCell(row, headerMap, ['division', 'portfolio', 'segment']);
    const rawCategory = pickCell(row, headerMap, ['category', 'asset class', 'property type', 'type']);
    const division = inferProjectDivision(rawDivision, rawCategory, sheetTitle);
    const subcategory =
      pickCell(row, headerMap, ['subcategory', 'sub type', 'property type', 'type']) ||
      (division === 'Residential' ? 'Residential Apartments' : 'Commercial Office / Retail');
    const locality =
      pickCell(row, headerMap, ['locality', 'location', 'micro market', 'area', 'sub location']) ||
      'Pune';
    const zone = pickCell(row, headerMap, ['zone', 'corridor', 'region']) || 'Pune';
    const reraNumber = pickCell(row, headerMap, ['rera number', 'maharera', 'rera id', 'rera']);
    const constructionRaw = pickCell(row, headerMap, [
      'construction status',
      'possession status',
      'stage',
    ]);
    const expectedPossession =
      pickCell(row, headerMap, ['expected possession', 'possession', 'completion']) || 'Ready / Active';
    const areaRange =
      pickCell(row, headerMap, ['area range', 'carpet area', 'area', 'size']) || 'On Request';
    const priceRange =
      pickCell(row, headerMap, ['price range', 'rent range', 'price', 'rate', 'budget']) ||
      'Price on Request';
    const configurationsSummary =
      pickCell(row, headerMap, ['configurations', 'config', 'highlights', 'unit types', 'specs']) ||
      `${division} · ${subcategory}`;
    const rawVerification = pickCell(row, headerMap, ['verification status', 'verification', 'verified']);
    const towersRaw = pickCell(row, headerMap, ['towers', 'wings', 'buildings']);
    const towers = towersRaw
      ? Array.from(
          new Set(
            towersRaw
              .split(/[,;/|]+/g)
              .map((s) => s.trim())
              .filter(Boolean)
          )
        )
      : undefined;
    const floorsRaw = parseNumeric(pickCell(row, headerMap, ['total floors', 'floors']));
    const explicitId = pickCell(row, headerMap, ['project id', 'id', 'code']);
    const slug = `${officialName}-${locality}-${division}`
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 72);

    projects.push({
      id: explicitId
        ? `prj-${explicitId.toLowerCase().replace(/[^a-z0-9_-]+/g, '-')}`
        : `prj-${slug || 'listing'}`,
      officialName,
      alternateName,
      developerId: `dev-${developerName.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'pune'}`,
      developerName,
      division,
      category: division,
      subcategory,
      zone,
      locality,
      reraNumber: reraNumber || 'On Request',
      verificationStatus: inferProjectVerificationLabel(rawVerification),
      constructionStatus: inferConstructionStatus(constructionRaw || expectedPossession),
      expectedPossession,
      areaRange,
      priceRange,
      configurationsSummary,
      towers: towers && towers.length > 0 ? towers : undefined,
      totalFloors: floorsRaw > 0 ? floorsRaw : undefined,
    });
  }

  return { projects, excludedInactive };
}

function mergeDeduplicatedProjects(lists: DirectoryProject[][]): DirectoryProject[] {
  const byKey = new Map<string, DirectoryProject>();
  const usedIds = new Set<string>();
  for (const list of lists) {
    for (const prj of list) {
      const key = `${prj.officialName.trim().toLowerCase()}|${prj.locality.trim().toLowerCase()}|${prj.division}`;
      if (!byKey.has(key)) {
        let uniqueId = prj.id;
        let suffix = 2;
        while (usedIds.has(uniqueId)) {
          uniqueId = `${prj.id}-${suffix}`;
          suffix += 1;
        }
        usedIds.add(uniqueId);
        byKey.set(key, uniqueId === prj.id ? prj : { ...prj, id: uniqueId });
      }
    }
  }
  return Array.from(byKey.values()).sort((a, b) => a.officialName.localeCompare(b.officialName));
}

export function createMasterSheetService(config: ServerRuntimeConfig): MasterSheetService {
  const isAuthorizedSheet = () => config.masterSheetId === AUTHORIZED_MASTER_SHEET_ID;
  const isConfigured = () =>
    Boolean(config.googleServiceAccountEmail && config.googlePrivateKey && isAuthorizedSheet());

  const PROJECTS_CACHE_TTL_MS = 5 * 60 * 1000;
  const MASTER_SHEET_FETCH_TIMEOUT_MS = 20_000;
  let cachedProjects: { expiresAt: number; payload: MasterSheetProjectsPayload } | null = null;

  async function fetchSheetWithTimeout(url: string, init: RequestInit, label: string): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), MASTER_SHEET_FETCH_TIMEOUT_MS);
    try {
      return await fetch(url, { ...init, signal: controller.signal });
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new Error(`Google Sheets ${label} timed out after ${MASTER_SHEET_FETCH_TIMEOUT_MS / 1000}s`);
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  async function readSheetMetadataAndBatchValues(
    accessToken: string,
    titleFilter: (title: string) => boolean
  ): Promise<{ matchedTitles: string[]; ranges: Array<{ title: string; rows: string[][] }> }> {
    const metaResp = await fetchSheetWithTimeout(
      `${GOOGLE_SHEETS_API_BASE}/${encodeURIComponent(config.masterSheetId)}?fields=sheets.properties.title`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      },
      'metadata read'
    );

    if (!metaResp.ok) {
      const body = await metaResp.text();
      throw new Error(`Google Sheets metadata read failed (${metaResp.status}): ${body.slice(0, 180)}`);
    }

    const metaJson = (await metaResp.json()) as {
      sheets?: Array<{ properties?: { title?: string } }>;
    };
    const sheetTitles = (metaJson.sheets ?? [])
      .map((s) => s.properties?.title?.trim() || '')
      .filter(Boolean);

    const matchedTitles = sheetTitles.filter(titleFilter);
    if (matchedTitles.length === 0) {
      return { matchedTitles: [], ranges: [] };
    }

    const rangesQuery = matchedTitles
      .map((t) => `ranges=${encodeURIComponent(`'${t.replace(/'/g, "''")}'!A1:CZ5000`)}`)
      .join('&');
    const valuesResp = await fetchSheetWithTimeout(
      `${GOOGLE_SHEETS_API_BASE}/${encodeURIComponent(config.masterSheetId)}/values:batchGet?${rangesQuery}`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      },
      'batchGet'
    );

    if (!valuesResp.ok) {
      const body = await valuesResp.text();
      throw new Error(`Google Sheets batchGet failed (${valuesResp.status}): ${body.slice(0, 180)}`);
    }

    const valuesJson = (await valuesResp.json()) as {
      valueRanges?: Array<{ range?: string; values?: string[][] }>;
    };

    const ranges = (valuesJson.valueRanges ?? []).map((vr, idx) => ({
      title: matchedTitles[idx] || '',
      rows: vr.values ?? [],
    }));
    return { matchedTitles, ranges };
  }

  async function analyzeFullSheetSync(
    existingProperties: PropertyItem[] = [],
    existingBrokers: BrokerProfile[] = []
  ) {
    if (!isAuthorizedSheet()) {
      throw new Error(
        `Refused Master Sheet sync: configured sheet ID does not match authorized TLC Master Sheet (${AUTHORIZED_MASTER_SHEET_ID}).`
      );
    }
    if (!isConfigured()) {
      throw new Error(
        'Google Master Sheet service account credentials (TLC_GOOGLE_SERVICE_ACCOUNT_EMAIL, TLC_GOOGLE_PRIVATE_KEY) are not configured on the server.'
      );
    }

    const accessToken = await fetchGoogleAccessToken(
      config.googleServiceAccountEmail,
      config.googlePrivateKey,
      false
    );

    // Strictly skip raw CRM / client lead / calling tabs from being synced
    const { matchedTitles: allowedTitles, ranges } = await readSheetMetadataAndBatchValues(
      accessToken,
      (title) => {
        const l = title.toLowerCase();
        if (
          l.includes('crm') ||
          l.includes('client lead') ||
          l.includes('calling') ||
          l.includes('enquir') ||
          l.includes('audit') ||
          l.includes('extraction') ||
          l.includes('closed deal') ||
          l.includes('brokerage')
        ) {
          return false;
        }
        return isProjectTabTitle(title) || Boolean(inferTabFromSheetTitle(title)) || l.includes('broker');
      }
    );

    const dbByCode = new Map<string, string>();
    const dbByUnit = new Map<string, string>();
    for (const existing of existingProperties) {
      const sig = buildInventorySignature(existing);
      if (sig.codeKey && !dbByCode.has(sig.codeKey)) dbByCode.set(sig.codeKey, existing.id);
      if (sig.unitCompositeKey && !dbByUnit.has(sig.unitCompositeKey)) {
        dbByUnit.set(sig.unitCompositeKey, existing.id);
      }
    }

    const dedupeState: InventoryDedupeState = {
      seenCodes: new Set<string>(),
      seenUnits: new Set<string>(),
      dbByCode,
      dbByUnit,
    };

    const properties: PropertyItem[] = [];
    const directProjects: DirectoryProject[] = [];
    const parsedBrokerEntries: ParsedBrokerEntry[] = [];
    const brokerTabBreakdown: BrokerTabBreakdown[] = [];
    const tabBreakdown: MasterSheetDryRunTabBreakdown[] = [];
    const sampleIssues: MasterSheetDryRunSampleIssue[] = [];
    const incompleteRecords: IncompleteInventoryRecord[] = [];
    const duplicateRecords: DuplicateLogRecord[] = [];
    const closedRecords: ClosedInventoryRecord[] = [];

    let matchedExistingCount = 0;
    let newEligibleCount = 0;

    for (const { title, rows } of ranges) {
      if (isProjectTabTitle(title)) {
        directProjects.push(...parseProjectTabRows(title, rows).projects);
      } else if (title.toLowerCase().includes('broker')) {
        const parsedBrokers = parseBrokerTabRows(title, rows);
        parsedBrokerEntries.push(...parsedBrokers.entries);
        brokerTabBreakdown.push(parsedBrokers.breakdown);
      } else {
        const tabMeta = inferTabFromSheetTitle(title);
        if (tabMeta) {
          const parsed = parseInventoryTabRows(title, rows, tabMeta, dedupeState);
          properties.push(...parsed.items);
          tabBreakdown.push(parsed.tabBreakdown);
          incompleteRecords.push(...parsed.incompleteRecords);
          duplicateRecords.push(...parsed.duplicateRecords);
          closedRecords.push(...parsed.closedRecords);
          matchedExistingCount += parsed.matchedExistingCount;
          newEligibleCount += parsed.newEligibleCount;
          for (const issue of parsed.issues) {
            if (sampleIssues.length < 15) {
              sampleIssues.push(issue);
            }
          }
        }
      }
    }

    const dedupedBrokers = deduplicateBrokerEntries(parsedBrokerEntries, existingBrokers);

    const inventoryDerivedProjects: DirectoryProject[] = properties.map((prop) => ({
      id: `prj-${prop.projectName.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 64)}`,
      officialName: prop.projectName,
      alternateName: prop.projectName,
      developerId: 'dev-master-sheet',
      developerName: prop.developerName || 'Pune Real Estate Developer',
      division: prop.portfolio === 'Residential' ? 'Residential' : 'Commercial',
      category: prop.portfolio === 'Residential' ? 'Residential' : 'Commercial',
      subcategory: prop.propertyType || 'Commercial Office',
      zone: 'Pune',
      locality: prop.location,
      reraNumber: 'On Request',
      verificationStatus: 'Portal Listed',
      constructionStatus: 'Ready to Move',
      expectedPossession: prop.possession || 'Immediate',
      areaRange: prop.carpetAreaSqFt > 0 ? `${prop.carpetAreaSqFt} sq.ft+` : 'On Request',
      priceRange: 'Price on Request',
      configurationsSummary: `${prop.propertyType || 'Commercial'} · Synced from TLC Master Sheet`,
      towers: prop.towerName ? [prop.towerName] : undefined,
    }));

    const allActiveProjects =
      directProjects.length > 0
        ? mergeDeduplicatedProjects([directProjects])
        : mergeDeduplicatedProjects([inventoryDerivedProjects]);

    const commercialProjectsCount = allActiveProjects.filter((p) => p.division === 'Commercial').length;
    const residentialProjectsCount = allActiveProjects.filter((p) => p.division === 'Residential').length;

    const totalScannedRows = tabBreakdown.reduce((acc, t) => acc + t.totalRows, 0);
    const eligibleCount = tabBreakdown.reduce((acc, t) => acc + t.eligible, 0);
    const duplicateCount = tabBreakdown.reduce((acc, t) => acc + t.duplicate, 0);
    const intraSheetDuplicateCount = duplicateCount;
    const alreadyInDbDuplicateCount = matchedExistingCount;
    const incompleteCount = tabBreakdown.reduce((acc, t) => acc + t.incomplete, 0);
    const verifiedEligibleCount = tabBreakdown.reduce((acc, t) => acc + t.verified, 0);
    const reverificationRequiredCount = tabBreakdown.reduce((acc, t) => acc + t.unverified, 0);
    const closedExcludedCount = tabBreakdown.reduce((acc, t) => acc + t.closed, 0);

    return {
      allowedTitles,
      properties,
      allActiveProjects,
      commercialProjectsCount,
      residentialProjectsCount,
      brokers: dedupedBrokers.brokers,
      brokersRawCount: dedupedBrokers.rawCount,
      brokersDeduplicatedCount: dedupedBrokers.deduplicatedRemovedCount,
      brokerTabBreakdown,
      incompleteRecords,
      duplicateRecords,
      closedRecords,
      tabBreakdown,
      sampleIssues,
      summary: {
        totalScannedRows,
        eligibleCount,
        newEligibleCount,
        matchedExistingCount,
        duplicateCount,
        intraSheetDuplicateCount,
        alreadyInDbDuplicateCount,
        incompleteCount,
        verifiedEligibleCount,
        reverificationRequiredCount,
        closedExcludedCount,
      },
    };
  }

  return {
    isConfigured,
    isAuthorizedSheet,
    confirmedInventoryCodes: cachedConfirmation(async () => {
      let stage = 'configuration';
      let status: number | undefined;
      try {
        if (!isConfigured() || !isAuthorizedSheet()) throw Error('Inventory source unavailable');
        stage = 'oauth';
        const token = await fetchGoogleAccessToken(config.googleServiceAccountEmail, config.googlePrivateKey, false);
        stage = 'sheets_request';
        const query = verificationRanges.map(range => 'ranges=' + encodeURIComponent(range)).join('&');
        const response = await fetch(GOOGLE_SHEETS_API_BASE+'/'+encodeURIComponent(config.masterSheetId)+'/values:batchGet?'+query,{
          headers:{Authorization:'Bearer '+token}, signal:AbortSignal.timeout(8000), redirect:'error'
        });
        status = response.status;
        if (!response.ok) throw Error('Inventory confirmation unavailable');
        stage = 'response_validation';
        const data = await response.json() as {spreadsheetId:string;valueRanges:{values?:string[][]}[]};
        if (data.spreadsheetId!==AUTHORIZED_MASTER_SHEET_ID) throw Error('Inventory source mismatch');
        stage = 'header_validation';
        return confirmedCodes(data.valueRanges);
      } catch (error) {
        const oauthStatus = stage === 'oauth' && error instanceof Error
          ? /^Google OAuth token exchange failed \((\d{3})\)/.exec(error.message)?.[1] : undefined;
        console.warn('[inventory-confirmation]', { stage, status: status ?? (oauthStatus ? Number(oauthStatus) : undefined) });
        throw Error('Inventory confirmation unavailable');
      }
    }),

    async fetchActiveProjects(forceRefresh = false): Promise<MasterSheetProjectsPayload> {
      if (!forceRefresh && cachedProjects && Date.now() < cachedProjects.expiresAt) {
        return cachedProjects.payload;
      }
      if (!isAuthorizedSheet()) {
        throw new Error(
          `Refused Master Sheet read: configured sheet ID does not match authorized TLC Master Sheet (${AUTHORIZED_MASTER_SHEET_ID}).`
        );
      }
      if (!isConfigured()) {
        throw new Error(
          'Google Master Sheet service account credentials (TLC_GOOGLE_SERVICE_ACCOUNT_EMAIL, TLC_GOOGLE_PRIVATE_KEY) are not configured on the server.'
        );
      }

      const accessToken = await fetchGoogleAccessToken(
        config.googleServiceAccountEmail,
        config.googlePrivateKey,
        false
      );

      // Read all dedicated project tabs + inventory tabs (fallback derivation only if dedicated tabs miss projects)
      const { matchedTitles, ranges } = await readSheetMetadataAndBatchValues(accessToken, (title) => {
        const l = title.toLowerCase();
        if (l.includes('crm') || l.includes('client lead') || l.includes('calling')) return false;
        return isProjectTabTitle(title) || Boolean(inferTabFromSheetTitle(title));
      });

      const directCommercial: DirectoryProject[] = [];
      const directResidential: DirectoryProject[] = [];
      const derivedFromInventory: DirectoryProject[] = [];
      let commercialTabRows = 0;
      let commercialTabExcludedInactive = 0;
      let residentialTabRows = 0;
      let residentialTabExcludedInactive = 0;

      for (const { title, rows } of ranges) {
        if (isProjectTabTitle(title)) {
          const parsed = parseProjectTabRows(title, rows);
          const nonEmptyRows = Math.max(0, rows.filter((r) => r && r.some((c) => String(c || '').trim())).length - 1);
          if (title.toLowerCase().includes('resi')) {
            residentialTabRows += nonEmptyRows;
            residentialTabExcludedInactive += parsed.excludedInactive;
            directResidential.push(...parsed.projects);
          } else {
            commercialTabRows += nonEmptyRows;
            commercialTabExcludedInactive += parsed.excludedInactive;
            directCommercial.push(...parsed.projects);
          }
        } else {
          const tabMeta = inferTabFromSheetTitle(title);
          if (tabMeta) {
            const parsedInv = parseInventoryTabRows(title, rows, tabMeta);
            for (const prop of parsedInv.items) {
              derivedFromInventory.push({
                id: `prj-inv-${prop.projectName.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60)}`,
                officialName: prop.projectName,
                alternateName: prop.projectName,
                developerId: 'dev-master-sheet',
                developerName: prop.developerName || 'Pune Real Estate Developer',
                division: prop.portfolio === 'Residential' ? 'Residential' : 'Commercial',
                category: prop.portfolio === 'Residential' ? 'Residential' : 'Commercial',
                subcategory: prop.propertyType || 'Commercial Office',
                zone: 'Pune',
                locality: prop.location,
                reraNumber: 'On Request',
                verificationStatus: 'Portal Listed',
                constructionStatus: 'Ready to Move',
                expectedPossession: prop.possession || 'Immediate',
                areaRange: prop.carpetAreaSqFt > 0 ? `${prop.carpetAreaSqFt} sq.ft+` : 'On Request',
                priceRange: 'Price on Request',
                configurationsSummary: `${prop.propertyType || 'Commercial'} · Synced from TLC Master Sheet`,
                towers: prop.towerName ? [prop.towerName] : undefined,
              });
            }
          }
        }
      }

      const uniqueCommercialFromTabs = mergeDeduplicatedProjects([directCommercial]);
      const uniqueResidentialFromTabs = mergeDeduplicatedProjects([directResidential]);
      const directProjects = [...directCommercial, ...directResidential];
      const uniqueFromProjectTabsList = mergeDeduplicatedProjects([directProjects]);
      const duplicateInProjectTabs = Math.max(0, directProjects.length - uniqueFromProjectTabsList.length);

      const primaryProjects =
        uniqueFromProjectTabsList.length > 0
          ? uniqueFromProjectTabsList
          : mergeDeduplicatedProjects([derivedFromInventory]);
      const mergedAll = mergeDeduplicatedProjects([directProjects, derivedFromInventory]);
      const derivedFromInventoryAdded =
        uniqueFromProjectTabsList.length > 0
          ? Math.max(0, mergedAll.length - uniqueFromProjectTabsList.length)
          : primaryProjects.length;

      const commercialProjects = primaryProjects.filter((p) => p.division === 'Commercial').length;
      const residentialProjects = primaryProjects.filter((p) => p.division === 'Residential').length;
      const excludedInactiveProjects = commercialTabExcludedInactive + residentialTabExcludedInactive;

      const payload: MasterSheetProjectsPayload = {
        sheetId: config.masterSheetId,
        fetchedAt: new Date().toISOString(),
        tabsScanned: matchedTitles,
        projects: primaryProjects,
        stats: {
          totalActiveProjects: primaryProjects.length,
          commercialProjects,
          residentialProjects,
          excludedInactiveProjects,
          publiclyEligibleProjects: primaryProjects.length,
          projectTabsBreakdown: {
            commercialTabRows,
            commercialTabActiveBeforeDedup: directCommercial.length,
            commercialTabExcludedInactive,
            commercialTabUnique: uniqueCommercialFromTabs.length,
            residentialTabRows,
            residentialTabActiveBeforeDedup: directResidential.length,
            residentialTabExcludedInactive,
            residentialTabUnique: uniqueResidentialFromTabs.length,
            duplicateInProjectTabs,
            uniqueFromProjectTabs: uniqueFromProjectTabsList.length,
            derivedFromInventoryAdded,
          },
        },
      };

      cachedProjects = {
        expiresAt: Date.now() + PROJECTS_CACHE_TTL_MS,
        payload,
      };
      return payload;
    },

    async previewInventorySync(
      existingProperties: PropertyItem[] = [],
      existingBrokers: BrokerProfile[] = []
    ): Promise<MasterSheetDryRunPreview> {
      const analysis = await analyzeFullSheetSync(existingProperties, existingBrokers);
      return {
        sheetIdSuffix: config.masterSheetId.slice(-5),
        previewedAt: new Date().toISOString(),
        tabsScanned: analysis.allowedTitles,
        projectsSummary: {
          total: analysis.allActiveProjects.length,
          commercial: analysis.commercialProjectsCount,
          residential: analysis.residentialProjectsCount,
        },
        brokersCount: analysis.brokers.length,
        brokersRawCount: analysis.brokersRawCount,
        brokersDeduplicatedCount: analysis.brokersDeduplicatedCount,
        brokerTabBreakdown: analysis.brokerTabBreakdown,
        summary: analysis.summary,
        tabBreakdown: analysis.tabBreakdown,
        sampleIssues: analysis.sampleIssues,
      };
    },

    async syncAll(
      existingProperties: PropertyItem[] = [],
      existingBrokers: BrokerProfile[] = []
    ): Promise<MasterSheetSyncPayload> {
      const analysis = await analyzeFullSheetSync(existingProperties, existingBrokers);
      const nowIso = new Date().toISOString();

      // Refresh in-memory project cache immediately on sync
      cachedProjects = {
        expiresAt: Date.now() + PROJECTS_CACHE_TTL_MS,
        payload: {
          sheetId: config.masterSheetId,
          fetchedAt: nowIso,
          tabsScanned: analysis.allowedTitles,
          projects: analysis.allActiveProjects,
          stats: {
            totalActiveProjects: analysis.allActiveProjects.length,
            commercialProjects: analysis.commercialProjectsCount,
            residentialProjects: analysis.residentialProjectsCount,
            excludedInactiveProjects: 0,
            publiclyEligibleProjects: analysis.allActiveProjects.length,
            projectTabsBreakdown: {
              commercialTabRows: 0,
              commercialTabActiveBeforeDedup: 0,
              commercialTabExcludedInactive: 0,
              commercialTabUnique: analysis.commercialProjectsCount,
              residentialTabRows: 0,
              residentialTabActiveBeforeDedup: 0,
              residentialTabExcludedInactive: 0,
              residentialTabUnique: analysis.residentialProjectsCount,
              duplicateInProjectTabs: 0,
              uniqueFromProjectTabs: analysis.allActiveProjects.length,
              derivedFromInventoryAdded: 0,
            },
          },
        },
      };

      return {
        sheetId: config.masterSheetId,
        syncedAt: nowIso,
        tabsScanned: analysis.allowedTitles,
        properties: analysis.properties,
        closedRecords: analysis.closedRecords,
        projects: analysis.allActiveProjects,
        brokers: analysis.brokers,
        incompleteRecords: analysis.incompleteRecords,
        duplicateRecords: analysis.duplicateRecords,
        brokerTabBreakdown: analysis.brokerTabBreakdown,
        stats: {
          totalScannedRows: analysis.summary.totalScannedRows,
          totalProperties: analysis.properties.length,
          eligibleCount: analysis.summary.eligibleCount,
          createdCount: analysis.summary.newEligibleCount,
          updatedCount: analysis.summary.matchedExistingCount,
          duplicateCount: analysis.summary.duplicateCount,
          intraSheetDuplicateCount: analysis.summary.intraSheetDuplicateCount,
          alreadyInDbDuplicateCount: analysis.summary.alreadyInDbDuplicateCount,
          incompleteCount: analysis.summary.incompleteCount,
          verifiedProperties: analysis.summary.verifiedEligibleCount,
          reverificationProperties: analysis.summary.reverificationRequiredCount,
          excludedClosedProperties: analysis.summary.closedExcludedCount,
          projectsCount: analysis.allActiveProjects.length,
          commercialProjectsCount: analysis.commercialProjectsCount,
          residentialProjectsCount: analysis.residentialProjectsCount,
          brokersCount: analysis.brokers.length,
          brokersRawCount: analysis.brokersRawCount,
          brokersDeduplicatedCount: analysis.brokersDeduplicatedCount,
        },
      };
    },

    async writeVerificationUpdate(payload) {
      if (!config.masterApprovalWritesEnabled) {
        return {
          ok: true,
          written: false,
          message:
            'Master Sheet write-back is disabled (TLC_MASTER_APPROVAL_WRITES != true). Update persisted in Supabase Postgres only.',
        };
      }
      if (!isConfigured()) {
        return {
          ok: false,
          written: false,
          message: 'Google Master Sheet service account credentials are not configured.',
        };
      }
      // Perform authenticated write-back verification audit record to an Admin Log tab when explicitly enabled
      const accessToken = await fetchGoogleAccessToken(
        config.googleServiceAccountEmail,
        config.googlePrivateKey,
        true
      );
      const appendResp = await fetch(
        `${GOOGLE_SHEETS_API_BASE}/${encodeURIComponent(
          config.masterSheetId
        )}/values/${encodeURIComponent('Verification_Audit_Log!A:E')}:append?valueInputOption=USER_ENTERED`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            values: [
              [
                payload.verifiedDate,
                payload.propertyCode,
                payload.verificationStatus,
                payload.availabilityStatus,
                payload.verifiedBy,
              ],
            ],
          }),
        }
      );

      if (!appendResp.ok) {
        const err = await appendResp.text();
        return {
          ok: false,
          written: false,
          message: `Master Sheet audit write-back failed (${appendResp.status}): ${err.slice(0, 140)}`,
        };
      }
      return {
        ok: true,
        written: true,
        message: 'Verification status logged to authorized Master Sheet.',
      };
    },
  };
}
