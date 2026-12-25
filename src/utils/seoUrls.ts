import type { DirectoryProject, InventoryTab, PropertyItem } from '../types/tlc.ts';

export const SEO_CANONICAL_ORIGIN = 'https://www.theleasingcompany.in';

const PLACEHOLDER_PATTERNS: readonly RegExp[] = [
  /\bphotograph\s+pending\b/gi,
  /\bproject\s+cover\s+pending\s+approval\b/gi,
  /\bpending\s+approval\b/gi,
  /\b0\s*-\s*0\s*sq\.?\s*ft\b/gi,
  /\bunknown\s+developer\b/gi,
  /\btlc\s+protected\s+owner\b/gi,
  /\bnot\s+recorded\b/gi,
  /\bundefined\b/gi,
  /\bnull\b/gi,
  /\bn\/a\b/gi,
];

/**
 * Scrubs placeholder tokens, phone numbers, and email addresses so public slugs
 * and SEO text never leak private contact information or broken placeholders.
 */
export function scrubSeoText(value: string | null | undefined): string {
  let out = String(value ?? '').trim();
  if (!out) return '';
  for (const rx of PLACEHOLDER_PATTERNS) {
    out = out.replace(rx, '');
  }
  out = out
    .replace(
      /(?<![A-Za-z0-9])(?:\+?91[\s.-]?)?(?:\(?0\d{2,4}\)?[\s.-]?)?(?:[6-9]\d{4}[\s.-]?\d{5}|[6-9]\d{2}[\s.-]?\d{3}[\s.-]?\d{4}|0\d{2,3}[\s.-]?\d{6,8})(?![A-Za-z0-9])/g,
      (match) => {
        const digits = match.replace(/\D/g, '');
        return digits.length >= 10 && digits.length <= 13 ? '' : match;
      }
    )
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '')
    .replace(/\s*[·|,]\s*(?=[·|,]|$)/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return out;
}

export function slugifySeoToken(input: string | null | undefined, maxLength = 96): string {
  return String(input ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLength)
    .replace(/-+$/g, '');
}

const KNOWN_PUNE_LOCATION_SLUGS = [
  'pimpri-chinchwad',
  'balewadi-high-street',
  'koregaon-park-annexe',
  'koregaon-park',
  'kalyani-nagar',
  'viman-nagar',
  'wadgaon-sheri',
  'vadgaon-sheri',
  'keshav-nagar',
  'magarpatta-city',
  'shivajinagar',
  'senapati-bapat-road',
  'fc-road',
  'jm-road',
  'mg-road',
  'bund-garden',
  'hinjawadi',
  'hinjewadi',
  'magarpatta',
  'kharadi',
  'balewadi',
  'mundhwa',
  'hadapsar',
  'yerawada',
  'wagholi',
  'baner',
  'wakad',
  'aundh',
  'nigdi',
  'ravet',
  'tathawade',
  'pimpri',
  'chinchwad',
  'bhosari',
  'chakan',
  'talawade',
  'pashan',
  'bavdhan',
  'kothrud',
  'karve-nagar',
  'deccan',
  'swargate',
  'bibwewadi',
  'wanowrie',
  'kondhwa',
  'nibm',
  'undri',
  'camp',
  'erandwane',
  'model-colony',
  'boat-club-road',
  'prabhat-road',
  'law-college-road',
  'satara-road',
  'sinhagad-road',
  'nagar-road',
  'solapur-road',
  'mumbai-bangalore-highway',
  'pcmc',
  'pune',
] as const;

const LOCATION_SLUG_ALIASES: Record<string, string> = {
  hinjewadi: 'hinjawadi',
  'kharadi-bypass': 'kharadi',
  'eon-kharadi': 'kharadi',
  'upper-kharadi': 'kharadi',
  'baner-road': 'baner',
  'magarpatta-city': 'magarpatta',
  'balewadi-high-street': 'balewadi',
  kp: 'koregaon-park',
  yerwada: 'yerawada',
  keshavnagar: 'keshav-nagar',
};

export function normalizeLocationSeoSlug(rawLocation: string | null | undefined, fallback = 'pune'): string {
  const scrubbed = scrubSeoText(rawLocation);
  let slug = slugifySeoToken(scrubbed, 48);
  if (!slug) return fallback;
  if (slug !== 'pune' && slug.endsWith('-pune')) {
    slug = slug.slice(0, -5).replace(/-+$/g, '');
  }
  if (!slug) return fallback;
  return LOCATION_SLUG_ALIASES[slug] || slug;
}

export type PropertySeoTransactionKind = 'lease' | 'sale' | 'pre-leased';

export function resolvePropertySeoTransaction(
  property: Pick<PropertyItem, 'tab' | 'transactionType' | 'propertyType'>
): PropertySeoTransactionKind {
  const tab = String(property.tab || '');
  const tx = String(property.transactionType || '');
  const pt = String(property.propertyType || '');
  if (
    tab === 'Pre - Leased' ||
    /pre[\s-]*leased/i.test(tx) ||
    /pre[\s-]*leased/i.test(pt)
  ) {
    return 'pre-leased';
  }
  if (
    tab === 'Off Lease' ||
    tab === 'Shop Lease' ||
    tab === 'Resi Rent'
  ) {
    return 'lease';
  }
  if (
    tab === 'Off Out' ||
    tab === 'Shop Out'
  ) {
    return 'sale';
  }
  if (/lease|rent/i.test(tx) && !/sale|outright|resale/i.test(tx)) {
    return 'lease';
  }
  return 'sale';
}

export function resolvePropertyTypeSeoSlug(
  property: Pick<PropertyItem, 'propertyType' | 'subType' | 'tab'>
): string {
  const rawType = scrubSeoText(property.propertyType)
    .replace(/^pre[\s-]*leased\s+/i, '')
    .trim();
  const lower = rawType.toLowerCase();

  if (/showroom/.test(lower)) return 'showroom';
  if (/retail\s*shop/.test(lower)) return 'retail-shop';
  if (/\bshop\b|\bretail\b/.test(lower)) return 'shop';
  if (/cowork|co-work|flex|managed\s*(?:office|workspace)/.test(lower)) return 'coworking-office';
  if (/\boffice\b/.test(lower)) return 'office';
  if (/warehouse|godown|logistics/.test(lower)) return 'warehouse';
  if (/industrial|factory|gala|shed/.test(lower)) return 'industrial';
  if (/commercial\s*building|\bbuilding\b|\bbts\b/.test(lower)) return 'commercial-building';
  if (/\bland\b|\bplot\b/.test(lower)) return 'commercial-plot';
  if (/hospitality|hotel|resort/.test(lower)) return 'hospitality';
  if (/food|beverage|f&b|restaurant|cafe/.test(lower)) return 'food-and-beverage';
  if (/healthcare|clinic|hospital|wellness/.test(lower)) return 'healthcare';
  if (/education|school|college|institute/.test(lower)) return 'education';

  if (rawType) {
    const cleaned = slugifySeoToken(rawType.replace(/\s+space$/i, ''), 36);
    if (cleaned) return cleaned;
  }

  const tab = String(property.tab || '');
  if (tab === 'Shop Lease' || tab === 'Shop Out') {
    return 'shop';
  }
  return 'office';
}

/**
 * Generates descriptive, SEO-friendly property slugs strictly from non-confidential fields:
 * - Lease: `{project-name}-{property-type}-for-lease-{location}-{property-code}`
 * - Sale: `{project-name}-{property-type}-for-sale-{location}-{property-code}`
 * - Pre-Leased: `{project-name}-pre-leased-{property-type}-{location}-{property-code}`
 *
 * Examples:
 * - `gera-imperium-alpha-office-for-lease-kharadi-tlc123`
 * - `world-trade-center-office-for-sale-kharadi-tlc124`
 * - `nyati-enthral-showroom-for-lease-kharadi-tlc125`
 * - `dnk-square-pre-leased-office-viman-nagar-tlc126`
 *
 * Never includes private unit numbers, owner names, phones, emails, or remarks.
 */
export function buildPropertySeoSlug(
  property: Pick<PropertyItem, 'id' | 'propertyCode' | 'projectName' | 'propertyType' | 'subType' | 'tab' | 'transactionType' | 'location'>
): string {
  const codeRaw = String(property.propertyCode || property.id || '').trim();
  const codeSlug = slugifySeoToken(codeRaw, 64) || 'listing';
  const projectSlug = slugifySeoToken(scrubSeoText(property.projectName), 56);
  const typeSlug = resolvePropertyTypeSeoSlug(property);
  const txKind = resolvePropertySeoTransaction(property);
  const locationSlug = normalizeLocationSeoSlug(property.location, 'pune');

  const typeAndTxSlug =
    txKind === 'pre-leased'
      ? `pre-leased-${typeSlug}`
      : `${typeSlug}-for-${txKind}`;

  return [projectSlug, typeAndTxSlug, locationSlug, codeSlug].filter(Boolean).join('-');
}

export function buildPropertySeoPath(
  property: Pick<PropertyItem, 'id' | 'propertyCode' | 'projectName' | 'propertyType' | 'subType' | 'tab' | 'transactionType' | 'location'>
): string {
  return `/property/${encodeURIComponent(buildPropertySeoSlug(property))}`;
}

function stripLeadingLocationFromTail(tail: string): string | null {
  const sortedLocations = [...KNOWN_PUNE_LOCATION_SLUGS].sort((a, b) => b.length - a.length);
  for (const loc of sortedLocations) {
    if (tail.startsWith(`${loc}-`) && tail.length > loc.length + 1) {
      return tail.slice(loc.length + 1);
    }
  }
  return null;
}

/**
 * Extracts ordered candidate `propertyCode` / `id` identifiers from either:
 * - A descriptive SEO slug (`gera-imperium-alpha-office-for-lease-kharadi-tlc123`)
 * - A hyphenated code SEO slug (`gera-imperium-alpha-office-for-lease-kharadi-cli-0068`)
 * - A legacy raw code or ID (`tlc123`, `cli-0068`, `TLC-KH-01`)
 */
export function extractPropertyCodeCandidates(rawSlugOrCode: string): string[] {
  const decoded = decodeURIComponent(String(rawSlugOrCode || '')).trim();
  if (!decoded) return [];
  const lower = decoded.toLowerCase();
  const slug = slugifySeoToken(lower, 180);

  const candidates: string[] = [];
  const push = (val: string | null | undefined) => {
    const v = String(val || '').trim().toLowerCase();
    if (v && !candidates.includes(v)) candidates.push(v);
  };

  // 1. Exact raw identifier (handles legacy /properties/cli-0068 or direct IDs)
  push(lower);
  if (slug && slug !== lower) push(slug);

  if (!slug) return candidates;

  // 2. Structural extraction after `-for-lease-`, `-for-sale-`, or `pre-leased-<type>-`
  const forTxMatch = slug.match(/(?:^|-)for-(?:lease|sale)-([a-z0-9-]+)$/);
  if (forTxMatch?.[1]) {
    const extracted = stripLeadingLocationFromTail(forTxMatch[1]);
    if (extracted) push(extracted);
  }

  const preLeasedIdx = slug.indexOf('pre-leased-');
  if (preLeasedIdx >= 0) {
    const afterPreLeased = slug.slice(preLeasedIdx + 'pre-leased-'.length);
    // Try stripping `<type>-<location>-`
    const tokens = afterPreLeased.split('-');
    for (let typeLen = 1; typeLen <= Math.min(3, tokens.length - 2); typeLen++) {
      const tail = tokens.slice(typeLen).join('-');
      const extracted = stripLeadingLocationFromTail(tail);
      if (extracted) push(extracted);
    }
  }

  // 3. UUID suffix (`tlc-<uuid>` or `<uuid>`)
  const uuidMatch = slug.match(/(?:^|-)((?:[a-z]{2,8}-)?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/);
  if (uuidMatch?.[1]) {
    push(uuidMatch[1]);
  }

  // 4. Token suffixes from longest (4 tokens) to shortest (1 token)
  const parts = slug.split('-').filter(Boolean);
  for (let len = Math.min(4, parts.length); len >= 1; len--) {
    const suffix = parts.slice(-len).join('-');
    if (/^[a-z]/.test(suffix)) {
      push(suffix);
    }
  }

  return candidates;
}

/**
 * Resolves a property from an in-memory inventory list by exact ID, exact propertyCode,
 * exact canonical SEO slug, or unambiguous trailing propertyCode suffix.
 */
export function findPropertyInListBySlugOrCode<
  T extends Pick<PropertyItem, 'id' | 'propertyCode' | 'projectName' | 'propertyType' | 'subType' | 'tab' | 'transactionType' | 'location'>
>(properties: readonly T[], rawSlugOrCode: string): T | null {
  const decoded = decodeURIComponent(String(rawSlugOrCode || '')).trim();
  if (!decoded) return null;
  const lower = decoded.toLowerCase();
  const slug = slugifySeoToken(lower, 180);

  const exactByCodeOrId = properties.find(
    (p) => p.propertyCode.trim().toLowerCase() === lower || p.id.trim().toLowerCase() === lower
  );
  if (exactByCodeOrId) return exactByCodeOrId;

  const exactBySeoSlug = properties.find((p) => buildPropertySeoSlug(p) === slug);
  if (exactBySeoSlug) return exactBySeoSlug;

  // Match longest trailing propertyCode slug first
  let bestMatch: T | null = null;
  let bestLen = -1;
  for (const p of properties) {
    const codeSlug = slugifySeoToken(p.propertyCode || p.id, 64);
    if (!codeSlug) continue;
    if (slug === codeSlug || slug.endsWith(`-${codeSlug}`)) {
      if (codeSlug.length > bestLen) {
        bestMatch = p;
        bestLen = codeSlug.length;
      }
    }
  }
  return bestMatch;
}

/**
 * Resolves the primary propertyCode/identifier to send to `/api/public/properties/:code`
 * or `selectPublicDetailResponse`.
 */
export function resolvePrimaryPropertyCodeFromSlug(
  rawSlugOrCode: string,
  knownProperties: readonly PropertyItem[] = []
): string {
  const matched = findPropertyInListBySlugOrCode(knownProperties, rawSlugOrCode);
  if (matched) {
    return (matched.propertyCode || matched.id).trim().toLowerCase();
  }
  const candidates = extractPropertyCodeCandidates(rawSlugOrCode);
  const decoded = decodeURIComponent(String(rawSlugOrCode || '')).trim().toLowerCase();
  // If structural extraction found a narrower code than the full descriptive slug, prefer it!
  if (
    candidates.length > 1 &&
    candidates[0] === slugifySeoToken(decoded, 180) &&
    (decoded.includes('-for-') || decoded.includes('pre-leased-'))
  ) {
    return candidates[1] || candidates[0] || decoded;
  }
  return candidates[0] || decoded;
}

export const DIRECTORY_CATEGORY_SLUGS = [
  'office-for-lease',
  'office-for-sale',
  'showroom-for-lease',
  'showroom-for-sale',
  'retail-shop-for-lease',
  'retail-shop-for-sale',
  'pre-leased-properties',
] as const;

export type DirectoryCategorySlug = (typeof DIRECTORY_CATEGORY_SLUGS)[number];

const DIRECTORY_CATEGORY_ALIASES: Record<string, DirectoryCategorySlug> = {
  'office-for-lease': 'office-for-lease',
  'offices-for-lease': 'office-for-lease',
  'office-for-sale': 'office-for-sale',
  'offices-for-sale': 'office-for-sale',
  'showroom-for-lease': 'showroom-for-lease',
  'showrooms-for-lease': 'showroom-for-lease',
  'showroom-for-sale': 'showroom-for-sale',
  'showrooms-for-sale': 'showroom-for-sale',
  'retail-shop-for-lease': 'retail-shop-for-lease',
  'shop-for-lease': 'retail-shop-for-lease',
  'shops-for-lease': 'retail-shop-for-lease',
  'retail-shop-for-sale': 'retail-shop-for-sale',
  'shop-for-sale': 'retail-shop-for-sale',
  'shops-for-sale': 'retail-shop-for-sale',
  'pre-leased-properties': 'pre-leased-properties',
  'pre-leased-office': 'pre-leased-properties',
  'pre-leased-offices': 'pre-leased-properties',
  'pre-leased-office-for-sale': 'pre-leased-properties',
  'pre-leased-properties-for-sale': 'pre-leased-properties',
};

export const DIRECTORY_LOCATION_LABELS: Record<string, string> = {
  pune: 'Pune',
  kharadi: 'Kharadi',
  'viman-nagar': 'Viman Nagar',
  baner: 'Baner',
  hinjawadi: 'Hinjawadi',
  magarpatta: 'Magarpatta',
  'kalyani-nagar': 'Kalyani Nagar',
  'koregaon-park': 'Koregaon Park',
  wakad: 'Wakad',
  balewadi: 'Balewadi',
  mundhwa: 'Mundhwa',
  hadapsar: 'Hadapsar',
  wagholi: 'Wagholi',
  yerawada: 'Yerawada',
  'keshav-nagar': 'Keshav Nagar',
  'wadgaon-sheri': 'Wadgaon Sheri',
  aundh: 'Aundh',
  shivajinagar: 'Shivajinagar',
  camp: 'Camp',
  nibm: 'NIBM',
  undri: 'Undri',
  pcmc: 'PCMC',
};

const DIRECTORY_LOCATION_ALIASES: Record<string, string> = {
  hinjewadi: 'hinjawadi',
  'vadgaon-sheri': 'wadgaon-sheri',
  keshavnagar: 'keshav-nagar',
  yerwada: 'yerawada',
  kp: 'koregaon-park',
  'magarpatta-city': 'magarpatta',
  'balewadi-high-street': 'balewadi',
  'pimpri-chinchwad': 'pcmc',
};

export interface ParsedDirectorySeoPath {
  categorySlug: DirectoryCategorySlug;
  locationSlug: string;
  locationLabel: string;
  canonicalPath: string;
  isLegacyRedirect: boolean;
  propertyTypeFilter: 'All' | 'Office' | 'Showroom' | 'Shop';
  transactionFilter: 'All' | 'Lease' | 'Sale' | 'Pre-Leased';
  tabFilter: 'All' | InventoryTab;
}

export function parseDirectorySeoPath(pathname: string): ParsedDirectorySeoPath | null {
  const rawClean = String(pathname || '').split('?')[0].split('#')[0].trim();
  if (!rawClean || rawClean === '/') return null;
  const trimmedNoTrailingSlash = rawClean.replace(/\/+$/, '');
  const lower = trimmedNoTrailingSlash.toLowerCase();

  let rawCat = '';
  let rawLoc = '';
  let forceLegacyRedirect = trimmedNoTrailingSlash !== lower || /\/+$/.test(rawClean.slice(1));

  // 1. Legacy `/commercial/{asset}-for-{lease|sale}-in-{locality}-pune`
  const legacyMatch = lower.match(/^\/commercial\/([a-z0-9-]+)-for-(lease|sale)-in-([a-z0-9-]+)-pune$/);
  if (legacyMatch) {
    const [, asset, tx, loc] = legacyMatch;
    if (asset === 'pre-leased-office') {
      if (tx !== 'sale') return null;
      rawCat = 'pre-leased-properties';
    } else {
      rawCat = `${asset}-for-${tx}`;
    }
    rawLoc = loc;
    forceLegacyRedirect = true;
  } else {
    // 2. Modern directory route `/{category-slug}/{location-slug}`
    const dirMatch = lower.match(/^\/([a-z0-9-]+)\/([a-z0-9-]+)$/);
    if (!dirMatch) return null;
    rawCat = dirMatch[1];
    rawLoc = dirMatch[2];
    if (rawCat === 'property' || rawCat === 'properties' || rawCat === 'projects' || rawCat === 'api' || rawCat === 'assets' || rawCat === 'pwa' || rawCat === 'auth') {
      return null;
    }
  }

  // Reject contradictory pre-leased-for-lease routes cleanly
  if (rawCat.startsWith('pre-leased') && rawCat.endsWith('-for-lease')) {
    return null;
  }

  const categorySlug = DIRECTORY_CATEGORY_ALIASES[rawCat];
  if (!categorySlug) return null;

  const normalizedLoc = DIRECTORY_LOCATION_ALIASES[rawLoc] || rawLoc;
  const locationLabel = DIRECTORY_LOCATION_LABELS[normalizedLoc];
  if (!locationLabel) return null;

  const canonicalPath = `/${categorySlug}/${normalizedLoc}`;
  const isLegacyRedirect = forceLegacyRedirect || rawClean !== canonicalPath;

  const propertyTypeFilter: ParsedDirectorySeoPath['propertyTypeFilter'] =
    categorySlug.startsWith('office-')
      ? 'Office'
      : categorySlug.startsWith('showroom-')
        ? 'Showroom'
        : categorySlug.startsWith('retail-shop-')
          ? 'Shop'
          : 'All';

  const transactionFilter: ParsedDirectorySeoPath['transactionFilter'] =
    categorySlug === 'pre-leased-properties'
      ? 'Pre-Leased'
      : categorySlug.endsWith('-for-lease')
        ? 'Lease'
        : 'Sale';

  const tabFilter: ParsedDirectorySeoPath['tabFilter'] =
    categorySlug === 'pre-leased-properties' ? ('Pre - Leased' as InventoryTab) : 'All';

  return {
    categorySlug,
    locationSlug: normalizedLoc,
    locationLabel,
    canonicalPath,
    isLegacyRedirect,
    propertyTypeFilter,
    transactionFilter,
    tabFilter,
  };
}

export function buildDirectorySeoPath(
  categorySlug: DirectoryCategorySlug,
  rawLocation?: string | null
): string {
  const loc = normalizeLocationSeoSlug(rawLocation, 'pune');
  const resolvedLoc = DIRECTORY_LOCATION_ALIASES[loc] || loc;
  const validLoc = DIRECTORY_LOCATION_LABELS[resolvedLoc] ? resolvedLoc : 'pune';
  return `/${categorySlug}/${validLoc}`;
}

/**
 * Generates canonical project slug: `{project-name}-{location}`
 * Examples:
 * - `gera-imperium-alpha-kharadi`
 * - `world-trade-center-kharadi`
 */
export function buildSingleProjectSeoSlug(
  project: Pick<DirectoryProject, 'id' | 'officialName' | 'locality' | 'canonicalSlug'>
): string {
  const idSlug = slugifySeoToken(project.id, 64);
  const explicit = slugifySeoToken(project.canonicalSlug || '', 96);
  if (explicit && explicit !== idSlug && !explicit.startsWith('prj-')) {
    return explicit;
  }
  const nameSlug = slugifySeoToken(scrubSeoText(project.officialName), 72);
  const rawLoc = scrubSeoText(project.locality);
  const locSlug = rawLoc ? normalizeLocationSeoSlug(rawLoc, '') : '';

  if (nameSlug && locSlug) {
    return nameSlug.endsWith(`-${locSlug}`) ? nameSlug : `${nameSlug}-${locSlug}`;
  }
  if (nameSlug) return nameSlug;
  return explicit || idSlug || 'project';
}

export function buildProjectSeoPath(
  project: Pick<DirectoryProject, 'id' | 'officialName' | 'locality' | 'canonicalSlug'>
): string {
  return `/projects/${encodeURIComponent(buildSingleProjectSeoSlug(project))}`;
}

export function isPropertyRoutePath(pathname: string): boolean {
  return /^\/propert(?:y|ies)\/[^/?#]+\/?$/i.test(pathname);
}

export function isLegacyPropertiesPluralDetailPath(pathname: string): boolean {
  return /^\/properties\/[^/?#]+\/?$/i.test(pathname);
}

export type ColdLoadAppRoute =
  | 'dashboard'
  | 'explore'
  | 'projects'
  | 'project-admin'
  | 'tlc-connect'
  | 'shorts'
  | 'flex'
  | 'services'
  | 'compare'
  | 'saved'
  | 'brokerage-calc'
  | 'pune-intel'
  | 'property-detail'
  | 'project-detail';

export function resolveBrowserLocationState(
  rawPathname: string,
  rawSearch = ''
): {
  route: ColdLoadAppRoute;
  propertySlug: string | null;
  projectSlug: string | null;
  directoryRoute: ParsedDirectorySeoPath | null;
  urlRef: string | null;
  initialQuery: string;
} {
  const pathname = rawPathname || '/';
  const params = new URLSearchParams(rawSearch || '');
  const urlRef = params.get('ref')?.trim() || null;
  const initialQuery = (
    params.get('q') ||
    params.get('project') ||
    params.get('building') ||
    ''
  ).trim();

  const propMatch = pathname.match(/^\/propert(?:y|ies)\/([^/?#]+)/i);
  if (propMatch?.[1]) {
    return {
      route: 'property-detail',
      propertySlug: decodeURIComponent(propMatch[1]).trim(),
      projectSlug: null,
      directoryRoute: null,
      urlRef,
      initialQuery,
    };
  }

  const projMatch = pathname.match(/^\/projects\/([^/?#]+)/i);
  if (projMatch?.[1]) {
    return {
      route: 'project-detail',
      propertySlug: null,
      projectSlug: decodeURIComponent(projMatch[1]).trim(),
      directoryRoute: null,
      urlRef,
      initialQuery,
    };
  }

  const directoryRoute = parseDirectorySeoPath(pathname);
  if (directoryRoute) {
    return {
      route: 'explore',
      propertySlug: null,
      projectSlug: null,
      directoryRoute,
      urlRef,
      initialQuery,
    };
  }

  const page = pathname.replace(/\/$/, '').toLowerCase();
  const route: ColdLoadAppRoute =
    page === '/properties' || page === '/property' || page.startsWith('/commercial/')
      ? 'explore'
      : page === '/projects' || page === '/developers'
        ? 'projects'
        : page === '/project-admin'
          ? 'project-admin'
          : page === '/tlc-connect'
            ? 'tlc-connect'
            : page === '/shorts'
              ? 'shorts'
              : page === '/flex'
                ? 'flex'
                : page === '/services'
                  ? 'services'
                  : page === '/compare'
                    ? 'compare'
                    : page === '/saved'
                      ? 'saved'
                      : page === '/calculators'
                        ? 'brokerage-calc'
                        : page === '/intelligence'
                          ? 'pune-intel'
                          : 'dashboard';
  return { route, propertySlug: null, projectSlug: null, directoryRoute: null, urlRef, initialQuery };
}

