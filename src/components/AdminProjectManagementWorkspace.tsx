import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  ArrowUpDown,
  Building2,
  ChevronLeft,
  ChevronRight,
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
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { DirectoryProject, UserRole } from '../types/tlc';
import { useTlcStore } from '../store/useTlcStore';
import { tlcApi, getSessionGeneration, type DeveloperProjectClaimRecord } from '../lib/apiClient';
import { ResponsiveDataList } from './ResponsiveDataList';
import { ProjectFiveStepEditor } from './ProjectFiveStepEditor';
import { AdminDeveloperDirectoryPanel } from './AdminDeveloperDirectoryPanel';
import { AdminProjectClaimRequestsPanel } from './AdminProjectClaimRequestsPanel';
import { DeveloperPartnerPortalPanel } from './DeveloperPartnerPortalPanel';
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
  developerFilter: '',
  categoryFilter: '',
  verificationFilter: '',
  publicationFilter: '',
  inventoryFilter: '',
  constructionStatus: '',
  completenessTier: '',
  sortBy: 'name',
  sortDir: 'asc',
};

type BulkLifecycleAction =
  | 'submit'
  | 'withdraw'
  | 'approve'
  | 'publish'
  | 'unpublish'
  | 'archive'
  | 'restore';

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

  // Hydrate assigned projects & project requests for active Developers (includes assigned unpublished drafts)
  const [assignedProjects, setAssignedProjects] = useState<DirectoryProject[] | null>(null);
  const [devRefreshTick, setDevRefreshTick] = useState(0);
  const [devClaims, setDevClaims] = useState<DeveloperProjectClaimRecord[]>([]);
  const [devClaimsLoading, setDevClaimsLoading] = useState(false);
  const [devClaimsFilter, setDevClaimsFilter] = useState<'all' | 'submitted' | 'pending' | 'approved' | 'rejected'>('all');

  // Claim Project modal state
  const [claimModalOpen, setClaimModalOpen] = useState(false);
  const [claimQuery, setClaimQuery] = useState('');
  const [claimProjectId, setClaimProjectId] = useState('');
  const [claimType, setClaimType] = useState<'Claim' | 'Correction'>('Claim');
  const [claimNote, setClaimNote] = useState('');
  const [claimDocLabel, setClaimDocLabel] = useState('');
  const [claimDocUrl, setClaimDocUrl] = useState('');
  const [claimBusy, setClaimBusy] = useState(false);
  const [claimError, setClaimError] = useState<string | null>(null);

  // Add Project modal state
  const [addProjectModalOpen, setAddProjectModalOpen] = useState(false);
  const [newProjName, setNewProjName] = useState('');
  const [newProjLocality, setNewProjLocality] = useState('');
  const [newProjZone, setNewProjZone] = useState('Pune');
  const [newProjDeveloper, setNewProjDeveloper] = useState('');
  const [newProjStatus, setNewProjStatus] = useState('Ready to Move');
  const [newProjCategory, setNewProjCategory] = useState('Commercial');
  const [newProjRera, setNewProjRera] = useState('');
  const [newProjArea, setNewProjArea] = useState('');
  const [newProjPrice, setNewProjPrice] = useState('');
  const [newProjNote, setNewProjNote] = useState('');
  const [newProjDocUrl, setNewProjDocUrl] = useState('');
  const [addProjBusy, setAddProjBusy] = useState(false);
  const [addProjError, setAddProjError] = useState<string | null>(null);

  useEffect(() => {
    if (!capabilities.isDeveloperMode || !isAuthenticated) {
      setAssignedProjects(null);
      setDevClaims([]);
      return;
    }
    let cancelled = false;
    const gen = getSessionGeneration();
    setDevClaimsLoading(true);
    void Promise.all([
      tlcApi.getAssignedProjects().catch(() => null),
      tlcApi.listDeveloperClaims().catch(() => null),
    ]).then(([projRes, claimsRes]) => {
      if (cancelled || gen !== getSessionGeneration()) return;
      if (projRes?.ok && Array.isArray(projRes.data?.projects)) {
        setAssignedProjects(projRes.data.projects);
      }
      if (claimsRes?.ok && Array.isArray(claimsRes.data?.claims)) {
        setDevClaims(claimsRes.data.claims);
      }
      setDevClaimsLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [capabilities.isDeveloperMode, isAuthenticated, activeAccount.id, devRefreshTick]);

  const workspaceProjects = useMemo(() => {
    if (!capabilities.isDeveloperMode) return projects;
    const byId = new Map<string, DirectoryProject>();
    for (const p of assignedProjects ?? []) {
      byId.set(p.id, p);
    }
    for (const p of projects) {
      const candidate = p as DirectoryProject & { submittedById?: string; developerId?: string };
      if (
        (Array.isArray(candidate.authorizedAccountIds) &&
          candidate.authorizedAccountIds.includes(activeAccount.id)) ||
        candidate.submittedById === activeAccount.id ||
        candidate.developerId === activeAccount.id
      ) {
        if (!byId.has(p.id)) byId.set(p.id, p);
      }
    }
    return Array.from(byId.values());
  }, [capabilities.isDeveloperMode, assignedProjects, projects, activeAccount.id]);

  const claimableProjects = useMemo(() => {
    const q = claimQuery.trim().toLowerCase();
    return [...projects]
      .filter((p) => (!p.division || p.division === 'Commercial') && p.publicationState !== 'Archived')
      .filter((p) => !q || `${p.officialName} ${p.locality} ${p.developerName ?? ''}`.toLowerCase().includes(q))
      .sort((a, b) => a.officialName.localeCompare(b.officialName));
  }, [projects, claimQuery]);

  const devClaimCounts = useMemo(() => {
    let submitted = 0;
    let pending = 0;
    let approved = 0;
    let rejected = 0;
    for (const c of devClaims) {
      if (c.status === 'Submitted') submitted += 1;
      else if (c.status === 'Under Review' || c.status === 'Documents Requested' || c.status === 'Needs Correction') pending += 1;
      else if (c.status === 'Approved') approved += 1;
      else if (c.status === 'Rejected') rejected += 1;
    }
    return { all: devClaims.length, submitted, pending, approved, rejected };
  }, [devClaims]);

  const filteredDevClaims = useMemo(() => {
    return devClaims.filter((c) => {
      if (devClaimsFilter === 'submitted') return c.status === 'Submitted';
      if (devClaimsFilter === 'pending') {
        return c.status === 'Under Review' || c.status === 'Documents Requested' || c.status === 'Needs Correction';
      }
      if (devClaimsFilter === 'approved') return c.status === 'Approved';
      if (devClaimsFilter === 'rejected') return c.status === 'Rejected';
      return true;
    });
  }, [devClaims, devClaimsFilter]);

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

  const isSuperAdminWorkspace =
    activeAccount.role === UserRole.SUPER_ADMIN &&
    activeAccount.status === 'Active' &&
    portalView === 'admin';

  const [activeTab, setActiveTab] = useState<'projects' | 'developers' | 'claims'>('projects');
  const [pendingClaimCount, setPendingClaimCount] = useState<number>(0);

  useEffect(() => {
    if (!isSuperAdminWorkspace || !isAuthenticated) {
      setPendingClaimCount(0);
      return;
    }
    let cancelled = false;
    const gen = getSessionGeneration();
    void tlcApi.listAdminProjectClaims().then((res) => {
      if (cancelled || gen !== getSessionGeneration()) return;
      if (res.ok && res.data) {
        setPendingClaimCount(res.data.pendingCount ?? 0);
      }
    }).catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isSuperAdminWorkspace, isAuthenticated]);
  const [devViewTab, setDevViewTab] = useState<'projects' | 'requests' | 'reconfirm'>('projects');
  const [devSelectedProjectId, setDevSelectedProjectId] = useState('');
  const [moreFiltersOpen, setMoreFiltersOpen] = useState(false);
  const [filters, setFilters] = useState<AdminProjectFilters>(DEFAULT_FILTERS);
  const [pageSize, setPageSize] = useState<25 | 50 | 100>(25);
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [bulkPrompt, setBulkPrompt] = useState<{ action: BulkLifecycleAction } | null>(null);
  const [bulkReason, setBulkReason] = useState('');
  const [bulkBusy, setBulkBusy] = useState(false);

  const localityOptions = useMemo(() => {
    const set = new Set<string>();
    for (const r of enrichedRows) {
      if (r.project.locality?.trim()) set.add(r.project.locality.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [enrichedRows]);

  const developerOptions = useMemo(() => {
    const set = new Set<string>();
    for (const r of enrichedRows) {
      if (r.project.developerName?.trim()) set.add(r.project.developerName.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [enrichedRows]);

  const categoryOptions = useMemo(() => {
    const set = new Set<string>();
    for (const r of enrichedRows) {
      if (r.project.category?.trim()) set.add(r.project.category.trim());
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

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const visibleRows = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredRows.slice(start, start + pageSize);
  }, [filteredRows, safePage, pageSize]);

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

  // Governance prompt modal (Unpublish / Archive / Restore / Withdraw without window.prompt)
  const [governancePrompt, setGovernancePrompt] = useState<{
    action: 'submit' | 'approve' | 'publish' | 'unpublish' | 'withdraw' | 'archive' | 'restore';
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
    setCurrentPage(1);
    setSelectedIds(new Set());
  };

  const toggleSortColumn = (col: AdminProjectFilters['sortBy']) => {
    setFilters((f) => ({
      ...f,
      sortBy: col,
      sortDir: f.sortBy === col && f.sortDir === 'asc' ? 'desc' : 'asc',
    }));
  };

  const toggleRowSelection = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const togglePageSelection = () => {
    const pageIds = visibleRows.map((r) => r.project.id);
    const allSelected = pageIds.length > 0 && pageIds.every((id) => selectedIds.has(id));
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allSelected) {
        for (const id of pageIds) next.delete(id);
      } else {
        for (const id of pageIds) next.add(id);
      }
      return next;
    });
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
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.delete(projectId);
      return next;
    });
    setWorkspaceNotice(`Removed empty draft ${projectId}.`);
  };

  const submitGovernancePrompt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!governancePrompt || governanceBusy) return;
    const reason = governanceReason.trim();
    if (['unpublish', 'withdraw', 'approve'].includes(governancePrompt.action) && reason.length < 3) {
      setWorkspaceNotice(`Enter a brief verification or governance reason before ${governancePrompt.action}.`);
      return;
    }
    setGovernanceBusy(true);
    try {
      const { action, project } = governancePrompt;
      if (action === 'archive') {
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
      } else {
        const res = await tlcApi.transitionProjectPublication(
          project.id,
          action,
          reason || `Lifecycle transition: ${action}`
        );
        if (!res.ok || !res.data?.state) {
          setWorkspaceNotice(res.message || `${action} was not confirmed.`);
          return;
        }
        handleProjectSaved({ ...project, publicationState: res.data.state } as DirectoryProject);
      }
      setGovernancePrompt(null);
      setGovernanceReason('');
    } finally {
      setGovernanceBusy(false);
    }
  };

  const submitBulkLifecycle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bulkPrompt || bulkBusy || selectedIds.size === 0) return;
    const reason = bulkReason.trim() || `Bulk ${bulkPrompt.action} via Admin Governance`;
    setBulkBusy(true);
    try {
      const ids = Array.from(selectedIds);
      const res = await tlcApi.bulkProjectLifecycle(ids, bulkPrompt.action, reason);
      if (!res.ok || !res.data) {
        setWorkspaceNotice(res.message || 'Bulk action failed.');
        return;
      }
      const nextStateMap: Record<BulkLifecycleAction, string> = {
        submit: 'Under Review',
        approve: 'Approved',
        publish: 'Published',
        unpublish: 'Draft',
        withdraw: 'Withdrawn',
        archive: 'Archived',
        restore: 'Published',
      };
      const succeeded = Array.isArray(res.data.succeeded) ? res.data.succeeded : [];
      const skipped = Array.isArray(res.data.skipped) ? res.data.skipped : [];
      const nextState = nextStateMap[bulkPrompt.action];
      for (const id of succeeded) {
        const existing = workspaceProjects.find((p) => p.id === id);
        if (existing) {
          upsertProject({
            ...existing,
            publicationState: nextState,
            updatedAt: new Date().toISOString(),
          });
        }
      }
      setWorkspaceNotice(
        `Bulk ${bulkPrompt.action}: ${succeeded.length} updated${skipped.length ? `, ${skipped.length} skipped by lifecycle/RBAC rules` : ''}.`
      );
      setSelectedIds(new Set());
      setBulkPrompt(null);
      setBulkReason('');
    } finally {
      setBulkBusy(false);
    }
  };

  const summaryCards: Array<{
    id: ProjectAdminQueueId;
    label: string;
    count: number;
    hint: string;
  }> = [
    { id: 'all', label: 'All Projects', count: counts.all, hint: `Total incl. archived: ${counts.total}` },
    { id: 'published', label: 'Published', count: counts.published, hint: 'Live in directory' },
    { id: 'needs-review', label: 'Needs Review', count: counts.needsReview, hint: `${counts.underReview} submitted` },
    { id: 'missing-media', label: 'Missing Media', count: counts.missingMedia, hint: `Active Inv: ${counts.activeInventory}` },
    { id: 'no-inventory', label: 'No Inventory', count: counts.noInventory, hint: '0 linked active units' },
    { id: 'duplicates', label: 'Potential Duplicates', count: counts.potentialDuplicates, hint: 'Name or RERA overlaps' },
  ];

  const queueCounts: Record<ProjectAdminQueueId, number> = {
    all: counts.all,
    'needs-review': counts.needsReview,
    published: counts.published,
    drafts: counts.drafts,
    approved: counts.approved,
    withdrawn: counts.withdrawn,
    'verification-pending': counts.verificationPending,
    'no-inventory': counts.noInventory,
    'missing-media': counts.missingMedia,
    duplicates: counts.duplicates,
    'incorrect-data': counts.incorrectData,
    incomplete: counts.incomplete,
    archived: counts.archived,
  };

  const hasActiveFilters = Boolean(
    filters.queue !== 'all' ||
      filters.query.trim() ||
      filters.locality ||
      filters.zone ||
      filters.developerFilter ||
      filters.categoryFilter ||
      filters.verificationFilter ||
      filters.publicationFilter ||
      filters.inventoryFilter ||
      filters.constructionStatus ||
      filters.completenessTier ||
      filters.classificationLabel
  );

  const activeFilterChips = [
    filters.publicationFilter
      ? { key: 'publication', label: `Status: ${filters.publicationFilter}`, clear: () => setFilters((f) => ({ ...f, publicationFilter: '' })) }
      : null,
    filters.locality
      ? { key: 'locality', label: `Locality: ${filters.locality}`, clear: () => setFilters((f) => ({ ...f, locality: '' })) }
      : null,
    filters.developerFilter
      ? { key: 'developer', label: `Developer: ${filters.developerFilter}`, clear: () => setFilters((f) => ({ ...f, developerFilter: '' })) }
      : null,
    filters.constructionStatus
      ? { key: 'construction', label: `Construction: ${filters.constructionStatus}`, clear: () => setFilters((f) => ({ ...f, constructionStatus: '' })) }
      : null,
    filters.inventoryFilter
      ? { key: 'inventory', label: filters.inventoryFilter === 'active' ? 'Active inventory' : 'No inventory', clear: () => setFilters((f) => ({ ...f, inventoryFilter: '' })) }
      : null,
    filters.categoryFilter
      ? { key: 'category', label: `Category: ${filters.categoryFilter}`, clear: () => setFilters((f) => ({ ...f, categoryFilter: '' })) }
      : null,
    filters.verificationFilter
      ? { key: 'verification', label: `Verification: ${filters.verificationFilter}`, clear: () => setFilters((f) => ({ ...f, verificationFilter: '' })) }
      : null,
    filters.completenessTier
      ? { key: 'completeness', label: `Quality: ${filters.completenessTier}`, clear: () => setFilters((f) => ({ ...f, completenessTier: '' })) }
      : null,
    filters.zone
      ? { key: 'zone', label: `Zone: ${filters.zone}`, clear: () => setFilters((f) => ({ ...f, zone: '' })) }
      : null,
  ].filter((chip): chip is { key: string; label: string; clear: () => void } => Boolean(chip));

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
      <div className="relative flex flex-nowrap items-center justify-end gap-1">
        {capabilities.canEditProject && (
          <button
            type="button"
            onClick={() => {
              setOpenMenuId(null);
              setEditorState({ mode: 'quick-edit', project: prj, initialStep: 1 });
            }}
            className="min-h-9 px-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-[11px] font-semibold hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] whitespace-nowrap shrink-0"
          >
            Edit
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            setOpenMenuId(null);
            setReviewRowId(prj.id);
          }}
          className="min-h-9 px-2 rounded-lg bg-[#E96932]/15 text-[#B84514] dark:text-[#F48A5D] text-[11px] font-semibold hover:bg-[#E96932]/25 whitespace-nowrap shrink-0"
        >
          Review
        </button>
        <button
          type="button"
          aria-expanded={isMenuOpen}
          aria-label={`More actions for ${prj.officialName}`}
          onClick={() => setOpenMenuId((cur) => (cur === prj.id ? null : prj.id))}
          className="min-h-9 min-w-9 px-2 inline-flex items-center justify-center rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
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
            {capabilities.canSubmitForReview &&
              ['Draft', 'Returned for Correction', 'Withdrawn'].includes(row.publicationState) && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpenMenuId(null);
                    setGovernanceReason('');
                    setGovernancePrompt({ action: 'submit', project: prj });
                  }}
                  className="w-full min-h-9 px-2.5 rounded-lg text-left flex items-center gap-2 hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
                >
                  <ShieldAlert className="w-3.5 h-3.5" /> Submit for Review
                </button>
              )}
            {capabilities.canApproveOrPublish && row.publicationState === 'Under Review' && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpenMenuId(null);
                  setGovernanceReason('');
                  setGovernancePrompt({ action: 'approve', project: prj });
                }}
                className="w-full min-h-9 px-2.5 rounded-lg text-left flex items-center gap-2 text-[#166534] dark:text-[#4ADE80] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
              >
                <ShieldAlert className="w-3.5 h-3.5" /> Approve Project
              </button>
            )}
            {capabilities.canApproveOrPublish && row.publicationState === 'Approved' && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpenMenuId(null);
                  setGovernanceReason('');
                  setGovernancePrompt({ action: 'publish', project: prj });
                }}
                className="w-full min-h-9 px-2.5 rounded-lg text-left flex items-center gap-2 text-[#166534] dark:text-[#4ADE80] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
              >
                <Eye className="w-3.5 h-3.5" /> Publish Project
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
            {capabilities.canApproveOrPublish && !row.isArchived && row.publicationState !== 'Withdrawn' && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpenMenuId(null);
                  setGovernanceReason('');
                  setGovernancePrompt({ action: 'withdraw', project: prj });
                }}
                className="w-full min-h-9 px-2.5 rounded-lg text-left flex items-center gap-2 text-[#92400E] dark:text-[#FBBF24] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
              >
                <ShieldAlert className="w-3.5 h-3.5" /> Withdraw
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

  const submitDeveloperClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (claimBusy) return;
    const targetProjectId = claimProjectId || claimableProjects[0]?.id || '';
    const trimmedNote = claimNote.trim();
    if (!targetProjectId) {
      setClaimError('Select a commercial project to claim.');
      return;
    }
    if (trimmedNote.length < 3) {
      setClaimError('Enter a brief verification or association note (at least 3 characters).');
      return;
    }
    const targetProj = projects.find((p) => p.id === targetProjectId);
    setClaimBusy(true);
    setClaimError(null);
    try {
      const docUrl = claimDocUrl.trim();
      const docLabel = claimDocLabel.trim();
      const verificationDocuments =
        docUrl || docLabel
          ? [{ label: docLabel || 'Verification Document', ...(docUrl ? { url: docUrl } : {}) }]
          : undefined;
      const res = await tlcApi.createDeveloperClaim({
        projectId: targetProjectId,
        projectName: targetProj?.officialName,
        type: claimType,
        note: trimmedNote,
        ...(verificationDocuments ? { verificationDocuments } : {}),
      });
      if (!res.ok || !res.data?.claim) {
        setClaimError(res.message || 'Could not submit project claim request.');
        return;
      }
      setDevClaims((prev) => [res.data!.claim, ...prev]);
      setClaimModalOpen(false);
      setClaimNote('');
      setClaimDocLabel('');
      setClaimDocUrl('');
      setWorkspaceNotice(`Submitted ${claimType.toLowerCase()} request for ${res.data.claim.projectName}. Super Admin will review it under Users & Access.`);
    } catch {
      setClaimError('Network error while submitting claim request.');
    } finally {
      setClaimBusy(false);
    }
  };

  const submitAddDeveloperProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (addProjBusy) return;
    if (!newProjName.trim() || !newProjLocality.trim() || !newProjStatus.trim()) {
      setAddProjError('Project name, locality, and construction status are required.');
      return;
    }
    setAddProjBusy(true);
    setAddProjError(null);
    try {
      const docUrl = newProjDocUrl.trim();
      const res = await tlcApi.createDeveloperProject({
        officialName: newProjName.trim(),
        locality: newProjLocality.trim(),
        zone: newProjZone.trim() || 'Pune',
        developerName: newProjDeveloper.trim() || activeAccount.company || activeAccount.name,
        constructionStatus: newProjStatus.trim(),
        category: newProjCategory.trim() || 'Commercial',
        ...(newProjRera.trim() ? { reraNumber: newProjRera.trim() } : {}),
        ...(newProjArea.trim() ? { areaRange: newProjArea.trim() } : {}),
        ...(newProjPrice.trim() ? { priceRange: newProjPrice.trim() } : {}),
        ...(newProjNote.trim() ? { note: newProjNote.trim() } : {}),
        ...(docUrl ? { verificationDocuments: [{ label: 'Project Verification Document', url: docUrl }] } : {}),
      });
      if (!res.ok || !res.data?.project) {
        setAddProjError(res.message || 'Could not submit new project.');
        return;
      }
      const created = res.data.project;
      upsertProject(created);
      setAssignedProjects((prev) => (prev ? [created, ...prev.filter((p) => p.id !== created.id)] : [created]));
      if (res.data.claim) {
        setDevClaims((prev) => [res.data!.claim!, ...prev]);
      }
      setAddProjectModalOpen(false);
      setNewProjName('');
      setNewProjLocality('');
      setNewProjRera('');
      setNewProjArea('');
      setNewProjPrice('');
      setNewProjNote('');
      setNewProjDocUrl('');
      setWorkspaceNotice(`Submitted new project "${created.officialName}" as Draft for Super Admin review. It is now visible under My Projects.`);
    } catch {
      setAddProjError('Network error while creating project draft.');
    } finally {
      setAddProjBusy(false);
    }
  };

  if (activeAccount.role === UserRole.DEVELOPER && activeAccount.status !== 'Active') {
    return (
      <div className="rounded-xl border border-amber-300 bg-amber-50 dark:border-amber-500/40 dark:bg-[#2A2112] p-5 space-y-2.5">
        <h1 className="text-lg font-bold text-amber-950 dark:text-[#FDE68A]">
          My Projects — {activeAccount.status === 'Suspended' ? 'Account Suspended' : 'Pending Super Admin Approval'}
        </h1>
        <p className="text-xs text-amber-900 dark:text-[#FCD34D]">
          {activeAccount.status === 'Suspended'
            ? 'Your Developer account is currently suspended. Please contact TLC Admin for assistance.'
            : 'Your Developer registration is awaiting TLC Super Admin verification under Users & Access. Once approved, you can claim projects, add new commercial projects, and access TLC Connect.'}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Workspace Header + Directory Toggle */}
      <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
              {capabilities.isDeveloperMode
                ? 'My Projects'
                : 'Projects'}
            </h1>
            <span className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
              {activeAccount.role}
            </span>
          </div>
          <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
            {capabilities.isDeveloperMode
              ? 'Manage your associated commercial projects, claim existing buildings, add new projects, and track approval status.'
              : 'Authoritative commercial buildings & developers registry · non-destructive merge & audit.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {capabilities.isDeveloperMode && (
            <>
              <button
                type="button"
                onClick={() => {
                  setClaimError(null);
                  setClaimModalOpen(true);
                }}
                className="min-h-11 px-3.5 rounded-lg border border-[#E96932] text-[#B84514] dark:text-[#F48A5D] hover:bg-[#FFF5EF] dark:hover:bg-[#2A1D16] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>Claim Project</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setAddProjError(null);
                  setNewProjDeveloper(activeAccount.company || activeAccount.name || '');
                  setAddProjectModalOpen(true);
                }}
                className="min-h-11 px-4 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>Add Project</span>
              </button>
              <button
                type="button"
                onClick={() => setRoute('tlc-connect')}
                className="min-h-11 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
              >
                <Users className="w-3.5 h-3.5 text-[#E96932]" />
                <span>TLC Connect</span>
              </button>
              <button
                type="button"
                onClick={() => setDevRefreshTick((t) => t + 1)}
                className="min-h-11 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Refresh</span>
              </button>
            </>
          )}
          {!capabilities.isDeveloperMode && (
            <div className="inline-flex rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] p-0.5 bg-[#F8F7F4] dark:bg-[#121619]">
              <button
                type="button"
                onClick={() => setActiveTab('projects')}
                className={`min-h-10 px-3 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 ${
                  activeTab === 'projects'
                    ? 'bg-white dark:bg-[#20272C] text-[#121619] dark:text-[#F4F2EE] shadow-xs'
                    : 'text-[#646D72] dark:text-[#9AA3A8]'
                }`}
              >
                <Building2 className="w-3.5 h-3.5" /> Projects ({counts.all})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('developers')}
                className={`min-h-10 px-3 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 ${
                  activeTab === 'developers'
                    ? 'bg-white dark:bg-[#20272C] text-[#121619] dark:text-[#F4F2EE] shadow-xs'
                    : 'text-[#646D72] dark:text-[#9AA3A8]'
                }`}
              >
                <Users className="w-3.5 h-3.5" /> Developers ({developers.length})
              </button>
              {isSuperAdminWorkspace && (
                <button
                  type="button"
                  onClick={() => setActiveTab('claims')}
                  className={`min-h-10 px-3 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 ${
                    activeTab === 'claims'
                      ? 'bg-white dark:bg-[#20272C] text-[#121619] dark:text-[#F4F2EE] shadow-xs'
                      : 'text-[#646D72] dark:text-[#9AA3A8]'
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Project Claim Requests</span>
                  <span
                    data-testid="tab-claim-pending-count"
                    className={`inline-flex items-center rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none ${
                      pendingClaimCount > 0
                        ? 'bg-[#E96932] text-[#121619]'
                        : 'bg-[#E6E3DD] text-[#525A5F] dark:bg-[#2F373D] dark:text-[#C5CCD0]'
                    }`}
                  >
                    {pendingClaimCount}
                  </span>
                </button>
              )}
            </div>
          )}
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
              onClick={() => setActiveTab('developers')}
              className="min-h-11 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-semibold whitespace-nowrap shrink-0 sm:hidden"
            >
              Manage Developers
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

      {capabilities.isDeveloperMode && (
        <div role="tablist" aria-label="Developer workspace tabs" className="flex gap-1.5 overflow-x-auto pb-1">
          {[
            { id: 'projects' as const, label: `My Projects (${counts.all})` },
            { id: 'requests' as const, label: `My Requests (${devClaimCounts.all})` },
            { id: 'reconfirm' as const, label: 'Reconfirmation' },
          ].map((tab) => (
            <button
              key={tab.id}
              role="tab"
              type="button"
              aria-selected={devViewTab === tab.id}
              onClick={() => setDevViewTab(tab.id)}
              className={`min-h-10 rounded-lg px-3.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                devViewTab === tab.id
                  ? 'bg-[#E96932] text-[#121619]'
                  : 'bg-[#F4F2EE] dark:bg-[#20272C] text-[#525A5F] dark:text-[#9AA3A8] hover:text-[#202629] dark:hover:text-[#F5F5F2]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      )}

      {activeTab === 'claims' && isSuperAdminWorkspace ? (
        <AdminProjectClaimRequestsPanel
          onPendingCountChange={setPendingClaimCount}
          onOpenProjectPreview={onOpenPublicPreview}
        />
      ) : activeTab === 'developers' && !capabilities.isDeveloperMode ? (
        <AdminDeveloperDirectoryPanel
          capabilities={capabilities}
          onFilterProjectsByDeveloper={(devName) => {
            setFilters((f) => ({ ...DEFAULT_FILTERS, developerFilter: devName }));
            setCurrentPage(1);
            setActiveTab('projects');
          }}
        />
      ) : capabilities.isDeveloperMode && devViewTab === 'requests' ? (
        <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[#121619] dark:text-[#F4F2EE]">
                Submitted, Pending, Approved &amp; Rejected Project Requests
              </h2>
              <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                Track every project claim, association, and correction request in real time. Approved projects appear under My Projects immediately.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setClaimError(null);
                  setClaimModalOpen(true);
                }}
                className="min-h-10 px-3 rounded-lg bg-[#E96932] text-[#121619] text-xs font-semibold"
              >
                + Claim Project
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {([
              { id: 'all', label: 'All Requests', count: devClaimCounts.all },
              { id: 'submitted', label: 'Submitted', count: devClaimCounts.submitted },
              { id: 'pending', label: 'Pending / Docs', count: devClaimCounts.pending },
              { id: 'approved', label: 'Approved', count: devClaimCounts.approved },
              { id: 'rejected', label: 'Rejected', count: devClaimCounts.rejected },
            ] as const).map((tab) => (
              <button
                key={tab.id}
                type="button"
                aria-pressed={devClaimsFilter === tab.id}
                onClick={() => setDevClaimsFilter(tab.id)}
                className={`rounded-xl border p-2.5 text-left transition-colors ${
                  devClaimsFilter === tab.id
                    ? 'border-[#E96932] bg-[#FFF5EF] dark:bg-[#2A1D16]'
                    : 'border-[#E6E3DD] dark:border-[#272E34] bg-[#FAF9F7] dark:bg-[#121619]'
                }`}
              >
                <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">{tab.label}</div>
                <div className="mt-0.5 text-xl font-bold tabular-nums">{tab.count}</div>
              </button>
            ))}
          </div>

          {devClaimsLoading ? (
            <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Loading your project requests…</p>
          ) : filteredDevClaims.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[#DCD8D0] dark:border-[#2F373D] p-6 text-center space-y-2">
              <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                No project requests match this filter yet.
              </p>
              <button
                type="button"
                onClick={() => {
                  setClaimError(null);
                  setClaimModalOpen(true);
                }}
                className="min-h-10 px-4 rounded-lg bg-[#E96932] text-[#121619] text-xs font-semibold"
              >
                Claim a Commercial Project
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32] rounded-xl border border-[#E6E3DD] dark:border-[#272E34]">
              {filteredDevClaims.map((claim) => {
                const badgeClass =
                  claim.status === 'Approved'
                    ? 'bg-[#ECFDF5] text-[#065F46] dark:bg-[#0D281E] dark:text-[#6EE7B7]'
                    : claim.status === 'Rejected'
                      ? 'bg-[#FEF2F2] text-[#991B1B] dark:bg-[#2C1414] dark:text-[#FCA5A5]'
                      : claim.status === 'Documents Requested' || claim.status === 'Needs Correction'
                        ? 'bg-[#FEF3C7] text-[#92400E] dark:bg-[#2E2410] dark:text-[#FDE68A]'
                        : 'bg-[#FFF1EB] text-[#B84514] dark:bg-[#3A2116] dark:text-[#F48A5D]';
                return (
                  <div key={claim.id} className="p-3.5 text-xs space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span className="font-bold text-sm text-[#121619] dark:text-[#F4F2EE]">
                          {claim.projectName}
                        </span>
                        <span className="ml-2 text-[#646D72] dark:text-[#9AA3A8]">
                          {claim.type} · Submitted {new Date(claim.createdAt).toLocaleDateString('en-IN')}
                        </span>
                      </div>
                      <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${badgeClass}`}>
                        {claim.status}
                      </span>
                    </div>
                    <p className="text-[#444D52] dark:text-[#C5CCD0]">{claim.note}</p>
                    {claim.adminNote && (
                      <div className="rounded-lg bg-[#F8F7F4] dark:bg-[#121619] border border-[#E6E3DD] dark:border-[#272E34] px-3 py-2 text-[11px]">
                        <span className="font-semibold">Super Admin Note: </span>
                        <span>{claim.adminNote}</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      ) : capabilities.isDeveloperMode && devViewTab === 'reconfirm' ? (
        <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4">
          <DeveloperPartnerPortalPanel
            mode="reconfirmation"
            associatedProjects={workspaceProjects}
            selectedProjectId={devSelectedProjectId || workspaceProjects[0]?.id || ''}
            onSelectProject={setDevSelectedProjectId}
          />
        </section>
      ) : (
        <>
          {/* Primary governance and health counters */}
          <section
            aria-label="Project governance summary counts"
            className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2"
          >
            {summaryCards.map((card) => {
              const active = filters.queue === card.id;
              return (
                <button
                  key={card.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setQueue(card.id)}
                  className={`rounded-xl border p-2.5 text-left transition-colors ${
                    active
                      ? 'border-[#E96932] bg-[#FFF5EF] dark:bg-[#2A1D16]'
                      : 'border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] hover:bg-[#F8F7F4] dark:hover:bg-[#1D2429]'
                  }`}
                >
                  <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8] font-medium truncate">
                    {card.label}
                  </div>
                  <div className="mt-0.5 text-xl font-bold text-[#121619] dark:text-[#F4F2EE]">
                    {card.count}
                  </div>
                  <div className="mt-0.5 text-[10px] text-[#646D72] dark:text-[#9AA3A8] truncate">
                    {card.hint}
                  </div>
                </button>
              );
            })}
          </section>

          {/* Queue Tabs & Search/Filter Toolbar */}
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
                    className={`min-h-10 px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 border transition-colors ${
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

            {/* Primary search and filters stay compact; specialist filters expand on demand. */}
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-[minmax(280px,2fr)_repeat(3,minmax(150px,1fr))_auto] gap-2 items-center">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#737C82] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  aria-label="Search projects in workspace"
                  placeholder="Search name, ID, slug, RERA, developer…"
                  value={filters.query}
                  onChange={(e) => {
                    setFilters((f) => ({ ...f, query: e.target.value }));
                    setCurrentPage(1);
                  }}
                  className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] pl-8 pr-3 text-xs focus-visible:outline-2 focus-visible:outline-[#E96932]"
                />
              </div>

              <select
                aria-label="Filter by publication status"
                value={filters.publicationFilter || ''}
                onChange={(e) => {
                  setFilters((f) => ({ ...f, publicationFilter: e.target.value }));
                  setCurrentPage(1);
                }}
                className="min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 text-xs"
              >
                <option value="">All Statuses</option>
                <option value="Published">Published</option>
                <option value="Under Review">Under Review</option>
                <option value="Approved">Approved</option>
                <option value="Draft">Draft</option>
                <option value="Returned for Correction">Returned for Correction</option>
                <option value="Withdrawn">Withdrawn</option>
                <option value="Archived">Archived</option>
              </select>

              <select
                aria-label="Filter by locality"
                value={filters.locality}
                onChange={(e) => {
                  setFilters((f) => ({ ...f, locality: e.target.value }));
                  setCurrentPage(1);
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
                aria-label="Filter by developer"
                value={filters.developerFilter || ''}
                onChange={(e) => {
                  setFilters((f) => ({ ...f, developerFilter: e.target.value }));
                  setCurrentPage(1);
                }}
                className="min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 text-xs"
              >
                <option value="">All Developers</option>
                {developerOptions.map((dev) => (
                  <option key={dev} value={dev}>
                    {dev}
                  </option>
                ))}
              </select>

              <button
                type="button"
                aria-expanded={moreFiltersOpen}
                onClick={() => setMoreFiltersOpen((open) => !open)}
                className={`min-h-11 px-3 rounded-lg border text-xs font-semibold inline-flex items-center justify-center gap-1.5 ${
                  moreFiltersOpen
                    ? 'border-[#E96932] bg-[#FFF5EF] dark:bg-[#2A1D16] text-[#B84514] dark:text-[#F48A5D]'
                    : 'border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619]'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" /> More Filters
              </button>
            </div>

            {moreFiltersOpen && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6 gap-2 items-center rounded-lg border border-[#ECE9E3] dark:border-[#252C32] bg-[#FCFBF9] dark:bg-[#121619] p-2.5">
              <select
                aria-label="Filter by construction status"
                value={filters.constructionStatus}
                onChange={(e) => {
                  setFilters((f) => ({ ...f, constructionStatus: e.target.value }));
                  setCurrentPage(1);
                }}
                className="min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-2.5 text-xs"
              >
                <option value="">All Construction</option>
                {constructionOptions.map((cs) => <option key={cs} value={cs}>{cs}</option>)}
              </select>

              <select
                aria-label="Filter by inventory availability"
                value={filters.inventoryFilter || ''}
                onChange={(e) => {
                  setFilters((f) => ({ ...f, inventoryFilter: e.target.value as '' | 'active' | 'none' }));
                  setCurrentPage(1);
                }}
                className="min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-2.5 text-xs"
              >
                <option value="">All Inventory States</option>
                <option value="active">Active Inventory</option>
                <option value="none">No Inventory</option>
              </select>

              <select
                aria-label="Filter by category"
                value={filters.categoryFilter || ''}
                onChange={(e) => {
                  setFilters((f) => ({ ...f, categoryFilter: e.target.value }));
                  setCurrentPage(1);
                }}
                className="min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-2.5 text-xs"
              >
                <option value="">All Categories</option>
                {categoryOptions.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by verification status"
                value={filters.verificationFilter || ''}
                onChange={(e) => {
                  setFilters((f) => ({ ...f, verificationFilter: e.target.value }));
                  setCurrentPage(1);
                }}
                className="min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-2.5 text-xs"
              >
                <option value="">All Verification</option>
                <option value="Developer Verified">Developer Verified</option>
                <option value="Portal Listed">Portal Listed</option>
                <option value="Needs Review">Needs Review</option>
                <option value="Verification Pending">Verification Pending</option>
              </select>

              <select
                aria-label="Filter by completeness tier"
                value={filters.completenessTier}
                onChange={(e) => {
                  setFilters((f) => ({
                    ...f,
                    completenessTier: e.target.value as '' | ProjectCompletenessPreview['tier'],
                  }));
                  setCurrentPage(1);
                }}
                className="min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-2.5 text-xs"
              >
                <option value="">All Completeness</option>
                {(['Incomplete', 'Basic', 'Complete', 'Rich'] as const).map((tier) => (
                  <option key={tier} value={tier}>
                    {tier}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by directory classification"
                value={filters.classificationLabel || ''}
                onChange={(e) => {
                  setFilters((f) => ({
                    ...f,
                    classificationLabel: e.target.value as '' | ProjectClassificationLabel,
                  }));
                  setCurrentPage(1);
                }}
                className="min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-2.5 text-xs"
              >
                <option value="">All Classifications ({enrichedRows.length})</option>
                {PROJECT_CLASSIFICATION_LABELS.map((meta) => (
                  <option key={meta.id} value={meta.id}>
                    {meta.label} ({classificationCounts.get(meta.id) ?? 0})
                  </option>
                ))}
              </select>

              {zoneOptions.length > 0 ? (
                <select
                  aria-label="Filter by zone"
                  value={filters.zone}
                  onChange={(e) => {
                    setFilters((f) => ({ ...f, zone: e.target.value }));
                    setCurrentPage(1);
                  }}
                  className="min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-2.5 text-xs"
                >
                  <option value="">All Zones</option>
                  {zoneOptions.map((z) => (
                    <option key={z} value={z}>
                      {z}
                    </option>
                  ))}
                </select>
              ) : (
                <div />
              )}

              <div className="flex items-center gap-1.5">
                <select
                  aria-label="Sort projects"
                  value={filters.sortBy}
                  onChange={(e) =>
                    setFilters((f) => ({
                      ...f,
                      sortBy: e.target.value as AdminProjectFilters['sortBy'],
                    }))
                  }
                  className="flex-1 min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-2.5 text-xs"
                >
                  <option value="name">Sort: Name</option>
                  <option value="developer">Sort: Developer</option>
                  <option value="inventory">Sort: Units</option>
                  <option value="lease">Sort: Lease Units</option>
                  <option value="sale">Sort: Sale Units</option>
                  <option value="completeness">Sort: Completeness</option>
                  <option value="updated">Sort: Updated</option>
                </select>
                <button
                  type="button"
                  aria-label="Toggle sort direction"
                  onClick={() =>
                    setFilters((f) => ({
                      ...f,
                      sortDir: f.sortDir === 'desc' ? 'asc' : 'desc',
                    }))
                  }
                  className="min-h-10 min-w-10 inline-flex items-center justify-center rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619]"
                >
                  <ArrowUpDown className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            )}

            {activeFilterChips.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5" aria-label="Active project filters">
                {activeFilterChips.map((chip) => (
                  <button
                    key={chip.key}
                    type="button"
                    onClick={() => {
                      chip.clear();
                      setCurrentPage(1);
                    }}
                    className="min-h-8 px-2.5 rounded-full border border-[#E9B79F] dark:border-[#6B3B25] bg-[#FFF5EF] dark:bg-[#2A1D16] text-[11px] font-medium text-[#8F3A16] dark:text-[#F4A27D] inline-flex items-center gap-1.5"
                  >
                    {chip.label} <X className="w-3 h-3" aria-hidden="true" />
                  </button>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#646D72] dark:text-[#9AA3A8] pt-1 border-t border-[#ECE9E3] dark:border-[#252C32]">
              <span role="status">
                {filteredRows.length} matching commercial project{filteredRows.length === 1 ? '' : 's'} · Page {safePage} of {totalPages}
              </span>
              <div className="flex items-center gap-2">
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={() => {
                      setFilters(DEFAULT_FILTERS);
                      setCurrentPage(1);
                    }}
                    className="min-h-9 px-2.5 rounded border border-[#DCD8D0] dark:border-[#2F373D] font-semibold text-[#B84514] dark:text-[#F48A5D] inline-flex items-center gap-1"
                  >
                    <SlidersHorizontal className="w-3 h-3" /> Reset Filters
                  </button>
                )}
              </div>
            </div>
          </section>

          {/* Controlled Multi-Select Bulk Lifecycle Bar */}
          {selectedIds.size > 0 && !capabilities.isDeveloperMode && (
            <section
              aria-label="Bulk lifecycle actions"
              className="rounded-xl border border-[#E96932]/50 bg-[#FFF5EF] dark:bg-[#2A1D16] p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
            >
              <div className="font-semibold flex items-center gap-2">
                <span className="font-mono-num">{selectedIds.size} project(s) selected</span>
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set())}
                  className="underline text-[#646D72] dark:text-[#9AA3A8]"
                >
                  Clear
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {capabilities.canSubmitForReview && (
                  <button
                    type="button"
                    onClick={() => {
                      setBulkReason('');
                      setBulkPrompt({ action: 'submit' });
                    }}
                    className="min-h-9 px-2.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] font-semibold"
                  >
                    Bulk Submit
                  </button>
                )}
                {capabilities.canApproveOrPublish && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setBulkReason('');
                        setBulkPrompt({ action: 'approve' });
                      }}
                      className="min-h-9 px-2.5 rounded-lg border border-[#166534]/50 bg-white dark:bg-[#171C20] text-[#166534] dark:text-[#4ADE80] font-semibold"
                    >
                      Bulk Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setBulkReason('');
                        setBulkPrompt({ action: 'publish' });
                      }}
                      className="min-h-9 px-2.5 rounded-lg bg-[#166534] text-white font-semibold"
                    >
                      Bulk Publish
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setBulkReason('');
                        setBulkPrompt({ action: 'unpublish' });
                      }}
                      className="min-h-9 px-2.5 rounded-lg border border-[#D97706] bg-white dark:bg-[#171C20] text-[#92400E] dark:text-[#FBBF24] font-semibold"
                    >
                      Bulk Unpublish
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setBulkReason('');
                        setBulkPrompt({ action: 'withdraw' });
                      }}
                      className="min-h-9 px-2.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] font-semibold"
                    >
                      Bulk Withdraw
                    </button>
                  </>
                )}
                {capabilities.canArchiveOrRestore && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setBulkReason('');
                        setBulkPrompt({ action: 'archive' });
                      }}
                      className="min-h-9 px-2.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] font-semibold"
                    >
                      Bulk Archive
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setBulkReason('');
                        setBulkPrompt({ action: 'restore' });
                      }}
                      className="min-h-9 px-2.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] font-semibold"
                    >
                      Bulk Restore
                    </button>
                  </>
                )}
              </div>
            </section>
          )}

          {/* Responsive Sticky Desktop Table & Mobile Cards */}
          <ResponsiveDataList
            stickyHeader
            containedScroll={false}
            compact
            tableLayout="fixed"
            desktopBreakpoint="lg"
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
                      onClick={() => {
                        setFilters(DEFAULT_FILTERS);
                        setCurrentPage(1);
                      }}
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
                key: 'select',
                width: '38px',
                header: (
                  <input
                    type="checkbox"
                    aria-label="Select all projects on page"
                    checked={
                      visibleRows.length > 0 && visibleRows.every((r) => selectedIds.has(r.project.id))
                    }
                    onChange={togglePageSelection}
                  />
                ),
                render: (row) => (
                  <input
                    type="checkbox"
                    aria-label={`Select ${row.project.officialName}`}
                    checked={selectedIds.has(row.project.id)}
                    onChange={() => toggleRowSelection(row.project.id)}
                  />
                ),
              },
              {
                key: 'project',
                width: '22%',
                header: (
                  <button
                    type="button"
                    onClick={() => toggleSortColumn('name')}
                    className="inline-flex items-center gap-1 hover:text-[#121619] dark:hover:text-white"
                  >
                    <span>Project</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                ),
                render: (row) => (
                  <div className="flex items-start gap-2 min-w-0">
                    {row.coverImageUrl ? (
                      <img
                        src={row.coverImageUrl}
                        alt={row.project.officialName}
                        className="w-10 h-10 rounded-lg object-cover border border-[#E6E3DD] dark:border-[#272E34] shrink-0"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-lg bg-[#F4F2EE] dark:bg-[#121619] border border-[#E6E3DD] dark:border-[#272E34] grid place-items-center text-[10px] font-bold text-[#646D72] shrink-0">
                        {(row.project.officialName || 'PR').slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="space-y-0.5 min-w-0">
                      <button
                        type="button"
                        onClick={() => setReviewRowId(row.project.id)}
                        className="font-semibold text-left hover:text-[#B84514] dark:hover:text-[#F48A5D] break-words"
                      >
                        {row.project.officialName}
                      </button>
                      <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8] truncate">
                        /projects/{row.canonicalSlug}
                        {row.project.reraNumber ? ` · ${row.project.reraNumber}` : ''}
                      </div>
                      {row.project.dataQualityFlagged && (
                        <div className="text-[11px] font-medium text-[#B91C1C] dark:text-[#FCA5A5]">
                          Flagged: {row.project.dataQualityIssueType || 'Data issue'}
                        </div>
                      )}
                      {row.project.pendingDeveloperProposal && (
                        <div className="text-[11px] font-medium text-[#92400E] dark:text-[#FBBF24]">
                          Pending developer proposal
                        </div>
                      )}
                    </div>
                  </div>
                ),
              },
              {
                key: 'developer',
                width: '16%',
                header: (
                  <button
                    type="button"
                    onClick={() => toggleSortColumn('developer')}
                    className="inline-flex items-center gap-1 hover:text-[#121619] dark:hover:text-white"
                  >
                    <span>Developer &amp; Locality</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                ),
                render: (row) => (
                  <div className="text-xs space-y-0.5 min-w-0">
                    <div className="font-medium truncate">
                      {row.project.developerName || 'Unattributed'}
                    </div>
                    <div className="text-[#646D72] dark:text-[#9AA3A8]">
                      {row.project.locality} · {row.project.zone || 'Pune'}
                    </div>
                  </div>
                ),
              },
              {
                key: 'status',
                width: '17%',
                header: 'Status',
                render: (row) => (
                  <div className="text-xs space-y-0.5 min-w-0">
                    <div className="font-semibold truncate">{row.publicationState}</div>
                    <div className="text-[#646D72] dark:text-[#9AA3A8] truncate">
                      {row.project.constructionStatus || 'Unspecified'} · {row.possessionLabel}
                    </div>
                    <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8] truncate">
                      {row.project.verificationStatus || 'Verification pending'}
                    </div>
                  </div>
                ),
              },
              {
                key: 'inventory',
                width: '9%',
                header: (
                  <button
                    type="button"
                    onClick={() => toggleSortColumn('inventory')}
                    className="inline-flex items-center gap-1 hover:text-[#121619] dark:hover:text-white"
                  >
                    <span>Inventory</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                ),
                render: (row) => (
                  <div className="text-xs space-y-0.5 whitespace-nowrap">
                    <div>
                      <strong>{row.linkedPropertyCount}</strong> units
                    </div>
                    <div className="text-[#646D72] dark:text-[#9AA3A8]">
                      {row.leaseCount} lease · {row.saleCount} sale
                    </div>
                  </div>
                ),
              },
              {
                key: 'media',
                width: '9%',
                header: 'Media',
                render: (row) => (
                  <div className="text-xs space-y-0.5">
                    <div className={`font-semibold ${row.approvedMediaCount > 0 ? 'text-[#166534] dark:text-[#4ADE80]' : 'text-[#92400E] dark:text-[#FBBF24]'}`}>
                      {row.totalMediaCount === 0
                        ? 'No media'
                        : `${row.approvedMediaCount} approved`}
                    </div>
                    {row.pendingMediaCount > 0 && (
                      <div className="text-[#92400E] dark:text-[#FBBF24]">{row.pendingMediaCount} pending</div>
                    )}
                  </div>
                ),
              },
              {
                key: 'completeness',
                width: '9%',
                header: (
                  <button
                    type="button"
                    onClick={() => toggleSortColumn('completeness')}
                    className="inline-flex items-center gap-1 hover:text-[#121619] dark:hover:text-white"
                  >
                    <span>Quality</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                ),
                render: (row) => (
                  <div className="space-y-1 text-xs">
                    <div>{row.completeness.score}%</div>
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
                key: 'updated',
                width: '8%',
                header: (
                  <button
                    type="button"
                    onClick={() => toggleSortColumn('updated')}
                    className="inline-flex items-center gap-1 hover:text-[#121619] dark:hover:text-white"
                  >
                    <span>Updated</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                ),
                render: (row) => (
                  <span className="text-xs text-[#646D72] dark:text-[#9AA3A8] whitespace-nowrap">
                    {row.updatedLabel}
                  </span>
                ),
              },
              {
                key: 'actions',
                width: '148px',
                header: 'Actions',
                headerClassName: 'sticky right-0 z-20 bg-[#F8F7F4] dark:bg-[#121619] border-l border-[#ECE9E3] dark:border-[#252C32]',
                cellClassName: 'sticky right-0 z-10 bg-white dark:bg-[#171C20] border-l border-[#ECE9E3] dark:border-[#252C32]',
                render: (row) => renderRowActions(row),
              },
            ]}
            renderMobileCard={(row) => (
              <article className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3.5 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <input
                      type="checkbox"
                      aria-label={`Select ${row.project.officialName}`}
                      checked={selectedIds.has(row.project.id)}
                      onChange={() => toggleRowSelection(row.project.id)}
                      className="mt-1 shrink-0"
                    />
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
                  </div>
                  <span className="text-xs font-semibold shrink-0">
                    {row.publicationState}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs text-[#525A5F] dark:text-[#A5AEB4]">
                  <div><span className="font-semibold text-[#121619] dark:text-[#F4F2EE]">{row.completeness.score}%</span> quality</div>
                  <div><span className="font-semibold text-[#121619] dark:text-[#F4F2EE]">{row.linkedPropertyCount}</span> linked units</div>
                  <div>{row.totalMediaCount === 0 ? 'No media' : `${row.approvedMediaCount} approved photos`}</div>
                  <div>Updated {row.updatedLabel}</div>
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

          {/* Pagination & Page Size Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] px-4 py-2.5 text-xs text-[#646D72] dark:text-[#9AA3A8]">
            <div className="flex items-center gap-2">
              <span className="font-mono-num">
                Showing {filteredRows.length === 0 ? 0 : (safePage - 1) * pageSize + 1}–{Math.min(safePage * pageSize, filteredRows.length)} of {filteredRows.length}
              </span>
              <select
                aria-label="Rows per page"
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value) as 25 | 50 | 100);
                  setCurrentPage(1);
                }}
                className="min-h-9 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2 text-xs font-mono-num"
              >
                <option value={25}>25 / page</option>
                <option value={50}>50 / page</option>
                <option value={100}>100 / page</option>
              </select>
            </div>

            {totalPages > 1 && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="min-h-9 px-2.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-semibold inline-flex items-center gap-1 disabled:opacity-40"
                >
                  <ChevronLeft className="w-3.5 h-3.5" /> Prev
                </button>
                <span className="font-mono-num px-2">
                  {safePage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="min-h-9 px-2.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-semibold inline-flex items-center gap-1 disabled:opacity-40"
                >
                  Next <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </>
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

      {/* Controlled Bulk Lifecycle Action Confirmation Modal */}
      {bulkPrompt && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print"
          role="dialog"
          aria-modal="true"
          aria-label={`Bulk ${bulkPrompt.action} projects`}
        >
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => {
              if (!bulkBusy) setBulkPrompt(null);
            }}
          />
          <form
            onSubmit={submitBulkLifecycle}
            className="relative z-10 w-full max-w-md rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-5 space-y-3 text-xs"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold capitalize">
                Bulk {bulkPrompt.action} ({selectedIds.size} project{selectedIds.size === 1 ? '' : 's'})
              </h3>
              <button
                type="button"
                aria-label="Close bulk action dialog"
                onClick={() => {
                  if (!bulkBusy) setBulkPrompt(null);
                }}
                className="min-h-9 min-w-9 inline-flex items-center justify-center rounded border"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-[#646D72] dark:text-[#9AA3A8]">
              Each project transition is validated against server lifecycle and RBAC rules and logged in the audit trail.
            </p>
            <label className="block space-y-1">
              <span className="font-semibold">Audit reason *</span>
              <textarea
                rows={2}
                required
                minLength={3}
                value={bulkReason}
                onChange={(e) => setBulkReason(e.target.value)}
                placeholder="Document reason or verification source…"
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent p-2.5 text-xs"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => setBulkPrompt(null)}
                className="min-h-10 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={bulkBusy}
                className="min-h-10 px-4 rounded-lg bg-[#E96932] text-[#121619] font-semibold capitalize"
              >
                {bulkBusy ? 'Processing…' : `Execute Bulk ${bulkPrompt.action}`}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Developer: Inline Project Requests Summary when on My Projects tab */}
      {capabilities.isDeveloperMode && devViewTab === 'projects' && (
        <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[#121619] dark:text-[#F4F2EE]">
                My Project Requests
              </h2>
              <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                Submitted ({devClaimCounts.submitted}) · Pending / Docs ({devClaimCounts.pending}) · Approved ({devClaimCounts.approved}) · Rejected ({devClaimCounts.rejected})
              </p>
            </div>
            <button
              type="button"
              onClick={() => setDevViewTab('requests')}
              className="min-h-9 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-semibold hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
            >
              View All Requests ({devClaimCounts.all})
            </button>
          </div>
          {devClaims.length === 0 ? (
            <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
              No project claim or addition requests submitted yet. Use <strong>Claim Project</strong> or <strong>Add Project</strong> above.
            </p>
          ) : (
            <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32] rounded-lg border border-[#E6E3DD] dark:border-[#272E34]">
              {devClaims.slice(0, 5).map((claim) => {
                const badgeClass =
                  claim.status === 'Approved'
                    ? 'bg-[#ECFDF5] text-[#065F46] dark:bg-[#0D281E] dark:text-[#6EE7B7]'
                    : claim.status === 'Rejected'
                      ? 'bg-[#FEF2F2] text-[#991B1B] dark:bg-[#2C1414] dark:text-[#FCA5A5]'
                      : claim.status === 'Documents Requested' || claim.status === 'Needs Correction'
                        ? 'bg-[#FEF3C7] text-[#92400E] dark:bg-[#2E2410] dark:text-[#FDE68A]'
                        : 'bg-[#FFF1EB] text-[#B84514] dark:bg-[#3A2116] dark:text-[#F48A5D]';
                return (
                  <div key={claim.id} className="px-3 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-semibold text-[#121619] dark:text-[#F4F2EE]">{claim.projectName}</span>
                      <span className="text-[#646D72] dark:text-[#9AA3A8]"> · {claim.type} · {claim.note}</span>
                      {claim.adminNote && (
                        <div className="mt-1 text-[11px] text-[#525A5F] dark:text-[#C5CCD0]">
                          <strong>Super Admin Note:</strong> {claim.adminNote}
                        </div>
                      )}
                    </div>
                    <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold shrink-0 ${badgeClass}`}>
                      {claim.status}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Developer: Claim Project Modal */}
      {claimModalOpen && capabilities.isDeveloperMode && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print"
          role="dialog"
          aria-modal="true"
          aria-label="Claim commercial project"
        >
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => {
              if (!claimBusy) setClaimModalOpen(false);
            }}
          />
          <form
            onSubmit={submitDeveloperClaim}
            className="relative z-10 w-full max-w-lg rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-5 space-y-3 text-xs"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Claim Project Association</h3>
              <button
                type="button"
                aria-label="Close claim dialog"
                onClick={() => {
                  if (!claimBusy) setClaimModalOpen(false);
                }}
                className="min-h-9 min-w-9 inline-flex items-center justify-center rounded border border-[#DCD8D0] dark:border-[#2F373D]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-[#646D72] dark:text-[#9AA3A8]">
              Select an existing commercial project and provide authorization details. Once approved by Super Admin, the project is linked to My Projects immediately.
            </p>
            <label className="block space-y-1">
              <span className="font-semibold">Search project</span>
              <input
                type="search"
                placeholder="Type project name or locality (e.g. Gagan Grant Bay)…"
                value={claimQuery}
                onChange={(e) => setClaimQuery(e.target.value)}
                className="w-full min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent px-3 text-xs"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-semibold">Commercial Project *</span>
              <select
                required
                value={claimProjectId || claimableProjects[0]?.id || ''}
                onChange={(e) => setClaimProjectId(e.target.value)}
                className="w-full min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-3 text-xs"
              >
                {claimableProjects.length === 0 ? (
                  <option value="">No matching commercial projects</option>
                ) : (
                  claimableProjects.map((proj) => (
                    <option key={proj.id} value={proj.id}>
                      {proj.officialName} ({proj.locality})
                    </option>
                  ))
                )}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="font-semibold">Request Type</span>
              <select
                value={claimType}
                onChange={(e) => setClaimType(e.target.value as 'Claim' | 'Correction')}
                className="w-full min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-3 text-xs"
              >
                <option value="Claim">Claim Project Association</option>
                <option value="Correction">Request Data Correction</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span className="font-semibold">Verification Note *</span>
              <textarea
                rows={2}
                required
                minLength={3}
                value={claimNote}
                onChange={(e) => setClaimNote(e.target.value)}
                placeholder="State your role, developer authority, or RERA association details…"
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent p-2.5 text-xs"
              />
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <label className="block space-y-1">
                <span className="font-semibold">Document Title (optional)</span>
                <input
                  type="text"
                  value={claimDocLabel}
                  onChange={(e) => setClaimDocLabel(e.target.value)}
                  placeholder="e.g. Authority Letter"
                  className="w-full min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent px-3 text-xs"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-semibold">Document URL (optional)</span>
                <input
                  type="url"
                  value={claimDocUrl}
                  onChange={(e) => setClaimDocUrl(e.target.value)}
                  placeholder="https://…"
                  className="w-full min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent px-3 text-xs"
                />
              </label>
            </div>
            {claimError && (
              <div role="alert" className="rounded-lg bg-[#FEF2F2] dark:bg-[#2C1414] text-[#991B1B] dark:text-[#FCA5A5] px-3 py-2">
                {claimError}
              </div>
            )}
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={claimBusy}
                onClick={() => setClaimModalOpen(false)}
                className="min-h-10 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={claimBusy || claimableProjects.length === 0}
                className="min-h-10 px-4 rounded-lg bg-[#E96932] text-[#121619] font-semibold disabled:opacity-50"
              >
                {claimBusy ? 'Submitting…' : 'Submit Claim'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Developer: Add New Project Modal */}
      {addProjectModalOpen && capabilities.isDeveloperMode && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print"
          role="dialog"
          aria-modal="true"
          aria-label="Add commercial project"
        >
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => {
              if (!addProjBusy) setAddProjectModalOpen(false);
            }}
          />
          <form
            onSubmit={submitAddDeveloperProject}
            className="relative z-10 w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-5 space-y-3 text-xs"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Add Commercial Project</h3>
              <button
                type="button"
                aria-label="Close add project dialog"
                onClick={() => {
                  if (!addProjBusy) setAddProjectModalOpen(false);
                }}
                className="min-h-9 min-w-9 inline-flex items-center justify-center rounded border border-[#DCD8D0] dark:border-[#2F373D]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-[#646D72] dark:text-[#9AA3A8]">
              Submit a new Pune commercial project not yet in the TLC directory. It is saved as a Draft linked to your account and queued for Super Admin approval.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="block space-y-1">
                <span className="font-semibold">Official Project Name *</span>
                <input
                  type="text"
                  required
                  value={newProjName}
                  onChange={(e) => setNewProjName(e.target.value)}
                  placeholder="e.g. Gagan Business Hub"
                  className="w-full min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent px-3 text-xs"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-semibold">Locality *</span>
                <input
                  type="text"
                  required
                  value={newProjLocality}
                  onChange={(e) => setNewProjLocality(e.target.value)}
                  placeholder="e.g. Kharadi"
                  className="w-full min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent px-3 text-xs"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-semibold">Developer / Company</span>
                <input
                  type="text"
                  value={newProjDeveloper}
                  onChange={(e) => setNewProjDeveloper(e.target.value)}
                  placeholder="Developer name"
                  className="w-full min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent px-3 text-xs"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-semibold">Construction Status *</span>
                <select
                  value={newProjStatus}
                  onChange={(e) => setNewProjStatus(e.target.value)}
                  className="w-full min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-3 text-xs"
                >
                  <option value="Ready to Move">Ready to Move</option>
                  <option value="Under Construction">Under Construction</option>
                  <option value="New Launch">New Launch</option>
                </select>
              </label>
              <label className="block space-y-1">
                <span className="font-semibold">Zone</span>
                <input
                  type="text"
                  value={newProjZone}
                  onChange={(e) => setNewProjZone(e.target.value)}
                  placeholder="East Pune / West Pune / CBD"
                  className="w-full min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent px-3 text-xs"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-semibold">MahaRERA Number</span>
                <input
                  type="text"
                  value={newProjRera}
                  onChange={(e) => setNewProjRera(e.target.value)}
                  placeholder="P521000…"
                  className="w-full min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent px-3 text-xs"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-semibold">Area Range</span>
                <input
                  type="text"
                  value={newProjArea}
                  onChange={(e) => setNewProjArea(e.target.value)}
                  placeholder="e.g. 1,000 – 15,000 sq.ft."
                  className="w-full min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent px-3 text-xs"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-semibold">Indicative Price / Rent</span>
                <input
                  type="text"
                  value={newProjPrice}
                  onChange={(e) => setNewProjPrice(e.target.value)}
                  placeholder="e.g. ₹85/sq.ft. lease"
                  className="w-full min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent px-3 text-xs"
                />
              </label>
            </div>
            <label className="block space-y-1">
              <span className="font-semibold">Verification Document URL (optional)</span>
              <input
                type="url"
                value={newProjDocUrl}
                onChange={(e) => setNewProjDocUrl(e.target.value)}
                placeholder="https://…"
                className="w-full min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent px-3 text-xs"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-semibold">Submission Note (optional)</span>
              <textarea
                rows={2}
                value={newProjNote}
                onChange={(e) => setNewProjNote(e.target.value)}
                placeholder="Project highlights or developer contact reference…"
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent p-2.5 text-xs"
              />
            </label>
            {addProjError && (
              <div role="alert" className="rounded-lg bg-[#FEF2F2] dark:bg-[#2C1414] text-[#991B1B] dark:text-[#FCA5A5] px-3 py-2">
                {addProjError}
              </div>
            )}
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={addProjBusy}
                onClick={() => setAddProjectModalOpen(false)}
                className="min-h-10 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={addProjBusy}
                className="min-h-10 px-4 rounded-lg bg-[#E96932] text-[#121619] font-semibold disabled:opacity-50"
              >
                {addProjBusy ? 'Submitting…' : 'Submit New Project'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
