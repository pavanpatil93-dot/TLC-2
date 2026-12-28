import React, { useEffect, useMemo } from 'react';
import { ArrowRight, Building2, MapPin } from 'lucide-react';
import { applyPageSeoMeta } from '../utils/seoMeta';
import {
  filterPropertiesForSeoSlug,
  parseProgrammaticCommercialSlug,
  type ProgrammaticFilterItem,
} from '../utils/programmaticSeoSlug';

export interface CommercialSeoLandingPageProps {
  slug: string;
  properties: readonly ProgrammaticFilterItem[];
}

export const CommercialSeoLandingPage: React.FC<CommercialSeoLandingPageProps> = ({
  slug,
  properties,
}) => {
  const parsed = useMemo(() => parseProgrammaticCommercialSlug(slug), [slug]);
  const matching = useMemo(
    () => filterPropertiesForSeoSlug(properties, parsed),
    [properties, parsed]
  );

  const psfStats = useMemo(() => {
    const isLease = parsed.transactionType === 'lease' || parsed.transactionType === null;
    const minBound = isLease ? 10 : 1000;
    const maxBound = isLease ? 1500 : 150000;
    const psfs: number[] = [];
    for (const p of matching) {
      const area = Number(p.carpetAreaSqFt || p.builtUpAreaSqFt || 0);
      const price = Number(isLease ? p.priceOrRent || 0 : p.priceSale || p.priceOrRent || 0);
      if (area > 0 && price > 0) {
        const rate = price / area;
        if (rate >= minBound && rate <= maxBound) psfs.push(rate);
      }
    }
    if (psfs.length === 0) return null;
    psfs.sort((a, b) => a - b);
    return {
      minPsf: Math.round(psfs[0]),
      maxPsf: Math.round(psfs[psfs.length - 1]),
      unitLabel: isLease ? '/sq.ft./mo' : '/sq.ft.',
    };
  }, [matching, parsed.transactionType]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const jsonLd = {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: parsed.h1Title,
      description: parsed.metaDescription,
      url: parsed.canonicalUrl,
      mainEntity: {
        '@type': 'ItemList',
        numberOfItems: matching.length,
        itemListElement: matching.slice(0, 12).map((item, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          name: `${item.projectName || 'Commercial Space'} — ${item.location || 'Pune'}`,
          url: `https://www.theleasingcompany.in/property/${encodeURIComponent(String(item.propertyCode || item.id))}`,
        })),
      },
    };
    applyPageSeoMeta({
      title: parsed.metaTitle,
      description: parsed.metaDescription,
      canonicalUrl: parsed.canonicalUrl,
      noindex: matching.length === 0,
      jsonLd,
    });
  }, [parsed, matching]);

  return (
    <div className="max-w-6xl mx-auto px-4 py-6 space-y-6">
      <header className="rounded-2xl border border-[#2A3138] bg-[#121619] text-white p-5 sm:p-7 space-y-3">
        <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#F48A5D]">
          <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
          The Leasing Company · Pune Commercial Directory
        </div>
        <h1 className="text-xl sm:text-3xl font-extrabold tracking-tight">
          {parsed.h1Title}
        </h1>
        <p className="text-xs sm:text-sm text-[#C2C9CE] max-w-2xl">
          {parsed.metaDescription}
        </p>

        <div className="flex flex-wrap items-center gap-3 pt-1 text-xs font-semibold">
          <span className="rounded-lg bg-[#1F262C] border border-[#343D44] px-3 py-1.5 font-mono-num">
            {matching.length} active {matching.length === 1 ? 'listing' : 'listings'}
          </span>
          {psfStats ? (
            <span className="rounded-lg bg-[#E96932]/15 border border-[#E96932]/40 text-[#F48A5D] px-3 py-1.5 font-mono-num">
              Indicative: ₹{psfStats.minPsf.toLocaleString('en-IN')} – ₹{psfStats.maxPsf.toLocaleString('en-IN')} {psfStats.unitLabel}
            </span>
          ) : null}
        </div>
      </header>

      {matching.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#DCD8D0] dark:border-[#2F373D] bg-[#FAF9F6] dark:bg-[#171C20] p-6 text-center space-y-2">
          <Building2 className="w-8 h-8 mx-auto text-[#E96932]" aria-hidden="true" />
          <h2 className="text-base font-bold">No exact live listings right now</h2>
          <p className="text-xs text-[#646D72] dark:text-[#9AA3A8] max-w-md mx-auto">
            This page is marked <code>noindex, follow</code> while inventory updates. Explore neighboring Pune commercial hubs below or browse all active spaces.
          </p>
          <a
            href="/properties"
            className="inline-flex items-center gap-1.5 mt-2 min-h-10 px-4 rounded-xl bg-[#E96932] text-[#121619] text-xs font-bold"
          >
            Explore All Properties
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </a>
        </div>
      ) : (
        <section aria-label="Matching commercial spaces" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {matching.map((item) => {
            const area = Number(item.carpetAreaSqFt || item.builtUpAreaSqFt || 0);
            const isLease = parsed.transactionType === 'lease' || parsed.transactionType === null;
            const amount = Number(isLease ? item.priceOrRent || 0 : item.priceSale || item.priceOrRent || 0);
            const href = `/property/${encodeURIComponent(String(item.propertyCode || item.id))}`;
            return (
              <a
                key={item.id}
                href={href}
                className="rounded-xl border border-[#E6E3DD] dark:border-[#2A3138] bg-white dark:bg-[#171C20] p-4 hover:border-[#E96932] transition-colors flex flex-col justify-between gap-2"
              >
                <div className="space-y-1">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#B84514] dark:text-[#F48A5D]">
                    {item.propertyType || 'Commercial'}
                  </p>
                  <h2 className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2] line-clamp-1">
                    {item.projectName || 'Commercial Space'}
                  </h2>
                  <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                    {item.location || parsed.locality || 'Pune'}
                  </p>
                </div>
                <div className="pt-2 border-t border-[#ECE9E3] dark:border-[#252C32] flex items-center justify-between text-xs font-semibold">
                  <span className="font-mono-num">
                    {area > 0 ? `${area.toLocaleString('en-IN')} sq.ft.` : 'Area on Request'}
                  </span>
                  <span className="font-mono-num text-[#157A3D] dark:text-emerald-300">
                    {amount > 0 ? `₹${amount.toLocaleString('en-IN')}${isLease ? '/mo' : ''}` : 'On Request'}
                  </span>
                </div>
              </a>
            );
          })}
        </section>
      )}

      {/* Internal cross-links so programmatic pages are never orphaned */}
      <nav aria-label="Neighboring commercial markets" className="rounded-2xl border border-[#E6E3DD] dark:border-[#2A3138] bg-[#FAF9F6] dark:bg-[#171C20] p-4 sm:p-5 space-y-2.5">
        <h2 className="text-xs font-bold uppercase tracking-wider text-[#646D72] dark:text-[#9AA3A8]">
          Explore Related Pune Markets
        </h2>
        <div className="flex flex-wrap gap-2">
          {parsed.crossLinks.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="min-h-9 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] hover:border-[#E96932] text-xs font-semibold inline-flex items-center gap-1.5"
            >
              {link.label}
              <ArrowRight className="w-3 h-3 text-[#E96932]" aria-hidden="true" />
            </a>
          ))}
        </div>
      </nav>
    </div>
  );
};
