import React, { useEffect, useMemo, useState } from 'react';
import { Copy, Share2, Sparkles } from 'lucide-react';
import { useTlcStore } from '../store/useTlcStore';
import { ArchiveStatus, AvailabilityStatus, VerificationStatus } from '../types/tlc';
import { formatIndianCurrency, isRentalTab, parseCurrencyInput, primaryAmountForProperty } from '../utils/calculations';
import { isPricePrivate } from '../utils/publicPrice';
import { buildWhatsAppUrl } from '../utils/whatsapp';
import { apiRequest } from '../lib/apiClient';

const OFFICIAL_TLC_WHATSAPP_DIGITS = '919766880099';

function scrubMarketingCopy(raw: string, suppressPrice: boolean): string {
  let out = String(raw || '')
    .replace(
      /(?<![A-Za-z0-9])(?:\+?91[\s.-]?)?(?:\(?0\d{2,4}\)?[\s.-]?)?(?:[6-9]\d{4}[\s.-]?\d{5}|[6-9]\d{2}[\s.-]?\d{3}[\s.-]?\d{4}|0\d{2,3}[\s.-]?\d{6,8})(?![A-Za-z0-9])/g,
      (match) => {
        const digits = match.replace(/\D/g, '');
        if (digits === OFFICIAL_TLC_WHATSAPP_DIGITS || digits === OFFICIAL_TLC_WHATSAPP_DIGITS.slice(-10)) {
          return match;
        }
        return digits.length >= 10 && digits.length <= 13 ? '[CONTACT_TLC]' : match;
      }
    )
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[CONTACT_TLC]');

  if (suppressPrice) {
    out = out.replace(
      /(?:₹|rs\.?|inr)\s*[\d,.]+\s*(?:cr|crore|crores|lac|lacs|lakh|lakhs|k|लाख|करोड़|कोटी|\/mo|per\s*month|\/sq\.?\s*ft\.?)?/gi,
      'Price on Request'
    );
  }
  return out;
}

export const TlcMarketingGeneratorPanel: React.FC = () => {
  const { notify, properties, isStaffSession, portalView } = useTlcStore();
  const [mode, setMode] = useState<'shorts' | 'flex'>('shorts');
  const [selectedPropertyId, setSelectedPropertyId] = useState('');
  const [projectName, setProjectName] = useState('');
  const [location, setLocation] = useState('');
  const [assetType, setAssetType] = useState('');
  const [areaSqFt, setAreaSqFt] = useState('');
  const [seats, setSeats] = useState('');
  const [priceLabel, setPriceLabel] = useState('');
  const [targetLanguage, setTargetLanguage] = useState<'en' | 'hi' | 'mr'>('en');
  const [aiConfigured, setAiConfigured] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiDraftText, setAiDraftText] = useState<string | null>(null);
  const [editedText, setEditedText] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [approvedCopy, setApprovedCopy] = useState('');

  const canUseStaffAi = isStaffSession && portalView === 'admin';

  useEffect(() => {
    let active = true;
    if (!canUseStaffAi) {
      setAiConfigured(false);
      return;
    }
    void apiRequest<{ status?: { configured?: boolean } }>('/api/ai/assistant/status').then((res) => {
      if (active) {
        setAiConfigured(Boolean(res.ok && res.data?.status?.configured));
      }
    });
    return () => {
      active = false;
    };
  }, [canUseStaffAi]);

  const prefillInventory = useMemo(
    () =>
      properties
        .filter(
          (p) =>
            p.portfolio === 'Commercial' &&
            p.archiveStatus === ArchiveStatus.ACTIVE &&
            p.availabilityStatus === AvailabilityStatus.AVAILABLE &&
            p.verificationStatus === VerificationStatus.VERIFIED &&
            p.approvalStatus === 'Approved' &&
            !p.sourceMissingFromMasterSheet
        )
        .slice(0, 60),
    [properties]
  );

  const selectedProperty = useMemo(
    () => prefillInventory.find((p) => p.id === selectedPropertyId) ?? null,
    [prefillInventory, selectedPropertyId]
  );

  const handleSelectProperty = (propId: string) => {
    setSelectedPropertyId(propId);
    setAiDraftText(null);
    setEditedText(null);
    setAiError(null);
    setApprovedCopy('');
    const p = prefillInventory.find((item) => item.id === propId);
    if (!p) {
      setProjectName('');
      setLocation('');
      setAssetType('');
      setAreaSqFt('');
      setSeats('');
      setPriceLabel('');
      return;
    }
    setProjectName(p.projectName || '');
    setLocation(p.location || '');
    setAssetType(p.propertyType || 'Commercial Office');
    const area = p.builtUpAreaSqFt && p.builtUpAreaSqFt > 0 ? p.builtUpAreaSqFt : p.carpetAreaSqFt;
    setAreaSqFt(area > 0 ? String(Math.round(area)) : '');
    setSeats(p.workstations && p.workstations > 0 ? String(p.workstations) : '');
    if (isPricePrivate(p)) {
      setPriceLabel('Price on Request');
    } else {
      const amt = primaryAmountForProperty(p);
      setPriceLabel(amt > 0 ? formatIndianCurrency(amt, isRentalTab(p.tab)) : '');
    }
  };

  const selectedPropertyPrivate = Boolean(selectedProperty && isPricePrivate(selectedProperty));

  const generated = useMemo(() => {
    const cleanProject = scrubMarketingCopy(projectName.trim(), selectedPropertyPrivate);
    const cleanLocation = scrubMarketingCopy(location.trim(), selectedPropertyPrivate);
    const cleanAsset = scrubMarketingCopy(assetType.trim(), selectedPropertyPrivate);
    const effectivePrice = selectedPropertyPrivate
      ? 'Price on Request'
      : scrubMarketingCopy(priceLabel.trim(), false);
    const locationTag =
      cleanLocation.split(',')[0].replace(/[^a-zA-Z0-9\u0900-\u097F]/g, '') || 'PuneCommercial';
    const priceSuffix = effectivePrice ? ` (${effectivePrice})` : '';

    if (mode === 'shorts') {
      if (targetLanguage === 'hi') {
        const title = `${cleanLocation}, पुणे में ${cleanAsset} | ${cleanProject}`;
        const caption = `${cleanLocation}, पुणे स्थित ${cleanProject} में ${areaSqFt} sq.ft ${cleanAsset} उपलब्ध${priceSuffix}। अधिक जानकारी के लिए The Leasing Company से संपर्क करें।`;
        const hashtags = `#TheLeasingCompany #PuneCommercialRealEstate #${locationTag} #TLCShorts`;
        const cta = 'सत्यापित साइट विज़िट बुक करने के लिए The Leasing Company को संदेश भेजें।';
        return { title, caption, hashtags, cta };
      }
      if (targetLanguage === 'mr') {
        const title = `${cleanLocation}, पुणे येथे ${cleanAsset} | ${cleanProject}`;
        const caption = `${cleanLocation}, पुणे येथील ${cleanProject} मध्ये ${areaSqFt} sq.ft ${cleanAsset} उपलब्ध आहे${priceSuffix}. अधिक माहितीसाठी The Leasing Company शी संपर्क साधा.`;
        const hashtags = `#TheLeasingCompany #PuneCommercialRealEstate #${locationTag} #TLCShorts`;
        const cta = 'प्रमाणित साइट व्हिजिटसाठी The Leasing Company ला संपर्क करा.';
        return { title, caption, hashtags, cta };
      }
      const title = `${cleanAsset} in ${cleanLocation} | ${cleanProject}`;
      const caption = `${areaSqFt} sq.ft ${cleanAsset.toLowerCase()} at ${cleanProject}, ${cleanLocation}${priceSuffix}. Contact The Leasing Company for current availability.`;
      const hashtags = `#TheLeasingCompany #PuneCommercialRealEstate #${locationTag} #OfficeSpace #TLCShorts`;
      const cta = 'DM or book a verified site visit with The Leasing Company.';
      return { title, caption, hashtags, cta };
    }

    if (targetLanguage === 'hi') {
      const title = `TLC Flex मैनेज्ड वर्कस्पेस | ${cleanLocation} में ${seats} सीटें`;
      const caption = `${cleanLocation} स्थित ${cleanProject} में ${seats}-सीट मैनेज्ड ऑफिस${priceSuffix}। शर्तों और उपलब्धता के लिए The Leasing Company से संपर्क करें।`;
      const hashtags = `#TLCFlex #CoworkingPune #ManagedOffice #${locationTag} #TheLeasingCompany`;
      const cta = 'आज ही TLC Flex टूर शेड्यूल करें।';
      return { title, caption, hashtags, cta };
    }
    if (targetLanguage === 'mr') {
      const title = `TLC Flex मॅनेज्ड वर्कस्पेस | ${cleanLocation} मध्ये ${seats} सीट्स`;
      const caption = `${cleanLocation} येथील ${cleanProject} मध्ये ${seats}-सीट मॅनेज्ड ऑफिस${priceSuffix}. अटी व उपलब्धतेसाठी The Leasing Company शी संपर्क साधा.`;
      const hashtags = `#TLCFlex #CoworkingPune #ManagedOffice #${locationTag} #TheLeasingCompany`;
      const cta = 'आजच TLC Flex टूर बुक करा.';
      return { title, caption, hashtags, cta };
    }

    const title = `TLC Flex Managed Workspace | ${seats} Seats in ${cleanLocation}`;
    const caption = `${seats}-seat managed office at ${cleanProject}, ${cleanLocation}${priceSuffix}. Contact The Leasing Company for workspace terms and availability.`;
    const hashtags = `#TLCFlex #CoworkingPune #ManagedOffice #${locationTag} #TheLeasingCompany`;
    const cta = 'Schedule a TLC Flex tour today.';
    return { title, caption, hashtags, cta };
  }, [mode, targetLanguage, projectName, location, assetType, areaSqFt, seats, priceLabel, selectedPropertyPrivate]);

  const templateText = `${generated.title}\n\n${generated.caption}\n\n${generated.cta}\n${generated.hashtags}`;
  const generatedText = aiDraftText ?? templateText;
  const text = scrubMarketingCopy(editedText ?? generatedText, selectedPropertyPrivate);
  const ready = Boolean(
    aiDraftText ||
      editedText?.trim() ||
      (projectName.trim() &&
        location.trim() &&
        (mode === 'shorts'
          ? assetType.trim() && Number.isFinite(Number(areaSqFt)) && Number(areaSqFt) > 0
          : Number.isSafeInteger(Number(seats)) && Number(seats) > 0))
  );

  const generateWithGemini = async () => {
    if (!canUseStaffAi || !aiConfigured || aiBusy || !location.trim()) return;
    setAiBusy(true);
    setAiError(null);
    setEditedText(null);
    setApprovedCopy('');
    const p = selectedProperty;
    const blankOrOnRequest = !priceLabel.trim() || /on[\s-]*request/i.test(priceLabel);
    const isPrivate = p ? isPricePrivate(p) || blankOrOnRequest : blankOrOnRequest;
    const areaVal = Number(areaSqFt);
    const hasCustomArea = Number.isFinite(areaVal) && areaVal > 0;
    const seatsVal = Number(seats);
    const parsedManualPrice = !isPrivate ? parseCurrencyInput(priceLabel) : null;
    const effectivePublicPrice =
      !isPrivate
        ? (parsedManualPrice && parsedManualPrice > 0
            ? parsedManualPrice
            : p
              ? primaryAmountForProperty(p)
              : undefined)
        : undefined;
    const payload = {
      projectName: projectName.trim() || undefined,
      location: location.trim(),
      assetClass: assetType.trim() || (mode === 'flex' ? 'Coworking' : 'Office'),
      transactionType: p?.transactionType || 'Lease',
      builtUpAreaSqFt: hasCustomArea ? areaVal : p?.builtUpAreaSqFt ?? undefined,
      carpetAreaSqFt: p?.carpetAreaSqFt ?? undefined,
      priceMode: isPrivate ? 'on-request' : 'public',
      priceOrRent: effectivePublicPrice && effectivePublicPrice > 0 ? effectivePublicPrice : undefined,
      workstations: Number.isSafeInteger(seatsVal) && seatsVal > 0 ? seatsVal : p?.workstations,
      furnishing: p?.furnishing,
      buildingGrade: p?.buildingGrade,
      targetLanguage,
      tone: 'executive',
    };
    const res = await apiRequest<{
      result?: { headline?: string; whatsappMessage?: string; summary?: string; usedFallback?: boolean };
    }>('/api/ai/assistant/generate-description', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setAiBusy(false);
    if (!res.ok || !res.data?.result?.whatsappMessage) {
      setAiError(res.message || 'Gemini copy generation unavailable. Using deterministic template instead.');
      return;
    }
    if (res.data.result.usedFallback) {
      setAiError('Gemini live copy unavailable; deterministic draft generated. Review before sharing.');
    }
    setAiDraftText(res.data.result.whatsappMessage);
  };

  const copyAll = async () => {
    if (!ready || approvedCopy !== text) return;
    try {
      await navigator.clipboard.writeText(text);
      notify('Marketing content copied', 'success');
    } catch {
      notify('Copy blocked by browser', 'warning');
    }
  };

  return (
    <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#F0EDE7] dark:border-[#232A30]">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-[#FF6B00]" />
          <h3 className="text-sm font-semibold text-[#202629] dark:text-[#F5F5F2]">
            TLC Shorts &amp; TLC Flex Content Generator
          </h3>
        </div>
        <div className="flex items-center gap-1 bg-[#F4F2EE] dark:bg-[#121619] p-1 rounded-lg">
          <button
            type="button"
            onClick={() => { setMode('shorts'); setAiDraftText(null); setEditedText(null); setApprovedCopy(''); }}
            aria-pressed={mode === 'shorts'}
            className={`min-h-11 px-3 py-1 rounded-md font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E96932] ${mode === 'shorts' ? 'bg-[#B84514] text-white' : 'text-[#646D72] dark:text-[#9AA3A8]'}`}
          >
            TLC Shorts
          </button>
          <button
            type="button"
            onClick={() => { setMode('flex'); setAiDraftText(null); setEditedText(null); setApprovedCopy(''); }}
            aria-pressed={mode === 'flex'}
            className={`min-h-11 px-3 py-1 rounded-md font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E96932] ${mode === 'flex' ? 'bg-[#B84514] text-white' : 'text-[#646D72] dark:text-[#9AA3A8]'}`}
          >
            TLC Flex
          </button>
        </div>
      </div>

      <p className="text-[#646D72] dark:text-[#D1D5DB]">
        Draft from verified inventory or your confirmed inputs. Never invent missing amenities or leak confidential prices. Review before sharing.
      </p>

      {prefillInventory.length > 0 && (
        <label className="block space-y-1">
          <span className="text-[11px] font-medium text-[#646D72] dark:text-[#9AA3A8]">Pre-fill from verified commercial listing (optional)</span>
          <select
            value={selectedPropertyId}
            onChange={(e) => handleSelectProperty(e.target.value)}
            className="w-full min-h-11 rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#121619] text-[#202629] dark:text-[#F5F5F2] px-3 py-2 focus-visible:outline-2 focus-visible:outline-[#E96932]"
          >
            <option value="">Manual entry</option>
            {prefillInventory.map((p) => (
              <option key={p.id} value={p.id}>
                {p.propertyCode} · {p.projectName} ({p.location})
              </option>
            ))}
          </select>
        </label>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
        <input value={projectName} onChange={(e) => { setProjectName(e.target.value); setAiDraftText(null); setEditedText(null); setApprovedCopy(''); }} aria-label="Project Name" placeholder="Project Name" className="min-h-11 rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#121619] text-[#202629] dark:text-[#F5F5F2] px-3 py-2 focus-visible:outline-2 focus-visible:outline-[#E96932]" />
        <input value={location} onChange={(e) => { setLocation(e.target.value); setAiDraftText(null); setEditedText(null); setApprovedCopy(''); }} aria-label="Location" placeholder="Location" className="min-h-11 rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#121619] text-[#202629] dark:text-[#F5F5F2] px-3 py-2 focus-visible:outline-2 focus-visible:outline-[#E96932]" />
        <input value={priceLabel} onChange={(e) => { setPriceLabel(e.target.value); setAiDraftText(null); setEditedText(null); setApprovedCopy(''); }} aria-label="Price / Rent" placeholder="Price / Rent (leave blank if confidential)" className="min-h-11 rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#121619] text-[#202629] dark:text-[#F5F5F2] px-3 py-2 focus-visible:outline-2 focus-visible:outline-[#E96932]" />
        {mode === 'shorts' ? (
          <>
            <input value={assetType} onChange={(e) => { setAssetType(e.target.value); setAiDraftText(null); setEditedText(null); setApprovedCopy(''); }} aria-label="Asset Type" placeholder="Asset Type" className="min-h-11 rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#121619] text-[#202629] dark:text-[#F5F5F2] px-3 py-2 focus-visible:outline-2 focus-visible:outline-[#E96932]" />
            <input type="number" min="1" inputMode="numeric" value={areaSqFt} onChange={(e) => { setAreaSqFt(e.target.value); setAiDraftText(null); setEditedText(null); setApprovedCopy(''); }} aria-label="Area (sq.ft)" placeholder="Area (sq.ft)" className="min-h-11 rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#121619] text-[#202629] dark:text-[#F5F5F2] px-3 py-2 focus-visible:outline-2 focus-visible:outline-[#E96932]" />
          </>
        ) : (
          <input type="number" min="1" inputMode="numeric" value={seats} onChange={(e) => { setSeats(e.target.value); setAiDraftText(null); setEditedText(null); setApprovedCopy(''); }} aria-label="Seats" placeholder="Seats" className="min-h-11 rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#121619] text-[#202629] dark:text-[#F5F5F2] px-3 py-2 focus-visible:outline-2 focus-visible:outline-[#E96932]" />
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 pt-1">
        <select
          aria-label="AI Draft Language"
          value={targetLanguage}
          onChange={(e) => { setTargetLanguage(e.target.value as 'en' | 'hi' | 'mr'); setAiDraftText(null); setEditedText(null); setApprovedCopy(''); }}
          className="min-h-11 rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#121619] px-3 text-xs"
        >
          <option value="en">English</option>
          <option value="hi">Hindi (हिन्दी)</option>
          <option value="mr">Marathi (मराठी)</option>
        </select>
        {canUseStaffAi && aiConfigured && (
          <>
            <button
              type="button"
              disabled={aiBusy || !location.trim()}
              onClick={() => void generateWithGemini()}
              className="inline-flex items-center gap-1.5 min-h-11 px-3 rounded-lg border border-[#E96932] text-[#B84514] dark:text-[#F48A5D] font-medium disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E96932]"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{aiBusy ? 'Generating Draft…' : 'Draft with Gemini'}</span>
            </button>
            {(aiDraftText || editedText !== null) && (
              <button
                type="button"
                onClick={() => { setAiDraftText(null); setEditedText(null); setApprovedCopy(''); }}
                className="min-h-11 px-2 text-[#646D72] dark:text-[#9AA3A8] hover:underline"
              >
                Revert to Template
              </button>
            )}
          </>
        )}
      </div>
      {aiError && <p role="status" className="text-[#B84514] dark:text-[#F48A5D]">{aiError}</p>}

      {ready && (
        <div className="rounded-lg bg-[#FAF8F5] dark:bg-[#121619] border border-[#E6E3DD] dark:border-[#272E34] p-3 space-y-2">
          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-[#646D72] dark:text-[#9AA3A8]">Editable Marketing Draft (review before sharing)</span>
            <textarea
              aria-label="Editable Marketing Draft"
              rows={5}
              value={text}
              onChange={(e) => { setEditedText(e.target.value); setApprovedCopy(''); }}
              className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] p-2.5 text-xs text-[#202629] dark:text-[#F5F5F2] focus-visible:outline-2 focus-visible:outline-[#E96932]"
            />
          </label>
        </div>
      )}
      <label className="flex items-center gap-2 min-h-11 cursor-pointer"><input type="checkbox" disabled={!ready} checked={ready && approvedCopy === text} onChange={e => setApprovedCopy(e.target.checked ? text : '')} className="accent-[#E96932]" /> I confirmed the details and any price shown may be shared publicly.</label>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={copyAll}
          disabled={!ready || approvedCopy !== text}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-11 rounded-lg bg-[#B84514] text-white font-medium disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E96932]"
        >
          <Copy className="w-3.5 h-3.5" />
          <span>Copy {mode === 'shorts' ? 'TLC Shorts' : 'TLC Flex'} Copy</span>
        </button>
        {ready && approvedCopy === text && (
          <a
            href={buildWhatsAppUrl(text)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-11 rounded-lg border border-[#E6E3DD] dark:border-[#272E34] text-[#202629] dark:text-[#F5F5F2] font-medium hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>Share on WhatsApp</span>
          </a>
        )}
      </div>
    </section>
  );
};
