import React, { useEffect, useState } from 'react';
import { apiRequest } from '../lib/apiClient';
import { auditBrokerRequirements, readRequirementAuditSnapshot, readRequirementInventorySnapshot, type BrokerRequirementQueue } from '../utils/brokerPartnerMatch';

const PAGE_SIZE = 10;
const LABELS: Record<BrokerRequirementQueue, string> = {
  review: 'Requirements needing clarification',
  candidates: 'Requirements with preliminary candidates',
  noCandidates: 'Ready but no eligible candidates',
};
type Audit = ReturnType<typeof auditBrokerRequirements>;
type Result = { revision: number; status: 'error' } | { revision: number; status: 'ready'; audit: Audit; receivedAt: number };

/** Mounted only inside the existing account-keyed, authorized admin onboarding dashboard. */
export function BrokerRequirementQuality() {
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [queue, setQueue] = useState<BrokerRequirementQueue>('review');
  const [page, setPage] = useState(1);
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const fail = () => { if (active) setResult({ revision, status: 'error' }); };
    const timeout = window.setTimeout(() => { fail(); controller.abort(); }, 15000);
    void (async () => {
      try {
        const [req, inv] = await Promise.all([
          apiRequest<unknown>('/api/broker-requirements', { method: 'GET', cache: 'no-store', signal: controller.signal }, false),
          apiRequest<unknown>('/api/properties/public', { method: 'GET', cache: 'no-store', signal: controller.signal }, false),
        ]);
        if (!active || controller.signal.aborted) return;
        const requirements = req.ok ? readRequirementAuditSnapshot(req.data) : null;
        const inventory = inv.ok ? readRequirementInventorySnapshot(inv.data) : null;
        if (!requirements || !inventory) { fail(); return; }
        setResult({ revision, status: 'ready', audit: auditBrokerRequirements(requirements, inventory), receivedAt: Date.now() });
      } catch { if (!controller.signal.aborted) fail(); }
      finally { window.clearTimeout(timeout); }
    })();
    return () => { active = false; controller.abort(); window.clearTimeout(timeout); };
  }, [revision]);
  const current = result?.revision === revision ? result : null;
  const refresh = () => { setPage(1); setRevision(n => n + 1); };
  const audit = current?.status === 'ready' ? current.audit : null;
  const rows = audit?.queues[queue] || [];
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const currentPage = Math.min(page, pages);
  return (
    <section className="rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] p-3 space-y-3 text-xs" aria-label="Broker requirement quality" aria-busy={!current}>
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div><h4 className="font-semibold text-sm">Broker requirement intelligence</h4><p>Read-only review of recorded commercial requirements and public inventory.</p></div>
        <button type="button" disabled={!current} onClick={refresh} className="min-h-11 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] disabled:opacity-50">Refresh audit</button>
      </header>
      {!current && <p role="status">Loading requirement and inventory snapshots…</p>}
      {current?.status === 'error' && <p role="alert">Requirement or inventory data is unavailable or incomplete. Counts and matches are withheld; refresh to retry.</p>}
      {audit && current?.status === 'ready' && <>
        <p>Response received: {new Date(current.receivedAt).toLocaleString('en-IN', {timeZone:'Asia/Kolkata'})} IST. Refresh before acting on recommendations.</p>
        <p>{audit.scopedInventory} returned inventory rows · {audit.eligibleInventory} eligible for preliminary matching · {audit.ambiguousProperties} rows held for duplicate ID/code evidence. Scope excludes {audit.excluded} noncommercial/unknown requirement rows and {audit.inactive} closed or fulfilled rows.</p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {(['review','candidates','noCandidates'] as const).map(key => <button key={key} type="button" aria-pressed={queue === key} onClick={() => {setQueue(key);setPage(1);}} className={`min-h-16 text-left rounded-lg border p-3 ${queue === key ? 'border-[#E96932]' : 'border-[#DCD8D0] dark:border-[#2F373D]'}`}><strong className="block text-xl">{audit.queues[key].length}</strong>{LABELS[key]}</button>)}
        </div>
        <h5 className="font-semibold">{LABELS[queue]}</h5>
        {!rows.length && <p>No rows in this queue in the successful scoped response.</p>}
        {rows.slice((currentPage-1)*PAGE_SIZE,currentPage*PAGE_SIZE).map((row,i) => <div key={(currentPage-1)*PAGE_SIZE+i} className="border-t border-[#E6E3DD] dark:border-[#272E34] pt-2 space-y-1">
          <p className="font-semibold">{row.requirementCode} · {row.transactionType} · {row.propertyType}</p>
          {row.issues.length > 0 && <p>{row.issues.join(' · ')}. Confirm the missing or conflicting details in the existing requirements workflow.</p>}
          {queue === 'candidates' && <><p>{row.candidates.length} preliminary candidate(s). Review the lowest recorded amount first; no automated proposal or sharing.</p>{row.candidates.slice(0,5).map(p => <div key={p.propertyCode} className="rounded border border-[#DCD8D0] dark:border-[#2F373D] p-2"><strong>{p.propertyCode}</strong> · {p.projectName} · {p.location}<p>{p.carpetSqFt.toLocaleString('en-IN')} sq.ft carpet · ₹{p.amountInr.toLocaleString('en-IN')}{row.transactionType === 'Lease' ? '/month' : ' total asking price'}</p></div>)}{row.candidates.length>5 && <p>{row.candidates.length-5} additional preliminary candidates not shown.</p>}</>}
          {queue === 'noCandidates' && <p>Review recorded search constraints with the broker and refresh inventory. No match in this response does not establish that no property exists.</p>}
          <p>{row.manualChecks.join(' ')}</p>
        </div>)}
        {pages > 1 && <div className="flex justify-between items-center"><button type="button" disabled={currentPage===1} onClick={()=>setPage(currentPage-1)} className="min-h-11 px-3 disabled:opacity-50">Previous</button><span>Page {currentPage} of {pages}</span><button type="button" disabled={currentPage===pages} onClick={()=>setPage(currentPage+1)} className="min-h-11 px-3 disabled:opacity-50">Next</button></div>}
        <p className="text-[#646D72] dark:text-[#9AA3A8]">Duplicate detection covers returned IDs/codes only, not hidden inventory or physical-unit identity. Furnishing, possession and availability need human confirmation. No record changes or contact disclosure.</p>
      </>}
    </section>
  );
}
