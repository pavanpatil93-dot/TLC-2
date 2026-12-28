import { normalizePuneLocality } from './marketPulse.js';

export type MatcherTransactionType = 'lease' | 'sale' | 'pre_leased';
export type MatcherAssetType = 'office' | 'retail' | 'showroom' | 'warehouse' | 'coworking';

export interface RequirementInput {
  transactionType: MatcherTransactionType;
  assetType: MatcherAssetType;
  localities: string[];
  minAreaSqft?: number | null;
  maxAreaSqft?: number | null;
  maxBudgetInr?: number | null;
  furnishing?: string | null;
}

export interface MatcherPropertyInput {
  id: string;
  propertyCode?: string | null;
  projectName?: string | null;
  location?: string | null;
  microMarket?: string | null;
  locality?: string | null;
  propertyType?: string | null;
  transactionType?: string | null;
  tab?: string | null;
  carpetAreaSqFt?: number | null;
  builtUpAreaSqFt?: number | null;
  areaSqft?: number | null;
  priceOrRent?: number | null;
  priceSale?: number | null;
  priceInr?: number | null;
  furnishing?: string | null;
  status?: string | null;
  isPublic?: boolean | null;
  archived?: boolean | null;
  urlPath?: string | null;
  // Explicitly ignored for vault privacy
  ownerName?: unknown;
  ownerPhone?: unknown;
  unitNumber?: unknown;
  brokerPhone?: unknown;
  tenantBrandPrivate?: unknown;
}

export interface MatchedPropertyResult {
  id: string;
  propertyCode: string;
  projectName: string;
  locality: string;
  propertyType: string;
  transactionType: MatcherTransactionType;
  areaSqft: number;
  priceInr: number;
  furnishing: string;
  score: number;
  reasons: string[];
  urlPath: string;
}

export const MATCHER_PUNE_LOCALITIES = [
  'Kharadi',
  'Baner',
  'Viman Nagar',
  'Hinjewadi',
  'Magarpatta',
  'Kalyani Nagar',
  'Koregaon Park',
  'Wakad',
  'Mundhwa',
] as const;

function scrubPhoneNumbers(text: string): string {
  return String(text || '')
    .replace(/(?:\+?91[\s\-]?)?[6-9]\d{4}[\s\-]?\d{5}\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function classifyPropertyAsset(propertyType?: string | null): MatcherAssetType | 'other' {
  const value = String(propertyType || '').toLowerCase();
  if (/coworking|managed|flex|business\s*center|serviced/.test(value)) return 'coworking';
  if (/showroom/.test(value)) return 'showroom';
  if (/retail|shop|high\s*street|f&b|food|cafe|restaurant/.test(value)) return 'retail';
  if (/warehouse|industrial|logistics|godown|factory|shed/.test(value)) return 'warehouse';
  if (/office|it\s*park|commercial\s*space/.test(value)) return 'office';
  return 'other';
}

function classifyPropertyTransaction(item: MatcherPropertyInput): MatcherTransactionType {
  const tx = `${item.transactionType || ''} ${item.tab || ''}`.toLowerCase();
  if (/pre[\s\-]*leased/.test(tx)) return 'pre_leased';
  if (/sale|buy|outright|resale|invest/.test(tx)) return 'sale';
  return 'lease';
}

function formatBudgetShort(amount: number, tx: MatcherTransactionType): string {
  if (!Number.isFinite(amount) || amount <= 0) return 'Flexible';
  if (amount >= 10_000_000) {
    return `₹${(amount / 10_000_000).toFixed(amount % 10_000_000 === 0 ? 0 : 2)} Cr`;
  }
  if (amount >= 100_000) {
    return `₹${(amount / 100_000).toFixed(amount % 100_000 === 0 ? 0 : 1)} Lac${tx === 'lease' ? '/mo' : ''}`;
  }
  return `₹${Math.round(amount).toLocaleString('en-IN')}${tx === 'lease' ? '/mo' : ''}`;
}

/**
 * Scores active public commercial properties against a 4-step user requirement.
 * Weights (total 100):
 * - Transaction match: 20 pts
 * - Asset type match: 20 pts
 * - Locality match: 25 pts
 * - Area match (±20% soft tolerance): 15 pts
 * - Budget match (±15% soft tolerance): 15 pts
 * - Furnishing match (optional): 5 pts
 */
export function matchPropertiesToRequirement(
  properties: readonly MatcherPropertyInput[],
  requirement: RequirementInput
): MatchedPropertyResult[] {
  const wantedLocalities = new Set(
    (requirement.localities || [])
      .map((loc) => normalizePuneLocality(loc).toLowerCase())
      .filter(Boolean)
  );
  const minArea = Number(requirement.minAreaSqft || 0);
  const maxArea = Number(requirement.maxAreaSqft || 0);
  const maxBudget = Number(requirement.maxBudgetInr || 0);
  const wantedFurnishing = String(requirement.furnishing || '').toLowerCase().trim();

  const results: MatchedPropertyResult[] = [];

  for (const prop of properties) {
    if (!prop || !prop.id || prop.archived === true || prop.isPublic === false) continue;
    const status = String(prop.status || '').toLowerCase();
    if (/archived|sold|leased\s*out|closed|draft|rejected|deleted/.test(status)) continue;

    const propTx = classifyPropertyTransaction(prop);
    const propAsset = classifyPropertyAsset(prop.propertyType);
    const locality = normalizePuneLocality(prop.microMarket || prop.locality || prop.location) || 'Pune';
    const areaSqft = Number(prop.carpetAreaSqFt || prop.areaSqft || prop.builtUpAreaSqFt || 0);
    const priceInr = Number(
      propTx === 'lease'
        ? prop.priceOrRent || prop.priceInr || 0
        : prop.priceSale || prop.priceInr || prop.priceOrRent || 0
    );
    const furnishing = scrubPhoneNumbers(String(prop.furnishing || ''));

    let score = 0;
    const reasons: string[] = [];

    // 1. Transaction (20 pts)
    if (propTx === requirement.transactionType) {
      score += 20;
    } else if (
      (requirement.transactionType === 'sale' && propTx === 'pre_leased') ||
      (requirement.transactionType === 'pre_leased' && propTx === 'sale')
    ) {
      score += 10;
    } else {
      // Strongly penalize mismatched lease vs sale
      continue;
    }

    // 2. Asset type (20 pts)
    if (propAsset === requirement.assetType) {
      score += 20;
      reasons.push('Asset Match');
    } else if (
      (requirement.assetType === 'retail' && propAsset === 'showroom') ||
      (requirement.assetType === 'showroom' && propAsset === 'retail') ||
      (requirement.assetType === 'office' && propAsset === 'coworking') ||
      (requirement.assetType === 'coworking' && propAsset === 'office')
    ) {
      score += 12;
      reasons.push('Similar Asset');
    } else {
      continue;
    }

    // 3. Locality (25 pts)
    if (wantedLocalities.size === 0) {
      score += 18;
    } else if (wantedLocalities.has(locality.toLowerCase())) {
      score += 25;
      reasons.push('Exact Locality');
    } else {
      score += 5;
    }

    // 4. Area with ±20% soft tolerance (15 pts)
    if (minArea > 0 || maxArea > 0) {
      if (areaSqft > 0) {
        const lower = minArea > 0 ? minArea : 0;
        const upper = maxArea > 0 ? maxArea : Infinity;
        const tolLower = lower * 0.8;
        const tolUpper = upper === Infinity ? Infinity : upper * 1.2;
        if (areaSqft >= lower && areaSqft <= upper) {
          score += 15;
          reasons.push('Area Match');
        } else if (areaSqft >= tolLower && areaSqft <= tolUpper) {
          score += 10;
          reasons.push('Near Area');
        }
      }
    } else {
      score += 12;
    }

    // 5. Budget with ±15% soft tolerance (15 pts)
    if (maxBudget > 0) {
      if (priceInr > 0) {
        if (priceInr <= maxBudget) {
          score += 15;
          reasons.push('Within Budget');
        } else if (priceInr <= maxBudget * 1.15) {
          score += 9;
          reasons.push('Near Budget');
        }
      }
    } else {
      score += 12;
    }

    // 6. Furnishing (5 pts)
    if (wantedFurnishing && wantedFurnishing !== 'any') {
      if (furnishing.toLowerCase().includes(wantedFurnishing)) {
        score += 5;
        reasons.push('Furnishing Match');
      }
    } else {
      score += 5;
    }

    const propertyCode = scrubPhoneNumbers(String(prop.propertyCode || prop.id));
    const projectName = scrubPhoneNumbers(String(prop.projectName || 'Commercial Space'));
    const safeUrlPath = prop.urlPath || `/property/${encodeURIComponent(propertyCode)}`;

    results.push({
      id: prop.id,
      propertyCode,
      projectName,
      locality,
      propertyType: scrubPhoneNumbers(String(prop.propertyType || requirement.assetType)),
      transactionType: propTx,
      areaSqft: Math.max(0, Math.round(areaSqft)),
      priceInr: Math.max(0, Math.round(priceInr)),
      furnishing: furnishing || 'Standard',
      score: Math.min(100, Math.max(0, score)),
      reasons: reasons.slice(0, 3),
      urlPath: safeUrlPath,
    });
  }

  results.sort((a, b) => b.score - a.score || a.areaSqft - b.areaSqft);
  return results.slice(0, 6);
}

/**
 * Generates a strictly vault-safe WhatsApp advisory brief summarizing the requirement and top matches.
 * Never includes owner/CP phone numbers, owner names, exact unit numbers, or private tenant names.
 */
export function buildRequirementWhatsAppBrief(
  requirement: RequirementInput,
  topMatches: readonly MatchedPropertyResult[]
): string {
  const txLabel =
    requirement.transactionType === 'pre_leased'
      ? 'Pre-Leased Investment'
      : requirement.transactionType === 'sale'
        ? 'Buy / Outright'
        : 'Lease';
  const locText =
    requirement.localities.length > 0
      ? requirement.localities.map(normalizePuneLocality).join(', ')
      : 'Pune (Flexible)';
  const areaText =
    requirement.minAreaSqft || requirement.maxAreaSqft
      ? `${(requirement.minAreaSqft || 0).toLocaleString('en-IN')} – ${
          requirement.maxAreaSqft ? requirement.maxAreaSqft.toLocaleString('en-IN') : 'Open'
        } sq.ft.`
      : 'Flexible Area';
  const budgetText = requirement.maxBudgetInr
    ? `Up to ${formatBudgetShort(requirement.maxBudgetInr, requirement.transactionType)}`
    : 'Flexible Budget';

  const lines = [
    '*TLC Commercial Requirement Brief*',
    `• Requirement: ${txLabel} (${requirement.assetType.toUpperCase()})`,
    `• Locations: ${locText}`,
    `• Carpet Area: ${areaText}`,
    `• Budget: ${budgetText}`,
  ];

  if (topMatches.length > 0) {
    lines.push('', `*Top Matches (${topMatches.length}):*`);
    topMatches.slice(0, 4).forEach((m, idx) => {
      lines.push(
        `${idx + 1}. ${scrubPhoneNumbers(m.projectName)} — ${m.locality} (${m.score}% match) · ${m.areaSqft.toLocaleString('en-IN')} sq.ft. · https://www.theleasingcompany.in${m.urlPath}`
      );
    });
  } else {
    lines.push('', 'Please share matching off-market verified options.');
  }

  return lines.join('\n');
}
