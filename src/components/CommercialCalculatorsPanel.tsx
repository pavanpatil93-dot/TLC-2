import React, { useMemo, useState } from 'react';
import {
  annualGrossRentalYield,
  annualNetRentalYield,
  brokerageAmount,
  builtUpPsf,
  carpetToBuiltUpLoading,
  coworkingVsConventionalComparison,
  emiAndFinancingScenario,
  investmentPaybackPeriod,
  leaseEscalationSchedule,
  leaseVsPurchaseComparison,
  occupancyCost,
  preLeasedInvestmentAnalysis,
  propertyAcquisitionCost,
  rentFreePeriodSavings,
  securityDepositCalculation,
} from '../../server/market/commercialCalculators';
import { formatIndianCurrencyFull } from '../utils/calculations';

type CalculatorId =
  | 'gross-yield'
  | 'net-yield'
  | 'built-up-psf'
  | 'loading'
  | 'escalation'
  | 'occupancy'
  | 'brokerage'
  | 'deposit'
  | 'rent-free'
  | 'acquisition'
  | 'payback'
  | 'emi'
  | 'lease-vs-buy'
  | 'pre-leased'
  | 'coworking';

const CALCULATORS: { id: CalculatorId; label: string }[] = [
  { id: 'gross-yield', label: '1. Gross Yield' },
  { id: 'net-yield', label: '2. Net Yield & ROI' },
  { id: 'built-up-psf', label: '3. Built-Up PSF' },
  { id: 'loading', label: '4. Carpet & Loading' },
  { id: 'escalation', label: '5. Escalation Schedule' },
  { id: 'occupancy', label: '6. Occupancy Cost' },
  { id: 'brokerage', label: '7. Brokerage' },
  { id: 'deposit', label: '8. Security Deposit' },
  { id: 'rent-free', label: '9. Rent-Free Savings' },
  { id: 'acquisition', label: '10. Acquisition Cost' },
  { id: 'payback', label: '11. Payback Period' },
  { id: 'emi', label: '12. EMI & Financing' },
  { id: 'lease-vs-buy', label: '13. Lease vs Purchase' },
  { id: 'pre-leased', label: '14. Pre-Leased Analysis' },
  { id: 'coworking', label: '15. Coworking vs Office' },
];

const num = (v: string) => (v.trim() === '' ? Number.NaN : Number(v));

export const CommercialCalculatorsPanel: React.FC = () => {
  const [active, setActive] = useState<CalculatorId>('gross-yield');

  // Shared numeric inputs
  const [monthlyRent, setMonthlyRent] = useState('150000');
  const [acquisitionCost, setAcquisitionCost] = useState('25000000');
  const [monthlyMaint, setMonthlyMaint] = useState('12000');
  const [annualOtherExp, setAnnualOtherExp] = useState('50000');
  const [vacancyMonths, setVacancyMonths] = useState('0');
  const [builtUpArea, setBuiltUpArea] = useState('1500');
  const [carpetArea, setCarpetArea] = useState('1050');
  const [escalationPct, setEscalationPct] = useState('15');
  const [intervalMonths, setIntervalMonths] = useState('36');
  const [leaseMonths, setLeaseMonths] = useState('60');
  const [parkingMonthly, setParkingMonthly] = useState('10000');
  const [otherMonthly, setOtherMonthly] = useState('0');
  const [depositMonths, setDepositMonths] = useState('6');
  const [fitOutOneTime, setFitOutOneTime] = useState('500000');
  const [brokerageMonths, setBrokerageMonths] = useState('1');
  const [brokeragePct, setBrokeragePct] = useState('2');
  const [rentFreeMonths, setRentFreeMonths] = useState('2');
  const [stampDutyPct, setStampDutyPct] = useState('6');
  const [registrationFee, setRegistrationFee] = useState('30000');
  const [legalFee, setLegalFee] = useState('50000');
  const [interestRate, setInterestRate] = useState('9.5');
  const [tenureMonths, setTenureMonths] = useState('120');
  const [totalInterestPaid, setTotalInterestPaid] = useState('0');
  const [resaleValue, setResaleValue] = useState('30000000');
  const [seats, setSeats] = useState('25');
  const [coworkingPerSeat, setCoworkingPerSeat] = useState('8500');
  const [utilitiesMonthly, setUtilitiesMonthly] = useState('20000');
  const [amortizedFitOut, setAmortizedFitOut] = useState('30000');

  const resetDefaults = () => {
    setMonthlyRent('150000');
    setAcquisitionCost('25000000');
    setMonthlyMaint('12000');
    setAnnualOtherExp('50000');
    setVacancyMonths('0');
    setBuiltUpArea('1500');
    setCarpetArea('1050');
    setEscalationPct('15');
    setIntervalMonths('36');
    setLeaseMonths('60');
    setParkingMonthly('10000');
    setOtherMonthly('0');
    setDepositMonths('6');
    setFitOutOneTime('500000');
    setBrokerageMonths('1');
    setBrokeragePct('2');
    setRentFreeMonths('2');
    setStampDutyPct('6');
    setRegistrationFee('30000');
    setLegalFee('50000');
    setInterestRate('9.5');
    setTenureMonths('120');
    setTotalInterestPaid('0');
    setResaleValue('30000000');
    setSeats('25');
    setCoworkingPerSeat('8500');
    setUtilitiesMonthly('20000');
    setAmortizedFitOut('30000');
  };

  type BreakdownRow = { label: string; value: string; tone?: 'neutral' | 'accent' | 'positive' };
  type OutputState =
    | {
        ok: true;
        primary: string;
        detail: string;
        breakdown?: BreakdownRow[];
        verdict?: string;
      }
    | { ok: false; error: string };

  const output: OutputState = useMemo(() => {
    switch (active) {
      case 'gross-yield': {
        const res = annualGrossRentalYield(num(monthlyRent), num(acquisitionCost));
        return res.valid
          ? { ok: true, primary: `${res.value.toFixed(2)}% p.a.`, detail: 'Formula: (Monthly Rent × 12) / All-in Acquisition Cost × 100' }
          : { ok: false, error: res.reason };
      }
      case 'net-yield': {
        const res = annualNetRentalYield(num(monthlyRent), num(acquisitionCost), num(monthlyMaint), num(annualOtherExp), num(vacancyMonths));
        return res.valid
          ? { ok: true, primary: `${res.value.toFixed(2)}% p.a.`, detail: res.value < 0 ? 'Negative net yield: expenses/vacancy exceed gross rent.' : 'Net of maintenance, other expenses & vacancy.' }
          : { ok: false, error: res.reason };
      }
      case 'built-up-psf': {
        const res = builtUpPsf(num(monthlyRent), num(builtUpArea));
        return res.valid
          ? { ok: true, primary: `${formatIndianCurrencyFull(Math.round(res.value))} / sq.ft`, detail: 'Computed on verified built-up area.' }
          : { ok: false, error: res.reason };
      }
      case 'loading': {
        const res = carpetToBuiltUpLoading(num(carpetArea), num(builtUpArea));
        return res.valid
          ? { ok: true, primary: `${res.loadingPercent.toFixed(1)}% loading`, detail: `Carpet Efficiency: ${res.efficiencyPercent.toFixed(1)}%` }
          : { ok: false, error: res.reason };
      }
      case 'escalation': {
        const res = leaseEscalationSchedule(num(monthlyRent), num(escalationPct), num(intervalMonths), num(leaseMonths));
        return res.valid
          ? { ok: true, primary: formatIndianCurrencyFull(Math.round(res.totalLeaseRentInr)), detail: `${res.schedule.length} escalation interval(s) over ${leaseMonths} months.` }
          : { ok: false, error: res.reason };
      }
      case 'occupancy': {
        const rentVal = num(monthlyRent);
        const maintVal = num(monthlyMaint);
        const parkVal = num(parkingMonthly);
        const otherVal = num(otherMonthly);
        const monthsVal = num(leaseMonths);
        const depMonthsVal = num(depositMonths);
        const fitOutVal = num(fitOutOneTime);
        const brokMonthsVal = num(brokerageMonths);

        if (!Number.isFinite(depMonthsVal) || depMonthsVal < 0 || !Number.isFinite(brokMonthsVal) || brokMonthsVal < 0) {
          return { ok: false, error: 'Deposit months and brokerage months must be nonnegative numbers.' };
        }
        const dep = rentVal * depMonthsVal;
        const brok = rentVal * brokMonthsVal;
        const res = occupancyCost({
          monthlyRentInr: rentVal,
          monthlyMaintenanceInr: maintVal,
          monthlyParkingInr: parkVal,
          monthlyOtherChargesInr: otherVal,
          refundableDepositInr: Number.isFinite(dep) ? dep : 0,
          oneTimeFitOutInr: fitOutVal,
          brokerageInr: Number.isFinite(brok) ? brok : 0,
          leaseMonths: monthsVal,
        });
        if (!res.valid) return { ok: false, error: res.reason };

        const monthlyRecurring = rentVal + maintVal + parkVal + otherVal;
        const totalRecurring = monthlyRecurring * monthsVal;
        const oneTimeNonRefundable = fitOutVal + brok;
        const effectiveMonthly = res.value / monthsVal;
        const builtUpVal = num(builtUpArea);
        const effectivePsf = Number.isFinite(builtUpVal) && builtUpVal > 0 ? effectiveMonthly / builtUpVal : null;

        const breakdown: BreakdownRow[] = [
          { label: 'Monthly Recurring (Rent + Maint + Parking + Other)', value: `${formatIndianCurrencyFull(Math.round(monthlyRecurring))} / mo` },
          { label: `Total Recurring (${monthsVal} months)`, value: formatIndianCurrencyFull(Math.round(totalRecurring)) },
          { label: 'One-Time Costs (Fit-Out + Brokerage)', value: formatIndianCurrencyFull(Math.round(oneTimeNonRefundable)) },
          { label: 'Effective Monthly Occupancy Cost', value: `${formatIndianCurrencyFull(Math.round(effectiveMonthly))} / mo`, tone: 'accent' },
          ...(effectivePsf !== null
            ? [{ label: 'Effective Cost / Built-Up sq.ft', value: `${formatIndianCurrencyFull(Math.round(effectivePsf))} / sq.ft/mo` }]
            : []),
          {
            label: `Refundable Security Deposit (${depMonthsVal}m, Excluded)`,
            value: formatIndianCurrencyFull(Math.round(res.refundableDepositExcluded ?? 0)),
            tone: 'positive',
          },
        ];

        return {
          ok: true,
          primary: formatIndianCurrencyFull(Math.round(res.value)),
          detail: `Total non-refundable occupancy cost over ${monthsVal} months (excludes refundable security deposit).`,
          breakdown,
        };
      }
      case 'brokerage': {
        const res = brokerageAmount(num(acquisitionCost), num(brokeragePct));
        return res.valid
          ? { ok: true, primary: formatIndianCurrencyFull(Math.round(res.value)), detail: 'Excludes applicable GST (18%).' }
          : { ok: false, error: res.reason };
      }
      case 'deposit': {
        const res = securityDepositCalculation(num(monthlyRent), num(depositMonths));
        return res.valid
          ? { ok: true, primary: formatIndianCurrencyFull(Math.round(res.value)), detail: 'Refundable security deposit (not an expenditure).' }
          : { ok: false, error: res.reason };
      }
      case 'rent-free': {
        const res = rentFreePeriodSavings(num(monthlyRent), num(rentFreeMonths));
        return res.valid
          ? { ok: true, primary: formatIndianCurrencyFull(Math.round(res.value)), detail: `Savings over ${rentFreeMonths} rent-free month(s).` }
          : { ok: false, error: res.reason };
      }
      case 'acquisition': {
        const brok = (num(acquisitionCost) * num(brokeragePct)) / 100;
        const res = propertyAcquisitionCost(num(acquisitionCost), num(stampDutyPct), num(registrationFee), num(legalFee), Number.isFinite(brok) ? brok : 0);
        return res.valid
          ? { ok: true, primary: formatIndianCurrencyFull(Math.round(res.value)), detail: `Includes stamp duty of ${formatIndianCurrencyFull(Math.round(res.stampDutyInr ?? 0))}.` }
          : { ok: false, error: res.reason };
      }
      case 'payback': {
        const annualNet = (num(monthlyRent) - num(monthlyMaint)) * 12 - num(annualOtherExp);
        const res = investmentPaybackPeriod(num(acquisitionCost), annualNet);
        return res.valid
          ? { ok: true, primary: `${res.value.toFixed(1)} years`, detail: `Based on annual net cash flow of ${formatIndianCurrencyFull(Math.round(annualNet))}.` }
          : { ok: false, error: res.reason };
      }
      case 'emi': {
        const res = emiAndFinancingScenario(num(acquisitionCost), num(interestRate), num(tenureMonths));
        return res.valid
          ? { ok: true, primary: `${formatIndianCurrencyFull(Math.round(res.monthlyEmiInr))} / mo`, detail: `Total Interest: ${formatIndianCurrencyFull(Math.round(res.totalInterestInr))}` }
          : { ok: false, error: res.reason };
      }
      case 'lease-vs-buy': {
        const rentVal = num(monthlyRent);
        const maintVal = num(monthlyMaint);
        const parkVal = num(parkingMonthly);
        const otherVal = num(otherMonthly);
        const monthsVal = num(leaseMonths);
        const escVal = num(escalationPct);
        const intervalVal = num(intervalMonths);
        const fitOutVal = num(fitOutOneTime);
        const brokMonthsVal = num(brokerageMonths);
        const depMonthsVal = num(depositMonths);
        const acqVal = num(acquisitionCost);
        const interestVal = num(totalInterestPaid);
        const resaleVal = num(resaleValue);

        if (
          !Number.isSafeInteger(monthsVal) || monthsVal < 1 || monthsVal > 600 ||
          !Number.isFinite(parkVal) || parkVal < 0 ||
          !Number.isFinite(otherVal) || otherVal < 0 ||
          !Number.isFinite(fitOutVal) || fitOutVal < 0 ||
          !Number.isFinite(brokMonthsVal) || brokMonthsVal < 0 ||
          !Number.isFinite(depMonthsVal) || depMonthsVal < 0 ||
          !Number.isFinite(maintVal) || maintVal < 0
        ) {
          return { ok: false, error: 'Provide valid lease duration (1-600 months) and nonnegative cost inputs.' };
        }

        const rentSchedule = leaseEscalationSchedule(rentVal, escVal, intervalVal, monthsVal);
        if (!rentSchedule.valid) {
          return { ok: false, error: rentSchedule.reason };
        }

        const leaseRecurringCharges = (maintVal + parkVal + otherVal) * monthsVal;
        const leaseBrokerage = rentVal * brokMonthsVal;
        const totalLease = rentSchedule.totalLeaseRentInr + leaseRecurringCharges + fitOutVal + leaseBrokerage;
        const refundableDeposit = rentVal * depMonthsVal;
        const ownershipMaint = maintVal * monthsVal;

        const res = leaseVsPurchaseComparison({
          totalLeaseOccupancyCostInr: totalLease,
          allInAcquisitionCostInr: acqVal,
          totalInterestPaidInr: interestVal,
          ownershipMaintenanceOverHorizonInr: ownershipMaint,
          estimatedResaleValueInr: resaleVal,
        });
        if (!res.valid) return { ok: false, error: res.reason };

        const diff = res.leaseMinusPurchaseDifferenceInr;
        const absDiff = formatIndianCurrencyFull(Math.round(Math.abs(diff)));
        const verdict =
          Math.round(diff) > 0
            ? `Buying has lower net outflow by ${absDiff} over ${monthsVal} months (at supplied resale value).`
            : Math.round(diff) < 0
              ? `Leasing has lower net outflow by ${absDiff} over ${monthsVal} months (at supplied resale value).`
              : `Lease and purchase net outflows break even over ${monthsVal} months.`;

        const breakdown: BreakdownRow[] = [
          { label: `Lease: Escalated Base Rent (${monthsVal}m)`, value: formatIndianCurrencyFull(Math.round(rentSchedule.totalLeaseRentInr)) },
          { label: 'Lease: Maint + Parking + Other + Fit-Out + Brokerage', value: formatIndianCurrencyFull(Math.round(leaseRecurringCharges + fitOutVal + leaseBrokerage)) },
          { label: 'Total Lease Occupancy Cost', value: formatIndianCurrencyFull(Math.round(totalLease)), tone: 'accent' },
          { label: 'Purchase: Acquisition + Interest + Ownership Maint', value: formatIndianCurrencyFull(Math.round(acqVal + interestVal + ownershipMaint)) },
          { label: 'Purchase: Less Estimated Resale Value', value: `- ${formatIndianCurrencyFull(Math.round(resaleVal))}` },
          { label: 'Net Purchase Outflow', value: formatIndianCurrencyFull(Math.round(res.netPurchaseOutflowInr)), tone: 'accent' },
          { label: `Refundable Deposit (${depMonthsVal}m, Excluded)`, value: formatIndianCurrencyFull(Math.round(refundableDeposit)), tone: 'positive' },
        ];

        return {
          ok: true,
          primary: `${formatIndianCurrencyFull(Math.round(totalLease))} Lease vs ${formatIndianCurrencyFull(Math.round(res.netPurchaseOutflowInr))} Net Buy`,
          detail: `Lease minus Purchase difference: ${diff >= 0 ? '+' : '-'}${absDiff}`,
          breakdown,
          verdict,
        };
      }
      case 'pre-leased': {
        const res = preLeasedInvestmentAnalysis({
          monthlyRentInr: num(monthlyRent),
          allInAcquisitionCostInr: num(acquisitionCost),
          monthlyMaintenanceInr: num(monthlyMaint),
          annualOtherExpensesInr: num(annualOtherExp),
          annualVacancyMonths: num(vacancyMonths),
        });
        return res.valid
          ? { ok: true, primary: `${res.grossYieldPercent.toFixed(2)}% Gross / ${res.netYieldPercent.toFixed(2)}% Net`, detail: res.paybackYears ? `Payback: ${res.paybackYears.toFixed(1)} years` : 'No positive payback.' }
          : { ok: false, error: res.reason };
      }
      case 'coworking': {
        const res = coworkingVsConventionalComparison({
          seats: num(seats),
          coworkingPerSeatMonthlyInr: num(coworkingPerSeat),
          conventionalMonthlyRentInr: num(monthlyRent),
          conventionalMonthlyMaintenanceInr: num(monthlyMaint),
          conventionalMonthlyUtilitiesInr: num(utilitiesMonthly),
          conventionalFitOutAmortizedMonthlyInr: num(amortizedFitOut),
        });
        return res.valid
          ? { ok: true, primary: `${formatIndianCurrencyFull(Math.round(res.coworkingMonthlyTotalInr))} vs ${formatIndianCurrencyFull(Math.round(res.conventionalMonthlyTotalInr))}`, detail: `Monthly coworking delta: ${formatIndianCurrencyFull(Math.round(res.monthlySavingsWithCoworkingInr))}` }
          : { ok: false, error: res.reason };
      }
    }
  }, [
    active, monthlyRent, acquisitionCost, monthlyMaint, annualOtherExp, vacancyMonths,
    builtUpArea, carpetArea, escalationPct, intervalMonths, leaseMonths, parkingMonthly,
    otherMonthly, depositMonths, fitOutOneTime, brokerageMonths, brokeragePct, rentFreeMonths,
    stampDutyPct, registrationFee, legalFee, interestRate, tenureMonths, totalInterestPaid,
    resaleValue, seats, coworkingPerSeat, utilitiesMonthly, amortizedFitOut,
  ]);

  const field = (label: string, value: string, onChange: (v: string) => void) => (
    <label className="block space-y-1">
      <span className="text-[11px] font-medium text-[#646D72] dark:text-[#9CA3AF]">{label}</span>
      <input
        type="number"
        min="0"
        step="any"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full min-h-11 rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#121619] px-3 py-2 text-xs font-mono-num text-[#202629] dark:text-[#F5F5F2] focus-visible:outline-2 focus-visible:outline-[#E96932]"
      />
    </label>
  );

  const renderContextualFields = () => {
    switch (active) {
      case 'net-yield':
      case 'pre-leased':
        return (
          <>
            {field('Annual Other Expenses (INR)', annualOtherExp, setAnnualOtherExp)}
            {field('Annual Vacancy (Months, 0-12)', vacancyMonths, setVacancyMonths)}
          </>
        );
      case 'escalation':
        return field('Escalation Interval (Months)', intervalMonths, setIntervalMonths);
      case 'occupancy':
        return (
          <>
            {field('Monthly Parking (INR)', parkingMonthly, setParkingMonthly)}
            {field('Other Monthly Charges (INR)', otherMonthly, setOtherMonthly)}
            {field('One-Time Fit-Out (INR)', fitOutOneTime, setFitOutOneTime)}
            {field('Brokerage (Months of Rent)', brokerageMonths, setBrokerageMonths)}
            {field('Security Deposit (Months)', depositMonths, setDepositMonths)}
          </>
        );
      case 'brokerage':
        return field('Brokerage (%)', brokeragePct, setBrokeragePct);
      case 'deposit':
        return field('Security Deposit (Months)', depositMonths, setDepositMonths);
      case 'rent-free':
        return field('Rent-Free Period (Months)', rentFreeMonths, setRentFreeMonths);
      case 'acquisition':
        return (
          <>
            {field('Stamp Duty (%)', stampDutyPct, setStampDutyPct)}
            {field('Registration Fee (INR)', registrationFee, setRegistrationFee)}
            {field('Legal & Other Fee (INR)', legalFee, setLegalFee)}
            {field('Brokerage (%)', brokeragePct, setBrokeragePct)}
          </>
        );
      case 'payback':
        return field('Annual Other Expenses (INR)', annualOtherExp, setAnnualOtherExp);
      case 'emi':
        return field('Loan Tenure (Months)', tenureMonths, setTenureMonths);
      case 'lease-vs-buy':
        return (
          <>
            {field('Estimated Resale Value (INR)', resaleValue, setResaleValue)}
            {field('Total Interest Paid over Horizon (INR)', totalInterestPaid, setTotalInterestPaid)}
            {field('Escalation Interval (Months)', intervalMonths, setIntervalMonths)}
            {field('Monthly Parking (INR)', parkingMonthly, setParkingMonthly)}
            {field('Other Monthly Charges (INR)', otherMonthly, setOtherMonthly)}
            {field('One-Time Fit-Out (INR)', fitOutOneTime, setFitOutOneTime)}
            {field('Brokerage (Months of Rent)', brokerageMonths, setBrokerageMonths)}
            {field('Security Deposit (Months)', depositMonths, setDepositMonths)}
          </>
        );
      case 'coworking':
        return (
          <>
            {field('Seat Count', seats, setSeats)}
            {field('Coworking / Seat / Mo (INR)', coworkingPerSeat, setCoworkingPerSeat)}
            {field('Conventional Utilities / Mo (INR)', utilitiesMonthly, setUtilitiesMonthly)}
            {field('Amortized Fit-Out / Mo (INR)', amortizedFitOut, setAmortizedFitOut)}
          </>
        );
      default:
        return null;
    }
  };

  const contextualFields = renderContextualFields();

  return (
    <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#F0EDE7] dark:border-[#232A30]">
        <div>
          <h2 className="text-base font-semibold text-[#202629] dark:text-[#F5F5F2]">Commercial Real Estate Calculators (15 Tools)</h2>
          <p className="text-xs text-[#646D72] dark:text-[#9CA3AF]">Indian currency formatting, transparent formulas, no fabricated assumptions.</p>
        </div>
        <button
          type="button"
          onClick={resetDefaults}
          className="min-h-11 px-3 rounded-lg border border-[#E6E3DD] dark:border-[#272E34] text-xs font-medium text-[#202629] dark:text-[#F5F5F2] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E96932]"
        >
          Reset Inputs
        </button>
      </div>

      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Commercial calculators">
        {CALCULATORS.map((calc) => (
          <button
            key={calc.id}
            type="button"
            role="tab"
            aria-selected={active === calc.id}
            onClick={() => setActive(calc.id)}
            className={`min-h-11 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E96932] ${
              active === calc.id
                ? 'bg-[#B84514] text-white'
                : 'bg-[#F4F2EE] dark:bg-[#121619] text-[#202629] dark:text-[#D1D5DB] hover:bg-[#EAE6DF] dark:hover:bg-[#20272C]'
            }`}
          >
            {calc.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {field('Monthly Rent / Amount (INR)', monthlyRent, setMonthlyRent)}
        {field('Acquisition / Sale Value (INR)', acquisitionCost, setAcquisitionCost)}
        {field('Monthly Maintenance (INR)', monthlyMaint, setMonthlyMaint)}
        {field('Built-Up Area (sq.ft)', builtUpArea, setBuiltUpArea)}
        {field('Carpet Area (sq.ft)', carpetArea, setCarpetArea)}
        {field('Lease Months', leaseMonths, setLeaseMonths)}
        {field('Escalation %', escalationPct, setEscalationPct)}
        {field('Interest Rate % p.a.', interestRate, setInterestRate)}
      </div>

      {contextualFields && (
        <div className="pt-2 border-t border-[#F0EDE7] dark:border-[#232A30] space-y-2">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-[#646D72] dark:text-[#9CA3AF]">
            Tool-Specific Parameters ({CALCULATORS.find((c) => c.id === active)?.label})
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {contextualFields}
          </div>
        </div>
      )}

      <div className="rounded-xl bg-[#FAF8F5] dark:bg-[#121619] border border-[#E6E3DD] dark:border-[#272E34] p-4 space-y-3">
        {output.ok ? (
          <>
            <div className="space-y-1">
              <div className="text-xs font-medium text-[#646D72] dark:text-[#9CA3AF]">Calculated Result</div>
              <div className="text-xl font-bold font-mono-num text-[#202629] dark:text-[#F5F5F2]">{output.primary}</div>
              <div className="text-xs text-[#646D72] dark:text-[#9CA3AF]">{output.detail}</div>
            </div>
            {output.verdict && (
              <div className="rounded-lg border border-[#FED7AA] dark:border-[#4A321F] bg-[#FFF7ED] dark:bg-[#231B14] px-3 py-2 text-xs font-medium text-[#9A3412] dark:text-[#FDBA74]">
                {output.verdict}
              </div>
            )}
            {output.breakdown && output.breakdown.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-[#E6E3DD] dark:border-[#272E34]">
                {output.breakdown.map((row) => (
                  <div
                    key={row.label}
                    className="flex items-center justify-between gap-2 rounded-lg bg-white dark:bg-[#171C20] border border-[#E6E3DD] dark:border-[#272E34] px-3 py-2 text-xs"
                  >
                    <span className="text-[#646D72] dark:text-[#9CA3AF]">{row.label}</span>
                    <span
                      className={`font-mono-num font-semibold shrink-0 ${
                        row.tone === 'positive'
                          ? 'text-[#16A34A]'
                          : row.tone === 'accent'
                            ? 'text-[#B84514] dark:text-[#F48A5D]'
                            : 'text-[#202629] dark:text-[#F5F5F2]'
                      }`}
                    >
                      {row.value}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </>
        ) : (
          <div role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">{output.error}</div>
        )}
      </div>
    </section>
  );
};
