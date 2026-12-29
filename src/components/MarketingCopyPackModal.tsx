import React, { useEffect, useState } from 'react';
import { Check, Copy, Lock, Megaphone, X } from 'lucide-react';
import type { MarketingCopyPack } from '../utils/marketingCopyPack';

export type MarketingChannel = 'linkedin' | 'instagram' | 'whatsappBroadcast' | 'youtubeDescription';

export interface MarketingCopyPackModalProps {
  open: boolean;
  title: string;
  pack: MarketingCopyPack;
  onClose: () => void;
}

const CHANNEL_TABS: Array<{ id: MarketingChannel; label: string }> = [
  { id: 'linkedin', label: 'LinkedIn' },
  { id: 'instagram', label: 'Instagram' },
  { id: 'whatsappBroadcast', label: 'WhatsApp' },
  { id: 'youtubeDescription', label: 'YouTube' },
];

export const MarketingCopyPackModal: React.FC<MarketingCopyPackModalProps> = ({
  open,
  title,
  pack,
  onClose,
}) => {
  const [channel, setChannel] = useState<MarketingChannel>('linkedin');
  const [drafts, setDrafts] = useState<MarketingCopyPack>(pack);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setDrafts(pack);
    setCopied(false);
  }, [pack, open]);

  if (!open) return null;

  const activeText = drafts[channel] ?? '';

  const handleCopy = async () => {
    if (typeof navigator === 'undefined' || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(activeText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* ignore clipboard error */
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Marketing Copy Pack"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
    >
      <div className="w-full max-w-2xl rounded-2xl bg-[#0F1115] border border-[#D4AF37]/40 text-[#F5F5F2] shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#272E34] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <Megaphone className="w-4 h-4 text-[#D4AF37] shrink-0" aria-hidden="true" />
              <span className="truncate">Marketing Copy Pack</span>
            </div>
            <div className="text-[11px] text-[#9AA3A8] truncate mt-0.5">{title}</div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close marketing copy pack modal"
            className="p-1.5 rounded-lg text-[#9AA3A8] hover:text-white hover:bg-[#1C2127] cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div role="tablist" aria-label="Distribution channels" className="inline-flex p-1 rounded-xl bg-[#171C20] border border-[#272E34] gap-1">
              {CHANNEL_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={channel === tab.id}
                  onClick={() => {
                    setChannel(tab.id);
                    setCopied(false);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    channel === tab.id
                      ? 'bg-[#D4AF37] text-[#0F1115]'
                      : 'text-[#B4BDC2] hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <span className="inline-flex items-center gap-1 text-[11px] text-[#9AA3A8]">
              <Lock className="w-3 h-3 text-[#D4AF37]" aria-hidden="true" />
              <span>Vault-Safe Copy</span>
            </span>
          </div>

          <textarea
            rows={11}
            value={activeText}
            onChange={(e) =>
              setDrafts((prev) => ({
                ...prev,
                [channel]: e.target.value,
              }))
            }
            aria-label={`${channel} copy preview`}
            className="w-full rounded-xl border border-[#2F373D] bg-[#171C20] p-3.5 text-xs leading-relaxed text-[#E5E9EC] font-sans focus:outline-none focus:border-[#D4AF37]"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-[11px] font-mono text-[#9AA3A8]">
              {activeText.length} characters
            </span>
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex items-center gap-1.5 min-h-10 px-5 rounded-xl bg-[#D4AF37] hover:bg-[#C5A028] text-[#0F1115] text-xs font-bold cursor-pointer"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{copied ? 'Copied!' : 'Copy Post'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
