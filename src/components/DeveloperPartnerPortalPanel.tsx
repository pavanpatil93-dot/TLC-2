import React, { useEffect, useState } from 'react';
import {
  BadgeCheck,
  Handshake,
  MessageSquare,
  RefreshCw,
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

export type DeveloperConnectTab = 'cp-network' | 'cp-offers' | 'empanelment' | 'enquiries';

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
  const [regTerms, setRegTerms] = useState<DeveloperClientRegistrationTerms | null>(null);
  const [loading, setLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  // Reconfirmation state
  const [reconfirmStatus, setReconfirmStatus] = useState<'Active' | 'Limited' | 'Sold Out'>('Active');
  const [reconfirmUnits, setReconfirmUnits] = useState('');
  const [reconfirmNote, setReconfirmNote] = useState('');
  const [reconfirmBusy, setReconfirmBusy] = useState(false);

  // CP offer form state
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
    ])
      .then(([rRes, oRes, eRes, tRes, expRes]) => {
        if (cancelled) return;
        if (rRes.ok && rRes.data?.readiness) setReadiness(rRes.data.readiness);
        if (oRes.ok && 'data' in oRes && oRes.data?.offers) setCpOffers(oRes.data.offers);
        if (eRes.ok && 'data' in eRes && eRes.data?.empanelments) setEmpanelments(eRes.data.empanelments);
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
      setStatusMessage('30-day inventory reconfirmation recorded.');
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
      projectId: activeProjectId,
      commissionType,
      commissionValue: Number(commissionValue),
      paymentTerms: paymentTerms.trim(),
      notes: offerNotes.trim(),
      status: offerStatus,
    });
    setOfferBusy(false);
    if (res.ok && res.data?.offer) {
      setOfferNotes('');
      setStatusMessage('CP brokerage offer saved (visible to TLC-verified Brokers only).');
      setReloadTick((t) => t + 1);
    } else {
      setStatusMessage(res.message || 'Could not save CP brokerage offer.');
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
    const res = await tlcApi.reviewDeveloperEmpanelment(empanelmentId, { status });
    setEmpanelmentBusyId(null);
    if (res.ok && res.data?.empanelment) {
      setEmpanelments((prev) => prev.map((item) => (item.id === empanelmentId ? res.data!.empanelment : item)));
      setStatusMessage(`CP empanelment marked ${status}.`);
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

  const renderProjectSelector = (label: string) =>
    associatedProjects.length > 0 && onSelectProject ? (
      <select
        aria-label={label}
        value={activeProjectId}
        onChange={(e) => onSelectProject(e.target.value)}
        className="min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-2.5 text-xs text-[#202629] dark:text-[#F5F5F2] max-w-full sm:max-w-[260px]"
      >
        {associatedProjects.map((proj) => (
          <option key={proj.id} value={proj.id}>
            {proj.officialName} ({proj.locality})
          </option>
        ))}
      </select>
    ) : null;

  const renderReconfirmationForm = () => (
    <div className="space-y-3">
      {readiness && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#ECE9E3] bg-[#FBF9F5] dark:border-[#272E34] dark:bg-[#242B30] px-3.5 py-2.5 text-xs">
          <div className="flex items-center gap-2 text-[#202629] dark:text-[#F5F5F2]">
            <RefreshCw className="w-4 h-4 text-[#E96932] shrink-0" />
            <span>
              <strong>{readiness.dueReconfirmationCount}</strong> project(s) due · {readiness.reconfirmationCycleDays}-day cycle
            </span>
          </div>
          <span className="text-[11px] font-semibold text-[#646D72] dark:text-[#9AA3A8]">
            Completeness: {readiness.overallCompletenessPct}%
          </span>
        </div>
      )}

      {!activeProjectId ? (
        <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
          Claim or link a commercial project first to record 30-day stock reconfirmations.
        </p>
      ) : (
        <form onSubmit={handleReconfirm} className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#202629] dark:text-[#F5F5F2]">
              Confirm Current Stock Status (30-Day Cycle)
            </span>
            {renderProjectSelector('Select project for stock reconfirmation')}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <select
              aria-label="Project stock reconfirmation status"
              value={reconfirmStatus}
              onChange={(e) => setReconfirmStatus(e.target.value as 'Active' | 'Limited' | 'Sold Out')}
              className={inputClass}
            >
              <option value="Active">Active Inventory</option>
              <option value="Limited">Limited Units</option>
              <option value="Sold Out">Sold Out (Routes to TLC)</option>
            </select>
            <input
              type="number"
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
              className="min-h-11 rounded-lg bg-[#E96932] hover:bg-[#D85A24] px-4 text-xs font-semibold text-[#121619] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-[#E96932]"
            >
              {reconfirmBusy ? 'Confirming…' : 'Confirm 30-Day Stock'}
            </button>
          </div>
        </form>
      )}
    </div>
  );

  const renderCpNetworkTab = () => (
    <div className="space-y-4">
      {readiness && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div className="rounded-lg border border-[#ECE9E3] bg-[#FBF9F5] dark:border-[#272E34] dark:bg-[#242B30] p-3">
            <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">Completeness</div>
            <div className="mt-1 text-lg font-bold tabular-nums text-[#202629] dark:text-[#F5F5F2]">
              {readiness.overallCompletenessPct}%
            </div>
            <div className="text-[11px] font-medium mt-0.5">
              {readiness.unlimitedEligibleDiscovery ? (
                <span className="text-[#15803D] dark:text-[#4ADE80]">Unlimited Discovery Unlocked</span>
              ) : (
                <span className="text-[#B84514] dark:text-[#FDBA74]">
                  {readiness.thresholdPct}%+ required to unlock
                </span>
              )}
            </div>
          </div>
          <div className="rounded-lg border border-[#ECE9E3] bg-[#FBF9F5] dark:border-[#272E34] dark:bg-[#242B30] p-3">
            <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">Empanelled / Pending CPs</div>
            <div className="mt-1 text-lg font-bold tabular-nums text-[#202629] dark:text-[#F5F5F2]">
              {empanelments.filter((i) => i.status === 'Approved').length}{' '}
              <span className="text-xs font-normal text-[#646D72] dark:text-[#9AA3A8]">
                ({pendingEmpanelments} pending)
              </span>
            </div>
            <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8] mt-0.5">
              {activeOffersCount} active brokerage offer(s)
            </div>
          </div>
          <div className="rounded-lg border border-[#ECE9E3] bg-[#FBF9F5] dark:border-[#272E34] dark:bg-[#242B30] p-3">
            <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">Missing to Unlock &gt;90%</div>
            <div className="mt-1 text-xs text-[#202629] dark:text-[#F5F5F2] line-clamp-2">
              {readiness.missingProfileFields.length > 0
                ? readiness.missingProfileFields.join(', ')
                : readiness.projectChecks.flatMap((p) => p.missingFields).slice(0, 4).join(', ') ||
                  'All core fields complete'}
            </div>
          </div>
        </div>
      )}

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
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              type="number"
              min={1}
              max={365}
              aria-label="Protection window days"
              placeholder="Protection days"
              value={protectionDays}
              onChange={(e) => setProtectionDays(e.target.value)}
              className={inputClass}
            />
            <input
              type="number"
              min={0}
              max={168}
              aria-label="Registration lead notice hours"
              placeholder="Notice hours"
              value={leadNoticeHours}
              onChange={(e) => setLeadNoticeHours(e.target.value)}
              className={inputClass}
            />
            <select
              aria-label="Client phone registration mode"
              value={phoneMode}
              onChange={(e) => setPhoneMode(e.target.value as ClientRegistrationPhoneMode)}
              className={inputClass}
            >
              <option value="MASKED_LAST4">Masked Last 4 Digits</option>
              <option value="FULL_ON_VISIT_CONFIRM">Full on Visit Confirm</option>
            </select>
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
          Link a commercial project to configure client registration and broker protection terms.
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

        <form onSubmit={handleRequestBrokerExport} className="grid grid-cols-1 sm:grid-cols-4 gap-2">
          <select
            aria-label="Broker export package"
            value={exportPackageCode}
            onChange={(e) => setExportPackageCode(e.target.value as DeveloperBrokerExportPackageCode)}
            className={inputClass}
          >
            {(exportPackages.length > 0
              ? exportPackages
              : [
                  { code: 'VERIFIED_CP_ROSTER_EXPORT' as const, label: 'Verified CP Roster' },
                  { code: 'LOCALITY_CP_SHORTLIST_EXPORT' as const, label: 'Micro-Market CP Shortlist' },
                ]
            ).map((pkg) => (
              <option key={pkg.code} value={pkg.code}>
                {pkg.label}
              </option>
            ))}
          </select>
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
          Claim or link a commercial project to publish CP brokerage offers for TLC-verified brokers.
        </p>
      ) : (
        <form onSubmit={handleSaveOffer} className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] p-3.5 space-y-2.5">
          <div className="text-xs font-semibold text-[#202629] dark:text-[#F5F5F2]">
            Publish CP Brokerage Offer (Verified Brokers Only)
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <select
              aria-label="CP commission type"
              value={commissionType}
              onChange={(e) => setCommissionType(e.target.value as CpCommissionType)}
              className={inputClass}
            >
              <option value="SALE_PERCENT">Sale %</option>
              <option value="LEASE_MONTHS">Lease (Months Rent)</option>
              <option value="HYBRID">Hybrid %</option>
            </select>
            <input
              type="number"
              step="0.1"
              min="0.1"
              aria-label="Commission value"
              placeholder="Value"
              value={commissionValue}
              onChange={(e) => setCommissionValue(e.target.value)}
              className={inputClass}
            />
            <select
              aria-label="CP offer status"
              value={offerStatus}
              onChange={(e) => setOfferStatus(e.target.value as CpOfferStatus)}
              className={inputClass}
            >
              <option value="Active">Active</option>
              <option value="Paused">Paused</option>
              <option value="Archived">Archived</option>
            </select>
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
            {offerBusy ? 'Publishing…' : 'Save CP Offer'}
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
              <span className="shrink-0 rounded-full bg-[#F4F2EE] dark:bg-[#242B30] px-2.5 py-0.5 text-[11px] font-semibold">
                {o.status}
              </span>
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
            <div key={item.id} className="p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="min-w-0">
                <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">{item.brokerName}</span>
                {item.brokerCompany && <span className="text-[#646D72] dark:text-[#9AA3A8]"> · {item.brokerCompany}</span>}
                {item.brokerRera && <span className="text-[#646D72] dark:text-[#9AA3A8]"> · RERA {item.brokerRera}</span>}
                <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                  {item.projectName} · <strong>{item.status}</strong>
                </div>
              </div>
              {item.status === 'Pending' && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={empanelmentBusyId === item.id}
                    onClick={() => handleEmpanelmentDecision(item.id, 'Approved')}
                    className="min-h-10 rounded-lg bg-[#15803D] px-3 text-xs font-semibold text-white hover:bg-[#166534] disabled:opacity-50"
                  >
                    Approve CP
                  </button>
                  <button
                    type="button"
                    disabled={empanelmentBusyId === item.id}
                    onClick={() => handleEmpanelmentDecision(item.id, 'Rejected')}
                    className="min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] px-3 text-xs font-semibold text-[#202629] dark:text-[#F5F5F2] disabled:opacity-50"
                  >
                    Reject
                  </button>
                </div>
              )}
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
            {enquiriesCount} Project &amp; TLC-Routed Enquiries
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
    { id: 'cp-network', label: 'CP Network', Icon: Users },
    { id: 'cp-offers', label: 'CP Offers', badge: activeOffersCount || undefined, Icon: Handshake },
    { id: 'empanelment', label: 'Empanelment', badge: pendingEmpanelments || empanelments.length || undefined, Icon: BadgeCheck },
    { id: 'enquiries', label: 'Enquiries', badge: enquiriesCount || undefined, Icon: MessageSquare },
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
            {loading && <span className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">Syncing…</span>}
          </div>
          <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
            Manage your CP Network, brokerage offers, empanelment requests and project enquiries.
          </p>
        </div>
        {renderProjectSelector('Select active project for TLC Connect')}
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
                className={`inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-[#E96932] text-[#121619]'
                    : 'bg-[#F4F2EE] dark:bg-[#20272C] text-[#525A5F] dark:text-[#9AA3A8] hover:text-[#202629] dark:hover:text-[#F5F5F2]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{label}</span>
                {badge !== undefined && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                      active ? 'bg-[#121619]/15 text-[#121619]' : 'bg-white dark:bg-[#171C20] text-[#202629] dark:text-[#F5F5F2]'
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

        {connectTab === 'cp-network' && renderCpNetworkTab()}
        {connectTab === 'cp-offers' && renderCpOffersTab()}
        {connectTab === 'empanelment' && renderEmpanelmentTab()}
        {connectTab === 'enquiries' && renderEnquiriesTab()}

        {mode === 'full' && (
          <div className="border-t border-[#ECE9E3] dark:border-[#252C32] pt-4">
            {renderReconfirmationForm()}
          </div>
        )}
      </div>
    </section>
  );
};
