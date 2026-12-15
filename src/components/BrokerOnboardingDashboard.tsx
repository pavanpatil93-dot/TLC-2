import React, { useEffect, useMemo, useState } from 'react';
import { apiRequest } from '../lib/apiClient';
import { BrokerRequirementQuality } from './BrokerRequirementQuality';
import type { BrokerProfile } from '../types/tlc';
import { useTlcStore } from '../store/useTlcStore';
import { canManageBrokerNetwork } from '../utils/permissions';
import { buildWhatsAppUrl } from '../utils/whatsapp';
import { BROKER_ONBOARDING_QUEUES, getBrokerOnboardingReadiness, readBrokerDirectorySnapshot, filterBrokerOnboardingQueue, auditBrokerDirectory, reconcileBrokerDirectory, brokerDirectorySnapshotFresh, BROKER_DIRECTORY_ACTION_TTL_MS, buildBrokerOnboardingInvitation, type BrokerOnboardingQueue } from '../utils/brokerPartnerMatch';

const QUEUE_LABELS: Record<BrokerOnboardingQueue, string> = {
  details: 'Complete profile details', ready: 'Ready for assisted invitation',
  review: 'TLC verification / claim review', claimed: 'Claimed and verified', restricted: 'Restricted access',
};
const ACTION_LABELS: Record<BrokerOnboardingQueue, string> = {
  details: 'Complete profile', ready: 'Inspect profile', review: 'Inspect profile',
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
  const [clockRevision, setClockRevision] = useState(0);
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
  useEffect(() => {
    if (current?.status !== 'ready') return;
    const timer = window.setTimeout(() => setClockRevision(value => value + 1),
      Math.max(0, current.receivedAt + BROKER_DIRECTORY_ACTION_TTL_MS - Date.now()));
    return () => window.clearTimeout(timer);
  }, [current]);
  const summary = useMemo(() => current?.status === 'ready'
    ? reconcileBrokerDirectory(current.items, workspaceProfiles, current.receivedAt, Date.now())
    : null, [current, workspaceProfiles, clockRevision]);
  const audit = useMemo(() => current?.status === 'ready' ? auditBrokerDirectory(current.items) : null, [current]);
  const refresh = () => { setPage(1); setRevision(value => value + 1); };
  if (!summary || current?.status !== 'ready' || !summary.fresh) return (
    <section aria-label="Broker onboarding dashboard" aria-busy={!current} className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 sm:p-5 space-y-3">
      <h3 className="text-base font-bold">Broker onboarding &amp; readiness</h3>
      {current?.status === 'error'
        ? <p role="alert" className="text-xs">{current.message} Counts and actions are unavailable.</p>
        : current?.status === 'ready'
          ? <p role="alert" className="text-xs">Directory snapshot expired. Refresh to review current profiles and prepare invitations.</p>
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
      <p className="text-xs">Workspace-only commercial IDs: {summary.workspaceOnlyIds}. Conflicting, changed or ambiguous profiles are held for review; actions require a matching recent server snapshot (2 minutes).</p>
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
          const decision = summary.decisions.get(profile.id.trim());
          const canEdit = decision?.canEdit === true;
          const invitation = queue === 'ready' && decision?.canInvite ? buildBrokerOnboardingInvitation(profile) : null;
          return (
            <div key={profile.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E6E3DD] dark:border-[#272E34] pt-2 text-xs">
              <div className="min-w-0 break-words">
                <div className="font-semibold">{profile.name || 'Unnamed profile'}{profile.company ? ' · ' + profile.company : ''}</div>
                <p>{decision?.reason ? 'Review hold' : readiness.stage} · {readiness.complete}/{readiness.total} recorded details</p>
                {queue === 'details' && <p>{readiness.checks.filter(c => !c.complete).map(c => c.label).join(' · ')}</p>}
                {queue === 'review' && <p>Recorded verification: {profile.verificationStatus}</p>}
              </div>
              <div>
                <button type="button" disabled={!canEdit} onClick={() => {
                  if (!brokerDirectorySnapshotFresh(current.receivedAt, Date.now())) { setClockRevision(value => value + 1); return; }
                  onEdit(profile);
                }} className="min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] px-3 font-semibold disabled:opacity-50">{ACTION_LABELS[queue]}</button>
                {invitation && <button type="button" onClick={() => {
                  if (!brokerDirectorySnapshotFresh(current.receivedAt, Date.now())) { setClockRevision(value => value + 1); return; }
                  window.open(buildWhatsAppUrl(invitation), '_blank', 'noopener,noreferrer');
                }} className="min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] px-3 font-semibold">Prepare invitation</button>}
                {!canEdit && <p className="text-xs">{decision?.reason || 'Profile requires review'}. Use the existing authorized governance process; do not merge or invite on ambiguous evidence.</p>}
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
      {audit && <BrokerDirectoryAuditPanel key={current.receivedAt} audit={audit} />}
      <BrokerRequirementQuality key={current.receivedAt} />
      <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Readiness is not permission to contact, proof of identity, or an approval. Review or restricted records require the existing TLC governance process. Invitations open a manual recipient chooser only; confirm consent first. No actions here approve claims or automatically send messages.</p>
    </section>
  );
}

type AuditTab = 'duplicates' | 'quality' | 'classification';
function BrokerDirectoryAuditPanel({ audit }: { audit: ReturnType<typeof auditBrokerDirectory> }) {
  const [tab, setTab] = useState<AuditTab>('duplicates');
  const [page, setPage] = useState(1);
  const total = audit[tab].length;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const currentPage = Math.min(page, pages);
  const start = (currentPage - 1) * PAGE_SIZE;
  const end = start + PAGE_SIZE;
  const labels = { duplicates: 'Duplicate evidence groups', quality: 'Profile quality issues', classification: 'Classification review items' };
  return (
    <section aria-label="Read-only broker directory audit" className="rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] p-3 space-y-3 text-xs">
      <header>
        <h4 className="font-semibold text-sm">Broker directory data quality</h4>
        <p>Audited {audit.scopedRows} commercial and land/multi-segment rows; {audit.excludedRows} other rows excluded. Groups and issues may overlap and are not counts of duplicate people.</p>
      </header>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        {(['duplicates','quality','classification'] as const).map(key => (
          <button key={key} type="button" aria-pressed={tab === key} onClick={() => { setTab(key); setPage(1); }}
            className={`min-h-16 text-left rounded-lg border p-3 ${tab === key ? 'border-[#E96932]' : 'border-[#DCD8D0] dark:border-[#2F373D]'}`}>
            <strong className="block text-xl">{audit[key].length}</strong>{labels[key]}
          </button>
        ))}
      </div>
      <h5 className="font-semibold">{labels[tab]}</h5>
      {!total && <p>No review items found in this audit scope.</p>}
      {tab === 'duplicates' && audit.duplicates.slice(start,end).map((group,i) => (
        <div key={start+i} className="border-t border-[#E6E3DD] dark:border-[#272E34] pt-2 space-y-1">
          <p className="font-semibold">{group.evidence} · {group.profiles.length} records</p>
          {group.distinctLinkedAccounts && <p role="note">Different linked accounts — keep separate pending identity review.</p>}
          <p>{group.profiles.slice(0,10).map(p => p.name || 'Unnamed profile').join(' · ')}{group.profiles.length > 10 ? ' · +' + (group.profiles.length - 10) + ' more' : ''}</p>
          <p>Review evidence in the existing authorized directory; do not merge on this signal alone.</p>
        </div>
      ))}
      {tab === 'quality' && audit.quality.slice(start,end).map((row,i) => (
        <div key={start+i} className="border-t border-[#E6E3DD] dark:border-[#272E34] pt-2">
          <p className="font-semibold">{row.profile.name || 'Unnamed profile'}{row.profile.company ? ' · ' + row.profile.company : ''}</p>
          <p>{row.issues.join(' · ')}</p>
          <p>Verify the recorded details and claim status through existing TLC governance.</p>
        </div>
      ))}
      {tab === 'classification' && audit.classification.slice(start,end).map((row,i) => (
        <div key={start+i} className="border-t border-[#E6E3DD] dark:border-[#272E34] pt-2">
          <p className="font-semibold">{row.profile.name || 'Unnamed profile'} · {row.field}</p>
          <p>{row.missing ? 'No recognised classification. ' : ''}{row.unrecognised} unrecognised · {row.repeated} repeated tags</p>
          {row.canonicalSuggestions.length > 0 && <p>Suggested existing canonical tags: {row.canonicalSuggestions.join(', ')}</p>}
          <p>Confirm with the broker; preserve unknown tags until reviewed.</p>
        </div>
      ))}
      {pages > 1 && <div className="flex justify-between items-center gap-2">
        <button type="button" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)} className="min-h-11 px-3 disabled:opacity-40">Previous</button>
        <span>Page {currentPage} of {pages}</span>
        <button type="button" disabled={currentPage === pages} onClick={() => setPage(currentPage + 1)} className="min-h-11 px-3 disabled:opacity-40">Next</button>
      </div>}
      <p className="text-[#646D72] dark:text-[#9AA3A8]">Read-only recommendations. No contact evidence values, automatic merges, edits or verification changes.</p>
    </section>
  );
}
