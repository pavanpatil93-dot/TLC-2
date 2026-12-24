import React, { useEffect, useState } from 'react';
import { Building2, ExternalLink } from 'lucide-react';
import { tlcApi } from '../lib/apiClient';
import { useTlcStore } from '../store/useTlcStore';
import type {
  DeveloperCpBrokerageOffer,
  DeveloperCpEmpanelment,
  SourcingManagerDiscoveryItem,
} from '../types/tlc';

interface VerifiedHubProject {
  id: string;
  officialName: string;
  locality: string;
  developerName: string;
  category: string;
  reraNumber: string;
  areaRange: string;
  priceRange: string;
  developerStockStatus: string;
  soldOutTlcRouting: boolean;
  activeOffer: DeveloperCpBrokerageOffer | null;
  myEmpanelment: DeveloperCpEmpanelment | null;
}

export const BrokerDeveloperHubTab: React.FC = () => {
  const { projects, openProjectPage } = useTlcStore();
  const [offers, setOffers] = useState<DeveloperCpBrokerageOffer[]>([]);
  const [verifiedProjects, setVerifiedProjects] = useState<VerifiedHubProject[]>([]);
  const [empanelments, setEmpanelments] = useState<DeveloperCpEmpanelment[]>([]);
  const [sourcingProjects, setSourcingProjects] = useState<SourcingManagerDiscoveryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [gateError, setGateError] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [applyingProjectId, setApplyingProjectId] = useState<string | null>(null);
  const [applyTargetId, setApplyTargetId] = useState<string | null>(null);
  const [applyNote, setApplyNote] = useState('');
  const [applyTeamSize, setApplyTeamSize] = useState('');
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setGateError(null);
    Promise.all([
      tlcApi.listBrokerHubCpOffers(),
      tlcApi.listBrokerHubEmpanelments(),
      tlcApi.listBrokerHubSourcingManagers(),
      tlcApi.listBrokerHubVerifiedProjects(),
    ])
      .then(([oRes, eRes, sRes, pRes]) => {
        if (cancelled) return;
        if (!oRes.ok && oRes.code === 'VERIFIED_BROKER_REQUIRED') {
          setGateError(
            oRes.message || 'Complete TLC Broker verification to unlock Developer CP offers and sourcing contacts.',
          );
          return;
        }
        if (oRes.ok && oRes.data?.offers) setOffers(oRes.data.offers);
        if (eRes.ok && eRes.data?.empanelments) setEmpanelments(eRes.data.empanelments);
        if (sRes.ok && sRes.data?.projects) setSourcingProjects(sRes.data.projects);
        if (pRes.ok && pRes.data?.projects) setVerifiedProjects(pRes.data.projects);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadTick]);

  const handleApplyEmpanelment = async (projectId: string) => {
    setApplyingProjectId(projectId);
    setActionMessage(null);
    const parsedTeam = applyTeamSize.trim() ? Number(applyTeamSize) : undefined;
    const res = await tlcApi.applyDeveloperCpEmpanelment(projectId, {
      note: applyNote.trim() || 'Applying for project CP empanelment via TLC Verified Broker Hub.',
      ...(parsedTeam && Number.isInteger(parsedTeam) && parsedTeam > 0 ? { proposedTeamSize: parsedTeam } : {}),
    });
    setApplyingProjectId(null);
    if (res.ok && res.data?.empanelment) {
      setActionMessage(`Empanelment request submitted for ${res.data.empanelment.projectName}.`);
      setApplyTargetId(null);
      setApplyNote('');
      setApplyTeamSize('');
      setReloadTick((t) => t + 1);
    } else {
      setActionMessage(res.message || 'Unable to apply for CP empanelment.');
    }
  };

  if (loading) {
    return (
      <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 text-xs text-[#646D72] dark:text-[#9AA3A8]">
        Loading verified developer projects, CP offers, and sourcing managers…
      </div>
    );
  }

  if (gateError) {
    return (
      <div
        role="status"
        className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900 dark:border-amber-500/40 dark:bg-[#2A2112] dark:text-[#FCD34D]"
      >
        <strong>Verified Channel Partner Access Only:</strong> {gateError}
      </div>
    );
  }

  const empanelmentByProject = new Map(empanelments.map((e) => [e.projectId, e]));

  const openProjectById = (projectId: string) => {
    const match = projects.find((p) => p.id === projectId);
    if (match) openProjectPage(match);
  };

  return (
    <div className="space-y-4">
      {actionMessage && (
        <div
          role="status"
          className="rounded-lg border border-[#DCD8D0] bg-[#F8F7F4] px-3 py-2 text-xs text-[#202629] dark:border-[#2F373D] dark:bg-[#121619] dark:text-[#F5F5F2]"
        >
          {actionMessage}
        </div>
      )}

      {/* Active CP Brokerage Offers & Client Registration Terms */}
      <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 space-y-3">
        <div>
          <h3 className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2]">
            Developer CP Brokerage Offers &amp; Registration Terms
          </h3>
          <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
            Verified-broker-only commercial slabs, client protection windows, and project CP empanelment.
          </p>
        </div>

        {offers.length === 0 ? (
          <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
            No active developer CP brokerage offers published yet. Browse verified developer projects below to apply for empanelment.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {offers.map((offer) => {
              const emp = empanelmentByProject.get(offer.projectId);
              const isComposerOpen = applyTargetId === offer.projectId;
              return (
                <div
                  key={offer.id}
                  className="rounded-lg border border-[#ECE9E3] dark:border-[#272E34] bg-[#FBF9F5] dark:bg-[#242B30] p-3 space-y-2 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <button
                        type="button"
                        onClick={() => openProjectById(offer.projectId)}
                        className="font-bold text-[#202629] dark:text-[#F5F5F2] hover:text-[#E96932] inline-flex items-center gap-1"
                      >
                        <span>{offer.projectName}</span>
                        <ExternalLink className="w-3 h-3" />
                      </button>
                      <div className="text-[#B84514] dark:text-[#FDBA74] font-semibold">
                        {offer.commissionValue}
                        {offer.commissionType === 'LEASE_MONTHS' ? ' Months Rent' : '% Brokerage'} · {offer.paymentTerms}
                      </div>
                    </div>
                    {emp ? (
                      <span className="rounded-full bg-[#F0FDF4] px-2.5 py-1 text-[11px] font-semibold text-[#15803D]">
                        Empanelment: {emp.status}
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={applyingProjectId === offer.projectId}
                        onClick={() => setApplyTargetId(isComposerOpen ? null : offer.projectId)}
                        className="min-h-10 rounded-lg bg-[#E96932] hover:bg-[#D85A24] px-3 text-xs font-semibold text-[#121619] disabled:opacity-60"
                      >
                        Apply Empanelment
                      </button>
                    )}
                  </div>
                  {isComposerOpen && !emp && (
                    <div className="rounded-lg border border-[#E96932]/40 bg-white dark:bg-[#171C20] p-2.5 space-y-2">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <input
                          type="number"
                          inputMode="numeric"
                          min="1"
                          max="500"
                          value={applyTeamSize}
                          onChange={(e) => setApplyTeamSize(e.target.value)}
                          placeholder="Team size (optional)"
                          className="min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent px-2.5 text-xs"
                        />
                        <input
                          type="text"
                          value={applyNote}
                          onChange={(e) => setApplyNote(e.target.value)}
                          placeholder="Brief client focus / micro-market note"
                          className="sm:col-span-2 min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent px-2.5 text-xs"
                        />
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={applyingProjectId === offer.projectId}
                          onClick={() => void handleApplyEmpanelment(offer.projectId)}
                          className="min-h-10 px-3 rounded-lg bg-[#E96932] text-[#121619] font-semibold"
                        >
                          {applyingProjectId === offer.projectId ? 'Submitting…' : 'Submit Empanelment'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setApplyTargetId(null)}
                          className="min-h-10 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D]"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                  {offer.notes && <p className="text-[#646D72] dark:text-[#9AA3A8]">{offer.notes}</p>}
                  {offer.registrationTerms && (
                    <div className="rounded border border-[#E6E3DD] dark:border-[#2F373D] bg-white dark:bg-[#171C20] p-2 text-[11px] space-y-0.5">
                      <div className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                        Client Registration Terms (Rev {offer.registrationTerms.revision})
                      </div>
                      <div className="text-[#646D72] dark:text-[#9AA3A8]">
                        Protection: {offer.registrationTerms.protectionWindowDays} days · Notice:{' '}
                        {offer.registrationTerms.registrationLeadNoticeHours}h ·{' '}
                        {offer.registrationTerms.clientPhoneMode === 'MASKED_LAST4'
                          ? 'Masked Last 4 Digits'
                          : 'Full Mobile on Visit Confirm'}
                      </div>
                      <div className="text-[#444D52] dark:text-[#B4BDC2]">{offer.registrationTerms.termsSummary}</div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Verified Developer Projects Directory */}
      <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Building2 className="w-4 h-4 text-[#E96932]" />
          <div>
            <h3 className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2]">
              Verified Developer Projects ({verifiedProjects.length})
            </h3>
            <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
              Explore developer-linked commercial projects and request CP empanelment.
            </p>
          </div>
        </div>
        {verifiedProjects.length === 0 ? (
          <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
            Verified developer projects will appear here as developers link their commercial stock.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {verifiedProjects.slice(0, 12).map((proj) => {
              const emp = proj.myEmpanelment || empanelmentByProject.get(proj.id);
              return (
                <div
                  key={proj.id}
                  className="rounded-lg border border-[#ECE9E3] dark:border-[#272E34] p-3 text-xs space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <button
                        type="button"
                        onClick={() => openProjectById(proj.id)}
                        className="font-bold text-[#202629] dark:text-[#F5F5F2] hover:text-[#E96932] text-left"
                      >
                        {proj.officialName}
                      </button>
                      <p className="text-[#646D72] dark:text-[#9AA3A8]">
                        {proj.locality} · {proj.developerName || 'Verified Developer'}
                        {proj.reraNumber ? ` · RERA ${proj.reraNumber}` : ''}
                      </p>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${
                        proj.soldOutTlcRouting
                          ? 'bg-amber-50 text-amber-800'
                          : 'bg-emerald-50 text-emerald-700'
                      }`}
                    >
                      {proj.developerStockStatus || 'Available'}
                    </span>
                  </div>
                  {(proj.areaRange || proj.priceRange) && (
                    <p className="text-[11px] text-[#444D52] dark:text-[#B4BDC2]">
                      {[proj.areaRange, proj.priceRange].filter(Boolean).join(' · ')}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => openProjectById(proj.id)}
                      className="min-h-9 px-2.5 rounded-md border border-[#DCD8D0] dark:border-[#2F373D] font-semibold"
                    >
                      View Project
                    </button>
                    {proj.soldOutTlcRouting ? (
                      <span className="text-[11px] text-[#B84514]">Resale/Lease via TLC (+91 9766880099)</span>
                    ) : emp ? (
                      <span className="rounded-full bg-[#F0FDF4] px-2.5 py-1 text-[11px] font-semibold text-[#15803D]">
                        Empanelment: {emp.status}
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={applyingProjectId === proj.id}
                        onClick={() => void handleApplyEmpanelment(proj.id)}
                        className="min-h-9 px-3 rounded-md bg-[#E96932] text-[#121619] font-semibold"
                      >
                        {applyingProjectId === proj.id ? 'Applying…' : 'Apply Empanelment'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Sourcing Manager Discovery */}
      <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 space-y-3">
        <div>
          <h3 className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2]">
            Developer Sourcing Manager Discovery
          </h3>
          <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
            Active commercial project sourcing POCs. Sold-out projects route exclusively through TLC Concierge (+91 9766880099).
          </p>
        </div>

        {sourcingProjects.length === 0 ? (
          <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
            No developer sourcing managers registered yet.
          </p>
        ) : (
          <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32]">
            {sourcingProjects.map((proj) => (
              <div key={proj.projectId} className="py-2.5 text-xs space-y-1">
                <div className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                  {proj.projectName} {proj.locality ? `· ${proj.locality}` : ''}
                </div>
                {proj.soldOutTlcRouting ? (
                  <div className="text-[#B84514] dark:text-[#FDBA74]">
                    Sold Out · {proj.routedTo || 'TLC Concierge (+91 9766880099)'}
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-3 text-[#444D52] dark:text-[#B4BDC2]">
                    {proj.sourcingManagers.map((sm) => (
                      <span key={sm.id}>
                        {sm.name} · {sm.phone}
                        {sm.email ? ` · ${sm.email}` : ''}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
