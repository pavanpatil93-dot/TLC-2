import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Loader2,
  Maximize2,
  X,
} from 'lucide-react';
import { tlcApi } from '../lib/apiClient';
import { useTlcStore } from '../store/useTlcStore';

interface BrochurePreviewCarouselProps {
  projectId: string;
  projectSlug: string;
  projectName: string;
  microMarket: string;
}

export const BrochurePreviewCarousel: React.FC<BrochurePreviewCarouselProps> = ({
  projectId,
  projectSlug,
  projectName,
  microMarket,
}) => {
  const { activeAccount, openAuthModal } = useTlcStore();
  const isLoggedIn = Boolean(activeAccount?.id && activeAccount.status === 'Active');

  const [pages, setPages] = useState<Array<{ pageNumber: number; imageUrl: string }>>([]);
  const [hasPrivatePdf, setHasPrivatePdf] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [zoomedPageIdx, setZoomedPageIdx] = useState<number | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const pendingDownloadAfterLoginRef = useRef(false);

  // Gated download state
  const [gateOpen, setGateOpen] = useState(false);
  const [leadName, setLeadName] = useState('');
  const [leadPhone, setLeadPhone] = useState('');
  const [leadCompany, setLeadCompany] = useState('');
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [confirmedTag, setConfirmedTag] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const key = projectSlug || projectId;
    if (!key) return;
    void tlcApi
      .getPublicProjectBrochurePages(key)
      .then((res) => {
        if (!active || !res.ok || !res.data) return;
        setPages(Array.isArray(res.data.pages) ? res.data.pages : []);
        setHasPrivatePdf(Boolean(res.data.hasPrivatePdf));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [projectId, projectSlug]);

  const scrollToIndex = (idx: number) => {
    const clamped = Math.max(0, Math.min(pages.length - 1, idx));
    setActiveIndex(clamped);
    const el = trackRef.current;
    if (el && el.children[clamped]) {
      (el.children[clamped] as HTMLElement).scrollIntoView({
        behavior: 'smooth',
        inline: 'start',
        block: 'nearest',
      });
    }
  };

  const triggerSignedDownload = async (leadPayload?: {
    name: string;
    phone: string;
    company?: string;
  }) => {
    setDownloading(true);
    setDownloadError(null);
    try {
      const res = await tlcApi.requestGatedBrochureDownload(
        projectSlug || projectId,
        leadPayload
      );
      const url = res.data?.downloadUrl || res.data?.signedUrl;
      if (!res.ok || !url) {
        if ((res as { code?: string }).code === 'LOGIN_REQUIRED') {
          pendingDownloadAfterLoginRef.current = true;
          openAuthModal('signin', 'Sign in to download the project brochure');
          return;
        }
        setDownloadError(res.message || 'Unable to generate brochure download link.');
        return;
      }
      if (res.data?.inquiryId || res.data?.tlcTag) {
        setConfirmedTag(res.data.inquiryId || res.data.tlcTag || null);
      }
      setToastMessage('Brochure ready — saved to your enquiries');
      setGateOpen(false);
      if (typeof window !== 'undefined') {
        window.open(url, '_blank', 'noopener,noreferrer');
      }
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : 'Download failed.');
    } finally {
      setDownloading(false);
    }
  };

  // Automatically resume brochure download once visitor logs in
  useEffect(() => {
    if (isLoggedIn && pendingDownloadAfterLoginRef.current) {
      pendingDownloadAfterLoginRef.current = false;
      void triggerSignedDownload();
    }
  }, [isLoggedIn]);

  if (pages.length === 0 && !hasPrivatePdf) {
    return null;
  }

  const handleDownloadClick = () => {
    if (isLoggedIn) {
      void triggerSignedDownload();
      return;
    }
    setDownloadError(null);
    pendingDownloadAfterLoginRef.current = true;
    openAuthModal('signin', 'Sign in to download the project brochure');
  };

  const handleLeadSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void triggerSignedDownload({
      name: leadName.trim(),
      phone: leadPhone.trim(),
      company: leadCompany.trim() || undefined,
    });
  };

  if (pages.length === 0 && hasPrivatePdf) {
    return (
      <section
        aria-label="Project Brochure Download"
        className="rounded-2xl border border-[#E6E3DD] bg-white dark:bg-[#171C20] dark:border-[#272E34] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3"
      >
        <div className="flex items-center gap-2.5">
          <FileText className="w-5 h-5 text-[#E96932]" />
          <div>
            <h2 className="text-sm sm:text-base font-bold text-[#202629] dark:text-[#F5F5F2]">
              Official Project Brochure
            </h2>
            <p className="text-xs text-[#646D72]">
              {isLoggedIn ? 'Download the full PDF brochure.' : 'Sign in to download the full PDF brochure.'}
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={downloading}
          onClick={handleDownloadClick}
          className="min-h-11 px-4 rounded-xl bg-[#E96932] text-[#121619] font-semibold text-xs sm:text-sm inline-flex items-center gap-2"
        >
          {downloading ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Download className="w-4 h-4" />
          )}
          Download Brochure (PDF)
        </button>
        {toastMessage ? (
          <p className="w-full text-xs font-semibold text-emerald-700">{toastMessage}</p>
        ) : null}
        {downloadError ? (
          <p className="w-full text-xs font-semibold text-red-600">{downloadError}</p>
        ) : null}
      </section>
    );
  }

  return (
    <section
      aria-label="Brochure Preview"
      className="rounded-2xl border border-[#E6E3DD] bg-white dark:bg-[#171C20] dark:border-[#272E34] p-4 sm:p-5 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <FileText className="w-4 h-4 text-[#E96932]" />
          <h2 className="text-base sm:text-lg font-bold text-[#202629] dark:text-[#F5F5F2]">
            Brochure Preview
          </h2>
          <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-[#F8F7F4] dark:bg-[#202629] text-[#646D72]">
            {activeIndex + 1} / {pages.length}
          </span>
        </div>

        {hasPrivatePdf ? (
          <button
            type="button"
            disabled={downloading}
            onClick={handleDownloadClick}
            className="min-h-11 px-4 rounded-xl bg-[#E96932] text-[#121619] font-semibold text-xs sm:text-sm inline-flex items-center gap-2"
          >
            {downloading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Download className="w-4 h-4" />
            )}
            Download Brochure (PDF)
          </button>
        ) : null}
      </div>

      {toastMessage || confirmedTag ? (
        <p className="text-xs font-semibold text-emerald-700">
          {toastMessage || `Brochure ready — saved to your enquiries${confirmedTag ? ` (${confirmedTag})` : ''}`}
        </p>
      ) : null}
      {downloadError ? (
        <p className="text-xs font-semibold text-red-600">{downloadError}</p>
      ) : null}

      <div className="relative">
        <div
          ref={trackRef}
          onScroll={(e) => {
            const el = e.currentTarget;
            if (el.clientWidth > 0) {
              const idx = Math.round(el.scrollLeft / el.clientWidth);
              if (idx >= 0 && idx < pages.length && idx !== activeIndex) {
                setActiveIndex(idx);
              }
            }
          }}
          className="flex gap-3 overflow-x-auto snap-x snap-mandatory scroll-smooth pb-2"
        >
          {pages.map((page, idx) => (
            <div
              key={page.pageNumber}
              className="snap-start shrink-0 w-full sm:w-[82%] md:w-[68%] relative rounded-xl overflow-hidden border border-[#E6E3DD] dark:border-[#272E34] bg-[#F8F7F4] dark:bg-[#121619]"
            >
              <img
                src={page.imageUrl}
                alt={`${projectName} ${microMarket} Brochure Page ${page.pageNumber}`.trim()}
                loading={idx === 0 ? 'eager' : 'lazy'}
                onClick={() => setZoomedPageIdx(idx)}
                className="w-full h-auto max-h-[520px] object-contain cursor-zoom-in mx-auto"
              />
              <button
                type="button"
                aria-label={`Zoom brochure page ${page.pageNumber}`}
                onClick={() => setZoomedPageIdx(idx)}
                className="absolute bottom-2 right-2 min-h-9 min-w-9 px-2.5 rounded-lg bg-black/70 text-white text-xs font-semibold inline-flex items-center gap-1"
              >
                <Maximize2 className="w-3.5 h-3.5" />
                Page {page.pageNumber}
              </button>
            </div>
          ))}
        </div>

        {pages.length > 1 ? (
          <div className="flex items-center justify-between gap-2 pt-1">
            <button
              type="button"
              disabled={activeIndex <= 0}
              onClick={() => scrollToIndex(activeIndex - 1)}
              className="min-h-10 px-3 rounded-xl border border-[#E6E3DD] text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-40"
            >
              <ChevronLeft className="w-4 h-4" /> Prev
            </button>
            <button
              type="button"
              disabled={activeIndex >= pages.length - 1}
              onClick={() => scrollToIndex(activeIndex + 1)}
              className="min-h-10 px-3 rounded-xl border border-[#E6E3DD] text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-40"
            >
              Next <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        ) : null}
      </div>

      {/* Tap-to-Zoom Lightbox */}
      {zoomedPageIdx !== null && pages[zoomedPageIdx] ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Brochure Page Zoom"
          className="fixed inset-0 z-50 bg-black/90 flex flex-col items-center justify-center p-4"
        >
          <div className="w-full max-w-4xl flex items-center justify-between text-white mb-2">
            <span className="text-xs font-semibold">
              {projectName} · Page {pages[zoomedPageIdx].pageNumber} / {pages.length}
            </span>
            <button
              type="button"
              aria-label="Close zoom"
              onClick={() => setZoomedPageIdx(null)}
              className="min-h-10 min-w-10 inline-flex items-center justify-center rounded-lg bg-white/10"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <img
            src={pages[zoomedPageIdx].imageUrl}
            alt={`${projectName} ${microMarket} Brochure Page ${pages[zoomedPageIdx].pageNumber}`.trim()}
            className="max-h-[82vh] w-auto object-contain rounded-lg"
          />
        </div>
      ) : null}

      {/* Gated PDF Lead Capture Modal */}
      {gateOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Download Full PDF Brochure"
          className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center p-4"
        >
          <form
            onSubmit={handleLeadSubmit}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-[#171C20] border border-[#E6E3DD] dark:border-[#272E34] p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#202629] dark:text-[#F5F5F2]">
                Download {projectName} Brochure
              </h3>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setGateOpen(false)}
                className="min-h-10 min-w-10 inline-flex items-center justify-center rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#646D72]">
              Enter your name and 10-digit WhatsApp number to unlock the full PDF brochure.
            </p>
            <input
              required
              minLength={2}
              value={leadName}
              onChange={(e) => setLeadName(e.target.value)}
              placeholder="Your Name *"
              className="w-full min-h-11 px-3 rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-transparent text-sm"
            />
            <input
              required
              type="tel"
              inputMode="numeric"
              value={leadPhone}
              onChange={(e) => setLeadPhone(e.target.value)}
              placeholder="10-Digit WhatsApp Number *"
              className="w-full min-h-11 px-3 rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-transparent text-sm"
            />
            <input
              value={leadCompany}
              onChange={(e) => setLeadCompany(e.target.value)}
              placeholder="Company Name (optional)"
              className="w-full min-h-11 px-3 rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-transparent text-sm"
            />
            {downloadError ? (
              <p className="text-xs font-semibold text-red-600">{downloadError}</p>
            ) : null}
            <button
              type="submit"
              disabled={downloading}
              className="min-h-11 w-full rounded-xl bg-[#E96932] text-[#121619] font-semibold text-sm disabled:opacity-50"
            >
              {downloading ? 'Preparing PDF…' : 'Unlock & Download PDF'}
            </button>
          </form>
        </div>
      ) : null}
    </section>
  );
};

export default BrochurePreviewCarousel;
