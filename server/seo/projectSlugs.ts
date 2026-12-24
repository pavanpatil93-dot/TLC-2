import type { DirectoryProject } from '../../src/types/tlc.js';
import { isPrivateProjectDraft } from '../projectDraft.js';
import { isProjectPubliclyVisible } from '../projectCleanup.js';

const PLACEHOLDER_PATTERNS = [
  /\bphotograph\s+pending\b/gi,
  /\bproject\s+cover\s+pending\s+approval\b/gi,
  /\bpending\s+approval\b/gi,
  /\b0\s*-\s*0\s*sq\.?\s*ft\b/gi,
  /\bundefined\b/gi,
  /\bnull\b/gi,
];

export function scrubPublicPlaceholder(value: string | null | undefined): string {
  let out = String(value ?? '').trim();
  if (!out) return '';
  for (const rx of PLACEHOLDER_PATTERNS) {
    out = out.replace(rx, '');
  }
  return out.replace(/\s*[·|,]\s*(?=[·|,]|$)/g, '').replace(/\s{2,}/g, ' ').trim();
}

export function slugifySeoToken(input: string): string {
  return String(input || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 96);
}

/**
 * Generates collision-safe canonical project slugs such as:
 * - gera-imperium-alpha-kharadi
 * - world-trade-center-kharadi
 * - eon-free-zone-kharadi
 */
export function buildProjectSlugMap(projects: readonly DirectoryProject[]): Map<string, string> {
  const byId = new Map<string, string>();
  const usedSlugs = new Map<string, string>();

  for (const p of projects) {
    const explicit = slugifySeoToken(p.canonicalSlug || '');
    const nameSlug = slugifySeoToken(p.officialName || '');
    const locSlug = slugifySeoToken(p.locality || '');
    let base = explicit || (nameSlug && locSlug && !nameSlug.endsWith(`-${locSlug}`) ? `${nameSlug}-${locSlug}` : nameSlug || slugifySeoToken(p.id));
    if (!base) base = slugifySeoToken(p.id) || 'project';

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
}

export function resolveProjectBySlugOrId(
  projects: readonly DirectoryProject[],
  rawSlugOrId: string,
): ResolvedProjectSlug | null {
  const needle = slugifySeoToken(decodeURIComponent(String(rawSlugOrId || '').trim()));
  const rawLower = decodeURIComponent(String(rawSlugOrId || '').trim()).toLowerCase();
  if (!needle && !rawLower) return null;

  const slugMap = buildProjectSlugMap(projects);

  // 1. Exact ID match (preserves existing /projects/prj-cp-0197 routes)
  const byId = projects.find((p) => p.id.trim().toLowerCase() === rawLower);
  if (byId) {
    return {
      project: byId,
      canonicalSlug: slugMap.get(byId.id) || byId.id,
      isIdRoute: true,
      isLegacySlugRedirect: false,
    };
  }

  // 2. Canonical slug match
  for (const p of projects) {
    const canonicalSlug = slugMap.get(p.id) || p.id;
    if (canonicalSlug.toLowerCase() === needle) {
      return {
        project: p,
        canonicalSlug,
        isIdRoute: false,
        isLegacySlugRedirect: false,
      };
    }
  }

  // 3. Legacy name-only or alternate-name slug match -> permanent redirect to canonicalSlug
  for (const p of projects) {
    const nameOnly = slugifySeoToken(p.officialName || '');
    const altOnly = slugifySeoToken(p.alternateName || '');
    if ((nameOnly && nameOnly === needle) || (altOnly && altOnly === needle)) {
      const canonicalSlug = slugMap.get(p.id) || p.id;
      return {
        project: p,
        canonicalSlug,
        isIdRoute: false,
        isLegacySlugRedirect: canonicalSlug !== needle,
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
