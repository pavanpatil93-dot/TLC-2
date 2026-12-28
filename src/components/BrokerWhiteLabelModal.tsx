import React, { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Lock, MessageCircle, Share2, X } from 'lucide-react';
import {
  buildCoBrokeShareUrl,
  buildWhiteLabelBrokerPitch,
  loadBrokerProfile,
  saveBrokerProfile,
  type BrokerShareProjectInput,
  type BrokerSharePropertyInput,
  type BrokerWhiteLabelProfile,
} from '../utils/brokerCoBrokeShare';

export interface BrokerWhiteLabelModalProps {
  open: boolean;
  property: BrokerSharePropertyInput;
  project?: BrokerShareProjectInput | null;
  canonicalUrl: string;
  onClose: () => void;
}

export const BrokerWhiteLabelModal: React.FC<BrokerWhiteLabelModalProps> = ({
  open,
  property,
  project,
  canonicalUrl,
  onClose,
}) => {
  const [profile, setProfile] = useState<BrokerWhiteLabelProfile>({
    brokerName: '',
    firmName: '',
    brokerPhone: '',
  });
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open || typeof window === 'undefined') return;
    setProfile(loadBrokerProfile());
  }, [open]);

  const updateField = (key: keyof BrokerWhiteLabelProfile, value: string) => {
    const next = { ...profile, [key]: value };
    setProfile(next);
    saveBrokerProfile(next);
  };

  const shareUrl = useMemo(
    () => buildCoBrokeShareUrl(canonicalUrl, profile.firmName || profile.brokerName),
    [canonicalUrl, profile.firmName, profile.brokerName]
  );

  const pitchText = useMemo(
    () => buildWhiteLabelBrokerPitch(property, project, profile, { shareUrl }),
    [property, project, profile, shareUrl]
  );

  const waHref = `https://wa.me/?text=${encodeURIComponent(pitchText)}`;

  const handleCopy = async () => {
    if (typeof navigator === 'undefined' || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(pitchText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* ignore clipboard error */
    }
  };

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Broker White-Label Share"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
    >
      <div className="w-full max-w-lg rounded-2xl bg-[#0F1115] border border-[#D4AF37]/40 text-[#F5F5F2] shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#272E34] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Share2 className="w-4 h-4 text-[#D4AF37]" aria-hidden="true" />
            <h2 className="text-sm font-bold text-white">Broker Share (White-Label)</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close white-label share modal"
            className="p-1.5 rounded-lg text-[#9AA3A8] hover:text-white hover:bg-[#1C2127] cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
          <div className="rounded-xl bg-[#171C20] border border-[#D4AF37]/30 px-3 py-2 flex items-center gap-2 text-[11px] text-[#D5DCE0]">
            <Lock className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" aria-hidden="true" />
            <span>
              <strong className="text-[#D4AF37]">Vault Protected:</strong> Owner contacts &amp; exact unit numbers are strictly stripped for safe co-broking.
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              type="text"
              value={profile.brokerName || ''}
              onChange={(e) => updateField('brokerName', e.target.value)}
              placeholder="Your Name (optional)"
              className="rounded-lg border border-[#2F373D] bg-[#171C20] px-3 py-2 text-xs text-white placeholder-[#646D72] focus:outline-none focus:border-[#D4AF37]"
            />
            <input
              type="text"
              value={profile.firmName || ''}
              onChange={(e) => updateField('firmName', e.target.value)}
              placeholder="Agency / Firm"
              className="rounded-lg border border-[#2F373D] bg-[#171C20] px-3 py-2 text-xs text-white placeholder-[#646D72] focus:outline-none focus:border-[#D4AF37]"
            />
            <input
              type="tel"
              value={profile.brokerPhone || ''}
              onChange={(e) => updateField('brokerPhone', e.target.value)}
              placeholder="Your Mobile"
              className="rounded-lg border border-[#2F373D] bg-[#171C20] px-3 py-2 text-xs text-white placeholder-[#646D72] focus:outline-none focus:border-[#D4AF37]"
            />
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#9AA3A8]">
              Live Client Pitch Preview
            </div>
            <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed rounded-xl bg-[#171C20] border border-[#272E34] p-3.5 text-[#E5E9EC]">
              {pitchText}
            </pre>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex items-center gap-1.5 min-h-10 px-4 rounded-xl border border-[#343D44] bg-[#171C20] hover:border-[#D4AF37] text-xs font-semibold text-white cursor-pointer"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
              )}
              <span>{copied ? 'Copied!' : 'Copy White-Label Pitch'}</span>
            </button>
            <a
              href={waHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 min-h-10 px-4 rounded-xl bg-[#25D366] hover:bg-[#1EBE5B] text-white text-xs font-bold"
            >
              <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Share on WhatsApp</span>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
