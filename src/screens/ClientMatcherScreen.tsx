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
import { advisorEligibleInventory, hasAdvisorCriteria } from '../utils/advisorInventory';
import { isPricePrivate } from '../utils/publicPrice';

interface ClientMatcherScreenProps {
  onOpenProperty: (p: PropertyItem) => void;
  onShareProperties: (list: PropertyItem[]) => void;
}

const SAMPLE_PROMPTS = [
  'Need furnished office for rent, 1300 sq ft carpet in Kharadi under ₹2 Lac/mo',
  'Looking to buy office, 1500 sq ft carpet in Kharadi under ₹2.8 Cr',
  'Need showroom for rent, 1000 sq ft carpet in Viman Nagar under ₹1.5 Lac/mo',
  'Pre-leased commercial office in Magarpatta under ₹5 Cr',
];

export const ClientMatcherScreen: React.FC<ClientMatcherScreenProps> = ({
  onOpenProperty,
  onShareProperties,
}) => {
  const { properties, shortlistIds, toggleShortlist, isStaffSession, portalView, inventoryLoadError, addBrokerRequirement, activeAccount, notify } = useTlcStore();
  const [savingReq, setSavingReq] = useState(false);
  const eligibleInventory = useMemo(()=>advisorEligibleInventory(properties, isStaffSession && portalView==='admin'),[properties,isStaffSession,portalView]);

  const [requirementText, setRequirementText] = useState('');
  const [tolerance, setTolerance] = useState(20);
  const [includeNearby, setIncludeNearby] = useState(true);
  const [matchTab, setMatchTab] = useState<'best' | 'nearby'>('best');

  const hasRequirement = requirementText.trim().length > 0;
  const parsed = useMemo(
    () => parseClientRequirementText(requirementText),
    [requirementText]
  );

  const matches = useMemo(
    () => hasRequirement && hasAdvisorCriteria(parsed) && !inventoryLoadError ? matchPropertiesForRequirement(eligibleInventory, parsed, tolerance, includeNearby) : [],
    [eligibleInventory, parsed, tolerance, includeNearby, hasRequirement, inventoryLoadError]
  );

  const displayedMatches = useMemo(() => {
    if (matchTab === 'nearby') {
      return matches.filter((m) => m.locationMatch === 'NEARBY');
    }
    return matches.slice(0, 24);
  }, [matches, matchTab]);

  const nearbyCount = matches.filter((m) => m.locationMatch === 'NEARBY').length;
  const shareCount = Math.min(5, displayedMatches.length);
  const missingFollowUps = useMemo(() => {
    if (!hasRequirement) return [];
    const prompts: string[] = [];
    if (parsed.locations.length === 0) prompts.push('Which Pune micro-market (e.g. Kharadi, Baner, Viman Nagar)?');
    if (parsed.transaction === 'Any') prompts.push('Are you looking to lease or buy?');
    if (!parsed.targetAreaSqFt) prompts.push('What approximate carpet area (sq.ft) do you need?');
    if (!parsed.targetBudget) prompts.push('What is your monthly rent or purchase budget?');
    return prompts;
  }, [hasRequirement, parsed]);

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Requirement Composer */}
      <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3 sm:p-5 space-y-3 sm:space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#E96932]" />
              <span>Requirement Matcher</span>
            </h2>
            <p className="text-xs text-[#646D72] dark:text-[#9AA3A8] mt-0.5">
              Enter your location, carpet area, budget and transaction. Matching runs in this browser; do not include private contact details. Review the suggested properties before sharing.
            </p>
            {missingFollowUps.length > 0 && (
              <div className="mt-2 rounded-lg bg-[#FFF7ED] dark:bg-[#231B14] border border-[#FED7AA] dark:border-[#4A321F] px-3 py-2 text-xs text-[#9A3412] dark:text-[#FDBA74]">
                <span className="font-semibold">Advisor follow-up: </span>
                {missingFollowUps.join(' · ')}
              </div>
            )}
          </div>
          {displayedMatches.length > 0 && (
            <button
              type="button"
              onClick={() => onShareProperties(displayedMatches.slice(0, 5).map((m) => m.property))}
              className="inline-flex min-h-11 items-center justify-center gap-2 px-3 rounded-lg bg-[#B84514] text-white text-sm font-semibold sm:shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E96932]"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>Share top {shareCount}</span>
            </button>
          )}
        </div>

        <div className="flex items-center justify-between gap-2">
          <label htmlFor="matcher-brief" className="text-sm font-semibold">Client requirement</label>
          <div className="flex items-center gap-2">
            {hasRequirement && (
              <button
                type="button"
                disabled={savingReq}
                onClick={async () => {
                  setSavingReq(true);
                  const tx =
                    parsed.transaction === 'Sale'
                      ? 'Sale'
                      : parsed.transaction === 'Pre-Leased'
                        ? 'Pre-Leased'
                        : 'Lease';
                  const ok = await addBrokerRequirement({
                    title: requirementText.trim().slice(0, 90),
                    segment: 'Commercial',
                    transactionType: tx,
                    propertyType: parsed.assetClass || 'Office',
                    locations: parsed.locations.length ? parsed.locations : ['Pune'],
                    preferredProjects: [],
                    minAreaSqFt: parsed.targetAreaSqFt ? Math.round(parsed.targetAreaSqFt * 0.85) : null,
                    maxAreaSqFt: parsed.targetAreaSqFt ? Math.round(parsed.targetAreaSqFt * 1.15) : null,
                    budgetMin: null,
                    budgetMax: parsed.targetBudget || null,
                    publicBrief: requirementText.trim(),
                    contactSharingAllowed: false,
                  });
                  setSavingReq(false);
                  if (ok) notify('Saved as Active Client Requirement in TLC Connect.', 'success');
                }}
                className="min-h-10 px-3 rounded-lg border border-[#E96932] text-[#B84514] dark:text-[#F48A5D] text-xs font-semibold disabled:opacity-50"
              >
                {savingReq ? 'Saving…' : 'Save as Active Requirement'}
              </button>
            )}
            <button type="button" disabled={!hasRequirement} onClick={() => { setRequirementText(''); setMatchTab('best'); }} className="min-h-11 px-3 text-sm font-medium text-[#B84514] dark:text-[#F48A5D] disabled:opacity-40">Clear</button>
          </div>
        </div>
        <textarea
          id="matcher-brief"
          rows={4}
          value={requirementText}
          onChange={(e) => setRequirementText(e.target.value)}
          placeholder="e.g. Furnished office for rent, 1500 sq ft carpet in Kharadi under ₹2 Lac/mo"
          className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] p-3 text-base sm:text-sm focus:outline-2 focus:outline-[#E96932]"
        />

        <div className="space-y-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="w-full font-semibold">Example requirements</span>
            {SAMPLE_PROMPTS.map((sp, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => { setRequirementText(sp); setMatchTab('best'); }}
                className="min-h-11 max-w-full px-3 py-2 rounded-lg border border-[#E2DFD8] dark:border-[#2C343A] text-left text-[#525A5F] dark:text-[#A5AEB4] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
              >
                {sp}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <label className="inline-flex min-h-11 items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={includeNearby}
                onChange={(e) => setIncludeNearby(e.target.checked)}
                className="accent-[#E96932]"
              />
              <span>Rank nearby belts</span>
            </label>
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Matching flexibility">
              <span className="text-[#646D72] dark:text-[#9AA3A8]">Flexibility:</span>
              {[10, 20, 35, 50].map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTolerance(t)}
                  aria-pressed={tolerance === t}
                  className={`min-h-11 min-w-11 px-2 rounded-lg font-mono-num ${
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

        {inventoryLoadError && <p role="alert" className="text-xs text-[#B84514] dark:text-[#F48A5D]">Live inventory cannot be confirmed. Matching is temporarily unavailable.</p>}
        {/* Parsed Interpretation Strip */}
        {hasRequirement && <div className="pt-3 border-t border-[#F0EDE7] dark:border-[#232A30] flex flex-wrap items-center gap-3 text-xs text-[#525A5F] dark:text-[#A5AEB4]">
          <span>
            Portfolio: <strong className="text-[#202629] dark:text-[#F5F5F2]">{parsed.portfolio}</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Asset Type: <strong className="text-[#202629] dark:text-[#F5F5F2]">{parsed.assetClass ?? 'Any commercial'}</strong>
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
            Target carpet area:{' '}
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
        </div>}
      </section>

      {/* Match Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center p-1 rounded-lg bg-[#ECE9E3] dark:bg-[#171C20] w-full sm:w-fit" role="group" aria-label="Match results">
          <button
            type="button"
            onClick={() => setMatchTab('best')}
            aria-pressed={matchTab === 'best'}
            className={`flex-1 min-h-11 px-3 rounded-md text-xs font-medium ${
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
            aria-pressed={matchTab === 'nearby'}
            className={`flex-1 min-h-11 px-3 rounded-md text-xs font-medium ${
              matchTab === 'nearby'
                ? 'bg-white dark:bg-[#20272C] text-[#202629] dark:text-[#F5F5F2] shadow-xs'
                : 'text-[#646D72] dark:text-[#9AA3A8]'
            }`}
          >
            Nearby Belts ({nearbyCount})
          </button>
        </div>
        <p role="status" className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Showing {displayedMatches.length} of {matchTab === 'nearby' ? nearbyCount : matches.length} ranked options</p>
      </div>

      {hasRequirement && <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Scores are indicative rankings, not verified availability or strict budget/area filters. Review each property's terms and mismatch notes before sharing.</p>}

      {/* Match Results */}
      {displayedMatches.length === 0 ? (
        <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-10 text-center text-xs text-[#646D72] dark:text-[#9AA3A8]">
          {!hasRequirement ? 'Enter a client requirement or choose an example to begin matching.' : 'No ranked options in this view. Review the requirement or choose Ranked Matches.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {displayedMatches.map(({ property: p, score, reasons, mismatchNotes, locationMatch }) => {
            const isRental = isRentalTab(p.tab);
            const pricePrivate = isPricePrivate(p);
            const amt = pricePrivate ? 0 : primaryAmountForProperty(p);
            const isShortlisted = shortlistIds.includes(p.id);
            return (
              <div
                key={p.id}
                className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 flex flex-col justify-between space-y-3"
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-mono-num text-[#646D72] dark:text-[#9AA3A8]">
                      {p.propertyCode} · {p.location}
                    </span>
                    <span className="font-mono-num font-bold text-[#16A34A]">
                      {score}/100 score
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenProperty(p)}
                    className="mt-1 text-left font-semibold text-[15px] hover:text-[#B84514] dark:hover:text-[#F48A5D]"
                  >
                    {p.projectName} {isStaffSession && portalView === 'admin' && p.unitNumber ? `(${p.unitNumber})` : ''}
                  </button>

                  <div className="mt-2 flex flex-wrap items-baseline justify-between gap-2 text-xs">
                    <span className="font-mono-num font-bold text-sm">
                      {amt > 0 ? formatIndianCurrency(amt, isRental) : 'On Request'}
                    </span>
                    <span className="font-mono-num text-[#646D72] dark:text-[#9AA3A8]">
                      {p.carpetAreaSqFt > 0 ? `${formatNumber(p.carpetAreaSqFt)} sq.ft carpet` : 'Carpet on request'} · {p.furnishing || 'Furnishing on request'}
                    </span>
                  </div>

                  <p className="mt-2 text-xs text-[#525A5F] dark:text-[#A5AEB4]">{parsed.locations.length === 0 ? 'Location not specified' : locationMatch === 'EXACT' ? 'Target micro-market' : locationMatch === 'NEARBY' ? 'Nearby micro-market' : locationMatch === 'MISSING' ? 'Location on request' : 'Outside target micro-market'}</p>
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

                <div className="pt-3 border-t border-[#F0EDE7] dark:border-[#232A30] flex flex-wrap items-center justify-between gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => toggleShortlist(p.id)}
                    aria-pressed={isShortlisted}
                    className={`min-h-11 px-3 rounded-lg border font-medium ${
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
                      className="inline-flex min-h-11 items-center px-2 font-medium text-[#646D72] hover:text-[#202629] dark:hover:text-[#F5F5F2]"
                    >
                      WhatsApp
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenProperty(p)}
                      className="inline-flex min-h-11 items-center px-2 font-semibold text-[#B84514] dark:text-[#F48A5D]"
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
