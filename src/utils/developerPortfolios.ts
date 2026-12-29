import type { DirectoryProject } from '../types/tlc.ts';
import { getProjectFallbackUrl } from '../lib/fallbackMedia.ts';
import { normalizePuneLocality } from './marketPulse.ts';
import { sanitizePublicDeveloperName } from './projectDirectoryClassifier.ts';
import {
  getProjectLiveInventoryRollup,
  type ProjectRollupListing,
  type ProjectRollupPropertyInput,
} from './projectInventoryRollup.ts';
import { buildSingleProjectSeoSlug, scrubSeoText } from './seoUrls.ts';

export interface DeveloperProjectInput {
  id: string;
  officialName?: string | null;
  name?: string | null;
  developerName?: string | null;
  locality?: string | null;
  microMarket?: string | null;
  division?: string | null;
  category?: string | null;
  subcategory?: string | null;
  constructionStatus?: string | null;
  canonicalSlug?: string | null;
  coverImageUrl?: string | null;
  heroImageUrl?: string | null;
  isPublic?: boolean | null;
  published?: boolean | null;
  archived?: boolean | null;
  isArchived?: boolean | null;
  status?: string | null;
  listingStatus?: string | null;
  visibility?: string | null;
  // Intentionally excluded for strict vault privacy:
  developerRepPhone?: unknown;
  developerRepEmail?: unknown;
  ownerPhone?: unknown;
  pocPhone?: unknown;
  privateNotes?: unknown;
}

export interface DeveloperPortfolioProjectSummary {
  id: string;
  officialName: string;
  locality: string;
  category: string;
  constructionStatus: string;
  href: string;
  heroImageUrl: string;
  isFallbackImage: boolean;
  activeListingCount: number;
}

export interface DeveloperPortfolio {
  slug: string;
  displayName: string;
  projectCount: number;
  activeListingCount: number;
  microMarkets: string[];
  projects: DeveloperPortfolioProjectSummary[];
  activeProperties: ProjectRollupListing[];
}

const INVALID_DEV_PLACEHOLDER_RX =
  /^(?:|n\/?a|na|none|nil|tbd|unknown|private|confidential|anonymous|tbc|owner|broker|developer|independent|other|null|undefined|-+)$/i;

const CORPORATE_SUFFIX_RX =
  /\b(?:private\s+limited|pvt\.?\s*ltd\.?|limited|ltd\.?|llp|inc\.?|incorporated|corp\.?|corporation|co\.?)\b\.?/gi;

export function normalizeDeveloperKey(raw?: string | null): string {
  const sanitized = sanitizePublicDeveloperName(raw);
  if (!sanitized) return '';
  if (INVALID_DEV_PLACEHOLDER_RX.test(sanitized.trim())) return '';

  const stripped = sanitized
    .toLowerCase()
    .replace(CORPORATE_SUFFIX_RX, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!stripped || INVALID_DEV_PLACEHOLDER_RX.test(stripped)) return '';
  return stripped;
}

export function slugifyDeveloperName(name?: string | null): string {
  const key = normalizeDeveloperKey(name);
  if (!key) return '';
  return key.replace(/\s+/g, '-').replace(/^-+|-+$/g, '');
}

function isEligiblePublishedCommercialProject(project: DeveloperProjectInput): boolean {
  if (!project || !project.id) return false;
  if (project.archived === true || project.isArchived === true) return false;
  if (project.isPublic === false || project.published === false) return false;
  if (
    typeof project.visibility === 'string' &&
    /private|internal|hidden|draft/i.test(project.visibility)
  ) {
    return false;
  }
  if (
    typeof project.division === 'string' &&
    project.division.trim() &&
    project.division.trim().toLowerCase() !== 'commercial'
  ) {
    return false;
  }
  const statusText = `${project.status || ''} ${project.listingStatus || ''}`.trim();
  if (statusText && /\b(archived|draft|deleted|rejected|inactive|private)\b/i.test(statusText)) {
    return false;
  }
  return true;
}

function resolveProjectHeroImage(project: DeveloperProjectInput): {
  url: string;
  isFallback: boolean;
} {
  for (const candidate of [project.coverImageUrl, project.heroImageUrl]) {
    if (typeof candidate === 'string' && /^https?:\/\//i.test(candidate.trim())) {
      return { url: candidate.trim(), isFallback: false };
    }
    if (typeof candidate === 'string' && candidate.trim().startsWith('/fallbacks/')) {
      return { url: candidate.trim(), isFallback: true };
    }
  }
  return {
    url: getProjectFallbackUrl({ id: project.id }),
    isFallback: true,
  };
}

function buildProjectHref(project: DeveloperProjectInput): string {
  const canonical = String(project.canonicalSlug || '').trim();
  if (canonical) {
    return `/projects/${encodeURIComponent(canonical)}`;
  }
  const fallbackSlug = buildSingleProjectSeoSlug(project as unknown as DirectoryProject);
  return `/projects/${encodeURIComponent(fallbackSlug || project.id)}`;
}

/**
 * Groups published public commercial projects by sanitized/normalized developer name
 * and rolls up live available properties across each developer's portfolio.
 */
export function buildDeveloperPortfolios(
  projects: readonly DeveloperProjectInput[] | null | undefined,
  properties: readonly ProjectRollupPropertyInput[] | null | undefined = []
): DeveloperPortfolio[] {
  if (!Array.isArray(projects) || projects.length === 0) return [];
  const safeProperties = Array.isArray(properties) ? properties : [];

  const buckets = new Map<
    string,
    {
      slug: string;
      nameCounts: Map<string, number>;
      projects: DeveloperProjectInput[];
    }
  >();

  for (const project of projects) {
    if (!isEligiblePublishedCommercialProject(project)) continue;
    const sanitized = sanitizePublicDeveloperName(project.developerName);
    if (!sanitized) continue;
    const key = normalizeDeveloperKey(sanitized);
    if (!key) continue;
    const slug = key.replace(/\s+/g, '-');

    // Keep clean display name without raw trailing punctuation
    const displayCandidate = scrubSeoText(sanitized.replace(/\s+/g, ' ').trim());
    if (!displayCandidate || INVALID_DEV_PLACEHOLDER_RX.test(displayCandidate)) continue;

    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        slug,
        nameCounts: new Map<string, number>(),
        projects: [],
      };
      buckets.set(key, bucket);
    }
    bucket.projects.push(project);
    bucket.nameCounts.set(displayCandidate, (bucket.nameCounts.get(displayCandidate) || 0) + 1);
  }

  const portfolios: DeveloperPortfolio[] = [];

  for (const bucket of buckets.values()) {
    // Choose most frequent display name (tie-break by shortest clean corporate name)
    let displayName = bucket.slug;
    let bestCount = -1;
    for (const [name, count] of bucket.nameCounts.entries()) {
      if (count > bestCount || (count === bestCount && name.length < displayName.length)) {
        bestCount = count;
        displayName = name;
      }
    }

    const localityCounts = new Map<string, number>();
    const activePropMap = new Map<string, ProjectRollupListing>();
    const projectSummaries: DeveloperPortfolioProjectSummary[] = [];

    for (const project of bucket.projects) {
      const rollup = getProjectLiveInventoryRollup(project, safeProperties);
      for (const prop of rollup.activeProperties) {
        if (!activePropMap.has(prop.id)) {
          activePropMap.set(prop.id, prop);
        }
      }

      const loc = normalizePuneLocality(project.locality || project.microMarket || '');
      if (loc && loc !== 'Pune') {
        localityCounts.set(loc, (localityCounts.get(loc) || 0) + 1);
      }

      const hero = resolveProjectHeroImage(project);
      projectSummaries.push({
        id: project.id,
        officialName:
          scrubSeoText(project.officialName || project.name || 'Commercial Project') ||
          'Commercial Project',
        locality: loc || 'Pune',
        category: scrubSeoText(project.subcategory || project.category || 'Commercial') || 'Commercial',
        constructionStatus: scrubSeoText(project.constructionStatus || '') || 'Commercial Project',
        href: buildProjectHref(project),
        heroImageUrl: hero.url,
        isFallbackImage: hero.isFallback,
        activeListingCount: rollup.counts.all,
      });
    }

    projectSummaries.sort((a, b) => {
      if (b.activeListingCount !== a.activeListingCount) {
        return b.activeListingCount - a.activeListingCount;
      }
      return a.officialName.localeCompare(b.officialName);
    });

    const microMarkets = Array.from(localityCounts.entries())
      .sort((a, b) => (b[1] !== a[1] ? b[1] - a[1] : a[0].localeCompare(b[0])))
      .slice(0, 4)
      .map(([loc]) => loc);

    const activeProperties = Array.from(activePropMap.values()).sort(
      (a, b) => b.updatedTimestamp - a.updatedTimestamp
    );

    portfolios.push({
      slug: bucket.slug,
      displayName,
      projectCount: projectSummaries.length,
      activeListingCount: activeProperties.length,
      microMarkets,
      projects: projectSummaries,
      activeProperties,
    });
  }

  portfolios.sort((a, b) => {
    if (b.projectCount !== a.projectCount) return b.projectCount - a.projectCount;
    if (b.activeListingCount !== a.activeListingCount) {
      return b.activeListingCount - a.activeListingCount;
    }
    return a.displayName.localeCompare(b.displayName);
  });

  return portfolios;
}

/**
 * Generates sitemap paths for `/developers` and every valid developer with >= 1 published project.
 */
export function generateDeveloperSitemapPaths(
  projects: readonly DeveloperProjectInput[] | null | undefined
): string[] {
  const portfolios = buildDeveloperPortfolios(projects, []);
  const paths = ['/developers'];
  for (const portfolio of portfolios) {
    if (portfolio.projectCount >= 1 && portfolio.slug) {
      paths.push(`/developers/${encodeURIComponent(portfolio.slug)}`);
    }
  }
  return paths;
}
