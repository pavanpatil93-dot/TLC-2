import React, { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  ExternalLink,
  LayoutGrid,
  List as ListIcon,
  MapPin,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  DirectoryProject,
  PropertyItem,
  UserRole,
} from '../types/tlc';
import { useTlcStore } from '../store/useTlcStore';
import { ProjectCard } from '../components/ProjectCard';
import { ProjectQuickViewModal } from '../components/ProjectQuickViewModal';
import { AdminProjectManagementWorkspace } from '../components/AdminProjectManagementWorkspace';
import {
  buildPublicDirectoryEntries,
  computeProjectPublicTelemetry,
  isVerifiedPublicDeveloper,
  matchPublicProjectProperties,
  type PublicDirectoryEntry,
} from '../utils/projectDirectoryClassifier';
import { getProjectWorkspaceCapabilities } from '../utils/projectManagementWorkspace';
import { WhatsAppIcon } from '../components/WhatsAppIcon';

interface ProjectDirectoryScreenProps {
  onOpenProperty: (p: PropertyItem) => void;
  onShareProject?: (project: DirectoryProject, verifiedUnitsCount: number) => void;
}

type DirectoryTab = 'available' | 'all-buildings' | 'developers';
type TransactionFilter = 'All' | 'Lease' | 'Sale' | 'Pre-leased';

function normalizeDevName(value?: string | null): string {
  return (value || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

export const ProjectDirectoryScreen: React.FC<ProjectDirectoryScreenProps> = ({
  onOpenProperty,
  onShareProject,
}) => {
  const {
    projects,
    developers,
    properties,
    centralMediaLibrary,
    openProjectPage,
    openPropertyPage,
    setFilter,
    setRoute,
    isStaffSession,
    portalView,
    activeAccount,
  } = useTlcStore();

  const workspaceCapabilities = useMemo(
    () => getProjectWorkspaceCapabilities(activeAccount.role, activeAccount.status, portalView),
    [activeAccount.role, activeAccount.status, portalView]
  );
  const [workspaceMode, setWorkspaceMode] = useState<'management' | 'public'>('management');

  const [tab, setTab] = useState<DirectoryTab>('available');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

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

  // Admin preview modal state (used only inside Admin Project Management preview)
  const [adminPreviewProject, setAdminPreviewProject] = useState<DirectoryProject | null>(null);

  const directoryData = useMemo(
    () => buildPublicDirectoryEntries(projects, properties, centralMediaLibrary, false),
    [projects, properties, centralMediaLibrary]
  );

  // Filter options dynamically derived from eligible commercial buildings (never hardcoded)
  const localityOptions = useMemo(() => {
    const set = new Set<string>();
    for (const entry of directoryData.allCommercialBuildings) {
      if (entry.project.locality?.trim()) set.add(entry.project.locality.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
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

  const verifiedDevelopers = useMemo(() => {
    const eligible = directoryData.allCommercialBuildings;
    return developers
      .filter((dev) => isVerifiedPublicDeveloper(dev, eligible))
      .map((dev) => {
        const key = normalizeDevName(dev.name);
        const matchingProjects = eligible.filter(
          (e) =>
            (e.project.developerId && e.project.developerId === dev.id) ||
            (e.safeDeveloperName && normalizeDevName(e.safeDeveloperName) === key)
        );
        const availableCount = matchingProjects.filter((e) => e.telemetry.totalUnits > 0).length;
        return {
          developer: dev,
          projectCount: matchingProjects.length,
          availableCount,
        };
      })
      .sort((a, b) => b.availableCount - a.availableCount || b.projectCount - a.projectCount || a.developer.name.localeCompare(b.developer.name));
  }, [developers, directoryData.allCommercialBuildings]);

  const filteredDevelopers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return verifiedDevelopers;
    return verifiedDevelopers.filter(({ developer }) =>
      `${developer.name} ${developer.specialization || ''} ${developer.address || ''} ${developer.hqCity || ''}`
        .toLowerCase()
        .includes(q)
    );
  }, [verifiedDevelopers, search]);

  const activeBaseEntries: PublicDirectoryEntry[] =
    tab === 'available'
      ? directoryData.availableProjects
      : directoryData.allCommercialBuildings;

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeBaseEntries.filter((entry) => {
      const { project, telemetry, safeDeveloperName } = entry;

      if (tab === 'available' || availableOnly) {
        if (telemetry.totalUnits <= 0) return false;
      }
      if (verifiedOnly && project.verificationStatus !== 'Developer Verified') {
        return false;
      }
      if (localityFilter && project.locality.trim().toLowerCase() !== localityFilter.toLowerCase()) {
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
      if (q) {
        const hay = [
          project.officialName,
          project.alternateName,
          safeDeveloperName,
          project.locality,
          project.sublocality,
          project.zone,
          project.subcategory,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    activeBaseEntries,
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

  const visibleEntries = useMemo(
    () => filteredEntries.slice(0, visibleCount),
    [filteredEntries, visibleCount]
  );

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

  // Preserve Admin Project Management Workspace seamlessly for staff & verified developers
  if (workspaceCapabilities.canViewWorkspace && workspaceMode === 'management') {
    const commercialProjects = projects.filter((p) => p.division === 'Commercial');
    return (
      <div className="space-y-4">
        <AdminProjectManagementWorkspace
          onOpenPublicPreview={(prj) => setAdminPreviewProject(prj)}
          onSwitchToPublicView={() => {
            setTab('available');
            setWorkspaceMode('public');
          }}
          onOpenDevelopersTab={() => {
            setTab('developers');
            setWorkspaceMode('public');
          }}
        />
        {adminPreviewProject &&
          (() => {
            const allUnits = matchPublicProjectProperties(
              adminPreviewProject,
              properties,
              commercialProjects,
              isStaffSession && portalView === 'admin'
            );
            const telemetry = computeProjectPublicTelemetry(adminPreviewProject, allUnits);
            return (
              <ProjectQuickViewModal
                project={adminPreviewProject}
                units={allUnits}
                stats={{
                  totalUnits: telemetry.totalUnits,
                  leaseCount: telemetry.leaseCount,
                  saleCount: telemetry.saleCount + telemetry.preLeasedCount,
                  verifiedCount: telemetry.verifiedCount,
                  carpetRangeText: telemetry.carpetRangeText,
                  leaseRentRangeText: telemetry.leaseRentRangeText,
                  leaseCarpetRateRangeText: telemetry.leaseCarpetRateRangeText,
                  salePriceRangeText: telemetry.salePriceRangeText,
                }}
                onClose={() => setAdminPreviewProject(null)}
                onOpenFullPage={(prj) => openProjectPage(prj)}
                onOpenUnitQuickView={(unit) => onOpenProperty(unit)}
                onOpenUnitFullPage={(unit) => openPropertyPage(unit)}
                onShareProject={onShareProject}
                onOpenInExplorer={(prj) => {
                  setFilter((f) => ({ ...f, query: prj.officialName }));
                  setRoute('explore');
                }}
              />
            );
          })()}
      </div>
    );
  }

  const totalLiveUnits = directoryData.availableProjects.reduce(
    (sum, item) => sum + item.telemetry.totalUnits,
    0
  );

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Admin Public Preview Banner */}
      {workspaceCapabilities.canViewWorkspace && (
        <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-[#F8F7F4] dark:bg-[#171C20] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-[#444D52] dark:text-[#C5CDD2]">
            Viewing <strong>Public Commercial Projects Directory</strong> ({tab === 'available' ? 'Available Projects' : tab === 'all-buildings' ? 'All Commercial Buildings' : 'Developers'}).
          </span>
          <button
            type="button"
            onClick={() => setWorkspaceMode('management')}
            className="min-h-10 px-3 rounded-lg bg-[#E96932] text-[#121619] font-semibold whitespace-nowrap"
          >
            Back to Project Management Workspace
          </button>
        </div>
      )}

      {/* Editorial Commercial Projects Header */}
      <header className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-widest text-[#B84514] dark:text-[#F48A5D]">
              Pune Commercial Directory
            </p>
            <h1 className="text-xl sm:text-3xl font-bold tracking-tight text-[#202629] dark:text-[#F5F5F2]">
              Commercial Projects &amp; Business Parks
            </h1>
            <p className="text-xs sm:text-sm text-[#646D72] dark:text-[#9AA3A8] max-w-2xl leading-relaxed">
              Verified commercial developments, IT parks, and retail hubs across Pune&apos;s prime corridors — compare available lease, outright sale, and pre-leased inventory or request off-market availability.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-3 sm:flex sm:items-center sm:gap-5 shrink-0 border-t lg:border-t-0 pt-3 lg:pt-0 border-[#F0EDE7] dark:border-[#232A30]">
            <div className="min-w-0">
              <div className="text-lg sm:text-2xl font-bold font-mono-num text-[#202629] dark:text-[#F5F5F2]">
                {directoryData.availableProjects.length}
              </div>
              <div className="text-[10px] sm:text-[11px] leading-tight text-[#646D72] dark:text-[#9AA3A8]">
                With Live Availability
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
            className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#F4F2EE] dark:bg-[#121619] border border-[#E6E3DD] dark:border-[#272E34]"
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
                className={`min-h-11 px-3 sm:px-3.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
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

          <div className="flex items-center gap-2 min-w-0">
            <div className="relative flex-1 lg:w-72 min-w-0">
              <Search
                className="w-4 h-4 text-[#737C82] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Search project, developer or locality"
                placeholder="Search project, developer or locality"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] pl-9 pr-3 text-base sm:text-sm text-[#202629] dark:text-[#F5F5F2] placeholder:text-[#737C82] focus-visible:outline-2 focus-visible:outline-[#E96932]"
              />
            </div>

            {tab !== 'developers' && (
              <>
                <button
                  type="button"
                  onClick={() => setMobileFiltersOpen((v) => !v)}
                  aria-expanded={mobileFiltersOpen}
                  className="lg:hidden inline-flex items-center gap-1.5 min-h-11 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] text-xs font-semibold shrink-0"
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
                    className={`min-h-10 min-w-10 inline-flex items-center justify-center rounded-md transition-colors ${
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
                    className={`min-h-10 min-w-10 inline-flex items-center justify-center rounded-md transition-colors ${
                      viewMode === 'list'
                        ? 'bg-white dark:bg-[#20272C] text-[#202629] dark:text-[#F5F5F2] shadow-xs'
                        : 'text-[#646D72] dark:text-[#9AA3A8]'
                    }`}
                  >
                    <ListIcon className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </>
            )}
          </div>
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
              {tab === 'all-buildings' && (
                <label className="inline-flex items-center gap-2 min-h-9 cursor-pointer text-[#202629] dark:text-[#F5F5F2]">
                  <input
                    type="checkbox"
                    checked={availableOnly}
                    onChange={(e) => setAvailableOnly(e.target.checked)}
                    className="h-4 w-4 accent-[#E96932]"
                  />
                  <span className="font-medium">Available inventory only</span>
                </label>
              )}

              <label className="inline-flex items-center gap-2 min-h-9 cursor-pointer text-[#202629] dark:text-[#F5F5F2]">
                <input
                  type="checkbox"
                  checked={verifiedOnly}
                  onChange={(e) => setVerifiedOnly(e.target.checked)}
                  className="h-4 w-4 accent-[#E96932]"
                />
                <span className="font-medium">Developer verified only</span>
              </label>
            </div>

            <div className="flex items-center gap-3">
              <span role="status" aria-live="polite" className="text-[#646D72] dark:text-[#9AA3A8]">
                <strong className="font-mono-num text-[#202629] dark:text-[#F5F5F2]">
                  {filteredEntries.length}
                </strong>{' '}
                {tab === 'available' ? 'projects with availability' : 'commercial buildings'}
              </span>
              {(search || activeFilterCount > 0) && (
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="inline-flex items-center gap-1 min-h-9 px-2.5 rounded-md font-semibold text-[#B84514] dark:text-[#F48A5D] hover:bg-[#FFF1EB] dark:hover:bg-[#2B201B]"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Reset</span>
                </button>
              )}
            </div>
          </div>
        </section>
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
              {filteredDevelopers.map(({ developer, projectCount, availableCount }) => (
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
                      {availableCount > 0 && (
                        <span className="text-[#B84514] dark:text-[#F48A5D]">
                          {' '}· {availableCount} Live
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      {developer.websiteUrl && /^https:\/\//i.test(developer.websiteUrl) && (
                        <a
                          href={developer.websiteUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 min-h-10 px-2.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-semibold text-[#202629] dark:text-[#F5F5F2] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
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
                            setTab('all-buildings');
                          }}
                          className="min-h-10 px-3 rounded-lg bg-[#E96932] hover:bg-[#D95C25] text-xs font-semibold text-[#121619]"
                        >
                          View Buildings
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
              className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#157A3D] hover:bg-[#116631] px-4 text-xs font-semibold text-white transition-colors"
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
          ) : viewMode === 'grid' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {visibleEntries.map((entry) => (
                <ProjectCard
                  key={entry.project.id}
                  project={entry.project}
                  cardMedia={entry.cardMedia}
                  telemetry={entry.telemetry}
                  safeDeveloperName={entry.safeDeveloperName}
                  safeReraNumber={entry.safeReraNumber}
                  isVerified={entry.isVerifiedBadgeVisible}
                  layout="grid"
                  onViewProperties={() => openProjectToSection(entry.project, 'tlc-project-units')}
                  onRequestInventory={() => openProjectToSection(entry.project, 'tlc-project-enquiry')}
                  onOpenFullPage={() => openProjectPage(entry.project)}
                />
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
    </div>
  );
};
