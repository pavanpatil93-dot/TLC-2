export interface ProjectQualityWarning {
  id: string;
  severity: 'warning' | 'info';
  field: string;
  message: string;
}

export interface ProjectMissingField {
  id: string;
  label: string;
  section: string;
}

export type AmenityState = 'Available' | 'No' | 'Unknown';
export type ReraStatus = 'Registered' | 'Pending' | 'Exempt' | 'Not Applicable' | 'Unknown';
export type ProjectEditorMode = 'quick' | 'full';

export const PROJECT_EDITOR_SECTIONS = [
  { id: 1, key: 'identity', title: 'Project Identity' },
  { id: 2, key: 'specs', title: 'Building Specifications' },
  { id: 3, key: 'commercial', title: 'Commercial Information' },
  { id: 4, key: 'media', title: 'Media & Documents' },
  { id: 5, key: 'review', title: 'Review & Publish' },
] as const;

export const PROJECT_QUICK_EDIT_FIELDS = [
  'leaseRateMin',
  'leaseRateMax',
  'saleRateMin',
  'saleRateMax',
  'developerStockStatus',
  'possessionStatus',
  'resaleLeaseAvailability',
] as const;

const INVALID_RERA_PLACEHOLDERS = new Set([
  'on request',
  'tba',
  'tbd',
  'n/a',
  'na',
  'none',
  'pending',
  'applied',
  'available on request',
  '-',
]);

const GENERIC_DEVELOPER_NAMES = new Set([
  'developer',
  'builder',
  'owner',
  'tbd',
  'tba',
  'n/a',
  'na',
  'unknown',
  'private',
  'other',
  'self',
]);

export interface ProjectQualityInput {
  id?: string;
  officialName?: string;
  locality?: string;
  category?: string;
  developerName?: string;
  reraNumber?: string | null;
  reraStatus?: ReraStatus | string | null;
  photoCount?: number;
  sizeMinSqFt?: number | null;
  sizeMaxSqFt?: number | null;
  leaseRateMin?: number | null;
  leaseRateMax?: number | null;
  saleRateMin?: number | null;
  saleRateMax?: number | null;
  lastUpdatedAt?: string | null;
  existingProjects?: Array<{ id: string; officialName: string; locality?: string }>;
}

export interface ProjectQualityReport {
  warnings: ProjectQualityWarning[];
  missingFields: ProjectMissingField[];
  completionPercent: number;
  publicationEligible: boolean;
}

function normalizeToken(value?: string | null): string {
  return (value ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Checks whether a RERA registration number is a non-registration placeholder
 * such as "On Request" or "N/A". Never modifies the stored value.
 */
export function isPlaceholderReraNumber(reraNumber?: string | null): boolean {
  const norm = normalizeToken(reraNumber);
  if (!norm) return false;
  return INVALID_RERA_PLACEHOLDERS.has(norm);
}

/**
 * Non-destructive project data-quality check.
 * NEVER auto-merges, deletes, overwrites, or republishes existing project records.
 */
export function evaluateProjectDataQuality(input: ProjectQualityInput): ProjectQualityReport {
  const warnings: ProjectQualityWarning[] = [];
  const missingFields: ProjectMissingField[] = [];

  const nameNorm = normalizeToken(input.officialName);
  const localityNorm = normalizeToken(input.locality);
  const devNorm = normalizeToken(input.developerName);
  const reraNorm = normalizeToken(input.reraNumber);
  const photos = Number(input.photoCount ?? 0);

  if (!nameNorm) {
    missingFields.push({ id: 'officialName', label: 'Project Name', section: 'Project Identity' });
  }
  if (!localityNorm) {
    missingFields.push({ id: 'locality', label: 'Location', section: 'Project Identity' });
  }
  if (!normalizeToken(input.category)) {
    missingFields.push({ id: 'category', label: 'Project Category', section: 'Project Identity' });
  }
  if (!devNorm) {
    missingFields.push({ id: 'developerName', label: 'Developer Name', section: 'Project Identity' });
  }

  // Generic / unverified developer name
  if (devNorm && GENERIC_DEVELOPER_NAMES.has(devNorm)) {
    warnings.push({
      id: 'generic-developer-name',
      severity: 'warning',
      field: 'developerName',
      message: `Developer name "${input.developerName}" is generic/unverified. Confirm the legal developer entity.`,
    });
  }

  // Invalid / placeholder RERA number ("On Request" must not be stored as registration number)
  if (reraNorm && isPlaceholderReraNumber(input.reraNumber)) {
    warnings.push({
      id: 'invalid-rera-number',
      severity: 'warning',
      field: 'reraNumber',
      message: `"${input.reraNumber}" is not a valid RERA registration number. Use the separate RERA status field instead.`,
    });
  }

  // Missing project photos
  if (photos === 0) {
    warnings.push({
      id: 'missing-project-photos',
      severity: 'warning',
      field: 'media',
      message: 'No project photos attached. Upload verified elevation/lobby images before publishing.',
    });
  }

  // Inverted min/max ranges
  if (
    input.sizeMinSqFt != null &&
    input.sizeMaxSqFt != null &&
    input.sizeMinSqFt > 0 &&
    input.sizeMaxSqFt > 0 &&
    input.sizeMinSqFt > input.sizeMaxSqFt
  ) {
    warnings.push({
      id: 'size-range-inverted',
      severity: 'warning',
      field: 'sizeMinSqFt',
      message: `Minimum size (${input.sizeMinSqFt} sq.ft) exceeds maximum size (${input.sizeMaxSqFt} sq.ft).`,
    });
  }
  if (
    input.leaseRateMin != null &&
    input.leaseRateMax != null &&
    input.leaseRateMin > 0 &&
    input.leaseRateMax > 0 &&
    input.leaseRateMin > input.leaseRateMax
  ) {
    warnings.push({
      id: 'lease-rate-range-inverted',
      severity: 'warning',
      field: 'leaseRateMin',
      message: `Minimum lease rate (₹${input.leaseRateMin}) exceeds maximum lease rate (₹${input.leaseRateMax}).`,
    });
  }
  if (
    input.saleRateMin != null &&
    input.saleRateMax != null &&
    input.saleRateMin > 0 &&
    input.saleRateMax > 0 &&
    input.saleRateMin > input.saleRateMax
  ) {
    warnings.push({
      id: 'sale-rate-range-inverted',
      severity: 'warning',
      field: 'saleRateMin',
      message: `Minimum sale rate (₹${input.saleRateMin}) exceeds maximum sale rate (₹${input.saleRateMax}).`,
    });
  }

  // Potential duplicate project identity (non-destructive warning only)
  if (nameNorm && Array.isArray(input.existingProjects)) {
    const dup = input.existingProjects.find(
      (p) =>
        p.id !== input.id &&
        normalizeToken(p.officialName) === nameNorm &&
        (!localityNorm || !p.locality || normalizeToken(p.locality) === localityNorm)
    );
    if (dup) {
      warnings.push({
        id: 'potential-duplicate-project',
        severity: 'warning',
        field: 'officialName',
        message: `Potential duplicate of existing project "${dup.officialName}"${dup.locality ? ` (${dup.locality})` : ''}. Review before saving.`,
      });
    }
  }

  // Missing last-updated timestamp
  if (!input.lastUpdatedAt) {
    warnings.push({
      id: 'missing-updated-at',
      severity: 'info',
      field: 'meta',
      message: 'Last-updated timestamp is missing; confirm project details are current.',
    });
  }

  const totalChecks = 4;
  const completedChecks = totalChecks - missingFields.length;
  const completionPercent = Math.round((completedChecks / totalChecks) * 100);
  const publicationEligible =
    missingFields.length === 0 && !warnings.some((w) => w.severity === 'warning');

  return {
    warnings,
    missingFields,
    completionPercent,
    publicationEligible,
  };
}
