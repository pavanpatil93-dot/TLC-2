export type FitoutGradePreset = 'economy' | 'standard_corporate' | 'executive_grade_a' | 'custom';

export const FITOUT_GRADE_PSF: Record<Exclude<FitoutGradePreset, 'custom'>, number> = {
  economy: 1600,
  standard_corporate: 2400,
  executive_grade_a: 3500,
};

export interface FitoutVsFurnishedInput {
  carpetAreaSqft?: number;
  fitoutGrade?: FitoutGradePreset;
  customFitoutPsf?: number;
  shellRentPsf?: number;
  furnishedRentPsf?: number;
  tenureMonths?: number;
  rentFreeFitoutMonths?: number;
}

export interface FitoutCapexBreakdown {
  civilCeilingInr: number;
  hvacMepInr: number;
  workstationsSeatingInr: number;
  glassPartitionsCabinsInr: number;
  itAvContingencyInr: number;
}

export interface FitoutVsFurnishedResult {
  carpetAreaSqft: number;
  fitoutGrade: FitoutGradePreset;
  fitoutCostPsf: number;
  totalFitoutCapexInr: number;
  capexBreakdown: FitoutCapexBreakdown;
  shellRentPsf: number;
  furnishedRentPsf: number;
  tenureMonths: number;
  rentFreeFitoutMonths: number;
  shellEffectiveMonthlyInr: number;
  furnishedMonthlyInr: number;
  shellTotalTenureCostInr: number;
  furnishedTotalTenureCostInr: number;
  breakEvenMonths: number | null;
  recommendedOption: 'shell_plus_fitout' | 'plug_and_play_furnished';
  netSavingsInr: number;
}

function clampNumber(raw: unknown, fallback: number, min: number, max: number): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

function formatInrCompact(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '₹0';
  if (value >= 10000000) return `₹${(value / 10000000).toFixed(2)} Cr`;
  if (value >= 100000) return `₹${(value / 100000).toFixed(2)} L`;
  return `₹${Math.round(value).toLocaleString('en-IN')}`;
}

/**
 * Pure TypeScript Fit-Out CapEx vs. Plug-and-Play Furnished Office Break-Even engine.
 * Clamps zero, negative, and NaN inputs safely so it never returns NaN or Infinity.
 */
export function calculateFitoutVsFurnished(
  input: FitoutVsFurnishedInput = {}
): FitoutVsFurnishedResult {
  const carpetAreaSqft = Math.round(clampNumber(input.carpetAreaSqft, 3000, 0, 500000));
  const fitoutGrade: FitoutGradePreset =
    input.fitoutGrade === 'economy' ||
    input.fitoutGrade === 'executive_grade_a' ||
    input.fitoutGrade === 'custom'
      ? input.fitoutGrade
      : 'standard_corporate';

  const fitoutCostPsf =
    fitoutGrade === 'custom'
      ? Math.round(clampNumber(input.customFitoutPsf, 2400, 0, 20000))
      : FITOUT_GRADE_PSF[fitoutGrade];

  const shellRentPsf = clampNumber(input.shellRentPsf, 75, 0, 2000);
  const furnishedRentPsf = clampNumber(input.furnishedRentPsf, 115, 0, 3000);
  const tenureMonths = Math.round(clampNumber(input.tenureMonths, 36, 12, 120));
  const rentFreeFitoutMonths = clampNumber(input.rentFreeFitoutMonths, 2, 0, Math.min(12, tenureMonths));

  const totalFitoutCapexInr = Math.round(carpetAreaSqft * fitoutCostPsf);

  const civilCeilingInr = Math.round(totalFitoutCapexInr * 0.28);
  const hvacMepInr = Math.round(totalFitoutCapexInr * 0.26);
  const workstationsSeatingInr = Math.round(totalFitoutCapexInr * 0.24);
  const glassPartitionsCabinsInr = Math.round(totalFitoutCapexInr * 0.12);
  // Remainder keeps breakdown sum exact
  const itAvContingencyInr = Math.max(
    0,
    totalFitoutCapexInr -
      (civilCeilingInr + hvacMepInr + workstationsSeatingInr + glassPartitionsCabinsInr)
  );

  const shellMonthlyRent = carpetAreaSqft * shellRentPsf;
  const furnishedMonthlyInr = Math.round(carpetAreaSqft * furnishedRentPsf);
  const payableShellMonths = Math.max(0, tenureMonths - rentFreeFitoutMonths);

  const shellTotalTenureCostInr = Math.round(
    totalFitoutCapexInr + shellMonthlyRent * payableShellMonths
  );
  const furnishedTotalTenureCostInr = Math.round(furnishedMonthlyInr * tenureMonths);

  const shellEffectiveMonthlyInr =
    tenureMonths > 0 ? Math.round(shellTotalTenureCostInr / tenureMonths) : 0;

  // Break-even month: when (CapEx - rentFreeCredit) <= month * (furnishedMonthly - shellMonthly)
  const monthlySavingsOnShell = furnishedMonthlyInr - shellMonthlyRent;
  let breakEvenMonths: number | null = null;
  if (monthlySavingsOnShell > 0 && carpetAreaSqft > 0) {
    const netCapexAfterRentFree = Math.max(
      0,
      totalFitoutCapexInr - shellMonthlyRent * rentFreeFitoutMonths
    );
    breakEvenMonths =
      netCapexAfterRentFree === 0
        ? 1
        : Math.ceil(netCapexAfterRentFree / monthlySavingsOnShell);
  }

  const recommendedOption: FitoutVsFurnishedResult['recommendedOption'] =
    shellTotalTenureCostInr <= furnishedTotalTenureCostInr
      ? 'shell_plus_fitout'
      : 'plug_and_play_furnished';

  const netSavingsInr = Math.abs(furnishedTotalTenureCostInr - shellTotalTenureCostInr);

  return {
    carpetAreaSqft,
    fitoutGrade,
    fitoutCostPsf,
    totalFitoutCapexInr,
    capexBreakdown: {
      civilCeilingInr,
      hvacMepInr,
      workstationsSeatingInr,
      glassPartitionsCabinsInr,
      itAvContingencyInr,
    },
    shellRentPsf,
    furnishedRentPsf,
    tenureMonths,
    rentFreeFitoutMonths,
    shellEffectiveMonthlyInr,
    furnishedMonthlyInr,
    shellTotalTenureCostInr,
    furnishedTotalTenureCostInr,
    breakEvenMonths,
    recommendedOption,
    netSavingsInr,
  };
}

export function buildFitoutWhatsAppSummary(
  _input: FitoutVsFurnishedInput,
  result: FitoutVsFurnishedResult
): string {
  const verdict =
    result.recommendedOption === 'shell_plus_fitout'
      ? `Warm Shell + Fit-Out saves ${formatInrCompact(result.netSavingsInr)} over ${result.tenureMonths} months`
      : `Plug-and-Play Furnished saves ${formatInrCompact(result.netSavingsInr)} over ${result.tenureMonths} months`;
  const lines = [
    '*Office Fit-Out CapEx vs. Furnished Rent Analysis (Pune)*',
    `Area: ${result.carpetAreaSqft.toLocaleString('en-IN')} sq.ft · Tenure: ${result.tenureMonths} months`,
    `Fit-Out CapEx (₹${result.fitoutCostPsf.toLocaleString('en-IN')}/sq.ft): ${formatInrCompact(result.totalFitoutCapexInr)}`,
    '',
    `• Shell + Fit-Out Effective: ${formatInrCompact(result.shellEffectiveMonthlyInr)}/mo (Total: ${formatInrCompact(result.shellTotalTenureCostInr)})`,
    `• Plug-and-Play Furnished: ${formatInrCompact(result.furnishedMonthlyInr)}/mo (Total: ${formatInrCompact(result.furnishedTotalTenureCostInr)})`,
    result.breakEvenMonths !== null ? `• Break-Even Month: Month ${result.breakEvenMonths}` : '• Break-Even: Not applicable at current rent spread',
    '',
    `Verdict: ${verdict}`,
    '',
    'Note: Indicative Pune commercial fit-out benchmarks only.',
    'Compare yours at https://www.theleasingcompany.in/fitout-calculator',
  ];
  return lines.join('\n');
}
