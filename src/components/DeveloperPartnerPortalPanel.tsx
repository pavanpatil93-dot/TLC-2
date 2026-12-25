import React, { useEffect, useState } from 'react';
import {
  BadgeCheck,
  BarChart3,
  Handshake,
  MessageSquare,
  RefreshCw,
  Search,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { tlcApi } from '../lib/apiClient';
import type {
  ClientRegistrationPhoneMode,
  CpCommissionType,
  CpOfferStatus,
  DeveloperBrokerExportPackage,
  DeveloperBrokerExportPackageCode,
  DeveloperBrokerExportRequest,
  DeveloperClientRegistrationTerms,
  DeveloperCpBrokerageOffer,
  DeveloperCpEmpanelment,
  DeveloperReadinessSummary,
  DirectoryProject,
} from '../types/tlc';

import {
  PUNE_ZONES,
  TLC_CONNECT_CP_SEGMENTS,
  classifyBrokerConnectSegments,
  inferPuneZoneFromLocality,
} from '../utils/developerRepInvite';

export interface ConnectBrokerSummary {
  id: string;
  name: string;
  company: string;
  locality: string;
  specializations: string[];
  segments?: string[];
  zones?: string[];
  reraNumber?: string;
  verified: boolean;
  activeListingsCount?: number;
}

export function filterConnectBrokersBySegmentAndZone(
  brokers: readonly ConnectBrokerSummary[],
  opts: { segment?: string; zone?: string; query?: string }
): ConnectBrokerSummary[] {
  const seg = (opts.segment || 'All').trim();
  const zone = (opts.zone || 'All').trim();
  const q = (opts.query || '').trim().toLowerCase();

  return brokers
    .filter((b) => {
      const derivedSegments =
        Array.isArray(b.segments) && b.segments.length > 0
          ? b.segments
          : classifyBrokerConnectSegments(b.specializations || []);
      const derivedZones =
        Array.isArray(b.zones) && b.zones.length > 0
          ? b.zones
          : (() => {
              const inferred = inferPuneZoneFromLocality(b.locality);
              return inferred ? [inferred] : [];
            })();

      if (seg !== 'All' && !derivedSegments.includes(seg)) return false;
      if (zone !== 'All' && !derivedZones.includes(zone)) return false;
      if (q) {
        const hay = `${b.name} ${b.company} ${b.locality} ${b.reraNumber || ''} ${b.specializations.join(' ')} ${derivedSegments.join(' ')} ${derivedZones.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      const aSeg = (a.segments?.[0] || classifyBrokerConnectSegments(a.specializations || [])[0] || '');
      const bSeg = (b.segments?.[0] || classifyBrokerConnectSegments(b.specializations || [])[0] || '');
      const segCmp = aSeg.localeCompare(bSeg);
      if (segCmp !== 0) return segCmp;
      return (a.zones?.[0] || a.locality).localeCompare(b.zones?.[0] || b.locality);
    });
}

export type DeveloperConnectTab = 'cp-network' | 'cp-offers' | 'empanelment' | 'performance' | 'enquiries';

interface DeveloperPartnerPortalPanelProps {
  associatedProjects: DirectoryProject[];
  selectedProjectId: string;
  mode?: 'full' | 'tlc-connect' | 'reconfirmation';
  initialConnectTab?: DeveloperConnectTab;
  enquiriesCount?: number;
  enquiriesSlot?: React.ReactNode;
  onOpenEnquiries?: () => void;
  onSelectProject?: (projectId: string) => void;
}

export const DeveloperPartnerPortalPanel: React.FC<DeveloperPartnerPortalPanelProps> = ({
  associatedProjects,
  selectedProjectId,
  mode = 'full',
  initialConnectTab = 'cp-network',
  enquiriesCount = 0,
  enquiriesSlot,
  onOpenEnquiries,
  onSelectProject,
}) => {
  const activeProjectId = selectedProjectId || associatedProjects[0]?.id || '';
  const [connectTab, setConnectTab] = useState<DeveloperConnectTab>(initialConnectTab);
  const [readiness, setReadiness] = useState<DeveloperReadinessSummary | null>(null);
  const [cpOffers, setCpOffers] = useState<DeveloperCpBrokerageOffer[]>([]);
  const [empanelments, setEmpanelments] = useState<DeveloperCpEmpanelment[]>([]);
  const [verifiedBrokers, setVerifiedBrokers] = useState<ConnectBrokerSummary[]>([]);
  const [cpSegmentFilter, setCpSegmentFilter] = useState<string>('All');
  const [cpZoneFilter, setCpZoneFilter] = useState<string>('All');
  const [cpPerformance, setCpPerformance] = useState<
    Array<{
      brokerUserId: string;
      brokerName: string;
      brokerCompany: string;
      brokerRera?: string;
      empanelmentStatus: string;
      projectsEmpaneled: string[];
      enquiriesCount: number;
      siteVisitsCount: number;
      dealsCount: number;
    }>
  >([]);
  const [brokerSearch, setBrokerSearch] = useState('');
  const [regTerms, setRegTerms] = useState<DeveloperClientRegistrationTerms | null>(null);
  const [loading, setLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  // Reconfirmation state
  const [reconfirmStatus, setReconfirmStatus] = useState<'Active' | 'Limited' | 'Sold Out'>('Active');
  const [reconfirmUnits, setReconfirmUnits] = useState('');
  const [reconfirmNote, setReconfirmNote] = useState('');
  const [reconfirmBusy, setReconfirmBusy] = useState(false);

  // CP offer form state (create or edit existing offer)
  const [editingOfferId, setEditingOfferId] = useState<string | null>(null);
  const [commissionType, setCommissionType] = useState<CpCommissionType>('SALE_PERCENT');
  const [commissionValue, setCommissionValue] = useState('2');
  const [paymentTerms, setPaymentTerms] = useState('Within 15 working days of agreement execution');
  const [offerNotes, setOfferNotes] = useState('');
  const [offerStatus, setOfferStatus] = useState<CpOfferStatus>('Active');
  const [offerBusy, setOfferBusy] = useState(false);

  // Registration terms form state
  const [protectionDays, setProtectionDays] = useState('45');
  const [leadNoticeHours, setLeadNoticeHours] = useState('24');
  const [requireJointVisit, setRequireJointVisit] = useState(true);
  const [phoneMode, setPhoneMode] = useState<ClientRegistrationPhoneMode>('MASKED_LAST4');
  const [termsSummary, setTermsSummary] = useState(
    'Client name and last 4 digits must be pre-registered prior to joint site visit with TLC or Sourcing Manager.',
  );
  const [termsBusy, setTermsBusy] = useState(false);
  const [empanelmentBusyId, setEmpanelmentBusyId] = useState<string | null>(null);
  const [empanelmentNote, setEmpanelmentNote] = useState<Record<string, string>>({});

  // P1-05 (Rule 28): Authorized Broker-Database Export (Beta Gated)
  const [exportPackages, setExportPackages] = useState<DeveloperBrokerExportPackage[]>([]);
  const [exportRequests, setExportRequests] = useState<DeveloperBrokerExportRequest[]>([]);
  const [exportPackageCode, setExportPackageCode] = useState<DeveloperBrokerExportPackageCode>('VERIFIED_CP_ROSTER_EXPORT');
  const [exportLocalities, setExportLocalities] = useState('');
  const [exportPurpose, setExportPurpose] = useState('');
  const [exportBusy, setExportBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([
      tlcApi.getDeveloperReadiness(),
      mode === 'reconfirmation' ? Promise.resolve({ ok: false as const }) : tlcApi.listDeveloperCpOffers(),
      mode === 'reconfirmation' ? Promise.resolve({ ok: false as const }) : tlcApi.listDeveloperEmpanelments(),
      mode === 'reconfirmation' || !activeProjectId
        ? Promise.resolve({ ok: false as const })
        : tlcApi.getDeveloperRegistrationTerms(activeProjectId),
      mode === 'reconfirmation' ? Promise.resolve({ ok: false as const }) : tlcApi.getDeveloperBrokerExportStatus(),
      mode === 'reconfirmation' ? Promise.resolve({ ok: false as const }) : tlcApi.listDeveloperVerifiedBrokers(),
      mode === 'reconfirmation' ? Promise.resolve({ ok: false as const }) : tlcApi.listDeveloperCpPerformance(),
    ])
      .then(([rRes, oRes, eRes, tRes, expRes, bRes, pRes]) => {
        if (cancelled) return;
        if (rRes.ok && rRes.data?.readiness) setReadiness(rRes.data.readiness);
        if (oRes.ok && 'data' in oRes && oRes.data?.offers) setCpOffers(oRes.data.offers);
        if (eRes.ok && 'data' in eRes && eRes.data?.empanelments) setEmpanelments(eRes.data.empanelments);
        if (bRes.ok && 'data' in bRes && bRes.data?.brokers) setVerifiedBrokers(bRes.data.brokers);
        if (pRes.ok && 'data' in pRes && pRes.data?.performance) setCpPerformance(pRes.data.performance);
        if (tRes.ok && 'data' in tRes && tRes.data?.terms) {
          const t = tRes.data.terms;
          setRegTerms(t);
          setProtectionDays(String(t.protectionWindowDays));
          setLeadNoticeHours(String(t.registrationLeadNoticeHours));
          setRequireJointVisit(t.requireJointSiteVisit);
          setPhoneMode(t.clientPhoneMode);
          setTermsSummary(t.termsSummary);
        } else {
          setRegTerms(null);
        }
        if (expRes.ok && 'data' in expRes && expRes.data) {
          setExportPackages(expRes.data.packages ?? []);
          setExportRequests(expRes.data.requests ?? []);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeProjectId, mode, reloadTick]);

  const handleReconfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProjectId || reconfirmBusy) return;
    setReconfirmBusy(true);
    setStatusMessage(null);
    const parsedUnits = reconfirmUnits.trim() ? Number(reconfirmUnits.trim()) : undefined;
    const res = await tlcApi.reconfirmDeveloperProjectInventory(activeProjectId, {
      stockStatus: reconfirmStatus,
      availableUnitsCount: parsedUnits,
      note: reconfirmNote.trim() || undefined,
    });
    setReconfirmBusy(false);
    if (res.ok) {
      setReconfirmNote('');
      setStatusMessage('30-day inventory reconfirmation recorded and synced.');
      setReloadTick((t) => t + 1);
    } else {
      setStatusMessage(res.message || 'Could not record inventory reconfirmation.');
    }
  };

  const handleSaveOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProjectId || offerBusy) return;
    setOfferBusy(true);
    setStatusMessage(null);
    const res = await tlcApi.saveDeveloperCpOffer({
      ...(editingOfferId ? { id: editingOfferId } : {}),
      projectId: activeProjectId,
      commissionType,
      commissionValue: Number(commissionValue),
      paymentTerms: paymentTerms.trim(),
      notes: offerNotes.trim(),
      status: offerStatus,
    });
    setOfferBusy(false);
    if (res.ok && res.data?.offer) {
      setEditingOfferId(null);
      setOfferNotes('');
      setStatusMessage('CP brokerage offer saved (visible to TLC-verified Brokers only).');
      setReloadTick((t) => t + 1);
    } else {
      setStatusMessage(res.message || 'Could not save CP brokerage offer.');
    }
  };

  const handleQuickOfferStatus = async (offer: DeveloperCpBrokerageOffer, nextStatus: CpOfferStatus) => {
    setOfferBusy(true);
    const res = await tlcApi.saveDeveloperCpOffer({
      id: offer.id,
      projectId: offer.projectId,
      commissionType: offer.commissionType,
      commissionValue: offer.commissionValue,
      paymentTerms: offer.paymentTerms,
      notes: offer.notes,
      status: nextStatus,
    });
    setOfferBusy(false);
    if (res.ok) {
      setStatusMessage(`CP offer for ${offer.projectName} marked ${nextStatus}.`);
      setReloadTick((t) => t + 1);
    } else {
      setStatusMessage(res.message || 'Could not update CP offer.');
    }
  };

  const handleSaveTerms = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProjectId || termsBusy) return;
    setTermsBusy(true);
    setStatusMessage(null);
    const res = await tlcApi.saveDeveloperRegistrationTerms(activeProjectId, {
      protectionWindowDays: Number(protectionDays),
      registrationLeadNoticeHours: Number(leadNoticeHours),
      requireJointSiteVisit: requireJointVisit,
      clientPhoneMode: phoneMode,
      termsSummary: termsSummary.trim(),
    });
    setTermsBusy(false);
    if (res.ok && res.data?.terms) {
      setRegTerms(res.data.terms);
      setStatusMessage(`Client registration terms saved (Rev ${res.data.terms.revision}).`);
    } else {
      setStatusMessage(res.message || 'Could not save client registration terms.');
    }
  };

  const handleEmpanelmentDecision = async (
    empanelmentId: string,
    status: 'Approved' | 'Rejected' | 'Suspended',
  ) => {
    setEmpanelmentBusyId(empanelmentId);
    setStatusMessage(null);
    const res = await tlcApi.reviewDeveloperEmpanelment(empanelmentId, {
      status,
      decisionReason: empanelmentNote[empanelmentId]?.trim() || undefined,
    });
    setEmpanelmentBusyId(null);
    if (res.ok && res.data?.empanelment) {
      setEmpanelments((prev) => prev.map((item) => (item.id === empanelmentId ? res.data!.empanelment : item)));
      setStatusMessage(`CP empanelment marked ${status} and broker notified.`);
    } else {
      setStatusMessage(res.message || 'Could not update empanelment.');
    }
  };

  const handleRequestBrokerExport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (exportBusy) return;
    setExportBusy(true);
    setStatusMessage(null);
    const res = await tlcApi.requestDeveloperBrokerExport({
      packageCode: exportPackageCode,
      targetLocalities: exportLocalities
        .split(',')
        .map((v) => v.trim())
        .filter(Boolean),
      segments: ['Commercial'],
      businessPurpose: exportPurpose.trim(),
    });
    setExportBusy(false);
    if (res.ok && res.data?.request) {
      setExportPurpose('');
      setExportRequests((prev) => [res.data!.request, ...prev]);
      setStatusMessage(res.data.message || 'Authorized broker-database export request submitted for Super Admin review.');
    } else {
      setStatusMessage(res.message || 'Could not submit broker-database export request.');
    }
  };

  const pendingEmpanelments = empanelments.filter((i) => i.status === 'Pending').length;
  const activeOffersCount = cpOffers.filter((o) => o.status === 'Active').length;
  const inputClass =
    'min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 text-xs text-[#202629] dark:text-[#F5F5F2] focus-visible:outline-2 focus-visible:outline-[#E96932]';
  const chipClass = (active: boolean) =>
    `min-h-9 px-3 rounded-lg border text-xs font-semibold transition-colors ${
      active
        ? 'border-[#E96932] bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]'
        : 'border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] text-[#525A5F] dark:text-[#9AA3A8]'
    }`;

  // Tap-to-select Project Chips (Zero dropdowns)
  const renderProjectChips = (label: string) =>
    associatedProjects.length > 1 && onSelectProject ? (
      <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
        {associatedProjects.map((proj) => (
          <button
            key={proj.id}
            type="button"
            aria-pressed={activeProjectId === proj.id}
            onClick={() => onSelectProject(proj.id)}
            className={chipClass(activeProjectId === proj.id)}
          >
            {proj.officialName}
          </button>
        ))}
      </div>
    ) : null;

  const projectReadiness = readiness?.projectChecks.find((p) => p.projectId === activeProjectId);
  const projectReconfirm = readiness?.reconfirmations.find((p) => p.projectId === activeProjectId);

  const renderReconfirmationForm = () => (
    <div className="space-y-3">
      {readiness && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#ECE9E3] bg-[#FBF9F5] dark:border-[#272E34] dark:bg-[#242B30] px-3.5 py-2.5 text-xs">
          <div className="flex items-center gap-2 text-[#202629] dark:text-[#F5F5F2]">
            <RefreshCw className="w-4 h-4 text-[#E96932] shrink-0" />
            <span>
              <strong>{projectReconfirm ? (projectReconfirm.reconfirmationDue ? 'Due now' : 'Up to date') : `${readiness.dueReconfirmationCount} project(s) due`}</strong> · {readiness.reconfirmationCycleDays}-day cycle
            </span>
          </div>
          <span className="text-[11px] font-semibold text-[#646D72] dark:text-[#9AA3A8]">
            Completeness: {projectReadiness ? projectReadiness.completenessPct : readiness.overallCompletenessPct}%
            {readiness.unlimitedEligibleDiscovery ? ' · >90% Unlocked' : ' · Target >90%'}
          </span>
        </div>
      )}

      {projectReadiness && projectReadiness.missingFields.length > 0 && (
        <p className="text-[11px] text-[#B45309] dark:text-[#FCD34D]">
          Missing fields to reach &gt;90% completeness: {projectReadiness.missingFields.join(', ')}
        </p>
      )}

      {!activeProjectId ? (
        <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
          Claim or link a commercial project first to record 30-day stock reconfirmations.
        </p>
      ) : (
        <form onSubmit={handleReconfirm} className="space-y-3">
          {renderProjectChips('Select project for stock reconfirmation')}
          <div className="space-y-1.5">
            <span className="text-xs font-semibold text-[#202629] dark:text-[#F5F5F2]">
              Current Stock Status (30-Day Reconfirmation)
            </span>
            <div role="group" aria-label="Project stock reconfirmation status" className="flex flex-wrap gap-1.5">
              {(
                [
                  ['Active', 'Active Inventory'],
                  ['Limited', 'Limited Units'],
                  ['Sold Out', 'Sold Out (Routes to TLC)'],
                ] as const
              ).map(([val, lbl]) => (
                <button
                  key={val}
                  type="button"
                  aria-pressed={reconfirmStatus === val}
                  onClick={() => setReconfirmStatus(val)}
                  className={chipClass(reconfirmStatus === val)}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              type="number"
              inputMode="numeric"
              min={0}
              aria-label="Available units count"
              placeholder="Available units (optional)"
              value={reconfirmUnits}
              onChange={(e) => setReconfirmUnits(e.target.value)}
              className={inputClass}
            />
            <input
              type="text"
              aria-label="Reconfirmation note"
              placeholder="Stock note (optional)"
              value={reconfirmNote}
              onChange={(e) => setReconfirmNote(e.target.value)}
              className={inputClass}
            />
            <button
              type="submit"
              disabled={reconfirmBusy}
              className="min-h-11 rounded-lg bg-[#E96932] hover:bg-[#D85A24] px-4 text-xs font-semibold text-[#121619] disabled:opacity-60"
            >
              {reconfirmBusy ? 'Confirming…' : 'Confirm 30-Day Stock'}
            </button>
          </div>
        </form>
      )}
    </div>
  );

  const filteredVerifiedBrokers = filterConnectBrokersBySegmentAndZone(verifiedBrokers, {
    segment: cpSegmentFilter,
    zone: cpZoneFilter,
    query: brokerSearch,
  });

  const renderCpNetworkTab = () => (
    <div className="space-y-4">
      {/* Verified Broker Network Directory (Segment- & Zone-Sorted, Strictly Read-Only) */}
      <div className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-bold text-[#202629] dark:text-[#F5F5F2]">
              TLC Connect — Verified Commercial Channel Partners ({filteredVerifiedBrokers.length}/{verifiedBrokers.length})
            </h3>
            <p className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
              Segment-sorted read-only directory of verified Pune commercial CPs (private notes &amp; vault fields hidden).
            </p>
          </div>
          <div className="relative w-full sm:w-60">
            <Search className="w-3.5 h-3.5 text-[#737C82] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={brokerSearch}
              onChange={(e) => setBrokerSearch(e.target.value)}
              placeholder="Search broker, firm, locality"
              className="w-full min-h-10 pl-8 pr-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] text-xs"
            />
          </div>
        </div>

        {/* Commercial Segment filter pills */}
        <div role="group" aria-label="Filter Channel Partners by segment" className="flex flex-wrap gap-1.5">
          {(['All', ...TLC_CONNECT_CP_SEGMENTS] as const).map((seg) => (
            <button
              key={seg}
              type="button"
              aria-pressed={cpSegmentFilter === seg}
              onClick={() => setCpSegmentFilter(seg)}
              className={`min-h-8 px-2.5 rounded-lg border text-[11px] font-semibold transition-colors whitespace-nowrap ${
                cpSegmentFilter === seg
                  ? 'border-[#202629] bg-[#202629] text-white dark:border-[#F5F5F2] dark:bg-[#F5F5F2] dark:text-[#121619]'
                  : 'border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] text-[#525A5F] dark:text-[#9AA3A8]'
              }`}
            >
              {seg}
            </button>
          ))}
        </div>

        {/* Pune Zone filter pills */}
        <div role="group" aria-label="Filter Channel Partners by Pune zone" className="flex flex-wrap gap-1.5">
          {(['All', ...PUNE_ZONES] as const).map((z) => (
            <button
              key={z}
              type="button"
              aria-pressed={cpZoneFilter === z}
              onClick={() => setCpZoneFilter(z)}
              className={`min-h-7 px-2.5 rounded-full border text-[10.5px] font-semibold transition-colors whitespace-nowrap ${
                cpZoneFilter === z
                  ? 'border-[#E96932] bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]'
                  : 'border-[#E6E3DD] dark:border-[#2F373D] bg-[#FAF9F6] dark:bg-[#121619] text-[#525A5F] dark:text-[#9AA3A8]'
              }`}
            >
              {z === 'All' ? 'All Pune Zones' : z}
            </button>
          ))}
        </div>

        {filteredVerifiedBrokers.length === 0 ? (
          <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
            {verifiedBrokers.length === 0
              ? 'Verified Channel Partners will appear here as brokers complete TLC verification.'
              : 'No verified Channel Partners match the selected segment, zone, or search.'}
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {filteredVerifiedBrokers.slice(0, 12).map((b) => {
              const displaySegments =
                Array.isArray(b.segments) && b.segments.length > 0
                  ? b.segments
                  : classifyBrokerConnectSegments(b.specializations || []);
              const displayZone = b.zones?.[0] || inferPuneZoneFromLocality(b.locality);
              return (
                <div
                  key={b.id}
                  className="rounded-lg border border-[#ECE9E3] dark:border-[#272E34] bg-[#FBF9F5] dark:bg-[#242B30] p-2.5 text-xs space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[#202629] dark:text-[#F5F5F2]">{b.name}</span>
                    <span className="rounded-full bg-[#DCFCE7] text-[#166534] dark:bg-[#142D1E] dark:text-[#86EFAC] px-2 py-0.5 text-[10px] font-semibold shrink-0">
                      TLC Verified
                    </span>
                  </div>
                  <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                    {[b.company, b.locality, displayZone, b.reraNumber ? `RERA ${b.reraNumber}` : ''].filter(Boolean).join(' · ')}
                  </div>
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    {displaySegments.slice(0, 3).map((seg) => (
                      <span
                        key={seg}
                        className="rounded bg-[#FFF1EB] dark:bg-[#2B201B] text-[#B84514] dark:text-[#F48A5D] border border-[#E96932]/25 px-1.5 py-0.5 text-[10px] font-semibold"
                      >
                        {seg}
                      </span>
                    ))}
                    {b.specializations.slice(0, 2).map((sp) => (
                      <span
                        key={sp}
                        className="rounded bg-white dark:bg-[#171C20] border border-[#E6E3DD] dark:border-[#2F373D] px-1.5 py-0.5 text-[10px]"
                      >
                        {sp}
                      </span>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Client Registration & Protection Terms (Tap-to-select chips, zero dropdowns) */}
      {activeProjectId ? (
        <form onSubmit={handleSaveTerms} className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#E96932]" />
              <span className="text-xs font-semibold text-[#202629] dark:text-[#F5F5F2]">
                Client Registration &amp; Protection Terms
              </span>
            </div>
            {regTerms && (
              <span className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">Rev {regTerms.revision}</span>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <label className="text-[11px] space-y-1">
              <span className="font-semibold">Protection Window (Days)</span>
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={365}
                aria-label="Protection window days"
                value={protectionDays}
                onChange={(e) => setProtectionDays(e.target.value)}
                className={`w-full ${inputClass}`}
              />
            </label>
            <label className="text-[11px] space-y-1">
              <span className="font-semibold">Advance Lead Notice (Hours)</span>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                max={168}
                aria-label="Registration lead notice hours"
                value={leadNoticeHours}
                onChange={(e) => setLeadNoticeHours(e.target.value)}
                className={`w-full ${inputClass}`}
              />
            </label>
          </div>
          <div className="space-y-1">
            <span className="text-[11px] font-semibold">Client Phone Registration Mode</span>
            <div role="group" aria-label="Client phone registration mode" className="flex flex-wrap gap-1.5">
              {(
                [
                  ['MASKED_LAST4', 'Masked Last 4 Digits'],
                  ['FULL_ON_VISIT_CONFIRM', 'Full Mobile on Visit Confirm'],
                ] as const
              ).map(([val, lbl]) => (
                <button
                  key={val}
                  type="button"
                  aria-pressed={phoneMode === val}
                  onClick={() => setPhoneMode(val)}
                  className={chipClass(phoneMode === val)}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs text-[#202629] dark:text-[#F5F5F2]">
            <input
              type="checkbox"
              checked={requireJointVisit}
              onChange={(e) => setRequireJointVisit(e.target.checked)}
              className="rounded border-[#DCD8D0] accent-[#E96932]"
            />
            Require joint site visit with TLC / Sourcing Manager
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              aria-label="Client registration terms summary"
              placeholder="Registration policy summary"
              value={termsSummary}
              onChange={(e) => setTermsSummary(e.target.value)}
              className={`flex-1 ${inputClass}`}
            />
            <button
              type="submit"
              disabled={termsBusy}
              className="min-h-11 rounded-lg bg-[#E96932] hover:bg-[#D85A24] px-4 text-xs font-semibold text-[#121619] disabled:opacity-60 whitespace-nowrap"
            >
              {termsBusy ? 'Saving…' : 'Save Terms'}
            </button>
          </div>
        </form>
      ) : (
        <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
          Link a commercial project in My Projects to configure client registration terms.
        </p>
      )}

      {/* P1-05 (Rule 28): Authorized Broker-Database Export Infrastructure (Disabled Pricing During Beta) */}
      <div className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-xs font-semibold text-[#202629] dark:text-[#F5F5F2]">
              Broker Database Export (Beta Gated)
            </div>
            <p className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
              Paid broker-database exports are disabled during beta pending Finance &amp; Super Admin activation. Requires &gt;90% developer readiness.
            </p>
          </div>
          <span className="rounded-full bg-[#F4F2EE] dark:bg-[#242B30] px-2.5 py-1 text-[10px] font-semibold text-[#525A5F] dark:text-[#B4BDC2]">
            Paid Export Disabled
          </span>
        </div>

        <form onSubmit={handleRequestBrokerExport} className="space-y-2">
          <div role="group" aria-label="Broker export package" className="flex flex-wrap gap-1.5">
            {(exportPackages.length > 0
              ? exportPackages
              : [
                  { code: 'VERIFIED_CP_ROSTER_EXPORT' as const, label: 'Verified CP Roster' },
                  { code: 'LOCALITY_CP_SHORTLIST_EXPORT' as const, label: 'Micro-Market CP Shortlist' },
                ]
            ).map((pkg) => (
              <button
                key={pkg.code}
                type="button"
                aria-pressed={exportPackageCode === pkg.code}
                onClick={() => setExportPackageCode(pkg.code as DeveloperBrokerExportPackageCode)}
                className={chipClass(exportPackageCode === pkg.code)}
              >
                {pkg.label}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              type="text"
              aria-label="Target localities"
              placeholder="Localities (e.g. Kharadi, Baner)"
              value={exportLocalities}
              onChange={(e) => setExportLocalities(e.target.value)}
              className={inputClass}
            />
            <input
              type="text"
              aria-label="Business purpose for broker export"
              placeholder="Outreach purpose (min 10 chars)"
              value={exportPurpose}
              onChange={(e) => setExportPurpose(e.target.value)}
              className={inputClass}
            />
            <button
              type="submit"
              disabled={exportBusy || !readiness?.unlimitedEligibleDiscovery}
              className="min-h-11 rounded-lg bg-[#E96932] hover:bg-[#D85A24] px-3 text-xs font-semibold text-[#121619] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-[#E96932]"
            >
              {exportBusy ? 'Submitting…' : 'Request Export Review'}
            </button>
          </div>
        </form>

        {exportRequests.length > 0 && (
          <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32] pt-1">
            {exportRequests.slice(0, 4).map((req) => (
              <div key={req.id} className="py-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="text-[#202629] dark:text-[#F5F5F2]">
                  <strong>{req.packageCode}</strong> · {req.businessPurpose}
                </span>
                <span className="rounded-full bg-[#FEF3C7] dark:bg-[#352A17] px-2 py-0.5 font-semibold text-[#92400E] dark:text-[#FCD34D]">
                  {req.status}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );

  const renderCpOffersTab = () => (
    <div className="space-y-3">
      {!activeProjectId ? (
        <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
          Claim or link a commercial project in My Projects to publish CP brokerage offers for TLC-verified brokers.
        </p>
      ) : (
        <form onSubmit={handleSaveOffer} className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#202629] dark:text-[#F5F5F2]">
              {editingOfferId ? 'Update CP Brokerage Offer' : 'Publish CP Brokerage Offer (Verified Brokers Only)'}
            </span>
            {editingOfferId && (
              <button
                type="button"
                onClick={() => setEditingOfferId(null)}
                className="text-[11px] font-semibold text-[#B84514]"
              >
                Cancel edit
              </button>
            )}
          </div>
          <div className="space-y-1">
            <span className="text-[11px] font-semibold">Commission Structure</span>
            <div role="group" aria-label="CP commission type" className="flex flex-wrap gap-1.5">
              {(
                [
                  ['SALE_PERCENT', 'Sale %'],
                  ['LEASE_MONTHS', 'Lease (Months Rent)'],
                  ['HYBRID', 'Hybrid %'],
                ] as const
              ).map(([val, lbl]) => (
                <button
                  key={val}
                  type="button"
                  aria-pressed={commissionType === val}
                  onClick={() => setCommissionType(val)}
                  className={chipClass(commissionType === val)}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <label className="text-[11px] space-y-1">
              <span className="font-semibold">
                {commissionType === 'LEASE_MONTHS' ? 'Months Rent Value' : 'Commission % Value'}
              </span>
              <input
                type="number"
                inputMode="decimal"
                step="0.1"
                min="0.1"
                aria-label="Commission value"
                placeholder="e.g. 2"
                value={commissionValue}
                onChange={(e) => setCommissionValue(e.target.value)}
                className={`w-full ${inputClass}`}
              />
            </label>
            <div className="space-y-1">
              <span className="text-[11px] font-semibold">Offer Status</span>
              <div role="group" aria-label="CP offer status" className="flex flex-wrap gap-1.5">
                {(['Active', 'Paused', 'Archived'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    aria-pressed={offerStatus === st}
                    onClick={() => setOfferStatus(st)}
                    className={chipClass(offerStatus === st)}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              aria-label="CP payment terms"
              placeholder="Payment terms (e.g., 15 working days)"
              value={paymentTerms}
              onChange={(e) => setPaymentTerms(e.target.value)}
              className={inputClass}
            />
            <input
              type="text"
              aria-label="CP offer notes"
              placeholder="Special slabs / kicker notes (optional)"
              value={offerNotes}
              onChange={(e) => setOfferNotes(e.target.value)}
              className={inputClass}
            />
          </div>
          <button
            type="submit"
            disabled={offerBusy}
            className="min-h-11 rounded-lg bg-[#E96932] hover:bg-[#D85A24] px-4 text-xs font-semibold text-[#121619] disabled:opacity-60"
          >
            {offerBusy ? 'Saving…' : editingOfferId ? 'Update CP Offer' : 'Save CP Offer'}
          </button>
        </form>
      )}

      {cpOffers.length > 0 ? (
        <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32] rounded-lg border border-[#E6E3DD] dark:border-[#272E34]">
          {cpOffers.map((o) => (
            <div key={o.id} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs">
              <div className="min-w-0">
                <strong className="text-[#202629] dark:text-[#F5F5F2]">{o.projectName}</strong>
                <span className="text-[#646D72] dark:text-[#9AA3A8]">
                  {' '}
                  · {o.commissionValue}
                  {o.commissionType === 'LEASE_MONTHS' ? ' mo rent' : '%'} · {o.paymentTerms}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded-full bg-[#F4F2EE] dark:bg-[#242B30] px-2.5 py-0.5 text-[11px] font-semibold">
                  {o.status}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onSelectProject?.(o.projectId);
                    setEditingOfferId(o.id);
                    setCommissionType(o.commissionType);
                    setCommissionValue(String(o.commissionValue));
                    setPaymentTerms(o.paymentTerms);
                    setOfferNotes(o.notes || '');
                    setOfferStatus(o.status);
                  }}
                  className="min-h-9 px-2.5 rounded-md border border-[#DCD8D0] dark:border-[#2F373D] text-[11px] font-semibold"
                >
                  Edit
                </button>
                {o.status === 'Active' ? (
                  <button
                    type="button"
                    disabled={offerBusy}
                    onClick={() => void handleQuickOfferStatus(o, 'Paused')}
                    className="min-h-9 px-2.5 rounded-md border border-amber-300 text-amber-800 text-[11px] font-semibold"
                  >
                    Pause
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={offerBusy}
                    onClick={() => void handleQuickOfferStatus(o, 'Active')}
                    className="min-h-9 px-2.5 rounded-md border border-emerald-400 text-emerald-700 text-[11px] font-semibold"
                  >
                    Activate
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">No CP brokerage offers published yet.</p>
      )}
    </div>
  );

  const renderEmpanelmentTab = () => (
    <div className="space-y-2.5">
      {empanelments.length === 0 ? (
        <p className="rounded-lg border border-dashed border-[#DCD8D0] dark:border-[#2F373D] p-4 text-xs text-[#646D72] dark:text-[#9AA3A8]">
          No CP empanelment applications received for your commercial projects yet.
        </p>
      ) : (
        <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32] rounded-lg border border-[#E6E3DD] dark:border-[#272E34]">
          {empanelments.map((item) => (
            <div key={item.id} className="p-3 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">{item.brokerName}</span>
                  {item.brokerCompany && <span className="text-[#646D72] dark:text-[#9AA3A8]"> · {item.brokerCompany}</span>}
                  {item.brokerRera && <span className="text-[#646D72] dark:text-[#9AA3A8]"> · RERA {item.brokerRera}</span>}
                  <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                    {item.projectName} · <strong>{item.status}</strong>
                    {item.proposedTeamSize ? ` · Team: ${item.proposedTeamSize}` : ''}
                  </div>
                  {item.note && <div className="text-[11px] text-[#525A5F] mt-0.5">{item.note}</div>}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {item.status === 'Pending' && (
                    <>
                      <button
                        type="button"
                        disabled={empanelmentBusyId === item.id}
                        onClick={() => void handleEmpanelmentDecision(item.id, 'Approved')}
                        className="min-h-10 rounded-lg bg-[#15803D] px-3 text-xs font-semibold text-white hover:bg-[#166534] disabled:opacity-50"
                      >
                        Approve CP
                      </button>
                      <button
                        type="button"
                        disabled={empanelmentBusyId === item.id}
                        onClick={() => void handleEmpanelmentDecision(item.id, 'Rejected')}
                        className="min-h-10 rounded-lg border border-red-300 text-red-700 px-3 text-xs font-semibold disabled:opacity-50"
                      >
                        Reject
                      </button>
                    </>
                  )}
                  {item.status === 'Approved' && (
                    <button
                      type="button"
                      disabled={empanelmentBusyId === item.id}
                      onClick={() => void handleEmpanelmentDecision(item.id, 'Suspended')}
                      className="min-h-10 rounded-lg border border-amber-300 text-amber-800 px-3 text-xs font-semibold disabled:opacity-50"
                    >
                      Suspend
                    </button>
                  )}
                </div>
              </div>
              {item.status !== 'Rejected' && (
                <input
                  type="text"
                  value={empanelmentNote[item.id] ?? ''}
                  onChange={(e) => setEmpanelmentNote((prev) => ({ ...prev, [item.id]: e.target.value }))}
                  placeholder="Optional decision note for broker notification"
                  className="w-full min-h-9 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 text-[11px]"
                />
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );

  const renderPerformanceTab = () => (
    <div className="space-y-3">
      <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
        Recorded Channel Partner activity across your linked commercial projects (enquiries, scheduled visits, and deals).
      </p>
      {cpPerformance.length === 0 ? (
        <p className="rounded-lg border border-dashed border-[#DCD8D0] dark:border-[#2F373D] p-4 text-xs text-[#646D72] dark:text-[#9AA3A8]">
          CP performance metrics will appear automatically as empaneled brokers bring enquiries and site visits.
        </p>
      ) : (
        <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32] rounded-lg border border-[#E6E3DD] dark:border-[#272E34]">
          {cpPerformance.map((row) => (
            <div key={row.brokerUserId} className="p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="min-w-0">
                <div className="font-bold text-[#202629] dark:text-[#F5F5F2]">
                  {row.brokerName} {row.brokerCompany ? `· ${row.brokerCompany}` : ''}
                </div>
                <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                  {row.empanelmentStatus} · Projects: {row.projectsEmpaneled.join(', ') || 'Linked'}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="rounded-lg bg-[#F4F2EE] dark:bg-[#20272C] px-2.5 py-1 font-mono-num">
                  Enquiries: <strong>{row.enquiriesCount}</strong>
                </span>
                <span className="rounded-lg bg-[#F4F2EE] dark:bg-[#20272C] px-2.5 py-1 font-mono-num">
                  Visits: <strong>{row.siteVisitsCount}</strong>
                </span>
                <span className="rounded-lg bg-[#F4F2EE] dark:bg-[#20272C] px-2.5 py-1 font-mono-num">
                  Deals: <strong>{row.dealsCount}</strong>
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  const renderEnquiriesTab = () => {
    if (enquiriesSlot) return enquiriesSlot;
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-[#FBF9F5] dark:bg-[#242B30] p-4">
        <div className="space-y-0.5">
          <div className="text-sm font-semibold text-[#202629] dark:text-[#F5F5F2]">
            {enquiriesCount} Project &amp; Broker Enquiries
          </div>
          <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
            Qualified client and broker requests on your projects. Sold-out project enquiries route to TLC.
          </p>
        </div>
        {onOpenEnquiries && (
          <button
            type="button"
            onClick={onOpenEnquiries}
            className="min-h-11 rounded-lg bg-[#E96932] hover:bg-[#D85A24] px-4 text-xs font-semibold text-[#121619]"
          >
            View Enquiries
          </button>
        )}
      </div>
    );
  };

  if (mode === 'reconfirmation') {
    return (
      <div className="space-y-3">
        {statusMessage && (
          <div
            role="status"
            className="rounded-lg border border-[#DCD8D0] bg-[#F8F7F4] px-3 py-2 text-xs text-[#202629] dark:border-[#2F373D] dark:bg-[#121619] dark:text-[#F5F5F2]"
          >
            {statusMessage}
          </div>
        )}
        {renderReconfirmationForm()}
      </div>
    );
  }

  const tabs: Array<{ id: DeveloperConnectTab; label: string; badge?: number; Icon: React.FC<{ className?: string }> }> = [
    { id: 'cp-network', label: 'Verified Brokers', badge: verifiedBrokers.length || undefined, Icon: Users },
    { id: 'cp-offers', label: 'CP Offers', badge: activeOffersCount || undefined, Icon: Handshake },
    { id: 'empanelment', label: 'Empanelment', badge: pendingEmpanelments || empanelments.length || undefined, Icon: BadgeCheck },
    { id: 'performance', label: 'CP Performance', badge: cpPerformance.length || undefined, Icon: BarChart3 },
    { id: 'enquiries', label: 'Broker Enquiries', badge: enquiriesCount || undefined, Icon: MessageSquare },
  ];

  return (
    <section
      aria-label="TLC Connect"
      className={
        mode === 'tlc-connect'
          ? 'rounded-xl border border-[#E96932]/40 bg-white dark:bg-[#171C20] shadow-xs overflow-hidden'
          : 'border-t border-[#ECE9E3] dark:border-[#252C32] pt-4 space-y-4'
      }
    >
      <div
        className={
          mode === 'tlc-connect'
            ? 'flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5 border-b border-[#ECE9E3] dark:border-[#252C32] bg-[#FFF8F4] dark:bg-[#1E1916]'
            : 'flex flex-wrap items-center justify-between gap-2'
        }
      >
        <div className="space-y-0.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-bold tracking-tight text-[#202629] dark:text-[#F5F5F2]">
              TLC Connect
            </h2>
            <span className="rounded-full bg-[#E96932]/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#B84514] dark:text-[#F48A5D]">
              Primary Hub
            </span>
          </div>
          <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
            Verified broker network, CP offers, empanelment, CP performance, and broker enquiries.
          </p>
        </div>
        {renderProjectChips('Select project for TLC Connect')}
      </div>

      <div className={mode === 'tlc-connect' ? 'p-4 sm:p-5 space-y-4' : 'space-y-4'}>
        <div
          role="tablist"
          aria-label="TLC Connect sections"
          className="flex gap-1.5 overflow-x-auto pb-1 -mx-1 px-1"
        >
          {tabs.map(({ id, label, badge, Icon }) => {
            const active = connectTab === id;
            return (
              <button
                key={id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setConnectTab(id)}
                className={`min-h-10 inline-flex items-center gap-1.5 rounded-lg px-3 text-xs font-semibold whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-[#E96932] text-[#121619]'
                    : 'bg-[#F4F2EE] dark:bg-[#20272C] text-[#525A5F] dark:text-[#9AA3A8] hover:text-[#202629] dark:hover:text-[#F5F5F2]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{label}</span>
                {badge !== undefined && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                      active ? 'bg-[#121619]/15 text-[#121619]' : 'bg-white/80 dark:bg-[#171C20] text-[#525A5F] dark:text-[#C5CDD2]'
                    }`}
                  >
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {statusMessage && (
          <div
            role="status"
            className="rounded-lg border border-[#DCD8D0] bg-[#F8F7F4] px-3 py-2 text-xs text-[#202629] dark:border-[#2F373D] dark:bg-[#121619] dark:text-[#F5F5F2]"
          >
            {statusMessage}
          </div>
        )}

        {loading && !readiness ? (
          <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Loading TLC Connect…</div>
        ) : (
          <>
            {connectTab === 'cp-network' && renderCpNetworkTab()}
            {connectTab === 'cp-offers' && renderCpOffersTab()}
            {connectTab === 'empanelment' && renderEmpanelmentTab()}
            {connectTab === 'performance' && renderPerformanceTab()}
            {connectTab === 'enquiries' && renderEnquiriesTab()}
            {mode === 'full' && (
              <div className="pt-3 border-t border-[#ECE9E3] dark:border-[#252C32]">
                {renderReconfirmationForm()}
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
};
