import type { DirectoryProject, PropertyItem } from '../types/tlc';
import { formatIndianCurrency, formatNumber, isRentalTab, primaryAmountForProperty } from './calculations';

export interface ProjectMediaLike {
  projectId?: string;
  scope?: string;
  url?: string;
}

/**
 * Counts actual uploaded UNIT photos on a property (never counting project exterior fallbacks).
 */
export function countUnitPhotos(property: Pick<PropertyItem, 'mediaItems' | 'images' | 'coverImageUrl' | 'coverImageIsProjectFallback'>): number {
  const seen = new Set<string>();
  const mediaItems = Array.isArray(property.mediaItems) ? property.mediaItems : [];
  for (const item of mediaItems) {
    if (!item || typeof item.url !== 'string') continue;
    const url = item.url.trim();
    if (!url) continue;
    if (!item.scope || item.scope === 'UNIT') {
      seen.add(url);
    }
  }
  const images = Array.isArray(property.images) ? property.images : [];
  const fallbackUrl = property.coverImageIsProjectFallback && typeof property.coverImageUrl === 'string'
    ? property.coverImageUrl.trim()
    : '';
  for (const raw of images) {
    if (typeof raw !== 'string') continue;
    const url = raw.trim();
    if (!url) continue;
    if (fallbackUrl && url === fallbackUrl) continue;
    seen.add(url);
  }
  if (!property.coverImageIsProjectFallback && typeof property.coverImageUrl === 'string' && property.coverImageUrl.trim()) {
    seen.add(property.coverImageUrl.trim());
  }
  return seen.size;
}

/**
 * Counts uploaded PROJECT-scoped photos using coverImageUrl plus optional central media library rows.
 */
export function countProjectPhotos(
  project: Pick<DirectoryProject, 'id' | 'coverImageUrl'>,
  centralMedia: ProjectMediaLike[] = []
): number {
  const seen = new Set<string>();
  if (typeof project.coverImageUrl === 'string' && project.coverImageUrl.trim()) {
    seen.add(project.coverImageUrl.trim());
  }
  for (const item of centralMedia) {
    if (!item || item.projectId !== project.id) continue;
    if (item.scope && item.scope !== 'PROJECT') continue;
    if (typeof item.url === 'string' && item.url.trim()) {
      seen.add(item.url.trim());
    }
  }
  return seen.size;
}

/**
 * Sorts units so 0-photo listings always appear first, then by fewer photos, then newest/alphabetical.
 */
export function sortUnitsMissingPhotosFirst<
  T extends Pick<PropertyItem, 'id' | 'mediaItems' | 'images' | 'coverImageUrl' | 'coverImageIsProjectFallback' | 'projectName' | 'propertyCode'>
>(units: T[]): T[] {
  return [...units].sort((a, b) => {
    const countA = countUnitPhotos(a);
    const countB = countUnitPhotos(b);
    const missA = countA === 0 ? 0 : 1;
    const missB = countB === 0 ? 0 : 1;
    if (missA !== missB) return missA - missB;
    if (countA !== countB) return countA - countB;
    const labelA = `${a.projectName || ''} ${a.propertyCode || ''}`.toLowerCase();
    const labelB = `${b.projectName || ''} ${b.propertyCode || ''}`.toLowerCase();
    return labelA.localeCompare(labelB);
  });
}

/**
 * Sorts projects so 0-photo projects always appear first, then by fewer photos, then official name.
 */
export function sortProjectsMissingPhotosFirst<
  T extends Pick<DirectoryProject, 'id' | 'officialName' | 'coverImageUrl'>
>(projects: T[], centralMedia: ProjectMediaLike[] = []): T[] {
  return [...projects].sort((a, b) => {
    const countA = countProjectPhotos(a, centralMedia);
    const countB = countProjectPhotos(b, centralMedia);
    const missA = countA === 0 ? 0 : 1;
    const missB = countB === 0 ? 0 : 1;
    if (missA !== missB) return missA - missB;
    if (countA !== countB) return countA - countB;
    return (a.officialName || '').toLowerCase().localeCompare((b.officialName || '').toLowerCase());
  });
}

export function formatPhotoCountBadge(count: number): string {
  if (count <= 0) return '🔴 0 Photos';
  return `🟢 ${count} ${count === 1 ? 'Photo' : 'Photos'}`;
}

export function formatUnitPickerLabel(
  unit: PropertyItem,
  options: { showPrivateFields: boolean }
): string {
  const photoCount = countUnitPhotos(unit);
  const badge = formatPhotoCountBadge(photoCount);
  const unitLabel = options.showPrivateFields
    ? unit.unitNumber?.trim()
      ? `Unit ${unit.unitNumber.trim()}`
      : 'No Unit #'
    : unit.location?.trim() || 'Commercial Unit';
  const area = unit.carpetAreaSqFt > 0 ? unit.carpetAreaSqFt : unit.builtUpAreaSqFt || 0;
  const areaLabel = area > 0 ? `${formatNumber(area)} sq.ft` : 'Area TBD';
  const amount = primaryAmountForProperty(unit);
  const priceLabel = amount > 0 ? formatIndianCurrency(amount, isRentalTab(unit.tab)) : 'Price TBD';
  const owner = options.showPrivateFields && unit.ownerName?.trim() && unit.ownerName !== 'TLC Protected Owner'
    ? unit.ownerName.trim()
    : '';
  const code = unit.propertyCode?.trim() || unit.id;
  return [badge, unitLabel, areaLabel, priceLabel, owner, code].filter(Boolean).join(' · ');
}

export function formatProjectPickerLabel(
  project: Pick<DirectoryProject, 'id' | 'officialName' | 'locality' | 'coverImageUrl'>,
  projectCode: string,
  centralMedia: ProjectMediaLike[] = []
): string {
  const badge = formatPhotoCountBadge(countProjectPhotos(project, centralMedia));
  const loc = project.locality?.trim() || '';
  return [badge, project.officialName, loc, projectCode].filter(Boolean).join(' · ');
}
