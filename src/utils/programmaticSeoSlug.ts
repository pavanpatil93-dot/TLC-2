import { normalizePuneLocality, slugifyLocality } from './marketPulse.js';

export type SeoAssetType = 'office' | 'retail' | 'showroom' | 'warehouse' | 'coworking' | null;
export type SeoTransactionType = 'lease' | 'sale' | 'pre_leased' | null;

export interface ProgrammaticCrossLink {
  label: string;
  href: string;
}

export interface ParsedProgrammaticSeoSlug {
  slug: string;
  canonicalPath: string;
  canonicalUrl: string;
  assetType: SeoAssetType;
  transactionType: SeoTransactionType;
  locality: string | null;
  furnishing: 'Furnished' | 'Warm Shell' | 'Bare Shell' | null;
  projectQuery: string | null;
  h1Title: string;
  metaTitle: string;
  metaDescription: string;
  crossLinks: ProgrammaticCrossLink[];
}

export interface ProgrammaticFilterItem {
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
  priceOrRent?: number | null;
  priceSale?: number | null;
  furnishing?: string | null;
  isPublic?: boolean | null;
  archived?: boolean | null;
  status?: string | null;
  // Intentionally excluded for strict vault privacy
  ownerName?: unknown;
  ownerPhone?: unknown;
  unitNumber?: unknown;
  brokerPhone?: unknown;
  tenantBrandPrivate?: unknown;
}

export const KNOWN_PUNE_SEO_LOCALITIES = [
  'Kharadi',
  'Baner',
  'Viman Nagar',
  'Hinjewadi',
  'Magarpatta',
  'Kalyani Nagar',
  'Koregaon Park',
  'Wakad',
  'Mundhwa',
  'Balewadi',
  'Hadapsar',
  'Aundh',
  'Shivajinagar',
  'Kothrud',
  'Pimple Saudagar',
  'Yerawada',
] as const;

const KNOWN_LOCALITY_PATTERNS: Array<{ pattern: RegExp; canonical: string }> = [
  { pattern: /(?:^|-)(viman-nagar|vimannagar)(?:$|-)/i, canonical: 'Viman Nagar' },
  { pattern: /(?:^|-)(kalyani-nagar|kalyaninagar)(?:$|-)/i, canonical: 'Kalyani Nagar' },
  { pattern: /(?:^|-)(koregaon-park|koregaonpark)(?:$|-)/i, canonical: 'Koregaon Park' },
  { pattern: /(?:^|-)(pimple-saudagar|pimplesaudagar)(?:$|-)/i, canonical: 'Pimple Saudagar' },
  { pattern: /(?:^|-)(hinjawadi|hinjewadi)(?:$|-)/i, canonical: 'Hinjewadi' },
  { pattern: /(?:^|-)(kharadi)(?:$|-)/i, canonical: 'Kharadi' },
  { pattern: /(?:^|-)(baner)(?:$|-)/i, canonical: 'Baner' },
  { pattern: /(?:^|-)(magarpatta)(?:$|-)/i, canonical: 'Magarpatta' },
  { pattern: /(?:^|-)(wakad)(?:$|-)/i, canonical: 'Wakad' },
  { pattern: /(?:^|-)(mundhwa)(?:$|-)/i, canonical: 'Mundhwa' },
  { pattern: /(?:^|-)(balewadi)(?:$|-)/i, canonical: 'Balewadi' },
  { pattern: /(?:^|-)(hadapsar)(?:$|-)/i, canonical: 'Hadapsar' },
  { pattern: /(?:^|-)(aundh)(?:$|-)/i, canonical: 'Aundh' },
  { pattern: /(?:^|-)(shivajinagar)(?:$|-)/i, canonical: 'Shivajinagar' },
  { pattern: /(?:^|-)(kothrud)(?:$|-)/i, canonical: 'Kothrud' },
  { pattern: /(?:^|-)(yerawada)(?:$|-)/i, canonical: 'Yerawada' },
];

const SITE_ORIGIN = 'https://www.theleasingcompany.in';

function scrubPhone(raw: string): string {
  return String(raw || '')
    .replace(/(?:\+?91[\s\-]?)?[6-9]\d{4}[\s\-]?\d{5}\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function titleCase(text: string): string {
  return text
    .split(/[\s\-]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
}

function assetLabel(assetType: SeoAssetType): string {
  switch (assetType) {
    case 'office':
      return 'Office Space';
    case 'showroom':
      return 'Showroom';
    case 'retail':
      return 'Retail Shop';
    case 'warehouse':
      return 'Warehouse / Industrial';
    case 'coworking':
      return 'Coworking Space';
    default:
      return 'Commercial Property';
  }
}

function txLabel(tx: SeoTransactionType): string {
  if (tx === 'pre_leased') return 'for Pre-Leased Sale';
  if (tx === 'sale') return 'for Sale';
  if (tx === 'lease') return 'for Lease';
  return 'for Lease & Sale';
}

function buildCrossLinks(
  assetType: SeoAssetType,
  tx: SeoTransactionType,
  locality: string | null
): ProgrammaticCrossLink[] {
  const txSlug = tx === 'sale' || tx === 'pre_leased' ? 'for-sale' : 'for-lease';
  const aSlug = assetType ? `${assetType}-space` : 'commercial-property';
  const links: ProgrammaticCrossLink[] = [];

  const neighbors = KNOWN_PUNE_SEO_LOCALITIES.filter(
    (l) => !locality || l.toLowerCase() !== locality.toLowerCase()
  ).slice(0, 2);

  for (const loc of neighbors) {
    links.push({
      label: `${assetLabel(assetType)} in ${loc}`,
      href: `/commercial/${aSlug}-${txSlug}-in-${slugifyLocality(loc)}-pune`,
    });
  }

  const altAsset: SeoAssetType = assetType === 'office' ? 'showroom' : 'office';
  const targetLoc = locality || 'Kharadi';
  links.push({
    label: `${assetLabel(altAsset)} in ${targetLoc}`,
    href: `/commercial/${altAsset === 'office' ? 'office-space' : 'showroom'}-${txSlug}-in-${slugifyLocality(targetLoc)}-pune`,
  });

  const altTxSlug = txSlug === 'for-lease' ? 'for-sale' : 'for-lease';
  links.push({
    label: `${assetLabel(assetType)} ${altTxSlug === 'for-sale' ? 'for Sale' : 'for Lease'} in ${targetLoc}`,
    href: `/commercial/${aSlug}-${altTxSlug}-in-${slugifyLocality(targetLoc)}-pune`,
  });

  return links.slice(0, 4);
}

/**
 * Parses a high-intent Pune commercial SEO slug at /commercial/:slug into structured filters
 * and vault-safe SEO metadata.
 */
export function parseProgrammaticCommercialSlug(rawSlug: string): ParsedProgrammaticSeoSlug {
  const cleanedSlug = String(rawSlug || '')
    .toLowerCase()
    .replace(/^\/+commercial\//, '')
    .replace(/^\/+|\/+$/g, '')
    .replace(/[^a-z0-9\-]/g, '');

  const isPreLeased = /(?:^|-)pre-leased(?:$|-)/.test(cleanedSlug);
  const transactionType: SeoTransactionType = isPreLeased
    ? 'pre_leased'
    : /(?:^|-)(for-sale|sale|buy|outright)(?:$|-)/.test(cleanedSlug)
      ? 'sale'
      : /(?:^|-)(for-lease|lease|for-rent|rent)(?:$|-)/.test(cleanedSlug)
        ? 'lease'
        : null;

  const assetType: SeoAssetType = /(?:^|-)(coworking|managed-office|flex)(?:$|-)/.test(cleanedSlug)
    ? 'coworking'
    : /(?:^|-)(showroom|showrooms)(?:$|-)/.test(cleanedSlug)
      ? 'showroom'
      : /(?:^|-)(retail|shop|shops)(?:$|-)/.test(cleanedSlug)
        ? 'retail'
        : /(?:^|-)(warehouse|industrial|logistics)(?:$|-)/.test(cleanedSlug)
          ? 'warehouse'
          : /(?:^|-)(office|offices)(?:$|-)/.test(cleanedSlug)
            ? 'office'
            : null;

  const furnishing: 'Furnished' | 'Warm Shell' | 'Bare Shell' | null =
    /(?:^|-)(furnished|fitted)(?:$|-)/.test(cleanedSlug)
      ? 'Furnished'
      : /(?:^|-)warm-shell(?:$|-)/.test(cleanedSlug)
        ? 'Warm Shell'
        : /(?:^|-)bare-shell(?:$|-)/.test(cleanedSlug)
          ? 'Bare Shell'
          : null;

  // Detect locality from known Pune list (normalizes Hinjawadi -> Hinjewadi, Vimannagar -> Viman Nagar)
  let locality: string | null = null;
  for (const entry of KNOWN_LOCALITY_PATTERNS) {
    if (entry.pattern.test(cleanedSlug)) {
      locality = entry.canonical;
      break;
    }
  }

  // Extract optional project name between "-in-" and the locality/pune suffix
  let projectQuery: string | null = null;
  const inIdx = cleanedSlug.indexOf('-in-');
  if (inIdx !== -1) {
    let tail = cleanedSlug.slice(inIdx + 4).replace(/-pune$/i, '').trim();
    if (locality) {
      const locSlug = slugifyLocality(locality);
      const locAlt = locality.toLowerCase() === 'hinjewadi' ? 'hinjawadi' : '';
      tail = tail
        .replace(new RegExp(`(?:-|^)${locSlug}$`, 'i'), '')
        .replace(locAlt ? new RegExp(`(?:-|^)${locAlt}$`, 'i') : /$^/, '')
        .replace(/-pune$/i, '')
        .replace(/^-+|-+$/g, '')
        .trim();
    }
    if (tail && tail.length >= 3) {
      projectQuery = scrubPhone(titleCase(tail));
    }
  }

  const normalizedLoc = locality ? normalizePuneLocality(locality) : null;
  const prefixParts: string[] = [];
  if (isPreLeased) prefixParts.push('Pre-Leased');
  if (furnishing) prefixParts.push(furnishing);
  prefixParts.push(assetLabel(assetType));

  const locationPhrase = projectQuery
    ? `${projectQuery}${normalizedLoc ? `, ${normalizedLoc}` : ''}, Pune`
    : normalizedLoc
      ? `${normalizedLoc}, Pune`
      : 'Pune';

  const h1Title = `${prefixParts.join(' ')} ${isPreLeased ? 'for Sale' : txLabel(transactionType)} in ${locationPhrase}`;
  const metaTitle = `${h1Title} | The Leasing Company`;
  const metaDescription = `Explore verified ${prefixParts.join(' ').toLowerCase()} options ${
    isPreLeased ? 'for pre-leased sale' : txLabel(transactionType).toLowerCase()
  } in ${locationPhrase}. Compare carpet area, PSF rates, and schedule a site visit on The Leasing Company.`;

  const canonicalPath = `/commercial/${cleanedSlug}`;

  return {
    slug: cleanedSlug,
    canonicalPath,
    canonicalUrl: `${SITE_ORIGIN}${canonicalPath}`,
    assetType,
    transactionType,
    locality: normalizedLoc,
    furnishing,
    projectQuery,
    h1Title,
    metaTitle,
    metaDescription,
    crossLinks: buildCrossLinks(assetType, transactionType, normalizedLoc),
  };
}

export function filterPropertiesForSeoSlug<T extends ProgrammaticFilterItem>(
  properties: readonly T[],
  parsed: ParsedProgrammaticSeoSlug
): T[] {
  const wantedLoc = parsed.locality ? normalizePuneLocality(parsed.locality).toLowerCase() : '';
  const wantedProj = parsed.projectQuery ? parsed.projectQuery.toLowerCase() : '';

  return properties.filter((prop) => {
    if (!prop || prop.archived === true || prop.isPublic === false) return false;
    const status = String(prop.status || '').toLowerCase();
    if (/archived|sold|leased\s*out|closed|draft|rejected|deleted/.test(status)) return false;

    if (parsed.transactionType) {
      const txText = `${prop.transactionType || ''} ${prop.tab || ''}`.toLowerCase();
      const isPre = /pre[\s\-]*leased/.test(txText);
      const isSale = !isPre && /sale|buy|outright|resale|invest/.test(txText);
      const isLease = !isPre && !isSale;
      if (parsed.transactionType === 'pre_leased' && !isPre) return false;
      if (parsed.transactionType === 'sale' && !isSale) return false;
      if (parsed.transactionType === 'lease' && !isLease) return false;
    }

    if (parsed.assetType) {
      const typeText = String(prop.propertyType || '').toLowerCase();
      if (parsed.assetType === 'office' && !/office|it\s*park|commercial\s*space/.test(typeText)) return false;
      if (parsed.assetType === 'showroom' && !/showroom/.test(typeText)) return false;
      if (parsed.assetType === 'retail' && !/retail|shop|f&b|food|cafe/.test(typeText)) return false;
      if (parsed.assetType === 'warehouse' && !/warehouse|industrial|logistics|godown|shed/.test(typeText)) return false;
      if (parsed.assetType === 'coworking' && !/coworking|flex|managed|serviced/.test(typeText)) return false;
    }

    if (wantedLoc) {
      const propLoc = normalizePuneLocality(prop.microMarket || prop.locality || prop.location).toLowerCase();
      if (propLoc !== wantedLoc && !propLoc.includes(wantedLoc)) return false;
    }

    if (parsed.furnishing) {
      const f = String(prop.furnishing || '').toLowerCase();
      if (!f.includes(parsed.furnishing.toLowerCase())) return false;
    }

    if (wantedProj) {
      const name = String(prop.projectName || '').toLowerCase();
      if (!name.includes(wantedProj)) return false;
    }

    return true;
  });
}

/**
 * Generates high-intent /commercial/:slug paths for sitemap.xml ONLY when backed by >= 1 live property.
 * Prevents Google Doorway / Soft 404 indexing of empty combinations.
 */
export function generateProgrammaticSitemapPaths(
  properties: readonly ProgrammaticFilterItem[]
): string[] {
  const validAssets: Array<{ key: SeoAssetType; slug: string }> = [
    { key: 'office', slug: 'office-space' },
    { key: 'showroom', slug: 'showroom' },
    { key: 'retail', slug: 'retail-shop' },
    { key: 'warehouse', slug: 'warehouse' },
    { key: 'coworking', slug: 'coworking-space' },
  ];
  const validTx: Array<{ key: SeoTransactionType; slug: string }> = [
    { key: 'lease', slug: 'for-lease' },
    { key: 'sale', slug: 'for-sale' },
    { key: 'pre_leased', slug: 'for-sale' },
  ];

  const out = new Set<string>();
  for (const loc of KNOWN_PUNE_SEO_LOCALITIES) {
    const locSlug = slugifyLocality(loc);
    for (const asset of validAssets) {
      for (const tx of validTx) {
        const slug =
          tx.key === 'pre_leased'
            ? `pre-leased-${asset.slug}-for-sale-in-${locSlug}-pune`
            : `${asset.slug}-${tx.slug}-in-${locSlug}-pune`;
        const parsed = parseProgrammaticCommercialSlug(slug);
        if (filterPropertiesForSeoSlug(properties, parsed).length >= 1) {
          out.add(parsed.canonicalPath);
        }
      }
    }
  }
  return Array.from(out);
}
