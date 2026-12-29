import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
  Check,
  CheckCircle2,
  Copy,
  Info,
  Scale,
} from 'lucide-react';
import { tlcApi } from '../lib/apiClient';
import { applyPageSeoMeta } from '../utils/seoMeta';
import {
  buildLeaseVsBuyWhatsAppSummary,
  calculateCommercialLeaseVsBuy,
} from '../utils/leaseVsBuyCalc';

function formatInrCompact(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (!Number.isFinite(abs) || abs === 0) return '₹0';
  if (abs >= 10000000) return `${sign}₹${(abs / 10000000).toFixed(2)} Cr`;
  if (abs >= 100000) return `${sign}₹${(abs / 100000).toFixed(2)} L`;
  return `${sign}₹${Math.round(abs).toLocaleString('en-IN')}`;
}

export const LeaseVsBuyCalculatorScreen: React.FC = () => {
  const [carpetAreaSqft, setCarpetAreaSqft] = useState(2500);
  const [monthlyRentPsf, setMonthlyRentPsf] = useState(95);
  const [annualRentEscalationPct, setAnnualRentEscalationPct] = useState(5);
  const [purchaseRatePsf, setPurchaseRatePsf] = useState(14500);
  const [stampDutyAndRegPct, setStampDutyAndRegPct] = useState(7.5);
  const [downPaymentPct, setDownPaymentPct] = useState(30);
  const [loanInterestRatePct, setLoanInterestRatePct] = useState(9.5);
  const [loanTenureYears, setLoanTenureYears] = useState(12);
  const [holdingYears, setHoldingYears] = useState(7);
  const [expectedAnnualAppreciationPct, setExpectedAnnualAppreciationPct] = useState(6);

  const [copiedSummary, setCopiedSummary] = useState(false);
  const [leadName, setLeadName] = useState('');
  const [leadPhone, setLeadPhone] = useState('');
  const [leadSubmitting, setLeadSubmitting] = useState(false);
  const [leadDoneTag, setLeadDoneTag] = useState<string | null>(null);
  const [leadError, setLeadError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    applyPageSeoMeta({
      title: 'Commercial Office Lease vs Buy Calculator Pune | The Leasing Company',
      description:
        'Compare leasing vs buying a commercial office or showroom in Pune. Model EMI, down payment, stamp duty, rent escalation, net equity built, and break-even year over 5–10 years.',
      canonicalUrl: 'https://www.theleasingcompany.in/lease-vs-buy-calculator',
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'WebApplication',
        name: 'TLC Commercial Lease vs Buy Decision Analyzer',
        applicationCategory: 'FinanceApplication',
        operatingSystem: 'All',
        url: 'https://www.theleasingcompany.in/lease-vs-buy-calculator',
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'INR',
        },
      },
    });
  }, []);

  const input = useMemo(
    () => ({
      carpetAreaSqft,
      monthlyRentPsf,
      annualRentEscalationPct,
      purchaseRatePsf,
      stampDutyAndRegPct,
      downPaymentPct,
      loanInterestRatePct,
      loanTenureYears,
      holdingYears,
      expectedAnnualAppreciationPct,
    }),
    [
      carpetAreaSqft,
      monthlyRentPsf,
      annualRentEscalationPct,
      purchaseRatePsf,
      stampDutyAndRegPct,
      downPaymentPct,
      loanInterestRatePct,
      loanTenureYears,
      holdingYears,
      expectedAnnualAppreciationPct,
    ]
  );

  const result = useMemo(() => calculateCommercialLeaseVsBuy(input), [input]);
  const waSummary = useMemo(() => buildLeaseVsBuyWhatsAppSummary(input, result), [input, result]);

  const handleCopySummary = async () => {
    if (typeof navigator === 'undefined' || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(waSummary);
      setCopiedSummary(true);
      window.setTimeout(() => setCopiedSummary(false), 2000);
    } catch {
      /* ignore clipboard error */
    }
  };

  const handleLeadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLeadError(null);
    if (leadName.trim().length < 2) {
      setLeadError('Enter your name (at least 2 characters).');
      return;
    }
    const cleanPhone = leadPhone.replace(/\D/g, '').slice(-10);
    if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
      setLeadError('Enter a valid 10-digit Indian WhatsApp/mobile number.');
      return;
    }
    setLeadSubmitting(true);
    try {
      const areaBand =
        result.carpetAreaSqft < 500
          ? '< 500'
          : result.carpetAreaSqft <= 1500
            ? '500–1,500'
            : result.carpetAreaSqft <= 5000
              ? '1,500–5,000'
              : '5,000+ sq.ft';
      const res = await tlcApi.capturePublicLead({
        requirementType: result.recommendedChoice === 'buy' ? 'Buy' : 'Lease',
        carpetAreaBand: areaBand,
        fitOut: 'Warm Shell',
        name: leadName.trim(),
        phone: cleanPhone,
        projectName: `Lease vs Buy: ${result.carpetAreaSqft} sq.ft (${result.holdingYears}yr, ${result.recommendedChoice})`,
        microMarket: 'Pune',
        pageUrl:
          typeof window !== 'undefined'
            ? window.location.href
            : 'https://www.theleasingcompany.in/lease-vs-buy-calculator',
        intent: 'requirement_match',
      });
      setLeadDoneTag(res.ok && res.data?.lead?.tlcTag ? res.data.lead.tlcTag : 'TLC-LVB');
    } catch {
      setLeadDoneTag('TLC-LVB');
    } finally {
      setLeadSubmitting(false);
    }
  };

  const buyWins = result.recommendedChoice === 'buy';

  return (
    <div className="max-w-6xl mx-auto px-4 py-8 sm:py-10 space-y-6">
      <div className="text-center space-y-2.5 max-w-2xl mx-auto">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-[#0F1115] border border-[#D4AF37]/50 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-[#D4AF37]">
          <Scale className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Ownership vs. Leasing Decision Tool</span>
        </div>
        <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-[#202629] dark:text-[#F5F5F2]">
          Commercial Lease vs. Buy Analyzer
        </h1>
        <p className="text-xs sm:text-sm text-[#646D72] dark:text-[#9AA3A8]">
          Compare escalated rent outflows against commercial loan EMIs, stamp duty, and net equity built over a 5–10 year horizon in Pune.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Inputs */}
        <section className="lg:col-span-7 rounded-2xl bg-[#0F1115] border border-[#272E34] text-[#F5F5F2] p-5 sm:p-6 space-y-5">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold uppercase tracking-wider text-[#D4AF37]">
                Carpet Area (sq.ft.)
              </span>
              <span className="font-mono text-lg font-bold text-white">
                {carpetAreaSqft.toLocaleString('en-IN')} sq.ft
              </span>
            </div>
            <input
              type="range"
              min={1000}
              max={20000}
              step={250}
              value={carpetAreaSqft}
              onChange={(e) => setCarpetAreaSqft(Number(e.target.value))}
              aria-label="Carpet area in square feet"
              className="w-full accent-[#D4AF37] cursor-pointer"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <label className="space-y-1.5 text-xs">
              <span className="font-bold uppercase tracking-wider text-[#D4AF37]">
                Lease Rent (₹/sq.ft./mo)
              </span>
              <input
                type="number"
                min={0}
                value={monthlyRentPsf}
                onChange={(e) => setMonthlyRentPsf(Number(e.target.value) || 0)}
                className="w-full min-h-11 rounded-xl border border-[#2F373D] bg-[#171C20] px-3 text-sm font-mono text-white focus:outline-none focus:border-[#D4AF37]"
              />
            </label>
            <label className="space-y-1.5 text-xs">
              <span className="font-bold uppercase tracking-wider text-[#D4AF37]">
                Purchase Rate (₹/sq.ft.)
              </span>
              <input
                type="number"
                min={0}
                value={purchaseRatePsf}
                onChange={(e) => setPurchaseRatePsf(Number(e.target.value) || 0)}
                className="w-full min-h-11 rounded-xl border border-[#2F373D] bg-[#171C20] px-3 text-sm font-mono text-white focus:outline-none focus:border-[#D4AF37]"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <label className="space-y-1 text-xs">
              <span className="text-[#9AA3A8] font-semibold">Down Payment (%)</span>
              <input
                type="number"
                min={0}
                max={100}
                value={downPaymentPct}
                onChange={(e) => setDownPaymentPct(Number(e.target.value) || 0)}
                className="w-full min-h-10 rounded-xl border border-[#2F373D] bg-[#171C20] px-3 text-sm font-mono text-white focus:outline-none focus:border-[#D4AF37]"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-[#9AA3A8] font-semibold">Loan Rate (%/yr)</span>
              <input
                type="number"
                step={0.25}
                min={0}
                max={25}
                value={loanInterestRatePct}
                onChange={(e) => setLoanInterestRatePct(Number(e.target.value) || 0)}
                className="w-full min-h-10 rounded-xl border border-[#2F373D] bg-[#171C20] px-3 text-sm font-mono text-white focus:outline-none focus:border-[#D4AF37]"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-[#9AA3A8] font-semibold">Loan Tenure (Yrs)</span>
              <input
                type="number"
                min={1}
                max={30}
                value={loanTenureYears}
                onChange={(e) => setLoanTenureYears(Number(e.target.value) || 1)}
                className="w-full min-h-10 rounded-xl border border-[#2F373D] bg-[#171C20] px-3 text-sm font-mono text-white focus:outline-none focus:border-[#D4AF37]"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-[#9AA3A8] font-semibold">Rent Escalation (%)</span>
              <input
                type="number"
                step={0.5}
                min={0}
                max={20}
                value={annualRentEscalationPct}
                onChange={(e) => setAnnualRentEscalationPct(Number(e.target.value) || 0)}
                className="w-full min-h-10 rounded-xl border border-[#2F373D] bg-[#171C20] px-3 text-sm font-mono text-white focus:outline-none focus:border-[#D4AF37]"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-[#9AA3A8] font-semibold">Appreciation (%/yr)</span>
              <input
                type="number"
                step={0.5}
                min={0}
                max={25}
                value={expectedAnnualAppreciationPct}
                onChange={(e) => setExpectedAnnualAppreciationPct(Number(e.target.value) || 0)}
                className="w-full min-h-10 rounded-xl border border-[#2F373D] bg-[#171C20] px-3 text-sm font-mono text-white focus:outline-none focus:border-[#D4AF37]"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-[#9AA3A8] font-semibold">Stamp Duty &amp; Reg (%)</span>
              <input
                type="number"
                step={0.5}
                min={0}
                max={15}
                value={stampDutyAndRegPct}
                onChange={(e) => setStampDutyAndRegPct(Number(e.target.value) || 0)}
                className="w-full min-h-10 rounded-xl border border-[#2F373D] bg-[#171C20] px-3 text-sm font-mono text-white focus:outline-none focus:border-[#D4AF37]"
              />
            </label>
          </div>

          <div className="space-y-2">
            <div className="flex justify-between text-xs">
              <span className="font-bold uppercase tracking-wider text-[#D4AF37]">
                Holding Horizon
              </span>
              <span className="font-mono font-bold text-white">{holdingYears} Years</span>
            </div>
            <input
              type="range"
              min={5}
              max={10}
              step={1}
              value={holdingYears}
              onChange={(e) => setHoldingYears(Number(e.target.value))}
              aria-label="Holding horizon in years"
              className="w-full accent-[#D4AF37] cursor-pointer"
            />
          </div>

          <div className="rounded-xl bg-[#171C20] border border-[#272E34] px-3.5 py-2.5 flex items-start gap-2 text-[11px] text-[#9AA3A8]">
            <Info className="w-4 h-4 text-[#D4AF37] shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              EMI, stamp duty, appreciation, and opportunity-cost figures are indicative estimates only and do not constitute formal tax or financial advice.
            </span>
          </div>
        </section>

        {/* Right: Sticky Verdict Card */}
        <aside className="lg:col-span-5 lg:sticky lg:top-20 rounded-2xl bg-[#0F1115] border border-[#D4AF37]/40 text-[#F5F5F2] p-5 sm:p-6 space-y-4 shadow-xl">
          <div className="space-y-2">
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold ${
                buyWins
                  ? 'bg-emerald-950/70 border border-emerald-500/40 text-emerald-300'
                  : 'bg-[#D4AF37]/15 border border-[#D4AF37]/50 text-[#D4AF37]'
              }`}
            >
              <Award className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{buyWins ? 'Buying Wins' : 'Leasing Wins'}</span>
            </span>
            <p className="text-xs text-[#D5DCE0]">
              {buyWins ? 'Buying' : 'Leasing'} saves/builds{' '}
              <strong className="text-white font-mono">{formatInrCompact(result.netAdvantageInr)}</strong>{' '}
              net advantage over {result.holdingYears} years.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div className="rounded-xl bg-[#171C20] border border-[#272E34] p-3">
              <div className="text-[10px] text-[#9AA3A8]">Monthly Loan EMI</div>
              <div className="font-mono font-bold text-[#D4AF37] text-sm mt-0.5">
                {formatInrCompact(result.monthlyEmiInr)}
              </div>
            </div>
            <div className="rounded-xl bg-[#171C20] border border-[#272E34] p-3">
              <div className="text-[10px] text-[#9AA3A8]">Year-1 Monthly Rent</div>
              <div className="font-mono font-bold text-white text-sm mt-0.5">
                {formatInrCompact(result.year1MonthlyRentInr)}
              </div>
            </div>
            <div className="rounded-xl bg-[#171C20] border border-[#272E34] p-3">
              <div className="text-[10px] text-[#9AA3A8]">Net Equity at Exit</div>
              <div className="font-mono font-bold text-emerald-400 text-sm mt-0.5">
                {formatInrCompact(result.netEquityAtExitInr)}
              </div>
            </div>
            <div className="rounded-xl bg-[#171C20] border border-[#272E34] p-3">
              <div className="text-[10px] text-[#9AA3A8]">Break-Even Year</div>
              <div className="font-mono font-bold text-white text-sm mt-0.5">
                {result.breakEvenYear !== null ? `Year ${result.breakEvenYear}` : `> ${result.holdingYears} Yrs`}
              </div>
            </div>
          </div>

          <div className="space-y-1.5 text-xs border-y border-[#272E34] py-3">
            <div className="flex justify-between">
              <span className="text-[#9AA3A8]">Total Lease Outflow</span>
              <span className="font-mono text-white">{formatInrCompact(result.totalLeaseOutflowInr)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#9AA3A8]">Down Payment + Stamp Duty</span>
              <span className="font-mono text-white">{formatInrCompact(result.downPaymentPlusClosingInr)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#9AA3A8]">Net Ownership Cost</span>
              <span className="font-mono font-bold text-[#D4AF37]">{formatInrCompact(result.netBuyCostInr)}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleCopySummary()}
            className="w-full inline-flex items-center justify-center gap-1.5 min-h-10 rounded-xl border border-[#343D44] bg-[#171C20] hover:border-[#D4AF37] text-xs font-semibold text-white cursor-pointer"
          >
            {copiedSummary ? (
              <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
            ) : (
              <Copy className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
            )}
            <span>{copiedSummary ? 'Copied Analysis!' : 'Copy Analysis (WhatsApp)'}</span>
          </button>

          <div className="grid grid-cols-2 gap-2">
            <a
              href="/properties?type=office&txn=sale"
              className="inline-flex items-center justify-center gap-1 min-h-10 px-2 rounded-xl bg-[#D4AF37] hover:bg-[#C5A028] text-[#0F1115] text-[11px] font-bold text-center"
            >
              <span>Offices for Sale</span>
              <ArrowRight className="w-3 h-3 shrink-0" aria-hidden="true" />
            </a>
            <a
              href="/properties?type=office&txn=lease"
              className="inline-flex items-center justify-center gap-1 min-h-10 px-2 rounded-xl border border-[#D4AF37]/50 bg-[#171C20] text-[#D4AF37] text-[11px] font-bold text-center"
            >
              <span>Offices for Lease</span>
              <ArrowRight className="w-3 h-3 shrink-0" aria-hidden="true" />
            </a>
          </div>

          <div className="pt-3 border-t border-[#272E34] space-y-2">
            <div className="text-xs font-bold text-white">Get Lease &amp; Buy Options Side-by-Side</div>
            {leadDoneTag ? (
              <div className="rounded-xl bg-emerald-950/50 border border-emerald-500/40 p-3 flex items-center gap-2 text-xs text-emerald-200">
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Request logged ({leadDoneTag}). Our Pune advisory desk will reach out shortly.</span>
              </div>
            ) : (
              <form onSubmit={handleLeadSubmit} className="space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={leadName}
                    onChange={(e) => setLeadName(e.target.value)}
                    placeholder="Your Name"
                    className="rounded-lg border border-[#2F373D] bg-[#171C20] px-3 py-2 text-xs text-white placeholder-[#646D72] focus:outline-none focus:border-[#D4AF37]"
                  />
                  <input
                    type="tel"
                    inputMode="numeric"
                    value={leadPhone}
                    onChange={(e) => setLeadPhone(e.target.value)}
                    placeholder="10-digit Mobile"
                    className="rounded-lg border border-[#2F373D] bg-[#171C20] px-3 py-2 text-xs text-white placeholder-[#646D72] focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>
                {leadError && <div className="text-[11px] text-rose-300">{leadError}</div>}
                <button
                  type="submit"
                  disabled={leadSubmitting}
                  className="w-full min-h-10 rounded-lg border border-[#D4AF37]/60 bg-[#171C20] hover:bg-[#1E242B] text-[#D4AF37] text-xs font-bold disabled:opacity-60 cursor-pointer"
                >
                  {leadSubmitting ? 'Sending…' : 'Send Requirement'}
                </button>
              </form>
            )}
          </div>
        </aside>
      </div>

      {/* Year-by-Year Comparison Table */}
      <section className="rounded-2xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#ECE9E3] dark:border-[#252C32]">
          <h2 className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2]">
            Year-by-Year Lease vs. Buy Comparison
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#FAF9F6] dark:bg-[#121619] border-b border-[#ECE9E3] dark:border-[#252C32] text-[#646D72] dark:text-[#9AA3A8]">
                <th className="py-2.5 px-5 font-semibold">Year</th>
                <th className="py-2.5 px-3 font-semibold">Cum. Lease Outflow</th>
                <th className="py-2.5 px-3 font-semibold">Cum. Buy Outflow</th>
                <th className="py-2.5 px-3 font-semibold">Net Equity Built</th>
                <th className="py-2.5 px-5 font-semibold text-right">Net Buy Cost</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECE9E3] dark:divide-[#252C32]">
              {result.yearlyComparison.map((row) => (
                <tr key={row.year} className={row.year === result.breakEvenYear ? 'bg-emerald-500/5' : ''}>
                  <td className="py-3 px-5 font-bold text-[#202629] dark:text-[#F5F5F2]">
                    Year {row.year}
                    {row.year === result.breakEvenYear && (
                      <span className="ml-2 px-1.5 py-0.5 rounded bg-emerald-500/15 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                        Break-Even
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-3 font-mono text-[#525A5F] dark:text-[#B4BDC2]">
                    {formatInrCompact(row.cumulativeRentOutflow)}
                  </td>
                  <td className="py-3 px-3 font-mono text-[#525A5F] dark:text-[#B4BDC2]">
                    {formatInrCompact(row.cumulativeBuyOutflow)}
                  </td>
                  <td className="py-3 px-3 font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                    {formatInrCompact(row.netEquityValue)}
                  </td>
                  <td className="py-3 px-5 font-mono font-bold text-[#B84514] dark:text-[#D4AF37] text-right">
                    {formatInrCompact(row.netBuyCost)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};

export default LeaseVsBuyCalculatorScreen;
