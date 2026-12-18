import React, { useState } from 'react';
import { Copy } from 'lucide-react';
import {
  BrokerageMath,
  formatIndianCurrency,
  formatIndianCurrencyFull,
} from '../utils/calculations';
import { useTlcStore } from '../store/useTlcStore';
import { CommercialCalculatorsPanel } from '../components/CommercialCalculatorsPanel';

export const BrokerageCalculatorScreen: React.FC = () => {
  const { notify } = useTlcStore();

  const [mode, setMode] = useState<'lease' | 'sale'>('lease');
  const [monthlyRent, setMonthlyRent] = useState('150000');
  const [leaseMonthsFee, setLeaseMonthsFee] = useState('1');
  const [depositMonths, setDepositMonths] = useState('6');
  const [salePrice, setSalePrice] = useState('25000000');
  const [salePct, setSalePct] = useState('2');
  const [areaSqFt, setAreaSqFt] = useState('1500');
  const [applyGst, setApplyGst] = useState(true);
  const [payerSplit, setPayerSplit] = useState<'Both Sides (1+1)' | 'Client Side' | 'Owner Side'>(
    'Both Sides (1+1)'
  );
  const [possessionMode, setPossessionMode] = useState<'Ready Possession' | 'Under Construction (RERA)'>(
    'Ready Possession'
  );

  const nonNegative = (value: string) => Number.isFinite(Number(value)) ? Math.max(0, Number(value)) : 0;
  const rentNum = nonNegative(monthlyRent);
  const monthsFeeNum = nonNegative(leaseMonthsFee);
  const depMonthsNum = nonNegative(depositMonths);
  const saleNum = nonNegative(salePrice);
  const salePctNum = nonNegative(salePct);
  const areaNum = nonNegative(areaSqFt);

  const perSideBrokerage =
    mode === 'lease'
      ? BrokerageMath.leaseBrokerage(rentNum, monthsFeeNum)
      : BrokerageMath.saleBrokerage(saleNum, salePctNum);
  const sides = payerSplit === 'Both Sides (1+1)' ? 2 : 1;
  const baseBrokerage = perSideBrokerage * sides;
  const gstAmount = BrokerageMath.gstOnBrokerage(baseBrokerage, applyGst);
  const totalFee = BrokerageMath.totalWithGst(baseBrokerage, applyGst);
  const depositTotal = BrokerageMath.securityDeposit(rentNum, depMonthsNum);
  const ratePsf =
    areaNum > 0 ? (mode === 'lease' ? rentNum / areaNum : saleNum / areaNum) : null;

  const milestones =
    possessionMode === 'Ready Possession'
      ? [
          { label: 'Token / Agreement Signing', pct: 20 },
          { label: 'Registration / Sanction', pct: 30 },
          { label: 'Final Handover / Disbursement', pct: 50 },
        ]
      : [
          { label: 'Booking & Allotment', pct: 10 },
          { label: 'Agreement Registration (RERA)', pct: 20 },
          { label: 'Plinth & Slab Milestones', pct: 45 },
          { label: 'Fit-out / Possession (OC)', pct: 25 },
        ];

  const handleCopySummary = async () => {
    const lines = [
      `TLC Deal Math (${mode === 'lease' ? 'Commercial Lease' : 'Outright Sale'})`,
      mode === 'lease'
        ? `Monthly Rent: ${formatIndianCurrencyFull(rentNum)} | Security Deposit (${depMonthsNum}m): ${formatIndianCurrencyFull(depositTotal)}`
        : `Sale Consideration: ${formatIndianCurrencyFull(saleNum)}`,
      `Brokerage per paying side: ${formatIndianCurrencyFull(perSideBrokerage)}`,
      `Combined brokerage (${sides} paying side(s)): ${formatIndianCurrencyFull(baseBrokerage)}`,
      `GST (${applyGst ? '18%' : 'excluded'}): ${formatIndianCurrencyFull(gstAmount)}`,
      `Combined total payable: ${formatIndianCurrencyFull(totalFee)} (${payerSplit})`,
      'Indicative calculation; assumes the same agreed brokerage on each selected paying side.',
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      notify('Deal calculation summary copied', 'success');
    } catch {
      notify('Copy blocked by browser', 'warning');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 sm:gap-5">
      <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3.5 sm:p-5 space-y-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#F0EDE7] dark:border-[#232A30]">
          <h2 className="text-base font-semibold">Deal Parameters</h2>
          <div className="flex items-center p-1 rounded-lg bg-[#F4F2EE] dark:bg-[#121619]">
            <button
              type="button"
              onClick={() => setMode('lease')}
              aria-pressed={mode === 'lease'}
              className={`min-h-11 px-3 rounded-md font-medium ${
                mode === 'lease'
                  ? 'bg-white dark:bg-[#20272C] text-[#202629] dark:text-[#F5F5F2] shadow-xs'
                  : 'text-[#646D72]'
              }`}
            >
              Lease
            </button>
            <button
              type="button"
              onClick={() => setMode('sale')}
              aria-pressed={mode === 'sale'}
              className={`min-h-11 px-3 rounded-md font-medium ${
                mode === 'sale'
                  ? 'bg-white dark:bg-[#20272C] text-[#202629] dark:text-[#F5F5F2] shadow-xs'
                  : 'text-[#646D72]'
              }`}
            >
              Outright Sale
            </button>
          </div>
        </div>

        {mode === 'lease' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">Monthly Rent (INR)</label>
              <input
                type="number" min="0"
                value={monthlyRent}
                onChange={(e) => setMonthlyRent(e.target.value)}
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm font-mono-num"
              />
              <div className="mt-1 text-[#646D72] font-mono-num">
                {formatIndianCurrency(rentNum, true)}
              </div>
            </div>
            <div>
              <label className="block font-medium mb-1">Brokerage per side (months of rent)</label>
              <input
                type="number" min="0"
                step="0.5"
                value={leaseMonthsFee}
                onChange={(e) => setLeaseMonthsFee(e.target.value)}
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Security Deposit (Months)</label>
              <input
                type="number" min="0"
                value={depositMonths}
                onChange={(e) => setDepositMonths(e.target.value)}
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Built-up area (sq.ft)</label>
              <input
                type="number" min="0"
                value={areaSqFt}
                onChange={(e) => setAreaSqFt(e.target.value)}
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm font-mono-num"
              />
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">Sale Consideration (INR)</label>
              <input
                type="number" min="0"
                value={salePrice}
                onChange={(e) => setSalePrice(e.target.value)}
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm font-mono-num"
              />
              <div className="mt-1 text-[#646D72] font-mono-num">
                {formatIndianCurrency(saleNum)}
              </div>
            </div>
            <div>
              <label className="block font-medium mb-1">Brokerage per side (%)</label>
              <input
                type="number" min="0"
                step="0.25"
                value={salePct}
                onChange={(e) => setSalePct(e.target.value)}
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Built-up area (sq.ft)</label>
              <input
                type="number" min="0"
                value={areaSqFt}
                onChange={(e) => setAreaSqFt(e.target.value)}
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Payment Schedule</label>
              <select
                value={possessionMode}
                onChange={(e) =>
                  setPossessionMode(
                    e.target.value as 'Ready Possession' | 'Under Construction (RERA)'
                  )
                }
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-sm"
              >
                <option value="Ready Possession">Ready Possession</option>
                <option value="Under Construction (RERA)">Under Construction (RERA)</option>
              </select>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <label className="inline-flex items-center gap-2 cursor-pointer font-medium">
            <input
              type="checkbox"
              checked={applyGst}
              onChange={(e) => setApplyGst(e.target.checked)}
              className="accent-[#E96932]"
            />
            <span>Include 18% GST</span>
          </label>

          <select
            value={payerSplit}
            onChange={(e) => setPayerSplit(e.target.value as typeof payerSplit)}
            className="rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-1.5"
          >
            <option value="Both Sides (1+1)">Both Sides (1+1)</option>
            <option value="Client Side">Client Side Only</option>
            <option value="Owner Side">Owner / Developer Side</option>
          </select>
        </div>
      </section>

      <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3.5 sm:p-5 space-y-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#F0EDE7] dark:border-[#232A30]">
          <h2 className="text-base font-semibold">Indicative Fee Breakdown</h2>
          <button
            type="button"
            onClick={handleCopySummary}
            className="inline-flex items-center gap-1.5 min-h-11 px-3 rounded-lg bg-[#E96932] text-[#121619] font-semibold"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>Copy Deal Math</span>
          </button>
        </div>

        <div className="divide-y divide-[#F0EDE7] dark:divide-[#232A30]">
          <div className="flex justify-between py-2.5">
            <span className="text-[#646D72] dark:text-[#9AA3A8]">Combined brokerage ({sides} paying side{ sides === 1 ? '' : 's'})</span>
            <span className="font-mono-num font-semibold">
              {formatIndianCurrencyFull(baseBrokerage)}
            </span>
          </div>
          <div className="flex justify-between py-2.5">
            <span className="text-[#646D72] dark:text-[#9AA3A8]">{applyGst ? 'GST @ 18%' : 'GST excluded'}</span>
            <span className="font-mono-num">{formatIndianCurrencyFull(gstAmount)}</span>
          </div>
          <div className="flex justify-between py-3 text-sm font-bold">
            <span>Combined total incl. selected GST</span>
            <span className="font-mono-num text-[#16A34A]">
              {formatIndianCurrencyFull(totalFee)}
            </span>
          </div>
          {mode === 'lease' && (
            <div className="flex justify-between py-2.5">
              <span className="text-[#646D72] dark:text-[#9AA3A8]">
                Security Deposit ({depMonthsNum} months)
              </span>
              <span className="font-mono-num font-semibold">
                {formatIndianCurrencyFull(depositTotal)}
              </span>
            </div>
          )}
          {ratePsf != null && (
            <div className="flex justify-between py-2.5">
              <span className="text-[#646D72] dark:text-[#9AA3A8]">Rate / built-up sq.ft</span>
              <span className="font-mono-num font-semibold">
                ₹{Math.round(ratePsf).toLocaleString('en-IN')} / sq.ft.{mode === 'lease' ? '/mo' : ''}
              </span>
            </div>
          )}
        </div>

        <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Brokerage per side: {formatIndianCurrencyFull(perSideBrokerage)}. Both sides assumes an equal fee from each party; actual fees and taxes depend on the agreement.</p>
        {mode === 'sale' && (
          <div className="pt-2 space-y-2">
            <div className="font-semibold text-[#646D72] dark:text-[#9AA3A8]">
              Illustrative {possessionMode} payment schedule
            </div>
            <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Example allocation only, not a statutory or developer-approved payment schedule.</p>
            <div className="space-y-1.5">
              {milestones.map((m) => (
                <div
                  key={m.label}
                  className="flex justify-between p-2 rounded-lg bg-[#F8F7F4] dark:bg-[#121619]"
                >
                  <span>
                    {m.label} ({m.pct}%)
                  </span>
                  <span className="font-mono-num font-semibold">
                    {formatIndianCurrencyFull((saleNum * m.pct) / 100)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
      <div className="lg:col-span-2">
        <CommercialCalculatorsPanel />
      </div>
    </div>
  );
};
