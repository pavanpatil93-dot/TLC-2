import type { DirectoryProject } from '../../src/types/tlc.js';
import { isPrivateProjectDraft } from '../projectDraft.js';
import { isProjectPubliclyVisible } from '../projectCleanup.js';
import {
  buildSingleProjectSeoSlug,
  scrubSeoText,
  slugifySeoToken,
} from '../../src/utils/seoUrls.js';

export { slugifySeoToken };

export function scrubPublicPlaceholder(value: string | null | undefined): string {
  return scrubSeoText(value);
}

/**
 * Generates collision-safe canonical project slugs following `/projects/{project-name}-{location}`:
 * - gera-imperium-alpha-kharadi
 * - world-trade-center-kharadi
 * - eon-free-zone-kharadi
 */
export function buildProjectSlugMap(projects: readonly DirectoryProject[]): Map<string, string> {
  const byId = new Map<string, string>();
  const usedSlugs = new Map<string, string>();

  for (const p of projects) {
    const base = buildSingleProjectSeoSlug(p);
    let candidate = base;
    if (usedSlugs.has(candidate) && usedSlugs.get(candidate) !== p.id) {
      const idSuffix = slugifySeoToken(p.id).slice(-12) || 'alt';
      candidate = `${base}-${idSuffix}`;
    }
    usedSlugs.set(candidate, p.id);
    byId.set(p.id, candidate);
  }
  return byId;
}

export interface ResolvedProjectSlug {
  project: DirectoryProject;
  canonicalSlug: string;
  isIdRoute: boolean;
  isLegacySlugRedirect: boolean;
  needsCanonicalRedirect: boolean;
}

export function resolveProjectBySlugOrId(
  projects: readonly DirectoryProject[],
  rawSlugOrId: string,
): ResolvedProjectSlug | null {
  const decoded = decodeURIComponent(String(rawSlugOrId || '').trim());
  const needle = slugifySeoToken(decoded);
  const rawLower = decoded.toLowerCase();
  if (!needle && !rawLower) return null;

  const slugMap = buildProjectSlugMap(projects);

  // 1. Canonical slug match FIRST (prevents any redirect loop when canonicalSlug equals needle)
  for (const p of projects) {
    const canonicalSlug = slugMap.get(p.id) || buildSingleProjectSeoSlug(p);
    if (canonicalSlug.toLowerCase() === needle && decoded === canonicalSlug) {
      return {
        project: p,
        canonicalSlug,
        isIdRoute: p.id.trim().toLowerCase() === rawLower,
        isLegacySlugRedirect: false,
        needsCanonicalRedirect: false,
      };
    }
  }

  // Case-insensitive match on canonicalSlug (e.g. uppercase URL -> 301 to lowercase canonicalSlug)
  for (const p of projects) {
    const canonicalSlug = slugMap.get(p.id) || buildSingleProjectSeoSlug(p);
    if (canonicalSlug.toLowerCase() === needle) {
      return {
        project: p,
        canonicalSlug,
        isIdRoute: false,
        isLegacySlugRedirect: decoded !== canonicalSlug,
        needsCanonicalRedirect: decoded !== canonicalSlug,
      };
    }
  }

  // 2. Exact ID match (legacy /projects/prj-cp-0197 -> 301 redirect to /projects/gera-imperium-alpha-kharadi)
  const byId = projects.find((p) => p.id.trim().toLowerCase() === rawLower);
  if (byId) {
    const canonicalSlug = slugMap.get(byId.id) || buildSingleProjectSeoSlug(byId);
    const needsRedirect = canonicalSlug.toLowerCase() !== rawLower || decoded !== canonicalSlug;
    return {
      project: byId,
      canonicalSlug,
      isIdRoute: true,
      isLegacySlugRedirect: false,
      needsCanonicalRedirect: needsRedirect,
    };
  }

  // 3. Legacy name-only, alternate-name, or stripped `prj-` slug match -> permanent 301 redirect to canonicalSlug
  const strippedPrj = needle.replace(/^prj-/, '');
  for (const p of projects) {
    const nameOnly = slugifySeoToken(p.officialName || '');
    const altOnly = slugifySeoToken(p.alternateName || '');
    const idStripped = slugifySeoToken(p.id.replace(/^prj-/i, ''));
    if (
      (nameOnly && (nameOnly === needle || nameOnly === strippedPrj)) ||
      (altOnly && altOnly === needle) ||
      (idStripped && strippedPrj && idStripped === strippedPrj)
    ) {
      const canonicalSlug = slugMap.get(p.id) || buildSingleProjectSeoSlug(p);
      const needsRedirect = canonicalSlug !== decoded;
      return {
        project: p,
        canonicalSlug,
        isIdRoute: false,
        isLegacySlugRedirect: needsRedirect,
        needsCanonicalRedirect: needsRedirect,
      };
    }
  }

  return null;
}

export function isProjectSeoEligible(project: DirectoryProject): boolean {
  if (project.division !== 'Commercial') return false;
  if (isPrivateProjectDraft(project)) return false;
  if (project.verificationStatus === 'Needs Review') return false;
  if (!isProjectPubliclyVisible(project as Parameters<typeof isProjectPubliclyVisible>[0])) return false;

  const name = scrubPublicPlaceholder(project.officialName);
  const locality = scrubPublicPlaceholder(project.locality);
  return Boolean(name && locality);
}
