import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Bell,
  Building2,
  CheckCircle2,
  MapPin,
  Maximize2,
  TrendingUp,
} from 'lucide-react';
import { tlcApi } from '../lib/apiClient.ts';
import { formatIndianCurrency, formatNumber } from '../utils/calculations.ts';
import { normalizePuneLocality, slugifyLocality } from '../utils/marketPulse.ts';
import {
  getProjectLiveInventoryRollup,
  type ProjectRollupProjectInput,
  type ProjectRollupPropertyInput,
  type RollupTransactionFilter,
} from '../utils/projectInventoryRollup.ts';

export interface ProjectLiveInventorySectionProps {
  project: ProjectRollupProjectInput;
  allProperties: readonly ProjectRollupPropertyInput[];
}

const AREA_BAND_OPTIONS = [
  'Under 1,000 sq.ft',
  '1,000 – 2,500 sq.ft',
  '2,500 – 5,000 sq.ft',
  '5,000 – 10,000 sq.ft',
  '10,000+ sq.ft',
] as const;

export const ProjectLiveInventorySection: React.FC<ProjectLiveInventorySectionProps> = ({
  project,
  allProperties,
}) => {
  const [filter, setFilter] = useState<RollupTransactionFilter>('all');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [areaBand, setAreaBand] = useState<string>(AREA_BAND_OPTIONS[1]);
  const [reqType, setReqType] = useState<'Lease' | 'Buy' | 'Pre-Leased'>('Lease');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedTag, setSubmittedTag] = useState<string | null>(null);

  const rollup = useMemo(
    () => getProjectLiveInventoryRollup(project, allProperties),
    [project, allProperties]
  );

  const projectTitle =
    project.officialName || project.name || project.projectName || 'This Building';
  const localityLabel =
    normalizePuneLocality(project.locality || project.microMarket || project.location || '') ||
    'Pune';
  const nearbyHref =
    localityLabel && localityLabel !== 'Pune'
      ? `/commercial/${slugifyLocality(localityLabel)}-office-lease`
      : '/properties';

  const filteredListings = useMemo(() => {
    if (filter === 'all') return rollup.activeProperties;
    return rollup.activeProperties.filter((p) => p.transactionBucket === filter);
  }, [rollup.activeProperties, filter]);

  const handleWaitlistSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const digits = phone.replace(/\D/g, '').slice(-10);
    if (!name.trim()) {
      setErrorMsg('Please enter your name.');
      return;
    }
    if (digits.length !== 10) {
      setErrorMsg('Please enter a valid 10-digit mobile number.');
      return;
    }

    setSubmitting(true);
    try {
      const pageUrl =
        typeof window !== 'undefined' && window.location ? window.location.href : '';
      const res = await tlcApi.capturePublicLead({
        requirementType: reqType,
        carpetAreaBand: areaBand,
        fitOut: 'Warm Shell',
        name: name.trim(),
        phone: digits,
        projectId: project.id || null,
        projectName: projectTitle,
        microMarket: localityLabel,
        pageUrl,
        intent: 'requirement_match',
      });
      if (!res.ok) {
        setErrorMsg(res.message || 'Could not register your waitlist request. Please try again.');
        return;
      }
      setSubmittedTag(res.data?.lead?.tlcTag || 'WAITLIST-LOGGED');
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Could not register your waitlist request. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (rollup.counts.all === 0) {
    return (
      <section
        aria-label={`Join ${projectTitle} Space Waitlist`}
        className="rounded-2xl border border-[#2A2E37] bg-[#0F1115] p-5 sm:p-6 text-[#F5F5F2] shadow-[0_12px_32px_rgba(0,0,0,0.28)]"
      >
        <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
          <div className="max-w-lg space-y-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-[#E8C766]">
              <Bell className="h-3 w-3" aria-hidden="true" />
              Currently Fully Occupied / Off-Market
            </span>
            <h2 className="text-lg sm:text-xl font-bold tracking-tight text-white">
              Join {projectTitle} Space Waitlist
            </h2>
            <p className="text-xs sm:text-sm text-[#A3ABB5] leading-relaxed">
              There are no active public listings in {projectTitle} right now. Leave your requirement
              and our Pune commercial desk will notify you as soon as an off-market or upcoming unit
              opens up.
            </p>
            <div className="pt-2">
              <a
                href={nearbyHref}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-3.5 py-2 text-xs font-semibold text-[#E8C766] transition-colors hover:bg-[#D4AF37]/20"
              >
                Explore Nearby {localityLabel} Spaces
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </div>
          </div>

          <div className="w-full max-w-md rounded-xl border border-[#2A2E37] bg-[#161920] p-4">
            {submittedTag ? (
              <div className="space-y-2 py-3 text-center">
                <CheckCircle2 className="mx-auto h-8 w-8 text-[#D4AF37]" aria-hidden="true" />
                <h3 className="text-sm font-bold text-white">You&apos;re on the Waitlist</h3>
                <p className="text-xs text-[#A3ABB5]">
                  Reference ID:{' '}
                  <span className="font-mono font-semibold text-[#E8C766]">{submittedTag}</span>.
                  Our advisory desk will reach out with upcoming options in {projectTitle}.
                </p>
              </div>
            ) : (
              <form onSubmit={handleWaitlistSubmit} className="space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#E8C766]">
                  Notify Me When Space Opens in {projectTitle}
                </h3>

                <div className="grid grid-cols-3 gap-1.5 rounded-lg bg-[#0F1115] p-1">
                  {(['Lease', 'Buy', 'Pre-Leased'] as const).map((option) => (
                    <button
                      key={option}
                      type="button"
                      onClick={() => setReqType(option)}
                      className={`min-h-8 rounded-md px-2 text-[11px] font-semibold transition-colors ${
                        reqType === option
                          ? 'bg-[#D4AF37] text-[#0F1115]'
                          : 'text-[#A3ABB5] hover:text-white'
                      }`}
                    >
                      {option}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <input
                    type="text"
                    placeholder="Your Name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="min-h-10 w-full rounded-lg border border-[#2E3440] bg-[#0F1115] px-3 text-xs text-white placeholder-[#6F7885] focus:border-[#D4AF37] focus:outline-none"
                  />
                  <input
                    type="tel"
                    inputMode="numeric"
                    placeholder="10-digit Mobile"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="min-h-10 w-full rounded-lg border border-[#2E3440] bg-[#0F1115] px-3 text-xs text-white placeholder-[#6F7885] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>

                <select
                  aria-label="Preferred Area Band"
                  value={areaBand}
                  onChange={(e) => setAreaBand(e.target.value)}
                  className="min-h-10 w-full rounded-lg border border-[#2E3440] bg-[#0F1115] px-3 text-xs text-white focus:border-[#D4AF37] focus:outline-none"
                >
                  {AREA_BAND_OPTIONS.map((band) => (
                    <option key={band} value={band}>
                      {band}
                    </option>
                  ))}
                </select>

                {errorMsg && <p className="text-[11px] font-medium text-red-400">{errorMsg}</p>}

                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-10 w-full rounded-lg bg-[#D4AF37] px-4 py-2 text-xs font-bold text-[#0F1115] transition-colors hover:bg-[#E5C158] disabled:opacity-60"
                >
                  {submitting ? 'Submitting...' : 'Notify Me When Available'}
                </button>
              </form>
            )}
          </div>
        </div>
      </section>
    );
  }

  const tabs: Array<{ key: RollupTransactionFilter; label: string; count: number }> = [
    { key: 'all', label: 'All', count: rollup.counts.all },
    { key: 'lease', label: 'For Lease', count: rollup.counts.lease },
    { key: 'sale', label: 'For Sale', count: rollup.counts.sale },
    { key: 'pre_leased', label: 'Pre-Leased', count: rollup.counts.preLeased },
  ];

  const primaryPsfRange =
    filter === 'sale' || filter === 'pre_leased'
      ? rollup.salePsfRange
      : rollup.leasePsfRange || rollup.salePsfRange;
  const primaryPsfSuffix =
    filter === 'sale' || filter === 'pre_leased' || (!rollup.leasePsfRange && rollup.salePsfRange)
      ? '/sq.ft'
      : '/sq.ft/mo';

  return (
    <section
      aria-label={`Available Spaces in ${projectTitle}`}
      className="rounded-2xl border border-[#2A2E37] bg-[#0F1115] p-4 sm:p-6 text-[#F5F5F2] shadow-[0_12px_32px_rgba(0,0,0,0.28)] space-y-4"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#D4AF37]">
            Live Building Inventory
          </p>
          <h2 className="mt-0.5 text-lg font-bold tracking-tight text-white">
            Available Spaces in {projectTitle}
          </h2>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {tabs.map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setFilter(tab.key)}
              disabled={tab.key !== 'all' && tab.count === 0}
              className={`min-h-9 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                filter === tab.key
                  ? 'border-[#D4AF37] bg-[#D4AF37] text-[#0F1115]'
                  : 'border-[#2E3440] bg-[#161920] text-[#C5CCD6] hover:border-[#D4AF37]/60'
              }`}
            >
              {tab.label} ({tab.count})
            </button>
          ))}
        </div>
      </div>

      {/* Building summary strip */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        <div className="rounded-xl border border-[#262B34] bg-[#161920] px-3.5 py-2.5">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-[#8E96A3]">
            Active Units
          </div>
          <div className="mt-0.5 text-base font-bold text-white">
            {rollup.counts.all} {rollup.counts.all === 1 ? 'Space' : 'Spaces'}
          </div>
        </div>
        <div className="rounded-xl border border-[#262B34] bg-[#161920] px-3.5 py-2.5">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-[#8E96A3]">
            Carpet Area Range
          </div>
          <div className="mt-0.5 text-base font-bold text-white">
            {rollup.areaRangeSqft
              ? rollup.areaRangeSqft.min === rollup.areaRangeSqft.max
                ? `${formatNumber(rollup.areaRangeSqft.min)} sq.ft`
                : `${formatNumber(rollup.areaRangeSqft.min)} – ${formatNumber(rollup.areaRangeSqft.max)} sq.ft`
              : 'On Request'}
          </div>
        </div>
        <div className="rounded-xl border border-[#262B34] bg-[#161920] px-3.5 py-2.5">
          <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-[#8E96A3]">
            <TrendingUp className="h-3 w-3 text-[#D4AF37]" aria-hidden="true" />
            Indicative PSF Range
          </div>
          <div className="mt-0.5 text-base font-bold text-[#E8C766]">
            {primaryPsfRange
              ? primaryPsfRange.min === primaryPsfRange.max
                ? `₹${formatNumber(primaryPsfRange.min)}${primaryPsfSuffix}`
                : `₹${formatNumber(primaryPsfRange.min)} – ₹${formatNumber(primaryPsfRange.max)}${primaryPsfSuffix}`
              : 'Price on request'}
          </div>
        </div>
      </div>

      {/* Vault-safe cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {filteredListings.map((item) => (
          <a
            key={item.id}
            href={item.href}
            className="group flex flex-col overflow-hidden rounded-xl border border-[#2A2E37] bg-[#161920] transition-all duration-200 hover:-translate-y-0.5 hover:border-[#D4AF37]/70"
          >
            <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#1D212A]">
              <img
                src={item.heroImageUrl}
                alt={`${item.title} ${item.assetType} in ${item.locality}`}
                loading="lazy"
                className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
              />
              <span className="absolute left-2.5 top-2.5 rounded-full border border-[#D4AF37]/50 bg-[#0F1115]/85 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#E8C766] backdrop-blur-sm">
                {item.transactionBucket === 'pre_leased'
                  ? 'Pre-Leased'
                  : item.transactionBucket === 'sale'
                    ? 'For Sale'
                    : 'For Lease'}
              </span>
              {item.isFallbackImage && (
                <span className="absolute bottom-2 left-2.5 rounded-md bg-[#0F1115]/75 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-[#C5CCD6] backdrop-blur-sm">
                  Representative Image
                </span>
              )}
            </div>

            <div className="flex flex-1 flex-col gap-2 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="truncate text-sm font-bold text-white group-hover:text-[#E8C766]">
                  {item.assetType} • {item.furnishing}
                </h3>
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#A3ABB5]">
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3 w-3 text-[#D4AF37]" aria-hidden="true" />
                  {item.locality}
                </span>
                {item.carpetAreaSqFt > 0 && (
                  <span className="inline-flex items-center gap-1">
                    <Maximize2 className="h-3 w-3 text-[#8E96A3]" aria-hidden="true" />
                    {formatNumber(item.carpetAreaSqFt)} sq.ft
                  </span>
                )}
                <span className="inline-flex items-center gap-1">
                  <Building2 className="h-3 w-3 text-[#8E96A3]" aria-hidden="true" />
                  {item.propertyCode}
                </span>
              </div>

              <div className="mt-auto flex items-end justify-between gap-2 border-t border-[#262B34] pt-2.5">
                <div>
                  <div className="text-sm font-bold text-white">
                    {!item.isPriceHidden && item.amount > 0
                      ? formatIndianCurrency(item.amount, item.isRental)
                      : 'Price on request'}
                  </div>
                  {!item.isPriceHidden && item.psf > 0 && (
                    <div className="text-[10px] text-[#9AA3AF]">
                      ₹{formatNumber(item.psf)}/sq.ft{item.isRental ? '/mo' : ''}
                    </div>
                  )}
                </div>
                <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-[#D4AF37]">
                  View Space
                  <ArrowRight className="h-3 w-3" aria-hidden="true" />
                </span>
              </div>
            </div>
          </a>
        ))}
      </div>
    </section>
  );
};
