export type ListingFreshnessTier = 'fresh' | 'aging' | 'stale';

export interface ListingFreshnessInput {
  updated_at?: string | Date | null;
  updatedAt?: string | Date | null;
  created_at?: string | Date | null;
  createdAt?: string | Date | null;
  lastUpdated?: string | Date | null;
  lastVerifiedAt?: string | Date | null;
}

export interface ListingFreshnessResult {
  daysSinceUpdate: number | null;
  tier: ListingFreshnessTier;
  showVerifiedBadge: boolean;
  badgeLabel: 'Verified Recently' | null;
}

export const FRESH_THRESHOLD_DAYS = 30;
export const STALE_THRESHOLD_DAYS = 45;

function parseValidDate(raw: unknown): Date | null {
  if (!raw) return null;
  if (raw instanceof Date) {
    return Number.isFinite(raw.getTime()) ? raw : null;
  }
  if (typeof raw === 'string' || typeof raw === 'number') {
    const parsed = new Date(raw);
    return Number.isFinite(parsed.getTime()) ? parsed : null;
  }
  return null;
}

/**
 * Evaluates listing freshness using existing update/creation timestamps (zero migration).
 * - fresh (0–30 days): eligible for public "Verified Recently" badge
 * - aging (31–44 days): neutral (no public badge, not yet stale)
 * - stale (45+ days): flagged internally for TLC staff re-verification
 */
export function evaluateListingFreshness(
  property: ListingFreshnessInput | null | undefined,
  now: Date = new Date()
): ListingFreshnessResult {
  if (!property) {
    return {
      daysSinceUpdate: null,
      tier: 'aging',
      showVerifiedBadge: false,
      badgeLabel: null,
    };
  }

  const refDate =
    parseValidDate(property.lastVerifiedAt) ??
    parseValidDate(property.updated_at) ??
    parseValidDate(property.updatedAt) ??
    parseValidDate(property.lastUpdated) ??
    parseValidDate(property.created_at) ??
    parseValidDate(property.createdAt);

  if (!refDate) {
    return {
      daysSinceUpdate: null,
      tier: 'aging',
      showVerifiedBadge: false,
      badgeLabel: null,
    };
  }

  const nowMs = Number.isFinite(now.getTime()) ? now.getTime() : Date.now();
  const diffMs = Math.max(0, nowMs - refDate.getTime());
  const daysSinceUpdate = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  let tier: ListingFreshnessTier = 'aging';
  if (daysSinceUpdate <= FRESH_THRESHOLD_DAYS) {
    tier = 'fresh';
  } else if (daysSinceUpdate >= STALE_THRESHOLD_DAYS) {
    tier = 'stale';
  }

  return {
    daysSinceUpdate,
    tier,
    showVerifiedBadge: tier === 'fresh',
    badgeLabel: tier === 'fresh' ? 'Verified Recently' : null,
  };
}

export interface OwnerReverifyPropertyInput {
  id?: string | null;
  projectName?: string | null;
  location?: string | null;
  locality?: string | null;
  carpetAreaSqFt?: number | string | null;
  builtUpAreaSqFt?: number | string | null;
  askingPriceOrRentLabel?: string | null;
  monthlyRent?: number | string | null;
  salePrice?: number | string | null;
  ownerName?: string | null;
  ownerPhone?: string | null;
  pocName?: string | null;
  pocPhone?: string | null;
  contactPhone?: string | null;
}

export function normalizeIndianPhoneForWhatsApp(raw: unknown): string | null {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return null;
  const ten = digits.length >= 10 ? digits.slice(-10) : digits;
  if (!/^[6-9]\d{9}$/.test(ten)) return null;
  return `91${ten}`;
}

/**
 * ADMIN / STAFF ONLY helper.
 * Builds a pre-filled WhatsApp message asking the owner/CP to confirm
 * whether a stale commercial listing is still available or leased/sold.
 * Returns null if no valid 10-digit Indian phone number is present.
 */
export function buildOwnerReverifyWhatsAppUrl(
  property: OwnerReverifyPropertyInput | null | undefined
): string | null {
  if (!property) return null;
  const waDigits = normalizeIndianPhoneForWhatsApp(
    property.ownerPhone ?? property.pocPhone ?? property.contactPhone
  );
  if (!waDigits) return null;

  const ownerGreeting = property.ownerName?.trim() || property.pocName?.trim() || 'Sir/Madam';
  const building = property.projectName?.trim() || 'your commercial property';
  const loc = property.locality?.trim() || property.location?.trim() || 'Pune';
  const areaNum = Number(property.carpetAreaSqFt ?? property.builtUpAreaSqFt ?? 0);
  const areaText = Number.isFinite(areaNum) && areaNum > 0
    ? `${Math.round(areaNum).toLocaleString('en-IN')} sq.ft`
    : 'commercial unit';

  const priceText = property.askingPriceOrRentLabel?.trim()
    || (Number(property.monthlyRent) > 0
      ? `₹${Math.round(Number(property.monthlyRent)).toLocaleString('en-IN')}/mo`
      : Number(property.salePrice) > 0
        ? `₹${Math.round(Number(property.salePrice)).toLocaleString('en-IN')}`
        : '');

  const lines = [
    `Hi ${ownerGreeting},`,
    ``,
    `Quick availability check from The Leasing Company (TLC) Pune:`,
    `Is your ${areaText} space at ${building}, ${loc}${priceText ? ` (${priceText})` : ''} still AVAILABLE, or has it been leased/sold?`,
    ``,
    `Please reply:`,
    `• AVAILABLE (same rate / revised rate)`,
    `• LEASED / SOLD`,
    ``,
    `Thank you!`,
  ];

  return `https://wa.me/${waDigits}?text=${encodeURIComponent(lines.join('\n'))}`;
}
