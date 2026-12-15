import React, { useMemo, useState } from 'react';
import type { BrokerProfile } from '../types/tlc';
import { useTlcStore } from '../store/useTlcStore';
import { canManageBrokerNetwork } from '../utils/permissions';
import { BROKER_ONBOARDING_QUEUES, summarizeBrokerOnboarding, getBrokerOnboardingReadiness, type BrokerOnboardingQueue } from '../utils/brokerPartnerMatch';

const QUEUE_LABELS: Record<BrokerOnboardingQueue, string> = {
  details: 'Complete profile details', ready: 'Ready for assisted invitation',
  review: 'TLC verification / claim review', claimed: 'Claimed and verified', restricted: 'Restricted access',
};
const ACTION_LABELS: Record<BrokerOnboardingQueue, string> = {
  details: 'Complete profile', ready: 'Open invitation', review: 'Inspect profile',
  claimed: 'View profile', restricted: 'Inspect restrictions',
};
const PAGE_SIZE = 20;

export function BrokerOnboardingDashboard({ onEdit }: { onEdit: (profile: BrokerProfile) => void }) {
  const { activeAccount, isAuthenticated, isStaffSession, portalView, brokerProfiles } = useTlcStore();
  const allowed = isAuthenticated && isStaffSession && portalView === 'admin' &&
    activeAccount.status === 'Active' && canManageBrokerNetwork(activeAccount.role);
  const summary = useMemo(() => allowed ? summarizeBrokerOnboarding(brokerProfiles) : null, [allowed, brokerProfiles]);
  const [queue, setQueue] = useState<BrokerOnboardingQueue>('details');
  const [page, setPage] = useState(1);
  if (!summary) return null;
  const records = summary.queues[queue];
  const pages = Math.max(1, Math.ceil(records.length / PAGE_SIZE));
  const currentPage = Math.min(page, pages);
  return (
    <section aria-label="Broker onboarding dashboard" className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 sm:p-5 space-y-4">
      <header>
        <h3 className="text-base font-bold">Broker onboarding &amp; readiness</h3>
        <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Current states of loaded commercial and land/multi-segment profile IDs, not historical funnel events or unique people. No invitation delivery or conversion measurement is available.</p>
      </header>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
        <div className="rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] p-3"><strong className="block text-xl">{summary.total}</strong>Recorded commercial profile IDs</div>
        {BROKER_ONBOARDING_QUEUES.map(key => (
          <button key={key} type="button" aria-pressed={queue === key} onClick={() => { setQueue(key); setPage(1); }}
            className={`min-h-16 text-left rounded-lg border p-3 ${queue === key ? 'border-[#E96932]' : 'border-[#DCD8D0] dark:border-[#2F373D]'}`}>
            <strong className="block text-xl">{summary.queues[key].length}</strong>{QUEUE_LABELS[key]}
          </button>
        ))}
      </div>
      <p className="text-xs">Duplicate ID groups held out for review: {summary.duplicateGroups}. Noncommercial IDs excluded: {summary.excluded}. Rows without ID excluded: {summary.missingId}.</p>
      <div className="rounded-lg bg-[#F8F7F4] dark:bg-[#121619] p-3 text-xs space-y-2">
        <h4 className="font-semibold">Classification gaps</h4>
        <p>Among {summary.activeClassifiable} non-restricted, nonduplicate commercial profile IDs. Gaps may overlap.</p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <span><strong>{summary.missingMarket}</strong> missing recognised micro-market</span>
          <span><strong>{summary.missingSpecialisation}</strong> missing recognised specialisation</span>
          <span><strong>{summary.missingMobile}</strong> missing valid-format mobile</span>
        </div>
      </div>
      <div className="space-y-2">
        <h4 className="font-semibold text-sm">{QUEUE_LABELS[queue]} ({records.length})</h4>
        {!records.length && <p className="text-xs">No records in this queue from the loaded directory.</p>}
        {records.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE).map(profile => {
          const readiness = getBrokerOnboardingReadiness(profile);
          return (
            <div key={profile.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E6E3DD] dark:border-[#272E34] pt-2 text-xs">
              <div className="min-w-0 break-words">
                <div className="font-semibold">{profile.name || 'Unnamed profile'}{profile.company ? ' · ' + profile.company : ''}</div>
                <p>{readiness.stage} · {readiness.complete}/{readiness.total} recorded details</p>
                {queue === 'details' && <p>{readiness.checks.filter(c => !c.complete).map(c => c.label).join(' · ')}</p>}
                {queue === 'review' && <p>Recorded verification: {profile.verificationStatus}</p>}
              </div>
              <button type="button" onClick={() => onEdit(profile)} className="min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] px-3 font-semibold">{ACTION_LABELS[queue]}</button>
            </div>
          );
        })}
        {pages > 1 && <div className="flex items-center justify-between gap-2 text-xs">
          <button type="button" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)} className="min-h-11 px-3 disabled:opacity-40">Previous</button>
          <span>Page {currentPage} of {pages}</span>
          <button type="button" disabled={currentPage === pages} onClick={() => setPage(currentPage + 1)} className="min-h-11 px-3 disabled:opacity-40">Next</button>
        </div>}
      </div>
      <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Readiness is not permission to contact, proof of identity, or an approval. Review or restricted records require the existing TLC governance process. No actions here approve claims or send messages.</p>
    </section>
  );
}
