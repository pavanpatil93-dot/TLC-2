import {
  ArchiveStatus,
  AvailabilityStatus,
  type InventoryTab,
  type PropertyItem,
} from '../src/types/tlc.js';
import { normalizeProjectNameKey } from '../src/utils/projectNameKey.js';

export type DuplicateReason =
  | 'Exact Property Code'
  | 'Same Project, Unit & Category'
  | 'Similar Floor & Carpet Area';

export type DuplicateSeverity = 'blocking' | 'warning';

export interface DuplicateCandidate {
  id?: string;
  propertyCode?: string;
  projectId?: string;
  projectName?: string;
  location?: string;
  towerName?: string;
  unitNumber?: string;
  floor?: string;
  carpetAreaSqFt?: number;
  tab?: InventoryTab;
}

/** Sanitized, non-PII duplicate match safe to return to authenticated submitters. */
export interface SanitizedDuplicateMatch {
  matchedPropertyId: string;
  matchedPropertyCode: string;
  projectName: string;
  location: string;
  tab: InventoryTab;
  reason: DuplicateReason;
  severity: DuplicateSeverity;
}

const CLOSED_STATUSES = new Set<AvailabilityStatus>([
  AvailabilityStatus.LEASED,
  AvailabilityStatus.SOLD,
  AvailabilityStatus.NOT_AVAILABLE,
  AvailabilityStatus.WITHDRAWN,
]);

export function normalizeUnitToken(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const stripped = raw
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\b(?:unit|office|shop|showroom|flat|suite|no\.?|number)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, '')
    .trim();
  if (!stripped || stripped === 'na' || stripped === 'tbd') return '';
  return stripped;
}

export function normalizeTowerToken(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\b(?:tower|wing|block|building|bldg|phase)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, '')
    .trim();
}

export function normalizeFloorToken(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const clean = raw
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\b(?:floor|flr|level|lvl)\b/g, ' ')
    .trim();
  if (!clean || clean === '-') return '';
  if (/^(?:g|gf|ground|0)$/.test(clean)) return 'ground';
  if (/^(?:lg|lgf|lower\s*ground)$/.test(clean)) return 'lower-ground';
  if (/^(?:ug|ugf|upper\s*ground)$/.test(clean)) return 'upper-ground';
  if (/^(?:m|mezz|mezzanine)$/.test(clean)) return 'mezzanine';
  const ordinal = clean.match(/^(\d{1,3})(?:st|nd|rd|th)?$/);
  if (ordinal) return ordinal[1];
  return clean.replace(/[^a-z0-9]+/g, '');
}

function isActiveForUnitDuplicateCheck(item: PropertyItem): boolean {
  if (item.archiveStatus === ArchiveStatus.ARCHIVED) return false;
  if (CLOSED_STATUSES.has(item.availabilityStatus)) return false;
  return true;
}

function sameCanonicalProject(candidate: DuplicateCandidate, item: PropertyItem): boolean {
  const candPid = candidate.projectId?.trim();
  const itemPid = item.projectId?.trim();
  if (candPid && itemPid) {
    return candPid === itemPid;
  }
  const candKey = normalizeProjectNameKey(candidate.projectName || '');
  const itemKey = normalizeProjectNameKey(item.projectName || '');
  if (!candKey || !itemKey) return false;

  const candLoc = normalizeProjectNameKey(candidate.location || '');
  const itemLoc = normalizeProjectNameKey(item.location || '');
  if (candLoc && itemLoc && candLoc !== itemLoc) return false;

  return (
    candKey === itemKey ||
    (candKey.length >= 6 &&
      itemKey.length >= 6 &&
      (candKey.includes(itemKey) || itemKey.includes(candKey)))
  );
}

/**
 * Authoritative server-side commercial duplicate detector.
 * Returns sanitized match descriptors with zero owner/broker/unit PII.
 */
export function detectDuplicatePropertyListing(
  candidate: DuplicateCandidate,
  existing: readonly PropertyItem[]
): SanitizedDuplicateMatch[] {
  const codeLower = (candidate.propertyCode || '').trim().toLowerCase();
  const unitToken = normalizeUnitToken(candidate.unitNumber);
  const towerToken = normalizeTowerToken(candidate.towerName);
  const floorToken = normalizeFloorToken(candidate.floor);
  const carpetArea = Number(candidate.carpetAreaSqFt || 0);
  const matches: SanitizedDuplicateMatch[] = [];

  for (const item of existing) {
    if (candidate.id && item.id === candidate.id) continue;

    // 1. Exact property code is always blocking (even across archived rows because property_code is unique)
    if (codeLower && item.propertyCode.trim().toLowerCase() === codeLower) {
      matches.push({
        matchedPropertyId: item.id,
        matchedPropertyCode: item.propertyCode,
        projectName: item.projectName,
        location: item.location,
        tab: item.tab,
        reason: 'Exact Property Code',
        severity: 'blocking',
      });
      continue;
    }

    if (!isActiveForUnitDuplicateCheck(item)) continue;
    if (!candidate.tab || item.tab !== candidate.tab) continue;
    if (!sameCanonicalProject(candidate, item)) continue;

    // If both rows specify a tower/wing and they differ, they are distinct units in different towers.
    const itemTower = normalizeTowerToken(item.towerName);
    if (towerToken && itemTower && towerToken !== itemTower) continue;

    // 2. Exact active project + tower + normalized unit + transaction category
    const itemUnit = normalizeUnitToken(item.unitNumber);
    if (unitToken && itemUnit && unitToken === itemUnit) {
      matches.push({
        matchedPropertyId: item.id,
        matchedPropertyCode: item.propertyCode,
        projectName: item.projectName,
        location: item.location,
        tab: item.tab,
        reason: 'Same Project, Unit & Category',
        severity: 'blocking',
      });
      continue;
    }

    // 3. Advisory warning: similar floor and carpet area within 5%
    const itemFloor = normalizeFloorToken(item.floor);
    if (
      carpetArea > 0 &&
      item.carpetAreaSqFt > 0 &&
      Math.abs(item.carpetAreaSqFt - carpetArea) / carpetArea <= 0.05 &&
      (!floorToken || !itemFloor || floorToken === itemFloor)
    ) {
      matches.push({
        matchedPropertyId: item.id,
        matchedPropertyCode: item.propertyCode,
        projectName: item.projectName,
        location: item.location,
        tab: item.tab,
        reason: 'Similar Floor & Carpet Area',
        severity: 'warning',
      });
    }
  }

  // Blocking matches first
  matches.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'blocking' ? -1 : 1));
  return matches.slice(0, 5);
}
