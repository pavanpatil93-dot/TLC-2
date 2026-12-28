export interface WhatsAppPitchInput {
  propertyType?: string | null;
  transactionType?: string | null;
  projectName?: string | null;
  locality?: string | null;
  areaSqFt?: number | null;
  areaBasis?: string | null;
  furnishing?: string | null;
  priceInr?: number | null;
  isLease?: boolean;
  canonicalUrl: string;
  // Explicitly accepted and ignored so callers passing full records can never leak vault PII
  ownerPhone?: unknown;
  ownerName?: unknown;
  unitNumber?: unknown;
  tenantBrandPrivate?: unknown;
  brokerPhone?: unknown;
}

function formatPitchMoney(amount: number, isLease: boolean): string {
  if (!amount || amount <= 0) return 'Price on Request';
  if (amount >= 10_000_000) {
    return `₹${(amount / 10_000_000).toFixed(amount % 10_000_000 === 0 ? 0 : 2)} Cr${isLease ? '/mo' : ''}`;
  }
  if (amount >= 100_000) {
    return `₹${(amount / 100_000).toFixed(amount % 100_000 === 0 ? 0 : 2)} Lac${isLease ? '/mo' : ''}`;
  }
  return `₹${Math.round(amount).toLocaleString('en-IN')}${isLease ? '/mo' : ''}`;
}

function scrubPhones(text: string): string {
  return text.replace(/(?:\+?91[\s\-]?)?[6-9]\d{4}[\s\-]?\d{5}\b/g, '[protected]');
}

/**
 * Generates a crisp, branded, vault-safe WhatsApp commercial pitch.
 * NEVER includes ownerPhone, ownerName, unitNumber, brokerPhone, or tenantBrandPrivate.
 */
export function buildSanitizedWhatsAppPitch(input: WhatsAppPitchInput): string {
  const asset = String(input.propertyType || 'Commercial Space').trim();
  const tx = String(input.transactionType || (input.isLease ? 'Lease' : 'Sale')).trim();
  const isLease =
    typeof input.isLease === 'boolean'
      ? input.isLease
      : /lease|rent/i.test(tx) && !/pre[\s\-]*leased/i.test(tx);

  const project = scrubPhones(String(input.projectName || 'Prime Commercial Building').trim());
  const locality = scrubPhones(String(input.locality || 'Pune').trim());
  const area = Number(input.areaSqFt || 0);
  const basis = String(input.areaBasis || 'Carpet').trim();
  const furnishing = scrubPhones(String(input.furnishing || '').trim());
  const price = Number(input.priceInr || 0);
  const psf = area > 0 && price > 0 ? Math.round(price / area) : 0;

  const lines = [
    `*${asset} for ${tx}*`,
    `📍 ${project}, ${locality}, Pune`,
    ...(area > 0
      ? [`📐 Area: ${area.toLocaleString('en-IN')} sq.ft. (${basis})`]
      : []),
    ...(furnishing ? [`✨ Condition: ${furnishing}`] : []),
    `💰 ${isLease ? 'Rent' : 'Price'}: ${formatPitchMoney(price, isLease)}${psf > 0 ? ` (₹${psf.toLocaleString('en-IN')}/sq.ft.)` : ''}`,
    '',
    `🔗 View details: ${input.canonicalUrl}`,
    'Curated by The Leasing Company (Pune) • www.theleasingcompany.in',
  ];

  return lines.join('\n');
}

export function buildWhatsAppPitchShareUrl(input: WhatsAppPitchInput): string {
  return `https://wa.me/?text=${encodeURIComponent(buildSanitizedWhatsAppPitch(input))}`;
}
