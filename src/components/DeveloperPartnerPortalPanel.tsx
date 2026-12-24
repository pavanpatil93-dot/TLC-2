import React, { useEffect, useState } from 'react';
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

interface DeveloperPartnerPortalPanelProps {
  associatedProjects: DirectoryProject[];
  selectedProjectId: string;
}

export const DeveloperPartnerPortalPanel: React.FC<DeveloperPartnerPortalPanelProps> = ({
  associatedProjects,
  selectedProjectId,
}) => {
  const activeProjectId = selectedProjectId || associatedProjects[0]?.id || '';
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
      tlcApi.listDeveloperCpOffers(),
      tlcApi.listDeveloperEmpanelments(),
      activeProjectId ? tlcApi.getDeveloperRegistrationTerms(activeProjectId) : Promise.resolve({ ok: false as const }),
      tlcApi.getDeveloperBrokerExportStatus(),
    ])
      .then(([rRes, oRes, eRes, tRes, expRes]) => {
        if (cancelled) return;
        if (rRes.ok && rRes.data?.readiness) setReadiness(rRes.data.readiness);
        if (oRes.ok && oRes.data?.offers) setCpOffers(oRes.data.offers);
        if (eRes.ok && eRes.data?.empanelments) setEmpanelments(eRes.data.empanelments);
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
        if (expRes.ok && expRes.data) {
          setExportPackages(expRes.data.packages ?? []);
          setExportRequests(expRes.data.requests ?? []);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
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

  return () => {
      cancelled = true;
    };
  }, [activeProjectId, reloadTick]);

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

  return (
    <div className="border-t border-[#ECE9E3] dark:border-[#252C32] pt-4 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wide text-[#202629] dark:text-[#F5F5F2]">
            Developer Completeness, 30-Day Reconfirmation &amp; CP Network
          </h3>
          <p className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
            Reach &gt;90% profile and project completeness to unlock unlimited eligible discovery. CP offers are visible strictly to TLC-verified Brokers.
          </p>
        </div>
        {loading && <span className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">Syncing…</span>}
      </div>

      {statusMessage && (
        <div
          role="status"
          className="rounded-lg border border-[#DCD8D0] bg-[#F8F7F4] px-3 py-2 text-xs text-[#202629] dark:border-[#2F373D] dark:bg-[#121619] dark:text-[#F5F5F2]"
        >
          {statusMessage}
        </div>
      )}

      {/* P1-03: Completeness & Progressive Contact-Access Engine */}
      {readiness && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="rounded-lg border border-[#ECE9E3] bg-[#FBF9F5] dark:border-[#272E34] dark:bg-[#242B30] p-3 space-y-1">
            <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">Overall Completeness</div>
            <div className="text-lg font-bold text-[#202629] dark:text-[#F5F5F2]">
              {readiness.overallCompletenessPct}%{' '}
              <span className="text-xs font-normal text-[#646D72] dark:text-[#9AA3A8]">
                (Profile {readiness.profileCompletenessPct}% · Projects {readiness.projectCompletenessPct}%)
              </span>
            </div>
            <div className="text-[11px] font-semibold">
              {readiness.unlimitedEligibleDiscovery ? (
                <span className="text-[#15803D] dark:text-[#4ADE80]">Unlimited Eligible Discovery Unlocked (&gt;90%)</span>
              ) : (
                <span className="text-[#B84514] dark:text-[#FDBA74]">
                  Progressive Gated ({readiness.thresholdPct}%+ required)
                </span>
              )}
            </div>
          </div>

          <div className="rounded-lg border border-[#ECE9E3] bg-[#FBF9F5] dark:border-[#272E34] dark:bg-[#242B30] p-3 space-y-1">
            <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">30-Day Stock Reconfirmation</div>
            <div className="text-lg font-bold text-[#202629] dark:text-[#F5F5F2]">
              {readiness.dueReconfirmationCount} due
            </div>
            <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
              Cycle: every {readiness.reconfirmationCycleDays} days · Beta paid services disabled
            </div>
          </div>

          <div className="rounded-lg border border-[#ECE9E3] bg-[#FBF9F5] dark:border-[#272E34] dark:bg-[#242B30] p-3 space-y-1">
            <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">Missing to Unlock &gt;90%</div>
            <div className="text-xs text-[#202629] dark:text-[#F5F5F2]">
              {readiness.missingProfileFields.length > 0
                ? readiness.missingProfileFields.join(', ')
                : readiness.projectChecks.flatMap((p) => p.missingFields).slice(0, 4).join(', ') ||
                  'All core developer & project fields complete'}
            </div>
          </div>
        </div>
      )}

      {/* P1-03: 30-Day Inventory Reconfirmation Form */}
      {activeProjectId && (
        <form onSubmit={handleReconfirm} className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] p-3 space-y-2">
          <div className="text-xs font-semibold text-[#202629] dark:text-[#F5F5F2]">
            Confirm Current Stock Status (30-Day Cycle)
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
            <select
              aria-label="Project stock reconfirmation status"
              value={reconfirmStatus}
              onChange={(e) => setReconfirmStatus(e.target.value as 'Active' | 'Limited' | 'Sold Out')}
              className="min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-2.5 text-xs text-[#202629] dark:text-[#F5F5F2] focus-visible:outline-2 focus-visible:outline-[#E96932]"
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
              className="min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 text-xs text-[#202629] dark:text-[#F5F5F2] focus-visible:outline-2 focus-visible:outline-[#E96932]"
            />
            <input
              type="text"
              aria-label="Reconfirmation note"
              placeholder="Stock note (optional)"
              value={reconfirmNote}
              onChange={(e) => setReconfirmNote(e.target.value)}
              className="min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 text-xs text-[#202629] dark:text-[#F5F5F2] focus-visible:outline-2 focus-visible:outline-[#E96932]"
            />
            <button
              type="submit"
              disabled={reconfirmBusy}
              className="min-h-11 rounded-lg bg-[#E96932] hover:bg-[#D85A24] px-3 text-xs font-semibold text-[#121619] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-[#E96932]"
            >
              {reconfirmBusy ? 'Confirming…' : 'Confirm 30-Day Stock'}
            </button>
          </div>
        </form>
      )}

      {/* P1-04: CP Brokerage Offers + Project Client Registration Terms */}
      {activeProjectId && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <form onSubmit={handleSaveOffer} className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] p-3 space-y-2.5">
            <div className="text-xs font-semibold text-[#202629] dark:text-[#F5F5F2]">
              Publish CP Brokerage Offer (Verified Brokers Only)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <select
                aria-label="CP commission type"
                value={commissionType}
                onChange={(e) => setCommissionType(e.target.value as CpCommissionType)}
                className="min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-2.5 text-xs text-[#202629] dark:text-[#F5F5F2] focus-visible:outline-2 focus-visible:outline-[#E96932]"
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
                className="min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 text-xs text-[#202629] dark:text-[#F5F5F2] focus-visible:outline-2 focus-visible:outline-[#E96932]"
              />
              <select
                aria-label="CP offer status"
                value={offerStatus}
                onChange={(e) => setOfferStatus(e.target.value as CpOfferStatus)}
                className="min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-2.5 text-xs text-[#202629] dark:text-[#F5F5F2] focus-visible:outline-2 focus-visible:outline-[#E96932]"
              >
                <option value="Active">Active</option>
                <option value="Paused">Paused</option>
                <option value="Archived">Archived</option>
              </select>
            </div>
            <input
              type="text"
              aria-label="CP payment terms"
              placeholder="Payment terms (e.g., 15 working days from agreement)"
              value={paymentTerms}
              onChange={(e) => setPaymentTerms(e.target.value)}
              className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 text-xs text-[#202629] dark:text-[#F5F5F2] focus-visible:outline-2 focus-visible:outline-[#E96932]"
            />
            <input
              type="text"
              aria-label="CP offer notes"
              placeholder="Special slabs / kicker notes (optional)"
              value={offerNotes}
              onChange={(e) => setOfferNotes(e.target.value)}
              className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 text-xs text-[#202629] dark:text-[#F5F5F2] focus-visible:outline-2 focus-visible:outline-[#E96932]"
            />
            <button
              type="submit"
              disabled={offerBusy}
              className="min-h-11 rounded-lg bg-[#E96932] hover:bg-[#D85A24] px-4 text-xs font-semibold text-[#121619] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-[#E96932]"
            >
              {offerBusy ? 'Publishing…' : 'Save CP Brokerage Offer'}
            </button>

            {cpOffers.length > 0 && (
              <div className="pt-2 space-y-1.5 border-t border-[#ECE9E3] dark:border-[#252C32]">
                {cpOffers.slice(0, 4).map((o) => (
                  <div key={o.id} className="flex items-center justify-between text-xs gap-2">
                    <span className="truncate text-[#202629] dark:text-[#F5F5F2]">
                      <strong>{o.projectName}</strong> · {o.commissionValue}
                      {o.commissionType === 'LEASE_MONTHS' ? ' mo rent' : '%'} · {o.paymentTerms}
                    </span>
                    <span className="shrink-0 rounded-full bg-[#F4F2EE] dark:bg-[#242B30] px-2 py-0.5 text-[10px] font-semibold">
                      {o.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </form>

          <form onSubmit={handleSaveTerms} className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#202629] dark:text-[#F5F5F2]">
                Client Registration &amp; Protection Terms
              </span>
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
                className="min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 text-xs text-[#202629] dark:text-[#F5F5F2] focus-visible:outline-2 focus-visible:outline-[#E96932]"
              />
              <input
                type="number"
                min={0}
                max={168}
                aria-label="Registration lead notice hours"
                placeholder="Notice hours"
                value={leadNoticeHours}
                onChange={(e) => setLeadNoticeHours(e.target.value)}
                className="min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 text-xs text-[#202629] dark:text-[#F5F5F2] focus-visible:outline-2 focus-visible:outline-[#E96932]"
              />
              <select
                aria-label="Client phone registration mode"
                value={phoneMode}
                onChange={(e) => setPhoneMode(e.target.value as ClientRegistrationPhoneMode)}
                className="min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-2.5 text-xs text-[#202629] dark:text-[#F5F5F2] focus-visible:outline-2 focus-visible:outline-[#E96932]"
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
                className="rounded border-[#DCD8D0]"
              />
              Require joint site visit with TLC / Sourcing Manager
            </label>
            <input
              type="text"
              aria-label="Client registration terms summary"
              placeholder="Registration policy summary"
              value={termsSummary}
              onChange={(e) => setTermsSummary(e.target.value)}
              className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 text-xs text-[#202629] dark:text-[#F5F5F2] focus-visible:outline-2 focus-visible:outline-[#E96932]"
            />
            <button
              type="submit"
              disabled={termsBusy}
              className="min-h-11 rounded-lg bg-[#E96932] hover:bg-[#D85A24] px-4 text-xs font-semibold text-[#121619] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-[#E96932]"
            >
              {termsBusy ? 'Saving…' : 'Save Registration Terms'}
            </button>
          </form>
        </div>
      )}

      {/* P1-04: CP Empanelment Queue */}
      <div className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] p-3 space-y-2">
        <div className="text-xs font-semibold text-[#202629] dark:text-[#F5F5F2]">
          Channel Partner (CP) Empanelment Requests ({empanelments.length})
        </div>
        {empanelments.length === 0 ? (
          <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
            No CP empanelment applications received for your commercial projects yet.
          </p>
        ) : (
          <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32]">
            {empanelments.map((item) => (
              <div key={item.id} className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">{item.brokerName}</span>
                  {item.brokerCompany && <span className="text-[#646D72] dark:text-[#9AA3A8]"> · {item.brokerCompany}</span>}
                  {item.brokerRera && <span className="text-[#646D72] dark:text-[#9AA3A8]"> · RERA {item.brokerRera}</span>}
                  <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                    {item.projectName} · Status: <strong>{item.status}</strong>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {item.status === 'Pending' && (
                    <>
                      <button
                        type="button"
                        disabled={empanelmentBusyId === item.id}
                        onClick={() => handleEmpanelmentDecision(item.id, 'Approved')}
                        className="min-h-11 rounded-lg bg-[#15803D] px-3 text-xs font-semibold text-white hover:bg-[#166534] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-[#E96932]"
                      >
                        Approve CP
                      </button>
                      <button
                        type="button"
                        disabled={empanelmentBusyId === item.id}
                        onClick={() => handleEmpanelmentDecision(item.id, 'Rejected')}
                        className="min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] px-3 text-xs font-semibold text-[#202629] dark:text-[#F5F5F2] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-[#E96932]"
                      >
                        Reject
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* P1-05 (Rule 28): Authorized Broker-Database Export Infrastructure (Disabled Pricing During Beta) */}
      <div className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] p-3 space-y-2.5">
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
            className="min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-2.5 text-xs text-[#202629] dark:text-[#F5F5F2] focus-visible:outline-2 focus-visible:outline-[#E96932]"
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
            className="min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 text-xs text-[#202629] dark:text-[#F5F5F2] focus-visible:outline-2 focus-visible:outline-[#E96932]"
          />
          <input
            type="text"
            aria-label="Business purpose for broker export"
            placeholder="Outreach purpose (min 10 chars)"
            value={exportPurpose}
            onChange={(e) => setExportPurpose(e.target.value)}
            className="min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 text-xs text-[#202629] dark:text-[#F5F5F2] focus-visible:outline-2 focus-visible:outline-[#E96932]"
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
};
