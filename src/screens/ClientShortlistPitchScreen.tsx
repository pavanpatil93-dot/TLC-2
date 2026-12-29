import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  Loader2,
  MapPin,
  Sparkles,
  Star,
} from 'lucide-react';
import { applyPageSeoMeta } from '../utils/seoMeta.ts';

export interface PitchPropertyCard {
  id: string;
  propertyCode: string;
  projectName: string;
  microMarket: string;
  propertyType: string;
  transactionLabel: string;
  isRental: boolean;
  carpetAreaSqFt: number;
  chargeableAreaSqFt: number;
  priceLabel: string;
  psfLabel: string;
  depositLabel: string;
  furnishing: string;
  workstationsCabinsLabel: string;
  parkingLabel: string;
  possessionLabel: string;
  heroImageUrl: string;
  isFallbackImage: boolean;
  href: string;
}

export interface ClientShortlistPitchPayload {
  slug: string;
  clientName: string;
  companyName: string | null;
  advisorNote: string | null;
  advisorContact: string;
  selectedPropertyIds: string[];
  expiresAt: string;
  viewCount: number;
  lastViewedAt: string | null;
  properties: PitchPropertyCard[];
}

export interface ClientShortlistPitchScreenProps {
  slug?: string;
  initialShortlist?: ClientShortlistPitchPayload | null;
}

function resolveSlug(propSlug?: string): string {
  if (propSlug && propSlug.trim()) return propSlug.trim().toLowerCase();
  if (typeof window === 'undefined' || !window.location?.pathname) return '';
  const m = window.location.pathname.match(/^\/shortlist\/([a-z0-9]+)/i);
  return m ? m[1].toLowerCase() : '';
}

export const ClientShortlistPitchScreen: React.FC<ClientShortlistPitchScreenProps> = ({
  slug: propSlug,
  initialShortlist = null,
}) => {
  const slug = resolveSlug(propSlug);
  const [shortlist, setShortlist] = useState<ClientShortlistPitchPayload | null>(initialShortlist);
  const [loading, setLoading] = useState(!initialShortlist);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>(
    initialShortlist?.selectedPropertyIds || []
  );
  const [visitBusyId, setVisitBusyId] = useState<string | null>(null);
  const [visitTags, setVisitTags] = useState<Record<string, string>>({});
  const [phoneInput, setPhoneInput] = useState('');
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    applyPageSeoMeta({
      title: shortlist
        ? `Curated Shortlist for ${shortlist.clientName} | The Leasing Company`
        : 'Executive Client Shortlist | The Leasing Company',
      description: 'Private commercial property comparison pitch prepared by The Leasing Company, Pune.',
      canonicalUrl: `https://www.theleasingcompany.in/shortlist/${encodeURIComponent(slug)}`,
      noindex: true,
    });
  }, [shortlist, slug]);

  useEffect(() => {
    if (initialShortlist || !slug || typeof fetch !== 'function') {
      if (!slug) setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    setErrorMsg(null);
    fetch(`/api/client-shortlists/${encodeURIComponent(slug)}`, {
      cache: 'no-store',
    })
      .then(async (res) => {
        const json = (await res.json()) as {
          ok?: boolean;
          message?: string;
          shortlist?: ClientShortlistPitchPayload;
        };
        if (!active) return;
        if (!res.ok || !json.ok || !json.shortlist) {
          setErrorMsg(json.message || 'This shortlist link is unavailable or has expired.');
          return;
        }
        setShortlist(json.shortlist);
        setSelectedIds(json.shortlist.selectedPropertyIds || []);
      })
      .catch(() => {
        if (active) setErrorMsg('Unable to load shortlist. Please try again.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug, initialShortlist]);

  const handleToggleSelected = async (propertyId: string) => {
    if (!slug) return;
    setSelectedIds((prev) =>
      prev.includes(propertyId) ? prev.filter((id) => id !== propertyId) : [...prev, propertyId]
    );
    try {
      const res = await fetch(`/api/client-shortlists/${encodeURIComponent(slug)}/interest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'toggle_selected', propertyId }),
      });
      const json = (await res.json()) as { ok?: boolean; selectedPropertyIds?: string[] };
      if (json.ok && Array.isArray(json.selectedPropertyIds)) {
        setSelectedIds(json.selectedPropertyIds);
      }
    } catch {
      // keep optimistic toggle
    }
  };

  const handleRequestVisit = async (card: PitchPropertyCard) => {
    if (!slug) return;
    setVisitBusyId(card.id);
    setToastMsg(null);
    try {
      const res = await fetch(`/api/client-shortlists/${encodeURIComponent(slug)}/interest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'request_visit',
          propertyId: card.id,
          propertyName: card.projectName,
          microMarket: card.microMarket,
          phone: phoneInput.trim(),
        }),
      });
      const json = (await res.json()) as { ok?: boolean; tlcTag?: string; message?: string };
      if (json.ok) {
        setVisitTags((prev) => ({ ...prev, [card.id]: json.tlcTag || 'REQUESTED' }));
        setToastMsg(`Site visit requested for ${card.projectName} (${json.tlcTag || 'Logged'}).`);
      } else {
        setToastMsg(json.message || 'Could not log visit request.');
      }
    } catch {
      setToastMsg('Could not reach The Leasing Company right now. Please try again.');
    } finally {
      setVisitBusyId(null);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#121212] text-[#F5F5F2]">
        <div className="flex items-center gap-2.5 text-sm text-[#D4AF37]">
          <Loader2 className="h-5 w-5 animate-spin" />
          Loading your curated shortlist...
        </div>
      </div>
    );
  }

  if (errorMsg || !shortlist) {
    return (
      <div className="min-h-screen bg-[#121212] px-4 py-16 text-[#F5F5F2]">
        <div className="mx-auto max-w-lg rounded-2xl border border-[#2C2C2C] bg-[#181818] p-8 text-center space-y-4">
          <Building2 className="mx-auto h-10 w-10 text-[#D4AF37]" />
          <h1 className="text-xl font-bold text-white">Shortlist Unavailable</h1>
          <p className="text-xs sm:text-sm text-[#B5B5B5]">
            {errorMsg || 'This executive comparison pitch link could not be found.'}
          </p>
          <a
            href="/properties"
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[#D4AF37] px-4 py-2 text-xs font-bold text-[#121212] hover:bg-[#E5C158]"
          >
            Browse Pune Commercial Spaces
            <ArrowRight className="h-3.5 w-3.5" />
          </a>
        </div>
      </div>
    );
  }

  const cards = shortlist.properties;
  const rows: Array<{ label: string; render: (c: PitchPropertyCard) => string }> = [
    { label: 'Micro-Market', render: (c) => c.microMarket },
    { label: 'Transaction', render: (c) => c.transactionLabel },
    { label: 'Carpet Area', render: (c) => (c.carpetAreaSqFt > 0 ? `${c.carpetAreaSqFt.toLocaleString('en-IN')} sq. ft.` : '—') },
    { label: 'Chargeable Area', render: (c) => (c.chargeableAreaSqFt > 0 ? `${c.chargeableAreaSqFt.toLocaleString('en-IN')} sq. ft.` : '—') },
    { label: 'Rent / Price', render: (c) => c.priceLabel },
    { label: 'Calculated PSF', render: (c) => c.psfLabel },
    { label: 'Security Deposit', render: (c) => c.depositLabel },
    { label: 'Furnishing Status', render: (c) => c.furnishing },
    { label: 'Workstations / Cabins', render: (c) => c.workstationsCabinsLabel },
    { label: 'Parking Slots', render: (c) => c.parkingLabel },
    { label: 'Possession Status', render: (c) => c.possessionLabel },
  ];

  return (
    <div className="min-h-screen bg-[#121212] px-4 py-8 text-white sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl space-y-8">
        {/* Executive Brand Header */}
        <header className="rounded-2xl border border-[#2D2A22] bg-black p-6 sm:p-8 shadow-[0_16px_40px_rgba(0,0,0,0.45)]">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="space-y-1.5">
              <p className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.24em] text-[#D4AF37]">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                The Leasing Company · Pune Commercial Advisory
              </p>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
                Executive Shortlist for {shortlist.clientName}
                {shortlist.companyName ? ` · ${shortlist.companyName}` : ''}
              </h1>
              {shortlist.advisorNote && (
                <p className="max-w-3xl text-xs sm:text-sm text-[#CFCFCF] leading-relaxed">
                  {shortlist.advisorNote}
                </p>
              )}
            </div>

            <div className="w-full max-w-xs space-y-1.5">
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#D4AF37]">
                Your Mobile (for instant visit coordination)
              </label>
              <input
                type="tel"
                inputMode="numeric"
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                placeholder="Optional 10-digit mobile"
                className="min-h-9 w-full rounded-lg border border-[#333333] bg-[#121212] px-3 text-xs text-white placeholder-[#777777] focus:border-[#D4AF37] focus:outline-none"
              />
            </div>
          </div>

          {toastMsg && (
            <div className="mt-4 flex items-center gap-2 rounded-lg border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-3.5 py-2 text-xs font-semibold text-[#F0D475]">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{toastMsg}</span>
            </div>
          )}
        </header>

        {/* Mobile Swipeable Cards */}
        <section className="space-y-3 lg:hidden">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#A5A5A5]">
            Swipe to compare {cards.length} curated options
          </p>
          <div className="-mx-1 flex snap-x snap-mandatory gap-4 overflow-x-auto px-1 pb-2">
            {cards.map((card) => {
              const isSel = selectedIds.includes(card.id);
              const tag = visitTags[card.id];
              return (
                <article
                  key={card.id}
                  className="flex w-[86vw] max-w-[340px] shrink-0 snap-start flex-col overflow-hidden rounded-2xl border border-[#2C2C2C] bg-[#181818]"
                >
                  <div className="relative aspect-[16/10] w-full bg-black">
                    <img
                      src={card.heroImageUrl}
                      alt={card.projectName}
                      className="h-full w-full object-cover"
                    />
                    <span className="absolute left-3 top-3 rounded-full border border-[#D4AF37]/60 bg-black/85 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#D4AF37]">
                      {card.transactionLabel}
                    </span>
                  </div>
                  <div className="flex flex-1 flex-col gap-3 p-4">
                    <div>
                      <h2 className="text-base font-bold text-white">{card.projectName}</h2>
                      <p className="mt-0.5 flex items-center gap-1 text-xs text-[#B5B5B5]">
                        <MapPin className="h-3 w-3 text-[#D4AF37]" />
                        {card.microMarket}
                      </p>
                    </div>
                    <dl className="grid grid-cols-2 gap-2 text-[11px]">
                      {rows.slice(2).map((row) => (
                        <div key={row.label} className="rounded-lg bg-[#121212] px-2.5 py-2">
                          <dt className="text-[#8E8E8E]">{row.label}</dt>
                          <dd className="mt-0.5 font-semibold text-white">{row.render(card)}</dd>
                        </div>
                      ))}
                    </dl>
                    <div className="mt-auto grid grid-cols-2 gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => handleToggleSelected(card.id)}
                        className={`min-h-10 rounded-lg border px-2.5 text-[11px] font-bold inline-flex items-center justify-center gap-1 ${
                          isSel
                            ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-[#F0D475]'
                            : 'border-[#333333] bg-[#121212] text-[#D4D4D4]'
                        }`}
                      >
                        <Star className={`h-3.5 w-3.5 ${isSel ? 'fill-[#D4AF37] text-[#D4AF37]' : ''}`} />
                        {isSel ? 'Selected' : 'Shortlist'}
                      </button>
                      <button
                        type="button"
                        disabled={visitBusyId === card.id || Boolean(tag)}
                        onClick={() => handleRequestVisit(card)}
                        className="min-h-10 rounded-lg bg-[#D4AF37] px-2.5 text-[11px] font-bold text-[#121212] inline-flex items-center justify-center gap-1 disabled:opacity-75"
                      >
                        {tag ? <Check className="h-3.5 w-3.5" /> : <Calendar className="h-3.5 w-3.5" />}
                        {tag ? 'Requested' : 'Site Visit'}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {/* Desktop Executive Side-by-Side Comparison Table */}
        <section className="hidden lg:block overflow-x-auto rounded-2xl border border-[#2C2C2C] bg-[#181818] shadow-[0_16px_40px_rgba(0,0,0,0.4)]">
          <table className="w-full min-w-[820px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#2C2C2C] bg-black">
                <th className="w-48 p-4 text-[11px] font-bold uppercase tracking-wider text-[#D4AF37]">
                  Specification
                </th>
                {cards.map((card) => (
                  <th key={card.id} className="p-4 align-top">
                    <div className="space-y-2.5">
                      <div className="overflow-hidden rounded-xl border border-[#2C2C2C] aspect-[16/10] bg-[#121212]">
                        <img
                          src={card.heroImageUrl}
                          alt={card.projectName}
                          className="h-full w-full object-cover"
                        />
                      </div>
                      <a
                        href={card.href}
                        className="block text-sm font-bold text-white hover:text-[#D4AF37]"
                      >
                        {card.projectName}
                      </a>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.label} className="border-b border-[#242424] last:border-b-0">
                  <th className="bg-[#141414] p-3.5 font-semibold text-[#A5A5A5]">
                    {row.label}
                  </th>
                  {cards.map((card) => (
                    <td key={card.id} className="p-3.5 font-semibold text-white">
                      {row.render(card)}
                    </td>
                  ))}
                </tr>
              ))}
              <tr className="bg-[#141414]">
                <th className="p-4 font-semibold text-[#D4AF37]">Next Step</th>
                {cards.map((card) => {
                  const isSel = selectedIds.includes(card.id);
                  const tag = visitTags[card.id];
                  return (
                    <td key={card.id} className="p-4">
                      <div className="flex flex-col gap-2">
                        <button
                          type="button"
                          onClick={() => handleToggleSelected(card.id)}
                          className={`min-h-9 w-full rounded-lg border px-3 text-[11px] font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
                            isSel
                              ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-[#F0D475]'
                              : 'border-[#333333] bg-[#121212] text-[#D4D4D4] hover:border-[#D4AF37]/60'
                          }`}
                        >
                          <Star className={`h-3.5 w-3.5 ${isSel ? 'fill-[#D4AF37] text-[#D4AF37]' : ''}`} />
                          {isSel ? 'Shortlist Selected' : 'Shortlist Selected?'}
                        </button>
                        <button
                          type="button"
                          disabled={visitBusyId === card.id || Boolean(tag)}
                          onClick={() => handleRequestVisit(card)}
                          className="min-h-9 w-full rounded-lg bg-[#D4AF37] px-3 text-[11px] font-bold text-[#121212] inline-flex items-center justify-center gap-1.5 hover:bg-[#E5C158] disabled:opacity-75"
                        >
                          {tag ? <Check className="h-3.5 w-3.5" /> : <Calendar className="h-3.5 w-3.5" />}
                          {tag ? `Visit Requested (${tag})` : 'Request Site Visit'}
                        </button>
                      </div>
                    </td>
                  );
                })}
              </tr>
            </tbody>
          </table>
        </section>

        <footer className="rounded-xl border border-[#2C2C2C] bg-black px-5 py-4 text-center text-xs text-[#A5A5A5]">
          All inquiries, negotiations, and site visits are coordinated exclusively by{' '}
          <strong className="text-[#D4AF37]">{shortlist.advisorContact}</strong>. Private owner and
          internal unit details remain strictly protected.
        </footer>
      </div>
    </div>
  );
};

export default ClientShortlistPitchScreen;
