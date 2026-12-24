import React, { useEffect, useState } from 'react';
import { tlcApi } from '../lib/apiClient';
import type {
  DeveloperCpBrokerageOffer,
  DeveloperCpEmpanelment,
  SourcingManagerDiscoveryItem,
} from '../types/tlc';

export const BrokerDeveloperHubTab: React.FC = () => {
  const [offers, setOffers] = useState<DeveloperCpBrokerageOffer[]>([]);
  const [empanelments, setEmpanelments] = useState<DeveloperCpEmpanelment[]>([]);
  const [sourcingProjects, setSourcingProjects] = useState<SourcingManagerDiscoveryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [gateError, setGateError] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [applyingProjectId, setApplyingProjectId] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setGateError(null);
    Promise.all([
      tlcApi.listBrokerHubCpOffers(),
      tlcApi.listBrokerHubEmpanelments(),
      tlcApi.listBrokerHubSourcingManagers(),
    ])
      .then(([oRes, eRes, sRes]) => {
        if (cancelled) return;
        if (!oRes.ok && oRes.code === 'VERIFIED_BROKER_REQUIRED') {
          setGateError(oRes.message || 'Complete TLC Broker verification to unlock Developer CP offers and sourcing contacts.');
          return;
        }
        if (oRes.ok && oRes.data?.offers) setOffers(oRes.data.offers);
        if (eRes.ok && eRes.data?.empanelments) setEmpanelments(eRes.data.empanelments);
        if (sRes.ok && sRes.data?.projects) setSourcingProjects(sRes.data.projects);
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
    const res = await tlcApi.applyDeveloperCpEmpanelment(projectId, {
      note: 'Applying for project CP empanelment via TLC Verified Broker Hub.',
    });
    setApplyingProjectId(null);
    if (res.ok && res.data?.empanelment) {
      setActionMessage(`Empanelment request submitted for ${res.data.empanelment.projectName}.`);
      setReloadTick((t) => t + 1);
    } else {
      setActionMessage(res.message || 'Unable to apply for CP empanelment.');
    }
  };

  if (loading) {
    return (
      <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 text-xs text-[#646D72] dark:text-[#9AA3A8]">
        Loading verified Developer CP offers and sourcing managers…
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
            No active developer CP brokerage offers published yet.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {offers.map((offer) => {
              const emp = empanelmentByProject.get(offer.projectId);
              return (
                <div
                  key={offer.id}
                  className="rounded-lg border border-[#ECE9E3] dark:border-[#272E34] bg-[#FBF9F5] dark:bg-[#242B30] p-3 space-y-2 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-bold text-[#202629] dark:text-[#F5F5F2]">{offer.projectName}</div>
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
                        onClick={() => handleApplyEmpanelment(offer.projectId)}
                        className="min-h-11 rounded-lg bg-[#E96932] hover:bg-[#D85A24] px-3 text-xs font-semibold text-[#121619] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-[#E96932]"
                      >
                        {applyingProjectId === offer.projectId ? 'Applying…' : 'Apply Empanelment'}
                      </button>
                    )}
                  </div>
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
