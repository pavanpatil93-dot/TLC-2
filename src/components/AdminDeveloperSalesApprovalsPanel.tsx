import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Clock,
  FileText,
  RefreshCw,
  Search,
  ShieldCheck,
  UserCheck,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import {
  type AdminDeveloperSalesApprovalsPayload,
  type DeveloperProjectClaimRecord,
  type DeveloperSalesApprovalAccountRecord,
  type DeveloperSourcingApprovalRecord,
  getSessionGeneration,
  tlcApi,
} from '../lib/apiClient';
import { useTlcStore } from '../store/useTlcStore';

interface AdminDeveloperSalesApprovalsPanelProps {
  onApprovalsUpdated?: () => void;
}

type ApprovalSectionTab = 'pending' | 'claims' | 'registrations' | 'sales-team';
type ReviewAction = 'approve' | 'reject' | 'request_documents';

type ReviewModalState =
  | { kind: 'account'; account: DeveloperSalesApprovalAccountRecord; action: ReviewAction }
  | { kind: 'claim'; claim: DeveloperProjectClaimRecord; action: ReviewAction }
  | { kind: 'sourcing'; request: DeveloperSourcingApprovalRecord; action: ReviewAction };

function statusBadgeClass(status: string): string {
  if (status === 'Approved' || status === 'Active') {
    return 'bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0] dark:bg-[#0D281E] dark:text-[#6EE7B7] dark:border-[#14533C]';
  }
  if (status === 'Rejected' || status === 'Declined' || status === 'Suspended' || status === 'Revoked') {
    return 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA] dark:bg-[#2C1414] dark:text-[#FCA5A5] dark:border-[#5C1D1D]';
  }
  if (status === 'Documents Requested' || status === 'Needs Correction') {
    return 'bg-[#FEF3C7] text-[#92400E] border-[#FCD34D] dark:bg-[#2E2410] dark:text-[#FDE68A] dark:border-[#78530E]';
  }
  return 'bg-[#FFF4E5] text-[#9A4E00] border-[#F6D6A8] dark:bg-[#2F2110] dark:text-[#FBBF24] dark:border-[#6B4817]';
}

function formatDate(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const AdminDeveloperSalesApprovalsPanel: React.FC<AdminDeveloperSalesApprovalsPanelProps> = ({
  onApprovalsUpdated,
}) => {
  const { projects, upsertProject } = useTlcStore();

  const [payload, setPayload] = useState<AdminDeveloperSalesApprovalsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ApprovalSectionTab>('pending');
  const [query, setQuery] = useState('');

  const [modal, setModal] = useState<ReviewModalState | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [invitations, setInvitations] = useState<Array<Record<string, unknown>>>([]);
  const [inviteLabel, setInviteLabel] = useState('');
  const [inviteBusy, setInviteBusy] = useState(false);
  const [lastInviteWhatsAppUrl, setLastInviteWhatsAppUrl] = useState<string | null>(null);

  const loadApprovals = useCallback(async () => {
    const gen = getSessionGeneration();
    setLoading(true);
    setError(null);
    try {
      const [res, invRes] = await Promise.all([
        tlcApi.getAdminDeveloperSalesApprovals(),
        tlcApi.listIntakeInvitations().catch(() => ({ ok: false, data: null })),
      ]);
      if (gen !== getSessionGeneration()) return;
      if (res.ok && res.data) {
        setPayload(res.data);
      } else {
        setError(res.message || 'Could not load Developer & Sales Team approvals.');
      }
      if (invRes.ok && invRes.data?.items) {
        setInvitations(invRes.data.items);
      }
    } catch {
      if (gen === getSessionGeneration()) {
        setError('Network error while loading Developer & Sales Team approvals.');
      }
    } finally {
      if (gen === getSessionGeneration()) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadApprovals();
  }, [loadApprovals]);

  const handleCreateSalesInvite = async () => {
    setInviteBusy(true);
    setError(null);
    try {
      const label = inviteLabel.trim() || 'Developer Salesperson Onboarding';
      const res = await tlcApi.createIntakeInvitation({
        intakeScope: 'Commercial Project',
        label,
        expiresInHours: 168,
      });
      if (res.ok && res.data?.inviteToken) {
        const origin = typeof window !== 'undefined' ? window.location.origin : 'https://www.theleasingcompany.in';
        const inviteUrl = `${origin}/?intakeToken=${encodeURIComponent(res.data.inviteToken)}`;
        const waText = `You are invited to join The Leasing Company Developer & Salesperson Portal (${label}). Complete your onboarding & project intake here: ${inviteUrl}`;
        setLastInviteWhatsAppUrl(`https://wa.me/?text=${encodeURIComponent(waText)}`);
        setInviteLabel('');
        setNotice(`WhatsApp salesperson invitation created for "${label}".`);
        await loadApprovals();
      } else {
        setError(res.message || 'Could not create WhatsApp salesperson invitation.');
      }
    } finally {
      setInviteBusy(false);
    }
  };

  const handleRevokeInvite = async (id: string) => {
    setInviteBusy(true);
    try {
      const res = await tlcApi.revokeIntakeInvitation(id);
      if (res.ok) {
        setNotice('Salesperson invitation revoked.');
        await loadApprovals();
      } else {
        setError(res.message || 'Could not revoke invitation.');
      }
    } finally {
      setInviteBusy(false);
    }
  };

  const counts = payload?.counts ?? {
    pendingDeveloperRegistrations: 0,
    pendingProjectClaims: 0,
    docsRequestedProjectClaims: 0,
    pendingSourcingRequests: 0,
    totalPending: 0,
  };

  const q = query.trim().toLowerCase();

  const filteredRegistrations = useMemo(() => {
    const list = payload?.developerRegistrations ?? [];
    if (!q) return list;
    return list.filter((u) =>
      [u.name, u.email, u.phone, u.company, u.role, u.reraNumber, u.approvalState]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q),
    );
  }, [payload, q]);

  const filteredClaims = useMemo(() => {
    const list = payload?.projectClaims ?? [];
    if (!q) return list;
    return list.filter((c) =>
      [
        c.projectName,
        c.projectId,
        c.developerName,
        c.developerCompany,
        c.developerEmail,
        c.developerPhone,
        c.status,
        c.note,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q),
    );
  }, [payload, q]);

  const filteredSourcing = useMemo(() => {
    const list = payload?.sourcingRequests ?? [];
    if (!q) return list;
    return list.filter((s) =>
      [s.projectName, s.locality, s.accountName, s.accountEmail, s.affiliation, s.approvalState]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q),
    );
  }, [payload, q]);

  const filteredContacts = useMemo(() => {
    const list = payload?.projectSalesTeamContacts ?? [];
    if (!q) return list;
    return list.filter((c) =>
      [c.projectName, c.locality, c.name, c.role, c.phone, c.email]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q),
    );
  }, [payload, q]);

  const pendingRegistrations = useMemo(
    () => filteredRegistrations.filter((u) => u.status === 'Pending Approval'),
    [filteredRegistrations],
  );
  const pendingClaims = useMemo(
    () =>
      filteredClaims.filter(
        (c) =>
          c.status === 'Submitted' ||
          c.status === 'Under Review' ||
          c.status === 'Documents Requested' ||
          c.status === 'Needs Correction',
      ),
    [filteredClaims],
  );
  const pendingSourcing = useMemo(
    () => filteredSourcing.filter((s) => s.state === 'Pending'),
    [filteredSourcing],
  );

  const openModal = (next: ReviewModalState) => {
    setModalError(null);
    setNote('');
    setModal(next);
  };

  const syncAssociatedProjectInStore = (projectId: string, accountId: string, authorizedAccountIds?: string[]) => {
    const existing = projects.find((p) => p.id === projectId);
    if (!existing) return;
    const prevIds = Array.isArray(existing.authorizedAccountIds) ? existing.authorizedAccountIds : [];
    const nextIds = Array.isArray(authorizedAccountIds)
      ? authorizedAccountIds
      : Array.from(new Set([...prevIds, accountId]));
    upsertProject({
      ...existing,
      authorizedAccountIds: nextIds,
      developerId: existing.developerId || accountId,
    });
  };

  const handleSubmitDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modal || busy) return;
    const trimmed = note.trim();
    if ((modal.action === 'reject' || modal.action === 'request_documents') && trimmed.length < 3) {
      setModalError(
        modal.action === 'reject'
          ? 'Please enter a rejection reason (at least 3 characters).'
          : 'Please specify the verification documents requested (at least 3 characters).',
      );
      return;
    }

    setBusy(true);
    setModalError(null);
    try {
      if (modal.kind === 'account') {
        const res = await tlcApi.reviewAdminDeveloperAccount(modal.account.id, {
          action: modal.action,
          ...(trimmed ? { note: trimmed } : {}),
        });
        if (!res.ok) {
          setModalError(res.message || 'Could not update registration approval.');
          return;
        }
        setNotice(
          modal.action === 'approve'
            ? `Approved ${modal.account.name} (${modal.account.role}). Portal access is now Active.`
            : modal.action === 'reject'
              ? `Rejected registration for ${modal.account.name}.`
              : `Requested verification documents from ${modal.account.name}.`,
        );
      } else if (modal.kind === 'claim') {
        const res = await tlcApi.reviewAdminProjectClaim(modal.claim.id, {
          action: modal.action,
          ...(trimmed ? { note: trimmed } : {}),
        });
        if (!res.ok || !res.data?.claim) {
          setModalError(res.message || 'Could not update project claim request.');
          return;
        }
        if (modal.action === 'approve') {
          syncAssociatedProjectInStore(
            modal.claim.projectId,
            modal.claim.developerId,
            res.data.authorizedAccountIds,
          );
          setNotice(
            `Approved ${modal.claim.projectName} claim and granted project-specific permissions to ${modal.claim.developerName || modal.claim.developerId}. Project is now visible under My Projects.`,
          );
        } else if (modal.action === 'reject') {
          setNotice(`Rejected ${modal.claim.projectName} claim. Status updated on both portals.`);
        } else {
          setNotice(`Requested additional verification documents for ${modal.claim.projectName}.`);
        }
      } else {
        const res = await tlcApi.reviewAdminSourcingRequest(modal.request.projectId, modal.request.accountId, {
          action: modal.action,
          revision: modal.request.revision,
          ...(trimmed ? { note: trimmed } : {}),
        });
        if (!res.ok) {
          setModalError(res.message || 'Could not update sourcing manager request.');
          return;
        }
        if (modal.action === 'approve') {
          syncAssociatedProjectInStore(
            modal.request.projectId,
            modal.request.accountId,
            res.data?.authorizedAccountIds,
          );
          setNotice(
            `Approved sourcing manager access for ${modal.request.projectName} and linked project to ${modal.request.accountName}.`,
          );
        } else if (modal.action === 'reject') {
          setNotice(`Rejected sourcing manager request for ${modal.request.projectName}.`);
        } else {
          setNotice(`Requested verification documents for ${modal.request.projectName} sourcing access.`);
        }
      }

      setModal(null);
      setNote('');
      await loadApprovals();
      onApprovalsUpdated?.();
    } catch {
      setModalError('Network error while submitting approval decision.');
    } finally {
      setBusy(false);
    }
  };

  const renderClaimCard = (claim: DeveloperProjectClaimRecord) => {
    const canDecide = claim.status !== 'Approved' && claim.status !== 'Rejected';
    return (
      <div
        key={claim.id}
        data-testid={`approval-claim-${claim.id}`}
        className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-[#FAF9F7] dark:bg-[#121619] p-3.5 space-y-2.5 text-xs"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <Building2 className="w-3.5 h-3.5 text-[#E96932] shrink-0" />
              <span className="text-sm font-bold text-[#121619] dark:text-[#F4F2EE]">
                {claim.projectName}
              </span>
              <span className="rounded bg-[#ECE9E3] dark:bg-[#20272C] px-1.5 py-0.5 text-[10px] font-semibold">
                Project {claim.type}
              </span>
            </div>
            <p className="text-[#646D72] dark:text-[#9AA3A8]">
              {claim.developerName || claim.developerId}
              {claim.developerCompany ? ` · ${claim.developerCompany}` : ''}
              {claim.developerEmail ? ` · ${claim.developerEmail}` : ''}
              {claim.developerPhone ? ` · ${claim.developerPhone}` : ''}
              {claim.developerRera ? ` · RERA ${claim.developerRera}` : ''}
            </p>
            <p className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
              Submitted {formatDate(claim.createdAt)} · Project ID: {claim.projectId}
            </p>
          </div>
          <span
            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold shrink-0 ${statusBadgeClass(claim.status)}`}
          >
            {claim.status}
          </span>
        </div>

        <p className="text-[#202629] dark:text-[#E5E7EB]">{claim.note}</p>

        {Array.isArray(claim.verificationDocuments) && claim.verificationDocuments.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {claim.verificationDocuments.map((doc, idx) =>
              doc.url ? (
                <a
                  key={`${claim.id}-doc-${idx}`}
                  href={doc.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-md border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-2 py-1 text-[11px] font-medium text-[#B84514] dark:text-[#F48A5D] hover:underline"
                >
                  <FileText className="w-3 h-3" />
                  <span>{doc.label}</span>
                </a>
              ) : (
                <span
                  key={`${claim.id}-doc-${idx}`}
                  className="inline-flex items-center gap-1 rounded-md border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-2 py-1 text-[11px]"
                >
                  <FileText className="w-3 h-3" />
                  <span>{doc.label}</span>
                </span>
              ),
            )}
          </div>
        )}

        {claim.adminNote && (
          <div className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] px-3 py-1.5 text-[11px]">
            <strong>Review Note:</strong> {claim.adminNote}
          </div>
        )}

        {canDecide && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => openModal({ kind: 'claim', claim, action: 'approve' })}
              className="min-h-9 px-3 rounded-lg bg-[#15803D] hover:bg-[#166534] text-white font-semibold inline-flex items-center gap-1.5"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Approve</span>
            </button>
            <button
              type="button"
              onClick={() => openModal({ kind: 'claim', claim, action: 'request_documents' })}
              className="min-h-9 px-3 rounded-lg border border-[#F59E0B] text-[#92400E] dark:text-[#FDE68A] hover:bg-[#FEF3C7]/40 font-semibold inline-flex items-center gap-1.5"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Request Documents</span>
            </button>
            <button
              type="button"
              onClick={() => openModal({ kind: 'claim', claim, action: 'reject' })}
              className="min-h-9 px-3 rounded-lg border border-[#DC2626]/50 text-[#991B1B] dark:text-[#FCA5A5] hover:bg-[#FEF2F2] dark:hover:bg-[#2C1414] font-semibold inline-flex items-center gap-1.5"
            >
              <XCircle className="w-3.5 h-3.5" />
              <span>Reject</span>
            </button>
          </div>
        )}
      </div>
    );
  };

  const renderAccountCard = (acc: DeveloperSalesApprovalAccountRecord) => {
    const isPending = acc.status === 'Pending Approval';
    return (
      <div
        key={acc.id}
        data-testid={`approval-account-${acc.id}`}
        className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-[#FAF9F7] dark:bg-[#121619] p-3.5 space-y-2 text-xs"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <UserCheck className="w-3.5 h-3.5 text-[#E96932] shrink-0" />
              <span className="text-sm font-bold text-[#121619] dark:text-[#F4F2EE]">{acc.name}</span>
              <span className="rounded bg-[#ECE9E3] dark:bg-[#20272C] px-1.5 py-0.5 text-[10px] font-semibold">
                {acc.role}
              </span>
            </div>
            <p className="text-[#646D72] dark:text-[#9AA3A8] break-all">
              {acc.company ? `${acc.company} · ` : ''}
              {acc.email}
              {acc.phone ? ` · ${acc.phone}` : ''}
              {acc.reraNumber ? ` · RERA ${acc.reraNumber}` : ''}
            </p>
          </div>
          <span
            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold shrink-0 ${statusBadgeClass(acc.approvalState)}`}
          >
            {acc.approvalState}
          </span>
        </div>

        {acc.adminNote && (
          <div className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] px-3 py-1.5 text-[11px]">
            <strong>Review Note:</strong> {acc.adminNote}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          {acc.status !== 'Active' && (
            <button
              type="button"
              onClick={() => openModal({ kind: 'account', account: acc, action: 'approve' })}
              className="min-h-9 px-3 rounded-lg bg-[#15803D] hover:bg-[#166534] text-white font-semibold inline-flex items-center gap-1.5"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Approve</span>
            </button>
          )}
          {isPending && (
            <button
              type="button"
              onClick={() => openModal({ kind: 'account', account: acc, action: 'request_documents' })}
              className="min-h-9 px-3 rounded-lg border border-[#F59E0B] text-[#92400E] dark:text-[#FDE68A] hover:bg-[#FEF3C7]/40 font-semibold inline-flex items-center gap-1.5"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Request Documents</span>
            </button>
          )}
          {acc.status !== 'Suspended' && (
            <button
              type="button"
              onClick={() => openModal({ kind: 'account', account: acc, action: 'reject' })}
              className="min-h-9 px-3 rounded-lg border border-[#DC2626]/50 text-[#991B1B] dark:text-[#FCA5A5] hover:bg-[#FEF2F2] dark:hover:bg-[#2C1414] font-semibold inline-flex items-center gap-1.5"
            >
              <XCircle className="w-3.5 h-3.5" />
              <span>Reject</span>
            </button>
          )}
        </div>
      </div>
    );
  };

  const renderSourcingCard = (sr: DeveloperSourcingApprovalRecord) => {
    const canDecide = sr.state === 'Pending';
    return (
      <div
        key={`${sr.projectId}:${sr.accountId}`}
        className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-[#FAF9F7] dark:bg-[#121619] p-3.5 space-y-2 text-xs"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <Users className="w-3.5 h-3.5 text-[#E96932] shrink-0" />
              <span className="text-sm font-bold text-[#121619] dark:text-[#F4F2EE]">
                {sr.projectName} ({sr.locality})
              </span>
              <span className="rounded bg-[#ECE9E3] dark:bg-[#20272C] px-1.5 py-0.5 text-[10px] font-semibold">
                Sourcing Manager / Sales Access
              </span>
            </div>
            <p className="text-[#646D72] dark:text-[#9AA3A8]">
              {sr.accountName} · {sr.accountEmail}
              {sr.affiliation ? ` · ${sr.affiliation}` : ''}
            </p>
            <p className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
              Updated {formatDate(sr.updatedAt)} · Rev {sr.revision}
            </p>
          </div>
          <span
            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold shrink-0 ${statusBadgeClass(sr.approvalState)}`}
          >
            {sr.approvalState}
          </span>
        </div>

        {sr.proposal && <p className="text-[#202629] dark:text-[#E5E7EB]">{sr.proposal}</p>}

        {sr.adminNote && (
          <div className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] px-3 py-1.5 text-[11px]">
            <strong>Review Note:</strong> {sr.adminNote}
          </div>
        )}

        {canDecide && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => openModal({ kind: 'sourcing', request: sr, action: 'approve' })}
              className="min-h-9 px-3 rounded-lg bg-[#15803D] hover:bg-[#166534] text-white font-semibold inline-flex items-center gap-1.5"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Approve</span>
            </button>
            <button
              type="button"
              onClick={() => openModal({ kind: 'sourcing', request: sr, action: 'request_documents' })}
              className="min-h-9 px-3 rounded-lg border border-[#F59E0B] text-[#92400E] dark:text-[#FDE68A] hover:bg-[#FEF3C7]/40 font-semibold inline-flex items-center gap-1.5"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Request Documents</span>
            </button>
            <button
              type="button"
              onClick={() => openModal({ kind: 'sourcing', request: sr, action: 'reject' })}
              className="min-h-9 px-3 rounded-lg border border-[#DC2626]/50 text-[#991B1B] dark:text-[#FCA5A5] hover:bg-[#FEF2F2] dark:hover:bg-[#2C1414] font-semibold inline-flex items-center gap-1.5"
            >
              <XCircle className="w-3.5 h-3.5" />
              <span>Reject</span>
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <section
      aria-label="Developer and Sales Team Approvals"
      data-testid="developer-sales-approvals-section"
      className="rounded-xl border border-[#E96932]/40 bg-white dark:bg-[#171C20] p-4 sm:p-5 space-y-4 text-xs"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#E96932]" />
            <h3 className="text-base font-bold text-[#121619] dark:text-[#F4F2EE]">
              Developer &amp; Sales Team Approvals
            </h3>
            <span
              data-testid="approvals-total-pending-badge"
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                counts.totalPending > 0
                  ? 'bg-[#E96932] text-[#121619]'
                  : 'bg-[#F4F2EE] dark:bg-[#20272C] text-[#646D72] dark:text-[#9AA3A8]'
              }`}
            >
              <Clock className="w-3 h-3" />
              <span>{counts.totalPending} Pending</span>
            </span>
          </div>
          <p className="text-[#646D72] dark:text-[#9AA3A8]">
            Review pending developer registrations, project salespersons, sourcing managers, and project association claims (including Gagan Grant Bay). Approving automatically grants project-specific permissions and updates My Projects immediately.
          </p>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() => void loadApprovals()}
          className="min-h-10 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-semibold inline-flex items-center gap-1.5 hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Approvals</span>
        </button>
      </div>

      {/* Pending Approval Counters */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
        <button
          type="button"
          onClick={() => setActiveTab('pending')}
          className={`rounded-xl border p-3 text-left transition-colors ${
            activeTab === 'pending'
              ? 'border-[#E96932] bg-[#FFF5EF] dark:bg-[#2A1D16]'
              : 'border-[#E6E3DD] dark:border-[#272E34] bg-[#FAF9F7] dark:bg-[#121619]'
          }`}
        >
          <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">Total Pending Review</div>
          <div className="mt-0.5 text-2xl font-bold tabular-nums">{counts.totalPending}</div>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('claims')}
          className={`rounded-xl border p-3 text-left transition-colors ${
            activeTab === 'claims'
              ? 'border-[#E96932] bg-[#FFF5EF] dark:bg-[#2A1D16]'
              : 'border-[#E6E3DD] dark:border-[#272E34] bg-[#FAF9F7] dark:bg-[#121619]'
          }`}
        >
          <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">Project Association Claims</div>
          <div className="mt-0.5 text-2xl font-bold tabular-nums">
            {counts.pendingProjectClaims}
            {counts.docsRequestedProjectClaims > 0 && (
              <span className="ml-1.5 text-xs font-medium text-[#92400E] dark:text-[#FDE68A]">
                (+{counts.docsRequestedProjectClaims} docs)
              </span>
            )}
          </div>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('registrations')}
          className={`rounded-xl border p-3 text-left transition-colors ${
            activeTab === 'registrations'
              ? 'border-[#E96932] bg-[#FFF5EF] dark:bg-[#2A1D16]'
              : 'border-[#E6E3DD] dark:border-[#272E34] bg-[#FAF9F7] dark:bg-[#121619]'
          }`}
        >
          <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">Developer &amp; Sales Accounts</div>
          <div className="mt-0.5 text-2xl font-bold tabular-nums">{counts.pendingDeveloperRegistrations}</div>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('sales-team')}
          className={`rounded-xl border p-3 text-left transition-colors ${
            activeTab === 'sales-team'
              ? 'border-[#E96932] bg-[#FFF5EF] dark:bg-[#2A1D16]'
              : 'border-[#E6E3DD] dark:border-[#272E34] bg-[#FAF9F7] dark:bg-[#121619]'
          }`}
        >
          <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">Sourcing &amp; Sales Team</div>
          <div className="mt-0.5 text-2xl font-bold tabular-nums">{counts.pendingSourcingRequests}</div>
        </button>
      </div>

      {/* Filter Tabs & Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div role="tablist" aria-label="Approval queues" className="flex gap-1.5 overflow-x-auto pb-1">
          {([
            { id: 'pending', label: `Pending Queue (${counts.totalPending})` },
            { id: 'claims', label: `Project Claims (${payload?.projectClaims.length ?? 0})` },
            { id: 'registrations', label: `Registrations (${payload?.developerRegistrations.length ?? 0})` },
            {
              id: 'sales-team',
              label: `Salespersons & Sourcing (${(payload?.sourcingRequests.length ?? 0) + (payload?.projectSalesTeamContacts.length ?? 0)})`,
            },
          ] as const).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-9 px-3 rounded-lg font-semibold whitespace-nowrap transition-colors ${
                activeTab === tab.id
                  ? 'bg-[#E96932] text-[#121619]'
                  : 'bg-[#F4F2EE] dark:bg-[#20272C] text-[#525A5F] dark:text-[#9AA3A8]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative sm:w-64">
          <Search className="w-3.5 h-3.5 text-[#646D72] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            aria-label="Search approvals"
            placeholder="Search Gagan Grant Bay, name, email…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="w-full min-h-10 pl-8 pr-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] text-xs"
          />
        </div>
      </div>

      {notice && (
        <div
          role="status"
          className="rounded-lg border border-[#A7F3D0] dark:border-[#14533C] bg-[#ECFDF5] dark:bg-[#0D281E] text-[#065F46] dark:text-[#6EE7B7] px-3 py-2 flex items-center justify-between gap-2"
        >
          <span>{notice}</span>
          <button
            type="button"
            aria-label="Dismiss approval notice"
            onClick={() => setNotice(null)}
            className="min-h-7 min-w-7 inline-flex items-center justify-center rounded"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {error && (
        <div role="alert" className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] dark:bg-[#2C1414] text-[#991B1B] dark:text-[#FCA5A5] px-3 py-2">
          {error}
        </div>
      )}

      {loading && !payload ? (
        <p role="status" className="text-[#646D72] dark:text-[#9AA3A8]">
          Loading Developer &amp; Sales Team approvals…
        </p>
      ) : activeTab === 'pending' ? (
        <div className="space-y-4">
          {/* Pending Project Association Claims (incl. Gagan Grant Bay) */}
          <div className="space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wide text-[#646D72] dark:text-[#9AA3A8]">
              Project Association Requests ({pendingClaims.length})
            </h4>
            {pendingClaims.length === 0 ? (
              <p className="text-[#646D72] dark:text-[#9AA3A8]">No pending project association claims.</p>
            ) : (
              <div className="space-y-2">{pendingClaims.map(renderClaimCard)}</div>
            )}
          </div>

          {/* Pending Developer & Sales Registrations */}
          <div className="space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wide text-[#646D72] dark:text-[#9AA3A8]">
              Pending Developer &amp; Sales Registrations ({pendingRegistrations.length})
            </h4>
            {pendingRegistrations.length === 0 ? (
              <p className="text-[#646D72] dark:text-[#9AA3A8]">No pending developer or sales registrations.</p>
            ) : (
              <div className="space-y-2">{pendingRegistrations.map(renderAccountCard)}</div>
            )}
          </div>

          {/* Pending Sourcing Manager Requests */}
          <div className="space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wide text-[#646D72] dark:text-[#9AA3A8]">
              Pending Sourcing Manager / Sales Access Requests ({pendingSourcing.length})
            </h4>
            {pendingSourcing.length === 0 ? (
              <p className="text-[#646D72] dark:text-[#9AA3A8]">No pending sourcing manager requests.</p>
            ) : (
              <div className="space-y-2">{pendingSourcing.map(renderSourcingCard)}</div>
            )}
          </div>
        </div>
      ) : activeTab === 'claims' ? (
        <div className="space-y-2">
          {filteredClaims.length === 0 ? (
            <p className="text-[#646D72] dark:text-[#9AA3A8]">No project association claims found.</p>
          ) : (
            filteredClaims.map(renderClaimCard)
          )}
        </div>
      ) : activeTab === 'registrations' ? (
        <div className="space-y-2">
          {filteredRegistrations.length === 0 ? (
            <p className="text-[#646D72] dark:text-[#9AA3A8]">No developer or sales team registrations match the filter.</p>
          ) : (
            filteredRegistrations.map(renderAccountCard)
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wide text-[#646D72] dark:text-[#9AA3A8]">
              Sourcing Manager Access Requests ({filteredSourcing.length})
            </h4>
            {filteredSourcing.length === 0 ? (
              <p className="text-[#646D72] dark:text-[#9AA3A8]">No sourcing manager requests recorded.</p>
            ) : (
              filteredSourcing.map(renderSourcingCard)
            )}
          </div>
          <div className="space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wide text-[#646D72] dark:text-[#9AA3A8]">
              Registered Project Salespersons &amp; Sourcing Managers ({filteredContacts.length})
            </h4>
            {filteredContacts.length === 0 ? (
              <p className="text-[#646D72] dark:text-[#9AA3A8]">No project salesperson or sourcing manager POCs recorded yet.</p>
            ) : (
              <div className="divide-y divide-[#E6E3DD] dark:divide-[#272E34] rounded-xl border border-[#E6E3DD] dark:border-[#272E34]">
                {filteredContacts.map((c) => (
                  <div key={c.id} className="p-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-semibold text-[#121619] dark:text-[#F4F2EE]">{c.name}</span>
                      <span className="ml-2 rounded bg-[#ECE9E3] dark:bg-[#20272C] px-1.5 py-0.5 text-[10px] font-semibold">
                        {c.role}
                      </span>
                      <div className="text-[#646D72] dark:text-[#9AA3A8]">
                        {c.projectName}
                        {c.locality ? ` (${c.locality})` : ''} · {c.phone}
                        {c.email ? ` · ${c.email}` : ''}
                      </div>
                    </div>
                    <span className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                      Updated {formatDate(c.updatedAt)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          <div className="space-y-2 rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-[#FAF9F7] dark:bg-[#121619] p-3.5">
            <h4 className="text-xs font-bold uppercase tracking-wide text-[#646D72] dark:text-[#9AA3A8]">
              WhatsApp Salesperson &amp; Sourcing Invitations
            </h4>
            <p className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
              Generate a tracked onboarding invitation link and share it via WhatsApp. Approving the submitted registration activates the salesperson and grants project-specific permissions.
            </p>
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={inviteLabel}
                onChange={(e) => setInviteLabel(e.target.value)}
                placeholder="Project / Salesperson label (e.g. Gagan Grant Bay Sales)"
                className="flex-1 min-w-[200px] min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 text-xs"
              />
              <button
                type="button"
                disabled={inviteBusy}
                onClick={() => void handleCreateSalesInvite()}
                className="min-h-10 rounded-lg bg-[#E96932] hover:bg-[#D85A24] px-3.5 text-xs font-semibold text-[#121619] disabled:opacity-60"
              >
                {inviteBusy ? 'Creating...' : 'Create WhatsApp Invite'}
              </button>
              {lastInviteWhatsAppUrl && (
                <a
                  href={lastInviteWhatsAppUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-10 inline-flex items-center rounded-lg bg-[#16A34A] px-3.5 text-xs font-semibold text-white"
                >
                  Open WhatsApp Share
                </a>
              )}
            </div>
            {invitations.length > 0 && (
              <div className="divide-y divide-[#E6E3DD] dark:divide-[#272E34] pt-1">
                {invitations.slice(0, 5).map((inv) => {
                  const id = String(inv.id || '');
                  const revoked = Boolean(inv.revokedAt);
                  return (
                    <div key={id} className="py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <div>
                        <span className="font-semibold">{String(inv.label || 'Salesperson Invite')}</span>
                        <span className="ml-2 text-[#646D72]">· {String(inv.intakeScope || 'Commercial Project')}</span>
                        {revoked && <span className="ml-2 text-red-600 font-semibold">· Revoked</span>}
                      </div>
                      {!revoked && (
                        <button
                          type="button"
                          disabled={inviteBusy}
                          onClick={() => void handleRevokeInvite(id)}
                          className="min-h-8 rounded border border-red-300 px-2.5 text-[11px] font-semibold text-red-700"
                        >
                          Revoke
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          </div>
        </div>
      )}

      {/* Controlled Review Decision Dialog */}
      {modal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm approval review decision"
        >
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => {
              if (!busy) setModal(null);
            }}
          />
          <form
            onSubmit={handleSubmitDecision}
            className="relative z-10 w-full max-w-md rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-5 space-y-3 text-xs"
          >
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-sm font-bold">
                {modal.action === 'approve'
                  ? 'Confirm Approval'
                  : modal.action === 'reject'
                    ? 'Confirm Rejection'
                    : 'Request Verification Documents'}
              </h4>
              <button
                type="button"
                aria-label="Close review dialog"
                onClick={() => {
                  if (!busy) setModal(null);
                }}
                className="min-h-8 min-w-8 inline-flex items-center justify-center rounded border border-[#DCD8D0] dark:border-[#2F373D]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-[#646D72] dark:text-[#9AA3A8]">
              {modal.kind === 'claim'
                ? `${modal.claim.projectName} — ${modal.claim.developerName || modal.claim.developerId}`
                : modal.kind === 'account'
                  ? `${modal.account.name} (${modal.account.role} · ${modal.account.email})`
                  : `${modal.request.projectName} — ${modal.request.accountName}`}
            </p>

            {modal.action === 'approve' && modal.kind === 'claim' && (
              <p className="rounded-lg bg-[#ECFDF5] dark:bg-[#0D281E] text-[#065F46] dark:text-[#6EE7B7] px-3 py-2 text-[11px]">
                Approving will immediately associate <strong>{modal.claim.projectName}</strong> with the developer account, grant project-specific permissions, and display the project under My Projects.
              </p>
            )}

            <label className="block space-y-1">
              <span className="font-semibold">
                {modal.action === 'approve'
                  ? 'Verification note (optional)'
                  : modal.action === 'reject'
                    ? 'Rejection reason *'
                    : 'Requested documents & instructions *'}
              </span>
              <textarea
                rows={3}
                required={modal.action !== 'approve'}
                minLength={modal.action !== 'approve' ? 3 : undefined}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={
                  modal.action === 'approve'
                    ? 'e.g. Verified authorization letter and MahaRERA registration.'
                    : modal.action === 'reject'
                      ? 'Explain why this request was rejected…'
                      : 'List the verification documents needed (e.g. RERA certificate, authority letter)…'
                }
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent p-2.5 text-xs"
              />
            </label>

            {modalError && (
              <div role="alert" className="rounded-lg bg-[#FEF2F2] dark:bg-[#2C1414] text-[#991B1B] dark:text-[#FCA5A5] px-3 py-2">
                {modalError}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={busy}
                onClick={() => setModal(null)}
                className="min-h-10 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className={`min-h-10 px-4 rounded-lg font-semibold ${
                  modal.action === 'approve'
                    ? 'bg-[#15803D] text-white hover:bg-[#166534]'
                    : modal.action === 'reject'
                      ? 'bg-[#DC2626] text-white hover:bg-[#B91C1C]'
                      : 'bg-[#E96932] text-[#121619] hover:bg-[#D85A24]'
                } disabled:opacity-50`}
              >
                {busy
                  ? 'Submitting…'
                  : modal.action === 'approve'
                    ? 'Confirm Approve'
                    : modal.action === 'reject'
                      ? 'Confirm Reject'
                      : 'Send Document Request'}
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
};
