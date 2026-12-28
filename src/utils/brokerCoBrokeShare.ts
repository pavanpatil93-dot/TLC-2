export const BROKER_PROFILE_STORAGE_KEY = 'tlc_cp_whitelabel_profile_v1';

export interface BrokerWhiteLabelProfile {
  brokerName?: string;
  firmName?: string;
  brokerPhone?: string;
}

export interface BrokerSharePropertyInput {
  id?: string | null;
  propertyCode?: string | null;
  projectName?: string | null;
  propertyType?: string | null;
  tab?: string | null;
  location?: string | null;
  carpetAreaSqFt?: number | string | null;
  builtUpAreaSqFt?: number | string | null;
  askingPriceLabel?: string | null;
  monthlyRent?: number | string | null;
  salePrice?: number | string | null;
  furnishing?: string | null;
  highlights?: string[] | null;
  description?: string | null;
  // Vault fields intentionally accepted in input type only to guarantee they are never emitted
  ownerName?: unknown;
  ownerPhone?: unknown;
  unitNumber?: unknown;
  brokerPhone?: unknown;
  pocPhone?: unknown;
  pocName?: unknown;
  tenantBrandPrivate?: unknown;
  privateNotes?: unknown;
}

export interface BrokerShareProjectInput {
  officialName?: string | null;
  locality?: string | null;
  buildingGrade?: string | null;
}

const TEN_DIGIT_PHONE_REGEX = /(?:\+?91[\s-]?)?\b[6-9]\d{4}[\s-]?\d{5}\b/g;

/**
 * Strips 10-digit Indian mobile numbers and excessive whitespace from text
 * before including it in a white-label client pitch.
 */
export function scrubPrivatePhonesFromText(raw?: string | null): string {
  if (!raw) return '';
  return String(raw)
    .replace(TEN_DIGIT_PHONE_REGEX, '')
    .replace(/\b97660\s*80099\b/g, '')
    .replace(/\b97668\s*80099\b/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function sanitizeBrokerCode(raw?: string | null): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 24);
}

/**
 * Appends ?ref=cp or ?ref=cp_<code> to a canonical listing URL so broker-referred
 * traffic is measurable while keeping the base canonical URL clean for SEO.
 */
export function buildCoBrokeShareUrl(canonicalUrl: string, brokerCode?: string | null): string {
  const base = String(canonicalUrl || '').trim();
  if (!base) return 'https://www.theleasingcompany.in/properties';
  const cleanCode = sanitizeBrokerCode(brokerCode);
  const refValue = cleanCode ? `cp_${cleanCode}` : 'cp';
  try {
    const parsed = new URL(base);
    parsed.searchParams.set('ref', refValue);
    return parsed.toString();
  } catch {
    const sep = base.includes('?') ? '&' : '?';
    return `${base}${sep}ref=${encodeURIComponent(refValue)}`;
  }
}

export function stripReferralParamsForCanonical(urlOrHref: string): string {
  const raw = String(urlOrHref || '').trim();
  if (!raw) return '';
  try {
    const parsed = new URL(raw);
    const ref = parsed.searchParams.get('ref');
    if (ref && /^cp(?:_|$)/i.test(ref)) {
      parsed.searchParams.delete('ref');
    }
    return parsed.toString();
  } catch {
    return raw.replace(/([?&])ref=cp(?:_[^&#]*)?(&|#|$)/i, (_m, p1, p2) => (p2 === '&' ? p1 : p2)).replace(/[?&]$/, '');
  }
}

function formatInrCompact(value: number): string {
  if (value >= 10000000) return `₹${(value / 10000000).toFixed(2)} Cr`;
  if (value >= 100000) return `₹${(value / 100000).toFixed(2)} L`;
  return `₹${Math.round(value).toLocaleString('en-IN')}`;
}

function formatTransactionLabel(tab?: string | null): string {
  const lower = String(tab || '').toLowerCase();
  if (lower.includes('pre-leased') || lower.includes('pre_leased')) return 'Pre-Leased Investment';
  if (lower.includes('outright') || lower.includes('sale') || lower.includes('buy')) return 'For Sale';
  return 'For Lease';
}

/**
 * Generates a clean, vault-safe, white-label WhatsApp pitch for B2B co-broking.
 * Never includes ownerName, ownerPhone, unitNumber, listing-source brokerPhone,
 * private tenant brands, or TLC competing phone numbers.
 */
export function buildWhiteLabelBrokerPitch(
  property: BrokerSharePropertyInput,
  project?: BrokerShareProjectInput | null,
  brokerProfile?: BrokerWhiteLabelProfile | null,
  options?: { shareUrl?: string }
): string {
  const asset = String(property.propertyType || 'Commercial Space').trim();
  const tx = formatTransactionLabel(property.tab);
  const projectName = String(property.projectName || project?.officialName || 'Prime Commercial Building').trim();
  const locality = String(property.location || project?.locality || 'Pune').trim();

  const carpet = Number(property.carpetAreaSqFt || 0);
  const builtUp = Number(property.builtUpAreaSqFt || 0);
  const areaVal = carpet > 0 ? carpet : builtUp;
  const areaBasis = carpet > 0 ? 'Carpet' : 'Built-up';
  const areaLine = areaVal > 0 ? `${Math.round(areaVal).toLocaleString('en-IN')} sq.ft (${areaBasis})` : 'On Request';

  const isLease = tx === 'For Lease';
  const rentAmt = Number(property.monthlyRent || 0);
  const saleAmt = Number(property.salePrice || 0);
  let priceLine = property.askingPriceLabel ? scrubPrivatePhonesFromText(property.askingPriceLabel) : '';
  if (!priceLine) {
    if (isLease && rentAmt > 0) {
      const psf = areaVal > 0 ? ` (~₹${Math.round(rentAmt / areaVal).toLocaleString('en-IN')}/sq.ft/mo)` : '';
      priceLine = `${formatInrCompact(rentAmt)}/mo${psf}`;
    } else if (!isLease && saleAmt > 0) {
      const psf = areaVal > 0 ? ` (~₹${Math.round(saleAmt / areaVal).toLocaleString('en-IN')}/sq.ft)` : '';
      priceLine = `${formatInrCompact(saleAmt)}${psf}`;
    } else {
      priceLine = 'On Request';
    }
  }

  const lines: string[] = [
    `*${asset} — ${tx}*`,
    `📍 ${projectName}, ${locality}, Pune`,
    `📐 Area: ${areaLine}`,
    `💰 Asking: ${priceLine}`,
  ];

  if (property.furnishing && property.furnishing.trim()) {
    lines.push(`🪑 Condition: ${scrubPrivatePhonesFromText(property.furnishing)}`);
  }

  if (Array.isArray(property.highlights) && property.highlights.length > 0) {
    const cleanHighlights = property.highlights
      .map((h) => scrubPrivatePhonesFromText(h))
      .filter(Boolean)
      .slice(0, 3);
    if (cleanHighlights.length > 0) {
      lines.push(`✨ Highlights: ${cleanHighlights.join(' · ')}`);
    }
  } else if (property.description) {
    const cleanedDesc = scrubPrivatePhonesFromText(property.description).slice(0, 140);
    if (cleanedDesc) {
      lines.push(`📝 ${cleanedDesc}`);
    }
  }

  if (options?.shareUrl) {
    lines.push('', `🔗 Details: ${options.shareUrl}`);
  }

  const bName = String(brokerProfile?.brokerName || '').trim();
  const bFirm = String(brokerProfile?.firmName || '').trim();
  const bPhone = String(brokerProfile?.brokerPhone || '').trim();

  if (bName || bFirm || bPhone) {
    const identity = [bName, bFirm ? `(${bFirm})` : ''].filter(Boolean).join(' ');
    const contactParts = [identity, bPhone].filter(Boolean).join(' • ');
    lines.push('', `📞 Contact: ${contactParts}`);
  } else {
    lines.push('', 'Reply to schedule a site visit.');
  }

  return lines.join('\n');
}

export function loadBrokerProfile(): BrokerWhiteLabelProfile {
  if (typeof window === 'undefined' || !window.localStorage) {
    return {};
  }
  try {
    const raw = window.localStorage.getItem(BROKER_PROFILE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Partial<BrokerWhiteLabelProfile>;
    return {
      brokerName: typeof parsed.brokerName === 'string' ? parsed.brokerName : '',
      firmName: typeof parsed.firmName === 'string' ? parsed.firmName : '',
      brokerPhone: typeof parsed.brokerPhone === 'string' ? parsed.brokerPhone : '',
    };
  } catch {
    return {};
  }
}

export function saveBrokerProfile(profile: BrokerWhiteLabelProfile): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(
      BROKER_PROFILE_STORAGE_KEY,
      JSON.stringify({
        brokerName: String(profile.brokerName || '').trim().slice(0, 80),
        firmName: String(profile.firmName || '').trim().slice(0, 80),
        brokerPhone: String(profile.brokerPhone || '').trim().slice(0, 20),
      })
    );
  } catch {
    /* ignore storage quota/privacy errors */
  }
}
