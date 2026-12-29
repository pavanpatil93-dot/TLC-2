import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  Layers,
  MessageCircle,
  Share2,
  ShieldCheck,
} from 'lucide-react';
import { useTlcStore } from '../store/useTlcStore';
import { tlcApi } from '../lib/apiClient';
import { applyPageSeoMeta } from '../utils/seoMeta';
import { isPricePrivate } from '../utils/publicPrice';
import { formatIndianCurrency, formatNumber, isRentalTab, primaryAmountForProperty } from '../utils/calculations';
import {
  buildShortlistShareUrl,
  buildShortlistWhatsAppSummary,
  getShortlistIds,
  parseShortlistIdsFromSearch,
} from '../utils/clientShortlist';
import { ClientShortlistBuilderModal } from '../components/ClientShortlistBuilderModal';

export const ShortlistDeckScreen: React.FC = () => {
  const { properties, isStaffSession } = useTlcStore();

  const [ids, setIds] = useState<string[]>([]);
  const [copiedLink, setCopiedLink] = useState(false);
  const [pitchBuilderOpen, setPitchBuilderOpen] = useState(false);

  const [visitName, setVisitName] = useState('');
  const [visitPhone, setVisitPhone] = useState('');
  const [visitDate, setVisitDate] = useState('');
  const [visitSubmitting, setVisitSubmitting] = useState(false);
  const [visitDoneTag, setVisitDoneTag] = useState<string | null>(null);
  const [visitError, setVisitError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      applyPageSeoMeta({
        title: 'Curated Commercial Shortlist • Pune | The Leasing Company',
        description: 'Private side-by-side commercial property shortlist curated via The Leasing Company.',
        noindex: true,
      });
    }
    if (typeof window !== 'undefined') {
      const fromQuery = parseShortlistIdsFromSearch(window.location.search);
      setIds(fromQuery.length > 0 ? fromQuery : getShortlistIds());
    }
  }, []);

  const shortlistedProperties = useMemo(() => {
    if (ids.length === 0) return [];
    const byId = new Map(properties.map((p) => [p.id, p]));
    return ids.map((id) => byId.get(id)).filter((p): p is NonNullable<typeof p> => Boolean(p));
  }, [ids, properties]);

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://www.theleasingcompany.in';
  const shareUrl = buildShortlistShareUrl(origin, ids);
  const waSummary = useMemo(
    () =>
      buildShortlistWhatsAppSummary(
        shortlistedProperties.map((p) => ({
          id: p.id,
          projectName: p.projectName,
          propertyType: p.propertyType,
          tab: p.tab,
          location: p.location,
          carpetAreaSqFt: p.carpetAreaSqFt,
          builtUpAreaSqFt: p.builtUpAreaSqFt,
          priceOrRent: primaryAmountForProperty(p),
          furnishing: p.furnishing,
        })),
        shareUrl
      ),
    [shortlistedProperties, shareUrl]
  );

  const handleCopyLink = async () => {
    if (typeof navigator === 'undefined' || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      /* ignore clipboard errors */
    }
  };

  const handleCombinedVisit = async (e: React.FormEvent) => {
    e.preventDefault();
    setVisitError(null);
    if (visitName.trim().length < 2) {
      setVisitError('Enter your name (at least 2 characters).');
      return;
    }
    const digits = visitPhone.replace(/\D/g, '').slice(-10);
    if (!/^[6-9]\d{9}$/.test(digits)) {
      setVisitError('Enter a valid 10-digit Indian WhatsApp/mobile number.');
      return;
    }
    setVisitSubmitting(true);
    try {
      const idSummary = ids.slice(0, 5).join(', ');
      const res = await tlcApi.capturePublicLead({
        requirementType: 'Lease',
        carpetAreaBand: '1,500–5,000',
        fitOut: 'Warm Shell',
        name: visitName.trim(),
        phone: digits,
        projectName: `Shortlist Visit (${ids.length}): ${idSummary}${visitDate ? ` @ ${visitDate}` : ''}`.slice(0, 120),
        microMarket: shortlistedProperties[0]?.location || 'Pune',
        pageUrl: shareUrl,
        intent: 'site_visit',
      });
      setVisitDoneTag(res.ok && res.data?.lead?.tlcTag ? res.data.lead.tlcTag : 'TLC-VISIT');
    } catch {
      setVisitDoneTag('TLC-VISIT');
    } finally {
      setVisitSubmitting(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 py-8 space-y-6">
      {/* Executive Header */}
      <header className="rounded-2xl bg-[#0F1115] border border-[#D4AF37]/40 text-[#F5F5F2] p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#D4AF37]">
            <Layers className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Curated Commercial Shortlist • Pune</span>
          </div>
          <h1 className="text-xl sm:text-3xl font-bold text-white">
            Side-by-Side Space Comparison
          </h1>
          <p className="text-xs text-[#B4BDC2] flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" aria-hidden="true" />
            <span>Vault-safe presentation deck — owner contacts &amp; exact unit numbers are strictly protected.</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isStaffSession && (
            <button
              type="button"
              onClick={() => setPitchBuilderOpen(true)}
              className="inline-flex items-center gap-1.5 min-h-10 px-4 rounded-xl border border-[#D4AF37]/60 bg-[#D4AF37]/15 hover:bg-[#D4AF37]/25 text-[#E8C766] text-xs font-bold cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Create Pitch Link</span>
            </button>
          )}
          <a
            href="/site-visit-planner"
            className="inline-flex items-center gap-1.5 min-h-10 px-4 rounded-xl bg-[#D4AF37] hover:bg-[#C5A028] text-[#0F1115] text-xs font-bold"
          >
            <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Plan Site Visit</span>
          </a>
          <button
            type="button"
            onClick={() => void handleCopyLink()}
            className="inline-flex items-center gap-1.5 min-h-10 px-4 rounded-xl border border-[#343D44] bg-[#171C20] hover:border-[#D4AF37] text-xs font-semibold text-white cursor-pointer"
          >
            {copiedLink ? (
              <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
            ) : (
              <Copy className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
            )}
            <span>{copiedLink ? 'Link Copied!' : 'Copy Link'}</span>
          </button>
          <a
            href={`https://wa.me/?text=${encodeURIComponent(waSummary)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 min-h-10 px-4 rounded-xl bg-[#25D366] hover:bg-[#1EBE5B] text-white text-xs font-bold"
          >
            <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Share on WhatsApp</span>
          </a>
        </div>
      </header>

      {shortlistedProperties.length === 0 ? (
        <div className="rounded-2xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-10 text-center space-y-3">
          <Layers className="w-8 h-8 text-[#D4AF37] mx-auto" aria-hidden="true" />
          <h2 className="text-base font-bold text-[#202629] dark:text-[#F5F5F2]">
            No commercial properties shortlisted yet
          </h2>
          <p className="text-xs text-[#646D72] dark:text-[#9AA3A8] max-w-md mx-auto">
            Browse Pune commercial inventory and tap Shortlist on up to 5 options to build a shareable side-by-side comparison deck.
          </p>
          <a
            href="/properties"
            className="inline-flex items-center gap-1.5 min-h-10 px-5 rounded-xl bg-[#0F1115] text-[#D4AF37] border border-[#D4AF37]/50 text-xs font-bold"
          >
            <span>Browse Pune Properties</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </a>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Comparison Table */}
          <div className="rounded-2xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#FAF9F6] dark:bg-[#121619] border-b border-[#ECE9E3] dark:border-[#252C32] text-[#646D72] dark:text-[#9AA3A8]">
                    <th className="py-3 px-4 font-semibold whitespace-nowrap">Project &amp; Locality</th>
                    <th className="py-3 px-3 font-semibold whitespace-nowrap">Carpet Area</th>
                    <th className="py-3 px-3 font-semibold whitespace-nowrap">Asking Rent / Price</th>
                    <th className="py-3 px-3 font-semibold whitespace-nowrap">Rate (PSF)</th>
                    <th className="py-3 px-3 font-semibold whitespace-nowrap">Furnishing</th>
                    <th className="py-3 px-4 font-semibold text-right whitespace-nowrap">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECE9E3] dark:divide-[#252C32]">
                  {shortlistedProperties.map((p) => {
                    const amt = primaryAmountForProperty(p);
                    const isLease = isRentalTab(p.tab);
                    const areaVal = p.carpetAreaSqFt || p.builtUpAreaSqFt || 0;
                    const priceHidden = isPricePrivate(p) || !(amt > 0);
                    const priceLabel = priceHidden
                      ? 'On Request'
                      : `${formatIndianCurrency(amt)}${isLease ? '/mo' : ''}`;
                    const psfLabel =
                      priceHidden || !(areaVal > 0)
                        ? '—'
                        : `₹${Math.round(amt / areaVal).toLocaleString('en-IN')}/sq.ft${isLease ? '/mo' : ''}`;
                    return (
                      <tr key={p.id} className="hover:bg-[#FAF9F6]/70 dark:hover:bg-[#121619]/60">
                        <td className="py-3.5 px-4">
                          <div className="font-bold text-[#202629] dark:text-[#F5F5F2]">
                            {p.projectName || p.propertyType}
                          </div>
                          <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                            {p.location} · {p.tab}
                          </div>
                        </td>
                        <td className="py-3.5 px-3 font-semibold text-[#202629] dark:text-[#F5F5F2] whitespace-nowrap">
                          {areaVal > 0 ? `${formatNumber(areaVal)} sq.ft` : 'On Request'}
                        </td>
                        <td className="py-3.5 px-3 font-bold text-[#B84514] dark:text-[#D4AF37] whitespace-nowrap">
                          {priceLabel}
                        </td>
                        <td className="py-3.5 px-3 font-mono text-[#525A5F] dark:text-[#B4BDC2] whitespace-nowrap">
                          {psfLabel}
                        </td>
                        <td className="py-3.5 px-3 text-[#525A5F] dark:text-[#B4BDC2] whitespace-nowrap">
                          {p.furnishing || 'Flexible'}
                        </td>
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <a
                            href={`/property/${encodeURIComponent(p.id)}`}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0F1115] text-[#D4AF37] text-[11px] font-bold hover:opacity-90"
                          >
                            <span>View</span>
                            <ArrowRight className="w-3 h-3" aria-hidden="true" />
                          </a>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Combined Site Visit CTA */}
          <section className="rounded-2xl bg-[#0F1115] border border-[#D4AF37]/40 text-[#F5F5F2] p-5 sm:p-6 space-y-4">
            <div className="space-y-1">
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <Calendar className="w-4 h-4 text-[#D4AF37]" aria-hidden="true" />
                <span>Schedule Combined Site Visit</span>
              </h2>
              <p className="text-xs text-[#B4BDC2]">
                Tour all {shortlistedProperties.length} shortlisted Pune commercial spaces in one coordinated visit with a TLC advisor.
              </p>
            </div>

            {visitDoneTag ? (
              <div className="rounded-xl bg-emerald-950/50 border border-emerald-500/40 p-3.5 flex items-center gap-2 text-xs text-emerald-200">
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  Combined site visit requested ({visitDoneTag}) for {ids.length} shortlisted options. Our desk will confirm timings shortly.
                </span>
              </div>
            ) : (
              <form onSubmit={handleCombinedVisit} className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
                <input
                  type="text"
                  value={visitName}
                  onChange={(e) => setVisitName(e.target.value)}
                  placeholder="Your Name"
                  className="min-h-11 rounded-xl border border-[#2F373D] bg-[#171C20] px-3 text-xs text-white placeholder-[#646D72] focus:outline-none focus:border-[#D4AF37]"
                />
                <input
                  type="tel"
                  inputMode="numeric"
                  value={visitPhone}
                  onChange={(e) => setVisitPhone(e.target.value)}
                  placeholder="10-digit Mobile"
                  className="min-h-11 rounded-xl border border-[#2F373D] bg-[#171C20] px-3 text-xs text-white placeholder-[#646D72] focus:outline-none focus:border-[#D4AF37]"
                />
                <input
                  type="date"
                  value={visitDate}
                  onChange={(e) => setVisitDate(e.target.value)}
                  aria-label="Preferred visit date"
                  className="min-h-11 rounded-xl border border-[#2F373D] bg-[#171C20] px-3 text-xs text-white focus:outline-none focus:border-[#D4AF37]"
                />
                <button
                  type="submit"
                  disabled={visitSubmitting}
                  className="min-h-11 px-4 rounded-xl bg-[#D4AF37] hover:bg-[#C5A028] text-[#0F1115] text-xs font-bold disabled:opacity-60 cursor-pointer"
                >
                  {visitSubmitting ? 'Scheduling…' : 'Book Combined Visit'}
                </button>
                {visitError && (
                  <div className="sm:col-span-4 text-[11px] text-rose-300">{visitError}</div>
                )}
              </form>
            )}
          </section>
        </div>
      )}
      <ClientShortlistBuilderModal
        open={pitchBuilderOpen}
        initialSelectedIds={ids}
        onClose={() => setPitchBuilderOpen(false)}
      />
    </div>
  );
};

export default ShortlistDeckScreen;
