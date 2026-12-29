import React, { useMemo } from 'react';
import { ArrowRight, Building2, MapPin, Maximize2 } from 'lucide-react';
import { formatIndianCurrency, formatNumber } from '../utils/calculations.ts';
import {
  findSimilarCommercialProperties,
  type SimilarPropertyCandidate,
  type SimilarPropertyRecommendation,
} from '../utils/similarProperties.ts';

export interface SimilarPropertiesStripProps {
  currentProperty: SimilarPropertyCandidate | null | undefined;
  allProperties: readonly SimilarPropertyCandidate[] | null | undefined;
  limit?: number;
  heading?: string;
  subheading?: string;
  onSelectProperty?: (item: SimilarPropertyRecommendation) => void;
}

export const SimilarPropertiesStrip: React.FC<SimilarPropertiesStripProps> = ({
  currentProperty,
  allProperties,
  limit = 4,
  heading,
  subheading = 'Closest active Pune commercial alternatives matched by corridor, deal type, and size.',
  onSelectProperty,
}) => {
  const recommendations = useMemo(
    () => findSimilarCommercialProperties(currentProperty, allProperties, limit),
    [currentProperty, allProperties, limit]
  );

  if (recommendations.length === 0) {
    return null;
  }

  const resolvedHeading =
    heading || 'Similar & Nearby Commercial Spaces';

  return (
    <section
      aria-label={resolvedHeading}
      className="rounded-2xl border border-[#2A2E37] bg-[#0F1115] p-4 sm:p-5 text-[#F5F5F2] shadow-[0_12px_32px_rgba(0,0,0,0.28)] print:hidden"
    >
      <div className="mb-4 flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#D4AF37]">
            Curated Alternatives
          </p>
          <h2 className="mt-0.5 text-base sm:text-lg font-bold tracking-tight text-white">
            {resolvedHeading}
          </h2>
          <p className="text-xs text-[#A3ABB5]">{subheading}</p>
        </div>
        <a
          href="/properties"
          className="inline-flex min-h-9 items-center gap-1 self-start rounded-lg border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-3 py-1.5 text-xs font-semibold text-[#E8C766] transition-colors hover:bg-[#D4AF37]/20 sm:self-auto"
        >
          Explore All
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </a>
      </div>

      <div className="-mx-1 flex snap-x snap-mandatory gap-3 overflow-x-auto px-1 pb-2 md:mx-0 md:grid md:grid-cols-2 md:overflow-visible md:px-0 md:pb-0 lg:grid-cols-4">
        {recommendations.map((item) => (
          <a
            key={item.id}
            href={item.href}
            onClick={(event) => {
              if (onSelectProperty) {
                event.preventDefault();
                onSelectProperty(item);
              }
            }}
            className="group flex w-[78vw] max-w-[270px] shrink-0 snap-start flex-col overflow-hidden rounded-xl border border-[#2A2E37] bg-[#161920] transition-all duration-200 hover:-translate-y-0.5 hover:border-[#D4AF37]/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37] md:w-auto md:max-w-none"
          >
            <div className="relative aspect-[3/4] w-full overflow-hidden bg-[#1D212A]">
              <img
                src={item.heroImageUrl}
                alt={`${item.title} in ${item.locality}, Pune`}
                loading="lazy"
                className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0F1115] via-[#0F1115]/25 to-transparent"
              />
              <div className="absolute left-2.5 right-2.5 top-2.5 flex items-center justify-between gap-2">
                <span className="truncate rounded-full border border-[#D4AF37]/50 bg-[#0F1115]/85 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#E8C766] backdrop-blur-sm">
                  {item.matchReason}
                </span>
              </div>
              {item.isFallbackImage && (
                <span className="absolute bottom-2.5 left-2.5 rounded-md bg-[#0F1115]/75 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-[#C5CCD6] backdrop-blur-sm">
                  Representative Image
                </span>
              )}
            </div>

            <div className="flex flex-1 flex-col gap-2 p-3">
              <div>
                <h3 className="line-clamp-1 text-sm font-bold text-white transition-colors group-hover:text-[#E8C766]">
                  {item.title}
                </h3>
                <div className="mt-1 flex items-center gap-1 text-[11px] text-[#A3ABB5]">
                  <MapPin className="h-3 w-3 shrink-0 text-[#D4AF37]" aria-hidden="true" />
                  <span className="truncate">{item.locality}</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#C5CCD6]">
                <span className="inline-flex items-center gap-1">
                  <Building2 className="h-3 w-3 text-[#8E96A3]" aria-hidden="true" />
                  {item.assetType}
                </span>
                {item.carpetAreaSqFt > 0 && (
                  <span className="inline-flex items-center gap-1">
                    <Maximize2 className="h-3 w-3 text-[#8E96A3]" aria-hidden="true" />
                    {formatNumber(item.carpetAreaSqFt)} sq.ft
                  </span>
                )}
              </div>

              <div className="mt-auto flex items-end justify-between gap-2 border-t border-[#262B34] pt-2.5">
                <div>
                  <div className="text-sm font-bold text-white">
                    {!item.isPriceHidden && item.amount > 0
                      ? formatIndianCurrency(item.amount, item.isRental)
                      : 'Price on request'}
                  </div>
                  {!item.isPriceHidden && item.psf > 0 && (
                    <div className="text-[10px] font-medium text-[#9AA3AF]">
                      ₹{formatNumber(item.psf)}/sq.ft{item.isRental ? '/mo' : ''}
                    </div>
                  )}
                </div>
                <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-[#D4AF37]">
                  View
                  <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                </span>
              </div>
            </div>
          </a>
        ))}
      </div>
    </section>
  );
};
