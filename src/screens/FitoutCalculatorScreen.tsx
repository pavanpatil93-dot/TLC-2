import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
  Check,
  CheckCircle2,
  Copy,
  Hammer,
  Info,
} from 'lucide-react';
import { tlcApi } from '../lib/apiClient';
import { applyPageSeoMeta } from '../utils/seoMeta';
import {
  FITOUT_GRADE_PSF,
  buildFitoutWhatsAppSummary,
  calculateFitoutVsFurnished,
  type FitoutGradePreset,
} from '../utils/fitoutCapexCalc';

function formatInrCompact(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '₹0';
  if (value >= 10000000) return `₹${(value / 10000000).toFixed(2)} Cr`;
  if (value >= 100000) return `₹${(value / 100000).toFixed(2)} L`;
  return `₹${Math.round(value).toLocaleString('en-IN')}`;
}

const GRADE_OPTIONS: Array<{ id: FitoutGradePreset; label: string; sub: string }> = [
  { id: 'economy', label: 'Economy', sub: '₹1,600/sq.ft' },
  { id: 'standard_corporate', label: 'Standard', sub: '₹2,400/sq.ft' },
  { id: 'executive_grade_a', label: 'Executive', sub: '₹3,500/sq.ft' },
  { id: 'custom', label: 'Custom', sub: 'Set ₹/sq.ft' },
];

export const FitoutCalculatorScreen: React.FC = () => {
  const [carpetAreaSqft, setCarpetAreaSqft] = useState(3000);
  const [fitoutGrade, setFitoutGrade] = useState<FitoutGradePreset>('standard_corporate');
  const [customFitoutPsf, setCustomFitoutPsf] = useState(2400);
  const [shellRentPsf, setShellRentPsf] = useState(75);
  const [furnishedRentPsf, setFurnishedRentPsf] = useState(115);
  const [tenureMonths, setTenureMonths] = useState(36);
  const [rentFreeFitoutMonths, setRentFreeFitoutMonths] = useState(2);

  const [copiedSummary, setCopiedSummary] = useState(false);
  const [leadName, setLeadName] = useState('');
  const [leadPhone, setLeadPhone] = useState('');
  const [leadSubmitting, setLeadSubmitting] = useState(false);
  const [leadDoneTag, setLeadDoneTag] = useState<string | null>(null);
  const [leadError, setLeadError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    applyPageSeoMeta({
      title: 'Office Interior Fit-Out Cost & Furnished Rent Calculator Pune | The Leasing Company',
      description:
        'Compare Bare/Warm Shell + Interior Fit-Out CapEx vs. Plug-and-Play Furnished Office Rent in Pune. Itemized CapEx breakdown, break-even month, and 3–5 year savings.',
      canonicalUrl: 'https://www.theleasingcompany.in/fitout-calculator',
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'WebApplication',
        name: 'TLC Office Fit-Out CapEx vs. Furnished Rent Break-Even Calculator',
        applicationCategory: 'BusinessApplication',
        operatingSystem: 'All',
        url: 'https://www.theleasingcompany.in/fitout-calculator',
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
      fitoutGrade,
      customFitoutPsf,
      shellRentPsf,
      furnishedRentPsf,
      tenureMonths,
      rentFreeFitoutMonths,
    }),
    [
      carpetAreaSqft,
      fitoutGrade,
      customFitoutPsf,
      shellRentPsf,
      furnishedRentPsf,
      tenureMonths,
      rentFreeFitoutMonths,
    ]
  );

  const result = useMemo(() => calculateFitoutVsFurnished(input), [input]);
  const waSummary = useMemo(() => buildFitoutWhatsAppSummary(input, result), [input, result]);

  const capexTotal = Math.max(1, result.totalFitoutCapexInr);
  const breakdownItems = [
    { label: 'Civil & Ceiling (28%)', amount: result.capexBreakdown.civilCeilingInr, color: 'bg-[#D4AF37]' },
    { label: 'HVAC & MEP (26%)', amount: result.capexBreakdown.hvacMepInr, color: 'bg-[#E96932]' },
    { label: 'Workstations & Seating (24%)', amount: result.capexBreakdown.workstationsSeatingInr, color: 'bg-emerald-500' },
    { label: 'Glass Partitions (12%)', amount: result.capexBreakdown.glassPartitionsCabinsInr, color: 'bg-sky-500' },
    { label: 'IT / AV & Contingency (10%)', amount: result.capexBreakdown.itAvContingencyInr, color: 'bg-slate-400' },
  ];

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
        requirementType: 'Lease',
        carpetAreaBand: areaBand,
        fitOut: result.recommendedOption === 'plug_and_play_furnished' ? 'Furnished' : 'Warm Shell',
        name: leadName.trim(),
        phone: cleanPhone,
        projectName: `Fit-Out Calc: ${result.carpetAreaSqft} sq.ft (${result.tenureMonths}m)`,
        microMarket: 'Pune',
        pageUrl:
          typeof window !== 'undefined'
            ? window.location.href
            : 'https://www.theleasingcompany.in/fitout-calculator',
        intent: 'requirement_match',
      });
      setLeadDoneTag(res.ok && res.data?.lead?.tlcTag ? res.data.lead.tlcTag : 'TLC-FIT');
    } catch {
      setLeadDoneTag('TLC-FIT');
    } finally {
      setLeadSubmitting(false);
    }
  };

  const shellWins = result.recommendedOption === 'shell_plus_fitout';

  return (
    <div className="max-w-6xl mx-auto px-4 py-8 sm:py-10 space-y-6">
      <div className="text-center space-y-2.5 max-w-2xl mx-auto">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-[#0F1115] border border-[#D4AF37]/50 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-[#D4AF37]">
          <Hammer className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Tenant CapEx vs. OpEx Planner</span>
        </div>
        <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-[#202629] dark:text-[#F5F5F2]">
          Office Fit-Out CapEx vs. Furnished Rent Calculator
        </h1>
        <p className="text-xs sm:text-sm text-[#646D72] dark:text-[#9AA3A8]">
          Compare building your own interior on Warm/Bare Shell versus leasing Plug-and-Play Furnished office space in Pune.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Controls */}
        <section className="lg:col-span-7 rounded-2xl bg-[#0F1115] border border-[#272E34] text-[#F5F5F2] p-5 sm:p-6 space-y-5">
          {/* Carpet Area */}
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
              max={25000}
              step={500}
              value={carpetAreaSqft}
              onChange={(e) => setCarpetAreaSqft(Number(e.target.value))}
              aria-label="Carpet area in square feet"
              className="w-full accent-[#D4AF37] cursor-pointer"
            />
          </div>

          {/* Fit-Out Grade */}
          <div className="space-y-2">
            <div className="text-xs font-bold uppercase tracking-wider text-[#D4AF37]">
              Interior Fit-Out Grade
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {GRADE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setFitoutGrade(opt.id);
                    if (opt.id !== 'custom') setCustomFitoutPsf(FITOUT_GRADE_PSF[opt.id]);
                  }}
                  className={`p-2.5 rounded-xl border text-center cursor-pointer ${
                    fitoutGrade === opt.id
                      ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-white'
                      : 'border-[#272E34] bg-[#171C20] text-[#B4BDC2]'
                  }`}
                >
                  <div className="text-xs font-bold">{opt.label}</div>
                  <div className="text-[10px] text-[#9AA3A8]">{opt.sub}</div>
                </button>
              ))}
            </div>
            {fitoutGrade === 'custom' && (
              <label className="block pt-1 text-xs space-y-1">
                <span className="text-[#9AA3A8]">Custom Fit-Out Cost (₹/sq.ft.)</span>
                <input
                  type="number"
                  min={0}
                  max={20000}
                  value={customFitoutPsf}
                  onChange={(e) => setCustomFitoutPsf(Number(e.target.value) || 0)}
                  className="w-full min-h-10 rounded-xl border border-[#2F373D] bg-[#171C20] px-3 text-sm font-mono text-white focus:outline-none focus:border-[#D4AF37]"
                />
              </label>
            )}
          </div>

          {/* Rent Rates */}
          <div className="grid grid-cols-2 gap-4">
            <label className="space-y-1.5 text-xs">
              <span className="font-bold uppercase tracking-wider text-[#D4AF37]">
                Warm/Bare Shell Rent (₹/sq.ft.)
              </span>
              <input
                type="number"
                min={0}
                value={shellRentPsf}
                onChange={(e) => setShellRentPsf(Number(e.target.value) || 0)}
                className="w-full min-h-11 rounded-xl border border-[#2F373D] bg-[#171C20] px-3 text-sm font-mono text-white focus:outline-none focus:border-[#D4AF37]"
              />
            </label>
            <label className="space-y-1.5 text-xs">
              <span className="font-bold uppercase tracking-wider text-[#D4AF37]">
                Furnished Rent (₹/sq.ft.)
              </span>
              <input
                type="number"
                min={0}
                value={furnishedRentPsf}
                onChange={(e) => setFurnishedRentPsf(Number(e.target.value) || 0)}
                className="w-full min-h-11 rounded-xl border border-[#2F373D] bg-[#171C20] px-3 text-sm font-mono text-white focus:outline-none focus:border-[#D4AF37]"
              />
            </label>
          </div>

          {/* Tenure & Rent-Free */}
          <div className="grid grid-cols-2 gap-4">
            <label className="space-y-1.5 text-xs">
              <span className="text-[#9AA3A8] font-semibold">Lease Tenure ({tenureMonths} mo)</span>
              <input
                type="range"
                min={24}
                max={60}
                step={6}
                value={tenureMonths}
                onChange={(e) => setTenureMonths(Number(e.target.value))}
                aria-label="Lease tenure in months"
                className="w-full accent-[#D4AF37] mt-2 cursor-pointer"
              />
            </label>
            <label className="space-y-1.5 text-xs">
              <span className="text-[#9AA3A8] font-semibold">Shell Rent-Free Fit-Out (Months)</span>
              <input
                type="number"
                min={0}
                max={6}
                value={rentFreeFitoutMonths}
                onChange={(e) => setRentFreeFitoutMonths(Number(e.target.value) || 0)}
                className="w-full min-h-10 rounded-xl border border-[#2F373D] bg-[#171C20] px-3 text-sm font-mono text-white focus:outline-none focus:border-[#D4AF37]"
              />
            </label>
          </div>

          <div className="rounded-xl bg-[#171C20] border border-[#272E34] px-3.5 py-2.5 flex items-start gap-2 text-[11px] text-[#9AA3A8]">
            <Info className="w-4 h-4 text-[#D4AF37] shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              Interior fit-out rates are indicative Pune commercial benchmarks only and vary by building MEP specs, seating density, and vendor scope.
            </span>
          </div>
        </section>

        {/* Right: Sticky Verdict Card */}
        <aside className="lg:col-span-5 lg:sticky lg:top-20 rounded-2xl bg-[#0F1115] border border-[#D4AF37]/40 text-[#F5F5F2] p-5 sm:p-6 space-y-4 shadow-xl">
          <div className="space-y-2">
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold ${
                shellWins
                  ? 'bg-emerald-950/70 border border-emerald-500/40 text-emerald-300'
                  : 'bg-[#D4AF37]/15 border border-[#D4AF37]/50 text-[#D4AF37]'
              }`}
            >
              <Award className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{shellWins ? 'Shell + Fit-Out Wins' : 'Plug-and-Play Wins'}</span>
            </span>
            <p className="text-xs text-[#D5DCE0]">
              {shellWins ? 'Warm Shell + Fit-Out' : 'Plug-and-Play Furnished'} saves{' '}
              <strong className="text-white font-mono">{formatInrCompact(result.netSavingsInr)}</strong>{' '}
              over {result.tenureMonths} months.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div className="rounded-xl bg-[#171C20] border border-[#272E34] p-3">
              <div className="text-[10px] text-[#9AA3A8]">Total Fit-Out CapEx</div>
              <div className="font-mono font-bold text-[#D4AF37] text-sm mt-0.5">
                {formatInrCompact(result.totalFitoutCapexInr)}
              </div>
            </div>
            <div className="rounded-xl bg-[#171C20] border border-[#272E34] p-3">
              <div className="text-[10px] text-[#9AA3A8]">Break-Even Month</div>
              <div className="font-mono font-bold text-white text-sm mt-0.5">
                {result.breakEvenMonths !== null ? `Month ${result.breakEvenMonths}` : 'N/A'}
              </div>
            </div>
            <div className="rounded-xl bg-[#171C20] border border-[#272E34] p-3">
              <div className="text-[10px] text-[#9AA3A8]">Shell Effective / mo</div>
              <div className="font-mono font-bold text-white text-sm mt-0.5">
                {formatInrCompact(result.shellEffectiveMonthlyInr)}
              </div>
            </div>
            <div className="rounded-xl bg-[#171C20] border border-[#272E34] p-3">
              <div className="text-[10px] text-[#9AA3A8]">Furnished Rent / mo</div>
              <div className="font-mono font-bold text-white text-sm mt-0.5">
                {formatInrCompact(result.furnishedMonthlyInr)}
              </div>
            </div>
          </div>

          {/* CapEx Breakdown Bar */}
          <div className="space-y-2">
            <div className="h-2.5 w-full rounded-full overflow-hidden flex bg-[#1C2127]">
              {breakdownItems.map((item) => (
                <div
                  key={item.label}
                  style={{ width: `${Math.max(2, (item.amount / capexTotal) * 100)}%` }}
                  className={item.color}
                />
              ))}
            </div>
            <div className="space-y-1 text-[11px]">
              {breakdownItems.map((item) => (
                <div key={item.label} className="flex items-center justify-between text-[#B4BDC2]">
                  <span className="inline-flex items-center gap-1.5">
                    <span className={`w-2 h-2 rounded-full ${item.color}`} />
                    <span>{item.label}</span>
                  </span>
                  <span className="font-mono text-white">{formatInrCompact(item.amount)}</span>
                </div>
              ))}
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
            <span>{copiedSummary ? 'Copied Breakdown!' : 'Copy Breakdown (WhatsApp)'}</span>
          </button>

          <div className="grid grid-cols-2 gap-2">
            <a
              href="/properties?type=office&txn=lease&furnishing=furnished"
              className="inline-flex items-center justify-center gap-1 min-h-10 px-2 rounded-xl bg-[#D4AF37] hover:bg-[#C5A028] text-[#0F1115] text-[11px] font-bold text-center"
            >
              <span>Furnished Offices</span>
              <ArrowRight className="w-3 h-3 shrink-0" aria-hidden="true" />
            </a>
            <a
              href="/properties?type=office&txn=lease&furnishing=warm_shell"
              className="inline-flex items-center justify-center gap-1 min-h-10 px-2 rounded-xl border border-[#D4AF37]/50 bg-[#171C20] text-[#D4AF37] text-[11px] font-bold text-center"
            >
              <span>Warm Shell Spaces</span>
              <ArrowRight className="w-3 h-3 shrink-0" aria-hidden="true" />
            </a>
          </div>

          {/* Lead Capture */}
          <div className="pt-3 border-t border-[#272E34] space-y-2">
            <div className="text-xs font-bold text-white">Request Turnkey / Furnished Options</div>
            {leadDoneTag ? (
              <div className="rounded-xl bg-emerald-950/50 border border-emerald-500/40 p-3 flex items-center gap-2 text-xs text-emerald-200">
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Request logged ({leadDoneTag}). Our Pune desk will share curated options.</span>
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
    </div>
  );
};

export default FitoutCalculatorScreen;
