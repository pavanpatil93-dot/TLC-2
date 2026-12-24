import React, { useCallback, useEffect, useState } from 'react';
import {
  Archive,
  Building2,
  CheckCircle2,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Video,
  Wrench,
} from 'lucide-react';
import { useTlcStore } from '../store/useTlcStore';
import { UserRole, type EnquiryStatus } from '../types/tlc';
import {
  fetchAdminDev05Summary,
  type fetchAdminDev05Summary as FetchSummaryFn,
} from '../lib/dev05Api';
import type { Dev05OperationalSummary } from '../types/dev05';

const FOCUS_RING =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E96932]';

type AuditRow = Awaited<ReturnType<typeof FetchSummaryFn>> extends { data?: infer D }
  ? D extends { recentAudits: infer A }
    ? A extends Array<infer Item>
      ? Item
      : never
    : never
  : never;

export const Dev05OperationalDeskPanel: React.FC<{
  moduleScope?: 'all' | 'flex' | 'shorts' | 'services';
  refreshToken?: number;
}> = ({ moduleScope = 'all', refreshToken = 0 }) => {
  const {
    activeAccount,
    isStaffSession,
    portalView,
    enquiries,
    updateEnquiryStatus,
    setRoute,
  } = useTlcStore();

  const isStaff =
    isStaffSession &&
    portalView === 'admin' &&
    activeAccount.status === 'Active' &&
    [
      UserRole.SUPER_ADMIN,
      UserRole.ADMIN,
      UserRole.COMMERCIAL_MANAGER,
      UserRole.INVENTORY_MANAGER,
      UserRole.SALES_EXECUTIVE,
    ].includes(activeAccount.role);

  const [summary, setSummary] = useState<Dev05OperationalSummary | null>(null);
  const [audits, setAudits] = useState<AuditRow[]>([]);
  const [loading, setLoading] = useState(false);

  const loadOperationalState = useCallback(async () => {
    if (!isStaff) return;
    setLoading(true);
    try {
      const res = await fetchAdminDev05Summary();
      if (res.ok && res.data?.summary) {
        setSummary(res.data.summary);
        setAudits(res.data.recentAudits || []);
      }
    } catch {
      // Non-blocking
    } finally {
      setLoading(false);
    }
  }, [isStaff]);

  useEffect(() => {
    void loadOperationalState();
  }, [loadOperationalState, refreshToken]);

  if (!isStaff) return null;

  const domainEnquiries = enquiries
    .filter((e) => {
      const code = (e.propertyCode || '').toUpperCase();
      const proj = e.projectName || '';
      if (moduleScope === 'flex') {
        return code === 'TLC-FLEX' || code.startsWith('FLX-') || proj.startsWith('Flex Tour:');
      }
      if (moduleScope === 'shorts') {
        return code === 'TLC-REEL' || proj.startsWith('Reel Enquiry:');
      }
      if (moduleScope === 'services') {
        return (
          code === 'TLC-SERVICE' ||
          code.startsWith('VND-') ||
          proj.startsWith('Service Quote:') ||
          proj.startsWith('Vendor RFQ:')
        );
      }
      return (
        code === 'TLC-FLEX' ||
        code.startsWith('FLX-') ||
        code === 'TLC-REEL' ||
        code === 'TLC-SERVICE' ||
        code.startsWith('VND-') ||
        proj.startsWith('Flex Tour:') ||
        proj.startsWith('Reel Enquiry:') ||
        proj.startsWith('Service Quote:') ||
        proj.startsWith('Vendor RFQ:')
      );
    })
    .slice(0, 8);

  return (
    <section
      aria-label="TLC Staff Operational Desk"
      className="rounded-2xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 sm:p-5 space-y-4 text-xs shadow-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[#E96932]" />
          <h2 className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2]">
            TLC Operational Management · Flex, Reels &amp; Commercial Services
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setRoute('flex')}
            className={`min-h-11 px-3.5 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] font-semibold ${FOCUS_RING}`}
          >
            Flex Desk
          </button>
          <button
            type="button"
            onClick={() => setRoute('shorts')}
            className={`min-h-11 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] font-semibold ${FOCUS_RING}`}
          >
            Shorts Desk
          </button>
          <button
            type="button"
            onClick={() => setRoute('services')}
            className={`min-h-11 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] font-semibold ${FOCUS_RING}`}
          >
            Vendors Desk
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadOperationalState()}
            className={`min-h-11 inline-flex items-center gap-1 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] font-semibold ${FOCUS_RING}`}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {summary && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#121619] p-3 space-y-1">
            <div className="flex items-center gap-1.5 text-[#646D72] dark:text-[#9AA3A8] font-medium">
              <Building2 className="w-3.5 h-3.5 text-[#E96932]" />
              <span>Coworking Operators</span>
            </div>
            <div className="text-base font-bold text-[#202629] dark:text-[#F5F5F2]">
              {summary.counts.operatorsVerifiedActive} live / {summary.counts.operatorsTotal} total
            </div>
          </div>
          <div className="rounded-xl border border-[#ECE9E3] dark:border-[#252C32] bg-[#F8F7F4] dark:bg-[#121619] p-3 space-y-1">
            <div className="flex items-center gap-1.5 text-[#646D72] dark:text-[#9AA3A8] font-medium">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#E96932]" />
              <span>Managed &amp; Flex Spaces</span>
            </div>
            <div className="text-base font-bold text-[#202629] dark:text-[#F5F5F2]">
              {summary.counts.workspacesPublicLive} live · {summary.counts.workspacesArchived} archived
            </div>
          </div>
          <div className="rounded-xl border border-[#ECE9E3] dark:border-[#252C32] bg-[#F8F7F4] dark:bg-[#121619] p-3 space-y-1">
            <div className="flex items-center gap-1.5 text-[#646D72] dark:text-[#9AA3A8] font-medium">
              <Video className="w-3.5 h-3.5 text-[#E96932]" />
              <span>Playable Shorts Reels</span>
            </div>
            <div className="text-base font-bold text-[#202629] dark:text-[#F5F5F2]">
              {summary.counts.reelsPublishedPlayable} playable · {summary.counts.reelsPendingModeration} pending
            </div>
          </div>
          <div className="rounded-xl border border-[#ECE9E3] dark:border-[#252C32] bg-[#F8F7F4] dark:bg-[#121619] p-3 space-y-1">
            <div className="flex items-center gap-1.5 text-[#646D72] dark:text-[#9AA3A8] font-medium">
              <Wrench className="w-3.5 h-3.5 text-[#E96932]" />
              <span>Service Vendors</span>
            </div>
            <div className="text-base font-bold text-[#202629] dark:text-[#F5F5F2]">
              {summary.counts.vendorsVerifiedActive} verified · {summary.counts.vendorsArchived} archived
            </div>
          </div>
        </div>
      )}

      {domainEnquiries.length > 0 && (
        <div className="space-y-2 pt-1">
          <h3 className="font-bold text-[#202629] dark:text-[#F5F5F2]">
            Active Desk Enquiries &amp; RFQs ({domainEnquiries.length})
          </h3>
          <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32]">
            {domainEnquiries.map((enq) => (
              <div key={enq.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-semibold text-[#202629] dark:text-[#F5F5F2] break-words">
                    {enq.projectName} · <span className="font-mono-num">{enq.propertyCode}</span>
                  </div>
                  <div className="text-[#525A5F] dark:text-[#A5AEB4] break-words">
                    {enq.requesterName} · {enq.message}
                  </div>
                </div>
                <select
                  aria-label={`Update enquiry status for ${enq.projectName}`}
                  value={enq.status}
                  onChange={(e) => updateEnquiryStatus(enq.id, e.target.value as EnquiryStatus)}
                  className={`min-h-9 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-2.5 text-xs font-semibold ${FOCUS_RING}`}
                >
                  {(['New', 'Site Visit Scheduled', 'In Progress', 'Closed'] as const).map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        </div>
      )}

      {audits.length > 0 && (
        <details className="rounded-xl border border-[#ECE9E3] dark:border-[#252C32] bg-[#F8F7F4] dark:bg-[#121619] p-3">
          <summary className="cursor-pointer font-semibold text-[#202629] dark:text-[#F5F5F2] flex items-center gap-1.5">
            <Archive className="w-3.5 h-3.5 text-[#E96932]" />
            <span>Recent Individual Audit Logs ({audits.length})</span>
          </summary>
          <div className="mt-2 space-y-1.5 max-h-44 overflow-y-auto">
            {audits.slice(0, 12).map((a) => (
              <div
                key={a.id}
                className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#525A5F] dark:text-[#A5AEB4]"
              >
                <span className="font-mono-num font-semibold text-[#202629] dark:text-[#F5F5F2]">
                  {a.action} · {a.resourceId}
                </span>
                <span>
                  {a.actorRole} · {new Date(a.createdAt).toLocaleTimeString()}
                </span>
              </div>
            ))}
          </div>
        </details>
      )}
    </section>
  );
};

export { RotateCcw };
