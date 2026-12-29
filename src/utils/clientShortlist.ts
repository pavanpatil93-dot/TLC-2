export const CLIENT_SHORTLIST_STORAGE_KEY = 'tlc_client_shortlist_ids_v1';
export const CLIENT_SHORTLIST_MAX_ITEMS = 5;

export interface ClientShortlistPropertyInput {
  id: string;
  projectName?: string | null;
  propertyType?: string | null;
  tab?: string | null;
  location?: string | null;
  carpetAreaSqFt?: number | string | null;
  builtUpAreaSqFt?: number | string | null;
  monthlyRent?: number | string | null;
  salePrice?: number | string | null;
  priceOrRent?: number | string | null;
  furnishing?: string | null;
  // Vault fields intentionally accepted only to guarantee they are never emitted
  ownerName?: unknown;
  ownerPhone?: unknown;
  unitNumber?: unknown;
  brokerPhone?: unknown;
  pocPhone?: unknown;
  tenantBrandPrivate?: unknown;
}

function sanitizeId(raw: unknown): string {
  return String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 64);
}

export function normalizeShortlistIds(ids: readonly string[], max = CLIENT_SHORTLIST_MAX_ITEMS): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of ids) {
    const clean = sanitizeId(raw);
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= max) break;
  }
  return out;
}

export function getShortlistIds(): string[] {
  if (typeof window === 'undefined' || !window.localStorage) {
    return [];
  }
  try {
    const raw = window.localStorage.getItem(CLIENT_SHORTLIST_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? normalizeShortlistIds(parsed) : [];
  } catch {
    return [];
  }
}

export function saveShortlistIdsToStorage(ids: readonly string[]): string[] {
  const normalized = normalizeShortlistIds(ids);
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(CLIENT_SHORTLIST_STORAGE_KEY, JSON.stringify(normalized));
    } catch {
      /* ignore storage errors */
    }
  }
  return normalized;
}

export function toggleShortlistId(id: string, currentIds?: readonly string[]): string[] {
  const clean = sanitizeId(id);
  const existing = normalizeShortlistIds(currentIds ?? getShortlistIds());
  if (!clean) return existing;
  if (existing.includes(clean)) {
    return saveShortlistIdsToStorage(existing.filter((item) => item !== clean));
  }
  if (existing.length >= CLIENT_SHORTLIST_MAX_ITEMS) {
    return existing;
  }
  return saveShortlistIdsToStorage([...existing, clean]);
}

export function clearShortlist(): string[] {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.removeItem(CLIENT_SHORTLIST_STORAGE_KEY);
    } catch {
      /* ignore storage errors */
    }
  }
  return [];
}

export function parseShortlistIdsFromSearch(search: string): string[] {
  const raw = String(search || '').trim();
  if (!raw) return [];
  try {
    const params = new URLSearchParams(raw.startsWith('?') ? raw : `?${raw}`);
    const idsParam = params.get('ids');
    if (!idsParam) return [];
    return normalizeShortlistIds(idsParam.split(','), CLIENT_SHORTLIST_MAX_ITEMS);
  } catch {
    return [];
  }
}

export function buildShortlistShareUrl(baseUrl: string, ids: readonly string[]): string {
  const normalized = normalizeShortlistIds(ids, CLIENT_SHORTLIST_MAX_ITEMS);
  const origin = String(baseUrl || 'https://www.theleasingcompany.in').replace(/\/+$/, '');
  if (normalized.length === 0) return `${origin}/shortlist`;
  return `${origin}/shortlist?ids=${encodeURIComponent(normalized.join(','))}`;
}

function formatInrCompact(value: number): string {
  if (value >= 10000000) return `₹${(value / 10000000).toFixed(2)} Cr`;
  if (value >= 100000) return `₹${(value / 100000).toFixed(2)} L`;
  return `₹${Math.round(value).toLocaleString('en-IN')}`;
}

/**
 * Generates a vault-safe multi-option WhatsApp shortlist brief.
 * Strictly omits ownerName, ownerPhone, unitNumber, brokerPhone, and private tenant names.
 */
export function buildShortlistWhatsAppSummary(
  properties: readonly ClientShortlistPropertyInput[],
  shareUrl: string
): string {
  const lines: string[] = [
    `*Curated Commercial Shortlist • Pune*`,
    `${properties.length} handpicked ${properties.length === 1 ? 'option' : 'options'} via The Leasing Company:`,
    '',
  ];

  properties.slice(0, CLIENT_SHORTLIST_MAX_ITEMS).forEach((p, idx) => {
    const title = String(p.projectName || p.propertyType || 'Commercial Space').trim();
    const loc = String(p.location || 'Pune').trim();
    const carpet = Number(p.carpetAreaSqFt || 0);
    const builtUp = Number(p.builtUpAreaSqFt || 0);
    const areaVal = carpet > 0 ? carpet : builtUp;
    const areaText = areaVal > 0 ? `${Math.round(areaVal).toLocaleString('en-IN')} sq.ft` : 'Area on Request';

    const isLease = !/outright|sale|buy|pre-leased|pre_leased/i.test(String(p.tab || ''));
    const rentOrPrice = Number(
      isLease ? (p.monthlyRent ?? p.priceOrRent ?? 0) : (p.salePrice ?? p.priceOrRent ?? 0)
    );
    let priceText = 'Price on Request';
    if (Number.isFinite(rentOrPrice) && rentOrPrice > 0) {
      const psf = areaVal > 0 ? ` (~₹${Math.round(rentOrPrice / areaVal).toLocaleString('en-IN')}/sq.ft${isLease ? '/mo' : ''})` : '';
      priceText = `${formatInrCompact(rentOrPrice)}${isLease ? '/mo' : ''}${psf}`;
    }

    lines.push(`${idx + 1}. *${title}* — ${loc}`);
    lines.push(`   ${areaText} · ${priceText}${p.furnishing ? ` · ${p.furnishing}` : ''}`);
  });

  lines.push('', `View side-by-side comparison & schedule a combined site visit:`, shareUrl);
  return lines.join('\n');
}
