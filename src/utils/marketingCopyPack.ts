export interface MarketingCopyPack {
  linkedin: string;
  instagram: string;
  whatsappBroadcast: string;
  youtubeDescription: string;
}

export interface MarketingPropertyInput {
  id?: string | null;
  propertyCode?: string | null;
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
  description?: string | null;
  canonicalUrl?: string | null;
  // Vault fields intentionally accepted only to guarantee they are never emitted
  ownerName?: unknown;
  ownerPhone?: unknown;
  unitNumber?: unknown;
  brokerPhone?: unknown;
  pocPhone?: unknown;
  pocName?: unknown;
  tenantBrandPrivate?: unknown;
  privateNotes?: unknown;
}

export interface MarketingProjectInput {
  id?: string | null;
  officialName?: string | null;
  locality?: string | null;
  developerName?: string | null;
  category?: string | null;
  subcategory?: string | null;
  constructionStatus?: string | null;
  reraNumber?: string | null;
  description?: string | null;
  canonicalUrl?: string | null;
  // Vault fields intentionally accepted only to guarantee they are never emitted
  ownerName?: unknown;
  ownerPhone?: unknown;
  pocPhone?: unknown;
  pocName?: unknown;
}

const TEN_DIGIT_PHONE_REGEX = /(?:\+?91[\s-]?)?\b[6-9]\d{4}[\s-]?\d{5}\b/g;

/**
 * Strips raw 10-digit Indian mobile numbers and excessive whitespace from text
 * so no private phone numbers ever leak into social posts or descriptions.
 */
export function scrubVaultPii(raw?: string | null): string {
  if (!raw) return '';
  return String(raw)
    .replace(TEN_DIGIT_PHONE_REGEX, '')
    .replace(/\b97660\s*80099\b/g, '')
    .replace(/\b97668\s*80099\b/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function toHashtagToken(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9]/g, '');
}

function formatInrCompact(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return 'On Request';
  if (value >= 10000000) return `₹${(value / 10000000).toFixed(2)} Cr`;
  if (value >= 100000) return `₹${(value / 100000).toFixed(2)} L`;
  return `₹${Math.round(value).toLocaleString('en-IN')}`;
}

function buildLocalizedHashtags(locality: string, assetType: string, count: 5 | 10): string[] {
  const locTag = toHashtagToken(locality) || 'Pune';
  const assetTag = toHashtagToken(assetType) || 'Office';
  const base5 = [
    '#PuneCommercialRealEstate',
    `#${locTag}${assetTag}`,
    `#${locTag}Pune`,
    '#TheLeasingCompany',
    '#PuneBusinessSpaces',
  ];
  if (count === 5) return base5;
  return [
    ...base5,
    '#CommercialLeasingPune',
    '#PuneRealEstate',
    '#OfficeSpacePune',
    '#PuneRetail',
    '#MaharashtraRealEstate',
  ];
}

function formatTransactionLabel(tab?: string | null): { label: string; isLease: boolean } {
  const lower = String(tab || '').toLowerCase();
  if (lower.includes('pre-leased') || lower.includes('pre_leased')) {
    return { label: 'Pre-Leased Investment', isLease: false };
  }
  if (lower.includes('outright') || lower.includes('sale') || lower.includes('buy')) {
    return { label: 'For Sale', isLease: false };
  }
  return { label: 'For Lease', isLease: true };
}

export function buildPropertyMarketingPack(
  property: MarketingPropertyInput,
  project?: MarketingProjectInput | null
): MarketingCopyPack {
  const asset = scrubVaultPii(property.propertyType) || 'Commercial Office';
  const projectName =
    scrubVaultPii(property.projectName) ||
    scrubVaultPii(project?.officialName) ||
    'Prime Commercial Landmark';
  const locality = scrubVaultPii(property.location) || scrubVaultPii(project?.locality) || 'Pune';
  const { label: txLabel, isLease } = formatTransactionLabel(property.tab);

  const carpet = Number(property.carpetAreaSqFt || 0);
  const builtUp = Number(property.builtUpAreaSqFt || 0);
  const areaVal = carpet > 0 ? carpet : builtUp;
  const areaBasis = carpet > 0 ? 'Carpet' : 'Built-up';
  const areaText = areaVal > 0 ? `${Math.round(areaVal).toLocaleString('en-IN')} sq.ft (${areaBasis})` : 'On Request';

  const rawAmt = Number(
    isLease
      ? (property.monthlyRent ?? property.priceOrRent ?? 0)
      : (property.salePrice ?? property.priceOrRent ?? 0)
  );
  let priceText = 'On Request';
  let psfText = '';
  if (Number.isFinite(rawAmt) && rawAmt > 0) {
    priceText = `${formatInrCompact(rawAmt)}${isLease ? '/mo' : ''}`;
    if (areaVal > 0) {
      psfText = `₹${Math.round(rawAmt / areaVal).toLocaleString('en-IN')}/sq.ft${isLease ? '/mo' : ''}`;
    }
  }

  const furnishing = scrubVaultPii(property.furnishing) || 'Flexible Fit-Out';
  const safeUrl =
    property.canonicalUrl && /^https?:\/\//i.test(property.canonicalUrl)
      ? property.canonicalUrl
      : `https://www.theleasingcompany.in/property/${encodeURIComponent(String(property.id || '').trim() || 'pune')}`;

  const cleanDesc = scrubVaultPii(property.description).slice(0, 180);
  const tags5 = buildLocalizedHashtags(locality, asset, 5).join(' ');
  const tags10 = buildLocalizedHashtags(locality, asset, 10).join(' ');

  const linkedin = [
    `${asset} ${txLabel} in ${locality}, Pune — ${projectName}`,
    '',
    `A verified commercial opportunity positioned in one of Pune's most active business corridors. Ideal for corporate teams, GCCs, and institutional investors seeking efficient floor plates and strong connectivity.`,
    '',
    `Key Highlights:`,
    `• Location: ${projectName}, ${locality}, Pune`,
    `• Area: ${areaText}`,
    `• Commercials: ${priceText}${psfText ? ` (${psfText})` : ''}`,
    `• Condition: ${furnishing}`,
    ...(cleanDesc ? [`• Overview: ${cleanDesc}`] : []),
    '',
    `Explore full specifications and schedule a private walkthrough:`,
    safeUrl,
    '',
    tags5,
  ].join('\n');

  const instagram = [
    `Ready for your next address in ${locality}, Pune?`,
    '',
    `• ${projectName} — ${asset} (${txLabel})`,
    `• Area: ${areaText}`,
    `• Asking: ${priceText}${psfText ? ` (${psfText})` : ''}`,
    `• Condition: ${furnishing}`,
    '',
    `Verified listing by The Leasing Company — India's First & Only Commercial Property Portal.`,
    '',
    `DM 'DETAILS' or tap link in bio for floor plans & site visit slots.`,
    safeUrl,
    '',
    tags10,
  ].join('\n');

  const whatsappBroadcast = [
    `*${asset} — ${txLabel}*`,
    `${projectName}, ${locality}, Pune`,
    `Area: ${areaText}`,
    `Asking: ${priceText}${psfText ? ` (~${psfText})` : ''}`,
    `Condition: ${furnishing}`,
    `Details: ${safeUrl}`,
  ].join('\n');

  const youtubeDescription = [
    `SEO Title: ${asset} ${txLabel} in ${locality}, Pune | ${projectName} | ${areaText}`,
    '',
    `Walkthrough of this verified ${asset.toLowerCase()} available ${txLabel.toLowerCase()} at ${projectName}, ${locality}, Pune.`,
    '',
    `Property Specifications:`,
    `- Transaction: ${txLabel}`,
    `- Building: ${projectName}`,
    `- Micro-Market: ${locality}, Pune`,
    `- Area: ${areaText}`,
    `- Asking: ${priceText}${psfText ? ` (${psfText})` : ''}`,
    `- Condition: ${furnishing}`,
    ...(cleanDesc ? ['', cleanDesc] : []),
    '',
    `View full listing & schedule a site visit on The Leasing Company:`,
    safeUrl,
    '',
    tags5,
  ].join('\n');

  return {
    linkedin: scrubVaultPii(linkedin),
    instagram: scrubVaultPii(instagram),
    whatsappBroadcast: scrubVaultPii(whatsappBroadcast),
    youtubeDescription: scrubVaultPii(youtubeDescription),
  };
}

export function buildProjectMarketingPack(project: MarketingProjectInput): MarketingCopyPack {
  const name = scrubVaultPii(project.officialName) || 'Commercial Project';
  const locality = scrubVaultPii(project.locality) || 'Pune';
  const developer = scrubVaultPii(project.developerName);
  const category = scrubVaultPii(project.subcategory || project.category) || 'Commercial Building';
  const status = scrubVaultPii(project.constructionStatus) || 'Commercial Development';
  const rera = scrubVaultPii(project.reraNumber);
  const safeUrl =
    project.canonicalUrl && /^https?:\/\//i.test(project.canonicalUrl)
      ? project.canonicalUrl
      : `https://www.theleasingcompany.in/projects/${encodeURIComponent(String(project.id || '').trim() || 'pune')}`;

  const cleanDesc = scrubVaultPii(project.description).slice(0, 180);
  const tags5 = buildLocalizedHashtags(locality, 'Commercial', 5).join(' ');
  const tags10 = buildLocalizedHashtags(locality, 'Commercial', 10).join(' ');

  const linkedin = [
    `Commercial Spotlight: ${name} — ${locality}, Pune`,
    '',
    `Explore ${name}${developer ? ` by ${developer}` : ''}, a prominent ${category.toLowerCase()} in ${locality}, Pune (${status}).`,
    '',
    `Building Profile:`,
    `• Micro-Market: ${locality}, Pune`,
    `• Asset Category: ${category}`,
    `• Status: ${status}`,
    ...(rera ? [`• MahaRERA: ${rera}`] : []),
    ...(cleanDesc ? [`• Overview: ${cleanDesc}`] : []),
    '',
    `View available commercial units, floor plates, and brochure on The Leasing Company:`,
    safeUrl,
    '',
    tags5,
  ].join('\n');

  const instagram = [
    `Inside ${name}, ${locality}, Pune!`,
    '',
    `• Category: ${category}`,
    `• Status: ${status}`,
    ...(developer ? [`• Developer: ${developer}`] : []),
    ...(rera ? [`• MahaRERA: ${rera}`] : []),
    '',
    `DM 'DETAILS' or tap link in bio for live lease & sale availability.`,
    safeUrl,
    '',
    tags10,
  ].join('\n');

  const whatsappBroadcast = [
    `*${name}* — ${locality}, Pune`,
    `Type: ${category} · Status: ${status}`,
    ...(rera ? [`MahaRERA: ${rera}`] : []),
    `Explore live units & brochure: ${safeUrl}`,
  ].join('\n');

  const youtubeDescription = [
    `SEO Title: ${name} ${locality} Pune | Commercial Offices & Retail | The Leasing Company`,
    '',
    `Discover ${name}${developer ? ` by ${developer}` : ''} located in ${locality}, Pune.`,
    '',
    `Project Highlights:`,
    `- Category: ${category}`,
    `- Status: ${status}`,
    `- Micro-Market: ${locality}, Pune`,
    ...(rera ? [`- MahaRERA: ${rera}`] : []),
    ...(cleanDesc ? ['', cleanDesc] : []),
    '',
    `View complete project profile and live units:`,
    safeUrl,
    '',
    tags5,
  ].join('\n');

  return {
    linkedin: scrubVaultPii(linkedin),
    instagram: scrubVaultPii(instagram),
    whatsappBroadcast: scrubVaultPii(whatsappBroadcast),
    youtubeDescription: scrubVaultPii(youtubeDescription),
  };
}
