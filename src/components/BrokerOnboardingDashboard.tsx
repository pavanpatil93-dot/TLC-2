import React, { useEffect, useMemo, useState } from 'react';
import { apiRequest } from '../lib/apiClient';
import type { BrokerProfile } from '../types/tlc';
import { useTlcStore } from '../store/useTlcStore';
import { canManageBrokerNetwork } from '../utils/permissions';
import { BROKER_ONBOARDING_QUEUES, summarizeBrokerOnboarding, getBrokerOnboardingReadiness, readBrokerDirectorySnapshot, filterBrokerOnboardingQueue, type BrokerOnboardingQueue } from '../utils/brokerPartnerMatch';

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
  if (!allowed) return null;
  return <ScopedBrokerOnboardingDashboard key={activeAccount.id} onEdit={onEdit} workspaceProfiles={brokerProfiles} />;
}

type DirectoryResult = {
  source: readonly BrokerProfile[];
  revision: number;
} & ({ status: 'ready'; items: BrokerProfile[]; receivedAt: number } |
     { status: 'error'; message: string });

function ScopedBrokerOnboardingDashboard({ onEdit, workspaceProfiles }: {
  onEdit: (profile: BrokerProfile) => void;
  workspaceProfiles: readonly BrokerProfile[];
}) {
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<DirectoryResult | null>(null);
  const [queue, setQueue] = useState<BrokerOnboardingQueue>('details');
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const fail = (message: string) => {
      if (active) setResult({ source: workspaceProfiles, revision, status: 'error', message });
    };
    const timeout = window.setTimeout(() => {
      fail('The directory request timed out. Refresh to try again.');
      controller.abort();
    }, 15000);
    void (async () => {
      try {
        // Reuse existing same-origin authenticated transport; avoid a second independent session renewal.
        const response = await apiRequest<unknown>('/api/brokers', {
          method: 'GET', cache: 'no-store', signal: controller.signal,
        }, false);
        if (!active || controller.signal.aborted) return;
        if (!response.ok) {
          fail(response.status === 401 || response.status === 403
            ? 'Directory access could not be verified. Check your staff session and refresh.'
            : 'The broker directory is unavailable. Refresh to try again.');
          return;
        }
        const items = readBrokerDirectorySnapshot(response.data);
        if (!items) { fail('The directory returned incomplete or invalid data. Refresh to try again.'); return; }
        setResult({ source: workspaceProfiles, revision, status: 'ready', items, receivedAt: Date.now() });
      } catch {
        if (!controller.signal.aborted) fail('The broker directory could not be loaded. Refresh to try again.');
      } finally {
        window.clearTimeout(timeout);
      }
    })();
    return () => {
      active = false;
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [workspaceProfiles, revision]);

  const current = result?.source === workspaceProfiles && result.revision === revision ? result : null;
  const summary = useMemo(() => current?.status === 'ready' ? summarizeBrokerOnboarding(current.items) : null, [current]);
  const workspaceCounts = useMemo(() => {
    const ids = new Map<string, number>();
    for (const profile of workspaceProfiles) ids.set(profile.id, (ids.get(profile.id) || 0) + 1);
    return ids;
  }, [workspaceProfiles]);
  const refresh = () => { setPage(1); setRevision(value => value + 1); };
  if (!summary || current?.status !== 'ready') return (
    <section aria-label="Broker onboarding dashboard" aria-busy={!current} className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 sm:p-5 space-y-3">
      <h3 className="text-base font-bold">Broker onboarding &amp; readiness</h3>
      {current?.status === 'error'
        ? <p role="alert" className="text-xs">{current.message} Counts and actions are unavailable.</p>
        : <p role="status" className="text-xs">Loading verified directory response… Counts and actions will appear after a successful response.</p>}
      <button type="button" onClick={refresh} disabled={!current} className="min-h-11 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-semibold disabled:opacity-50">Refresh directory</button>
    </section>
  );
  const records = filterBrokerOnboardingQueue(summary.queues[queue], query);
  const pages = Math.max(1, Math.ceil(records.length / PAGE_SIZE));
  const currentPage = Math.min(page, pages);
  return (
    <section aria-label="Broker onboarding dashboard" className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 sm:p-5 space-y-4">
      <header>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h3 className="text-base font-bold">Broker onboarding &amp; readiness</h3>
          <button type="button" onClick={refresh} className="min-h-11 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-semibold">Refresh directory</button>
        </div>
        <p className="text-xs">Directory response received: {new Date(current.receivedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST</p>
        <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Current recorded commercial and land/multi-segment profile IDs from the successful server response, not historical funnel events or unique people. No invitation delivery or conversion measurement is available.</p>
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
        <h4 className="font-semibold text-sm">{QUEUE_LABELS[queue]} ({records.length} of {summary.queues[queue].length})</h4>
        <label className="block text-xs font-medium">Search this queue
          <input type="search" value={query} onChange={event => { setQuery(event.target.value); setPage(1); }}
            placeholder="Name, company, location or specialisation" className="mt-1 block min-h-11 w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent px-3" />
        </label>
        {!records.length && <p className="text-xs">{query.trim() ? 'No matching records in this queue.' : 'No records in this queue from the successful directory response.'}</p>}
        {records.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE).map(profile => {
          const readiness = getBrokerOnboardingReadiness(profile);
          const canEdit = workspaceCounts.get(profile.id) === 1;
          return (
            <div key={profile.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E6E3DD] dark:border-[#272E34] pt-2 text-xs">
              <div className="min-w-0 break-words">
                <div className="font-semibold">{profile.name || 'Unnamed profile'}{profile.company ? ' · ' + profile.company : ''}</div>
                <p>{readiness.stage} · {readiness.complete}/{readiness.total} recorded details</p>
                {queue === 'details' && <p>{readiness.checks.filter(c => !c.complete).map(c => c.label).join(' · ')}</p>}
                {queue === 'review' && <p>Recorded verification: {profile.verificationStatus}</p>}
              </div>
              <div>
                <button type="button" disabled={!canEdit} onClick={() => onEdit(profile)} className="min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] px-3 font-semibold disabled:opacity-50">{ACTION_LABELS[queue]}</button>
                {!canEdit && <p className="text-xs">Reload the staff workspace before editing this record.</p>}
              </div>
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
