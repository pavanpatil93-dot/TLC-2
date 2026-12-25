import { slugifySeoToken, SEO_CANONICAL_ORIGIN } from './seoUrls.js';

export interface CommercialUrlInput {
  type?: string | null;
  tx?: string | null;
  project?: string | null;
  locality?: string | null;
  city?: string | null;
  serial?: string | null;
}

export interface CommercialFaqItem {
  question: string;
  answer: string;
}

export interface CommercialSeoMeta {
  title: string;
  description: string;
  canonicalUrl: string;
  robots: 'index,follow' | 'noindex,follow';
  ogTitle: string;
  ogDescription: string;
  ogUrl: string;
  ogImage?: string;
  faqs: CommercialFaqItem[];
  jsonLd: Record<string, unknown>[];
}

function cleanParts(parts: Array<string | null | undefined>): string {
  return parts
    .map((p) => slugifySeoToken(p, 64))
    .filter(Boolean)
    .join('-');
}

/**
 * Pattern 1: /commercial/{type}-for-{tx}-{project}-{locality}-{city}-{serial}
 * Empty segments (e.g., standalone units without a project) are cleanly omitted.
 */
export function buildCommercialPropertyUrl(input: CommercialUrlInput): string {
  const type = slugifySeoToken(input.type || 'office', 40);
  const tx = slugifySeoToken(input.tx || 'lease', 24);
  const suffix = cleanParts([input.project, input.locality, input.city, input.serial]);
  return suffix ? `/commercial/${type}-for-${tx}-${suffix}` : `/commercial/${type}-for-${tx}`;
}

/**
 * Pattern 2: /commercial/{type}-for-{tx}-{project}-{locality}-{city}
 */
export function buildCommercialProjectTypeTxHubUrl(input: CommercialUrlInput): string {
  const type = slugifySeoToken(input.type || 'office', 40);
  const tx = slugifySeoToken(input.tx || 'lease', 24);
  const suffix = cleanParts([input.project, input.locality, input.city]);
  return suffix ? `/commercial/${type}-for-${tx}-${suffix}` : `/commercial/${type}-for-${tx}`;
}

/**
 * Pattern 3: /commercial/{type}-for-{tx}-{locality}-{city}
 */
export function buildCommercialLocalityHubUrl(input: CommercialUrlInput): string {
  const type = slugifySeoToken(input.type || 'office', 40);
  const tx = slugifySeoToken(input.tx || 'lease', 24);
  const suffix = cleanParts([input.locality, input.city]);
  return suffix ? `/commercial/${type}-for-${tx}-${suffix}` : `/commercial/${type}-for-${tx}`;
}

/**
 * Pattern 4: /commercial/{type}-for-{tx}-{city}
 */
export function buildCommercialCityHubUrl(input: CommercialUrlInput): string {
  const type = slugifySeoToken(input.type || 'office', 40);
  const tx = slugifySeoToken(input.tx || 'lease', 24);
  const suffix = cleanParts([input.city]);
  return suffix ? `/commercial/${type}-for-${tx}-${suffix}` : `/commercial/${type}-for-${tx}`;
}

/**
 * Pattern 5: /commercial/project-{project}-{locality}-{city}
 */
export function buildCommercialProjectHubUrl(input: CommercialUrlInput): string {
  const suffix = cleanParts([input.project, input.locality, input.city]);
  return suffix ? `/commercial/project-${suffix}` : '/commercial/project';
}

export type ParsedCommercialRoute =
  | { kind: 'project-hub'; slug: string }
  | { kind: 'type-tx'; typeSlug: string; txSlug: string; rest: string; hasSerial: boolean };

/**
 * Parses any /commercial/... path cleanly without hardcoded city names.
 */
export function parseCommercialPath(pathname: string): ParsedCommercialRoute | null {
  const clean = pathname.split('?')[0].replace(/\/+$/, '');
  const match = clean.match(/^\/commercial\/([a-z0-9-]+)$/i);
  if (!match) return null;
  const slug = match[1].toLowerCase();

  if (slug.startsWith('project-')) {
    return { kind: 'project-hub', slug: slug.slice('project-'.length) };
  }

  const txMatch = slug.match(/^([a-z0-9-]+)-for-([a-z0-9-]+?)(?:-(.+))?$/);
  if (!txMatch) return null;
  const typeSlug = txMatch[1];
  const txSlug = txMatch[2];
  const rest = txMatch[3] || '';
  const hasSerial = /(?:^|-)[a-z0-9]{2,}\d{2,}$/.test(rest);
  return { kind: 'type-tx', typeSlug, txSlug, rest, hasSerial };
}

function titleCase(str: string): string {
  return str
    .split(/[\s-]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

export function buildCommercialHubFaqs(params: {
  typeLabel: string;
  txLabel: string;
  locationLabel: string;
  activeCount: number;
  priceRangeText?: string;
  sizeRangeText?: string;
}): CommercialFaqItem[] {
  const { typeLabel, txLabel, locationLabel, activeCount, priceRangeText, sizeRangeText } = params;
  return [
    {
      question: `How many ${typeLabel} spaces are available for ${txLabel} in ${locationLabel}?`,
      answer:
        activeCount > 0
          ? `There are currently ${activeCount} verified ${typeLabel} listings available for ${txLabel} in ${locationLabel}.`
          : `There are currently no active ${typeLabel} listings in ${locationLabel}. Check back soon or submit your requirement.`,
    },
    {
      question: `What is the typical price range for ${typeLabel} for ${txLabel} in ${locationLabel}?`,
      answer: priceRangeText
        ? `Listed ${typeLabel} spaces for ${txLabel} in ${locationLabel} currently range between ${priceRangeText}.`
        : `Pricing for ${typeLabel} in ${locationLabel} is available on request depending on floor, fit-out, and lease terms.`,
    },
    {
      question: `What sizes are available for ${typeLabel} in ${locationLabel}?`,
      answer: sizeRangeText
        ? `Available unit sizes range from ${sizeRangeText}.`
        : `Sizes vary by building and floor plate; contact The Leasing Company for current availability.`,
    },
    {
      question: `How can I schedule a site visit for ${typeLabel} in ${locationLabel}?`,
      answer: `Open any listing to book a site visit or send an enquiry directly through The Leasing Company.`,
    },
  ];
}

export function buildCommercialSeoMeta(params: {
  path: string;
  isProperty: boolean;
  typeLabel: string;
  txLabel: string;
  projectLabel?: string;
  localityLabel?: string;
  cityLabel?: string;
  activeCount: number;
  imageUrl?: string;
  priceRangeText?: string;
  sizeRangeText?: string;
  itemUrls?: string[];
  origin?: string;
}): CommercialSeoMeta {
  const origin = (params.origin || SEO_CANONICAL_ORIGIN).replace(/\/+$/, '');
  const canonicalUrl = `${origin}${params.path.startsWith('/') ? params.path : `/${params.path}`}`;
  const locationParts = [params.projectLabel, params.localityLabel, params.cityLabel].filter(Boolean);
  const locationLabel = locationParts.join(', ') || 'Commercial Real Estate';
  const countPrefix = params.isProperty
    ? ''
    : params.activeCount >= 25
      ? '25+ '
      : params.activeCount > 0
        ? `${params.activeCount} `
        : '';

  const title = `${countPrefix}${titleCase(params.typeLabel)} for ${titleCase(params.txLabel)} in ${locationLabel} | The Leasing Company`;
  const description = params.isProperty
    ? `Explore ${titleCase(params.typeLabel)} for ${titleCase(params.txLabel)} in ${locationLabel}. View specs, pricing, photos, and schedule a site visit.`
    : params.activeCount > 0
      ? `Browse ${params.activeCount} verified ${titleCase(params.typeLabel)} listings for ${titleCase(params.txLabel)} in ${locationLabel}.${params.priceRangeText ? ` Price range: ${params.priceRangeText}.` : ''}`
      : `Explore ${titleCase(params.typeLabel)} options for ${titleCase(params.txLabel)} in ${locationLabel}. Submit your requirement for off-market options.`;

  const robots: 'index,follow' | 'noindex,follow' =
    params.isProperty || params.activeCount > 0 ? 'index,follow' : 'noindex,follow';

  const breadcrumbItems = [
    { name: 'Home', item: `${origin}/` },
    { name: 'Commercial', item: `${origin}/commercial` },
    { name: locationLabel, item: canonicalUrl },
  ].map((b, idx) => ({
    '@type': 'ListItem',
    position: idx + 1,
    name: b.name,
    item: b.item,
  }));

  const breadcrumbSchema: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: breadcrumbItems,
  };

  if (params.isProperty) {
    const listingSchema: Record<string, unknown> = {
      '@context': 'https://schema.org',
      '@type': 'RealEstateListing',
      name: title,
      description,
      url: canonicalUrl,
      ...(params.imageUrl ? { image: params.imageUrl } : {}),
    };
    return {
      title,
      description,
      canonicalUrl,
      robots,
      ogTitle: title,
      ogDescription: description,
      ogUrl: canonicalUrl,
      ogImage: params.imageUrl,
      faqs: [],
      jsonLd: [listingSchema, breadcrumbSchema],
    };
  }

  const faqs = buildCommercialHubFaqs({
    typeLabel: params.typeLabel,
    txLabel: params.txLabel,
    locationLabel,
    activeCount: params.activeCount,
    priceRangeText: params.priceRangeText,
    sizeRangeText: params.sizeRangeText,
  });

  const itemListSchema: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: title,
    numberOfItems: params.activeCount,
    itemListElement: (params.itemUrls ?? []).slice(0, 50).map((url, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      url: url.startsWith('http') ? url : `${origin}${url}`,
    })),
  };

  const faqSchema: Record<string, unknown> = {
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
  };

  return {
    title,
    description,
    canonicalUrl,
    robots,
    ogTitle: title,
    ogDescription: description,
    ogUrl: canonicalUrl,
    ogImage: params.imageUrl,
    faqs,
    jsonLd: [itemListSchema, breadcrumbSchema, faqSchema],
  };
}

/**
 * Generates XML sitemap entries for all active /commercial/ URLs (excluding empty/draft/noindex pages).
 */
export function buildCommercialSitemapXml(
  entries: Array<{ path: string; lastmod?: string; changefreq?: string; priority?: string }>,
  origin = SEO_CANONICAL_ORIGIN
): string {
  const base = origin.replace(/\/+$/, '');
  const urls = entries
    .map((e) => {
      const loc = `${base}${e.path.startsWith('/') ? e.path : `/${e.path}`}`;
      const lastmod = e.lastmod ? `<lastmod>${e.lastmod.slice(0, 10)}</lastmod>` : '';
      const changefreq = e.changefreq ? `<changefreq>${e.changefreq}</changefreq>` : '';
      const priority = e.priority ? `<priority>${e.priority}</priority>` : '';
      return `<url><loc>${loc}</loc>${lastmod}${changefreq}${priority}</url>`;
    })
    .join('');
  return `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`;
}
