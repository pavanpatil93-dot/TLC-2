import React, { useMemo, useState } from 'react';
import { Share2, Sparkles } from 'lucide-react';
import { PropertyItem } from '../types/tlc';
import {
  formatIndianCurrency,
  formatNumber,
  isRentalTab,
  primaryAmountForProperty,
} from '../utils/calculations';
import {
  matchPropertiesForRequirement,
  parseClientRequirementText,
} from '../utils/matching';
import { useTlcStore } from '../store/useTlcStore';

interface ClientMatcherScreenProps {
  onOpenProperty: (p: PropertyItem) => void;
  onShareProperties: (list: PropertyItem[]) => void;
}

const SAMPLE_PROMPTS = [
  'Need 1300 sq ft furnished office in Kharadi under ₹2 Lac/mo',
  'Looking to buy office 800-1800 sq ft in Kharadi under ₹2.8 Cr',
  'Want 3 BHK apartment for rent in Kharadi or Koregaon Park under ₹1.5 Lac/mo',
  'Pre-leased showroom in Viman Nagar or NIBM for investment',
];

export const ClientMatcherScreen: React.FC<ClientMatcherScreenProps> = ({
  onOpenProperty,
  onShareProperties,
}) => {
  const { properties, shortlistIds, toggleShortlist } = useTlcStore();

  const [requirementText, setRequirementText] = useState(SAMPLE_PROMPTS[0]);
  const [tolerance, setTolerance] = useState(20);
  const [includeNearby, setIncludeNearby] = useState(true);
  const [matchTab, setMatchTab] = useState<'best' | 'nearby'>('best');

  const parsed = useMemo(
    () => parseClientRequirementText(requirementText),
    [requirementText]
  );

  const matches = useMemo(
    () => matchPropertiesForRequirement(properties, parsed, tolerance, includeNearby),
    [properties, parsed, tolerance, includeNearby]
  );

  const displayedMatches = useMemo(() => {
    if (matchTab === 'nearby') {
      return matches.filter((m) => m.locationMatch === 'NEARBY');
    }
    return matches.slice(0, 24);
  }, [matches, matchTab]);

  return (
    <div className="space-y-6">
      {/* Requirement Composer */}
      <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-5 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#E96932]" />
              <span>Requirement Matcher</span>
            </h2>
            <p className="text-xs text-[#646D72] dark:text-[#9AA3A8] mt-0.5">
              Paste a WhatsApp client brief or type requirements to score and rank inventory across Pune.
            </p>
          </div>
          {displayedMatches.length > 0 && (
            <button
              type="button"
              onClick={() => onShareProperties(displayedMatches.slice(0, 5).map((m) => m.property))}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E96932] text-[#121619] text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>Share Top 5</span>
            </button>
          )}
        </div>

        <textarea
          rows={3}
          value={requirementText}
          onChange={(e) => setRequirementText(e.target.value)}
          placeholder="e.g. Looking for 1500 sq ft furnished office in Kharadi under ₹2 Lac/mo..."
          className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] p-3 text-sm focus:outline-2 focus:outline-[#E96932]"
        />

        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            {SAMPLE_PROMPTS.map((sp, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setRequirementText(sp)}
                className="px-2.5 py-1 rounded-md border border-[#E2DFD8] dark:border-[#2C343A] text-[#525A5F] dark:text-[#A5AEB4] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] truncate max-w-[260px]"
              >
                {sp}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-4">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={includeNearby}
                onChange={(e) => setIncludeNearby(e.target.checked)}
                className="accent-[#E96932]"
              />
              <span>Nearby Belts</span>
            </label>
            <div className="flex items-center gap-1.5">
              <span className="text-[#646D72] dark:text-[#9AA3A8]">Flex:</span>
              {[10, 20, 35, 50].map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTolerance(t)}
                  className={`px-2 py-0.5 rounded font-mono-num ${
                    tolerance === t
                      ? 'bg-[#202629] text-white dark:bg-[#F5F5F2] dark:text-[#121619]'
                      : 'bg-[#F4F2EE] dark:bg-[#20272C]'
                  }`}
                >
                  +{t}%
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Parsed Interpretation Strip */}
        <div className="pt-3 border-t border-[#F0EDE7] dark:border-[#232A30] flex flex-wrap items-center gap-3 text-xs text-[#525A5F] dark:text-[#A5AEB4]">
          <span>
            Portfolio: <strong className="text-[#202629] dark:text-[#F5F5F2]">{parsed.portfolio}</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Transaction: <strong className="text-[#202629] dark:text-[#F5F5F2]">{parsed.transaction}</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Locations:{' '}
            <strong className="text-[#202629] dark:text-[#F5F5F2]">
              {parsed.locations.length ? parsed.locations.join(', ') : 'All Pune'}
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Target Area:{' '}
            <strong className="font-mono-num text-[#202629] dark:text-[#F5F5F2]">
              {parsed.targetAreaSqFt ? `${formatNumber(parsed.targetAreaSqFt)} sq.ft` : 'Any'}
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Budget:{' '}
            <strong className="font-mono-num text-[#202629] dark:text-[#F5F5F2]">
              {parsed.targetBudget
                ? formatIndianCurrency(parsed.targetBudget, parsed.transaction === 'Lease')
                : 'Any'}
            </strong>
          </span>
        </div>
      </section>

      {/* Match Tabs */}
      <div className="flex items-center justify-between">
        <div className="flex items-center p-1 rounded-lg bg-[#ECE9E3] dark:bg-[#171C20] w-fit">
          <button
            type="button"
            onClick={() => setMatchTab('best')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium ${
              matchTab === 'best'
                ? 'bg-white dark:bg-[#20272C] text-[#202629] dark:text-[#F5F5F2] shadow-xs'
                : 'text-[#646D72] dark:text-[#9AA3A8]'
            }`}
          >
            Ranked Matches ({matches.length})
          </button>
          <button
            type="button"
            onClick={() => setMatchTab('nearby')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium ${
              matchTab === 'nearby'
                ? 'bg-white dark:bg-[#20272C] text-[#202629] dark:text-[#F5F5F2] shadow-xs'
                : 'text-[#646D72] dark:text-[#9AA3A8]'
            }`}
          >
            Nearby Belts ({matches.filter((m) => m.locationMatch === 'NEARBY').length})
          </button>
        </div>
      </div>

      {/* Match Results */}
      {displayedMatches.length === 0 ? (
        <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-10 text-center text-xs text-[#646D72] dark:text-[#9AA3A8]">
          No properties matched this criteria. Broaden locations or increase flexibility.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {displayedMatches.map(({ property: p, score, reasons, mismatchNotes }) => {
            const isRental = isRentalTab(p.tab);
            const amt = primaryAmountForProperty(p);
            const isShortlisted = shortlistIds.includes(p.id);
            return (
              <div
                key={p.id}
                className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 flex flex-col justify-between space-y-3"
              >
                <div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono-num text-[#646D72] dark:text-[#9AA3A8]">
                      {p.propertyCode} · {p.location}
                    </span>
                    <span className="font-mono-num font-bold text-[#16A34A]">
                      {score}% match
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenProperty(p)}
                    className="mt-1 text-left font-semibold text-[15px] hover:text-[#B84514] dark:hover:text-[#F48A5D]"
                  >
                    {p.projectName} {p.unitNumber ? `(${p.unitNumber})` : ''}
                  </button>

                  <div className="mt-2 flex items-baseline justify-between text-xs">
                    <span className="font-mono-num font-bold text-sm">
                      {amt > 0 ? formatIndianCurrency(amt, isRental) : 'On Request'}
                    </span>
                    <span className="font-mono-num text-[#646D72] dark:text-[#9AA3A8]">
                      {formatNumber(p.carpetAreaSqFt)} sq.ft · {p.furnishing}
                    </span>
                  </div>

                  {reasons.length > 0 && (
                    <div className="mt-2.5 text-[11px] text-[#16A34A]">
                      {reasons.join(' · ')}
                    </div>
                  )}
                  {mismatchNotes.length > 0 && (
                    <div className="mt-1 text-[11px] text-[#D97706]">
                      Note: {mismatchNotes.join(' · ')}
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-[#F0EDE7] dark:border-[#232A30] flex items-center justify-between gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => toggleShortlist(p.id)}
                    className={`px-2.5 py-1 rounded-md border font-medium ${
                      isShortlisted
                        ? 'bg-[#202629] text-white border-[#202629] dark:bg-[#F5F5F2] dark:text-[#121619]'
                        : 'border-[#DCD8D0] dark:border-[#2F373D]'
                    }`}
                  >
                    {isShortlisted ? 'Shortlisted' : 'Shortlist'}
                  </button>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onShareProperties([p])}
                      className="text-[#646D72] hover:text-[#202629] dark:hover:text-[#F5F5F2]"
                    >
                      WhatsApp
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenProperty(p)}
                      className="font-semibold text-[#B84514] dark:text-[#F48A5D]"
                    >
                      Details
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
