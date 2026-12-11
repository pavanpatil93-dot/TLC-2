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
} from '../src/types/tlc';
import { AUTHORIZED_MASTER_SHEET_ID, ServerRuntimeConfig } from './config';

const GOOGLE_OAUTH_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_SHEETS_API_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';

export interface MasterSheetSyncPayload {
  sheetId: string;
  syncedAt: string;
  tabsScanned: string[];
  properties: PropertyItem[];
  projects: DirectoryProject[];
  brokers: BrokerProfile[];
  stats: {
    totalProperties: number;
    verifiedProperties: number;
    reverificationProperties: number;
    excludedClosedProperties: number;
    projectsCount: number;
    brokersCount: number;
  };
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
  };
}

export interface MasterSheetService {
  isConfigured(): boolean;
  isAuthorizedSheet(): boolean;
  fetchActiveProjects(forceRefresh?: boolean): Promise<MasterSheetProjectsPayload>;
  syncAll(): Promise<MasterSheetSyncPayload>;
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
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Google OAuth token exchange failed (${response.status}): ${errText.slice(0, 180)}`);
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
  const digits = raw.replace(/\D/g, '').slice(-10);
  return digits.length === 10 && /^[6-9]\d{9}$/.test(digits) ? digits : '';
}

function inferFurnishing(raw: string | undefined): FurnishingType {
  const v = (raw || '').toLowerCase();
  if (v.includes('warm')) return FurnishingType.WARM_SHELL;
  if (v.includes('semi')) return FurnishingType.SEMI_FURNISHED;
  if (v.includes('bare') || v.includes('unfurn')) return FurnishingType.BARE_SHELL;
  if (v.includes('furn')) return FurnishingType.FURNISHED;
  return FurnishingType.BARE_SHELL;
}

function inferAvailability(raw: string | undefined): AvailabilityStatus {
  const v = (raw || '').toLowerCase();
  if (v.includes('sold')) return AvailabilityStatus.SOLD;
  if (v.includes('leased') || v.includes('rented')) return AvailabilityStatus.LEASED;
  if (v.includes('withdraw') || v.includes('inactive') || v.includes('closed')) {
    return AvailabilityStatus.WITHDRAWN;
  }
  if (v.includes('not avail')) return AvailabilityStatus.NOT_AVAILABLE;
  if (v.includes('hold')) return AvailabilityStatus.ON_HOLD;
  if (v.includes('token')) return AvailabilityStatus.TOKEN_RECEIVED;
  if (v.includes('negotiat')) return AvailabilityStatus.UNDER_NEGOTIATION;
  if (v.includes('avail') || v.includes('active') || v.includes('live')) {
    return AvailabilityStatus.AVAILABLE;
  }
  return AvailabilityStatus.NOT_CONFIRMED;
}

function inferVerification(raw: string | undefined, lastVerifiedDate: string): VerificationStatus {
  const v = (raw || '').toLowerCase();
  if (v.includes('verif') && !v.includes('unverif') && !v.includes('not')) {
    return VerificationStatus.VERIFIED;
  }
  if (v.includes('confirm') && !v.includes('reconfirm') && !v.includes('not')) {
    return VerificationStatus.VERIFIED;
  }
  if (v.includes('expir') || v.includes('stale') || v.includes('reject')) {
    return VerificationStatus.PENDING;
  }
  if (lastVerifiedDate) {
    const parsed = Date.parse(lastVerifiedDate);
    if (Number.isFinite(parsed)) {
      const days = (Date.now() - parsed) / (1000 * 60 * 60 * 24);
      if (days <= 60) return VerificationStatus.VERIFIED;
      return VerificationStatus.PENDING;
    }
  }
  return VerificationStatus.PENDING;
}

function inferTabFromSheetTitle(title: string): {
  tab: InventoryTab;
  portfolio: 'Commercial' | 'Residential';
  transactionType: string;
  propertyType: string;
} | null {
  const t = title.toLowerCase();
  if (t.includes('broker') || t.includes('crm') || t.includes('lead') || t.includes('project')) {
    return null;
  }
  if (t.includes('pre-leased') || t.includes('preleased') || t.includes('pre leased')) {
    return {
      tab: InventoryTab.PRE_LEASED,
      portfolio: 'Commercial',
      transactionType: 'Pre-Leased',
      propertyType: 'Commercial Investment',
    };
  }
  if (t.includes('shop') && (t.includes('sale') || t.includes('outright'))) {
    return {
      tab: InventoryTab.SHOP_OUTRIGHT,
      portfolio: 'Commercial',
      transactionType: 'Sale',
      propertyType: 'Showroom / Retail Shop',
    };
  }
  if (t.includes('shop') || t.includes('retail')) {
    return {
      tab: InventoryTab.SHOP_LEASE,
      portfolio: 'Commercial',
      transactionType: 'Lease',
      propertyType: 'Showroom / Retail Shop',
    };
  }
  if (t.includes('resi') && (t.includes('sale') || t.includes('outright') || t.includes('buy'))) {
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
  if (t.includes('office') && (t.includes('sale') || t.includes('outright'))) {
    return {
      tab: InventoryTab.OFFICE_OUTRIGHT,
      portfolio: 'Commercial',
      transactionType: 'Sale',
      propertyType: 'Office',
    };
  }
  if (t.includes('office') || t.includes('lease') || t.includes('commercial') || t.includes('inventory')) {
    return {
      tab: InventoryTab.OFFICE_LEASE,
      portfolio: 'Commercial',
      transactionType: 'Lease',
      propertyType: 'Office',
    };
  }
  return null;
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
      return String(row[exact]).trim();
    }
  }
  for (const [key, idx] of headerMap.entries()) {
    if (aliases.some((alias) => key.includes(alias)) && row[idx] !== undefined) {
      return String(row[idx]).trim();
    }
  }
  return '';
}

function parseInventoryTabRows(
  sheetTitle: string,
  rows: string[][],
  meta: NonNullable<ReturnType<typeof inferTabFromSheetTitle>>
): { items: PropertyItem[]; excludedClosed: number } {
  if (rows.length < 2) return { items: [], excludedClosed: 0 };
  const headerMap = buildHeaderIndex(rows[0]);
  const items: PropertyItem[] = [];
  let excludedClosed = 0;

  for (let i = 1; i < rows.length; i += 1) {
    const row = rows[i];
    if (!row || row.every((c) => !String(c || '').trim())) continue;

    const projectName = pickCell(row, headerMap, ['project name', 'project', 'building', 'society']);
    const location = pickCell(row, headerMap, ['location', 'micro market', 'area', 'locality']);
    const code =
      pickCell(row, headerMap, ['property code', 'code', 'id', 'sr no', 'ref']) ||
      `${meta.tab.slice(0, 2).toUpperCase()}-${i + 1}`;
    const carpetAreaSqFt = parseNumeric(pickCell(row, headerMap, ['carpet', 'carpet area', 'ca']));
    const builtUpAreaSqFt =
      parseNumeric(pickCell(row, headerMap, ['built up', 'builtup', 'bua', 'saleable'])) || null;

    if (!projectName && !location && carpetAreaSqFt <= 0) continue;

    const availabilityStatus = inferAvailability(
      pickCell(row, headerMap, ['availability', 'status', 'live status'])
    );
    if (
      availabilityStatus === AvailabilityStatus.SOLD ||
      availabilityStatus === AvailabilityStatus.LEASED ||
      availabilityStatus === AvailabilityStatus.NOT_AVAILABLE ||
      availabilityStatus === AvailabilityStatus.WITHDRAWN
    ) {
      excludedClosed += 1;
      continue;
    }

    const lastVerifiedDate = pickCell(row, headerMap, [
      'last verified',
      'verification date',
      'verified on',
      'updated date',
    ]);
    const verificationStatus = inferVerification(
      pickCell(row, headerMap, ['verification', 'verified status', 'verified']),
      lastVerifiedDate
    );

    const rent = parseNumeric(pickCell(row, headerMap, ['rent', 'monthly rent', 'lease rent']));
    const salePrice = parseNumeric(pickCell(row, headerMap, ['price', 'asking price', 'sale price', 'cost']));
    const isRental =
      meta.tab === InventoryTab.OFFICE_LEASE ||
      meta.tab === InventoryTab.SHOP_LEASE ||
      meta.tab === InventoryTab.RESIDENTIAL_RENT;
    const priceOrRent = isRental ? rent || salePrice : salePrice || rent;

    const ownerName = pickCell(row, headerMap, ['owner name', 'landlord', 'owner']);
    const ownerPhone = normalizePhone(pickCell(row, headerMap, ['owner phone', 'owner contact', 'contact', 'mobile']));
    const brokerName = pickCell(row, headerMap, ['broker name', 'channel partner', 'cp name']);
    const brokerPhone = normalizePhone(pickCell(row, headerMap, ['broker phone', 'cp phone', 'cp mobile']));
    const unitNumber = pickCell(row, headerMap, ['unit no', 'unit', 'office no', 'flat no']);
    const towerName = pickCell(row, headerMap, ['tower', 'wing', 'building wing']) || undefined;
    const floor = pickCell(row, headerMap, ['floor']) || 'Mid Floor';
    const depositText = pickCell(row, headerMap, ['deposit', 'security deposit']);
    const source = pickCell(row, headerMap, ['source', 'mandate']) || `Master Sheet · ${sheetTitle}`;
    const remarks = pickCell(row, headerMap, ['remarks', 'notes', 'description']);
    const parking = pickCell(row, headerMap, ['parking', 'car park']) || 'As per availability';

    const slug = code.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    items.push({
      id: `ms-${slug}`,
      propertyCode: code,
      dateAdded: pickCell(row, headerMap, ['date added', 'date']) || new Date().toISOString().slice(0, 10),
      tab: meta.tab,
      portfolio: meta.portfolio,
      transactionType: meta.transactionType,
      projectName: projectName || 'Pune Commercial / Residential Listing',
      location: location || 'Pune',
      unitNumber,
      towerName,
      floor,
      propertyType: pickCell(row, headerMap, ['property type', 'type']) || meta.propertyType,
      subType: sheetTitle,
      carpetAreaSqFt,
      builtUpAreaSqFt,
      priceOrRent,
      priceSale: isRental ? null : priceOrRent || null,
      rent: isRental ? priceOrRent || null : null,
      deposit: null,
      depositText: depositText || undefined,
      roiPercent: parseNumeric(pickCell(row, headerMap, ['roi', 'yield'])) || null,
      possession: pickCell(row, headerMap, ['possession']) || 'Immediate',
      furnishing: inferFurnishing(pickCell(row, headerMap, ['furnishing', 'condition'])),
      availabilityStatus,
      verificationStatus,
      approvalStatus: verificationStatus === VerificationStatus.VERIFIED ? 'Approved' : 'Pending Review',
      archiveStatus: ArchiveStatus.ACTIVE,
      lastVerifiedDate,
      verifiedBy: verificationStatus === VerificationStatus.VERIFIED ? 'TLC Master Sheet' : '',
      ownerName: ownerName || 'TLC Protected Owner',
      ownerPhone,
      brokerName: brokerName || undefined,
      brokerPhone: brokerPhone || undefined,
      source,
      remarks,
      parking,
      images: [],
      lastUpdated: new Date().toISOString().slice(0, 10),
      isFavorite: false,
    });
  }

  return { items, excludedClosed };
}

function parseBrokerTabRows(
  sheetTitle: string,
  rows: string[][]
): BrokerProfile[] {
  if (rows.length < 2) return [];
  const headerMap = buildHeaderIndex(rows[0]);
  const isResi = sheetTitle.toLowerCase().includes('resi');
  const directorySheet: BrokerDirectorySheet = isResi
    ? 'Residential Brokers'
    : 'Commercial Brokers';
  const defaultSegment: BrokerSegment = isResi ? 'Residential' : 'Commercial';
  const today = new Date().toISOString().slice(0, 10);

  const profiles: BrokerProfile[] = [];
  for (let i = 1; i < rows.length; i += 1) {
    const row = rows[i];
    if (!row || row.every((c) => !String(c || '').trim())) continue;

    const name = pickCell(row, headerMap, ['broker name', 'name', 'contact name', 'partner']);
    if (!name) continue;

    const company = pickCell(row, headerMap, ['company', 'firm', 'agency', 'organization']);
    const phone = normalizePhone(pickCell(row, headerMap, ['phone', 'mobile', 'contact', 'whatsapp']));
    const locationsRaw = pickCell(row, headerMap, ['location', 'working locations', 'area', 'micro market']);
    const specRaw = pickCell(row, headerMap, ['specialization', 'segment', 'property type', 'focus']);
    const projectsRaw = pickCell(row, headerMap, ['project', 'associated projects', 'buildings']);
    const reraNumber = pickCell(row, headerMap, ['rera', 'maharera']) || undefined;
    const consentRaw = pickCell(row, headerMap, ['contact sharing', 'share phone', 'consent']).toLowerCase();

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
    if (lowerSpec.includes('commercial') || lowerSpec.includes('office')) segments.add('Commercial');
    if (lowerSpec.includes('resi') || lowerSpec.includes('bhk')) segments.add('Residential');
    if (lowerSpec.includes('land') || lowerSpec.includes('plot')) segments.add('Land');
    if (lowerSpec.includes('pre-leased') || lowerSpec.includes('invest')) {
      segments.add('Pre-Leased / Investment');
    }

    profiles.push({
      id: `ms-brk-${isResi ? 'res' : 'com'}-${i}`,
      name,
      company,
      phone: phone || undefined,
      whatsappPhone: phone || undefined,
      reraNumber,
      segments: Array.from(segments),
      directorySheet,
      workingLocations: splitList(locationsRaw),
      specializations: splitList(specRaw),
      associatedProjects: splitList(projectsRaw),
      verificationStatus: 'Unclaimed',
      accessStatus: 'Active',
      claimStatus: 'None',
      // Privacy default: never expose broker phone numbers unless explicit consent is recorded
      contactSharingEnabled: consentRaw === 'yes' || consentRaw === 'true',
      dataSource: 'Master Sheet Snapshot',
      createdAt: today,
      updatedAt: today,
    });
  }

  return profiles;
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
  const combined = `${rawDivision} ${rawCategory} ${sheetTitle}`.toLowerCase();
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
      id: explicitId ? `prj-${explicitId.toLowerCase().replace(/[^a-z0-9_-]+/g, '-')}` : `prj-${slug}-${i}`,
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
  for (const list of lists) {
    for (const prj of list) {
      const key = `${prj.officialName.trim().toLowerCase()}|${prj.locality.trim().toLowerCase()}|${prj.division}`;
      if (!byKey.has(key)) {
        byKey.set(key, prj);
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
  let cachedProjects: { expiresAt: number; payload: MasterSheetProjectsPayload } | null = null;

  async function readSheetMetadataAndBatchValues(
    accessToken: string,
    titleFilter: (title: string) => boolean
  ): Promise<{ matchedTitles: string[]; ranges: Array<{ title: string; rows: string[][] }> }> {
    const metaResp = await fetch(
      `${GOOGLE_SHEETS_API_BASE}/${encodeURIComponent(config.masterSheetId)}?fields=sheets.properties.title`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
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
      .map((t) => `ranges=${encodeURIComponent(`'${t.replace(/'/g, "''")}'!A1:AZ5000`)}`)
      .join('&');
    const valuesResp = await fetch(
      `${GOOGLE_SHEETS_API_BASE}/${encodeURIComponent(config.masterSheetId)}/values:batchGet?${rangesQuery}`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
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

  return {
    isConfigured,
    isAuthorizedSheet,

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

      const directProjects: DirectoryProject[] = [];
      const derivedFromInventory: DirectoryProject[] = [];
      let excludedInactiveProjects = 0;

      for (const { title, rows } of ranges) {
        if (isProjectTabTitle(title)) {
          const parsed = parseProjectTabRows(title, rows);
          directProjects.push(...parsed.projects);
          excludedInactiveProjects += parsed.excludedInactive;
        } else {
          const tabMeta = inferTabFromSheetTitle(title);
          if (tabMeta) {
            const parsedInv = parseInventoryTabRows(title, rows, tabMeta);
            for (const prop of parsedInv.items) {
              derivedFromInventory.push({
                id: `prj-inv-${prop.projectName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
                officialName: prop.projectName,
                alternateName: prop.projectName,
                developerId: 'dev-master-sheet',
                developerName: 'Pune Real Estate Developer',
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

      const mergedProjects = mergeDeduplicatedProjects([directProjects, derivedFromInventory]);
      const commercialProjects = mergedProjects.filter((p) => p.division === 'Commercial').length;
      const residentialProjects = mergedProjects.filter((p) => p.division === 'Residential').length;

      const payload: MasterSheetProjectsPayload = {
        sheetId: config.masterSheetId,
        fetchedAt: new Date().toISOString(),
        tabsScanned: matchedTitles,
        projects: mergedProjects,
        stats: {
          totalActiveProjects: mergedProjects.length,
          commercialProjects,
          residentialProjects,
          excludedInactiveProjects,
        },
      };

      cachedProjects = {
        expiresAt: Date.now() + PROJECTS_CACHE_TTL_MS,
        payload,
      };
      return payload;
    },

    async syncAll(): Promise<MasterSheetSyncPayload> {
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

      // Strictly skip raw CRM / client lead tabs from being synced into property/project/broker tables
      const { matchedTitles: allowedTitles, ranges } = await readSheetMetadataAndBatchValues(
        accessToken,
        (title) => {
          const l = title.toLowerCase();
          if (l.includes('crm') || l.includes('client lead') || l.includes('calling')) return false;
          return isProjectTabTitle(title) || Boolean(inferTabFromSheetTitle(title)) || l.includes('broker');
        }
      );

      const properties: PropertyItem[] = [];
      const directProjects: DirectoryProject[] = [];
      const brokers: BrokerProfile[] = [];
      let excludedClosedProperties = 0;

      for (const { title, rows } of ranges) {
        if (isProjectTabTitle(title)) {
          directProjects.push(...parseProjectTabRows(title, rows).projects);
        } else if (title.toLowerCase().includes('broker')) {
          brokers.push(...parseBrokerTabRows(title, rows));
        } else {
          const tabMeta = inferTabFromSheetTitle(title);
          if (tabMeta) {
            const parsed = parseInventoryTabRows(title, rows, tabMeta);
            properties.push(...parsed.items);
            excludedClosedProperties += parsed.excludedClosed;
          }
        }
      }

      // Deduplicate properties by normalized propertyCode
      const uniquePropsMap = new Map<string, PropertyItem>();
      for (const prop of properties) {
        const key = prop.propertyCode.trim().toLowerCase();
        if (!uniquePropsMap.has(key)) {
          uniquePropsMap.set(key, prop);
        }
      }
      const dedupedProperties = Array.from(uniquePropsMap.values());

      // Combine dedicated active project tabs with any additional projects referenced by active inventory
      const inventoryDerivedProjects: DirectoryProject[] = dedupedProperties.map((prop) => ({
        id: `prj-${prop.projectName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
        officialName: prop.projectName,
        alternateName: prop.projectName,
        developerId: 'dev-master-sheet',
        developerName: 'Pune Real Estate Developer',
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

      const allActiveProjects = mergeDeduplicatedProjects([directProjects, inventoryDerivedProjects]);

      // Refresh in-memory project cache immediately on sync
      cachedProjects = {
        expiresAt: Date.now() + PROJECTS_CACHE_TTL_MS,
        payload: {
          sheetId: config.masterSheetId,
          fetchedAt: new Date().toISOString(),
          tabsScanned: allowedTitles,
          projects: allActiveProjects,
          stats: {
            totalActiveProjects: allActiveProjects.length,
            commercialProjects: allActiveProjects.filter((p) => p.division === 'Commercial').length,
            residentialProjects: allActiveProjects.filter((p) => p.division === 'Residential').length,
            excludedInactiveProjects: 0,
          },
        },
      };

      const verifiedProperties = dedupedProperties.filter(
        (p) => p.verificationStatus === VerificationStatus.VERIFIED
      ).length;

      return {
        sheetId: config.masterSheetId,
        syncedAt: new Date().toISOString(),
        tabsScanned: allowedTitles,
        properties: dedupedProperties,
        projects: allActiveProjects,
        brokers,
        stats: {
          totalProperties: dedupedProperties.length,
          verifiedProperties,
          reverificationProperties: dedupedProperties.length - verifiedProperties,
          excludedClosedProperties,
          projectsCount: allActiveProjects.length,
          brokersCount: brokers.length,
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
