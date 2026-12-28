import React, { useMemo } from 'react';
import { RotateCcw } from 'lucide-react';
import {
  CASCADING_PROPERTY_TYPES,
  EMPTY_CASCADING_FILTERS,
  type CascadingFilterState,
  type CascadingInventoryItem,
  type CascadingPropertyType,
  type CascadingTransactionType,
  getAvailableTransactionTypes,
  getCascadingLocalityOptions,
  getFurnishingOptionsForType,
  hasActiveCascadingFilters,
  updateCascadingFilterState,
} from '../utils/cascadingSearchFilters';

interface CascadingSearchBarProps {
  items: readonly CascadingInventoryItem[];
  value: CascadingFilterState;
  onChange: (next: CascadingFilterState) => void;
  onApply?: (next: CascadingFilterState) => void;
  applyLabel?: string;
}

export const CascadingSearchBar: React.FC<CascadingSearchBarProps> = ({
  items,
  value,
  onChange,
  onApply,
  applyLabel = 'Show Properties',
}) => {
  const txOptions = useMemo(
    () => getAvailableTransactionTypes(value.propertyType),
    [value.propertyType]
  );

  const localityOptions = useMemo(
    () => getCascadingLocalityOptions(items, value.propertyType, value.transactionType),
    [items, value.propertyType, value.transactionType]
  );

  const furnishingOptions = useMemo(
    () => getFurnishingOptionsForType(value.propertyType),
    [value.propertyType]
  );

  const active = hasActiveCascadingFilters(value);

  const selectCls =
    'min-h-11 w-full rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-3 text-xs sm:text-sm font-medium text-[#202629] dark:text-[#F5F5F2] focus:outline-2 focus:outline-[#E96932]';

  return (
    <div
      role="region"
      aria-label="Cascading Commercial Filters"
      className="rounded-2xl border border-[#E6E3DD] dark:border-[#272E34] bg-[#F8F7F4] dark:bg-[#171C20] p-3 space-y-2.5"
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
        <label className="space-y-1">
          <span className="block text-[11px] font-semibold text-[#646D72] dark:text-[#9AA3A8]">
            1. Property Type
          </span>
          <select
            aria-label="Property Type"
            value={value.propertyType}
            onChange={(e) =>
              onChange(
                updateCascadingFilterState(
                  value,
                  { propertyType: e.target.value as CascadingPropertyType },
                  items
                )
              )
            }
            className={selectCls}
          >
            {CASCADING_PROPERTY_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-1">
          <span className="block text-[11px] font-semibold text-[#646D72] dark:text-[#9AA3A8]">
            2. Transaction
          </span>
          <select
            aria-label="Transaction Type"
            value={value.transactionType}
            onChange={(e) =>
              onChange(
                updateCascadingFilterState(
                  value,
                  { transactionType: e.target.value as CascadingTransactionType },
                  items
                )
              )
            }
            className={selectCls}
          >
            {txOptions.map((tx) => (
              <option key={tx} value={tx}>
                {tx}
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-1">
          <span className="block text-[11px] font-semibold text-[#646D72] dark:text-[#9AA3A8]">
            3. Pune Locality
          </span>
          <select
            aria-label="Pune Locality"
            value={value.locality}
            onChange={(e) =>
              onChange(
                updateCascadingFilterState(value, { locality: e.target.value }, items)
              )
            }
            className={selectCls}
          >
            <option value="All">All Localities ({localityOptions.reduce((sum, l) => sum + l.count, 0)})</option>
            {localityOptions.map((l) => (
              <option key={l.locality} value={l.locality}>
                {l.locality} ({l.count})
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-1">
          <span className="block text-[11px] font-semibold text-[#646D72] dark:text-[#9AA3A8]">
            4. Furnishing / Condition
          </span>
          <select
            aria-label="Furnishing or Condition"
            value={value.furnishing}
            onChange={(e) =>
              onChange(
                updateCascadingFilterState(value, { furnishing: e.target.value }, items)
              )
            }
            className={selectCls}
          >
            <option value="All">Any Condition</option>
            {furnishingOptions.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </label>
      </div>

      {(active || onApply) ? (
        <div className="flex flex-wrap items-center justify-end gap-2">
          {active ? (
            <button
              type="button"
              onClick={() => onChange(EMPTY_CASCADING_FILTERS)}
              className="min-h-10 px-3 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-semibold text-[#202629] dark:text-[#F5F5F2] inline-flex items-center gap-1.5 hover:border-[#E96932]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Filters
            </button>
          ) : null}
          {onApply ? (
            <button
              type="button"
              onClick={() => onApply(value)}
              className="min-h-10 px-4 rounded-xl bg-[#E96932] text-[#121619] text-xs sm:text-sm font-semibold"
            >
              {applyLabel}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
};

export default CascadingSearchBar;
