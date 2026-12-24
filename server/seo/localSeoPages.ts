import { InventoryTab, type DirectoryProject, type PropertyItem } from '../../src/types/tlc.js';
import { formatIndianCurrency, formatNumber, isRentalTab, primaryAmountForProperty, resolveStandardTransactionType } from '../../src/utils/calculations.js';
import { isPricePrivate } from '../../src/utils/publicPrice.js';
import { buildPropertySeoPath, buildSingleProjectSeoSlug } from '../../src/utils/seoUrls.js';
import { escapeHtmlAttr, injectOgMetaIntoHtml, type OgPageMetadata } from '../og.js';
import { isVerifiedPublicAvailable, projectPublicProperty } from '../projections.js';
import {
  ASSET_TYPE_LABELS,
  buildCanonicalDirectoryPath,
  LOCALITY_SEO_CONTENT,
  normalizeLocalityToSeoSlug,
  SEO_ASSET_TYPES,
  SEO_LOCALITIES,
  TRANSACTION_LABELS,
  type ParsedCommercialSeoRoute,
  type SeoAssetTypeSlug,
} from './localitySeoContent.js';
import { buildProjectSlugMap, isProjectSeoEligible, scrubPublicPlaceholder } from './projectSlugs.js';

export const CANONICAL_ORIGIN = 'https://www.theleasingcompany.in';

export interface SafeLocalSeoListing {
  code: string;
  url: string;
  title: string;
  projectName: string;
  location: string;
  propertyType: string;
  transaction: string;
  carpetAreaSqFt: number | null;
  builtUpAreaSqFt: number | null;
  furnishing: string;
  priceLabel: string;
  psfLabel: string | null;
}

export interface LocalSeoPageData {
  route: ParsedCommercialSeoRoute;
  indexable: boolean;
  robots: 'index, follow' | 'noindex, follow';
  title: string;
  description: string;
  h1: string;
  canonicalUrl: string;
  availableCount: number;
  psfRangeLabel: string | null;
  psfSampleSize: number;
  overview: string;
  faqs: Array<{ question: string; answer: string }>;
  listings: SafeLocalSeoListing[];
  relatedProjects: Array<{ name: string; locality: string; url: string }>;
  relatedLinks: Array<{ label: string; url: string }>;
  structuredData: Record<string, unknown>[];
}

function matchesAssetType(property: PropertyItem, assetType: SeoAssetTypeSlug): boolean {
  const typeText = `${property.propertyType || ''} ${property.subType || ''} ${property.tab || ''}`.toLowerCase();
  if (assetType === 'pre-leased-properties') {
    return property.tab === InventoryTab.PRE_LEASED || /pre[\s-]*leased/i.test(property.transactionType || '') || /pre[\s-]*leased/i.test(typeText);
  }
  if (assetType === 'office') {
    return /office|it|coworking|flex/i.test(typeText) && !/retail|shop|showroom/i.test(typeText);
  }
  if (assetType === 'retail-shop') {
    return /shop|retail/i.test(typeText) && !/showroom/i.test(typeText);
  }
  if (assetType === 'showroom') {
    return /showroom/i.test(typeText);
  }
  return false;
}

function matchesTransaction(property: PropertyItem, route: ParsedCommercialSeoRoute): boolean {
  const std = resolveStandardTransactionType(property.transactionType, property.tab);
  if (route.assetType === 'pre-leased-properties') {
    return std === 'Pre-Leased Sale' || property.tab === InventoryTab.PRE_LEASED;
  }
  if (route.transaction === 'lease') return std === 'Lease';
  return std === 'Sale' || std === 'Pre-Leased Sale';
}

export function buildLocalSeoPageData(
  route: ParsedCommercialSeoRoute,
  allProperties: readonly PropertyItem[],
  allProjects: readonly DirectoryProject[],
): LocalSeoPageData {
  const profile = LOCALITY_SEO_CONTENT[route.locality];
  const assetMeta = ASSET_TYPE_LABELS[route.assetType];
  const txMeta = TRANSACTION_LABELS[route.transaction];
  const canonicalUrl = `${CANONICAL_ORIGIN}${route.canonicalPath}`;
  const isCityWide = route.locality === 'pune';

  const matched = allProperties.filter((p) => {
    if (!isVerifiedPublicAvailable(p) || p.portfolio !== 'Commercial') return false;
    if (!isCityWide) {
      const locSlug = normalizeLocalityToSeoSlug(p.location);
      if (locSlug !== route.locality) return false;
    }
    if (!matchesAssetType(p, route.assetType)) return false;
    if (!matchesTransaction(p, route)) return false;
    return true;
  });

  const psfSamples: number[] = [];
  const listings: SafeLocalSeoListing[] = matched.slice(0, 24).map((raw) => {
    const p = projectPublicProperty(raw);
    const pricePrivate = isPricePrivate(p);
    const isRental = isRentalTab(p.tab);
    const amount = !pricePrivate ? primaryAmountForProperty(p) : 0;
    const priceLabel = amount > 0 ? formatIndianCurrency(amount, isRental) : 'Price on Request';
    const builtUp = p.builtUpAreaSqFt != null && Number.isFinite(p.builtUpAreaSqFt) && p.builtUpAreaSqFt > 0 ? p.builtUpAreaSqFt : null;
    const carpet = p.carpetAreaSqFt != null && Number.isFinite(p.carpetAreaSqFt) && p.carpetAreaSqFt > 0 ? p.carpetAreaSqFt : null;
    let psfLabel: string | null = null;
    if (amount > 0 && builtUp !== null) {
      const rate = amount / builtUp;
      if (Number.isFinite(rate) && rate > 0) {
        psfSamples.push(rate);
        psfLabel = `₹${Math.round(rate).toLocaleString('en-IN')}/sq.ft (Built-up)`;
      }
    }
    const locDisplay = scrubPublicPlaceholder(p.location) || profile.displayName;
    return {
      code: (p.propertyCode || p.id).trim(),
      url: buildPropertySeoPath(p),
      title: scrubPublicPlaceholder(`${p.projectName || locDisplay} · ${p.propertyType || assetMeta.filterValue}`),
      projectName: scrubPublicPlaceholder(p.projectName) || `${locDisplay} Commercial`,
      location: locDisplay,
      propertyType: scrubPublicPlaceholder(p.propertyType) || assetMeta.filterValue,
      transaction: route.assetType === 'pre-leased-properties' ? 'Pre-Leased Sale' : txMeta.label,
      carpetAreaSqFt: carpet,
      builtUpAreaSqFt: builtUp,
      furnishing: scrubPublicPlaceholder(p.furnishing),
      priceLabel,
      psfLabel,
    };
  });

  // Only expose live asking PSF range when >= 3 verified non-POR listings exist
  let psfRangeLabel: string | null = null;
  if (psfSamples.length >= 3) {
    const min = Math.round(Math.min(...psfSamples));
    const max = Math.round(Math.max(...psfSamples));
    psfRangeLabel = min === max
      ? `₹${min.toLocaleString('en-IN')}/sq.ft (Built-up)`
      : `₹${min.toLocaleString('en-IN')} – ₹${max.toLocaleString('en-IN')}/sq.ft (Built-up)`;
  }

  const slugMap = buildProjectSlugMap(allProjects);
  const relatedProjects = allProjects
    .filter((prj) => isProjectSeoEligible(prj) && (isCityWide || normalizeLocalityToSeoSlug(prj.locality) === route.locality))
    .slice(0, 6)
    .map((prj) => ({
      name: scrubPublicPlaceholder(prj.officialName),
      locality: scrubPublicPlaceholder(prj.locality),
      url: `/projects/${encodeURIComponent(slugMap.get(prj.id) || buildSingleProjectSeoSlug(prj))}`,
    }));

  const relatedLinks: Array<{ label: string; url: string }> = [];
  for (const at of SEO_ASSET_TYPES) {
    if (at === route.assetType) continue;
    const tx = at === 'pre-leased-properties' ? 'sale' : route.transaction;
    const labelSuffix = isCityWide ? 'in Pune' : `in ${profile.displayName}`;
    const actionText = at === 'pre-leased-properties' ? '' : ` for ${TRANSACTION_LABELS[tx].label}`;
    relatedLinks.push({
      label: `${ASSET_TYPE_LABELS[at].plural}${actionText} ${labelSuffix}`,
      url: buildCanonicalDirectoryPath(at, tx, route.locality),
    });
  }
  for (const loc of SEO_LOCALITIES.slice(0, 6)) {
    if (loc === route.locality) continue;
    const actionText = route.assetType === 'pre-leased-properties' ? '' : ` for ${txMeta.label}`;
    relatedLinks.push({
      label: `${assetMeta.plural}${actionText} in ${LOCALITY_SEO_CONTENT[loc].displayName}`,
      url: buildCanonicalDirectoryPath(route.assetType, route.transaction, loc),
    });
  }

  const availableCount = matched.length;
  const indexable = availableCount > 0;
  const robots: 'index, follow' | 'noindex, follow' = indexable ? 'index, follow' : 'noindex, follow';
  const locHeading = isCityWide ? 'Pune' : `${profile.displayName}, Pune`;
  const h1 =
    route.assetType === 'pre-leased-properties'
      ? `${assetMeta.plural} in ${locHeading}`
      : `${assetMeta.plural} for ${txMeta.label} in ${locHeading}`;
  const title = `${h1} | The Leasing Company`;
  const actionPhrase =
    route.assetType === 'pre-leased-properties'
      ? `${assetMeta.plural.toLowerCase()}`
      : `${assetMeta.plural.toLowerCase()} for ${txMeta.label.toLowerCase()}`;
  const description = indexable
    ? `Explore ${availableCount} verified ${actionPhrase} in ${locHeading}.${psfRangeLabel ? ` Verified asking range: ${psfRangeLabel}.` : ''} Compare built-up areas, specs, and schedule a visit.`
    : `View ${actionPhrase} in ${locHeading}. Submit a commercial requirement to receive verified off-market and upcoming options from The Leasing Company.`;

  const breadcrumbLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${CANONICAL_ORIGIN}/` },
      { '@type': 'ListItem', position: 2, name: 'Commercial Properties', item: `${CANONICAL_ORIGIN}/properties` },
      { '@type': 'ListItem', position: 3, name: h1, item: canonicalUrl },
    ],
  };

  const faqLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: profile.faqs.map((faq) => ({
      '@type': 'Question',
      name: faq.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: faq.answer,
      },
    })),
  };

  const structuredData: Record<string, unknown>[] = [breadcrumbLd, faqLd];
  if (listings.length > 0) {
    structuredData.push({
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      name: h1,
      numberOfItems: availableCount,
      itemListElement: listings.slice(0, 12).map((item, idx) => ({
        '@type': 'ListItem',
        position: idx + 1,
        url: `${CANONICAL_ORIGIN}${item.url}`,
        name: item.title,
      })),
    });
  }

  return {
    route,
    indexable,
    robots,
    title,
    description,
    h1,
    canonicalUrl,
    availableCount,
    psfRangeLabel,
    psfSampleSize: psfSamples.length,
    overview: profile.overview,
    faqs: profile.faqs,
    listings,
    relatedProjects,
    relatedLinks,
    structuredData,
  };
}

export function renderLocalSeoHtml(baseHtml: string, data: LocalSeoPageData): string {
  const ogMeta: OgPageMetadata = {
    title: data.title,
    description: data.description,
    imageUrl: `${CANONICAL_ORIGIN}/assets/aistudio/6959.png_f92cc478.png`,
    canonicalUrl: data.canonicalUrl,
    type: 'website',
    noIndex: !data.indexable,
    robots: data.robots,
    structuredData: data.structuredData,
  };

  const cardsHtml = data.listings.length > 0
    ? data.listings.map((item) => (
        `<article style="border:1px solid #E6E3DD;border-radius:12px;padding:12px;margin-bottom:10px;background:#fff;">` +
        `<h2 style="font-size:15px;margin:0 0 4px;"><a href="${escapeHtmlAttr(item.url)}">${escapeHtmlAttr(item.title)}</a></h2>` +
        `<p style="font-size:13px;color:#4B5563;margin:0;">${escapeHtmlAttr(item.location)} · ${escapeHtmlAttr(item.transaction)} · ${escapeHtmlAttr(item.priceLabel)}${item.builtUpAreaSqFt ? ` · ${escapeHtmlAttr(formatNumber(item.builtUpAreaSqFt))} sq.ft Built-up` : ''}${item.psfLabel ? ` · ${escapeHtmlAttr(item.psfLabel)}` : ''}</p>` +
        `</article>`
      )).join('')
    : `<div style="border:1px solid #E6E3DD;border-radius:12px;padding:16px;background:#FAF8F5;">` +
      `<p style="margin:0 0 8px;">No active verified ${escapeHtmlAttr(ASSET_TYPE_LABELS[data.route.assetType].plural.toLowerCase())} are currently listed${data.route.assetType === 'pre-leased-properties' ? '' : ` for ${escapeHtmlAttr(data.route.transaction)}`} in ${escapeHtmlAttr(LOCALITY_SEO_CONTENT[data.route.locality].displayName)}.</p>` +
      `<a href="/properties">Explore all verified Pune commercial listings</a>` +
      `</div>`;

  const faqsHtml = data.faqs.map((f) => (
    `<details style="margin-bottom:8px;"><summary style="font-weight:600;">${escapeHtmlAttr(f.question)}</summary><p style="margin:4px 0 0;color:#4B5563;">${escapeHtmlAttr(f.answer)}</p></details>`
  )).join('');

  const relatedProjectsHtml = data.relatedProjects.length > 0
    ? `<section><h2>Commercial Projects in ${escapeHtmlAttr(LOCALITY_SEO_CONTENT[data.route.locality].displayName)}</h2><ul>${
        data.relatedProjects.map((p) => `<li><a href="${escapeHtmlAttr(p.url)}">${escapeHtmlAttr(p.name)} (${escapeHtmlAttr(p.locality)})</a></li>`).join('')
      }</ul></section>`
    : '';

  const relatedLinksHtml = `<nav aria-label="Related Pune commercial searches"><h2>Related Commercial Searches</h2><ul>${
    data.relatedLinks.map((l) => `<li><a href="${escapeHtmlAttr(l.url)}">${escapeHtmlAttr(l.label)}</a></li>`).join('')
  }</ul></nav>`;

  const ssrBody =
    `<div id="root"><main style="max-width:1040px;margin:0 auto;padding:24px;font-family:system-ui,sans-serif;color:#202629;">` +
    `<nav aria-label="Breadcrumb"><a href="/">Home</a> / <a href="/properties">Commercial Properties</a> / <span>${escapeHtmlAttr(data.h1)}</span></nav>` +
    `<h1>${escapeHtmlAttr(data.h1)}</h1>` +
    `<p><strong>${data.availableCount}</strong> verified commercial listing(s) available${data.psfRangeLabel ? ` · Verified asking range: <strong>${escapeHtmlAttr(data.psfRangeLabel)}</strong> (n=${data.psfSampleSize})` : ''}.</p>` +
    `<p><a href="/properties" style="display:inline-block;padding:10px 16px;background:#FF6B00;color:#fff;border-radius:8px;text-decoration:none;font-weight:600;">Submit Requirement / Enquire with TLC</a></p>` +
    `<section>${cardsHtml}</section>` +
    `<section><h2>Market Overview</h2><p>${escapeHtmlAttr(data.overview)}</p></section>` +
    relatedProjectsHtml +
    `<section><h2>Frequently Asked Questions</h2>${faqsHtml}</section>` +
    relatedLinksHtml +
    `</main></div>`;

  const withBody = baseHtml.replace(/<div id="root">[\s\S]*?<\/div>/, () => ssrBody);
  return injectOgMetaIntoHtml(withBody, ogMeta);
}

// Bounded short-TTL public cache (60s)
const SEO_CACHE_TTL_MS = 60_000;
let cachedSnapshot: { expiresAt: number; properties: readonly PropertyItem[]; projects: readonly DirectoryProject[] } | null = null;

export function invalidateLocalSeoCache(): void {
  cachedSnapshot = null;
}

export async function getBoundedPublicSeoData(
  loadProperties: () => Promise<readonly PropertyItem[]>,
  loadProjects: () => Promise<readonly DirectoryProject[]>,
): Promise<{ properties: readonly PropertyItem[]; projects: readonly DirectoryProject[] }> {
  const now = Date.now();
  if (cachedSnapshot && cachedSnapshot.expiresAt > now) {
    return { properties: cachedSnapshot.properties, projects: cachedSnapshot.projects };
  }
  const [properties, projects] = await Promise.all([loadProperties(), loadProjects()]);
  cachedSnapshot = { expiresAt: now + SEO_CACHE_TTL_MS, properties, projects };
  return { properties, projects };
}
