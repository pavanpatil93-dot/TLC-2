import React, { useMemo } from 'react';
import { Building2, Printer, X } from 'lucide-react';
import type { VaultSafeTearSheetData } from '../utils/propertyTearSheet';
import { generateQrMatrix } from '../utils/qrCodeSvg';

export interface PropertyTearSheetPrintProps {
  open: boolean;
  data: VaultSafeTearSheetData;
  onClose: () => void;
}

const QrSvg: React.FC<{ value: string; size?: number }> = ({ value, size = 84 }) => {
  const matrix = useMemo(() => generateQrMatrix(value), [value]);
  const n = matrix.length;
  const quiet = 2;
  const viewSize = n + quiet * 2;
  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${viewSize} ${viewSize}`}
      role="img"
      aria-label={`QR code linking to ${value}`}
      className="block rounded-md border border-[#D4AF37]/40 bg-white shrink-0"
    >
      <rect width={viewSize} height={viewSize} fill="#FFFFFF" />
      {matrix.map((row, r) =>
        row.map((dark, c) =>
          dark ? <rect key={`${r}-${c}`} x={c + quiet} y={r + quiet} width={1} height={1} fill="#0F1115" /> : null
        )
      )}
    </svg>
  );
};

export const PropertyTearSheetPrint: React.FC<PropertyTearSheetPrintProps> = ({
  open,
  data,
  onClose,
}) => {
  if (!open) return null;

  const handlePrint = () => {
    if (typeof window !== 'undefined' && typeof window.print === 'function') {
      window.print();
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="1-Page Executive Property Flyer Preview"
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-start sm:items-center justify-center p-2 sm:p-4 overflow-y-auto print:static print:inset-auto print:bg-white print:p-0 print:block"
    >
      <style>{`
        @media print {
          @page {
            size: A4 portrait;
            margin: 8mm;
          }
          body * {
            visibility: hidden !important;
          }
          #tlc-a4-tearsheet,
          #tlc-a4-tearsheet * {
            visibility: visible !important;
          }
          #tlc-a4-tearsheet {
            position: fixed !important;
            left: 0 !important;
            top: 0 !important;
            width: 194mm !important;
            min-height: 279mm !important;
            max-height: 281mm !important;
            overflow: hidden !important;
            box-shadow: none !important;
            border: none !important;
            border-radius: 0 !important;
            page-break-after: avoid !important;
            break-inside: avoid !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
        }
      `}</style>

      <div className="w-full max-w-[210mm] rounded-2xl bg-white shadow-2xl overflow-hidden print:rounded-none print:shadow-none">
        {/* Modal toolbar (hidden on print) */}
        <div className="px-4 py-2.5 bg-[#0F1115] text-white border-b border-[#D4AF37]/40 flex items-center justify-between gap-2 print:hidden">
          <span className="text-xs font-bold tracking-wide text-[#D4AF37]">
            1-Page A4 Flyer Preview · {data.referenceId}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="min-h-9 px-3.5 rounded-lg bg-[#D4AF37] hover:bg-[#E2C25B] text-[#0F1115] text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Printer className="w-3.5 h-3.5" aria-hidden="true" />
              Print / Save PDF
            </button>
            <button
              type="button"
              aria-label="Close flyer preview"
              onClick={onClose}
              className="min-h-9 min-w-9 rounded-lg inline-flex items-center justify-center hover:bg-white/10"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable A4 Sheet */}
        <article
          id="tlc-a4-tearsheet"
          className="bg-white text-[#14171A] flex flex-col justify-between min-h-[220mm] sm:min-h-[250mm]"
        >
          {/* Deep Charcoal & Gold Header */}
          <header className="bg-[#0F1115] text-white px-6 py-5 border-b-4 border-[#D4AF37] flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-[10px] font-bold tracking-[0.22em] text-[#D4AF37] uppercase">
                Pune Commercial Real Estate
              </p>
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white mt-0.5">
                THE LEASING COMPANY
              </h1>
            </div>
            <div className="text-right shrink-0">
              <span className="inline-block rounded border border-[#D4AF37]/60 px-2.5 py-1 text-[10px] font-bold tracking-wider text-[#D4AF37] uppercase">
                {data.transactionLabel}
              </span>
              <p className="text-[10px] text-white/75 font-mono-num mt-1">
                REF: {data.referenceId}
              </p>
            </div>
          </header>

          {/* Main Body */}
          <div className="p-6 space-y-5 flex-1">
            {/* Title & Key Rate Banner */}
            <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[#E6E3DD] pb-3.5">
              <div className="min-w-0">
                <p className="text-xs font-bold uppercase tracking-wider text-[#B84514]">
                  {data.assetType} · {data.locality}, Pune
                </p>
                <h2 className="text-2xl font-extrabold tracking-tight text-[#0F1115] mt-0.5">
                  {data.projectName}
                </h2>
              </div>
              <div className="text-right shrink-0">
                <div className="text-2xl font-extrabold text-[#0F1115] font-mono-num">
                  {data.primaryPriceText}
                </div>
                <div className="text-xs font-semibold text-[#5E666B] font-mono-num">
                  {data.ratePsfText}
                </div>
              </div>
            </div>

            {/* Visual Grid (1 Hero + up to 2 Secondary) */}
            {data.heroImageUrl ? (
              <div className={`grid gap-2.5 ${data.secondaryImageUrls.length > 0 ? 'grid-cols-3' : 'grid-cols-1'}`}>
                <div
                  className={`${
                    data.secondaryImageUrls.length > 0 ? 'col-span-2 aspect-[4/3]' : 'aspect-[16/9]'
                  } rounded-xl overflow-hidden bg-[#F4F2EE] border border-[#E6E3DD]`}
                >
                  <img
                    src={data.heroImageUrl}
                    alt={`${data.projectName} hero view`}
                    crossOrigin="anonymous"
                    className="w-full h-full object-cover"
                  />
                </div>
                {data.secondaryImageUrls.length > 0 && (
                  <div className="flex flex-col gap-2.5">
                    {data.secondaryImageUrls.map((url, idx) => (
                      <div
                        key={url}
                        className="flex-1 rounded-xl overflow-hidden bg-[#F4F2EE] border border-[#E6E3DD]"
                      >
                        <img
                          src={url}
                          alt={`${data.projectName} view ${idx + 2}`}
                          crossOrigin="anonymous"
                          className="w-full h-full object-cover"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="h-44 rounded-xl bg-[#F4F2EE] border border-dashed border-[#D1CCC3] flex flex-col items-center justify-center gap-2 text-[#646D72]">
                <Building2 className="w-8 h-8" aria-hidden="true" />
                <span className="text-xs font-semibold">
                  Verified commercial photography available on request
                </span>
              </div>
            )}

            {/* 2-Column Executive Spec Matrix */}
            <section aria-label="Commercial Specifications">
              <h3 className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#5E666B] mb-2.5">
                Executive Summary &amp; Specifications
              </h3>
              <div className="grid grid-cols-2 border border-[#E6E3DD] rounded-xl overflow-hidden">
                {data.specs.map((spec, idx) => (
                  <div
                    key={spec.label}
                    className={`px-4 py-2.5 border-b border-[#E6E3DD] ${
                      idx % 2 === 0 ? 'border-r border-[#E6E3DD]' : ''
                    } ${idx >= data.specs.length - 2 ? 'border-b-0' : ''} bg-[#FAF9F6]`}
                  >
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-[#646D72]">
                      {spec.label}
                    </p>
                    <p className="text-sm font-bold text-[#0F1115] mt-0.5 break-words">
                      {spec.value}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* Branded Footer + Scannable QR Code */}
          <footer className="px-6 py-4 bg-[#F6F4EF] border-t-2 border-[#D4AF37] flex items-center justify-between gap-4">
            <div className="space-y-1 min-w-0">
              <p className="text-xs font-bold text-[#0F1115]">
                Scan to view live availability, photos &amp; site visit slots
              </p>
              <p className="text-[11px] text-[#5E666B] break-all">
                {data.canonicalUrl}
              </p>
              <p className="text-[10px] font-semibold text-[#646D72] pt-1">
                www.theleasingcompany.in • Curated by The Leasing Company (Pune)
              </p>
            </div>
            <QrSvg value={data.canonicalUrl} size={84} />
          </footer>
        </article>
      </div>
    </div>
  );
};
