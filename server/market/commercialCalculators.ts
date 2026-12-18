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
  return ok((monthlyRentInr * (12 - annualVacancyMonths) - monthlyMaintenanceInr * 12 - annualOtherExpensesInr) * 100 / purchaseCostInr);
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
