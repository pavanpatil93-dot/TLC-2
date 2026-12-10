import React, { useMemo, useState } from 'react';
import {
  Filter,
  LayoutGrid,
  List,
  RotateCcw,
  Search,
  Share2,
} from 'lucide-react';
import {
  ArchiveStatus,
  AreaRateBasis,
  AvailabilityStatus,
  FurnishingType,
  InventoryTab,
  PropertyItem,
  VerificationStatus,
} from '../types/tlc';
import {
  formatIndianCurrency,
  formatNumber,
  formatRateForBasis,
  isRentalTab,
  primaryAmountForProperty,
} from '../utils/calculations';
import {
  AREA_PRESETS,
  CANONICAL_PUNE_LOCATIONS,
  LEASE_BUDGET_PRESETS,
  SALE_BUDGET_PRESETS,
  classifyLocationMatch,
} from '../utils/matching';
import { useTlcStore } from '../store/useTlcStore';
import { PropertyCard } from '../components/PropertyCard';

interface ExploreScreenProps {
  onOpenProperty: (p: PropertyItem) => void;
  onShareProperties: (list: PropertyItem[]) => void;
}

export const ExploreScreen: React.FC<ExploreScreenProps> = ({
  onOpenProperty,
  onShareProperties,
}) => {
  const {
    properties,
    filter,
    setFilter,
    resetFilter,
    compareIds,
    toggleCompare,
    shortlistIds,
    toggleShortlist,
    clearShortlist,
    toggleFavorite,
    canRevealPhones,
    setRoute,
  } = useTlcStore();

  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');
  const [filtersExpanded, setFiltersExpanded] = useState(false);

  const filteredProperties = useMemo(() => {
    const q = filter.query.trim().toLowerCase();
    const toleranceFactor = 1 + filter.tolerancePercent / 100;

    const list = properties.filter((p) => {
      // Verification / Archive bucket
      if (filter.verificationFilter === 'Archive') {
        if (p.archiveStatus !== ArchiveStatus.ARCHIVED) return false;
      } else {
        if (p.archiveStatus === ArchiveStatus.ARCHIVED) return false;
        if (
          filter.verificationFilter === 'Verified' &&
          p.verificationStatus !== VerificationStatus.VERIFIED
        ) {
          return false;
        }
        if (
          filter.verificationFilter === 'Pending' &&
          p.verificationStatus !== VerificationStatus.PENDING
        ) {
          return false;
        }
      }

      if (filter.portfolio !== 'All' && p.portfolio !== filter.portfolio) return false;
      if (filter.tab !== 'All' && p.tab !== filter.tab) return false;
      if (filter.furnishing !== 'All' && p.furnishing !== filter.furnishing) return false;
      if (filter.availability !== 'All' && p.availabilityStatus !== filter.availability) return false;

      if (filter.locations.length > 0) {
        const locType = classifyLocationMatch(
          p.location,
          filter.locations,
          filter.includeNearby
        );
        if (locType === 'OTHER' || locType === 'MISSING') return false;
      }

      if (filter.minAreaSqFt != null && p.carpetAreaSqFt < filter.minAreaSqFt) return false;
      if (filter.maxAreaSqFt != null && p.carpetAreaSqFt > filter.maxAreaSqFt * toleranceFactor) {
        return false;
      }

      const amt = primaryAmountForProperty(p);
      if (filter.minBudget != null && amt > 0 && amt < filter.minBudget) return false;
      if (filter.maxBudget != null && amt > 0 && amt > filter.maxBudget * toleranceFactor) {
        return false;
      }

      if (q) {
        const haystack = [
          p.propertyCode,
          p.projectName,
          p.location,
          p.unitNumber,
          p.propertyType,
          p.ownerName,
          p.remarks,
          p.bhk || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      return true;
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      if (filter.sortBy === 'PriceLowHigh') {
        return primaryAmountForProperty(a) - primaryAmountForProperty(b);
      }
      if (filter.sortBy === 'PriceHighLow') {
        return primaryAmountForProperty(b) - primaryAmountForProperty(a);
      }
      if (filter.sortBy === 'AreaHighLow') {
        return b.carpetAreaSqFt - a.carpetAreaSqFt;
      }
      return b.lastUpdated.localeCompare(a.lastUpdated);
    });

    return sorted;
  }, [properties, filter]);

  const shortlistedItems = useMemo(
    () => properties.filter((p) => shortlistIds.includes(p.id)),
    [properties, shortlistIds]
  );

  const toggleLocation = (loc: string) => {
    setFilter((f) => ({
      ...f,
      locations: f.locations.includes(loc)
        ? f.locations.filter((x) => x !== loc)
        : [...f.locations, loc],
    }));
  };

  const budgetPresets =
    filter.tab === InventoryTab.OFFICE_OUTRIGHT ||
    filter.tab === InventoryTab.SHOP_OUTRIGHT ||
    filter.tab === InventoryTab.PRE_LEASED ||
    filter.tab === InventoryTab.RESIDENTIAL_RESALE ||
    filter.tab === InventoryTab.UNDER_CONSTRUCTION
      ? SALE_BUDGET_PRESETS
      : LEASE_BUDGET_PRESETS;

  return (
    <div className="space-y-4">
      {/* Top Controls Bar */}
      <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          {/* Search */}
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-[#737C82] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              placeholder="Search code (LO-028), project (WTC), location..."
              value={filter.query}
              onChange={(e) => setFilter((f) => ({ ...f, query: e.target.value }))}
              className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] pl-9 pr-3 py-2 text-xs focus:outline-2 focus:outline-[#E96932]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Portfolio Segmented Control */}
            <div className="flex items-center p-1 rounded-lg bg-[#F4F2EE] dark:bg-[#121619]">
              {(['All', 'Commercial', 'Residential'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setFilter((f) => ({ ...f, portfolio: p, tab: 'All' }))}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap ${
                    filter.portfolio === p
                      ? 'bg-white dark:bg-[#20272C] text-[#202629] dark:text-[#F5F5F2] shadow-xs'
                      : 'text-[#646D72] dark:text-[#9AA3A8]'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>

            {/* Carpet / Built-up Rate Basis Toggle */}
            <div className="flex items-center p-1 rounded-lg bg-[#F4F2EE] dark:bg-[#121619]">
              {[AreaRateBasis.CARPET, AreaRateBasis.BUILT_UP].map((basis) => (
                <button
                  key={basis}
                  type="button"
                  onClick={() => setFilter((f) => ({ ...f, areaBasis: basis }))}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap ${
                    filter.areaBasis === basis
                      ? 'bg-white dark:bg-[#20272C] text-[#202629] dark:text-[#F5F5F2] shadow-xs'
                      : 'text-[#646D72] dark:text-[#9AA3A8]'
                  }`}
                >
                  {basis} Rate
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setFiltersExpanded((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium whitespace-nowrap ${
                filtersExpanded
                  ? 'border-[#E96932] bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]'
                  : 'border-[#DCD8D0] dark:border-[#2F373D] text-[#3A4247] dark:text-[#C5CDD2]'
              }`}
            >
              <Filter className="w-3.5 h-3.5" />
              <span>Smart Filters</span>
            </button>

            <div className="flex items-center border border-[#DCD8D0] dark:border-[#2F373D] rounded-lg overflow-hidden">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                aria-label="Grid view"
                className={`p-1.5 ${
                  viewMode === 'grid'
                    ? 'bg-[#F4F2EE] dark:bg-[#20272C] text-[#202629] dark:text-[#F5F5F2]'
                    : 'text-[#646D72]'
                }`}
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                aria-label="Table view"
                className={`p-1.5 ${
                  viewMode === 'table'
                    ? 'bg-[#F4F2EE] dark:bg-[#20272C] text-[#202629] dark:text-[#F5F5F2]'
                    : 'text-[#646D72]'
                }`}
              >
                <List className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Category + Verification Filter Row */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#F0EDE7] dark:border-[#232A30]">
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => setFilter((f) => ({ ...f, tab: 'All' }))}
              className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap ${
                filter.tab === 'All'
                  ? 'bg-[#202629] text-white dark:bg-[#F5F5F2] dark:text-[#121619]'
                  : 'text-[#525A5F] dark:text-[#A5AEB4] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]'
              }`}
            >
              All Types
            </button>
            {Object.values(InventoryTab).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter((f) => ({ ...f, tab }))}
                className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap ${
                  filter.tab === tab
                    ? 'bg-[#202629] text-white dark:bg-[#F5F5F2] dark:text-[#121619]'
                    : 'text-[#525A5F] dark:text-[#A5AEB4] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#F4F2EE] dark:bg-[#121619]">
            {(['All Active', 'Verified', 'Pending', 'Archive'] as const).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setFilter((f) => ({ ...f, verificationFilter: v }))}
                className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap ${
                  filter.verificationFilter === v
                    ? 'bg-white dark:bg-[#20272C] text-[#202629] dark:text-[#F5F5F2] shadow-xs'
                    : 'text-[#646D72] dark:text-[#9AA3A8]'
                }`}
              >
                {v}
              </button>
            ))}
          </div>
        </div>

        {/* Expandable Smart Filter Panel */}
        {filtersExpanded && (
          <div className="pt-3 border-t border-[#F0EDE7] dark:border-[#232A30] space-y-4 text-xs">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="font-semibold text-[#525A5F] dark:text-[#A5AEB4]">
                  Micro-Markets ({filter.locations.length || 'All'})
                </span>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={filter.includeNearby}
                    onChange={(e) =>
                      setFilter((f) => ({ ...f, includeNearby: e.target.checked }))
                    }
                    className="accent-[#E96932]"
                  />
                  <span>Include Nearby Adjacency Belts</span>
                </label>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {CANONICAL_PUNE_LOCATIONS.slice(0, 16).map((loc) => {
                  const selected = filter.locations.includes(loc);
                  return (
                    <button
                      key={loc}
                      type="button"
                      onClick={() => toggleLocation(loc)}
                      className={`px-2.5 py-1 rounded-md border text-xs ${
                        selected
                          ? 'border-[#E96932] bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]'
                          : 'border-[#E2DFD8] dark:border-[#2C343A] text-[#525A5F] dark:text-[#A5AEB4]'
                      }`}
                    >
                      {loc}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block font-semibold text-[#525A5F] dark:text-[#A5AEB4] mb-1">
                  Max Budget ({filter.tolerancePercent}% flex)
                </label>
                <select
                  value={filter.maxBudget ?? ''}
                  onChange={(e) =>
                    setFilter((f) => ({
                      ...f,
                      maxBudget: e.target.value ? Number(e.target.value) : null,
                    }))
                  }
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 py-1.5"
                >
                  {budgetPresets.map((bp) => (
                    <option key={bp.label} value={bp.value ?? ''}>
                      {bp.value ? `Up to ${bp.label}` : 'Any Budget'}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-[#525A5F] dark:text-[#A5AEB4] mb-1">
                  Area Range (Carpet Sq.Ft)
                </label>
                <select
                  value={`${filter.minAreaSqFt ?? ''}-${filter.maxAreaSqFt ?? ''}`}
                  onChange={(e) => {
                    const [minS, maxS] = e.target.value.split('-');
                    setFilter((f) => ({
                      ...f,
                      minAreaSqFt: minS ? Number(minS) : null,
                      maxAreaSqFt: maxS ? Number(maxS) : null,
                    }));
                  }}
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 py-1.5"
                >
                  {AREA_PRESETS.map((ap) => (
                    <option
                      key={ap.label}
                      value={`${ap.min ?? ''}-${ap.max ?? ''}`}
                    >
                      {ap.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-[#525A5F] dark:text-[#A5AEB4] mb-1">
                  Furnishing
                </label>
                <select
                  value={filter.furnishing}
                  onChange={(e) =>
                    setFilter((f) => ({
                      ...f,
                      furnishing: e.target.value as FurnishingType | 'All',
                    }))
                  }
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 py-1.5"
                >
                  <option value="All">All Conditions</option>
                  {Object.values(FurnishingType).map((ft) => (
                    <option key={ft} value={ft}>
                      {ft}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-[#525A5F] dark:text-[#A5AEB4] mb-1">
                  Availability &amp; Sort
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <select
                    value={filter.availability}
                    onChange={(e) =>
                      setFilter((f) => ({
                        ...f,
                        availability: e.target.value as AvailabilityStatus | 'All',
                      }))
                    }
                    className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2 py-1.5"
                  >
                    <option value="All">Any Status</option>
                    <option value={AvailabilityStatus.AVAILABLE}>Available</option>
                    <option value={AvailabilityStatus.NOT_CONFIRMED}>Not Confirmed</option>
                    <option value={AvailabilityStatus.UNDER_NEGOTIATION}>Negotiation</option>
                  </select>
                  <select
                    value={filter.sortBy}
                    onChange={(e) =>
                      setFilter((f) => ({
                        ...f,
                        sortBy: e.target.value as typeof f.sortBy,
                      }))
                    }
                    className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2 py-1.5"
                  >
                    <option value="Newest">Newest</option>
                    <option value="PriceLowHigh">Price: Low–High</option>
                    <option value="PriceHighLow">Price: High–Low</option>
                    <option value="AreaHighLow">Area: High–Low</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between pt-2">
              <div className="flex items-center gap-2">
                <span className="text-[#646D72] dark:text-[#9AA3A8]">Budget/Area Tolerance:</span>
                {[0, 10, 15, 25, 50].map((tol) => (
                  <button
                    key={tol}
                    type="button"
                    onClick={() => setFilter((f) => ({ ...f, tolerancePercent: tol }))}
                    className={`px-2 py-0.5 rounded font-mono-num ${
                      filter.tolerancePercent === tol
                        ? 'bg-[#202629] text-white dark:bg-[#F5F5F2] dark:text-[#121619]'
                        : 'bg-[#F4F2EE] dark:bg-[#20272C]'
                    }`}
                  >
                    +{tol}%
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={resetFilter}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#646D72] hover:text-[#202629] dark:hover:text-[#F5F5F2]"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Filters</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Results Header & Batch Shortlist Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="text-[#646D72] dark:text-[#9AA3A8]">
          Showing <span className="font-mono-num font-semibold text-[#202629] dark:text-[#F5F5F2]">{filteredProperties.length}</span> properties
          {compareIds.length > 0 && (
            <>
              {' · '}
              <button
                type="button"
                onClick={() => setRoute('compare')}
                className="font-semibold text-[#B84514] dark:text-[#F48A5D] hover:underline"
              >
                Compare ({compareIds.length}/4)
              </button>
            </>
          )}
        </div>

        {shortlistedItems.length > 0 && (
          <div className="flex items-center gap-2">
            <span className="font-mono-num font-medium">
              {shortlistedItems.length} in Shortlist
            </span>
            <button
              type="button"
              onClick={() => onShareProperties(shortlistedItems)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] font-semibold"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>Share Shortlist</span>
            </button>
            <button
              type="button"
              onClick={clearShortlist}
              className="px-2 py-1.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-[#646D72]"
            >
              Clear
            </button>
          </div>
        )}
      </div>

      {/* Empty State */}
      {filteredProperties.length === 0 ? (
        <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-12 text-center space-y-3">
          <div className="text-base font-semibold">No matching inventory found</div>
          <p className="text-xs text-[#646D72] dark:text-[#9AA3A8] max-w-md mx-auto">
            Try increasing tolerance flexibility, enabling nearby location belts, or clearing active filters.
          </p>
          <button
            type="button"
            onClick={resetFilter}
            className="px-4 py-2 rounded-lg bg-[#E96932] text-[#121619] text-xs font-semibold"
          >
            Reset All Filters
          </button>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredProperties.map((p) => (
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
      ) : (
        <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#ECE9E3] dark:border-[#252C32] text-[#646D72] dark:text-[#9AA3A8]">
                <th className="py-3 px-4 font-medium">Code</th>
                <th className="py-3 px-3 font-medium">Project</th>
                <th className="py-3 px-3 font-medium">Location</th>
                <th className="py-3 px-3 font-medium">Type</th>
                <th className="py-3 px-3 font-medium text-right">Carpet</th>
                <th className="py-3 px-3 font-medium text-right">Rent / Price</th>
                <th className="py-3 px-3 font-medium text-right">Rate ({filter.areaBasis})</th>
                <th className="py-3 px-3 font-medium">Status</th>
                <th className="py-3 px-4 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0EDE7] dark:divide-[#232A30]">
              {filteredProperties.map((p) => {
                const isRental = isRentalTab(p.tab);
                const amount = primaryAmountForProperty(p);
                return (
                  <tr
                    key={p.id}
                    className="hover:bg-[#F8F7F4] dark:hover:bg-[#1D2429] transition-colors"
                  >
                    <td className="py-2.5 px-4 font-mono-num font-semibold whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onOpenProperty(p)}
                        className="hover:text-[#E96932]"
                      >
                        {p.propertyCode}
                      </button>
                    </td>
                    <td className="py-2.5 px-3 font-medium">
                      <button
                        type="button"
                        onClick={() => onOpenProperty(p)}
                        className="text-left hover:underline"
                      >
                        {p.projectName} {p.unitNumber ? `(${p.unitNumber})` : ''}
                      </button>
                    </td>
                    <td className="py-2.5 px-3 text-[#525A5F] dark:text-[#A5AEB4]">{p.location}</td>
                    <td className="py-2.5 px-3 whitespace-nowrap">{p.tab}</td>
                    <td className="py-2.5 px-3 text-right font-mono-num whitespace-nowrap">
                      {formatNumber(p.carpetAreaSqFt)} sq.ft
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num font-semibold whitespace-nowrap">
                      {amount > 0 ? formatIndianCurrency(amount, isRental) : 'On Request'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num whitespace-nowrap">
                      {formatRateForBasis(p, filter.areaBasis, false)}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      {p.availabilityStatus} · {p.verificationStatus}
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap space-x-2">
                      <button
                        type="button"
                        onClick={() => toggleShortlist(p.id)}
                        className="text-[#B84514] dark:text-[#F48A5D] font-medium hover:underline"
                      >
                        {shortlistIds.includes(p.id) ? 'Shortlisted' : 'Shortlist'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onShareProperties([p])}
                        className="text-[#525A5F] dark:text-[#A5AEB4] hover:underline"
                      >
                        Share
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
