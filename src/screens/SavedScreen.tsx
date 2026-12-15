import React, { useEffect, useMemo, useState } from 'react';
import { Bookmark, ListChecks, Search, Share2 } from 'lucide-react';
import { AreaRateBasis, UserRole, type PropertyItem } from '../types/tlc';
import { selectPublicShortlist, shortlistShareMessage, shortlistVisitPreview, isVisitCandidate } from '../utils/publicShortlist';
import { tlcApi } from '../lib/apiClient';
import { useTlcStore } from '../store/useTlcStore';
import { PropertyCard } from '../components/PropertyCard';

interface SavedScreenProps {
  onOpenProperty: (p: PropertyItem) => void;
  onShareProperties: (list: PropertyItem[]) => void;
}

export const SavedScreen: React.FC<SavedScreenProps> = ({
  onOpenProperty,
  // Existing prop retained for App compatibility; safe sharing is local.
}) => {
  const {
    properties,
    compareIds,
    toggleCompare,
    shortlistIds,
    toggleShortlist,
    toggleFavorite,
    openPropertyPage,
    activeAccount,
    isAuthenticated,
    activeReferral,
    setRoute,
    isStaffSession,
    portalView,
    inventoryLoadError,
    refreshLiveWorkspace,
  } = useTlcStore();

  const [view, setView] = useState<'saved' | 'shortlist'>(()=>shortlistIds.length?'shortlist':'saved');
  const [query, setQuery] = useState('');
  const isStaff = isStaffSession && portalView === 'admin';
  const saved = useMemo(()=>selectPublicShortlist(properties,properties.filter(p=>p.isFavorite).map(p=>p.id)).items,[properties]);
  const shortlist = useMemo(()=>selectPublicShortlist(properties,shortlistIds),[properties,shortlistIds]);
  const shortlisted=shortlist.items;
  const selected = view === 'saved' ? saved : shortlisted;
  const q = query.trim().toLowerCase();
  const matching = selected.filter(p => !q || [p.projectName, p.propertyCode, p.location, p.propertyType, p.furnishing].join(' ').toLowerCase().includes(q));
  const personalized=import.meta.env.VITE_TLC_ENABLE_PERSONALIZED_REFERRALS==='true';
  const brokerShare=personalized&&isAuthenticated&&activeAccount.role===UserRole.BROKER;
  const ownReferralRequested=personalized&&isAuthenticated&&(brokerShare||isStaffSession);
  const [freshReferral,setFreshReferral]=useState<{accountId:string;token:string}|null>(null);
  const [shareStatus,setShareStatus]=useState('');
  useEffect(()=>{
    setFreshReferral(null);setShareStatus('');
    if(!ownReferralRequested)return;
    let cancelled=false;
    void tlcApi.getMyReferralToken().then(r=>{
      if(!cancelled&&r.ok&&r.data?.refToken)setFreshReferral({accountId:activeAccount.id,token:r.data.refToken});
    }).catch(()=>{});
    return ()=>{cancelled=true;};
  },[ownReferralRequested,activeAccount.id]);
  const token=personalized?(ownReferralRequested?(freshReferral?.accountId===activeAccount.id?freshReferral.token:undefined):activeReferral?.refToken||undefined):undefined;
  const shareBlocked=Boolean(inventoryLoadError||(brokerShare&&!token));
  const message=shareBlocked?null:shortlistShareMessage(matching,token);
  const visit=shortlistVisitPreview(shortlisted,inventoryLoadError||shortlist.unavailableIds.length>0);
  const copy=async()=>{
    if(!message)return;
    try{await navigator.clipboard.writeText(message);setShareStatus('Shortlist copied.');}
    catch{setShareStatus('Select and copy the shortlist text below.');}
  };
  const shareSingle=(p:PropertyItem)=>{
    const text=shareBlocked?null:shortlistShareMessage([p],token);
    if(text)window.open('https://wa.me/?text='+encodeURIComponent(text),'_blank','noopener,noreferrer');
  };
  return (
    <div className="space-y-3 sm:space-y-4">
      <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Saved properties &amp; shortlists</h2>
          <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
            Keep track of bookmarked listings and properties selected for sharing.
          </p>
        </div>
        {message && (
          <div className="flex flex-wrap gap-2"><button
            type="button"
            onClick={() => void copy()}
            className="inline-flex min-h-11 items-center gap-1.5 px-3.5 rounded-lg bg-[#E96932] text-[#121619] text-xs font-semibold"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>Copy shortlist ({matching.length})</span>
          </button><a href={'https://wa.me/?text='+encodeURIComponent(message)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center rounded-lg border px-3 text-xs font-semibold">WhatsApp shortlist</a></div>
        )}
      </div>

      <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3 space-y-3">
        <div className="grid grid-cols-2 gap-2">
          {([{ id: 'saved', label: 'Saved', count: saved.length, Icon: Bookmark }, { id: 'shortlist', label: 'Shortlist', count: shortlisted.length, Icon: ListChecks }] as const).map(({ id, label, count, Icon }) => (
            <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)} className={`flex min-h-11 items-center justify-center gap-2 rounded-lg border px-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-[#E96932] ${view === id ? 'border-[#E96932] bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]' : 'border-[#DCD8D0] dark:border-[#2F373D]'}`}>
              <Icon className="w-4 h-4 shrink-0" aria-hidden="true" /> {label} ({count})
            </button>
          ))}
        </div>
        <div className="relative">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#737C82]" aria-hidden="true" />
          <input type="search" aria-label="Search saved properties and shortlist" placeholder="Project, code, location or fit-out" value={query} onChange={e => setQuery(e.target.value)} className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] pl-9 pr-3 text-base sm:text-sm focus-visible:outline-2 focus-visible:outline-[#E96932]" />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span role="status" aria-live="polite">{matching.length} of {selected.length} {view === 'saved' ? 'saved properties' : 'shortlisted properties'}</span>
          {query && <button type="button" onClick={() => setQuery('')} className="min-h-11 px-3 font-semibold text-[#B84514] dark:text-[#F48A5D]">Clear search</button>}
        </div>
      </div>
      {shareStatus&&message&&<div className="space-y-1"><p role="status" className="text-xs">{shareStatus}</p><textarea readOnly rows={4} value={message} onFocus={e=>e.currentTarget.select()} aria-label="Public shortlist text" className="w-full rounded-lg border bg-transparent p-2 text-xs"/></div>}
      {matching.length>0&&!message&&<p role="status" className="text-xs">Sharing requires a current public inventory selection of up to 20 properties and any required signed referral.</p>}
      {view==='shortlist'&&shortlist.unavailableIds.length>0&&<div role="status" className="rounded-lg border border-amber-300 p-3 text-xs space-y-2"><p>{shortlist.unavailableIds.length} selected listing(s) cannot currently be confirmed for public viewing.</p>{!inventoryLoadError&&<button type="button" className="min-h-11 rounded border px-3 font-semibold" onClick={()=>shortlist.unavailableIds.forEach(id=>toggleShortlist(id))}>Remove unavailable selections</button>}</div>}
      {view==='shortlist'&&shortlisted.length>0&&<section aria-label="Combined visit readiness" className="rounded-lg border p-3 text-xs space-y-1"><h3 className="font-semibold">Combined visit readiness</h3><p>{visit.reason}</p><p>{shortlisted.filter(isVisitCandidate).length} of {shortlisted.length} listings currently meet the selection criteria.</p><p>Combined submission is not yet enabled. No visit has been requested or booked.</p></section>}
      {inventoryLoadError && <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 dark:bg-[#2D2412] px-3 py-2 text-xs text-[#92400E] dark:text-[#FCD34D]"><span>Inventory refresh failed. Displayed listings may be out of date.</span><button type="button" onClick={() => void refreshLiveWorkspace()} className="min-h-11 rounded-lg border border-current px-3 font-semibold">Retry refresh</button></div>}
      {matching.length === 0 ? (
        <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-6 sm:p-10 text-center space-y-3">
          <div className="text-base font-semibold">{selected.length > 0 ? 'No matching properties' : inventoryLoadError ? 'Listings temporarily unavailable' : view === 'saved' ? 'No saved properties available' : 'No shortlisted properties available'}</div>
          <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
            {selected.length > 0 ? 'Try another search.' : inventoryLoadError ? 'Retry the inventory refresh above.' : view === 'saved' ? 'Bookmark a property in Inventory to see it here.' : 'Select Shortlist on a property card to add it here.'}
          </p>
          {selected.length > 0 ? <button type="button" onClick={() => setQuery('')} className="min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] px-4 text-xs font-semibold">Clear search</button> : <button
            type="button"
            onClick={() => setRoute('explore')}
            className="min-h-11 px-4 rounded-lg bg-[#E96932] text-[#121619] text-xs font-semibold"
          >
            Explore Inventory
          </button>}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 sm:gap-4">
          {matching.map((p) => (
            <PropertyCard
              key={p.id}
              property={p}
              areaBasis={AreaRateBasis.BUILT_UP}
              isCompared={compareIds.includes(p.id)}
              isShortlisted={shortlistIds.includes(p.id)}
              revealPhones={false}
              onOpenDetail={() => isStaff ? onOpenProperty(p) : openPropertyPage(p)}
              onToggleCompare={() => toggleCompare(p.id)}
              onToggleShortlist={() => toggleShortlist(p.id)}
              onToggleFavorite={() => toggleFavorite(p.id)}
              onShareWhatsApp={() => shareSingle(p)}
            />
          ))}
        </div>
      )}
    </div>
  );
};
