import React, { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, ShieldCheck, X } from 'lucide-react';
import { AreaRateBasis, PropertyItem } from '../types/tlc';
import {
  buildWhatsAppUrl,
  formatPropertyForWhatsApp,
  formatShortlistForWhatsApp,
} from '../utils/whatsapp';
import { useTlcStore } from '../store/useTlcStore';

interface WhatsAppShareModalProps {
  open: boolean;
  properties: PropertyItem[];
  areaBasis?: AreaRateBasis;
  onClose: () => void;
}

export const WhatsAppShareModal: React.FC<WhatsAppShareModalProps> = ({
  open,
  properties,
  areaBasis = AreaRateBasis.CARPET,
  onClose,
}) => {
  const { notify } = useTlcStore();
  const [text, setText] = useState('');
  const [recipientPhone, setRecipientPhone] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open || !properties.length) return;
    if (properties.length === 1) {
      setText(formatPropertyForWhatsApp(properties[0], { areaBasis }));
    } else {
      setText(formatShortlistForWhatsApp(properties, areaBasis));
    }
    setCopied(false);
  }, [open, properties, areaBasis]);

  if (!open || !properties.length) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      notify('Privacy-safe WhatsApp message copied to clipboard', 'success');
    } catch {
      notify('Copy blocked by browser — select text manually.', 'warning');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print">
      <div className="fixed inset-0 bg-black/45" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 w-full max-w-lg rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-6 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-[#ECE9E3] dark:border-[#252C32]">
          <div>
            <h2 className="text-base font-bold">Executive WhatsApp Share</h2>
            <p className="text-xs text-[#646D72] dark:text-[#9AA3A8] flex items-center gap-1 mt-0.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[#16A34A]" />
              Owner contacts, unit numbers &amp; internal remarks stripped automatically
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share dialog"
            className="p-1.5 rounded-lg hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div>
          <label className="block text-xs font-medium mb-1">
            Client WhatsApp Number (optional)
          </label>
          <input
            type="tel"
            placeholder="e.g. 9822145670"
            value={recipientPhone}
            onChange={(e) => setRecipientPhone(e.target.value)}
            className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 text-xs font-mono-num"
          />
        </div>

        <div>
          <label className="block text-xs font-medium mb-1">Preview Message</label>
          <textarea
            rows={11}
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] p-3 text-xs leading-relaxed font-mono"
          />
        </div>

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-medium hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-[#16A34A]" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Copied' : 'Copy Message'}</span>
          </button>
          <a
            href={buildWhatsAppUrl(text, recipientPhone)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Open WhatsApp</span>
          </a>
        </div>
      </div>
    </div>
  );
};
