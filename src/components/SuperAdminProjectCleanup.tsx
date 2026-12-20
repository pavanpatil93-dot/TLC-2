import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  GitMerge,
  History,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import { apiRequest } from '../lib/apiClient';
import { DirectoryProject, PropertyItem } from '../types/tlc';
import { ResponsiveDataList } from './ResponsiveDataList';

export type CleanupTab = 'active' | 'pending' | 'archived' | 'duplicates';

export interface ProjectGovernanceAuditItem {
  id?: number;
  projectId: string;
  action: 'archive' | 'restore' | 'verify' | 'publish';
  actorId: string;
  reason?: string;
  timestamp: string;
}

interface SuperAdminProjectCleanupProps {
  enabled: boolean;
  projects: DirectoryProject[];
  properties: PropertyItem[];
  onOpenProject: (project: DirectoryProject) => void;
  onUpdateProjectState?: (project: DirectoryProject, nextState: string, reason?: string) => void;
}

export function normalizeProjectNameKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function isProtectedProjectProvenance(provenance: unknown): boolean {
  const clean = String(provenance || '').trim().toLowerCase();
  return clean === 'chatgpt' || clean === 'gemini';
}

export const SuperAdminProjectCleanup: React.FC<SuperAdminProjectCleanupProps> = ({
  enabled,
  projects,
  properties,
  onOpenProject,
  onUpdateProjectState,
}) => {
  const [activeTab, setActiveTab] = useState<CleanupTab>('active');
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [archiveReason, setArchiveReason] = useState('No linked inventory & unverified provenance');
  const [showArchivePreview, setShowArchivePreview] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [govError, setGovError] = useState<string | null>(null);
  const [govNotice, setGovNotice] = useState<string | null>(null);
  const [showAuditHistory, setShowAuditHistory] = useState(false);
  const [auditItems, setAuditItems] = useState<ProjectGovernanceAuditItem[]>([]);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);

  const loadAuditHistory = useCallback(async () => {
    if (!enabled) return;
    setAuditLoading(true);
    setAuditError(null);
    try {
      const res = await apiRequest<{ items?: ProjectGovernanceAuditItem[] }>(
        '/api/admin/projects/governance/audit?limit=30'
      );
      if (res.ok && res.data && Array.isArray(res.data.items)) {
        setAuditItems(res.data.items);
      } else {
        setAuditError(res.message || 'Project governance audit history is unavailable.');
      }
    } catch {
      setAuditError('Network error loading project governance audit history.');
    } finally {
      setAuditLoading(false);
    }
  }, [enabled]);

  useEffect(() => {
    if (enabled && showAuditHistory) {
      void loadAuditHistory();
    }
  }, [enabled, showAuditHistory, loadAuditHistory]);

  const runGovernanceAction = async (
    project: DirectoryProject,
    action: 'archive' | 'restore' | 'verify' | 'publish',
    reason?: string
  ): Promise<boolean> => {
    setBusyId(project.id);
    setGovError(null);
    setGovNotice(null);
    try {
      const res = await apiRequest<{ project?: { publicationState?: string; archiveReason?: string } }>(
        `/api/admin/projects/${encodeURIComponent(project.id)}/governance`,
        {
          method: 'POST',
          body: JSON.stringify({ action, ...(reason ? { reason } : {}) }),
        }
      );
      if (res.ok) {
        const nextState =
          res.data?.project?.publicationState || (action === 'archive' ? 'Archived' : 'Published');
        onUpdateProjectState?.(
          project,
          nextState,
          action === 'restore' ? undefined : res.data?.project?.archiveReason ?? reason
        );
        setGovNotice(
          `Confirmed ${action} for ${project.officialName} (${nextState}).`
        );
        if (showAuditHistory) {
          void loadAuditHistory();
        }
        return true;
      }
      setGovError(res.message || `Governance ${action} rejected for ${project.officialName}.`);
      return false;
    } catch {
      setGovError(`Network error running ${action} for ${project.officialName}.`);
      return false;
    } finally {
      setBusyId(null);
    }
  };

  const projectNamesById = useMemo(() => {
    const map: Record<string, string> = {};
    for (const p of projects) {
      map[p.id] = p.officialName;
    }
    return map;
  }, [projects]);

  const classified = useMemo(() => {
    const active: DirectoryProject[] = [];
    const pending: DirectoryProject[] = [];
    const archived: DirectoryProject[] = [];
    const nameBuckets: Record<string, DirectoryProject[]> = {};

    for (const p of projects) {
      if (p.division && p.division.toLowerCase() === 'residential') {
        continue;
      }
      const state = String((p as any).publicationState || 'Published').toLowerCase();
      if (state.includes('archiv')) {
        archived.push(p);
      } else if (
        state.includes('pending') ||
        state.includes('draft') ||
        state.includes('review') ||
        state === 'approved' ||
        state === 'withdrawn' ||
        p.id.startsWith('TLC-PRJ-DRAFT-') ||
        p.verificationStatus === 'Needs Review'
      ) {
        pending.push(p);
      } else {
        active.push(p);
      }
      const key = normalizeProjectNameKey(p.officialName || '');
      if (key) {
        if (!nameBuckets[key]) nameBuckets[key] = [];
        nameBuckets[key].push(p);
      }
    }

    const duplicates = Object.values(nameBuckets)
      .filter((bucket) => bucket.length > 1)
      .flat();

    return { active, pending, archived, duplicates };
  }, [projects]);

  if (!enabled) return null;

  const currentList = classified[activeTab];
  const selectedList = currentList.filter((p) => selectedIds[p.id]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const getLinkedCount = (p: DirectoryProject) => {
    const aliases = new Set(
      [
        normalizeProjectNameKey(p.officialName || ''),
        normalizeProjectNameKey(p.alternateName || ''),
      ].filter(Boolean)
    );
    return properties.filter(
      (prop) =>
        prop.projectId === p.id ||
        (prop.projectName ? aliases.has(normalizeProjectNameKey(prop.projectName)) : false)
    ).length;
  };

  const isEligibleForArchive = (p: DirectoryProject) => {
    if (getLinkedCount(p) > 0) return false;
    const prov = String((p as any).provenance || '').trim().toLowerCase();
    if (isProtectedProjectProvenance(prov)) return false;
    if (!['master-sheet', 'manual', 'directory'].includes(prov)) return false;
    if (p.id.startsWith('prj-') || p.id.startsWith('TLC-PRJ-DRAFT-')) return false;
    return true;
  };

  const eligibleSelected = selectedList.filter(isEligibleForArchive);

  const stageSingleArchive = (p: DirectoryProject) => {
    setSelectedIds({ [p.id]: true });
    setShowArchivePreview(true);
    setGovError(null);
  };

  const executeBatchArchive = async () => {
    const cleanReason = archiveReason.trim();
    if (!cleanReason) {
      setGovError('Archive reason is required.');
      return;
    }
    let allConfirmed = true;
    for (const p of eligibleSelected) {
      const ok = await runGovernanceAction(p, 'archive', cleanReason);
      if (!ok) {
        allConfirmed = false;
        break;
      }
    }
    if (allConfirmed) {
      setSelectedIds({});
      setShowArchivePreview(false);
    }
  };

  return (
    <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[#E96932]" aria-hidden="true" />
          <h3 className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2]">
            Super Admin Project Cleanup &amp; Governance
          </h3>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-expanded={showAuditHistory}
            onClick={() => setShowAuditHistory((v) => !v)}
            className="min-h-11 inline-flex items-center gap-1.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] px-3 text-xs font-semibold text-[#202629] dark:text-[#F5F5F2] hover:border-[#E96932]"
          >
            <History className="w-3.5 h-3.5 text-[#E96932]" />
            Audit History
          </button>
          {selectedList.length > 0 && activeTab !== 'archived' && (
            <button
              type="button"
              onClick={() => setShowArchivePreview((v) => !v)}
              className="min-h-11 inline-flex items-center gap-1.5 rounded-lg bg-[#E96932] hover:bg-[#D85A24] px-3 text-xs font-semibold text-[#121619]"
            >
              <Archive className="w-3.5 h-3.5" />
              Archive Preview ({selectedList.length})
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Project cleanup queues">
        {(
          [
            { id: 'active', label: `Active (${classified.active.length})` },
            { id: 'pending', label: `Verification Pending (${classified.pending.length})` },
            { id: 'archived', label: `Archived (${classified.archived.length})` },
            { id: 'duplicates', label: `Duplicate Review (${classified.duplicates.length})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            onClick={() => {
              setActiveTab(tab.id);
              setSelectedIds({});
              setShowArchivePreview(false);
            }}
            className={`min-h-11 rounded-lg px-3 text-xs font-semibold transition-colors ${
              activeTab === tab.id
                ? 'bg-[#202629] dark:bg-[#F5F5F2] text-white dark:text-[#121619]'
                : 'border border-[#DCD8D0] dark:border-[#2F373D] text-[#646D72] dark:text-[#9AA3A8] hover:border-[#E96932]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {govError && (
        <div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 dark:bg-[#2D2412] px-3 py-2 text-xs text-[#92400E] dark:text-[#FCD34D]">
          {govError}
        </div>
      )}

      {govNotice && !govError && (
        <div role="status" className="rounded-lg border border-emerald-300 bg-emerald-50 dark:bg-[#13291E] px-3 py-2 text-xs text-[#166534] dark:text-[#86EFAC]">
          {govNotice}
        </div>
      )}

      {showAuditHistory && (
        <div className="rounded-xl border border-[#ECE9E3] dark:border-[#252C32] bg-[#F8F7F4] dark:bg-[#121619] p-3 space-y-2.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
              Project Governance Audit Trail
            </span>
            <button
              type="button"
              disabled={auditLoading}
              onClick={() => void loadAuditHistory()}
              aria-label="Refresh project governance audit trail"
              className="min-h-8 inline-flex items-center gap-1 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] px-2.5 text-[11px] font-medium"
            >
              <RefreshCw className={`w-3 h-3 ${auditLoading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
          {auditError ? (
            <p role="alert" className="text-[11px] text-[#92400E] dark:text-[#FCD34D]">
              {auditError}
            </p>
          ) : auditLoading && auditItems.length === 0 ? (
            <p className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
              Loading governance audit trail…
            </p>
          ) : auditItems.length === 0 ? (
            <p className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
              No governance transitions recorded yet.
            </p>
          ) : (
            <ul className="space-y-1.5 max-h-60 overflow-y-auto">
              {auditItems.map((entry, idx) => (
                <li
                  key={entry.id ?? `${entry.projectId}-${entry.timestamp}-${idx}`}
                  className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] px-2.5 py-2 flex flex-wrap items-center justify-between gap-2"
                >
                  <div>
                    <span className="font-semibold uppercase text-[10px] tracking-wide px-1.5 py-0.5 rounded bg-[#ECE9E3] dark:bg-[#252C32] mr-1.5">
                      {entry.action}
                    </span>
                    <span className="font-medium text-[#202629] dark:text-[#F5F5F2]">
                      {projectNamesById[entry.projectId] || entry.projectId}
                    </span>
                    {entry.reason && (
                      <span className="text-[#646D72] dark:text-[#9AA3A8]"> — {entry.reason}</span>
                    )}
                  </div>
                  <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8] font-mono-num">
                    {entry.actorId} ·{' '}
                    {new Date(entry.timestamp).toLocaleString('en-IN', {
                      timeZone: 'Asia/Kolkata',
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {showArchivePreview && selectedList.length > 0 && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 dark:bg-[#2D2412] p-3 space-y-2 text-xs text-[#92400E] dark:text-[#FCD34D]">
          <div className="flex items-center gap-1.5 font-semibold">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            Archive Preview — Orphaned Property &amp; Provenance Protection Active
          </div>
          <p className="text-[11px]">
            Projects with linked properties or protected provenance (ChatGPT/Gemini) cannot be archived.{' '}
            <strong>{eligibleSelected.length}</strong> of <strong>{selectedList.length}</strong> selected project(s) eligible.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={archiveReason}
              onChange={(e) => setArchiveReason(e.target.value)}
              aria-label="Archive reason"
              placeholder="Required archive reason..."
              className="min-h-11 flex-1 min-w-[200px] rounded-lg border border-amber-300 bg-white dark:bg-[#171C20] px-2.5 text-xs text-[#202629] dark:text-[#F5F5F2]"
            />
            <button
              type="button"
              disabled={busyId !== null || eligibleSelected.length === 0 || !archiveReason.trim()}
              onClick={() => void executeBatchArchive()}
              className="min-h-11 rounded-lg bg-[#202629] px-3 font-semibold text-white disabled:opacity-50"
            >
              Confirm Safe Archive ({eligibleSelected.length} eligible)
            </button>
            <button
              type="button"
              onClick={() => setShowArchivePreview(false)}
              className="min-h-11 rounded-lg border border-amber-400 px-2.5 font-medium"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      <ResponsiveDataList
        items={currentList.slice(0, 50)}
        keyExtractor={(p) => p.id}
        emptyState={
          <p className="py-4 text-center text-xs text-[#646D72] dark:text-[#9AA3A8]">
            No projects in this queue.
          </p>
        }
        renderMobileCard={(p) => {
          const linked = getLinkedCount(p);
          const archivable = isEligibleForArchive(p);
          const archiveReasonStored = (p as any).archiveReason as string | undefined;
          return (
            <div className="rounded-xl border border-[#ECE9E3] dark:border-[#252C32] bg-[#F8F7F4] dark:bg-[#121619] p-3 space-y-2 text-xs">
              <div className="flex items-start justify-between gap-2">
                <label className="flex items-center gap-2 font-semibold text-[#202629] dark:text-[#F5F5F2]">
                  <input
                    type="checkbox"
                    checked={Boolean(selectedIds[p.id])}
                    onChange={() => toggleSelect(p.id)}
                  />
                  <span>{p.officialName}</span>
                </label>
                <span className="font-mono-num text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                  {linked} units
                </span>
              </div>
              <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                {p.locality} · {p.developerName} · Source: {(p as any).provenance || (p as any).source || 'Directory'}
                {archiveReasonStored ? ` · Reason: ${archiveReasonStored}` : ''}
              </div>
              <div className="flex flex-wrap gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => onOpenProject(p)}
                  className="min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] px-2.5 text-[11px] font-medium"
                >
                  Open
                </button>
                {activeTab === 'active' &&
                  (archivable ? (
                    <button
                      type="button"
                      disabled={busyId === p.id}
                      onClick={() => stageSingleArchive(p)}
                      className="min-h-11 inline-flex items-center gap-1 rounded-lg border border-amber-400 px-2.5 text-[11px] font-semibold text-[#92400E] dark:text-[#FCD34D] disabled:opacity-50"
                    >
                      <Archive className="w-3 h-3" /> Archive
                    </button>
                  ) : (
                    <span className="min-h-11 inline-flex items-center rounded-lg bg-[#ECE9E3] dark:bg-[#252C32] px-2.5 text-[10px] font-medium text-[#646D72] dark:text-[#9AA3A8]">
                      Protected
                    </span>
                  ))}
                {activeTab === 'archived' && (
                  <button
                    type="button"
                    disabled={busyId === p.id}
                    onClick={() => void runGovernanceAction(p, 'restore', 'Restored by Super Admin')}
                    className="min-h-11 inline-flex items-center gap-1 rounded-lg bg-[#16A34A] px-2.5 text-[11px] font-semibold text-white disabled:opacity-50"
                  >
                    <RotateCcw className="w-3 h-3" /> Restore
                  </button>
                )}
                {activeTab === 'pending' &&
                  (p.id.startsWith('TLC-PRJ-DRAFT-') ||
                  ['Draft', 'Under Review', 'Approved', 'Withdrawn', 'Verification Pending'].includes(
                    String((p as any).publicationState ?? '')
                  ) ? (
                    <button
                      type="button"
                      onClick={() => onOpenProject(p)}
                      className="min-h-11 inline-flex items-center gap-1 rounded-lg border border-[#E96932] px-2.5 text-[11px] font-semibold text-[#B84514] dark:text-[#F48A5D]"
                    >
                      <CheckCircle2 className="w-3 h-3" /> Review Draft
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busyId === p.id}
                      onClick={() => void runGovernanceAction(p, 'publish', 'Verified & published by Super Admin')}
                      className="min-h-11 inline-flex items-center gap-1 rounded-lg bg-[#E96932] px-2.5 text-[11px] font-semibold text-[#121619] disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-3 h-3" /> Verify &amp; Publish
                    </button>
                  ))}
                {activeTab === 'duplicates' && (
                  <button
                    type="button"
                    onClick={() => onOpenProject(p)}
                    className="min-h-11 inline-flex items-center gap-1 rounded-lg border border-[#E96932] px-2.5 text-[11px] font-semibold text-[#B84514] dark:text-[#F48A5D]"
                  >
                    <GitMerge className="w-3 h-3" /> Review Merge
                  </button>
                )}
              </div>
            </div>
          );
        }}
        columns={[
          {
            key: 'select',
            header: '',
            render: (p) => (
              <input
                type="checkbox"
                aria-label={`Select ${p.officialName}`}
                checked={Boolean(selectedIds[p.id])}
                onChange={() => toggleSelect(p.id)}
              />
            ),
          },
          {
            key: 'name',
            header: 'Project & Location',
            render: (p) => (
              <button type="button" onClick={() => onOpenProject(p)} className="text-left hover:text-[#E96932]">
                <div className="font-semibold text-[#202629] dark:text-[#F5F5F2]">{p.officialName}</div>
                <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                  {p.locality} · {p.developerName}
                  {(p as any).archiveReason ? ` · Archived: ${(p as any).archiveReason}` : ''}
                </div>
              </button>
            ),
          },
          {
            key: 'source',
            header: 'Provenance',
            render: (p) => (
              <span className="text-xs">
                {(p as any).provenance || (p as any).source || 'Directory'}
              </span>
            ),
          },
          {
            key: 'linked',
            header: 'Linked Units',
            align: 'right',
            render: (p) => <span className="font-mono-num font-semibold">{getLinkedCount(p)}</span>,
          },
          {
            key: 'actions',
            header: 'Actions',
            align: 'right',
            render: (p) => {
              const archivable = isEligibleForArchive(p);
              return (
                <div className="inline-flex items-center gap-1.5">
                  {activeTab === 'active' &&
                    (archivable ? (
                      <button
                        type="button"
                        disabled={busyId === p.id}
                        onClick={() => stageSingleArchive(p)}
                        className="min-h-11 inline-flex items-center gap-1 rounded-lg border border-amber-400 px-2.5 text-[11px] font-semibold text-[#92400E] dark:text-[#FCD34D] disabled:opacity-50"
                      >
                        <Archive className="w-3 h-3" /> Archive
                      </button>
                    ) : (
                      <span className="min-h-11 inline-flex items-center rounded-lg bg-[#ECE9E3] dark:bg-[#252C32] px-2.5 text-[10px] font-medium text-[#646D72] dark:text-[#9AA3A8]">
                        Protected
                      </span>
                    ))}
                  {activeTab === 'archived' && (
                    <button
                      type="button"
                      disabled={busyId === p.id}
                      onClick={() => void runGovernanceAction(p, 'restore', 'Restored by Super Admin')}
                      className="min-h-11 inline-flex items-center gap-1 rounded-lg bg-[#16A34A] px-2.5 text-[11px] font-semibold text-white disabled:opacity-50"
                    >
                      <RotateCcw className="w-3 h-3" /> Restore
                    </button>
                  )}
                  {activeTab === 'pending' &&
                    (p.id.startsWith('TLC-PRJ-DRAFT-') ||
                    ['Draft', 'Under Review', 'Approved', 'Withdrawn', 'Verification Pending'].includes(
                      String((p as any).publicationState ?? '')
                    ) ? (
                      <button
                        type="button"
                        onClick={() => onOpenProject(p)}
                        className="min-h-11 inline-flex items-center gap-1 rounded-lg border border-[#E96932] px-2.5 text-[11px] font-semibold text-[#B84514] dark:text-[#F48A5D]"
                      >
                        <CheckCircle2 className="w-3 h-3" /> Review Draft
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={busyId === p.id}
                        onClick={() => void runGovernanceAction(p, 'publish', 'Verified & published by Super Admin')}
                        className="min-h-11 inline-flex items-center gap-1 rounded-lg bg-[#E96932] px-2.5 text-[11px] font-semibold text-[#121619] disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-3 h-3" /> Verify &amp; Publish
                      </button>
                    ))}
                  <button
                    type="button"
                    onClick={() => onOpenProject(p)}
                    className="min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] px-2.5 text-[11px] font-medium"
                  >
                    Open
                  </button>
                </div>
              );
            },
          },
        ]}
      />
    </section>
  );
};
