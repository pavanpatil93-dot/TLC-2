import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  Info,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import { useTlcStore } from '../store/useTlcStore';
import { tlcApi } from '../lib/apiClient';
import { applyPageSeoMeta } from '../utils/seoMeta';
import { isPricePrivate } from '../utils/publicPrice';
import { formatIndianCurrency, formatNumber, primaryAmountForProperty } from '../utils/calculations';
import {
  buildPreLeasedWhatsAppSummary,
  calculatePreLeasedReturns,
  type PreLeasedEscalationMode,
} from '../utils/preLeasedInvestmentCalc';

function formatInrCompact(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '₹0';
  if (value >= 10000000) return `₹${(value / 10000000).toFixed(2)} Cr`;
  if (value >= 100000) return `₹${(value / 100000).toFixed(2)} L`;
  return `₹${Math.round(value).toLocaleString('en-IN')}`;
}

export const PreLeasedCalculatorScreen: React.FC = () => {
  const { properties } = useTlcStore();

  const [purchasePriceInr, setPurchasePriceInr] = useState(30000000);
  const [monthlyRentInr, setMonthlyRentInr] = useState(200000);
  const [stampDutyAndRegPct, setStampDutyAndRegPct] = useState(7.5);
  const [escalationMode, setEscalationMode] =
    useState<PreLeasedEscalationMode>('every_3_years_15pct');
  const [annualPropertyTaxAndCostInr, setAnnualPropertyTaxAndCostInr] = useState(0);
  const [expectedAnnualAppreciationPct, setExpectedAnnualAppreciationPct] = useState(6);
  const [holdingYears, setHoldingYears] = useState(9);

  const [copiedSummary, setCopiedSummary] = useState(false);
  const [leadName, setLeadName] = useState('');
  const [leadPhone, setLeadPhone] = useState('');
  const [leadSubmitting, setLeadSubmitting] = useState(false);
  const [leadDoneTag, setLeadDoneTag] = useState<string | null>(null);
  const [leadError, setLeadError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    applyPageSeoMeta({
      title: 'Pre-Leased Commercial Property ROI & Yield Calculator Pune | The Leasing Company',
      description:
        'Analyze pre-leased commercial office and retail investments in Pune with gross/net yield, 9-year cashflow schedule, 15% 3-year escalations, payback period, and indicative annualized returns.',
      canonicalUrl: 'https://www.theleasingcompany.in/pre-leased-calculator',
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'WebApplication',
        name: 'TLC Pre-Leased Commercial Investment & Cashflow Analyzer',
        applicationCategory: 'FinanceApplication',
        operatingSystem: 'All',
        url: 'https://www.theleasingcompany.in/pre-leased-calculator',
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
      purchasePriceInr,
      monthlyRentInr,
      stampDutyAndRegPct,
      escalationMode,
      annualPropertyTaxAndCostInr,
      expectedAnnualAppreciationPct,
      holdingYears,
    }),
    [
      purchasePriceInr,
      monthlyRentInr,
      stampDutyAndRegPct,
      escalationMode,
      annualPropertyTaxAndCostInr,
      expectedAnnualAppreciationPct,
      holdingYears,
    ]
  );

  const result = useMemo(() => calculatePreLeasedReturns(input), [input]);
  const waSummary = useMemo(
    () => buildPreLeasedWhatsAppSummary(input, result),
    [input, result]
  );

  // Vault-safe active pre-leased listings (strictly omits private tenant names, owner phones, unit numbers)
  const preLeasedListings = useMemo(() => {
    return properties
      .filter((p) => /pre[-_ ]?leased/i.test(String(p.tab || '')))
      .slice(0, 6);
  }, [properties]);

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
      const res = await tlcApi.capturePublicLead({
        requirementType: 'Pre-Leased',
        carpetAreaBand: '1,500–5,000',
        fitOut: 'Furnished',
        name: leadName.trim(),
        phone: cleanPhone,
        projectName: `Pre-Leased Deal Sheet: ${formatInrCompact(result.purchasePriceInr)} (${result.netYieldPct}% target)`,
        microMarket: 'Pune',
        pageUrl:
          typeof window !== 'undefined'
            ? window.location.href
            : 'https://www.theleasingcompany.in/pre-leased-calculator',
        intent: 'requirement_match',
      });
      setLeadDoneTag(res.ok && res.data?.lead?.tlcTag ? res.data.lead.tlcTag : 'TLC-INV');
    } catch {
      setLeadDoneTag('TLC-INV');
    } finally {
      setLeadSubmitting(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 py-8 sm:py-10 space-y-6">
      <div className="text-center space-y-2.5 max-w-2xl mx-auto">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-[#0F1115] border border-[#D4AF37]/50 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-[#D4AF37]">
          <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Commercial Investor Suite</span>
        </div>
        <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-[#202629] dark:text-[#F5F5F2]">
          Pre-Leased Investment &amp; 9-Year Cashflow Analyzer
        </h1>
        <p className="text-xs sm:text-sm text-[#646D72] dark:text-[#9AA3A8]">
          Model gross &amp; net yield, corporate lease escalations, payback period, and 9-year total return on Pune commercial assets.
        </p>
      </div>

      {/* 2-Column Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Controls */}
        <section className="lg:col-span-7 rounded-2xl bg-[#0F1115] border border-[#272E34] text-[#F5F5F2] p-5 sm:p-6 space-y-5">
          {/* Ticket Size Slider */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold uppercase tracking-wider text-[#D4AF37]">
                Ticket Size (Purchase Price)
              </span>
              <span className="font-mono text-lg font-bold text-white">
                {formatInrCompact(purchasePriceInr)}
              </span>
            </div>
            <input
              type="range"
              min={10000000}
              max={250000000}
              step={2500000}
              value={purchasePriceInr}
              onChange={(e) => setPurchasePriceInr(Number(e.target.value))}
              aria-label="Purchase price in INR"
              className="w-full accent-[#D4AF37] cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-[#646D72]">
              <span>₹1 Cr</span>
              <span>₹5 Cr</span>
              <span>₹15 Cr</span>
              <span>₹25 Cr</span>
            </div>
          </div>

          {/* Monthly Rent & Tax */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="space-y-1.5 text-xs">
              <span className="font-bold uppercase tracking-wider text-[#D4AF37]">
                Starting Monthly Rent (₹)
              </span>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                value={monthlyRentInr}
                onChange={(e) => setMonthlyRentInr(Number(e.target.value) || 0)}
                className="w-full min-h-11 rounded-xl border border-[#2F373D] bg-[#171C20] px-3 text-sm font-mono text-white focus:outline-none focus:border-[#D4AF37]"
              />
            </label>
            <label className="space-y-1.5 text-xs">
              <span className="font-bold uppercase tracking-wider text-[#D4AF37]">
                Annual Tax &amp; Costs (₹)
              </span>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                value={annualPropertyTaxAndCostInr}
                onChange={(e) => setAnnualPropertyTaxAndCostInr(Number(e.target.value) || 0)}
                className="w-full min-h-11 rounded-xl border border-[#2F373D] bg-[#171C20] px-3 text-sm font-mono text-white focus:outline-none focus:border-[#D4AF37]"
              />
            </label>
          </div>

          {/* Escalation Mode */}
          <div className="space-y-2">
            <div className="text-xs font-bold uppercase tracking-wider text-[#D4AF37]">
              Lease Escalation Cycle
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setEscalationMode('every_3_years_15pct')}
                className={`p-3 rounded-xl border text-center transition-colors cursor-pointer ${
                  escalationMode === 'every_3_years_15pct'
                    ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-white'
                    : 'border-[#272E34] bg-[#171C20] text-[#B4BDC2]'
                }`}
              >
                <div className="text-xs font-bold">15% / 3 Years</div>
                <div className="text-[10px] text-[#9AA3A8] mt-0.5">Standard corporate lease</div>
              </button>
              <button
                type="button"
                onClick={() => setEscalationMode('annual_5pct')}
                className={`p-3 rounded-xl border text-center transition-colors cursor-pointer ${
                  escalationMode === 'annual_5pct'
                    ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-white'
                    : 'border-[#272E34] bg-[#171C20] text-[#B4BDC2]'
                }`}
              >
                <div className="text-xs font-bold">5% / Year</div>
                <div className="text-[10px] text-[#9AA3A8] mt-0.5">Annual compounding</div>
              </button>
            </div>
          </div>

          {/* Horizon, Appreciation, Stamp Duty */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="space-y-1 text-xs">
              <span className="text-[#9AA3A8] font-semibold">Holding Horizon ({holdingYears} Yrs)</span>
              <input
                type="range"
                min={3}
                max={9}
                step={1}
                value={holdingYears}
                onChange={(e) => setHoldingYears(Number(e.target.value))}
                aria-label="Holding horizon in years"
                className="w-full accent-[#D4AF37] mt-2 cursor-pointer"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-[#9AA3A8] font-semibold">Appreciation (%/yr)</span>
              <input
                type="number"
                step={0.5}
                min={0}
                max={20}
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

          <div className="rounded-xl bg-[#171C20] border border-[#272E34] px-3.5 py-2.5 flex items-start gap-2 text-[11px] text-[#9AA3A8]">
            <Info className="w-4 h-4 text-[#D4AF37] shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              Yield, appreciation, and tax figures are indicative investor estimates only. Verify actual lease covenants, lock-in clauses, and tax applicability prior to acquisition.
            </span>
          </div>
        </section>

        {/* Right: Sticky Investor Card */}
        <aside className="lg:col-span-5 lg:sticky lg:top-20 rounded-2xl bg-[#0F1115] border border-[#D4AF37]/40 text-[#F5F5F2] p-5 sm:p-6 space-y-4 shadow-xl">
          <div className="flex items-end justify-between gap-3">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#D4AF37]">
                Net Yield (All-In Cost)
              </div>
              <div className="text-4xl font-bold font-mono text-white">
                {result.netYieldPct}%
                <span className="text-sm font-normal text-[#9AA3A8]"> p.a.</span>
              </div>
            </div>
            <div className="text-right text-xs">
              <div className="text-[#9AA3A8]">Gross Yield</div>
              <div className="font-mono font-bold text-[#D4AF37]">{result.grossYieldPct}% p.a.</div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div className="rounded-xl bg-[#171C20] border border-[#272E34] p-3">
              <div className="text-[10px] text-[#9AA3A8]">{result.holdingYears}-Yr Rent Recovered</div>
              <div className="font-mono font-bold text-white text-sm mt-0.5">
                {formatInrCompact(result.totalRentEarnedInr)}
              </div>
            </div>
            <div className="rounded-xl bg-[#171C20] border border-[#272E34] p-3">
              <div className="text-[10px] text-[#9AA3A8]">Projected Exit Value</div>
              <div className="font-mono font-bold text-[#D4AF37] text-sm mt-0.5">
                {formatInrCompact(result.projectedExitValueInr)}
              </div>
            </div>
            <div className="rounded-xl bg-[#171C20] border border-[#272E34] p-3">
              <div className="text-[10px] text-[#9AA3A8]">Indicative Annual Return</div>
              <div className="font-mono font-bold text-emerald-400 text-sm mt-0.5">
                {result.indicativeAnnualizedReturnPct}% p.a.
              </div>
            </div>
            <div className="rounded-xl bg-[#171C20] border border-[#272E34] p-3">
              <div className="text-[10px] text-[#9AA3A8]">Payback Period</div>
              <div className="font-mono font-bold text-white text-sm mt-0.5">
                {result.paybackYears !== null ? `${result.paybackYears} yrs` : '—'}
              </div>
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
            <span>{copiedSummary ? 'Copied Summary!' : 'Copy Investor Summary (WhatsApp)'}</span>
          </button>

          <div className="pt-3 border-t border-[#272E34] space-y-2">
            <div className="text-xs font-bold text-white flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
              <span>Request Verified Pre-Leased Deal Sheet</span>
            </div>
            {leadDoneTag ? (
              <div className="rounded-xl bg-emerald-950/50 border border-emerald-500/40 p-3 flex items-center gap-2 text-xs text-emerald-200">
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Request logged ({leadDoneTag}). Our investment desk will share off-market options.</span>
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
                  className="w-full min-h-10 rounded-xl bg-[#D4AF37] hover:bg-[#C5A028] text-[#0F1115] text-xs font-bold disabled:opacity-60 cursor-pointer"
                >
                  {leadSubmitting ? 'Sending…' : 'Get Off-Market Pre-Leased Deals'}
                </button>
              </form>
            )}
          </div>
        </aside>
      </div>

      {/* Year 1–9 Cashflow Table */}
      <section className="rounded-2xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#ECE9E3] dark:border-[#252C32] flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2]">
            {result.holdingYears}-Year Rental Cashflow &amp; Asset Value Schedule
          </h2>
          <span className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
            {escalationMode === 'every_3_years_15pct' ? '15% step-up every 3 yrs' : '5% annual escalation'}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#FAF9F6] dark:bg-[#121619] border-b border-[#ECE9E3] dark:border-[#252C32] text-[#646D72] dark:text-[#9AA3A8]">
                <th className="py-2.5 px-5 font-semibold">Year</th>
                <th className="py-2.5 px-3 font-semibold">Monthly Rent</th>
                <th className="py-2.5 px-3 font-semibold">Annual Net Rent</th>
                <th className="py-2.5 px-3 font-semibold">Cumulative Rent</th>
                <th className="py-2.5 px-5 font-semibold text-right">Est. Asset Value</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECE9E3] dark:divide-[#252C32]">
              {result.yearlyCashflow.map((row) => (
                <tr key={row.year} className={row.isEscalationYear ? 'bg-[#D4AF37]/5' : ''}>
                  <td className="py-3 px-5 font-bold text-[#202629] dark:text-[#F5F5F2]">
                    Year {row.year}
                    {row.isEscalationYear && (
                      <span className="ml-2 px-1.5 py-0.5 rounded bg-[#D4AF37]/20 text-[10px] font-bold text-[#9C7A14] dark:text-[#D4AF37]">
                        Rent Jump
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-3 font-mono text-[#202629] dark:text-[#F5F5F2]">
                    {formatInrCompact(row.monthlyRent)}
                  </td>
                  <td className="py-3 px-3 font-mono text-[#525A5F] dark:text-[#B4BDC2]">
                    {formatInrCompact(row.annualNetRent)}
                  </td>
                  <td className="py-3 px-3 font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                    {formatInrCompact(row.cumulativeRent)}
                  </td>
                  <td className="py-3 px-5 font-mono font-bold text-[#B84514] dark:text-[#D4AF37] text-right">
                    {formatInrCompact(row.estimatedAssetValue)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Live Vault-Safe Pre-Leased Strip (auto-hidden when 0 listings) */}
      {preLeasedListings.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2] flex items-center gap-2">
              <Building2 className="w-4 h-4 text-[#D4AF37]" aria-hidden="true" />
              <span>Live Pre-Leased Opportunities in Pune</span>
            </h2>
            <a
              href="/properties?txn=pre-leased"
              className="text-xs font-semibold text-[#B84514] dark:text-[#D4AF37] hover:underline"
            >
              View All →
            </a>
          </div>
          <div className="flex gap-3 overflow-x-auto pb-2">
            {preLeasedListings.map((p) => {
              const amt = primaryAmountForProperty(p);
              const priceLabel = isPricePrivate(p) || !(amt > 0) ? 'Price on Request' : formatIndianCurrency(amt);
              const areaVal = p.carpetAreaSqFt || p.builtUpAreaSqFt || 0;
              return (
                <a
                  key={p.id}
                  href={`/property/${encodeURIComponent(p.id)}`}
                  className="min-w-[240px] max-w-[260px] shrink-0 rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] hover:border-[#D4AF37] p-4 space-y-2 transition-colors"
                >
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#B84514] dark:text-[#D4AF37]">
                    Pre-Leased · {p.location}
                  </div>
                  <div className="text-xs font-bold text-[#202629] dark:text-[#F5F5F2] truncate">
                    {p.projectName || p.propertyType}
                  </div>
                  <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                    {areaVal > 0 ? `${formatNumber(areaVal)} sq.ft` : 'Area on Request'}
                  </div>
                  <div className="pt-1 flex items-center justify-between text-xs font-bold text-[#202629] dark:text-white">
                    <span>{priceLabel}</span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
                  </div>
                </a>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};

export default PreLeasedCalculatorScreen;
