import {
  ArchiveStatus,
  AvailabilityStatus,
  FurnishingType,
  InventoryTab,
  PropertyItem,
  VerificationStatus,
} from '../types/tlc';
import {
  formatIndianCurrency,
  formatNumber,
  isClosedOrArchived,
  isRentalTab,
  primaryAmountForProperty,
} from './calculations';

export const AUTHORIZED_MASTER_SHEET_ID = '1GPHd1AB89yxf6CqvmGKvR68kVUxZ26Eh5xSWD4HE5-0';
export const TLC_WHATSAPP_NUMBER = '919766880099';

function norm(value: string | undefined | null): string {
  return (value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function buildPropertyDuplicateSignature(item: {
  propertyCode?: string;
  projectName?: string;
  unitNumber?: string;
  location?: string;
  tab?: InventoryTab;
  carpetAreaSqFt?: number;
}): { codeKey: string; compositeKey: string } {
  const codeKey = norm(item.propertyCode);
  const unitNorm = norm(item.unitNumber);
  const compositeKey = unitNorm
    ? `${norm(item.projectName)}|${unitNorm}|${norm(item.location)}|${item.tab ?? ''}`
    : `${norm(item.projectName)}|${norm(item.location)}|${item.tab ?? ''}|${Math.round(
        item.carpetAreaSqFt ?? 0
      )}`;
  return { codeKey, compositeKey };
}

export function findDuplicateProperty(
  candidate: PropertyItem,
  existing: PropertyItem[]
): PropertyItem | null {
  const candSig = buildPropertyDuplicateSignature(candidate);
  for (const item of existing) {
    if (item.id === candidate.id) continue;
    const itemSig = buildPropertyDuplicateSignature(item);
    if (candSig.codeKey && itemSig.codeKey && candSig.codeKey === itemSig.codeKey) {
      return item;
    }
    if (
      norm(candidate.unitNumber) &&
      norm(item.unitNumber) &&
      candSig.compositeKey === itemSig.compositeKey
    ) {
      return item;
    }
  }
  return null;
}

export interface DedupeImportResult {
  uniqueItems: PropertyItem[];
  duplicateCodes: string[];
  closedExcludedCount: number;
}

export function deduplicateIncomingProperties(
  incoming: PropertyItem[],
  existing: PropertyItem[]
): DedupeImportResult {
  const seenCodes = new Set<string>();
  const seenComposites = new Set<string>();

  for (const item of existing) {
    const sig = buildPropertyDuplicateSignature(item);
    if (sig.codeKey) seenCodes.add(sig.codeKey);
    if (norm(item.unitNumber)) seenComposites.add(sig.compositeKey);
  }

  const uniqueItems: PropertyItem[] = [];
  const duplicateCodes: string[] = [];
  let closedExcludedCount = 0;

  for (const cand of incoming) {
    if (isClosedOrArchived(cand)) {
      closedExcludedCount += 1;
      continue;
    }
    const sig = buildPropertyDuplicateSignature(cand);
    const isCodeDup = Boolean(sig.codeKey && seenCodes.has(sig.codeKey));
    const isUnitDup = Boolean(norm(cand.unitNumber) && seenComposites.has(sig.compositeKey));

    if (isCodeDup || isUnitDup) {
      duplicateCodes.push(cand.propertyCode || cand.projectName);
      continue;
    }

    if (sig.codeKey) seenCodes.add(sig.codeKey);
    if (norm(cand.unitNumber)) seenComposites.add(sig.compositeKey);
    uniqueItems.push(cand);
  }

  return { uniqueItems, duplicateCodes, closedExcludedCount };
}

export function isReverificationRequiredProperty(property: PropertyItem): boolean {
  if (property.archiveStatus === ArchiveStatus.ARCHIVED) return false;
  if (property.sourceMissingFromMasterSheet) return false;
  if (isClosedOrArchived(property)) return false;
  return property.verificationStatus !== VerificationStatus.VERIFIED;
}

export function isConfirmedAvailableProperty(property: PropertyItem): boolean {
  if (property.archiveStatus === ArchiveStatus.ARCHIVED) return false;
  if (property.sourceMissingFromMasterSheet) return false;
  if (isClosedOrArchived(property)) return false;
  if (property.verificationStatus !== VerificationStatus.VERIFIED) return false;
  if (property.approvalStatus && property.approvalStatus !== 'Approved') return false;
  return (
    property.availabilityStatus === AvailabilityStatus.AVAILABLE ||
    property.availabilityStatus === AvailabilityStatus.UNDER_NEGOTIATION ||
    property.availabilityStatus === AvailabilityStatus.ON_HOLD ||
    property.availabilityStatus === AvailabilityStatus.TOKEN_RECEIVED
  );
}

export function buildReverificationWhatsAppMessage(
  property: PropertyItem,
  requester: { name: string; role: string; company?: string },
  note?: string
): string {
  const isRental = isRentalTab(property.tab);
  const amount = primaryAmountForProperty(property);
  const priceLabel = amount > 0 ? formatIndianCurrency(amount, isRental) : 'Price on Request';
  const lastVerified = property.lastVerifiedDate?.trim() || 'Not Yet Verified';

  const lines = [
    'TLC Reverification Request',
    '--------------------------',
    `Property Code: ${property.propertyCode}`,
    `Project: ${property.projectName || 'Not Specified'}`,
    `Location: ${property.location}, Pune`,
    `Type / Transaction: ${property.propertyType || property.tab} (${isRental ? 'Lease / Rent' : property.transactionType || 'Sale'})`,
    `Area: ${formatNumber(property.carpetAreaSqFt)} sq.ft Carpet${property.builtUpAreaSqFt ? ` | ${formatNumber(property.builtUpAreaSqFt)} sq.ft Built-up` : ''}`,
    `Furnishing: ${property.furnishing || 'Not Specified'}`,
    `Asking ${isRental ? 'Rent' : 'Price'}: ${priceLabel}`,
    `Last Verification Date: ${lastVerified}`,
    `Current Status: Availability Requires Reconfirmation`,
    '',
    `Requested By: ${requester.name} (${requester.role}${requester.company ? ` - ${requester.company}` : ''})`,
  ];

  if (note?.trim()) {
    lines.push(`Broker Note: ${note.trim()}`);
  }

  lines.push('', 'Please reconfirm live availability, updated commercials, and confirm publication on theleasingcompany.in.');
  return lines.join('\n');
}

export function buildReverificationWhatsAppUrl(
  property: PropertyItem,
  requester: { name: string; role: string; company?: string },
  note?: string
): string {
  const text = buildReverificationWhatsAppMessage(property, requester, note);
  return `https://wa.me/${TLC_WHATSAPP_NUMBER}?text=${encodeURIComponent(text)}`;
}

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function mapAvailability(raw: string): AvailabilityStatus {
  const l = raw.trim().toLowerCase();
  if (l.includes('sold')) return AvailabilityStatus.SOLD;
  if (l.includes('leased') || l.includes('rented')) return AvailabilityStatus.LEASED;
  if (l.includes('withdrawn')) return AvailabilityStatus.WITHDRAWN;
  if (l.includes('not available') || l.includes('unavailable')) return AvailabilityStatus.NOT_AVAILABLE;
  if (l.includes('hold')) return AvailabilityStatus.ON_HOLD;
  if (l.includes('negotiation')) return AvailabilityStatus.UNDER_NEGOTIATION;
  if (l.includes('available')) return AvailabilityStatus.AVAILABLE;
  return AvailabilityStatus.NOT_CONFIRMED;
}

function mapTab(rawTab: string, tx: string): InventoryTab {
  const combined = `${rawTab} ${tx}`.toLowerCase();
  if (combined.includes('pre-leased') || combined.includes('pre leased')) return InventoryTab.PRE_LEASED;
  if (combined.includes('shop') && (combined.includes('sale') || combined.includes('out'))) {
    return InventoryTab.SHOP_OUTRIGHT;
  }
  if (combined.includes('shop') || combined.includes('retail') || combined.includes('showroom')) {
    return InventoryTab.SHOP_LEASE;
  }
  if (combined.includes('resi') && (combined.includes('sale') || combined.includes('resale'))) {
    return InventoryTab.RESIDENTIAL_RESALE;
  }
  if (combined.includes('resi') || combined.includes('bhk') || combined.includes('flat')) {
    return InventoryTab.RESIDENTIAL_RENT;
  }
  if (combined.includes('sale') || combined.includes('out')) {
    return InventoryTab.OFFICE_OUTRIGHT;
  }
  return InventoryTab.OFFICE_LEASE;
}

export function parseMasterSheetCsv(csvText: string): PropertyItem[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const headers = splitCsvLine(lines[0]).map((h) => h.toLowerCase());
  const findCol = (...needles: string[]) =>
    headers.findIndex((h) => needles.some((n) => h.includes(n)));

  const idxCode = findCol('code', 'id');
  const idxProject = findCol('project', 'building');
  const idxLocation = findCol('location', 'locality', 'area name');
  const idxUnit = findCol('unit', 'office no', 'flat');
  const idxCarpet = findCol('carpet');
  const idxBua = findCol('built', 'bua', 'chargeable');
  const idxRent = findCol('rent');
  const idxPrice = findCol('price', 'sale', 'asking');
  const idxFurnishing = findCol('furnish');
  const idxType = findCol('type', 'category');
  const idxTx = findCol('transaction', 'deal');
  const idxAvail = findCol('availab', 'status');
  const idxLastVer = findCol('verified date', 'last verif');
  const idxOwner = findCol('owner name', 'owner');
  const idxPhone = findCol('phone', 'mobile', 'contact');
  const idxSource = findCol('source', 'broker');

  const today = new Date().toISOString().slice(0, 10);
  const parsed: PropertyItem[] = [];

  for (let i = 1; i < lines.length; i += 1) {
    const cols = splitCsvLine(lines[i]);
    const get = (idx: number) => (idx >= 0 && idx < cols.length ? cols[idx] : '');

    const projectName = get(idxProject);
    const location = get(idxLocation);
    if (!projectName && !location) continue;

    const rawCode = get(idxCode) || `MS-${String(i).padStart(3, '0')}`;
    const rawType = get(idxType) || 'Office';
    const rawTx = get(idxTx) || 'Lease';
    const tab = mapTab(rawType, rawTx);
    const rental = isRentalTab(tab);

    const carpet = Number(get(idxCarpet).replace(/[^0-9.]/g, '')) || 0;
    const buaNum = Number(get(idxBua).replace(/[^0-9.]/g, '')) || 0;
    const rentNum = Number(get(idxRent).replace(/[^0-9.]/g, '')) || 0;
    const priceNum = Number(get(idxPrice).replace(/[^0-9.]/g, '')) || 0;
    const primaryAmt = rental ? rentNum || priceNum : priceNum || rentNum;

    const rawFurn = get(idxFurnishing).toLowerCase();
    const furnishing = rawFurn.includes('plug')
      ? FurnishingType.PLUG_AND_PLAY
      : rawFurn.includes('semi')
        ? FurnishingType.SEMI_FURNISHED
        : rawFurn.includes('furn')
          ? FurnishingType.FURNISHED
          : rawFurn.includes('warm')
            ? FurnishingType.WARM_SHELL
            : FurnishingType.BARE_SHELL;

    const avail = mapAvailability(get(idxAvail));

    parsed.push({
      id: `prop-ms-${rawCode.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${i}`,
      propertyCode: rawCode,
      dateAdded: today,
      tab,
      portfolio:
        tab === InventoryTab.RESIDENTIAL_RENT ||
        tab === InventoryTab.RESIDENTIAL_RESALE ||
        tab === InventoryTab.UNDER_CONSTRUCTION
          ? 'Residential'
          : 'Commercial',
      transactionType: rental ? 'Lease' : tab === InventoryTab.PRE_LEASED ? 'Pre-Leased Sale' : 'Sale',
      projectName: projectName || 'Master Sheet Listing',
      location: location || 'Pune',
      unitNumber: get(idxUnit) || '',
      floor: '',
      propertyType: rawType,
      subType: tab,
      carpetAreaSqFt: carpet,
      builtUpAreaSqFt: buaNum > 0 ? buaNum : null,
      priceOrRent: primaryAmt,
      priceSale: rental ? null : primaryAmt || null,
      rent: rental ? primaryAmt || null : null,
      deposit: null,
      roiPercent: null,
      possession: 'Immediate',
      furnishing,
      availabilityStatus:
        avail === AvailabilityStatus.AVAILABLE ? AvailabilityStatus.NOT_CONFIRMED : avail,
      verificationStatus: VerificationStatus.PENDING,
      archiveStatus: ArchiveStatus.ACTIVE,
      lastVerifiedDate: get(idxLastVer) || '',
      verifiedBy: '',
      ownerName: get(idxOwner) || 'TLC Owner Desk',
      ownerPhone: get(idxPhone) || '',
      source: get(idxSource) || `Master Sheet (${AUTHORIZED_MASTER_SHEET_ID.slice(0, 8)})`,
      remarks: 'Imported from authorized TLC Master Sheet for reverification',
      images: [],
      lastUpdated: today,
    });
  }

  return parsed;
}
