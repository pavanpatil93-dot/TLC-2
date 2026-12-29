import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  MapPin,
  Maximize2,
} from 'lucide-react';
import { tlcApi } from '../lib/apiClient.ts';
import { useTlcStore } from '../store/useTlcStore.ts';
import { formatIndianCurrency, formatNumber } from '../utils/calculations.ts';
import { buildDeveloperPortfolios } from '../utils/developerPortfolios.ts';
import { applyPageSeoMeta } from '../utils/seoMeta.ts';

export interface DeveloperPortfolioScreenProps {
  slug?: string;
}

const AREA_BAND_OPTIONS = [
  'Under 1,000 sq.ft',
  '1,000 – 2,500 sq.ft',
  '2,500 – 5,000 sq.ft',
  '5,000 – 10,000 sq.ft',
  '10,000+ sq.ft',
] as const;

function resolveSlugFromLocation(propSlug?: string): string {
  if (propSlug && propSlug.trim()) return propSlug.trim().toLowerCase();
  if (typeof window === 'undefined' || !window.location?.pathname) return '';
  const match = window.location.pathname.match(/^\/developers\/([^/?#]+)/i);
  if (!match) return '';
  try {
    return decodeURIComponent(match[1]).trim().toLowerCase();
  } catch {
    return match[1].trim().toLowerCase();
  }
}

export const DeveloperPortfolioScreen: React.FC<DeveloperPortfolioScreenProps> = ({
  slug: propSlug,
}) => {
  const { projects, properties } = useTlcStore();
  const slug = resolveSlugFromLocation(propSlug);

  const portfolio = useMemo(() => {
    if (!slug) return null;
    const all = buildDeveloperPortfolios(projects, properties);
    return all.find((d) => d.slug.toLowerCase() === slug) || null;
  }, [projects, properties, slug]);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [reqType, setReqType] = useState<'Lease' | 'Buy' | 'Pre-Leased'>('Lease');
  const [areaBand, setAreaBand] = useState<string>(AREA_BAND_OPTIONS[1]);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedTag, setSubmittedTag] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    if (!portfolio || portfolio.projectCount === 0) {
      applyPageSeoMeta({
        title: 'Developer Portfolio Not Found | The Leasing Company',
        description: 'Explore active commercial developers and Grade-A towers across Pune.',
        canonicalUrl: `https://www.theleasingcompany.in/developers/${encodeURIComponent(slug)}`,
        noindex: true,
      });
      return;
    }

    const hubs = portfolio.microMarkets.join(', ') || 'Pune';
    applyPageSeoMeta({
      title: `${portfolio.displayName} Commercial Projects in Pune | The Leasing Company`,
      description: `Explore ${portfolio.projectCount} published commercial projects by ${portfolio.displayName} across ${hubs} with ${portfolio.activeListingCount} live available spaces.`,
      canonicalUrl: `https://www.theleasingcompany.in/developers/${encodeURIComponent(portfolio.slug)}`,
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'Organization',
        name: portfolio.displayName,
        url: `https://www.theleasingcompany.in/developers/${encodeURIComponent(portfolio.slug)}`,
        areaServed: 'Pune, India',
      },
    });
  }, [portfolio, slug]);

  const handleLeadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!portfolio) return;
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
        projectName: `${portfolio.displayName} (Developer Direct Inquiry)`,
        microMarket: portfolio.microMarkets[0] || 'Pune',
        pageUrl,
        intent: 'requirement_match',
      });
      if (!res.ok) {
        setErrorMsg(res.message || 'Unable to submit request right now.');
        return;
      }
      setSubmittedTag(res.data?.lead?.tlcTag || 'DEV-INQUIRY');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to submit request right now.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!portfolio || portfolio.projectCount === 0) {
    return (
      <div className="min-h-screen bg-[#0F1115] px-4 py-12 text-[#F5F5F2] sm:px-6">
        <div className="mx-auto max-w-2xl rounded-2xl border border-[#2A2E37] bg-[#161920] p-8 text-center space-y-4">
          <Building2 className="mx-auto h-10 w-10 text-[#D4AF37]" aria-hidden="true" />
          <h1 className="text-xl font-bold text-white">Developer Portfolio Unavailable</h1>
          <p className="text-xs sm:text-sm text-[#A3ABB5]">
            We couldn&apos;t find published commercial projects for this developer slug. Browse our
            active Pune commercial developers directory instead.
          </p>
          <a
            href="/developers"
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[#D4AF37] px-4 py-2 text-xs font-bold text-[#0F1115] hover:bg-[#E5C158]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to Developers Directory
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0F1115] px-4 py-8 text-[#F5F5F2] sm:px-6 lg:px-8">
      <div className="mx-auto max-w-6xl space-y-8">
        <div>
          <a
            href="/developers"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#D4AF37] hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            All Pune Commercial Developers
          </a>
        </div>

        {/* Executive Header */}
        <header className="rounded-2xl border border-[#2A2E37] bg-[#161920] p-6 sm:p-8 shadow-[0_12px_32px_rgba(0,0,0,0.3)]">
          <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-[#D4AF37]">
            Commercial Developer Portfolio
          </p>
          <h1 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight text-white">
            {portfolio.displayName}
          </h1>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-[#262B34] bg-[#0F1115] px-4 py-3">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#8E96A3]">
                Published Projects
              </div>
              <div className="mt-0.5 text-lg font-bold text-white">{portfolio.projectCount}</div>
            </div>
            <div className="rounded-xl border border-[#262B34] bg-[#0F1115] px-4 py-3">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#8E96A3]">
                Live Available Spaces
              </div>
              <div className="mt-0.5 text-lg font-bold text-[#E8C766]">
                {portfolio.activeListingCount}
              </div>
            </div>
            <div className="rounded-xl border border-[#262B34] bg-[#0F1115] px-4 py-3">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#8E96A3]">
                Key Pune Hubs
              </div>
              <div className="mt-0.5 truncate text-sm font-semibold text-white">
                {portfolio.microMarkets.join(', ') || 'Pune'}
              </div>
            </div>
          </div>
        </header>

        {/* Published Projects Grid */}
        <section className="space-y-4">
          <h2 className="text-lg font-bold tracking-tight text-white">
            Published Commercial Projects by {portfolio.displayName}
          </h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {portfolio.projects.map((prj) => (
              <a
                key={prj.id}
                href={prj.href}
                className="group flex flex-col overflow-hidden rounded-xl border border-[#2A2E37] bg-[#161920] transition-all duration-200 hover:-translate-y-0.5 hover:border-[#D4AF37]/70"
              >
                <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#1D212A]">
                  <img
                    src={prj.heroImageUrl}
                    alt={`${prj.officialName} in ${prj.locality}, Pune`}
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                  />
                  {prj.activeListingCount > 0 && (
                    <span className="absolute left-2.5 top-2.5 rounded-full border border-[#D4AF37]/50 bg-[#0F1115]/85 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#E8C766]">
                      {prj.activeListingCount} Available
                    </span>
                  )}
                </div>
                <div className="flex flex-1 flex-col gap-1.5 p-4">
                  <h3 className="text-sm font-bold text-white group-hover:text-[#E8C766]">
                    {prj.officialName}
                  </h3>
                  <div className="flex items-center gap-1 text-xs text-[#A3ABB5]">
                    <MapPin className="h-3 w-3 text-[#D4AF37]" aria-hidden="true" />
                    <span>{prj.locality}</span>
                  </div>
                  <div className="mt-auto flex items-center justify-between border-t border-[#262B34] pt-2.5 text-[11px] font-semibold text-[#C5CCD6]">
                    <span>{prj.category}</span>
                    <span className="inline-flex items-center gap-0.5 text-[#D4AF37]">
                      View Project
                      <ArrowRight className="h-3 w-3" aria-hidden="true" />
                    </span>
                  </div>
                </div>
              </a>
            ))}
          </div>
        </section>

        {/* Live Available Spaces */}
        {portfolio.activeProperties.length > 0 && (
          <section className="space-y-4">
            <h2 className="text-lg font-bold tracking-tight text-white">
              Live Available Spaces Across {portfolio.displayName} Buildings
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {portfolio.activeProperties.map((item) => (
                <a
                  key={item.id}
                  href={item.href}
                  className="group flex flex-col rounded-xl border border-[#2A2E37] bg-[#161920] p-4 transition-colors hover:border-[#D4AF37]/70"
                >
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="truncate text-sm font-bold text-white group-hover:text-[#E8C766]">
                      {item.title}
                    </h3>
                    <span className="shrink-0 rounded-full border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-2 py-0.5 text-[10px] font-semibold text-[#E8C766]">
                      {item.transactionBucket === 'pre_leased'
                        ? 'Pre-Leased'
                        : item.transactionBucket === 'sale'
                          ? 'For Sale'
                          : 'For Lease'}
                    </span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#A3ABB5]">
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
                  </div>
                  <div className="mt-3 flex items-end justify-between border-t border-[#262B34] pt-2.5">
                    <div className="text-sm font-bold text-white">
                      {!item.isPriceHidden && item.amount > 0
                        ? formatIndianCurrency(item.amount, item.isRental)
                        : 'Price on request'}
                    </div>
                    <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-[#D4AF37]">
                      View Space
                      <ArrowRight className="h-3 w-3" aria-hidden="true" />
                    </span>
                  </div>
                </a>
              ))}
            </div>
          </section>
        )}

        {/* Request Direct Inventory & Pricing Lead Form */}
        <section className="rounded-2xl border border-[#2A2E37] bg-[#161920] p-6 sm:p-7">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
            <div className="max-w-lg space-y-2">
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#D4AF37]">
                Developer Direct Desk
              </p>
              <h2 className="text-lg sm:text-xl font-bold text-white">
                Request Direct Commercial Options
              </h2>
              <p className="text-xs sm:text-sm text-[#A3ABB5]">
                Get current developer-direct availability, floor plates, and indicative pricing across{' '}
                {portfolio.displayName}&apos;s Pune commercial portfolio.
              </p>
            </div>

            <div className="w-full max-w-md rounded-xl border border-[#262B34] bg-[#0F1115] p-4">
              {submittedTag ? (
                <div className="space-y-2 py-3 text-center">
                  <CheckCircle2 className="mx-auto h-8 w-8 text-[#D4AF37]" aria-hidden="true" />
                  <h3 className="text-sm font-bold text-white">Request Received</h3>
                  <p className="text-xs text-[#A3ABB5]">
                    Reference:{' '}
                    <span className="font-mono font-semibold text-[#E8C766]">{submittedTag}</span>.
                    Our Pune advisory desk will share curated options shortly.
                  </p>
                </div>
              ) : (
                <form onSubmit={handleLeadSubmit} className="space-y-3">
                  <div className="grid grid-cols-3 gap-1.5 rounded-lg bg-[#161920] p-1">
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
                      className="min-h-10 w-full rounded-lg border border-[#2E3440] bg-[#161920] px-3 text-xs text-white placeholder-[#6F7885] focus:border-[#D4AF37] focus:outline-none"
                    />
                    <input
                      type="tel"
                      inputMode="numeric"
                      placeholder="10-digit Mobile"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="min-h-10 w-full rounded-lg border border-[#2E3440] bg-[#161920] px-3 text-xs text-white placeholder-[#6F7885] focus:border-[#D4AF37] focus:outline-none"
                    />
                  </div>
                  <select
                    aria-label="Preferred Area Band"
                    value={areaBand}
                    onChange={(e) => setAreaBand(e.target.value)}
                    className="min-h-10 w-full rounded-lg border border-[#2E3440] bg-[#161920] px-3 text-xs text-white focus:border-[#D4AF37] focus:outline-none"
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
                    {submitting
                      ? 'Submitting...'
                      : 'Request Developer Direct Inventory & Pricing'}
                  </button>
                </form>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};

export default DeveloperPortfolioScreen;
