export const MAX_SHORTLIST_ITEMS = 4;
export const SHORTLIST_STORAGE_KEY = 'tlc_property_compare_shortlist_v1';

export interface ShortlistPropertyItem {
  id: string;
  propertyCode?: string | null;
  projectName?: string | null;
  location?: string | null;
  propertyType?: string | null;
  transactionType?: string | null;
  carpetAreaSqFt?: number | null;
  builtUpAreaSqFt?: number | null;
  priceOrRent?: number | null;
  priceSale?: number | null;
  furnishing?: string | null;
  canonicalUrl?: string | null;
  // Explicitly ignored for vault privacy
  ownerPhone?: unknown;
  ownerName?: unknown;
  unitNumber?: unknown;
  tenantBrandPrivate?: unknown;
  brokerPhone?: unknown;
}

export function addToShortlist(
  currentIds: readonly string[],
  id: string,
  maxItems = MAX_SHORTLIST_ITEMS
): string[] {
  const cleanId = String(id || '').trim();
  if (!cleanId) return [...currentIds];
  if (currentIds.includes(cleanId)) return [...currentIds];
  if (currentIds.length >= maxItems) return [...currentIds];
  return [...currentIds, cleanId];
}

export function removeFromShortlist(
  currentIds: readonly string[],
  id: string
): string[] {
  const cleanId = String(id || '').trim();
  return currentIds.filter((existing) => existing !== cleanId);
}

export function clearShortlist(): string[] {
  return [];
}

export function isShortlisted(currentIds: readonly string[], id: string): boolean {
  const cleanId = String(id || '').trim();
  return Boolean(cleanId && currentIds.includes(cleanId));
}

export function loadShortlistIds(): string[] {
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
    return [];
  }
  try {
    const raw = window.localStorage.getItem(SHORTLIST_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((v): v is string => typeof v === 'string' && Boolean(v.trim()))
      .slice(0, MAX_SHORTLIST_ITEMS);
  } catch {
    return [];
  }
}

export function saveShortlistIds(ids: readonly string[]): void {
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
    return;
  }
  try {
    window.localStorage.setItem(
      SHORTLIST_STORAGE_KEY,
      JSON.stringify(ids.slice(0, MAX_SHORTLIST_ITEMS))
    );
  } catch {
    // Ignore storage quota errors
  }
}

function scrubPhones(text: string): string {
  return text.replace(/(?:\+?91[\s\-]?)?[6-9]\d{4}[\s\-]?\d{5}\b/g, '[protected]');
}

function formatMoney(amount: number, isLease: boolean): string {
  if (!Number.isFinite(amount) || amount <= 0) return 'Price on Request';
  if (amount >= 10_000_000) {
    return `₹${(amount / 10_000_000).toFixed(amount % 10_000_000 === 0 ? 0 : 2)} Cr${isLease ? '/mo' : ''}`;
  }
  if (amount >= 100_000) {
    return `₹${(amount / 100_000).toFixed(amount % 100_000 === 0 ? 0 : 2)} Lac${isLease ? '/mo' : ''}`;
  }
  return `₹${Math.round(amount).toLocaleString('en-IN')}${isLease ? '/mo' : ''}`;
}

export function getShortlistItemMetrics(item: ShortlistPropertyItem): {
  areaSqFt: number;
  areaBasis: 'Carpet' | 'Built-up';
  isLease: boolean;
  priceInr: number;
  psf: number;
} {
  const carpet = Number(item.carpetAreaSqFt || 0);
  const builtUp = Number(item.builtUpAreaSqFt || 0);
  const areaSqFt = carpet > 0 ? carpet : builtUp;
  const areaBasis: 'Carpet' | 'Built-up' = carpet > 0 ? 'Carpet' : 'Built-up';
  const tx = String(item.transactionType || 'Lease');
  const isLease = /lease|rent/i.test(tx) && !/pre[\s\-]*leased/i.test(tx);
  const priceInr = isLease
    ? Number(item.priceOrRent || 0)
    : Number(item.priceSale || item.priceOrRent || 0);
  const psf = areaSqFt > 0 && priceInr > 0 ? Math.round(priceInr / areaSqFt) : 0;
  return { areaSqFt, areaBasis, isLease, priceInr, psf };
}

/**
 * Generates a clean, numbered, strictly vault-safe WhatsApp comparison summary.
 * NEVER exposes ownerPhone, ownerName, unitNumber, brokerPhone, or tenantBrandPrivate.
 */
export function buildShortlistWhatsAppSummary(
  properties: readonly ShortlistPropertyItem[]
): string {
  const list = properties.slice(0, MAX_SHORTLIST_ITEMS);
  if (list.length === 0) {
    return 'Curated by The Leasing Company (Pune) • www.theleasingcompany.in';
  }

  const sections = list.map((p, idx) => {
    const metrics = getShortlistItemMetrics(p);
    const project = scrubPhones(String(p.projectName || 'Commercial Space').trim());
    const locality = scrubPhones(String(p.location || 'Pune').trim());
    const assetType = scrubPhones(String(p.propertyType || 'Commercial').trim());
    const tx = scrubPhones(String(p.transactionType || (metrics.isLease ? 'Lease' : 'Sale')).trim());
    const furnishing = scrubPhones(String(p.furnishing || 'Not specified').trim());
    const link =
      p.canonicalUrl ||
      `https://www.theleasingcompany.in/properties${p.propertyCode ? `?q=${encodeURIComponent(p.propertyCode)}` : ''}`;

    return [
      `${idx + 1}. *${project}* (${locality})`,
      `   • Type: ${assetType} · ${tx}`,
      `   • Area: ${metrics.areaSqFt > 0 ? `${metrics.areaSqFt.toLocaleString('en-IN')} sq.ft. (${metrics.areaBasis})` : 'On Request'}`,
      `   • ${metrics.isLease ? 'Rent' : 'Price'}: ${formatMoney(metrics.priceInr, metrics.isLease)}${metrics.psf > 0 ? ` (₹${metrics.psf.toLocaleString('en-IN')}/sq.ft.)` : ''}`,
      `   • Condition: ${furnishing}`,
      `   • Link: ${link}`,
    ].join('\n');
  });

  return [
    '*TLC Commercial Property Comparison*',
    '',
    ...sections,
    '',
    'Curated by The Leasing Company (Pune) • www.theleasingcompany.in',
  ].join('\n\n');
}

export function buildShortlistWhatsAppUrl(
  properties: readonly ShortlistPropertyItem[]
): string {
  return `https://wa.me/?text=${encodeURIComponent(buildShortlistWhatsAppSummary(properties))}`;
}
