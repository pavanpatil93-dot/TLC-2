import React, { useMemo, useState } from 'react';
import { Check, Copy, Link2, Loader2, Share2, X } from 'lucide-react';
import { useTlcStore } from '../store/useTlcStore.ts';
import { tlcApi } from '../lib/apiClient.ts';

interface ClientShortlistBuilderModalProps {
  open: boolean;
  onClose: () => void;
  initialSelectedIds?: string[];
}

export const ClientShortlistBuilderModal: React.FC<ClientShortlistBuilderModalProps> = ({
  open,
  onClose,
  initialSelectedIds = [],
}) => {
  const { properties } = useTlcStore();
  const [selectedIds, setSelectedIds] = useState<string[]>(initialSelectedIds.slice(0, 6));
  const [clientName, setClientName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [advisorNote, setAdvisorNote] = useState('');
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [created, setCreated] = useState<{
    shareUrl: string;
    whatsappPitch: string;
    slug: string;
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState<'link' | 'wa' | null>(null);

  const candidates = useMemo(() => {
    const q = search.trim().toLowerCase();
    return properties
      .filter((p) => p.portfolio === 'Commercial')
      .filter((p) => {
        if (!q) return true;
        return `${p.projectName || ''} ${p.location || ''} ${p.propertyCode || ''}`
          .toLowerCase()
          .includes(q);
      })
      .slice(0, 40);
  }, [properties, search]);

  if (!open) return null;

  const toggleId = (id: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 6) return prev;
      return [...prev, id];
    });
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (clientName.trim().length < 2) {
      setErrorMsg('Enter a client name (at least 2 characters).');
      return;
    }
    if (selectedIds.length < 2 || selectedIds.length > 6) {
      setErrorMsg('Select between 2 and 6 commercial properties.');
      return;
    }

    setBusy(true);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      const maybeToken = (tlcApi as unknown as { getAccessToken?: () => string | null }).getAccessToken?.();
      if (maybeToken) headers.Authorization = `Bearer ${maybeToken}`;
      const res = await fetch('/api/client-shortlists', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({
          clientName: clientName.trim(),
          companyName: companyName.trim() || undefined,
          propertyIds: selectedIds,
          advisorNote: advisorNote.trim() || undefined,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        message?: string;
        shortlist?: { slug: string; shareUrl: string; whatsappPitch: string };
      };
      if (!res.ok || !json.ok || !json.shortlist) {
        setErrorMsg(json.message || 'Could not generate shortlist link.');
        return;
      }
      setCreated(json.shortlist);
    } catch {
      setErrorMsg('Network error generating client shortlist link.');
    } finally {
      setBusy(false);
    }
  };

  const copyText = async (text: string, key: 'link' | 'wa') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // ignore clipboard fallback
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Generate Client Shortlist Link"
      className="fixed inset-0 z-[90] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
    >
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#2C2C2C] bg-[#121212] p-5 sm:p-6 text-white shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-[#262626] pb-3">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#D4AF37]">
              TLC Executive Pitch Builder
            </p>
            <h2 className="mt-0.5 text-lg font-bold">Generate Client Shortlist Link</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1.5 text-[#A5A5A5] hover:bg-[#1E1E1E] hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {created ? (
          <div className="mt-5 space-y-4">
            <div className="rounded-xl border border-[#D4AF37]/40 bg-[#181818] p-4 space-y-2">
              <p className="text-xs font-semibold text-[#D4AF37]">Shareable Pitch Link Ready</p>
              <a
                href={created.shareUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="block break-all text-sm font-bold text-white underline"
              >
                {created.shareUrl}
              </a>
            </div>
            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={() => copyText(created.shareUrl, 'link')}
                className="min-h-10 flex-1 rounded-lg border border-[#333333] bg-[#181818] px-4 text-xs font-bold text-white inline-flex items-center justify-center gap-1.5 hover:border-[#D4AF37]"
              >
                {copiedKey === 'link' ? <Check className="h-4 w-4 text-[#D4AF37]" /> : <Link2 className="h-4 w-4" />}
                {copiedKey === 'link' ? 'Link Copied' : 'Copy Link'}
              </button>
              <button
                type="button"
                onClick={() => copyText(created.whatsappPitch, 'wa')}
                className="min-h-10 flex-1 rounded-lg bg-[#D4AF37] px-4 text-xs font-bold text-[#121212] inline-flex items-center justify-center gap-1.5 hover:bg-[#E5C158]"
              >
                {copiedKey === 'wa' ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                {copiedKey === 'wa' ? 'Pitch Copied!' : 'Copy WhatsApp Pitch'}
              </button>
            </div>
            <pre className="whitespace-pre-wrap rounded-xl border border-[#262626] bg-black p-3.5 text-[11px] text-[#CFCFCF]">
              {created.whatsappPitch}
            </pre>
          </div>
        ) : (
          <form onSubmit={handleGenerate} className="mt-4 space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <input
                type="text"
                placeholder="Client Name *"
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                className="min-h-10 w-full rounded-lg border border-[#333333] bg-[#181818] px-3 text-xs text-white placeholder-[#777777] focus:border-[#D4AF37] focus:outline-none"
              />
              <input
                type="text"
                placeholder="Company Name (Optional)"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                className="min-h-10 w-full rounded-lg border border-[#333333] bg-[#181818] px-3 text-xs text-white placeholder-[#777777] focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <textarea
              rows={2}
              placeholder="Optional advisor note (Default contact: The Leasing Company, Pune)"
              value={advisorNote}
              onChange={(e) => setAdvisorNote(e.target.value)}
              className="w-full rounded-lg border border-[#333333] bg-[#181818] px-3 py-2 text-xs text-white placeholder-[#777777] focus:border-[#D4AF37] focus:outline-none"
            />

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#D4AF37]">
                  Select 2–6 Properties ({selectedIds.length}/6 selected)
                </span>
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter building or locality..."
                  className="min-h-8 w-48 rounded-md border border-[#333333] bg-[#181818] px-2.5 text-[11px] text-white placeholder-[#777777] focus:border-[#D4AF37] focus:outline-none"
                />
              </div>

              <div className="max-h-56 space-y-1.5 overflow-y-auto rounded-xl border border-[#262626] bg-[#181818] p-2">
                {candidates.map((p) => {
                  const checked = selectedIds.includes(p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => toggleId(p.id)}
                      className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
                        checked
                          ? 'border-[#D4AF37] bg-[#D4AF37]/10 text-white'
                          : 'border-transparent bg-[#121212] text-[#CFCFCF] hover:border-[#333333]'
                      }`}
                    >
                      <span className="truncate font-semibold">
                        {p.projectName || p.propertyType} · {p.location}
                      </span>
                      <span className="ml-2 shrink-0 text-[10px] font-bold text-[#D4AF37]">
                        {checked ? 'Selected' : p.propertyCode}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {errorMsg && <p className="text-xs font-medium text-red-400">{errorMsg}</p>}

            <button
              type="submit"
              disabled={busy}
              className="min-h-11 w-full rounded-lg bg-[#D4AF37] px-4 text-xs font-bold text-[#121212] inline-flex items-center justify-center gap-2 hover:bg-[#E5C158] disabled:opacity-60"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Share2 className="h-4 w-4" />}
              Generate Client Shortlist Link
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
