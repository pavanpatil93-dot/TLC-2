import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Building2, MapPin, Search } from 'lucide-react';
import { useTlcStore } from '../store/useTlcStore.ts';
import { buildDeveloperPortfolios } from '../utils/developerPortfolios.ts';
import { applyPageSeoMeta } from '../utils/seoMeta.ts';

export const DevelopersDirectoryScreen: React.FC = () => {
  const { projects, properties } = useTlcStore();
  const [query, setQuery] = useState('');

  const portfolios = useMemo(
    () => buildDeveloperPortfolios(projects, properties),
    [projects, properties]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return portfolios;
    return portfolios.filter(
      (dev) =>
        dev.displayName.toLowerCase().includes(q) ||
        dev.microMarkets.some((loc) => loc.toLowerCase().includes(q))
    );
  }, [portfolios, query]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    applyPageSeoMeta({
      title: 'Pune Commercial Developers Directory | The Leasing Company',
      description:
        'Explore top commercial real estate developers in Pune with published IT parks, Grade-A offices, retail towers, and live available spaces.',
      canonicalUrl: 'https://www.theleasingcompany.in/developers',
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: 'Pune Commercial Developers Directory',
        url: 'https://www.theleasingcompany.in/developers',
        description:
          'Curated directory of commercial builders and IT park developers across Pune micro-markets.',
      },
    });
  }, []);

  return (
    <div className="min-h-screen bg-[#0F1115] px-4 py-8 text-[#F5F5F2] sm:px-6 lg:px-8">
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="rounded-2xl border border-[#2A2E37] bg-[#161920] p-6 sm:p-8 shadow-[0_12px_32px_rgba(0,0,0,0.3)]">
          <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-[#D4AF37]">
            Pune Commercial Real Estate
          </p>
          <h1 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight text-white">
            Commercial Developers Directory
          </h1>
          <p className="mt-2 max-w-2xl text-xs sm:text-sm text-[#A3ABB5]">
            Browse published commercial towers, business parks, and live available offices or retail
            spaces by Pune&apos;s leading commercial developers.
          </p>

          <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative w-full max-w-md">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6F7885]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search developer or Pune micro-market..."
                className="min-h-10 w-full rounded-lg border border-[#2E3440] bg-[#0F1115] pl-9 pr-3 text-xs text-white placeholder-[#6F7885] focus:border-[#D4AF37] focus:outline-none"
              />
            </div>
            <div className="text-xs font-semibold text-[#C5CCD6]">
              <span className="text-[#E8C766]">{filtered.length}</span> Active Commercial{' '}
              {filtered.length === 1 ? 'Developer' : 'Developers'}
            </div>
          </div>
        </header>

        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-[#2A2E37] bg-[#161920] p-10 text-center">
            <Building2 className="mx-auto h-8 w-8 text-[#D4AF37]" aria-hidden="true" />
            <h2 className="mt-3 text-base font-bold text-white">No matching developers found</h2>
            <p className="mt-1 text-xs text-[#A3ABB5]">
              Try searching for a different developer name or Pune hub such as Kharadi or Baner.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((dev) => (
              <a
                key={dev.slug}
                href={`/developers/${encodeURIComponent(dev.slug)}`}
                className="group flex flex-col rounded-2xl border border-[#2A2E37] bg-[#161920] p-5 transition-all duration-200 hover:-translate-y-0.5 hover:border-[#D4AF37]/70"
              >
                <div className="flex items-start justify-between gap-3">
                  <h2 className="text-base font-bold text-white transition-colors group-hover:text-[#E8C766]">
                    {dev.displayName}
                  </h2>
                  {dev.activeListingCount > 0 && (
                    <span className="shrink-0 rounded-full border border-[#D4AF37]/50 bg-[#D4AF37]/10 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#E8C766]">
                      {dev.activeListingCount} Live
                    </span>
                  )}
                </div>

                <div className="mt-2 flex items-center gap-2 text-xs text-[#C5CCD6]">
                  <Building2 className="h-3.5 w-3.5 text-[#D4AF37]" aria-hidden="true" />
                  <span>
                    {dev.projectCount} Published Commercial{' '}
                    {dev.projectCount === 1 ? 'Project' : 'Projects'}
                  </span>
                </div>

                {dev.microMarkets.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {dev.microMarkets.map((hub) => (
                      <span
                        key={hub}
                        className="inline-flex items-center gap-1 rounded-md border border-[#262B34] bg-[#0F1115] px-2 py-0.5 text-[11px] text-[#A3ABB5]"
                      >
                        <MapPin className="h-2.5 w-2.5 text-[#8E96A3]" aria-hidden="true" />
                        {hub}
                      </span>
                    ))}
                  </div>
                )}

                <div className="mt-auto flex items-center justify-between border-t border-[#262B34] pt-3 mt-4 text-xs font-semibold text-[#D4AF37]">
                  <span>View Portfolio</span>
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                </div>
              </a>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default DevelopersDirectoryScreen;
