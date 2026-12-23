import {
  AreaRateBasis,
  DeveloperProfile,
  DirectoryProject,
  InventoryTab,
  PropertyItem,
  PropertyMediaItem,
  VerificationStatus,
} from '../types/tlc.js';
import {
  calculateRateForBasis,
  formatIndianCurrency,
  formatNumber,
  isClosedOrArchived,
  isRentalTab,
  primaryAmountForProperty,
} from './calculations.js';
import {
  doesPropertyLinkToProject,
  isMediaApproved,
  matchProjectForProperty,
  suggestScopeForCategory,
} from './projectMedia.js';
import { isTestOrDummyProperty } from './commercialSales.js';
import { normalizeProjectNameKey } from './projectNameKey.js';
import { positiveRange, projectLeaseRateDisplay } from './projectRangeDisplay.js';
import { isPublicDiscoveryRow } from './publicPropertySearch.js';

export type ProjectClassificationLabel =
  | 'verified_with_inventory'
  | 'verified_without_inventory'
  | 'missing_media'
  | 'incorrect_generic_name'
  | 'missing_developer_or_rera'
  | 'duplicate_candidate'
  | 'incomplete'
  | 'archive_candidate';

export interface ProjectClassificationMeta {
  id: ProjectClassificationLabel;
  label: string;
  description: string;
}

export const PROJECT_CLASSIFICATION_LABELS: readonly ProjectClassificationMeta[] = [
  {
    id: 'verified_with_inventory',
    label: 'Verified with Inventory',
    description: 'Clean published commercial project with verified active units linked.',
  },
  {
    id: 'verified_without_inventory',
    label: 'Verified without Inventory',
    description: 'Verified commercial building eligible for All Commercial Buildings with 0 live units.',
  },
  {
    id: 'missing_media',
    label: 'Missing Media',
    description: 'No approved project cover, elevation, or common-area photographs available.',
  },
  {
    id: 'incorrect_generic_name',
    label: 'Incorrect / Generic Name',
    description: 'Placeholder developer attribution or promotional sentence instead of a clean building name.',
  },
  {
    id: 'missing_developer_or_rera',
    label: 'Missing Developer / RERA',
    description: 'Missing valid developer attribution or contains placeholder MahaRERA status.',
  },
  {
    id: 'duplicate_candidate',
    label: 'Duplicate Candidate',
    description: 'Matches another commercial project by normalized name/locality or MahaRERA registration.',
  },
  {
    id: 'incomplete',
    label: 'Incomplete',
    description: 'Missing core directory fields such as locality, construction status, or name.',
  },
  {
    id: 'archive_candidate',
    label: 'Archive Candidate',
    description: 'Zero linked inventory paired with withdrawn/archived state, test data, or unrepairable copy.',
  },
];

const GENERIC_DEVELOPER_PATTERNS: readonly RegExp[] = [
  /^pune\s+real\s+estate\s+developer$/i,
  /^regional\s+commercial\s+developers?$/i,
  /^local\s+(?:commercial\s+)?developers?$/i,
  /^commercial\s+developers?$/i,
  /^reputed\s+developers?$/i,
  /^unknown(?:\s+developer)?$/i,
  /^developer$/i,
  /^builder$/i,
  /^private\s+developer$/i,
  /^not\s+(?:available|provided|disclosed|specified|verified)$/i,
  /^n\/?a$/i,
  /^na$/i,
  /^none$/i,
  /^nil$/i,
  /^tbd$/i,
  /^pending$/i,
  /^verification[\s_-]*pending$/i,
  /^[-–—.]+$/,
];

const INVALID_RERA_PATTERNS: readonly RegExp[] = [
  /^verification[\s_-]*pending$/i,
  /^pending(?:\s+verification)?$/i,
  /^on[\s_-]*request$/i,
  /^not[\s_-]*(?:available|provided|applicable|registered|disclosed|applied)(?:[\s_-]*.*)?$/i,
  /^pre[\s_-]*rera$/i,
  /^exempt(?:ed)?$/i,
  /^under[\s_-]*process$/i,
  /^applied$/i,
  /^awaiting$/i,
  /^n\/?a$/i,
  /^na$/i,
  /^none$/i,
  /^nil$/i,
  /^tbd$/i,
  /^test$/i,
  /^0+$/,
  /^[-–—.]+$/,
];

const MARKETING_PHRASE_PATTERNS: readonly RegExp[] = [
  /\b(?:high|good|great|guaranteed|assured)\s+roi\b/i,
  /\b(?:best|hot|urgent|distress|grab|limited)\s+(?:deal|offer|opportunity|investment)\b/i,
  /\bcall\s+(?:now|today|for\s+details|me|us)\b/i,
  /\bwhatsapp\s+(?:now|for|me|us)\b/i,
  /\bcommercial\s+(?:office\s+)?space\s+available\b/i,
  /\boffice\s+space\s+for\s+(?:rent|lease|sale)\s+in\b/i,
  /\bprime\s+(?:office|shop|showroom|commercial)\s+for\s+(?:rent|sale|lease)\b/i,
  /\ba[\s-]*grade\s+building\s+with\b/i,
  /\bbrokerage\s+(?:applicable|free)\b/i,
  /^for\s+(?:rent|lease|sale)\b/i,
  /^available\s+(?:for\s+)?(?:rent|lease|sale)\b/i,
];

const PUNE_LOCALITY_COORDS: Readonly<Record<string, { lat: string; lng: string; zone: string }>> = {
  kharadi: { lat: '18.5538° N', lng: '73.9477° E', zone: 'East Pune' },
  baner: { lat: '18.5590° N', lng: '73.7868° E', zone: 'West Pune' },
  hinjewadi: { lat: '18.5913° N', lng: '73.7389° E', zone: 'West Pune' },
  hinjawadi: { lat: '18.5913° N', lng: '73.7389° E', zone: 'West Pune' },
  'viman nagar': { lat: '18.5679° N', lng: '73.9143° E', zone: 'East Pune' },
  wakad: { lat: '18.5987° N', lng: '73.7688° E', zone: 'West Pune' },
  balewadi: { lat: '18.5764° N', lng: '73.7798° E', zone: 'West Pune' },
  magarpatta: { lat: '18.5158° N', lng: '73.9272° E', zone: 'East Pune' },
  hadapsar: { lat: '18.5089° N', lng: '73.9259° E', zone: 'East Pune' },
  yerawada: { lat: '18.5529° N', lng: '73.8797° E', zone: 'Central / East Pune' },
  yerwada: { lat: '18.5529° N', lng: '73.8797° E', zone: 'Central / East Pune' },
  'kalyani nagar': { lat: '18.5463° N', lng: '73.9033° E', zone: 'East Pune' },
  'koregaon park': { lat: '18.5362° N', lng: '73.8940° E', zone: 'Central Pune' },
  shivajinagar: { lat: '18.5308° N', lng: '73.8475° E', zone: 'Central Pune' },
  'senapati bapat road': { lat: '18.5289° N', lng: '73.8295° E', zone: 'Central Pune' },
  'sb road': { lat: '18.5289° N', lng: '73.8295° E', zone: 'Central Pune' },
  aundh: { lat: '18.5580° N', lng: '73.8075° E', zone: 'West Pune' },
  mundhwa: { lat: '18.5335° N', lng: '73.9317° E', zone: 'East Pune' },
  pimpri: { lat: '18.6298° N', lng: '73.7997° E', zone: 'PCMC' },
  chinchwad: { lat: '18.6298° N', lng: '73.7997° E', zone: 'PCMC' },
  pcmc: { lat: '18.6298° N', lng: '73.7997° E', zone: 'PCMC' },
  'bund garden': { lat: '18.5382° N', lng: '73.8825° E', zone: 'Central Pune' },
  camp: { lat: '18.5137° N', lng: '73.8791° E', zone: 'Central Pune' },
  kothrud: { lat: '18.5074° N', lng: '73.8077° E', zone: 'West Pune' },
  bavdhan: { lat: '18.5135° N', lng: '73.7764° E', zone: 'West Pune' },
  pashan: { lat: '18.5415° N', lng: '73.7925° E', zone: 'West Pune' },
  warje: { lat: '18.4865° N', lng: '73.7968° E', zone: 'South-West Pune' },
  wagholi: { lat: '18.5808° N', lng: '73.9787° E', zone: 'East Pune' },
  kharadi_annexe: { lat: '18.5538° N', lng: '73.9477° E', zone: 'East Pune' },
  viman_nagar: { lat: '18.5679° N', lng: '73.9143° E', zone: 'East Pune' },
  pune: { lat: '18.5204° N', lng: '73.8567° E', zone: 'Pune Commercial' },
};

export function hasInvalidDeveloperName(name?: string | null): boolean {
  const clean = (name || '').trim().replace(/\s+/g, ' ');
  if (!clean || clean.length < 2) return true;
  if (GENERIC_DEVELOPER_PATTERNS.some((re) => re.test(clean))) return true;
  return false;
}

export function sanitizePublicDeveloperName(name?: string | null): string | null {
  const clean = (name || '').trim().replace(/\s+/g, ' ');
  if (hasInvalidDeveloperName(clean)) return null;
  return clean;
}

export function hasInvalidReraNumber(rera?: string | null): boolean {
  const clean = (rera || '').trim().replace(/\s+/g, ' ');
  if (!clean || clean.length < 4) return true;
  if (INVALID_RERA_PATTERNS.some((re) => re.test(clean))) return true;
  if (/verification[\s_-]*pending|not[\s_-]*applicable|pre[\s_-]*rera/i.test(clean)) return true;
  if (clean.includes('_') || !/\d/.test(clean)) return true;
  return false;
}

export function sanitizePublicReraNumber(rera?: string | null): string | null {
  const clean = (rera || '').trim().replace(/\s+/g, ' ');
  if (hasInvalidReraNumber(clean)) return null;
  return clean;
}

export function isInvalidOrMarketingProjectName(name?: string | null): boolean {
  const clean = (name || '').trim().replace(/\s+/g, ' ');
  if (!clean || clean.length < 2) return true;
  if (/^(?:n\/?a|na|none|nil|tbd|unknown|untitled|test|sample|[-–—.]+)$/i.test(clean)) return true;
  if (/^(?:test|sample)[-_\s]/i.test(clean)) return true;
  if (clean.length > 95) return true;
  if (/[!?]/.test(clean)) return true;
  if ((clean.match(/\./g) || []).length >= 2) return true;
  if (MARKETING_PHRASE_PATTERNS.some((re) => re.test(clean))) return true;
  const words = clean.split(' ').filter(Boolean);
  if (words.length >= 11 && /\b(?:with|for|and|near|good|best|roi|sqft|sq\.ft)\b/i.test(clean)) {
    return true;
  }
  return false;
}

export function validateProjectAreaRange(value?: string | null): string | null {
  const text = (value || '').trim().replace(/\s+/g, ' ');
  if (!text) return null;
  if (/^(?:0(?:\.0+)?|n\/?a|na|none|on\s+request|tbd|pending|[-–—.]+)$/i.test(text)) {
    return null;
  }
  // Reject bare tiny raw integers (such as "17" or "7" leaked from unit/floor counts)
  const bareNum = text.match(/^([\d,.]+)\s*(?:sq\.?\s*ft\.?|sqft)?$/i);
  if (bareNum) {
    const n = Number(bareNum[1].replace(/,/g, ''));
    if (!Number.isFinite(n) || n < 50) return null;
    return `${n.toLocaleString('en-IN')} sq.ft.`;
  }
  const rangeMatch = text.match(/^([\d,.]+)\s*(?:[-–—]|to)\s*([\d,.]+)\s*(sq\.?\s*ft\.?|sqft)?$/i);
  if (rangeMatch) {
    const a = Number(rangeMatch[1].replace(/,/g, ''));
    const b = Number(rangeMatch[2].replace(/,/g, ''));
    if (!Number.isFinite(a) || !Number.isFinite(b) || a < 50 || b < 50 || a > b) {
      return null;
    }
    if (a === b) return `${a.toLocaleString('en-IN')} sq.ft.`;
    return `${a.toLocaleString('en-IN')} – ${b.toLocaleString('en-IN')} sq.ft.`;
  }
  // Allow readable units containing explicit sq.ft / sq.m if not containing suspicious tiny count
  if (/(?:sq\.?\s*ft|sqft|sq\.?\s*m)/i.test(text)) {
    return text;
  }
  return null;
}

export function getProjectMapPreviewInfo(project: Pick<DirectoryProject, 'officialName' | 'locality' | 'sublocality' | 'zone'>): {
  available: boolean;
  localityLabel: string;
  coordinatesLabel: string;
  mapsUrl: string;
} {
  const locality = (project.locality || '').trim();
  const key = locality.toLowerCase().replace(/[^a-z\s]/g, ' ').replace(/\s+/g, ' ').trim();
  const known = PUNE_LOCALITY_COORDS[key] || PUNE_LOCALITY_COORDS[key.replace(/\s+/g, '_')] || null;
  const localityLabel = [project.sublocality?.trim(), locality || 'Pune', 'Pune']
    .filter((v, idx, arr) => Boolean(v) && arr.indexOf(v) === idx)
    .join(', ');
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    `${project.officialName} ${locality} Pune`
  )}`;
  return {
    available: Boolean(locality),
    localityLabel: localityLabel || 'Pune Commercial Corridor',
    coordinatesLabel: known ? `${known.lat}, ${known.lng}` : 'Pune, Maharashtra',
    mapsUrl,
  };
}

export type PublicProjectMediaTier =
  | 'approved-cover'
  | 'approved-elevation'
  | 'approved-common'
  | 'approved-render'
  | 'map-preview'
  | 'compact-placeholder';

export interface ResolvedPublicProjectCardMedia {
  tier: PublicProjectMediaTier;
  media: PropertyMediaItem | null;
  commonPhotoCount: number;
  towerCount: number;
  totalApprovedPhotos: number;
  mapPreview: ReturnType<typeof getProjectMapPreviewInfo>;
}

const ELEVATION_CATEGORIES = new Set<string>([
  'Building Elevation',
  'Elevation',
  'Building Exterior',
  'Tower Exterior',
  'Exterior',
  'Building',
]);

const COMMON_CATEGORIES = new Set<string>([
  'Reception Lobby',
  'Entrance Lobby',
  'Common Entrance',
  'Common Areas',
  'Common Amenities',
  'Common Campus Areas',
  'Amenities',
  'Lifts',
  'Parking',
  'Tower Entrance',
  'Tower Lobby',
  'Common Floor Lobby',
  'Tower-Specific Amenities',
]);

function isRenderOrImpression(m: PropertyMediaItem): boolean {
  const caption = (m.caption || '').toLowerCase();
  return (
    caption.includes("artist's impression") ||
    caption.includes('artist impression') ||
    caption.includes('3d render') ||
    caption.includes('rendered')
  );
}

/**
 * Resolves public project card media following the strict Cycle 3 fallback order:
 * 1. Approved Cover photo
 * 2. Approved Elevation / Exterior photo
 * 3. Approved Common-Area photo
 * 4. Approved Render / Artist's impression
 * 5. Verified Map / Locality preview
 * 6. Compact TLC placeholder
 *
 * Strictly forbids UNIT-scoped photos and unapproved/pending/rejected photos in public view.
 */
export function resolvePublicProjectCardMedia(
  project: DirectoryProject,
  centralMediaLibrary: readonly PropertyMediaItem[],
  includePendingForStaff = false
): ResolvedPublicProjectCardMedia {
  const projectKey = normalizeProjectNameKey(project.officialName || '');
  const altKey = normalizeProjectNameKey(project.alternateName || '');
  const mapPreview = getProjectMapPreviewInfo(project);

  const matching: PropertyMediaItem[] = [];
  const seenUrls = new Set<string>();
  const towerNames = new Set<string>();

  for (const m of centralMediaLibrary) {
    if (!(includePendingForStaff || isMediaApproved(m))) continue;
    if (!m.url?.trim()) continue;
    if (!includePendingForStaff && (m.propertyId || m.propertyCode)) continue;

    const scope = m.scope || suggestScopeForCategory(m.category);
    if (scope === 'UNIT') continue;
    if (scope === 'TOWER' && !m.towerName?.trim()) continue;

    const itemKey = normalizeProjectNameKey(m.projectName || '');
    const matchesProject = m.projectId
      ? m.projectId === project.id
      : Boolean(itemKey && (itemKey === projectKey || (altKey && itemKey === altKey)));
    if (!matchesProject) continue;
    if (!includePendingForStaff && m.projectId !== project.id) continue;

    if (seenUrls.has(m.url)) continue;
    seenUrls.add(m.url);
    matching.push(m);
    if (scope === 'TOWER' && m.towerName?.trim()) {
      towerNames.add(m.towerName.trim());
    }
  }

  matching.sort((a, b) => {
    const coverDiff = (b.isProjectCover ? 1 : 0) - (a.isProjectCover ? 1 : 0);
    if (coverDiff !== 0) return coverDiff;
    return (a.displayOrder ?? 999) - (b.displayOrder ?? 999);
  });

  const commonCount = matching.filter((m) => (m.scope || suggestScopeForCategory(m.category)) === 'PROJECT').length;

  const approvedCover = matching.find((m) => m.isProjectCover === true || m.isCover === true);
  if (approvedCover) {
    return {
      tier: 'approved-cover',
      media: approvedCover,
      commonPhotoCount: commonCount,
      towerCount: towerNames.size,
      totalApprovedPhotos: matching.length,
      mapPreview,
    };
  }

  const approvedElevation = matching.find(
    (m) => ELEVATION_CATEGORIES.has(m.category) && !isRenderOrImpression(m)
  );
  if (approvedElevation) {
    return {
      tier: 'approved-elevation',
      media: approvedElevation,
      commonPhotoCount: commonCount,
      towerCount: towerNames.size,
      totalApprovedPhotos: matching.length,
      mapPreview,
    };
  }

  const approvedCommon = matching.find(
    (m) => COMMON_CATEGORIES.has(m.category) && !isRenderOrImpression(m)
  );
  if (approvedCommon) {
    return {
      tier: 'approved-common',
      media: approvedCommon,
      commonPhotoCount: commonCount,
      towerCount: towerNames.size,
      totalApprovedPhotos: matching.length,
      mapPreview,
    };
  }

  const approvedRender = matching.find((m) => isRenderOrImpression(m)) || matching[0] || null;
  if (approvedRender) {
    return {
      tier: 'approved-render',
      media: approvedRender,
      commonPhotoCount: commonCount,
      towerCount: towerNames.size,
      totalApprovedPhotos: matching.length,
      mapPreview,
    };
  }

  if (mapPreview.available) {
    return {
      tier: 'map-preview',
      media: null,
      commonPhotoCount: 0,
      towerCount: 0,
      totalApprovedPhotos: 0,
      mapPreview,
    };
  }

  return {
    tier: 'compact-placeholder',
    media: null,
    commonPhotoCount: 0,
    towerCount: 0,
    totalApprovedPhotos: 0,
    mapPreview,
  };
}

export const QUICK_PUNE_LOCALITIES = [
  'Kharadi',
  'Viman Nagar',
  'Baner',
  'Hinjawadi',
  'Kalyani Nagar',
] as const;

export function normalizeLocalityFilterKey(value?: string | null): string {
  const clean = (value || '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!clean) return '';
  if (clean === 'hinjewadi') return 'hinjawadi';
  if (clean === 'yerwada') return 'yerawada';
  return clean;
}

export function matchesLocalityFilter(
  projectLocality?: string | null,
  selectedLocality?: string | null
): boolean {
  const target = normalizeLocalityFilterKey(selectedLocality);
  if (!target) return true;
  const actual = normalizeLocalityFilterKey(projectLocality);
  if (!actual) return false;
  if (actual === target) return true;
  return (
    actual.startsWith(`${target} `) ||
    actual.includes(` ${target}`) ||
    (target === 'hinjawadi' && actual.includes('hinjewadi'))
  );
}

export interface ProjectPublicTelemetry {
  totalUnits: number;
  leaseCount: number;
  saleCount: number;
  preLeasedCount: number;
  verifiedCount: number;
  transactionTypes: Array<'Lease' | 'Sale' | 'Pre-leased'>;
  commercialSubtypes: string[];
  carpetRangeText: string;
  builtUpRangeText: string | null;
  displayAreaRangeText: string | null;
  leaseRentRangeText: string | null;
  leaseCarpetRateRangeText: string | null;
  salePriceRangeText: string | null;
  yieldRangeText: string | null;
}

export function computeProjectPublicTelemetry(
  project: Pick<DirectoryProject, 'areaRange' | 'subcategory' | 'category'>,
  units: readonly PropertyItem[]
): ProjectPublicTelemetry {
  const leaseUnits = units.filter((u) => isRentalTab(u.tab));
  const preLeasedUnits = units.filter((u) => u.tab === InventoryTab.PRE_LEASED);
  const saleUnits = units.filter((u) => !isRentalTab(u.tab) && u.tab !== InventoryTab.PRE_LEASED);

  const leasePriced = leaseUnits.filter((u) => primaryAmountForProperty(u) > 0);
  const salePriced = saleUnits.filter((u) => primaryAmountForProperty(u) > 0);

  const carpets = units.map((u) => u.carpetAreaSqFt).filter((c) => Number.isFinite(c) && c > 0);
  const builtUps = units
    .map((u) => u.builtUpAreaSqFt)
    .filter((b): b is number => b != null && Number.isFinite(b) && b > 0);

  const leaseRents = leasePriced.map((u) => primaryAmountForProperty(u));
  const leaseRatesBuiltUp = leasePriced
    .map((u) => calculateRateForBasis(u, AreaRateBasis.BUILT_UP))
    .filter((r): r is number => r != null && Number.isFinite(r) && r > 0);

  const salePrices = salePriced.map((u) => primaryAmountForProperty(u));
  const preLeasedYields = preLeasedUnits
    .map((u) => Number(u.roiPercent))
    .filter((roi) => Number.isFinite(roi) && roi > 0 && roi <= 35);

  const formatYield = (roi: number): string => `${Number(roi.toFixed(2))}%`;
  let yieldRangeText: string | null = null;
  if (preLeasedYields.length > 0) {
    const minYield = Math.min(...preLeasedYields);
    const maxYield = Math.max(...preLeasedYields);
    yieldRangeText =
      minYield === maxYield
        ? `${formatYield(minYield)} p.a.`
        : `${formatYield(minYield)}–${formatYield(maxYield)} p.a.`;
  }

  const transactionTypes: Array<'Lease' | 'Sale' | 'Pre-leased'> = [];
  if (leaseUnits.length > 0) transactionTypes.push('Lease');
  if (saleUnits.length > 0) transactionTypes.push('Sale');
  if (preLeasedUnits.length > 0) transactionTypes.push('Pre-leased');

  const subtypeSet = new Set<string>();
  if (project.subcategory?.trim()) subtypeSet.add(project.subcategory.trim());
  for (const u of units) {
    if (u.propertyType?.trim()) subtypeSet.add(u.propertyType.trim());
  }

  const unitCarpetStr = positiveRange(carpets, formatNumber);
  const unitBuiltUpStr = positiveRange(builtUps, formatNumber);
  const validatedProjectArea = validateProjectAreaRange(project.areaRange);

  const displayAreaRangeText = unitCarpetStr
    ? `${unitCarpetStr} sq.ft. Carpet`
    : unitBuiltUpStr
      ? `${unitBuiltUpStr} sq.ft. Built-up`
      : validatedProjectArea;

  return {
    totalUnits: units.length,
    leaseCount: leaseUnits.length,
    saleCount: saleUnits.length,
    preLeasedCount: preLeasedUnits.length,
    verifiedCount: units.filter((u) => u.verificationStatus === VerificationStatus.VERIFIED).length,
    transactionTypes,
    commercialSubtypes: Array.from(subtypeSet),
    carpetRangeText: unitCarpetStr ? `${unitCarpetStr} sq.ft. Carpet` : validatedProjectArea || 'Area on Request',
    builtUpRangeText: unitBuiltUpStr ? `${unitBuiltUpStr} sq.ft. Built-up` : null,
    displayAreaRangeText,
    leaseRentRangeText: positiveRange(leaseRents, (n) => formatIndianCurrency(n, true)),
    leaseCarpetRateRangeText: projectLeaseRateDisplay(leaseRatesBuiltUp),
    salePriceRangeText: positiveRange(salePrices, (n) => formatIndianCurrency(n, false)),
    yieldRangeText,
  };
}

export function matchPublicProjectProperties(
  project: DirectoryProject,
  properties: readonly PropertyItem[],
  allCommercialProjects: readonly DirectoryProject[],
  staffViewer = false
): PropertyItem[] {
  return properties.filter((unit) => {
    if (unit.portfolio !== 'Commercial') return false;
    if (isTestOrDummyProperty(unit)) return false;
    if (staffViewer) {
      if (isClosedOrArchived(unit) || unit.sourceMissingFromMasterSheet) return false;
    } else if (!isPublicDiscoveryRow(unit)) {
      return false;
    }
    if (unit.projectId) {
      return doesPropertyLinkToProject(unit, project, allCommercialProjects);
    }
    const matched = matchProjectForProperty(unit, allCommercialProjects as DirectoryProject[]);
    if (matched) return matched.id === project.id;
    const needle = normalizeProjectNameKey(project.officialName || '');
    const alt = normalizeProjectNameKey(project.alternateName || '');
    const unitKey = normalizeProjectNameKey(unit.projectName || '');
    if (!unitKey) return false;
    return Boolean((needle && unitKey === needle) || (alt && unitKey === alt));
  });
}

export function resolvePublicPublicationState(project: DirectoryProject): string {
  const explicit = typeof project.publicationState === 'string' ? project.publicationState.trim() : '';
  if (explicit) return explicit;
  if (project.id.startsWith('TLC-PRJ-DRAFT-')) return 'Draft';
  return 'Published';
}

function canonicalDuplicateAuthorityScore(
  project: DirectoryProject,
  linkedCount: number,
  approvedMediaCount: number
): number {
  let score = 0;
  if (!project.id.startsWith('TLC-PRJ-DRAFT-')) score += 1000;
  if (project.verificationStatus === 'Developer Verified') score += 400;
  else if (project.verificationStatus === 'Portal Listed') score += 200;
  if (!hasInvalidDeveloperName(project.developerName)) score += 120;
  if (!hasInvalidReraNumber(project.reraNumber)) score += 80;
  score += linkedCount * 35;
  score += approvedMediaCount * 20;
  return score;
}

export interface ProjectDirectoryClassificationRecord {
  projectId: string;
  canonicalSlug: string;
  officialName: string;
  locality: string;
  developerName: string | null;
  reraNumber: string | null;
  publicationState: string;
  verificationStatus: DirectoryProject['verificationStatus'];
  primaryLabel: ProjectClassificationLabel;
  labels: ProjectClassificationLabel[];
  reasons: string[];
  linkedPropertyCount: number;
  approvedMediaCount: number;
  duplicateProjectIds: string[];
  isHighConfidenceDuplicateSecondary: boolean;
  publicEligible: boolean;
  availableProjectsEligible: boolean;
  allCommercialBuildingsEligible: boolean;
  suppressionReasons: string[];
}

export interface DirectoryClassificationSummary {
  totalCommercial: number;
  counts: Record<ProjectClassificationLabel, number>;
  publicEligibleCount: number;
  availableProjectsCount: number;
  allCommercialBuildingsCount: number;
  suppressedCount: number;
  records: ProjectDirectoryClassificationRecord[];
}

function computeSimpleDuplicates(
  projects: readonly DirectoryProject[]
): Map<string, string[]> {
  const dupes = new Map<string, string[]>();
  const validCommercial = projects.filter((p) => p.division === 'Commercial');

  for (let i = 0; i < validCommercial.length; i++) {
    const a = validCommercial[i];
    const aName = normalizeProjectNameKey(a.officialName || '');
    const aAlt = normalizeProjectNameKey(a.alternateName || '');
    const aLoc = normalizeProjectNameKey(a.locality || '');
    const aRera = String(a.reraNumber || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');

    for (let j = i + 1; j < validCommercial.length; j++) {
      const b = validCommercial[j];
      const bName = normalizeProjectNameKey(b.officialName || '');
      const bAlt = normalizeProjectNameKey(b.alternateName || '');
      const bLoc = normalizeProjectNameKey(b.locality || '');
      const bRera = String(b.reraNumber || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');

      const reraMatch = Boolean(aRera && /^P\d{5,}$/.test(aRera) && aRera === bRera);
      const sameLoc = Boolean(aLoc && bLoc && aLoc === bLoc);
      const nameLocMatch = Boolean(
        sameLoc &&
          ((aName && bName && aName === bName) ||
            (aAlt && (aAlt === bName || aAlt === bAlt)) ||
            (bAlt && bAlt === aName))
      );

      if (reraMatch || nameLocMatch) {
        dupes.set(a.id, [...(dupes.get(a.id) ?? []), b.id]);
        dupes.set(b.id, [...(dupes.get(b.id) ?? []), a.id]);
      }
    }
  }
  return dupes;
}

/**
 * Pure non-destructive classifier for the commercial project directory.
 * Never mutates, deletes, or rewrites input project records.
 */
export function classifyDirectoryProjects(
  projects: readonly DirectoryProject[],
  context: {
    properties?: readonly PropertyItem[];
    centralMediaLibrary?: readonly PropertyMediaItem[];
  } = {}
): DirectoryClassificationSummary {
  const properties = context.properties ?? [];
  const media = context.centralMediaLibrary ?? [];
  const commercial = projects.filter((p) => p.division === 'Commercial');
  const duplicateGraph = computeSimpleDuplicates(commercial);

  const unitCounts = new Map<string, number>();
  const approvedMediaCounts = new Map<string, number>();

  for (const proj of commercial) {
    const linked = matchPublicProjectProperties(proj, properties, commercial, false);
    unitCounts.set(proj.id, linked.length);
    const resolvedMedia = resolvePublicProjectCardMedia(proj, media, false);
    approvedMediaCounts.set(proj.id, resolvedMedia.totalApprovedPhotos);
  }

  // Pick single canonical winner per duplicate component among publicly published candidates
  const suppressedDuplicateIds = new Set<string>();
  for (const proj of commercial) {
    const dupeIds = duplicateGraph.get(proj.id);
    if (!dupeIds || dupeIds.length === 0) continue;
    const state = resolvePublicPublicationState(proj).toLowerCase();
    if (state !== 'published' && state !== 'active') continue;

    const clusterIds = [proj.id, ...dupeIds];
    const activeCluster = clusterIds
      .map((id) => commercial.find((c) => c.id === id))
      .filter((c): c is DirectoryProject => {
        if (!c) return false;
        const st = resolvePublicPublicationState(c).toLowerCase();
        return st === 'published' || st === 'active';
      });
    if (activeCluster.length <= 1) continue;

    const sorted = [...activeCluster].sort((a, b) => {
      const scoreDiff =
        canonicalDuplicateAuthorityScore(b, unitCounts.get(b.id) ?? 0, approvedMediaCounts.get(b.id) ?? 0) -
        canonicalDuplicateAuthorityScore(a, unitCounts.get(a.id) ?? 0, approvedMediaCounts.get(a.id) ?? 0);
      if (scoreDiff !== 0) return scoreDiff;
      return a.id.localeCompare(b.id);
    });
    const winnerId = sorted[0]?.id;
    for (const member of sorted.slice(1)) {
      if (member.id !== winnerId) suppressedDuplicateIds.add(member.id);
    }
  }

  const counts: Record<ProjectClassificationLabel, number> = {
    verified_with_inventory: 0,
    verified_without_inventory: 0,
    missing_media: 0,
    incorrect_generic_name: 0,
    missing_developer_or_rera: 0,
    duplicate_candidate: 0,
    incomplete: 0,
    archive_candidate: 0,
  };

  const records: ProjectDirectoryClassificationRecord[] = commercial.map((proj) => {
    const linkedCount = unitCounts.get(proj.id) ?? 0;
    const approvedCount = approvedMediaCounts.get(proj.id) ?? 0;
    const state = resolvePublicPublicationState(proj);
    const stateLower = state.toLowerCase();
    const dupIds = duplicateGraph.get(proj.id) ?? [];
    const isDupSecondary = suppressedDuplicateIds.has(proj.id);

    const invalidDev = hasInvalidDeveloperName(proj.developerName);
    const invalidName = isInvalidOrMarketingProjectName(proj.officialName);
    const invalidRera = hasInvalidReraNumber(proj.reraNumber);
    const missingRequired =
      !proj.officialName?.trim() ||
      !proj.locality?.trim() ||
      !proj.constructionStatus?.trim();

    const labels: ProjectClassificationLabel[] = [];
    const reasons: string[] = [];
    const suppressionReasons: string[] = [];

    if (invalidName || invalidDev || (proj.dataQualityFlagged && /name|developer/i.test(proj.dataQualityIssueType || ''))) {
      labels.push('incorrect_generic_name');
      if (invalidName) reasons.push('Project name is empty, test sample, or promotional sentence');
      if (invalidDev) reasons.push('Developer name is missing or generic placeholder');
    }

    if (invalidDev || invalidRera) {
      labels.push('missing_developer_or_rera');
      if (invalidRera) reasons.push('MahaRERA registration missing or placeholder status');
    }

    if (approvedCount === 0) {
      labels.push('missing_media');
      reasons.push('No approved cover, elevation, or common-area project photo');
    }

    if (dupIds.length > 0 || Boolean(proj.mergedIntoProjectId)) {
      labels.push('duplicate_candidate');
      reasons.push(`Matches ${dupIds.length || 1} candidate project record(s)`);
    }

    if (missingRequired || (proj.completenessScore !== undefined && proj.completenessScore < 40)) {
      labels.push('incomplete');
      if (!proj.officialName?.trim()) reasons.push('Missing official project name');
      if (!proj.locality?.trim()) reasons.push('Missing locality');
      if (!proj.constructionStatus?.trim()) reasons.push('Missing construction status');
    }

    const isTestRecord = /^(?:test|sample)[-_\s]/i.test(proj.officialName || '') || /^test[-_\s]/i.test(proj.id);
    if (
      stateLower === 'archived' ||
      stateLower === 'withdrawn' ||
      (linkedCount === 0 && (stateLower === 'returned for correction' || invalidName || isTestRecord))
    ) {
      labels.push('archive_candidate');
      reasons.push('Safe archive candidate (no active public inventory dependence)');
    }

    // Public visibility suppression checks
    if (stateLower !== 'published' && stateLower !== 'active') {
      suppressionReasons.push(`Publication state is ${state}`);
    }
    if (proj.verificationStatus === 'Needs Review') {
      suppressionReasons.push('Verification status is Needs Review');
    }
    if (proj.dataQualityFlagged) {
      suppressionReasons.push(proj.dataQualityIssueType ? `Flagged: ${proj.dataQualityIssueType}` : 'Flagged for data quality review');
    }
    if (proj.mergedIntoProjectId) {
      suppressionReasons.push('Merged into canonical project record');
    }
    if (invalidName) {
      suppressionReasons.push('Invalid or promotional project name');
    }
    if (missingRequired) {
      suppressionReasons.push('Missing required building directory metadata');
    }
    if (invalidDev && proj.verificationStatus !== 'Developer Verified' && linkedCount === 0) {
      suppressionReasons.push('Unverified record with generic or missing developer attribution');
    }
    if (isDupSecondary) {
      suppressionReasons.push('Secondary duplicate project entry');
    }

    const publicEligible = suppressionReasons.length === 0;
    const availableProjectsEligible = publicEligible && linkedCount > 0;
    const allCommercialBuildingsEligible = publicEligible;

    if (publicEligible) {
      if (linkedCount > 0) {
        labels.unshift('verified_with_inventory');
      } else {
        labels.unshift('verified_without_inventory');
      }
    }

    const uniqueLabels = Array.from(new Set(labels));
    for (const lbl of uniqueLabels) {
      counts[lbl]++;
    }

    const primaryLabel: ProjectClassificationLabel =
      uniqueLabels.includes('archive_candidate') && !publicEligible
        ? 'archive_candidate'
        : uniqueLabels.includes('duplicate_candidate') && isDupSecondary
          ? 'duplicate_candidate'
          : uniqueLabels.includes('incorrect_generic_name') && !publicEligible
            ? 'incorrect_generic_name'
            : uniqueLabels.includes('incomplete') && !publicEligible
              ? 'incomplete'
              : uniqueLabels[0] || 'incomplete';

    const slug = (proj.canonicalSlug || `${proj.officialName}-${proj.locality}`)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');

    return {
      projectId: proj.id,
      canonicalSlug: slug || proj.id,
      officialName: proj.officialName,
      locality: proj.locality,
      developerName: sanitizePublicDeveloperName(proj.developerName),
      reraNumber: sanitizePublicReraNumber(proj.reraNumber),
      publicationState: state,
      verificationStatus: proj.verificationStatus,
      primaryLabel,
      labels: uniqueLabels,
      reasons,
      linkedPropertyCount: linkedCount,
      approvedMediaCount: approvedCount,
      duplicateProjectIds: dupIds,
      isHighConfidenceDuplicateSecondary: isDupSecondary,
      publicEligible,
      availableProjectsEligible,
      allCommercialBuildingsEligible,
      suppressionReasons,
    };
  });

  return {
    totalCommercial: commercial.length,
    counts,
    publicEligibleCount: records.filter((r) => r.publicEligible).length,
    availableProjectsCount: records.filter((r) => r.availableProjectsEligible).length,
    allCommercialBuildingsCount: records.filter((r) => r.allCommercialBuildingsEligible).length,
    suppressedCount: records.filter((r) => !r.publicEligible).length,
    records,
  };
}

export interface PublicDirectoryEntry {
  project: DirectoryProject;
  classification: ProjectDirectoryClassificationRecord;
  linkedUnits: PropertyItem[];
  telemetry: ProjectPublicTelemetry;
  cardMedia: ResolvedPublicProjectCardMedia;
  safeDeveloperName: string | null;
  safeReraNumber: string | null;
  isVerifiedBadgeVisible: boolean;
}

export function buildPublicDirectoryEntries(
  projects: readonly DirectoryProject[],
  properties: readonly PropertyItem[],
  centralMediaLibrary: readonly PropertyMediaItem[],
  includeStaffDraftsAndPending = false
): {
  entries: PublicDirectoryEntry[];
  availableProjects: PublicDirectoryEntry[];
  allCommercialBuildings: PublicDirectoryEntry[];
  classificationSummary: DirectoryClassificationSummary;
} {
  const commercial = projects.filter((p) => p.division === 'Commercial');
  const classificationSummary = classifyDirectoryProjects(commercial, {
    properties,
    centralMediaLibrary,
  });
  const classById = new Map(classificationSummary.records.map((r) => [r.projectId, r]));

  const entries: PublicDirectoryEntry[] = [];
  for (const project of commercial) {
    const classification = classById.get(project.id);
    if (!classification) continue;
    if (!classification.publicEligible) continue;

    const linkedUnits = matchPublicProjectProperties(
      project,
      properties,
      commercial,
      includeStaffDraftsAndPending
    );
    const telemetry = computeProjectPublicTelemetry(project, linkedUnits);
    const cardMedia = resolvePublicProjectCardMedia(project, centralMediaLibrary, includeStaffDraftsAndPending);
    const safeDeveloperName = sanitizePublicDeveloperName(project.developerName);
    const safeReraNumber = sanitizePublicReraNumber(project.reraNumber);
    const isVerifiedBadgeVisible =
      project.verificationStatus === 'Developer Verified' ||
      project.verificationStatus === 'Portal Listed';

    entries.push({
      project,
      classification,
      linkedUnits,
      telemetry,
      cardMedia,
      safeDeveloperName,
      safeReraNumber,
      isVerifiedBadgeVisible,
    });
  }

  entries.sort((a, b) => {
    const unitDiff = b.telemetry.totalUnits - a.telemetry.totalUnits;
    if (unitDiff !== 0) return unitDiff;
    const mediaDiff = b.cardMedia.totalApprovedPhotos - a.cardMedia.totalApprovedPhotos;
    if (mediaDiff !== 0) return mediaDiff;
    return a.project.officialName.localeCompare(b.project.officialName);
  });

  const availableProjects = entries.filter((e) => e.telemetry.totalUnits > 0);
  return {
    entries,
    availableProjects,
    allCommercialBuildings: entries,
    classificationSummary,
  };
}

export function isVerifiedPublicDeveloper(
  dev: DeveloperProfile,
  eligibleEntries: readonly PublicDirectoryEntry[]
): boolean {
  if (hasInvalidDeveloperName(dev.name)) return false;
  if (dev.verificationStatus === 'Needs Review') return false;
  const linked = eligibleEntries.some(
    (e) =>
      (e.project.developerId && e.project.developerId === dev.id) ||
      (e.safeDeveloperName && e.safeDeveloperName.toLowerCase() === dev.name.trim().toLowerCase())
  );
  return dev.verificationStatus === 'Verified' || linked;
}

export function matchesProjectDirectorySearch(
  entry: Pick<PublicDirectoryEntry, 'project' | 'safeDeveloperName' | 'safeReraNumber'>,
  query: string
): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const { project, safeDeveloperName, safeReraNumber } = entry;
  const hay = [
    project.officialName,
    project.alternateName,
    safeDeveloperName,
    project.locality,
    normalizeLocalityFilterKey(project.locality),
    project.sublocality,
    project.zone,
    project.subcategory,
    safeReraNumber,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  if (hay.includes(q)) return true;

  const qNormalizedLoc = normalizeLocalityFilterKey(q);
  if (qNormalizedLoc && hay.includes(qNormalizedLoc)) return true;

  const compactQ = q.replace(/[^a-z0-9]/g, '');
  if (compactQ && safeReraNumber) {
    const compactRera = safeReraNumber.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (compactRera.includes(compactQ)) return true;
  }
  return false;
}

export interface VerifiedDeveloperDirectorySummary {
  developer: DeveloperProfile;
  projectCount: number;
  availableCount: number;
  unitCount: number;
}

export function computeVerifiedDeveloperDirectorySummaries(
  developers: readonly DeveloperProfile[],
  eligibleEntries: readonly PublicDirectoryEntry[]
): VerifiedDeveloperDirectorySummary[] {
  const normalizeDev = (value?: string | null) =>
    (value || '').trim().toLowerCase().replace(/\s+/g, ' ');

  return developers
    .filter((dev) => isVerifiedPublicDeveloper(dev, eligibleEntries))
    .map((dev) => {
      const key = normalizeDev(dev.name);
      const matchingProjects = eligibleEntries.filter(
        (e) =>
          (e.project.developerId && e.project.developerId === dev.id) ||
          (e.safeDeveloperName && normalizeDev(e.safeDeveloperName) === key)
      );
      const availableCount = matchingProjects.filter((e) => e.telemetry.totalUnits > 0).length;
      const unitCount = matchingProjects.reduce((sum, e) => sum + e.telemetry.totalUnits, 0);
      return {
        developer: dev,
        projectCount: matchingProjects.length,
        availableCount,
        unitCount,
      };
    })
    .sort(
      (a, b) =>
        b.unitCount - a.unitCount ||
        b.availableCount - a.availableCount ||
        b.projectCount - a.projectCount ||
        a.developer.name.localeCompare(b.developer.name)
    );
}

export interface PublicProjectRoutingInfo {
  isSoldOut: boolean;
  isTlcFallback: boolean;
  deskName: string;
  routingBadge: string;
  routingHeadline: string;
  routingDescription: string;
}

export function resolvePublicProjectRouting(
  project: Pick<DirectoryProject, 'officialName' | 'developerStockStatus'> & {
    publicRouting?: { mode?: string; deskName?: string; coordinatorLabel?: string };
  }
): PublicProjectRoutingInfo {
  const isSoldOut = project.developerStockStatus === 'Sold Out';
  const mode = project.publicRouting?.mode;
  const hasAssignedSourcing = !isSoldOut && mode === 'tlc-sourcing-assigned';
  const isTlcFallback = isSoldOut || !hasAssignedSourcing;
  const deskName =
    project.publicRouting?.deskName?.trim() || 'The Leasing Company — Commercial Desk';

  if (isSoldOut) {
    return {
      isSoldOut: true,
      isTlcFallback: true,
      deskName,
      routingBadge: 'Sold Out by Developer · TLC Desk',
      routingHeadline: deskName,
      routingDescription: `Developer primary stock in ${project.officialName} is sold out. Enquiries route directly to TLC Commercial Desk for verified resale, lease, and pre-leased options.`,
    };
  }

  if (hasAssignedSourcing) {
    return {
      isSoldOut: false,
      isTlcFallback: false,
      deskName,
      routingBadge: 'Authorized TLC Sourcing Desk',
      routingHeadline: project.publicRouting?.coordinatorLabel?.trim() || deskName,
      routingDescription: `Availability, technical specs, and guided inspections for ${project.officialName} are coordinated directly through TLC's authorized sourcing desk.`,
    };
  }

  return {
    isSoldOut: false,
    isTlcFallback: true,
    deskName,
    routingBadge: 'TLC Authorized Project Desk',
    routingHeadline: deskName,
    routingDescription: `Enquiries and site visits for ${project.officialName} route directly to TLC Commercial Desk while protecting owner and client confidentiality.`,
  };
}

