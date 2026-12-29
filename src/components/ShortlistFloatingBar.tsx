import React, { useState } from 'react';
import { Check, Copy, Layers, Trash2 } from 'lucide-react';
import { buildShortlistShareUrl } from '../utils/clientShortlist';

export interface ShortlistFloatingBarProps {
  ids: readonly string[];
  onClear: () => void;
  origin?: string;
}

export const ShortlistFloatingBar: React.FC<ShortlistFloatingBarProps> = ({
  ids,
  onClear,
  origin,
}) => {
  const [copied, setCopied] = useState(false);

  if (!Array.isArray(ids) || ids.length === 0) {
    return null;
  }

  const resolvedOrigin =
    origin ?? (typeof window !== 'undefined' ? window.location.origin : 'https://www.theleasingcompany.in');
  const shareUrl = buildShortlistShareUrl(resolvedOrigin, ids);
  const openHref = `/shortlist?ids=${encodeURIComponent(ids.slice(0, 5).join(','))}`;

  const handleCopyLink = async () => {
    if (typeof navigator === 'undefined' || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* ignore clipboard error */
    }
  };

  return (
    <div
      role="region"
      aria-label="Client Shortlist Bar"
      className="fixed bottom-16 lg:bottom-5 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-1.5rem)] max-w-xl rounded-2xl bg-[#0F1115] border border-[#D4AF37]/60 text-[#F5F5F2] shadow-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-2.5"
    >
      <div className="flex items-center gap-2 text-xs font-bold">
        <Layers className="w-4 h-4 text-[#D4AF37] shrink-0" aria-hidden="true" />
        <span>
          <span className="text-[#D4AF37] font-mono">{ids.length}</span>{' '}
          {ids.length === 1 ? 'Space Shortlisted' : 'Spaces Shortlisted'}
        </span>
      </div>

      <div className="flex items-center gap-2">
        <a
          href={openHref}
          className="inline-flex items-center justify-center px-3 py-1.5 rounded-lg bg-[#D4AF37] hover:bg-[#C5A028] text-[#0F1115] text-xs font-bold"
        >
          Open Shortlist
        </a>
        <button
          type="button"
          onClick={() => void handleCopyLink()}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#343D44] bg-[#171C20] hover:border-[#D4AF37] text-xs font-semibold text-white cursor-pointer"
        >
          {copied ? (
            <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
          ) : (
            <Copy className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
          )}
          <span className="hidden sm:inline">{copied ? 'Copied!' : 'Copy Share Link'}</span>
        </button>
        <button
          type="button"
          onClick={onClear}
          aria-label="Clear shortlist"
          className="inline-flex items-center justify-center p-1.5 rounded-lg border border-[#343D44] text-[#9AA3A8] hover:text-rose-300 hover:border-rose-500/40 cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
};
