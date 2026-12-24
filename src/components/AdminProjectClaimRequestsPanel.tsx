import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  History,
  RefreshCw,
  Search,
  ShieldCheck,
  User,
  X,
  XCircle,
} from 'lucide-react';
import {
  type DeveloperClaimStatus,
  type DeveloperProjectClaimRecord,
  getSessionGeneration,
  tlcApi,
} from '../lib/apiClient';
import { useTlcStore } from '../store/useTlcStore';
import { type DirectoryProject } from '../types/tlc';

interface AdminProjectClaimRequestsPanelProps {
  onPendingCountChange?: (count: number) => void;
  onOpenProjectPreview?: (project: DirectoryProject) => void;
}

type ClaimFilterId = 'all' | 'pending' | 'documents' | 'approved' | 'rejected';
type ReviewAction = 'approve' | 'reject' | 'request_documents';

const STATUS_STYLES: Record<DeveloperClaimStatus, string> = {
  Submitted: 'bg-[#FFF4E5] text-[#9A4E00] border-[#F6D6A8] dark:bg-[#2F2110] dark:text-[#FBBF24] dark:border-[#6B4817]',
  'Under Review': 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE] dark:bg-[#132238] dark:text-[#93C5FD] dark:border-[#1E3A5F]',
  'Documents Requested': 'bg-[#FEF3C7] text-[#92400E] border-[#FCD34D] dark:bg-[#2E2410] dark:text-[#FDE68A] dark:border-[#78530E]',
  'Needs Correction': 'bg-[#FEF3C7] text-[#92400E] border-[#FCD34D] dark:bg-[#2E2410] dark:text-[#FDE68A] dark:border-[#78530E]',
  Approved: 'bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0] dark:bg-[#0D281E] dark:text-[#6EE7B7] dark:border-[#14533C]',
  Rejected: 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA] dark:bg-[#2C1414] dark:text-[#FCA5A5] dark:border-[#5C1D1D]',
};

const AUDIT_ACTION_LABELS: Record<string, string> = {
  submitted: 'Request Submitted',
  under_review: 'Marked Under Review',
  documents_requested: 'Documents Requested',
  approved: 'Claim Approved',
  project_associated: 'Project Associated with Account',
  rejected: 'Claim Rejected',
};

function formatDateTime(iso?: string): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function isPendingStatus(status: DeveloperClaimStatus): boolean {
  return status === 'Submitted' || status === 'Under Review';
}

function isDocumentsStatus(status: DeveloperClaimStatus): boolean {
  return status === 'Documents Requested' || status === 'Needs Correction';
}

export const AdminProjectClaimRequestsPanel: React.FC<AdminProjectClaimRequestsPanelProps> = ({
  onPendingCountChange,
  onOpenProjectPreview,
}) => {
  const { projects, upsertProject } = useTlcStore();

  const [claims, setClaims] = useState<DeveloperProjectClaimRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [filter, setFilter] = useState<ClaimFilterId>('pending');
  const [query, setQuery] = useState('');
  const [expandedAuditIds, setExpandedAuditIds] = useState<Set<string>>(() => new Set());

  const [reviewModal, setReviewModal] = useState<{
    claim: DeveloperProjectClaimRecord;
    action: ReviewAction;
  } | null>(null);
  const [reviewNote, setReviewNote] = useState('');
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);

  const loadClaims = useCallback(async () => {
    const gen = getSessionGeneration();
    setLoading(true);
    setError(null);
    try {
      const res = await tlcApi.listAdminProjectClaims();
      if (gen !== getSessionGeneration()) return;
      if (res.ok && res.data && Array.isArray(res.data.claims)) {
        setClaims(res.data.claims);
        onPendingCountChange?.(res.data.pendingCount ?? res.data.claims.filter((c) => isPendingStatus(c.status)).length);
      } else {
        setError(res.message || 'Could not load project claim requests.');
      }
    } catch {
      if (gen === getSessionGeneration()) {
        setError('Network error while loading project claim requests.');
      }
    } finally {
      if (gen === getSessionGeneration()) {
        setLoading(false);
      }
    }
  }, [onPendingCountChange]);

  useEffect(() => {
    void loadClaims();
  }, [loadClaims]);

  const counts = useMemo(() => {
    let pending = 0;
    let documents = 0;
    let approved = 0;
    let rejected = 0;
    for (const c of claims) {
      if (isPendingStatus(c.status)) pending += 1;
      else if (isDocumentsStatus(c.status)) documents += 1;
      else if (c.status === 'Approved') approved += 1;
      else if (c.status === 'Rejected') rejected += 1;
    }
    return { all: claims.length, pending, documents, approved, rejected };
  }, [claims]);

  const filteredClaims = useMemo(() => {
    const q = query.trim().toLowerCase();
    return claims.filter((c) => {
      if (filter === 'pending' && !isPendingStatus(c.status)) return false;
      if (filter === 'documents' && !isDocumentsStatus(c.status)) return false;
      if (filter === 'approved' && c.status !== 'Approved') return false;
      if (filter === 'rejected' && c.status !== 'Rejected') return false;
      if (!q) return true;
      const haystack = [
        c.id,
        c.projectId,
        c.projectName,
        c.developerId,
        c.developerName,
        c.developerCompany,
        c.developerEmail,
        c.developerPhone,
        c.developerRera,
        c.note,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [claims, filter, query]);

  const toggleAudit = (id: string) => {
    setExpandedAuditIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const openReviewModal = (claim: DeveloperProjectClaimRecord, action: ReviewAction) => {
    setReviewError(null);
    setReviewNote('');
    setReviewModal({ claim, action });
  };

  const submitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewModal || reviewBusy) return;
    const trimmed = reviewNote.trim();
    if ((reviewModal.action === 'reject' || reviewModal.action === 'request_documents') && trimmed.length < 3) {
      setReviewError(
        reviewModal.action === 'reject'
          ? 'Please enter a rejection reason (at least 3 characters).'
          : 'Please specify the verification documents requested (at least 3 characters).',
      );
      return;
    }

    setReviewBusy(true);
    setReviewError(null);
    try {
      const res = await tlcApi.reviewAdminProjectClaim(reviewModal.claim.id, {
        action: reviewModal.action,
        ...(trimmed ? { note: trimmed } : {}),
      });
      if (!res.ok || !res.data?.claim) {
        setReviewError(res.message || 'Could not update claim request.');
        return;
      }

      const updatedClaim = res.data.claim;
      setClaims((prev) => {
        const next = prev.map((item) => (item.id === updatedClaim.id ? updatedClaim : item));
        onPendingCountChange?.(next.filter((c) => isPendingStatus(c.status)).length);
        return next;
      });

      if (reviewModal.action === 'approve') {
        const existingProject = projects.find((p) => p.id === updatedClaim.projectId);
        if (existingProject) {
          const prevIds = Array.isArray(existingProject.authorizedAccountIds)
            ? existingProject.authorizedAccountIds
            : [];
          const nextIds = Array.isArray(res.data.authorizedAccountIds)
            ? res.data.authorizedAccountIds
            : Array.from(new Set([...prevIds, updatedClaim.developerId]));
          upsertProject({
            ...existingProject,
            authorizedAccountIds: nextIds,
            developerId: existingProject.developerId || updatedClaim.developerId,
          });
        }
        setNotice(
          `Approved claim for ${updatedClaim.projectName} and associated the project with ${updatedClaim.developerName || updatedClaim.developerId}.`,
        );
      } else if (reviewModal.action === 'reject') {
        setNotice(`Rejected claim for ${updatedClaim.projectName}. Developer dashboard status updated.`);
      } else {
        setNotice(`Requested additional verification documents for ${updatedClaim.projectName}.`);
      }

      setReviewModal(null);
      setReviewNote('');
    } catch {
      setReviewError('Network error while submitting review decision.');
    } finally {
      setReviewBusy(false);
    }
  };

  const summaryTabs: Array<{ id: ClaimFilterId; label: string; count: number; hint: string }> = [
    { id: 'pending', label: 'Pending Review', count: counts.pending, hint: 'Awaiting Super Admin decision' },
    { id: 'documents', label: 'Docs Requested', count: counts.documents, hint: 'Waiting on developer evidence' },
    { id: 'approved', label: 'Approved', count: counts.approved, hint: 'Associated with developer account' },
    { id: 'rejected', label: 'Rejected', count: counts.rejected, hint: 'Declined with audit reason' },
    { id: 'all', label: 'All Requests', count: counts.all, hint: 'Full claim history' },
  ];

  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[#121619] dark:text-[#F4F2EE] flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#E96932]" />
              <span>Project Claim Requests</span>
              <span
                data-testid="claim-pending-count"
                className="inline-flex items-center rounded-full bg-[#FFF1EB] px-2.5 py-0.5 text-[11px] font-bold text-[#B84514] dark:bg-[#3A2116] dark:text-[#F48A5D]"
              >
                {counts.pending} Pending
              </span>
            </h2>
            <p className="mt-0.5 text-xs text-[#646D72] dark:text-[#9AA3A8]">
              Review submitted developer project claims, verify supporting documents, and explicitly approve or reject access. Approving associates the project with the authorized developer account and records audit history.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadClaims()}
            disabled={loading}
            className="min-h-10 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
          {summaryTabs.map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-pressed={active}
                onClick={() => setFilter(tab.id)}
                className={`rounded-xl border p-2.5 text-left transition-colors ${
                  active
                    ? 'border-[#E96932] bg-[#FFF5EF] dark:bg-[#2A1D16]'
                    : 'border-[#E6E3DD] dark:border-[#272E34] bg-[#FAF9F7] dark:bg-[#121619] hover:bg-[#F4F2EE] dark:hover:bg-[#1D2429]'
                }`}
              >
                <div className="text-[11px] font-medium text-[#646D72] dark:text-[#9AA3A8] truncate">
                  {tab.label}
                </div>
                <div className="mt-0.5 text-xl font-bold text-[#121619] dark:text-[#F4F2EE] tabular-nums">
                  {tab.count}
                </div>
                <div className="mt-0.5 text-[10px] text-[#646D72] dark:text-[#9AA3A8] truncate">
                  {tab.hint}
                </div>
              </button>
            );
          })}
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-[#646D72] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            aria-label="Search project claim requests"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by project name, developer name, company, email, phone, or claim ID..."
            className="w-full min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] pl-9 pr-3 text-xs text-[#121619] dark:text-[#F4F2EE]"
          />
        </div>
      </section>

      {notice && (
        <div
          role="status"
          className="rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] px-3.5 py-2.5 text-xs text-[#065F46] dark:border-[#14533C] dark:bg-[#0D281E] dark:text-[#6EE7B7] flex items-center justify-between gap-2"
        >
          <span>{notice}</span>
          <button
            type="button"
            aria-label="Dismiss notice"
            onClick={() => setNotice(null)}
            className="p-1 rounded hover:bg-black/5"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#991B1B] dark:border-[#5C1D1D] dark:bg-[#2C1414] dark:text-[#FCA5A5]"
        >
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-8 text-center text-xs text-[#646D72] dark:text-[#9AA3A8]">
          Loading project claim requests…
        </div>
      ) : filteredClaims.length === 0 ? (
        <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-8 text-center space-y-1">
          <div className="text-sm font-semibold text-[#121619] dark:text-[#F4F2EE]">
            No matching claim requests
          </div>
          <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
            {claims.length === 0
              ? 'Submitted developer project claims will appear here for Super Admin review.'
              : 'Try switching the status filter or clearing your search query.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredClaims.map((claim) => {
            const matchedProject = projects.find((p) => p.id === claim.projectId);
            const docs = Array.isArray(claim.verificationDocuments) ? claim.verificationDocuments : [];
            const audit = Array.isArray(claim.auditHistory) ? claim.auditHistory : [];
            const canDecide = claim.status !== 'Approved' && claim.status !== 'Rejected';
            const auditOpen = expandedAuditIds.has(claim.id);

            return (
              <article
                key={claim.id}
                data-testid={`claim-card-${claim.id}`}
                className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 space-y-3"
              >
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Building2 className="w-4 h-4 text-[#E96932] shrink-0" />
                      <h3 className="text-sm font-bold text-[#121619] dark:text-[#F4F2EE]">
                        {claim.projectName}
                      </h3>
                      <span className="rounded-full bg-[#F4F2EE] dark:bg-[#20272C] px-2 py-0.5 text-[10px] font-semibold text-[#525A5F] dark:text-[#C5CCD0]">
                        {claim.type}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${STATUS_STYLES[claim.status] || STATUS_STYLES.Submitted}`}
                      >
                        {claim.status}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                      <span>Project ID: <code className="font-mono">{claim.projectId}</code></span>
                      <span>Claim ID: <code className="font-mono">{claim.id}</code></span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        Requested {formatDateTime(claim.createdAt)}
                      </span>
                      {matchedProject && onOpenProjectPreview && (
                        <button
                          type="button"
                          onClick={() => onOpenProjectPreview(matchedProject)}
                          className="inline-flex items-center gap-1 font-semibold text-[#B84514] hover:underline dark:text-[#F48A5D]"
                        >
                          Preview Project <ExternalLink className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>

                  {canDecide && (
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => openReviewModal(claim, 'approve')}
                        className="min-h-9 px-3 rounded-lg bg-[#059669] hover:bg-[#047857] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Approve</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openReviewModal(claim, 'request_documents')}
                        className="min-h-9 px-3 rounded-lg border border-[#F59E0B] text-[#92400E] dark:text-[#FCD34D] hover:bg-[#FEF3C7] dark:hover:bg-[#2E2410] text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>Request Documents</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openReviewModal(claim, 'reject')}
                        className="min-h-9 px-3 rounded-lg border border-[#EF4444] text-[#991B1B] dark:text-[#FCA5A5] hover:bg-[#FEF2F2] dark:hover:bg-[#2C1414] text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Reject</span>
                      </button>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {/* Submitted Developer Details */}
                  <div className="rounded-lg border border-[#ECE9E3] dark:border-[#252C32] bg-[#FAF9F7] dark:bg-[#121619] p-3 space-y-1.5 text-xs">
                    <div className="font-semibold text-[#121619] dark:text-[#F4F2EE] flex items-center gap-1.5">
                      <User className="w-3.5 h-3.5 text-[#646D72]" />
                      <span>Submitted Developer Details</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-1 text-[11px] text-[#525A5F] dark:text-[#C5CCD0]">
                      <div>
                        <span className="text-[#646D72] dark:text-[#9AA3A8]">Name: </span>
                        <span className="font-medium text-[#121619] dark:text-[#F4F2EE]">
                          {claim.developerName || 'Not provided'}
                        </span>
                      </div>
                      <div>
                        <span className="text-[#646D72] dark:text-[#9AA3A8]">Company: </span>
                        <span className="font-medium text-[#121619] dark:text-[#F4F2EE]">
                          {claim.developerCompany || 'Not provided'}
                        </span>
                      </div>
                      <div>
                        <span className="text-[#646D72] dark:text-[#9AA3A8]">Email: </span>
                        <span>{claim.developerEmail || 'Not provided'}</span>
                      </div>
                      <div>
                        <span className="text-[#646D72] dark:text-[#9AA3A8]">Phone: </span>
                        <span>{claim.developerPhone || 'Not provided'}</span>
                      </div>
                      <div>
                        <span className="text-[#646D72] dark:text-[#9AA3A8]">MahaRERA: </span>
                        <span>{claim.developerRera || 'Not provided'}</span>
                      </div>
                      <div>
                        <span className="text-[#646D72] dark:text-[#9AA3A8]">Account ID: </span>
                        <code className="font-mono text-[10px]">{claim.developerId}</code>
                      </div>
                    </div>
                  </div>

                  {/* Verification Note & Documents */}
                  <div className="rounded-lg border border-[#ECE9E3] dark:border-[#252C32] bg-[#FAF9F7] dark:bg-[#121619] p-3 space-y-2 text-xs">
                    <div>
                      <div className="font-semibold text-[#121619] dark:text-[#F4F2EE] flex items-center gap-1.5">
                        <FileText className="w-3.5 h-3.5 text-[#646D72]" />
                        <span>Verification Note &amp; Documents ({docs.length})</span>
                      </div>
                      <p className="mt-1 text-[11px] text-[#525A5F] dark:text-[#C5CCD0] whitespace-pre-wrap">
                        {claim.note}
                      </p>
                    </div>
                    {docs.length > 0 ? (
                      <ul className="space-y-1">
                        {docs.map((doc, idx) => (
                          <li key={`${claim.id}-doc-${idx}`} className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="truncate font-medium text-[#121619] dark:text-[#F4F2EE]">
                              {doc.label}
                              {doc.type ? <span className="text-[#646D72] dark:text-[#9AA3A8]"> ({doc.type})</span> : null}
                            </span>
                            {doc.url ? (
                              <a
                                href={doc.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 font-semibold text-[#B84514] hover:underline shrink-0 dark:text-[#F48A5D]"
                              >
                                View <ExternalLink className="w-3 h-3" />
                              </a>
                            ) : doc.ref ? (
                              <code className="text-[10px] text-[#646D72] dark:text-[#9AA3A8]">{doc.ref}</code>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-[11px] text-[#646D72] dark:text-[#9AA3A8] italic">
                        No verification documents attached yet. Use &ldquo;Request Documents&rdquo; if evidence is required before approval.
                      </p>
                    )}
                  </div>
                </div>

                {claim.adminNote && (
                  <div className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-[#F8F7F4] dark:bg-[#1D2429] px-3 py-2 text-[11px] text-[#202629] dark:text-[#E5E7EB]">
                    <span className="font-semibold">Latest Review Note: </span>
                    <span>{claim.adminNote}</span>
                    {claim.reviewedByName || claim.reviewedBy ? (
                      <span className="text-[#646D72] dark:text-[#9AA3A8]">
                        {' '}
                        · {claim.reviewedByName || claim.reviewedBy}
                        {claim.reviewedAt ? ` on ${formatDateTime(claim.reviewedAt)}` : ''}
                      </span>
                    ) : null}
                  </div>
                )}

                {audit.length > 0 && (
                  <div className="pt-1 border-t border-[#ECE9E3] dark:border-[#252C32]">
                    <button
                      type="button"
                      onClick={() => toggleAudit(claim.id)}
                      className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#646D72] hover:text-[#121619] dark:text-[#9AA3A8] dark:hover:text-[#F4F2EE]"
                    >
                      <History className="w-3.5 h-3.5" />
                      <span>Audit History ({audit.length})</span>
                    </button>
                    {auditOpen && (
                      <ol className="mt-2 space-y-1.5 border-l-2 border-[#E6E3DD] dark:border-[#2F373D] pl-3">
                        {audit.map((entry) => (
                          <li key={entry.id} className="text-[11px] space-y-0.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-[#121619] dark:text-[#F4F2EE]">
                                {AUDIT_ACTION_LABELS[entry.action] || entry.action}
                              </span>
                              <span className="text-[#646D72] dark:text-[#9AA3A8]">
                                by {entry.actorName || entry.actorId} ({entry.actorRole})
                              </span>
                              <span className="text-[#646D72] dark:text-[#9AA3A8]">
                                · {formatDateTime(entry.at)}
                              </span>
                            </div>
                            {entry.fromStatus && (
                              <div className="text-[10px] text-[#646D72] dark:text-[#9AA3A8]">
                                Status: {entry.fromStatus} → {entry.toStatus}
                              </div>
                            )}
                            {entry.note && (
                              <div className="text-[#525A5F] dark:text-[#C5CCD0]">{entry.note}</div>
                            )}
                          </li>
                        ))}
                      </ol>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {reviewModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="claim-review-modal-title"
        >
          <form
            onSubmit={submitReview}
            className="w-full max-w-md rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3
                  id="claim-review-modal-title"
                  className="text-base font-bold text-[#121619] dark:text-[#F4F2EE]"
                >
                  {reviewModal.action === 'approve'
                    ? 'Approve Project Claim'
                    : reviewModal.action === 'reject'
                      ? 'Reject Project Claim'
                      : 'Request Verification Documents'}
                </h3>
                <p className="mt-0.5 text-xs text-[#646D72] dark:text-[#9AA3A8]">
                  {reviewModal.claim.projectName} · {reviewModal.claim.developerName || reviewModal.claim.developerId}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close review modal"
                onClick={() => setReviewModal(null)}
                className="p-1 rounded hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {reviewModal.action === 'approve' && (
              <div className="rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] p-3 text-xs text-[#065F46] dark:border-[#14533C] dark:bg-[#0D281E] dark:text-[#6EE7B7]">
                Approving will associate <strong>{reviewModal.claim.projectName}</strong> with developer account{' '}
                <code className="font-mono">{reviewModal.claim.developerId}</code>, update the Developer Dashboard, and record an audit trail entry.
              </div>
            )}

            <div className="space-y-1">
              <label
                htmlFor="claim-review-note"
                className="block text-xs font-semibold text-[#121619] dark:text-[#F4F2EE]"
              >
                {reviewModal.action === 'approve'
                  ? 'Approval note (optional)'
                  : reviewModal.action === 'reject'
                    ? 'Rejection reason *'
                    : 'Documents requested from developer *'}
              </label>
              <textarea
                id="claim-review-note"
                rows={3}
                value={reviewNote}
                onChange={(e) => setReviewNote(e.target.value)}
                required={reviewModal.action !== 'approve'}
                placeholder={
                  reviewModal.action === 'approve'
                    ? 'Optional verification confirmation note...'
                    : reviewModal.action === 'reject'
                      ? 'Explain why this claim cannot be approved...'
                      : 'List the required documents (e.g., authorization letter, MahaRERA certificate, company ID)...'
                }
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-3 py-2 text-xs text-[#121619] dark:text-[#F4F2EE]"
              />
            </div>

            {reviewError && (
              <div role="alert" className="text-xs text-[#DC2626] dark:text-[#FCA5A5]">
                {reviewError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setReviewModal(null)}
                disabled={reviewBusy}
                className="min-h-10 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={reviewBusy}
                className={`min-h-10 px-4 rounded-lg text-xs font-semibold text-white disabled:opacity-50 ${
                  reviewModal.action === 'approve'
                    ? 'bg-[#059669] hover:bg-[#047857]'
                    : reviewModal.action === 'reject'
                      ? 'bg-[#DC2626] hover:bg-[#B91C1C]'
                      : 'bg-[#D97706] hover:bg-[#B45309]'
                }`}
              >
                {reviewBusy
                  ? 'Saving…'
                  : reviewModal.action === 'approve'
                    ? 'Confirm Approve'
                    : reviewModal.action === 'reject'
                      ? 'Confirm Reject'
                      : 'Send Request'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
