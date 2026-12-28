export interface LeaseOutgoInput {
  monthlyRent: number;
  areaSqFt: number;
  depositMonths?: number;
  camPsf?: number;
  escalationPct?: number;
  gstPct?: number;
}

export interface LeaseOutgoResult {
  baseRent: number;
  camMonthly: number;
  subtotalBeforeGst: number;
  gstAmount: number;
  totalMonthlyOutgo: number;
  effectiveRatePsf: number;
  upfrontDeposit: number;
  year2MonthlyBaseRent: number;
}

export function calculateLeaseOutgo(input: LeaseOutgoInput): LeaseOutgoResult {
  const baseRent = Math.max(0, Number(input.monthlyRent) || 0);
  const areaSqFt = Math.max(0, Number(input.areaSqFt) || 0);
  const depositMonths = Math.max(0, Number(input.depositMonths ?? 6));
  const camPsf = Math.max(0, Number(input.camPsf ?? 12));
  const escalationPct = Math.max(0, Number(input.escalationPct ?? 5));
  const gstPct = Math.max(0, Number(input.gstPct ?? 18));

  const camMonthly = Math.round(areaSqFt * camPsf);
  const subtotalBeforeGst = baseRent + camMonthly;
  const gstAmount = Math.round(subtotalBeforeGst * (gstPct / 100));
  const totalMonthlyOutgo = subtotalBeforeGst + gstAmount;
  const effectiveRatePsf = areaSqFt > 0 ? Number((totalMonthlyOutgo / areaSqFt).toFixed(2)) : 0;
  const upfrontDeposit = Math.round(baseRent * depositMonths);
  const year2MonthlyBaseRent = Math.round(baseRent * (1 + escalationPct / 100));

  return {
    baseRent,
    camMonthly,
    subtotalBeforeGst,
    gstAmount,
    totalMonthlyOutgo,
    effectiveRatePsf,
    upfrontDeposit,
    year2MonthlyBaseRent,
  };
}

export interface InvestmentYieldInput {
  askingPrice: number;
  monthlyRent: number;
  stampDutyPct?: number;
}

export interface InvestmentYieldResult {
  annualRent: number;
  stampDutyAmount: number;
  totalAcquisitionCost: number;
  grossYieldPct: number;
  netEffectiveYieldPct: number;
  paybackYears: number;
}

export function calculateInvestmentYield(input: InvestmentYieldInput): InvestmentYieldResult {
  const askingPrice = Math.max(0, Number(input.askingPrice) || 0);
  const monthlyRent = Math.max(0, Number(input.monthlyRent) || 0);
  const stampDutyPct = Math.max(0, Number(input.stampDutyPct ?? 7));

  const annualRent = Math.round(monthlyRent * 12);
  const stampDutyAmount = Math.round(askingPrice * (stampDutyPct / 100));
  const totalAcquisitionCost = askingPrice + stampDutyAmount;

  const grossYieldPct =
    askingPrice > 0 ? Number(((annualRent / askingPrice) * 100).toFixed(2)) : 0;
  const netEffectiveYieldPct =
    totalAcquisitionCost > 0 ? Number(((annualRent / totalAcquisitionCost) * 100).toFixed(2)) : 0;
  const paybackYears =
    annualRent > 0 && totalAcquisitionCost > 0
      ? Number((totalAcquisitionCost / annualRent).toFixed(1))
      : 0;

  return {
    annualRent,
    stampDutyAmount,
    totalAcquisitionCost,
    grossYieldPct,
    netEffectiveYieldPct,
    paybackYears,
  };
}
