import React, { useEffect, useRef, useState } from 'react';
import { apiRequest } from '../lib/apiClient';
import { auditBrokerRequirements, readBrokerProposalSnapshot, brokerProposalSnapshotFresh, prepareBrokerCandidateProposal, BROKER_DIRECTORY_ACTION_TTL_MS, type BrokerProposalSnapshot, type BrokerProposalReceipt, type BrokerProposalDraft, type BrokerRequirementQueue } from '../utils/brokerPartnerMatch';

const PAGE_SIZE = 10;
const LABELS: Record<BrokerRequirementQueue, string> = {
  review: 'Requirements needing clarification',
  candidates: 'Requirements with preliminary candidates',
  noCandidates: 'Ready but no eligible candidates',
};
type Audit = ReturnType<typeof auditBrokerRequirements>;
type Result = { revision: number; status: 'error' } | { revision: number; status: 'ready'; audit: Audit; snapshot: BrokerProposalSnapshot };

/** Mounted only inside the existing account-keyed, authorized admin onboarding dashboard. */
export function BrokerRequirementQuality() {
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [queue, setQueue] = useState<BrokerRequirementQueue>('review');
  const [page, setPage] = useState(1);
  const [expired, setExpired] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [draft, setDraft] = useState<BrokerProposalDraft | null>(null);
  const [proposalNotice, setProposalNotice] = useState('');
  const actionRef = useRef<AbortController | null>(null);
  const receiptsRef = useRef<readonly BrokerProposalReceipt[]>([]);
  useEffect(() => () => { actionRef.current?.abort(); }, []);
  useEffect(() => {
    let active = true;
    const startedAt = Date.now();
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
        const snapshot = req.ok && inv.ok ? readBrokerProposalSnapshot(req.data, inv.data, startedAt, Date.now()) : null;
        if (!snapshot) { fail(); return; }
        setExpired(false);
        setResult({ revision, status: 'ready', audit: auditBrokerRequirements(snapshot.requirements, snapshot.inventory), snapshot });
      } catch { if (!controller.signal.aborted) fail(); }
      finally { window.clearTimeout(timeout); }
    })();
    return () => { active = false; controller.abort(); window.clearTimeout(timeout); };
  }, [revision]);
  const current = result?.revision === revision ? result : null;
  useEffect(() => {
    if (current?.status !== 'ready') return;
    const timer = window.setTimeout(() => {
      setExpired(true);
      setDraft(null);
      actionRef.current?.abort();
    }, Math.max(0,current.snapshot.startedAt + BROKER_DIRECTORY_ACTION_TTL_MS - Date.now()));
    return () => window.clearTimeout(timer);
  }, [current]);
  const refresh = () => {
    actionRef.current?.abort();
    setDraft(null); setProposalNotice(''); setPage(1); setRevision(n => n + 1);
  };
  const fresh = current?.status === 'ready' && !expired && brokerProposalSnapshotFresh(current.snapshot, Date.now());
  const audit = current?.status === 'ready' && fresh ? current.audit : null;
  const prepare = async (requirementCode: string, propertyCode: string) => {
    if (actionRef.current || current?.status !== 'ready') return;
    const displayed = current.snapshot;
    if (!brokerProposalSnapshotFresh(displayed, Date.now())) { setExpired(true); setDraft(null); return; }
    const controller = new AbortController();
    actionRef.current = controller;
    const startedAt = Date.now();
    setPreparing(true); setDraft(null); setProposalNotice('');
    const timeout = window.setTimeout(() => {
      setProposalNotice('Recheck timed out. Refresh and try again.');
      controller.abort();
    }, 15000);
    try {
      const [req, inv] = await Promise.all([
        apiRequest<unknown>('/api/broker-requirements', { method:'GET', cache:'no-store', signal:controller.signal }, false),
        apiRequest<unknown>('/api/properties/public', { method:'GET', cache:'no-store', signal:controller.signal }, false),
      ]);
      if (controller.signal.aborted) return;
      const now = Date.now();
      const rechecked = req.ok && inv.ok ? readBrokerProposalSnapshot(req.data, inv.data, startedAt, now) : null;
      if (!rechecked) { setProposalNotice('Recheck unavailable. No draft prepared; refresh the audit.'); return; }
      const decision = prepareBrokerCandidateProposal(displayed,rechecked,{requirementCode,propertyCode},receiptsRef.current,now);
      if (!decision.ok) { setProposalNotice(decision.reason + '. No new draft prepared.'); return; }
      receiptsRef.current = decision.receipts;
      setDraft(decision.draft);
      setProposalNotice('Draft prepared for manual review only. Nothing has been sent or recorded in CRM.');
    } catch {
      if (!controller.signal.aborted) setProposalNotice('Recheck failed. No draft prepared.');
    } finally {
      window.clearTimeout(timeout);
      if (actionRef.current === controller) { actionRef.current = null; setPreparing(false); }
    }
  };
  const rows = audit?.queues[queue] || [];
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const currentPage = Math.min(page, pages);
  return (
    <section className="rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] p-3 space-y-3 text-xs" aria-label="Broker requirement quality" aria-busy={!current}>
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div><h4 className="font-semibold text-sm">Broker requirement intelligence</h4><p>Read-only review of recorded commercial requirements and public inventory.</p></div>
        <button type="button" disabled={!current || preparing} onClick={refresh} className="min-h-11 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] disabled:opacity-50">Refresh audit</button>
      </header>
      {!current && <p role="status">Loading requirement and inventory snapshots…</p>}
      {current?.status === 'error' && <p role="alert">Requirement or inventory data is unavailable or incomplete. Counts and matches are withheld; refresh to retry.</p>}
      {current?.status === 'ready' && !fresh && <p role="alert">Snapshot expired. Refresh to restore candidate counts and proposal preparation.</p>}
      {proposalNotice && <p role="status">{proposalNotice}</p>}
      {draft && fresh && <div className="rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] p-3 space-y-2">
        <h5 className="font-semibold">Manual proposal draft · {draft.requirementCode} / {draft.propertyCode}</h5>
        <textarea aria-label="Prepared proposal text" readOnly value={draft.text} rows={7} className="w-full rounded border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent p-2"/>
        <p>Confirm the recipient and consent manually. Draft expires with the audit; it is not a saved or sent proposal.</p>
      </div>}
      {audit && current?.status === 'ready' && <>
        <p>Response received: {new Date(current.snapshot.receivedAt).toLocaleString('en-IN', {timeZone:'Asia/Kolkata'})} IST. Refresh before acting on recommendations.</p>
        <p>{audit.scopedInventory} returned inventory rows · {audit.eligibleInventory} eligible for preliminary matching · {audit.ambiguousProperties} rows held for duplicate ID/code evidence. Scope excludes {audit.excluded} noncommercial/unknown requirement rows and {audit.inactive} closed or fulfilled rows.</p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {(['review','candidates','noCandidates'] as const).map(key => <button key={key} type="button" aria-pressed={queue === key} onClick={() => {setQueue(key);setPage(1);}} className={`min-h-16 text-left rounded-lg border p-3 ${queue === key ? 'border-[#E96932]' : 'border-[#DCD8D0] dark:border-[#2F373D]'}`}><strong className="block text-xl">{audit.queues[key].length}</strong>{LABELS[key]}</button>)}
        </div>
        <h5 className="font-semibold">{LABELS[queue]}</h5>
        {!rows.length && <p>No rows in this queue in the successful scoped response.</p>}
        {rows.slice((currentPage-1)*PAGE_SIZE,currentPage*PAGE_SIZE).map((row,i) => <div key={(currentPage-1)*PAGE_SIZE+i} className="border-t border-[#E6E3DD] dark:border-[#272E34] pt-2 space-y-1">
          <p className="font-semibold">{row.requirementCode} · {row.transactionType} · {row.propertyType}</p>
          {row.issues.length > 0 && <p>{row.issues.join(' · ')}. Confirm the missing or conflicting details in the existing requirements workflow.</p>}
          {queue === 'candidates' && <><p>{row.candidates.length} preliminary candidate(s). Review recorded terms and recheck before preparing a manual draft.</p>{row.candidates.slice(0,5).map(p => <div key={p.propertyCode} className="rounded border border-[#DCD8D0] dark:border-[#2F373D] p-2"><strong>{p.propertyCode}</strong> · {p.projectName} · {p.location}<p>{p.carpetSqFt.toLocaleString('en-IN')} sq.ft carpet · ₹{p.amountInr.toLocaleString('en-IN')}{row.transactionType === 'Lease' ? '/month' : ' total asking price'}</p><button type="button" disabled={preparing || !fresh} onClick={()=>void prepare(row.requirementCode,p.propertyCode)} className="mt-2 min-h-11 rounded border border-[#DCD8D0] dark:border-[#2F373D] px-3 font-semibold disabled:opacity-50">{preparing ? 'Rechecking…' : 'Recheck & prepare draft'}</button></div>)}{row.candidates.length>5 && <p>{row.candidates.length-5} additional preliminary candidates not shown.</p>}</>}
          {queue === 'noCandidates' && <p>Review recorded search constraints with the broker and refresh inventory. No match in this response does not establish that no property exists.</p>}
          <p>{row.manualChecks.join(' ')}</p>
        </div>)}
        {pages > 1 && <div className="flex justify-between items-center"><button type="button" disabled={currentPage===1} onClick={()=>setPage(currentPage-1)} className="min-h-11 px-3 disabled:opacity-50">Previous</button><span>Page {currentPage} of {pages}</span><button type="button" disabled={currentPage===pages} onClick={()=>setPage(currentPage+1)} className="min-h-11 px-3 disabled:opacity-50">Next</button></div>}
        <p className="text-[#646D72] dark:text-[#9AA3A8]">Duplicate detection covers returned IDs/codes only, not hidden inventory or physical-unit identity. Furnishing, possession and availability need human confirmation. No record changes or contact disclosure. Repeat preparation is blocked within this mounted audit; durable cross-session duplicate prevention requires DEV1 repository integration.</p>
      </>}
    </section>
  );
}
