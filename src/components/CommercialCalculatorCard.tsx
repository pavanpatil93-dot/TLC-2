import React, { useMemo, useState } from 'react';
import { Calculator, ChevronDown, ChevronUp } from 'lucide-react';
import {
  calculateInvestmentYield,
  calculateLeaseOutgo,
} from '../utils/commercialCalculator';

export interface CommercialCalculatorCardProps {
  defaultMode?: 'lease' | 'investment';
  initialAreaSqFt?: number;
  initialMonthlyRent?: number;
  initialAskingPrice?: number;
  defaultOpen?: boolean;
}

const fmtInr = (n: number): string => {
  if (!Number.isFinite(n) || n <= 0) return '₹0';
  if (n >= 10_000_000) return `₹${(n / 10_000_000).toFixed(2)} Cr`;
  if (n >= 100_000) return `₹${(n / 100_000).toFixed(2)} Lac`;
  return `₹${Math.round(n).toLocaleString('en-IN')}`;
};

export const CommercialCalculatorCard: React.FC<CommercialCalculatorCardProps> = ({
  defaultMode = 'lease',
  initialAreaSqFt = 1500,
  initialMonthlyRent = 150000,
  initialAskingPrice = 25000000,
  defaultOpen = true,
}) => {
  const [open, setOpen] = useState(defaultOpen);
  const [mode, setMode] = useState<'lease' | 'investment'>(defaultMode);

  // Lease inputs
  const [areaSqFt, setAreaSqFt] = useState(initialAreaSqFt);
  const [monthlyRent, setMonthlyRent] = useState(initialMonthlyRent);
  const [depositMonths, setDepositMonths] = useState(6);
  const [camPsf, setCamPsf] = useState(12);
  const [escalationPct, setEscalationPct] = useState(5);
  const [gstPct, setGstPct] = useState(18);

  // Investment inputs
  const [askingPrice, setAskingPrice] = useState(initialAskingPrice);
  const [stampDutyPct, setStampDutyPct] = useState(7);

  const leaseRes = useMemo(
    () =>
      calculateLeaseOutgo({
        monthlyRent,
        areaSqFt,
        depositMonths,
        camPsf,
        escalationPct,
        gstPct,
      }),
    [monthlyRent, areaSqFt, depositMonths, camPsf, escalationPct, gstPct]
  );

  const investRes = useMemo(
    () =>
      calculateInvestmentYield({
        askingPrice,
        monthlyRent,
        stampDutyPct,
      }),
    [askingPrice, monthlyRent, stampDutyPct]
  );

  const inputCls =
    'min-h-10 w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 text-sm font-mono-num text-[#202629] dark:text-[#F5F5F2] focus:outline-2 focus:outline-[#E96932]';

  return (
    <section
      aria-label="Commercial Financial Calculator"
      className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] overflow-hidden"
    >
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full px-4 py-3.5 flex items-center justify-between gap-2 text-left hover:bg-[#FAF9F6] dark:hover:bg-[#1C2227] transition-colors"
      >
        <div className="flex items-center gap-2">
          <Calculator className="w-4 h-4 text-[#E96932]" />
          <h2 className="text-sm sm:text-base font-bold text-[#202629] dark:text-[#F5F5F2]">
            Interactive Lease Outgo &amp; ROI Calculator
          </h2>
        </div>
        {open ? (
          <ChevronUp className="w-4 h-4 text-[#646D72]" />
        ) : (
          <ChevronDown className="w-4 h-4 text-[#646D72]" />
        )}
      </button>

      {open ? (
        <div className="px-4 pb-4 space-y-4 border-t border-[#E6E3DD] dark:border-[#272E34] pt-3">
          <div className="inline-flex rounded-xl border border-[#E6E3DD] dark:border-[#2F373D] p-1 bg-[#F8F7F4] dark:bg-[#121619]">
            <button
              type="button"
              onClick={() => setMode('lease')}
              className={`min-h-9 px-3 rounded-lg text-xs font-semibold transition-colors ${
                mode === 'lease'
                  ? 'bg-[#E96932] text-[#121619]'
                  : 'text-[#646D72] dark:text-[#9AA3A8]'
              }`}
            >
              Lease Outgo
            </button>
            <button
              type="button"
              onClick={() => setMode('investment')}
              className={`min-h-9 px-3 rounded-lg text-xs font-semibold transition-colors ${
                mode === 'investment'
                  ? 'bg-[#E96932] text-[#121619]'
                  : 'text-[#646D72] dark:text-[#9AA3A8]'
              }`}
            >
              Sale / Pre-Leased ROI
            </button>
          </div>

          {mode === 'lease' ? (
            <div className="space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                <label className="space-y-1">
                  <span className="font-semibold text-[#646D72]">Monthly Rent (₹)</span>
                  <input
                    type="number"
                    min={0}
                    inputMode="numeric"
                    value={monthlyRent}
                    onChange={(e) => setMonthlyRent(Number(e.target.value) || 0)}
                    className={inputCls}
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-[#646D72]">Area (sq.ft.)</span>
                  <input
                    type="number"
                    min={0}
                    inputMode="numeric"
                    value={areaSqFt}
                    onChange={(e) => setAreaSqFt(Number(e.target.value) || 0)}
                    className={inputCls}
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-[#646D72]">Deposit (Months)</span>
                  <input
                    type="number"
                    min={0}
                    inputMode="numeric"
                    value={depositMonths}
                    onChange={(e) => setDepositMonths(Number(e.target.value) || 0)}
                    className={inputCls}
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-[#646D72]">CAM (₹/sq.ft.)</span>
                  <input
                    type="number"
                    min={0}
                    inputMode="decimal"
                    value={camPsf}
                    onChange={(e) => setCamPsf(Number(e.target.value) || 0)}
                    className={inputCls}
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-[#646D72]">Escalation (%)</span>
                  <input
                    type="number"
                    min={0}
                    inputMode="decimal"
                    value={escalationPct}
                    onChange={(e) => setEscalationPct(Number(e.target.value) || 0)}
                    className={inputCls}
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-[#646D72]">GST (%)</span>
                  <input
                    type="number"
                    min={0}
                    inputMode="decimal"
                    value={gstPct}
                    onChange={(e) => setGstPct(Number(e.target.value) || 0)}
                    className={inputCls}
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="rounded-xl bg-[#FFF8F4] dark:bg-[#1E1916] border border-[#E96932]/30 p-3">
                  <span className="block text-[11px] font-medium text-[#646D72]">
                    Total Monthly Outgo
                  </span>
                  <span className="block text-base font-bold text-[#202629] dark:text-[#F5F5F2] tabular-nums">
                    {fmtInr(leaseRes.totalMonthlyOutgo)}/mo
                  </span>
                </div>
                <div className="rounded-xl bg-[#F8F7F4] dark:bg-[#121619] border border-[#E6E3DD] dark:border-[#272E34] p-3">
                  <span className="block text-[11px] font-medium text-[#646D72]">
                    Effective Rate / sq.ft.
                  </span>
                  <span className="block text-base font-bold text-[#202629] dark:text-[#F5F5F2] tabular-nums">
                    ₹{leaseRes.effectiveRatePsf.toLocaleString('en-IN')}/sq.ft.
                  </span>
                </div>
                <div className="rounded-xl bg-[#F8F7F4] dark:bg-[#121619] border border-[#E6E3DD] dark:border-[#272E34] p-3">
                  <span className="block text-[11px] font-medium text-[#646D72]">
                    Upfront Deposit Outlay
                  </span>
                  <span className="block text-base font-bold text-[#202629] dark:text-[#F5F5F2] tabular-nums">
                    {fmtInr(leaseRes.upfrontDeposit)}
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                <label className="space-y-1">
                  <span className="font-semibold text-[#646D72]">Asking Price (₹)</span>
                  <input
                    type="number"
                    min={0}
                    inputMode="numeric"
                    value={askingPrice}
                    onChange={(e) => setAskingPrice(Number(e.target.value) || 0)}
                    className={inputCls}
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-[#646D72]">Monthly Rent (₹)</span>
                  <input
                    type="number"
                    min={0}
                    inputMode="numeric"
                    value={monthlyRent}
                    onChange={(e) => setMonthlyRent(Number(e.target.value) || 0)}
                    className={inputCls}
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-[#646D72]">Stamp Duty &amp; Reg (%)</span>
                  <input
                    type="number"
                    min={0}
                    inputMode="decimal"
                    value={stampDutyPct}
                    onChange={(e) => setStampDutyPct(Number(e.target.value) || 0)}
                    className={inputCls}
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="rounded-xl bg-[#FFF8F4] dark:bg-[#1E1916] border border-[#E96932]/30 p-3">
                  <span className="block text-[11px] font-medium text-[#646D72]">
                    Gross Annual Yield
                  </span>
                  <span className="block text-base font-bold text-[#E96932] tabular-nums">
                    {investRes.grossYieldPct}%
                  </span>
                </div>
                <div className="rounded-xl bg-[#F8F7F4] dark:bg-[#121619] border border-[#E6E3DD] dark:border-[#272E34] p-3">
                  <span className="block text-[11px] font-medium text-[#646D72]">
                    Net Effective Yield
                  </span>
                  <span className="block text-base font-bold text-[#202629] dark:text-[#F5F5F2] tabular-nums">
                    {investRes.netEffectiveYieldPct}%
                  </span>
                </div>
                <div className="rounded-xl bg-[#F8F7F4] dark:bg-[#121619] border border-[#E6E3DD] dark:border-[#272E34] p-3">
                  <span className="block text-[11px] font-medium text-[#646D72]">
                    Capital Payback
                  </span>
                  <span className="block text-base font-bold text-[#202629] dark:text-[#F5F5F2] tabular-nums">
                    {investRes.paybackYears > 0 ? `${investRes.paybackYears} yrs` : '—'}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      ) : null}
    </section>
  );
};

export default CommercialCalculatorCard;
