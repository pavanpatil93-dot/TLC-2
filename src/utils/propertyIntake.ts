import {
  ArchiveStatus,
  AvailabilityStatus,
  FurnishingType,
  InventoryTab,
  PropertyItem,
  UserRole,
  VerificationStatus,
} from '../types/tlc';
import {
  TAB_METADATA,
  generateNextPropertyCode,
  isRentalTab,
  minimumRequiredMissingFields,
  parseCurrencyInput,
} from './calculations';
import { CANONICAL_PUNE_LOCATIONS } from './matching';

import { normalizeProjectNameKey } from './projectNameKey';

export interface DuplicateMatch {
  property: PropertyItem;
  reason: 'Exact Property Code' | 'Same Project, Unit & Category' | 'Similar Floor & Carpet Area';
  severity: 'blocking' | 'warning';
}

const CLOSED_DUPLICATE_STATUSES = new Set<AvailabilityStatus>([
  AvailabilityStatus.LEASED,
  AvailabilityStatus.SOLD,
  AvailabilityStatus.NOT_AVAILABLE,
  AvailabilityStatus.WITHDRAWN,
]);

function normUnit(raw: string | undefined): string {
  if (!raw) return '';
  const cleaned = raw
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\b(?:unit|office|shop|showroom|flat|suite|no\.?|number)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, '')
    .trim();
  return cleaned && cleaned !== 'na' && cleaned !== 'tbd' ? cleaned : '';
}

function normTower(raw: string | undefined): string {
  if (!raw) return '';
  return raw
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\b(?:tower|wing|block|building|bldg|phase)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, '')
    .trim();
}

function normFloor(raw: string | undefined): string {
  if (!raw) return '';
  const clean = raw
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\b(?:floor|flr|level|lvl)\b/g, ' ')
    .trim();
  if (!clean || clean === '-') return '';
  if (/^(?:g|gf|ground|0)$/.test(clean)) return 'ground';
  if (/^(?:lg|lgf|lower\s*ground)$/.test(clean)) return 'lower-ground';
  if (/^(?:ug|ugf|upper\s*ground)$/.test(clean)) return 'upper-ground';
  if (/^(?:m|mezz|mezzanine)$/.test(clean)) return 'mezzanine';
  const ordinal = clean.match(/^(\d{1,3})(?:st|nd|rd|th)?$/);
  return ordinal ? ordinal[1] : clean.replace(/[^a-z0-9]+/g, '');
}

export function findPotentialDuplicates(
  candidate: {
    id?: string;
    propertyCode: string;
    projectId?: string;
    projectName: string;
    location?: string;
    towerName?: string;
    unitNumber: string;
    floor: string;
    carpetAreaSqFt: number;
    tab: InventoryTab;
  },
  existing: PropertyItem[]
): DuplicateMatch[] {
  const codeLower = candidate.propertyCode.trim().toLowerCase();
  const projectKey = normalizeProjectNameKey(candidate.projectName);
  const locKey = normalizeProjectNameKey(candidate.location || '');
  const unitToken = normUnit(candidate.unitNumber);
  const towerToken = normTower(candidate.towerName);
  const floorToken = normFloor(candidate.floor);
  const matches: DuplicateMatch[] = [];

  for (const item of existing) {
    if (candidate.id && item.id === candidate.id) continue;

    if (codeLower && item.propertyCode.trim().toLowerCase() === codeLower) {
      matches.push({ property: item, reason: 'Exact Property Code', severity: 'blocking' });
      continue;
    }

    if (item.archiveStatus === ArchiveStatus.ARCHIVED || CLOSED_DUPLICATE_STATUSES.has(item.availabilityStatus)) {
      continue;
    }

    if (item.tab !== candidate.tab) continue;

    const candPid = candidate.projectId?.trim();
    const itemPid = item.projectId?.trim();
    let sameProject = false;
    if (candPid && itemPid) {
      sameProject = candPid === itemPid;
    } else if (projectKey) {
      const itemProjKey = normalizeProjectNameKey(item.projectName);
      const itemLocKey = normalizeProjectNameKey(item.location || '');
      const locCompatible = !locKey || !itemLocKey || locKey === itemLocKey;
      sameProject =
        locCompatible &&
        Boolean(itemProjKey) &&
        (itemProjKey === projectKey ||
          (projectKey.length >= 6 &&
            itemProjKey.length >= 6 &&
            (itemProjKey.includes(projectKey) || projectKey.includes(itemProjKey))));
    }

    if (!sameProject) continue;

    const itemTower = normTower(item.towerName);
    if (towerToken && itemTower && towerToken !== itemTower) continue;

    const itemUnit = normUnit(item.unitNumber);
    if (unitToken && itemUnit && itemUnit === unitToken) {
      matches.push({ property: item, reason: 'Same Project, Unit & Category', severity: 'blocking' });
      continue;
    }

    const itemFloor = normFloor(item.floor);
    if (
      candidate.carpetAreaSqFt > 0 &&
      item.carpetAreaSqFt > 0 &&
      Math.abs(item.carpetAreaSqFt - candidate.carpetAreaSqFt) / candidate.carpetAreaSqFt <= 0.05 &&
      (!floorToken || !itemFloor || itemFloor === floorToken)
    ) {
      matches.push({ property: item, reason: 'Similar Floor & Carpet Area', severity: 'warning' });
    }
  }

  matches.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'blocking' ? -1 : 1));
  return matches.slice(0, 5);
}

export interface ParsedWhatsAppDraft {
  tab: InventoryTab;
  projectName: string;
  location: string;
  unitNumber: string;
  floor: string;
  carpetAreaSqFt: string;
  builtUpAreaSqFt: string;
  amountStr: string;
  furnishing: FurnishingType;
  workstations: string;
  cabins: string;
  parking: string;
  bhk: string;
  ownerName: string;
  ownerPhone: string;
  source: string;
  remarks: string;
  detectedHighlights: string[];
}

export function parseWhatsAppPropertyText(rawText: string): ParsedWhatsAppDraft {
  const text = rawText.trim();
  const lower = text.toLowerCase();
  const highlights: string[] = [];

  // Category detection
  let tab = InventoryTab.OFFICE_LEASE;
  if (/\bpre[-\s]?leased\b|\broi\b|\btenant\b/i.test(text)) {
    tab = InventoryTab.PRE_LEASED;
  } else if (/\bunder\s*construction\b|\bnew\s*launch\b|\brera\b/i.test(text)) {
    tab = InventoryTab.UNDER_CONSTRUCTION;
  } else if (/\bbhk\b|\bflat\b|\bapartment\b|\bvilla\b|\bbungalow\b/i.test(text)) {
    tab = /\bsale\b|\bresale\b|\bcr\b/i.test(text) && !/\brent\b|\blease\b/i.test(text)
      ? InventoryTab.RESIDENTIAL_RESALE
      : InventoryTab.RESIDENTIAL_RENT;
  } else if (/\bshop\b|\bshowroom\b|\bretail\b|\brestaurant\b|\bcafe\b/i.test(text)) {
    tab = /\bsale\b|\boutright\b|\bbuy\b/i.test(text) && !/\brent\b|\blease\b/i.test(text)
      ? InventoryTab.SHOP_OUTRIGHT
      : InventoryTab.SHOP_LEASE;
  } else if (/\bsale\b|\boutright\b/i.test(text) && !/\brent\b|\blease\b/i.test(text)) {
    tab = InventoryTab.OFFICE_OUTRIGHT;
  }
  highlights.push(`Category: ${tab}`);

  // Location detection
  let location = 'Kharadi';
  for (const loc of CANONICAL_PUNE_LOCATIONS) {
    if (lower.includes(loc.toLowerCase())) {
      location = loc;
      highlights.push(`Location: ${loc}`);
      break;
    }
  }
  if (location === 'Kharadi' && /\bwtc\b|\beon\b/i.test(text)) {
    location = 'Kharadi';
    highlights.push('Location: Kharadi (WTC/EON)');
  }

  // Carpet / Built-up Area
  const carpetMatch = text.match(/(\d{3,6})\s*(?:sq\.?\s*ft\.?|sqft|sft)\s*(?:carpet|ca)?/i);
  const builtUpMatch = text.match(/(\d{3,6})\s*(?:sq\.?\s*ft\.?|sqft|sft)\s*(?:built[-\s]?up|bua|saleable)/i);
  const carpetAreaNum = carpetMatch ? Number(carpetMatch[1]) : 0;
  if (carpetAreaNum > 0) highlights.push(`Area: ${carpetAreaNum} sq.ft.`);

  // Floor & Unit
  const floorMatch = text.match(/(?:(\d{1,2}(?:st|nd|rd|th)?)\s*floor|\bfloor\s*(\d{1,2})\b)/i);
  const floor = floorMatch ? (floorMatch[1] || floorMatch[2] || '') : '';
  const unitMatch = text.match(/(?:unit|office|flat|shop)\s*(?:no\.?|#|:)?\s*([a-z0-9-]{2,10})/i);
  const unitNumber = unitMatch ? unitMatch[1] : '';

  // BHK
  const bhkMatch = text.match(/(\d(?:\.\d)?\s*bhk)/i);
  const bhk = bhkMatch ? bhkMatch[1].toUpperCase() : '';

  // Furnishing
  let furnishing = FurnishingType.BARE_SHELL;
  if (/plug\s*(?:&|and)\s*play/i.test(text)) furnishing = FurnishingType.PLUG_AND_PLAY;
  else if (/fully\s*furnished|\bfurnished\b/i.test(text)) furnishing = FurnishingType.FURNISHED;
  else if (/semi[-\s]?furnished/i.test(text)) furnishing = FurnishingType.SEMI_FURNISHED;
  else if (/warm\s*shell/i.test(text)) furnishing = FurnishingType.WARM_SHELL;
  else if (/unfurnished/i.test(text)) furnishing = FurnishingType.UNFURNISHED;

  // Workstations, Cabins, Parking
  const wsMatch = text.match(/(\d{1,4})\s*(?:ws|workstations?|seats?)/i);
  const cabinMatch = text.match(/(\d{1,2})\s*(?:cabins?|boss\s*cabins?)/i);
  const parkMatch = text.match(/(\d{1,2}\s*(?:covered\s*)?(?:car\s*)?parkings?|\d{1,2}\s*car\s*parks?)/i);

  // Price / Rent (including per sq.ft rate)
  let amountStr = '';
  const ratePsfMatch = text.match(/(?:rs\.?|₹|inr|@)?\s*(\d{2,5})\s*(?:\/?\s*(?:sq\.?\s*ft\.?|sqft|sft)|per\s*sq\.?\s*ft)/i);
  const totalBudgetMatch = text.match(/(?:rent|price|asking|budget|quote)[:\s-]*(?:rs\.?|₹|inr)?\s*([\d,.]+\s*(?:cr|crore|lac|lakh|l|k)?)/i);
  if (totalBudgetMatch) {
    const parsed = parseCurrencyInput(totalBudgetMatch[1]);
    if (parsed && parsed > 500) {
      amountStr = String(Math.round(parsed));
      highlights.push(`Amount: ₹${Math.round(parsed).toLocaleString('en-IN')}`);
    }
  }
  if (!amountStr && ratePsfMatch && carpetAreaNum > 0) {
    const rate = Number(ratePsfMatch[1]);
    if (rate > 15) {
      amountStr = String(Math.round(rate * carpetAreaNum));
      highlights.push(`Rate ₹${rate}/sq.ft. -> ₹${(rate * carpetAreaNum).toLocaleString('en-IN')}`);
    }
  }

  // Phone & Contact
  const phoneMatch = text.match(/(?:\+91[\s-]?)?([6-9]\d{9})\b/);
  const ownerPhone = phoneMatch ? phoneMatch[1] : '';
  const nameMatch = text.match(/(?:call|contact|owner|broker|mr\.?|ms\.?)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)/);
  const ownerName = nameMatch ? nameMatch[1].trim() : '';

  // Project name heuristic (phrases like "in WTC Kharadi" / "at Panchshil")
  let projectName = '';
  const projMatch = text.match(/(?:\bin\b|\bat\b)\s+([A-Za-z0-9][A-Za-z0-9\s&.-]{2,36}?)(?=,|\n|\.|$|\bfloor\b|\bkharadi\b|\bviman\b|\bbaner\b)/i);
  if (projMatch) {
    projectName = projMatch[1].trim();
  }

  const isBrokerHint = /\bbroker\b|\bcp\b|\bs2s\b|\bchannel\b/i.test(text);

  return {
    tab,
    projectName,
    location,
    unitNumber,
    floor,
    carpetAreaSqFt: carpetAreaNum ? String(carpetAreaNum) : '',
    builtUpAreaSqFt: builtUpMatch ? builtUpMatch[1] : '',
    amountStr,
    furnishing,
    workstations: wsMatch ? wsMatch[1] : '',
    cabins: cabinMatch ? cabinMatch[1] : '',
    parking: parkMatch ? parkMatch[1] : '',
    bhk,
    ownerName,
    ownerPhone,
    source: isBrokerHint ? 'Broker Intake' : 'WhatsApp Intake',
    remarks: text.slice(0, 320),
    detectedHighlights: highlights,
  };
}

export interface BulkCsvRowPreview {
  rowIndex: number;
  property: PropertyItem;
  missingFields: string[];
  duplicates: DuplicateMatch[];
  isValidForImport: boolean;
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function resolveTabFromString(raw: string): InventoryTab {
  const v = raw.trim().toLowerCase();
  if (v.includes('pre')) return InventoryTab.PRE_LEASED;
  if (v.includes('off') && (v.includes('out') || v.includes('sale'))) return InventoryTab.OFFICE_OUTRIGHT;
  if ((v.includes('shop') || v.includes('showroom') || v.includes('retail')) && (v.includes('out') || v.includes('sale'))) return InventoryTab.SHOP_OUTRIGHT;
  if (v.includes('shop') || v.includes('showroom') || v.includes('retail')) return InventoryTab.SHOP_LEASE;
  if (v.includes('resi') && (v.includes('sale') || v.includes('resale'))) return InventoryTab.RESIDENTIAL_RESALE;
  if (v.includes('resi') || v.includes('rent') && v.includes('flat')) return InventoryTab.RESIDENTIAL_RENT;
  if (v.includes('und') || v.includes('const')) return InventoryTab.UNDER_CONSTRUCTION;
  return InventoryTab.OFFICE_LEASE;
}

function resolveFurnishingFromString(raw: string): FurnishingType {
  const v = raw.trim().toLowerCase();
  if (v.includes('plug')) return FurnishingType.PLUG_AND_PLAY;
  if (v.includes('warm')) return FurnishingType.WARM_SHELL;
  if (v.includes('semi')) return FurnishingType.SEMI_FURNISHED;
  if (v.includes('furnished') && !v.includes('un')) return FurnishingType.FURNISHED;
  if (v.includes('unfurnished')) return FurnishingType.UNFURNISHED;
  return FurnishingType.BARE_SHELL;
}

export function parseBulkPropertyCsv(
  rawCsv: string,
  existing: PropertyItem[],
  submitter: { id: string; name: string; role: UserRole }
): BulkCsvRowPreview[] {
  const lines = rawCsv
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const delimiter = lines[0].includes('\t') ? '\t' : ',';
  const headers = splitCsvLine(lines[0], delimiter).map((h) => h.toLowerCase().trim());

  const idxOf = (...keys: string[]) =>
    headers.findIndex((h) => keys.some((k) => h.includes(k)));

  const iCode = idxOf('code', 'ref');
  const iTab = idxOf('category', 'tab', 'type');
  const iProject = idxOf('project', 'building', 'society');
  const iLocation = idxOf('location', 'micro');
  const iUnit = idxOf('unit', 'office', 'flat');
  const iFloor = idxOf('floor');
  const iCarpet = idxOf('carpet');
  const iBuiltUp = idxOf('built', 'saleable');
  const iAmount = idxOf('rent', 'price', 'amount', 'asking');
  const iFurnishing = idxOf('furnish');
  const iPossession = idxOf('possession');
  const iOwner = idxOf('owner', 'contact');
  const iPhone = idxOf('phone', 'mobile');
  const iSource = idxOf('source');
  const iRemarks = idxOf('remark', 'note');

  const today = new Date().toISOString().slice(0, 10);
  const workingPool = [...existing];
  const previews: BulkCsvRowPreview[] = [];

  for (let r = 1; r < lines.length; r += 1) {
    const cols = splitCsvLine(lines[r], delimiter);
    const get = (i: number) => (i >= 0 && i < cols.length ? cols[i].trim() : '');

    const tab = resolveTabFromString(get(iTab));
    const meta = TAB_METADATA[tab];
    const isRental = isRentalTab(tab);
    const rawCode = get(iCode);
    const propertyCode = rawCode || generateNextPropertyCode(tab, workingPool);
    const projectName = get(iProject);
    const location = get(iLocation);
    const carpetAreaSqFt = Number(get(iCarpet).replace(/[^\d.]/g, '')) || 0;
    const builtUpNum = Number(get(iBuiltUp).replace(/[^\d.]/g, ''));
    const builtUpAreaSqFt = builtUpNum > 0 ? builtUpNum : null;
    const amountParsed = parseCurrencyInput(get(iAmount)) ?? (Number(get(iAmount).replace(/[^\d.]/g, '')) || 0);

    const property: PropertyItem = {
      id: `bulk-${Date.now()}-${r}`,
      propertyCode: propertyCode.toUpperCase(),
      dateAdded: today,
      tab,
      portfolio: meta.portfolio,
      transactionType:
        tab === InventoryTab.PRE_LEASED
          ? 'Pre-Leased Sale'
          : isRental
            ? 'Lease'
            : 'Sale',
      projectName,
      location,
      unitNumber: get(iUnit),
      floor: get(iFloor),
      propertyType:
        meta.portfolio === 'Residential'
          ? 'Apartment'
          : tab === InventoryTab.SHOP_LEASE || tab === InventoryTab.SHOP_OUTRIGHT
            ? 'Showroom / Retail Shop'
            : 'Office',
      subType: tab,
      carpetAreaSqFt,
      builtUpAreaSqFt,
      priceOrRent: amountParsed,
      priceSale: isRental ? null : amountParsed,
      rent: isRental ? amountParsed : null,
      deposit: null,
      roiPercent: null,
      possession: get(iPossession),
      furnishing: resolveFurnishingFromString(get(iFurnishing)),
      availabilityStatus: AvailabilityStatus.NOT_CONFIRMED,
      verificationStatus: VerificationStatus.PENDING,
      archiveStatus: ArchiveStatus.ACTIVE,
      lastVerifiedDate: '',
      verifiedBy: submitter.name,
      ownerName: get(iOwner),
      ownerPhone: get(iPhone),
      source: get(iSource) || 'Bulk CSV Import',
      remarks: get(iRemarks),
      images: [],
      approvalStatus: 'Pending Review',
      submittedById: submitter.id,
      submittedByName: submitter.name,
      submittedByRole: submitter.role,
      lastUpdated: today,
    };

    const missingFields = minimumRequiredMissingFields(property);
    const duplicates = findPotentialDuplicates(property, workingPool);
    workingPool.push(property);

    previews.push({
      rowIndex: r + 1,
      property,
      missingFields,
      duplicates,
      isValidForImport: Boolean(meta.portfolio === 'Commercial' && /^(?:off(?:ice)?|shop|showroom|retail|pre\s*-?\s*leased)\b/i.test(get(iTab)) && !/\b(?:flat|apartment|residential|villa|bhk|warehouse|land|plot)\b/i.test(get(iTab)) && projectName.trim() && location.trim() && carpetAreaSqFt > 0 && amountParsed > 0),
    });
  }

  return previews;
}

export const SAMPLE_UPLOAD_CSV = [
  'Category,Project Name,Location,Unit,Floor,Carpet SqFt,Built-up SqFt,Monthly Rent or Price,Furnishing,Possession,Owner Name,Owner Phone,Source,Remarks',
  'Off Lease,World Trade Centre,Kharadi,,5th,2400,3200,228000,Furnished,Immediate,TLC Owner Desk,,Direct Owner,48 workstations 2 cabins 2 car parks',
  'Shop Lease,Nyati Empress,Viman Nagar,,Ground,1150,1550,185000,Warm Shell,Immediate,TLC Broker Desk,,Broker,High frontage showroom suitable for cafe/clinic',
  'Off Out,Example Commercial Building,Kharadi,,4th,600,850,9500000,Bare Shell,,Example Contact,,Direct Owner,Example sale record only',
].join('\n');

async function computeDataChecksum(input: string): Promise<string> {
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const encoded = new TextEncoder().encode(input);
      const digest = await crypto.subtle.digest('SHA-256', encoded);
      return Array.from(new Uint8Array(digest))
        .slice(0, 12)
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // Fall back to deterministic FNV-1a hash when subtle crypto is unavailable
  }
  let hash = 2166136261;
  const step = Math.max(1, Math.floor(input.length / 2048));
  for (let i = 0; i < input.length; i += step) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `fnv-${(hash >>> 0).toString(16)}-${input.length}`;
}

export function normalizeTenDigitMobile(raw: string): string {
  let digits = String(raw ?? '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  } else if (digits.length > 10 && digits.startsWith('91')) {
    digits = digits.slice(2, 12);
  }
  return digits.slice(0, 10);
}

export async function compressImageFileToDataUrl(
  file: File,
  maxDimension = 1920,
  quality = 0.82
): Promise<{
  url: string;
  sizeBytes: number;
  originalSizeBytes: number;
  width: number;
  height: number;
  checksum: string;
  format: 'webp' | 'jpeg';
}> {
  const validTypes = ['image/jpeg', 'image/png', 'image/webp'];
  if (!validTypes.includes(file.type)) {
    throw new Error(`Unsupported file type (${file.type || 'unknown'}). Use JPG, PNG, or WebP.`);
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error(`${file.name} exceeds 15 MB limit.`);
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Failed to read image file.'));
    };
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Corrupted or unreadable image file.'));
    el.src = rawDataUrl;
  });

  let width = img.width;
  let height = img.height;
  const needsResize = width > maxDimension || height > maxDimension;
  const needsCompression = file.size > 1024 * 1024 || needsResize;

  if (!needsCompression) {
    const checksum = await computeDataChecksum(rawDataUrl);
    return {
      url: rawDataUrl,
      sizeBytes: file.size,
      originalSizeBytes: file.size,
      width,
      height,
      checksum,
      format: file.type === 'image/webp' ? 'webp' : 'jpeg',
    };
  }

  if (needsResize) {
    if (width >= height) {
      height = Math.round((height * maxDimension) / width);
      width = maxDimension;
    } else {
      width = Math.round((width * maxDimension) / height);
      height = maxDimension;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    const checksum = await computeDataChecksum(rawDataUrl);
    return {
      url: rawDataUrl,
      sizeBytes: file.size,
      originalSizeBytes: file.size,
      width,
      height,
      checksum,
      format: 'jpeg',
    };
  }
  ctx.drawImage(img, 0, 0, width, height);

  // Prefer WebP for smaller payloads & faster mobile loading; fallback to JPEG automatically
  const webpAttempt = canvas.toDataURL('image/webp', quality);
  const useWebp = webpAttempt.startsWith('data:image/webp');
  const compressed = useWebp ? webpAttempt : canvas.toDataURL('image/jpeg', quality);
  const checksum = await computeDataChecksum(compressed);

  return {
    url: compressed,
    sizeBytes: Math.round((compressed.length * 3) / 4),
    originalSizeBytes: file.size,
    width,
    height,
    checksum,
    format: useWebp ? 'webp' : 'jpeg',
  };
}
