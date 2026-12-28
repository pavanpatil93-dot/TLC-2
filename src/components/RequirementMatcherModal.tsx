import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  Loader2,
  MapPin,
  Sparkles,
  X,
} from 'lucide-react';
import { tlcApi } from '../lib/apiClient';
import { WhatsAppIcon } from './WhatsAppIcon';
import {
  MATCHER_PUNE_LOCALITIES,
  buildRequirementWhatsAppBrief,
  matchPropertiesToRequirement,
  type MatcherAssetType,
  type MatcherPropertyInput,
  type MatcherTransactionType,
} from '../utils/requirementMatcher';

export interface RequirementMatcherModalProps {
  open: boolean;
  properties: readonly MatcherPropertyInput[];
  onClose: () => void;
}

const LEASE_BUDGET_PRESETS = [
  { label: 'Up to ₹1L/mo', value: 100_000 },
  { label: 'Up to ₹2.5L/mo', value: 250_000 },
  { label: 'Up to ₹5L/mo', value: 500_000 },
  { label: 'Up to ₹10L/mo', value: 1_000_000 },
  { label: 'Flexible', value: 0 },
];

const SALE_BUDGET_PRESETS = [
  { label: 'Up to ₹2 Cr', value: 20_000_000 },
  { label: 'Up to ₹5 Cr', value: 50_000_000 },
  { label: 'Up to ₹10 Cr', value: 100_000_000 },
  { label: 'Up to ₹25 Cr', value: 250_000_000 },
  { label: 'Flexible', value: 0 },
];

const AREA_BANDS = [
  { label: '< 500 sq.ft', min: 0, max: 500, band: '< 500' },
  { label: '500 – 1,500 sq.ft', min: 500, max: 1500, band: '500–1,500' },
  { label: '1,500 – 5,000 sq.ft', min: 1500, max: 5000, band: '1,500–5,000' },
  { label: '5,000+ sq.ft', min: 5000, max: 0, band: '5,000+ sq.ft' },
];

function formatPriceLabel(priceInr: number, tx: MatcherTransactionType): string {
  if (!Number.isFinite(priceInr) || priceInr <= 0) return 'Price on Request';
  if (priceInr >= 10_000_000) {
    return `₹${(priceInr / 10_000_000).toFixed(priceInr % 10_000_000 === 0 ? 0 : 2)} Cr${tx === 'lease' ? '/mo' : ''}`;
  }
  if (priceInr >= 100_000) {
    return `₹${(priceInr / 100_000).toFixed(priceInr % 100_000 === 0 ? 0 : 1)} Lac${tx === 'lease' ? '/mo' : ''}`;
  }
  return `₹${Math.round(priceInr).toLocaleString('en-IN')}${tx === 'lease' ? '/mo' : ''}`;
}

export const RequirementMatcherModal: React.FC<RequirementMatcherModalProps> = ({
  open,
  properties,
  onClose,
}) => {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [transactionType, setTransactionType] = useState<MatcherTransactionType>('lease');
  const [assetType, setAssetType] = useState<MatcherAssetType>('office');
  const [localities, setLocalities] = useState<string[]>(['Kharadi']);
  const [selectedBandIdx, setSelectedBandIdx] = useState<number>(1);
  const [maxBudgetInr, setMaxBudgetInr] = useState<number>(250_000);
  const [furnishing, setFurnishing] = useState<'any' | 'Furnished' | 'Warm Shell' | 'Bare Shell'>('any');

  const [leadName, setLeadName] = useState('');
  const [leadPhone, setLeadPhone] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedTag, setSubmittedTag] = useState<string | null>(null);

  const areaBand = AREA_BANDS[selectedBandIdx] ?? AREA_BANDS[1];

  const requirement = useMemo(
    () => ({
      transactionType,
      assetType,
      localities,
      minAreaSqft: areaBand.min || null,
      maxAreaSqft: areaBand.max || null,
      maxBudgetInr: maxBudgetInr || null,
      furnishing: furnishing === 'any' ? null : furnishing,
    }),
    [transactionType, assetType, localities, areaBand, maxBudgetInr, furnishing]
  );

  const matches = useMemo(
    () => matchPropertiesToRequirement(properties, requirement),
    [properties, requirement]
  );

  const waHref = useMemo(() => {
    const text = buildRequirementWhatsAppBrief(requirement, matches);
    return `https://wa.me/919766080099?text=${encodeURIComponent(text)}`;
  }, [requirement, matches]);

  if (!open) return null;

  const toggleLocality = (loc: string) => {
    setLocalities((prev) =>
      prev.includes(loc) ? prev.filter((item) => item !== loc) : [...prev, loc]
    );
  };

  const budgetPresets = transactionType === 'lease' ? LEASE_BUDGET_PRESETS : SALE_BUDGET_PRESETS;

  const handleTxChange = (nextTx: MatcherTransactionType) => {
    setTransactionType(nextTx);
    setMaxBudgetInr(nextTx === 'lease' ? 250_000 : 50_000_000);
  };

  const handleSubmitLead = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    const trimmedName = leadName.trim();
    if (trimmedName.length < 2) {
      setSubmitError('Please enter your name.');
      return;
    }
    const digits = leadPhone.replace(/\D/g, '');
    if (digits.length < 10) {
      setSubmitError('Please enter a valid 10-digit mobile number.');
      return;
    }
    setSubmitting(true);
    try {
      const reqType =
        transactionType === 'pre_leased'
          ? 'Pre-Leased'
          : transactionType === 'sale'
            ? 'Buy'
            : 'Lease';
      const fitOut: 'Bare Shell' | 'Warm Shell' | 'Furnished' =
        furnishing === 'any' ? 'Furnished' : furnishing;
      const res = await tlcApi.capturePublicLead({
        requirementType: reqType,
        carpetAreaBand: areaBand.band,
        fitOut,
        name: trimmedName,
        phone: leadPhone,
        projectName: `${assetType.toUpperCase()} Requirement Match (${matches.length} matches)`,
        microMarket: localities.join(', ') || 'Pune',
        pageUrl: typeof window !== 'undefined' ? window.location.href : 'https://www.theleasingcompany.in',
        intent: 'requirement_match',
      });
      setSubmittedTag(res.data?.lead?.tlcTag || 'TLC-MATCH');
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Could not save your requirement. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Find My Space Requirement Matcher"
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
    >
      <div className="w-full max-w-2xl max-h-[92vh] rounded-2xl border border-[#2F373D] bg-white dark:bg-[#121619] text-[#202629] dark:text-[#F5F5F2] shadow-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-[#E6E3DD] dark:border-[#272E34] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-8 h-8 rounded-lg bg-[#E96932]/15 text-[#E96932] flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold truncate">Find My Space — 30s Match</h2>
              <p className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">Step {step} of 4</p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close requirement matcher"
            onClick={onClose}
            className="min-h-9 min-w-9 rounded-lg inline-flex items-center justify-center hover:bg-[#F4F2EE] dark:hover:bg-[#1E2429]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Progress */}
        <div className="h-1 w-full bg-[#EFECE6] dark:bg-[#1E2429]">
          <div
            className="h-full bg-[#E96932] transition-all duration-300"
            style={{ width: `${(step / 4) * 100}%` }}
          />
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5">
          {step === 1 && (
            <div className="space-y-4">
              <div className="space-y-2">
                <p className="text-xs font-bold uppercase tracking-wider text-[#646D72] dark:text-[#9AA3A8]">
                  1. Transaction Type
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'lease', label: 'Lease' },
                      { id: 'sale', label: 'Buy' },
                      { id: 'pre_leased', label: 'Pre-Leased' },
                    ] as const
                  ).map((tx) => (
                    <button
                      key={tx.id}
                      type="button"
                      onClick={() => handleTxChange(tx.id)}
                      className={`min-h-11 rounded-xl border text-xs sm:text-sm font-semibold transition-colors ${
                        transactionType === tx.id
                          ? 'bg-[#E96932] text-[#121619] border-[#E96932]'
                          : 'bg-[#FAF9F6] dark:bg-[#171C20] border-[#DCD8D0] dark:border-[#2F373D]'
                      }`}
                    >
                      {tx.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-bold uppercase tracking-wider text-[#646D72] dark:text-[#9AA3A8]">
                  2. Commercial Asset Type
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'office', label: 'Office' },
                      { id: 'retail', label: 'Retail / Shop' },
                      { id: 'showroom', label: 'Showroom' },
                      { id: 'warehouse', label: 'Warehouse' },
                      { id: 'coworking', label: 'Coworking' },
                    ] as const
                  ).map((asset) => (
                    <button
                      key={asset.id}
                      type="button"
                      onClick={() => setAssetType(asset.id)}
                      className={`min-h-11 rounded-xl border text-xs sm:text-sm font-semibold transition-colors ${
                        assetType === asset.id
                          ? 'bg-[#202629] text-white border-[#202629] dark:bg-white dark:text-[#121619]'
                          : 'bg-[#FAF9F6] dark:bg-[#171C20] border-[#DCD8D0] dark:border-[#2F373D]'
                      }`}
                    >
                      {asset.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-3">
              <div>
                <h3 className="text-sm font-bold">Preferred Pune Localities</h3>
                <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                  Select one or more hubs (leave empty for flexible across Pune).
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {MATCHER_PUNE_LOCALITIES.map((loc) => {
                  const selected = localities.includes(loc);
                  return (
                    <button
                      key={loc}
                      type="button"
                      onClick={() => toggleLocality(loc)}
                      className={`min-h-10 px-3.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                        selected
                          ? 'bg-[#E96932] text-[#121619] border-[#E96932]'
                          : 'bg-[#FAF9F6] dark:bg-[#171C20] border-[#DCD8D0] dark:border-[#2F373D]'
                      }`}
                    >
                      <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                      {loc}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div className="space-y-2">
                <p className="text-xs font-bold uppercase tracking-wider text-[#646D72] dark:text-[#9AA3A8]">
                  Carpet Area Range
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {AREA_BANDS.map((band, idx) => (
                    <button
                      key={band.label}
                      type="button"
                      onClick={() => setSelectedBandIdx(idx)}
                      className={`min-h-11 rounded-xl border text-xs sm:text-sm font-semibold transition-colors ${
                        selectedBandIdx === idx
                          ? 'bg-[#E96932] text-[#121619] border-[#E96932]'
                          : 'bg-[#FAF9F6] dark:bg-[#171C20] border-[#DCD8D0] dark:border-[#2F373D]'
                      }`}
                    >
                      {band.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-bold uppercase tracking-wider text-[#646D72] dark:text-[#9AA3A8]">
                  Max Budget ({transactionType === 'lease' ? 'Monthly Rent' : 'Total Outright Price'})
                </p>
                <div className="flex flex-wrap gap-2">
                  {budgetPresets.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => setMaxBudgetInr(preset.value)}
                      className={`min-h-10 px-3 rounded-xl border text-xs font-semibold transition-colors ${
                        maxBudgetInr === preset.value
                          ? 'bg-[#202629] text-white border-[#202629] dark:bg-white dark:text-[#121619]'
                          : 'bg-[#FAF9F6] dark:bg-[#171C20] border-[#DCD8D0] dark:border-[#2F373D]'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-bold uppercase tracking-wider text-[#646D72] dark:text-[#9AA3A8]">
                  Furnishing Preference (Optional)
                </p>
                <div className="flex flex-wrap gap-2">
                  {(['any', 'Furnished', 'Warm Shell', 'Bare Shell'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setFurnishing(f)}
                      className={`min-h-9 px-3 rounded-xl border text-xs font-semibold capitalize transition-colors ${
                        furnishing === f
                          ? 'bg-[#E96932]/15 text-[#B84514] border-[#E96932] dark:text-[#F48A5D]'
                          : 'bg-[#FAF9F6] dark:bg-[#171C20] border-[#DCD8D0] dark:border-[#2F373D]'
                      }`}
                    >
                      {f === 'any' ? 'Any' : f}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-4">
              {matches.length > 0 ? (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold">
                      Top {matches.length} Matching Spaces
                    </h3>
                    <a
                      href={waHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#157A3D] hover:underline"
                    >
                      <WhatsAppIcon className="w-3.5 h-3.5" />
                      Send Brief on WhatsApp
                    </a>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {matches.map((m) => (
                      <a
                        key={m.id}
                        href={m.urlPath}
                        className="rounded-xl border border-[#E6E3DD] dark:border-[#2A3138] bg-[#FAF9F6] dark:bg-[#171C20] p-3 hover:border-[#E96932] transition-colors flex flex-col justify-between gap-2"
                      >
                        <div className="space-y-1">
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-xs font-bold line-clamp-1">{m.projectName}</span>
                            <span className="shrink-0 rounded-full bg-[#157A3D]/15 text-[#116631] dark:text-emerald-300 px-2 py-0.5 text-[10px] font-bold">
                              {m.score}% Match
                            </span>
                          </div>
                          <p className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                            {m.locality} · {m.areaSqft > 0 ? `${m.areaSqft.toLocaleString('en-IN')} sq.ft.` : 'Area on request'}
                          </p>
                          <p className="text-xs font-extrabold font-mono-num">
                            {formatPriceLabel(m.priceInr, m.transactionType)}
                          </p>
                        </div>
                        <div className="flex items-center justify-between gap-1 pt-1 border-t border-[#E6E3DD] dark:border-[#272E34]">
                          <div className="flex flex-wrap gap-1">
                            {m.reasons.slice(0, 2).map((reason) => (
                              <span
                                key={reason}
                                className="rounded bg-white dark:bg-[#232A30] px-1.5 py-0.5 text-[9.5px] font-semibold text-[#646D72] dark:text-[#C2C9CE]"
                              >
                                {reason}
                              </span>
                            ))}
                          </div>
                          <ExternalLink className="w-3.5 h-3.5 text-[#E96932] shrink-0" aria-hidden="true" />
                        </div>
                      </a>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-[#E96932]/50 bg-[#FFF8F4] dark:bg-[#241B17] p-4 space-y-1">
                  <h3 className="text-sm font-bold">Get Off-Market Matches from TLC</h3>
                  <p className="text-xs text-[#646D72] dark:text-[#C2C9CE]">
                    No exact public listings matched every filter right now. Drop your details below and our Pune commercial desk will share verified off-market options on WhatsApp.
                  </p>
                </div>
              )}

              {/* Lead Capture Card */}
              <div className="rounded-xl border border-[#E6E3DD] dark:border-[#2A3138] bg-[#FAF9F6] dark:bg-[#171C20] p-3.5 space-y-2.5">
                {submittedTag ? (
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#157A3D] dark:text-emerald-300">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>
                      Requirement saved ({submittedTag}). Our advisory desk will reach out shortly.
                    </span>
                  </div>
                ) : (
                  <form onSubmit={handleSubmitLead} className="space-y-2.5">
                    <p className="text-xs font-bold">
                      {matches.length > 0 ? 'Request Shortlist & Site Visit' : 'Receive Off-Market Options'}
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={leadName}
                        onChange={(e) => setLeadName(e.target.value)}
                        placeholder="Your name"
                        className="h-10 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] text-xs"
                      />
                      <input
                        type="tel"
                        value={leadPhone}
                        onChange={(e) => setLeadPhone(e.target.value)}
                        placeholder="10-digit WhatsApp number"
                        className="h-10 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] text-xs"
                      />
                    </div>
                    {submitError ? (
                      <p className="text-[11px] font-semibold text-red-600 dark:text-red-400">{submitError}</p>
                    ) : null}
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="submit"
                        disabled={submitting}
                        className="min-h-10 px-4 rounded-xl bg-[#E96932] hover:bg-[#D45B26] text-[#121619] text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-60"
                      >
                        {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
                        Submit Requirement
                      </button>
                      <a
                        href={waHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-10 px-4 rounded-xl bg-[#157A3D] text-white text-xs font-bold inline-flex items-center gap-1.5"
                      >
                        <WhatsAppIcon className="w-3.5 h-3.5" />
                        WhatsApp TLC Desk
                      </a>
                    </div>
                  </form>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer nav */}
        <div className="px-4 sm:px-5 py-3 border-t border-[#E6E3DD] dark:border-[#272E34] flex items-center justify-between gap-2">
          <button
            type="button"
            disabled={step === 1}
            onClick={() => setStep((s) => (s > 1 ? ((s - 1) as 1 | 2 | 3 | 4) : 1))}
            className="min-h-10 px-3.5 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back
          </button>
          {step < 4 ? (
            <button
              type="button"
              onClick={() => setStep((s) => (s < 4 ? ((s + 1) as 1 | 2 | 3 | 4) : 4))}
              className="min-h-10 px-4 rounded-xl bg-[#202629] dark:bg-[#E96932] text-white dark:text-[#121619] text-xs font-bold inline-flex items-center gap-1.5"
            >
              {step === 3 ? `Show Matches (${matches.length})` : 'Next'}
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="min-h-10 px-4 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-semibold"
            >
              Done
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
