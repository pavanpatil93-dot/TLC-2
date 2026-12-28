export type MarketPulseTransaction = 'lease' | 'sale';
export type MarketPulseAssetFilter = 'all' | 'office' | 'retail';

export interface MarketPulsePropertyInput {
  id?: string;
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
  status?: string | null;
  isPublic?: boolean | null;
  archived?: boolean | null;
  // Intentionally ignored for strict vault privacy
  ownerName?: unknown;
  ownerPhone?: unknown;
  unitNumber?: unknown;
  brokerPhone?: unknown;
  tenantBrandPrivate?: unknown;
}

export interface MarketPulseRow {
  locality: string;
  localitySlug: string;
  count: number;
  minPsf: number;
  medianPsf: number;
  maxPsf: number;
  totalSqftAvailable: number;
  transactionType: MarketPulseTransaction;
  assetFilter: MarketPulseAssetFilter;
}

export interface MarketPulseOptions {
  transactionType: MarketPulseTransaction;
  assetType?: MarketPulseAssetFilter;
}

export const TOP_PUNE_MICRO_MARKETS = [
  'Kharadi',
  'Baner',
  'Viman Nagar',
  'Hinjewadi',
  'Magarpatta',
  'Kalyani Nagar',
  'Koregaon Park',
  'Wakad',
] as const;

const LOCALITY_ALIASES: Record<string, string> = {
  hinjawadi: 'Hinjewadi',
  hinjewadi: 'Hinjewadi',
  vimannagar: 'Viman Nagar',
  'viman nagar': 'Viman Nagar',
  kharadi: 'Kharadi',
  baner: 'Baner',
  magarpatta: 'Magarpatta',
  'magarpatta city': 'Magarpatta',
  'kalyani nagar': 'Kalyani Nagar',
  kalyaninagar: 'Kalyani Nagar',
  'koregaon park': 'Koregaon Park',
  koregaonpark: 'Koregaon Park',
  wakad: 'Wakad',
  hadapsar: 'Hadapsar',
  balewadi: 'Balewadi',
  yerawada: 'Yerawada',
  aundh: 'Aundh',
  shivajinagar: 'Shivajinagar',
  mundhwa: 'Mundhwa',
  wagholi: 'Wagholi',
  'wadgaon sheri': 'Wadgaon Sheri',
  'keshav nagar': 'Keshav Nagar',
};

export function normalizePuneLocality(raw?: string | null): string {
  const cleaned = String(raw || '')
    .replace(/\b(pune|maharashtra|india)\b/gi, '')
    .replace(/[,\-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  const key = cleaned.toLowerCase();
  if (LOCALITY_ALIASES[key]) return LOCALITY_ALIASES[key];
  // Check without spaces for compact variants like "Vimannagar" / "Kalyaninagar"
  const compact = key.replace(/\s+/g, '');
  if (LOCALITY_ALIASES[compact]) return LOCALITY_ALIASES[compact];
  return cleaned
    .split(' ')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}

export function slugifyLocality(locality: string): string {
  return String(locality || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function classifyAssetGroup(propertyType?: string | null): 'office' | 'retail' | 'other' {
  const value = String(propertyType || '').toLowerCase();
  if (/office|coworking|flex|it\s*park|business\s*center|commercial\s*space/.test(value)) {
    return 'office';
  }
  if (/retail|shop|showroom|high\s*street|f&b|food|cafe|restaurant/.test(value)) {
    return 'retail';
  }
  return 'other';
}

function isSaleProperty(item: MarketPulsePropertyInput): boolean {
  const tx = `${item.transactionType || ''} ${item.tab || ''}`.toLowerCase();
  if (/pre[\s\-]*leased/.test(tx)) return true;
  if (/sale|buy|outright|resale|invest/.test(tx)) return true;
  return false;
}

function isLeaseProperty(item: MarketPulsePropertyInput): boolean {
  const tx = `${item.transactionType || ''} ${item.tab || ''}`.toLowerCase();
  if (/pre[\s\-]*leased/.test(tx)) return false;
  if (/lease|rent|licensed|coworking|managed/.test(tx)) return true;
  return !isSaleProperty(item);
}

function computeMedian(sortedValues: number[]): number {
  const n = sortedValues.length;
  if (n === 0) return 0;
  const mid = Math.floor(n / 2);
  if (n % 2 === 1) return Math.round(sortedValues[mid]);
  return Math.round((sortedValues[mid - 1] + sortedValues[mid]) / 2);
}

/**
 * Aggregates live commercial PSF benchmarks across Pune micro-markets from active public inventory.
 * Strictly outputs locality-level aggregates only (no owner/CP contacts, unit numbers, or private names).
 */
export function computePuneMarketPulse(
  properties: readonly MarketPulsePropertyInput[],
  options: MarketPulseOptions
): MarketPulseRow[] {
  const transactionType = options.transactionType;
  const assetType: MarketPulseAssetFilter = options.assetType ?? 'all';
  const minBound = transactionType === 'lease' ? 10 : 1000;
  const maxBound = transactionType === 'lease' ? 1500 : 150000;

  const buckets = new Map<string, { psfs: number[]; totalSqft: number }>();

  for (const prop of properties) {
    if (!prop || prop.archived === true) continue;
    if (prop.isPublic === false) continue;
    const status = String(prop.status || '').toLowerCase();
    if (/archived|sold|leased\s*out|closed|draft|rejected|deleted/.test(status)) continue;

    if (transactionType === 'lease' && !isLeaseProperty(prop)) continue;
    if (transactionType === 'sale' && !isSaleProperty(prop)) continue;

    if (assetType !== 'all') {
      const group = classifyAssetGroup(prop.propertyType);
      if (group !== assetType) continue;
    }

    const locality = normalizePuneLocality(prop.microMarket || prop.locality || prop.location);
    if (!locality) continue;

    const area = Number(
      prop.carpetAreaSqFt || prop.areaSqft || prop.builtUpAreaSqFt || 0
    );
    const price = Number(
      transactionType === 'sale'
        ? prop.priceSale || prop.priceInr || prop.priceOrRent || 0
        : prop.priceOrRent || prop.priceInr || 0
    );
    if (!Number.isFinite(area) || area <= 0 || !Number.isFinite(price) || price <= 0) continue;

    const psf = price / area;
    if (!Number.isFinite(psf) || psf < minBound || psf > maxBound) continue;

    let bucket = buckets.get(locality);
    if (!bucket) {
      bucket = { psfs: [], totalSqft: 0 };
      buckets.set(locality, bucket);
    }
    bucket.psfs.push(psf);
    bucket.totalSqft += area;
  }

  const rows: MarketPulseRow[] = [];
  for (const [locality, bucket] of buckets.entries()) {
    const sorted = bucket.psfs.slice().sort((a, b) => a - b);
    rows.push({
      locality,
      localitySlug: slugifyLocality(locality),
      count: sorted.length,
      minPsf: Math.round(sorted[0]),
      medianPsf: computeMedian(sorted),
      maxPsf: Math.round(sorted[sorted.length - 1]),
      totalSqftAvailable: Math.round(bucket.totalSqft),
      transactionType,
      assetFilter: assetType,
    });
  }

  const topIndex = new Map<string, number>(
    TOP_PUNE_MICRO_MARKETS.map((name, idx) => [name.toLowerCase(), idx])
  );

  rows.sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count;
    const aRank = topIndex.get(a.locality.toLowerCase()) ?? 999;
    const bRank = topIndex.get(b.locality.toLowerCase()) ?? 999;
    if (aRank !== bRank) return aRank - bRank;
    return a.locality.localeCompare(b.locality);
  });

  return rows;
}
