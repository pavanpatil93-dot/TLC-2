import {
  InventoryTab,
  type DirectoryProject,
  type PropertyItem,
} from '../types/tlc.js';
import { sanitizePublicDeveloperName } from './projectDirectoryClassifier.js';
import { buildSingleProjectSeoSlug, slugifySeoToken } from './seoUrls.js';
import { isRentalTab, primaryAmountForProperty } from './calculations.js';
import { isPricePrivate } from './publicPrice.js';

export type LocalitySegmentKey =
  | 'office-lease'
  | 'retail-lease'
  | 'office-sale'
  | 'warehouse-lease';

export const LOCALITY_SEGMENT_META: Record<
  LocalitySegmentKey,
  {
    key: LocalitySegmentKey;
    label: string;
    shortLabel: string;
    txLabel: 'Lease' | 'Sale';
    assetLabel: string;
  }
> = {
  'office-lease': {
    key: 'office-lease',
    label: 'Office Space for Lease',
    shortLabel: 'Office Lease',
    txLabel: 'Lease',
    assetLabel: 'Commercial Office',
  },
  'retail-lease': {
    key: 'retail-lease',
    label: 'Retail & Showroom Space for Lease',
    shortLabel: 'Retail Lease',
    txLabel: 'Lease',
    assetLabel: 'Retail & Showroom',
  },
  'office-sale': {
    key: 'office-sale',
    label: 'Office Space for Sale',
    shortLabel: 'Office Sale',
    txLabel: 'Sale',
    assetLabel: 'Commercial Office',
  },
  'warehouse-lease': {
    key: 'warehouse-lease',
    label: 'Warehouse & Industrial Space for Lease',
    shortLabel: 'Warehouse Lease',
    txLabel: 'Lease',
    assetLabel: 'Warehouse & Industrial',
  },
};

const LOCALITY_ALIASES: Record<string, string> = {
  kp: 'Koregaon Park',
  'koregaon-park': 'Koregaon Park',
  vn: 'Viman Nagar',
  'viman-nagar': 'Viman Nagar',
  'viman-nagar-pune': 'Viman Nagar',
  'kharadi-pune': 'Kharadi',
  'baner-pune': 'Baner',
  'balewadi-pune': 'Balewadi',
  'hinjewadi-pune': 'Hinjewadi',
  hinjawadi: 'Hinjewadi',
  'wakad-pune': 'Wakad',
  'magarpatta-city': 'Magarpatta',
  'magarpatta-hadapsar': 'Magarpatta',
  'bund-garden': 'Bund Garden Road',
  'bund-garden-road': 'Bund Garden Road',
  'sb-road': 'Senapati Bapat Road',
  'senapati-bapat-road': 'Senapati Bapat Road',
  'shivaji-nagar': 'Shivajinagar',
  shivajinagar: 'Shivajinagar',
  'kalyani-nagar': 'Kalyani Nagar',
  'yerawada': 'Yerwada',
  yerwada: 'Yerwada',
};

const PLACEHOLDER_RX = /^(?:tbd|na|n\/a|none|null|undefined|unknown|test|sample|-+)$/i;

export function normalizeCanonicalLocality(raw: string | null | undefined): {
  name: string;
  slug: string;
} | null {
  let cleaned = String(raw || '')
    .replace(/,?\s*maharashtra\b/gi, '')
    .replace(/,?\s*pune\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned || PLACEHOLDER_RX.test(cleaned)) return null;

  const rawSlug = slugifySeoToken(cleaned, 64);
  if (!rawSlug) return null;

  const aliasedName = LOCALITY_ALIASES[rawSlug];
  const finalName =
    aliasedName ||
    cleaned
      .split(' ')
      .filter(Boolean)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ');
  const finalSlug = slugifySeoToken(finalName, 64);
  if (!finalSlug) return null;

  return { name: finalName, slug: finalSlug };
}

export interface ParsedLocalityCommercialRoute {
  localitySlug: string;
  segment: LocalitySegmentKey;
  canonicalPath: string;
}

export function parseLocalityCommercialPath(
  pathname: string
): ParsedLocalityCommercialRoute | null {
  const clean = String(pathname || '')
    .split('?')[0]
    .replace(/\/+$/, '');
  const match = clean.match(
    /^\/commercial\/([a-z0-9-]+)-(office-lease|retail-lease|office-sale|warehouse-lease)$/i
  );
  if (!match) return null;
  const localitySlug = match[1].toLowerCase();
  const segment = match[2].toLowerCase() as LocalitySegmentKey;
  if (!localitySlug) return null;
  return {
    localitySlug,
    segment,
    canonicalPath: `/commercial/${localitySlug}-${segment}`,
  };
}

function propertyMatchesSegment(
  p: PropertyItem,
  segment: LocalitySegmentKey
): boolean {
  const text = [p.tab, p.propertyType, p.subType, p.transactionType]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  const rental = isRentalTab(p.tab) || /lease|rent/i.test(text);
  const sale = !rental || /sale|outright|buy|pre-leased|pre - leased/i.test(text);

  switch (segment) {
    case 'office-lease':
      return rental && (p.tab === InventoryTab.OFFICE_LEASE || /office|it|corporate|coworking/i.test(text));
    case 'retail-lease':
      return rental && (p.tab === InventoryTab.SHOP_LEASE || /shop|retail|showroom|f&b|restaurant/i.test(text));
    case 'office-sale':
      return sale && (p.tab === InventoryTab.OFFICE_OUTRIGHT || p.tab === InventoryTab.PRE_LEASED || /office|commercial/i.test(text));
    case 'warehouse-lease':
      return rental && /warehouse|industrial|logistics|godown|shed/i.test(text);
  }
}

function projectMatchesSegment(
  prj: DirectoryProject,
  segment: LocalitySegmentKey
): boolean {
  const text = [prj.category, prj.subcategory, prj.configurationsSummary]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  switch (segment) {
    case 'office-lease':
      return !/warehouse|industrial|logistics/i.test(text);
    case 'retail-lease':
      return /retail|shop|showroom|mixed|mall|high street|commercial/i.test(text);
    case 'office-sale':
      return !/warehouse|industrial|logistics/i.test(text) && Boolean(prj.priceRange && prj.priceRange.trim());
    case 'warehouse-lease':
      return /warehouse|industrial|logistics/i.test(text);
  }
}

export interface LocalityFaqItem {
  question: string;
  answer: string;
}

export interface LocalityProjectSummary {
  id: string;
  officialName: string;
  canonicalSlug: string;
  href: string;
  developerName: string;
  locality: string;
  constructionStatus: string;
  areaRange: string;
  priceRange: string;
}

export interface LocalitySeoPageData {
  found: boolean;
  indexable: boolean;
  httpStatus: 200 | 404;
  robots: 'index, follow' | 'noindex, follow' | 'noindex, nofollow';
  canonicalPath: string;
  canonicalUrl: string;
  localityName: string;
  localitySlug: string;
  segment: LocalitySegmentKey;
  h1: string;
  title: string;
  description: string;
  activePropertyCount: number;
  activeProjectCount: number;
  verifiedPsfRangeText: string | null;
  projects: LocalityProjectSummary[];
  faqs: LocalityFaqItem[];
  nearbyLocalities: Array<{ name: string; slug: string; href: string }>;
  jsonLd: Record<string, unknown>[];
}

export function extractDistinctLocalities(
  projects: readonly DirectoryProject[],
  properties: readonly PropertyItem[]
): Array<{ name: string; slug: string }> {
  const map = new Map<string, string>();
  for (const prj of projects) {
    const norm = normalizeCanonicalLocality(prj.locality);
    if (norm && !map.has(norm.slug)) {
      map.set(norm.slug, norm.name);
    }
  }
  for (const prop of properties) {
    const norm = normalizeCanonicalLocality(prop.location);
    if (norm && !map.has(norm.slug)) {
      map.set(norm.slug, norm.name);
    }
  }
  return Array.from(map.entries())
    .map(([slug, name]) => ({ slug, name }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

function computeVerifiedPsfRange(
  props: readonly PropertyItem[],
  segment: LocalitySegmentKey
): string | null {
  const psfValues: number[] = [];
  for (const p of props) {
    if (isPricePrivate(p)) continue;
    const area = p.builtUpAreaSqFt && p.builtUpAreaSqFt > 0 ? p.builtUpAreaSqFt : p.carpetAreaSqFt;
    const amount = primaryAmountForProperty(p);
    if (!area || area <= 0 || !amount || amount <= 0) continue;
    const psf = Math.round(amount / area);
    if (psf > 0) psfValues.push(psf);
  }
  if (psfValues.length === 0) return null;
  const min = Math.min(...psfValues);
  const max = Math.max(...psfValues);
  const unit = segment === 'office-sale' ? '/sq.ft' : '/sq.ft/month';
  return min === max ? `₹${min.toLocaleString('en-IN')}${unit}` : `₹${min.toLocaleString('en-IN')} – ₹${max.toLocaleString('en-IN')}${unit}`;
}

export function buildDynamicLocalitySeoUrls(
  projects: readonly DirectoryProject[],
  properties: readonly PropertyItem[]
): Array<{
  localityName: string;
  localitySlug: string;
  segment: LocalitySegmentKey;
  path: string;
  activeCount: number;
}> {
  const localities = extractDistinctLocalities(projects, properties);
  const segments: LocalitySegmentKey[] = [
    'office-lease',
    'retail-lease',
    'office-sale',
    'warehouse-lease',
  ];
  const urls: Array<{
    localityName: string;
    localitySlug: string;
    segment: LocalitySegmentKey;
    path: string;
    activeCount: number;
  }> = [];

  for (const loc of localities) {
    const locProps = properties.filter(
      (p) => normalizeCanonicalLocality(p.location)?.slug === loc.slug
    );
    const locProjects = projects.filter(
      (p) => normalizeCanonicalLocality(p.locality)?.slug === loc.slug
    );

    for (const seg of segments) {
      const segProps = locProps.filter((p) => propertyMatchesSegment(p, seg));
      const segProjects = locProjects.filter((p) => projectMatchesSegment(p, seg));
      const activeCount = segProps.length + segProjects.length;
      if (activeCount >= 1) {
        urls.push({
          localityName: loc.name,
          localitySlug: loc.slug,
          segment: seg,
          path: `/commercial/${loc.slug}-${seg}`,
          activeCount,
        });
      }
    }
  }
  return urls;
}

export function resolveDynamicLocalitySeoPage(
  pathname: string,
  projects: readonly DirectoryProject[],
  properties: readonly PropertyItem[],
  origin = 'https://www.theleasingcompany.in'
): LocalitySeoPageData | null {
  const parsed = parseLocalityCommercialPath(pathname);
  if (!parsed) return null;

  const allLocalities = extractDistinctLocalities(projects, properties);
  const matchedLoc = allLocalities.find((l) => l.slug === parsed.localitySlug);
  const segMeta = LOCALITY_SEGMENT_META[parsed.segment];

  if (!matchedLoc) {
    return {
      found: false,
      indexable: false,
      httpStatus: 404,
      robots: 'noindex, nofollow',
      canonicalPath: parsed.canonicalPath,
      canonicalUrl: `${origin}${parsed.canonicalPath}`,
      localityName: parsed.localitySlug,
      localitySlug: parsed.localitySlug,
      segment: parsed.segment,
      h1: 'Commercial Locality Not Found',
      title: 'Commercial Locality Not Found | The Leasing Company',
      description: 'The requested commercial locality page could not be found.',
      activePropertyCount: 0,
      activeProjectCount: 0,
      verifiedPsfRangeText: null,
      projects: [],
      faqs: [],
      nearbyLocalities: allLocalities.slice(0, 6).map((l) => ({
        name: l.name,
        slug: l.slug,
        href: `/commercial/${l.slug}-office-lease`,
      })),
      jsonLd: [],
    };
  }

  const locProps = properties.filter(
    (p) =>
      normalizeCanonicalLocality(p.location)?.slug === matchedLoc.slug &&
      propertyMatchesSegment(p, parsed.segment)
  );
  const locProjects = projects.filter(
    (p) =>
      normalizeCanonicalLocality(p.locality)?.slug === matchedLoc.slug &&
      projectMatchesSegment(p, parsed.segment)
  );

  const activePropertyCount = locProps.length;
  const activeProjectCount = locProjects.length;
  const totalActive = activePropertyCount + activeProjectCount;
  const indexable = totalActive >= 1;
  const robots: 'index, follow' | 'noindex, follow' = indexable
    ? 'index, follow'
    : 'noindex, follow';
  const verifiedPsfRangeText = computeVerifiedPsfRange(locProps, parsed.segment);

  const projectSummaries: LocalityProjectSummary[] = locProjects.map((prj) => {
    const canonicalSlug = prj.canonicalSlug || buildSingleProjectSeoSlug(prj);
    return {
      id: prj.id,
      officialName: prj.officialName,
      canonicalSlug,
      href: `/projects/${encodeURIComponent(canonicalSlug)}`,
      developerName: sanitizePublicDeveloperName(prj.developerName) || '',
      locality: matchedLoc.name,
      constructionStatus: prj.constructionStatus || '',
      areaRange: prj.areaRange || '',
      priceRange: prj.priceRange || '',
    };
  });

  const h1 = `${segMeta.label} in ${matchedLoc.name}, Pune`;
  const title = `${h1} | The Leasing Company`;
  const descParts = [
    `Explore ${segMeta.label.toLowerCase()} in ${matchedLoc.name}, Pune.`,
    activeProjectCount > 0
      ? `${activeProjectCount} verified commercial project${activeProjectCount === 1 ? '' : 's'}`
      : '',
    activePropertyCount > 0
      ? `${activePropertyCount} active listing${activePropertyCount === 1 ? '' : 's'}`
      : '',
    verifiedPsfRangeText ? `Verified rates: ${verifiedPsfRangeText}.` : '',
  ].filter(Boolean);
  const description = descParts.join(' ');
  const canonicalUrl = `${origin}${parsed.canonicalPath}`;

  const faqs: LocalityFaqItem[] = [
    {
      question: `What ${segMeta.assetLabel.toLowerCase()} options are available in ${matchedLoc.name}, Pune?`,
      answer:
        totalActive > 0
          ? `The Leasing Company currently tracks ${activeProjectCount} commercial project${activeProjectCount === 1 ? '' : 's'} and ${activePropertyCount} verified unit listing${activePropertyCount === 1 ? '' : 's'} for ${segMeta.shortLabel.toLowerCase()} in ${matchedLoc.name}, Pune.`
          : `There are currently no active verified ${segMeta.shortLabel.toLowerCase()} listings in ${matchedLoc.name}, Pune. Submit your requirement to be notified when inventory opens.`,
    },
    ...(verifiedPsfRangeText
      ? [
          {
            question: `What is the verified ${segMeta.txLabel.toLowerCase()} rate in ${matchedLoc.name}, Pune?`,
            answer: `Based on active verified listings on TLC, ${segMeta.shortLabel.toLowerCase()} rates in ${matchedLoc.name}, Pune currently range at ${verifiedPsfRangeText} on built-up area.`,
          },
        ]
      : []),
    ...(projectSummaries.length > 0
      ? [
          {
            question: `Which commercial buildings are located in ${matchedLoc.name}, Pune?`,
            answer: `Active commercial buildings in ${matchedLoc.name} include ${projectSummaries
              .slice(0, 6)
              .map((p) => p.officialName)
              .join(', ')}.`,
          },
        ]
      : []),
  ];

  const jsonLd: Record<string, unknown>[] = [
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: `${origin}/` },
        { '@type': 'ListItem', position: 2, name: 'Commercial', item: `${origin}/properties` },
        {
          '@type': 'ListItem',
          position: 3,
          name: `${matchedLoc.name} ${segMeta.shortLabel}`,
          item: canonicalUrl,
        },
      ],
    },
    ...(faqs.length > 0
      ? [
          {
            '@context': 'https://schema.org',
            '@type': 'FAQPage',
            mainEntity: faqs.map((f) => ({
              '@type': 'Question',
              name: f.question,
              acceptedAnswer: {
                '@type': 'Answer',
                text: f.answer,
              },
            })),
          },
        ]
      : []),
  ];

  const nearbyLocalities = allLocalities
    .filter((l) => l.slug !== matchedLoc.slug)
    .slice(0, 8)
    .map((l) => ({
      name: l.name,
      slug: l.slug,
      href: `/commercial/${l.slug}-${parsed.segment}`,
    }));

  return {
    found: true,
    indexable,
    httpStatus: 200,
    robots,
    canonicalPath: parsed.canonicalPath,
    canonicalUrl,
    localityName: matchedLoc.name,
    localitySlug: matchedLoc.slug,
    segment: parsed.segment,
    h1,
    title,
    description,
    activePropertyCount,
    activeProjectCount,
    verifiedPsfRangeText,
    projects: projectSummaries,
    faqs,
    nearbyLocalities,
    jsonLd,
  };
}
