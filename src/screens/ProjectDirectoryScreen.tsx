import React, { Suspense, useEffect, useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  GitMerge,
  LayoutGrid,
  List as ListIcon,
  Map as MapIcon,
  MapPin,
  Plus,
  Scale,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { DirectoryProject, PropertyItem, UserRole } from '../types/tlc';
import { useTlcStore } from '../store/useTlcStore';
import { ProjectCard, type ProjectCardAdminOverlay } from '../components/ProjectCard';
import { RevealOnScroll, Tilt3DCard } from '../components/ui/MotionPrimitives';
import { PuneCommercialMapView } from '../components/PuneCommercialMapView';
import { buildVaultSafeMapPins } from '../utils/puneMapCoords';
import { isInternalStaffRole } from '../utils/permissions';
import {
  buildPublicDirectoryEntries,
  computeVerifiedDeveloperDirectorySummaries,
  matchesLocalityFilter,
  matchesProjectDirectorySearch,
  normalizeLocalityFilterKey,
  QUICK_PUNE_LOCALITIES,
  type PublicDirectoryEntry,
} from '../utils/projectDirectoryClassifier';
import { WhatsAppIcon } from '../components/WhatsAppIcon';

const LazyProjectFourTabEditDrawer = React.lazy(
  () => import('../components/ProjectFourTabEditDrawer')
);
const LazyDeveloperInviteModal = React.lazy(() =>
  import('../components/DeveloperInviteModal').then((m) => ({ default: m.DeveloperInviteModal }))
);
const LazyProjectCompareDrawer = React.lazy(
  () => import('../components/ProjectCompareDrawer')
);
const LazyDuplicateMergeModal = React.lazy(
  () => import('../components/DuplicateMergeModal')
);

export type AdminProjectQueueFilter =
  | 'all'
  | 'drafts'
  | 'missing-photos'
  | 'flagged'
  | 'needs-rep';

export function canRenderProjectsSuperAdminStrip(
  isAuthenticated: boolean,
  role?: UserRole | null
): boolean {
  if (!isAuthenticated || !role) return false;
  return isInternalStaffRole(role) && role !== UserRole.READ_ONLY;
}

interface ProjectDirectoryScreenProps {
  onOpenProperty?: (p: PropertyItem) => void;
  onShareProject?: (project: DirectoryProject, verifiedUnitsCount: number) => void;
}

type DirectoryTab = 'available' | 'all-buildings' | 'developers';
type TransactionFilter = 'All' | 'Lease' | 'Sale' | 'Pre-leased';

function normalizeDevName(value?: string | null): string {
  return (value || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function isDraftOrHiddenProject(p: DirectoryProject): boolean {
  const pub = p.publicationState || 'Published';
  return (
    pub === 'Draft' ||
    pub === 'Unpublished' ||
    pub === 'Pending Review' ||
    pub === 'Returned for Correction' ||
    pub === 'Archived'
  );
}

function isFlaggedOrDuplicateProject(p: DirectoryProject): boolean {
  return Boolean(
    p.dataQualityFlagged ||
      p.mergedIntoProjectId?.trim() ||
      p.publicationState === 'Returned for Correction'
  );
}

export const ProjectDirectoryScreen: React.FC<ProjectDirectoryScreenProps> = () => {
  const {
    isAuthenticated,
    activeAccount,
    projects,
    developers,
    properties,
    centralMediaLibrary,
    openProjectPage,
    upsertProject,
    startUploadProperty,
  } = useTlcStore();

  const isStaffAdmin = canRenderProjectsSuperAdminStrip(isAuthenticated, activeAccount?.role);
  const [publicViewMode, setPublicViewMode] = useState(false);
  const [adminQueueFilter, setAdminQueueFilter] = useState<AdminProjectQueueFilter>('all');
  const [editingProject, setEditingProject] = useState<DirectoryProject | null>(null);
  const [creatingProject, setCreatingProject] = useState(false);
  const [inviteProject, setInviteProject] = useState<DirectoryProject | null>(null);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [compareDrawerOpen, setCompareDrawerOpen] = useState(false);

  const toggleCompareProject = (projectId: string) => {
    setCompareIds((prev) => {
      if (prev.includes(projectId)) return prev.filter((id) => id !== projectId);
      if (prev.length >= 3) return prev;
      return [...prev, projectId];
    });
  };

  const showAdminControls = isStaffAdmin && !publicViewMode;

  const [tab, setTab] = useState<DirectoryTab>(() => {
    if (typeof window === 'undefined') return 'available';
    const path = window.location.pathname.toLowerCase();
    const paramTab = new URLSearchParams(window.location.search).get('tab');
    let storedTab: string | null = null;
    try {
      storedTab = window.sessionStorage.getItem('tlc.projects.initialTab');
    } catch {
      storedTab = null;
    }
    return path.startsWith('/developers') || paramTab === 'developers' || storedTab === 'developers'
      ? 'developers'
      : 'available';
  });
  useEffect(() => {
    try {
      window.sessionStorage.removeItem('tlc.projects.initialTab');
    } catch {
      /* ignore */
    }
  }, []);
  const [viewMode, setViewMode] = useState<'grid' | 'list' | 'map'>('grid');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [duplicateMergeOpen, setDuplicateMergeOpen] = useState(false);

  // Directory filters
  const [search, setSearch] = useState('');
  const [localityFilter, setLocalityFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [transactionFilter, setTransactionFilter] = useState<TransactionFilter>('All');
  const [statusFilter, setStatusFilter] = useState('');
  const [developerFilter, setDeveloperFilter] = useState('');
  const [availableOnly, setAvailableOnly] = useState(false);
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [visibleCount, setVisibleCount] = useState(48);

  const directoryData = useMemo(
    () => buildPublicDirectoryEntries(projects, properties, centralMediaLibrary, showAdminControls),
    [projects, properties, centralMediaLibrary, showAdminControls]
  );

  // Filter options dynamically derived from eligible commercial buildings (never hardcoded)
  const localityOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const loc of QUICK_PUNE_LOCALITIES) {
      map.set(normalizeLocalityFilterKey(loc), loc);
    }
    for (const entry of directoryData.allCommercialBuildings) {
      const clean = entry.project.locality?.trim();
      if (!clean) continue;
      const key = normalizeLocalityFilterKey(clean);
      if (!map.has(key)) map.set(key, clean);
    }
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
  }, [directoryData.allCommercialBuildings]);

  const categoryOptions = useMemo(() => {
    const set = new Set<string>();
    for (const entry of directoryData.allCommercialBuildings) {
      for (const subtype of entry.telemetry.commercialSubtypes) {
        if (subtype.trim()) set.add(subtype.trim());
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [directoryData.allCommercialBuildings]);

  const constructionStatusOptions = useMemo(() => {
    const set = new Set<string>();
    for (const entry of directoryData.allCommercialBuildings) {
      if (entry.project.constructionStatus?.trim()) {
        set.add(entry.project.constructionStatus.trim());
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [directoryData.allCommercialBuildings]);

  const developerOptions = useMemo(() => {
    const set = new Set<string>();
    for (const entry of directoryData.allCommercialBuildings) {
      if (entry.safeDeveloperName) set.add(entry.safeDeveloperName);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [directoryData.allCommercialBuildings]);

  const verifiedDevelopers = useMemo(
    () =>
      computeVerifiedDeveloperDirectorySummaries(
        developers,
        directoryData.allCommercialBuildings
      ),
    [developers, directoryData.allCommercialBuildings]
  );

  const filteredDevelopers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return verifiedDevelopers;
    return verifiedDevelopers.filter(({ developer }) =>
      `${developer.name} ${developer.specialization || ''} ${developer.address || ''} ${developer.hqCity || ''}`
        .toLowerCase()
        .includes(q)
    );
  }, [verifiedDevelopers, search]);

  const adminQueueCounts = useMemo(() => {
    if (!showAdminControls) {
      return { all: 0, drafts: 0, missingPhotos: 0, flagged: 0, needsRep: 0 };
    }
    const base = directoryData.allCommercialBuildings;
    let drafts = 0;
    let missingPhotos = 0;
    let flagged = 0;
    let needsRep = 0;
    for (const entry of base) {
      if (isDraftOrHiddenProject(entry.project)) drafts++;
      if (!entry.cardMedia.media) missingPhotos++;
      if (isFlaggedOrDuplicateProject(entry.project)) flagged++;
      if (!entry.project.authorizedAccountIds || entry.project.authorizedAccountIds.length === 0) {
        needsRep++;
      }
    }
    return {
      all: base.length,
      drafts,
      missingPhotos,
      flagged,
      needsRep,
    };
  }, [showAdminControls, directoryData.allCommercialBuildings]);

  const activeBaseEntries: PublicDirectoryEntry[] =
    showAdminControls && adminQueueFilter !== 'all'
      ? directoryData.allCommercialBuildings
      : tab === 'available'
        ? directoryData.availableProjects
        : directoryData.allCommercialBuildings;

  const filteredEntries = useMemo(() => {
    return activeBaseEntries.filter((entry) => {
      const { project, telemetry, safeDeveloperName, cardMedia } = entry;

      if (showAdminControls && adminQueueFilter !== 'all') {
        if (adminQueueFilter === 'drafts' && !isDraftOrHiddenProject(project)) return false;
        if (adminQueueFilter === 'missing-photos' && Boolean(cardMedia.media)) return false;
        if (adminQueueFilter === 'flagged' && !isFlaggedOrDuplicateProject(project)) return false;
        if (
          adminQueueFilter === 'needs-rep' &&
          Array.isArray(project.authorizedAccountIds) &&
          project.authorizedAccountIds.length > 0
        ) {
          return false;
        }
      } else if (tab === 'available' || availableOnly) {
        if (telemetry.totalUnits <= 0) return false;
      }
      if (verifiedOnly && project.verificationStatus !== 'Developer Verified') {
        return false;
      }
      if (localityFilter && !matchesLocalityFilter(project.locality, localityFilter)) {
        return false;
      }
      if (
        categoryFilter &&
        !telemetry.commercialSubtypes.some((c) => c.toLowerCase() === categoryFilter.toLowerCase())
      ) {
        return false;
      }
      if (transactionFilter === 'Lease' && telemetry.leaseCount === 0) return false;
      if (transactionFilter === 'Sale' && telemetry.saleCount === 0) return false;
      if (transactionFilter === 'Pre-leased' && telemetry.preLeasedCount === 0) return false;
      if (statusFilter && project.constructionStatus !== statusFilter) return false;
      if (
        developerFilter &&
        (!safeDeveloperName || normalizeDevName(safeDeveloperName) !== normalizeDevName(developerFilter))
      ) {
        return false;
      }
      if (search && !matchesProjectDirectorySearch(entry, search)) {
        return false;
      }
      return true;
    });
  }, [
    activeBaseEntries,
    showAdminControls,
    adminQueueFilter,
    tab,
    availableOnly,
    verifiedOnly,
    localityFilter,
    categoryFilter,
    transactionFilter,
    statusFilter,
    developerFilter,
    search,
  ]);

  const handleQuickAddUnit = (proj: DirectoryProject) => {
    try {
      window.sessionStorage.setItem('tlc_prefill_project_id', proj.id);
    } catch {
      /* ignore */
    }
    startUploadProperty(null);
  };

  const buildCardAdminOverlay = (entry: PublicDirectoryEntry): ProjectCardAdminOverlay | null => {
    const isAssignedDevRep =
      isAuthenticated &&
      activeAccount?.role === UserRole.DEVELOPER &&
      Array.isArray(entry.project.authorizedAccountIds) &&
      entry.project.authorizedAccountIds.includes(activeAccount.id);

    if (!showAdminControls && !isAssignedDevRep) return null;

    let statusBadge: string | null = null;
    if (showAdminControls) {
      const repCount = entry.project.authorizedAccountIds?.length || 0;
      if (isDraftOrHiddenProject(entry.project)) statusBadge = 'Draft';
      else if (isFlaggedOrDuplicateProject(entry.project)) statusBadge = 'Flagged';
      else if (repCount > 0) statusBadge = `${repCount} Rep${repCount > 1 ? 's' : ''}`;
    } else if (isAssignedDevRep) {
      statusBadge = 'Your Project';
    }

    return {
      onEdit: () => {
        setCreatingProject(false);
        setEditingProject(entry.project);
      },
      onAddUnit: () => handleQuickAddUnit(entry.project),
      statusBadge,
    };
  };

  const visibleEntries = useMemo(
    () => filteredEntries.slice(0, visibleCount),
    [filteredEntries, visibleCount]
  );

  const compareEntries = useMemo(() => {
    const byId = new Map(directoryData.allCommercialBuildings.map((e) => [e.project.id, e]));
    return compareIds
      .map((id) => byId.get(id))
      .filter((entry): entry is PublicDirectoryEntry => Boolean(entry));
  }, [directoryData.allCommercialBuildings, compareIds]);

  const activeFilterCount =
    (localityFilter ? 1 : 0) +
    (categoryFilter ? 1 : 0) +
    (transactionFilter !== 'All' ? 1 : 0) +
    (statusFilter ? 1 : 0) +
    (developerFilter ? 1 : 0) +
    (availableOnly ? 1 : 0) +
    (verifiedOnly ? 1 : 0);

  const clearAllFilters = () => {
    setSearch('');
    setLocalityFilter('');
    setCategoryFilter('');
    setTransactionFilter('All');
    setStatusFilter('');
    setDeveloperFilter('');
    setAvailableOnly(false);
    setVerifiedOnly(false);
    setVisibleCount(48);
  };

  useEffect(() => {
    setVisibleCount(48);
  }, [tab, localityFilter, categoryFilter, transactionFilter, statusFilter, developerFilter, availableOnly, verifiedOnly, search]);

  const openProjectToSection = (project: DirectoryProject, hash?: 'tlc-project-units' | 'tlc-project-enquiry') => {
    openProjectPage(project);
    if (hash && typeof window !== 'undefined') {
      window.setTimeout(() => {
        window.location.hash = hash;
        document.getElementById(hash)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    }
  };

  const handleQuickLocalityClick = (locality: string) => {
    const isSame = normalizeLocalityFilterKey(localityFilter) === normalizeLocalityFilterKey(locality);
    setLocalityFilter(isSame ? '' : locality);
    if (tab === 'developers') {
      setTab('available');
    }
  };

  const totalLiveUnits = directoryData.availableProjects.reduce(
    (sum, item) => sum + item.telemetry.totalUnits,
    0
  );

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Editorial Commercial Projects Header */}
      <header className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-widest text-[#B84514] dark:text-[#F48A5D]">
              Pune Commercial Directory
            </p>
            <h1 className="text-xl sm:text-3xl font-bold tracking-tight text-[#202629] dark:text-[#F5F5F2]">
              Commercial Projects in Pune
            </h1>
            <p className="text-xs sm:text-sm text-[#646D72] dark:text-[#9AA3A8] max-w-2xl leading-relaxed">
              Discover verified commercial buildings and live availability
            </p>
          </div>

          <div className="grid grid-cols-3 gap-3 sm:flex sm:items-center sm:gap-5 shrink-0 border-t lg:border-t-0 pt-3 lg:pt-0 border-[#F0EDE7] dark:border-[#232A30]">
            <div className="min-w-0">
              <div className="text-lg sm:text-2xl font-bold font-mono-num text-[#202629] dark:text-[#F5F5F2]">
                {directoryData.availableProjects.length}
              </div>
              <div className="text-[10px] sm:text-[11px] leading-tight text-[#646D72] dark:text-[#9AA3A8]">
                Available Projects
              </div>
            </div>
            <div className="hidden sm:block h-7 w-px bg-[#E6E3DD] dark:bg-[#272E34]" aria-hidden="true" />
            <div className="min-w-0 border-l sm:border-l-0 border-[#ECE9E3] dark:border-[#252C32] pl-3 sm:pl-0">
              <div className="text-lg sm:text-2xl font-bold font-mono-num text-[#202629] dark:text-[#F5F5F2]">
                {directoryData.allCommercialBuildings.length}
              </div>
              <div className="text-[10px] sm:text-[11px] leading-tight text-[#646D72] dark:text-[#9AA3A8]">
                Commercial Buildings
              </div>
            </div>
            <div className="hidden sm:block h-7 w-px bg-[#E6E3DD] dark:bg-[#272E34]" aria-hidden="true" />
            <div className="min-w-0 border-l sm:border-l-0 border-[#ECE9E3] dark:border-[#252C32] pl-3 sm:pl-0">
              <div className="text-lg sm:text-2xl font-bold font-mono-num text-[#B84514] dark:text-[#F48A5D]">
                {totalLiveUnits}
              </div>
              <div className="text-[10px] sm:text-[11px] leading-tight text-[#646D72] dark:text-[#9AA3A8]">
                Verified Units
              </div>
            </div>
          </div>
        </div>

        {/* Navigation Tabs + Search Bar + View Toggle */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-2 border-t border-[#F0EDE7] dark:border-[#232A30]">
          <nav
            aria-label="Project directory sections"
            className="flex items-center gap-1 p-1 rounded-lg bg-[#F4F2EE] dark:bg-[#121619] border border-[#E6E3DD] dark:border-[#272E34] overflow-x-auto max-w-full"
          >
            {(
              [
                {
                  id: 'available',
                  label: 'Available Projects',
                  count: directoryData.availableProjects.length,
                },
                {
                  id: 'all-buildings',
                  label: 'All Commercial Buildings',
                  count: directoryData.allCommercialBuildings.length,
                },
                {
                  id: 'developers',
                  label: 'Developers',
                  count: verifiedDevelopers.length,
                },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={tab === item.id}
                onClick={() => setTab(item.id)}
                className={`min-h-11 px-3 sm:px-3.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  tab === item.id
                    ? 'bg-white dark:bg-[#20272C] text-[#202629] dark:text-[#F5F5F2] shadow-xs'
                    : 'text-[#646D72] dark:text-[#9AA3A8] hover:text-[#202629] dark:hover:text-[#F5F5F2]'
                }`}
              >
                {item.label}{' '}
                <span className="font-mono-num opacity-80">({item.count})</span>
              </button>
            ))}
          </nav>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2 min-w-0">
            <div className="relative flex-1 lg:w-[348px] min-w-0">
              <Search
                className="w-4 h-4 text-[#737C82] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Search project, developer, locality or RERA number"
                placeholder="Search project, developer, locality, RERA"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] pl-9 pr-3 text-base sm:text-sm text-[#202629] dark:text-[#F5F5F2] placeholder:text-[#737C82] focus-visible:outline-2 focus-visible:outline-[#E96932]"
              />
            </div>

            {tab !== 'developers' && (
              <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setMobileFiltersOpen((v) => !v)}
                  aria-expanded={mobileFiltersOpen}
                  className="lg:hidden inline-flex items-center gap-1.5 min-h-11 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] text-xs font-semibold shrink-0 whitespace-nowrap"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
                </button>

                <div
                  role="group"
                  aria-label="Directory layout"
                  className="inline-flex items-center p-0.5 rounded-lg bg-[#F4F2EE] dark:bg-[#121619] border border-[#E6E3DD] dark:border-[#272E34] shrink-0"
                >
                  <button
                    type="button"
                    aria-label="Grid view"
                    aria-pressed={viewMode === 'grid'}
                    onClick={() => setViewMode('grid')}
                    className={`min-h-11 min-w-11 inline-flex items-center justify-center rounded-md transition-colors ${
                      viewMode === 'grid'
                        ? 'bg-white dark:bg-[#20272C] text-[#202629] dark:text-[#F5F5F2] shadow-xs'
                        : 'text-[#646D72] dark:text-[#9AA3A8]'
                    }`}
                  >
                    <LayoutGrid className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label="List view"
                    aria-pressed={viewMode === 'list'}
                    onClick={() => setViewMode('list')}
                    className={`min-h-11 min-w-11 inline-flex items-center justify-center rounded-md transition-colors ${
                      viewMode === 'list'
                        ? 'bg-white dark:bg-[#20272C] text-[#202629] dark:text-[#F5F5F2] shadow-xs'
                        : 'text-[#646D72] dark:text-[#9AA3A8]'
                    }`}
                  >
                    <ListIcon className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label="Map view"
                    aria-pressed={viewMode === 'map'}
                    onClick={() => setViewMode('map')}
                    className={`min-h-11 px-2.5 inline-flex items-center justify-center gap-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                      viewMode === 'map'
                        ? 'bg-[#0F1115] text-[#D4AF37] shadow-xs'
                        : 'text-[#646D72] dark:text-[#9AA3A8]'
                    }`}
                  >
                    <MapIcon className="w-4 h-4" aria-hidden="true" />
                    <span className="hidden sm:inline">Map</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Contextual Super Admin Top Strip (strictly Staff-only; hidden completely for public/brokers/dev-reps) */}
        {isStaffAdmin && (
          <div
            data-superadmin-projects-strip="true"
            className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#F0EDE7] dark:border-[#232A30]"
          >
            {!publicViewMode ? (
              <div className="flex items-center gap-1.5 overflow-x-auto max-w-full pb-0.5">
                {(
                  [
                    ['all', `All (${adminQueueCounts.all})`],
                    ['drafts', `Drafts / Hidden (${adminQueueCounts.drafts})`],
                    ['missing-photos', `Missing Photos (${adminQueueCounts.missingPhotos})`],
                    ['flagged', `Flagged / Duplicates (${adminQueueCounts.flagged})`],
                    ['needs-rep', `Needs Rep (${adminQueueCounts.needsRep})`],
                  ] as const
                ).map(([qid, label]) => {
                  const active = adminQueueFilter === qid;
                  return (
                    <button
                      key={qid}
                      type="button"
                      onClick={() => {
                        setAdminQueueFilter(qid);
                        if (tab === 'developers') setTab('all-buildings');
                      }}
                      className={`h-9 px-3 rounded-lg border text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                        active
                          ? 'bg-[#202629] text-white border-[#202629] dark:bg-[#F5F5F2] dark:text-[#121619]'
                          : 'bg-[#FAF9F6] dark:bg-[#121619] text-[#4E565B] dark:text-[#C5CCD0] border-[#DCD8D0] dark:border-[#2F373D]'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            ) : (
              <span className="text-[11px] font-semibold text-[#646D72] dark:text-[#9AA3A8]">
                Client Meeting Mode · Internal admin badges &amp; drafts hidden
              </span>
            )}

            <div className="flex items-center gap-2 shrink-0 ml-auto">
              {!publicViewMode && (
                <>
                  <button
                    type="button"
                    onClick={() => setDuplicateMergeOpen(true)}
                    className="h-9 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] hover:bg-[#FAF9F6] text-[#202629] dark:text-[#F5F5F2] text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                  >
                    <GitMerge className="w-3.5 h-3.5 text-[#E96932]" />
                    <span className="hidden sm:inline">Merge Duplicates</span>
                    <span className="sm:hidden">Dupes</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingProject(null);
                      setCreatingProject(true);
                    }}
                    className="h-9 px-3 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-white text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>+ Add Project</span>
                  </button>
                </>
              )}
              <button
                type="button"
                role="switch"
                aria-checked={publicViewMode}
                onClick={() => {
                  setPublicViewMode((v) => !v);
                  setAdminQueueFilter('all');
                }}
                className={`h-9 px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                  publicViewMode
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-white dark:bg-[#171C20] text-[#202629] dark:text-[#F5F5F2] border-[#DCD8D0] dark:border-[#2F373D]'
                }`}
              >
                {publicViewMode ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                <span>Public View</span>
              </button>
            </div>
          </div>
        )}

        {/* Quick Locality Filters */}
        <div
          role="group"
          aria-label="Popular Pune commercial corridors"
          className="flex flex-wrap items-center gap-2 pt-1"
        >
          <span className="text-[11px] font-medium text-[#646D72] dark:text-[#9AA3A8] mr-1">
            Key Micro-Markets:
          </span>
          {QUICK_PUNE_LOCALITIES.map((loc) => {
            const active =
              normalizeLocalityFilterKey(localityFilter) === normalizeLocalityFilterKey(loc);
            return (
              <button
                key={loc}
                type="button"
                aria-pressed={active}
                onClick={() => handleQuickLocalityClick(loc)}
                className={`min-h-11 px-3 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-[#E96932] bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]'
                    : 'border-[#DCD8D0] dark:border-[#2F373D] bg-[#FAF9F6] dark:bg-[#121619] text-[#202629] dark:text-[#F5F5F2] hover:border-[#B84514]'
                }`}
              >
                {loc}
              </button>
            );
          })}
        </div>
      </header>

      {/* Filter Bar for Projects Tabs */}
      {tab !== 'developers' && (
        <section
          aria-label="Project directory filters"
          className={`rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3.5 sm:p-4 space-y-3 ${
            mobileFiltersOpen ? 'block' : 'hidden lg:block'
          }`}
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            <label className="block space-y-1 text-[11px] font-medium text-[#646D72] dark:text-[#9AA3A8]">
              <span>Locality</span>
              <select
                aria-label="Filter by locality"
                value={localityFilter}
                onChange={(e) => setLocalityFilter(e.target.value)}
                className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 text-sm text-[#202629] dark:text-[#F5F5F2]"
              >
                <option value="">All Pune Localities</option>
                {localityOptions.map((loc) => (
                  <option key={loc} value={loc}>
                    {loc}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1 text-[11px] font-medium text-[#646D72] dark:text-[#9AA3A8]">
              <span>Commercial Category</span>
              <select
                aria-label="Filter by commercial property category"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 text-sm text-[#202629] dark:text-[#F5F5F2]"
              >
                <option value="">All Categories</option>
                {categoryOptions.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1 text-[11px] font-medium text-[#646D72] dark:text-[#9AA3A8]">
              <span>Transaction Type</span>
              <select
                aria-label="Filter by transaction type"
                value={transactionFilter}
                onChange={(e) => setTransactionFilter(e.target.value as TransactionFilter)}
                className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 text-sm text-[#202629] dark:text-[#F5F5F2]"
              >
                <option value="All">All Transactions</option>
                <option value="Lease">Lease</option>
                <option value="Sale">Sale</option>
                <option value="Pre-leased">Pre-leased</option>
              </select>
            </label>

            <label className="block space-y-1 text-[11px] font-medium text-[#646D72] dark:text-[#9AA3A8]">
              <span>Construction Status</span>
              <select
                aria-label="Filter by construction status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 text-sm text-[#202629] dark:text-[#F5F5F2]"
              >
                <option value="">All Statuses</option>
                {constructionStatusOptions.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1 text-[11px] font-medium text-[#646D72] dark:text-[#9AA3A8]">
              <span>Developer</span>
              <select
                aria-label="Filter by developer"
                value={developerFilter}
                onChange={(e) => setDeveloperFilter(e.target.value)}
                className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 text-sm text-[#202629] dark:text-[#F5F5F2]"
              >
                <option value="">All Verified Developers</option>
                {developerOptions.map((dev) => (
                  <option key={dev} value={dev}>
                    {dev}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#F0EDE7] dark:border-[#232A30] text-xs">
            <div className="flex flex-wrap items-center gap-4">
              <label className="inline-flex items-center gap-2 min-h-11 cursor-pointer text-[#202629] dark:text-[#F5F5F2]">
                <input
                  type="checkbox"
                  checked={tab === 'available' || availableOnly}
                  onChange={(e) => {
                    if (tab === 'available' && !e.target.checked) {
                      setTab('all-buildings');
                      setAvailableOnly(false);
                    } else {
                      setAvailableOnly(e.target.checked);
                    }
                  }}
                  className="h-4 w-4 accent-[#E96932]"
                />
                <span className="font-medium">Available inventory only</span>
              </label>

              <label className="inline-flex items-center gap-2 min-h-11 cursor-pointer text-[#202629] dark:text-[#F5F5F2]">
                <input
                  type="checkbox"
                  checked={verifiedOnly}
                  onChange={(e) => setVerifiedOnly(e.target.checked)}
                  className="h-4 w-4 accent-[#E96932]"
                />
                <span className="font-medium">Verified projects only</span>
              </label>
            </div>

            <div className="flex items-center gap-3">
              <span role="status" aria-live="polite" className="text-[#646D72] dark:text-[#9AA3A8]">
                <strong className="font-mono-num text-[#202629] dark:text-[#F5F5F2]">
                  {filteredEntries.length}
                </strong>{' '}
                {tab === 'available' || availableOnly ? 'available projects' : 'commercial buildings'}
              </span>
              {(search || activeFilterCount > 0) && (
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="inline-flex items-center gap-1 min-h-11 px-3 rounded-lg font-semibold text-[#B84514] dark:text-[#F48A5D] hover:bg-[#FFF1EB] dark:hover:bg-[#2B201B] whitespace-nowrap"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Reset</span>
                </button>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Mobile Result Status & Quick Reset (visible when filter panel is collapsed) */}
      {tab !== 'developers' && (
        <div className="lg:hidden flex items-center justify-between gap-2 px-1 text-xs">
          <span role="status" aria-live="polite" className="text-[#646D72] dark:text-[#9AA3A8]">
            <strong className="font-mono-num text-[#202629] dark:text-[#F5F5F2]">
              {filteredEntries.length}
            </strong>{' '}
            {tab === 'available' || availableOnly ? 'available projects' : 'commercial buildings'}
          </span>
          {(search || activeFilterCount > 0) && (
            <button
              type="button"
              onClick={clearAllFilters}
              className="inline-flex items-center gap-1 min-h-11 px-3 rounded-lg font-semibold text-[#B84514] dark:text-[#F48A5D] hover:bg-[#FFF1EB] dark:hover:bg-[#2B201B] whitespace-nowrap"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Reset</span>
            </button>
          )}
        </div>
      )}

      {/* Main Tab Content */}
      {tab === 'developers' ? (
        <div className="space-y-4">
          {filteredDevelopers.length === 0 ? (
            <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-8 text-center space-y-2">
              <Building2 className="w-7 h-7 text-[#E96932] mx-auto" aria-hidden="true" />
              <h2 className="text-base font-bold text-[#202629] dark:text-[#F5F5F2]">
                No matching commercial developers
              </h2>
              <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                Try a different developer name or clear the search query.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredDevelopers.map(({ developer, projectCount, availableCount, unitCount }) => (
                <article
                  key={developer.id}
                  className="flex flex-col justify-between rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 space-y-3"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-mono-num text-[#646D72] dark:text-[#9AA3A8]">
                        {developer.hqCity || 'Pune'}
                      </span>
                      <span className="inline-flex items-center gap-1 font-semibold text-[#15803D] dark:text-[#4ADE80]">
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{developer.verificationStatus}</span>
                      </span>
                    </div>

                    <h2 className="text-base font-bold text-[#202629] dark:text-[#F5F5F2]">
                      {developer.name}
                    </h2>
                    {developer.specialization && (
                      <p className="text-xs text-[#525A5F] dark:text-[#A5AEB4] leading-relaxed">
                        {developer.specialization}
                      </p>
                    )}
                    {developer.address && (
                      <p className="text-[11px] text-[#646D72] dark:text-[#9AA3A8] flex items-start gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-[#E96932] shrink-0 mt-0.5" aria-hidden="true" />
                        <span>{developer.address}</span>
                      </p>
                    )}
                  </div>

                  <div className="pt-3 border-t border-[#F0EDE7] dark:border-[#232A30] flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-medium text-[#525A5F] dark:text-[#B4BDC2]">
                      <span className="font-mono-num font-bold text-[#202629] dark:text-[#F5F5F2]">
                        {projectCount}
                      </span>{' '}
                      Project{projectCount === 1 ? '' : 's'}
                      {unitCount > 0 ? (
                        <span className="text-[#B84514] dark:text-[#F48A5D]">
                          {' '}·{' '}
                          <span className="font-mono-num font-bold">{unitCount}</span> Live Unit
                          {unitCount === 1 ? '' : 's'}
                          {availableCount > 0 ? ` (${availableCount} Active)` : ''}
                        </span>
                      ) : null}
                    </div>

                    <div className="flex items-center gap-2">
                      {developer.websiteUrl && /^https:\/\//i.test(developer.websiteUrl) && (
                        <a
                          href={developer.websiteUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 min-h-11 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-semibold text-[#202629] dark:text-[#F5F5F2] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] whitespace-nowrap"
                        >
                          <span>Website</span>
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </a>
                      )}
                      {projectCount > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setDeveloperFilter(developer.name);
                            setTab(availableCount > 0 ? 'available' : 'all-buildings');
                          }}
                          className="min-h-11 px-3 rounded-lg bg-[#E96932] hover:bg-[#D95C25] text-xs font-semibold text-[#121619] whitespace-nowrap"
                        >
                          {availableCount > 0 ? 'View Projects' : 'View Buildings'}
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}

          <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-5">
            <div className="space-y-1 max-w-xl">
              <h2 className="text-base font-bold text-[#202629] dark:text-[#F5F5F2]">
                Partner with The Leasing Company
              </h2>
              <p className="text-xs text-[#646D72] dark:text-[#9AA3A8] leading-relaxed">
                Commercial developers can showcase verified Pune business parks, mandate leasing inventory, and coordinate institutional inspections with TLC.
              </p>
            </div>
            <a
              href={`https://wa.me/919766880099?text=${encodeURIComponent(
                'Hi TLC, I would like to discuss a commercial developer partnership.\nDeveloper / Company: \nProject: \nLocation: \nContact person: '
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#157A3D] hover:bg-[#116631] px-4 text-xs font-semibold text-white transition-colors whitespace-nowrap"
            >
              <WhatsAppIcon className="w-4 h-4" />
              <span>Discuss Partnership on WhatsApp</span>
            </a>
          </section>
        </div>
      ) : (
        <div className="space-y-4">
          {tab === 'all-buildings' && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-[#646D72] dark:text-[#9AA3A8]">
              <span>
                Showing all verified commercial buildings across Pune, including landmark towers without live listed units for custom sourcing.
              </span>
            </div>
          )}

          {filteredEntries.length === 0 ? (
            <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-8 text-center space-y-3">
              <Building2 className="w-8 h-8 text-[#E96932] mx-auto" aria-hidden="true" />
              <h2 className="text-base font-bold text-[#202629] dark:text-[#F5F5F2]">
                {directoryData.allCommercialBuildings.length === 0
                  ? 'Commercial project directory loading'
                  : 'No matching commercial projects'}
              </h2>
              <p className="text-xs text-[#646D72] dark:text-[#9AA3A8] max-w-md mx-auto">
                {tab === 'available' && directoryData.allCommercialBuildings.length > 0
                  ? 'Try switching to All Commercial Buildings or clearing your locality, category, or transaction filters.'
                  : 'Adjust your search query or reset filters to explore all verified commercial buildings in Pune.'}
              </p>
              <div className="flex flex-wrap justify-center gap-2 pt-1">
                {(search || activeFilterCount > 0) && (
                  <button
                    type="button"
                    onClick={clearAllFilters}
                    className="min-h-11 px-4 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-semibold text-[#202629] dark:text-[#F5F5F2]"
                  >
                    Reset Filters
                  </button>
                )}
                {tab === 'available' && directoryData.allCommercialBuildings.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setTab('all-buildings')}
                    className="min-h-11 px-4 rounded-lg bg-[#E96932] text-xs font-semibold text-[#121619]"
                  >
                    Browse All Commercial Buildings ({directoryData.allCommercialBuildings.length})
                  </button>
                )}
              </div>
            </div>
          ) : viewMode === 'map' ? (
            <PuneCommercialMapView
              pins={buildVaultSafeMapPins(
                visibleEntries.map((entry) => {
                  const p = entry.project;
                  const slug = p.canonicalSlug || p.id;
                  const imgUrl =
                    (entry.cardMedia as { primaryUrl?: string | null; url?: string | null } | null)?.primaryUrl ??
                    (entry.cardMedia as { primaryUrl?: string | null; url?: string | null } | null)?.url ??
                    null;
                  const count = entry.telemetry?.verifiedCount ?? 0;
                  return {
                    id: p.id,
                    title: p.officialName,
                    locality: p.locality || 'Pune',
                    lat: (p as { latitude?: number | null; lat?: number | null }).latitude ?? (p as { lat?: number | null }).lat ?? null,
                    lng: (p as { longitude?: number | null; lng?: number | null }).longitude ?? (p as { lng?: number | null }).lng ?? null,
                    badge: (p as { buildingGrade?: string }).buildingGrade || p.subcategory || p.category || 'Commercial Building',
                    priceLabel: count > 0 ? `${count} Live ${count === 1 ? 'Unit' : 'Units'}` : 'On Request',
                    areaLabel: p.constructionStatus || p.locality || 'Pune',
                    href: `/projects/${encodeURIComponent(slug)}`,
                    imageUrl: typeof imgUrl === 'string' ? imgUrl : null,
                  };
                })
              )}
              emptyLabel="No matching commercial buildings to display on the map."
            />
          ) : viewMode === 'grid' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {visibleEntries.map((entry, idx) => (
                <RevealOnScroll key={entry.project.id} delayMs={Math.min(idx % 6, 5) * 45}>
                  <Tilt3DCard className="rounded-2xl tlc-img-zoom">
                    <ProjectCard
                      project={entry.project}
                      cardMedia={entry.cardMedia}
                      telemetry={entry.telemetry}
                      safeDeveloperName={entry.safeDeveloperName}
                      safeReraNumber={entry.safeReraNumber}
                      isVerified={entry.isVerifiedBadgeVisible}
                      layout="grid"
                      adminOverlay={buildCardAdminOverlay(entry)}
                      compareSelected={compareIds.includes(entry.project.id)}
                      compareDisabled={compareIds.length >= 3}
                      onToggleCompare={() => toggleCompareProject(entry.project.id)}
                      onViewProperties={() => openProjectToSection(entry.project, 'tlc-project-units')}
                      onRequestInventory={() => openProjectToSection(entry.project, 'tlc-project-enquiry')}
                      onOpenFullPage={() => openProjectPage(entry.project)}
                    />
                  </Tilt3DCard>
                </RevealOnScroll>
              ))}
            </div>
          ) : (
            <div className="space-y-3">
              {visibleEntries.map((entry) => (
                <ProjectCard
                  key={entry.project.id}
                  project={entry.project}
                  cardMedia={entry.cardMedia}
                  telemetry={entry.telemetry}
                  safeDeveloperName={entry.safeDeveloperName}
                  safeReraNumber={entry.safeReraNumber}
                  isVerified={entry.isVerifiedBadgeVisible}
                  layout="list"
                  adminOverlay={buildCardAdminOverlay(entry)}
                  compareSelected={compareIds.includes(entry.project.id)}
                  compareDisabled={compareIds.length >= 3}
                  onToggleCompare={() => toggleCompareProject(entry.project.id)}
                  onViewProperties={() => openProjectToSection(entry.project, 'tlc-project-units')}
                  onRequestInventory={() => openProjectToSection(entry.project, 'tlc-project-enquiry')}
                  onOpenFullPage={() => openProjectPage(entry.project)}
                />
              ))}
            </div>
          )}

          {filteredEntries.length > visibleEntries.length && (
            <div className="flex flex-col sm:flex-row items-center justify-between gap-2 pt-2 text-xs text-[#646D72] dark:text-[#9AA3A8]">
              <span>
                Showing{' '}
                <strong className="font-mono-num text-[#202629] dark:text-[#F5F5F2]">
                  {visibleEntries.length}
                </strong>{' '}
                of{' '}
                <strong className="font-mono-num text-[#202629] dark:text-[#F5F5F2]">
                  {filteredEntries.length}
                </strong>{' '}
                verified projects
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setVisibleCount((c) => c + 48)}
                  className="min-h-11 px-4 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] font-semibold text-[#202629] dark:text-[#F5F5F2] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
                >
                  Load More
                </button>
                <button
                  type="button"
                  onClick={() => setVisibleCount(filteredEntries.length)}
                  className="min-h-11 px-3.5 rounded-lg bg-[#202629] dark:bg-[#F5F5F2] text-white dark:text-[#121619] font-semibold"
                >
                  Show All ({filteredEntries.length})
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {(editingProject || creatingProject) && (
        <Suspense fallback={null}>
          <LazyProjectFourTabEditDrawer
            project={editingProject}
            isCreateMode={creatingProject}
            isStaff={isStaffAdmin}
            isSuperAdmin={activeAccount?.role === UserRole.SUPER_ADMIN}
            isDeveloperRep={!isStaffAdmin && activeAccount?.role === UserRole.DEVELOPER}
            allProjects={projects}
            existingMedia={
              editingProject
                ? centralMediaLibrary.filter((m) => m.projectId === editingProject.id)
                : []
            }
            onClose={() => {
              setEditingProject(null);
              setCreatingProject(false);
            }}
            onSaved={(saved) => {
              upsertProject(saved);
              setEditingProject(null);
              setCreatingProject(false);
            }}
            onOpenInviteRep={(proj) => setInviteProject(proj)}
          />
        </Suspense>
      )}

      {compareEntries.length > 0 && (
        <div
          data-compare-floating-pill="true"
          className="fixed bottom-20 lg:bottom-5 left-1/2 -translate-x-1/2 z-40 flex items-center gap-2 rounded-full bg-[#202629] dark:bg-[#F5F5F2] text-white dark:text-[#121619] px-3.5 py-2 shadow-xl border border-white/15 text-xs print:hidden max-w-[94vw]"
        >
          <Scale className="w-4 h-4 text-[#E96932] shrink-0" aria-hidden="true" />
          <span className="font-semibold whitespace-nowrap truncate">
            {compareEntries.length >= 2
              ? `${compareEntries.length} selected`
              : 'Pick 1 more (1/3)'}
          </span>
          {compareEntries.length >= 2 && (
            <button
              type="button"
              onClick={() => setCompareDrawerOpen(true)}
              className="h-8 px-3 rounded-full bg-[#E96932] hover:bg-[#D85A24] text-white font-bold whitespace-nowrap shrink-0"
            >
              Compare ({compareEntries.length}/3) →
            </button>
          )}
          <button
            type="button"
            aria-label="Clear compare selection"
            onClick={() => {
              setCompareIds([]);
              setCompareDrawerOpen(false);
            }}
            className="h-7 w-7 rounded-full hover:bg-white/15 dark:hover:bg-black/10 inline-flex items-center justify-center shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {compareDrawerOpen && (
        <Suspense fallback={null}>
          <LazyProjectCompareDrawer
            entries={compareEntries}
            onClose={() => setCompareDrawerOpen(false)}
            onRemove={(id) =>
              setCompareIds((prev) => {
                const next = prev.filter((item) => item !== id);
                if (next.length < 2) setCompareDrawerOpen(false);
                return next;
              })
            }
            onClear={() => {
              setCompareIds([]);
              setCompareDrawerOpen(false);
            }}
            onOpenProject={(proj) => openProjectPage(proj)}
          />
        </Suspense>
      )}

      {inviteProject && (
        <Suspense fallback={null}>
          <LazyDeveloperInviteModal
            project={{
              id: inviteProject.id,
              officialName: inviteProject.officialName,
              locality: inviteProject.locality,
              developerName: inviteProject.developerName,
            }}
            onClose={() => setInviteProject(null)}
          />
        </Suspense>
      )}

      {duplicateMergeOpen && (
        <Suspense fallback={null}>
          <LazyDuplicateMergeModal
            open={duplicateMergeOpen}
            onClose={() => setDuplicateMergeOpen(false)}
          />
        </Suspense>
      )}
    </div>
  );
};
