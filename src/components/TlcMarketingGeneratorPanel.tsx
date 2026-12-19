import React, { useMemo, useState } from 'react';
import { Copy, Sparkles } from 'lucide-react';
import { useTlcStore } from '../store/useTlcStore';

export const TlcMarketingGeneratorPanel: React.FC = () => {
  const { notify } = useTlcStore();
  const [mode, setMode] = useState<'shorts' | 'flex'>('shorts');
  const [projectName, setProjectName] = useState('');
  const [location, setLocation] = useState('');
  const [assetType, setAssetType] = useState('');
  const [areaSqFt, setAreaSqFt] = useState('');
  const [seats, setSeats] = useState('');
  const [priceLabel, setPriceLabel] = useState('');

  const [approvedCopy, setApprovedCopy] = useState('');
  const generated = useMemo(() => {
    if (mode === 'shorts') {
      const title = `${assetType} in ${location} | ${projectName}`;
      const caption = `${areaSqFt} sq.ft ${assetType.toLowerCase()} at ${projectName}, ${location}${priceLabel.trim() ? ` (${priceLabel.trim()})` : ''}. Contact The Leasing Company for current availability.`;
      const hashtags = `#TheLeasingCompany #PuneCommercialRealEstate #${location.split(',')[0].replace(/\s+/g, '')} #OfficeSpace #TLCShorts`;
      const cta = 'DM or book a verified site visit with The Leasing Company.';
      return { title, caption, hashtags, cta };
    }
    const title = `TLC Flex Managed Workspace | ${seats} Seats in ${location}`;
    const caption = `${seats}-seat managed office at ${projectName}, ${location}${priceLabel.trim() ? ` (${priceLabel.trim()})` : ''}. Contact The Leasing Company for workspace terms and availability.`;
    const hashtags = `#TLCFlex #CoworkingPune #ManagedOffice #${location.split(',')[0].replace(/\s+/g, '')} #TheLeasingCompany`;
    const cta = 'Schedule a TLC Flex tour today.';
    return { title, caption, hashtags, cta };
  }, [mode, projectName, location, assetType, areaSqFt, seats, priceLabel]);

  const text = `${generated.title}\n\n${generated.caption}\n\n${generated.cta}\n${generated.hashtags}`;
  const ready = Boolean(projectName.trim() && location.trim() && (mode === 'shorts' ? assetType.trim() && Number.isFinite(Number(areaSqFt)) && Number(areaSqFt) > 0 : Number.isSafeInteger(Number(seats)) && Number(seats) > 0));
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
            TLC Shorts & TLC Flex Content Generator
          </h3>
        </div>
        <div className="flex items-center gap-1 bg-[#F4F2EE] dark:bg-[#121619] p-1 rounded-lg">
          <button
            type="button"
            onClick={() => setMode('shorts')}
            aria-pressed={mode === 'shorts'}
            className={`min-h-11 px-3 py-1 rounded-md font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E96932] ${mode === 'shorts' ? 'bg-[#FF6B00] text-white' : 'text-[#646D72] dark:text-[#9AA3A8]'}`}
          >
            TLC Shorts
          </button>
          <button
            type="button"
            onClick={() => setMode('flex')}
            aria-pressed={mode === 'flex'}
            className={`min-h-11 px-3 py-1 rounded-md font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E96932] ${mode === 'flex' ? 'bg-[#FF6B00] text-white' : 'text-[#646D72] dark:text-[#9AA3A8]'}`}
          >
            TLC Flex
          </button>
        </div>
      </div>

      <p className="text-[#646D72] dark:text-[#D1D5DB]">Draft from your confirmed inputs. This is a template, not a live Gemini or inventory verification result. Leave unknown prices blank and review before sharing.</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
        <input value={projectName} onChange={(e) => setProjectName(e.target.value)} aria-label="Project Name" placeholder="Project Name" className="min-h-11 rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#121619] text-[#202629] dark:text-[#F5F5F2] px-3 py-2 focus-visible:outline-2 focus-visible:outline-[#E96932]" />
        <input value={location} onChange={(e) => setLocation(e.target.value)} aria-label="Location" placeholder="Location" className="min-h-11 rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#121619] text-[#202629] dark:text-[#F5F5F2] px-3 py-2 focus-visible:outline-2 focus-visible:outline-[#E96932]" />
        <input value={priceLabel} onChange={(e) => setPriceLabel(e.target.value)} aria-label="Price / Rent" placeholder="Price / Rent" className="min-h-11 rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#121619] text-[#202629] dark:text-[#F5F5F2] px-3 py-2 focus-visible:outline-2 focus-visible:outline-[#E96932]" />
        {mode === 'shorts' ? (
          <>
            <input value={assetType} onChange={(e) => setAssetType(e.target.value)} aria-label="Asset Type" placeholder="Asset Type" className="min-h-11 rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#121619] text-[#202629] dark:text-[#F5F5F2] px-3 py-2 focus-visible:outline-2 focus-visible:outline-[#E96932]" />
            <input value={areaSqFt} onChange={(e) => setAreaSqFt(e.target.value)} aria-label="Area (sq.ft)" placeholder="Area (sq.ft)" className="min-h-11 rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#121619] text-[#202629] dark:text-[#F5F5F2] px-3 py-2 focus-visible:outline-2 focus-visible:outline-[#E96932]" />
          </>
        ) : (
          <input value={seats} onChange={(e) => setSeats(e.target.value)} aria-label="Seats" placeholder="Seats" className="min-h-11 rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#121619] text-[#202629] dark:text-[#F5F5F2] px-3 py-2 focus-visible:outline-2 focus-visible:outline-[#E96932]" />
        )}
      </div>

      {ready && <div className="rounded-lg bg-[#FAF8F5] dark:bg-[#121619] border border-[#E6E3DD] dark:border-[#272E34] p-3 space-y-1.5">
        <div className="font-semibold text-[#202629] dark:text-[#F5F5F2]">{generated.title}</div>
        <p className="text-[#646D72] dark:text-[#D1D5DB]">{generated.caption}</p>
        <p className="font-medium text-[#FF6B00]">{generated.cta}</p>
        <p className="text-[11px] text-[#646D72]">{generated.hashtags}</p>
      </div>}
      <label className="flex items-center gap-2 min-h-11 cursor-pointer"><input type="checkbox" disabled={!ready} checked={ready && approvedCopy === text} onChange={e => setApprovedCopy(e.target.checked ? text : '')} className="accent-[#E96932]" /> I confirmed the details and any price shown may be shared publicly.</label>

      <button
        type="button"
        onClick={copyAll}
        disabled={!ready || approvedCopy !== text}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-11 rounded-lg bg-[#B84514] text-white font-medium disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E96932]"
      >
        <Copy className="w-3.5 h-3.5" />
        <span>Copy {mode === 'shorts' ? 'TLC Shorts' : 'TLC Flex'} Copy</span>
      </button>
    </section>
  );
};
