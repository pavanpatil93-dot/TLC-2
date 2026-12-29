import type { TlcDataRepository } from './db.js';
import { isVerifiedPublicAvailable, projectPublicProperty } from './projections.js';
import { escapeHtmlAttr } from './og.js';
import { listAllValidCommercialSeoRoutes } from './seo/localitySeoContent.js';
import { buildLocalSeoPageData } from './seo/localSeoPages.js';
import { buildProjectSlugMap, isProjectSeoEligible, scrubPublicPlaceholder } from './seo/projectSlugs.js';
import { buildPropertySeoPath, buildSingleProjectSeoSlug } from '../src/utils/seoUrls.js';
import { generateProgrammaticSitemapPaths } from '../src/utils/programmaticSeoSlug.js';
import { generateDeveloperSitemapPaths } from '../src/utils/developerPortfolios.js';
import { getActivePuneOfficeSitemapPaths } from './seo/puneOfficeSeoLanding.js';

export const site = 'https://www.theleasingcompany.in';

function formatLastMod(raw?: string | null): string | null {
  if (!raw) return null;
  const ms = Date.parse(raw);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toISOString().slice(0, 10);
}

export async function directoryLinks(db: TlcDataRepository, kind: 'properties' | 'projects') {
  if (kind === 'properties') {
    return (await db.listProperties()).filter(isVerifiedPublicAvailable).map((raw) => {
      const p = projectPublicProperty(raw);
      return {
        path: buildPropertySeoPath(p),
        label: scrubPublicPlaceholder(
          [p.projectName, p.location, p.propertyType, p.transactionType, p.propertyCode]
            .filter(Boolean)
            .join(' · ')
        ),
        lastmod: formatLastMod(p.lastUpdated || p.lastVerifiedDate),
      };
    });
  }
  const rawProjects = await db.listProjects();
  const allProjects =
    typeof (db as Partial<TlcDataRepository>).applyProjectEdits === 'function'
      ? await db.applyProjectEdits(rawProjects).catch(() => rawProjects)
      : rawProjects;
  const slugMap = buildProjectSlugMap(allProjects);
  return allProjects.filter(isProjectSeoEligible).map((p) => ({
    path: '/projects/' + encodeURIComponent(slugMap.get(p.id) || buildSingleProjectSeoSlug(p)),
    label: scrubPublicPlaceholder([p.officialName, p.locality].filter(Boolean).join(' · ')),
    lastmod: formatLastMod(p.updatedAt),
  }));
}

export async function sitemap(db: TlcDataRepository) {
  const [allProperties, rawProjects] = await Promise.all([db.listProperties(), db.listProjects()]);
  const allProjects =
    typeof (db as Partial<TlcDataRepository>).applyProjectEdits === 'function'
      ? await db.applyProjectEdits(rawProjects).catch(() => rawProjects)
      : rawProjects;

  const eligibleProperties = allProperties.filter(isVerifiedPublicAvailable).map((raw) => {
    const p = projectPublicProperty(raw);
    return {
      path: buildPropertySeoPath(p),
      lastmod: formatLastMod(p.lastUpdated || p.lastVerifiedDate),
    };
  });

  const slugMap = buildProjectSlugMap(allProjects);
  const eligibleProjects = allProjects.filter(isProjectSeoEligible).map((p) => ({
    path: '/projects/' + encodeURIComponent(slugMap.get(p.id) || buildSingleProjectSeoSlug(p)),
    lastmod: formatLastMod(p.updatedAt),
  }));

  const eligibleLocalities: Array<{ path: string; lastmod: string | null }> = [];
  for (const route of listAllValidCommercialSeoRoutes()) {
    const data = buildLocalSeoPageData(route, allProperties, allProjects);
    if (data.indexable) {
      eligibleLocalities.push({ path: route.canonicalPath, lastmod: null });
    }
  }

  const publicLiveProperties = allProperties.filter(isVerifiedPublicAvailable).map(projectPublicProperty);
  const programmaticPaths = generateProgrammaticSitemapPaths(
    publicLiveProperties.map((p) => ({
      id: p.id,
      propertyCode: p.propertyCode,
      projectName: p.projectName,
      location: p.location,
      propertyType: p.propertyType,
      transactionType: p.transactionType,
      tab: p.tab,
      furnishing: p.furnishing,
      isPublic: true,
    }))
  );

  const toolRoutes = new Set([
    '/tools',
    '/space-calculator',
    '/lease-cost-calculator',
    '/pre-leased-calculator',
    '/fitout-calculator',
    '/lease-vs-buy-calculator',
    '/compare-locations',
    '/list-property',
  ]);
  const staticPaths = [
    '/',
    '/properties',
    '/projects',
    '/shorts',
    '/flex',
    '/services',
    '/calculators',
    '/tools',
    '/space-calculator',
    '/lease-cost-calculator',
    '/pre-leased-calculator',
    '/fitout-calculator',
    '/lease-vs-buy-calculator',
    '/compare-locations',
    '/list-property',
    '/requirements',
    '/lease-checker',
    '/vastu-scanner',
    '/intelligence',
  ];
  const developerPaths = generateDeveloperSitemapPaths(allProjects.filter(isProjectSeoEligible));
  const puneOfficeSeoPaths = getActivePuneOfficeSitemapPaths(allProperties, allProjects);

  const urlMap = new Map<string, string | null>();
  for (const p of staticPaths) urlMap.set(p, null);
  for (const devPath of developerPaths) urlMap.set(devPath, null);
  for (const officePath of puneOfficeSeoPaths) urlMap.set(officePath, null);
  for (const l of eligibleLocalities) urlMap.set(l.path, l.lastmod);
  for (const prog of programmaticPaths) urlMap.set(prog, null);
  for (const prj of eligibleProjects) urlMap.set(prj.path, prj.lastmod);
  for (const prop of eligibleProperties) urlMap.set(prop.path, prop.lastmod);

  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    Array.from(urlMap.entries(), ([path, lastmod]) => {
      const priorityTag = toolRoutes.has(path) ? '<priority>0.8</priority>' : '';
      return `<url><loc>${escapeHtmlAttr(site + path)}</loc>${lastmod ? `<lastmod>${escapeHtmlAttr(lastmod)}</lastmod>` : ''}${priorityTag}</url>`;
    }).join('\n') +
    '\n</urlset>'
  );
}
