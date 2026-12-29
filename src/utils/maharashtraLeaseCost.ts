export interface CommercialLeaseCostInput {
  monthlyBaseRentInr?: number;
  monthlyCamInr?: number;
  gstPct?: number;
  tenureMonths?: number;
  annualEscalationPct?: number;
  securityDepositMonths?: number;
  rentFreeDays?: number;
  stampDutyRatePct?: number;
  registrationFeeInr?: number;
}

export interface LeaseYearlyScheduleRow {
  year: number;
  monthsActive: number;
  monthlyBaseRent: number;
  monthlyCam: number;
  monthlyGst: number;
  monthlyGrossOutgo: number;
  annualTotalOutgo: number;
}

export interface CommercialLeaseCostResult {
  monthlyBaseRentInr: number;
  monthlyCamInr: number;
  gstPct: number;
  tenureMonths: number;
  annualEscalationPct: number;
  securityDepositMonths: number;
  securityDepositInr: number;
  rentFreeDays: number;
  rentFreeCreditInr: number;
  stampDutyRatePct: number;
  indicativeStampDutyInr: number;
  indicativeRegistrationInr: number;
  firstMonthGrossRentInr: number;
  upfrontMoveInCashflowInr: number;
  totalBaseRentInr: number;
  totalCamInr: number;
  totalGstInr: number;
  totalTenureOutgoInr: number;
  effectiveMonthlyRentInr: number;
  yearlySchedule: LeaseYearlyScheduleRow[];
}

export interface CommercialPurchaseCostInput {
  agreementValueInr?: number;
  stampDutyPct?: number;
  registrationInr?: number;
  monthlyRentInr?: number;
  annualExpensesInr?: number;
}

export interface CommercialPurchaseCostResult {
  agreementValueInr: number;
  stampDutyPct: number;
  indicativeStampDutyInr: number;
  indicativeRegistrationInr: number;
  totalAcquisitionCostInr: number;
  annualRentInr: number;
  netAnnualIncomeInr: number;
  grossYieldPct: number | null;
  netYieldPct: number | null;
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
 * Calculates Maharashtra Commercial Leave & License occupancy cost,
 * indicative stamp duty (0.25% of total tenure rent + non-refundable deposit),
 * upfront move-in cashflow, and year-by-year escalation schedule (1–5 years).
 */
export function calculateCommercialLeaseCost(
  input: CommercialLeaseCostInput = {}
): CommercialLeaseCostResult {
  const monthlyBaseRentInr = clampNumber(input.monthlyBaseRentInr, 150000, 0, 100000000);
  const monthlyCamInr = clampNumber(input.monthlyCamInr, 0, 0, 50000000);
  const gstPct = clampNumber(input.gstPct, 18, 0, 28);
  const tenureMonths = Math.round(clampNumber(input.tenureMonths, 36, 12, 60));
  const annualEscalationPct = clampNumber(input.annualEscalationPct, 5, 0, 20);
  const securityDepositMonths = clampNumber(input.securityDepositMonths, 6, 0, 24);
  const rentFreeDays = clampNumber(input.rentFreeDays, 30, 0, 90);
  const stampDutyRatePct = clampNumber(input.stampDutyRatePct, 0.25, 0, 5);
  const indicativeRegistrationInr = Math.round(clampNumber(input.registrationFeeInr, 1000, 0, 50000));

  const securityDepositInr = Math.round(monthlyBaseRentInr * securityDepositMonths);
  const rentFreeCreditInr = Math.round((monthlyBaseRentInr / 30) * rentFreeDays);

  const yearlySchedule: LeaseYearlyScheduleRow[] = [];
  let remainingMonths = tenureMonths;
  let year = 1;
  let totalBaseRentInr = 0;
  let totalCamInr = 0;
  let totalGstInr = 0;

  while (remainingMonths > 0) {
    const monthsActive = Math.min(12, remainingMonths);
    const escalatedBase = monthlyBaseRentInr * Math.pow(1 + annualEscalationPct / 100, year - 1);
    const escalatedCam = monthlyCamInr * Math.pow(1 + annualEscalationPct / 100, year - 1);
    const taxableMonthly = escalatedBase + escalatedCam;
    const monthlyGst = taxableMonthly * (gstPct / 100);
    const monthlyGrossOutgo = taxableMonthly + monthlyGst;

    const yearBase = escalatedBase * monthsActive;
    const yearCam = escalatedCam * monthsActive;
    const yearGst = monthlyGst * monthsActive;

    // Apply rent-free credit to Year 1 base rent only (GST applies on payable rent)
    const yearRentFreeDeduction = year === 1 ? Math.min(yearBase, rentFreeCreditInr) : 0;
    const yearGstAdjusted = year === 1
      ? Math.max(0, yearBase - yearRentFreeDeduction + yearCam) * (gstPct / 100)
      : yearGst;
    const annualTotalOutgo = Math.round(yearBase - yearRentFreeDeduction + yearCam + yearGstAdjusted);

    totalBaseRentInr += yearBase;
    totalCamInr += yearCam;
    totalGstInr += yearGstAdjusted;

    yearlySchedule.push({
      year,
      monthsActive,
      monthlyBaseRent: Math.round(escalatedBase),
      monthlyCam: Math.round(escalatedCam),
      monthlyGst: Math.round(monthlyGst),
      monthlyGrossOutgo: Math.round(monthlyGrossOutgo),
      annualTotalOutgo,
    });

    remainingMonths -= monthsActive;
    year += 1;
  }

  const roundedTotalBase = Math.round(totalBaseRentInr);
  const roundedTotalCam = Math.round(totalCamInr);
  const roundedTotalGst = Math.round(totalGstInr);

  // Indicative Maharashtra Leave & License stamp duty: 0.25% of total rent over tenure
  const effectiveRentBaseForDuty = Math.max(0, roundedTotalBase - rentFreeCreditInr);
  const indicativeStampDutyInr = Math.round(effectiveRentBaseForDuty * (stampDutyRatePct / 100));

  const firstMonthGst = (monthlyBaseRentInr + monthlyCamInr) * (gstPct / 100);
  const firstMonthGrossRentInr = Math.round(monthlyBaseRentInr + monthlyCamInr + firstMonthGst);

  const upfrontMoveInCashflowInr = Math.round(
    securityDepositInr +
      firstMonthGrossRentInr +
      indicativeStampDutyInr +
      indicativeRegistrationInr
  );

  const totalTenureOutgoInr = Math.round(
    Math.max(0, roundedTotalBase - rentFreeCreditInr) + roundedTotalCam + roundedTotalGst
  );

  const effectiveMonthlyRentInr = tenureMonths > 0
    ? Math.round(Math.max(0, roundedTotalBase - rentFreeCreditInr) / tenureMonths)
    : 0;

  return {
    monthlyBaseRentInr: Math.round(monthlyBaseRentInr),
    monthlyCamInr: Math.round(monthlyCamInr),
    gstPct,
    tenureMonths,
    annualEscalationPct,
    securityDepositMonths,
    securityDepositInr,
    rentFreeDays,
    rentFreeCreditInr,
    stampDutyRatePct,
    indicativeStampDutyInr,
    indicativeRegistrationInr,
    firstMonthGrossRentInr,
    upfrontMoveInCashflowInr,
    totalBaseRentInr: roundedTotalBase,
    totalCamInr: roundedTotalCam,
    totalGstInr: roundedTotalGst,
    totalTenureOutgoInr,
    effectiveMonthlyRentInr,
    yearlySchedule,
  };
}

/**
 * Calculates indicative Maharashtra commercial outright / pre-leased acquisition costs.
 * Defaults to 7% urban Pune stamp duty and ₹30,000 capped registration fee.
 */
export function calculateCommercialPurchaseCost(
  input: CommercialPurchaseCostInput = {}
): CommercialPurchaseCostResult {
  const agreementValueInr = clampNumber(input.agreementValueInr, 25000000, 0, 10000000000);
  const stampDutyPct = clampNumber(input.stampDutyPct, 7, 0, 12);
  const indicativeRegistrationInr = Math.round(clampNumber(input.registrationInr, 30000, 0, 500000));
  const monthlyRentInr = clampNumber(input.monthlyRentInr, 0, 0, 100000000);
  const annualExpensesInr = clampNumber(input.annualExpensesInr, 0, 0, 500000000);

  const indicativeStampDutyInr = Math.round(agreementValueInr * (stampDutyPct / 100));
  const totalAcquisitionCostInr = Math.round(
    agreementValueInr + indicativeStampDutyInr + indicativeRegistrationInr
  );

  const annualRentInr = Math.round(monthlyRentInr * 12);
  const netAnnualIncomeInr = Math.max(0, annualRentInr - Math.round(annualExpensesInr));

  const grossYieldPct =
    agreementValueInr > 0 && annualRentInr > 0
      ? Number(((annualRentInr / agreementValueInr) * 100).toFixed(2))
      : null;

  const netYieldPct =
    totalAcquisitionCostInr > 0 && netAnnualIncomeInr > 0
      ? Number(((netAnnualIncomeInr / totalAcquisitionCostInr) * 100).toFixed(2))
      : null;

  return {
    agreementValueInr: Math.round(agreementValueInr),
    stampDutyPct,
    indicativeStampDutyInr,
    indicativeRegistrationInr,
    totalAcquisitionCostInr,
    annualRentInr,
    netAnnualIncomeInr,
    grossYieldPct,
    netYieldPct,
  };
}

export function buildLeaseCostWhatsAppSummary(result: CommercialLeaseCostResult): string {
  const lines = [
    '*Maharashtra Commercial Lease Cost Summary (Pune)*',
    `Tenure: ${result.tenureMonths} Months · Escalation: ${result.annualEscalationPct}%/yr · Rent-Free: ${result.rentFreeDays} days`,
    '',
    `Upfront Move-In Cashflow: ${formatInrCompact(result.upfrontMoveInCashflowInr)}`,
    `• Security Deposit (${result.securityDepositMonths} mo): ${formatInrCompact(result.securityDepositInr)}`,
    `• 1st Month Gross Rent (incl. CAM + ${result.gstPct}% GST): ${formatInrCompact(result.firstMonthGrossRentInr)}`,
    `• Indicative Stamp Duty (${result.stampDutyRatePct}%): ${formatInrCompact(result.indicativeStampDutyInr)}`,
    `• Registration (indicative): ₹${result.indicativeRegistrationInr.toLocaleString('en-IN')}`,
    '',
    `Effective Monthly Base Rent: ${formatInrCompact(result.effectiveMonthlyRentInr)}/mo`,
    `Total ${result.tenureMonths}-Month Outgo: ${formatInrCompact(result.totalTenureOutgoInr)}`,
    '',
    'Note: Indicative Maharashtra estimate only; verify against current IGR ready-reckoner.',
    'Plan yours at https://www.theleasingcompany.in/lease-cost-calculator',
  ];
  return lines.join('\n');
}

export function buildPurchaseCostWhatsAppSummary(result: CommercialPurchaseCostResult): string {
  const lines = [
    '*Maharashtra Commercial Purchase Cost Summary (Pune)*',
    `Agreement Value: ${formatInrCompact(result.agreementValueInr)}`,
    `Indicative Stamp Duty (${result.stampDutyPct}%): ${formatInrCompact(result.indicativeStampDutyInr)}`,
    `Registration (indicative): ₹${result.indicativeRegistrationInr.toLocaleString('en-IN')}`,
    `Total All-In Cost: ${formatInrCompact(result.totalAcquisitionCostInr)}`,
  ];
  if (result.netYieldPct !== null) {
    lines.push(`Est. Net Yield (on All-In Cost): ${result.netYieldPct}% p.a.`);
  }
  lines.push(
    '',
    'Note: Indicative Maharashtra estimate only; verify against current IGR ready-reckoner.',
    'Plan yours at https://www.theleasingcompany.in/lease-cost-calculator'
  );
  return lines.join('\n');
}
