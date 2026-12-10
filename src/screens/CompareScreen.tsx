import React, { useMemo, useState } from 'react';
import { Share2, Trash2 } from 'lucide-react';
import { AreaRateBasis, PropertyItem } from '../types/tlc';
import {
  computeDetailedCompleteness,
  formatIndianCurrency,
  formatNumber,
  formatRateForBasis,
  isRentalTab,
  primaryAmountForProperty,
} from '../utils/calculations';
import { useTlcStore } from '../store/useTlcStore';

interface CompareScreenProps {
  onOpenProperty: (p: PropertyItem) => void;
  onShareProperties: (list: PropertyItem[]) => void;
}

export const CompareScreen: React.FC<CompareScreenProps> = ({
  onOpenProperty,
  onShareProperties,
}) => {
  const { properties, compareIds, toggleCompare, clearCompare, setRoute } = useTlcStore();
  const [diffOnly, setDiffOnly] = useState(false);

  const items = useMemo(
    () => properties.filter((p) => compareIds.includes(p.id)),
    [properties, compareIds]
  );

  if (items.length === 0) {
    return (
      <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-12 text-center space-y-3">
        <h2 className="text-lg font-semibold">No properties selected for comparison</h2>
        <p className="text-xs text-[#646D72] dark:text-[#9AA3A8] max-w-md mx-auto">
          Click &ldquo;Compare&rdquo; on up to 4 properties in Inventory to evaluate carpet vs built-up rates, furnishing, and ROI side by side.
        </p>
        <button
          type="button"
          onClick={() => setRoute('explore')}
          className="px-4 py-2 rounded-lg bg-[#E96932] text-[#121619] text-xs font-semibold"
        >
          Browse Inventory
        </button>
      </div>
    );
  }

  const rows: { label: string; values: string[] }[] = [
    { label: 'Category', values: items.map((p) => p.tab) },
    { label: 'Location', values: items.map((p) => p.location) },
    { label: 'Unit / Floor', values: items.map((p) => `${p.unitNumber || '-'} (${p.floor || '-'})`) },
    {
      label: 'Monthly Rent / Asking Price',
      values: items.map((p) => {
        const amt = primaryAmountForProperty(p);
        return amt > 0 ? formatIndianCurrency(amt, isRentalTab(p.tab)) : 'On Request';
      }),
    },
    {
      label: 'Carpet Area',
      values: items.map((p) => `${formatNumber(p.carpetAreaSqFt)} sq.ft.`),
    },
    {
      label: 'Built-up Area',
      values: items.map((p) =>
        p.builtUpAreaSqFt ? `${formatNumber(p.builtUpAreaSqFt)} sq.ft.` : 'Not Listed'
      ),
    },
    {
      label: 'Rate / Sq.Ft (Carpet)',
      values: items.map((p) => formatRateForBasis(p, AreaRateBasis.CARPET, false)),
    },
    {
      label: 'Rate / Sq.Ft (Built-up)',
      values: items.map((p) => formatRateForBasis(p, AreaRateBasis.BUILT_UP, false)),
    },
    { label: 'Furnishing', values: items.map((p) => p.furnishing) },
    { label: 'Possession', values: items.map((p) => p.possession || 'Immediate') },
    { label: 'Parking', values: items.map((p) => p.parking || 'Standard') },
    { label: 'Availability', values: items.map((p) => p.availabilityStatus) },
    { label: 'Verification', values: items.map((p) => p.verificationStatus) },
    {
      label: 'Completeness',
      values: items.map((p) => `${computeDetailedCompleteness(p).percent}%`),
    },
  ];

  const visibleRows = diffOnly
    ? rows.filter((r) => new Set(r.values).size > 1)
    : rows;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4">
        <div>
          <h2 className="text-base font-semibold">
            Comparing {items.length} of 4 Properties
          </h2>
          <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
            Side-by-side matrix with carpet &amp; built-up rates
          </p>
        </div>

        <div className="flex items-center gap-3">
          <label className="inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={diffOnly}
              onChange={(e) => setDiffOnly(e.target.checked)}
              className="accent-[#E96932]"
            />
            <span>Show Differences Only</span>
          </label>
          <button
            type="button"
            onClick={() => onShareProperties(items)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E96932] text-[#121619] text-xs font-semibold"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>Share Comparison</span>
          </button>
          <button
            type="button"
            onClick={clearCompare}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-medium"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear</span>
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[#ECE9E3] dark:border-[#252C32]">
              <th className="py-3 px-4 font-semibold text-[#646D72] dark:text-[#9AA3A8] w-48">
                Attribute
              </th>
              {items.map((p) => (
                <th key={p.id} className="py-3 px-4 min-w-[200px]">
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenProperty(p)}
                      className="text-left hover:text-[#B84514] dark:hover:text-[#F48A5D]"
                    >
                      <div className="font-mono-num text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                        {p.propertyCode}
                      </div>
                      <div className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2]">
                        {p.projectName}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleCompare(p.id)}
                      className="text-[11px] text-[#646D72] hover:text-[#DC2626]"
                    >
                      Remove
                    </button>
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F0EDE7] dark:divide-[#232A30]">
            {visibleRows.map((row) => (
              <tr key={row.label} className="hover:bg-[#F8F7F4] dark:hover:bg-[#1D2429]">
                <td className="py-2.5 px-4 font-medium text-[#646D72] dark:text-[#9AA3A8]">
                  {row.label}
                </td>
                {row.values.map((val, idx) => (
                  <td key={idx} className="py-2.5 px-4 font-mono-num font-medium">
                    {val}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
