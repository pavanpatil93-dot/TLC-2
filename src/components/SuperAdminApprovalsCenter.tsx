import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  FileText,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { apiRequest } from '../lib/apiClient';
import { UserRole, type AccountStatus } from '../types/tlc';

interface ApprovalUserRecord {
  id: string;
  name: string;
  email: string;
  phone?: string;
  role: UserRole;
  status: AccountStatus;
  developerId?: string;
  createdAt?: string;
}

interface PendingClaimRecord {
  id: string;
  developerId: string;
  developerName?: string;
  projectId: string;
  projectName?: string;
  type: 'Claim' | 'Correction';
  note: string;
  status: string;
  createdAt: string;
}

interface SuperAdminApprovalsCenterProps {
  users: ApprovalUserRecord[];
  onRefreshUsers: () => void;
}

export const SuperAdminApprovalsCenter: React.FC<SuperAdminApprovalsCenterProps> = ({
  users,
  onRefreshUsers,
}) => {
  const [claims, setClaims] = useState<PendingClaimRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadClaims = async () => {
    setLoading(true);
    setError(null);
    const res = await apiRequest<{ ok: boolean; claims?: PendingClaimRecord[] }>('/api/admin/developer-claims', {
      cache: 'no-store',
    });
    setLoading(false);
    if (res.ok && Array.isArray(res.data?.claims)) {
      setClaims(res.data.claims);
    } else {
      // Fallback: if admin claims endpoint is not mounted, keep empty without crashing
      setClaims([]);
    }
  };

  useEffect(() => {
    void loadClaims();
  }, []);

  const pendingAccounts = useMemo(
    () =>
      users.filter(
        (u) =>
          u.status === 'Pending Review' &&
          [UserRole.DEVELOPER, UserRole.BROKER, UserRole.SALES_ADMIN, UserRole.MARKETING_ADMIN].includes(u.role),
      ),
    [users],
  );

  const pendingClaims = useMemo(
    () => claims.filter((c) => c.status.toLowerCase() === 'pending' || c.status.toLowerCase() === 'submitted'),
    [claims],
  );

  const handleUserDecision = async (userId: string, action: 'Approve' | 'Reject' | 'Request Documents') => {
    setBusyId(userId);
    setFeedback(null);
    setError(null);
    const nextStatus: AccountStatus = action === 'Approve' ? 'Active' : action === 'Reject' ? 'Suspended' : 'Pending Review';
    const res = await apiRequest<{ ok: boolean; message?: string }>(`/api/admin/users/${encodeURIComponent(userId)}`, {
      method: 'PATCH',
      body: JSON.stringify({
        status: nextStatus,
        approvalAction: action,
      }),
    });
    setBusyId(null);
    if (res.ok) {
      setFeedback(`Updated account (${action}).`);
      onRefreshUsers();
    } else {
      setError(res.message || `Failed to ${action.toLowerCase()} account.`);
    }
  };

  const handleClaimDecision = async (claimId: string, action: 'Approve' | 'Reject' | 'Request Documents') => {
    setBusyId(claimId);
    setFeedback(null);
    setError(null);
    const res = await apiRequest<{ ok: boolean; message?: string }>(
      `/api/admin/developer-claims/${encodeURIComponent(claimId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ action }),
      },
    );
    setBusyId(null);
    if (res.ok) {
      setFeedback(`Project association request ${action.toLowerCase()}d.`);
      void loadClaims();
    } else {
      setError(res.message || `Failed to ${action.toLowerCase()} claim.`);
    }
  };

  const totalPending = pendingAccounts.length + pendingClaims.length;

  return (
    <section
      aria-labelledby="super-admin-approvals-title"
      className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-5 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="super-admin-approvals-title" className="text-base font-bold flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#E96932]" />
            Developer &amp; Sales Team Approvals
            <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
              {totalPending} Pending
            </span>
          </h2>
          <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
            Review pending developers, project salespersons, sourcing managers, brokers, and project association requests.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            onRefreshUsers();
            void loadClaims();
          }}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E6E3DD] dark:border-[#272E34] text-xs font-semibold"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {feedback && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 dark:bg-emerald-950/30 dark:border-emerald-800 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-200">
          {feedback}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 dark:bg-rose-950/30 dark:border-rose-800 px-3 py-2 text-xs text-rose-800 dark:text-rose-200 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          {error}
        </div>
      )}

      {/* Pending Accounts */}
      <div className="space-y-2">
        <h3 className="text-xs font-bold uppercase tracking-wider text-[#646D72] dark:text-[#9AA3A8]">
          Pending Accounts ({pendingAccounts.length})
        </h3>
        {pendingAccounts.length === 0 ? (
          <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">No pending developer, broker, or sales team accounts.</p>
        ) : (
          <div className="space-y-2">
            {pendingAccounts.map((u) => (
              <div
                key={u.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E6E3DD] dark:border-[#272E34] p-3 text-xs"
              >
                <div>
                  <div className="font-bold">{u.name}</div>
                  <div className="text-[#646D72] dark:text-[#9AA3A8]">
                    {u.email} • {u.role} {u.phone ? `• ${u.phone}` : ''}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={busyId === u.id}
                    onClick={() => void handleUserDecision(u.id, 'Approve')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-600 text-white font-semibold disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Approve
                  </button>
                  <button
                    type="button"
                    disabled={busyId === u.id}
                    onClick={() => void handleUserDecision(u.id, 'Request Documents')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#E6E3DD] dark:border-[#272E34] font-semibold disabled:opacity-50"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    Request Documents
                  </button>
                  <button
                    type="button"
                    disabled={busyId === u.id}
                    onClick={() => void handleUserDecision(u.id, 'Reject')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-rose-600 text-white font-semibold disabled:opacity-50"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Pending Project Association Requests (including Gagan Grant Bay when present) */}
      <div className="space-y-2 pt-2 border-t border-[#E6E3DD] dark:border-[#272E34]">
        <h3 className="text-xs font-bold uppercase tracking-wider text-[#646D72] dark:text-[#9AA3A8] flex items-center gap-1.5">
          <Clock className="w-3.5 h-3.5 text-amber-500" />
          Pending Project Association Requests ({pendingClaims.length})
        </h3>
        {pendingClaims.length === 0 ? (
          <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">No pending project association requests.</p>
        ) : (
          <div className="space-y-2">
            {pendingClaims.map((c) => (
              <div
                key={c.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E6E3DD] dark:border-[#272E34] p-3 text-xs"
              >
                <div>
                  <div className="font-bold">
                    {c.projectName || c.projectId}{' '}
                    <span className="font-normal text-[#646D72] dark:text-[#9AA3A8]">({c.type})</span>
                  </div>
                  <div className="text-[#646D72] dark:text-[#9AA3A8]">
                    Developer: {c.developerName || c.developerId} — {c.note}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={busyId === c.id}
                    onClick={() => void handleClaimDecision(c.id, 'Approve')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-600 text-white font-semibold disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Approve
                  </button>
                  <button
                    type="button"
                    disabled={busyId === c.id}
                    onClick={() => void handleClaimDecision(c.id, 'Request Documents')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#E6E3DD] dark:border-[#272E34] font-semibold disabled:opacity-50"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    Request Documents
                  </button>
                  <button
                    type="button"
                    disabled={busyId === c.id}
                    onClick={() => void handleClaimDecision(c.id, 'Reject')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-rose-600 text-white font-semibold disabled:opacity-50"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
};
