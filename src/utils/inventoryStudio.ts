import { mapPreleasedTenantCategory, normalizeIndianPhone10 } from './aiPropertyParser.js';

export type IntakeFileCategory =
  | 'unit_interior'
  | 'project_exterior'
  | 'floor_plan'
  | 'costing_doc'
  | 'brochure_pdf';

export interface IntakeFileCategoryOption {
  id: IntakeFileCategory;
  label: string;
  shortLabel: string;
  isPublicMedia: boolean;
}

export const INTAKE_FILE_CATEGORY_OPTIONS: readonly IntakeFileCategoryOption[] = [
  { id: 'unit_interior', label: 'Unit Interior Photo', shortLabel: 'Unit Interior', isPublicMedia: true },
  { id: 'project_exterior', label: 'Project Exterior Photo', shortLabel: 'Project Exterior', isPublicMedia: true },
  { id: 'floor_plan', label: 'Floor Plan / Layout', shortLabel: 'Floor Plan', isPublicMedia: true },
  { id: 'costing_doc', label: 'Costing / Rate Sheet — Private AI Only', shortLabel: 'Costing (Private)', isPublicMedia: false },
  { id: 'brochure_pdf', label: 'Project Brochure PDF', shortLabel: 'Brochure PDF', isPublicMedia: false },
];

/**
 * Auto-classifies an uploaded file by filename and MIME type:
 * - cost|quote|calc|rate|price|sheet -> costing_doc (private AI only)
 * - other PDFs -> brochure_pdf
 * - plan|layout -> floor_plan
 * - facade|elevation|exterior|building|tower -> project_exterior
 * - other images -> unit_interior
 */
export function classifyIntakeFile(fileName: string, mimeType = ''): IntakeFileCategory {
  const name = String(fileName || '').toLowerCase();
  const mime = String(mimeType || '').toLowerCase();
  const isPdf = mime === 'application/pdf' || name.endsWith('.pdf');

  if (/(cost|quote|calc|rate|price|sheet)/.test(name)) {
    return 'costing_doc';
  }
  if (isPdf) {
    return 'brochure_pdf';
  }
  if (/(plan|layout)/.test(name)) {
    return 'floor_plan';
  }
  if (/(facade|elevation|exterior|building|tower)/.test(name)) {
    return 'project_exterior';
  }
  return 'unit_interior';
}

/**
 * Excludes private AI-only costing sheets (`costing_doc`) from public gallery media arrays.
 */
export function filterPublicGalleryFiles<T extends { category: IntakeFileCategory }>(
  files: readonly T[]
): T[] {
  return files.filter((f) => f.category !== 'costing_doc' && f.category !== 'brochure_pdf');
}

export type StudioSegment = 'lease' | 'sale' | 'pre_leased' | 'coworking' | 'project';

export const COWORKING_DEFAULT_INCLUSIONS: readonly string[] = [
  'High-Speed WiFi',
  'Power Backup',
  'Housekeeping',
  'Tea/Coffee',
  'Reception',
  'Meeting Credits',
];

export const ESCALATION_PRESETS: readonly string[] = ['5% Yearly', '15% / 3 Yrs'];

export const CAM_MODE_OPTIONS: readonly string[] = [
  'Extra at Actuals',
  'Included',
  'Fixed ₹/mo',
  '₹/sq.ft.',
];

export function formatReadableInrHint(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return '';
  if (value >= 10_000_000) {
    const cr = value / 10_000_000;
    return `₹${Number.isInteger(cr) ? cr : cr.toFixed(2).replace(/\.?0+$/, '')} Cr`;
  }
  if (value >= 100_000) {
    const lac = value / 100_000;
    return `₹${Number.isInteger(lac) ? lac : lac.toFixed(2).replace(/\.?0+$/, '')} Lac`;
  }
  return `₹${Math.round(value).toLocaleString('en-IN')}`;
}

export function defaultLoadingPctForAsset(
  assetType?: string | null,
  projectLoadingPct?: number | null
): number {
  if (typeof projectLoadingPct === 'number' && Number.isFinite(projectLoadingPct) && projectLoadingPct > 0 && projectLoadingPct <= 100) {
    return Math.round(projectLoadingPct * 100) / 100;
  }
  const low = String(assetType || '').toLowerCase();
  if (/(shop|showroom|retail|f&b|food)/.test(low)) return 50;
  return 45;
}

export function computeBuiltUpFromCarpet(carpetSqft: number, loadingPct: number): number {
  if (!Number.isFinite(carpetSqft) || carpetSqft <= 0) return 0;
  const load = Number.isFinite(loadingPct) && loadingPct >= 0 ? loadingPct : 0;
  return Math.round(carpetSqft * (1 + load / 100));
}

export function computeLoadingFromAreas(carpetSqft: number, builtUpSqft: number): number | null {
  if (!Number.isFinite(carpetSqft) || carpetSqft <= 0) return null;
  if (!Number.isFinite(builtUpSqft) || builtUpSqft <= carpetSqft) return null;
  return Math.round(((builtUpSqft - carpetSqft) / carpetSqft) * 1000) / 10;
}

export function computePreLeasedMetrics(
  salePrice?: number | null,
  monthlyRent?: number | null
): { grossRoiPct: number | null; paybackYears: number | null } {
  const sale = typeof salePrice === 'number' && Number.isFinite(salePrice) && salePrice > 0 ? salePrice : 0;
  const rent = typeof monthlyRent === 'number' && Number.isFinite(monthlyRent) && monthlyRent > 0 ? monthlyRent : 0;
  if (!sale || !rent) return { grossRoiPct: null, paybackYears: null };
  const annualRent = rent * 12;
  const grossRoiPct = Math.round((annualRent / sale) * 10000) / 100;
  const paybackYears = Math.round((sale / annualRent) * 10) / 10;
  return { grossRoiPct, paybackYears };
}

export interface StudioStandardDefaults {
  loadingPct: number;
  builtUpAreaSqFt: number | null;
  depositMonths: number;
  leaseTenureMonths: number;
  lockInMonths: number;
  escalation: string;
  camMode: string;
  possession: string;
  coworkingInclusions: string[];
  autoFields: string[];
}

/**
 * Generates editable Pune commercial standard defaults when omitted in raw WhatsApp notes.
 */
export function buildStandardCommercialDefaults(
  segment: StudioSegment,
  assetType = 'Office',
  carpetAreaSqFt?: number | null,
  projectLoadingPct?: number | null,
  possessionStatus?: string | null
): StudioStandardDefaults {
  const loadingPct = defaultLoadingPctForAsset(assetType, projectLoadingPct);
  const builtUpAreaSqFt =
    carpetAreaSqFt && carpetAreaSqFt > 0
      ? computeBuiltUpFromCarpet(carpetAreaSqFt, loadingPct)
      : null;
  const isReady = !possessionStatus || /ready|immediate/i.test(possessionStatus);
  const possession = isReady ? 'Immediate' : possessionStatus;

  if (segment === 'coworking') {
    return {
      loadingPct,
      builtUpAreaSqFt,
      depositMonths: 2,
      leaseTenureMonths: 12,
      lockInMonths: 12,
      escalation: '5% Yearly',
      camMode: 'Included',
      possession,
      coworkingInclusions: [...COWORKING_DEFAULT_INCLUSIONS],
      autoFields: ['depositMonths', 'lockInMonths', 'coworkingInclusions', 'possession'],
    };
  }

  if (segment === 'pre_leased') {
    return {
      loadingPct,
      builtUpAreaSqFt,
      depositMonths: 6,
      leaseTenureMonths: 60,
      lockInMonths: 36,
      escalation: '15% / 3 Yrs',
      camMode: 'Extra at Actuals',
      possession,
      coworkingInclusions: [],
      autoFields: [
        ...(builtUpAreaSqFt ? ['builtUpAreaSqFt', 'loadingPct'] : ['loadingPct']),
        'depositMonths',
        'leaseTenureMonths',
        'lockInMonths',
        'escalation',
        'camMode',
        'possession',
      ],
    };
  }

  return {
    loadingPct,
    builtUpAreaSqFt,
    depositMonths: 6,
    leaseTenureMonths: 60,
    lockInMonths: 36,
    escalation: '5% Yearly',
    camMode: 'Extra at Actuals',
    possession,
    coworkingInclusions: [],
    autoFields: [
      ...(builtUpAreaSqFt ? ['builtUpAreaSqFt', 'loadingPct'] : ['loadingPct']),
      ...(segment === 'lease' ? ['depositMonths', 'leaseTenureMonths', 'lockInMonths', 'escalation', 'camMode'] : []),
      'possession',
    ],
  };
}

export interface StudioUnitDraft {
  id: string;
  unitNumber: string; // Private Vault
  wing: string;
  floor: string;
  assetType: string;
  areaBasis: 'carpet' | 'built_up' | 'saleable' | 'unknown';
  carpetAreaSqFt: number | null;
  builtUpAreaSqFt: number | null;
  loadingPct: number;
  askingSalePrice: number | null;
  monthlyRent: number | null;
  depositMonths: number | null;
  depositAmount: number | null;
  leaseTenureMonths: number | null;
  lockInMonths: number | null;
  escalation: string;
  camMode: string;
  camValue: string;
  possession: string;
  furnishing: string;
  workstations: number | null;
  cabins: number | null;
  conferenceRooms: number | null;
  washrooms: number | null;
  frontageFt: number | null;
  ceilingHeightFt: number | null;
  powerLoadKw: number | null;
  parkingCount: number | null;
  // Pre-Leased tenant privacy split
  tenantBrandPrivate: string;
  tenantCategory: string;
  approveExactTenantBrandPublic: boolean;
  // Coworking fields
  operatorBrand: string;
  flexModel: 'Dedicated Desks' | 'Private Cabin' | 'Enterprise Managed Suite';
  totalSeats: number | null;
  minSeats: number | null;
  pricePerSeat: number | null;
  operatingHours: '24x7' | 'Business Hours';
  coworkingInclusions: string[];
  // Field source badges
  autoFields: string[];
  editedFields: string[];
}

export function createEmptyStudioUnit(
  segment: StudioSegment,
  assetType = 'Office',
  index = 1
): StudioUnitDraft {
  const defaults = buildStandardCommercialDefaults(segment, assetType, null, null, null);
  return {
    id: `unit-${Date.now()}-${index}`,
    unitNumber: '',
    wing: '',
    floor: '',
    assetType,
    areaBasis: 'unknown',
    carpetAreaSqFt: null,
    builtUpAreaSqFt: null,
    loadingPct: defaults.loadingPct,
    askingSalePrice: null,
    monthlyRent: null,
    depositMonths: defaults.depositMonths,
    depositAmount: null,
    leaseTenureMonths: defaults.leaseTenureMonths,
    lockInMonths: defaults.lockInMonths,
    escalation: defaults.escalation,
    camMode: defaults.camMode,
    camValue: '',
    possession: defaults.possession,
    furnishing: 'Unfurnished',
    workstations: null,
    cabins: null,
    conferenceRooms: null,
    washrooms: null,
    frontageFt: null,
    ceilingHeightFt: null,
    powerLoadKw: null,
    parkingCount: null,
    tenantBrandPrivate: '',
    tenantCategory: '',
    approveExactTenantBrandPublic: false,
    operatorBrand: '',
    flexModel: 'Private Cabin',
    totalSeats: null,
    minSeats: null,
    pricePerSeat: null,
    operatingHours: '24x7',
    coworkingInclusions: [...defaults.coworkingInclusions],
    autoFields: [...defaults.autoFields],
    editedFields: [],
  };
}

export function applyTenantBrandPrivacySplit(
  unit: StudioUnitDraft,
  rawBrand: string
): StudioUnitDraft {
  const clean = rawBrand.trim();
  return {
    ...unit,
    tenantBrandPrivate: clean,
    tenantCategory: clean ? mapPreleasedTenantCategory(clean) : unit.tenantCategory,
    // Always default OFF unless user explicitly opts in
    approveExactTenantBrandPublic: false,
  };
}

export interface StudioFieldError {
  field: string;
  label: string;
  message: string;
}

export interface StudioSharedContext {
  projectName: string;
  locality: string;
  contactPhone: string;
}

export function validateStudioUnitDraft(
  segment: StudioSegment,
  unit: StudioUnitDraft,
  shared: StudioSharedContext
): StudioFieldError[] {
  const errors: StudioFieldError[] = [];

  if (!shared.projectName.trim()) {
    errors.push({
      field: 'projectName',
      label: 'Project / Building',
      message: 'Select a matching project or enter an unlisted building name.',
    });
  }
  if (!shared.locality.trim()) {
    errors.push({
      field: 'locality',
      label: 'Locality',
      message: 'Enter the locality / micro-market.',
    });
  }
  if (!normalizeIndianPhone10(shared.contactPhone)) {
    errors.push({
      field: 'contactPhone',
      label: 'Contact Phone',
      message: 'Enter a valid 10-digit Indian mobile number.',
    });
  }

  if (segment === 'coworking') {
    if (!unit.operatorBrand.trim()) {
      errors.push({
        field: 'operatorBrand',
        label: 'Operator Brand',
        message: 'Enter the coworking / managed office operator brand.',
      });
    }
    if (!unit.totalSeats || unit.totalSeats <= 0) {
      errors.push({
        field: 'totalSeats',
        label: 'Total Seats',
        message: 'Enter total available seats.',
      });
    }
    if (
      (!unit.pricePerSeat || unit.pricePerSeat <= 0) &&
      (!unit.monthlyRent || unit.monthlyRent <= 0)
    ) {
      errors.push({
        field: 'pricePerSeat',
        label: 'Price Per Seat / Suite Rent',
        message: 'Enter Price Per Seat (₹/mo) or Suite Monthly Rent.',
      });
    }
    return errors;
  }

  const hasArea = Boolean(
    (unit.carpetAreaSqFt && unit.carpetAreaSqFt > 0) ||
      (unit.builtUpAreaSqFt && unit.builtUpAreaSqFt > 0)
  );
  if (!hasArea) {
    errors.push({
      field: 'carpetAreaSqFt',
      label: 'Area (sq.ft.)',
      message: 'Enter Carpet or Built-up Area (sq.ft.).',
    });
  } else if (unit.areaBasis === 'unknown') {
    errors.push({
      field: 'areaBasis',
      label: 'Area Basis',
      message: 'Confirm whether the entered area is Carpet, Built-up, or Saleable.',
    });
  }

  if (segment === 'lease') {
    if (!unit.monthlyRent || unit.monthlyRent <= 0) {
      errors.push({
        field: 'monthlyRent',
        label: 'Monthly Rent',
        message: 'Enter Monthly Rent (INR) for Lease.',
      });
    }
  } else if (segment === 'sale') {
    if (!unit.askingSalePrice || unit.askingSalePrice <= 0) {
      errors.push({
        field: 'askingSalePrice',
        label: 'Asking Sale Price',
        message: 'Enter Asking Sale Price (INR) for Sale.',
      });
    }
  } else if (segment === 'pre_leased') {
    if (!unit.askingSalePrice || unit.askingSalePrice <= 0) {
      errors.push({
        field: 'askingSalePrice',
        label: 'Asking Sale Price',
        message: 'Asking Sale Price is required for Pre-Leased Sale — enter Sale Price or switch tab to Lease',
      });
    }
    if (!unit.monthlyRent || unit.monthlyRent <= 0) {
      errors.push({
        field: 'monthlyRent',
        label: 'Current Monthly Rent',
        message: 'Current Monthly Rent (INR) is required for Pre-Leased ROI calculation.',
      });
    }
  }

  return errors;
}
