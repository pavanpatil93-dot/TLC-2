export type FallbackCategory = 'office' | 'shop' | 'showroom' | 'project';

export const FALLBACK_IMAGE_COUNT = 10;
export const REPRESENTATIVE_IMAGE_LABEL = 'Representative Image';

/**
 * Deterministic 32-bit FNV-1a hash (unsigned) so the same property/project ID
 * always selects the exact same representative fallback asset without randomness.
 */
export function deterministicMediaHash(seed: string): number {
  const input = String(seed || '').trim();
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

/**
 * Maps commercial property/project descriptors to one of the four curated
 * fallback folders under `public/fallbacks/`. Defaults unknown types to `office`.
 */
export function resolveFallbackCategory(
  rawType?: string | null,
  options?: { isProject?: boolean }
): FallbackCategory {
  if (options?.isProject) return 'project';
  const normalized = String(rawType || '').trim().toLowerCase();
  if (!normalized) return 'office';
  if (/showroom/.test(normalized)) return 'showroom';
  if (/\bshop\b|retail/.test(normalized)) return 'shop';
  if (/\bproject\b|\bbuilding\b|\bbts\b/.test(normalized)) return 'project';
  return 'office';
}

export function getFallbackMediaUrl(
  category: FallbackCategory,
  id: string
): string {
  const index = (deterministicMediaHash(id || category) % FALLBACK_IMAGE_COUNT) + 1;
  return `/fallbacks/${category}/${String(index).padStart(2, '0')}.webp`;
}

export function getPropertyFallbackUrl(property: {
  id: string;
  propertyType?: string | null;
  subType?: string | null;
  tab?: string | null;
}): string {
  const typeHint = [property.subType, property.propertyType, property.tab]
    .filter(Boolean)
    .join(' ');
  const category = resolveFallbackCategory(typeHint, { isProject: false });
  return getFallbackMediaUrl(category, property.id);
}

export function getProjectFallbackUrl(project: { id: string }): string {
  return getFallbackMediaUrl('project', project.id);
}

export function isFallbackMediaUrl(url?: string | null): boolean {
  return typeof url === 'string' && url.startsWith('/fallbacks/');
}
