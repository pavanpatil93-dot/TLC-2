import React, { useMemo, useState } from 'react';
import { Copy, Sparkles } from 'lucide-react';
import { useTlcStore } from '../store/useTlcStore';
import { formatIndianCurrencyFull } from '../utils/calculations';

export const TlcMarketingGeneratorPanel: React.FC = () => {
  const { notify } = useTlcStore();
  const [mode, setMode] = useState<'shorts' | 'flex'>('shorts');
  const [projectName, setProjectName] = useState('EON Free Zone');
  const [location, setLocation] = useState('Kharadi, Pune');
  const [assetType, setAssetType] = useState('Furnished Commercial Office');
  const [areaSqFt, setAreaSqFt] = useState('2500');
  const [seats, setSeats] = useState('35');
  const [priceLabel, setPriceLabel] = useState('₹2,25,000/month');

  const generated = useMemo(() => {
    if (mode === 'shorts') {
      const title = `${assetType} in ${location} | ${projectName}`;
      const caption = `${areaSqFt} sq.ft ${assetType.toLowerCase()} available at ${projectName}, ${location} (${priceLabel}). Verified commercial listing by The Leasing Company.`;
      const hashtags = `#TheLeasingCompany #PuneCommercialRealEstate #${location.split(',')[0].replace(/\s+/g, '')} #OfficeSpace #TLCShorts`;
      const cta = 'DM or book a verified site visit with The Leasing Company.';
      return { title, caption, hashtags, cta };
    }
    const title = `TLC Flex Managed Workspace | ${seats} Seats in ${location}`;
    const caption = `Move-in ready ${seats}-seat managed office at ${projectName}, ${location}. Transparent monthly pricing (${priceLabel}) with zero capex fit-out.`;
    const hashtags = `#TLCFlex #CoworkingPune #ManagedOffice #${location.split(',')[0].replace(/\s+/g, '')} #TheLeasingCompany`;
    const cta = 'Schedule a TLC Flex tour today.';
    return { title, caption, hashtags, cta };
  }, [mode, projectName, location, assetType, areaSqFt, seats, priceLabel]);

  const copyAll = async () => {
    const text = `${generated.title}\n\n${generated.caption}\n\n${generated.cta}\n${generated.hashtags}`;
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
            className={`px-2.5 py-1 rounded-md font-medium ${mode === 'shorts' ? 'bg-[#FF6B00] text-white' : 'text-[#646D72]'}`}
          >
            TLC Shorts
          </button>
          <button
            type="button"
            onClick={() => setMode('flex')}
            className={`px-2.5 py-1 rounded-md font-medium ${mode === 'flex' ? 'bg-[#FF6B00] text-white' : 'text-[#646D72]'}`}
          >
            TLC Flex
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
        <input value={projectName} onChange={(e) => setProjectName(e.target.value)} placeholder="Project Name" className="rounded-lg border border-[#E6E3DD] px-2.5 py-1.5" />
        <input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Location" className="rounded-lg border border-[#E6E3DD] px-2.5 py-1.5" />
        <input value={priceLabel} onChange={(e) => setPriceLabel(e.target.value)} placeholder="Price / Rent" className="rounded-lg border border-[#E6E3DD] px-2.5 py-1.5" />
        {mode === 'shorts' ? (
          <>
            <input value={assetType} onChange={(e) => setAssetType(e.target.value)} placeholder="Asset Type" className="rounded-lg border border-[#E6E3DD] px-2.5 py-1.5" />
            <input value={areaSqFt} onChange={(e) => setAreaSqFt(e.target.value)} placeholder="Area (sq.ft)" className="rounded-lg border border-[#E6E3DD] px-2.5 py-1.5" />
          </>
        ) : (
          <input value={seats} onChange={(e) => setSeats(e.target.value)} placeholder="Seats" className="rounded-lg border border-[#E6E3DD] px-2.5 py-1.5" />
        )}
      </div>

      <div className="rounded-lg bg-[#FAF8F5] dark:bg-[#121619] border border-[#E6E3DD] dark:border-[#272E34] p-3 space-y-1.5">
        <div className="font-semibold text-[#202629] dark:text-[#F5F5F2]">{generated.title}</div>
        <p className="text-[#646D72] dark:text-[#D1D5DB]">{generated.caption}</p>
        <p className="font-medium text-[#FF6B00]">{generated.cta}</p>
        <p className="text-[11px] text-[#646D72]">{generated.hashtags}</p>
      </div>

      <button
        type="button"
        onClick={copyAll}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FF6B00] text-white font-medium"
      >
        <Copy className="w-3.5 h-3.5" />
        <span>Copy {mode === 'shorts' ? 'TLC Shorts' : 'TLC Flex'} Copy</span>
      </button>
    </section>
  );
};
