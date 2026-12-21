import React, { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, Building2, CheckCircle2, Eye, ShieldAlert } from 'lucide-react';
import {
  AreaRateBasis,
  DirectoryProject,
  InventoryTab,
  PropertyItem,
  VerificationStatus,
} from '../types/tlc';
import {
  calculateRateForBasis,
  formatIndianCurrency,
  formatNumber,
  formatRateValue,
  isRentalTab,
  primaryAmountForProperty,
} from '../utils/calculations';
import { extractTowerFromUnitOrProperty } from '../utils/projectMedia';
import { WhatsAppIcon } from './WhatsAppIcon';

export type ProjectTransactionTab = 'All' | 'Lease' | 'Sale' | 'Pre-Leased';

interface ProjectUnitMatrixProps {
  project: DirectoryProject;
  units: PropertyItem[];
  isStaff: boolean;
  activeTransactionTab?: ProjectTransactionTab;
  onTransactionTabChange?: (tab: ProjectTransactionTab) => void;
  onQuickViewUnit?: (unit: PropertyItem) => void;
  onOpenUnitPage: (unit: PropertyItem) => void;
  onShareUnit?: (unit: PropertyItem) => void;
  onOpenInExplorer?: () => void;
}

type TypeFilter = 'All' | 'Office' | 'Shop' | 'Showroom' | 'Other commercial' | 'Residential';
type SortOrder = 'Default' | 'PriceLowHigh' | 'PriceHighLow' | 'CarpetHighLow';

function resolveDefaultTransactionTab(units: readonly PropertyItem[]): ProjectTransactionTab {
  const leaseCount = units.filter((u) => isRentalTab(u.tab)).length;
  const preLeasedCount = units.filter((u) => u.tab === InventoryTab.PRE_LEASED).length;
  const saleCount = units.length - leaseCount - preLeasedCount;
  if (leaseCount > 0) return 'Lease';
  if (saleCount > 0) return 'Sale';
  if (preLeasedCount > 0) return 'Pre-Leased';
  return 'All';
}

export const ProjectUnitMatrix: React.FC<ProjectUnitMatrixProps> = ({
  project,
  units,
  isStaff,
  activeTransactionTab,
  onTransactionTabChange,
  onQuickViewUnit,
  onOpenUnitPage,
  onShareUnit,
  onOpenInExplorer,
}) => {
  const [internalTxFilter, setInternalTxFilter] = useState<ProjectTransactionTab>(() =>
    resolveDefaultTransactionTab(units)
  );
  const txFilter = activeTransactionTab ?? internalTxFilter;

  const setTxFilter = (next: ProjectTransactionTab) => {
    setInternalTxFilter(next);
    onTransactionTabChange?.(next);
  };

  useEffect(() => {
    if (!activeTransactionTab) {
      setInternalTxFilter(resolveDefaultTransactionTab(units));
    }
  }, [project.id, units.length, activeTransactionTab]);

  const [typeFilter, setTypeFilter] = useState<TypeFilter>('All');
  const [sortBy, setSortBy] = useState<SortOrder>('Default');
  const [query, setQuery] = useState('');
  const [minAmount, setMinAmount] = useState('');
  const [maxAmount, setMaxAmount] = useState('');

  const txCounts = useMemo(() => {
    const lease = units.filter((u) => isRentalTab(u.tab)).length;
    const preLeased = units.filter((u) => u.tab === InventoryTab.PRE_LEASED).length;
    const sale = units.length - lease - preLeased;
    return {
      All: units.length,
      Lease: lease,
      Sale: sale,
      'Pre-Leased': preLeased,
    };
  }, [units]);

  const classifyType = (u: PropertyItem): TypeFilter => {
    if (u.portfolio === 'Residential') return 'Residential';
    const pt = (u.propertyType || '').toLowerCase();
    if (pt.includes('showroom')) return 'Showroom';
    if (pt.includes('shop') || pt.includes('retail')) return 'Shop';
    if (pt.includes('office')) return 'Office';
    if (!pt) {
      if (u.tab === InventoryTab.OFFICE_LEASE || u.tab === InventoryTab.OFFICE_OUTRIGHT) return 'Office';
      if (u.tab === InventoryTab.SHOP_LEASE || u.tab === InventoryTab.SHOP_OUTRIGHT) return 'Shop';
    }
    return 'Other commercial';
  };

  const typeOptions: TypeFilter[] = [
    'All',
    ...(['Office', 'Shop', 'Showroom', 'Other commercial', 'Residential'] as const).filter((type) =>
      units.some((u) => classifyType(u) === type)
    ),
  ];

  const clearFilters = () => {
    setTxFilter(resolveDefaultTransactionTab(units));
    setTypeFilter('All');
    setSortBy('Default');
    setQuery('');
    setMinAmount('');
    setMaxAmount('');
  };

  const invalidRange = minAmount !== '' && maxAmount !== '' && Number(minAmount) > Number(maxAmount);

  const filteredAndSortedUnits = useMemo(() => {
    const filtered = units.filter((u) => {
      if (txFilter === 'Lease' && !isRentalTab(u.tab)) return false;
      if (
        txFilter === 'Sale' &&
        (isRentalTab(u.tab) || u.tab === InventoryTab.PRE_LEASED)
      ) {
        return false;
      }
      if (txFilter === 'Pre-Leased' && u.tab !== InventoryTab.PRE_LEASED) return false;

      if (typeFilter !== 'All' && classifyType(u) !== typeFilter) return false;
      const q = query.trim().toLowerCase();
      const searchText = [
        u.propertyCode,
        u.propertyType,
        u.furnishing,
        extractTowerFromUnitOrProperty(u),
        ...(isStaff ? [u.unitNumber] : []),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (q && !searchText.includes(q)) return false;
      if (txFilter !== 'All' && (minAmount !== '' || maxAmount !== '')) {
        const amount = primaryAmountForProperty(u);
        if (invalidRange || !Number.isFinite(amount) || amount <= 0) return false;
        if (minAmount !== '' && amount < Number(minAmount)) return false;
        if (maxAmount !== '' && amount > Number(maxAmount)) return false;
      }
      return true;
    });

    if (
      sortBy === 'Default' ||
      (txFilter === 'All' && (sortBy === 'PriceLowHigh' || sortBy === 'PriceHighLow'))
    ) {
      return filtered;
    }
    const copy = [...filtered];
    copy.sort((a, b) => {
      if (sortBy === 'PriceLowHigh' || sortBy === 'PriceHighLow') {
        const aPrice = primaryAmountForProperty(a);
        const bPrice = primaryAmountForProperty(b);
        if (!Number.isFinite(aPrice) || aPrice <= 0) {
          return !Number.isFinite(bPrice) || bPrice <= 0 ? 0 : 1;
        }
        if (!Number.isFinite(bPrice) || bPrice <= 0) return -1;
        return sortBy === 'PriceLowHigh' ? aPrice - bPrice : bPrice - aPrice;
      }
      if (sortBy === 'CarpetHighLow') {
        return (b.carpetAreaSqFt || 0) - (a.carpetAreaSqFt || 0);
      }
      return 0;
    });
    return copy;
  }, [units, txFilter, typeFilter, sortBy, query, minAmount, maxAmount, invalidRange, isStaff]);

  const txTabs: Array<{ id: ProjectTransactionTab; label: string; count: number }> = [
    { id: 'Lease', label: 'Lease', count: txCounts.Lease },
    { id: 'Sale', label: 'Sale', count: txCounts.Sale },
    { id: 'Pre-Leased', label: 'Pre-Leased', count: txCounts['Pre-Leased'] },
    ...(units.length > 0 ? [{ id: 'All' as const, label: 'All Verified', count: txCounts.All }] : []),
  ];

  return (
    <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] overflow-hidden">
      {/* Header + Dedicated Transaction Tabs */}
      <div className="px-3 sm:px-5 py-3.5 border-b border-[#ECE9E3] dark:border-[#252C32] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold flex items-center gap-1.5 text-[#202629] dark:text-[#F5F5F2]">
            <Building2 className="w-4 h-4 text-[#E96932]" aria-hidden="true" />
            <span>
              Live Inventory in {project.officialName} ({filteredAndSortedUnits.length} of {units.length})
            </span>
          </h2>

          {onOpenInExplorer && units.length > 0 && (
            <button
              type="button"
              onClick={onOpenInExplorer}
              className="min-h-11 px-2 text-xs font-semibold text-[#B84514] dark:text-[#F48A5D] hover:underline whitespace-nowrap"
            >
              Open all in Explorer →
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="tablist"
              aria-label="Project live inventory transaction categories"
              className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#F4F2EE] dark:bg-[#121619] border border-[#E6E3DD] dark:border-[#272E34]"
            >
              {txTabs.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={txFilter === item.id}
                  onClick={() => {
                    setTxFilter(item.id);
                    setMinAmount('');
                    setMaxAmount('');
                    setSortBy('Default');
                  }}
                  className={`min-h-11 px-3 rounded-md font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    txFilter === item.id
                      ? 'bg-white dark:bg-[#20272C] text-[#202629] dark:text-[#F5F5F2] shadow-xs'
                      : 'text-[#646D72] dark:text-[#9AA3A8] hover:text-[#202629] dark:hover:text-[#F5F5F2]'
                  }`}
                >
                  {item.label} <span className="font-mono-num opacity-80">({item.count})</span>
                </button>
              ))}
            </div>

            {typeOptions.length > 2 && (
              <div className="inline-flex flex-wrap items-center p-1 rounded-lg bg-[#F4F2EE] dark:bg-[#121619] border border-[#E6E3DD] dark:border-[#272E34]">
                {typeOptions.map((ut) => (
                  <button
                    key={ut}
                    type="button"
                    onClick={() => setTypeFilter(ut)}
                    aria-pressed={typeFilter === ut}
                    className={`min-h-11 px-2.5 rounded-md font-medium transition-colors whitespace-nowrap shrink-0 ${
                      typeFilter === ut
                        ? 'bg-white dark:bg-[#20272C] text-[#202629] dark:text-[#F5F5F2] shadow-xs font-semibold'
                        : 'text-[#646D72] dark:text-[#9AA3A8]'
                    }`}
                  >
                    {ut}
                  </button>
                ))}
              </div>
            )}
          </div>

          <select
            aria-label="Sort units"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortOrder)}
            className="min-h-11 max-w-full min-w-0 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 text-xs font-medium text-[#202629] dark:text-[#F5F5F2]"
          >
            <option value="Default">Sort: Default</option>
            <option value="PriceLowHigh" disabled={txFilter === 'All'}>
              Price / Rent: Low to High
            </option>
            <option value="PriceHighLow" disabled={txFilter === 'All'}>
              Price / Rent: High to Low
            </option>
            <option value="CarpetHighLow">Carpet Area: Largest First</option>
          </select>
        </div>
      </div>

      {units.length > 0 && (
        <div className="px-3 sm:px-5 py-3 border-b border-[#F0EDE7] dark:border-[#232A30] space-y-2 bg-[#FAF9F6] dark:bg-[#14191D]">
          <input
            type="search"
            aria-label="Search project listings"
            placeholder="Search reference code, tower, or fit-out"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-3 text-base sm:text-sm"
          />
          {txFilter !== 'All' ? (
            <div className="grid grid-cols-2 gap-2">
              <label className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                Min {txFilter === 'Lease' ? 'monthly rent' : 'asking price'} (₹)
                <input
                  type="number"
                  min="0"
                  value={minAmount}
                  onChange={(e) => setMinAmount(e.target.value)}
                  className="block w-full min-h-11 mt-1 px-2.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] text-base sm:text-sm text-[#202629] dark:text-[#F5F5F2]"
                />
              </label>
              <label className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                Max {txFilter === 'Lease' ? 'monthly rent' : 'asking price'} (₹)
                <input
                  type="number"
                  min="0"
                  value={maxAmount}
                  onChange={(e) => setMaxAmount(e.target.value)}
                  className="block w-full min-h-11 mt-1 px-2.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] text-base sm:text-sm text-[#202629] dark:text-[#F5F5F2]"
                />
              </label>
            </div>
          ) : (
            <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
              Select Lease, Sale, or Pre-Leased tabs to filter or sort by budget.
            </p>
          )}
          {invalidRange && (
            <p role="alert" className="text-xs text-red-600 dark:text-red-400">
              Minimum cannot exceed maximum.
            </p>
          )}
          <div className="flex items-center justify-between gap-2">
            <span role="status" className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
              {filteredAndSortedUnits.length} matching verified listing
              {filteredAndSortedUnits.length === 1 ? '' : 's'}
            </span>
            <button
              type="button"
              onClick={clearFilters}
              className="min-h-11 px-2 text-xs font-semibold text-[#B84514] dark:text-[#F48A5D] hover:underline"
            >
              Clear filters
            </button>
          </div>
        </div>
      )}

      {/* Matrix Content */}
      {filteredAndSortedUnits.length === 0 ? (
        <div className="p-8 text-center text-xs text-[#646D72] dark:text-[#9AA3A8]">
          {txFilter !== 'All' && units.length > 0
            ? `No live verified ${txFilter.toLowerCase()} listings currently in ${project.officialName}. Switch tabs or submit an enquiry for matched options.`
            : `No live verified units currently listed in ${project.officialName}. Submit an enquiry to request upcoming or off-market availability.`}
        </div>
      ) : (
        <>
          {/* Desktop Structured Matrix */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#ECE9E3] dark:border-[#252C32] bg-[#FAF9F6] dark:bg-[#121619] text-[#646D72] dark:text-[#9AA3A8]">
                  <th className="py-2.5 px-4 font-medium">Reference / Tower</th>
                  <th className="py-2.5 px-3 font-medium">Type &amp; Deal</th>
                  <th className="py-2.5 px-3 font-medium text-right">Carpet / BUA</th>
                  <th className="py-2.5 px-3 font-medium">Fit-out &amp; Floor</th>
                  <th className="py-2.5 px-3 font-medium text-right">Commercials</th>
                  <th className="py-2.5 px-4 font-medium text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0EDE7] dark:divide-[#232A30]">
                {filteredAndSortedUnits.map((u) => {
                  const isRental = isRentalTab(u.tab);
                  const isPreLeased = u.tab === InventoryTab.PRE_LEASED;
                  const amt = primaryAmountForProperty(u);
                  const rateBuiltUp = calculateRateForBasis(u, AreaRateBasis.BUILT_UP);
                  const tower = extractTowerFromUnitOrProperty(u);
                  const isVerified = u.verificationStatus === VerificationStatus.VERIFIED;
                  const hasValidYield =
                    isPreLeased &&
                    u.roiPercent != null &&
                    Number.isFinite(Number(u.roiPercent)) &&
                    Number(u.roiPercent) > 0 &&
                    Number(u.roiPercent) <= 35;

                  return (
                    <tr
                      key={u.id}
                      className="hover:bg-[#F8F7F4] dark:hover:bg-[#1D2429] transition-colors"
                    >
                      <td className="py-3 px-4 align-top">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onOpenUnitPage(u)}
                            className="font-mono-num font-bold text-[#202629] dark:text-[#F5F5F2] hover:text-[#E96932]"
                          >
                            {u.propertyCode}
                          </button>
                          {isVerified ? (
                            <CheckCircle2
                              className="w-3.5 h-3.5 text-[#15803D] dark:text-[#4ADE80] shrink-0"
                              aria-label="TLC Verified"
                            />
                          ) : (
                            <ShieldAlert
                              className="w-3.5 h-3.5 text-[#B45309] dark:text-[#FBBF24] shrink-0"
                              aria-label="Reverification Required"
                            />
                          )}
                        </div>
                        <div className="mt-0.5 text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                          {[tower, isStaff && u.unitNumber && u.unitNumber !== '-' ? `Unit ${u.unitNumber}` : '']
                            .filter(Boolean)
                            .join(' · ') || project.officialName}
                        </div>
                      </td>

                      <td className="py-3 px-3 align-top">
                        <div className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                          {u.propertyType || u.tab}
                        </div>
                        <div className="mt-0.5 text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                          {isPreLeased
                            ? 'Pre-Leased Investment'
                            : isRental
                              ? 'For Lease'
                              : 'For Sale'}
                        </div>
                      </td>

                      <td className="py-3 px-3 align-top text-right font-mono-num">
                        <div className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                          {u.carpetAreaSqFt > 0 ? `${formatNumber(u.carpetAreaSqFt)} sq.ft.` : '—'}
                        </div>
                        {u.builtUpAreaSqFt != null && u.builtUpAreaSqFt > 0 && (
                          <div className="mt-0.5 text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                            BUA {formatNumber(u.builtUpAreaSqFt)} sq.ft.
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-3 align-top">
                        <div className="font-medium text-[#202629] dark:text-[#F5F5F2]">
                          {u.bhk ? `${u.bhk} · ${u.furnishing || '—'}` : u.furnishing || '—'}
                        </div>
                        <div className="mt-0.5 text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                          {u.floor && u.floor !== '-' ? `${u.floor} · ` : ''}
                          {u.availabilityStatus}
                        </div>
                      </td>

                      <td className="py-3 px-3 align-top text-right font-mono-num">
                        <div className="font-bold text-[#202629] dark:text-[#F5F5F2]">
                          {amt > 0 ? formatIndianCurrency(amt, isRental) : 'Price via TLC Desk'}
                        </div>
                        {rateBuiltUp != null && Number.isFinite(rateBuiltUp) && (
                          <div className="mt-0.5 text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                            {formatRateValue(rateBuiltUp)}/sq.ft{isRental ? '/mo' : ''} (Built-up)
                          </div>
                        )}
                        {hasValidYield && (
                          <div className="mt-0.5 text-[11px] font-semibold text-[#15803D] dark:text-[#4ADE80]">
                            Yield {Number(Number(u.roiPercent).toFixed(2))}% p.a.
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-4 align-top text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {onQuickViewUnit && (
                            <button
                              type="button"
                              onClick={() => onQuickViewUnit(u)}
                              className="inline-flex items-center gap-1 min-h-11 px-2.5 rounded-md border border-[#DCD8D0] dark:border-[#2F373D] text-[11px] font-medium text-[#202629] dark:text-[#F5F5F2] hover:bg-white dark:hover:bg-[#20272C]"
                            >
                              <Eye className="w-3 h-3" aria-hidden="true" />
                              <span>Quick View</span>
                            </button>
                          )}
                          {onShareUnit && (
                            <button
                              type="button"
                              onClick={() => onShareUnit(u)}
                              aria-label={`Share ${u.propertyCode} on WhatsApp`}
                              className="inline-flex items-center justify-center w-11 h-11 rounded-md bg-[#157A3D] hover:bg-[#116631] text-white"
                            >
                              <WhatsAppIcon className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onOpenUnitPage(u)}
                            className="inline-flex items-center gap-1 min-h-11 px-3 rounded-md bg-[#202629] dark:bg-[#F5F5F2] text-white dark:text-[#121619] text-[11px] font-semibold hover:opacity-90"
                          >
                            <span>View Unit</span>
                            <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Cards */}
          <div className="md:hidden divide-y divide-[#F0EDE7] dark:divide-[#232A30]">
            {filteredAndSortedUnits.map((u) => {
              const isRental = isRentalTab(u.tab);
              const isPreLeased = u.tab === InventoryTab.PRE_LEASED;
              const amt = primaryAmountForProperty(u);
              const rateBuiltUp = calculateRateForBasis(u, AreaRateBasis.BUILT_UP);
              const tower = extractTowerFromUnitOrProperty(u);
              const isVerified = u.verificationStatus === VerificationStatus.VERIFIED;
              const hasValidYield =
                isPreLeased &&
                u.roiPercent != null &&
                Number.isFinite(Number(u.roiPercent)) &&
                Number(u.roiPercent) > 0 &&
                Number(u.roiPercent) <= 35;

              return (
                <div key={u.id} className="p-3.5 space-y-2.5 text-xs">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono-num font-bold text-[#202629] dark:text-[#F5F5F2]">
                          {u.propertyCode}
                        </span>
                        <span className="text-[#C8C2B8]">·</span>
                        <span className="font-semibold">
                          {u.propertyType || u.tab} ({isPreLeased ? 'Pre-Leased' : isRental ? 'Lease' : 'Sale'})
                        </span>
                        {tower && (
                          <>
                            <span className="text-[#C8C2B8]">·</span>
                            <span className="text-[#646D72] dark:text-[#9AA3A8]">{tower}</span>
                          </>
                        )}
                      </div>
                      <div className="mt-1 text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                        {u.carpetAreaSqFt > 0 ? `${formatNumber(u.carpetAreaSqFt)} sq.ft carpet` : 'Area verified via TLC'}
                        {u.builtUpAreaSqFt && u.builtUpAreaSqFt > 0
                          ? ` · ${formatNumber(u.builtUpAreaSqFt)} sq.ft built-up`
                          : ''}
                        {u.furnishing ? ` · ${u.furnishing}` : ''}
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="font-mono-num font-bold text-base text-[#202629] dark:text-[#F5F5F2]">
                        {amt > 0 ? formatIndianCurrency(amt, isRental) : 'Via TLC Desk'}
                      </div>
                      {rateBuiltUp != null && Number.isFinite(rateBuiltUp) && (
                        <div className="text-[11px] font-mono-num text-[#646D72] dark:text-[#9AA3A8]">
                          {formatRateValue(rateBuiltUp)}/sq.ft{isRental ? '/mo' : ''} built-up
                        </div>
                      )}
                      {hasValidYield && (
                        <div className="text-[11px] font-mono-num font-semibold text-[#15803D] dark:text-[#4ADE80]">
                          Yield {Number(Number(u.roiPercent).toFixed(2))}% p.a.
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span
                      className={`text-[11px] font-medium ${
                        isVerified
                          ? 'text-[#15803D] dark:text-[#4ADE80]'
                          : 'text-[#B45309] dark:text-[#FBBF24]'
                      }`}
                    >
                      {isVerified ? 'TLC Verified' : 'Reverification Required'} · {u.availabilityStatus}
                    </span>

                    <div className="flex flex-wrap items-center gap-2">
                      {onShareUnit && (
                        <button
                          type="button"
                          onClick={() => onShareUnit(u)}
                          aria-label={`Share ${u.propertyCode} on WhatsApp`}
                          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md bg-[#157A3D] text-white"
                        >
                          <WhatsAppIcon className="w-4 h-4" />
                        </button>
                      )}
                      {onQuickViewUnit && (
                        <button
                          type="button"
                          onClick={() => onQuickViewUnit(u)}
                          className="min-h-11 px-3 rounded-md border border-[#DCD8D0] dark:border-[#2F373D] text-[11px] font-medium"
                        >
                          Quick View
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onOpenUnitPage(u)}
                        className="inline-flex items-center gap-1 min-h-11 px-3 rounded-md bg-[#202629] dark:bg-[#F5F5F2] text-white dark:text-[#121619] text-[11px] font-semibold"
                      >
                        <span>View Unit</span>
                        <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
};
