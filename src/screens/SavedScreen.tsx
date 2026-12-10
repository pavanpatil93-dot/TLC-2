import React from 'react';
import { Share2 } from 'lucide-react';
import { PropertyItem } from '../types/tlc';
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
    toggleFavorite,
    canRevealPhones,
    setRoute,
  } = useTlcStore();

  const saved = properties.filter((p) => p.isFavorite);

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">Saved Properties ({saved.length})</h2>
          <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
            Bookmarked units for quick client callbacks and shortlisting
          </p>
        </div>
        {saved.length > 0 && (
          <button
            type="button"
            onClick={() => onShareProperties(saved)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#E96932] text-[#121619] text-xs font-semibold"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>Share All Saved</span>
          </button>
        )}
      </div>

      {saved.length === 0 ? (
        <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-12 text-center space-y-3">
          <div className="text-base font-semibold">No saved properties yet</div>
          <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
            Bookmark any property in Inventory to pin it here.
          </p>
          <button
            type="button"
            onClick={() => setRoute('explore')}
            className="px-4 py-2 rounded-lg bg-[#E96932] text-[#121619] text-xs font-semibold"
          >
            Explore Inventory
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {saved.map((p) => (
            <PropertyCard
              key={p.id}
              property={p}
              areaBasis={filter.areaBasis}
              isCompared={compareIds.includes(p.id)}
              isShortlisted={shortlistIds.includes(p.id)}
              revealPhones={canRevealPhones}
              onOpenDetail={() => onOpenProperty(p)}
              onToggleCompare={() => toggleCompare(p.id)}
              onToggleShortlist={() => toggleShortlist(p.id)}
              onToggleFavorite={() => toggleFavorite(p.id)}
              onShareWhatsApp={() => onShareProperties([p])}
            />
          ))}
        </div>
      )}
    </div>
  );
};
