import React, { useMemo, useState } from 'react';
import { ArrowRight, BarChart3, MapPin } from 'lucide-react';
import {
  computePuneMarketPulse,
  type MarketPulseAssetFilter,
  type MarketPulsePropertyInput,
  type MarketPulseRow,
  type MarketPulseTransaction,
} from '../utils/marketPulse';

export interface PuneMarketPulseCardProps {
  properties: readonly MarketPulsePropertyInput[];
  onExploreLocality?: (row: MarketPulseRow) => void;
}

export const PuneMarketPulseCard: React.FC<PuneMarketPulseCardProps> = ({
  properties,
  onExploreLocality,
}) => {
  const [transactionType, setTransactionType] = useState<MarketPulseTransaction>('lease');
  const [assetType, setAssetType] = useState<MarketPulseAssetFilter>('all');

  const rows = useMemo(
    () => computePuneMarketPulse(properties, { transactionType, assetType }),
    [properties, transactionType, assetType]
  );

  const globalMaxPsf = useMemo(
    () => rows.reduce((max, r) => Math.max(max, r.maxPsf), 0),
    [rows]
  );

  // Also check if there is enough data in the default lease/all or current view so we never render empty
  const totalAvailableLocalities = useMemo(() => {
    const leaseCount = computePuneMarketPulse(properties, { transactionType: 'lease', assetType: 'all' }).length;
    const saleCount = computePuneMarketPulse(properties, { transactionType: 'sale', assetType: 'all' }).length;
    return Math.max(leaseCount, saleCount);
  }, [properties]);

  if (totalAvailableLocalities < 2) {
    return null;
  }

  const unitLabel = transactionType === 'lease' ? '/sq.ft./mo' : '/sq.ft.';
  const buildHref = (row: MarketPulseRow) => {
    const params = new URLSearchParams();
    params.set('locality', row.localitySlug);
    params.set('txn', row.transactionType);
    if (row.assetFilter !== 'all') {
      params.set('type', row.assetFilter);
    }
    return `/properties?${params.toString()}`;
  };

  return (
    <section
      aria-label="Pune Commercial Rate Pulse"
      className="rounded-2xl border border-[#2A3138] bg-[#121619] text-[#F5F5F2] p-4 sm:p-6 space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#F48A5D]">
            <BarChart3 className="w-3.5 h-3.5" aria-hidden="true" />
            Live Market Benchmark
          </div>
          <h2 className="text-lg sm:text-xl font-bold tracking-tight text-white">
            Pune Commercial Rate Pulse
          </h2>
          <p className="text-xs text-[#9AA3A8]">
            Aggregated PSF benchmarks from active verified listings across Pune&apos;s commercial hubs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <a
            href="/compare-locations"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-[#D4AF37]/50 bg-[#0F1115] hover:bg-[#1A2025] text-[11px] font-bold text-[#D4AF37]"
          >
            <span>Compare Hubs</span>
            <ArrowRight className="w-3 h-3" aria-hidden="true" />
          </a>
          {/* Transaction toggle */}
          <div className="inline-flex rounded-xl border border-[#2F373D] bg-[#1A2025] p-0.5 text-xs font-semibold">
            {(
              [
                { id: 'lease', label: 'Lease (₹/sq.ft.)' },
                { id: 'sale', label: 'Sale (₹/sq.ft.)' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={transactionType === opt.id}
                onClick={() => setTransactionType(opt.id)}
                className={`min-h-8 px-3 rounded-lg transition-colors ${
                  transactionType === opt.id
                    ? 'bg-[#E96932] text-[#121619]'
                    : 'text-[#C2C9CE] hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Asset toggle */}
          <div className="inline-flex rounded-xl border border-[#2F373D] bg-[#1A2025] p-0.5 text-xs font-semibold">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'office', label: 'Office' },
                { id: 'retail', label: 'Retail / Showroom' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={assetType === opt.id}
                onClick={() => setAssetType(opt.id)}
                className={`min-h-8 px-2.5 rounded-lg transition-colors ${
                  assetType === opt.id
                    ? 'bg-white text-[#121619]'
                    : 'text-[#C2C9CE] hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="rounded-xl border border-[#2A3138] bg-[#171C20] p-4 text-xs text-[#9AA3A8]">
          No active {transactionType} benchmarks for this asset filter yet. Switch toggles above to explore other Pune rates.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {rows.slice(0, 8).map((row) => {
            const safeMax = Math.max(globalMaxPsf, row.maxPsf, 1);
            const leftPct = Math.max(0, Math.min(92, Math.round((row.minPsf / safeMax) * 100)));
            const widthPct = Math.max(8, Math.min(100 - leftPct, Math.round(((row.maxPsf - row.minPsf) / safeMax) * 100)));
            const medianPct = Math.max(2, Math.min(98, Math.round((row.medianPsf / safeMax) * 100)));
            const href = buildHref(row);

            return (
              <div
                key={row.locality}
                className="rounded-xl border border-[#2A3138] bg-[#171C20] p-3.5 flex flex-col justify-between gap-3 hover:border-[#E96932]/70 transition-colors"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <MapPin className="w-3.5 h-3.5 text-[#E96932] shrink-0" aria-hidden="true" />
                      <h3 className="text-sm font-bold text-white truncate">{row.locality}</h3>
                    </div>
                    <span className="shrink-0 rounded-md bg-[#232A30] border border-[#343D44] px-1.5 py-0.5 text-[10px] font-semibold text-[#C2C9CE] font-mono-num">
                      {row.count} {row.count === 1 ? 'listing' : 'listings'}
                    </span>
                  </div>

                  <div>
                    <div className="text-xl font-extrabold tracking-tight text-white font-mono-num">
                      ₹{row.medianPsf.toLocaleString('en-IN')}{' '}
                      <span className="text-[11px] font-medium text-[#9AA3A8]">{unitLabel}</span>
                    </div>
                    <p className="text-[11px] text-[#9AA3A8] font-mono-num mt-0.5">
                      Range: ₹{row.minPsf.toLocaleString('en-IN')} – ₹{row.maxPsf.toLocaleString('en-IN')}
                    </p>
                  </div>

                  {/* Range visualization bar */}
                  <div className="relative h-2 w-full rounded-full bg-[#232A30] overflow-hidden" aria-hidden="true">
                    <div
                      className="absolute top-0 bottom-0 rounded-full bg-[#E96932]/45"
                      style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                    />
                    <div
                      className="absolute top-0 bottom-0 w-1 rounded-full bg-[#F48A5D]"
                      style={{ left: `calc(${medianPct}% - 2px)` }}
                    />
                  </div>

                  <p className="text-[11px] text-[#C2C9CE]">
                    {row.totalSqftAvailable.toLocaleString('en-IN')}+ sq.ft. available
                  </p>
                </div>

                {onExploreLocality ? (
                  <button
                    type="button"
                    onClick={() => onExploreLocality(row)}
                    className="w-full min-h-9 px-3 rounded-lg bg-[#232A30] hover:bg-[#E96932] hover:text-[#121619] text-[#F5F5F2] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                  >
                    Explore Spaces
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                ) : (
                  <a
                    href={href}
                    className="w-full min-h-9 px-3 rounded-lg bg-[#232A30] hover:bg-[#E96932] hover:text-[#121619] text-[#F5F5F2] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                  >
                    Explore Spaces
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
