import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  MapPin,
  Navigation,
  Plus,
  Route,
  Search,
  Trash2,
} from 'lucide-react';
import { useTlcStore } from '../store/useTlcStore';
import { tlcApi } from '../lib/apiClient';
import { applyPageSeoMeta } from '../utils/seoMeta';
import { isPricePrivate } from '../utils/publicPrice';
import { formatIndianCurrency, formatNumber, isRentalTab, primaryAmountForProperty } from '../utils/calculations';
import { getShortlistIds } from '../utils/clientShortlist';
import {
  buildGoogleMapsMultiStopUrl,
  buildSiteVisitSchedule,
  buildSiteVisitWhatsAppItinerary,
  orderSiteVisitStops,
  type SiteVisitStopInput,
} from '../utils/siteVisitPlanner';

const MAX_STOPS = 5;

export const SiteVisitPlannerScreen: React.FC = () => {
  const { properties } = useTlcStore();

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [visitDate, setVisitDate] = useState('');
  const [startTimeHHMM, setStartTimeHHMM] = useState('10:00');
  const [minutesPerStop, setMinutesPerStop] = useState<30 | 45 | 60>(45);
  const [optimizeRoute, setOptimizeRoute] = useState(true);

  const [copiedItinerary, setCopiedItinerary] = useState(false);
  const [leadName, setLeadName] = useState('');
  const [leadPhone, setLeadPhone] = useState('');
  const [leadSubmitting, setLeadSubmitting] = useState(false);
  const [leadDoneTag, setLeadDoneTag] = useState<string | null>(null);
  const [leadError, setLeadError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const hasQuery = Boolean(window.location.search && window.location.search.length > 1);
      applyPageSeoMeta({
        title: 'Commercial Site Visit Itinerary & Route Planner Pune | The Leasing Company',
        description:
          'Plan an optimized multi-property commercial tour across Pune with nearest-neighbor stop ordering, traffic buffers, and free Google Maps directions.',
        canonicalUrl: 'https://www.theleasingcompany.in/site-visit-planner',
        noindex: hasQuery,
      });

      const shortlist = getShortlistIds();
      if (shortlist.length > 0) {
        setSelectedIds(shortlist.slice(0, MAX_STOPS));
      }
    }
  }, []);

  const propertyById = useMemo(
    () => new Map(properties.map((p) => [p.id, p])),
    [properties]
  );

  const selectedStops: SiteVisitStopInput[] = useMemo(() => {
    return selectedIds
      .map((id) => propertyById.get(id))
      .filter((p): p is NonNullable<typeof p> => Boolean(p))
      .map((p) => {
        const amt = primaryAmountForProperty(p);
        const isLease = isRentalTab(p.tab);
        const areaVal = p.carpetAreaSqFt || p.builtUpAreaSqFt || 0;
        const pAny = p as { lat?: number | null; lng?: number | null; latitude?: number | null; longitude?: number | null };
        return {
          id: p.id,
          title: p.projectName || p.propertyType || 'Commercial Property',
          locality: p.location || 'Pune',
          lat: pAny.latitude ?? pAny.lat ?? null,
          lng: pAny.longitude ?? pAny.lng ?? null,
          areaLabel: areaVal > 0 ? `${formatNumber(areaVal)} sq.ft` : 'Area on Request',
          priceLabel:
            isPricePrivate(p) || !(amt > 0)
              ? 'Price on Request'
              : `${formatIndianCurrency(amt)}${isLease ? '/mo' : ''}`,
        };
      });
  }, [selectedIds, propertyById]);

  const orderedStops = useMemo(
    () => orderSiteVisitStops(selectedStops, optimizeRoute),
    [selectedStops, optimizeRoute]
  );

  const schedule = useMemo(
    () =>
      buildSiteVisitSchedule(orderedStops, {
        visitDate,
        startTimeHHMM,
        minutesPerStop,
        travelBufferMinutes: 25,
      }),
    [orderedStops, visitDate, startTimeHHMM, minutesPerStop]
  );

  const mapsUrl = useMemo(() => buildGoogleMapsMultiStopUrl(orderedStops), [orderedStops]);
  const waText = useMemo(
    () => buildSiteVisitWhatsAppItinerary(schedule, mapsUrl, visitDate),
    [schedule, mapsUrl, visitDate]
  );

  const filteredCandidates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return properties
      .filter((p) => !selectedIds.includes(p.id))
      .filter((p) => {
        if (!q) return true;
        return (
          String(p.projectName || '').toLowerCase().includes(q) ||
          String(p.location || '').toLowerCase().includes(q) ||
          String(p.propertyType || '').toLowerCase().includes(q)
        );
      })
      .slice(0, 8);
  }, [properties, selectedIds, searchQuery]);

  const addStop = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) || prev.length >= MAX_STOPS ? prev : [...prev, id]));
  };

  const removeStop = (id: string) => {
    setSelectedIds((prev) => prev.filter((x) => x !== id));
  };

  const handleCopyItinerary = async () => {
    if (typeof navigator === 'undefined' || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(waText);
      setCopiedItinerary(true);
      window.setTimeout(() => setCopiedItinerary(false), 2000);
    } catch {
      /* ignore clipboard error */
    }
  };

  const handleConfirmTour = async (e: React.FormEvent) => {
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
      const stopIds = orderedStops.map((s) => s.id).join(', ');
      const res = await tlcApi.capturePublicLead({
        requirementType: 'Lease',
        carpetAreaBand: '1,500–5,000',
        fitOut: 'Warm Shell',
        name: leadName.trim(),
        phone: cleanPhone,
        projectName: `Tour (${orderedStops.length} stops${visitDate ? ` @ ${visitDate}` : ''}): ${stopIds}`.slice(0, 120),
        microMarket: orderedStops[0]?.locality || 'Pune',
        pageUrl:
          typeof window !== 'undefined'
            ? window.location.href
            : 'https://www.theleasingcompany.in/site-visit-planner',
        intent: 'site_visit',
      });
      setLeadDoneTag(res.ok && res.data?.lead?.tlcTag ? res.data.lead.tlcTag : 'TLC-TOUR');
    } catch {
      setLeadDoneTag('TLC-TOUR');
    } finally {
      setLeadSubmitting(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 py-8 sm:py-10 space-y-6">
      <div className="text-center space-y-2.5 max-w-2xl mx-auto">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-[#0F1115] border border-[#D4AF37]/50 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-[#D4AF37]">
          <Route className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Multi-Stop Pune Tour Planner</span>
        </div>
        <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-[#202629] dark:text-[#F5F5F2]">
          Commercial Site Visit Itinerary &amp; Route Planner
        </h1>
        <p className="text-xs sm:text-sm text-[#646D72] dark:text-[#9AA3A8]">
          Select up to 5 Pune commercial spaces, auto-order stops to reduce traffic zig-zagging, and open free Google Maps multi-stop directions in one click.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Controls & Property Selector */}
        <section className="lg:col-span-5 rounded-2xl bg-[#0F1115] border border-[#272E34] text-[#F5F5F2] p-5 space-y-5">
          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1 text-xs">
              <span className="font-bold uppercase tracking-wider text-[#D4AF37] flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Visit Date</span>
              </span>
              <input
                type="date"
                value={visitDate}
                onChange={(e) => setVisitDate(e.target.value)}
                className="w-full min-h-10 rounded-xl border border-[#2F373D] bg-[#171C20] px-2.5 text-xs text-white focus:outline-none focus:border-[#D4AF37]"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-bold uppercase tracking-wider text-[#D4AF37] flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Start Time</span>
              </span>
              <input
                type="time"
                value={startTimeHHMM}
                onChange={(e) => setStartTimeHHMM(e.target.value)}
                className="w-full min-h-10 rounded-xl border border-[#2F373D] bg-[#171C20] px-2.5 text-xs text-white focus:outline-none focus:border-[#D4AF37]"
              />
            </label>
          </div>

          <div className="space-y-1.5">
            <div className="text-xs font-bold uppercase tracking-wider text-[#D4AF37]">
              Duration Per Inspection
            </div>
            <div className="grid grid-cols-3 gap-2">
              {([30, 45, 60] as const).map((mins) => (
                <button
                  key={mins}
                  type="button"
                  onClick={() => setMinutesPerStop(mins)}
                  className={`py-2 rounded-lg border text-xs font-bold cursor-pointer ${
                    minutesPerStop === mins
                      ? 'border-[#D4AF37] bg-[#D4AF37] text-[#0F1115]'
                      : 'border-[#272E34] bg-[#171C20] text-[#B4BDC2]'
                  }`}
                >
                  {mins} min
                </button>
              ))}
            </div>
            <div className="text-[10px] text-[#9AA3A8]">Includes +25 min Pune traffic buffer between stops.</div>
          </div>

          {/* Search & Add Properties */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold uppercase tracking-wider text-[#D4AF37]">
                Add Properties ({selectedIds.length}/{MAX_STOPS})
              </span>
            </div>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#646D72] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search project or Pune locality…"
                className="w-full min-h-10 rounded-xl border border-[#2F373D] bg-[#171C20] pl-8 pr-3 text-xs text-white placeholder-[#646D72] focus:outline-none focus:border-[#D4AF37]"
              />
            </div>

            <div className="max-h-56 overflow-y-auto divide-y divide-[#272E34] rounded-xl border border-[#272E34] bg-[#171C20]">
              {filteredCandidates.length === 0 ? (
                <div className="p-3 text-xs text-[#9AA3A8] text-center">
                  No matching properties available to add.
                </div>
              ) : (
                filteredCandidates.map((p) => (
                  <div key={p.id} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-semibold text-white truncate">
                        {p.projectName || p.propertyType}
                      </div>
                      <div className="text-[10px] text-[#9AA3A8] truncate">{p.location}</div>
                    </div>
                    <button
                      type="button"
                      disabled={selectedIds.length >= MAX_STOPS}
                      onClick={() => addStop(p.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#D4AF37]/15 border border-[#D4AF37]/50 text-[#D4AF37] text-[11px] font-bold disabled:opacity-40 cursor-pointer shrink-0"
                    >
                      <Plus className="w-3 h-3" aria-hidden="true" />
                      <span>Add</span>
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </section>

        {/* Right: Ordered Vertical Timeline */}
        <section className="lg:col-span-7 rounded-2xl bg-[#0F1115] border border-[#D4AF37]/40 text-[#F5F5F2] p-5 sm:p-6 space-y-5 shadow-xl">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <MapPin className="w-4 h-4 text-[#D4AF37]" aria-hidden="true" />
              <span>Planned Tour Timeline ({schedule.length} Stops)</span>
            </h2>
            <button
              type="button"
              aria-pressed={optimizeRoute}
              onClick={() => setOptimizeRoute((v) => !v)}
              className={`px-3 py-1.5 rounded-full border text-[11px] font-bold cursor-pointer ${
                optimizeRoute
                  ? 'border-emerald-500/50 bg-emerald-950/60 text-emerald-300'
                  : 'border-[#343D44] bg-[#171C20] text-[#B4BDC2]'
              }`}
            >
              {optimizeRoute ? 'Route Optimized ✓' : 'Optimize Route Order'}
            </button>
          </div>

          {schedule.length === 0 ? (
            <div className="rounded-xl border border-[#272E34] bg-[#171C20] p-8 text-center text-xs text-[#9AA3A8]">
              Select 2–5 properties on the left (or shortlist properties on /properties) to build your timed Pune tour schedule.
            </div>
          ) : (
            <>
              <ol className="space-y-3">
                {schedule.map((stop) => (
                  <li
                    key={stop.id}
                    className="rounded-xl border border-[#272E34] bg-[#171C20] p-3.5 flex items-start justify-between gap-3"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <span className="w-7 h-7 rounded-full bg-[#D4AF37] text-[#0F1115] font-mono text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                        {stop.stopNumber}
                      </span>
                      <div className="min-w-0 space-y-0.5">
                        <div className="text-[11px] font-mono font-bold text-[#D4AF37]">
                          {stop.arrivalTime} – {stop.departureTime}
                        </div>
                        <div className="text-sm font-bold text-white truncate">{stop.title}</div>
                        <div className="text-[11px] text-[#B4BDC2]">
                          {stop.locality}, Pune · {stop.areaLabel} · {stop.priceLabel}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeStop(stop.id)}
                      aria-label={`Remove ${stop.title}`}
                      className="p-1.5 rounded-lg text-[#9AA3A8] hover:text-rose-300 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ol>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <a
                  href={mapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 min-h-11 px-4 rounded-xl bg-[#D4AF37] hover:bg-[#C5A028] text-[#0F1115] text-xs font-bold"
                >
                  <Navigation className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Open Multi-Stop Route in Google Maps</span>
                </a>
                <button
                  type="button"
                  onClick={() => void handleCopyItinerary()}
                  className="inline-flex items-center justify-center gap-1.5 min-h-11 px-4 rounded-xl border border-[#343D44] bg-[#171C20] hover:border-[#D4AF37] text-white text-xs font-semibold cursor-pointer"
                >
                  {copiedItinerary ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
                  )}
                  <span>{copiedItinerary ? 'Copied Itinerary!' : 'Copy WhatsApp Itinerary'}</span>
                </button>
              </div>
            </>
          )}

          {/* Confirm Tour Form */}
          <div className="pt-4 border-t border-[#272E34] space-y-2.5">
            <div className="text-xs font-bold text-white">Confirm Tour with TLC Advisor</div>
            {leadDoneTag ? (
              <div className="rounded-xl bg-emerald-950/50 border border-emerald-500/40 p-3 flex items-center gap-2 text-xs text-emerald-200">
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Tour confirmed ({leadDoneTag}). Our Pune advisor will coordinate keys and entry passes.</span>
              </div>
            ) : (
              <form onSubmit={handleConfirmTour} className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  type="text"
                  value={leadName}
                  onChange={(e) => setLeadName(e.target.value)}
                  placeholder="Your Name"
                  className="min-h-10 rounded-xl border border-[#2F373D] bg-[#171C20] px-3 text-xs text-white placeholder-[#646D72] focus:outline-none focus:border-[#D4AF37]"
                />
                <input
                  type="tel"
                  inputMode="numeric"
                  value={leadPhone}
                  onChange={(e) => setLeadPhone(e.target.value)}
                  placeholder="10-digit Mobile"
                  className="min-h-10 rounded-xl border border-[#2F373D] bg-[#171C20] px-3 text-xs text-white placeholder-[#646D72] focus:outline-none focus:border-[#D4AF37]"
                />
                <button
                  type="submit"
                  disabled={leadSubmitting || schedule.length === 0}
                  className="min-h-10 px-4 rounded-xl border border-[#D4AF37]/60 bg-[#171C20] hover:bg-[#1E242B] text-[#D4AF37] text-xs font-bold disabled:opacity-50 cursor-pointer"
                >
                  {leadSubmitting ? 'Confirming…' : 'Confirm Site Visit'}
                </button>
                {leadError && <div className="sm:col-span-3 text-[11px] text-rose-300">{leadError}</div>}
              </form>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};

export default SiteVisitPlannerScreen;
