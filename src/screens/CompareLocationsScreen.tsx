import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
  BarChart3,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  Layers,
  MapPin,
} from 'lucide-react';
import { useTlcStore } from '../store/useTlcStore';
import { tlcApi } from '../lib/apiClient';
import { applyPageSeoMeta } from '../utils/seoMeta';
import {
  DEFAULT_COMPARED_HUBS,
  PUNE_COMPARE_HUB_OPTIONS,
  QUICK_COMPARE_PRESETS,
  buildCompareLocationsShareUrl,
  buildMicroMarketComparison,
  parseHubsFromSearch,
} from '../utils/microMarketCompare';

export const CompareLocationsScreen: React.FC = () => {
  const { properties, projects } = useTlcStore();

  const [selectedHubs, setSelectedHubs] = useState<string[]>([...DEFAULT_COMPARED_HUBS]);
  const [copiedLink, setCopiedLink] = useState(false);

  const [leadName, setLeadName] = useState('');
  const [leadPhone, setLeadPhone] = useState('');
  const [leadSubmitting, setLeadSubmitting] = useState(false);
  const [leadDoneTag, setLeadDoneTag] = useState<string | null>(null);
  const [leadError, setLeadError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const fromUrl = parseHubsFromSearch(window.location.search);
      setSelectedHubs(fromUrl);
    }
    if (typeof document !== 'undefined') {
      applyPageSeoMeta({
        title:
          'Compare Pune Commercial Locations | Kharadi vs Baner vs Hinjewadi Rent & PSF — The Leasing Company',
        description:
          'Compare live commercial office & retail lease PSF, sale benchmarks, active supply depth, and Grade-A buildings across Kharadi, Baner, Hinjewadi, Viman Nagar, Magarpatta & Wakad.',
        canonicalUrl: 'https://www.theleasingcompany.in/compare-locations',
      });
    }
  }, []);

  const comparison = useMemo(
    () =>
      buildMicroMarketComparison(
        properties as unknown as Array<Record<string, unknown>>,
        projects as unknown as Array<Record<string, unknown>>,
        selectedHubs
      ),
    [properties, projects, selectedHubs]
  );

  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://www.theleasingcompany.in';
  const shareUrl = buildCompareLocationsShareUrl(origin, selectedHubs);

  const handleHubChange = (index: number, value: string) => {
    setSelectedHubs((prev) => {
      const next = [...prev];
      next[index] = value;
      return next;
    });
  };

  const handleCopyLink = async () => {
    if (typeof navigator === 'undefined' || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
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
        requirementType: 'Lease',
        carpetAreaBand: '1,500–5,000',
        fitOut: 'Warm Shell',
        name: leadName.trim(),
        phone: cleanPhone,
        projectName: `Location Compare: ${comparison.hubs.map((h) => h.locality).join(' vs ')}`.slice(0, 120),
        microMarket: comparison.hubs[0]?.locality || 'Pune',
        pageUrl: shareUrl,
        intent: 'requirement_match',
      });
      setLeadDoneTag(res.ok && res.data?.lead?.tlcTag ? res.data.lead.tlcTag : 'TLC-HUB');
    } catch {
      setLeadDoneTag('TLC-HUB');
    } finally {
      setLeadSubmitting(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 py-8 sm:py-10 space-y-6">
      {/* Header */}
      <div className="text-center space-y-2.5 max-w-2xl mx-auto">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-[#0F1115] border border-[#D4AF37]/50 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-[#D4AF37]">
          <BarChart3 className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Pune Commercial Corridor Comparison</span>
        </div>
        <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-[#202629] dark:text-[#F5F5F2]">
          Compare Pune Commercial Locations
        </h1>
        <p className="text-xs sm:text-sm text-[#646D72] dark:text-[#9AA3A8]">
          Compare live lease &amp; sale PSF benchmarks, active inventory depth, and landmark commercial towers side-by-side.
        </p>
      </div>

      {/* Selector Bar */}
      <section className="rounded-2xl bg-[#0F1115] border border-[#272E34] text-[#F5F5F2] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {QUICK_COMPARE_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => setSelectedHubs([...preset.hubs])}
                className="px-2.5 py-1.5 rounded-lg border border-[#2F373D] bg-[#171C20] hover:border-[#D4AF37] text-[11px] font-semibold text-[#D5DCE0] cursor-pointer"
              >
                {preset.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => void handleCopyLink()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D4AF37]/50 bg-[#171C20] text-[#D4AF37] text-xs font-semibold cursor-pointer"
          >
            {copiedLink ? (
              <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
            ) : (
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>{copiedLink ? 'Link Copied!' : 'Copy Comparison Link'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {[0, 1, 2].map((idx) => (
            <label key={idx} className="space-y-1 text-xs">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#D4AF37]">
                Hub {idx + 1}
              </span>
              <select
                value={selectedHubs[idx] || DEFAULT_COMPARED_HUBS[idx]}
                onChange={(e) => handleHubChange(idx, e.target.value)}
                aria-label={`Select Pune hub ${idx + 1}`}
                className="w-full min-h-10 rounded-xl border border-[#2F373D] bg-[#171C20] px-3 text-xs font-semibold text-white focus:outline-none focus:border-[#D4AF37]"
              >
                {PUNE_COMPARE_HUB_OPTIONS.map((hub) => (
                  <option key={hub} value={hub}>
                    {hub}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      </section>

      {/* Comparison Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {comparison.hubs.map((hub) => {
          const leaseBarPct =
            comparison.globalMaxLeasePsf > 0 && hub.leaseMedianPsf
              ? Math.max(12, Math.round((hub.leaseMedianPsf / comparison.globalMaxLeasePsf) * 100))
              : 0;
          const saleBarPct =
            comparison.globalMaxSalePsf > 0 && hub.saleMedianPsf
              ? Math.max(12, Math.round((hub.saleMedianPsf / comparison.globalMaxSalePsf) * 100))
              : 0;

          return (
            <article
              key={hub.localitySlug}
              className="rounded-2xl bg-[#0F1115] border border-[#272E34] text-[#F5F5F2] p-5 flex flex-col justify-between gap-5"
            >
              <div className="space-y-4">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-lg font-bold text-white flex items-center gap-1.5">
                      <MapPin className="w-4 h-4 text-[#D4AF37] shrink-0" aria-hidden="true" />
                      <span>{hub.locality}</span>
                    </h2>
                    <div className="flex flex-wrap gap-1">
                      {hub.isBestValue && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-950/70 border border-emerald-500/40 text-[10px] font-bold text-emerald-300">
                          <Award className="w-3 h-3" aria-hidden="true" />
                          <span>Best Value</span>
                        </span>
                      )}
                      {hub.isHighestSupply && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/50 text-[10px] font-bold text-[#D4AF37]">
                          <Layers className="w-3 h-3" aria-hidden="true" />
                          <span>Highest Supply</span>
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Lease PSF */}
                <div className="rounded-xl bg-[#171C20] border border-[#272E34] p-3.5 space-y-2">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[#9AA3A8] font-semibold">Median Lease PSF</span>
                    <span className="font-mono font-bold text-[#D4AF37]">
                      {hub.leaseMedianPsf !== null
                        ? `₹${hub.leaseMedianPsf}/sq.ft/mo`
                        : 'On Request'}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[#0F1115] overflow-hidden">
                    <div className="h-full bg-[#D4AF37] rounded-full" style={{ width: `${leaseBarPct}%` }} />
                  </div>
                  <div className="flex justify-between text-[10px] text-[#9AA3A8]">
                    <span>
                      {hub.leaseMinPsf !== null && hub.leaseMaxPsf !== null
                        ? `Range ₹${hub.leaseMinPsf}–₹${hub.leaseMaxPsf}`
                        : 'No priced lease listings yet'}
                    </span>
                    <span>{hub.leaseCount} active</span>
                  </div>
                </div>

                {/* Sale PSF */}
                <div className="rounded-xl bg-[#171C20] border border-[#272E34] p-3.5 space-y-2">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[#9AA3A8] font-semibold">Median Sale PSF</span>
                    <span className="font-mono font-bold text-white">
                      {hub.saleMedianPsf !== null
                        ? `₹${hub.saleMedianPsf.toLocaleString('en-IN')}/sq.ft`
                        : 'On Request'}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[#0F1115] overflow-hidden">
                    <div className="h-full bg-[#E96932] rounded-full" style={{ width: `${saleBarPct}%` }} />
                  </div>
                  <div className="flex justify-between text-[10px] text-[#9AA3A8]">
                    <span>
                      {hub.saleMinPsf !== null && hub.saleMaxPsf !== null
                        ? `Range ₹${hub.saleMinPsf.toLocaleString('en-IN')}–₹${hub.saleMaxPsf.toLocaleString('en-IN')}`
                        : 'No priced sale listings yet'}
                    </span>
                    <span>{hub.saleCount} active</span>
                  </div>
                </div>

                {/* Inventory Depth */}
                <div className="grid grid-cols-3 gap-2 text-center text-[11px]">
                  <div className="rounded-lg bg-[#171C20] border border-[#272E34] p-2">
                    <div className="font-mono font-bold text-white">{hub.assetBreakdown.officeCount}</div>
                    <div className="text-[10px] text-[#9AA3A8]">Office</div>
                  </div>
                  <div className="rounded-lg bg-[#171C20] border border-[#272E34] p-2">
                    <div className="font-mono font-bold text-white">{hub.assetBreakdown.retailShowroomCount}</div>
                    <div className="text-[10px] text-[#9AA3A8]">Retail</div>
                  </div>
                  <div className="rounded-lg bg-[#171C20] border border-[#272E34] p-2">
                    <div className="font-mono font-bold text-white">{hub.assetBreakdown.preLeasedCount}</div>
                    <div className="text-[10px] text-[#9AA3A8]">Pre-Leased</div>
                  </div>
                </div>

                {/* Top Commercial Projects */}
                {hub.topProjects.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[#9AA3A8]">
                      Top Commercial Buildings
                    </div>
                    <div className="space-y-1.5">
                      {hub.topProjects.map((pr) => (
                        <a
                          key={pr.id}
                          href={pr.href}
                          className="flex items-center justify-between gap-2 rounded-lg bg-[#171C20] border border-[#272E34] hover:border-[#D4AF37]/50 px-3 py-2 text-xs"
                        >
                          <span className="truncate font-semibold text-white flex items-center gap-1.5">
                            <Building2 className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" aria-hidden="true" />
                            <span className="truncate">{pr.name}</span>
                          </span>
                          <ArrowRight className="w-3 h-3 text-[#9AA3A8] shrink-0" aria-hidden="true" />
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <a
                href={`/properties?locality=${encodeURIComponent(hub.localitySlug)}`}
                className="w-full inline-flex items-center justify-center gap-1.5 min-h-11 rounded-xl bg-[#D4AF37] hover:bg-[#C5A028] text-[#0F1115] text-xs font-bold"
              >
                <span>Explore {hub.locality} Spaces</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </a>
            </article>
          );
        })}
      </div>

      {/* Advisory Lead Capture */}
      <section className="rounded-2xl bg-[#0F1115] border border-[#D4AF37]/40 text-[#F5F5F2] p-5 sm:p-6 space-y-3">
        <div className="space-y-1">
          <h2 className="text-base font-bold text-white">
            Ask TLC Advisory Which Hub Fits Best
          </h2>
          <p className="text-xs text-[#B4BDC2]">
            Not sure between {comparison.hubs.map((h) => h.locality).join(', ')}? Share your number for a quick commute, talent-pool, and rent comparison from our Pune desk.
          </p>
        </div>

        {leadDoneTag ? (
          <div className="rounded-xl bg-emerald-950/50 border border-emerald-500/40 p-3.5 flex items-center gap-2 text-xs text-emerald-200">
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>
              Advisory request logged ({leadDoneTag}). Our commercial desk will reach out shortly.
            </span>
          </div>
        ) : (
          <form onSubmit={handleLeadSubmit} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              value={leadName}
              onChange={(e) => setLeadName(e.target.value)}
              placeholder="Your Name"
              className="min-h-11 rounded-xl border border-[#2F373D] bg-[#171C20] px-3 text-xs text-white placeholder-[#646D72] focus:outline-none focus:border-[#D4AF37]"
            />
            <input
              type="tel"
              inputMode="numeric"
              value={leadPhone}
              onChange={(e) => setLeadPhone(e.target.value)}
              placeholder="10-digit Mobile"
              className="min-h-11 rounded-xl border border-[#2F373D] bg-[#171C20] px-3 text-xs text-white placeholder-[#646D72] focus:outline-none focus:border-[#D4AF37]"
            />
            <button
              type="submit"
              disabled={leadSubmitting}
              className="min-h-11 px-4 rounded-xl bg-[#D4AF37] hover:bg-[#C5A028] text-[#0F1115] text-xs font-bold disabled:opacity-60 cursor-pointer"
            >
              {leadSubmitting ? 'Sending…' : 'Get Advisory Callback'}
            </button>
            {leadError && <div className="sm:col-span-3 text-[11px] text-rose-300">{leadError}</div>}
          </form>
        )}
      </section>
    </div>
  );
};

export default CompareLocationsScreen;
