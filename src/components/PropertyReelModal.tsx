import React, { useEffect, useState } from 'react';
import { Check, Copy, Download, Film, Loader2, Pause, Play, X } from 'lucide-react';
import { type ReelStoryboard, buildReelCaption } from '../utils/propertyReelBuilder';
import { exportPropertyReelVideo } from '../utils/reelVideoExporter';

export interface PropertyReelModalProps {
  open: boolean;
  storyboard: ReelStoryboard;
  canonicalUrl: string;
  onClose: () => void;
}

export const PropertyReelModal: React.FC<PropertyReelModalProps> = ({
  open,
  storyboard,
  canonicalUrl,
  onClose,
}) => {
  const [slideIdx, setSlideIdx] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [exportError, setExportError] = useState<string | null>(null);
  const [copiedCaption, setCopiedCaption] = useState(false);

  useEffect(() => {
    if (!open || !playing || storyboard.slides.length <= 1) return;
    if (typeof window === 'undefined') return;
    const active = storyboard.slides[slideIdx];
    const timer = window.setTimeout(() => {
      setSlideIdx((prev) => (prev + 1) % storyboard.slides.length);
    }, active?.durationMs || 2800);
    return () => window.clearTimeout(timer);
  }, [open, playing, slideIdx, storyboard.slides]);

  if (!open) return null;

  const current = storyboard.slides[slideIdx] ?? storyboard.slides[0];
  if (!current) return null;

  const handleDownload = async () => {
    setExporting(true);
    setProgressPct(0);
    setExportError(null);
    try {
      await exportPropertyReelVideo(storyboard, {
        onProgress: (pct) => setProgressPct(pct),
      });
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Unable to export reel video.');
    } finally {
      setExporting(false);
    }
  };

  const handleCopyCaption = async () => {
    try {
      await navigator.clipboard.writeText(buildReelCaption(storyboard, canonicalUrl));
      setCopiedCaption(true);
      setTimeout(() => setCopiedCaption(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="9:16 Property Reel Preview"
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
    >
      <div className="w-full max-w-md rounded-2xl border border-[#D4AF37]/40 bg-[#0F1115] text-white overflow-hidden shadow-2xl flex flex-col max-h-[92vh]">
        <div className="px-4 py-2.5 border-b border-white/10 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Film className="w-4 h-4 text-[#D4AF37] shrink-0" />
            <span className="text-xs font-bold truncate">9:16 Reel Preview</span>
          </div>
          <button
            type="button"
            aria-label="Close reel preview"
            onClick={onClose}
            className="min-h-9 min-w-9 rounded-lg inline-flex items-center justify-center hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Live CSS 3D Vertical 9:16 Stage */}
        <div className="relative mx-auto w-full max-w-[300px] aspect-[9/16] my-3 rounded-2xl overflow-hidden border border-[#D4AF37]/40 bg-[#0F1115] tlc-tilt-stage">
          {/* Top Instagram-style progress bars */}
          <div className="absolute top-3 inset-x-3 z-20 flex gap-1">
            {storyboard.slides.map((s, idx) => (
              <div key={s.id} className="h-1 flex-1 rounded-full bg-white/30 overflow-hidden">
                <div
                  className={`h-full bg-[#D4AF37] transition-all duration-300 ${
                    idx <= slideIdx ? 'w-full' : 'w-0'
                  }`}
                />
              </div>
            ))}
          </div>

          {current.kind === 'outro' ? (
            <div className="w-full h-full flex flex-col items-center justify-center text-center p-6 border-2 border-[#D4AF37]/40 m-2 rounded-xl bg-gradient-to-br from-[#0F1115] to-[#1A1E26]">
              <span className="text-[11px] font-bold tracking-widest text-[#D4AF37]">
                {current.badge}
              </span>
              <h3 className="mt-3 text-2xl font-extrabold tracking-tight text-white">
                {current.headline}
              </h3>
              <p className="mt-1.5 text-xs text-[#D4AF37]">{current.subheadline}</p>
              <p className="mt-5 text-xs font-semibold text-white/90">{current.metrics[0]}</p>
            </div>
          ) : (
            <>
              {current.imageUrl ? (
                <img
                  src={current.imageUrl}
                  alt={current.headline}
                  className="w-full h-full object-cover transition-transform duration-1000 scale-105"
                />
              ) : null}
              <div className="absolute inset-0 bg-gradient-to-t from-[#0F1115]/90 via-transparent to-black/25" />
              <div className="absolute bottom-4 inset-x-3 rounded-xl border border-[#D4AF37]/50 bg-[#0F1115]/80 backdrop-blur-md p-3 space-y-1">
                <span className="block text-[10px] font-bold tracking-wider text-[#D4AF37]">
                  {current.badge}
                </span>
                <h3 className="text-sm font-bold text-white leading-tight truncate">
                  {current.headline}
                </h3>
                <p className="text-[11px] text-white/80 truncate">{current.subheadline}</p>
                {current.metrics.length > 0 ? (
                  <p className="text-[11px] font-semibold text-[#F3D478] truncate pt-0.5">
                    {current.metrics.join(' • ')}
                  </p>
                ) : null}
              </div>
            </>
          )}

          <button
            type="button"
            aria-label={playing ? 'Pause preview' : 'Play preview'}
            onClick={() => setPlaying((p) => !p)}
            className="absolute top-7 right-3 z-20 w-8 h-8 rounded-full bg-black/55 border border-white/20 inline-flex items-center justify-center"
          >
            {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          </button>
        </div>

        <div className="px-4 pb-4 space-y-2">
          {exporting ? (
            <div className="space-y-1">
              <div className="h-2 rounded-full bg-white/15 overflow-hidden">
                <div
                  className="h-full bg-[#D4AF37] transition-all"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <p className="text-[11px] text-center text-[#F3D478]">
                Rendering Reel video… {progressPct}%
              </p>
            </div>
          ) : null}
          {exportError ? (
            <p className="text-[11px] text-red-400 text-center">{exportError}</p>
          ) : null}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={exporting}
              onClick={() => void handleDownload()}
              className="min-h-11 px-3 rounded-xl bg-[#D4AF37] text-[#0F1115] text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              {exporting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              Download Reel Video
            </button>
            <button
              type="button"
              onClick={() => void handleCopyCaption()}
              className="min-h-11 px-3 rounded-xl border border-white/20 bg-white/5 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:border-[#D4AF37]/60"
            >
              {copiedCaption ? (
                <Check className="w-4 h-4 text-emerald-400" />
              ) : (
                <Copy className="w-4 h-4" />
              )}
              {copiedCaption ? 'Copied!' : 'Copy Reel Caption'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default PropertyReelModal;
