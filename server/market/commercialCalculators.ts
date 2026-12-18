/**
 * Commercial real estate decision-support calculators.
 * All figures are computed only from supplied user inputs, never market assumptions.
 * INR throughout; area pricing is based on built-up square feet.
 */
export type CalculationResult = { valid: true; value: number } | { valid: false; value: null; reason: string };

function validNumbers(values: number[], allowZero = false): boolean {
  return values.every(value => Number.isFinite(value) && (allowZero ? value >= 0 : value > 0));
}
const bad = (reason: string): CalculationResult => ({ valid: false, value: null, reason });
const ok = (value: number): CalculationResult => Number.isFinite(value) && value >= 0
  ? { valid: true, value } : bad('Calculation is outside supported numeric range.');
const okSigned = (value: number): CalculationResult => Number.isFinite(value)
  ? { valid: true, value } : bad('Calculation is outside supported numeric range.');

export function builtUpPsf(amountInr: number, builtUpSqFt: number): CalculationResult {
  return validNumbers([amountInr, builtUpSqFt]) ? ok(amountInr / builtUpSqFt) : bad('Enter a positive INR amount and verified built-up area.');
}

export function annualGrossRentalYield(monthlyRentInr: number, allInAcquisitionCostInr: number): CalculationResult {
  return validNumbers([monthlyRentInr, allInAcquisitionCostInr]) ? ok(monthlyRentInr * 1200 / allInAcquisitionCostInr) : bad('Enter positive monthly rent and all-in acquisition cost.');
}

export function annualNetRentalYield(
  monthlyRentInr: number, purchaseCostInr: number, monthlyMaintenanceInr: number,
  annualOtherExpensesInr: number, annualVacancyMonths = 0,
): CalculationResult {
  if (!validNumbers([monthlyRentInr, purchaseCostInr]) || !validNumbers([monthlyMaintenanceInr, annualOtherExpensesInr], true) ||
    !Number.isFinite(annualVacancyMonths) || annualVacancyMonths < 0 || annualVacancyMonths > 12) {
    return bad('Provide positive rent and cost, nonnegative expenses and vacancy months from 0 to 12.');
  }
  return okSigned((monthlyRentInr * (12 - annualVacancyMonths) - monthlyMaintenanceInr * 12 - annualOtherExpensesInr) * 100 / purchaseCostInr);
}

export function escalatedMonthlyRent(baseRentInr: number, escalationPercent: number, completedIntervals: number): CalculationResult {
  if (!validNumbers([baseRentInr]) || !Number.isFinite(escalationPercent) || escalationPercent < -100 || escalationPercent > 1000 ||
    !Number.isSafeInteger(completedIntervals) || completedIntervals < 0 || completedIntervals > 100) {
    return bad('Invalid starting rent, escalation percentage or number of completed intervals.');
  }
  return ok(baseRentInr * Math.pow(1 + escalationPercent / 100, completedIntervals));
}

export function brokerageAmount(dealAmountInr: number, percentage: number): CalculationResult {
  if (!validNumbers([dealAmountInr]) || !Number.isFinite(percentage) || percentage < 0 || percentage > 100) {
    return bad('Enter a positive deal amount and a brokerage percentage from 0 to 100.');
  }
  return ok(dealAmountInr * percentage / 100);
}

export interface OccupancyCostInput {
  monthlyRentInr: number;
  monthlyMaintenanceInr: number;
  monthlyParkingInr: number;
  monthlyOtherChargesInr: number;
  refundableDepositInr: number;
  oneTimeFitOutInr: number;
  brokerageInr: number;
  leaseMonths: number;
}
export function occupancyCost(input: OccupancyCostInput): CalculationResult & { refundableDepositExcluded?: number } {
  const { monthlyRentInr, monthlyMaintenanceInr, monthlyParkingInr, monthlyOtherChargesInr,
    refundableDepositInr, oneTimeFitOutInr, brokerageInr, leaseMonths } = input;
  if (!validNumbers([monthlyRentInr, monthlyMaintenanceInr, monthlyParkingInr, monthlyOtherChargesInr,
    refundableDepositInr, oneTimeFitOutInr, brokerageInr], true) ||
    !Number.isSafeInteger(leaseMonths) || leaseMonths < 1 || leaseMonths > 600) {
    return bad('Provide nonnegative INR costs and a lease duration from 1 to 600 months.');
  }
  const total = (monthlyRentInr + monthlyMaintenanceInr + monthlyParkingInr + monthlyOtherChargesInr) * leaseMonths
    + oneTimeFitOutInr + brokerageInr;
  const result = ok(total);
  return result.valid ? { ...result, refundableDepositExcluded: refundableDepositInr } : result;
}

export function carpetToBuiltUpLoading(carpetAreaSqFt: number, builtUpAreaSqFt: number):
  | { valid: true; loadingPercent: number; efficiencyPercent: number }
  | { valid: false; reason: string } {
  if (!validNumbers([carpetAreaSqFt, builtUpAreaSqFt]) || builtUpAreaSqFt < carpetAreaSqFt) {
    return { valid: false, reason: 'Built-up area must be greater than or equal to positive carpet area.' };
  }
  const loadingPercent = ((builtUpAreaSqFt - carpetAreaSqFt) / carpetAreaSqFt) * 100;
  const efficiencyPercent = (carpetAreaSqFt / builtUpAreaSqFt) * 100;
  return { valid: true, loadingPercent, efficiencyPercent };
}

export interface EscalationScheduleRow {
  intervalIndex: number;
  startMonth: number;
  endMonth: number;
  monthlyRentInr: number;
  intervalTotalInr: number;
}

export function leaseEscalationSchedule(
  baseMonthlyRentInr: number,
  escalationPercent: number,
  intervalMonths: number,
  totalMonths: number,
): { valid: true; schedule: EscalationScheduleRow[]; totalLeaseRentInr: number } | { valid: false; reason: string } {
  if (
    !validNumbers([baseMonthlyRentInr]) ||
    !Number.isFinite(escalationPercent) || escalationPercent < -100 || escalationPercent > 1000 ||
    !Number.isSafeInteger(intervalMonths) || intervalMonths < 1 || intervalMonths > 120 ||
    !Number.isSafeInteger(totalMonths) || totalMonths < 1 || totalMonths > 600
  ) {
    return { valid: false, reason: 'Provide positive base rent, valid escalation %, interval months (1-120), and total months (1-600).' };
  }
  const schedule: EscalationScheduleRow[] = [];
  let totalLeaseRentInr = 0;
  let intervalIndex = 0;
  for (let start = 1; start <= totalMonths; start += intervalMonths) {
    const end = Math.min(totalMonths, start + intervalMonths - 1);
    const monthsInStep = end - start + 1;
    const monthlyRentInr = baseMonthlyRentInr * Math.pow(1 + escalationPercent / 100, intervalIndex);
    const intervalTotalInr = monthlyRentInr * monthsInStep;
    totalLeaseRentInr += intervalTotalInr;
    schedule.push({ intervalIndex, startMonth: start, endMonth: end, monthlyRentInr, intervalTotalInr });
    intervalIndex += 1;
  }
  return { valid: true, schedule, totalLeaseRentInr };
}

export function securityDepositCalculation(
  monthlyRentInr: number,
  depositMonths: number,
): CalculationResult & { refundable?: true } {
  if (!validNumbers([monthlyRentInr]) || !Number.isFinite(depositMonths) || depositMonths < 0 || depositMonths > 60) {
    return bad('Provide positive monthly rent and deposit months from 0 to 60.');
  }
  const result = ok(monthlyRentInr * depositMonths);
  return result.valid ? { ...result, refundable: true } : result;
}

export function rentFreePeriodSavings(monthlyRentInr: number, rentFreeMonths: number): CalculationResult {
  if (!validNumbers([monthlyRentInr]) || !Number.isFinite(rentFreeMonths) || rentFreeMonths < 0 || rentFreeMonths > 24) {
    return bad('Provide positive monthly rent and rent-free months from 0 to 24.');
  }
  return ok(monthlyRentInr * rentFreeMonths);
}

export function propertyAcquisitionCost(
  agreementValueInr: number,
  stampDutyPercent: number,
  registrationInr: number,
  legalAndOtherInr: number,
  brokerageInr: number,
): CalculationResult & { stampDutyInr?: number } {
  if (
    !validNumbers([agreementValueInr]) ||
    !Number.isFinite(stampDutyPercent) || stampDutyPercent < 0 || stampDutyPercent > 30 ||
    !validNumbers([registrationInr, legalAndOtherInr, brokerageInr], true)
  ) {
    return bad('Provide positive agreement value, stamp duty % (0-30), and nonnegative registration/legal/brokerage.');
  }
  const stampDutyInr = (agreementValueInr * stampDutyPercent) / 100;
  const result = ok(agreementValueInr + stampDutyInr + registrationInr + legalAndOtherInr + brokerageInr);
  return result.valid ? { ...result, stampDutyInr } : result;
}

export function investmentPaybackPeriod(allInAcquisitionCostInr: number, annualNetCashFlowInr: number): CalculationResult {
  if (!validNumbers([allInAcquisitionCostInr, annualNetCashFlowInr])) {
    return bad('Acquisition cost and annual net cash flow must both be positive to compute payback period.');
  }
  return ok(allInAcquisitionCostInr / annualNetCashFlowInr);
}

export function emiAndFinancingScenario(
  principalInr: number,
  annualInterestRatePercent: number,
  tenureMonths: number,
): { valid: true; monthlyEmiInr: number; totalPayableInr: number; totalInterestInr: number } | { valid: false; reason: string } {
  if (
    !validNumbers([principalInr]) ||
    !Number.isFinite(annualInterestRatePercent) || annualInterestRatePercent < 0 || annualInterestRatePercent > 50 ||
    !Number.isSafeInteger(tenureMonths) || tenureMonths < 1 || tenureMonths > 480
  ) {
    return { valid: false, reason: 'Provide positive principal, interest rate (0-50%), and tenure months (1-480).' };
  }
  if (annualInterestRatePercent === 0) {
    const monthlyEmiInr = principalInr / tenureMonths;
    return { valid: true, monthlyEmiInr, totalPayableInr: principalInr, totalInterestInr: 0 };
  }
  const monthlyRate = annualInterestRatePercent / 12 / 100;
  const factor = Math.pow(1 + monthlyRate, tenureMonths);
  const monthlyEmiInr = (principalInr * monthlyRate * factor) / (factor - 1);
  const totalPayableInr = monthlyEmiInr * tenureMonths;
  return { valid: true, monthlyEmiInr, totalPayableInr, totalInterestInr: totalPayableInr - principalInr };
}

export function leaseVsPurchaseComparison(input: {
  totalLeaseOccupancyCostInr: number;
  allInAcquisitionCostInr: number;
  totalInterestPaidInr: number;
  ownershipMaintenanceOverHorizonInr: number;
  estimatedResaleValueInr: number;
}): { valid: true; netPurchaseOutflowInr: number; leaseMinusPurchaseDifferenceInr: number } | { valid: false; reason: string } {
  const { totalLeaseOccupancyCostInr, allInAcquisitionCostInr, totalInterestPaidInr, ownershipMaintenanceOverHorizonInr, estimatedResaleValueInr } = input;
  if (!validNumbers([totalLeaseOccupancyCostInr, allInAcquisitionCostInr, totalInterestPaidInr, ownershipMaintenanceOverHorizonInr, estimatedResaleValueInr], true)) {
    return { valid: false, reason: 'All lease vs purchase inputs must be nonnegative numbers.' };
  }
  const netPurchaseOutflowInr = allInAcquisitionCostInr + totalInterestPaidInr + ownershipMaintenanceOverHorizonInr - estimatedResaleValueInr;
  return {
    valid: true,
    netPurchaseOutflowInr,
    leaseMinusPurchaseDifferenceInr: totalLeaseOccupancyCostInr - netPurchaseOutflowInr,
  };
}

export function preLeasedInvestmentAnalysis(input: {
  monthlyRentInr: number;
  allInAcquisitionCostInr: number;
  monthlyMaintenanceInr: number;
  annualOtherExpensesInr: number;
  annualVacancyMonths?: number;
}): { valid: true; grossYieldPercent: number; netYieldPercent: number; paybackYears: number | null } | { valid: false; reason: string } {
  const gross = annualGrossRentalYield(input.monthlyRentInr, input.allInAcquisitionCostInr);
  if (!gross.valid) return { valid: false, reason: gross.reason };
  const net = annualNetRentalYield(
    input.monthlyRentInr,
    input.allInAcquisitionCostInr,
    input.monthlyMaintenanceInr,
    input.annualOtherExpensesInr,
    input.annualVacancyMonths ?? 0,
  );
  if (!net.valid) return { valid: false, reason: net.reason };
  const annualNetCashFlow = (net.value / 100) * input.allInAcquisitionCostInr;
  const payback = annualNetCashFlow > 0 ? input.allInAcquisitionCostInr / annualNetCashFlow : null;
  return { valid: true, grossYieldPercent: gross.value, netYieldPercent: net.value, paybackYears: payback };
}

export function coworkingVsConventionalComparison(input: {
  seats: number;
  coworkingPerSeatMonthlyInr: number;
  conventionalMonthlyRentInr: number;
  conventionalMonthlyMaintenanceInr: number;
  conventionalMonthlyUtilitiesInr: number;
  conventionalFitOutAmortizedMonthlyInr: number;
}): { valid: true; coworkingMonthlyTotalInr: number; conventionalMonthlyTotalInr: number; monthlySavingsWithCoworkingInr: number } | { valid: false; reason: string } {
  const {
    seats, coworkingPerSeatMonthlyInr, conventionalMonthlyRentInr,
    conventionalMonthlyMaintenanceInr, conventionalMonthlyUtilitiesInr, conventionalFitOutAmortizedMonthlyInr,
  } = input;
  if (
    !Number.isSafeInteger(seats) || seats < 1 || seats > 10000 ||
    !validNumbers([coworkingPerSeatMonthlyInr, conventionalMonthlyRentInr, conventionalMonthlyMaintenanceInr, conventionalMonthlyUtilitiesInr, conventionalFitOutAmortizedMonthlyInr], true)
  ) {
    return { valid: false, reason: 'Provide valid seat count (1-10000) and nonnegative monthly INR costs.' };
  }
  const coworkingMonthlyTotalInr = seats * coworkingPerSeatMonthlyInr;
  const conventionalMonthlyTotalInr = conventionalMonthlyRentInr + conventionalMonthlyMaintenanceInr + conventionalMonthlyUtilitiesInr + conventionalFitOutAmortizedMonthlyInr;
  return {
    valid: true,
    coworkingMonthlyTotalInr,
    conventionalMonthlyTotalInr,
    monthlySavingsWithCoworkingInr: conventionalMonthlyTotalInr - coworkingMonthlyTotalInr,
  };
}
