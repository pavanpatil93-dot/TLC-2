export type PreLeasedEscalationMode = 'every_3_years_15pct' | 'annual_5pct';

export interface PreLeasedInvestmentInput {
  purchasePriceInr?: number;
  monthlyRentInr?: number;
  stampDutyAndRegPct?: number;
  escalationMode?: PreLeasedEscalationMode;
  annualPropertyTaxAndCostInr?: number;
  expectedAnnualAppreciationPct?: number;
  holdingYears?: number;
}

export interface PreLeasedYearlyCashflowRow {
  year: number;
  monthlyRent: number;
  annualNetRent: number;
  cumulativeRent: number;
  estimatedAssetValue: number;
  isEscalationYear: boolean;
}

export interface PreLeasedInvestmentResult {
  purchasePriceInr: number;
  monthlyRentInr: number;
  stampDutyAndRegPct: number;
  stampDutyAndRegInr: number;
  totalAcquisitionCostInr: number;
  escalationMode: PreLeasedEscalationMode;
  annualPropertyTaxAndCostInr: number;
  expectedAnnualAppreciationPct: number;
  holdingYears: number;
  grossYieldPct: number;
  netYieldPct: number;
  paybackYears: number | null;
  yearlyCashflow: PreLeasedYearlyCashflowRow[];
  totalRentEarnedInr: number;
  projectedExitValueInr: number;
  totalNetGainInr: number;
  indicativeAnnualizedReturnPct: number;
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
 * Pure TypeScript pre-leased commercial real estate cashflow & return engine.
 * Supports:
 * - 'every_3_years_15pct': flat Years 1–3, +15% Year 4, +15% Year 7, etc.
 * - 'annual_5pct': +5% compounding every year from Year 2 onward
 * Safely clamps zero, negative, and NaN inputs so it never returns NaN or Infinity.
 */
export function calculatePreLeasedReturns(
  input: PreLeasedInvestmentInput = {}
): PreLeasedInvestmentResult {
  const purchasePriceInr = clampNumber(input.purchasePriceInr, 30000000, 0, 10000000000);
  const monthlyRentInr = clampNumber(input.monthlyRentInr, 200000, 0, 100000000);
  const stampDutyAndRegPct = clampNumber(input.stampDutyAndRegPct, 7.5, 0, 15);
  const escalationMode: PreLeasedEscalationMode =
    input.escalationMode === 'annual_5pct' ? 'annual_5pct' : 'every_3_years_15pct';
  const annualPropertyTaxAndCostInr = clampNumber(
    input.annualPropertyTaxAndCostInr,
    0,
    0,
    500000000
  );
  const expectedAnnualAppreciationPct = clampNumber(
    input.expectedAnnualAppreciationPct,
    6,
    0,
    25
  );
  const holdingYears = Math.round(clampNumber(input.holdingYears, 9, 3, 9));

  const stampDutyAndRegInr = Math.round(purchasePriceInr * (stampDutyAndRegPct / 100));
  const totalAcquisitionCostInr = Math.round(purchasePriceInr + stampDutyAndRegInr);

  const year1GrossAnnual = monthlyRentInr * 12;
  const year1NetAnnual = Math.max(0, year1GrossAnnual - annualPropertyTaxAndCostInr);

  const grossYieldPct =
    purchasePriceInr > 0
      ? Number(((year1GrossAnnual / purchasePriceInr) * 100).toFixed(2))
      : 0;
  const netYieldPct =
    totalAcquisitionCostInr > 0
      ? Number(((year1NetAnnual / totalAcquisitionCostInr) * 100).toFixed(2))
      : 0;

  const paybackYears =
    totalAcquisitionCostInr > 0 && year1NetAnnual > 0
      ? Number((totalAcquisitionCostInr / year1NetAnnual).toFixed(1))
      : null;

  const yearlyCashflow: PreLeasedYearlyCashflowRow[] = [];
  let cumulativeRent = 0;

  for (let year = 1; year <= holdingYears; year += 1) {
    let factor = 1;
    let isEscalationYear = false;
    if (escalationMode === 'every_3_years_15pct') {
      const steps = Math.floor((year - 1) / 3);
      factor = Math.pow(1.15, steps);
      isEscalationYear = year > 1 && (year - 1) % 3 === 0;
    } else {
      factor = Math.pow(1.05, year - 1);
      isEscalationYear = year > 1;
    }

    const monthlyRent = Math.round(monthlyRentInr * factor);
    const annualNetRent = Math.max(0, Math.round(monthlyRent * 12 - annualPropertyTaxAndCostInr));
    cumulativeRent += annualNetRent;
    const estimatedAssetValue = Math.round(
      purchasePriceInr * Math.pow(1 + expectedAnnualAppreciationPct / 100, year)
    );

    yearlyCashflow.push({
      year,
      monthlyRent,
      annualNetRent,
      cumulativeRent,
      estimatedAssetValue,
      isEscalationYear,
    });
  }

  const totalRentEarnedInr = cumulativeRent;
  const projectedExitValueInr =
    yearlyCashflow[yearlyCashflow.length - 1]?.estimatedAssetValue ?? Math.round(purchasePriceInr);
  const totalProceeds = totalRentEarnedInr + projectedExitValueInr;
  const totalNetGainInr = Math.round(totalProceeds - totalAcquisitionCostInr);

  // Indicative annualized total return (CAGR equivalent on all-in capital)
  const indicativeAnnualizedReturnPct =
    totalAcquisitionCostInr > 0 && totalProceeds > 0 && holdingYears > 0
      ? Number(((Math.pow(totalProceeds / totalAcquisitionCostInr, 1 / holdingYears) - 1) * 100).toFixed(2))
      : 0;

  return {
    purchasePriceInr: Math.round(purchasePriceInr),
    monthlyRentInr: Math.round(monthlyRentInr),
    stampDutyAndRegPct,
    stampDutyAndRegInr,
    totalAcquisitionCostInr,
    escalationMode,
    annualPropertyTaxAndCostInr: Math.round(annualPropertyTaxAndCostInr),
    expectedAnnualAppreciationPct,
    holdingYears,
    grossYieldPct,
    netYieldPct,
    paybackYears,
    yearlyCashflow,
    totalRentEarnedInr,
    projectedExitValueInr,
    totalNetGainInr,
    indicativeAnnualizedReturnPct,
  };
}

export function buildPreLeasedWhatsAppSummary(
  _input: PreLeasedInvestmentInput,
  result: PreLeasedInvestmentResult
): string {
  const escLabel =
    result.escalationMode === 'every_3_years_15pct' ? '15% every 3 years' : '5% annually';
  const lines = [
    '*Pre-Leased Commercial Investment Analysis (Pune)*',
    `Ticket Size: ${formatInrCompact(result.purchasePriceInr)} (+${result.stampDutyAndRegPct}% SD/Reg = ${formatInrCompact(result.totalAcquisitionCostInr)})`,
    `Starting Rent: ${formatInrCompact(result.monthlyRentInr)}/mo · Escalation: ${escLabel}`,
    '',
    `Gross Yield: ${result.grossYieldPct}% p.a.`,
    `Net Yield (All-In): ${result.netYieldPct}% p.a.`,
    `Holding Horizon: ${result.holdingYears} Years`,
    `Total Net Rent Recovered: ${formatInrCompact(result.totalRentEarnedInr)}`,
    `Projected Exit Value (${result.expectedAnnualAppreciationPct}% p.a.): ${formatInrCompact(result.projectedExitValueInr)}`,
    `Indicative Annualized Return: ${result.indicativeAnnualizedReturnPct}% p.a.`,
    result.paybackYears !== null ? `Simple Payback: ${result.paybackYears} years` : '',
    '',
    'Note: Indicative investor estimate only; verify lease terms & tax applicability.',
    'Analyze deals at https://www.theleasingcompany.in/pre-leased-calculator',
  ].filter(Boolean);
  return lines.join('\n');
}
