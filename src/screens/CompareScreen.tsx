import React, { useMemo, useState } from 'react';
import { Plus, Printer, Share2, Trash2, X } from 'lucide-react';
import { ArchiveStatus, AreaRateBasis, AvailabilityStatus, PropertyItem, VerificationStatus } from '../types/tlc';
import {
  computeDetailedCompleteness,
  formatIndianCurrency,
  formatNumber,
  formatRateForBasis,
  isRentalTab,
  isClosedOrArchived,
  primaryAmountForProperty,
} from '../utils/calculations';
import { useTlcStore } from '../store/useTlcStore';
import { COMPARISON_LIMIT, comparisonSelection, comparisonRows, comparisonDifferences } from '../utils/propertyComparison';

interface CompareScreenProps {
  onOpenProperty: (p: PropertyItem) => void;
  onShareProperties: (list: PropertyItem[]) => void;
}

export const CompareScreen: React.FC<CompareScreenProps> = ({
  onOpenProperty,
  onShareProperties,
}) => {
  const { properties, compareIds, toggleCompare, clearCompare, setRoute, isStaffSession, portalView, inventoryLoadError, refreshLiveWorkspace, openPropertyPage } = useTlcStore();
  const isStaff = isStaffSession && portalView === 'admin';
  const [diffOnly, setDiffOnly] = useState(false);

  const items = useMemo(() => {
    if (!isStaff) return comparisonSelection(properties, compareIds);
    const eligible = properties;
    const byId = new Map(eligible.map(p => [p.id, p]));
    return compareIds.flatMap(id => {
      const item = byId.get(id);
      return item ? [item] : [];
    });
  }, [properties, compareIds, isStaff]);
  const unavailableCount = Math.max(0, compareIds.length - items.length);
  const mixedTransactions = items.some(p => isRentalTab(p.tab)) && items.some(p => !isRentalTab(p.tab));

  if (items.length === 0) {
    return (
      <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-6 sm:p-12 text-center space-y-3">
        <h2 className="text-lg font-semibold">{inventoryLoadError ? 'Comparison temporarily unavailable' : unavailableCount > 0 ? 'Selected properties are no longer visible' : 'No properties selected for comparison'}</h2>
        <p className="text-xs text-[#646D72] dark:text-[#9AA3A8] max-w-md mx-auto">
          {inventoryLoadError ? 'Retry the inventory refresh before comparing listings.' : `Select up to ${COMPARISON_LIMIT} properties in Inventory to evaluate built-up rates, furnishing and commercial terms side by side.`}
        </p>
        {inventoryLoadError && <button type="button" onClick={() => void refreshLiveWorkspace()} className="min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] px-4 text-xs font-semibold">Retry refresh</button>}
        {unavailableCount > 0 && <button type="button" onClick={clearCompare} className="min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] px-4 text-xs font-semibold">Clear selection</button>}
        <button
          type="button"
          onClick={() => setRoute('explore')}
          className="min-h-11 px-4 rounded-lg bg-[#E96932] text-[#121619] text-xs font-semibold"
        >
          Browse Inventory
        </button>
      </div>
    );
  }

  const rows: { label: string; values: string[] }[] = [
    { label: 'Category', values: items.map((p) => p.propertyType || p.tab) },
    { label: 'Transaction', values: items.map((p) => isRentalTab(p.tab) ? 'Lease' : 'Sale') },
    { label: 'Location', values: items.map((p) => p.location) },
    { label: 'Floor', values: items.map((p) => p.floor || 'Not provided') },
    ...(isStaff ? [{ label: 'Unit number', values: items.map(p => p.unitNumber || 'Not provided') }] : []),
    {
      label: 'Monthly Rent / Asking Price',
      values: items.map((p) => {
        const amt = primaryAmountForProperty(p);
        return amt > 0 ? formatIndianCurrency(amt, isRentalTab(p.tab)) : 'On request';
      }),
    },
    {
      label: 'Carpet Area',
      values: items.map((p) => Number.isFinite(p.carpetAreaSqFt) && p.carpetAreaSqFt > 0 ? `${formatNumber(p.carpetAreaSqFt)} sq.ft.` : 'Not provided'),
    },
    {
      label: 'Built-up Area',
      values: items.map((p) =>
        p.builtUpAreaSqFt && Number.isFinite(p.builtUpAreaSqFt) && p.builtUpAreaSqFt > 0 ? `${formatNumber(p.builtUpAreaSqFt)} sq.ft.` : 'Not provided'
      ),
    },
    {
      label: 'Rate / Sq.Ft (Built-up)',
      values: items.map((p) => formatRateForBasis(p, AreaRateBasis.BUILT_UP, false)),
    },
    { label: 'Furnishing', values: items.map((p) => p.furnishing || 'Not provided') },
    { label: 'Possession', values: items.map((p) => p.possession || 'Not provided') },
    { label: 'Parking', values: items.map((p) => p.parking || 'Not provided') },
    { label: 'Availability', values: items.map((p) => p.availabilityStatus) },
    { label: 'Verification', values: items.map((p) => p.verificationStatus) },
    ...(isStaff ? [{ label: 'Completeness', values: items.map((p) => `${computeDetailedCompleteness(p).percent}%`) }] : []),
  ];

  const visibleRows = isStaff
    ? (diffOnly && items.length > 1 ? rows.filter(r => new Set(r.values).size > 1) : rows)
    : comparisonDifferences(comparisonRows(items), diffOnly && items.length > 1).map(row => ({label:row.label,values:row.cells.map(cell=>cell.text)}));

  return (
    <div className="space-y-4">
      <div className="hidden print:flex items-center justify-between border-b-2 border-[#E96932] pb-3 mb-2 text-xs">
        <div>
          <div className="text-base font-bold text-[#202629]">The Leasing Company</div>
          <div className="text-[#525A5F]">Commercial Property Comparison · Pune · +91 9766880099</div>
        </div>
        <div className="text-right font-mono-num font-semibold text-[#202629]">
          {items.map((p) => p.propertyCode).join(' vs ')}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 print:hidden">
        <div>
          <h2 className="text-base font-semibold">
            Comparing {items.length} of {COMPARISON_LIMIT} Properties
          </h2>
          <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
            Built-up rates · Swipe horizontally to compare
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => setRoute('explore')} className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] px-3 text-xs font-medium"><Plus className="w-4 h-4" aria-hidden="true"/>Browse inventory</button>
          <label className="inline-flex min-h-11 items-center gap-1.5 text-xs font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={diffOnly && items.length > 1}
              disabled={items.length < 2}
              onChange={(e) => setDiffOnly(e.target.checked)}
              className="accent-[#E96932]"
            />
            <span>Show Differences Only</span>
          </label>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex min-h-11 items-center gap-1.5 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-medium hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print Comparison</span>
          </button>
          <button
            type="button"
            disabled={Boolean(inventoryLoadError)}
            onClick={() => { if (!inventoryLoadError) onShareProperties(items); }}
            className="inline-flex min-h-11 items-center gap-1.5 px-3 rounded-lg bg-[#E96932] text-[#121619] text-xs font-semibold"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>Share Comparison</span>
          </button>
          <button
            type="button"
            onClick={clearCompare}
            className="inline-flex min-h-11 items-center gap-1 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-medium"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear</span>
          </button>
        </div>
      </div>

      {inventoryLoadError && <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 dark:bg-[#2D2412] px-3 py-2 text-xs text-[#92400E] dark:text-[#FCD34D]"><span>Inventory refresh failed. Displayed listings may be out of date.</span><button type="button" onClick={() => void refreshLiveWorkspace()} className="min-h-11 rounded-lg border border-current px-3 font-semibold">Retry refresh</button></div>}
      {unavailableCount > 0 && <p role="status" className="text-xs text-[#646D72] dark:text-[#9AA3A8]">{unavailableCount} selected listing(s) are not currently visible and are excluded from sharing.</p>}
      {mixedTransactions && <p className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] p-3 text-xs text-[#646D72] dark:text-[#9AA3A8]">Lease rates are monthly; sale prices are one-time amounts. Compare these separately.</p>}
      {diffOnly && visibleRows.length === 0 && <p role="status" className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] p-3 text-xs">No differences in the displayed attributes.</p>}
      <div role="region" aria-label="Property comparison table, scroll horizontally" tabIndex={0} className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] overflow-x-auto focus-visible:outline-2 focus-visible:outline-[#E96932]">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[#ECE9E3] dark:border-[#252C32]">
              <th scope="col" className="sticky left-0 z-10 bg-[#FAF9F6] dark:bg-[#171C20] py-3 px-2.5 sm:px-4 font-semibold text-[#646D72] dark:text-[#9AA3A8] min-w-[120px] sm:min-w-[170px]">
                Attribute
              </th>
              {items.map((p) => (
                <th key={p.id} scope="col" className="py-3 px-3 sm:px-4 min-w-[170px] sm:min-w-[200px]">
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => isStaff ? onOpenProperty(p) : openPropertyPage(p)}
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
                      aria-label={`Remove ${p.projectName || p.propertyCode} from comparison`}
                      className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border border-[#E6E3DD] dark:border-[#272E34] text-[#646D72] hover:text-[#DC2626]"
                    >
                      <X className="w-4 h-4" aria-hidden="true"/>
                    </button>
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F0EDE7] dark:divide-[#232A30]">
            {visibleRows.map((row) => (
              <tr key={row.label} className="hover:bg-[#F8F7F4] dark:hover:bg-[#1D2429]">
                <th scope="row" className="sticky left-0 z-10 bg-[#FAF9F6] dark:bg-[#171C20] py-3 px-2.5 sm:px-4 font-medium text-[#646D72] dark:text-[#9AA3A8]">
                  {row.label}
                </th>
                {row.values.map((val, idx) => (
                  <td key={idx} className="py-3 px-3 sm:px-4 font-mono-num font-medium break-words">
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
