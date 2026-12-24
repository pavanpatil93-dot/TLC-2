import { CrmLead, InventoryTab, PropertyItem, StandardTransactionType } from '../types/tlc';
import { isClosedOrArchived, parseCurrencyInput, primaryAmountForProperty, resolveStandardTransactionType } from './calculations';
import { type CommercialAssetCategory, resolveCommercialAssetCategory } from './commercialCategories';
import { isPricePrivate } from './publicPrice';

export type LocationMatchType = 'EXACT' | 'NEARBY' | 'OTHER' | 'MISSING';

export const CANONICAL_PUNE_LOCATIONS = [
  'Kharadi',
  'Viman Nagar',
  'Kalyani Nagar',
  'Koregaon Park',
  'Koregaon Park Annexe',
  'Mundhwa',
  'Keshav Nagar',
  'Magarpatta',
  'Hadapsar',
  'Amanora',
  'Wagholi',
  'Yerawada',
  'Baner',
  'Balewadi',
  'Wakad',
  'Hinjewadi',
  'Aundh',
  'Shivajinagar',
  'Kothrud',
  'Camp',
  'Wadgaon Sheri',
  'PCMC',
  'Bundgarden',
  'Wakadewadi',
  'NIBM',
] as const;

const LOCATION_ALIASES: Record<string, string> = {
  kharadi: 'Kharadi',
  'eon it park': 'Kharadi',
  'upper kharadi': 'Kharadi',
  'kharadi bypass': 'Kharadi',
  'viman nagar': 'Viman Nagar',
  vimannagar: 'Viman Nagar',
  'kalyani nagar': 'Kalyani Nagar',
  kalyaninagar: 'Kalyani Nagar',
  'koregaon park': 'Koregaon Park',
  koreagaon: 'Koregaon Park',
  'koreagaon park': 'Koregaon Park',
  kp: 'Koregaon Park',
  'koregaon park annexe': 'Koregaon Park Annexe',
  'kp annexe': 'Koregaon Park Annexe',
  mundhwa: 'Mundhwa',
  'keshav nagar': 'Keshav Nagar',
  magarpatta: 'Magarpatta',
  'magarpatta city': 'Magarpatta',
  hadapsar: 'Hadapsar',
  amanora: 'Amanora',
  wagholi: 'Wagholi',
  yerawada: 'Yerawada',
  yerwada: 'Yerawada',
  baner: 'Baner',
  balewadi: 'Balewadi',
  wakad: 'Wakad',
  hinjewadi: 'Hinjewadi',
  aundh: 'Aundh',
  shivajinagar: 'Shivajinagar',
  'shivaji nagar': 'Shivajinagar',
  kothrud: 'Kothrud',
  camp: 'Camp',
  'mg road': 'Camp',
  'wadgaon sheri': 'Wadgaon Sheri',
  pcmc: 'PCMC',
  pimpri: 'PCMC',
  chinchwad: 'PCMC',
  bundgarden: 'Bundgarden',
  'bund garden': 'Bundgarden',
  wakadewadi: 'Wakadewadi',
  nibm: 'NIBM',
  chakan: 'Chakan MIDC',
  'chakan midc': 'Chakan MIDC',
  bhosari: 'Bhosari MIDC',
  'bhosari midc': 'Bhosari MIDC',
  talegaon: 'Talegaon MIDC',
  'talegaon midc': 'Talegaon MIDC',
  ranjangaon: 'Ranjangaon MIDC',
  'ranjangaon midc': 'Ranjangaon MIDC',
  pirangut: 'Pirangut',
  bavdhan: 'Bavdhan',
  pashan: 'Pashan',
  swargate: 'Swargate',
  'fc road': 'Shivajinagar',
  'jm road': 'Shivajinagar',
  'sb road': 'Shivajinagar',
  'senapati bapat': 'Shivajinagar',
  'dp road': 'Aundh',
  'balewadi high street': 'Balewadi',
  'solapur road': 'Hadapsar',
  'nagar road': 'Viman Nagar',
};

const ADJACENCY_MAP: Record<string, string[]> = {
  Kharadi: ['Viman Nagar', 'Wagholi', 'Wadgaon Sheri', 'Mundhwa', 'Kalyani Nagar', 'Magarpatta'],
  'Viman Nagar': ['Kharadi', 'Kalyani Nagar', 'Yerawada', 'Wadgaon Sheri'],
  'Kalyani Nagar': ['Viman Nagar', 'Koregaon Park', 'Yerawada', 'Kharadi', 'Mundhwa'],
  'Koregaon Park': ['Koregaon Park Annexe', 'Kalyani Nagar', 'Mundhwa', 'Camp', 'Bundgarden'],
  'Koregaon Park Annexe': ['Koregaon Park', 'Mundhwa', 'Kalyani Nagar', 'Kharadi'],
  Mundhwa: ['Koregaon Park', 'Koregaon Park Annexe', 'Kharadi', 'Keshav Nagar', 'Magarpatta'],
  'Keshav Nagar': ['Mundhwa', 'Kharadi', 'Magarpatta', 'Hadapsar'],
  Magarpatta: ['Hadapsar', 'Amanora', 'Mundhwa', 'Kharadi', 'Keshav Nagar'],
  Hadapsar: ['Magarpatta', 'Amanora', 'Keshav Nagar', 'NIBM'],
  Amanora: ['Magarpatta', 'Hadapsar', 'Kharadi'],
  Wagholi: ['Kharadi', 'Viman Nagar', 'Wadgaon Sheri', 'Ranjangaon MIDC'],
  Yerawada: ['Kalyani Nagar', 'Viman Nagar', 'Bundgarden', 'Camp'],
  'Wadgaon Sheri': ['Kharadi', 'Viman Nagar', 'Kalyani Nagar', 'Wagholi'],
  Baner: ['Balewadi', 'Aundh', 'Wakad', 'Pashan', 'Bavdhan'],
  Balewadi: ['Baner', 'Wakad', 'Hinjewadi'],
  Wakad: ['Balewadi', 'Hinjewadi', 'Baner', 'PCMC'],
  Hinjewadi: ['Wakad', 'Balewadi', 'Baner', 'Pirangut'],
  Aundh: ['Baner', 'Shivajinagar', 'Wakadewadi', 'Pashan'],
  Shivajinagar: ['Aundh', 'Wakadewadi', 'Camp', 'Kothrud', 'Bundgarden', 'Swargate'],
  Kothrud: ['Shivajinagar', 'Aundh', 'Baner', 'Bavdhan', 'Swargate'],
  Camp: ['Koregaon Park', 'Bundgarden', 'Shivajinagar', 'Yerawada', 'Swargate'],
  Bundgarden: ['Koregaon Park', 'Camp', 'Yerawada', 'Shivajinagar'],
  Wakadewadi: ['Shivajinagar', 'Aundh', 'PCMC'],
  PCMC: ['Wakad', 'Hinjewadi', 'Wakadewadi', 'Bhosari MIDC', 'Chakan MIDC', 'Talegaon MIDC'],
  NIBM: ['Hadapsar', 'Camp', 'Magarpatta', 'Swargate'],
  'Chakan MIDC': ['Bhosari MIDC', 'Talegaon MIDC', 'PCMC'],
  'Bhosari MIDC': ['PCMC', 'Chakan MIDC'],
  'Talegaon MIDC': ['Chakan MIDC', 'PCMC'],
  'Ranjangaon MIDC': ['Wagholi', 'Kharadi'],
  Pirangut: ['Hinjewadi', 'Bavdhan'],
  Bavdhan: ['Kothrud', 'Baner', 'Pashan', 'Pirangut'],
  Pashan: ['Baner', 'Aundh', 'Bavdhan'],
  Swargate: ['Shivajinagar', 'Camp', 'Kothrud', 'NIBM'],
};

const SORTED_LOCATION_ALIASES = Object.entries(LOCATION_ALIASES).sort(
  ([a], [b]) => b.length - a.length
);

function matchesLocationAlias(lowerText: string, alias: string): boolean {
  if (/^[a-z0-9\s]+$/.test(alias)) {
    const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
    return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'i').test(lowerText);
  }
  return lowerText.includes(alias);
}

function maskLocationAlias(lowerText: string, alias: string): string {
  if (/^[a-z0-9\s]+$/.test(alias)) {
    const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
    return lowerText.replace(new RegExp(`(^|[^a-z0-9])${escaped}(?=$|[^a-z0-9])`, 'gi'), '$1 ');
  }
  return lowerText.split(alias).join(' ');
}

export function canonicalizeLocation(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  const lower = trimmed.toLowerCase();
  if (LOCATION_ALIASES[lower]) return LOCATION_ALIASES[lower];
  for (const [alias, canonical] of SORTED_LOCATION_ALIASES) {
    if (matchesLocationAlias(lower, alias)) return canonical;
  }
  return trimmed;
}

export function getNearbyLocations(location: string): string[] {
  const canonical = canonicalizeLocation(location);
  return ADJACENCY_MAP[canonical] ?? [];
}

export function classifyLocationMatch(
  propertyLocation: string,
  targetLocations: string[],
  includeNearby = true
): LocationMatchType {
  if (!targetLocations.length) return 'EXACT';
  const propLoc = canonicalizeLocation(propertyLocation);
  if (!propLoc) return 'MISSING';

  const canonicalTargets = targetLocations.map(canonicalizeLocation).filter(Boolean);
  if (canonicalTargets.some((t) => t.toLowerCase() === propLoc.toLowerCase())) {
    return 'EXACT';
  }
  if (includeNearby) {
    const nearbySet = new Set(canonicalTargets.flatMap((t) => getNearbyLocations(t)));
    if (nearbySet.has(propLoc)) {
      return 'NEARBY';
    }
  }
  return 'OTHER';
}

export interface MatchBreakdown {
  property: PropertyItem;
  score: number; // 0 - 100
  locationMatch: LocationMatchType;
  reasons: string[];
  mismatchNotes: string[];
}

export interface ParsedRequirement {
  rawText: string;
  transaction: 'Lease' | 'Sale' | 'Pre-Leased' | 'Any';
  portfolio: 'Commercial' | 'Residential' | 'Any';
  assetClass: CommercialAssetCategory | null;
  locations: string[];
  targetAreaSqFt: number | null;
  targetBudget: number | null;
  furnishingHint: string | null;
}

function detectCommercialRequirementCategory(lower: string): CommercialAssetCategory | null {
  if (/\b(?:warehouse|godown|logistics(?:\s*park)?|cold\s*storage)\b|गोदाम|वेअरहाऊस/.test(lower)) {
    return 'Warehouse / Logistics';
  }
  if (/\b(?:industrial|gala|factory|shed|manufacturing|midc)\b|कारखाना|औद्योगिक/.test(lower)) {
    return 'Industrial';
  }
  if (/\b(?:commercial\s*(?:land|plot)|na\s*plot|land\s*parcel)\b|प्लॉट|जमीन|भूखंड/.test(lower)) {
    return 'Commercial Land';
  }
  if (/\b(?:hospitality|hotel|resort|guest\s*house|banquet)\b|होटल|हॉस्पिटॅलिटी/.test(lower)) {
    return 'Hospitality';
  }
  if (/\b(?:coworking|co-working|managed\s*office|flexible\s*workspace|flex\s*space|hot\s*desk)\b|को-?वर्किंग/.test(lower)) {
    return 'Coworking / Flexible Workspace';
  }
  if (/\b(?:food\s*(?:&|and)?\s*beverage|f\s*&\s*b|restaurant|cafe|cloud\s*kitchen|qsr|bakery)\b|रेस्टॉरंट|कॅफे/.test(lower)) {
    return 'Food & Beverage';
  }
  if (/\b(?:healthcare|wellness|clinic|hospital|diagnostic|dental|pharma)\b|क्लिनिक|हॉस्पिटल|दवाखाना/.test(lower)) {
    return 'Healthcare / Wellness';
  }
  if (/\b(?:education|institutional|school|college|coaching|training\s*cent(?:re|er)|academy)\b|शाळा|महाविद्यालय/.test(lower)) {
    return 'Education / Institutional';
  }
  if (/\b(?:specialized\s*commercial|data\s*cent(?:re|er)|r\s*&\s*d\s*lab|studio)\b/.test(lower)) {
    return 'Specialized Commercial';
  }
  if (/\b(?:commercial\s*building|commercial\s*development|entire\s*building|standalone\s*building|commercial\s*tower)\b/.test(lower)) {
    return 'Commercial Building / Development';
  }
  if (/\b(?:showroom|shop|retail|store|outlet|boutique)\b|दुकान|शोरूम/.test(lower)) {
    return 'Retail';
  }
  if (/\b(?:office|workstation|floorplate|it\s*park|corporate\s*office)\b|ऑफिस|कार्यालय/.test(lower)) {
    return 'Office';
  }
  if (/\b(?:plot|land|fsi)\b/.test(lower)) {
    return 'Commercial Land';
  }
  return null;
}

const DEVANAGARI_LOCATION_PATTERNS: Array<[RegExp, string]> = [
  [/खराडी/, 'Kharadi'],
  [/बाणेर|बानेर/, 'Baner'],
  [/हिंजवडी|हिंजेवाड़ी/, 'Hinjewadi'],
  [/विमान\s*नगर/, 'Viman Nagar'],
  [/कोरेगाव\s*पार्क/, 'Koregaon Park'],
  [/कल्याणी\s*नगर/, 'Kalyani Nagar'],
  [/मगरपट्टा/, 'Magarpatta'],
  [/हडपसर/, 'Hadapsar'],
  [/शिवाजीनगर/, 'Shivajinagar'],
  [/वाकड/, 'Wakad'],
  [/बालेवाडी/, 'Balewadi'],
  [/औंध/, 'Aundh'],
  [/चाकण/, 'Chakan MIDC'],
  [/भोसरी/, 'Bhosari MIDC'],
  [/तळेगाव/, 'Talegaon MIDC'],
  [/रांजणगाव/, 'Ranjangaon MIDC'],
  [/पिरंगुट/, 'Pirangut'],
  [/बावधन/, 'Bavdhan'],
  [/पाषाण/, 'Pashan'],
  [/स्वारगेट/, 'Swargate'],
];

function normalizeDevanagariDigitsLocal(input: string): string {
  const digits = '०१२३४५६७८९';
  return input.replace(/[०-९]/g, (d) => String(digits.indexOf(d)));
}

export function parseClientRequirementText(text: string): ParsedRequirement {
  const normalizedText = normalizeDevanagariDigitsLocal(text || '');
  const lower = normalizedText.toLowerCase();

  let transaction: 'Lease' | 'Sale' | 'Pre-Leased' | 'Any' = 'Any';
  if (/\b(?:pre[\s-]*leased|preleased|tenanted|lease\s+rental\s+discount)\b|रनिंग\s*टेनंट/.test(lower)) {
    transaction = 'Pre-Leased';
  } else if (/\b(lease|rent|rental|on rent|kiraye|bhadyane)\b|किराए|किराया|भाड्याने|भाडे/.test(lower)) {
    transaction = 'Lease';
  } else if (/\b(buy|sale|purchase|outright|resale|invest)\b|खरेदी|विकत|बिक्री/.test(lower)) {
    transaction = 'Sale';
  }

  let portfolio: 'Commercial' | 'Residential' | 'Any' = 'Any';
  if (
    transaction === 'Pre-Leased' ||
    /\b(office|shop|showroom|commercial|retail|workstation|floorplate|it park|coworking|co-working|warehouse|godown|logistics|industrial|gala|factory|shed|midc|land|plot|hospitality|hotel|resort|clinic|hospital|wellness|education|school|college|coaching|institute|restaurant|cafe|data center|studio|lab)\b|ऑफिस|कार्यालय|दुकान|गोदाम/.test(lower)
  ) {
    portfolio = 'Commercial';
  } else if (/\b(bhk|flat|apartment|villa|bungalow|residential|penthouse)\b/.test(lower)) {
    portfolio = 'Residential';
  }

  const assetClass = portfolio === 'Residential' ? null : detectCommercialRequirementCategory(lower);
  if (assetClass && portfolio === 'Any') {
    portfolio = 'Commercial';
  }
  const locationsSet = new Set<string>();
  let maskedLocationText = lower;
  for (const [alias, canonical] of SORTED_LOCATION_ALIASES) {
    if (matchesLocationAlias(maskedLocationText, alias)) {
      locationsSet.add(canonical);
      maskedLocationText = maskLocationAlias(maskedLocationText, alias);
    }
  }
  for (const [regex, canonical] of DEVANAGARI_LOCATION_PATTERNS) {
    if (regex.test(normalizedText)) {
      locationsSet.add(canonical);
    }
  }

  // Extract area (e.g., 1500-2500 sq ft midpoint, 1500 sq ft, 2500 sqft, 40 workstations -> ~40*55=2200 sq ft)
  let targetAreaSqFt: number | null = null;
  const areaRangeMatch = lower.match(/(\d[\d,]*)\s*(?:to|-|–)\s*(\d[\d,]*)\s*(?:sq\.?\s*ft|sqft|sft|चौरस\s*फूट|वर्ग\s*फुट)/);
  if (areaRangeMatch) {
    const minArea = Number(areaRangeMatch[1].replace(/,/g, ''));
    const maxArea = Number(areaRangeMatch[2].replace(/,/g, ''));
    if (Number.isFinite(minArea) && Number.isFinite(maxArea) && minArea > 0 && maxArea >= minArea) {
      targetAreaSqFt = Math.round((minArea + maxArea) / 2);
    }
  } else {
    const areaMatch = lower.match(/(\d[\d,]*)\s*(?:sq\.?\s*ft|sqft|sft|चौरस\s*फूट|वर्ग\s*फुट)/);
    if (areaMatch) {
      targetAreaSqFt = Number(areaMatch[1].replace(/,/g, ''));
    } else {
      const seatMatch = lower.match(/(\d+)\s*(?:seating|seats|workstations|pax|वर्कस्टेशन)/);
      if (seatMatch) {
        targetAreaSqFt = Number(seatMatch[1]) * 55;
      }
    }
  }

  // Extract budget (₹1.5 Lac, 1.5L, 2 Cr, 80k, 100000, ₹75,000, लाख, करोड़, कोटी)
  let targetBudget: number | null = null;
  const budgetMatch = lower.match(/(?:rs\.?|inr|₹)?\s*(\d+(?:\.\d+)?)\s*(crores?|cr\.?|lakhs?|lacs?|l|k|लाख|करोड़|कोटी)(?=$|[^a-z0-9\u0900-\u097F])(?!\s*(?:\/?\s*(?:per\s*)?(?:sq\.?\s*ft|sqft|sft|sf\b)))/);
  if (budgetMatch) {
    const unit = budgetMatch[2]
      .replace(/लाख/, 'lac')
      .replace(/करोड़|कोटी/, 'cr');
    targetBudget = parseCurrencyInput(`${budgetMatch[1]} ${unit}`);
  } else {
    const rawNumMatch =
      lower.match(/(?:budget|under|upto|up to|max|rent|rental|price)\s*(?:rs\.?|inr|₹)?\s*(\d[\d,]{3,11})(?!\d)(?!\s*(?:\/?\s*(?:per\s*)?(?:sq\.?\s*ft|sqft|sft|sf\b|ft\b)|years?|yrs?|months?|mths?|days?|seats?|ws\b|cabins?))/) ??
      lower.match(/(?:rs\.?|inr|₹)\s*(\d[\d,]{3,11})(?!\d)(?!\s*(?:\/?\s*(?:per\s*)?(?:sq\.?\s*ft|sqft|sft|sf\b|ft\b)|years?|yrs?|months?|mths?|days?|seats?|ws\b|cabins?))/);
    if (rawNumMatch) {
      const parsedRaw = Number(rawNumMatch[1].replace(/,/g, ''));
      if (Number.isFinite(parsedRaw) && parsedRaw >= 5000) {
        targetBudget = parsedRaw;
      }
    }
  }

  let furnishingHint: string | null = null;
  if (/\bplug\s*(?:&|and)\s*play\b/.test(lower)) furnishingHint = 'Plug & Play';
  else if (/\bsemi[\s-]*furnished\b/.test(lower)) furnishingHint = 'Semi-Furnished';
  else if (/\bunfurnished\b/.test(lower)) furnishingHint = 'Unfurnished';
  else if (/\bbare\s*shell\b/.test(lower)) furnishingHint = 'Bare Shell';
  else if (/\bwarm\s*shell\b/.test(lower)) furnishingHint = 'Warm Shell';
  else if (/\bfurnished\b/.test(lower)) furnishingHint = 'Furnished';

  return {
    rawText: text,
    transaction,
    portfolio,
    assetClass,
    locations: Array.from(locationsSet),
    targetAreaSqFt,
    targetBudget,
    furnishingHint,
  };
}

export function matchPropertiesForRequirement(
  properties: PropertyItem[],
  req: ParsedRequirement,
  tolerancePercent = 20,
  includeNearby = true
): MatchBreakdown[] {
  const results: MatchBreakdown[] = [];

  for (const prop of properties) {
    if (isClosedOrArchived(prop)) continue;

    // Portfolio filter if explicitly known
    if (req.portfolio !== 'Any' && prop.portfolio !== req.portfolio) continue;

    // Transaction filter if explicitly known
    const stdTx = resolveStandardTransactionType(prop.transactionType, prop.tab);
    const isPropLease =
      prop.tab === InventoryTab.OFFICE_LEASE ||
      prop.tab === InventoryTab.SHOP_LEASE ||
      prop.tab === InventoryTab.RESIDENTIAL_RENT ||
      stdTx === StandardTransactionType.LEASE;
    if (req.transaction === 'Pre-Leased' && stdTx !== StandardTransactionType.PRE_LEASED_SALE) continue;
    if (req.transaction === 'Lease' && !isPropLease) continue;
    if (req.transaction === 'Sale' && (isPropLease || stdTx === StandardTransactionType.PRE_LEASED_SALE)) continue;

    let score = 0;
    const reasons: string[] = [];
    const mismatchNotes: string[] = [];

    // 1. Price / Budget weight: 30 (never use private on-request prices for budget qualification)
    const pricePrivate = isPricePrivate(prop);
    const amount = pricePrivate ? 0 : primaryAmountForProperty(prop);
    if (req.targetBudget && req.targetBudget > 0 && amount > 0) {
      const ratio = amount / req.targetBudget;
      const maxAllowed = 1 + tolerancePercent / 100;
      if (ratio <= 1.0) {
        score += 30;
        reasons.push('Within target budget');
      } else if (ratio <= maxAllowed) {
        score += 20;
        reasons.push(`Within +${tolerancePercent}% flexibility`);
      } else if (ratio <= 1.4) {
        score += 8;
        mismatchNotes.push('Slightly above budget');
      } else {
        mismatchNotes.push('Over budget');
      }
    } else if (amount > 0) {
      score += 18;
    } else if (req.targetBudget && req.targetBudget > 0) {
      mismatchNotes.push(pricePrivate ? 'Price on request; verify commercial fit' : 'Asking price unverified; budget fit unknown');
    }

    // 2. Area / Size weight: 25
    if (req.targetAreaSqFt && req.targetAreaSqFt > 0 && prop.carpetAreaSqFt > 0) {
      const diffPct = Math.abs(prop.carpetAreaSqFt - req.targetAreaSqFt) / req.targetAreaSqFt;
      if (diffPct <= 0.15) {
        score += 25;
        reasons.push('Ideal carpet area match');
      } else if (diffPct <= Math.max(0.25, tolerancePercent / 100)) {
        score += 17;
        reasons.push('Close area match');
      } else if (diffPct <= 0.5) {
        score += 8;
        mismatchNotes.push('Area variance');
      } else {
        mismatchNotes.push('Area mismatch');
      }
    } else if (prop.carpetAreaSqFt > 0) {
      score += 15;
    }

    // 3. Location weight: 25
    const locMatch = classifyLocationMatch(prop.location, req.locations, includeNearby);
    if (req.locations.length === 0) {
      score += 20;
    } else if (locMatch === 'EXACT') {
      score += 25;
      reasons.push(`Exact micro-market: ${prop.location}`);
    } else if (locMatch === 'NEARBY') {
      score += 16;
      reasons.push(`Nearby belt: ${prop.location}`);
    } else {
      mismatchNotes.push(`Outside target belt (${prop.location})`);
    }

    // 4. Possession weight: 10
    const possession = typeof prop.possession === 'string' ? prop.possession.trim().toLowerCase() : '';
    if (possession.includes('immediate') || possession.includes('ready')) {
      score += 10;
      reasons.push('Ready / Immediate possession');
    } else if (possession) {
      score += 5;
    } else {
      mismatchNotes.push('Possession unknown');
    }

    // 5. Furnishing & Parking weight: 10
    if (req.furnishingHint) {
      const furnishing = typeof prop.furnishing === 'string' ? prop.furnishing.trim().toLowerCase() : '';
      if (furnishing.includes(req.furnishingHint.toLowerCase())) {
        score += 10;
        reasons.push(`Matches ${req.furnishingHint}`);
      } else if (furnishing) {
        score += 3;
      } else {
        mismatchNotes.push('Furnishing unknown');
      }
    } else {
      score += 8;
    }

    // 6. Commercial Asset Category fit (Q021 12-category alignment)
    if (req.assetClass) {
      const subCategory = resolveCommercialAssetCategory(prop.subType || '');
      const typeCategory = resolveCommercialAssetCategory(prop.propertyType || '');
      const tabCategory =
        prop.tab === InventoryTab.SHOP_LEASE || prop.tab === InventoryTab.SHOP_OUTRIGHT ? 'Retail' : null;
      const propCategory = subCategory ?? typeCategory ?? tabCategory;
      if (subCategory === req.assetClass || typeCategory === req.assetClass || tabCategory === req.assetClass) {
        score += 5;
        reasons.push(`Matches ${req.assetClass}`);
      } else if (propCategory !== null) {
        score = Math.max(0, score - 15);
        mismatchNotes.push(`Category is ${propCategory} vs requested ${req.assetClass}`);
      }
    }

    results.push({
      property: prop,
      score: Math.min(100, Math.round(score)),
      locationMatch: locMatch,
      reasons,
      mismatchNotes,
    });
  }

  return results.sort((a, b) => b.score - a.score);
}

export function matchPropertiesForLead(properties: PropertyItem[], lead: CrmLead): MatchBreakdown[] {
  const parsed = parseClientRequirementText(
    `${lead.requirement} ${lead.propertyType} ${lead.location} ${lead.budget} ${lead.notes}`
  );
  if (lead.budgetNumeric && lead.budgetNumeric > 0) {
    parsed.targetBudget = lead.budgetNumeric;
  }
  if (lead.carpetSqFt && lead.carpetSqFt > 0) {
    parsed.targetAreaSqFt = lead.carpetSqFt;
  }
  parsed.portfolio = lead.segment;
  if (lead.transaction === 'Pre-Leased') parsed.transaction = 'Pre-Leased';
  else if (lead.transaction === 'Lease') parsed.transaction = 'Lease';
  else parsed.transaction = 'Sale';

  const leadLocs = lead.location
    .split(/[;,]/)
    .map((s) => canonicalizeLocation(s))
    .filter(Boolean);
  if (leadLocs.length > 0) {
    parsed.locations = leadLocs;
  }

  // A pre-leased investment requirement must never shortlist vacant sale stock.
  const candidates = lead.transaction === 'Pre-Leased'
    ? properties.filter((property) =>
        resolveStandardTransactionType(property.transactionType, property.tab) === StandardTransactionType.PRE_LEASED_SALE
      )
    : properties;
  return matchPropertiesForRequirement(candidates, parsed, 25, true);
}

export const LEASE_BUDGET_PRESETS = [
  { label: 'Any', value: null },
  { label: '₹25k', value: 25_000 },
  { label: '₹50k', value: 50_000 },
  { label: '₹75k', value: 75_000 },
  { label: '₹1 Lac', value: 100_000 },
  { label: '₹1.5 Lac', value: 150_000 },
  { label: '₹2.5 Lac', value: 250_000 },
  { label: '₹5 Lac', value: 500_000 },
  { label: '₹10 Lac', value: 1_000_000 },
];

export const SALE_BUDGET_PRESETS = [
  { label: 'Any', value: null },
  { label: '₹75 Lac', value: 7_500_000 },
  { label: '₹1.5 Cr', value: 15_000_000 },
  { label: '₹3 Cr', value: 30_000_000 },
  { label: '₹5 Cr', value: 50_000_000 },
  { label: '₹10 Cr', value: 100_000_000 },
  { label: '₹20 Cr', value: 200_000_000 },
];

export const AREA_PRESETS = [
  { label: 'Any', min: null, max: null },
  { label: '< 500 sq.ft', min: null, max: 500 },
  { label: '500–1,500', min: 500, max: 1500 },
  { label: '1,500–5,000', min: 1500, max: 5000 },
  { label: '5,000+ sq.ft', min: 5000, max: null },
];
