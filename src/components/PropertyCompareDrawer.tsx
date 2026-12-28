import React, { useState } from 'react';
import { Check, Copy, Printer, Scale, Trash2, X } from 'lucide-react';
import { WhatsAppIcon } from './WhatsAppIcon';
import {
  MAX_SHORTLIST_ITEMS,
  type ShortlistPropertyItem,
  buildShortlistWhatsAppSummary,
  buildShortlistWhatsAppUrl,
  getShortlistItemMetrics,
} from '../utils/propertyShortlist';

export interface PropertyCompareDrawerProps {
  items: readonly ShortlistPropertyItem[];
  onRemove: (id: string) => void;
  onClear: () => void;
  defaultOpen?: boolean;
}

const fmtPrice = (amount: number, isLease: boolean): string => {
  if (!Number.isFinite(amount) || amount <= 0) return 'Price on Request';
  if (amount >= 10_000_000) {
    return `₹${(amount / 10_000_000).toFixed(amount % 10_000_000 === 0 ? 0 : 2)} Cr${isLease ? '/mo' : ''}`;
  }
  if (amount >= 100_000) {
    return `₹${(amount / 100_000).toFixed(amount % 100_000 === 0 ? 0 : 2)} Lac${isLease ? '/mo' : ''}`;
  }
  return `₹${Math.round(amount).toLocaleString('en-IN')}${isLease ? '/mo' : ''}`;
};

export const PropertyCompareDrawer: React.FC<PropertyCompareDrawerProps> = ({
  items,
  onRemove,
  onClear,
  defaultOpen = false,
}) => {
  const [open, setOpen] = useState(defaultOpen);
  const [copied, setCopied] = useState(false);

  const visibleItems = items.slice(0, MAX_SHORTLIST_ITEMS);
  if (visibleItems.length === 0) return null;

  const waUrl = buildShortlistWhatsAppUrl(visibleItems);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(buildShortlistWhatsAppSummary(visibleItems));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  };

  const handlePrint = () => {
    if (typeof window !== 'undefined' && typeof window.print === 'function') {
      window.print();
    }
  };

  return (
    <>
      {/* Floating Bottom Compare Tray */}
      <div
        role="region"
        aria-label="Property compare tray"
        className="fixed bottom-16 sm:bottom-4 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-1.5rem)] max-w-lg rounded-2xl border border-[#202629] dark:border-[#E96932]/60 bg-[#121619]/95 backdrop-blur-md text-white px-3.5 py-2.5 shadow-xl flex items-center justify-between gap-2 print:hidden"
      >
        <div className="flex items-center gap-2 min-w-0">
          <Scale className="w-4 h-4 text-[#E96932] shrink-0" />
          <span className="text-xs sm:text-sm font-semibold truncate">
            {visibleItems.length}/{MAX_SHORTLIST_ITEMS} Selected
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onClear}
            className="min-h-9 px-2.5 rounded-lg border border-white/20 text-[11px] sm:text-xs font-semibold hover:border-white/40"
          >
            Clear
          </button>
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="min-h-9 px-3.5 rounded-lg bg-[#E96932] text-[#121619] text-[11px] sm:text-xs font-bold hover:bg-[#F47B47]"
          >
            Compare Now
          </button>
        </div>
      </div>

      {/* Side-by-Side Comparison Modal / Drawer */}
      {open ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Commercial Property Comparison"
          className="fixed inset-0 z-50 bg-black/70 flex items-end sm:items-center justify-center p-0 sm:p-4 print:static print:bg-white print:p-0"
        >
          <div className="w-full max-w-5xl max-h-[90vh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-white dark:bg-[#171C20] border border-[#E6E3DD] dark:border-[#272E34] overflow-hidden print:max-h-none print:border-0 print:rounded-none">
            <div className="px-4 py-3 border-b border-[#E6E3DD] dark:border-[#272E34] flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-[#202629] dark:text-[#F5F5F2]">
                  The Leasing Company — Commercial Property Comparison
                </h2>
                <p className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                  Vault-safe comparison ({visibleItems.length}/{MAX_SHORTLIST_ITEMS} spaces) • www.theleasingcompany.in
                </p>
              </div>
              <button
                type="button"
                aria-label="Close comparison drawer"
                onClick={() => setOpen(false)}
                className="min-h-10 min-w-10 rounded-lg inline-flex items-center justify-center hover:bg-[#F4F2EE] dark:hover:bg-[#232A30] print:hidden"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-x-auto overflow-y-auto p-4">
              <table className="w-full min-w-[540px] border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#E6E3DD] dark:border-[#272E34]">
                    <th className="py-2 pr-3 text-left font-semibold text-[#646D72] w-36">
                      Attribute
                    </th>
                    {visibleItems.map((item) => (
                      <th
                        key={item.id}
                        className="py-2 px-3 text-left font-bold text-[#202629] dark:text-[#F5F5F2] align-top"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span>{item.projectName || 'Commercial Space'}</span>
                          <button
                            type="button"
                            aria-label={`Remove ${item.projectName || item.id}`}
                            onClick={() => onRemove(item.id)}
                            className="text-[#9AA3A8] hover:text-red-600 print:hidden"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <span className="block font-normal text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                          {item.location || 'Pune'}
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0EDE7] dark:divide-[#232A30]">
                  <tr>
                    <td className="py-2.5 pr-3 font-semibold text-[#646D72]">Asset Type</td>
                    {visibleItems.map((item) => (
                      <td key={item.id} className="py-2.5 px-3">
                        {item.propertyType || 'Commercial'}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-3 font-semibold text-[#646D72]">Transaction</td>
                    {visibleItems.map((item) => (
                      <td key={item.id} className="py-2.5 px-3">
                        {item.transactionType || 'Lease'}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-3 font-semibold text-[#646D72]">Area</td>
                    {visibleItems.map((item) => {
                      const m = getShortlistItemMetrics(item);
                      return (
                        <td key={item.id} className="py-2.5 px-3 tabular-nums">
                          {m.areaSqFt > 0
                            ? `${m.areaSqFt.toLocaleString('en-IN')} sq.ft. (${m.areaBasis})`
                            : 'On Request'}
                        </td>
                      );
                    })}
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-3 font-semibold text-[#646D72]">Asking Rent / Price</td>
                    {visibleItems.map((item) => {
                      const m = getShortlistItemMetrics(item);
                      return (
                        <td key={item.id} className="py-2.5 px-3 font-bold text-[#E96932] tabular-nums">
                          {fmtPrice(m.priceInr, m.isLease)}
                        </td>
                      );
                    })}
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-3 font-semibold text-[#646D72]">Rate per sq.ft.</td>
                    {visibleItems.map((item) => {
                      const m = getShortlistItemMetrics(item);
                      return (
                        <td key={item.id} className="py-2.5 px-3 tabular-nums">
                          {m.psf > 0 ? `₹${m.psf.toLocaleString('en-IN')}/sq.ft.` : '—'}
                        </td>
                      );
                    })}
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-3 font-semibold text-[#646D72]">Furnishing / Condition</td>
                    {visibleItems.map((item) => (
                      <td key={item.id} className="py-2.5 px-3">
                        {item.furnishing || 'Not specified'}
                      </td>
                    ))}
                  </tr>
                  <tr className="print:hidden">
                    <td className="py-2.5 pr-3 font-semibold text-[#646D72]">Direct Link</td>
                    {visibleItems.map((item) => (
                      <td key={item.id} className="py-2.5 px-3">
                        {item.canonicalUrl ? (
                          <a
                            href={item.canonicalUrl}
                            className="font-semibold text-[#B84514] dark:text-[#F48A5D] hover:underline"
                          >
                            View Space →
                          </a>
                        ) : (
                          '—'
                        )}
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="px-4 py-3 border-t border-[#E6E3DD] dark:border-[#272E34] bg-[#FAF9F6] dark:bg-[#14191D] flex flex-wrap items-center justify-between gap-2 print:hidden">
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={waUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-10 px-3.5 rounded-xl bg-[#157A3D] hover:bg-[#116631] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <WhatsAppIcon className="w-3.5 h-3.5 shrink-0" />
                  Share Comparison on WhatsApp
                </a>
                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  className="min-h-10 px-3.5 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  {copied ? (
                    <Check className="w-3.5 h-3.5 text-[#16A34A]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-[#646D72]" />
                  )}
                  {copied ? 'Copied!' : 'Copy Summary'}
                </button>
                <button
                  type="button"
                  onClick={handlePrint}
                  className="min-h-10 px-3.5 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5 text-[#E96932]" />
                  Print / Save PDF
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClear();
                  setOpen(false);
                }}
                className="min-h-10 px-3 rounded-xl text-xs font-semibold text-[#646D72] hover:text-red-600"
              >
                Clear All
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
};

export default PropertyCompareDrawer;
