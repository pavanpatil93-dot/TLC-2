import React, { useMemo, useState } from 'react';
import { Bookmark, GitCompare, ListChecks, Search, Share2 } from 'lucide-react';
import { ArchiveStatus, AvailabilityStatus, PropertyItem, VerificationStatus } from '../types/tlc';
import { selectPublicShortlist, uniqueShortlistInventory } from '../utils/publicShortlist';
import { isPublicDiscoveryRow } from '../utils/publicPropertySearch';
import { COMPARISON_LIMIT } from '../utils/propertyComparison';
import { useTlcStore } from '../store/useTlcStore';
import { PropertyCard } from '../components/PropertyCard';

interface SavedScreenProps {
  onOpenProperty: (p: PropertyItem) => void;
  onShareProperties: (list: PropertyItem[]) => void;
}

export const SavedScreen: React.FC<SavedScreenProps> = ({
  onOpenProperty,
  onShareProperties,
}) => {
  const {
    properties,
    filter,
    compareIds,
    toggleCompare,
    shortlistIds,
    toggleShortlist,
    clearShortlist,
    toggleFavorite,
    canRevealPhones,
    setRoute,
    isStaffSession,
    portalView,
    inventoryLoadError,
    refreshLiveWorkspace,
    openPropertyPage,
  } = useTlcStore();

  const [view, setView] = useState<'saved' | 'shortlist'>('saved');
  const [query, setQuery] = useState('');
  const isStaff = isStaffSession && portalView === 'admin';
  const visibleInventory = useMemo(() => isStaff ? properties : uniqueShortlistInventory(properties).filter(isPublicDiscoveryRow), [properties, isStaff]);
  const saved = visibleInventory.filter(p => p.isFavorite);
  const shortlisted = useMemo(() => isStaff ? visibleInventory.filter(p => shortlistIds.includes(p.id))
    : selectPublicShortlist(properties,shortlistIds).items, [isStaff, visibleInventory, properties, shortlistIds]);
  const selected = view === 'saved' ? saved : shortlisted;
  const q = query.trim().toLowerCase();
  const matching = selected.filter(p => !q || [p.projectName, p.propertyCode, p.location, p.propertyType, p.furnishing].join(' ').toLowerCase().includes(q));

  return (
    <div className="space-y-3 sm:space-y-4">
      <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Saved properties &amp; shortlists</h2>
          <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
            Keep track of bookmarked listings and properties selected for sharing.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {compareIds.length > 0 && (
            <button
              type="button"
              onClick={() => setRoute('compare')}
              className="inline-flex min-h-11 items-center gap-1.5 px-3.5 rounded-lg border border-[#E96932] bg-[#FFF1EB] dark:bg-[#2B201B] text-[#B84514] dark:text-[#F48A5D] text-xs font-semibold"
            >
              <GitCompare className="w-3.5 h-3.5" />
              <span>Compare ({compareIds.length}/{COMPARISON_LIMIT})</span>
            </button>
          )}
          {view === 'shortlist' && shortlisted.length > 0 && (
            <button
              type="button"
              onClick={clearShortlist}
              className="inline-flex min-h-11 items-center px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-medium text-[#525A5F] dark:text-[#A5AEB4] hover:border-[#E96932]"
            >
              Clear Shortlist
            </button>
          )}
          {matching.length > 0 && (
            <button
              type="button"
              disabled={Boolean(inventoryLoadError)}
              onClick={() => { if (!inventoryLoadError) onShareProperties(matching); }}
              className="inline-flex min-h-11 items-center gap-1.5 px-3.5 rounded-lg bg-[#E96932] text-[#121619] text-xs font-semibold"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>Share {q ? 'matching' : view === 'saved' ? 'saved' : 'shortlist'} ({matching.length})</span>
            </button>
          )}
        </div>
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
              areaBasis={filter.areaBasis}
              isCompared={compareIds.includes(p.id)}
              isShortlisted={shortlistIds.includes(p.id)}
              revealPhones={isStaff && canRevealPhones}
              onOpenDetail={() => isStaff ? onOpenProperty(p) : openPropertyPage(p)}
              onToggleCompare={() => toggleCompare(p.id)}
              onToggleShortlist={() => toggleShortlist(p.id)}
              onToggleFavorite={() => toggleFavorite(p.id)}
              onShareWhatsApp={() => { if (!inventoryLoadError) onShareProperties([p]); }}
            />
          ))}
        </div>
      )}
    </div>
  );
};
