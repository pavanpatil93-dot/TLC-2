import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Handshake, Search, ShieldAlert, XCircle } from 'lucide-react';
import { tlcApi } from '../lib/apiClient';

interface BrokerCollaborationHubProps {
  activeAccountId: string;
  isAdmin: boolean;
  brokerOptions: Array<{ id: string; name: string; company?: string }>;
}

const COLLAB_KINDS = ['Co-Brokerage', 'Property Sourcing', 'Client Requirement'] as const;

export const BrokerCollaborationHub: React.FC<BrokerCollaborationHubProps> = ({
  activeAccountId,
  isAdmin,
  brokerOptions,
}) => {
  const [collaborations, setCollaborations] = useState<
    Awaited<ReturnType<typeof tlcApi.listBrokerCollaborations>>['data'] extends infer D
      ? D extends { items: infer I }
        ? I
        : never
      : never
  >([]);
  const [disputes, setDisputes] = useState<
    Awaited<ReturnType<typeof tlcApi.listReferralDisputes>>['data'] extends infer D
      ? D extends { items: infer I }
        ? I
        : never
      : never
  >([]);
  const [partnerDirectory, setPartnerDirectory] = useState<
    Array<{ id: string; name: string; company?: string; locality?: string; verified?: boolean }>
  >([]);
  const [partnerSearch, setPartnerSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Inline report / dispute note state (replaces blocking window.prompt)
  const [reportingCollabId, setReportingCollabId] = useState<string | null>(null);
  const [reportNote, setReportNote] = useState('');
  const [reviewingDispute, setReviewingDispute] = useState<{
    id: string;
    status: 'Resolved - Claimant' | 'Dismissed';
  } | null>(null);
  const [disputeReviewNote, setDisputeReviewNote] = useState('');

  // New collaboration form
  const [targetBrokerId, setTargetBrokerId] = useState('');
  const [targetBrokerName, setTargetBrokerName] = useState('');
  const [kind, setKind] = useState<(typeof COLLAB_KINDS)[number]>('Co-Brokerage');
  const [referenceCode, setReferenceCode] = useState('');
  const [title, setTitle] = useState('');
  const [proposedSplit, setProposedSplit] = useState('');
  const [notes, setNotes] = useState('');
  const [collabSubmitting, setCollabSubmitting] = useState(false);

  // New dispute form
  const [leadOrPropertyRef, setLeadOrPropertyRef] = useState('');
  const [referralToken, setReferralToken] = useState('');
  const [reason, setReason] = useState('');
  const [evidenceNotes, setEvidenceNotes] = useState('');
  const [disputeSubmitting, setDisputeSubmitting] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [collabRes, disputeRes, partnersRes] = await Promise.all([
        tlcApi.listBrokerCollaborations(),
        tlcApi.listReferralDisputes(),
        tlcApi.listPartnerBrokers(),
      ]);
      if (collabRes.ok && collabRes.data?.items) {
        setCollaborations(collabRes.data.items);
      }
      if (disputeRes.ok && disputeRes.data?.items) {
        setDisputes(disputeRes.data.items);
      }
      if (partnersRes.ok && partnersRes.data?.partners) {
        setPartnerDirectory(partnersRes.data.partners);
      }
      if (!collabRes.ok && !disputeRes.ok) {
        setError(collabRes.message || disputeRes.message || 'Could not load collaboration records.');
      }
    } catch {
      setError('Unable to reach collaboration services right now.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const otherBrokers = useMemo(() => {
    const merged = new Map<string, { id: string; name: string; company?: string; locality?: string; verified?: boolean }>();
    for (const b of partnerDirectory) {
      if (b.id && b.id !== activeAccountId) merged.set(b.id, b);
    }
    for (const b of brokerOptions) {
      if (b.id && b.id !== activeAccountId && !merged.has(b.id)) merged.set(b.id, b);
    }
    const list = Array.from(merged.values());
    const q = partnerSearch.trim().toLowerCase();
    if (!q) return list.slice(0, 12);
    return list
      .filter((b) =>
        `${b.name} ${b.company || ''} ${b.locality || ''}`.toLowerCase().includes(q),
      )
      .slice(0, 12);
  }, [partnerDirectory, brokerOptions, activeAccountId, partnerSearch]);

  const handleCreateCollaboration = async (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedName =
      targetBrokerName.trim() ||
      otherBrokers.find((b) => b.id === targetBrokerId)?.name ||
      '';
    if (!targetBrokerId.trim() || !resolvedName || !title.trim()) {
      setError('Please select a partner broker and enter a collaboration title.');
      return;
    }
    setCollabSubmitting(true);
    setError(null);
    const res = await tlcApi.createBrokerCollaboration({
      targetBrokerId: targetBrokerId.trim(),
      targetBrokerName: resolvedName,
      kind,
      referenceCode: referenceCode.trim() || undefined,
      title: title.trim(),
      notes: notes.trim() || undefined,
      proposedSplit: proposedSplit.trim() || undefined,
    });
    setCollabSubmitting(false);
    if (!res.ok) {
      setError(res.message || 'Failed to create collaboration request.');
      return;
    }
    setTitle('');
    setReferenceCode('');
    setProposedSplit('');
    setNotes('');
    await loadAll();
  };

  const handleCollabAction = async (
    id: string,
    action: 'Accept' | 'Decline' | 'Withdraw' | 'Report' | 'Block',
    reasonText?: string,
  ) => {
    if (action === 'Report' && !reasonText?.trim()) {
      setReportingCollabId(id);
      setReportNote('');
      return;
    }
    setBusyId(id);
    setError(null);
    const res = await tlcApi.updateBrokerCollaboration(id, action, reasonText?.trim());
    setBusyId(null);
    setReportingCollabId(null);
    setReportNote('');
    if (!res.ok) {
      setError(res.message || `Failed to ${action.toLowerCase()} collaboration.`);
      return;
    }
    await loadAll();
  };

  const handleCreateDispute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!leadOrPropertyRef.trim() || !reason.trim()) {
      setError('Lead/property reference and dispute reason are required.');
      return;
    }
    setDisputeSubmitting(true);
    setError(null);
    const res = await tlcApi.createReferralDispute({
      leadOrPropertyRef: leadOrPropertyRef.trim(),
      referralToken: referralToken.trim() || undefined,
      reason: reason.trim(),
      evidenceNotes: evidenceNotes.trim() || undefined,
    });
    setDisputeSubmitting(false);
    if (!res.ok) {
      setError(res.message || 'Failed to submit referral dispute.');
      return;
    }
    setLeadOrPropertyRef('');
    setReferralToken('');
    setReason('');
    setEvidenceNotes('');
    await loadAll();
  };

  const handleConfirmDisputeReview = async () => {
    if (!reviewingDispute) return;
    setBusyId(reviewingDispute.id);
    setError(null);
    const res = await tlcApi.reviewReferralDispute(
      reviewingDispute.id,
      reviewingDispute.status,
      disputeReviewNote.trim(),
    );
    setBusyId(null);
    setReviewingDispute(null);
    setDisputeReviewNote('');
    if (!res.ok) {
      setError(res.message || 'Failed to review referral dispute.');
      return;
    }
    await loadAll();
  };

  return (
    <div className="space-y-5">
      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
        >
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Collaboration Request Composer */}
        <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 space-y-3">
          <div className="flex items-center gap-2">
            <Handshake className="w-4 h-4 text-[#E96932]" />
            <h3 className="text-sm font-semibold">Initiate Broker Collaboration</h3>
          </div>
          <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
            Tap a partner broker below to propose co-brokerage, sourcing, or requirement matching. Direct contacts stay protected until accepted.
          </p>
          <form onSubmit={handleCreateCollaboration} className="space-y-2.5">
            <div className="space-y-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#737C82] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={partnerSearch}
                  onChange={(e) => setPartnerSearch(e.target.value)}
                  placeholder="Search partner broker by name, firm, or locality"
                  className="w-full min-h-11 pl-8 pr-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] text-xs"
                />
              </div>
              {otherBrokers.length > 0 ? (
                <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto p-1" role="group" aria-label="Select partner broker">
                  {otherBrokers.map((b) => {
                    const selected = targetBrokerId === b.id;
                    return (
                      <button
                        key={b.id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => {
                          setTargetBrokerId(b.id);
                          setTargetBrokerName(b.name);
                        }}
                        className={`min-h-10 px-2.5 py-1 rounded-lg border text-left text-xs transition-colors ${
                          selected
                            ? 'border-[#E96932] bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D] font-semibold'
                            : 'border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619]'
                        }`}
                      >
                        <div>{b.name} {b.verified ? '✓' : ''}</div>
                        {(b.company || b.locality) && (
                          <div className="text-[10px] text-[#646D72] dark:text-[#9AA3A8]">
                            {[b.company, b.locality].filter(Boolean).join(' · ')}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                  No verified partner brokers found for this search. Clear the filter to browse active partners.
                </p>
              )}
            </div>

            <div role="group" aria-label="Collaboration type" className="flex flex-wrap gap-1.5">
              {COLLAB_KINDS.map((k) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={kind === k}
                  onClick={() => setKind(k)}
                  className={`min-h-10 px-3 rounded-lg border text-xs font-semibold ${
                    kind === k
                      ? 'border-[#E96932] bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]'
                      : 'border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619]'
                  }`}
                >
                  {k}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                value={referenceCode}
                onChange={(e) => setReferenceCode(e.target.value)}
                placeholder="Property / Req Code (optional)"
                className="min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-3 text-xs"
              />
              <input
                type="text"
                value={proposedSplit}
                onChange={(e) => setProposedSplit(e.target.value)}
                placeholder="Brokerage split (e.g. 50:50 net)"
                className="min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-3 text-xs"
              />
            </div>

            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Collaboration title (e.g. Kharadi 3,500 sq.ft Office Co-Brokerage)"
              className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-3 text-xs"
            />
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              placeholder="Notes (do not share private client phone numbers before acceptance)"
              className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] p-2.5 text-xs"
            />
            <button
              type="submit"
              disabled={collabSubmitting}
              className="min-h-11 w-full rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold disabled:opacity-60"
            >
              {collabSubmitting ? 'Sending...' : 'Send Collaboration Request'}
            </button>
          </form>
        </section>

        {/* Referral Dispute Composer */}
        <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 space-y-3">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-[#E96932]" />
            <h3 className="text-sm font-semibold">Referral &amp; Lead Protection Dispute</h3>
          </div>
          <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
            Report duplicate lead claims or referral attribution conflicts for TLC administrative review.
          </p>
          <form onSubmit={handleCreateDispute} className="space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                value={leadOrPropertyRef}
                onChange={(e) => setLeadOrPropertyRef(e.target.value)}
                placeholder="Lead ID or Property Code"
                className="min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-3 text-xs"
              />
              <input
                type="text"
                value={referralToken}
                onChange={(e) => setReferralToken(e.target.value)}
                placeholder="Referral Token (optional)"
                className="min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-3 text-xs"
              />
            </div>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Dispute reason (e.g. Prior WhatsApp referral timestamp)"
              className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-3 text-xs"
            />
            <textarea
              value={evidenceNotes}
              onChange={(e) => setEvidenceNotes(e.target.value)}
              rows={2}
              placeholder="Evidence notes or timeline for TLC review"
              className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] p-2.5 text-xs"
            />
            <button
              type="submit"
              disabled={disputeSubmitting}
              className="min-h-11 w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#FAF9F6] dark:bg-[#121619] hover:border-[#E96932] text-xs font-semibold disabled:opacity-60"
            >
              {disputeSubmitting ? 'Submitting...' : 'Submit Referral Dispute'}
            </button>
          </form>
        </section>
      </div>

      {/* Collaboration History */}
      <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 space-y-3">
        <h3 className="text-sm font-semibold">Collaboration History ({collaborations.length})</h3>
        {loading ? (
          <p className="text-xs text-[#646D72]">Loading collaborations...</p>
        ) : collaborations.length === 0 ? (
          <p className="text-xs text-[#646D72]">No collaboration requests yet.</p>
        ) : (
          <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32]">
            {collaborations.map((c) => {
              const isTarget = c.targetBrokerId === activeAccountId;
              const isRequester = c.requesterId === activeAccountId;
              return (
                <div key={c.id} className="py-3 space-y-2">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="text-sm font-semibold text-[#202629] dark:text-[#F5F5F2]">
                        {c.title}
                      </div>
                      <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                        {c.kind} · {c.requesterName} → {c.targetBrokerName}
                        {c.referenceCode ? ` · Ref ${c.referenceCode}` : ''}
                        {c.proposedSplit ? ` · Terms: ${c.proposedSplit}` : ''}
                      </div>
                      <div className="text-xs">
                        <span className="font-semibold text-[#B84514]">{c.status}</span>
                        {c.contactShared && <span className="ml-2 text-emerald-700">· Contact sharing authorized</span>}
                        {c.reportReason && <span className="ml-2 text-red-700">· {c.reportReason}</span>}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {c.status === 'Pending' && (isTarget || isAdmin) && (
                        <>
                          <button
                            type="button"
                            disabled={busyId === c.id}
                            onClick={() => void handleCollabAction(c.id, 'Accept')}
                            className="min-h-10 inline-flex items-center gap-1 rounded-lg bg-emerald-600 text-white px-2.5 text-xs font-semibold"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Accept
                          </button>
                          <button
                            type="button"
                            disabled={busyId === c.id}
                            onClick={() => void handleCollabAction(c.id, 'Decline')}
                            className="min-h-10 inline-flex items-center gap-1 rounded-lg border border-[#DCD8D0] px-2.5 text-xs font-semibold"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            Decline
                          </button>
                        </>
                      )}
                      {c.status === 'Pending' && (isRequester || isAdmin) && (
                        <button
                          type="button"
                          disabled={busyId === c.id}
                          onClick={() => void handleCollabAction(c.id, 'Withdraw')}
                          className="min-h-10 rounded-lg border border-[#DCD8D0] px-2.5 text-xs font-semibold"
                        >
                          Withdraw
                        </button>
                      )}
                      {c.status !== 'Reported' && c.status !== 'Blocked' && (
                        <>
                          <button
                            type="button"
                            disabled={busyId === c.id}
                            onClick={() => void handleCollabAction(c.id, 'Report')}
                            className="min-h-10 inline-flex items-center gap-1 rounded-lg border border-amber-300 text-amber-800 px-2.5 text-xs font-semibold"
                          >
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Report
                          </button>
                          <button
                            type="button"
                            disabled={busyId === c.id}
                            onClick={() => void handleCollabAction(c.id, 'Block')}
                            className="min-h-10 rounded-lg border border-red-300 text-red-700 px-2.5 text-xs font-semibold"
                          >
                            Block
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                  {reportingCollabId === c.id && (
                    <div className="flex flex-wrap gap-2 items-center pt-1">
                      <input
                        type="text"
                        value={reportNote}
                        onChange={(e) => setReportNote(e.target.value)}
                        placeholder="Enter reason for reporting this collaboration"
                        className="flex-1 min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] px-3 text-xs bg-transparent"
                      />
                      <button
                        type="button"
                        disabled={!reportNote.trim() || busyId === c.id}
                        onClick={() => void handleCollabAction(c.id, 'Report', reportNote)}
                        className="min-h-10 px-3 rounded-lg bg-amber-600 text-white text-xs font-semibold disabled:opacity-50"
                      >
                        Submit Report
                      </button>
                      <button
                        type="button"
                        onClick={() => setReportingCollabId(null)}
                        className="min-h-10 px-3 rounded-lg border border-[#DCD8D0] text-xs"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Referral Disputes List */}
      <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 space-y-3">
        <h3 className="text-sm font-semibold">Referral Disputes ({disputes.length})</h3>
        {loading ? (
          <p className="text-xs text-[#646D72]">Loading referral disputes...</p>
        ) : disputes.length === 0 ? (
          <p className="text-xs text-[#646D72]">No referral disputes recorded.</p>
        ) : (
          <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32]">
            {disputes.map((d) => (
              <div key={d.id} className="py-3 space-y-2">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="text-sm font-semibold">
                      {d.leadOrPropertyRef} · {d.status}
                    </div>
                    <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                      Claimant: {d.claimantName}
                      {d.referralToken ? ` · Token ${d.referralToken}` : ''}
                      {` · ${d.reason}`}
                    </div>
                    {d.resolutionNotes && (
                      <div className="text-xs text-emerald-700">Resolution: {d.resolutionNotes}</div>
                    )}
                  </div>
                  {isAdmin && (
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        disabled={busyId === d.id}
                        onClick={() => { setReviewingDispute({ id: d.id, status: 'Resolved - Claimant' }); setDisputeReviewNote(''); }}
                        className="min-h-10 rounded-lg bg-emerald-600 text-white px-2.5 text-xs font-semibold"
                      >
                        Award Claimant
                      </button>
                      <button
                        type="button"
                        disabled={busyId === d.id}
                        onClick={() => { setReviewingDispute({ id: d.id, status: 'Dismissed' }); setDisputeReviewNote(''); }}
                        className="min-h-10 rounded-lg border border-[#DCD8D0] px-2.5 text-xs font-semibold"
                      >
                        Dismiss
                      </button>
                    </div>
                  )}
                </div>
                {reviewingDispute?.id === d.id && (
                  <div className="flex flex-wrap gap-2 items-center pt-1">
                    <input
                      type="text"
                      value={disputeReviewNote}
                      onChange={(e) => setDisputeReviewNote(e.target.value)}
                      placeholder={`Resolution notes for ${reviewingDispute.status}`}
                      className="flex-1 min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] px-3 text-xs bg-transparent"
                    />
                    <button
                      type="button"
                      disabled={busyId === d.id}
                      onClick={() => void handleConfirmDisputeReview()}
                      className="min-h-10 px-3 rounded-lg bg-[#E96932] text-[#121619] text-xs font-semibold"
                    >
                      Confirm
                    </button>
                    <button
                      type="button"
                      onClick={() => setReviewingDispute(null)}
                      className="min-h-10 px-3 rounded-lg border border-[#DCD8D0] text-xs"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
