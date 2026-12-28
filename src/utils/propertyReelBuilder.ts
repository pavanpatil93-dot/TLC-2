export type ReelSlideKind = 'hook' | 'specs' | 'building' | 'outro';
export type ReelMotionStyle = 'zoom-in' | 'pan-left' | 'zoom-out';

export interface ReelSlide {
  id: string;
  kind: ReelSlideKind;
  imageUrl?: string;
  badge: string;
  headline: string;
  subheadline: string;
  metrics: string[];
  motion: ReelMotionStyle;
  durationMs: number;
}

export interface ReelStoryboard {
  title: string;
  projectName: string;
  locality: string;
  transactionLabel: 'FOR LEASE' | 'FOR SALE' | 'PRE-LEASED';
  assetType: string;
  photoCount: number;
  canGenerateReel: boolean;
  slides: ReelSlide[];
  totalDurationMs: number;
  slug: string;
}

export interface ReelPropertyInput {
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
  images?: readonly string[] | null;
  // Explicitly ignored for vault privacy
  ownerPhone?: unknown;
  ownerName?: unknown;
  unitNumber?: unknown;
  tenantBrandPrivate?: unknown;
  brokerPhone?: unknown;
}

export interface ReelProjectInput {
  officialName?: string | null;
  locality?: string | null;
  coverImageUrl?: string | null;
  images?: readonly string[] | null;
}

const MAX_CONTENT_SLIDES = 5;
const SLIDE_DURATION_MS = 2800;

function scrubVaultText(raw: string | null | undefined): string {
  return String(raw || '')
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

function formatMoneyCompact(amount: number, isLease: boolean): string {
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
    .slice(0, 48) || 'property';
}

/**
 * Automatically mixes public Project exterior photos with Property interior/floor-plan photos
 * into a 9:16 Reel storyboard (max 6 slides including branded TLC outro).
 * Strictly excludes ownerPhone, ownerName, unitNumber, brokerPhone, and tenantBrandPrivate.
 */
export function buildPropertyReelStoryboard(
  property: ReelPropertyInput,
  project?: ReelProjectInput | null
): ReelStoryboard {
  const rawTx = String(property.transactionType || 'Lease');
  const isPreLeased = /pre[\s\-]*leased/i.test(rawTx);
  const isSale = !isPreLeased && /sale|outright|buy/i.test(rawTx);
  const transactionLabel: 'FOR LEASE' | 'FOR SALE' | 'PRE-LEASED' = isPreLeased
    ? 'PRE-LEASED'
    : isSale
      ? 'FOR SALE'
      : 'FOR LEASE';
  const isLease = transactionLabel === 'FOR LEASE';

  const assetType = scrubVaultText(property.propertyType) || 'Commercial Space';
  const projectName =
    scrubVaultText(project?.officialName || property.projectName) || 'Prime Commercial Tower';
  const locality = scrubVaultText(project?.locality || property.location) || 'Pune';

  const carpet = Number(property.carpetAreaSqFt || 0);
  const builtUp = Number(property.builtUpAreaSqFt || 0);
  const areaSqFt = carpet > 0 ? carpet : builtUp;
  const areaBasis = carpet > 0 ? 'Carpet' : 'Built-up';
  const areaText = areaSqFt > 0 ? `${areaSqFt.toLocaleString('en-IN')} sq.ft. ${areaBasis}` : 'Area on Request';

  const priceInr = isLease
    ? Number(property.priceOrRent || 0)
    : Number(property.priceSale || property.priceOrRent || 0);
  const psf = areaSqFt > 0 && priceInr > 0 ? Math.round(priceInr / areaSqFt) : 0;
  const priceText = `${formatMoneyCompact(priceInr, isLease)}${psf > 0 ? ` (₹${psf}/sq.ft.)` : ''}`;
  const furnishing = scrubVaultText(property.furnishing) || 'Commercial Ready';

  const projectPhotos = dedupeUrls([
    project?.coverImageUrl,
    ...(project?.images ?? []),
  ]);
  const unitPhotos = dedupeUrls(property.images ?? []);
  const combinedUnique = dedupeUrls([...projectPhotos, ...unitPhotos]);
  const motions: ReelMotionStyle[] = ['zoom-in', 'pan-left', 'zoom-out'];

  const slides: ReelSlide[] = [];

  // Slide 1 (Hook / Establishing): Project cover/exterior photo (falls back to first property photo)
  const hookUrl = projectPhotos[0] || unitPhotos[0];
  if (hookUrl) {
    slides.push({
      id: 'reel-slide-1-hook',
      kind: 'hook',
      imageUrl: hookUrl,
      badge: `${transactionLabel} • ${assetType.toUpperCase()}`,
      headline: projectName,
      subheadline: `${locality}, Pune`,
      metrics: [areaText, priceText],
      motion: 'zoom-in',
      durationMs: SLIDE_DURATION_MS,
    });
  }

  // Slides 2–4 (Space & Specs): Property interior / floor-plan photos
  const used = new Set(hookUrl ? [hookUrl] : []);
  const interiorPool = unitPhotos.filter((u) => !used.has(u)).slice(0, 3);
  interiorPool.forEach((imgUrl, idx) => {
    used.add(imgUrl);
    const specMetrics =
      idx === 0
        ? [areaText, `Condition: ${furnishing}`]
        : idx === 1
          ? [priceText, areaText]
          : [furnishing, `${locality}, Pune`];
    slides.push({
      id: `reel-slide-${slides.length + 1}-spec`,
      kind: 'specs',
      imageUrl: imgUrl,
      badge: idx === 0 ? 'SPACE & LAYOUT' : idx === 1 ? 'COMMERCIALS' : 'KEY HIGHLIGHTS',
      headline: idx === 0 ? areaText : idx === 1 ? priceText : furnishing,
      subheadline: `${projectName} • ${locality}`,
      metrics: specMetrics,
      motion: motions[(slides.length) % motions.length],
      durationMs: SLIDE_DURATION_MS,
    });
  });

  // Slide 5 (Building Highlight): Secondary project exterior/amenity photo if available
  const secondaryBuilding = projectPhotos.find((u) => !used.has(u));
  if (secondaryBuilding && slides.length < MAX_CONTENT_SLIDES) {
    used.add(secondaryBuilding);
    slides.push({
      id: `reel-slide-${slides.length + 1}-building`,
      kind: 'building',
      imageUrl: secondaryBuilding,
      badge: 'LANDMARK ADDRESS',
      headline: projectName,
      subheadline: `${locality}, Pune`,
      metrics: [assetType, transactionLabel],
      motion: motions[slides.length % motions.length],
      durationMs: SLIDE_DURATION_MS,
    });
  }

  // Fill remaining up to MAX_CONTENT_SLIDES from any unused combined photos
  for (const extra of combinedUnique) {
    if (slides.length >= MAX_CONTENT_SLIDES) break;
    if (used.has(extra)) continue;
    used.add(extra);
    slides.push({
      id: `reel-slide-${slides.length + 1}-extra`,
      kind: 'specs',
      imageUrl: extra,
      badge: assetType.toUpperCase(),
      headline: projectName,
      subheadline: `${locality}, Pune`,
      metrics: [areaText, priceText],
      motion: motions[slides.length % motions.length],
      durationMs: SLIDE_DURATION_MS,
    });
  }

  // Final Slide: Branded deep charcoal & metallic gold TLC Outro Card
  slides.push({
    id: 'reel-slide-outro',
    kind: 'outro',
    badge: 'BOOK A SITE VISIT',
    headline: 'THE LEASING COMPANY',
    subheadline: 'Pune Commercial Real Estate',
    metrics: ['www.theleasingcompany.in', `${projectName} • ${locality}`],
    motion: 'zoom-in',
    durationMs: SLIDE_DURATION_MS,
  });

  return {
    title: `${projectName} — ${assetType} (${transactionLabel})`,
    projectName,
    locality,
    transactionLabel,
    assetType,
    photoCount: combinedUnique.length,
    canGenerateReel: combinedUnique.length >= 2,
    slides,
    totalDurationMs: slides.reduce((sum, s) => sum + s.durationMs, 0),
    slug: slugify(`${projectName}-${locality}-${property.propertyCode || property.id || ''}`),
  };
}

export function buildReelCaption(storyboard: ReelStoryboard, canonicalUrl: string): string {
  const localityTag = `#${storyboard.locality.replace(/[^a-zA-Z0-9]/g, '') || 'Pune'}`;
  return [
    `${storyboard.transactionLabel}: ${storyboard.assetType} at ${storyboard.projectName}, ${storyboard.locality}, Pune`,
    storyboard.slides[0]?.metrics?.filter(Boolean).join(' • ') || '',
    '',
    `Explore full details & book a site visit: ${canonicalUrl}`,
    '',
    `#PuneCommercialRealEstate ${localityTag} #OfficeSpacePune #CommercialProperty #TheLeasingCompany #PuneBusiness`,
  ]
    .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
    .join('\n')
    .trim();
}
