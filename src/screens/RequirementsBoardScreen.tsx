import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Clock,
  Loader2,
  MapPin,
  Maximize2,
  Plus,
  Send,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { useTlcStore } from '../store/useTlcStore.ts';
import { tlcApi } from '../lib/apiClient.ts';
import { applyPageSeoMeta } from '../utils/seoMeta.ts';

export interface PublicRequirementItem {
  id: string;
  reqCode: string;
  transactionType: 'Lease' | 'Sale' | 'Pre-Leased';
  propertyType: 'Office' | 'Shop' | 'Showroom' | 'Warehouse' | 'Industrial';
  microMarkets: string[];
  carpetAreaBand: string;
  furnishing: string | null;
  workstationsCabins: string | null;
  budgetRangeInr: string;
  moveInTimeline: string;
  publicNotes: string | null;
  status: 'pending_review' | 'active' | 'closed';
  pitchCount: number;
  createdAt: string;
}

interface AdminRequirementItem {
  id: string;
  req_code: string;
  transaction_type: 'Lease' | 'Sale' | 'Pre-Leased';
  property_type: 'Office' | 'Shop' | 'Showroom' | 'Warehouse' | 'Industrial';
  micro_markets: string[];
  carpet_area_band: string;
  furnishing: string | null;
  workstations_cabins: string | null;
  budget_range_inr: string;
  move_in_timeline: string;
  public_notes: string | null;
  status: 'pending_review' | 'active' | 'closed';
  client_name: string | null;
  company_name: string | null;
  client_phone: string | null;
  client_email: string | null;
  pitches: Array<{
    id: string;
    submitter_name: string;
    submitter_phone: string;
    submitter_role: string;
    project_name: string;
    micro_market: string;
    carpet_area_sqft: string | null;
    asking_price_or_rent: string | null;
    availability_note: string | null;
    created_at: string;
  }>;
}

export interface RequirementsBoardScreenProps {
  initialRequirements?: PublicRequirementItem[];
}

const MICRO_MARKETS = [
  'All',
  'Kharadi',
  'Baner',
  'Viman Nagar',
  'Hinjewadi',
  'Wakad',
  'Hadapsar',
  'Balewadi',
  'Magarpatta',
] as const;

const TX_TYPES = ['All', 'Lease', 'Sale', 'Pre-Leased'] as const;
const PROP_TYPES = ['All', 'Office', 'Shop', 'Showroom', 'Warehouse', 'Industrial'] as const;

function getAuthHeaders(): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const token = (tlcApi as unknown as { getAccessToken?: () => string | null }).getAccessToken?.();
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

export const RequirementsBoardScreen: React.FC<RequirementsBoardScreenProps> = ({
  initialRequirements = [],
}) => {
  const { isStaffSession, properties } = useTlcStore();
  const [activeTab, setActiveTab] = useState<'board' | 'admin'>('board');
  const [items, setItems] = useState<PublicRequirementItem[]>(initialRequirements);
  const [loading, setLoading] = useState(initialRequirements.length === 0);
  const [microFilter, setMicroFilter] = useState<string>('All');
  const [txFilter, setTxFilter] = useState<string>('All');
  const [typeFilter, setTypeFilter] = useState<string>('All');

  // Pitch modal state
  const [pitchTarget, setPitchTarget] = useState<PublicRequirementItem | null>(null);
  const [pitchForm, setPitchForm] = useState({
    submitterName: '',
    submitterPhone: '',
    submitterRole: 'Authorized Broker',
    projectName: '',
    microMarket: '',
    carpetAreaSqft: '',
    askingPriceOrRent: '',
    existingListingId: '',
    availabilityNote: '',
  });
  const [pitchBusy, setPitchBusy] = useState(false);
  const [pitchMsg, setPitchMsg] = useState<string | null>(null);

  // Submit Requirement modal state
  const [submitOpen, setSubmitOpen] = useState(false);
  const [reqForm, setReqForm] = useState({
    transactionType: 'Lease',
    propertyType: 'Office',
    microMarkets: 'Kharadi',
    carpetAreaBand: '2,500–5,000 sq. ft.',
    furnishing: 'Furnished',
    workstationsCabins: '30–50 WS / 3 Cabins',
    budgetRangeInr: '₹2.5L – ₹4.5L / mo',
    moveInTimeline: '30 days',
    publicNotes: '',
    clientName: '',
    companyName: '',
    clientPhone: '',
    clientEmail: '',
  });
  const [reqBusy, setReqBusy] = useState(false);
  const [reqMsg, setReqMsg] = useState<string | null>(null);

  // Admin state
  const [adminItems, setAdminItems] = useState<AdminRequirementItem[]>([]);
  const [adminLoading, setAdminLoading] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    applyPageSeoMeta({
      title: 'Pune Commercial Reverse Requirement Board | The Leasing Company',
      description:
        'Anonymous live board of verified corporate commercial space requirements across Pune. Owners and brokers can pitch matching spaces directly to The Leasing Company.',
      canonicalUrl: 'https://www.theleasingcompany.in/requirements',
    });
  }, []);

  const loadBoard = useCallback(async () => {
    if (typeof fetch !== 'function') return;
    setLoading(true);
    try {
      const res = await fetch('/api/requirements');
      const json = (await res.json()) as { ok?: boolean; requirements?: PublicRequirementItem[] };
      if (json.ok && Array.isArray(json.requirements)) setItems(json.requirements);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadAdmin = useCallback(async () => {
    if (!isStaffSession || typeof fetch !== 'function') return;
    setAdminLoading(true);
    try {
      const res = await fetch('/api/admin/requirements', {
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      const json = (await res.json()) as { ok?: boolean; requirements?: AdminRequirementItem[] };
      if (json.ok && Array.isArray(json.requirements)) setAdminItems(json.requirements);
    } finally {
      setAdminLoading(false);
    }
  }, [isStaffSession]);

  useEffect(() => {
    if (initialRequirements.length === 0) void loadBoard();
  }, [initialRequirements.length, loadBoard]);

  useEffect(() => {
    if (activeTab === 'admin' && isStaffSession) void loadAdmin();
  }, [activeTab, isStaffSession, loadAdmin]);

  const filtered = useMemo(
    () =>
      items.filter((item) => {
        if (txFilter !== 'All' && item.transactionType !== txFilter) return false;
        if (typeFilter !== 'All' && item.propertyType !== typeFilter) return false;
        if (
          microFilter !== 'All' &&
          !item.microMarkets.some((m) => m.toLowerCase().includes(microFilter.toLowerCase()))
        ) {
          return false;
        }
        return true;
      }),
    [items, microFilter, txFilter, typeFilter]
  );

  const handlePitchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pitchTarget) return;
    setPitchBusy(true);
    setPitchMsg(null);
    try {
      const res = await fetch(`/api/requirements/${encodeURIComponent(pitchTarget.id)}/pitch`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(pitchForm),
      });
      const json = (await res.json()) as { ok?: boolean; message?: string };
      setPitchMsg(json.message || (json.ok ? 'Pitch submitted privately.' : 'Could not submit pitch.'));
      if (json.ok) {
        setPitchForm({
          submitterName: '',
          submitterPhone: '',
          submitterRole: 'Authorized Broker',
          projectName: '',
          microMarket: '',
          carpetAreaSqft: '',
          askingPriceOrRent: '',
          existingListingId: '',
          availabilityNote: '',
        });
        void loadBoard();
      }
    } finally {
      setPitchBusy(false);
    }
  };

  const handleReqSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setReqBusy(true);
    setReqMsg(null);
    try {
      const res = await fetch('/api/requirements/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(reqForm),
      });
      const json = (await res.json()) as { ok?: boolean; reqCode?: string; message?: string };
      setReqMsg(
        json.ok
          ? `Submitted as ${json.reqCode} (pending admin review). Your identity remains strictly confidential.`
          : json.message || 'Could not submit requirement.'
      );
    } finally {
      setReqBusy(false);
    }
  };

  const updateAdminStatus = async (id: string, status: 'active' | 'closed') => {
    await fetch(`/api/admin/requirements/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      credentials: 'include',
      headers: getAuthHeaders(),
      body: JSON.stringify({ status }),
    });
    void loadAdmin();
    void loadBoard();
  };

  const deleteAdminReq = async (id: string) => {
    await fetch(`/api/admin/requirements/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      credentials: 'include',
      headers: getAuthHeaders(),
    });
    void loadAdmin();
    void loadBoard();
  };

  return (
    <div className="min-h-screen bg-[#121212] px-4 py-8 text-white sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl space-y-6">
        {/* Executive Header */}
        <header className="rounded-2xl border border-[#2D2A22] bg-black p-6 sm:p-8 shadow-[0_16px_40px_rgba(0,0,0,0.45)]">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="space-y-1.5">
              <p className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.22em] text-[#D4AF37]">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                The Leasing Company · Anonymous Commercial Exchange
              </p>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
                Live Corporate Requirement Board — Pune
              </h1>
              <p className="max-w-2xl text-xs sm:text-sm text-[#CFCFCF]">
                Verified commercial space mandates with strict client anonymity. Landlords,
                developers, and brokers can pitch matching inventory privately directly to The
                Leasing Company desk.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setReqMsg(null);
                  setSubmitOpen(true);
                }}
                className="min-h-10 rounded-lg bg-[#D4AF37] px-4 text-xs font-bold text-[#121212] inline-flex items-center gap-1.5 hover:bg-[#E5C158]"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Submit Your Requirement
              </button>
              {isStaffSession && (
                <button
                  type="button"
                  onClick={() => setActiveTab((t) => (t === 'board' ? 'admin' : 'board'))}
                  className="min-h-10 rounded-lg border border-[#D4AF37]/50 bg-[#181818] px-4 text-xs font-bold text-[#E8C766] hover:bg-[#222222]"
                >
                  {activeTab === 'board' ? 'Admin Manage & Pitches' : 'Back to Public Board'}
                </button>
              )}
            </div>
          </div>
        </header>

        {activeTab === 'board' ? (
          <>
            {/* Filter Chips */}
            <div className="space-y-3 rounded-2xl border border-[#2C2C2C] bg-[#181818] p-4">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-[10px] font-bold uppercase tracking-wider text-[#D4AF37]">
                  Hub:
                </span>
                {MICRO_MARKETS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMicroFilter(m)}
                    className={`rounded-full px-3 py-1 text-[11px] font-semibold transition-colors ${
                      microFilter === m
                        ? 'bg-[#D4AF37] text-[#121212]'
                        : 'border border-[#333333] bg-[#121212] text-[#CFCFCF] hover:border-[#D4AF37]/60'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-4">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 text-[10px] font-bold uppercase tracking-wider text-[#D4AF37]">
                    Deal:
                  </span>
                  {TX_TYPES.map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTxFilter(t)}
                      className={`rounded-full px-3 py-1 text-[11px] font-semibold ${
                        txFilter === t
                          ? 'bg-[#D4AF37] text-[#121212]'
                          : 'border border-[#333333] bg-[#121212] text-[#CFCFCF]'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 text-[10px] font-bold uppercase tracking-wider text-[#D4AF37]">
                    Asset:
                  </span>
                  {PROP_TYPES.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setTypeFilter(p)}
                      className={`rounded-full px-3 py-1 text-[11px] font-semibold ${
                        typeFilter === p
                          ? 'bg-[#D4AF37] text-[#121212]'
                          : 'border border-[#333333] bg-[#121212] text-[#CFCFCF]'
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {loading ? (
              <div className="flex items-center justify-center py-16 text-sm text-[#D4AF37]">
                <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                Loading active requirements...
              </div>
            ) : filtered.length === 0 ? (
              <div className="rounded-2xl border border-[#2C2C2C] bg-[#181818] p-12 text-center space-y-2">
                <Building2 className="mx-auto h-8 w-8 text-[#D4AF37]" />
                <h2 className="text-base font-bold text-white">No matching active requirements</h2>
                <p className="text-xs text-[#A5A5A5]">
                  Adjust your filters or submit a new corporate requirement for admin review.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                {filtered.map((item) => (
                  <article
                    key={item.id}
                    className="flex flex-col rounded-2xl border border-[#2C2C2C] bg-[#181818] p-5 transition-colors hover:border-[#D4AF37]/60"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-[#D4AF37]">
                        {item.reqCode}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span className="rounded-full border border-[#D4AF37]/50 bg-[#D4AF37]/10 px-2.5 py-0.5 text-[10px] font-bold uppercase text-[#F0D475]">
                          {item.transactionType}
                        </span>
                        <span className="rounded-full border border-[#333333] bg-black px-2.5 py-0.5 text-[10px] font-semibold text-white">
                          {item.propertyType}
                        </span>
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs font-semibold text-white">
                      <MapPin className="h-3.5 w-3.5 text-[#D4AF37]" aria-hidden="true" />
                      <span>{item.microMarkets.join(', ')}</span>
                    </div>

                    <dl className="mt-4 grid grid-cols-2 gap-2 text-[11px]">
                      <div className="rounded-lg bg-[#121212] p-2.5">
                        <dt className="text-[#8E8E8E]">Carpet Area</dt>
                        <dd className="mt-0.5 flex items-center gap-1 font-semibold text-white">
                          <Maximize2 className="h-3 w-3 text-[#D4AF37]" />
                          {item.carpetAreaBand}
                        </dd>
                      </div>
                      <div className="rounded-lg bg-[#121212] p-2.5">
                        <dt className="text-[#8E8E8E]">Budget / Rent</dt>
                        <dd className="mt-0.5 font-semibold text-[#F0D475]">{item.budgetRangeInr}</dd>
                      </div>
                      <div className="rounded-lg bg-[#121212] p-2.5">
                        <dt className="text-[#8E8E8E]">Furnishing</dt>
                        <dd className="mt-0.5 font-semibold text-white">
                          {item.furnishing || 'Flexible'}
                        </dd>
                      </div>
                      <div className="rounded-lg bg-[#121212] p-2.5">
                        <dt className="text-[#8E8E8E]">Move-in</dt>
                        <dd className="mt-0.5 flex items-center gap-1 font-semibold text-white">
                          <Clock className="h-3 w-3 text-[#D4AF37]" />
                          {item.moveInTimeline}
                        </dd>
                      </div>
                    </dl>

                    {item.workstationsCabins && (
                      <p className="mt-2.5 text-[11px] text-[#CFCFCF]">
                        Layout: <strong className="text-white">{item.workstationsCabins}</strong>
                      </p>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setPitchMsg(null);
                        setPitchTarget(item);
                      }}
                      className="mt-4 min-h-10 w-full rounded-lg bg-[#D4AF37] px-4 text-xs font-bold text-[#121212] inline-flex items-center justify-center gap-1.5 hover:bg-[#E5C158]"
                    >
                      <Send className="h-3.5 w-3.5" aria-hidden="true" />
                      I Have This Space
                    </button>
                  </article>
                ))}
              </div>
            )}
          </>
        ) : (
          /* Admin Management Tab */
          <section className="space-y-4">
            {adminLoading ? (
              <div className="py-12 text-center text-sm text-[#D4AF37]">Loading admin queue...</div>
            ) : (
              adminItems.map((row) => (
                <div
                  key={row.id}
                  className="rounded-2xl border border-[#2C2C2C] bg-[#181818] p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-mono text-xs font-bold text-[#D4AF37]">{row.req_code}</span>
                      <span className="ml-2 rounded-full bg-black px-2 py-0.5 text-[10px] font-bold uppercase text-white">
                        {row.status}
                      </span>
                      <h3 className="mt-1 text-sm font-bold text-white">
                        {row.transaction_type} · {row.property_type} · {row.micro_markets.join(', ')}
                      </h3>
                      <p className="text-xs text-[#A5A5A5]">
                        Vault Client: {row.client_name || '—'} ({row.company_name || '—'}) ·{' '}
                        {row.client_phone || '—'} · {row.client_email || '—'}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {row.status !== 'active' && (
                        <button
                          type="button"
                          onClick={() => updateAdminStatus(row.id, 'active')}
                          className="min-h-8 rounded-lg bg-[#D4AF37] px-3 text-[11px] font-bold text-[#121212]"
                        >
                          Approve Live
                        </button>
                      )}
                      {row.status === 'active' && (
                        <button
                          type="button"
                          onClick={() => updateAdminStatus(row.id, 'closed')}
                          className="min-h-8 rounded-lg border border-[#444] px-3 text-[11px] font-semibold text-white"
                        >
                          Close
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => deleteAdminReq(row.id)}
                        className="min-h-8 rounded-lg border border-red-500/40 px-2.5 text-red-400"
                        aria-label="Delete requirement"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {row.pitches && row.pitches.length > 0 && (
                    <div className="rounded-xl border border-[#262626] bg-[#121212] p-3 space-y-2">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-[#D4AF37]">
                        Incoming Private Pitches ({row.pitches.length})
                      </p>
                      {row.pitches.map((p) => (
                        <div key={p.id} className="border-t border-[#222] pt-2 text-xs text-[#CFCFCF]">
                          <strong className="text-white">{p.project_name}</strong> ({p.micro_market}) —{' '}
                          {p.submitter_name} [{p.submitter_role}] · {p.submitter_phone}
                          {p.asking_price_or_rent ? ` · ${p.asking_price_or_rent}` : ''}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))
            )}
          </section>
        )}

        {/* Private "I Have This Space" Pitch Modal */}
        {pitchTarget && (
          <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/75 p-4">
            <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#2C2C2C] bg-[#121212] p-6 text-white">
              <div className="flex items-start justify-between border-b border-[#262626] pb-3">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-widest text-[#D4AF37]">
                    Confidential Pitch · {pitchTarget.reqCode}
                  </p>
                  <h2 className="text-lg font-bold">I Have This Space</h2>
                </div>
                <button type="button" onClick={() => setPitchTarget(null)}>
                  <X className="h-5 w-5 text-[#A5A5A5]" />
                </button>
              </div>
              {pitchMsg ? (
                <div className="mt-5 flex items-center gap-2 rounded-lg border border-[#D4AF37]/40 bg-[#D4AF37]/10 p-3 text-xs text-[#F0D475]">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  {pitchMsg}
                </div>
              ) : (
                <form onSubmit={handlePitchSubmit} className="mt-4 space-y-3 text-xs">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <input
                      required
                      placeholder="Your Name *"
                      value={pitchForm.submitterName}
                      onChange={(e) => setPitchForm({ ...pitchForm, submitterName: e.target.value })}
                      className="min-h-10 rounded-lg border border-[#333] bg-[#181818] px-3 text-white"
                    />
                    <input
                      required
                      placeholder="10-digit Mobile *"
                      value={pitchForm.submitterPhone}
                      onChange={(e) => setPitchForm({ ...pitchForm, submitterPhone: e.target.value })}
                      className="min-h-10 rounded-lg border border-[#333] bg-[#181818] px-3 text-white"
                    />
                  </div>
                  <select
                    value={pitchForm.submitterRole}
                    onChange={(e) => setPitchForm({ ...pitchForm, submitterRole: e.target.value })}
                    className="min-h-10 w-full rounded-lg border border-[#333] bg-[#181818] px-3 text-white"
                  >
                    <option value="Owner">Owner</option>
                    <option value="Authorized Broker">Authorized Broker</option>
                    <option value="Developer Rep">Developer Rep</option>
                  </select>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <input
                      required
                      placeholder="Project / Building Name *"
                      value={pitchForm.projectName}
                      onChange={(e) => setPitchForm({ ...pitchForm, projectName: e.target.value })}
                      className="min-h-10 rounded-lg border border-[#333] bg-[#181818] px-3 text-white"
                    />
                    <input
                      required
                      placeholder="Micro-Market *"
                      value={pitchForm.microMarket}
                      onChange={(e) => setPitchForm({ ...pitchForm, microMarket: e.target.value })}
                      className="min-h-10 rounded-lg border border-[#333] bg-[#181818] px-3 text-white"
                    />
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <input
                      placeholder="Carpet Area (sq. ft.)"
                      value={pitchForm.carpetAreaSqft}
                      onChange={(e) => setPitchForm({ ...pitchForm, carpetAreaSqft: e.target.value })}
                      className="min-h-10 rounded-lg border border-[#333] bg-[#181818] px-3 text-white"
                    />
                    <input
                      placeholder="Rent / Sale Price"
                      value={pitchForm.askingPriceOrRent}
                      onChange={(e) =>
                        setPitchForm({ ...pitchForm, askingPriceOrRent: e.target.value })
                      }
                      className="min-h-10 rounded-lg border border-[#333] bg-[#181818] px-3 text-white"
                    />
                  </div>
                  {isStaffSession && properties.length > 0 && (
                    <select
                      value={pitchForm.existingListingId}
                      onChange={(e) =>
                        setPitchForm({ ...pitchForm, existingListingId: e.target.value })
                      }
                      className="min-h-10 w-full rounded-lg border border-[#333] bg-[#181818] px-3 text-white"
                    >
                      <option value="">Link existing listing ID (optional)</option>
                      {properties.slice(0, 40).map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.propertyCode} — {p.projectName}
                        </option>
                      ))}
                    </select>
                  )}
                  <textarea
                    rows={2}
                    placeholder="Short availability note..."
                    value={pitchForm.availabilityNote}
                    onChange={(e) =>
                      setPitchForm({ ...pitchForm, availabilityNote: e.target.value })
                    }
                    className="w-full rounded-lg border border-[#333] bg-[#181818] px-3 py-2 text-white"
                  />
                  <button
                    type="submit"
                    disabled={pitchBusy}
                    className="min-h-10 w-full rounded-lg bg-[#D4AF37] font-bold text-[#121212]"
                  >
                    {pitchBusy ? 'Sending...' : 'Submit Private Space Pitch'}
                  </button>
                </form>
              )}
            </div>
          </div>
        )}

        {/* Submit Anonymous Requirement Modal */}
        {submitOpen && (
          <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/75 p-4">
            <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#2C2C2C] bg-[#121212] p-6 text-white">
              <div className="flex items-start justify-between border-b border-[#262626] pb-3">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-widest text-[#D4AF37]">
                    100% Confidential Submission
                  </p>
                  <h2 className="text-lg font-bold">Submit Your Commercial Requirement</h2>
                </div>
                <button type="button" onClick={() => setSubmitOpen(false)}>
                  <X className="h-5 w-5 text-[#A5A5A5]" />
                </button>
              </div>
              {reqMsg ? (
                <div className="mt-5 flex items-center gap-2 rounded-lg border border-[#D4AF37]/40 bg-[#D4AF37]/10 p-3 text-xs text-[#F0D475]">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  {reqMsg}
                </div>
              ) : (
                <form onSubmit={handleReqSubmit} className="mt-4 space-y-3 text-xs">
                  <div className="grid grid-cols-2 gap-3">
                    <select
                      value={reqForm.transactionType}
                      onChange={(e) => setReqForm({ ...reqForm, transactionType: e.target.value })}
                      className="min-h-10 rounded-lg border border-[#333] bg-[#181818] px-3 text-white"
                    >
                      <option value="Lease">Lease</option>
                      <option value="Sale">Sale</option>
                      <option value="Pre-Leased">Pre-Leased</option>
                    </select>
                    <select
                      value={reqForm.propertyType}
                      onChange={(e) => setReqForm({ ...reqForm, propertyType: e.target.value })}
                      className="min-h-10 rounded-lg border border-[#333] bg-[#181818] px-3 text-white"
                    >
                      <option value="Office">Office</option>
                      <option value="Shop">Shop</option>
                      <option value="Showroom">Showroom</option>
                      <option value="Warehouse">Warehouse</option>
                      <option value="Industrial">Industrial</option>
                    </select>
                  </div>
                  <input
                    required
                    placeholder="Preferred Micro-Markets (comma-separated) *"
                    value={reqForm.microMarkets}
                    onChange={(e) => setReqForm({ ...reqForm, microMarkets: e.target.value })}
                    className="min-h-10 w-full rounded-lg border border-[#333] bg-[#181818] px-3 text-white"
                  />
                  <div className="grid grid-cols-2 gap-3">
                    <input
                      required
                      placeholder="Carpet Area Band *"
                      value={reqForm.carpetAreaBand}
                      onChange={(e) => setReqForm({ ...reqForm, carpetAreaBand: e.target.value })}
                      className="min-h-10 rounded-lg border border-[#333] bg-[#181818] px-3 text-white"
                    />
                    <input
                      required
                      placeholder="Budget / Rent Range (INR) *"
                      value={reqForm.budgetRangeInr}
                      onChange={(e) => setReqForm({ ...reqForm, budgetRangeInr: e.target.value })}
                      className="min-h-10 rounded-lg border border-[#333] bg-[#181818] px-3 text-white"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <input
                      placeholder="Contact Name (Private)"
                      value={reqForm.clientName}
                      onChange={(e) => setReqForm({ ...reqForm, clientName: e.target.value })}
                      className="min-h-10 rounded-lg border border-[#333] bg-[#181818] px-3 text-white"
                    />
                    <input
                      placeholder="Company Name (Private)"
                      value={reqForm.companyName}
                      onChange={(e) => setReqForm({ ...reqForm, companyName: e.target.value })}
                      className="min-h-10 rounded-lg border border-[#333] bg-[#181818] px-3 text-white"
                    />
                  </div>
                  <input
                    required
                    placeholder="10-digit Mobile (Strictly Private) *"
                    value={reqForm.clientPhone}
                    onChange={(e) => setReqForm({ ...reqForm, clientPhone: e.target.value })}
                    className="min-h-10 w-full rounded-lg border border-[#333] bg-[#181818] px-3 text-white"
                  />
                  <button
                    type="submit"
                    disabled={reqBusy}
                    className="min-h-10 w-full rounded-lg bg-[#D4AF37] font-bold text-[#121212]"
                  >
                    {reqBusy ? 'Submitting...' : 'Post Anonymously for Review'}
                  </button>
                </form>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default RequirementsBoardScreen;
