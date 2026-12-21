import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  Building2,
  Eye,
  Flag,
  GitCompare,
  History,
  Image,
  Layers,
  MoreHorizontal,
  Pencil,
  Phone,
  Plus,
  RotateCcw,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { DirectoryProject, UserRole } from '../types/tlc';
import { useTlcStore } from '../store/useTlcStore';
import { tlcApi, getSessionGeneration } from '../lib/apiClient';
import { ResponsiveDataList } from './ResponsiveDataList';
import { ProjectFiveStepEditor } from './ProjectFiveStepEditor';
import {
  ProjectAuditHistoryModal,
  ProjectDataQualitySidePanel,
  ProjectDuplicateCompareModal,
  ProjectSafeDeleteDraftModal,
} from './ProjectGovernanceSidePanels';
import { SuperAdminProjectCleanup } from './SuperAdminProjectCleanup';
import { SuperAdminPocDirectory } from './SuperAdminPocDirectory';
import {
  AdminProjectFilters,
  buildEnrichedAdminProjectRows,
  computeProjectWorkspaceCounts,
  EnrichedAdminProjectRow,
  filterAdminProjectRows,
  getProjectWorkspaceCapabilities,
  PROJECT_ADMIN_QUEUES,
  ProjectAdminQueueId,
  ProjectCompletenessPreview,
} from '../utils/projectManagementWorkspace';
import {
  PROJECT_CLASSIFICATION_LABELS,
  type ProjectClassificationLabel,
} from '../utils/projectDirectoryClassifier';

interface AdminProjectManagementWorkspaceProps {
  onOpenPublicPreview: (project: DirectoryProject) => void;
  onSwitchToPublicView?: () => void;
  onOpenDevelopersTab?: () => void;
}

const DEFAULT_FILTERS: AdminProjectFilters = {
  queue: 'all',
  query: '',
  locality: '',
  zone: '',
  constructionStatus: '',
  completenessTier: '',
  sortBy: 'name',
};

export const AdminProjectManagementWorkspace: React.FC<
  AdminProjectManagementWorkspaceProps
> = ({ onOpenPublicPreview, onSwitchToPublicView, onOpenDevelopersTab }) => {
  const {
    projects,
    properties,
    centralMediaLibrary,
    developers,
    microMarkets,
    accounts,
    activeAccount,
    portalView,
    isAuthenticated,
    upsertProject,
    removeProject,
    upsertCentralMedia,
    approveOrRejectMedia,
    setProjectCoverMedia,
    openProjectPage,
    setFilter,
    setRoute,
  } = useTlcStore();

  const capabilities = useMemo(
    () => getProjectWorkspaceCapabilities(activeAccount.role, activeAccount.status, portalView),
    [activeAccount.role, activeAccount.status, portalView]
  );

  // Hydrate assigned projects for active Developers (includes assigned unpublished drafts)
  const [assignedProjects, setAssignedProjects] = useState<DirectoryProject[] | null>(null);
  useEffect(() => {
    if (!capabilities.isDeveloperMode || !isAuthenticated) {
      setAssignedProjects(null);
      return;
    }
    let cancelled = false;
    void tlcApi.getAssignedProjects().then((res) => {
      if (cancelled) return;
      if (res.ok && Array.isArray(res.data?.projects)) {
        setAssignedProjects(res.data.projects);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [capabilities.isDeveloperMode, isAuthenticated]);

  const workspaceProjects = useMemo(() => {
    if (!capabilities.isDeveloperMode) return projects;
    if (assignedProjects) return assignedProjects;
    return projects.filter((p) =>
      Array.isArray(p.authorizedAccountIds)
        ? p.authorizedAccountIds.includes(activeAccount.id)
        : p.developerName.toLowerCase().includes((activeAccount.company || '').toLowerCase())
    );
  }, [capabilities.isDeveloperMode, assignedProjects, projects, activeAccount.id, activeAccount.company]);

  const enrichedRows = useMemo(
    () => buildEnrichedAdminProjectRows(workspaceProjects, properties, centralMediaLibrary),
    [workspaceProjects, properties, centralMediaLibrary]
  );

  const counts = useMemo(
    () => computeProjectWorkspaceCounts(enrichedRows),
    [enrichedRows]
  );

  const classificationCounts = useMemo(() => {
    const map = new Map<ProjectClassificationLabel, number>();
    for (const meta of PROJECT_CLASSIFICATION_LABELS) map.set(meta.id, 0);
    for (const row of enrichedRows) {
      for (const lbl of row.classificationLabels ?? []) {
        map.set(lbl, (map.get(lbl) ?? 0) + 1);
      }
    }
    return map;
  }, [enrichedRows]);

  const [filters, setFilters] = useState<AdminProjectFilters>(DEFAULT_FILTERS);
  const [visibleCount, setVisibleCount] = useState(50);

  const localityOptions = useMemo(() => {
    const set = new Set<string>();
    for (const r of enrichedRows) {
      if (r.project.locality?.trim()) set.add(r.project.locality.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [enrichedRows]);

  const zoneOptions = useMemo(() => {
    const set = new Set<string>();
    for (const r of enrichedRows) {
      if (r.project.zone?.trim()) set.add(r.project.zone.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [enrichedRows]);

  const constructionOptions = useMemo(() => {
    const set = new Set<string>();
    for (const r of enrichedRows) {
      if (r.project.constructionStatus?.trim()) set.add(r.project.constructionStatus.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [enrichedRows]);

  const filteredRows = useMemo(
    () => filterAdminProjectRows(enrichedRows, filters),
    [enrichedRows, filters]
  );

  const visibleRows = useMemo(
    () => filteredRows.slice(0, visibleCount),
    [filteredRows, visibleCount]
  );

  // Active modals & side drawers
  const [editorState, setEditorState] = useState<{
    mode: 'create' | 'edit' | 'quick-edit';
    project: DirectoryProject | null;
    initialStep: number;
  } | null>(null);
  const [reviewRowId, setReviewRowId] = useState<string | null>(null);
  const [compareState, setCompareState] = useState<{
    primaryId: string;
    candidateId?: string;
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DirectoryProject | null>(null);
  const [auditTarget, setAuditTarget] = useState<DirectoryProject | null>(null);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  // Governance prompt modal (Unpublish / Archive / Restore without window.prompt)
  const [governancePrompt, setGovernancePrompt] = useState<{
    action: 'unpublish' | 'archive' | 'restore';
    project: DirectoryProject;
  } | null>(null);
  const [governanceReason, setGovernanceReason] = useState('');
  const [governanceBusy, setGovernanceBusy] = useState(false);
  const [workspaceNotice, setWorkspaceNotice] = useState('');

  const reviewRow = useMemo(
    () => enrichedRows.find((r) => r.project.id === reviewRowId) ?? null,
    [enrichedRows, reviewRowId]
  );

  const setQueue = (queue: ProjectAdminQueueId) => {
    setFilters((f) => ({ ...f, queue }));
    setVisibleCount(50);
  };

  const handleOpenLinkedProperties = (project: DirectoryProject) => {
    setFilter((f) => ({ ...f, query: project.officialName }));
    setRoute('explore');
  };

  const handleProjectSaved = (updated: DirectoryProject) => {
    upsertProject(updated);
    if (assignedProjects) {
      setAssignedProjects((prev) =>
        prev
          ? prev.some((p) => p.id === updated.id)
            ? prev.map((p) => (p.id === updated.id ? updated : p))
            : [updated, ...prev]
          : prev
      );
    }
    setWorkspaceNotice(`Saved changes for ${updated.officialName}.`);
  };

  const handleProjectDeleted = (projectId: string) => {
    removeProject(projectId);
    if (assignedProjects) {
      setAssignedProjects((prev) => (prev ? prev.filter((p) => p.id !== projectId) : prev));
    }
    if (reviewRowId === projectId) setReviewRowId(null);
    setWorkspaceNotice(`Removed empty draft ${projectId}.`);
  };

  const submitGovernancePrompt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!governancePrompt || governanceBusy) return;
    const reason = governanceReason.trim();
    if (governancePrompt.action === 'unpublish' && reason.length < 3) {
      setWorkspaceNotice('Enter a brief reason before unpublishing.');
      return;
    }
    setGovernanceBusy(true);
    try {
      const { action, project } = governancePrompt;
      if (action === 'unpublish') {
        const res = await tlcApi.transitionProjectPublication(project.id, 'unpublish', reason);
        if (!res.ok || !res.data?.state) {
          setWorkspaceNotice(res.message || 'Unpublish was not confirmed.');
          return;
        }
        handleProjectSaved({ ...project, publicationState: res.data.state } as DirectoryProject);
      } else if (action === 'archive') {
        const res = await tlcApi.archiveAdminProject(
          project.id,
          reason || 'Archived via Admin Project Management'
        );
        if (!res.ok || !res.data?.project) {
          setWorkspaceNotice(res.message || 'Archive request failed.');
          return;
        }
        handleProjectSaved(res.data.project);
      } else if (action === 'restore') {
        const res = await tlcApi.restoreAdminProject(
          project.id,
          reason || 'Restored via Admin Project Management'
        );
        if (!res.ok || !res.data?.project) {
          setWorkspaceNotice(res.message || 'Restore request failed.');
          return;
        }
        handleProjectSaved(res.data.project);
      }
      setGovernancePrompt(null);
      setGovernanceReason('');
    } finally {
      setGovernanceBusy(false);
    }
  };

  const summaryCards: Array<{
    id: ProjectAdminQueueId;
    label: string;
    count: number;
    hint: string;
  }> = [
    { id: 'all', label: 'All', count: counts.all, hint: 'Active commercial projects' },
    { id: 'published', label: 'Published', count: counts.published, hint: 'Live in directory' },
    { id: 'needs-review', label: 'Needs Review', count: counts.needsReview, hint: 'Pending review or proposals' },
    { id: 'missing-media', label: 'Missing Media', count: counts.missingMedia, hint: '0 approved photos' },
    { id: 'duplicates', label: 'Duplicates', count: counts.duplicates, hint: 'Name or RERA overlaps' },
    { id: 'archived', label: 'Archived', count: counts.archived, hint: 'Hidden from directory' },
  ];

  const queueCounts: Record<ProjectAdminQueueId, number> = {
    all: counts.all,
    'needs-review': counts.needsReview,
    published: counts.published,
    drafts: counts.drafts,
    'no-inventory': counts.noInventory,
    'missing-media': counts.missingMedia,
    duplicates: counts.duplicates,
    'incorrect-data': counts.incorrectData,
    archived: counts.archived,
  };

  const hasActiveFilters = Boolean(
    filters.queue !== 'all' ||
      filters.query.trim() ||
      filters.locality ||
      filters.zone ||
      filters.constructionStatus ||
      filters.completenessTier ||
      filters.classificationLabel
  );

  const renderRowActions = (row: EnrichedAdminProjectRow) => {
    const prj = row.project;
    const isMenuOpen = openMenuId === prj.id;
    const isEmptyDraftEligibleHint =
      capabilities.canDeleteEmptyDraft &&
      prj.id.startsWith('TLC-PRJ-DRAFT-') &&
      row.linkedPropertyCount === 0 &&
      row.totalMediaCount === 0 &&
      !row.isPublished;

    return (
      <div className="relative flex flex-wrap items-center gap-1.5">
        {capabilities.canEditProject && (
          <button
            type="button"
            onClick={() => {
              setOpenMenuId(null);
              setEditorState({ mode: 'quick-edit', project: prj, initialStep: 1 });
            }}
            className="min-h-10 px-2.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-semibold hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] whitespace-nowrap shrink-0"
          >
            Quick Edit
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            setOpenMenuId(null);
            setReviewRowId(prj.id);
          }}
          className="min-h-10 px-2.5 rounded-lg bg-[#E96932]/15 text-[#B84514] dark:text-[#F48A5D] text-xs font-semibold hover:bg-[#E96932]/25 whitespace-nowrap shrink-0"
        >
          Review
        </button>
        <button
          type="button"
          aria-expanded={isMenuOpen}
          aria-label={`More actions for ${prj.officialName}`}
          onClick={() => setOpenMenuId((cur) => (cur === prj.id ? null : prj.id))}
          className="min-h-10 min-w-10 px-2 inline-flex items-center justify-center rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
        >
          <MoreHorizontal className="w-4 h-4" />
        </button>

        {isMenuOpen && (
          <>
            <div
              className="fixed inset-0 z-20"
              aria-hidden="true"
              onClick={() => setOpenMenuId(null)}
            />
            <div
              role="menu"
              aria-label={`Row actions for ${prj.officialName}`}
              className="absolute right-0 top-11 z-30 w-56 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] shadow-xl p-1.5 space-y-0.5 text-xs"
            >
            {capabilities.canEditProject && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpenMenuId(null);
                  setEditorState({ mode: 'edit', project: prj, initialStep: 1 });
                }}
                className="w-full min-h-9 px-2.5 rounded-lg text-left flex items-center gap-2 hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
              >
                <Pencil className="w-3.5 h-3.5" /> Full 5-Step Editor
              </button>
            )}
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpenMenuId(null);
                onOpenPublicPreview(prj);
              }}
              className="w-full min-h-9 px-2.5 rounded-lg text-left flex items-center gap-2 hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
            >
              <Eye className="w-3.5 h-3.5" /> Public Preview
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpenMenuId(null);
                setEditorState({ mode: 'edit', project: prj, initialStep: 3 });
              }}
              className="w-full min-h-9 px-2.5 rounded-lg text-left flex items-center gap-2 hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
            >
              <Image className="w-3.5 h-3.5" /> Manage Media ({row.totalMediaCount})
            </button>
            {capabilities.canManageContacts && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpenMenuId(null);
                  setEditorState({ mode: 'edit', project: prj, initialStep: 4 });
                }}
                className="w-full min-h-9 px-2.5 rounded-lg text-left flex items-center gap-2 hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
              >
                <Phone className="w-3.5 h-3.5" /> Manage Contacts
              </button>
            )}
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpenMenuId(null);
                handleOpenLinkedProperties(prj);
              }}
              className="w-full min-h-9 px-2.5 rounded-lg text-left flex items-center gap-2 hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
            >
              <Layers className="w-3.5 h-3.5" /> Linked Properties ({row.linkedPropertyCount})
            </button>
            {capabilities.canViewAudit && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpenMenuId(null);
                  setAuditTarget(prj);
                }}
                className="w-full min-h-9 px-2.5 rounded-lg text-left flex items-center gap-2 hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
              >
                <History className="w-3.5 h-3.5" /> Audit History
              </button>
            )}
            {capabilities.canMarkIncorrect && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpenMenuId(null);
                  setReviewRowId(prj.id);
                }}
                className="w-full min-h-9 px-2.5 rounded-lg text-left flex items-center gap-2 hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
              >
                <Flag className="w-3.5 h-3.5" />{' '}
                {prj.dataQualityFlagged ? 'Review / Clear Flag' : 'Mark Incorrect'}
              </button>
            )}
            {capabilities.canCompareDuplicates && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpenMenuId(null);
                  setCompareState({
                    primaryId: prj.id,
                    candidateId: row.duplicateWarnings[0]?.projectId,
                  });
                }}
                className="w-full min-h-9 px-2.5 rounded-lg text-left flex items-center gap-2 hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
              >
                <GitCompare className="w-3.5 h-3.5" /> Compare / Merge Duplicate
              </button>
            )}
            {capabilities.canApproveOrPublish && row.isPublished && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpenMenuId(null);
                  setGovernanceReason('');
                  setGovernancePrompt({ action: 'unpublish', project: prj });
                }}
                className="w-full min-h-9 px-2.5 rounded-lg text-left flex items-center gap-2 text-[#92400E] dark:text-[#FBBF24] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
              >
                <ShieldAlert className="w-3.5 h-3.5" /> Unpublish
              </button>
            )}
            {capabilities.canArchiveOrRestore && !row.isArchived && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpenMenuId(null);
                  setGovernanceReason('');
                  setGovernancePrompt({ action: 'archive', project: prj });
                }}
                className="w-full min-h-9 px-2.5 rounded-lg text-left flex items-center gap-2 hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
              >
                <Archive className="w-3.5 h-3.5" /> Archive Project
              </button>
            )}
            {capabilities.canArchiveOrRestore && row.isArchived && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpenMenuId(null);
                  setGovernanceReason('');
                  setGovernancePrompt({ action: 'restore', project: prj });
                }}
                className="w-full min-h-9 px-2.5 rounded-lg text-left flex items-center gap-2 text-[#166534] dark:text-[#4ADE80] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Restore Project
              </button>
            )}
            {isEmptyDraftEligibleHint && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpenMenuId(null);
                  setDeleteTarget(prj);
                }}
                className="w-full min-h-9 px-2.5 rounded-lg text-left flex items-center gap-2 text-[#DC2626] hover:bg-[#FEF2F2] dark:hover:bg-[#2B1414]"
              >
                <Trash2 className="w-3.5 h-3.5" /> Delete Empty Draft
              </button>
            )}
            </div>
          </>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Workspace Header */}
      <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
              {capabilities.isDeveloperMode
                ? 'Assigned Commercial Projects'
                : 'Commercial Project Governance & Directory'}
            </h1>
            <span className="text-xs font-mono-num text-[#646D72] dark:text-[#9AA3A8]">
              {activeAccount.role}
            </span>
          </div>
          <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
            {capabilities.isDeveloperMode
              ? 'Review assigned projects and submit specification or stock proposals for TLC approval.'
              : 'Authoritative commercial buildings registry · zero-inventory publication supported · non-destructive merge & audit.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onSwitchToPublicView && (
            <button
              type="button"
              onClick={onSwitchToPublicView}
              className="min-h-11 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-semibold whitespace-nowrap shrink-0"
            >
              Public Directory Preview
            </button>
          )}
          {onOpenDevelopersTab && (
            <button
              type="button"
              onClick={onOpenDevelopersTab}
              className="min-h-11 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-semibold whitespace-nowrap shrink-0"
            >
              Developers ({developers.length})
            </button>
          )}
          {capabilities.canCreateDraft && (
            <button
              type="button"
              onClick={() =>
                setEditorState({ mode: 'create', project: null, initialStep: 1 })
              }
              className="min-h-11 px-4 rounded-lg bg-[#E96932] text-[#121619] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Add Commercial Project</span>
            </button>
          )}
        </div>
      </section>

      {workspaceNotice && (
        <div
          role="status"
          className="rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3.5 py-2.5 text-xs flex items-center justify-between gap-2"
        >
          <span>{workspaceNotice}</span>
          <button
            type="button"
            aria-label="Dismiss notice"
            onClick={() => setWorkspaceNotice('')}
            className="min-h-8 min-w-8 inline-flex items-center justify-center rounded border border-[#DCD8D0] dark:border-[#2F373D]"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 6 Summary Cards */}
      <section
        aria-label="Project governance summary counts"
        className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5"
      >
        {summaryCards.map((card) => {
          const active = filters.queue === card.id;
          return (
            <button
              key={card.id}
              type="button"
              aria-pressed={active}
              onClick={() => setQueue(card.id)}
              className={`rounded-xl border p-3 text-left transition-colors ${
                active
                  ? 'border-[#E96932] bg-[#FFF5EF] dark:bg-[#2A1D16]'
                  : 'border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] hover:bg-[#F8F7F4] dark:hover:bg-[#1D2429]'
              }`}
            >
              <div className="text-xs text-[#646D72] dark:text-[#9AA3A8] font-medium">
                {card.label}
              </div>
              <div className="mt-1 text-2xl font-bold font-mono-num text-[#121619] dark:text-[#F4F2EE]">
                {card.count}
              </div>
              <div className="mt-0.5 text-[11px] text-[#646D72] dark:text-[#9AA3A8] truncate">
                {card.hint}
              </div>
            </button>
          );
        })}
      </section>

      {/* 9 Queue Tabs & Search/Filter Toolbar */}
      <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3 sm:p-4 space-y-3">
        <div
          role="tablist"
          aria-label="Project management queues"
          className="flex overflow-x-auto gap-1.5 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {PROJECT_ADMIN_QUEUES.map((q) => {
            const active = filters.queue === q.id;
            return (
              <button
                key={q.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setQueue(q.id)}
                className={`min-h-11 px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 border transition-colors ${
                  active
                    ? 'border-[#E96932] bg-[#E96932] text-[#121619]'
                    : 'border-[#DCD8D0] dark:border-[#2F373D] text-[#525A5F] dark:text-[#A5AEB4] hover:text-[#121619] dark:hover:text-[#F4F2EE]'
                }`}
              >
                <span>{q.label}</span>
                <span className="ml-1.5 font-mono-num opacity-80">({queueCounts[q.id]})</span>
              </button>
            );
          })}
        </div>

        {/* Search & Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2 items-center">
          <div className="relative lg:col-span-2">
            <Search className="w-3.5 h-3.5 text-[#737C82] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              aria-label="Search projects in workspace"
              placeholder="Search name, ID, slug, RERA, developer…"
              value={filters.query}
              onChange={(e) => {
                setFilters((f) => ({ ...f, query: e.target.value }));
                setVisibleCount(50);
              }}
              className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] pl-8 pr-3 text-xs focus-visible:outline-2 focus-visible:outline-[#E96932]"
            />
          </div>

          <select
            aria-label="Filter by locality"
            value={filters.locality}
            onChange={(e) => {
              setFilters((f) => ({ ...f, locality: e.target.value }));
              setVisibleCount(50);
            }}
            className="min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 text-xs"
          >
            <option value="">All Localities</option>
            {localityOptions.map((loc) => (
              <option key={loc} value={loc}>
                {loc}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by construction status"
            value={filters.constructionStatus}
            onChange={(e) => {
              setFilters((f) => ({ ...f, constructionStatus: e.target.value }));
              setVisibleCount(50);
            }}
            className="min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 text-xs"
          >
            <option value="">All Statuses</option>
            {constructionOptions.map((cs) => (
              <option key={cs} value={cs}>
                {cs}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by completeness tier"
            value={filters.completenessTier}
            onChange={(e) => {
              setFilters((f) => ({
                ...f,
                completenessTier: e.target.value as '' | ProjectCompletenessPreview['tier'],
              }));
              setVisibleCount(50);
            }}
            className="min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 text-xs"
          >
            <option value="">All Completeness</option>
            {(['Incomplete', 'Basic', 'Complete', 'Rich'] as const).map((tier) => (
              <option key={tier} value={tier}>
                {tier}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-2">
            <select
              aria-label="Sort projects"
              value={filters.sortBy}
              onChange={(e) =>
                setFilters((f) => ({
                  ...f,
                  sortBy: e.target.value as AdminProjectFilters['sortBy'],
                }))
              }
              className="flex-1 min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 text-xs"
            >
              <option value="name">Sort: Name</option>
              <option value="completeness">Sort: Completeness</option>
              <option value="inventory">Sort: Inventory</option>
              <option value="updated">Sort: Updated</option>
            </select>
            {zoneOptions.length > 0 && (
              <select
                aria-label="Filter by zone"
                value={filters.zone}
                onChange={(e) => {
                  setFilters((f) => ({ ...f, zone: e.target.value }));
                  setVisibleCount(50);
                }}
                className="min-h-11 max-w-[110px] rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2 text-xs"
              >
                <option value="">All Zones</option>
                {zoneOptions.map((z) => (
                  <option key={z} value={z}>
                    {z}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        {/* Non-Destructive Classification Filter */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#ECE9E3] dark:border-[#252C32] text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#646D72] dark:text-[#9AA3A8]">
              Classification:
            </span>
            <select
              aria-label="Filter by directory classification"
              value={filters.classificationLabel || ''}
              onChange={(e) => {
                setFilters((f) => ({
                  ...f,
                  classificationLabel: e.target.value as '' | ProjectClassificationLabel,
                }));
                setVisibleCount(50);
              }}
              className="min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 text-xs"
            >
              <option value="">All Classifications ({enrichedRows.length})</option>
              {PROJECT_CLASSIFICATION_LABELS.map((meta) => (
                <option key={meta.id} value={meta.id}>
                  {meta.label} ({classificationCounts.get(meta.id) ?? 0})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#646D72] dark:text-[#9AA3A8]">
          <span role="status" className="font-mono-num">
            {filteredRows.length} matching commercial project{filteredRows.length === 1 ? '' : 's'}
          </span>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setFilters(DEFAULT_FILTERS);
                setVisibleCount(50);
              }}
              className="min-h-9 px-2.5 rounded border border-[#DCD8D0] dark:border-[#2F373D] font-semibold text-[#B84514] dark:text-[#F48A5D] inline-flex items-center gap-1"
            >
              <SlidersHorizontal className="w-3 h-3" /> Reset Filters
            </button>
          )}
        </div>
      </section>

      {/* Responsive Desktop Table & Mobile Cards */}
      <ResponsiveDataList
        items={visibleRows}
        keyExtractor={(row) => row.project.id}
        emptyState={
          <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-8 text-center space-y-2">
            <Building2 className="w-6 h-6 mx-auto text-[#646D72]" />
            <h2 className="text-base font-bold">No matching projects in this queue</h2>
            <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
              Adjust queue tabs or search filters, or create a new commercial project draft.
            </p>
            <div className="flex justify-center gap-2 pt-2">
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={() => setFilters(DEFAULT_FILTERS)}
                  className="min-h-11 px-4 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-semibold"
                >
                  Show All Projects
                </button>
              )}
              {capabilities.canCreateDraft && (
                <button
                  type="button"
                  onClick={() =>
                    setEditorState({ mode: 'create', project: null, initialStep: 1 })
                  }
                  className="min-h-11 px-4 rounded-lg bg-[#E96932] text-[#121619] text-xs font-semibold"
                >
                  Add Commercial Project
                </button>
              )}
            </div>
          </div>
        }
        columns={[
          {
            key: 'project',
            header: 'Project & Developer',
            render: (row) => (
              <div className="min-w-[200px] space-y-0.5">
                <button
                  type="button"
                  onClick={() => setReviewRowId(row.project.id)}
                  className="font-semibold text-left hover:text-[#B84514] dark:hover:text-[#F48A5D] break-words"
                >
                  {row.project.officialName}
                </button>
                <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                  {row.project.developerName || 'Unattributed Developer'} · /projects/{row.canonicalSlug}
                </div>
                {row.project.dataQualityFlagged && (
                  <div className="text-[11px] font-medium text-[#B91C1C] dark:text-[#FCA5A5]">
                    Flagged: {row.project.dataQualityIssueType || 'Data issue'}
                  </div>
                )}
                {row.project.pendingDeveloperProposal && (
                  <div className="text-[11px] font-medium text-[#92400E] dark:text-[#FBBF24]">
                    Pending developer update proposal
                  </div>
                )}
              </div>
            ),
          },
          {
            key: 'locality',
            header: 'Locality & RERA',
            render: (row) => (
              <div className="text-xs space-y-0.5">
                <div className="font-medium">{row.project.locality}</div>
                <div className="text-[#646D72] dark:text-[#9AA3A8] font-mono-num">
                  {row.project.zone || 'Pune'}
                  {row.project.reraNumber ? ` · ${row.project.reraNumber}` : ''}
                </div>
              </div>
            ),
          },
          {
            key: 'status',
            header: 'Status',
            render: (row) => (
              <div className="text-xs space-y-0.5">
                <div className="font-semibold">{row.publicationState}</div>
                <div className="text-[#646D72] dark:text-[#9AA3A8]">
                  {row.project.constructionStatus || 'Unspecified'}
                  {row.project.developerStockStatus ? ` · ${row.project.developerStockStatus}` : ''}
                </div>
              </div>
            ),
          },
          {
            key: 'completeness',
            header: 'Completeness',
            render: (row) => (
              <div className="min-w-[110px] space-y-1 text-xs font-mono-num">
                <div>
                  {row.completeness.score}/100 · {row.completeness.tier}
                </div>
                <div className="h-1.5 rounded-full bg-[#ECE9E3] dark:bg-[#272E34] overflow-hidden">
                  <div
                    className="h-full bg-[#E96932]"
                    style={{ width: `${row.completeness.score}%` }}
                  />
                </div>
              </div>
            ),
          },
          {
            key: 'inventory',
            header: 'Inventory & Media',
            render: (row) => (
              <div className="text-xs font-mono-num space-y-0.5">
                <div>{row.linkedPropertyCount} units</div>
                <div className="text-[#646D72] dark:text-[#9AA3A8]">
                  {row.approvedMediaCount} approved · {row.totalMediaCount} total
                </div>
              </div>
            ),
          },
          {
            key: 'poc',
            header: 'POC / Access',
            render: (row) => (
              <div className="text-xs text-[#646D72] dark:text-[#9AA3A8] font-mono-num">
                {capabilities.canManageContacts
                  ? 'Super Admin POC'
                  : 'Restricted'}
                {Array.isArray(row.project.authorizedAccountIds) &&
                  row.project.authorizedAccountIds.length > 0 && (
                    <div>{row.project.authorizedAccountIds.length} assigned</div>
                  )}
              </div>
            ),
          },
          {
            key: 'updated',
            header: 'Updated',
            render: (row) => (
              <span className="text-xs font-mono-num text-[#646D72] dark:text-[#9AA3A8] whitespace-nowrap">
                {row.updatedLabel}
              </span>
            ),
          },
          {
            key: 'actions',
            header: 'Actions',
            render: (row) => renderRowActions(row),
          },
        ]}
        renderMobileCard={(row) => (
          <article className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3.5 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <button
                  type="button"
                  onClick={() => setReviewRowId(row.project.id)}
                  className="text-sm font-bold text-left hover:text-[#B84514] break-words"
                >
                  {row.project.officialName}
                </button>
                <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                  {row.project.developerName || 'Unattributed'} · {row.project.locality}
                </div>
              </div>
              <span className="text-xs font-mono-num font-semibold shrink-0">
                {row.publicationState}
              </span>
            </div>

            <div className="text-xs font-mono-num text-[#525A5F] dark:text-[#A5AEB4]">
              {row.completeness.score}/100 ({row.completeness.tier}) · {row.linkedPropertyCount} units · {row.approvedMediaCount} photos · Updated {row.updatedLabel}
            </div>

            {row.project.dataQualityFlagged && (
              <div className="text-xs text-[#B91C1C] dark:text-[#FCA5A5] font-medium">
                Flagged: {row.project.dataQualityIssueType || 'Needs verification'}
              </div>
            )}

            <div className="pt-1 border-t border-[#ECE9E3] dark:border-[#252C32]">
              {renderRowActions(row)}
            </div>
          </article>
        )}
      />

      {filteredRows.length > visibleRows.length && (
        <div className="flex items-center justify-between text-xs text-[#646D72] dark:text-[#9AA3A8]">
          <span className="font-mono-num">
            Showing {visibleRows.length} of {filteredRows.length} projects
          </span>
          <button
            type="button"
            onClick={() => setVisibleCount((c) => c + 50)}
            className="min-h-11 px-4 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] font-semibold"
          >
            Load 50 More
          </button>
        </div>
      )}

      {/* Existing Super Admin Cleanup & Private POC Directory (Zero duplication) */}
      {activeAccount.role === UserRole.SUPER_ADMIN && activeAccount.status === 'Active' && (
        <div className="space-y-4 pt-2">
          <SuperAdminProjectCleanup
            key={JSON.stringify(['cleanup', activeAccount.id, getSessionGeneration()])}
            enabled
            projects={projects}
            properties={properties}
            onOpenProject={(prj) => openProjectPage(prj)}
            onUpdateProjectState={(prj, nextState, reason) => {
              const updated: Record<string, unknown> = {
                ...prj,
                publicationState: nextState,
              };
              if (reason) updated.archiveReason = reason;
              else delete updated.archiveReason;
              upsertProject(updated as unknown as DirectoryProject);
            }}
          />

          <SuperAdminPocDirectory
            key={JSON.stringify(['poc', activeAccount.id, getSessionGeneration()])}
            enabled
            accountKey={`${activeAccount.id}:${activeAccount.role}`}
            onOpenProjectById={(projectId) => {
              const found = projects.find((p) => p.id === projectId);
              if (found) openProjectPage(found);
            }}
          />
        </div>
      )}

      {/* Data Quality Review Side Panel */}
      {reviewRow && (
        <ProjectDataQualitySidePanel
          row={reviewRow}
          capabilities={capabilities}
          onClose={() => setReviewRowId(null)}
          onOpenEditor={(prj, initialStep = 1) =>
            setEditorState({ mode: 'edit', project: prj, initialStep })
          }
          onOpenCompare={(primaryId, candidateId) =>
            setCompareState({ primaryId, candidateId })
          }
          onOpenLinkedProperties={handleOpenLinkedProperties}
          onOpenAudit={(prj) => setAuditTarget(prj)}
          onProjectUpdated={handleProjectSaved}
        />
      )}

      {/* 5-Step Project Editor / Quick Edit / Developer Proposal Modal */}
      {editorState && (
        <ProjectFiveStepEditor
          mode={editorState.mode}
          initialStep={editorState.initialStep}
          project={editorState.project}
          allProjects={workspaceProjects}
          properties={properties}
          centralMediaLibrary={centralMediaLibrary}
          developers={developers}
          microMarkets={microMarkets}
          accounts={accounts}
          activeAccount={activeAccount}
          capabilities={capabilities}
          onClose={() => setEditorState(null)}
          onSaved={handleProjectSaved}
          onOpenCompare={(primaryId, candidateId) =>
            setCompareState({ primaryId, candidateId })
          }
          onUpsertCentralMedia={upsertCentralMedia}
          onApproveOrRejectMedia={approveOrRejectMedia}
          onSetProjectCoverMedia={setProjectCoverMedia}
        />
      )}

      {/* Duplicate Compare & Non-Destructive Merge Prep */}
      {compareState && (
        <ProjectDuplicateCompareModal
          primaryId={compareState.primaryId}
          initialCandidateId={compareState.candidateId}
          allProjects={projects}
          canPrepareMerge={capabilities.canPrepareMerge}
          onClose={() => setCompareState(null)}
        />
      )}

      {/* Safe Empty-Draft Deletion Modal */}
      {deleteTarget && (
        <ProjectSafeDeleteDraftModal
          project={deleteTarget}
          onClose={() => setDeleteTarget(null)}
          onDeleted={handleProjectDeleted}
        />
      )}

      {/* Field & Governance Audit History Modal */}
      {auditTarget && (
        <ProjectAuditHistoryModal
          project={auditTarget}
          onClose={() => setAuditTarget(null)}
        />
      )}

      {/* Unpublish / Archive / Restore Reason Modal (replaces browser prompt) */}
      {governancePrompt && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print"
          role="dialog"
          aria-modal="true"
          aria-label={`${governancePrompt.action} project`}
        >
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => {
              if (!governanceBusy) setGovernancePrompt(null);
            }}
          />
          <form
            onSubmit={submitGovernancePrompt}
            className="relative z-10 w-full max-w-md rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 sm:p-5 space-y-3 text-xs"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold capitalize">
                {governancePrompt.action} · {governancePrompt.project.officialName}
              </h3>
              <button
                type="button"
                aria-label="Close confirmation dialog"
                onClick={() => {
                  if (!governanceBusy) setGovernancePrompt(null);
                }}
                className="min-h-9 min-w-9 inline-flex items-center justify-center rounded border"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <label className="block space-y-1">
              <span className="font-semibold">
                {governancePrompt.action === 'unpublish'
                  ? 'Reason for unpublishing (required)'
                  : 'Governance reason (optional)'}
              </span>
              <textarea
                rows={3}
                required={governancePrompt.action === 'unpublish'}
                value={governanceReason}
                onChange={(e) => setGovernanceReason(e.target.value)}
                placeholder="Document audit reason…"
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent p-2.5 text-xs"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={governanceBusy}
                onClick={() => setGovernancePrompt(null)}
                className="min-h-10 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={governanceBusy}
                className="min-h-10 px-4 rounded-lg bg-[#E96932] text-[#121619] font-semibold capitalize"
              >
                {governanceBusy ? 'Submitting…' : `Confirm ${governancePrompt.action}`}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
