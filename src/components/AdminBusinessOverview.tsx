import React from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Building2,
  ClipboardCheck,
  Compass,
  MessageSquare,
  Plus,
  RefreshCw,
  ShieldCheck,
  Users,
} from 'lucide-react';
import type { AdminDashboardSummaryPayload } from '../lib/apiClient';
import type { AppRoute } from '../types/tlc';

const tile =
  'min-w-0 rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20]';
const muted = 'text-[#646D72] dark:text-[#9AA3A8]';
const count = (n: unknown) =>
  typeof n === 'number' && Number.isSafeInteger(n) && n >= 0
    ? n.toLocaleString('en-IN')
    : '—';

export function AdminBusinessOverview({
  summary,
  inventoryError,
  canPost,
  canApprove,
  canManageUsers,
  onRoute,
  onReview,
  onActions,
  onRefresh,
}: {
  summary: AdminDashboardSummaryPayload | null;
  inventoryError: unknown;
  canPost: boolean;
  canApprove: boolean;
  canManageUsers: boolean;
  onRoute: (route: AppRoute) => void;
  onReview: () => void;
  onActions: () => void;
  onRefresh: () => Promise<boolean>;
}) {
  const [refreshing, setRefreshing] = React.useState(false);
  const [refreshFailed, setRefreshFailed] = React.useState(false);

  const refresh = async () => {
    setRefreshing(true);
    setRefreshFailed(false);
    try {
      setRefreshFailed(!(await onRefresh()));
    } catch {
      setRefreshFailed(true);
    } finally {
      setRefreshing(false);
    }
  };

  const s = summary?.stats;
  const isInitialLoading = !summary && !refreshFailed;

  const metrics = [
    { label: 'Live properties', value: s?.propertiesPublished, Icon: Building2, route: 'explore' },
    { label: 'Commercial projects', value: s?.projectsCommercial, Icon: Compass, route: 'projects' },
    { label: 'Open enquiries', value: s?.enquiriesOpen, Icon: MessageSquare, route: 'enquiries' },
    { label: 'Broker directory', value: s?.brokersDirectoryTotal, Icon: Users, route: 'tlc-connect' },
  ] as const;

  const pendingApprovalsTotal =
    typeof s?.totalPendingApprovals === 'number'
      ? s.totalPendingApprovals
      : typeof s?.pendingPropertyApprovals === 'number'
        ? s.pendingPropertyApprovals +
          (s.pendingMediaApprovals ?? 0) +
          (s.pendingDeveloperClaims ?? 0) +
          (s.pendingDeveloperProposals ?? 0) +
          (s.pendingNewProjectRequests ?? 0) +
          (s.pendingBrokerVerifications ?? 0) +
          (s.pendingWhatsappIntake ?? 0) +
          (s.accountsPendingApproval ?? 0)
        : null;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className={'text-xs ' + muted}>
          {summary
            ? refreshing
              ? 'Updating cached figures…'
              : 'Verified portal summary'
            : refreshFailed
              ? 'Summary refresh delayed — retry below'
              : 'Loading summary…'}
        </p>
        <button
          type="button"
          onClick={() => void refresh()}
          disabled={refreshing}
          className="min-h-10 inline-flex items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] disabled:opacity-50"
        >
          <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} aria-hidden="true" />
          <span>{refreshing ? 'Refreshing…' : 'Refresh'}</span>
        </button>
      </div>

      {refreshFailed && (
        <p
          role="alert"
          className="rounded-lg border border-amber-300 bg-amber-50 dark:bg-[#2D2412] p-3 text-xs text-amber-900 dark:text-amber-200"
        >
          Dashboard refresh failed. Previously cached figures remain visible.
        </p>
      )}
      {Boolean(inventoryError) && (
        <p
          role="alert"
          className="rounded-lg border border-amber-300 bg-amber-50 dark:bg-[#2D2412] p-3 text-xs text-amber-900 dark:text-amber-200"
        >
          Inventory refresh failed. Displayed figures may be out of date.
        </p>
      )}

      {/* Top KPI Cards with Skeleton Loading States */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
        {metrics.map(({ label, value, Icon, route }) => (
          <button
            key={route}
            onClick={() => onRoute(route)}
            type="button"
            className={tile + ' min-h-24 p-3 text-left hover:border-[#E96932] transition-colors'}
          >
            <div className="flex justify-between items-start gap-1">
              <Icon size={18} className="text-[#E96932] shrink-0" aria-hidden="true" />
              <ArrowUpRight size={14} className={muted} />
            </div>
            {isInitialLoading ? (
              <div className="mt-2 h-6 w-14 rounded bg-[#ECE9E3] dark:bg-[#252C32] animate-pulse" aria-hidden="true" />
            ) : (
              <p className="mt-2 text-2xl leading-none font-bold tabular-nums">{count(value)}</p>
            )}
            <p className={'mt-1 text-xs ' + muted}>{label}</p>
          </button>
        ))}
      </div>

      {/* Single Pending Portal Approvals Summary Badge/Link into Review */}
      {canApprove && (
        <button
          type="button"
          onClick={onReview}
          className="w-full flex items-center justify-between gap-3 rounded-xl border border-[#E96932]/40 bg-[#FFF8F4] dark:bg-[#1E1916] px-4 py-3.5 text-left hover:border-[#E96932] transition-colors"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="h-9 w-9 rounded-lg bg-[#E96932]/15 text-[#B84514] dark:text-[#F48A5D] inline-flex items-center justify-center shrink-0">
              <ShieldCheck size={18} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2]">
                Pending Portal Approvals
              </div>
              <p className={'text-xs truncate ' + muted}>
                Claims, new projects, updates, KYC, properties, media &amp; WhatsApp intake
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {isInitialLoading ? (
              <span className="h-6 w-12 rounded-full bg-[#ECE9E3] dark:bg-[#252C32] animate-pulse" aria-hidden="true" />
            ) : (
              <span className="rounded-full bg-[#E96932] px-2.5 py-0.5 text-xs font-bold text-[#121619] tabular-nums">
                {pendingApprovalsTotal !== null ? `${pendingApprovalsTotal} Pending` : 'Open'}
              </span>
            )}
            <ArrowRight size={16} className="text-[#B84514] dark:text-[#F48A5D]" aria-hidden="true" />
          </div>
        </button>
      )}

      {/* Compact Quick Actions */}
      <section className={tile + ' p-3'} aria-label="Quick actions">
        <h2 className="text-sm font-semibold mb-2">Quick actions</h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {canPost && (
            <button
              type="button"
              onClick={() => onRoute('share-intake')}
              className="min-h-11 flex items-center gap-2 rounded-lg bg-[#E96932] text-[#121619] p-2.5 text-left text-xs font-semibold hover:bg-[#D85A24] transition-colors"
            >
              <Plus size={16} className="shrink-0" />
              <span>Add / Intake</span>
            </button>
          )}
          {canApprove && (
            <button
              type="button"
              onClick={onReview}
              className="min-h-11 flex items-center gap-2 rounded-lg border border-[#E6E3DD] dark:border-[#272E34] p-2.5 text-left text-xs font-semibold hover:border-[#E96932]"
            >
              <ShieldCheck size={16} className="text-[#E96932] shrink-0" />
              <span>Review Queue</span>
            </button>
          )}
          <button
            type="button"
            onClick={onActions}
            className="min-h-11 flex items-center gap-2 rounded-lg border border-[#E6E3DD] dark:border-[#272E34] p-2.5 text-left text-xs font-semibold hover:border-[#E96932]"
          >
            <ClipboardCheck size={16} className="text-[#E96932] shrink-0" />
            <span>Daily Actions</span>
          </button>
          <button
            type="button"
            onClick={() => onRoute('explore')}
            className="min-h-11 flex items-center gap-2 rounded-lg border border-[#E6E3DD] dark:border-[#272E34] p-2.5 text-left text-xs font-semibold hover:border-[#E96932]"
          >
            <Building2 size={16} className="text-[#E96932] shrink-0" />
            <span>Inventory</span>
          </button>
          <button
            type="button"
            onClick={() => onRoute('projects')}
            className="min-h-11 flex items-center gap-2 rounded-lg border border-[#E6E3DD] dark:border-[#272E34] p-2.5 text-left text-xs font-semibold hover:border-[#E96932]"
          >
            <Compass size={16} className="text-[#E96932] shrink-0" />
            <span>Projects</span>
          </button>
          <button
            type="button"
            onClick={() => onRoute('enquiries')}
            className="min-h-11 flex items-center gap-2 rounded-lg border border-[#E6E3DD] dark:border-[#272E34] p-2.5 text-left text-xs font-semibold hover:border-[#E96932]"
          >
            <MessageSquare size={16} className="text-[#E96932] shrink-0" />
            <span>CRM &amp; Enquiries</span>
          </button>
          <button
            type="button"
            onClick={() => onRoute('tlc-connect')}
            className="min-h-11 flex items-center gap-2 rounded-lg border border-[#E6E3DD] dark:border-[#272E34] p-2.5 text-left text-xs font-semibold hover:border-[#E96932]"
          >
            <Users size={16} className="text-[#E96932] shrink-0" />
            <span>Brokers</span>
          </button>
          {canManageUsers && (
            <button
              type="button"
              onClick={() => onRoute('settings')}
              className="min-h-11 flex items-center gap-2 rounded-lg border border-[#E6E3DD] dark:border-[#272E34] p-2.5 text-left text-xs font-semibold hover:border-[#E96932]"
            >
              <ClipboardCheck size={16} className="text-[#E96932] shrink-0" />
              <span>Settings</span>
            </button>
          )}
        </div>
      </section>

      <div className="grid grid-cols-2 gap-2 text-xs">
        <div className={tile + ' p-3'}>
          <span className={muted}>Total inventory</span>
          {isInitialLoading ? (
            <div className="mt-1.5 h-5 w-12 rounded bg-[#ECE9E3] dark:bg-[#252C32] animate-pulse" aria-hidden="true" />
          ) : (
            <p className="mt-1 font-semibold tabular-nums text-base">{count(s?.propertiesTotal)}</p>
          )}
        </div>
        <div className={tile + ' p-3'}>
          <span className={muted}>Registered accounts</span>
          {isInitialLoading ? (
            <div className="mt-1.5 h-5 w-12 rounded bg-[#ECE9E3] dark:bg-[#252C32] animate-pulse" aria-hidden="true" />
          ) : (
            <p className="mt-1 font-semibold tabular-nums text-base">{count(s?.accountsTotal)}</p>
          )}
        </div>
      </div>
    </div>
  );
}
