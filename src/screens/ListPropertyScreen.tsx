import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  Lock,
  MessageCircle,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { tlcApi } from '../lib/apiClient';
import { applyPageSeoMeta } from '../utils/seoMeta';
import {
  OWNER_LISTING_LOCALITY_OPTIONS,
  buildOwnerListingWhatsAppHandoff,
  mapCarpetAreaToBand,
  mapFurnishingToLeadFitOut,
  mapTransactionToRequirementType,
  validateOwnerListingSubmission,
  type OwnerListingAssetType,
  type OwnerListingRole,
  type OwnerListingTransaction,
  type ValidatedOwnerListingSubmission,
} from '../utils/ownerListingFunnel';

const ROLE_CARDS: Array<{ id: OwnerListingRole; label: string; desc: string }> = [
  { id: 'owner', label: 'Property Owner', desc: 'Direct landlord or investor' },
  { id: 'developer', label: 'Developer', desc: 'Builder or project promoter' },
  { id: 'authorized_rep', label: 'Authorized Rep', desc: 'Mandate or asset manager' },
];

const TX_CARDS: Array<{ id: OwnerListingTransaction; label: string; desc: string }> = [
  { id: 'lease', label: 'Lease', desc: 'Monthly commercial rent' },
  { id: 'sale', label: 'Sell', desc: 'Outright commercial sale' },
  { id: 'pre_leased', label: 'Pre-Leased', desc: 'Yield-generating asset' },
];

const ASSET_CARDS: Array<{ id: OwnerListingAssetType; label: string }> = [
  { id: 'office', label: 'Office' },
  { id: 'retail', label: 'Retail' },
  { id: 'showroom', label: 'Showroom' },
  { id: 'warehouse', label: 'Warehouse' },
  { id: 'coworking', label: 'Coworking' },
];

const FURNISHING_OPTIONS = [
  'Bare Shell',
  'Warm Shell',
  'Semi-Furnished',
  'Fully Furnished',
  'Plug & Play',
] as const;

export const ListPropertyScreen: React.FC = () => {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [ownerRole, setOwnerRole] = useState<OwnerListingRole>('owner');
  const [transactionType, setTransactionType] = useState<OwnerListingTransaction>('lease');
  const [assetType, setAssetType] = useState<OwnerListingAssetType>('office');
  const [locality, setLocality] = useState<string>('Kharadi');
  const [projectOrBuildingName, setProjectOrBuildingName] = useState<string>('');
  const [carpetAreaSqft, setCarpetAreaSqft] = useState<string>('');
  const [expectedPriceOrRentInr, setExpectedPriceOrRentInr] = useState<string>('');
  const [furnishing, setFurnishing] = useState<string>('Warm Shell');
  const [contactName, setContactName] = useState<string>('');
  const [contactPhone, setContactPhone] = useState<string>('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedData, setSubmittedData] = useState<ValidatedOwnerListingSubmission | null>(null);
  const [tlcTag, setTlcTag] = useState<string>('');

  useEffect(() => {
    if (typeof document === 'undefined') return;
    applyPageSeoMeta({
      title: 'List Commercial Property in Pune | Office, Retail & Pre-Leased — The Leasing Company',
      description:
        'List your commercial office, retail shop, showroom, warehouse, or pre-leased investment in Pune with verified corporate tenants and strict TLC Vault Privacy.',
      canonicalUrl: 'https://www.theleasingcompany.in/list-property',
    });
  }, []);

  const livePsf = useMemo(() => {
    const area = Number(carpetAreaSqft);
    const amt = Number(expectedPriceOrRentInr);
    if (!Number.isFinite(area) || area <= 0 || !Number.isFinite(amt) || amt <= 0) return null;
    return Math.round(amt / area);
  }, [carpetAreaSqft, expectedPriceOrRentInr]);

  const handleNext = () => {
    setErrorMsg(null);
    if (step === 2) {
      if (!locality.trim()) {
        setErrorMsg('Please select or enter a Pune locality.');
        return;
      }
      if (projectOrBuildingName.trim().length < 2) {
        setErrorMsg('Please enter the building or project name.');
        return;
      }
    }
    if (step === 3) {
      if (!(Number(carpetAreaSqft) > 0)) {
        setErrorMsg('Please enter a valid carpet area in sq.ft.');
        return;
      }
      if (!(Number(expectedPriceOrRentInr) > 0)) {
        setErrorMsg('Please enter your expected monthly rent or sale price in ₹.');
        return;
      }
    }
    setStep((prev) => (prev < 4 ? ((prev + 1) as 1 | 2 | 3 | 4) : 4));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const validated = validateOwnerListingSubmission({
      ownerRole,
      transactionType,
      assetType,
      locality,
      projectOrBuildingName,
      carpetAreaSqft,
      expectedPriceOrRentInr,
      furnishing,
      contactName,
      contactPhone,
    });

    if (!validated.ok) {
      setErrorMsg(validated.message);
      return;
    }

    const d = validated.data;
    setSubmitting(true);
    try {
      const res = await tlcApi.capturePublicLead({
        requirementType: mapTransactionToRequirementType(d.transactionType),
        carpetAreaBand: mapCarpetAreaToBand(d.carpetAreaSqft),
        fitOut: mapFurnishingToLeadFitOut(d.furnishing),
        name: d.contactName,
        phone: d.contactPhone,
        projectName: `${d.projectOrBuildingName} (${d.assetType}, ${d.carpetAreaSqft} sq.ft, ${d.ownerRole})`,
        microMarket: d.locality,
        pageUrl: typeof window !== 'undefined' ? window.location.href : 'https://www.theleasingcompany.in/list-property',
        intent: 'owner_listing',
        ownerListingMeta: { ...d },
      });

      if (res.ok && res.data?.lead?.tlcTag) {
        setTlcTag(res.data.lead.tlcTag);
      }
      setSubmittedData(d);
    } catch {
      // Allow owner to proceed to WhatsApp handoff gracefully even if network blips
      setSubmittedData(d);
    } finally {
      setSubmitting(false);
    }
  };

  const whatsappHref = submittedData
    ? buildOwnerListingWhatsAppHandoff(submittedData, { tlcTag })
    : '#';

  return (
    <div className="max-w-3xl mx-auto px-4 py-8 sm:py-12 space-y-6">
      {/* Hero Header */}
      <div className="text-center space-y-3">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-[#0F1115] border border-[#D4AF37]/50 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-[#D4AF37]">
          <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
          <span>60-Second Owner &amp; Developer Funnel</span>
        </div>
        <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-[#202629] dark:text-[#F5F5F2]">
          List Your Commercial Property in Pune
        </h1>
        <p className="text-xs sm:text-sm text-[#646D72] dark:text-[#9AA3A8] max-w-xl mx-auto">
          Connect directly with verified corporate tenants, retail brands, and institutional investors — with zero public exposure of your phone number or exact unit number.
        </p>
      </div>

      {/* TLC Vault Privacy Guarantee */}
      <div className="rounded-xl bg-[#0F1115] border border-[#D4AF37]/40 px-4 py-3 flex items-start gap-3 text-xs text-[#F5F5F2]">
        <ShieldCheck className="w-5 h-5 text-[#D4AF37] shrink-0 mt-0.5" aria-hidden="true" />
        <div>
          <span className="font-bold text-[#D4AF37]">TLC Vault Privacy Guarantee:</span> Your phone number, personal name, and exact unit number are NEVER displayed publicly on listings, search engines, or shared PDFs.
        </div>
      </div>

      {/* Main Card */}
      <div className="rounded-2xl bg-[#0F1115] border border-[#272E34] text-[#F5F5F2] shadow-xl overflow-hidden">
        {submittedData ? (
          <div className="p-6 sm:p-8 text-center space-y-5">
            <div className="w-12 h-12 rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/50 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6 text-[#D4AF37]" aria-hidden="true" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-xl font-bold text-white">Property Submitted to TLC</h2>
              {tlcTag && (
                <div className="inline-block px-3 py-0.5 rounded-full bg-[#1C2127] border border-[#D4AF37]/40 text-xs font-mono font-semibold text-[#D4AF37]">
                  Reference: {tlcTag}
                </div>
              )}
              <p className="text-xs text-[#B4BDC2] max-w-md mx-auto">
                Our commercial desk has received your details for{' '}
                <strong className="text-white">
                  {submittedData.projectOrBuildingName}, {submittedData.locality}
                </strong>{' '}
                ({submittedData.carpetAreaSqft.toLocaleString('en-IN')} sq.ft). Send photos or your brochure on WhatsApp for faster listing activation.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-12 px-5 rounded-xl bg-[#25D366] hover:bg-[#1EBE5B] text-white font-bold text-sm transition-colors"
              >
                <MessageCircle className="w-4 h-4" aria-hidden="true" />
                <span>Send Photos / Brochure on WhatsApp</span>
              </a>
              <button
                type="button"
                onClick={() => {
                  setSubmittedData(null);
                  setTlcTag('');
                  setStep(1);
                }}
                className="w-full sm:w-auto inline-flex items-center justify-center min-h-12 px-5 rounded-xl border border-[#343D44] text-[#D5DCE0] text-xs font-semibold hover:border-[#D4AF37] cursor-pointer"
              >
                Submit Another Property
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-5 sm:p-7 space-y-6">
            {/* Step Indicator */}
            <div className="flex items-center justify-between gap-2 pb-4 border-b border-[#272E34]">
              {[1, 2, 3, 4].map((num) => (
                <button
                  key={num}
                  type="button"
                  onClick={() => {
                    if (num < step) setStep(num as 1 | 2 | 3 | 4);
                  }}
                  className={`flex-1 py-1.5 rounded-lg text-[11px] font-bold transition-colors ${
                    num === step
                      ? 'bg-[#D4AF37] text-[#0F1115]'
                      : num < step
                        ? 'bg-[#D4AF37]/20 text-[#D4AF37] cursor-pointer'
                        : 'bg-[#171C20] text-[#646D72]'
                  }`}
                >
                  Step {num}
                </button>
              ))}
            </div>

            {step === 1 && (
              <div className="space-y-5">
                <div className="space-y-2.5">
                  <label className="text-xs font-bold uppercase tracking-wider text-[#D4AF37]">
                    1. Who are you?
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {ROLE_CARDS.map((card) => (
                      <button
                        key={card.id}
                        type="button"
                        onClick={() => setOwnerRole(card.id)}
                        className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
                          ownerRole === card.id
                            ? 'border-[#D4AF37] bg-[#D4AF37]/10'
                            : 'border-[#272E34] bg-[#171C20] hover:border-[#4A535B]'
                        }`}
                      >
                        <div className="text-xs font-bold text-white">{card.label}</div>
                        <div className="text-[11px] text-[#9AA3A8] mt-0.5">{card.desc}</div>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2.5">
                  <label className="text-xs font-bold uppercase tracking-wider text-[#D4AF37]">
                    2. Transaction Type
                  </label>
                  <div className="grid grid-cols-3 gap-2.5">
                    {TX_CARDS.map((card) => (
                      <button
                        key={card.id}
                        type="button"
                        onClick={() => setTransactionType(card.id)}
                        className={`p-3 rounded-xl border text-center transition-colors cursor-pointer ${
                          transactionType === card.id
                            ? 'border-[#D4AF37] bg-[#D4AF37]/10'
                            : 'border-[#272E34] bg-[#171C20] hover:border-[#4A535B]'
                        }`}
                      >
                        <div className="text-xs font-bold text-white">{card.label}</div>
                        <div className="text-[10px] text-[#9AA3A8] mt-0.5 hidden sm:block">{card.desc}</div>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-5">
                <div className="space-y-2">
                  <label className="text-xs font-bold uppercase tracking-wider text-[#D4AF37]">
                    Asset Type
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {ASSET_CARDS.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setAssetType(item.id)}
                        className={`px-3.5 py-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                          assetType === item.id
                            ? 'border-[#D4AF37] bg-[#D4AF37] text-[#0F1115]'
                            : 'border-[#272E34] bg-[#171C20] text-[#D5DCE0] hover:border-[#4A535B]'
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-bold uppercase tracking-wider text-[#D4AF37]">
                    Pune Locality
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {OWNER_LISTING_LOCALITY_OPTIONS.slice(0, 12).map((loc) => (
                      <button
                        key={loc}
                        type="button"
                        onClick={() => setLocality(loc)}
                        className={`px-2.5 py-1.5 rounded-md border text-[11px] font-medium cursor-pointer ${
                          locality === loc
                            ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-[#D4AF37]'
                            : 'border-[#272E34] bg-[#171C20] text-[#B4BDC2]'
                        }`}
                      >
                        {loc}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    value={locality}
                    onChange={(e) => setLocality(e.target.value)}
                    placeholder="Or type locality (e.g. Kharadi, Hinjewadi, Baner)"
                    className="w-full min-h-11 rounded-xl border border-[#2F373D] bg-[#171C20] px-3.5 text-sm text-white placeholder-[#646D72] focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold uppercase tracking-wider text-[#D4AF37] flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Building / Project Name</span>
                  </label>
                  <input
                    type="text"
                    value={projectOrBuildingName}
                    onChange={(e) => setProjectOrBuildingName(e.target.value)}
                    placeholder="e.g. Gera Imperium Alpha, World Trade Center Pune"
                    className="w-full min-h-11 rounded-xl border border-[#2F373D] bg-[#171C20] px-3.5 text-sm text-white placeholder-[#646D72] focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold uppercase tracking-wider text-[#D4AF37]">
                      Carpet Area (sq.ft.)
                    </label>
                    <input
                      type="number"
                      inputMode="numeric"
                      min="1"
                      value={carpetAreaSqft}
                      onChange={(e) => setCarpetAreaSqft(e.target.value)}
                      placeholder="e.g. 2200"
                      className="w-full min-h-11 rounded-xl border border-[#2F373D] bg-[#171C20] px-3.5 text-sm text-white placeholder-[#646D72] focus:outline-none focus:border-[#D4AF37]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold uppercase tracking-wider text-[#D4AF37]">
                      {transactionType === 'lease'
                        ? 'Expected Monthly Rent (₹)'
                        : 'Expected Sale Price (₹)'}
                    </label>
                    <input
                      type="number"
                      inputMode="numeric"
                      min="1"
                      value={expectedPriceOrRentInr}
                      onChange={(e) => setExpectedPriceOrRentInr(e.target.value)}
                      placeholder={transactionType === 'lease' ? 'e.g. 180000' : 'e.g. 32000000'}
                      className="w-full min-h-11 rounded-xl border border-[#2F373D] bg-[#171C20] px-3.5 text-sm text-white placeholder-[#646D72] focus:outline-none focus:border-[#D4AF37]"
                    />
                  </div>
                </div>

                {livePsf !== null && (
                  <div className="rounded-xl bg-[#D4AF37]/10 border border-[#D4AF37]/30 px-4 py-2.5 flex items-center justify-between text-xs">
                    <span className="text-[#D5DCE0]">Auto-calculated indicative rate</span>
                    <span className="font-mono font-bold text-[#D4AF37]">
                      ₹{livePsf.toLocaleString('en-IN')}/sq.ft{transactionType === 'lease' ? '/mo' : ''}
                    </span>
                  </div>
                )}

                <div className="space-y-2">
                  <label className="text-xs font-bold uppercase tracking-wider text-[#D4AF37]">
                    Furnishing / Condition
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {FURNISHING_OPTIONS.map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setFurnishing(opt)}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer ${
                          furnishing === opt
                            ? 'border-[#D4AF37] bg-[#D4AF37] text-[#0F1115]'
                            : 'border-[#272E34] bg-[#171C20] text-[#D5DCE0]'
                        }`}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {step === 4 && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold uppercase tracking-wider text-[#D4AF37]">
                      Your Name
                    </label>
                    <input
                      type="text"
                      value={contactName}
                      onChange={(e) => setContactName(e.target.value)}
                      placeholder="Full name"
                      className="w-full min-h-11 rounded-xl border border-[#2F373D] bg-[#171C20] px-3.5 text-sm text-white placeholder-[#646D72] focus:outline-none focus:border-[#D4AF37]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold uppercase tracking-wider text-[#D4AF37]">
                      WhatsApp / Mobile Number
                    </label>
                    <input
                      type="tel"
                      inputMode="numeric"
                      value={contactPhone}
                      onChange={(e) => setContactPhone(e.target.value)}
                      placeholder="10-digit Indian mobile"
                      className="w-full min-h-11 rounded-xl border border-[#2F373D] bg-[#171C20] px-3.5 text-sm text-white placeholder-[#646D72] focus:outline-none focus:border-[#D4AF37]"
                    />
                  </div>
                </div>

                <div className="rounded-xl bg-[#171C20] border border-[#272E34] px-3.5 py-2.5 flex items-center gap-2 text-[11px] text-[#B4BDC2]">
                  <Lock className="w-4 h-4 text-[#D4AF37] shrink-0" aria-hidden="true" />
                  <span>
                    Stored privately in the TLC Vault. Never published on public listings, Google, or PDF brochures.
                  </span>
                </div>
              </div>
            )}

            {errorMsg && (
              <div role="alert" className="rounded-lg border border-rose-500/40 bg-rose-950/40 px-3.5 py-2 text-xs text-rose-200">
                {errorMsg}
              </div>
            )}

            {/* Navigation Footer */}
            <div className="flex items-center justify-between gap-3 pt-2 border-t border-[#272E34]">
              {step > 1 ? (
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg(null);
                    setStep((prev) => (prev > 1 ? ((prev - 1) as 1 | 2 | 3 | 4) : 1));
                  }}
                  className="inline-flex items-center gap-1.5 min-h-11 px-4 rounded-xl border border-[#343D44] text-xs font-semibold text-[#D5DCE0] hover:border-[#D4AF37] cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Back</span>
                </button>
              ) : (
                <span />
              )}

              {step < 4 ? (
                <button
                  type="button"
                  onClick={handleNext}
                  className="inline-flex items-center gap-1.5 min-h-11 px-5 rounded-xl bg-[#D4AF37] hover:bg-[#C5A028] text-[#0F1115] text-xs font-bold cursor-pointer"
                >
                  <span>Continue</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 min-h-11 px-6 rounded-xl bg-[#D4AF37] hover:bg-[#C5A028] disabled:opacity-60 text-[#0F1115] text-xs font-bold cursor-pointer"
                >
                  <span>{submitting ? 'Submitting…' : 'Submit Property to TLC'}</span>
                </button>
              )}
            </div>
          </form>
        )}
      </div>
    </div>
  );
};

export default ListPropertyScreen;
