import {
  computePuneMarketPulse,
  normalizePuneLocality,
  slugifyLocality,
  type MarketPulsePropertyInput,
} from './marketPulse';

export const DEFAULT_COMPARED_HUBS = ['Kharadi', 'Baner', 'Hinjewadi'] as const;

export const PUNE_COMPARE_HUB_OPTIONS = [
  'Kharadi',
  'Baner',
  'Hinjewadi',
  'Viman Nagar',
  'Magarpatta',
  'Kalyani Nagar',
  'Koregaon Park',
  'Wakad',
  'Balewadi',
  'Yerwada',
  'Hadapsar',
  'Shivajinagar',
  'Aundh',
  'Mundhwa',
  'Wagholi',
] as const;

export const QUICK_COMPARE_PRESETS: Array<{ label: string; hubs: string[] }> = [
  { label: 'Kharadi vs Baner vs Hinjewadi', hubs: ['Kharadi', 'Baner', 'Hinjewadi'] },
  { label: 'Viman Nagar vs Kalyani Nagar vs Magarpatta', hubs: ['Viman Nagar', 'Kalyani Nagar', 'Magarpatta'] },
  { label: 'Baner vs Wakad vs Balewadi', hubs: ['Baner', 'Wakad', 'Balewadi'] },
];

export interface CompareProjectInput {
  id?: string | null;
  officialName?: string | null;
  locality?: string | null;
  canonicalSlug?: string | null;
  subcategory?: string | null;
  category?: string | null;
  constructionStatus?: string | null;
  publicationState?: string | null;
  // Vault fields intentionally ignored
  ownerPhone?: unknown;
  ownerName?: unknown;
  pocPhone?: unknown;
}

export interface CompareTopProject {
  id: string;
  name: string;
  slug: string;
  href: string;
  badge: string;
}

export interface MicroMarketHubComparison {
  locality: string;
  localitySlug: string;
  leaseMedianPsf: number | null;
  leaseMinPsf: number | null;
  leaseMaxPsf: number | null;
  leaseCount: number;
  saleMedianPsf: number | null;
  saleMinPsf: number | null;
  saleMaxPsf: number | null;
  saleCount: number;
  totalActiveListings: number;
  totalAvailableSqft: number;
  assetBreakdown: {
    officeCount: number;
    retailShowroomCount: number;
    preLeasedCount: number;
  };
  topProjects: CompareTopProject[];
  isBestValue: boolean;
  isHighestSupply: boolean;
}

export interface MicroMarketComparisonResult {
  hubs: MicroMarketHubComparison[];
  bestValueSlug: string | null;
  highestSupplySlug: string | null;
  globalMaxLeasePsf: number;
  globalMaxSalePsf: number;
}

function isPropertyArchived(p: MarketPulsePropertyInput): boolean {
  if (p.archived === true) return true;
  if (p.isPublic === false) return true;
  const st = String(p.status || '').toLowerCase();
  return st === 'archived' || st === 'sold' || st === 'leased' || st === 'withdrawn';
}

function normalizeSelectedHubs(selectedLocalities?: readonly string[]): string[] {
  const source = Array.isArray(selectedLocalities) && selectedLocalities.length >= 2
    ? selectedLocalities
    : DEFAULT_COMPARED_HUBS;

  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of source) {
    const norm = normalizePuneLocality(raw);
    const slug = slugifyLocality(norm);
    if (!norm || !slug || seen.has(slug)) continue;
    seen.add(slug);
    out.push(norm);
    if (out.length >= 3) break;
  }

  return out.length >= 2 ? out : [...DEFAULT_COMPARED_HUBS];
}

export function parseHubsFromSearch(search: string): string[] {
  const raw = String(search || '').trim();
  if (!raw) return [...DEFAULT_COMPARED_HUBS];
  try {
    const params = new URLSearchParams(raw.startsWith('?') ? raw : `?${raw}`);
    const hubsParam = params.get('hubs');
    if (!hubsParam) return [...DEFAULT_COMPARED_HUBS];
    const parts = hubsParam
      .split(',')
      .map((s) => s.replace(/-/g, ' ').trim())
      .filter(Boolean);
    return normalizeSelectedHubs(parts);
  } catch {
    return [...DEFAULT_COMPARED_HUBS];
  }
}

export function buildCompareLocationsShareUrl(baseUrl: string, hubs: readonly string[]): string {
  const origin = String(baseUrl || 'https://www.theleasingcompany.in').replace(/\/+$/, '');
  const slugs = normalizeSelectedHubs(hubs).map((h) => slugifyLocality(h));
  return `${origin}/compare-locations?hubs=${encodeURIComponent(slugs.join(','))}`;
}

/**
 * Compares 2–3 Pune commercial micro-markets strictly using aggregated public
 * metrics and public project names/slugs (zero vault PII ever emitted).
 */
export function buildMicroMarketComparison(
  properties: readonly MarketPulsePropertyInput[],
  projects: readonly CompareProjectInput[],
  selectedLocalities: readonly string[] = DEFAULT_COMPARED_HUBS
): MicroMarketComparisonResult {
  const chosenHubs = normalizeSelectedHubs(selectedLocalities);
  const safeProps = Array.isArray(properties) ? properties.filter((p) => !isPropertyArchived(p)) : [];
  const safeProjects = Array.isArray(projects)
    ? projects.filter((pr) => {
        const pub = String(pr.publicationState || '').toLowerCase();
        return pub !== 'archived' && pub !== 'withdrawn' && pub !== 'draft';
      })
    : [];

  const leasePulse = computePuneMarketPulse(safeProps, { transactionType: 'lease', assetType: 'all' });
  const salePulse = computePuneMarketPulse(safeProps, { transactionType: 'sale', assetType: 'all' });
  const leaseBySlug = new Map(leasePulse.map((r) => [r.localitySlug, r]));
  const saleBySlug = new Map(salePulse.map((r) => [r.localitySlug, r]));

  const hubs: MicroMarketHubComparison[] = chosenHubs.map((locality) => {
    const localitySlug = slugifyLocality(locality);
    const leaseRow = leaseBySlug.get(localitySlug);
    const saleRow = saleBySlug.get(localitySlug);

    let totalActiveListings = 0;
    let totalAvailableSqft = 0;
    let officeCount = 0;
    let retailShowroomCount = 0;
    let preLeasedCount = 0;

    for (const p of safeProps) {
      const pLoc = normalizePuneLocality(p.locality || p.location || p.microMarket);
      if (slugifyLocality(pLoc) !== localitySlug) continue;
      totalActiveListings += 1;

      const area = Number(p.carpetAreaSqFt || p.builtUpAreaSqFt || p.areaSqft || 0);
      if (Number.isFinite(area) && area > 0) {
        totalAvailableSqft += Math.round(area);
      }

      const typeStr = String(p.propertyType || '').toLowerCase();
      const tabStr = String(p.tab || '').toLowerCase();
      if (tabStr.includes('pre-leased') || tabStr.includes('pre_leased')) {
        preLeasedCount += 1;
      } else if (/shop|retail|showroom|f&b|food/i.test(typeStr)) {
        retailShowroomCount += 1;
      } else {
        officeCount += 1;
      }
    }

    const matchingProjects: CompareTopProject[] = [];
    for (const pr of safeProjects) {
      const prLoc = normalizePuneLocality(pr.locality);
      if (slugifyLocality(prLoc) !== localitySlug) continue;
      const name = String(pr.officialName || '').trim();
      if (!name) continue;
      const id = String(pr.id || name).trim();
      const slug = String(pr.canonicalSlug || id).trim();
      matchingProjects.push({
        id,
        name,
        slug,
        href: `/projects/${encodeURIComponent(slug)}`,
        badge: String(pr.subcategory || pr.category || pr.constructionStatus || 'Commercial').trim(),
      });
      if (matchingProjects.length >= 3) break;
    }

    return {
      locality,
      localitySlug,
      leaseMedianPsf: leaseRow ? leaseRow.medianPsf : null,
      leaseMinPsf: leaseRow ? leaseRow.minPsf : null,
      leaseMaxPsf: leaseRow ? leaseRow.maxPsf : null,
      leaseCount: leaseRow ? leaseRow.count : 0,
      saleMedianPsf: saleRow ? saleRow.medianPsf : null,
      saleMinPsf: saleRow ? saleRow.minPsf : null,
      saleMaxPsf: saleRow ? saleRow.maxPsf : null,
      saleCount: saleRow ? saleRow.count : 0,
      totalActiveListings,
      totalAvailableSqft,
      assetBreakdown: {
        officeCount,
        retailShowroomCount,
        preLeasedCount,
      },
      topProjects: matchingProjects,
      isBestValue: false,
      isHighestSupply: false,
    };
  });

  // Determine Best Value (lowest positive median lease PSF)
  let bestValueSlug: string | null = null;
  let lowestMedian = Infinity;
  for (const h of hubs) {
    if (h.leaseMedianPsf !== null && h.leaseMedianPsf > 0 && h.leaseMedianPsf < lowestMedian) {
      lowestMedian = h.leaseMedianPsf;
      bestValueSlug = h.localitySlug;
    }
  }

  // Determine Highest Supply (most active listings)
  let highestSupplySlug: string | null = null;
  let maxListings = 0;
  for (const h of hubs) {
    if (h.totalActiveListings > maxListings) {
      maxListings = h.totalActiveListings;
      highestSupplySlug = h.localitySlug;
    }
  }

  for (const h of hubs) {
    h.isBestValue = Boolean(bestValueSlug && h.localitySlug === bestValueSlug);
    h.isHighestSupply = Boolean(highestSupplySlug && h.localitySlug === highestSupplySlug);
  }

  const globalMaxLeasePsf = hubs.reduce((m, h) => Math.max(m, h.leaseMaxPsf ?? 0), 0);
  const globalMaxSalePsf = hubs.reduce((m, h) => Math.max(m, h.saleMaxPsf ?? 0), 0);

  return {
    hubs,
    bestValueSlug,
    highestSupplySlug,
    globalMaxLeasePsf,
    globalMaxSalePsf,
  };
}
