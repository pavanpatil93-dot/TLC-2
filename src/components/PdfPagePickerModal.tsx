import React, { useEffect, useState } from 'react';
import { Check, FileImage, Loader2, X } from 'lucide-react';
import {
  type PdfPageThumbnail,
  convertSelectedPdfPagesToFiles,
  renderPdfThumbnails,
} from '../utils/pdfToImages';

interface PdfPagePickerModalProps {
  open: boolean;
  pdfName: string;
  pdfBlob: Blob | null;
  onClose: () => void;
  onConvert: (files: File[]) => void;
}

export const PdfPagePickerModal: React.FC<PdfPagePickerModalProps> = ({
  open,
  pdfName,
  pdfBlob,
  onClose,
  onConvert,
}) => {
  const [thumbnails, setThumbnails] = useState<PdfPageThumbnail[]>([]);
  const [selectedPages, setSelectedPages] = useState<number[]>([]);
  const [loading, setLoading] = useState(false);
  const [converting, setConverting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !pdfBlob) return;
    let active = true;
    setLoading(true);
    setError(null);
    setThumbnails([]);
    setSelectedPages([]);

    void renderPdfThumbnails(pdfBlob, 30)
      .then((pages) => {
        if (!active) return;
        setThumbnails(pages);
        if (pages.length === 0) {
          setError('No renderable pages found in this PDF.');
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to preview PDF pages.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [open, pdfBlob]);

  if (!open) return null;

  const togglePage = (pageNum: number) => {
    setSelectedPages((prev) =>
      prev.includes(pageNum)
        ? prev.filter((n) => n !== pageNum)
        : [...prev, pageNum].sort((a, b) => a - b)
    );
  };

  const handleSelectAll = () => {
    setSelectedPages(thumbnails.map((t) => t.pageNumber));
  };

  const handleClear = () => {
    setSelectedPages([]);
  };

  const handleConvert = async () => {
    if (!pdfBlob || selectedPages.length === 0) return;
    setConverting(true);
    setError(null);
    try {
      const files = await convertSelectedPdfPagesToFiles(pdfBlob, selectedPages, {
        scale: 1.75,
        format: 'image/webp',
        quality: 0.85,
        fileName: pdfName,
      });
      if (files.length === 0) {
        setError('Could not convert the selected pages to images.');
        return;
      }
      onConvert(files);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to convert selected pages.');
    } finally {
      setConverting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Extract PDF Pages as Images"
      className="fixed inset-0 z-50 bg-black/70 flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-white dark:bg-[#171C20] border border-[#E6E3DD] dark:border-[#272E34] overflow-hidden">
        <div className="px-4 py-3 border-b border-[#E6E3DD] dark:border-[#272E34] flex items-center justify-between gap-2">
          <div className="min-w-0 flex items-center gap-2">
            <FileImage className="w-4 h-4 text-[#E96932] shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2] truncate">
                Extract Pages as Images
              </h3>
              <p className="text-[11px] text-[#646D72] dark:text-[#9AA3A8] truncate">
                {pdfName}
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close PDF page picker"
            onClick={onClose}
            className="min-h-10 min-w-10 rounded-lg inline-flex items-center justify-center hover:bg-[#F4F2EE] dark:hover:bg-[#232A30]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {loading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2 text-xs text-[#646D72]">
              <Loader2 className="w-6 h-6 animate-spin text-[#E96932]" />
              Rendering page previews in browser…
            </div>
          ) : error ? (
            <p className="rounded-xl border border-red-200 bg-red-50 dark:bg-red-950/30 dark:border-red-900 px-3 py-2 text-xs font-medium text-red-700 dark:text-red-300">
              {error}
            </p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
              {thumbnails.map((thumb) => {
                const selected = selectedPages.includes(thumb.pageNumber);
                return (
                  <button
                    key={thumb.pageNumber}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => togglePage(thumb.pageNumber)}
                    className={`relative rounded-xl border p-1.5 text-left transition-all ${
                      selected
                        ? 'border-[#E96932] bg-[#FFF8F4] dark:bg-[#2B201B] ring-2 ring-[#E96932]/30'
                        : 'border-[#E6E3DD] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619]'
                    }`}
                  >
                    <img
                      src={thumb.dataUrl}
                      alt={`Page ${thumb.pageNumber}`}
                      className="w-full h-36 object-contain rounded-lg bg-white"
                    />
                    <div className="mt-1.5 flex items-center justify-between px-0.5">
                      <span className="text-[11px] font-semibold text-[#202629] dark:text-[#F5F5F2]">
                        Page {thumb.pageNumber}
                      </span>
                      <span
                        className={`w-5 h-5 rounded-md border inline-flex items-center justify-center ${
                          selected
                            ? 'bg-[#E96932] border-[#E96932] text-[#121619]'
                            : 'border-[#C8C3B9] dark:border-[#424B52]'
                        }`}
                      >
                        {selected ? <Check className="w-3.5 h-3.5" /> : null}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="px-4 py-3 border-t border-[#E6E3DD] dark:border-[#272E34] flex flex-wrap items-center justify-between gap-2 bg-[#FAF9F6] dark:bg-[#14191D]">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={loading || thumbnails.length === 0 || converting}
              onClick={handleSelectAll}
              className="min-h-10 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-semibold disabled:opacity-40"
            >
              Select All
            </button>
            <button
              type="button"
              disabled={selectedPages.length === 0 || converting}
              onClick={handleClear}
              className="min-h-10 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-semibold disabled:opacity-40"
            >
              Clear
            </button>
          </div>
          <button
            type="button"
            disabled={selectedPages.length === 0 || converting}
            onClick={() => void handleConvert()}
            className="min-h-11 px-4 rounded-xl bg-[#E96932] text-[#121619] text-xs sm:text-sm font-bold inline-flex items-center gap-2 disabled:opacity-50"
          >
            {converting ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
            Convert Selected ({selectedPages.length})
          </button>
        </div>
      </div>
    </div>
  );
};

export default PdfPagePickerModal;
