export interface TearSheetPropertyInput {
  id?: string;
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
  availabilityStatus?: string | null;
  canonicalSlug?: string | null;
  images?: readonly string[] | null;
  // Explicitly ignored for strict vault privacy
  ownerPhone?: unknown;
  ownerName?: unknown;
  unitNumber?: unknown;
  brokerPhone?: unknown;
  tenantBrandPrivate?: unknown;
}

export interface TearSheetProjectInput {
  officialName?: string | null;
  locality?: string | null;
  developerName?: string | null;
  reraNumber?: string | null;
  possessionStatus?: string | null;
  coverImageUrl?: string | null;
  images?: readonly string[] | null;
}

export interface TearSheetSpecRow {
  label: string;
  value: string;
}

export interface VaultSafeTearSheetData {
  referenceId: string;
  title: string;
  projectName: string;
  locality: string;
  assetType: string;
  transactionLabel: 'For Lease' | 'For Sale' | 'Pre-Leased';
  primaryPriceText: string;
  ratePsfText: string;
  areaText: string;
  furnishing: string;
  statusLabel: string;
  developerName: string | null;
  reraNumber: string | null;
  heroImageUrl: string | null;
  secondaryImageUrls: string[];
  allImageUrls: string[];
  specs: TearSheetSpecRow[];
  canonicalUrl: string;
}

function scrubVaultText(raw: unknown): string {
  return String(raw ?? '')
    .replace(/(?:\+?91[\s\-]?)?[6-9]\d{4}[\s\-]?\d{5}\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function isUsableImageUrl(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  return /^https:\/\//i.test(trimmed) || /^\/(?!\/)/.test(trimmed) || /^data:image\//i.test(trimmed);
}

function dedupeUrls(urls: readonly unknown[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of urls) {
    if (!isUsableImageUrl(raw)) continue;
    const clean = raw.trim();
    if (seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
  }
  return out;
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

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72) || 'commercial-property';
}

/**
 * Produces strictly vault-redacted executive data for a single-page A4 property tear-sheet.
 * Never outputs ownerPhone, ownerName, unitNumber, brokerPhone, tenantBrandPrivate, or raw phone numbers.
 */
export function buildVaultSafeTearSheetData(
  property: TearSheetPropertyInput,
  project?: TearSheetProjectInput | null
): VaultSafeTearSheetData {
  const rawTx = String(property.transactionType || 'Lease');
  const isPreLeased = /pre[\s\-]*leased/i.test(rawTx);
  const isSale = !isPreLeased && /sale|outright|buy/i.test(rawTx);
  const transactionLabel: 'For Lease' | 'For Sale' | 'Pre-Leased' = isPreLeased
    ? 'Pre-Leased'
    : isSale
      ? 'For Sale'
      : 'For Lease';
  const isLease = transactionLabel === 'For Lease';

  const assetType = scrubVaultText(property.propertyType) || 'Commercial Space';
  const projectName =
    scrubVaultText(project?.officialName || property.projectName) || 'Prime Commercial Tower';
  const locality = scrubVaultText(project?.locality || property.location) || 'Pune';
  const referenceId =
    scrubVaultText(property.propertyCode || property.id) || 'TLC-REF';

  const carpet = Number(property.carpetAreaSqFt || 0);
  const builtUp = Number(property.builtUpAreaSqFt || 0);
  const areaSqFt = carpet > 0 ? carpet : builtUp;
  const areaBasis = carpet > 0 ? 'Carpet' : 'Built-up';
  const areaText =
    areaSqFt > 0 ? `${areaSqFt.toLocaleString('en-IN')} sq.ft. ${areaBasis}` : 'On Request';

  const priceInr = isLease
    ? Number(property.priceOrRent || 0)
    : Number(property.priceSale || property.priceOrRent || 0);
  const psf = areaSqFt > 0 && priceInr > 0 ? Math.round(priceInr / areaSqFt) : 0;
  const primaryPriceText = formatMoney(priceInr, isLease);
  const ratePsfText = psf > 0 ? `₹${psf.toLocaleString('en-IN')} /sq.ft.${isLease ? '/mo' : ''}` : 'On Request';

  const furnishing = scrubVaultText(property.furnishing) || 'Commercial Ready';
  const statusLabel =
    scrubVaultText(property.availabilityStatus || project?.possessionStatus) || 'Available';
  const developerName = scrubVaultText(project?.developerName) || null;
  const reraRaw = scrubVaultText(project?.reraNumber);
  const reraNumber = reraRaw && !/n\/a|none|pending|not\s*applicable/i.test(reraRaw) ? reraRaw : null;

  const combinedImages = dedupeUrls([
    ...(property.images ?? []),
    project?.coverImageUrl,
    ...(project?.images ?? []),
  ]).slice(0, 3);

  const heroImageUrl = combinedImages[0] ?? null;
  const secondaryImageUrls = combinedImages.slice(1, 3);

  const slug =
    scrubVaultText(property.canonicalSlug) ||
    slugify(`${projectName}-${assetType}-${locality}-${referenceId}`);
  const canonicalUrl = `https://www.theleasingcompany.in/properties/${slug}`;

  const specs: TearSheetSpecRow[] = [
    { label: 'Asset Type', value: assetType },
    { label: 'Transaction', value: transactionLabel },
    { label: 'Area', value: areaText },
    { label: isLease ? 'Asking Rent' : 'Asking Price', value: primaryPriceText },
    { label: 'Rate per sq.ft.', value: ratePsfText },
    { label: 'Furnishing / Fit-out', value: furnishing },
    { label: 'Micro-Market', value: `${locality}, Pune` },
    { label: 'Status / Possession', value: statusLabel },
  ];
  if (developerName) {
    specs.push({ label: 'Developer', value: developerName });
  }
  if (reraNumber) {
    specs.push({ label: 'MahaRERA', value: reraNumber });
  }

  return {
    referenceId,
    title: `${projectName} — ${assetType}`,
    projectName,
    locality,
    assetType,
    transactionLabel,
    primaryPriceText,
    ratePsfText,
    areaText,
    furnishing,
    statusLabel,
    developerName,
    reraNumber,
    heroImageUrl,
    secondaryImageUrls,
    allImageUrls: combinedImages,
    specs,
    canonicalUrl,
  };
}
