import type { PropertyItem } from '../types/tlc.ts';
import { getPropertyFallbackUrl } from '../lib/fallbackMedia.ts';
import { isRentalTab, primaryAmountForProperty } from './calculations.ts';
import { normalizePuneLocality } from './marketPulse.ts';
import { isPricePrivate } from './publicPrice.ts';
import { buildPropertySeoPath, scrubSeoText } from './seoUrls.ts';

export type RollupTransactionFilter = 'all' | 'lease' | 'sale' | 'pre_leased';

export interface ProjectRollupProjectInput {
  id?: string | null;
  officialName?: string | null;
  name?: string | null;
  projectName?: string | null;
  locality?: string | null;
  microMarket?: string | null;
  location?: string | null;
  canonicalSlug?: string | null;
}

export interface ProjectRollupPropertyInput {
  id?: string;
  propertyCode?: string | null;
  projectId?: string | null;
  project_id?: string | null;
  projectName?: string | null;
  title?: string | null;
  location?: string | null;
  microMarket?: string | null;
  locality?: string | null;
  propertyType?: string | null;
  subType?: string | null;
  transactionType?: string | null;
  tab?: string | null;
  furnishing?: string | null;
  carpetAreaSqFt?: number | null;
  builtUpAreaSqFt?: number | null;
  areaSqft?: number | null;
  priceOrRent?: number | null;
  priceSale?: number | null;
  rentMonthly?: number | null;
  ratePerSqFt?: number | null;
  pricePerSqft?: number | null;
  priceInr?: number | null;
  status?: string | null;
  listingStatus?: string | null;
  approvalStatus?: string | null;
  visibility?: string | null;
  isPublic?: boolean | null;
  published?: boolean | null;
  archived?: boolean | null;
  isArchived?: boolean | null;
  pricePrivate?: boolean | null;
  isPricePrivate?: boolean | null;
  updatedAt?: string | null;
  updated_at?: string | null;
  createdAt?: string | null;
  created_at?: string | null;
  coverImageUrl?: string | null;
  imageUrl?: string | null;
  thumbnailUrl?: string | null;
  photos?: readonly string[] | null;
  media?: readonly { url?: string | null; approved?: boolean | null }[] | null;
  // Strictly excluded from all public rollup objects:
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

export interface NumericRange {
  min: number;
  max: number;
}

export interface ProjectRollupListing {
  id: string;
  propertyCode: string;
  title: string;
  locality: string;
  assetType: string;
  furnishing: string;
  transactionBucket: Exclude<RollupTransactionFilter, 'all'>;
  isRental: boolean;
  carpetAreaSqFt: number;
  amount: number;
  psf: number;
  isPriceHidden: boolean;
  heroImageUrl: string;
  isFallbackImage: boolean;
  href: string;
  updatedTimestamp: number;
}

export interface ProjectLiveInventoryRollupResult {
  activeProperties: ProjectRollupListing[];
  counts: {
    all: number;
    lease: number;
    sale: number;
    preLeased: number;
  };
  areaRangeSqft: NumericRange | null;
  leasePsfRange: NumericRange | null;
  salePsfRange: NumericRange | null;
}

const INACTIVE_STATUS_RX =
  /\b(archived|leased|rented|sold|closed|withdrawn|inactive|deleted|rejected|draft|pending|unavailable|expired|held)\b/i;

export function normalizeProjectMatchName(raw?: string | null): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/\b(pune|maharashtra|india|pvt|ltd|tower|phase|wing)\b/gi, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getEffectiveArea(item: ProjectRollupPropertyInput): number {
  const carpet = Number(item.carpetAreaSqFt ?? 0);
  if (Number.isFinite(carpet) && carpet > 0) return carpet;
  const builtUp = Number(item.builtUpAreaSqFt ?? 0);
  if (Number.isFinite(builtUp) && builtUp > 0) return builtUp;
  const fallback = Number(item.areaSqft ?? 0);
  return Number.isFinite(fallback) && fallback > 0 ? fallback : 0;
}

function classifyTransaction(
  item: ProjectRollupPropertyInput
): Exclude<RollupTransactionFilter, 'all'> {
  const combined = `${item.transactionType || ''} ${item.tab || ''}`.toLowerCase();
  if (/pre[\s\-_]*leased|roi|yield/.test(combined)) return 'pre_leased';
  if (/sale|buy|resale|invest/.test(combined)) return 'sale';
  return 'lease';
}

function isEligiblePublicListing(item: ProjectRollupPropertyInput): boolean {
  if (!item || !item.id) return false;
  if (item.archived === true || item.isArchived === true) return false;
  if (item.isPublic === false || item.published === false) return false;
  if (
    typeof item.visibility === 'string' &&
    /private|internal|hidden|draft/i.test(item.visibility)
  ) {
    return false;
  }
  const statusText = `${item.status || ''} ${item.listingStatus || ''} ${item.approvalStatus || ''}`.trim();
  if (statusText && INACTIVE_STATUS_RX.test(statusText)) {
    return false;
  }
  return true;
}

function matchesProject(
  project: ProjectRollupProjectInput,
  candidate: ProjectRollupPropertyInput
): boolean {
  const projId = String(project.id || '').trim().toLowerCase();
  const candProjId = String(candidate.projectId || candidate.project_id || '').trim().toLowerCase();
  if (projId && candProjId && projId === candProjId) {
    return true;
  }

  const projNameNorm = normalizeProjectMatchName(
    project.officialName || project.name || project.projectName
  );
  const candNameNorm = normalizeProjectMatchName(candidate.projectName || candidate.title);
  if (!projNameNorm || !candNameNorm) return false;

  const namesMatch =
    projNameNorm === candNameNorm ||
    (projNameNorm.length >= 6 && candNameNorm.includes(projNameNorm)) ||
    (candNameNorm.length >= 6 && projNameNorm.includes(candNameNorm));
  if (!namesMatch) return false;

  const projLocality = normalizePuneLocality(
    project.locality || project.microMarket || project.location || ''
  );
  const candLocality = normalizePuneLocality(
    candidate.microMarket || candidate.locality || candidate.location || ''
  );
  if (projLocality && candLocality) {
    return projLocality.toLowerCase() === candLocality.toLowerCase();
  }
  return true;
}

function resolveHeroImage(item: ProjectRollupPropertyInput): { url: string; isFallback: boolean } {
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

function computeRange(values: number[]): NumericRange | null {
  const valid = values.filter((v) => Number.isFinite(v) && v > 0);
  if (valid.length === 0) return null;
  return {
    min: Math.min(...valid),
    max: Math.max(...valid),
  };
}

function parseTimestamp(item: ProjectRollupPropertyInput): number {
  const raw = item.updatedAt || item.updated_at || item.createdAt || item.created_at;
  if (!raw) return 0;
  const parsed = Date.parse(String(raw));
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Computes a live, vault-safe building-level inventory rollup for a commercial project.
 * Strictly strips all private owner/broker/unit/tenant fields and excludes non-active listings.
 */
export function getProjectLiveInventoryRollup(
  project: ProjectRollupProjectInput | null | undefined,
  allProperties: readonly ProjectRollupPropertyInput[] | null | undefined
): ProjectLiveInventoryRollupResult {
  const empty: ProjectLiveInventoryRollupResult = {
    activeProperties: [],
    counts: { all: 0, lease: 0, sale: 0, preLeased: 0 },
    areaRangeSqft: null,
    leasePsfRange: null,
    salePsfRange: null,
  };
  if (!project || !Array.isArray(allProperties) || allProperties.length === 0) {
    return empty;
  }

  const seenIds = new Set<string>();
  const matched: ProjectRollupListing[] = [];
  const areas: number[] = [];
  const leasePsfs: number[] = [];
  const salePsfs: number[] = [];

  let leaseCount = 0;
  let saleCount = 0;
  let preLeasedCount = 0;

  for (const item of allProperties) {
    if (!isEligiblePublicListing(item)) continue;
    const id = String(item.id || '').trim();
    if (!id || seenIds.has(id)) continue;
    if (!matchesProject(project, item)) continue;
    seenIds.add(id);

    const txBucket = classifyTransaction(item);
    if (txBucket === 'lease') leaseCount += 1;
    else if (txBucket === 'sale') saleCount += 1;
    else preLeasedCount += 1;

    const area = Math.round(getEffectiveArea(item));
    if (area > 0) areas.push(area);

    const isPriceHidden = Boolean(
      item.pricePrivate ||
        item.isPricePrivate ||
        isPricePrivate(item as unknown as PropertyItem)
    );
    const isRental =
      txBucket === 'lease' || isRentalTab(String(item.tab || '') as PropertyItem['tab']);

    let amount = 0;
    let psf = 0;
    if (!isPriceHidden) {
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

      psf = Number(item.ratePerSqFt ?? item.pricePerSqft ?? 0);
      if ((!Number.isFinite(psf) || psf <= 0) && amount > 0 && area > 0) {
        psf = Math.round(amount / area);
      }
      if (!Number.isFinite(psf) || psf < 0) psf = 0;

      if (psf > 0) {
        if (txBucket === 'lease') leasePsfs.push(psf);
        else salePsfs.push(psf);
      }
    }

    const hero = resolveHeroImage(item);
    const safeTitle =
      scrubSeoText(item.projectName || project.officialName || item.title || item.propertyType || 'Commercial Space') ||
      'Commercial Space';
    const safeLocality =
      scrubSeoText(
        normalizePuneLocality(
          item.microMarket || item.locality || item.location || project.locality || ''
        )
      ) || 'Pune';
    const safeAsset = scrubSeoText(item.propertyType || 'Commercial') || 'Commercial';
    const safeFurnishing = scrubSeoText(item.furnishing || '') || 'Commercial';
    const href = buildPropertySeoPath({
      id,
      propertyCode: String(item.propertyCode || id),
      projectName: safeTitle,
      propertyType: safeAsset,
      subType: item.subType ?? undefined,
      tab: (item.tab || (isRental ? 'Lease' : 'Sale')) as PropertyItem['tab'],
      transactionType: String(item.transactionType || (isRental ? 'lease' : 'sale')),
      location: safeLocality,
    });

    // Construct a fresh vault-safe object (never spread raw item)
    matched.push({
      id,
      propertyCode: String(item.propertyCode || id),
      title: safeTitle,
      locality: safeLocality,
      assetType: safeAsset,
      furnishing: safeFurnishing,
      transactionBucket: txBucket,
      isRental,
      carpetAreaSqFt: area,
      amount,
      psf,
      isPriceHidden,
      heroImageUrl: hero.url,
      isFallbackImage: hero.isFallback,
      href,
      updatedTimestamp: parseTimestamp(item),
    });
  }

  matched.sort((a, b) => {
    if (b.updatedTimestamp !== a.updatedTimestamp) {
      return b.updatedTimestamp - a.updatedTimestamp;
    }
    const rentA = a.isPriceHidden || a.amount <= 0 ? Number.POSITIVE_INFINITY : a.amount;
    const rentB = b.isPriceHidden || b.amount <= 0 ? Number.POSITIVE_INFINITY : b.amount;
    if (rentA !== rentB) return rentA - rentB;
    return a.id.localeCompare(b.id);
  });

  return {
    activeProperties: matched,
    counts: {
      all: matched.length,
      lease: leaseCount,
      sale: saleCount,
      preLeased: preLeasedCount,
    },
    areaRangeSqft: computeRange(areas),
    leasePsfRange: computeRange(leasePsfs),
    salePsfRange: computeRange(salePsfs),
  };
}
