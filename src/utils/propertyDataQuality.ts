export interface DataQualityWarning {
  id: string;
  severity: 'warning' | 'info';
  field: string;
  message: string;
}

export interface PropertyQualityInput {
  projectName?: string;
  location?: string;
  propertyType?: string;
  carpetAreaSqFt?: number | null;
  builtUpAreaSqFt?: number | null;
  saleableAreaSqFt?: number | null;
  amountInr?: number | null;
  psfRate?: number | null;
  lastUpdatedAt?: string | null;
  ownerName?: string;
  ownerPhone?: string;
  isVerified?: boolean;
}

export interface MissingFieldResult {
  id: string;
  label: string;
  section: string;
}

export interface PropertyQualityReport {
  warnings: DataQualityWarning[];
  missingFields: MissingFieldResult[];
  completionPercent: number;
  publicationEligible: boolean;
}

export const STANDARD_LOADING_PRESETS = [25, 30, 35, 40, 45, 50] as const;

/**
 * Built-up = Carpet * (1 + loadingPct / 100)
 */
export function calculateBuiltUpFromCarpet(carpetSqFt: number, loadingPct: number): number {
  if (!Number.isFinite(carpetSqFt) || carpetSqFt <= 0) return 0;
  const pct = Number.isFinite(loadingPct) && loadingPct >= 0 ? loadingPct : 0;
  return Math.round(carpetSqFt * (1 + pct / 100));
}

/**
 * Carpet = Built-up / (1 + loadingPct / 100)
 */
export function calculateCarpetFromBuiltUp(builtUpSqFt: number, loadingPct: number): number {
  if (!Number.isFinite(builtUpSqFt) || builtUpSqFt <= 0) return 0;
  const pct = Number.isFinite(loadingPct) && loadingPct >= 0 ? loadingPct : 0;
  return Math.round(builtUpSqFt / (1 + pct / 100));
}

/**
 * Public pricing uses Built-up PSF consistently.
 */
export function calculatePsfFromAmount(amountInr: number, builtUpAreaSqFt: number): number {
  if (!Number.isFinite(amountInr) || amountInr <= 0) return 0;
  if (!Number.isFinite(builtUpAreaSqFt) || builtUpAreaSqFt <= 0) return 0;
  return Math.round((amountInr / builtUpAreaSqFt) * 100) / 100;
}

export function calculateAmountFromPsf(psfRate: number, builtUpAreaSqFt: number): number {
  if (!Number.isFinite(psfRate) || psfRate <= 0) return 0;
  if (!Number.isFinite(builtUpAreaSqFt) || builtUpAreaSqFt <= 0) return 0;
  return Math.round(psfRate * builtUpAreaSqFt);
}

/**
 * Non-destructive data-quality check.
 * NEVER auto-swaps, overwrites, deletes, or republishes existing records.
 */
export function evaluatePropertyDataQuality(input: PropertyQualityInput): PropertyQualityReport {
  const warnings: DataQualityWarning[] = [];
  const missingFields: MissingFieldResult[] = [];

  const carpet = Number(input.carpetAreaSqFt ?? 0);
  const builtUp = Number(input.builtUpAreaSqFt ?? 0);
  const saleable = Number(input.saleableAreaSqFt ?? 0);
  const amount = Number(input.amountInr ?? 0);
  const psf = Number(input.psfRate ?? 0);

  if (!input.projectName?.trim()) {
    missingFields.push({ id: 'projectName', label: 'Project Name', section: 'Identity' });
  }
  if (!input.location?.trim()) {
    missingFields.push({ id: 'location', label: 'Location', section: 'Identity' });
  }
  if (!input.propertyType?.trim()) {
    missingFields.push({ id: 'propertyType', label: 'Property Type', section: 'Identity' });
  }
  if (!(carpet > 0) && !(builtUp > 0)) {
    missingFields.push({ id: 'area', label: 'Carpet or Built-up Area', section: 'Area & Terms' });
  }
  if (!(amount > 0)) {
    missingFields.push({ id: 'amount', label: 'Rent / Sale Price', section: 'Area & Terms' });
  }
  if (!input.ownerName?.trim()) {
    missingFields.push({ id: 'ownerName', label: 'Contact Name', section: 'Contact' });
  }
  if (!input.ownerPhone?.trim()) {
    missingFields.push({ id: 'ownerPhone', label: 'Contact Phone', section: 'Contact' });
  }

  // Non-destructive area consistency warnings
  if (carpet > 0 && builtUp > 0 && carpet > builtUp) {
    warnings.push({
      id: 'carpet-gt-builtup',
      severity: 'warning',
      field: 'area',
      message: `Carpet area (${carpet} sq.ft) exceeds Built-up area (${builtUp} sq.ft). Review before publishing; values are not auto-swapped.`,
    });
  }
  if (builtUp > 0 && saleable > 0 && builtUp > saleable) {
    warnings.push({
      id: 'builtup-gt-saleable',
      severity: 'warning',
      field: 'area',
      message: `Built-up area (${builtUp} sq.ft) exceeds Saleable area (${saleable} sq.ft).`,
    });
  }

  // Non-destructive PSF consistency warning (tolerance > 15%)
  if (amount > 0 && builtUp > 0 && psf > 0) {
    const expectedPsf = calculatePsfFromAmount(amount, builtUp);
    if (expectedPsf > 0) {
      const drift = Math.abs(psf - expectedPsf) / expectedPsf;
      if (drift > 0.15) {
        warnings.push({
          id: 'psf-mismatch',
          severity: 'warning',
          field: 'amount',
          message: `Entered PSF (₹${psf}) differs from calculated Built-up PSF (₹${expectedPsf}) by >15%.`,
        });
      }
    }
  }

  // Staleness / missing last-updated warning
  if (!input.lastUpdatedAt) {
    warnings.push({
      id: 'missing-updated-at',
      severity: 'info',
      field: 'meta',
      message: 'Last-updated timestamp is missing; confirm availability before publishing.',
    });
  }

  const totalChecks = 7;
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
