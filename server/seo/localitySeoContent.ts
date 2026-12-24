export const SEO_LOCALITIES = [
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
] as const;

export type SeoLocalitySlug = (typeof SEO_LOCALITIES)[number];

export const SEO_ASSET_TYPES = [
  'office',
  'retail-shop',
  'showroom',
  'pre-leased-office',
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
  assetType: SeoAssetTypeSlug;
  transaction: SeoTransactionSlug;
  locality: SeoLocalitySlug;
  canonicalPath: string;
}

export const ASSET_TYPE_LABELS: Record<SeoAssetTypeSlug, { singular: string; plural: string; filterValue: string }> = {
  office: { singular: 'Commercial Office Space', plural: 'Commercial Office Spaces', filterValue: 'Office' },
  'retail-shop': { singular: 'Retail Shop', plural: 'Retail Shops', filterValue: 'Shop' },
  showroom: { singular: 'Commercial Showroom', plural: 'Commercial Showrooms', filterValue: 'Showroom' },
  'pre-leased-office': { singular: 'Pre-Leased Office Investment', plural: 'Pre-Leased Office Investments', filterValue: 'Office' },
};

export const TRANSACTION_LABELS: Record<SeoTransactionSlug, { label: string; filterValue: string }> = {
  lease: { label: 'Lease', filterValue: 'Lease' },
  sale: { label: 'Sale', filterValue: 'Sale' },
};

const LOCALITY_ALIASES: Record<string, SeoLocalitySlug> = {
  kharadi: 'kharadi',
  'kharadi bypass': 'kharadi',
  'eon kharadi': 'kharadi',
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
  'kp': 'koregaon-park',
  wakad: 'wakad',
  balewadi: 'balewadi',
  'balewadi high street': 'balewadi',
  mundhwa: 'mundhwa',
};

export function normalizeLocalityToSeoSlug(rawLocality: string): SeoLocalitySlug | null {
  const key = String(rawLocality || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  if (!key) return null;
  if (LOCALITY_ALIASES[key]) return LOCALITY_ALIASES[key];
  const kebab = key.replace(/\s+/g, '-');
  if (LOCALITY_ALIASES[kebab]) return LOCALITY_ALIASES[kebab];
  return null;
}

export function parseCommercialSeoRoute(
  pathname: string,
): ParsedCommercialSeoRoute | { valid: false } {
  const clean = String(pathname || '').split('?')[0].split('#')[0].replace(/\/+$/, '').toLowerCase();
  const match = clean.match(/^\/commercial\/([a-z-]+)-for-(lease|sale)-in-([a-z-]+)-pune$/);
  if (!match) return { valid: false };
  const [, rawAsset, rawTx, rawLoc] = match;
  if (!SEO_ASSET_TYPES.includes(rawAsset as SeoAssetTypeSlug)) return { valid: false };
  if (!SEO_TRANSACTIONS.includes(rawTx as SeoTransactionSlug)) return { valid: false };
  if (!SEO_LOCALITIES.includes(rawLoc as SeoLocalitySlug)) return { valid: false };
  // pre-leased-office combinations must support sale only
  if (rawAsset === 'pre-leased-office' && rawTx !== 'sale') return { valid: false };

  const assetType = rawAsset as SeoAssetTypeSlug;
  const transaction = rawTx as SeoTransactionSlug;
  const locality = rawLoc as SeoLocalitySlug;
  return {
    valid: true,
    assetType,
    transaction,
    locality,
    canonicalPath: `/commercial/${assetType}-for-${transaction}-in-${locality}-pune`,
  };
}

export function listAllValidCommercialSeoRoutes(): ParsedCommercialSeoRoute[] {
  const routes: ParsedCommercialSeoRoute[] = [];
  for (const locality of SEO_LOCALITIES) {
    for (const assetType of SEO_ASSET_TYPES) {
      for (const transaction of SEO_TRANSACTIONS) {
        if (assetType === 'pre-leased-office' && transaction !== 'sale') continue;
        routes.push({
          valid: true,
          assetType,
          transaction,
          locality,
          canonicalPath: `/commercial/${assetType}-for-${transaction}-in-${locality}-pune`,
        });
      }
    }
  }
  return routes;
}

function buildOverview(displayName: string, corridor: string, character: string, demandProfile: string): string {
  return [
    `${displayName} is one of Pune's established commercial real estate micro-markets along the ${corridor} corridor. ${character}`,
    `Businesses evaluating commercial space in ${displayName} typically compare Grade-A IT/ITES business parks, boutique commercial towers, and high-visibility ground-floor retail frontages based on built-up efficiency, parking ratios, power backup, and metro or arterial road connectivity.`,
    `${demandProfile} When assessing lease or purchase options in ${displayName}, The Leasing Company (TLC) normalizes commercial pricing on verified built-up area square footage, distinguishes refundable security deposits from recurring occupancy costs, and verifies property availability directly against authorized inventory records before publication.`,
    `Explore verified commercial listings in ${displayName} below, compare project-level specifications, or submit a custom requirement to receive curated, non-confidential commercial options matched to your area and budget.`,
  ].join(' ');
}

function buildFaqs(displayName: string): LocalityFaqItem[] {
  return [
    {
      question: `How is commercial rent or sale price per sq.ft calculated in ${displayName}, Pune?`,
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
      answer: `Availability varies by active verified inventory. Use the transaction links on this page to switch between commercial lease, outright sale, and pre-leased office investments in ${displayName}.`,
    },
  ];
}

export const LOCALITY_SEO_CONTENT: Record<SeoLocalitySlug, LocalitySeoProfile> = {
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
};
