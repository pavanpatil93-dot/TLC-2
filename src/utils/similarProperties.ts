import type { PropertyItem } from '../types/tlc.ts';
import { getPropertyFallbackUrl } from '../lib/fallbackMedia.ts';
import { isRentalTab, primaryAmountForProperty } from './calculations.ts';
import { normalizePuneLocality } from './marketPulse.ts';
import { isPricePrivate } from './publicPrice.ts';
import { buildPropertySeoPath, scrubSeoText } from './seoUrls.ts';

export type SimilarTransactionBucket = 'lease' | 'sale' | 'pre_leased' | 'other';
export type SimilarAssetBucket = 'office' | 'retail' | 'showroom' | 'warehouse' | 'other';

export const PUNE_CORRIDOR_ADJACENCY: Readonly<Record<string, readonly string[]>> = {
  Kharadi: ['Viman Nagar', 'Magarpatta', 'Hadapsar', 'Wagholi', 'Wadgaon Sheri', 'Kalyani Nagar'],
  'Viman Nagar': ['Kharadi', 'Kalyani Nagar', 'Yerawada', 'Wadgaon Sheri', 'Koregaon Park'],
  Magarpatta: ['Kharadi', 'Hadapsar', 'Mundhwa', 'Koregaon Park', 'Keshav Nagar'],
  Hadapsar: ['Magarpatta', 'Kharadi', 'Mundhwa', 'Keshav Nagar'],
  Wagholi: ['Kharadi', 'Viman Nagar', 'Wadgaon Sheri'],
  'Wadgaon Sheri': ['Kharadi', 'Viman Nagar', 'Kalyani Nagar', 'Wagholi'],
  Baner: ['Balewadi', 'Wakad', 'Aundh', 'Pashan', 'Hinjewadi'],
  Balewadi: ['Baner', 'Wakad', 'Aundh', 'Hinjewadi', 'Pashan'],
  Wakad: ['Baner', 'Balewadi', 'Hinjewadi', 'Tathawade', 'Aundh'],
  Aundh: ['Baner', 'Balewadi', 'Pashan', 'Shivajinagar', 'Wakad'],
  Pashan: ['Baner', 'Balewadi', 'Aundh', 'Bavdhan'],
  Hinjewadi: ['Wakad', 'Tathawade', 'Baner', 'Balewadi'],
  Tathawade: ['Hinjewadi', 'Wakad', 'Pimpri', 'Chinchwad'],
  'Koregaon Park': ['Kalyani Nagar', 'Bund Garden', 'Camp', 'Mundhwa', 'Yerawada'],
  'Kalyani Nagar': ['Koregaon Park', 'Viman Nagar', 'Yerawada', 'Wadgaon Sheri', 'Kharadi'],
  'Bund Garden': ['Koregaon Park', 'Camp', 'Yerawada', 'Shivajinagar'],
  Camp: ['Bund Garden', 'Koregaon Park', 'Shivajinagar', 'Hadapsar'],
  Yerawada: ['Kalyani Nagar', 'Viman Nagar', 'Bund Garden', 'Koregaon Park'],
  Mundhwa: ['Koregaon Park', 'Magarpatta', 'Hadapsar', 'Keshav Nagar'],
  'Keshav Nagar': ['Mundhwa', 'Magarpatta', 'Hadapsar', 'Kharadi'],
  Shivajinagar: ['Aundh', 'Bund Garden', 'Camp', 'Deccan'],
};

const INACTIVE_STATUS_RX =
  /\b(archived|leased|rented|sold|closed|withdrawn|inactive|deleted|rejected|draft|pending|unavailable|expired|held)\b/i;

export interface SimilarPropertyCandidate {
  id?: string;
  propertyCode?: string | null;
  projectName?: string | null;
  title?: string | null;
  location?: string | null;
  microMarket?: string | null;
  locality?: string | null;
  propertyType?: string | null;
  subType?: string | null;
  transactionType?: string | null;
  tab?: string | null;
  carpetAreaSqFt?: number | null;
  builtUpAreaSqFt?: number | null;
  areaSqft?: number | null;
  priceOrRent?: number | null;
  priceSale?: number | null;
  rentMonthly?: number | null;
  ratePerSqFt?: number | null;
  pricePerSqft?: number | null;
  priceInr?: number | null;
  furnishing?: string | null;
  status?: string | null;
  listingStatus?: string | null;
  approvalStatus?: string | null;
  visibility?: string | null;
  isPublic?: boolean | null;
  archived?: boolean | null;
  isArchived?: boolean | null;
  published?: boolean | null;
  pricePrivate?: boolean | null;
  isPricePrivate?: boolean | null;
  coverImageUrl?: string | null;
  imageUrl?: string | null;
  thumbnailUrl?: string | null;
  photos?: readonly string[] | null;
  media?: readonly { url?: string | null; type?: string | null; kind?: string | null; approved?: boolean | null }[] | null;
  // Strictly excluded from all returned recommendation payloads:
  ownerName?: unknown;
  ownerPhone?: unknown;
  unitNumber?: unknown;
  brokerPhone?: unknown;
  brokerName?: unknown;
  tenantBrandPrivate?: unknown;
  pocPhone?: unknown;
  pocName?: unknown;
  privateNotes?: unknown;
}

export interface SimilarPropertyRecommendation {
  id: string;
  propertyCode: string;
  title: string;
  locality: string;
  assetType: string;
  transactionBucket: SimilarTransactionBucket;
  isRental: boolean;
  carpetAreaSqFt: number;
  amount: number;
  psf: number;
  isPriceHidden: boolean;
  heroImageUrl: string;
  isFallbackImage: boolean;
  href: string;
  score: number;
  matchReason: string;
  matchTags: string[];
}

export function normalizeTransactionBucket(input: Pick<SimilarPropertyCandidate, 'transactionType' | 'tab'>): SimilarTransactionBucket {
  const combined = `${input.transactionType || ''} ${input.tab || ''}`.toLowerCase();
  if (/pre[\s\-]*leased|roi|yield/.test(combined)) return 'pre_leased';
  if (/sale|buy|resale|invest/.test(combined)) return 'sale';
  if (/lease|rent|cowork|managed/.test(combined)) return 'lease';
  return 'other';
}

export function normalizeAssetBucket(input: Pick<SimilarPropertyCandidate, 'propertyType' | 'subType'>): SimilarAssetBucket {
  const combined = `${input.propertyType || ''} ${input.subType || ''}`.toLowerCase();
  if (/showroom/.test(combined)) return 'showroom';
  if (/\bshop\b|retail|high\s*street|f&b|restaurant|cafe/.test(combined)) return 'retail';
  if (/warehouse|industrial|godown|logistics|cold\s*storage/.test(combined)) return 'warehouse';
  if (/office|cowork|managed|flex|it\s*park|commercial\s*space/.test(combined)) return 'office';
  return 'other';
}

function getEffectiveArea(item: SimilarPropertyCandidate): number {
  const carpet = Number(item.carpetAreaSqFt ?? 0);
  if (Number.isFinite(carpet) && carpet > 0) return carpet;
  const builtUp = Number(item.builtUpAreaSqFt ?? 0);
  if (Number.isFinite(builtUp) && builtUp > 0) return builtUp;
  const fallback = Number(item.areaSqft ?? 0);
  return Number.isFinite(fallback) && fallback > 0 ? fallback : 0;
}

function getNormalizedLocality(item: SimilarPropertyCandidate): string {
  const raw = item.microMarket || item.locality || item.location || '';
  return normalizePuneLocality(raw);
}

function areCorridorsAdjacent(a: string, b: string): boolean {
  if (!a || !b || a === b) return false;
  const aNeighbors = PUNE_CORRIDOR_ADJACENCY[a] || [];
  if (aNeighbors.includes(b)) return true;
  const bNeighbors = PUNE_CORRIDOR_ADJACENCY[b] || [];
  return bNeighbors.includes(a);
}

export function isEligiblePublicSimilarCandidate(item: SimilarPropertyCandidate): boolean {
  if (!item || !item.id) return false;
  if (item.archived === true || item.isArchived === true) return false;
  if (item.isPublic === false || item.published === false) return false;
  if (typeof item.visibility === 'string' && /private|internal|hidden|draft/i.test(item.visibility)) {
    return false;
  }
  const statusText = `${item.status || ''} ${item.listingStatus || ''} ${item.approvalStatus || ''}`.trim();
  if (statusText && INACTIVE_STATUS_RX.test(statusText)) {
    return false;
  }
  return true;
}

function resolveHeroImage(item: SimilarPropertyCandidate): { url: string; isFallback: boolean } {
  const directCandidates: (string | null | undefined)[] = [
    item.coverImageUrl,
    item.imageUrl,
    item.thumbnailUrl,
    ...(Array.isArray(item.photos) ? item.photos : []),
  ];
  if (Array.isArray(item.media)) {
    for (const m of item.media) {
      if (m && m.approved !== false && typeof m.url === 'string' && m.url.trim()) {
        directCandidates.push(m.url);
      }
    }
  }
  for (const candidate of directCandidates) {
    if (typeof candidate === 'string' && /^https?:\/\//i.test(candidate.trim())) {
      return { url: candidate.trim(), isFallback: false };
    }
    if (typeof candidate === 'string' && candidate.trim().startsWith('/fallbacks/')) {
      return { url: candidate.trim(), isFallback: true };
    }
  }
  return {
    url: getPropertyFallbackUrl({
      id: String(item.id || 'tlc'),
      propertyType: item.propertyType,
      subType: item.subType,
      tab: item.tab,
    }),
    isFallback: true,
  };
}

function computeDisplayAmountAndPsf(
  item: SimilarPropertyCandidate,
  txBucket: SimilarTransactionBucket,
  area: number
): { amount: number; psf: number; isRental: boolean; isPriceHidden: boolean } {
  const isPriceHidden = Boolean(
    item.pricePrivate ||
      item.isPricePrivate ||
      isPricePrivate(item as unknown as PropertyItem)
  );
  const isRental =
    txBucket === 'lease' ||
    (txBucket === 'other' && isRentalTab(String(item.tab || '') as PropertyItem['tab']));
  if (isPriceHidden) {
    return { amount: 0, psf: 0, isRental, isPriceHidden: true };
  }

  let amount = 0;
  try {
    amount = primaryAmountForProperty(item as unknown as PropertyItem);
  } catch {
    amount = 0;
  }
  if (!amount || amount <= 0) {
    amount = Number(
      isRental
        ? item.rentMonthly || item.priceOrRent || 0
        : item.priceSale || item.priceInr || item.priceOrRent || 0
    );
  }
  if (!Number.isFinite(amount) || amount < 0) amount = 0;

  let psf = Number(item.ratePerSqFt ?? item.pricePerSqft ?? 0);
  if ((!Number.isFinite(psf) || psf <= 0) && amount > 0 && area > 0) {
    psf = Math.round(amount / area);
  }
  if (!Number.isFinite(psf) || psf < 0) psf = 0;

  return { amount, psf, isRental, isPriceHidden: false };
}

function buildMatchReason(tags: {
  exactLocality: boolean;
  adjacentLocality: boolean;
  similarArea: boolean;
  sameAsset: boolean;
  sameTxn: boolean;
}): { matchReason: string; matchTags: string[] } {
  const matchTags: string[] = [];
  if (tags.exactLocality) matchTags.push('Same Hub');
  else if (tags.adjacentLocality) matchTags.push('Nearby Corridor');
  if (tags.similarArea) matchTags.push('Similar Size');
  if (tags.sameAsset && matchTags.length < 2) matchTags.push('Same Asset Class');
  if (tags.sameTxn && matchTags.length < 2) matchTags.push('Same Deal Type');

  const matchReason =
    matchTags.length > 0 ? matchTags.slice(0, 2).join(' • ') : 'Commercial Alternative';
  return { matchReason, matchTags };
}

/**
 * Deterministically scores and returns up to `limit` vault-safe similar active
 * public commercial properties for a given target property.
 *
 * Strictly strips all vault PII (`ownerPhone`, `ownerName`, `unitNumber`,
 * `brokerPhone`, `tenantBrandPrivate`, etc.) and excludes inactive/non-public records.
 */
export function findSimilarCommercialProperties(
  targetProperty: SimilarPropertyCandidate | null | undefined,
  allProperties: readonly SimilarPropertyCandidate[] | null | undefined,
  limit = 4
): SimilarPropertyRecommendation[] {
  if (!targetProperty || !Array.isArray(allProperties) || allProperties.length === 0) {
    return [];
  }
  const safeLimit = Math.max(0, Math.floor(limit));
  if (safeLimit === 0) return [];

  const targetId = String(targetProperty.id || '').trim();
  const targetCode = String(targetProperty.propertyCode || '').trim().toLowerCase();
  const targetTxn = normalizeTransactionBucket(targetProperty);
  const targetAsset = normalizeAssetBucket(targetProperty);
  const targetLocality = getNormalizedLocality(targetProperty);
  const targetArea = getEffectiveArea(targetProperty);

  const scored: SimilarPropertyRecommendation[] = [];

  for (const candidate of allProperties) {
    if (!isEligiblePublicSimilarCandidate(candidate)) continue;
    const candId = String(candidate.id || '').trim();
    const candCode = String(candidate.propertyCode || '').trim().toLowerCase();
    if (targetId && candId === targetId) continue;
    if (targetCode && candCode && candCode === targetCode) continue;

    const candTxn = normalizeTransactionBucket(candidate);
    const candAsset = normalizeAssetBucket(candidate);
    const candLocality = getNormalizedLocality(candidate);
    const candArea = getEffectiveArea(candidate);

    const sameTxn = targetTxn !== 'other' && candTxn === targetTxn;
    const sameAsset = targetAsset !== 'other' && candAsset === targetAsset;
    const exactLocality = Boolean(targetLocality && candLocality && targetLocality === candLocality);
    const adjacentLocality = !exactLocality && areCorridorsAdjacent(targetLocality, candLocality);

    let similarArea = false;
    if (targetArea > 0 && candArea > 0) {
      const ratioDiff = Math.abs(candArea - targetArea) / targetArea;
      similarArea = ratioDiff <= 0.35;
    }

    let score = 0;
    if (sameTxn) score += 35;
    if (sameAsset) score += 25;
    if (exactLocality) score += 25;
    else if (adjacentLocality) score += 15;
    if (similarArea) score += 15;

    // Require at least a minimal commercial match signal
    if (score <= 0) continue;

    const { matchReason, matchTags } = buildMatchReason({
      exactLocality,
      adjacentLocality,
      similarArea,
      sameAsset,
      sameTxn,
    });

    const { amount, psf, isRental, isPriceHidden } = computeDisplayAmountAndPsf(
      candidate,
      candTxn,
      candArea
    );
    const hero = resolveHeroImage(candidate);
    const rawTitle = scrubSeoText(candidate.projectName || candidate.title || candidate.propertyType || 'Commercial Space');
    const safeTitle = rawTitle || 'Commercial Space';
    const safeLocality = scrubSeoText(candLocality || candidate.location || 'Pune') || 'Pune';
    const safeAsset = scrubSeoText(candidate.propertyType || 'Commercial') || 'Commercial';
    const href = buildPropertySeoPath({
      id: candId,
      propertyCode: String(candidate.propertyCode || candId),
      projectName: safeTitle,
      propertyType: safeAsset,
      subType: candidate.subType ?? undefined,
      tab: (candidate.tab || (isRental ? 'Lease' : 'Sale')) as PropertyItem['tab'],
      transactionType: String(candidate.transactionType || (isRental ? 'lease' : 'sale')),
      location: safeLocality,
    });

    // Explicitly construct a brand-new vault-safe object (never spread candidate!)
    scored.push({
      id: candId,
      propertyCode: String(candidate.propertyCode || candId),
      title: safeTitle,
      locality: safeLocality,
      assetType: safeAsset,
      transactionBucket: candTxn,
      isRental,
      carpetAreaSqFt: Math.round(candArea),
      amount,
      psf,
      isPriceHidden,
      heroImageUrl: hero.url,
      isFallbackImage: hero.isFallback,
      href,
      score,
      matchReason,
      matchTags,
    });
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    // Tie-break by closer carpet area to target when available
    if (targetArea > 0 && a.carpetAreaSqFt > 0 && b.carpetAreaSqFt > 0) {
      const diffA = Math.abs(a.carpetAreaSqFt - targetArea);
      const diffB = Math.abs(b.carpetAreaSqFt - targetArea);
      if (diffA !== diffB) return diffA - diffB;
    }
    return a.id.localeCompare(b.id);
  });

  return scored.slice(0, safeLimit);
}
