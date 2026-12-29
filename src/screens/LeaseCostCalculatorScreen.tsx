import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Building2,
  Calculator,
  Check,
  CheckCircle2,
  Copy,
  FileText,
  Info,
  TrendingUp,
} from 'lucide-react';
import { tlcApi } from '../lib/apiClient';
import { applyPageSeoMeta } from '../utils/seoMeta';
import {
  buildLeaseCostWhatsAppSummary,
  buildPurchaseCostWhatsAppSummary,
  calculateCommercialLeaseCost,
  calculateCommercialPurchaseCost,
} from '../utils/maharashtraLeaseCost';

function formatInrCompact(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '₹0';
  if (value >= 10000000) return `₹${(value / 10000000).toFixed(2)} Cr`;
  if (value >= 100000) return `₹${(value / 100000).toFixed(2)} L`;
  return `₹${Math.round(value).toLocaleString('en-IN')}`;
}

export const LeaseCostCalculatorScreen: React.FC = () => {
  const [mode, setMode] = useState<'lease' | 'purchase'>('lease');

  // Lease inputs
  const [monthlyBaseRentInr, setMonthlyBaseRentInr] = useState(150000);
  const [monthlyCamInr, setMonthlyCamInr] = useState(15000);
  const [gstPct, setGstPct] = useState(18);
  const [tenureMonths, setTenureMonths] = useState(36);
  const [annualEscalationPct, setAnnualEscalationPct] = useState(5);
  const [securityDepositMonths, setSecurityDepositMonths] = useState(6);
  const [rentFreeDays, setRentFreeDays] = useState(30);
  const [stampDutyRatePct, setStampDutyRatePct] = useState(0.25);

  // Purchase / Pre-Leased inputs
  const [agreementValueInr, setAgreementValueInr] = useState(25000000);
  const [purchaseStampDutyPct, setPurchaseStampDutyPct] = useState(7);
  const [purchaseRegistrationInr, setPurchaseRegistrationInr] = useState(30000);
  const [purchaseMonthlyRentInr, setPurchaseMonthlyRentInr] = useState(175000);

  // UI state
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [leadName, setLeadName] = useState('');
  const [leadPhone, setLeadPhone] = useState('');
  const [leadSubmitting, setLeadSubmitting] = useState(false);
  const [leadDoneTag, setLeadDoneTag] = useState<string | null>(null);
  const [leadError, setLeadError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    applyPageSeoMeta({
      title: 'Commercial Lease & Stamp Duty Calculator Pune, Maharashtra | The Leasing Company',
      description:
        'Estimate Maharashtra Leave & License stamp duty (0.25%), registration, GST, security deposit, 5-year rent escalation schedule, and Pune commercial purchase stamp duty (6–7%).',
      canonicalUrl: 'https://www.theleasingcompany.in/lease-cost-calculator',
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'WebApplication',
        name: 'TLC Maharashtra Commercial Lease & Stamp Duty Calculator',
        applicationCategory: 'BusinessApplication',
        operatingSystem: 'All',
        url: 'https://www.theleasingcompany.in/lease-cost-calculator',
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'INR',
        },
      },
    });
  }, []);

  const leaseResult = useMemo(
    () =>
      calculateCommercialLeaseCost({
        monthlyBaseRentInr,
        monthlyCamInr,
        gstPct,
        tenureMonths,
        annualEscalationPct,
        securityDepositMonths,
        rentFreeDays,
        stampDutyRatePct,
      }),
    [
      monthlyBaseRentInr,
      monthlyCamInr,
      gstPct,
      tenureMonths,
      annualEscalationPct,
      securityDepositMonths,
      rentFreeDays,
      stampDutyRatePct,
    ]
  );

  const purchaseResult = useMemo(
    () =>
      calculateCommercialPurchaseCost({
        agreementValueInr,
        stampDutyPct: purchaseStampDutyPct,
        registrationInr: purchaseRegistrationInr,
        monthlyRentInr: purchaseMonthlyRentInr,
      }),
    [agreementValueInr, purchaseStampDutyPct, purchaseRegistrationInr, purchaseMonthlyRentInr]
  );

  const waSummary =
    mode === 'lease'
      ? buildLeaseCostWhatsAppSummary(leaseResult)
      : buildPurchaseCostWhatsAppSummary(purchaseResult);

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
      const budgetNote =
        mode === 'lease'
          ? `Lease Cost Calc: ${formatInrCompact(leaseResult.effectiveMonthlyRentInr)}/mo (${leaseResult.tenureMonths}m)`
          : `Purchase Cost Calc: ${formatInrCompact(purchaseResult.agreementValueInr)} (${purchaseResult.stampDutyPct}% SD)`;
      const res = await tlcApi.capturePublicLead({
        requirementType: mode === 'lease' ? 'Lease' : purchaseMonthlyRentInr > 0 ? 'Pre-Leased' : 'Buy',
        carpetAreaBand: '1,500–5,000',
        fitOut: 'Warm Shell',
        name: leadName.trim(),
        phone: cleanPhone,
        projectName: budgetNote,
        microMarket: 'Pune',
        pageUrl:
          typeof window !== 'undefined'
            ? window.location.href
            : 'https://www.theleasingcompany.in/lease-cost-calculator',
        intent: 'requirement_match',
      });
      setLeadDoneTag(res.ok && res.data?.lead?.tlcTag ? res.data.lead.tlcTag : 'TLC-COST');
    } catch {
      setLeadDoneTag('TLC-COST');
    } finally {
      setLeadSubmitting(false);
    }
  };

  const matchingUrl =
    mode === 'lease'
      ? `/properties?type=office&txn=lease&maxBudget=${Math.round(leaseResult.monthlyBaseRentInr * 1.2)}`
      : `/properties?type=office&txn=${purchaseMonthlyRentInr > 0 ? 'pre-leased' : 'sale'}&maxBudget=${Math.round(purchaseResult.agreementValueInr * 1.15)}`;

  return (
    <div className="max-w-6xl mx-auto px-4 py-8 sm:py-10 space-y-6">
      {/* Header */}
      <div className="text-center space-y-2.5 max-w-2xl mx-auto">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-[#0F1115] border border-[#D4AF37]/50 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-[#D4AF37]">
          <Calculator className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Maharashtra Commercial Cost Planner</span>
        </div>
        <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-[#202629] dark:text-[#F5F5F2]">
          Commercial Lease &amp; Stamp Duty Calculator
        </h1>
        <p className="text-xs sm:text-sm text-[#646D72] dark:text-[#9AA3A8]">
          Estimate upfront move-in cashflow, Leave &amp; License stamp duty (0.25%), GST, 5-year escalation schedules, and Pune commercial purchase stamp duty (6–7%).
        </p>
      </div>

      {/* Mode Tabs */}
      <div className="flex justify-center">
        <div
          role="tablist"
          aria-label="Calculator Mode"
          className="inline-flex p-1 rounded-xl bg-[#0F1115] border border-[#272E34] gap-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'lease'}
            onClick={() => setMode('lease')}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              mode === 'lease'
                ? 'bg-[#D4AF37] text-[#0F1115]'
                : 'text-[#B4BDC2] hover:text-white'
            }`}
          >
            Office / Retail Lease
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'purchase'}
            onClick={() => setMode('purchase')}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              mode === 'purchase'
                ? 'bg-[#D4AF37] text-[#0F1115]'
                : 'text-[#B4BDC2] hover:text-white'
            }`}
          >
            Commercial Purchase / Pre-Leased
          </button>
        </div>
      </div>

      {/* Main 2-Column Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Inputs */}
        <section className="lg:col-span-7 rounded-2xl bg-[#0F1115] border border-[#272E34] text-[#F5F5F2] p-5 sm:p-6 space-y-5">
          {mode === 'lease' ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="space-y-1.5 text-xs">
                  <span className="font-bold uppercase tracking-wider text-[#D4AF37]">
                    Monthly Base Rent (₹)
                  </span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    value={monthlyBaseRentInr}
                    onChange={(e) => setMonthlyBaseRentInr(Number(e.target.value) || 0)}
                    className="w-full min-h-11 rounded-xl border border-[#2F373D] bg-[#171C20] px-3 text-sm font-mono text-white focus:outline-none focus:border-[#D4AF37]"
                  />
                </label>
                <label className="space-y-1.5 text-xs">
                  <span className="font-bold uppercase tracking-wider text-[#D4AF37]">
                    Monthly CAM / Maintenance (₹)
                  </span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    value={monthlyCamInr}
                    onChange={(e) => setMonthlyCamInr(Number(e.target.value) || 0)}
                    className="w-full min-h-11 rounded-xl border border-[#2F373D] bg-[#171C20] px-3 text-sm font-mono text-white focus:outline-none focus:border-[#D4AF37]"
                  />
                </label>
              </div>

              <div className="space-y-2">
                <div className="flex justify-between text-xs">
                  <span className="font-bold uppercase tracking-wider text-[#D4AF37]">
                    Lease Tenure
                  </span>
                  <span className="font-mono font-bold text-white">
                    {tenureMonths} Months ({(tenureMonths / 12).toFixed(1)} Years)
                  </span>
                </div>
                <input
                  type="range"
                  min={12}
                  max={60}
                  step={6}
                  value={tenureMonths}
                  onChange={(e) => setTenureMonths(Number(e.target.value))}
                  aria-label="Lease tenure in months"
                  className="w-full accent-[#D4AF37] cursor-pointer"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <label className="space-y-1 text-xs">
                  <span className="text-[#9AA3A8] font-semibold">Escalation (%/yr)</span>
                  <input
                    type="number"
                    step={0.5}
                    min={0}
                    max={20}
                    value={annualEscalationPct}
                    onChange={(e) => setAnnualEscalationPct(Number(e.target.value) || 0)}
                    className="w-full min-h-10 rounded-xl border border-[#2F373D] bg-[#171C20] px-3 text-sm font-mono text-white focus:outline-none focus:border-[#D4AF37]"
                  />
                </label>
                <label className="space-y-1 text-xs">
                  <span className="text-[#9AA3A8] font-semibold">Deposit (Months)</span>
                  <input
                    type="number"
                    min={0}
                    max={24}
                    value={securityDepositMonths}
                    onChange={(e) => setSecurityDepositMonths(Number(e.target.value) || 0)}
                    className="w-full min-h-10 rounded-xl border border-[#2F373D] bg-[#171C20] px-3 text-sm font-mono text-white focus:outline-none focus:border-[#D4AF37]"
                  />
                </label>
                <label className="space-y-1 text-xs">
                  <span className="text-[#9AA3A8] font-semibold">Rent-Free (Days)</span>
                  <input
                    type="number"
                    min={0}
                    max={90}
                    value={rentFreeDays}
                    onChange={(e) => setRentFreeDays(Number(e.target.value) || 0)}
                    className="w-full min-h-10 rounded-xl border border-[#2F373D] bg-[#171C20] px-3 text-sm font-mono text-white focus:outline-none focus:border-[#D4AF37]"
                  />
                </label>
                <label className="space-y-1 text-xs">
                  <span className="text-[#9AA3A8] font-semibold">GST (%)</span>
                  <input
                    type="number"
                    min={0}
                    max={28}
                    value={gstPct}
                    onChange={(e) => setGstPct(Number(e.target.value) || 0)}
                    className="w-full min-h-10 rounded-xl border border-[#2F373D] bg-[#171C20] px-3 text-sm font-mono text-white focus:outline-none focus:border-[#D4AF37]"
                  />
                </label>
                <label className="space-y-1 text-xs">
                  <span className="text-[#9AA3A8] font-semibold">Stamp Duty (%)</span>
                  <input
                    type="number"
                    step={0.05}
                    min={0}
                    max={5}
                    value={stampDutyRatePct}
                    onChange={(e) => setStampDutyRatePct(Number(e.target.value) || 0)}
                    className="w-full min-h-10 rounded-xl border border-[#2F373D] bg-[#171C20] px-3 text-sm font-mono text-white focus:outline-none focus:border-[#D4AF37]"
                  />
                </label>
              </div>
            </>
          ) : (
            <>
              <label className="block space-y-1.5 text-xs">
                <span className="font-bold uppercase tracking-wider text-[#D4AF37]">
                  Commercial Agreement Value (₹)
                </span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={agreementValueInr}
                  onChange={(e) => setAgreementValueInr(Number(e.target.value) || 0)}
                  className="w-full min-h-11 rounded-xl border border-[#2F373D] bg-[#171C20] px-3 text-sm font-mono text-white focus:outline-none focus:border-[#D4AF37]"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="space-y-1.5 text-xs">
                  <span className="font-bold uppercase tracking-wider text-[#D4AF37]">
                    Pune / PCMC Stamp Duty (%)
                  </span>
                  <div className="flex gap-2">
                    {[6, 7].map((rate) => (
                      <button
                        key={rate}
                        type="button"
                        onClick={() => setPurchaseStampDutyPct(rate)}
                        className={`px-3 py-2 rounded-lg border text-xs font-bold cursor-pointer ${
                          purchaseStampDutyPct === rate
                            ? 'border-[#D4AF37] bg-[#D4AF37] text-[#0F1115]'
                            : 'border-[#2F373D] bg-[#171C20] text-[#D5DCE0]'
                        }`}
                      >
                        {rate}%
                      </button>
                    ))}
                    <input
                      type="number"
                      step={0.5}
                      min={0}
                      max={12}
                      value={purchaseStampDutyPct}
                      onChange={(e) => setPurchaseStampDutyPct(Number(e.target.value) || 0)}
                      className="flex-1 min-w-0 rounded-lg border border-[#2F373D] bg-[#171C20] px-2.5 text-xs font-mono text-white focus:outline-none focus:border-[#D4AF37]"
                    />
                  </div>
                </label>

                <label className="space-y-1.5 text-xs">
                  <span className="font-bold uppercase tracking-wider text-[#D4AF37]">
                    Registration Fee (₹)
                  </span>
                  <input
                    type="number"
                    min={0}
                    value={purchaseRegistrationInr}
                    onChange={(e) => setPurchaseRegistrationInr(Number(e.target.value) || 0)}
                    className="w-full min-h-10 rounded-xl border border-[#2F373D] bg-[#171C20] px-3 text-sm font-mono text-white focus:outline-none focus:border-[#D4AF37]"
                  />
                </label>
              </div>

              <label className="block space-y-1.5 text-xs">
                <span className="font-bold uppercase tracking-wider text-[#D4AF37] flex items-center gap-1.5">
                  <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Expected Monthly Rent for Pre-Leased Yield (₹, optional)</span>
                </span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={purchaseMonthlyRentInr}
                  onChange={(e) => setPurchaseMonthlyRentInr(Number(e.target.value) || 0)}
                  className="w-full min-h-11 rounded-xl border border-[#2F373D] bg-[#171C20] px-3 text-sm font-mono text-white focus:outline-none focus:border-[#D4AF37]"
                />
              </label>
            </>
          )}

          {/* IGR Maharashtra Disclaimer */}
          <div className="rounded-xl bg-[#171C20] border border-[#272E34] px-3.5 py-2.5 flex items-start gap-2 text-[11px] text-[#9AA3A8]">
            <Info className="w-4 h-4 text-[#D4AF37] shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              Indicative Maharashtra estimate only. Actual stamp duty and registration charges are subject to current IGR Maharashtra ready-reckoner rates and prevailing government rules.
            </span>
          </div>
        </section>

        {/* Right: Sticky Summary Card */}
        <aside className="lg:col-span-5 lg:sticky lg:top-20 rounded-2xl bg-[#0F1115] border border-[#D4AF37]/40 text-[#F5F5F2] p-5 sm:p-6 space-y-4 shadow-xl">
          {mode === 'lease' ? (
            <>
              <div className="space-y-1">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#D4AF37]">
                  Upfront Move-In Cashflow
                </div>
                <div className="text-3xl font-bold font-mono text-white">
                  {formatInrCompact(leaseResult.upfrontMoveInCashflowInr)}
                </div>
              </div>

              <div className="space-y-1.5 text-xs border-y border-[#272E34] py-3">
                <div className="flex justify-between">
                  <span className="text-[#9AA3A8]">Security Deposit ({leaseResult.securityDepositMonths} mo)</span>
                  <span className="font-mono text-white">{formatInrCompact(leaseResult.securityDepositInr)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#9AA3A8]">1st Month Gross Rent (incl. CAM + GST)</span>
                  <span className="font-mono text-white">{formatInrCompact(leaseResult.firstMonthGrossRentInr)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#9AA3A8]">Indicative Stamp Duty ({leaseResult.stampDutyRatePct}%)</span>
                  <span className="font-mono text-white">{formatInrCompact(leaseResult.indicativeStampDutyInr)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#9AA3A8]">Registration (indicative)</span>
                  <span className="font-mono text-white">₹{leaseResult.indicativeRegistrationInr.toLocaleString('en-IN')}</span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-xl bg-[#171C20] border border-[#272E34] p-3">
                  <div className="text-[10px] text-[#9AA3A8]">Effective Base Rent</div>
                  <div className="font-mono font-bold text-[#D4AF37] text-sm mt-0.5">
                    {formatInrCompact(leaseResult.effectiveMonthlyRentInr)}/mo
                  </div>
                </div>
                <div className="rounded-xl bg-[#171C20] border border-[#272E34] p-3">
                  <div className="text-[10px] text-[#9AA3A8]">Total {leaseResult.tenureMonths}m Outgo</div>
                  <div className="font-mono font-bold text-white text-sm mt-0.5">
                    {formatInrCompact(leaseResult.totalTenureOutgoInr)}
                  </div>
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="space-y-1">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#D4AF37]">
                  Total All-In Acquisition Cost
                </div>
                <div className="text-3xl font-bold font-mono text-white">
                  {formatInrCompact(purchaseResult.totalAcquisitionCostInr)}
                </div>
              </div>

              <div className="space-y-1.5 text-xs border-y border-[#272E34] py-3">
                <div className="flex justify-between">
                  <span className="text-[#9AA3A8]">Agreement Value</span>
                  <span className="font-mono text-white">{formatInrCompact(purchaseResult.agreementValueInr)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#9AA3A8]">Indicative Stamp Duty ({purchaseResult.stampDutyPct}%)</span>
                  <span className="font-mono text-white">{formatInrCompact(purchaseResult.indicativeStampDutyInr)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#9AA3A8]">Registration (indicative)</span>
                  <span className="font-mono text-white">₹{purchaseResult.indicativeRegistrationInr.toLocaleString('en-IN')}</span>
                </div>
              </div>

              {purchaseResult.netYieldPct !== null && (
                <div className="rounded-xl bg-[#D4AF37]/10 border border-[#D4AF37]/30 p-3 flex items-center justify-between text-xs">
                  <span className="text-[#D5DCE0] font-semibold">Est. Net Yield (All-In)</span>
                  <span className="font-mono text-base font-bold text-[#D4AF37]">
                    {purchaseResult.netYieldPct}% p.a.
                  </span>
                </div>
              )}
            </>
          )}

          {/* Action Buttons */}
          <div className="flex flex-col gap-2">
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
              <span>{copiedSummary ? 'Copied Breakdown!' : 'Copy Cost Breakdown (WhatsApp)'}</span>
            </button>
            <a
              href={matchingUrl}
              className="w-full inline-flex items-center justify-center gap-1.5 min-h-11 rounded-xl bg-[#D4AF37] hover:bg-[#C5A028] text-[#0F1115] text-xs font-bold"
            >
              <Building2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Browse Matching Budget Spaces</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </a>
          </div>

          {/* Lead Capture */}
          <div className="pt-3 border-t border-[#272E34] space-y-2">
            <div className="text-xs font-bold text-white">Get Matching Pune Spaces</div>
            {leadDoneTag ? (
              <div className="rounded-xl bg-emerald-950/50 border border-emerald-500/40 p-3 flex items-center gap-2 text-xs text-emerald-200">
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Request logged ({leadDoneTag}). Our Pune advisory desk will share curated options.</span>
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
                  {leadSubmitting ? 'Sending…' : 'Send Budget & Request Shortlist'}
                </button>
              </form>
            )}
          </div>
        </aside>
      </div>

      {/* Year 1–5 Escalation Schedule Table (Lease Mode) */}
      {mode === 'lease' && (
        <section className="rounded-2xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#ECE9E3] dark:border-[#252C32] flex items-center gap-2">
            <FileText className="w-4 h-4 text-[#D4AF37]" aria-hidden="true" />
            <h2 className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2]">
              Year-by-Year Escalation Schedule ({leaseResult.annualEscalationPct}% Annual Escalation)
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#FAF9F6] dark:bg-[#121619] border-b border-[#ECE9E3] dark:border-[#252C32] text-[#646D72] dark:text-[#9AA3A8]">
                  <th className="py-2.5 px-5 font-semibold">Year</th>
                  <th className="py-2.5 px-3 font-semibold">Active Months</th>
                  <th className="py-2.5 px-3 font-semibold">Monthly Base Rent</th>
                  <th className="py-2.5 px-3 font-semibold">Monthly Gross (CAM + GST)</th>
                  <th className="py-2.5 px-5 font-semibold text-right">Annual Total Outgo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECE9E3] dark:divide-[#252C32]">
                {leaseResult.yearlySchedule.map((row) => (
                  <tr key={row.year} className="hover:bg-[#FAF9F6]/70 dark:hover:bg-[#121619]/60">
                    <td className="py-3 px-5 font-bold text-[#202629] dark:text-[#F5F5F2]">
                      Year {row.year}
                    </td>
                    <td className="py-3 px-3 text-[#646D72] dark:text-[#9AA3A8]">
                      {row.monthsActive} mo
                    </td>
                    <td className="py-3 px-3 font-mono text-[#202629] dark:text-[#F5F5F2]">
                      {formatInrCompact(row.monthlyBaseRent)}
                    </td>
                    <td className="py-3 px-3 font-mono text-[#525A5F] dark:text-[#B4BDC2]">
                      {formatInrCompact(row.monthlyGrossOutgo)}
                    </td>
                    <td className="py-3 px-5 font-mono font-bold text-[#B84514] dark:text-[#D4AF37] text-right">
                      {formatInrCompact(row.annualTotalOutgo)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};

export default LeaseCostCalculatorScreen;
