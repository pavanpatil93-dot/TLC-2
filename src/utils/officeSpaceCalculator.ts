export type OfficeDensityMode = 'compact' | 'standard' | 'spacious';

export const OFFICE_DENSITY_SQFT: Record<OfficeDensityMode, number> = {
  compact: 45,
  standard: 60,
  spacious: 80,
};

export const OFFICE_HUB_FALLBACK_PSF: Record<string, { label: string; slug: string; lowPsf: number; medianPsf: number; highPsf: number }> = {
  kharadi: { label: 'Kharadi', slug: 'kharadi', lowPsf: 75, medianPsf: 92, highPsf: 115 },
  baner: { label: 'Baner', slug: 'baner', lowPsf: 72, medianPsf: 88, highPsf: 110 },
  hinjewadi: { label: 'Hinjewadi', slug: 'hinjewadi', lowPsf: 58, medianPsf: 72, highPsf: 90 },
  'viman-nagar': { label: 'Viman Nagar', slug: 'viman-nagar', lowPsf: 78, medianPsf: 95, highPsf: 120 },
  magarpatta: { label: 'Magarpatta', slug: 'magarpatta', lowPsf: 70, medianPsf: 85, highPsf: 105 },
  wakad: { label: 'Wakad', slug: 'wakad', lowPsf: 60, medianPsf: 74, highPsf: 92 },
};

export const DEFAULT_PUNE_OFFICE_HUB = OFFICE_HUB_FALLBACK_PSF.kharadi;

export interface OfficeSpaceCalculatorInput {
  workstations?: number;
  density?: OfficeDensityMode;
  executiveCabins?: number;
  conferenceRooms?: number;
  includeReception?: boolean;
  includePantry?: boolean;
  includeServerRoom?: boolean;
  circulationBufferPct?: number;
  loadingPct?: number;
}

export interface OfficeSpaceBreakdown {
  workstationsSqft: number;
  cabinsSqft: number;
  meetingRoomsSqft: number;
  commonUtilitySqft: number;
  circulationSqft: number;
}

export interface OfficeSpaceCalculatorResult {
  workstations: number;
  density: OfficeDensityMode;
  sqftPerSeat: number;
  netCarpetSqft: number;
  recommendedMinCarpetSqft: number;
  recommendedMaxCarpetSqft: number;
  estimatedBuiltUpSqft: number;
  loadingPct: number;
  circulationBufferPct: number;
  breakdown: OfficeSpaceBreakdown;
}

function clampNonNegativeInt(raw: unknown, fallback = 0, max = 5000): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(0, Math.round(num)));
}

function clampPct(raw: unknown, fallback: number, max = 80): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(0, num));
}

export function calculateOfficeSpaceRequirement(
  input: OfficeSpaceCalculatorInput = {}
): OfficeSpaceCalculatorResult {
  const workstations = clampNonNegativeInt(input.workstations, 25, 5000);
  const density: OfficeDensityMode =
    input.density === 'compact' || input.density === 'spacious' ? input.density : 'standard';
  const sqftPerSeat = OFFICE_DENSITY_SQFT[density];
  const executiveCabins = clampNonNegativeInt(input.executiveCabins, 0, 500);
  const conferenceRooms = clampNonNegativeInt(input.conferenceRooms, 0, 200);
  const circulationBufferPct = clampPct(input.circulationBufferPct, 15, 50);
  const loadingPct = clampPct(input.loadingPct, 30, 65);

  const workstationsSqft = workstations * sqftPerSeat;
  const cabinsSqft = executiveCabins * 130;
  const meetingRoomsSqft = conferenceRooms * 220;
  const commonUtilitySqft =
    (input.includeReception ? 180 : 0) +
    (input.includePantry ? 150 : 0) +
    (input.includeServerRoom ? 80 : 0);

  const baseFunctionalSqft = workstationsSqft + cabinsSqft + meetingRoomsSqft + commonUtilitySqft;
  const circulationSqft = Math.round(baseFunctionalSqft * (circulationBufferPct / 100));
  const netCarpetSqft = baseFunctionalSqft + circulationSqft;

  const recommendedMinCarpetSqft = Math.round(netCarpetSqft * 0.9);
  const recommendedMaxCarpetSqft = Math.round(netCarpetSqft * 1.15);
  const estimatedBuiltUpSqft = Math.round(netCarpetSqft * (1 + loadingPct / 100));

  return {
    workstations,
    density,
    sqftPerSeat,
    netCarpetSqft,
    recommendedMinCarpetSqft,
    recommendedMaxCarpetSqft,
    estimatedBuiltUpSqft,
    loadingPct,
    circulationBufferPct,
    breakdown: {
      workstationsSqft,
      cabinsSqft,
      meetingRoomsSqft,
      commonUtilitySqft,
      circulationSqft,
    },
  };
}

export function buildMatchingPropertiesUrl(
  localitySlug: string,
  result: Pick<OfficeSpaceCalculatorResult, 'recommendedMinCarpetSqft' | 'recommendedMaxCarpetSqft'>
): string {
  const cleanSlug = String(localitySlug || 'kharadi')
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '') || 'kharadi';
  const minArea = Math.max(0, Math.round(result.recommendedMinCarpetSqft));
  const maxArea = Math.max(minArea, Math.round(result.recommendedMaxCarpetSqft));
  return `/properties?type=office&txn=lease&locality=${encodeURIComponent(cleanSlug)}&minArea=${minArea}&maxArea=${maxArea}`;
}

export function mapAreaSqftToLeadBand(areaSqft: number): string {
  if (areaSqft < 500) return '< 500';
  if (areaSqft <= 1500) return '500–1,500';
  if (areaSqft <= 5000) return '1,500–5,000';
  return '5,000+ sq.ft';
}
