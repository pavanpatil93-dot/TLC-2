import type { PropertyItem } from '../types/tlc.js';

export function slugifyPropertyToken(input: string | null | undefined): string {
  return String(input ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

function normalizeTransactionSlug(p: Pick<PropertyItem, 'transactionType' | 'tab'>): string {
  const raw = String(p.transactionType || p.tab || '').toLowerCase().trim();
  if (raw.includes('pre-leased') || raw.includes('preleased') || raw.includes('pre_leased')) {
    return 'pre-leased';
  }
  if (raw === 'sale' || raw === 'buy' || raw.includes('sale')) {
    return 'sale';
  }
  return 'lease';
}

/**
 * Builds a descriptive SEO-friendly property slug:
 * {project-name}-{property-type}-for-{transaction-type}-{location}-{property-code}
 * Example: gera-imperium-alpha-office-for-lease-kharadi-tlc123
 */
export function buildPropertySlug(
  p: Pick<PropertyItem, 'id' | 'propertyCode' | 'projectName' | 'propertyType' | 'transactionType' | 'tab' | 'location'>,
): string {
  const code = slugifyPropertyToken(p.propertyCode || p.id) || 'listing';
  const projectSlug = slugifyPropertyToken(p.projectName) || 'commercial';
  const typeSlug = slugifyPropertyToken(p.propertyType) || 'property';
  const txSlug = normalizeTransactionSlug(p);
  const locSlug = slugifyPropertyToken(p.location) || 'pune';

  const parts = [projectSlug, typeSlug, 'for', txSlug, locSlug, code].filter(Boolean);
  return parts.join('-').replace(/-{2,}/g, '-');
}

export function buildPropertyPath(
  p: Pick<PropertyItem, 'id' | 'propertyCode' | 'projectName' | 'propertyType' | 'transactionType' | 'tab' | 'location'>,
): string {
  return `/property/${encodeURIComponent(buildPropertySlug(p))}`;
}

export interface ResolvedPropertySlug<T extends PropertyItem = PropertyItem> {
  property: T;
  canonicalSlug: string;
  isCanonical: boolean;
}

export function resolvePropertyBySlugOrCode<T extends PropertyItem>(
  properties: readonly T[],
  rawSlugOrCode: string,
): ResolvedPropertySlug<T> | null {
  const decoded = decodeURIComponent(String(rawSlugOrCode || '').trim()).toLowerCase();
  if (!decoded) return null;

  // 1. Exact propertyCode or id match (e.g. /properties/tlc123 or /property/tlc123)
  const exactCodeMatch = properties.find(
    (p) =>
      String(p.propertyCode || '').trim().toLowerCase() === decoded ||
      String(p.id || '').trim().toLowerCase() === decoded,
  );
  if (exactCodeMatch) {
    const canonicalSlug = buildPropertySlug(exactCodeMatch);
    return {
      property: exactCodeMatch,
      canonicalSlug,
      isCanonical: decoded === canonicalSlug,
    };
  }

  // 2. Exact canonical slug match or suffix match (-{propertyCode} or -{id})
  for (const p of properties) {
    const canonicalSlug = buildPropertySlug(p);
    if (decoded === canonicalSlug) {
      return { property: p, canonicalSlug, isCanonical: true };
    }
  }

  // 3. Suffix match for legacy or slightly altered descriptive slugs
  // Sort by code length descending so longer codes match before shorter prefixes
  const sorted = [...properties].sort((a, b) => {
    const aLen = (a.propertyCode || a.id || '').length;
    const bLen = (b.propertyCode || b.id || '').length;
    return bLen - aLen;
  });
  for (const p of sorted) {
    const code = slugifyPropertyToken(p.propertyCode || p.id);
    if (code && decoded.endsWith(`-${code}`)) {
      const canonicalSlug = buildPropertySlug(p);
      return {
        property: p,
        canonicalSlug,
        isCanonical: decoded === canonicalSlug,
      };
    }
  }

  return null;
}
