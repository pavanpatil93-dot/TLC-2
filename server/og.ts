import fs from 'node:fs';
import { isPrivateProjectDraft } from './projectDraft.js';
import path from 'node:path';
import { Request } from 'express';
import { DirectoryProject, PropertyItem, PropertyMediaItem } from '../src/types/tlc.js';
import { formatIndianCurrency, formatNumber, isRentalTab, primaryAmountForProperty } from '../src/utils/calculations.js';
import { isPricePrivate } from '../src/utils/publicPrice.js';
import { sanitizePublicDeveloperName } from '../src/utils/projectDirectoryClassifier.js';
import { resolvePropertyMedia } from '../src/utils/projectMedia.js';
import {
  buildPropertySeoSlug,
  extractPropertyCodeCandidates,
  findPropertyInListBySlugOrCode,
  slugifySeoToken,
} from '../src/utils/seoUrls.js';
import { ServerRuntimeConfig } from './config.js';
import { TlcDataRepository } from './db.js';
import { MasterSheetService } from './masterSheet.js';
import { isVerifiedPublicAvailable, isApprovedPropertyMedia, projectPublicProperty } from './projections.js';
import { databaseProjectAuthorityEnabled } from './databasePublication.js';
import { isProjectPubliclyVisible } from './projectCleanup.js';
import { isProjectSeoEligible, resolveProjectBySlugOrId, scrubPublicPlaceholder } from './seo/projectSlugs.js';
import { parseCommercialSeoRoute } from './seo/localitySeoContent.js';
import { buildLocalSeoPageData } from './seo/localSeoPages.js';
import {
  buildCommercialSeoMeta,
  parseCommercialPath,
} from '../src/utils/globalCommercialSeo.js';
import {
  parseLocalityCommercialPath,
  resolveDynamicLocalitySeoPage,
} from '../src/utils/localitySeoPages.js';

export interface OgPageMetadata {
  title: string;
  ogTitle?: string;
  siteName?: string;
  description: string;
  imageUrl: string;
  canonicalUrl: string;
  type: 'website' | 'article';
  noIndex?: boolean;
  robots?: string;
  httpStatus?: number;
  rootHtml?: string;
  structuredData?: Record<string, unknown> | Record<string, unknown>[];
}

export function slugifyText(input: string): string {
  return slugifySeoToken(input, 96);
}

/**
 * Resolves a property record from `db` given either:
 * - A descriptive SEO slug (`gera-imperium-alpha-office-for-lease-kharadi-tlc123`)
 * - A legacy propertyCode (`tlc123`, `CLI-0068`, `TLC-KH-01`)
 * - An internal property ID
 */
export async function resolvePropertyBySlugOrId(
  db: Pick<TlcDataRepository, 'isConfigured' | 'getPropertyByIdOrCode'> & Partial<Pick<TlcDataRepository, 'listProperties'>>,
  rawSlugOrId: string
): Promise<PropertyItem | null> {
  if (typeof db.isConfigured === 'function' && !db.isConfigured()) return null;
  const decoded = decodeURIComponent(String(rawSlugOrId || '')).trim();
  if (!decoded) return null;
  const lower = decoded.toLowerCase();
  const fullSlug = slugifySeoToken(lower, 180);

  if (typeof db.getPropertyByIdOrCode === 'function') {
    const candidates = extractPropertyCodeCandidates(decoded);
    for (const candidate of candidates) {
      const found = await db.getPropertyByIdOrCode(candidate).catch(() => null);
      if (!found) continue;
      const foundCodeSlug = slugifySeoToken(found.propertyCode || found.id, 64);
      const foundIdLower = String(found.id || '').trim().toLowerCase();
      const foundCodeLower = String(found.propertyCode || '').trim().toLowerCase();
      if (
        candidate === lower ||
        foundIdLower === lower ||
        foundCodeLower === lower ||
        (foundCodeSlug && (fullSlug === foundCodeSlug || fullSlug.endsWith(`-${foundCodeSlug}`)))
      ) {
        return found;
      }
    }
  }

  if (typeof db.listProperties === 'function') {
    const all = await db.listProperties().catch(() => [] as PropertyItem[]);
    return findPropertyInListBySlugOrCode(all, decoded);
  }

  return null;
}

export function isSafePublicImageUrl(rawUrl: string): boolean {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed || trimmed.length > 2048) return false;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
  if (parsed.username || parsed.password) return false;

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return false;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    return false;
  }

  // Block IPv6 loopback, link-local, unique-local, and IPv4-mapped addresses
  if (host.includes(':')) {
    if (
      host === '::1' ||
      host === '::' ||
      host.startsWith('fc') ||
      host.startsWith('fd') ||
      host.startsWith('fe8') ||
      host.startsWith('fe9') ||
      host.startsWith('fea') ||
      host.startsWith('feb') ||
      host.startsWith('::ffff:')
    ) {
      return false;
    }
    return false;
  }

  // Block private, loopback, link-local, CGNAT, and reserved IPv4 literals
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const octets = ipv4Match.slice(1).map((n) => Number(n));
    if (octets.some((n) => n < 0 || n > 255)) return false;
    const [a, b] = octets;
    if (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      a >= 224
    ) {
      return false;
    }
  }

  return true;
}

export function resolveRequestOrigin(req: Request, config: ServerRuntimeConfig): string {
  const fwdProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  const fwdHost = String(req.headers['x-forwarded-host'] || '').split(',')[0].trim();
  const rawHost = fwdHost || req.get('host') || '';

  if (rawHost && !rawHost.includes('://') && !rawHost.includes('/') && !rawHost.includes('@')) {
    const isLocalHost = /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(rawHost);
    const proto = fwdProto === 'http' || fwdProto === 'https' ? fwdProto : isLocalHost ? 'http' : 'https';
    try {
      const candidate = new URL(`${proto}://${rawHost}`).origin.toLowerCase();
      if (config.resolvedAllowedOrigins.includes(candidate)) {
        return candidate;
      }
      if (!config.isProduction && isLocalHost) {
        return candidate;
      }
    } catch {
      // Fall through to canonical public hostname
    }
  }

  return config.publicHostname;
}

export function findProjectBySlugOrId(
  projects: DirectoryProject[],
  identifier: string
): DirectoryProject | null {
  const visible = projects.filter(
    (p) => p.division === 'Commercial' && !isPrivateProjectDraft(p) && isProjectPubliclyVisible(p as any)
  );
  const resolved = resolveProjectBySlugOrId(visible, identifier);
  if (resolved) return resolved.project;

  const clean = decodeURIComponent(String(identifier || '')).trim().toLowerCase();
  if (!clean) return null;

  const byExactSlug = visible.find(
    (p) => `${slugifyText(p.officialName)}-${slugifyText(p.locality)}` === clean
  );
  if (byExactSlug) return byExactSlug;

  const strippedPrj = clean.replace(/^prj-/, '');
  return (
    visible.find(
      (p) =>
        p.id.toLowerCase().replace(/^prj-/, '') === strippedPrj ||
        slugifyText(p.officialName) === strippedPrj
    ) ?? null
  );
}

function scrubPublicSeoText(value: string): string {
  return String(value || '')
    .replace(
      /(?<![A-Za-z0-9])(?:\+?91[\s.-]?)?(?:\(?0\d{2,4}\)?[\s.-]?)?(?:[6-9]\d{4}[\s.-]?\d{5}|[6-9]\d{2}[\s.-]?\d{3}[\s.-]?\d{4}|0\d{2,3}[\s.-]?\d{6,8})(?![A-Za-z0-9])/g,
      (match) => {
        const digits = match.replace(/\D/g, '');
        return digits.length >= 10 && digits.length <= 13 ? '' : match;
      }
    )
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function escapeHtmlAttr(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function injectOgMetaIntoHtml(html: string, meta: OgPageMetadata): string {
  const safeTitle = escapeHtmlAttr(meta.title);
  const safeOgTitle = escapeHtmlAttr(meta.ogTitle || meta.title);
  const safeSiteName = escapeHtmlAttr(
    meta.siteName || "The Leasing Company | India's First & Only Commercial Property Portal"
  );
  const safeDesc = escapeHtmlAttr(meta.description);
  const safeImg = escapeHtmlAttr(meta.imageUrl);
  const safeUrl = escapeHtmlAttr(meta.canonicalUrl);

  // Replace existing route metadata, including multiline tags, without duplicate
  // canonical or Open Graph values inherited from the generic application shell.
  let out = html
    .replace(/<title>[\s\S]*?<\/title>/gi, '')
    .replace(/<meta\s+[^>]*(?:name=["'](?:description|twitter:[^"']+|robots)["']|property=["']og:[^"']+["'])[^>]*>/gi, '')
    .replace(/<link\s+[^>]*rel=["']canonical["'][^>]*>/gi, '')
    .replace(/<script\s+[^>]*type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>/gi, '');

  const safeJsonLd =
    !meta.noIndex && meta.structuredData
      ? `<script type="application/ld+json">${JSON.stringify(meta.structuredData).replace(/</g, '\\u003c')}</script>`
      : '';

  const robotsContent = meta.robots || (meta.noIndex ? 'noindex' : '');
  const extraTags = [
    robotsContent ? `<meta name="robots" content="${escapeHtmlAttr(robotsContent)}" />` : '',
    `<title>${safeTitle}</title>`,
    `<meta name="description" content="${safeDesc}" />`,
    `<meta property="og:title" content="${safeOgTitle}" />`,
    `<meta property="og:description" content="${safeDesc}" />`,
    `<link rel="canonical" href="${safeUrl}" />`,
    `<meta property="og:type" content="${meta.type}" />`,
    `<meta property="og:site_name" content="${safeSiteName}" />`,
    `<meta property="og:url" content="${safeUrl}" />`,
    `<meta property="og:image" content="${safeImg}" />`,
    `<meta property="og:image:secure_url" content="${safeImg}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${safeOgTitle}" />`,
    `<meta name="twitter:description" content="${safeDesc}" />`,
    `<meta name="twitter:image" content="${safeImg}" />`,
    safeJsonLd,
  ].filter(Boolean).join('\n    ');

  out = out.replace(/<\/head>/i, () => `    ${extraTags}\n  </head>`);
  if (meta.rootHtml) {
    out = out.replace(/<div\s+id=["']root["']\s*>[\s\S]*?<\/div>/i, () => `<div id="root">${meta.rootHtml}</div>`);
  }
  return out;
}

export function decodeDataImageUrl(dataUrl: string): { buffer: Buffer; contentType: string } | null {
  const match = dataUrl.match(/^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,(.+)$/i);
  if (!match) return null;
  const contentType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length === 0) return null;
  return { buffer, contentType };
}

function readFallbackBrandAsset(): { buffer: Buffer; contentType: string } {
  const candidates = [
    path.resolve(process.cwd(), 'public/assets/aistudio/6959.png_f92cc478.png'),
    path.resolve(process.cwd(), 'dist/assets/aistudio/6959.png_f92cc478.png'),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      return {
        buffer: fs.readFileSync(p),
        contentType: 'image/png',
      };
    }
  }
  // Minimal 1x1 warm neutral PNG fallback if brand file is absent
  return {
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8+eXLfwAJqwP1P6W4nAAAAABJRU5ErkJggg==',
      'base64'
    ),
    contentType: 'image/png',
  };
}

export async function resolveBinaryCoverImage(
  kind: 'property' | 'project',
  identifier: string,
  db: TlcDataRepository,
  masterSheet: MasterSheetService
): Promise<{ buffer: Buffer; contentType: string; isBrandFallback: boolean }> {
  try {
    if (!db.isConfigured()) {
      return { ...readFallbackBrandAsset(), isBrandFallback: true };
    }

    const [centralMedia, projectsFromDb] = await Promise.all([
      db.listCentralMedia().catch(() => [] as PropertyMediaItem[]),
      db.listProjects().catch(() => [] as DirectoryProject[]),
    ]);

    let projects = projectsFromDb;
    if (!databaseProjectAuthorityEnabled() && projects.length === 0 && masterSheet.isConfigured() && masterSheet.isAuthorizedSheet()) {
      const live = await masterSheet.fetchActiveProjects(false).catch(() => null);
      if (live) projects = live.projects;
    }

    const approvedCentral = centralMedia.filter(
      (m) => m.approvedForPublic && m.approvalStatus === 'Approved'
    );

    let chosenUrl: string | undefined;

    if (kind === 'property') {
      const prop = await resolvePropertyBySlugOrId(db, identifier);
      if (prop && isVerifiedPublicAvailable(prop)) {
        const resolved = resolvePropertyMedia(
          {
            ...prop,
            images: [],
            mediaItems: (prop.mediaItems ?? []).filter((m) => isApprovedPropertyMedia(prop, m)),
          },
          approvedCentral,
          projects,
          false
        );
        chosenUrl = resolved.whatsappThumbnail?.url || resolved.coverPhoto?.url;
      }
    } else {
      const prj = findProjectBySlugOrId(projects, identifier);
      if (prj) {
        const projectMatches = approvedCentral.filter(
          (m) => m.scope === 'PROJECT' && m.projectId === prj.id && !m.propertyId && !m.propertyCode
        );
        const coverFirst = [...projectMatches].sort((a, b) => {
          if (a.isProjectCover && !b.isProjectCover) return -1;
          if (!a.isProjectCover && b.isProjectCover) return 1;
          return (a.displayOrder ?? 999) - (b.displayOrder ?? 999);
        });
        chosenUrl = coverFirst[0]?.url;
      }
    }

    if (chosenUrl) {
      if (chosenUrl.startsWith('data:image/')) {
        const decoded = decodeDataImageUrl(chosenUrl);
        if (decoded) {
          return { ...decoded, isBrandFallback: false };
        }
      } else if (isSafePublicImageUrl(chosenUrl)) {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 4000);
        try {
          const imgResp = await fetch(chosenUrl, {
            redirect: 'error',
            signal: controller.signal,
          });
          if (imgResp.ok) {
            const rawCt = (imgResp.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
            if (/^image\/(png|jpeg|jpg|webp|gif)$/.test(rawCt)) {
              const contentLength = Number(imgResp.headers.get('content-length') || 0);
              const MAX_OG_IMAGE_BYTES = 5 * 1024 * 1024;
              if (!contentLength || contentLength <= MAX_OG_IMAGE_BYTES) {
                const arrayBuf = await imgResp.arrayBuffer();
                if (arrayBuf.byteLength > 0 && arrayBuf.byteLength <= MAX_OG_IMAGE_BYTES) {
                  return {
                    buffer: Buffer.from(arrayBuf),
                    contentType: rawCt === 'image/jpg' ? 'image/jpeg' : rawCt,
                    isBrandFallback: false,
                  };
                }
              }
            }
          }
        } finally {
          clearTimeout(timeout);
        }
      }
    }
  } catch {
    // Fall back cleanly to official TLC asset
  }

  return { ...readFallbackBrandAsset(), isBrandFallback: true };
}

export async function buildOgMetadataForRoutePath(
  pathname: string,
  _req: Request,
  _config: ServerRuntimeConfig,
  db: TlcDataRepository,
  masterSheet: MasterSheetService
): Promise<OgPageMetadata | null> {
  const origin = 'https://www.theleasingcompany.in';
  const localityParsed = parseLocalityCommercialPath(pathname);
  if (localityParsed) {
    try {
      const [allProps, rawProjects] = await Promise.all([
        db.isConfigured() ? db.listProperties().catch(() => [] as PropertyItem[]) : Promise.resolve([] as PropertyItem[]),
        db.isConfigured() ? db.listProjects().catch(() => [] as DirectoryProject[]) : Promise.resolve([] as DirectoryProject[]),
      ]);
      const editedProjects =
        db.isConfigured() && typeof (db as Partial<TlcDataRepository>).applyProjectEdits === 'function'
          ? await db.applyProjectEdits(rawProjects).catch(() => rawProjects)
          : rawProjects;
      const publicProjects = editedProjects.filter(
        (p) =>
          p.division === 'Commercial' &&
          !isPrivateProjectDraft(p) &&
          isProjectPubliclyVisible(p as Parameters<typeof isProjectPubliclyVisible>[0])
      );
      const liveProps = allProps.filter(isVerifiedPublicAvailable);
      const pageData = resolveDynamicLocalitySeoPage(pathname, publicProjects, liveProps, origin);
      if (pageData) {
        if (!pageData.found) {
          return {
            title: pageData.title,
            description: pageData.description,
            imageUrl: `${origin}/assets/aistudio/6959.png_f92cc478.png`,
            canonicalUrl: pageData.canonicalUrl,
            httpStatus: 404,
            noIndex: true,
            robots: 'noindex, nofollow',
            rootHtml:
              '<main><h1>Commercial Locality Not Found</h1><p>The requested commercial locality page could not be found.</p><nav><a href="/projects">Explore Commercial Projects</a> · <a href="/properties">Browse Commercial Properties</a></nav></main>',
            type: 'website',
          };
        }

        const snapshotItems = [
          pageData.activeProjectCount > 0
            ? `<div><dt>Verified Projects</dt><dd>${pageData.activeProjectCount}</dd></div>`
            : '',
          pageData.activePropertyCount > 0
            ? `<div><dt>Active Listings</dt><dd>${pageData.activePropertyCount}</dd></div>`
            : '',
          pageData.verifiedPsfRangeText
            ? `<div><dt>Verified Rate Range</dt><dd>${escapeHtmlAttr(pageData.verifiedPsfRangeText)}</dd></div>`
            : '',
        ]
          .filter(Boolean)
          .join('');

        const projectLinksHtml =
          pageData.projects.length > 0
            ? `<section><h2>Commercial Projects in ${escapeHtmlAttr(pageData.localityName)}</h2><ul>${pageData.projects
                .map(
                  (prj) =>
                    `<li><a href="${escapeHtmlAttr(prj.href)}">${escapeHtmlAttr(prj.officialName)}</a>${prj.developerName ? ` — ${escapeHtmlAttr(prj.developerName)}` : ''}${prj.areaRange ? ` · ${escapeHtmlAttr(prj.areaRange)}` : ''}</li>`
                )
                .join('')}</ul></section>`
            : '';

        const faqsHtml =
          pageData.faqs.length > 0
            ? `<section><h2>Frequently Asked Questions</h2>${pageData.faqs
                .map(
                  (f) =>
                    `<details open><summary>${escapeHtmlAttr(f.question)}</summary><p>${escapeHtmlAttr(f.answer)}</p></details>`
                )
                .join('')}</section>`
            : '';

        const nearbyHtml =
          pageData.nearbyLocalities.length > 0
            ? `<nav aria-label="Nearby Pune commercial localities">${pageData.nearbyLocalities
                .map((n) => `<a href="${escapeHtmlAttr(n.href)}">${escapeHtmlAttr(n.name)}</a>`)
                .join(' · ')}</nav>`
            : '';

        const rootHtml = [
          '<main><article>',
          `<h1>${escapeHtmlAttr(pageData.h1)}</h1>`,
          `<p>${escapeHtmlAttr(pageData.description)}</p>`,
          snapshotItems ? `<section><h2>Market Snapshot</h2><dl>${snapshotItems}</dl></section>` : '',
          projectLinksHtml,
          faqsHtml,
          nearbyHtml,
          '</article></main>',
        ]
          .filter(Boolean)
          .join('');

        return {
          title: pageData.title,
          description: pageData.description,
          imageUrl: `${origin}/assets/aistudio/6959.png_f92cc478.png`,
          canonicalUrl: pageData.canonicalUrl,
          httpStatus: 200,
          noIndex: !pageData.indexable,
          robots: pageData.robots,
          rootHtml,
          type: 'website',
          structuredData: pageData.jsonLd,
        };
      }
    } catch {
      // Fall through cleanly
    }
  }
  const commercialParsed = parseCommercialPath(pathname);
  if (commercialParsed) {
    try {
      const allProps = await db.listProperties().catch(() => [] as PropertyItem[]);
      const liveProps = allProps.filter(isVerifiedPublicAvailable);
      if (commercialParsed.kind === 'project-hub') {
        const meta = buildCommercialSeoMeta({
          path: pathname,
          isProperty: false,
          typeLabel: 'Commercial Spaces',
          txLabel: 'Lease & Sale',
          projectLabel: commercialParsed.slug.replace(/-/g, ' '),
          activeCount: liveProps.length,
          origin,
        });
        return {
          title: meta.title,
          description: meta.description,
          imageUrl: `${origin}/og-default.png`,
          canonicalUrl: meta.canonicalUrl,
          type: 'website',
          robots: meta.robots,
          noIndex: meta.robots.startsWith('noindex'),
          structuredData: meta.jsonLd,
        };
      }
      const meta = buildCommercialSeoMeta({
        path: pathname,
        isProperty: commercialParsed.hasSerial,
        typeLabel: commercialParsed.typeSlug.replace(/-/g, ' '),
        txLabel: commercialParsed.txSlug.replace(/-/g, ' '),
        localityLabel: commercialParsed.rest ? commercialParsed.rest.replace(/-/g, ' ') : undefined,
        activeCount: commercialParsed.hasSerial ? 1 : liveProps.length,
        origin,
      });
      return {
        title: meta.title,
        description: meta.description,
        imageUrl: `${origin}/og-default.png`,
        canonicalUrl: meta.canonicalUrl,
        type: 'website',
        robots: meta.robots,
        noIndex: meta.robots.startsWith('noindex'),
        structuredData: meta.jsonLd,
      };
    } catch {
      // fall through cleanly
    }
  }
  const propMatch = pathname.match(/^\/propert(?:y|ies)\/([^/?#]+)\/?$/i);
  if (propMatch && propMatch[1]) {
    const rawSlug = decodeURIComponent(propMatch[1]).trim();
    const fallbackSlug = slugifySeoToken(rawSlug, 180) || rawSlug.toLowerCase();
    const fallbackCanonicalUrl = `${origin}/property/${encodeURIComponent(fallbackSlug)}`;
    const fallbackImageUrl = `${origin}/api/og/image/property/${encodeURIComponent(fallbackSlug)}`;

    try {
      const prop: PropertyItem | null = await resolvePropertyBySlugOrId(db, rawSlug);
      if (prop && isVerifiedPublicAvailable(prop)) {
        const safeProp = projectPublicProperty(prop);
        const pricePrivate = isPricePrivate(safeProp);
        const isRental = isRentalTab(safeProp.tab);
        const amount = primaryAmountForProperty(safeProp);
        const priceLabel = !pricePrivate && amount > 0 ? formatIndianCurrency(amount, isRental) : 'Price on Request';
        const builtUpText =
          safeProp.builtUpAreaSqFt != null && safeProp.builtUpAreaSqFt > 0
            ? `${formatNumber(safeProp.builtUpAreaSqFt)} sq.ft Built-up`
            : '';
        const carpetText = safeProp.carpetAreaSqFt > 0 ? `${formatNumber(safeProp.carpetAreaSqFt)} sq.ft Carpet` : '';
        const areaText = builtUpText || carpetText;

        const cleanProject = scrubPublicPlaceholder(safeProp.projectName);
        const cleanType = scrubPublicPlaceholder(safeProp.propertyType || safeProp.tab) || 'Commercial Space';
        const cleanTx = scrubPublicPlaceholder(safeProp.transactionType) || (isRental ? 'Lease' : 'Sale');
        const cleanLoc = scrubPublicPlaceholder(safeProp.location) || 'Pune';
        const isPreLeased = safeProp.tab === 'Pre - Leased' || /pre[\s-]*leased/i.test(cleanTx);
        const txHeading = isPreLeased ? `Pre-Leased ${cleanType}` : `${cleanType} for ${cleanTx}`;
        const leadName = cleanProject ? `${cleanProject} — ${txHeading}` : txHeading;

        const title = scrubPublicSeoText(
          `${leadName} in ${cleanLoc}, Pune (${safeProp.propertyCode}) | The Leasing Company`
        );
        const desc = scrubPublicSeoText(
          [
            cleanProject,
            txHeading,
            `${cleanLoc}, Pune`,
            areaText,
            scrubPublicPlaceholder(safeProp.furnishing),
            priceLabel,
            safeProp.verificationStatus === 'Verified' ? 'TLC Verified Listing' : 'Availability subject to confirmation',
          ]
            .filter(Boolean)
            .join(' · ')
        );
        const canonicalSlug = buildPropertySeoSlug(safeProp);
        const publicCode = encodeURIComponent((safeProp.propertyCode || safeProp.id).trim().toLowerCase());
        const canonicalPropUrl = `${origin}/property/${encodeURIComponent(canonicalSlug)}`;
        const propImageUrl = `${origin}/api/og/image/property/${publicCode}`;
        return {
          title,
          description: desc,
          imageUrl: propImageUrl,
          canonicalUrl: canonicalPropUrl,
          type: 'website',
          structuredData: {
            '@context': 'https://schema.org',
            '@type': 'RealEstateListing',
            name: title,
            description: desc,
            url: canonicalPropUrl,
            image: propImageUrl,
            address: {
              '@type': 'PostalAddress',
              addressLocality: scrubPublicSeoText(cleanLoc),
              addressRegion: 'Maharashtra',
              addressCountry: 'IN',
            },
            ...(amount > 0 && !pricePrivate
              ? {
                  offers: {
                    '@type': 'Offer',
                    price: amount,
                    priceCurrency: 'INR',
                    availability: 'https://schema.org/InStock',
                  },
                }
              : {}),
          },
        };
      }
    } catch {
      // Fallback safely without leaking private property metadata
    }

    return {
      title: `Commercial Property | The Leasing Company Pune`,
      description: 'Explore verified commercial properties in Pune by The Leasing Company (TLC).',
      imageUrl: fallbackImageUrl,
      canonicalUrl: fallbackCanonicalUrl,
      noIndex: true,
      type: 'website',
    };
  }

  const projMatch = pathname.match(/^\/projects\/([^/?#]+)\/?$/i);
  if (projMatch && projMatch[1]) {
    const slugOrId = decodeURIComponent(projMatch[1]).trim();
    const fallbackSlug = slugifySeoToken(slugOrId, 96) || slugOrId.toLowerCase();
    const canonicalUrl = `${origin}/projects/${encodeURIComponent(fallbackSlug)}`;
    const imageUrl = `${origin}/api/og/image/project/${encodeURIComponent(fallbackSlug)}`;

    try {
      let projects = db.isConfigured() ? await db.listProjects().catch(() => []) : [];
      if (!databaseProjectAuthorityEnabled() && projects.length === 0 && masterSheet.isConfigured() && masterSheet.isAuthorizedSheet()) {
        const live = await masterSheet.fetchActiveProjects(false).catch(() => null);
        if (live) projects = live.projects;
      }
      if (db.isConfigured() && typeof (db as Partial<TlcDataRepository>).applyProjectEdits === 'function') {
        projects = await db.applyProjectEdits(projects).catch(() => projects);
      }
      const publicProjects = projects.filter(
        (p) => p.division === 'Commercial' && !isPrivateProjectDraft(p) && isProjectPubliclyVisible(p as Parameters<typeof isProjectPubliclyVisible>[0]),
      );
      const resolved = resolveProjectBySlugOrId(publicProjects, slugOrId);
      if (resolved) {
        const prj = resolved.project;
        const canonicalProjUrl = `${origin}/projects/${encodeURIComponent(resolved.canonicalSlug)}`;
        const projImageUrl = `${origin}/api/og/image/project/${encodeURIComponent(resolved.canonicalSlug)}`;
        const publicDeveloper = sanitizePublicDeveloperName(prj.developerName);
        const cleanName = scrubPublicPlaceholder(prj.officialName);
        const cleanLoc = scrubPublicPlaceholder(prj.locality);
        const cleanStatus = scrubPublicPlaceholder(prj.constructionStatus);
        const cleanArea = scrubPublicPlaceholder(prj.areaRange);
        const cleanPrice = scrubPublicPlaceholder(prj.priceRange);
        const eligible = isProjectSeoEligible(prj);
        const projTitle = scrubPublicSeoText(
          cleanLoc
            ? `${cleanName} — Commercial Properties in ${cleanLoc}, Pune | The Leasing Company`
            : `${cleanName} | The Leasing Company Pune`
        );
        const projDesc = scrubPublicSeoText(
          [cleanName, publicDeveloper, cleanLoc, 'Pune', cleanStatus, cleanArea, cleanPrice]
            .filter(Boolean)
            .join(' · ')
        );
        return {
          title: projTitle,
          description: projDesc,
          imageUrl: projImageUrl,
          canonicalUrl: canonicalProjUrl,
          noIndex: !eligible,
          robots: eligible ? 'index, follow' : 'noindex, follow',
          type: 'website',
          structuredData: [
            {
              '@context': 'https://schema.org',
              '@type': 'Place',
              name: scrubPublicSeoText(cleanName),
              description: projDesc,
              url: canonicalProjUrl,
              image: projImageUrl,
              address: {
                '@type': 'PostalAddress',
                addressLocality: scrubPublicSeoText(cleanLoc),
                addressRegion: 'Maharashtra',
                addressCountry: 'IN',
              },
            },
            {
              '@context': 'https://schema.org',
              '@type': 'BreadcrumbList',
              itemListElement: [
                { '@type': 'ListItem', position: 1, name: 'Home', item: `${origin}/` },
                { '@type': 'ListItem', position: 2, name: 'Projects', item: `${origin}/projects` },
                { '@type': 'ListItem', position: 3, name: scrubPublicSeoText(cleanName), item: canonicalProjUrl },
              ],
            },
          ],
        };
      }
    } catch {
      // Fallback cleanly
    }

    return {
      title: `Pune Project Directory | The Leasing Company (TLC)`,
      description: 'Discover active commercial projects in Pune curated by The Leasing Company.',
      imageUrl,
      canonicalUrl,
      noIndex: true,
      type: 'website',
    };
  }

  const normalizedPath = String(pathname || '/').split('?')[0].split('#')[0];

  // Directory SEO routes (e.g. /office-for-lease/kharadi, /pre-leased-properties/pune)
  const dirRoute = parseCommercialSeoRoute(normalizedPath);
  if (dirRoute.valid) {
    try {
      const [properties, rawProjects] = db.isConfigured()
        ? await Promise.all([
            typeof db.listProperties === 'function' ? db.listProperties().catch(() => []) : Promise.resolve([]),
            typeof db.listProjects === 'function' ? db.listProjects().catch(() => []) : Promise.resolve([]),
          ])
        : [[], []];
      const projects =
        db.isConfigured() && typeof (db as Partial<TlcDataRepository>).applyProjectEdits === 'function'
          ? await db.applyProjectEdits(rawProjects).catch(() => rawProjects)
          : rawProjects;
      const data = buildLocalSeoPageData(dirRoute, properties, projects);
      return {
        title: data.title,
        description: data.description,
        imageUrl: `${origin}/assets/aistudio/6959.png_f92cc478.png`,
        canonicalUrl: data.canonicalUrl,
        type: 'website',
        noIndex: !data.indexable,
        robots: data.robots,
        structuredData: data.structuredData,
      };
    } catch {
      return {
        title: 'Commercial Properties in Pune | The Leasing Company',
        description: 'Explore verified offices, showrooms, retail shops, and pre-leased properties across Pune.',
        imageUrl: `${origin}/assets/aistudio/6959.png_f92cc478.png`,
        canonicalUrl: `${origin}${dirRoute.canonicalPath}`,
        noIndex: true,
        robots: 'noindex, follow',
        type: 'website',
      };
    }
  }

  const isIndexablePublicShell = /^\/(?:properties|projects|shorts)?\/?$/i.test(normalizedPath);
  if (isIndexablePublicShell) {
    return null;
  }

  const publicLandingMeta: Record<string, { title: string; description: string; canonicalPath: string }> = {
    '/flex': {
      title: 'Flex & Coworking Workspaces in Pune | The Leasing Company (TLC)',
      description: 'Compare verified coworking centres, managed offices, and flexible workspaces across Pune and PCMC.',
      canonicalPath: '/flex',
    },
    '/services': {
      title: 'Commercial Real Estate Services in Pune | The Leasing Company (TLC)',
      description: 'Interiors, architecture, legal, facility management, HVAC, IT, and commercial fit-out services in Pune.',
      canonicalPath: '/services',
    },
    '/calculators': {
      title: 'Commercial Real Estate Calculators (Yield, IRR, GST & Lease vs Buy) | The Leasing Company (TLC)',
      description: 'Free commercial real estate calculators for rental yield, ROI, IRR, built-up PSF, escalation, GST, and lease vs buy in Pune.',
      canonicalPath: '/calculators',
    },
    '/intelligence': {
      title: 'Pune Commercial Real Estate Market Intelligence | The Leasing Company (TLC)',
      description: 'Verified commercial asking-price benchmarks, building and micro-market supply insights across Pune and PCMC.',
      canonicalPath: '/intelligence',
    },
  };
  const cleanRouteKey = normalizedPath.toLowerCase().replace(/\/+$/, '') || '/';
  const landing = publicLandingMeta[cleanRouteKey];
  if (landing) {
    return {
      title: landing.title,
      description: landing.description,
      imageUrl: `${origin}/assets/aistudio/6959.png_f92cc478.png`,
      canonicalUrl: `${origin}${landing.canonicalPath}`,
      type: 'website',
    };
  }

  return {
    title: 'The Leasing Company (TLC) | Private Workspace',
    description: 'Commercial real estate workspace for authorized The Leasing Company (TLC) users.',
    imageUrl: `${origin}/assets/aistudio/6959.png_f92cc478.png`,
    canonicalUrl: `${origin}/`,
    noIndex: true,
    type: 'website',
  };
}

export function isValidPublicRasterHttpsUrl(raw?: string | null): raw is string {
  if (!raw || typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('https://')) return false;
  if (/^data:/i.test(trimmed)) return false;
  const pathWithoutQuery = trimmed.split('?')[0].split('#')[0].toLowerCase();
  if (pathWithoutQuery.endsWith('.svg')) return false;
  return /\.(?:jpe?g|png|webp)$/i.test(pathWithoutQuery) || !/\.[a-z0-9]{2,5}$/i.test(pathWithoutQuery);
}

export function buildDeveloperInviteOgMetadata(options: {
  project?: DirectoryProject | null;
  centralMedia?: PropertyMediaItem[];
  originalUrl: string;
}): OgPageMetadata {
  const origin = 'https://www.theleasingcompany.in';
  const project = options.project ?? null;
  const cleanName = scrubPublicPlaceholder(project?.officialName) || 'Commercial Project';
  const cleanLoc = scrubPublicPlaceholder(project?.locality) || 'Pune';
  const fallbackImage = `${origin}/og-developer-invite.png`;

  const candidates: Array<string | undefined | null> = [];
  if (project) {
    const ext = project as DirectoryProject & { media?: PropertyMediaItem[]; coverImageUrl?: string };
    if (ext.coverImageUrl) candidates.push(ext.coverImageUrl);
    if (Array.isArray(ext.media)) {
      const sorted = [...ext.media].sort((a, b) => Number(Boolean(b.isCover)) - Number(Boolean(a.isCover)));
      for (const m of sorted) {
        if (m?.approvalStatus === 'Approved' || !m?.approvalStatus) {
          candidates.push(m?.url);
        }
      }
    }
    if (Array.isArray(options.centralMedia)) {
      const matched = options.centralMedia
        .filter((m) => m.projectId === project.id && (m.approvalStatus === 'Approved' || !m.approvalStatus))
        .sort((a, b) => Number(Boolean(b.isCover)) - Number(Boolean(a.isCover)));
      for (const m of matched) {
        candidates.push(m?.url);
      }
    }
  }

  const chosenImage = candidates.find((u) => isValidPublicRasterHttpsUrl(u)) || fallbackImage;
  const cleanOriginalUrl = options.originalUrl.startsWith('/') ? options.originalUrl : `/${options.originalUrl}`;

  return {
    title: `${cleanName} — Developer Portal Invite | The Leasing Company`,
    ogTitle: `Claim ${cleanName} on The Leasing Company`,
    siteName: 'The Leasing Company',
    description: `Official Developer Portal access for ${cleanName} (${cleanLoc}). Publish live inventory, reach segment-sorted commercial Channel Partners & showcase TLC Shorts — free for everyone.`,
    imageUrl: chosenImage,
    canonicalUrl: `${origin}${cleanOriginalUrl}`,
    type: 'website',
    noIndex: true,
    robots: 'noindex, nofollow',
  };
}

