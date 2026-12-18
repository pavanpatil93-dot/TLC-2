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
  const [brokeragePct, setBrokeragePct] = useState('2');
  const [rentFreeMonths, setRentFreeMonths] = useState('2');
  const [stampDutyPct, setStampDutyPct] = useState('6');
  const [registrationFee, setRegistrationFee] = useState('30000');
  const [legalFee, setLegalFee] = useState('50000');
  const [interestRate, setInterestRate] = useState('9.5');
  const [tenureMonths, setTenureMonths] = useState('120');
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
    setBrokeragePct('2');
    setRentFreeMonths('2');
    setStampDutyPct('6');
    setRegistrationFee('30000');
    setLegalFee('50000');
    setInterestRate('9.5');
    setTenureMonths('120');
    setResaleValue('30000000');
    setSeats('25');
    setCoworkingPerSeat('8500');
    setUtilitiesMonthly('20000');
    setAmortizedFitOut('30000');
  };

  const output = useMemo(() => {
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
        const dep = num(monthlyRent) * num(depositMonths);
        const brok = num(monthlyRent) * 1;
        const res = occupancyCost({
          monthlyRentInr: num(monthlyRent),
          monthlyMaintenanceInr: num(monthlyMaint),
          monthlyParkingInr: num(parkingMonthly),
          monthlyOtherChargesInr: num(otherMonthly),
          refundableDepositInr: Number.isFinite(dep) ? dep : 0,
          oneTimeFitOutInr: num(fitOutOneTime),
          brokerageInr: Number.isFinite(brok) ? brok : 0,
          leaseMonths: num(leaseMonths),
        });
        return res.valid
          ? { ok: true, primary: formatIndianCurrencyFull(Math.round(res.value)), detail: `Excludes refundable security deposit of ${formatIndianCurrencyFull(Math.round(res.refundableDepositExcluded ?? 0))}.` }
          : { ok: false, error: res.reason };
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
        const totalLease = (num(monthlyRent) + num(monthlyMaint)) * num(leaseMonths);
        const res = leaseVsPurchaseComparison({
          totalLeaseOccupancyCostInr: totalLease,
          allInAcquisitionCostInr: num(acquisitionCost),
          totalInterestPaidInr: 0,
          ownershipMaintenanceOverHorizonInr: num(monthlyMaint) * num(leaseMonths),
          estimatedResaleValueInr: num(resaleValue),
        });
        return res.valid
          ? { ok: true, primary: formatIndianCurrencyFull(Math.round(res.netPurchaseOutflowInr)), detail: `Lease minus Purchase difference: ${formatIndianCurrencyFull(Math.round(res.leaseMinusPurchaseDifferenceInr))}` }
          : { ok: false, error: res.reason };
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
    otherMonthly, depositMonths, fitOutOneTime, brokeragePct, rentFreeMonths, stampDutyPct,
    registrationFee, legalFee, interestRate, tenureMonths, resaleValue, seats, coworkingPerSeat,
    utilitiesMonthly, amortizedFitOut,
  ]);

  const field = (label: string, value: string, onChange: (v: string) => void) => (
    <label className="block space-y-1">
      <span className="text-[11px] font-medium text-[#646D72] dark:text-[#9CA3AF]">{label}</span>
      <input
        type="number"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full min-h-10 rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#121619] px-3 py-1.5 text-xs text-[#202629] dark:text-[#F5F5F2]"
      />
    </label>
  );

  return (
    <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#F0EDE7] dark:border-[#232A30]">
        <div>
          <h2 className="text-base font-semibold text-[#202629] dark:text-[#F5F5F2]">Commercial Real Estate Calculators (15 Tools)</h2>
          <p className="text-xs text-[#646D72]">Indian currency formatting, transparent formulas, no fabricated assumptions.</p>
        </div>
        <button
          type="button"
          onClick={resetDefaults}
          className="min-h-9 px-3 rounded-lg border border-[#E6E3DD] dark:border-[#272E34] text-xs font-medium text-[#202629] dark:text-[#F5F5F2] hover:bg-[#F4F2EE]"
        >
          Reset Inputs
        </button>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {CALCULATORS.map((calc) => (
          <button
            key={calc.id}
            type="button"
            onClick={() => setActive(calc.id)}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              active === calc.id
                ? 'bg-[#FF6B00] text-white'
                : 'bg-[#F4F2EE] dark:bg-[#121619] text-[#202629] dark:text-[#D1D5DB] hover:bg-[#EAE6DF]'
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

      <div className="rounded-xl bg-[#FAF8F5] dark:bg-[#121619] border border-[#E6E3DD] dark:border-[#272E34] p-4">
        {output.ok ? (
          <div className="space-y-1">
            <div className="text-xs font-medium text-[#646D72]">Calculated Result</div>
            <div className="text-xl font-bold text-[#202629] dark:text-[#F5F5F2]">{output.primary}</div>
            <div className="text-xs text-[#646D72]">{output.detail}</div>
          </div>
        ) : (
          <div className="text-xs font-medium text-red-600">{output.error}</div>
        )}
      </div>
    </section>
  );
};
