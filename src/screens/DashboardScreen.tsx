import React, { useDeferredValue, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Building2,
  Store,
  ShoppingBag,
  MapPin,
  SlidersHorizontal,
  Calculator,
  ClipboardList,
  PhoneCall,
  RotateCcw,
  Search,
  Sparkles,
  Upload,
  Users,
} from 'lucide-react';
import {
  ArchiveStatus,
  AreaRateBasis,
  AvailabilityStatus,
  FurnishingType,
  InventoryTab,
  PropertyItem,
  VerificationAgeState,
  VerificationStatus,
} from '../types/tlc';
import {
  formatIndianCurrency,
  formatNumber,
  getVerificationAgeState,
  isClosedOrArchived,
  isRentalTab,
  isStrictlyLive,
  primaryAmountForProperty,
} from '../utils/calculations';
import {
  AREA_PRESETS,
  CANONICAL_PUNE_LOCATIONS,
  LEASE_BUDGET_PRESETS,
  SALE_BUDGET_PRESETS,
  classifyLocationMatch,
} from '../utils/matching';
import { useTlcStore } from '../store/useTlcStore';
import { PropertyCard } from '../components/PropertyCard';
import { WhatsAppIcon } from '../components/WhatsAppIcon';
import { matchProjectForProperty, resolveProjectPageMedia } from '../utils/projectMedia';

const HOME_BATCH_SIZE = 12;

function PublicProjectPhoto({ url, name }: { url?: string; name: string }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const visible = Boolean(url && failedUrl !== url);
  return <span className="relative block w-full aspect-[16/9] overflow-hidden bg-[#F4F2EE] dark:bg-[#121619]">
    {visible ? <img src={url} alt={name + ' · approved project photo'} loading="lazy" decoding="async" referrerPolicy="no-referrer" className="h-full w-full object-cover" onError={() => setFailedUrl(url || null)}/> : <span className="flex h-full items-center justify-center gap-2 text-[#646D72] dark:text-[#9AA3A8] text-xs"><Building2 className="w-6 h-6" aria-hidden="true"/>Project photo unavailable</span>}
    {visible && <span className="absolute bottom-2 left-2 rounded bg-black/75 px-2 py-1 text-[10px] font-medium text-white">Project photo</span>}
  </span>;
}

interface DashboardScreenProps {
  onOpenProperty: (p: PropertyItem) => void;
  onShareProperties: (properties: PropertyItem[]) => void;
}

const PRIORITY_LOCATIONS = [
  'Kharadi',
  'Viman Nagar',
  'Mundhwa',
  'Keshav Nagar',
  'Wagholi',
  'Wadgaon Sheri',
  'Kalyani Nagar',
  'Koregaon Park',
  'Hadapsar',
  'Magarpatta',
  'Yerawada',
  'Baner',
  'PCMC',
];

export const DashboardScreen: React.FC<DashboardScreenProps> = ({
  onOpenProperty,
  onShareProperties,
}) => {
  const {
    properties,
    projects,
    centralMediaLibrary,
    projectStats,
    leads,
    calls,
    tenants,
    deals,
    activeAccount,
    currentEmployee,
    isStaffSession,
    portalView,
    filter,
    setRoute,
    setFilter,
    compareIds,
    shortlistIds,
    toggleCompare,
    toggleShortlist,
    clearShortlist,
    toggleFavorite,
    canRevealPhones,
    openAuthModal,
    openProjectPage,
    startUploadProperty,
    inventoryLoadError,
    refreshLiveWorkspace,
  } = useTlcStore();

  const [quickSearch, setQuickSearch] = useState('');
  const deferredSearch = useDeferredValue(quickSearch);
  const searchPending = quickSearch !== deferredSearch;
  const [showAllMarkets, setShowAllMarkets] = useState(false);
  const [refreshingInventory, setRefreshingInventory] = useState(false);
  const [moreFilters, setMoreFilters] = useState(false);
  const [visibleCount, setVisibleCount] = useState(HOME_BATCH_SIZE);
  const [txFilter, setTxFilter] = useState<'All' | 'Lease' | 'Sale' | 'Pre-Leased'>('All');
  const [portfolioFilter, setPortfolioFilter] = useState<
    'All' | 'Commercial' | 'Residential' | 'Land' | 'Investment'
  >('All');
  const [typeFilter, setTypeFilter] = useState<string>('All');
  const [selectedLocation, setSelectedLocation] = useState<string>('All');
  const [maxBudget, setMaxBudget] = useState<number | null>(null);
  const [areaRangeKey, setAreaRangeKey] = useState<string>('-');
  const [furnishingFilter, setFurnishingFilter] = useState<FurnishingType | 'All'>('All');
  const [verificationMode, setVerificationMode] = useState<
    'All' | 'Verified' | 'Reverification Required'
  >('All');
  const [sortBy, setSortBy] = useState<'Newest' | 'PriceLowHigh' | 'PriceHighLow' | 'AreaHighLow'>('Newest');

  const isAdminView = isStaffSession && portalView === 'admin';
  const canSeeReverification =
    isStaffSession || activeAccount.role === 'Broker';

  const istDate = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date());

  const activeProps = useMemo(
    () =>
      properties.filter(
        (p) => p.archiveStatus === ArchiveStatus.ACTIVE && !isClosedOrArchived(p)
      ),
    [properties]
  );

  const browsableProps = useMemo(
    () => activeProps.filter((p) => p.portfolio === 'Commercial' && p.approvalStatus === 'Approved' && (p.verificationStatus === VerificationStatus.VERIFIED || (/^WA-/i.test(p.propertyCode) && p.availabilityStatus === AvailabilityStatus.AVAILABLE)) && !p.sourceMissingFromMasterSheet),
    [activeProps]
  );

  const commercialCount = activeProps.filter((p) => p.portfolio === 'Commercial').length;
  const verifiedLiveProps = activeProps.filter((p) => isStrictlyLive(p));
  const verifiedLiveCount = verifiedLiveProps.length;
  const recheckDueCount = activeProps.filter(
    (p) => getVerificationAgeState(p) === VerificationAgeState.DUE
  ).length;
  const pendingVerifyCount = activeProps.filter(
    (p) => p.verificationStatus === VerificationStatus.PENDING
  ).length;
  const unloggedCalls = calls.filter((c) => c.status === 'Unlogged');
  const activeLeads = leads.filter(
    (l) => l.status !== 'Closed Won' && l.status !== 'Closed Lost'
  );

  const upcomingRenewals = tenants.filter((t) => {
    const endMs = Date.parse(t.leaseEndDate);
    if (Number.isNaN(endMs)) return false;
    const days = Math.ceil((endMs - Date.now()) / (1000 * 60 * 60 * 24));
    return days <= 120;
  });

  const handleAdminQuickSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setFilter((f) => ({
      ...f,
      query: quickSearch.trim(),
    }));
    setRoute('explore');
  };

  const resetHomeFilters = () => {
    setQuickSearch('');
    setTxFilter('All');
    setPortfolioFilter('All');
    setTypeFilter('All');
    setSelectedLocation('All');
    setMaxBudget(null);
    setAreaRangeKey('-');
    setFurnishingFilter('All');
    setVerificationMode('All');
    setSortBy('Newest');
    setMoreFilters(false);
  };

  const hasActiveFilters =
    Boolean(quickSearch.trim()) ||
    txFilter !== 'All' ||
    portfolioFilter !== 'All' ||
    typeFilter !== 'All' ||
    selectedLocation !== 'All' ||
    maxBudget != null ||
    areaRangeKey !== '-' ||
    furnishingFilter !== 'All' ||
    verificationMode !== 'All';

  const homeFilteredProperties = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    const [minAreaStr, maxAreaStr] = areaRangeKey.split('-');
    const minArea = minAreaStr ? Number(minAreaStr) : null;
    const maxArea = maxAreaStr ? Number(maxAreaStr) : null;

    const list = browsableProps.filter((p) => {
      if (portfolioFilter === 'Commercial') {
        if (p.portfolio !== 'Commercial') return false;
      } else if (portfolioFilter === 'Residential') {
        if (p.portfolio !== 'Residential') return false;
      } else if (portfolioFilter === 'Land') {
        const isLand =
          Boolean(p.landAreaGuntha || p.landAreaAcres || p.zoningType) ||
          (p.propertyType || '').toLowerCase().includes('land') ||
          (p.propertyType || '').toLowerCase().includes('plot');
        if (!isLand) return false;
      } else if (portfolioFilter === 'Investment') {
        const isInvestment =
          p.tab === InventoryTab.PRE_LEASED ||
          (p.roiPercent != null && p.roiPercent > 0) ||
          Boolean(p.tenantName);
        if (!isInvestment) return false;
      }

      if (txFilter === 'Lease' && !isRentalTab(p.tab)) return false;
      if (txFilter === 'Pre-Leased' && p.tab !== InventoryTab.PRE_LEASED) return false;
      if (txFilter === 'Sale' && (isRentalTab(p.tab) || p.tab === InventoryTab.PRE_LEASED)) {
        return false;
      }

      if (typeFilter !== 'All') {
        const pt = (p.propertyType || p.tab).toLowerCase();
        if (typeFilter === 'Office' && !/office|co.?work|managed workspace/.test(pt)) return false;
        if (typeFilter === 'Shop' && (!/shop|retail/.test(pt) || /showroom/.test(pt))) return false;
        if (typeFilter === 'Showroom' && !/showroom/.test(pt)) return false;
        if (typeFilter === 'Commercial Building' && !/building|\bbts\b/.test(pt)) return false;
        if (typeFilter === 'Land / Plot' && !/land|plot/.test(pt)) return false;
        if (typeFilter === 'Warehouse' && !/warehouse|industrial|godown/.test(pt)) return false;
      }

      if (selectedLocation !== 'All') {
        const match = classifyLocationMatch(p.location, [selectedLocation], false);
        if (match !== 'EXACT') return false;
      }

      if (furnishingFilter !== 'All') {
        const fit = (p.furnishing || '').toLowerCase();
        if (furnishingFilter === FurnishingType.FURNISHED ? !['furnished','fully furnished','plug & play','plug and play'].includes(fit) : p.furnishing !== furnishingFilter) return false;
      }

      const builtUp = p.builtUpAreaSqFt ?? 0;
      if ((minArea != null || maxArea != null) && (!Number.isFinite(builtUp) || builtUp <= 0)) return false;
      if (minArea != null && builtUp < minArea) return false;
      if (maxArea != null && builtUp > maxArea) return false;

      const amt = primaryAmountForProperty(p);
      if (maxBudget != null && (!Number.isFinite(amt) || amt <= 0 || amt > maxBudget)) return false;

      if (q) {
        const haystack = [
          p.propertyCode,
          p.projectName,
          p.location,
          p.propertyType,
          p.tab,
          p.bhk || '',
          p.furnishing || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!q.split(/\s+/).every(term => haystack.includes(term))) return false;
      }

      return true;
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      if (sortBy === 'PriceLowHigh') {
        const av = primaryAmountForProperty(a), bv = primaryAmountForProperty(b);
        return Number(!(av > 0)) - Number(!(bv > 0)) || av - bv;
      }
      if (sortBy === 'PriceHighLow') {
        const av = primaryAmountForProperty(a), bv = primaryAmountForProperty(b);
        return Number(!(av > 0)) - Number(!(bv > 0)) || bv - av;
      }
      if (sortBy === 'AreaHighLow') {
        return (b.builtUpAreaSqFt ?? 0) - (a.builtUpAreaSqFt ?? 0);
      }
      // Prioritize TLC Verified and Available records first
      const aVer = a.verificationStatus === VerificationStatus.VERIFIED ? 1 : 0;
      const bVer = b.verificationStatus === VerificationStatus.VERIFIED ? 1 : 0;
      if (aVer !== bVer) return bVer - aVer;
      return b.lastUpdated.localeCompare(a.lastUpdated);
    });

    // Balance only the unfiltered recommended feed, preserving eligibility and
    // verification priority. Unknown provenance is never inferred.
    if (sortBy === 'Newest' && !hasActiveFilters && !q) {
      const balanced: typeof sorted = [];
      for (const verified of [true, false]) {
        const tier = sorted.filter(p => (p.verificationStatus === VerificationStatus.VERIFIED) === verified);
        const buckets = ['direct owner', 'broker', 'developer'].map(source =>
          tier.filter(p => p.source?.trim().toLowerCase() === source));
        const other = tier.filter(p => !['direct owner', 'broker', 'developer'].includes(p.source?.trim().toLowerCase()));
        for (let i = 0; i < Math.max(...buckets.map(bucket => bucket.length)); i++) {
          for (const bucket of buckets) if (bucket[i]) balanced.push(bucket[i]);
        }
        balanced.push(...other);
      }
      return balanced;
    }
    return sorted;
  }, [
    browsableProps,
    deferredSearch,
    portfolioFilter,
    txFilter,
    typeFilter,
    selectedLocation,
    canSeeReverification,
    verificationMode,
    furnishingFilter,
    areaRangeKey,
    maxBudget,
    sortBy,
    hasActiveFilters,
  ]);

  useEffect(() => { setVisibleCount(HOME_BATCH_SIZE); }, [quickSearch, txFilter, typeFilter, selectedLocation, maxBudget, areaRangeKey, furnishingFilter, sortBy, portfolioFilter, verificationMode]);

  const shortlistedItems = useMemo(
    () => browsableProps.filter(p => shortlistIds.includes(p.id)),
    [browsableProps, shortlistIds]
  );

  const giaProject = projects.find(project => project.id === 'prj-cp-0197' && project.division === 'Commercial');
  const hasGiaInventory = giaProject && browsableProps.some(property =>
    property.availabilityStatus === AvailabilityStatus.AVAILABLE &&
    property.verificationStatus === VerificationStatus.VERIFIED &&
    property.projectName?.trim().toLowerCase() === giaProject.officialName.trim().toLowerCase()
  );

  const featuredProjects = useMemo(() => {
    const commercialProjects = projects.filter(p => p.division === 'Commercial' && p.verificationStatus === 'Developer Verified');
    const counts = new Map<string, number>();
    for (const property of browsableProps) {
      if (property.availabilityStatus !== AvailabilityStatus.AVAILABLE) continue;
      const project = matchProjectForProperty(property, commercialProjects);
      if (project) counts.set(project.id, (counts.get(project.id) || 0) + 1);
    }
    return commercialProjects.map(project => ({ project, count: counts.get(project.id) || 0 }))
      .filter(item => item.count > 0)
      .sort((a, b) => b.count - a.count || a.project.officialName.localeCompare(b.project.officialName))
      .slice(0, 6)
      .map(item => ({...item, photo: resolveProjectPageMedia(item.project, centralMediaLibrary, false).coverPhoto }));
  }, [projects, browsableProps, centralMediaLibrary]);

  const locationCounts = useMemo(() => [...new Set([...PRIORITY_LOCATIONS, ...CANONICAL_PUNE_LOCATIONS])].map(location => ({
    location,
    count: browsableProps.filter(p => classifyLocationMatch(p.location, [location], false) === 'EXACT').length,
  })).sort((a,b) => b.count - a.count || a.location.localeCompare(b.location)), [browsableProps]);
  const visibleMarkets = showAllMarkets ? locationCounts : locationCounts.slice(0, 12);

  const focusResults = () => {
    const results = document.getElementById('home-property-results');
    results?.focus({ preventScroll: true });
    results?.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };

  const retryInventory = async () => {
    if (refreshingInventory) return;
    setRefreshingInventory(true);
    try { await refreshLiveWorkspace(); } finally { setRefreshingInventory(false); }
  };

  const selectMarket = (location: string) => {
    resetHomeFilters();
    setSelectedLocation(location);
    focusResults();
  };

  const budgetPresets =
    txFilter === 'Sale' || txFilter === 'Pre-Leased' || portfolioFilter === 'Investment' || typeFilter === 'Pre-Leased'
      ? SALE_BUDGET_PRESETS
      : LEASE_BUDGET_PRESETS;

  const budgetEnabled = txFilter !== 'All' || portfolioFilter === 'Investment' || typeFilter === 'Pre-Leased';
  const advancedCount = Number(maxBudget != null) + Number(areaRangeKey !== '-') + Number(['Commercial Building','Land / Plot','Warehouse'].includes(typeFilter));
  const requirementUrl = `https://wa.me/919766880099?text=${encodeURIComponent(['Hi TLC, I need help finding a commercial property in Pune.', txFilter !== 'All' ? `Transaction: ${txFilter}` : '', typeFilter !== 'All' ? `Property type: ${typeFilter}` : '', selectedLocation !== 'All' ? `Location: ${selectedLocation}` : '', furnishingFilter !== 'All' ? `Fit-out: ${furnishingFilter}` : '', maxBudget != null ? `Maximum budget: ₹${formatNumber(maxBudget)}${txFilter === 'Lease' ? ' per month' : ''}` : '', areaRangeKey !== '-' ? `Built-up area: ${AREA_PRESETS.find(ap => `${ap.min??''}-${ap.max??''}` === areaRangeKey)?.label || 'To discuss'}` : ''].filter(Boolean).join('\n'))}`;

  const chipClass = (selected: boolean) => `min-h-11 rounded-xl border px-3 py-2 text-xs sm:text-sm font-medium transition-colors ${selected ? 'border-[#E96932] bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]' : 'border-[#E6E3DD] dark:border-[#343D44] hover:border-[#E96932]'}`;

  const featuredLive = activeProps
    .filter((p) => p.availabilityStatus === AvailabilityStatus.AVAILABLE)
    .slice(0, 6);

  // ============================================================================
  // ADMIN & TEAM PORTAL VIEW (Restricted to Authorized Staff in Admin Mode)
  // ============================================================================
  if (isAdminView) {
    return (
      <div className="space-y-6">
        <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-5 sm:p-6">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div>
              <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                {istDate} · {currentEmployee.role} ({currentEmployee.division})
              </div>
              <h2 className="mt-1 text-2xl font-bold tracking-tight text-[#202629] dark:text-[#F5F5F2]">
                {currentEmployee.name.split(' ')[0]} · Operations Desk
              </h2>
              <p className="mt-1 text-sm text-[#525A5F] dark:text-[#A5AEB4]">
                {activeProps.length} active units across Pune · {activeLeads.length} active CRM mandates · {deals.length} deals in closing pipeline.
              </p>
            </div>

            <form onSubmit={handleAdminQuickSearch} className="flex items-center gap-2 w-full lg:w-auto lg:min-w-[380px]">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#737C82] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  placeholder="Search code, building, Kharadi, WTC..."
                  value={quickSearch}
                  onChange={(e) => setQuickSearch(e.target.value)}
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] pl-9 pr-3 py-2 text-sm focus:outline-2 focus:outline-[#E96932]"
                />
              </div>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold whitespace-nowrap shrink-0"
              >
                Search
              </button>
            </form>
          </div>

          <div className="mt-5 pt-4 border-t border-[#F0EDE7] dark:border-[#232A30] flex flex-wrap gap-2">
            {[
              { label: 'Upload & Review Queue', route: 'upload' as const, icon: Upload },
              { label: 'Client Matcher', route: 'matcher' as const, icon: Sparkles },
              { label: 'Deal Pipeline', route: 'pipeline' as const, icon: Building2 },
              { label: 'Brokerage Math', route: 'brokerage-calc' as const, icon: Calculator },
              { label: 'Daily POA / EOD', route: 'daily-ops' as const, icon: ClipboardList },
              { label: 'CRM Leads', route: 'crm' as const, icon: Users },
              { label: 'Triage Calls', route: 'calls' as const, icon: PhoneCall },
            ].map((action) => {
              const Icon = action.icon;
              return (
                <button
                  key={action.route}
                  type="button"
                  onClick={() => setRoute(action.route)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E2DFD8] dark:border-[#2C343A] text-xs font-medium text-[#3A4247] dark:text-[#C5CDD2] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] whitespace-nowrap"
                >
                  <Icon className="w-3.5 h-3.5 text-[#E96932]" />
                  <span>{action.label}</span>
                </button>
              );
            })}
          </div>
        </section>

        <section className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3">
          <button
            type="button"
            onClick={() => {
              setFilter((f) => ({ ...f, portfolio: 'Commercial', verificationFilter: 'All Active' }));
              setRoute('explore');
            }}
            className="text-left rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 hover:border-[#C8C2B8] dark:hover:border-[#3A444C]"
          >
            <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Commercial Stock</div>
            <div className="mt-1.5 text-2xl font-bold font-mono-num">{commercialCount}</div>
            <div className="mt-1 text-[11px] text-[#646D72] dark:text-[#9AA3A8]">Offices &amp; retail</div>
          </button>


          <button
            type="button"
            onClick={() => {
              setFilter((f) => ({ ...f, portfolio: 'All', verificationFilter: 'Verified' }));
              setRoute('explore');
            }}
            className="text-left rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 hover:border-[#C8C2B8] dark:hover:border-[#3A444C]"
          >
            <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Verified Live</div>
            <div className="mt-1.5 text-2xl font-bold font-mono-num text-[#16A34A]">
              {verifiedLiveCount}
            </div>
            <div className="mt-1 text-[11px] text-[#646D72] dark:text-[#9AA3A8]">Ready to circulate</div>
          </button>

          <button
            type="button"
            onClick={() => {
              setFilter((f) => ({ ...f, portfolio: 'All', verificationFilter: 'Pending' }));
              setRoute('explore');
            }}
            className="text-left rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 hover:border-[#C8C2B8] dark:hover:border-[#3A444C]"
          >
            <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Pending / Recheck</div>
            <div className="mt-1.5 text-2xl font-bold font-mono-num text-[#D97706]">
              {pendingVerifyCount + recheckDueCount}
            </div>
            <div className="mt-1 text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
              {recheckDueCount} due 60d audit
            </div>
          </button>

          <button
            type="button"
            onClick={() => setRoute('crm')}
            className="text-left rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 hover:border-[#C8C2B8] dark:hover:border-[#3A444C]"
          >
            <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Active CRM Leads</div>
            <div className="mt-1.5 text-2xl font-bold font-mono-num">{activeLeads.length}</div>
            <div className="mt-1 text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
              {deals.length} active deals
            </div>
          </button>

          <button
            type="button"
            onClick={() => setRoute('calls')}
            className="text-left rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 hover:border-[#C8C2B8] dark:hover:border-[#3A444C]"
          >
            <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Unlogged Calls</div>
            <div className="mt-1.5 text-2xl font-bold font-mono-num text-[#E96932]">
              {unloggedCalls.length}
            </div>
            <div className="mt-1 text-[11px] text-[#646D72] dark:text-[#9AA3A8]">Needs triage</div>
          </button>
        </section>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <section className="lg:col-span-2 rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-5">
            <div className="flex items-center justify-between gap-4 pb-3 border-b border-[#F0EDE7] dark:border-[#232A30]">
              <div>
                <h3 className="text-base font-semibold">Available Ready-to-Pitch Inventory</h3>
                <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                  Verified units ready for immediate client shortlists
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRoute('explore')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#B84514] dark:text-[#F48A5D] hover:underline whitespace-nowrap"
              >
                <span>View all {activeProps.length}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="text-[#646D72] dark:text-[#9AA3A8] border-b border-[#F0EDE7] dark:border-[#232A30]">
                    <th className="py-2.5 pr-3 font-medium">Code</th>
                    <th className="py-2.5 pr-3 font-medium">Project &amp; Location</th>
                    <th className="py-2.5 pr-3 font-medium">Category</th>
                    <th className="py-2.5 pr-3 font-medium text-right">Carpet</th>
                    <th className="py-2.5 font-medium text-right">Rent / Price</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0EDE7] dark:divide-[#232A30]">
                  {featuredLive.map((p) => {
                    const isRental = isRentalTab(p.tab);
                    const amount = primaryAmountForProperty(p);
                    return (
                      <tr
                        key={p.id}
                        onClick={() => onOpenProperty(p)}
                        className="cursor-pointer hover:bg-[#F8F7F4] dark:hover:bg-[#1D2429] transition-colors"
                      >
                        <td className="py-3 pr-3 font-mono-num font-semibold whitespace-nowrap">
                          {p.propertyCode}
                        </td>
                        <td className="py-3 pr-3">
                          <div className="font-medium text-[#202629] dark:text-[#F5F5F2]">
                            {p.projectName}
                          </div>
                          <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                            {p.location} {p.unitNumber ? `· Unit ${p.unitNumber}` : ''}
                          </div>
                        </td>
                        <td className="py-3 pr-3 text-[#525A5F] dark:text-[#A5AEB4] whitespace-nowrap">
                          {p.tab}
                        </td>
                        <td className="py-3 pr-3 text-right font-mono-num whitespace-nowrap">
                          {formatNumber(p.carpetAreaSqFt)} sq.ft
                        </td>
                        <td className="py-3 text-right font-mono-num font-semibold whitespace-nowrap">
                          {amount>0 ? formatIndianCurrency(amount, isRental) : 'Price on Request'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-5 space-y-4">
            <div className="pb-3 border-b border-[#F0EDE7] dark:border-[#232A30]">
              <h3 className="text-base font-semibold">Today&apos;s Priority Queue</h3>
              <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                Follow-ups, calls, and lease renewals needing attention
              </p>
            </div>

            <div className="space-y-3 text-xs">
              <div className="p-3 rounded-lg bg-[#F8F7F4] dark:bg-[#121619] border border-[#ECE9E3] dark:border-[#252C32]">
                <div className="flex items-center justify-between font-semibold">
                  <span>Call Triage Queue</span>
                  <span className="font-mono-num text-[#E96932]">{unloggedCalls.length} unlogged</span>
                </div>
                <p className="mt-1 text-[#646D72] dark:text-[#9AA3A8]">
                  {unloggedCalls[0]
                    ? `Latest: ${unloggedCalls[0].callerName} (${unloggedCalls[0].timestamp})`
                    : 'All recent calls triaged.'}
                </p>
                <button
                  type="button"
                  onClick={() => setRoute('calls')}
                  className="mt-2 text-xs font-semibold text-[#B84514] dark:text-[#F48A5D] hover:underline"
                >
                  Open Call Log →
                </button>
              </div>

              <div className="p-3 rounded-lg bg-[#F8F7F4] dark:bg-[#121619] border border-[#ECE9E3] dark:border-[#252C32]">
                <div className="flex items-center justify-between font-semibold">
                  <span>High-Priority Client Leads</span>
                  <span className="font-mono-num">
                    {activeLeads.filter((l) => l.priority === 'High').length} open
                  </span>
                </div>
                <p className="mt-1 text-[#646D72] dark:text-[#9AA3A8]">
                  {activeLeads[0]
                    ? `Next: ${activeLeads[0].name} · ${activeLeads[0].requirement}`
                    : 'No open client leads.'}
                </p>
                <button
                  type="button"
                  onClick={() => setRoute('crm')}
                  className="mt-2 text-xs font-semibold text-[#B84514] dark:text-[#F48A5D] hover:underline"
                >
                  Review CRM Leads →
                </button>
              </div>

              <div className="p-3 rounded-lg bg-[#F8F7F4] dark:bg-[#121619] border border-[#ECE9E3] dark:border-[#252C32]">
                <div className="flex items-center justify-between font-semibold">
                  <span>Lease Renewal Radar</span>
                  <span className="font-mono-num text-[#D97706]">
                    {upcomingRenewals.length} upcoming
                  </span>
                </div>
                <p className="mt-1 text-[#646D72] dark:text-[#9AA3A8]">
                  {upcomingRenewals[0]
                    ? `${upcomingRenewals[0].tenantName} (${upcomingRenewals[0].propertyCode}) ends ${upcomingRenewals[0].leaseEndDate}`
                    : 'All active leases beyond 120-day window.'}
                </p>
                <button
                  type="button"
                  onClick={() => setRoute('tenants')}
                  className="mt-2 text-xs font-semibold text-[#B84514] dark:text-[#F48A5D] hover:underline"
                >
                  Open Tenants &amp; Leases →
                </button>
              </div>
            </div>
          </section>
        </div>
      </div>
    );
  }

  // ============================================================================
  // PUBLIC INVENTORY-FIRST HOMEPAGE (No promotional hero banner)
  // ============================================================================
  return (
    <div className="space-y-3 sm:space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-2 px-1">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#202629] dark:text-[#F5F5F2]">Commercial properties in Pune</h1>
          <p className="mt-0.5 text-xs sm:text-sm text-[#646D72] dark:text-[#9AA3A8]">Explore offices, shops, showrooms and pre-leased investments across Pune.</p>
        </div>

      </header>
      {/* Public commercial discovery: no internal status controls */}
      <section aria-label="Property search and filters" className="rounded-2xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-2.5 sm:p-4 space-y-2 shadow-sm">
        <form onSubmit={e => { e.preventDefault(); focusResults(); }} className="flex gap-2 items-center rounded-xl border border-[#E96932] bg-white dark:bg-[#121619] p-1.5">
          <Search className="ml-2 w-5 h-5 text-[#E96932] shrink-0"/>
          <input type="search" aria-label="Search commercial properties" placeholder="Search project or location" value={quickSearch} onChange={e => setQuickSearch(e.target.value)} className="min-w-0 flex-1 bg-transparent px-1 py-2 text-base sm:text-sm focus-visible:outline-2 focus-visible:outline-[#E96932]"/>
          <button type="submit" className="min-h-11 rounded-lg bg-[#E96932] text-[#121619] px-3 sm:px-5 font-semibold text-sm">Search</button>
        </form>
        <div className="grid gap-2.5 lg:grid-cols-[1.2fr_1fr] lg:items-end">
          <div>
            <h2 className="text-sm font-semibold mb-2">Property type</h2>
            <div className="grid grid-cols-4 gap-1">
              {([{label:'All',icon:Building2},{label:'Office',icon:Building2},{label:'Shop',icon:Store},{label:'Showroom',icon:ShoppingBag}] as const).map(({label,icon:Icon}) => (
                <button key={label} type="button" aria-pressed={typeFilter === label} onClick={() => setTypeFilter(label)} className={`min-h-11 flex flex-col sm:flex-row items-center justify-center gap-1 rounded-lg border px-1 py-1.5 text-[11px] sm:text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-[#E96932] ${typeFilter === label ? 'border-[#E96932] bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]' : 'border-[#E6E3DD] dark:border-[#343D44] hover:border-[#E96932]'}`}>
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true"/><span className="break-words">{label}</span>
                </button>
              ))}
            </div>

          </div>
          <div>
            <h2 className="text-sm font-semibold mb-2">Transaction</h2>
            <div className="grid grid-cols-4 gap-1.5">
              {(['All','Lease','Sale','Pre-Leased'] as const).map(tx => <button key={tx} type="button" aria-pressed={txFilter===tx} className={chipClass(txFilter===tx)+' !px-1 !text-[11px] sm:!text-xs'} onClick={() => {setTxFilter(tx);setMaxBudget(null);if(tx==='All' && (sortBy==='PriceLowHigh' || sortBy==='PriceHighLow')) setSortBy('Newest');}}>{tx}</button>)}
            </div>
          </div>

        </div>
        <div className="border-t border-[#ECE9E3] dark:border-[#2F373D] pt-2 flex flex-wrap items-center gap-1.5">
          <span className="flex items-center gap-1.5 text-xs font-semibold"><MapPin className="w-4 h-4"/>Top locations</span>
          <div className="order-3 lg:order-none flex w-full lg:w-auto lg:flex-1 min-w-0 overflow-x-auto gap-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {['All',...PRIORITY_LOCATIONS].map(loc => <button key={loc} type="button" aria-pressed={selectedLocation===loc} className={chipClass(selectedLocation===loc)+' shrink-0'} onClick={() => setSelectedLocation(loc)}>{loc==='All'?'All Pune':loc}</button>)}
          </div>
          <button type="button" aria-expanded={moreFilters} aria-controls="home-advanced-filters" className={chipClass(moreFilters)+' ml-auto lg:ml-0 inline-flex items-center gap-1.5'} onClick={()=>setMoreFilters(v=>!v)}><SlidersHorizontal className="w-4 h-4"/>More filters{advancedCount > 0 ? ` (${advancedCount})` : ''}</button>
          {hasActiveFilters && <button type="button" className="text-sm text-[#B84514] dark:text-[#F48A5D] font-semibold min-h-10 px-2" onClick={resetHomeFilters}>Clear all</button>}
        </div>
        <div role="group" aria-label="Furnishing" className="flex flex-wrap items-center gap-2 border-t border-[#ECE9E3] pt-3 dark:border-[#2F373D]">
        <h2 className="text-sm font-semibold">Furnishing</h2>
        <div className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {(['All', ...Object.values(FurnishingType)] as const).map(option => (
            <button key={option} type="button" aria-pressed={furnishingFilter === option}
              className={chipClass(furnishingFilter === option) + ' shrink-0 min-h-11'}
              onClick={() => setFurnishingFilter(option)}>{option}</button>
          ))}
        </div>
      </div>
      {moreFilters && <div id="home-advanced-filters" className="border-t border-[#ECE9E3] dark:border-[#2F373D] pt-3 space-y-3">
          <div><h3 className="text-sm font-semibold">Other property types</h3>            <div className="flex flex-wrap gap-1.5 mt-2">
              {['Commercial Building','Land / Plot','Warehouse'].map(label => (
                <button key={label} type="button" aria-pressed={typeFilter===label} onClick={() => setTypeFilter(typeFilter===label?'All':label)} className={chipClass(typeFilter===label)}>{label}</button>
              ))}
            </div></div>

          <div><h3 className="text-sm font-semibold mb-2">All locations</h3><div className="flex flex-wrap gap-1.5">{CANONICAL_PUNE_LOCATIONS.map(loc=><button key={loc} type="button" aria-pressed={selectedLocation===loc} className={chipClass(selectedLocation===loc)} onClick={()=>setSelectedLocation(selectedLocation===loc?'All':loc)}>{loc}</button>)}</div></div>
          <div><h3 className="text-sm font-semibold mb-2">Maximum budget</h3>{budgetEnabled?<div className="flex flex-wrap gap-1.5">{budgetPresets.map(bp=><button key={bp.label} type="button" aria-pressed={maxBudget===bp.value} className={chipClass(maxBudget===bp.value)} onClick={()=>setMaxBudget(maxBudget === bp.value ? null : bp.value)}>{bp.label}</button>)}</div>:<p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Choose Lease, Sale or Pre-Leased first.</p>}</div>
          <div><h3 className="text-sm font-semibold mb-2">Built-up area</h3><div className="flex flex-wrap gap-1.5">{AREA_PRESETS.map(ap=>{const key=`${ap.min??''}-${ap.max??''}`;return <button key={key} type="button" aria-pressed={areaRangeKey===key} className={chipClass(areaRangeKey===key)} onClick={()=>setAreaRangeKey(areaRangeKey === key ? '-' : key)}>{ap.label}</button>})}</div></div>
        </div>}
        {hasActiveFilters && <div className="flex flex-wrap items-center gap-1.5 border-t border-[#ECE9E3] dark:border-[#2F373D] pt-2 text-xs" aria-label="Applied search filters">
          <span className="text-[#646D72] dark:text-[#9AA3A8] font-medium">Applied:</span>
          {([['Search', quickSearch.trim(), () => setQuickSearch('')], ['Type', typeFilter !== 'All' ? typeFilter : '', () => setTypeFilter('All')], ['Transaction', txFilter !== 'All' ? txFilter : '', () => { setTxFilter('All'); setMaxBudget(null); setSortBy('Newest'); }], ['Location', selectedLocation !== 'All' ? selectedLocation : '', () => setSelectedLocation('All')], ['Fit-out', furnishingFilter !== 'All' ? furnishingFilter : '', () => setFurnishingFilter('All')], ['Budget', maxBudget != null ? 'Up to ₹' + formatNumber(maxBudget) : '', () => setMaxBudget(null)], ['Area', areaRangeKey !== '-' ? AREA_PRESETS.find(ap => `${ap.min??''}-${ap.max??''}` === areaRangeKey)?.label || areaRangeKey : '', () => setAreaRangeKey('-')]] as [string, string, () => void][]).filter(([,value])=>Boolean(value)).map(([label,value,clear])=><button key={label} type="button" onClick={clear} aria-label={'Remove '+label+' filter: '+value} className="inline-flex min-h-11 max-w-full items-center gap-1 rounded-lg border border-[#E6E3DD] dark:border-[#343D44] px-2 text-left text-[#525A5F] dark:text-[#B4BDC2] focus-visible:outline-2 focus-visible:outline-[#E96932]"><span className="truncate">{value}</span><span aria-hidden="true" className="shrink-0">×</span></button>)}
        </div>}
      </section>
        <a href="https://wa.me/919766880099?text=Hi%20TLC%2C%20I%20need%20help%20finding%20a%20commercial%20property%20in%20Pune."
          target="_blank" rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 min-h-11 px-3 rounded-lg border border-[#166534] text-[#166534] dark:text-[#86EFAC] dark:border-[#86EFAC] text-xs font-semibold">
          <WhatsAppIcon className="w-4 h-4" /> Send requirement
        </a>
      {inventoryLoadError && <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 dark:bg-[#2D2412] px-3 py-2 text-xs text-[#92400E] dark:text-[#FCD34D]"><span>Inventory could not refresh. Displayed listings may be out of date.</span><button type="button" className="min-h-11 rounded-lg border border-current px-3 font-semibold" onClick={() => void retryInventory()} disabled={refreshingInventory}>{refreshingInventory ? 'Refreshing…' : 'Retry'}</button></div>}
      {giaProject && hasGiaInventory && !inventoryLoadError && !hasActiveFilters && (
        <button type="button" onClick={() => openProjectPage(giaProject)}
          className="flex w-full items-center justify-between gap-3 rounded-xl bg-[#182c32] px-4 py-4 text-left text-white hover:bg-[#213b43] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E96932] sm:px-6">
          <span>
            <span className="block text-xs font-semibold tracking-wide text-[#ffb48c]">TLC Leasing Mandate · Kharadi</span>
            <span className="mt-1 block text-lg font-bold sm:text-xl">{giaProject.officialName}</span>
          </span>
          <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold sm:text-sm">
            View units <ArrowRight aria-hidden="true" className="h-4 w-4" />
          </span>
        </button>
      )}
      {/* Results Count + Shortlist / Compare Bar */}
      <div id="home-property-results" tabIndex={-1} aria-busy={searchPending} className="flex flex-wrap items-end justify-between gap-2 px-1 text-xs scroll-mt-20 focus-visible:outline-2 focus-visible:outline-[#E96932]">
        <div className="min-w-0">
          <h2 className="text-lg sm:text-xl font-bold text-[#202629] dark:text-[#F5F5F2]">{hasActiveFilters ? 'Matching commercial properties' : 'Featured commercial properties'}</h2>
          <div className="flex flex-wrap items-center gap-2 text-[#646D72] dark:text-[#9AA3A8]">
          <span role="status" aria-live="polite">
            Showing{' '}
            <strong className="font-mono-num text-[#202629] dark:text-[#F5F5F2]">
              {Math.min(visibleCount, homeFilteredProperties.length)}
            </strong>{' '}
            of {homeFilteredProperties.length} matching properties{searchPending ? ' · Updating search…' : ''}
          </span>
          {compareIds.length > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => setRoute('compare')}
                className="font-semibold text-[#B84514] dark:text-[#F48A5D] hover:underline"
              >
                Compare ({compareIds.length})
              </button>
            </>
          )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor="home-sort">Sort results</label><select id="home-sort" value={sortBy} onChange={e=>setSortBy(e.target.value as typeof sortBy)} className="min-h-11 max-w-full rounded-lg border border-[#E6E3DD] dark:border-[#343D44] bg-white dark:bg-[#171C20] px-2 text-xs"><option value="Newest">Recommended</option><option value="PriceLowHigh" disabled={txFilter==='All'}>Price: low to high</option><option value="PriceHighLow" disabled={txFilter==='All'}>Price: high to low</option><option value="AreaHighLow">Largest area</option></select>
          {shortlistedItems.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => onShareProperties(shortlistedItems)}
                className="inline-flex min-h-11 items-center gap-1.5 px-2.5 rounded-md bg-[#157A3D] hover:bg-[#116631] text-white font-semibold"
              >
                <WhatsAppIcon className="w-3.5 h-3.5" />
                <span>Share ({shortlistedItems.length})</span>
              </button>
              <button
                type="button"
                onClick={clearShortlist}
                className="min-h-11 px-2 rounded-md border border-[#DCD8D0] dark:border-[#2F373D] text-[#646D72] dark:text-[#B4BDC2]"
              >
                Clear
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setRoute('explore')}
            className="inline-flex min-h-11 items-center font-medium text-[#525A5F] dark:text-[#A5AEB4] hover:text-[#202629] dark:hover:text-[#F5F5F2]"
          >
            Full inventory →
          </button>
        </div>
      </div>

      {/* High-Density Property Cards Grid (1 col mobile, 2 col tablet, 3 col laptop, 4 col wide desktop) */}
      {homeFilteredProperties.length === 0 ? (
        <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-10 text-center space-y-2.5">
          <div className="text-sm font-semibold">{inventoryLoadError ? 'Inventory temporarily unavailable' : 'No properties match your current filters'}</div>
          <p className="text-xs text-[#646D72] dark:text-[#9AA3A8] max-w-md mx-auto">
            Try clearing a filter, or send TLC your requirement for assistance finding suitable commercial spaces.
          </p>
          <div className="flex flex-wrap justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={resetHomeFilters}
              className="px-3.5 py-1.5 rounded-lg bg-[#E96932] text-[#121619] text-xs font-semibold"
            >
              Reset Filters
            </button>
            <a
              href={requirementUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#166534] text-white text-xs font-semibold"
            >
              <WhatsAppIcon className="w-4 h-4" /> Send Your Requirement
            </a>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-2.5 md:gap-3">
          {homeFilteredProperties.slice(0, visibleCount).map((p) => (
            <PropertyCard
              key={p.id}
              property={p}
              density="homepage"
              areaBasis={AreaRateBasis.BUILT_UP}
              isCompared={compareIds.includes(p.id)}
              isShortlisted={shortlistIds.includes(p.id)}
              revealPhones={canRevealPhones}
              onOpenDetail={() => onOpenProperty(p)}
              onToggleCompare={() => toggleCompare(p.id)}
              onToggleShortlist={() => toggleShortlist(p.id)}
              onToggleFavorite={() => toggleFavorite(p.id)}
              onShareWhatsApp={() => onShareProperties([p])}
            />
          ))}
        </div>
      )}

      {homeFilteredProperties.length > visibleCount && <div className="flex justify-center"><button type="button" onClick={() => setVisibleCount(n => n + HOME_BATCH_SIZE)} className="min-h-11 rounded-xl border border-[#DCD8D0] dark:border-[#343D44] bg-white dark:bg-[#171C20] px-6 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-[#E96932]">Show {Math.min(HOME_BATCH_SIZE, homeFilteredProperties.length - visibleCount)} more properties</button></div>}

      <section aria-label="Property assistance" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E6E3DD] dark:border-[#343D44] bg-white dark:bg-[#171C20] px-3 py-3">
        <div className="min-w-0"><h2 className="text-sm font-bold">Need help finding or listing a property?</h2><p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Send your current search criteria to TLC or submit a listing for review.</p></div>
        <div className="flex flex-wrap items-center gap-2"><a href={requirementUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-[#157A3D] px-3 text-white text-xs font-semibold"><WhatsAppIcon className="w-4 h-4"/>Send requirement</a><button type="button" onClick={() => startUploadProperty(null)} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[#E96932] px-3 text-xs font-semibold text-[#B84514] dark:text-[#F48A5D]"><Upload className="w-4 h-4"/>List Property Free</button></div>
      </section>
      <section aria-label="Commercial projects" className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2 px-1">
          <div><h2 className="text-lg sm:text-xl font-bold">Commercial projects in Pune</h2><p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Developer-verified projects with available published units.</p></div>
          <button type="button" onClick={() => setRoute('projects')} className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-[#B84514] dark:text-[#F48A5D]">All projects <ArrowRight className="w-4 h-4"/></button>
        </div>
        {featuredProjects.length ? <div className="grid grid-cols-2 lg:grid-cols-3 gap-2 sm:gap-3">{featuredProjects.map(({project,count,photo}) => <button key={project.id} type="button" onClick={() => openProjectPage(project)} className="group flex flex-col min-w-0 text-left rounded-xl border border-[#E6E3DD] dark:border-[#343D44] bg-white dark:bg-[#171C20] overflow-hidden hover:border-[#E96932] focus-visible:outline-2 focus-visible:outline-[#E96932]">
          <PublicProjectPhoto url={photo?.url} name={project.officialName}/>
          <span className="flex flex-1 items-start gap-2 p-2.5 sm:p-3 w-full"><span className="min-w-0 flex-1"><span className="block font-semibold break-words text-sm leading-snug">{project.officialName}</span><span className="block mt-1 text-xs text-[#646D72] dark:text-[#9AA3A8] break-words">{project.locality || 'Pune'} · {project.constructionStatus}</span><span className="block mt-1 text-xs font-semibold text-[#166534] dark:text-[#86EFAC]">{count} available {count === 1 ? 'listing' : 'listings'}</span></span><ArrowRight className="w-4 h-4 shrink-0 text-[#737C82] hidden sm:block" aria-hidden="true"/></span>
        </button>)}</div> : <div className="rounded-xl border border-[#E6E3DD] dark:border-[#343D44] p-4 text-sm text-[#646D72] dark:text-[#9AA3A8]">Browse the project directory for commercial developments and available details.</div>}
      </section>
      <section aria-label="Pune micro-markets" className="space-y-3">
        <div className="px-1"><h2 className="text-lg sm:text-xl font-bold">Explore by location</h2><p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Find offices, shops and showrooms across Pune's commercial micro-markets.</p></div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">{visibleMarkets.map(({location,count}) => <button key={location} type="button" onClick={() => selectMarket(location)} aria-label={`Browse all commercial listings in ${location}: ${count} published`} aria-pressed={selectedLocation===location} className="flex items-center gap-2 rounded-xl border border-[#E6E3DD] dark:border-[#343D44] bg-white dark:bg-[#171C20] p-3 min-h-14 text-left hover:border-[#E96932] focus-visible:outline-2 focus-visible:outline-[#E96932]"><MapPin className="w-4 h-4 shrink-0 text-[#E96932]" aria-hidden="true"/><span className="min-w-0"><span className="block text-sm font-semibold break-words">{location}</span><span className="block text-xs text-[#646D72] dark:text-[#9AA3A8]">{count} published {count === 1 ? 'listing' : 'listings'}</span></span></button>)}</div>
        {locationCounts.length > 12 && <button type="button" aria-expanded={showAllMarkets} onClick={() => setShowAllMarkets(v=>!v)} className="min-h-11 px-3 text-sm font-semibold text-[#B84514] dark:text-[#F48A5D] focus-visible:outline-2 focus-visible:outline-[#E96932]">{showAllMarkets ? 'Show fewer locations' : 'Explore all ' + locationCounts.length + ' locations'}</button>}
      </section>
      <div className="grid grid-cols-3 gap-2 rounded-xl bg-[#FFF5EF] dark:bg-[#28201C] px-3 py-3 text-center">
        <div><strong className="block text-lg sm:text-xl font-bold">{browsableProps.length}</strong><span className="text-xs">Published listings</span></div>
        <div className="border-x border-[#E6E3DD] dark:border-[#343D44]"><strong className="block text-lg sm:text-xl font-bold">{projects.filter(p=>p.division==='Commercial').length}</strong><span className="text-xs">Commercial projects</span></div>
        <div><strong className="block text-lg sm:text-xl font-bold">{browsableProps.filter(p=>p.tab===InventoryTab.PRE_LEASED).length}</strong><span className="text-xs">Pre-leased listings</span></div>
      </div>

      <section aria-label="List or find commercial property" className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="rounded-xl border border-[#E6E3DD] dark:border-[#343D44] bg-white dark:bg-[#171C20] p-4 space-y-2"><h2 className="font-bold">Have a commercial property?</h2><p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Submit your office, shop or showroom for TLC review.</p><button type="button" onClick={() => startUploadProperty(null)} className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#E96932] px-4 text-sm font-semibold text-[#121619]"><Upload className="w-4 h-4"/>Post property</button></div>
        <div className="rounded-xl border border-[#E6E3DD] dark:border-[#343D44] bg-white dark:bg-[#171C20] p-4 space-y-2"><h2 className="font-bold">Looking for a commercial space?</h2><p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Tell TLC your preferred location, area and budget.</p><a href={requirementUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-[#166534] px-4 text-sm font-semibold text-[#166534] dark:text-[#86EFAC] dark:border-[#86EFAC]"><WhatsAppIcon className="w-4 h-4"/>Send requirement</a></div>
      </section>
      <footer className="rounded-2xl bg-[#202629] text-[#F5F5F2] overflow-hidden">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 p-5 sm:p-8">
          <div className="col-span-2 lg:col-span-1 space-y-3">
            <h2 className="text-xl font-bold tracking-tight">The Leasing Company<span className="text-[#F48A5D]">.</span></h2>
            <p className="text-sm text-[#C8CFD3] leading-relaxed">Pune's commercial property marketplace. Discover offices, shops and showrooms for lease and sale.</p>
            <a href="https://wa.me/919766880099" target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#166534] px-3 text-sm font-semibold text-white"><WhatsAppIcon className="w-4 h-4"/> +91 9766880099</a>
          </div>
          <div className="space-y-2"><h3 className="font-bold text-sm text-[#F48A5D]">Discover</h3>
            <button type="button" onClick={() => setRoute('projects')} className="block min-h-11 text-left text-sm hover:underline">Commercial projects</button>
            <button type="button" onClick={() => startUploadProperty(null)} className="block min-h-11 text-left text-sm hover:underline">List property free</button>
            <a href={requirementUrl} target="_blank" rel="noopener noreferrer" className="flex min-h-11 items-center text-sm hover:underline">Send requirement</a>
          </div>
          <div className="space-y-2"><h3 className="font-bold text-sm text-[#F48A5D]">Pune locations</h3>
            {visibleMarkets.slice(0,6).map(({location}) => <button key={location} type="button" onClick={() => selectMarket(location)} className="block min-h-11 text-left text-sm hover:underline">{location}</button>)}
          </div>
          <div className="col-span-2 lg:col-span-1 space-y-2"><h3 className="font-bold text-sm text-[#F48A5D]">Connect with TLC</h3>
            <a href="https://wa.me/919766880099" target="_blank" rel="noopener noreferrer" className="flex min-h-11 items-center text-sm hover:underline">WhatsApp enquiries</a>
            <button type="button" onClick={() => openAuthModal('team')} className="block min-h-11 text-left text-sm hover:underline">Team Portal</button>
          </div>
        </div>
        <div className="border-t border-white/15 px-5 py-4 text-xs text-[#C8CFD3] flex flex-wrap justify-between gap-2"><span>© {new Date().getFullYear()} The Leasing Company</span><span>theleasingcompany.in · Pune, India</span></div>
      </footer>
    </div>
  );
};
