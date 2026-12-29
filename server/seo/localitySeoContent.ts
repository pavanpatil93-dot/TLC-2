import {
  DIRECTORY_LOCATION_LABELS,
  parseDirectorySeoPath,
  type DirectoryCategorySlug,
} from '../../src/utils/seoUrls.js';

export const SEO_LOCALITIES = [
  'pune',
  'kharadi',
  'viman-nagar',
  'baner',
  'hinjawadi',
  'magarpatta',
  'kalyani-nagar',
  'koregaon-park',
  'wakad',
  'balewadi',
  'mundhwa',
  'hadapsar',
  'wagholi',
  'yerawada',
  'keshav-nagar',
  'wadgaon-sheri',
  'aundh',
  'shivajinagar',
  'camp',
  'nibm',
  'undri',
  'pcmc',
] as const;

export type SeoLocalitySlug = (typeof SEO_LOCALITIES)[number];

export const SEO_ASSET_TYPES = [
  'office',
  'retail-shop',
  'showroom',
  'pre-leased-properties',
] as const;

export type SeoAssetTypeSlug = (typeof SEO_ASSET_TYPES)[number];

export const SEO_TRANSACTIONS = ['lease', 'sale'] as const;
export type SeoTransactionSlug = (typeof SEO_TRANSACTIONS)[number];

export interface LocalityFaqItem {
  question: string;
  answer: string;
}

export interface LocalitySeoProfile {
  slug: SeoLocalitySlug;
  displayName: string;
  corridor: string;
  overview: string;
  faqs: LocalityFaqItem[];
}

export interface ParsedCommercialSeoRoute {
  valid: true;
  categorySlug: DirectoryCategorySlug;
  assetType: SeoAssetTypeSlug;
  transaction: SeoTransactionSlug;
  locality: SeoLocalitySlug;
  canonicalPath: string;
  isLegacyRedirect: boolean;
}

export const ASSET_TYPE_LABELS: Record<SeoAssetTypeSlug, { singular: string; plural: string; filterValue: string }> = {
  office: { singular: 'Commercial Office Space', plural: 'Commercial Office Spaces', filterValue: 'Office' },
  'retail-shop': { singular: 'Retail Shop', plural: 'Retail Shops', filterValue: 'Shop' },
  showroom: { singular: 'Commercial Showroom', plural: 'Commercial Showrooms', filterValue: 'Showroom' },
  'pre-leased-properties': { singular: 'Pre-Leased Commercial Property', plural: 'Pre-Leased Commercial Properties', filterValue: 'Pre-Leased' },
};

export const TRANSACTION_LABELS: Record<SeoTransactionSlug, { label: string; filterValue: string }> = {
  lease: { label: 'Lease', filterValue: 'Lease' },
  sale: { label: 'Sale', filterValue: 'Sale' },
};

const LOCALITY_ALIASES: Record<string, SeoLocalitySlug> = {
  pune: 'pune',
  kharadi: 'kharadi',
  'kharadi bypass': 'kharadi',
  'eon kharadi': 'kharadi',
  'upper kharadi': 'kharadi',
  'viman nagar': 'viman-nagar',
  'viman-nagar': 'viman-nagar',
  baner: 'baner',
  'baner road': 'baner',
  hinjawadi: 'hinjawadi',
  hinjewadi: 'hinjawadi',
  magarpatta: 'magarpatta',
  'magarpatta city': 'magarpatta',
  'kalyani nagar': 'kalyani-nagar',
  'kalyani-nagar': 'kalyani-nagar',
  'koregaon park': 'koregaon-park',
  'koregaon-park': 'koregaon-park',
  kp: 'koregaon-park',
  wakad: 'wakad',
  balewadi: 'balewadi',
  'balewadi high street': 'balewadi',
  mundhwa: 'mundhwa',
  hadapsar: 'hadapsar',
  wagholi: 'wagholi',
  yerawada: 'yerawada',
  yerwada: 'yerawada',
  'keshav nagar': 'keshav-nagar',
  'keshav-nagar': 'keshav-nagar',
  keshavnagar: 'keshav-nagar',
  'wadgaon sheri': 'wadgaon-sheri',
  'wadgaon-sheri': 'wadgaon-sheri',
  'vadgaon sheri': 'wadgaon-sheri',
  'vadgaon-sheri': 'wadgaon-sheri',
  aundh: 'aundh',
  shivajinagar: 'shivajinagar',
  camp: 'camp',
  nibm: 'nibm',
  undri: 'undri',
  pcmc: 'pcmc',
  'pimpri chinchwad': 'pcmc',
  'pimpri-chinchwad': 'pcmc',
};

export function normalizeLocalityToSeoSlug(rawLocality: string): SeoLocalitySlug | null {
  const key = String(rawLocality || '')
    .trim()
    .toLowerCase()
    .replace(/,\s*pune$/i, '')
    .replace(/\s+phase\s*\d+\b/gi, '')
    .replace(/\s+/g, ' ');
  if (!key) return null;
  if (LOCALITY_ALIASES[key]) return LOCALITY_ALIASES[key];
  const kebab = key.replace(/\s+/g, '-');
  if (LOCALITY_ALIASES[kebab]) return LOCALITY_ALIASES[kebab];
  return null;
}

function mapCategoryToAssetAndTx(categorySlug: DirectoryCategorySlug): {
  assetType: SeoAssetTypeSlug;
  transaction: SeoTransactionSlug;
} {
  switch (categorySlug) {
    case 'office-for-lease':
      return { assetType: 'office', transaction: 'lease' };
    case 'office-for-sale':
      return { assetType: 'office', transaction: 'sale' };
    case 'showroom-for-lease':
      return { assetType: 'showroom', transaction: 'lease' };
    case 'showroom-for-sale':
      return { assetType: 'showroom', transaction: 'sale' };
    case 'retail-shop-for-lease':
      return { assetType: 'retail-shop', transaction: 'lease' };
    case 'retail-shop-for-sale':
      return { assetType: 'retail-shop', transaction: 'sale' };
    case 'pre-leased-properties':
      return { assetType: 'pre-leased-properties', transaction: 'sale' };
  }
}

export function buildCanonicalDirectoryPath(
  assetType: SeoAssetTypeSlug,
  transaction: SeoTransactionSlug,
  locality: SeoLocalitySlug
): string {
  if (assetType === 'pre-leased-properties') {
    return `/pre-leased-properties/${locality}`;
  }
  return `/${assetType}-for-${transaction}/${locality}`;
}

export function parseCommercialSeoRoute(
  pathname: string,
): ParsedCommercialSeoRoute | { valid: false } {
  const parsed = parseDirectorySeoPath(pathname);
  if (!parsed) return { valid: false };
  if (!SEO_LOCALITIES.includes(parsed.locationSlug as SeoLocalitySlug)) {
    return { valid: false };
  }
  const { assetType, transaction } = mapCategoryToAssetAndTx(parsed.categorySlug);
  return {
    valid: true,
    categorySlug: parsed.categorySlug,
    assetType,
    transaction,
    locality: parsed.locationSlug as SeoLocalitySlug,
    canonicalPath: parsed.canonicalPath,
    isLegacyRedirect: parsed.isLegacyRedirect,
  };
}

export function listAllValidCommercialSeoRoutes(): ParsedCommercialSeoRoute[] {
  const routes: ParsedCommercialSeoRoute[] = [];
  for (const locality of SEO_LOCALITIES) {
    for (const assetType of SEO_ASSET_TYPES) {
      for (const transaction of SEO_TRANSACTIONS) {
        if (assetType === 'pre-leased-properties' && transaction !== 'sale') continue;
        const canonicalPath = buildCanonicalDirectoryPath(assetType, transaction, locality);
        const categorySlug = (
          assetType === 'pre-leased-properties'
            ? 'pre-leased-properties'
            : `${assetType}-for-${transaction}`
        ) as DirectoryCategorySlug;
        routes.push({
          valid: true,
          categorySlug,
          assetType,
          transaction,
          locality,
          canonicalPath,
          isLegacyRedirect: false,
        });
      }
    }
  }
  return routes;
}

function buildOverview(displayName: string, corridor: string, character: string, demandProfile: string): string {
  const isCityWide = displayName === 'Pune';
  const locPhrase = isCityWide ? 'Pune and PCMC' : displayName;
  return [
    isCityWide
      ? `Pune is one of India's premier commercial real estate markets spanning Eastern IT corridors (Kharadi, Viman Nagar, Magarpatta), Western expressway business districts (Baner, Balewadi, Hinjawadi, Wakad), and central commercial hubs (Kalyani Nagar, Koregaon Park, Shivajinagar). ${character}`
      : `${displayName} is one of Pune's established commercial real estate micro-markets along the ${corridor} corridor. ${character}`,
    `Businesses evaluating commercial space in ${locPhrase} typically compare Grade-A IT/ITES business parks, boutique commercial towers, and high-visibility ground-floor retail frontages based on built-up efficiency, parking ratios, power backup, and metro or arterial road connectivity.`,
    `${demandProfile} When assessing lease or purchase options in ${locPhrase}, The Leasing Company (TLC) normalizes commercial pricing on verified built-up area square footage, distinguishes refundable security deposits from recurring occupancy costs, and verifies property availability directly against authorized inventory records before publication.`,
    `Explore verified commercial listings in ${locPhrase} below, compare project-level specifications, or submit a custom requirement to receive curated, non-confidential commercial options matched to your area and budget.`,
  ].join(' ');
}

function buildFaqs(displayName: string): LocalityFaqItem[] {
  const locLabel = displayName === 'Pune' ? 'Pune' : `${displayName}, Pune`;
  return [
    {
      question: `How is commercial rent or sale price per sq.ft calculated in ${locLabel}?`,
      answer: `The Leasing Company calculates commercial asking PSF on verified built-up area (or policy-marked carpet × 1.433 estimates when built-up is unavailable for offices).`,
    },
    {
      question: `Are listed properties in ${displayName} verified for commercial use?`,
      answer: `Publicly indexed listings on this page are active, verified commercial properties approved for public discovery. Unapproved, archived, and residential listings are excluded.`,
    },
    {
      question: `Can I inspect exact unit numbers and owner contact details before signing in?`,
      answer: `No. To protect owner and broker confidentiality, exact unit numbers, internal remarks, and direct contact details require an authorized TLC sign-in and enquiry workflow.`,
    },
    {
      question: `Does ${displayName} offer both lease and pre-leased investment opportunities?`,
      answer: `Availability varies by active verified inventory. Use the directory links on this page to switch between commercial lease, outright sale, and pre-leased investments in ${displayName}.`,
    },
  ];
}

function buildDefaultLocalityProfile(slug: SeoLocalitySlug): LocalitySeoProfile {
  const displayName = DIRECTORY_LOCATION_LABELS[slug] || slug;
  return {
    slug,
    displayName,
    corridor: 'Pune Commercial Micro-Market',
    overview: buildOverview(
      displayName,
      'Pune Commercial',
      `${displayName} serves corporate offices, retail shops, showrooms, and pre-leased commercial investments with strong arterial connectivity across Pune.`,
      `Occupiers and investors evaluate ${displayName} for verified floor plates, clear commercial compliance, and long-term micro-market demand.`,
    ),
    faqs: buildFaqs(displayName),
  };
}

export const LOCALITY_SEO_CONTENT: Record<SeoLocalitySlug, LocalitySeoProfile> = {
  pune: {
    slug: 'pune',
    displayName: 'Pune',
    corridor: 'Pune & PCMC Commercial Corridors',
    overview: buildOverview(
      'Pune',
      'Pune & PCMC Commercial Corridors',
      'Anchored by Grade-A IT parks, SEZ campuses, high-street retail corridors, and pre-leased investment assets, Pune attracts GCCs, technology enterprises, retail brands, and institutional investors.',
      'Strong airport, metro, and Mumbai-Pune Expressway connectivity supports sustained commercial leasing and capital appreciation across Pune.',
    ),
    faqs: buildFaqs('Pune'),
  },
  kharadi: {
    slug: 'kharadi',
    displayName: 'Kharadi',
    corridor: 'Eastern Pune IT & Business',
    overview: buildOverview(
      'Kharadi',
      'Eastern Pune IT & Business',
      'Anchored by major SEZ and non-SEZ business parks such as EON Free Zone, World Trade Center, and Gera Imperium Alpha, Kharadi attracts technology firms, GCCs, BFSI operations, and supporting high-street retail.',
      'Proximity to Pune International Airport, Viman Nagar, and Magarpatta makes Kharadi a primary choice for mid-to-large corporate offices and pre-leased commercial investments.',
    ),
    faqs: buildFaqs('Kharadi'),
  },
  'viman-nagar': {
    slug: 'viman-nagar',
    displayName: 'Viman Nagar',
    corridor: 'Airport & Nagar Road',
    overview: buildOverview(
      'Viman Nagar',
      'Airport & Nagar Road',
      'Located adjacent to Pune Airport and connected via Nagar Road and Pune Metro Aqua Line stations, Viman Nagar supports corporate offices, boutique workspaces, clinics, and established retail showrooms.',
      'Strong residential catchment and hospitality presence drive steady demand for both plug-and-play offices and ground-floor retail storefronts.',
    ),
    faqs: buildFaqs('Viman Nagar'),
  },
  baner: {
    slug: 'baner',
    displayName: 'Baner',
    corridor: 'West Pune Highway & Balewadi',
    overview: buildOverview(
      'Baner',
      'West Pune Highway & Balewadi',
      'Positioned along the Mumbai-Pune Expressway corridor and Baner Road, Baner combines modern commercial towers with high-visibility retail and showroom frontages.',
      'Technology teams, consulting practices, and consumer brands favour Baner for its proximity to Balewadi High Street, Aundh, and Hinjawadi.',
    ),
    faqs: buildFaqs('Baner'),
  },
  hinjawadi: {
    slug: 'hinjawadi',
    displayName: 'Hinjawadi',
    corridor: 'Rajiv Gandhi Infotech Park (Phases 1–3)',
    overview: buildOverview(
      'Hinjawadi',
      'Rajiv Gandhi Infotech Park (Phases 1–3)',
      'As Pune’s largest IT/ITES employment hub spanning Phases 1, 2, and 3, Hinjawadi hosts large-format corporate campuses, flex workspaces, and convenience retail serving the tech workforce.',
      'Expanding metro connectivity and expressway access continue to support enterprise office leasing and ancillary commercial services.',
    ),
    faqs: buildFaqs('Hinjawadi'),
  },
  magarpatta: {
    slug: 'magarpatta',
    displayName: 'Magarpatta',
    corridor: 'Hadapsar & East Pune Integrated Township',
    overview: buildOverview(
      'Magarpatta',
      'Hadapsar & East Pune Integrated Township',
      'Magarpatta City and surrounding Hadapsar commercial zones offer Cybercity-grade office plates, walkable campus amenities, and organized retail.',
      'Corporate occupiers choose Magarpatta for predictable facility infrastructure, multi-floor scalability, and proximity to Kharadi and Koregaon Park.',
    ),
    faqs: buildFaqs('Magarpatta'),
  },
  'kalyani-nagar': {
    slug: 'kalyani-nagar',
    displayName: 'Kalyani Nagar',
    corridor: 'Central-East Pune & Metro Corridor',
    overview: buildOverview(
      'Kalyani Nagar',
      'Central-East Pune & Metro Corridor',
      'Kalyani Nagar is a prime central-east commercial district known for Grade-A business centres, wealth advisory offices, design studios, and premium F&B and retail outlets.',
      'Direct metro access and proximity to Koregaon Park and Viman Nagar sustain high occupier interest for boutique and mid-size commercial spaces.',
    ),
    faqs: buildFaqs('Kalyani Nagar'),
  },
  'koregaon-park': {
    slug: 'koregaon-park',
    displayName: 'Koregaon Park',
    corridor: 'Central Pune & Bund Garden',
    overview: buildOverview(
      'Koregaon Park',
      'Central Pune & Bund Garden',
      'Koregaon Park and KP Annexe serve executive offices, boutique consultancies, wellness brands, and destination retail along central Pune’s tree-lined lanes.',
      'Limited new commercial supply keeps verified Grade-A office and showroom availability in Koregaon Park selectively sought after.',
    ),
    faqs: buildFaqs('Koregaon Park'),
  },
  wakad: {
    slug: 'wakad',
    displayName: 'Wakad',
    corridor: 'PCMC & Mumbai-Pune Expressway',
    overview: buildOverview(
      'Wakad',
      'PCMC & Mumbai-Pune Expressway',
      'Located at the junction of Hinjawadi, Baner, and Pimpri-Chinchwad, Wakad offers accessible commercial office floors, medical/retail shops, and highway-facing showrooms.',
      'Growing residential density and direct expressway frontage make Wakad practical for regional offices and retail distribution.',
    ),
    faqs: buildFaqs('Wakad'),
  },
  balewadi: {
    slug: 'balewadi',
    displayName: 'Balewadi',
    corridor: 'Balewadi High Street & West Pune',
    overview: buildOverview(
      'Balewadi',
      'Balewadi High Street & West Pune',
      'Centered around Balewadi High Street and the Pune-Bengaluru Highway, Balewadi is a hub for Grade-A commercial offices, flagship F&B outlets, and modern retail showrooms.',
      'Companies seeking contemporary floor plates with walkable dining and expressway access frequently shortlist Balewadi alongside Baner.',
    ),
    faqs: buildFaqs('Balewadi'),
  },
  mundhwa: {
    slug: 'mundhwa',
    displayName: 'Mundhwa',
    corridor: 'Koregaon Park Annexe & Kharadi Link',
    overview: buildOverview(
      'Mundhwa',
      'Koregaon Park Annexe & Kharadi Link',
      'Bridging Koregaon Park Annexe, Magarpatta, and Kharadi, Mundhwa features emerging commercial towers, creative studio spaces, and arterial retail frontages.',
      'Its central-east connectivity provides a practical alternative for occupiers balancing proximity to KP and Kharadi.',
    ),
    faqs: buildFaqs('Mundhwa'),
  },
  hadapsar: buildDefaultLocalityProfile('hadapsar'),
  wagholi: buildDefaultLocalityProfile('wagholi'),
  yerawada: buildDefaultLocalityProfile('yerawada'),
  'keshav-nagar': buildDefaultLocalityProfile('keshav-nagar'),
  'wadgaon-sheri': buildDefaultLocalityProfile('wadgaon-sheri'),
  aundh: buildDefaultLocalityProfile('aundh'),
  shivajinagar: buildDefaultLocalityProfile('shivajinagar'),
  camp: buildDefaultLocalityProfile('camp'),
  nibm: buildDefaultLocalityProfile('nibm'),
  undri: buildDefaultLocalityProfile('undri'),
  pcmc: buildDefaultLocalityProfile('pcmc'),
};
