import { type DirectoryProject, type PropertyItem } from '../../src/types/tlc.js';
import {
  formatIndianCurrency,
  formatNumber,
  isRentalTab,
  primaryAmountForProperty,
  resolveStandardTransactionType,
} from '../../src/utils/calculations.js';
import { isPricePrivate } from '../../src/utils/publicPrice.js';
import { buildPropertySeoPath, buildSingleProjectSeoSlug } from '../../src/utils/seoUrls.js';
import { escapeHtmlAttr, injectOgMetaIntoHtml, type OgPageMetadata } from '../og.js';
import { isVerifiedPublicAvailable, projectPublicProperty } from '../projections.js';
import { normalizeLocalityToSeoSlug, type SeoLocalitySlug } from './localitySeoContent.js';
import { buildProjectSlugMap, isProjectSeoEligible, scrubPublicPlaceholder } from './projectSlugs.js';

export const PUNE_OFFICE_CANONICAL_ORIGIN = 'https://www.theleasingcompany.in';

export type PuneOfficeSeoTransaction = 'rent' | 'sale';

export type PuneOfficeLocalityKey =
  | 'kharadi'
  | 'baner'
  | 'viman-nagar'
  | 'hinjewadi'
  | 'wakad'
  | 'hadapsar'
  | 'balewadi';

interface LocalityCopyProfile {
  key: PuneOfficeLocalityKey;
  matchSlug: SeoLocalitySlug;
  displayName: string;
  itHubs: string;
  connectivity: string;
  indicativeRentPsf: string;
  indicativeSalePsf: string;
  rentIntro: string;
  saleIntro: string;
}

export const PUNE_OFFICE_LOCALITY_PROFILES: Record<PuneOfficeLocalityKey, LocalityCopyProfile> = {
  kharadi: {
    key: 'kharadi',
    matchSlug: 'kharadi',
    displayName: 'Kharadi',
    itHubs: 'EON Free Zone, World Trade Center Pune, and Panchshil Business Park',
    connectivity: 'Nagar Road, Pune Airport (15–20 mins), and the Kharadi–Mundhwa Bridge',
    indicativeRentPsf: '₹70–₹115/sq.ft/mo',
    indicativeSalePsf: '₹10,500–₹16,500/sq.ft',
    rentIntro:
      'Kharadi anchors East Pune’s institutional office belt around EON Free Zone, World Trade Center Pune, and Panchshil Business Park. Direct access via Nagar Road and proximity to Pune Airport make it a preferred hub for GCCs, IT/ITES teams, and enterprise occupiers, with indicative Grade-A rents ranging around ₹70–₹115/sq.ft/mo.',
    saleIntro:
      'Investors and owner-occupiers target Kharadi for high-liquidity commercial strata floors and pre-leased IT park suites anchored by World Trade Center Pune and EON Free Zone. Backed by steady multinational absorption and Nagar Road connectivity, indicative commercial office purchase rates in Kharadi typically span ₹10,500–₹16,500/sq.ft.',
  },
  baner: {
    key: 'baner',
    matchSlug: 'baner',
    displayName: 'Baner',
    itHubs: 'Baner Business District, Pancard Club Road commercial belt, and West Pune tech towers',
    connectivity: 'Mumbai–Pune Expressway (NH-48), Aundh, and upcoming Pune Metro Line 3',
    indicativeRentPsf: '₹65–₹105/sq.ft/mo',
    indicativeSalePsf: '₹11,000–₹16,000/sq.ft',
    rentIntro:
      'Baner combines contemporary boutique and Grade-A office towers along Baner Road with immediate Mumbai–Pune Expressway access. Product startups, SaaS companies, and advisory firms shortlist Baner for strong talent catchment across West Pune and indicative office rentals of ₹65–₹105/sq.ft/mo.',
    saleIntro:
      'Commercial office ownership in Baner appeals to growing enterprises and yield-focused investors drawn by NH-48 frontage and Metro Line 3 infrastructure. Modern glass-facade strata buildings along Baner Road generally trade in the indicative ₹11,000–₹16,000/sq.ft range depending on floor plate and parking ratio.',
  },
  'viman-nagar': {
    key: 'viman-nagar',
    matchSlug: 'viman-nagar',
    displayName: 'Viman Nagar',
    itHubs: 'Gigaplex corridor, Solitaire Business Hub Viman Nagar, and Panchshil Tech Park vicinity',
    connectivity: 'Pune International Airport (5–10 mins), Nagar Road, and Pune Metro Aqua Line',
    indicativeRentPsf: '₹75–₹125/sq.ft/mo',
    indicativeSalePsf: '₹12,000–₹18,500/sq.ft',
    rentIntro:
      'Positioned minutes from Pune International Airport and served by the Aqua Line Metro, Viman Nagar attracts corporate regional headquarters, aviation-linked enterprises, and design studios. Ready plug-and-play suites and boutique floors here command indicative rentals around ₹75–₹125/sq.ft/mo.',
    saleIntro:
      'Scarcity of new commercial land parcels near Pune Airport supports resilient capital values for strata offices in Viman Nagar. Buyers benefit from established hospitality, Aqua Line Metro access, and consistent corporate tenant demand, with indicative sale prices in the ₹12,000–₹18,500/sq.ft band.',
  },
  hinjewadi: {
    key: 'hinjewadi',
    matchSlug: 'hinjawadi',
    displayName: 'Hinjewadi',
    itHubs: 'Rajiv Gandhi Infotech Park (Phases 1, 2, and 3) and Embassy TechZone',
    connectivity: 'Mumbai–Pune Expressway, Wakad Flyover, and Pune Metro Line 3 (Hinjewadi–Shivajinagar)',
    indicativeRentPsf: '₹45–₹75/sq.ft/mo',
    indicativeSalePsf: '₹7,500–₹11,500/sq.ft',
    rentIntro:
      'Hinjewadi houses Pune’s largest IT/ITES employment cluster across Rajiv Gandhi Infotech Park Phases 1–3, offering scalable floor plates and cost-efficient campus infrastructure. Express connectivity via NH-48 and Metro Line 3 supports enterprise leasing at indicative rentals of ₹45–₹75/sq.ft/mo.',
    saleIntro:
      'Hinjewadi offers value-oriented commercial office acquisitions for IT service firms and long-horizon investors seeking entry near Rajiv Gandhi Infotech Park. With Metro Line 3 poised to slash commute times toward Shivajinagar, indicative purchase pricing typically spans ₹7,500–₹11,500/sq.ft.',
  },
  wakad: {
    key: 'wakad',
    matchSlug: 'wakad',
    displayName: 'Wakad',
    itHubs: 'Wakad IT/commercial corridor adjoining Hinjewadi Phase 1 and PCMC business nodes',
    connectivity: 'Mumbai–Pune Expressway, Kalewadi Phata, and rapid access to Baner and Hinjewadi',
    indicativeRentPsf: '₹55–₹85/sq.ft/mo',
    indicativeSalePsf: '₹9,000–₹13,500/sq.ft',
    rentIntro:
      'Sitting squarely at the intersection of Hinjewadi, Baner, and Pimpri-Chinchwad, Wakad delivers practical office floors for mid-sized tech firms, engineering consultancies, and regional teams. Direct Expressway access keeps commutes balanced across West Pune, with indicative rents of ₹55–₹85/sq.ft/mo.',
    saleIntro:
      'Wakad’s dense white-collar residential catchment and Mumbai–Pune Expressway frontage fuel consistent end-user and investor demand for compact to mid-sized commercial offices. Indicative acquisition values in newer Wakad business towers range roughly between ₹9,000 and ₹13,500/sq.ft.',
  },
  hadapsar: {
    key: 'hadapsar',
    matchSlug: 'hadapsar',
    displayName: 'Hadapsar',
    itHubs: 'Magarpatta Cybercity, SP Infocity Phursungi, and Hadapsar industrial-commercial belt',
    connectivity: 'Solapur Highway (NH-65), Kharadi–Hadapsar link, and Pune Railway Station access',
    indicativeRentPsf: '₹55–₹90/sq.ft/mo',
    indicativeSalePsf: '₹8,500–₹13,000/sq.ft',
    rentIntro:
      'Hadapsar anchors East-South Pune’s corporate ecosystem via Magarpatta Cybercity and SP Infocity, blending walkable township infrastructure with competitive rentals. Technology delivery centres and shared-services teams frequently lease here at indicative rates of ₹55–₹90/sq.ft/mo.',
    saleIntro:
      'Commercial offices in Hadapsar provide attractive gross yields for investors leveraging the steady occupier base around Magarpatta City and Solapur Highway. Available strata office spaces typically carry indicative capital values between ₹8,500 and ₹13,000/sq.ft.',
  },
  balewadi: {
    key: 'balewadi',
    matchSlug: 'balewadi',
    displayName: 'Balewadi',
    itHubs: 'Balewadi High Street, Cummins India Campus vicinity, and Pune–Bengaluru Highway belt',
    connectivity: 'NH-48 Mumbai–Pune Expressway, Baner Link, and Metro Line 3 access',
    indicativeRentPsf: '₹70–₹115/sq.ft/mo',
    indicativeSalePsf: '₹12,000–₹17,500/sq.ft',
    rentIntro:
      'Anchored by Balewadi High Street’s vibrant dining and corporate ecosystem, Balewadi is West Pune’s flagship address for modern Grade-A offices. Fast-growing tech companies and multinational teams value its walkable amenities and NH-48 frontage, with indicative lease rates of ₹70–₹115/sq.ft/mo.',
    saleIntro:
      'Balewadi commands strong institutional and HNI investor interest due to limited Grade-A supply along Balewadi High Street and seamless expressway connectivity. Modern strata offices in the corridor typically trade at indicative rates between ₹12,000 and ₹17,500/sq.ft.',
  },
};

export const PUNE_OFFICE_LOCALITY_KEYS = Object.keys(
  PUNE_OFFICE_LOCALITY_PROFILES
) as PuneOfficeLocalityKey[];

export interface ParsedPuneOfficeSeoRoute {
  slug: string;
  canonicalPath: string;
  transaction: PuneOfficeSeoTransaction;
  localityKey: PuneOfficeLocalityKey;
}

export const PUNE_OFFICE_SEO_ROUTES: readonly ParsedPuneOfficeSeoRoute[] =
  PUNE_OFFICE_LOCALITY_KEYS.flatMap((localityKey) => [
    {
      slug: `commercial-office-rent-${localityKey}-pune`,
      canonicalPath: `/commercial-office-rent-${localityKey}-pune`,
      transaction: 'rent' as const,
      localityKey,
    },
    {
      slug: `commercial-office-sale-${localityKey}-pune`,
      canonicalPath: `/commercial-office-sale-${localityKey}-pune`,
      transaction: 'sale' as const,
      localityKey,
    },
  ]);

const ROUTE_BY_SLUG = new Map(PUNE_OFFICE_SEO_ROUTES.map((r) => [r.slug, r]));

export function isPuneOfficeSeoCandidatePath(pathname: string): boolean {
  const clean = String(pathname || '').split('?')[0].replace(/\/+$/, '').toLowerCase();
  return /^\/commercial-office-(?:rent|sale)-[^/]+$/i.test(clean);
}

export function parsePuneOfficeSeoPath(pathname: string): ParsedPuneOfficeSeoRoute | null {
  const clean = String(pathname || '').split('?')[0].replace(/^\/+|\/+$/g, '').toLowerCase();
  return ROUTE_BY_SLUG.get(clean) || null;
}

export interface SafePuneOfficeListing {
  code: string;
  url: string;
  title: string;
  location: string;
  transactionLabel: string;
  carpetAreaSqFt: number | null;
  builtUpAreaSqFt: number | null;
  amount: number;
  priceLabel: string;
  psfLabel: string | null;
}

export interface PuneOfficeSeoPageData {
  route: ParsedPuneOfficeSeoRoute;
  profile: LocalityCopyProfile;
  indexable: boolean;
  robots: 'index, follow' | 'noindex, follow';
  title: string;
  description: string;
  h1: string;
  intro: string;
  canonicalUrl: string;
  availableCount: number;
  indicativePsf: string;
  listings: SafePuneOfficeListing[];
  relatedProjects: Array<{ name: string; locality: string; url: string }>;
  relatedLinks: Array<{ label: string; url: string }>;
  structuredData: Record<string, unknown>[];
}

function isCommercialOffice(property: PropertyItem): boolean {
  const typeText = `${property.propertyType || ''} ${property.subType || ''} ${property.tab || ''}`.toLowerCase();
  if (/retail|shop|showroom|warehouse|industrial|godown/.test(typeText)) return false;
  return /office|it|coworking|flex|commercial|business/.test(typeText);
}

function matchesTx(property: PropertyItem, transaction: PuneOfficeSeoTransaction): boolean {
  const std = resolveStandardTransactionType(property.transactionType, property.tab);
  if (transaction === 'rent') return std === 'Lease';
  return std === 'Sale' || std === 'Pre-Leased Sale';
}

export function buildPuneOfficeSeoPageData(
  route: ParsedPuneOfficeSeoRoute,
  allProperties: readonly PropertyItem[],
  allProjects: readonly DirectoryProject[]
): PuneOfficeSeoPageData {
  const profile = PUNE_OFFICE_LOCALITY_PROFILES[route.localityKey];
  const isRent = route.transaction === 'rent';
  const canonicalUrl = `${PUNE_OFFICE_CANONICAL_ORIGIN}${route.canonicalPath}`;

  const matched = allProperties.filter((p) => {
    if (!isVerifiedPublicAvailable(p) || p.portfolio !== 'Commercial') return false;
    const locSlug = normalizeLocalityToSeoSlug(p.location);
    if (locSlug !== profile.matchSlug) return false;
    if (!isCommercialOffice(p)) return false;
    return matchesTx(p, route.transaction);
  });

  const listings: SafePuneOfficeListing[] = matched.slice(0, 24).map((raw) => {
    const p = projectPublicProperty(raw);
    const pricePrivate = isPricePrivate(p);
    const rental = isRentalTab(p.tab);
    const amount = !pricePrivate ? primaryAmountForProperty(p) : 0;
    const priceLabel = amount > 0 ? formatIndianCurrency(amount, rental) : 'Price on Request';
    const carpet =
      p.carpetAreaSqFt != null && Number.isFinite(p.carpetAreaSqFt) && p.carpetAreaSqFt > 0
        ? p.carpetAreaSqFt
        : null;
    const builtUp =
      p.builtUpAreaSqFt != null && Number.isFinite(p.builtUpAreaSqFt) && p.builtUpAreaSqFt > 0
        ? p.builtUpAreaSqFt
        : null;
    const areaForPsf = builtUp ?? carpet;
    const psfLabel =
      amount > 0 && areaForPsf
        ? `₹${Math.round(amount / areaForPsf).toLocaleString('en-IN')}/sq.ft${rental ? '/mo' : ''}`
        : null;

    return {
      code: p.propertyCode || p.id,
      url: buildPropertySeoPath(p),
      title: scrubPublicPlaceholder(
        `${p.projectName || p.propertyType || 'Commercial Office'} — ${profile.displayName}`
      ),
      location: scrubPublicPlaceholder(p.location || `${profile.displayName}, Pune`),
      transactionLabel: isRent ? 'For Rent' : 'For Sale',
      carpetAreaSqFt: carpet,
      builtUpAreaSqFt: builtUp,
      amount,
      priceLabel,
      psfLabel,
    };
  });

  const slugMap = buildProjectSlugMap(allProjects);
  const relatedProjects = allProjects
    .filter(
      (prj) =>
        isProjectSeoEligible(prj) &&
        normalizeLocalityToSeoSlug(prj.locality || '') === profile.matchSlug
    )
    .slice(0, 6)
    .map((prj) => ({
      name: scrubPublicPlaceholder(prj.officialName),
      locality: profile.displayName,
      url: `/projects/${encodeURIComponent(slugMap.get(prj.id) || buildSingleProjectSeoSlug(prj))}`,
    }));

  const oppositeTx: PuneOfficeSeoTransaction = isRent ? 'sale' : 'rent';
  const relatedLinks: Array<{ label: string; url: string }> = [
    {
      label: `Commercial Office Space for ${oppositeTx === 'rent' ? 'Rent' : 'Sale'} in ${profile.displayName}`,
      url: `/commercial-office-${oppositeTx}-${route.localityKey}-pune`,
    },
    ...PUNE_OFFICE_LOCALITY_KEYS.filter((k) => k !== route.localityKey).map((k) => ({
      label: `Office for ${isRent ? 'Rent' : 'Sale'} in ${PUNE_OFFICE_LOCALITY_PROFILES[k].displayName}`,
      url: `/commercial-office-${route.transaction}-${k}-pune`,
    })),
  ];

  const availableCount = matched.length;
  const indexable = availableCount > 0;
  const robots: 'index, follow' | 'noindex, follow' = indexable ? 'index, follow' : 'noindex, follow';
  const indicativePsf = isRent ? profile.indicativeRentPsf : profile.indicativeSalePsf;
  const txWord = isRent ? 'Rent' : 'Sale';

  const h1 = `Commercial Office Space for ${txWord} in ${profile.displayName}, Pune`;
  const title = isRent
    ? `Office Space for Rent in ${profile.displayName}, Pune (${indicativePsf}) | TLC`
    : `Commercial Office for Sale in ${profile.displayName}, Pune (${indicativePsf}) | TLC`;
  const description = indexable
    ? `Browse ${availableCount} verified commercial office spaces for ${txWord.toLowerCase()} in ${profile.displayName}, Pune near ${profile.itHubs}. Indicative pricing: ${indicativePsf}.`
    : `Commercial office spaces for ${txWord.toLowerCase()} in ${profile.displayName}, Pune (${indicativePsf}). Request verified off-market options near ${profile.itHubs} from The Leasing Company.`;
  const intro = isRent ? profile.rentIntro : profile.saleIntro;

  const realEstateAgentLd: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'RealEstateAgent',
    name: 'The Leasing Company',
    url: PUNE_OFFICE_CANONICAL_ORIGIN,
    areaServed: `${profile.displayName}, Pune, Maharashtra, India`,
    makesOffer: listings.slice(0, 12).map((item) => ({
      '@type': 'Offer',
      name: item.title,
      url: `${PUNE_OFFICE_CANONICAL_ORIGIN}${item.url}`,
      priceCurrency: 'INR',
      ...(item.amount > 0 ? { price: item.amount } : {}),
      availability: 'https://schema.org/InStock',
    })),
  };

  const breadcrumbLd: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${PUNE_OFFICE_CANONICAL_ORIGIN}/` },
      { '@type': 'ListItem', position: 2, name: 'Properties', item: `${PUNE_OFFICE_CANONICAL_ORIGIN}/properties` },
      { '@type': 'ListItem', position: 3, name: h1, item: canonicalUrl },
    ],
  };

  return {
    route,
    profile,
    indexable,
    robots,
    title,
    description,
    h1,
    intro,
    canonicalUrl,
    availableCount,
    indicativePsf,
    listings,
    relatedProjects,
    relatedLinks,
    structuredData: [realEstateAgentLd, breadcrumbLd],
  };
}

export function renderPuneOfficeSeoHtml(baseHtml: string, data: PuneOfficeSeoPageData): string {
  const ogMeta: OgPageMetadata = {
    title: data.title,
    description: data.description,
    imageUrl: `${PUNE_OFFICE_CANONICAL_ORIGIN}/assets/aistudio/6959.png_f92cc478.png`,
    canonicalUrl: data.canonicalUrl,
    type: 'website',
    noIndex: !data.indexable,
    robots: data.robots,
    structuredData: data.structuredData,
  };

  const cardsHtml =
    data.listings.length > 0
      ? data.listings
          .map(
            (item) =>
              `<article style="border:1px solid #2A2E37;border-radius:12px;padding:14px;background:#161920;">` +
              `<h2 style="font-size:15px;margin:0 0 6px;"><a href="${escapeHtmlAttr(item.url)}" style="color:#E8C766;text-decoration:none;">${escapeHtmlAttr(item.title)}</a></h2>` +
              `<p style="font-size:13px;color:#C5CCD6;margin:0;">${escapeHtmlAttr(item.location)} · ${escapeHtmlAttr(item.transactionLabel)} · <strong>${escapeHtmlAttr(item.priceLabel)}</strong>` +
              `${item.carpetAreaSqFt ? ` · ${escapeHtmlAttr(formatNumber(item.carpetAreaSqFt))} sq.ft Carpet` : item.builtUpAreaSqFt ? ` · ${escapeHtmlAttr(formatNumber(item.builtUpAreaSqFt))} sq.ft Built-up` : ''}` +
              `${item.psfLabel ? ` · ${escapeHtmlAttr(item.psfLabel)}` : ''}</p>` +
              `</article>`
          )
          .join('')
      : `<div style="border:1px solid #2A2E37;border-radius:12px;padding:18px;background:#161920;">` +
        `<p style="margin:0 0 10px;color:#C5CCD6;">No active public office spaces are currently published for ${escapeHtmlAttr(data.route.transaction)} in ${escapeHtmlAttr(data.profile.displayName)}, Pune. Share your requirement with our Pune commercial desk for off-market availability.</p>` +
        `<a href="/properties" style="color:#D4AF37;font-weight:600;">Explore all verified Pune commercial spaces →</a>` +
        `</div>`;

  const projectsHtml =
    data.relatedProjects.length > 0
      ? `<section style="margin-top:28px;"><h2 style="font-size:18px;margin-bottom:10px;">Top Commercial Buildings in ${escapeHtmlAttr(data.profile.displayName)}</h2><ul style="padding-left:18px;line-height:1.8;">${data.relatedProjects
          .map(
            (p) =>
              `<li><a href="${escapeHtmlAttr(p.url)}" style="color:#E8C766;">${escapeHtmlAttr(p.name)}</a> (${escapeHtmlAttr(p.locality)})</li>`
          )
          .join('')}</ul></section>`
      : '';

  const linksHtml =
    `<nav aria-label="Related Pune commercial hubs" style="margin-top:28px;border-top:1px solid #2A2E37;padding-top:18px;">` +
    `<h2 style="font-size:16px;margin-bottom:10px;">Explore Related Pune Commercial Areas</h2>` +
    `<ul style="display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:8px;list-style:none;padding:0;margin:0;">` +
    data.relatedLinks
      .map(
        (l) =>
          `<li><a href="${escapeHtmlAttr(l.url)}" style="color:#C5CCD6;font-size:13px;">${escapeHtmlAttr(l.label)}</a></li>`
      )
      .join('') +
    `</ul></nav>`;

  const ssrBody =
    `<div id="root"><main data-seo-ssr="pune-office-local" style="min-height:100vh;background:#0F1115;color:#F5F5F2;font-family:system-ui,sans-serif;padding:28px 16px;">` +
    `<div style="max-width:1040px;margin:0 auto;">` +
    `<nav aria-label="Breadcrumb" style="font-size:12px;color:#A3ABB5;margin-bottom:12px;"><a href="/" style="color:#D4AF37;">Home</a> / <a href="/properties" style="color:#D4AF37;">Properties</a> / <span>${escapeHtmlAttr(data.profile.displayName)} Office ${escapeHtmlAttr(data.route.transaction === 'rent' ? 'Rent' : 'Sale')}</span></nav>` +
    `<h1 style="font-size:28px;margin:0 0 10px;line-height:1.25;">${escapeHtmlAttr(data.h1)}</h1>` +
    `<p style="font-size:14px;color:#C5CCD6;line-height:1.65;margin:0 0 12px;">${escapeHtmlAttr(data.intro)}</p>` +
    `<p style="font-size:13px;color:#E8C766;margin:0 0 20px;"><strong>${data.availableCount}</strong> active listing${data.availableCount === 1 ? '' : 's'} · Indicative Range: <strong>${escapeHtmlAttr(data.indicativePsf)}</strong> · Key Hubs: ${escapeHtmlAttr(data.profile.itHubs)}</p>` +
    `<section style="display:grid;gap:12px;">${cardsHtml}</section>` +
    projectsHtml +
    linksHtml +
    `</div></main></div>`;

  const withBody = baseHtml.replace(/<div id="root">[\s\S]*?<\/div>/, () => ssrBody);
  return injectOgMetaIntoHtml(withBody, ogMeta);
}

/**
 * Returns ONLY active (non-noindex, availableCount > 0) TLC-SEO-LOCAL-P001 URLs for /sitemap.xml.
 */
export function getActivePuneOfficeSitemapPaths(
  allProperties: readonly PropertyItem[],
  allProjects: readonly DirectoryProject[]
): string[] {
  const active: string[] = [];
  for (const route of PUNE_OFFICE_SEO_ROUTES) {
    const data = buildPuneOfficeSeoPageData(route, allProperties, allProjects);
    if (data.indexable) {
      active.push(route.canonicalPath);
    }
  }
  return active;
}
