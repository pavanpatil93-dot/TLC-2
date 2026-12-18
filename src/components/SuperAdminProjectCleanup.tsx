import React, { useMemo, useState } from 'react';
import { AlertTriangle, Archive, CheckCircle2, GitMerge, RotateCcw, ShieldCheck } from 'lucide-react';
import { apiRequest } from '../lib/apiClient';
import { DirectoryProject, PropertyItem } from '../types/tlc';
import { ResponsiveDataList } from './ResponsiveDataList';

export type CleanupTab = 'active' | 'pending' | 'archived' | 'duplicates';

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

  const runGovernanceAction = async (
    project: DirectoryProject,
    action: 'archive' | 'restore' | 'verify' | 'publish',
    reason?: string
  ) => {
    setBusyId(project.id);
    setGovError(null);
    try {
      const res = await apiRequest<{ project?: any }>(`/api/admin/projects/${encodeURIComponent(project.id)}/governance`, {
        method: 'POST',
        body: JSON.stringify({ action, ...(reason ? { reason } : {}) }),
      });
      if (res.ok) {
        const nextState = action === 'archive' ? 'Archived' : 'Published';
        onUpdateProjectState?.(project, nextState, reason);
      } else {
        setGovError(`Governance ${action} rejected for ${project.officialName}.`);
      }
    } catch {
      setGovError(`Network error running ${action} for ${project.officialName}.`);
    } finally {
      setBusyId(null);
    }
  };

  const linkedCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const prop of properties) {
      const key = prop.projectName ? normalizeProjectNameKey(prop.projectName) : '';
      if (key) {
        counts[key] = (counts[key] || 0) + 1;
      }
    }
    return counts;
  }, [properties]);

  const classified = useMemo(() => {
    const active: DirectoryProject[] = [];
    const pending: DirectoryProject[] = [];
    const archived: DirectoryProject[] = [];
    const nameBuckets: Record<string, DirectoryProject[]> = {};

    for (const p of projects) {
      const state = String((p as any).publicationState || 'Published').toLowerCase();
      if (state.includes('archiv')) {
        archived.push(p);
      } else if (state.includes('pending') || state.includes('draft') || state.includes('review')) {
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

  const getLinkedCount = (p: DirectoryProject) =>
    linkedCounts[normalizeProjectNameKey(p.officialName || '')] || 0;

  return (
    <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[#E96932]" aria-hidden="true" />
          <h3 className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2]">
            Super Admin Project Cleanup &amp; Governance
          </h3>
        </div>
        {selectedList.length > 0 && (
          <button
            type="button"
            disabled
            title="Governance persistence pending migration"
            className="min-h-11 inline-flex items-center gap-1.5 rounded-lg bg-[#E96932]/50 px-3 text-xs font-semibold text-[#121619] cursor-not-allowed"
          >
            <Archive className="w-3.5 h-3.5" />
            Archive Preview ({selectedList.length}) — Pending DB Migration
          </button>
        )}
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

      {showArchivePreview && selectedList.length > 0 && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 dark:bg-[#2D2412] p-3 space-y-2 text-xs text-[#92400E] dark:text-[#FCD34D]">
          <div className="flex items-center gap-1.5 font-semibold">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            Archive Preview — Orphaned Property Protection Active
          </div>
          <p className="text-[11px]">
            Projects with linked properties are protected from archiving. Reason: <strong>{archiveReason}</strong>
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={archiveReason}
              onChange={(e) => setArchiveReason(e.target.value)}
              aria-label="Archive reason"
              className="min-h-11 flex-1 min-w-[200px] rounded-lg border border-amber-300 bg-white dark:bg-[#171C20] px-2.5 text-xs text-[#202629] dark:text-[#F5F5F2]"
            />
            <button
              type="button"
              onClick={() => {
                selectedList.forEach((p) => {
                  if (getLinkedCount(p) === 0) {
                    void runGovernanceAction(p, 'archive', archiveReason);
                  }
                });
                setSelectedIds({});
                setShowArchivePreview(false);
              }}
              className="min-h-11 rounded-lg bg-[#202629] px-3 font-semibold text-white"
            >
              Confirm Safe Archive ({selectedList.filter((p) => getLinkedCount(p) === 0).length} eligible)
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
                {p.locality} · {p.developerName} · Source: {(p as any).source || 'Directory'}
              </div>
              <div className="flex flex-wrap gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => onOpenProject(p)}
                  className="min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] px-2.5 text-[11px] font-medium"
                >
                  Open
                </button>
                {activeTab === 'archived' && (
                  <button
                    type="button"
                    disabled={busyId === p.id}
                    onClick={() => void runGovernanceAction(p, 'restore')}
                    className="min-h-11 inline-flex items-center gap-1 rounded-lg bg-[#16A34A] px-2.5 text-[11px] font-semibold text-white disabled:opacity-50"
                  >
                    <RotateCcw className="w-3 h-3" /> Restore
                  </button>
                )}
                {activeTab === 'pending' && (
                  <button
                    type="button"
                    disabled={busyId === p.id}
                    onClick={() => void runGovernanceAction(p, 'publish')}
                    className="min-h-11 inline-flex items-center gap-1 rounded-lg bg-[#E96932] px-2.5 text-[11px] font-semibold text-[#121619] disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-3 h-3" /> Verify &amp; Publish
                  </button>
                )}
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
                <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">{p.locality} · {p.developerName}</div>
              </button>
            ),
          },
          {
            key: 'source',
            header: 'Source',
            render: (p) => <span className="text-xs">{(p as any).source || 'Directory'}</span>,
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
            render: (p) => (
              <div className="inline-flex items-center gap-1.5">
                {activeTab === 'archived' && (
                  <button
                    type="button"
                    disabled={busyId === p.id}
                    onClick={() => void runGovernanceAction(p, 'restore')}
                    className="min-h-11 inline-flex items-center gap-1 rounded-lg bg-[#16A34A] px-2.5 text-[11px] font-semibold text-white disabled:opacity-50"
                  >
                    <RotateCcw className="w-3 h-3" /> Restore
                  </button>
                )}
                {activeTab === 'pending' && (
                  <button
                    type="button"
                    disabled={busyId === p.id}
                    onClick={() => void runGovernanceAction(p, 'publish')}
                    className="min-h-11 inline-flex items-center gap-1 rounded-lg bg-[#E96932] px-2.5 text-[11px] font-semibold text-[#121619] disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-3 h-3" /> Verify &amp; Publish
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onOpenProject(p)}
                  className="min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] px-2.5 text-[11px] font-medium"
                >
                  Open
                </button>
              </div>
            ),
          },
        ]}
      />
    </section>
  );
};
