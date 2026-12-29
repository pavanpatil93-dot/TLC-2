export interface CommercialLeaseVsBuyInput {
  carpetAreaSqft?: number;
  monthlyRentPsf?: number;
  annualRentEscalationPct?: number;
  purchaseRatePsf?: number;
  stampDutyAndRegPct?: number;
  downPaymentPct?: number;
  loanInterestRatePct?: number;
  loanTenureYears?: number;
  holdingYears?: number;
  expectedAnnualAppreciationPct?: number;
}

export interface LeaseVsBuyYearRow {
  year: number;
  cumulativeRentOutflow: number;
  cumulativeBuyOutflow: number;
  projectedPropertyValue: number;
  remainingLoanBalance: number;
  netEquityValue: number;
  netBuyCost: number;
}

export interface CommercialLeaseVsBuyResult {
  carpetAreaSqft: number;
  monthlyRentPsf: number;
  year1MonthlyRentInr: number;
  annualRentEscalationPct: number;
  purchaseRatePsf: number;
  propertyPriceInr: number;
  stampDutyAndRegPct: number;
  closingCostsInr: number;
  downPaymentPct: number;
  downPaymentInr: number;
  downPaymentPlusClosingInr: number;
  loanAmountInr: number;
  loanInterestRatePct: number;
  loanTenureYears: number;
  monthlyEmiInr: number;
  holdingYears: number;
  expectedAnnualAppreciationPct: number;
  totalLeaseOutflowInr: number;
  totalBuyOutflowInr: number;
  projectedPropertyValueInr: number;
  remainingLoanBalanceInr: number;
  netEquityAtExitInr: number;
  netBuyCostInr: number;
  recommendedChoice: 'buy' | 'lease';
  netAdvantageInr: number;
  yearlyComparison: LeaseVsBuyYearRow[];
  breakEvenYear: number | null;
}

function clampNumber(raw: unknown, fallback: number, min: number, max: number): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

function formatInrCompact(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (!Number.isFinite(abs) || abs === 0) return '₹0';
  if (abs >= 10000000) return `${sign}₹${(abs / 10000000).toFixed(2)} Cr`;
  if (abs >= 100000) return `${sign}₹${(abs / 100000).toFixed(2)} L`;
  return `${sign}₹${Math.round(abs).toLocaleString('en-IN')}`;
}

function computeMonthlyEmi(principal: number, annualRatePct: number, tenureMonths: number): number {
  if (principal <= 0 || tenureMonths <= 0) return 0;
  if (annualRatePct <= 0) return principal / tenureMonths;
  const r = annualRatePct / 12 / 100;
  const factor = Math.pow(1 + r, tenureMonths);
  if (!Number.isFinite(factor) || factor <= 1) return principal / tenureMonths;
  return (principal * r * factor) / (factor - 1);
}

function computeRemainingBalance(
  principal: number,
  annualRatePct: number,
  totalMonths: number,
  elapsedMonths: number
): number {
  if (principal <= 0 || totalMonths <= 0) return 0;
  if (elapsedMonths >= totalMonths) return 0;
  if (elapsedMonths <= 0) return principal;
  if (annualRatePct <= 0) {
    return principal * ((totalMonths - elapsedMonths) / totalMonths);
  }
  const r = annualRatePct / 12 / 100;
  const factorTotal = Math.pow(1 + r, totalMonths);
  const factorElapsed = Math.pow(1 + r, elapsedMonths);
  if (!Number.isFinite(factorTotal) || factorTotal <= 1) return 0;
  return Math.max(0, principal * ((factorTotal - factorElapsed) / (factorTotal - 1)));
}

/**
 * Pure TypeScript Commercial Lease vs. Buy decision engine.
 * Handles 100% cash purchase, 0% interest rate, and zero/negative/NaN inputs cleanly.
 */
export function calculateCommercialLeaseVsBuy(
  input: CommercialLeaseVsBuyInput = {}
): CommercialLeaseVsBuyResult {
  const carpetAreaSqft = Math.round(clampNumber(input.carpetAreaSqft, 2500, 0, 500000));
  const monthlyRentPsf = clampNumber(input.monthlyRentPsf, 95, 0, 3000);
  const annualRentEscalationPct = clampNumber(input.annualRentEscalationPct, 5, 0, 20);
  const purchaseRatePsf = clampNumber(input.purchaseRatePsf, 14500, 0, 200000);
  const stampDutyAndRegPct = clampNumber(input.stampDutyAndRegPct, 7.5, 0, 15);
  const downPaymentPct = clampNumber(input.downPaymentPct, 30, 0, 100);
  const loanInterestRatePct = clampNumber(input.loanInterestRatePct, 9.5, 0, 25);
  const loanTenureYears = Math.round(clampNumber(input.loanTenureYears, 12, 1, 30));
  const holdingYears = Math.round(clampNumber(input.holdingYears, 7, 5, 10));
  const expectedAnnualAppreciationPct = clampNumber(input.expectedAnnualAppreciationPct, 6, 0, 25);

  const year1MonthlyRentInr = Math.round(carpetAreaSqft * monthlyRentPsf);
  const propertyPriceInr = Math.round(carpetAreaSqft * purchaseRatePsf);
  const closingCostsInr = Math.round(propertyPriceInr * (stampDutyAndRegPct / 100));
  const downPaymentInr = Math.round(propertyPriceInr * (downPaymentPct / 100));
  const downPaymentPlusClosingInr = downPaymentInr + closingCostsInr;
  const loanAmountInr = Math.max(0, propertyPriceInr - downPaymentInr);

  const totalLoanMonths = loanTenureYears * 12;
  const monthlyEmiInr = Math.round(
    computeMonthlyEmi(loanAmountInr, loanInterestRatePct, totalLoanMonths)
  );

  const yearlyComparison: LeaseVsBuyYearRow[] = [];
  let cumulativeRentOutflow = 0;
  let cumulativeBuyOutflow = downPaymentPlusClosingInr;
  let breakEvenYear: number | null = null;

  for (let year = 1; year <= holdingYears; year += 1) {
    const escalatedMonthlyRent =
      year1MonthlyRentInr * Math.pow(1 + annualRentEscalationPct / 100, year - 1);
    cumulativeRentOutflow += Math.round(escalatedMonthlyRent * 12);

    const elapsedMonths = year * 12;
    const monthsPaidThisYear = Math.min(12, Math.max(0, totalLoanMonths - (year - 1) * 12));
    cumulativeBuyOutflow += Math.round(monthlyEmiInr * monthsPaidThisYear);

    const projectedPropertyValue = Math.round(
      propertyPriceInr * Math.pow(1 + expectedAnnualAppreciationPct / 100, year)
    );
    const remainingLoanBalance = Math.round(
      computeRemainingBalance(loanAmountInr, loanInterestRatePct, totalLoanMonths, elapsedMonths)
    );
    const netEquityValue = projectedPropertyValue - remainingLoanBalance;
    const netBuyCost = cumulativeBuyOutflow - netEquityValue;

    if (breakEvenYear === null && netBuyCost <= cumulativeRentOutflow) {
      breakEvenYear = year;
    }

    yearlyComparison.push({
      year,
      cumulativeRentOutflow,
      cumulativeBuyOutflow,
      projectedPropertyValue,
      remainingLoanBalance,
      netEquityValue,
      netBuyCost,
    });
  }

  const finalRow = yearlyComparison[yearlyComparison.length - 1];
  const totalLeaseOutflowInr = finalRow?.cumulativeRentOutflow ?? 0;
  const totalBuyOutflowInr = finalRow?.cumulativeBuyOutflow ?? downPaymentPlusClosingInr;
  const projectedPropertyValueInr = finalRow?.projectedPropertyValue ?? propertyPriceInr;
  const remainingLoanBalanceInr = finalRow?.remainingLoanBalance ?? loanAmountInr;
  const netEquityAtExitInr = finalRow?.netEquityValue ?? projectedPropertyValueInr - remainingLoanBalanceInr;
  const netBuyCostInr = finalRow?.netBuyCost ?? totalBuyOutflowInr - netEquityAtExitInr;

  const recommendedChoice: 'buy' | 'lease' = netBuyCostInr <= totalLeaseOutflowInr ? 'buy' : 'lease';
  const netAdvantageInr = Math.abs(totalLeaseOutflowInr - netBuyCostInr);

  return {
    carpetAreaSqft,
    monthlyRentPsf,
    year1MonthlyRentInr,
    annualRentEscalationPct,
    purchaseRatePsf,
    propertyPriceInr,
    stampDutyAndRegPct,
    closingCostsInr,
    downPaymentPct,
    downPaymentInr,
    downPaymentPlusClosingInr,
    loanAmountInr,
    loanInterestRatePct,
    loanTenureYears,
    monthlyEmiInr,
    holdingYears,
    expectedAnnualAppreciationPct,
    totalLeaseOutflowInr,
    totalBuyOutflowInr,
    projectedPropertyValueInr,
    remainingLoanBalanceInr,
    netEquityAtExitInr,
    netBuyCostInr,
    recommendedChoice,
    netAdvantageInr,
    yearlyComparison,
    breakEvenYear,
  };
}

export function buildLeaseVsBuyWhatsAppSummary(
  _input: CommercialLeaseVsBuyInput,
  result: CommercialLeaseVsBuyResult
): string {
  const verdict =
    result.recommendedChoice === 'buy'
      ? `Buying beats Leasing by ${formatInrCompact(result.netAdvantageInr)} over ${result.holdingYears} years`
      : `Leasing beats Buying by ${formatInrCompact(result.netAdvantageInr)} over ${result.holdingYears} years`;
  const lines = [
    '*Commercial Lease vs. Buy Analysis (Pune)*',
    `Area: ${result.carpetAreaSqft.toLocaleString('en-IN')} sq.ft · Horizon: ${result.holdingYears} Years`,
    `Year-1 Rent: ${formatInrCompact(result.year1MonthlyRentInr)}/mo (${result.annualRentEscalationPct}% esc/yr)`,
    `Purchase Price: ${formatInrCompact(result.propertyPriceInr)} · EMI: ${formatInrCompact(result.monthlyEmiInr)}/mo`,
    '',
    `• Total Lease Outflow: ${formatInrCompact(result.totalLeaseOutflowInr)}`,
    `• Net Equity at Exit: ${formatInrCompact(result.netEquityAtExitInr)}`,
    `• Net Ownership Cost: ${formatInrCompact(result.netBuyCostInr)}`,
    result.breakEvenYear !== null
      ? `• Break-Even Year: Year ${result.breakEvenYear}`
      : `• Break-Even: Beyond Year ${result.holdingYears}`,
    '',
    `Verdict: ${verdict}`,
    '',
    'Note: Indicative estimate only; not formal tax or financial advice.',
    'Run yours at https://www.theleasingcompany.in/lease-vs-buy-calculator',
  ];
  return lines.join('\n');
}
