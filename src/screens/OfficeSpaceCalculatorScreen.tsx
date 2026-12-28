import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Building2,
  Calculator,
  CheckCircle2,
  Coffee,
  Server,
  Sparkles,
  Users,
} from 'lucide-react';
import { useTlcStore } from '../store/useTlcStore';
import { tlcApi } from '../lib/apiClient';
import { applyPageSeoMeta } from '../utils/seoMeta';
import { computePuneMarketPulse } from '../utils/marketPulse';
import {
  OFFICE_HUB_FALLBACK_PSF,
  buildMatchingPropertiesUrl,
  calculateOfficeSpaceRequirement,
  mapAreaSqftToLeadBand,
  type OfficeDensityMode,
} from '../utils/officeSpaceCalculator';

function formatInrCompact(value: number): string {
  if (value >= 10000000) return `₹${(value / 10000000).toFixed(2)} Cr`;
  if (value >= 100000) return `₹${(value / 100000).toFixed(2)} L`;
  return `₹${Math.round(value).toLocaleString('en-IN')}`;
}

const HUB_LIST = Object.values(OFFICE_HUB_FALLBACK_PSF);

const DENSITY_OPTIONS: Array<{ id: OfficeDensityMode; label: string; sub: string }> = [
  { id: 'compact', label: 'Compact', sub: '45 sq.ft / seat' },
  { id: 'standard', label: 'Standard', sub: '60 sq.ft / seat' },
  { id: 'spacious', label: 'Executive', sub: '80 sq.ft / seat' },
];

export const OfficeSpaceCalculatorScreen: React.FC = () => {
  const { properties } = useTlcStore();

  const [workstations, setWorkstations] = useState(25);
  const [density, setDensity] = useState<OfficeDensityMode>('standard');
  const [executiveCabins, setExecutiveCabins] = useState(2);
  const [conferenceRooms, setConferenceRooms] = useState(1);
  const [includeReception, setIncludeReception] = useState(true);
  const [includePantry, setIncludePantry] = useState(true);
  const [includeServerRoom, setIncludeServerRoom] = useState(false);
  const [hubSlug, setHubSlug] = useState('kharadi');

  const [leadName, setLeadName] = useState('');
  const [leadPhone, setLeadPhone] = useState('');
  const [leadSubmitting, setLeadSubmitting] = useState(false);
  const [leadDoneTag, setLeadDoneTag] = useState<string | null>(null);
  const [leadError, setLeadError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    applyPageSeoMeta({
      title: 'Office Space Calculator Pune | Seats to Sq.Ft. & Rent Estimator — The Leasing Company',
      description:
        'Calculate ideal Pune office carpet area, built-up loading, workstations, cabins, meeting rooms, and live monthly rent across Kharadi, Baner, Hinjewadi, Viman Nagar, Magarpatta & Wakad.',
      canonicalUrl: 'https://www.theleasingcompany.in/space-calculator',
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'WebApplication',
        name: 'TLC Office Space & Seating Calculator Pune',
        applicationCategory: 'BusinessApplication',
        operatingSystem: 'All',
        url: 'https://www.theleasingcompany.in/space-calculator',
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'INR',
        },
      },
    });
  }, []);

  const result = useMemo(
    () =>
      calculateOfficeSpaceRequirement({
        workstations,
        density,
        executiveCabins,
        conferenceRooms,
        includeReception,
        includePantry,
        includeServerRoom,
      }),
    [
      workstations,
      density,
      executiveCabins,
      conferenceRooms,
      includeReception,
      includePantry,
      includeServerRoom,
    ]
  );

  const pulseRows = useMemo(
    () =>
      computePuneMarketPulse(properties as unknown as Array<Record<string, unknown>>, {
        transactionType: 'lease',
        assetType: 'office',
      }),
    [properties]
  );

  const selectedHub = OFFICE_HUB_FALLBACK_PSF[hubSlug] ?? OFFICE_HUB_FALLBACK_PSF.kharadi;
  const liveHubRow = pulseRows.find((r) => r.localitySlug === selectedHub.slug);
  const medianPsf = liveHubRow && liveHubRow.count > 0 ? liveHubRow.medianPsf : selectedHub.medianPsf;
  const lowPsf = liveHubRow && liveHubRow.count > 0 ? liveHubRow.minPsf : selectedHub.lowPsf;
  const highPsf = liveHubRow && liveHubRow.count > 0 ? liveHubRow.maxPsf : selectedHub.highPsf;
  const isLiveBenchmark = Boolean(liveHubRow && liveHubRow.count > 0);

  const estMonthlyRentLow = Math.round(result.estimatedBuiltUpSqft * lowPsf);
  const estMonthlyRentMid = Math.round(result.estimatedBuiltUpSqft * medianPsf);
  const estMonthlyRentHigh = Math.round(result.estimatedBuiltUpSqft * highPsf);

  const matchingHref = buildMatchingPropertiesUrl(selectedHub.slug, result);

  const zoneTotal = Math.max(1, result.netCarpetSqft);
  const zones = [
    { key: 'workstations', label: 'Workstations', sqft: result.breakdown.workstationsSqft, color: 'bg-[#D4AF37]' },
    { key: 'cabins', label: 'Cabins', sqft: result.breakdown.cabinsSqft, color: 'bg-[#E96932]' },
    { key: 'meeting', label: 'Meeting Rooms', sqft: result.breakdown.meetingRoomsSqft, color: 'bg-emerald-500' },
    { key: 'utility', label: 'Common / Utility', sqft: result.breakdown.commonUtilitySqft, color: 'bg-sky-500' },
    { key: 'circulation', label: 'Circulation', sqft: result.breakdown.circulationSqft, color: 'bg-slate-400' },
  ].filter((z) => z.sqft > 0);

  const handleLeadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLeadError(null);
    if (leadName.trim().length < 2) {
      setLeadError('Enter your name (at least 2 characters).');
      return;
    }
    const cleanDigits = leadPhone.replace(/\D/g, '').slice(-10);
    if (!/^[6-9]\d{9}$/.test(cleanDigits)) {
      setLeadError('Enter a valid 10-digit Indian WhatsApp/mobile number.');
      return;
    }
    setLeadSubmitting(true);
    try {
      const res = await tlcApi.capturePublicLead({
        requirementType: 'Lease',
        carpetAreaBand: mapAreaSqftToLeadBand(result.netCarpetSqft),
        fitOut: 'Furnished',
        name: leadName.trim(),
        phone: cleanDigits,
        projectName: `Space Calc: ${workstations} seats (${result.netCarpetSqft} sq.ft carpet)`,
        microMarket: selectedHub.label,
        pageUrl: typeof window !== 'undefined' ? window.location.href : 'https://www.theleasingcompany.in/space-calculator',
        intent: 'requirement_match',
      });
      setLeadDoneTag(res.ok && res.data?.lead?.tlcTag ? res.data.lead.tlcTag : 'TLC-REQ');
    } catch {
      setLeadDoneTag('TLC-REQ');
    } finally {
      setLeadSubmitting(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 py-8 sm:py-10 space-y-6">
      <div className="text-center space-y-2.5 max-w-2xl mx-auto">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-[#0F1115] border border-[#D4AF37]/50 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-[#D4AF37]">
          <Calculator className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Commercial Planning Tool</span>
        </div>
        <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-[#202629] dark:text-[#F5F5F2]">
          Office Space &amp; Seating Calculator
        </h1>
        <p className="text-xs sm:text-sm text-[#646D72] dark:text-[#9AA3A8]">
          Estimate your ideal Pune office carpet area, built-up loading, and monthly rent range across top IT &amp; commercial hubs.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Controls */}
        <section className="lg:col-span-7 rounded-2xl bg-[#0F1115] border border-[#272E34] text-[#F5F5F2] p-5 sm:p-6 space-y-6">
          {/* Workstations Slider */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-bold uppercase tracking-wider text-[#D4AF37] flex items-center gap-1.5">
                <Users className="w-4 h-4" aria-hidden="true" />
                <span>Team Workstations (Seats)</span>
              </label>
              <span className="font-mono text-lg font-bold text-white">{workstations}</span>
            </div>
            <input
              type="range"
              min={5}
              max={250}
              step={5}
              value={workstations}
              onChange={(e) => setWorkstations(Number(e.target.value))}
              aria-label="Number of workstations"
              className="w-full accent-[#D4AF37] cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-[#646D72]">
              <span>5 seats</span>
              <span>50 seats</span>
              <span>150 seats</span>
              <span>250 seats</span>
            </div>
          </div>

          {/* Layout Density */}
          <div className="space-y-2">
            <div className="text-xs font-bold uppercase tracking-wider text-[#D4AF37]">
              Layout Density
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              {DENSITY_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setDensity(opt.id)}
                  className={`p-3 rounded-xl border text-center transition-colors cursor-pointer ${
                    density === opt.id
                      ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-white'
                      : 'border-[#272E34] bg-[#171C20] text-[#B4BDC2] hover:border-[#4A535B]'
                  }`}
                >
                  <div className="text-xs font-bold">{opt.label}</div>
                  <div className="text-[10px] text-[#9AA3A8] mt-0.5">{opt.sub}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Cabins & Conference Rooms */}
          <div className="grid grid-cols-2 gap-4">
            <div className="rounded-xl border border-[#272E34] bg-[#171C20] p-3.5 space-y-2">
              <div className="text-xs font-semibold text-white">Executive Cabins</div>
              <div className="text-[10px] text-[#9AA3A8]">130 sq.ft each</div>
              <div className="flex items-center justify-between pt-1">
                <button
                  type="button"
                  onClick={() => setExecutiveCabins((c) => Math.max(0, c - 1))}
                  className="w-8 h-8 rounded-lg border border-[#343D44] text-sm font-bold text-white hover:border-[#D4AF37] cursor-pointer"
                >
                  −
                </button>
                <span className="font-mono text-sm font-bold text-[#D4AF37]">{executiveCabins}</span>
                <button
                  type="button"
                  onClick={() => setExecutiveCabins((c) => Math.min(30, c + 1))}
                  className="w-8 h-8 rounded-lg border border-[#343D44] text-sm font-bold text-white hover:border-[#D4AF37] cursor-pointer"
                >
                  +
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-[#272E34] bg-[#171C20] p-3.5 space-y-2">
              <div className="text-xs font-semibold text-white">Conference Rooms</div>
              <div className="text-[10px] text-[#9AA3A8]">220 sq.ft each</div>
              <div className="flex items-center justify-between pt-1">
                <button
                  type="button"
                  onClick={() => setConferenceRooms((r) => Math.max(0, r - 1))}
                  className="w-8 h-8 rounded-lg border border-[#343D44] text-sm font-bold text-white hover:border-[#D4AF37] cursor-pointer"
                >
                  −
                </button>
                <span className="font-mono text-sm font-bold text-[#D4AF37]">{conferenceRooms}</span>
                <button
                  type="button"
                  onClick={() => setConferenceRooms((r) => Math.min(20, r + 1))}
                  className="w-8 h-8 rounded-lg border border-[#343D44] text-sm font-bold text-white hover:border-[#D4AF37] cursor-pointer"
                >
                  +
                </button>
              </div>
            </div>
          </div>

          {/* Utility Toggles */}
          <div className="space-y-2">
            <div className="text-xs font-bold uppercase tracking-wider text-[#D4AF37]">
              Common &amp; Utility Zones
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <button
                type="button"
                aria-pressed={includeReception}
                onClick={() => setIncludeReception((v) => !v)}
                className={`p-3 rounded-xl border flex items-center gap-2 text-xs font-semibold cursor-pointer ${
                  includeReception
                    ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-white'
                    : 'border-[#272E34] bg-[#171C20] text-[#9AA3A8]'
                }`}
              >
                <Building2 className="w-4 h-4 text-[#D4AF37]" aria-hidden="true" />
                <span>Reception (+180)</span>
              </button>
              <button
                type="button"
                aria-pressed={includePantry}
                onClick={() => setIncludePantry((v) => !v)}
                className={`p-3 rounded-xl border flex items-center gap-2 text-xs font-semibold cursor-pointer ${
                  includePantry
                    ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-white'
                    : 'border-[#272E34] bg-[#171C20] text-[#9AA3A8]'
                }`}
              >
                <Coffee className="w-4 h-4 text-[#D4AF37]" aria-hidden="true" />
                <span>Pantry (+150)</span>
              </button>
              <button
                type="button"
                aria-pressed={includeServerRoom}
                onClick={() => setIncludeServerRoom((v) => !v)}
                className={`p-3 rounded-xl border flex items-center gap-2 text-xs font-semibold cursor-pointer ${
                  includeServerRoom
                    ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-white'
                    : 'border-[#272E34] bg-[#171C20] text-[#9AA3A8]'
                }`}
              >
                <Server className="w-4 h-4 text-[#D4AF37]" aria-hidden="true" />
                <span>Server (+80)</span>
              </button>
            </div>
          </div>

          {/* Preferred Pune Hub */}
          <div className="space-y-2">
            <div className="text-xs font-bold uppercase tracking-wider text-[#D4AF37]">
              Preferred Pune Commercial Hub
            </div>
            <div className="flex flex-wrap gap-2">
              {HUB_LIST.map((hub) => (
                <button
                  key={hub.slug}
                  type="button"
                  onClick={() => setHubSlug(hub.slug)}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                    hubSlug === hub.slug
                      ? 'border-[#D4AF37] bg-[#D4AF37] text-[#0F1115]'
                      : 'border-[#272E34] bg-[#171C20] text-[#D5DCE0] hover:border-[#4A535B]'
                  }`}
                >
                  {hub.label}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Right: Sticky Summary Card */}
        <aside className="lg:col-span-5 lg:sticky lg:top-20 rounded-2xl bg-[#0F1115] border border-[#D4AF37]/40 text-[#F5F5F2] p-5 sm:p-6 space-y-5 shadow-xl">
          <div className="space-y-1">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#D4AF37]">
              Recommended Carpet Area
            </div>
            <div className="text-3xl font-bold font-mono text-white">
              {result.netCarpetSqft.toLocaleString('en-IN')}{' '}
              <span className="text-base font-normal text-[#9AA3A8]">sq.ft</span>
            </div>
            <div className="text-xs text-[#B4BDC2]">
              Search band: {result.recommendedMinCarpetSqft.toLocaleString('en-IN')} –{' '}
              {result.recommendedMaxCarpetSqft.toLocaleString('en-IN')} sq.ft carpet ·{' '}
              <span className="text-white font-semibold">
                ~{result.estimatedBuiltUpSqft.toLocaleString('en-IN')} sq.ft
              </span>{' '}
              built-up ({result.loadingPct}% loading)
            </div>
          </div>

          {/* Visual Zone Breakdown Bar */}
          <div className="space-y-2">
            <div className="h-3 w-full rounded-full overflow-hidden flex bg-[#1C2127]">
              {zones.map((z) => (
                <div
                  key={z.key}
                  style={{ width: `${Math.max(2, (z.sqft / zoneTotal) * 100)}%` }}
                  className={z.color}
                  title={`${z.label}: ${z.sqft} sq.ft`}
                />
              ))}
            </div>
            <div className="grid grid-cols-2 gap-1.5 text-[11px]">
              {zones.map((z) => (
                <div key={z.key} className="flex items-center justify-between gap-2 text-[#B4BDC2]">
                  <span className="inline-flex items-center gap-1.5 truncate">
                    <span className={`w-2 h-2 rounded-full shrink-0 ${z.color}`} />
                    <span className="truncate">{z.label}</span>
                  </span>
                  <span className="font-mono text-white">{z.sqft.toLocaleString('en-IN')}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Rent Estimator */}
          <div className="rounded-xl bg-[#171C20] border border-[#272E34] p-4 space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="font-semibold text-[#D4AF37] flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Est. Monthly Rent ({selectedHub.label})</span>
              </span>
              <span className="text-[#9AA3A8]">
                {isLiveBenchmark ? 'Live Market Pulse' : 'Benchmark'}
              </span>
            </div>
            <div className="text-xl font-bold font-mono text-white">
              {formatInrCompact(estMonthlyRentMid)}
              <span className="text-xs font-normal text-[#9AA3A8]"> / mo</span>
            </div>
            <div className="text-[11px] text-[#9AA3A8]">
              Range: {formatInrCompact(estMonthlyRentLow)} – {formatInrCompact(estMonthlyRentHigh)}/mo
              (₹{Math.round(lowPsf)}–₹{Math.round(highPsf)}/sq.ft/mo)
            </div>
          </div>

          {/* CTA */}
          <a
            href={matchingHref}
            className="w-full inline-flex items-center justify-center gap-2 min-h-12 px-5 rounded-xl bg-[#D4AF37] hover:bg-[#C5A028] text-[#0F1115] text-sm font-bold transition-colors"
          >
            <span>View Matching Pune Offices</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </a>

          {/* Compact Shortlist Lead Capture */}
          <div className="pt-3 border-t border-[#272E34] space-y-2.5">
            <div className="text-xs font-bold text-white">
              Request Curated Shortlist on WhatsApp
            </div>
            {leadDoneTag ? (
              <div className="rounded-xl bg-emerald-950/50 border border-emerald-500/40 p-3 flex items-center gap-2 text-xs text-emerald-200">
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  Shortlist request received ({leadDoneTag}). Our {selectedHub.label} desk will reach out shortly.
                </span>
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
                  {leadSubmitting ? 'Sending…' : 'Email / WhatsApp Me Matching Options'}
                </button>
              </form>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
};

export default OfficeSpaceCalculatorScreen;
