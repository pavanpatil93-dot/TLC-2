import React, { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { CascadingSearchBar } from '../components/CascadingSearchBar';
import { PuneMarketPulseCard } from '../components/PuneMarketPulseCard';
import { RequirementMatcherModal } from '../components/RequirementMatcherModal';
import { AnimatedCounter, RevealOnScroll } from '../components/ui/MotionPrimitives';
import {
  EMPTY_CASCADING_FILTERS,
  type CascadingFilterState,
  serializeCascadingFiltersToQuery,
} from '../utils/cascadingSearchFilters';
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
  Video,
  Briefcase,
} from 'lucide-react';
import {
  ArchiveStatus,
  AreaRateBasis,
  AvailabilityStatus,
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
  canonicalizeLocation,
  classifyLocationMatch,
} from '../utils/matching';
import { useTlcStore } from '../store/useTlcStore';
import { PropertyCard } from '../components/PropertyCard';
import { ResponsiveDataList } from '../components/ResponsiveDataList';
import { InstallAppButton } from '../components/InstallAppButton';
import { WhatsAppIcon } from '../components/WhatsAppIcon';
import { buildPublicDirectoryEntries } from '../utils/projectDirectoryClassifier';
import { resolveProjectPageMedia } from '../utils/projectMedia';
import { matchesPublicSearch } from '../utils/publicPropertySearch';
import { makePublicSearchSnapshot, serializePublicSearch } from '../utils/publicSearchUrl';
import { deriveCascade, EMPTY_CASCADE, chooseType, chooseTransaction, chooseLocation, publicAvailableRows, type Cascade, type PropertyType, type Transaction, type FitOut } from '../utils/homeSearchCascade';

import { REPRESENTATIVE_IMAGE_LABEL, getProjectFallbackUrl } from '../lib/fallbackMedia';

const HOME_BATCH_SIZE = 12;

function PublicProjectPhoto({ id, url, name }: { id: string; url?: string; name: string }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const [fallbackFailed, setFallbackFailed] = useState(false);
  const fallbackUrl = getProjectFallbackUrl({ id });
  const visible = Boolean(url && failedUrl !== url);
  const showFallback = !visible && !fallbackFailed;
  return <span className="relative block w-full aspect-[16/9] overflow-hidden bg-gradient-to-br from-[#F4F2EE] via-[#ECE8E0] to-[#E2DDD4] dark:from-[#1A2025] dark:via-[#14191D] dark:to-[#101418]">
    {visible ? (
      <img src={url} alt={name + ' · approved project photo'} loading="lazy" decoding="async" referrerPolicy="no-referrer" className="h-full w-full object-cover" onError={() => setFailedUrl(url || null)}/>
    ) : showFallback ? (
      <>
        <img src={fallbackUrl} alt={`${name} (${REPRESENTATIVE_IMAGE_LABEL})`} loading="lazy" decoding="async" className="h-full w-full object-cover" onError={() => setFallbackFailed(true)}/>
        <span className="absolute bottom-2 left-2 rounded-full bg-black/70 px-2.5 py-0.5 text-[10px] font-medium text-white backdrop-blur-xs">{REPRESENTATIVE_IMAGE_LABEL}</span>
      </>
    ) : (
      <span className="flex h-full items-center justify-center gap-2 text-[#646D72] dark:text-[#9AA3A8] text-xs"><Building2 className="w-6 h-6" aria-hidden="true"/>Project photo unavailable</span>
    )}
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
    resetFilter,
    compareIds,
    shortlistIds,
    toggleCompare,
    toggleShortlist,
    clearShortlist,
    toggleFavorite,
    canRevealPhones,
    openAuthModal,
    openProjectPage,
    openDirectoryPage,
    startUploadProperty,
    inventoryLoading,
    inventoryLoadError,
    refreshLiveWorkspace,
  } = useTlcStore();

  const [quickSearch, setQuickSearch] = useState('');
  const [cascadingFilters, setCascadingFilters] = useState<CascadingFilterState>(EMPTY_CASCADING_FILTERS);
  const deferredSearch = useDeferredValue(quickSearch);
  const searchPending = quickSearch !== deferredSearch;
  const [showAllMarkets, setShowAllMarkets] = useState(false);
  const [matcherOpen, setMatcherOpen] = useState(false);
  const [refreshingInventory, setRefreshingInventory] = useState(false);
  const [moreFilters, setMoreFilters] = useState(false);
  const [visibleCount, setVisibleCount] = useState(HOME_BATCH_SIZE);
  const [cascade, setCascade] = useState<Cascade>(EMPTY_CASCADE);
  const [portfolioFilter, setPortfolioFilter] = useState<
    'All' | 'Commercial' | 'Residential' | 'Land' | 'Investment'
  >('All');
  const [maxBudget, setMaxBudget] = useState<number | null>(null);
  const [areaRangeKey, setAreaRangeKey] = useState<string>('-');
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

  const browsableProps = useMemo(() => publicAvailableRows(activeProps), [activeProps]);
  const cascadeRows = useMemo(() => inventoryLoadError ? [] : browsableProps, [browsableProps, inventoryLoadError]);
  const flow = useMemo(() => deriveCascade(cascadeRows, cascade), [cascadeRows, cascade]);
  const {type:typeFilter,transaction:txFilter,location:selectedLocation,furnishing:furnishingFilter}=flow.selection;
  const resetAdvanced = () => {setMaxBudget(null);setAreaRangeKey('-');setSortBy('Newest');setMoreFilters(false);};
  const selectType = (value:PropertyType|null) => {setCascade(chooseType(value));resetAdvanced();};
  const selectTransaction = (value:Transaction|null) => {setCascade(chooseTransaction(flow.selection,value));resetAdvanced();};
  const selectLocation = (value:string|null) => {setCascade(chooseLocation(flow.selection,value));resetAdvanced();};
  const selectFurnishing = (value:FitOut|'All'|null) => {setCascade({...flow.selection,furnishing:value});resetAdvanced();};
  // A refresh can remove a choice. Clear its descendants instead of silently keeping stale filters.
  useEffect(() => {
    if(cascade.type!==typeFilter||cascade.transaction!==txFilter||cascade.location!==selectedLocation||cascade.furnishing!==furnishingFilter){
      setCascade(flow.selection);setMaxBudget(null);setAreaRangeKey('-');setSortBy('Newest');setMoreFilters(false);
    }
  },[cascade,flow.selection,typeFilter,txFilter,selectedLocation,furnishingFilter]);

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
    setCascade(EMPTY_CASCADE);
    setPortfolioFilter('All');
    setMaxBudget(null);
    setAreaRangeKey('-');
    setSortBy('Newest');
    setMoreFilters(false);
  };

  const hasActiveFilters =
    Boolean(quickSearch.trim()) ||
    txFilter !== null ||
    portfolioFilter !== 'All' ||
    typeFilter !== null ||
    selectedLocation !== null ||
    maxBudget != null ||
    areaRangeKey !== '-' ||
    furnishingFilter !== null;

  const homeFilteredProperties = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    const [minAreaStr, maxAreaStr] = areaRangeKey.split('-');
    const minArea = minAreaStr ? Number(minAreaStr) : null;
    const maxArea = maxAreaStr ? Number(maxAreaStr) : null;

    const list = flow.results.filter((p) => {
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

      const builtUp = p.builtUpAreaSqFt ?? 0;
      if ((minArea != null || maxArea != null) && (!Number.isFinite(builtUp) || builtUp <= 0)) return false;
      if (minArea != null && builtUp < minArea) return false;
      if (maxArea != null && builtUp > maxArea) return false;

      const amt = primaryAmountForProperty(p);
      if (maxBudget != null && (!Number.isFinite(amt) || amt <= 0 || amt > maxBudget)) return false;

      if (q) {
        const matched = matchesPublicSearch(q, [
          p.propertyCode,
          p.projectName,
          p.location,
          canonicalizeLocation(p.location),
          p.propertyType,
          p.subType || '',
          p.tab,
          p.bhk || '',
          p.furnishing || '',
        ]);
        if (!matched) return false;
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
      // Older imported rows can lack lastUpdated; keep them below dated rows instead of unmounting discovery.
      return String(b.lastUpdated ?? '').localeCompare(String(a.lastUpdated ?? ''));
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
    flow.results,
    deferredSearch,
    portfolioFilter,
    txFilter,
    typeFilter,
    selectedLocation,
    canSeeReverification,
    furnishingFilter,
    areaRangeKey,
    maxBudget,
    sortBy,
    hasActiveFilters,
  ]);

  useEffect(() => { setVisibleCount(HOME_BATCH_SIZE); }, [quickSearch, txFilter, typeFilter, selectedLocation, maxBudget, areaRangeKey, furnishingFilter, sortBy, portfolioFilter]);

  const shortlistedItems = useMemo(
    () => browsableProps.filter(p => shortlistIds.includes(p.id)),
    [browsableProps, shortlistIds]
  );

  const featuredProjects = useMemo(() => {
    return buildPublicDirectoryEntries(projects, browsableProps, centralMediaLibrary, false)
      .availableProjects
      .slice(0, 6)
      .map((entry) => ({
        project: entry.project,
        count: entry.telemetry.totalUnits,
        photo: resolveProjectPageMedia(entry.project, centralMediaLibrary, false).coverPhoto,
      }));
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
    setQuickSearch(location);
    focusResults();
  };

  const openExploreTransactionShortcut = (transaction: 'Lease' | 'Sale' | 'Pre-Leased') => {
    if (transaction === 'Pre-Leased') {
      openDirectoryPage('pre-leased-properties', 'pune');
      return;
    }
    resetFilter();
    setFilter((f) => ({
      ...f,
      portfolio: 'Commercial',
      tab: 'All',
    }));
    setRoute('explore');
    if (typeof window !== 'undefined') {
      const hash = serializePublicSearch(
        makePublicSearchSnapshot({ tab: 'All' }, 'All', transaction)
      );
      try {
        window.history.replaceState(
          window.history.state,
          '',
          window.location.pathname + window.location.search + hash
        );
      } catch {
        /* history may be restricted */
      }
    }
  };

  const budgetPresets =
    txFilter === 'Sale' || txFilter === 'Prelease' || portfolioFilter === 'Investment'
      ? SALE_BUDGET_PRESETS
      : LEASE_BUDGET_PRESETS;

  const budgetEnabled = txFilter === 'Lease' || txFilter === 'Sale' || txFilter === 'Prelease';
  const advancedCount = Number(maxBudget != null) + Number(areaRangeKey !== '-');
  const requirementUrl = `https://wa.me/919766880099?text=${encodeURIComponent(['Hi TLC, I need help finding a commercial property in Pune.', txFilter && txFilter !== 'All' ? `Transaction: ${txFilter}` : '', typeFilter && typeFilter !== 'All' ? `Property type: ${typeFilter}` : '', selectedLocation && selectedLocation !== 'All' ? `Location: ${selectedLocation}` : '', furnishingFilter && furnishingFilter !== 'All' ? `Fit-out: ${furnishingFilter}` : '', maxBudget != null ? `Maximum budget: ₹${formatNumber(maxBudget)}${txFilter === 'Lease' ? ' per month' : ''}` : '', areaRangeKey !== '-' ? `Built-up area: ${AREA_PRESETS.find(ap => `${ap.min??''}-${ap.max??''}` === areaRangeKey)?.label || 'To discuss'}` : ''].filter(Boolean).join('\n'))}`;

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

            <ResponsiveDataList
              className="mt-2"
              items={featuredLive}
              keyExtractor={(p) => p.id}
              renderMobileCard={(p) => {
                const isRental = isRentalTab(p.tab);
                const amount = primaryAmountForProperty(p);
                return (
                  <button
                    type="button"
                    onClick={() => onOpenProperty(p)}
                    className="w-full text-left rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-[#F8F7F4] dark:bg-[#121619] p-3 hover:border-[#E96932] transition-colors space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-num text-xs font-semibold text-[#202629] dark:text-[#F5F5F2]">
                        {p.propertyCode}
                      </span>
                      <span className="text-[11px] text-[#525A5F] dark:text-[#A5AEB4]">{p.tab}</span>
                    </div>
                    <div className="font-medium text-sm text-[#202629] dark:text-[#F5F5F2]">
                      {p.projectName}
                    </div>
                    <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                      {p.location} {p.unitNumber ? `· Unit ${p.unitNumber}` : ''}
                    </div>
                    <div className="flex items-center justify-between pt-1 border-t border-[#ECE9E3] dark:border-[#252C32] text-xs font-mono-num">
                      <span>{formatNumber(p.carpetAreaSqFt)} sq.ft</span>
                      <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                        {amount > 0 ? formatIndianCurrency(amount, isRental) : 'Price on Request'}
                      </span>
                    </div>
                  </button>
                );
              }}
              columns={[
                {
                  key: 'code',
                  header: 'Code',
                  render: (p) => <span className="font-mono-num font-semibold whitespace-nowrap">{p.propertyCode}</span>,
                },
                {
                  key: 'project',
                  header: 'Project & Location',
                  render: (p) => (
                    <button type="button" onClick={() => onOpenProperty(p)} className="text-left hover:text-[#E96932]">
                      <div className="font-medium text-[#202629] dark:text-[#F5F5F2]">{p.projectName}</div>
                      <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                        {p.location} {p.unitNumber ? `· Unit ${p.unitNumber}` : ''}
                      </div>
                    </button>
                  ),
                },
                {
                  key: 'tab',
                  header: 'Category',
                  render: (p) => <span className="text-[#525A5F] dark:text-[#A5AEB4] whitespace-nowrap">{p.tab}</span>,
                },
                {
                  key: 'carpet',
                  header: 'Carpet',
                  align: 'right',
                  render: (p) => <span className="font-mono-num whitespace-nowrap">{formatNumber(p.carpetAreaSqFt)} sq.ft</span>,
                },
                {
                  key: 'price',
                  header: 'Rent / Price',
                  align: 'right',
                  render: (p) => {
                    const isRental = isRentalTab(p.tab);
                    const amount = primaryAmountForProperty(p);
                    return (
                      <span className="font-mono-num font-semibold whitespace-nowrap">
                        {amount > 0 ? formatIndianCurrency(amount, isRental) : 'Price on Request'}
                      </span>
                    );
                  },
                },
              ]}
            />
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
      <RevealOnScroll>
        <header className="tlc-hero-depth rounded-2xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] px-4 py-4 sm:px-6 sm:py-5 flex flex-wrap items-center justify-between gap-4 shadow-sm">
          <div className="relative z-10 min-w-0 max-w-xl">
            <span className="inline-flex items-center rounded-full border border-[#E6E3DD] dark:border-[#2F373D] bg-[#FFF8F4] dark:bg-[#1E1916] px-2.5 py-0.5 text-[11px] font-semibold tracking-wide text-[#B84514] dark:text-[#F48A5D] mb-1.5">
              India&apos;s First &amp; Only Commercial Property Portal
            </span>
            <h1 className="text-2xl leading-tight sm:text-3xl font-bold tracking-tight text-[#202629] dark:text-[#F5F5F2]">Commercial properties in Pune</h1>
            <p className="mt-1 text-xs sm:text-sm text-[#646D72] dark:text-[#9AA3A8]">Lease, buy, projects and coworking across Pune.</p>
          </div>
          <div className="relative z-10 flex flex-wrap items-center gap-2.5">
            <div className="tlc-glass-badge rounded-xl px-3.5 py-2 min-w-[104px]">
              <span className="block text-base sm:text-lg font-bold text-[#202629] dark:text-[#F5F5F2] leading-tight">
                <AnimatedCounter value={Math.max(projects.length, 0)} suffix={projects.length > 0 ? '+' : ''} />
              </span>
              <span className="block text-[10.5px] font-medium text-[#646D72] dark:text-[#9AA3A8]">
                Commercial Projects
              </span>
            </div>
            <div className="tlc-glass-badge tlc-glass-badge--delayed rounded-xl px-3.5 py-2 min-w-[104px]">
              <span className="block text-base sm:text-lg font-bold text-[#E96932] leading-tight">
                <AnimatedCounter value={Math.max(properties.length, 0)} />
              </span>
              <span className="block text-[10.5px] font-medium text-[#646D72] dark:text-[#9AA3A8]">
                Verified Listings
              </span>
            </div>
          </div>
        </header>
      </RevealOnScroll>
      <nav aria-label="Quick discovery shortcuts" className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {(
          [
            { label: 'Lease', hint: 'Offices & retail', onClick: () => openExploreTransactionShortcut('Lease') },
            { label: 'Buy', hint: 'Outright & pre-leased', onClick: () => openExploreTransactionShortcut('Sale') },
            { label: 'Projects', hint: 'Commercial towers', onClick: () => setRoute('projects') },
            { label: 'Coworking', hint: 'Managed seats & cabins', onClick: () => setRoute('flex') },
          ] as const
        ).map((shortcut) => (
          <button
            key={shortcut.label}
            type="button"
            onClick={shortcut.onClick}
            className="tlc-cta-glow active:scale-[0.98] flex min-h-11 items-center justify-between gap-2 rounded-xl border border-[#E6E3DD] dark:border-[#343D44] bg-white dark:bg-[#171C20] px-3 py-2 text-left hover:border-[#E96932] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E96932]"
          >
            <span className="min-w-0">
              <span className="block text-xs sm:text-sm font-bold text-[#202629] dark:text-[#F5F5F2] truncate">{shortcut.label}</span>
              <span className="block text-[11px] text-[#646D72] dark:text-[#9AA3A8] truncate">{shortcut.hint}</span>
            </span>
            <ArrowRight className="w-4 h-4 shrink-0 text-[#E96932]" aria-hidden="true" />
          </button>
        ))}
      </nav>
      {/* Public commercial discovery: no internal status controls */}
      <section aria-label="Property search and filters" className="rounded-2xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-2.5 sm:p-4 space-y-2 shadow-sm">
        <form onSubmit={e => { e.preventDefault(); focusResults(); }} className="flex gap-2 items-center rounded-xl border border-[#E96932] bg-white dark:bg-[#121619] p-1.5">
          <Search className="ml-2 w-5 h-5 text-[#E96932] shrink-0"/>
          <input type="search" aria-label="Search commercial properties" placeholder="Search project or location" value={quickSearch} onChange={e => setQuickSearch(e.target.value)} className="min-w-0 flex-1 bg-transparent px-1 py-2 text-base sm:text-sm focus-visible:outline-2 focus-visible:outline-[#E96932]"/>
          <button type="submit" className="min-h-11 rounded-lg bg-[#E96932] text-[#121619] px-3 sm:px-5 font-semibold text-sm">Search</button>
        </form>
        <CascadingSearchBar
          items={properties}
          value={cascadingFilters}
          onChange={setCascadingFilters}
          onApply={(next) => {
            const qs = serializeCascadingFiltersToQuery(next);
            if (typeof window !== 'undefined') {
              window.history.pushState({}, '', `/properties${qs}`);
            }
            setRoute('explore');
          }}
        />
        <div className="space-y-3">
          <div role="group" aria-label="Step 1: Property type">
            <div className="flex items-center justify-between gap-2 mb-1.5"><h2 className="text-xs sm:text-sm font-semibold">1. Property type</h2>{hasActiveFilters && <button type="button" className="min-h-11 px-2 text-xs font-semibold text-[#B84514] dark:text-[#F48A5D]" onClick={resetHomeFilters}>Clear all</button>}</div>
            <div className="grid grid-cols-4 gap-1.5">
              {flow.types.map(({value,count})=>{
                const Icon=value==='Shop'?Store:value==='Showroom'?ShoppingBag:Building2;
                return <button key={value} type="button" disabled={count===0} aria-label={value} aria-pressed={typeFilter===value} onClick={()=>selectType(value)} className={chipClass(typeFilter===value)+' min-w-0 !px-1 flex flex-col items-center justify-center gap-1 disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-[#E96932]'}><Icon className="w-4 h-4" aria-hidden="true"/><span className="text-[11px] sm:text-xs">{value}</span><span className="text-[10px] font-normal tabular-nums">{count} available</span></button>
              })}
            </div>
            {!typeFilter&&<p className="mt-1.5 text-xs text-[#646D72] dark:text-[#9AA3A8]">{inventoryLoading?'Checking available listings…':cascadeRows.length?'Select a property type to see available transactions.':inventoryLoadError?'Available inventory could not be confirmed.':'No listings available.'}</p>}
          </div>
          {typeFilter!==null&&<div role="group" aria-label="Step 2: Transaction type" className="border-t border-[#ECE9E3] dark:border-[#2F373D] pt-2.5">
            <h2 className="text-xs sm:text-sm font-semibold mb-1.5">2. Transaction type</h2>
            <div className="flex flex-wrap gap-1.5">{flow.transactions.map(({value,count})=><button key={value} type="button" aria-label={value} aria-pressed={txFilter===value} onClick={()=>selectTransaction(value)} className={chipClass(txFilter===value)+' flex-1 min-w-[62px] !px-2 focus-visible:outline-2 focus-visible:outline-[#E96932]'}>{value}<span className="block text-[10px] font-normal tabular-nums">{count}</span></button>)}</div>
          </div>}
          {txFilter!==null&&<div role="group" aria-label="Step 3: Location" className="border-t border-[#ECE9E3] dark:border-[#2F373D] pt-2.5">
            <h2 className="flex items-center gap-1.5 text-xs sm:text-sm font-semibold mb-1.5"><MapPin className="w-4 h-4" aria-hidden="true"/>3. Location</h2>
            <div className="flex flex-wrap gap-1.5">{flow.locations.map(({value,count})=><button key={value} type="button" aria-label={value==='All'?'All Pune':value} aria-pressed={selectedLocation===value} className={chipClass(selectedLocation===value)+' focus-visible:outline-2 focus-visible:outline-[#E96932]'} onClick={()=>selectLocation(value)}>{value==='All'?'All Pune':value}<span className="ml-1 text-[10px] tabular-nums">({count})</span></button>)}</div>
          </div>}
          {selectedLocation!==null&&<div role="group" aria-label="Step 4: Furnishing" className="border-t border-[#ECE9E3] dark:border-[#2F373D] pt-2.5">
            <h2 className="text-xs sm:text-sm font-semibold mb-1.5">4. Furnishing</h2>
            <div className="flex flex-wrap gap-1.5">{flow.furnishingOptions.map(({value,count})=><button key={value} type="button" aria-label={value==='All'?'All fit-outs':value} aria-pressed={furnishingFilter===value} className={chipClass(furnishingFilter===value)+' focus-visible:outline-2 focus-visible:outline-[#E96932]'} onClick={()=>selectFurnishing(value)}>{value==='All'?'All fit-outs':value}<span className="ml-1 text-[10px] tabular-nums">({count})</span></button>)}</div>
            {flow.furnishingOptions.length===1&&<p className="mt-1.5 text-xs text-[#646D72] dark:text-[#9AA3A8]">Specific fit-out data is not recorded in the matching listings. Choose All fit-outs to continue.</p>}
          </div>}
          {furnishingFilter!==null&&<div className="flex flex-wrap items-center gap-2 border-t border-[#ECE9E3] dark:border-[#2F373D] pt-2">
            <button type="button" className="min-h-11 rounded-lg bg-[#E96932] px-4 text-[#121619] text-xs font-semibold" onClick={focusResults}>View {homeFilteredProperties.length} properties</button>
            <button type="button" aria-expanded={moreFilters} aria-controls="home-advanced-filters" className={chipClass(moreFilters)+' inline-flex items-center gap-1.5'} onClick={()=>setMoreFilters(v=>!v)}><SlidersHorizontal className="w-4 h-4"/>More filters{advancedCount>0?` (${advancedCount})`:''}</button>
          </div>}
        </div>
        {furnishingFilter!==null&&moreFilters&&<div id="home-advanced-filters" className="border-t border-[#ECE9E3] dark:border-[#2F373D] pt-3 space-y-3">
          <div><h3 className="text-sm font-semibold mb-2">Maximum budget</h3>{budgetEnabled?<div className="flex flex-wrap gap-1.5">{budgetPresets.map(bp=><button key={bp.label} type="button" aria-pressed={maxBudget===bp.value} className={chipClass(maxBudget===bp.value)} onClick={()=>setMaxBudget(maxBudget===bp.value?null:bp.value)}>{bp.label}</button>)}</div>:<p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Choose a specific transaction to apply a comparable budget.</p>}</div>
          <div><h3 className="text-sm font-semibold mb-2">Built-up area</h3><div className="flex flex-wrap gap-1.5">{AREA_PRESETS.map(ap=>{const key=`${ap.min??''}-${ap.max??''}`;return <button key={key} type="button" aria-pressed={areaRangeKey===key} className={chipClass(areaRangeKey===key)} onClick={()=>setAreaRangeKey(areaRangeKey===key?'-':key)}>{ap.label}</button>})}</div></div>
        </div>}
        {hasActiveFilters && <div className="flex flex-wrap items-center gap-1.5 border-t border-[#ECE9E3] dark:border-[#2F373D] pt-2 text-xs" aria-label="Applied search filters">
          <span className="text-[#646D72] dark:text-[#9AA3A8] font-medium">Applied:</span>
          {([['Search', quickSearch.trim(), () => setQuickSearch('')], ['Type', typeFilter || '', () => selectType(null)], ['Transaction', txFilter || '', () => selectTransaction(null)], ['Location', selectedLocation==='All'?'All Pune':selectedLocation || '', () => selectLocation(null)], ['Fit-out', furnishingFilter==='All'?'All fit-outs':furnishingFilter || '', () => selectFurnishing(null)], ['Budget', maxBudget != null ? 'Up to ₹' + formatNumber(maxBudget) : '', () => setMaxBudget(null)], ['Area', areaRangeKey !== '-' ? AREA_PRESETS.find(ap => `${ap.min??''}-${ap.max??''}` === areaRangeKey)?.label || areaRangeKey : '', () => setAreaRangeKey('-')]] as [string, string, () => void][]).filter(([,value])=>Boolean(value)).map(([label,value,clear])=><button key={label} type="button" onClick={clear} aria-label={'Remove '+label+' filter: '+value} className="inline-flex min-h-11 max-w-full items-center gap-1 rounded-lg border border-[#E6E3DD] dark:border-[#343D44] px-2 text-left text-[#525A5F] dark:text-[#B4BDC2] focus-visible:outline-2 focus-visible:outline-[#E96932]"><span className="truncate">{value}</span><span aria-hidden="true" className="shrink-0">×</span></button>)}
        </div>}
      </section>
      {inventoryLoadError && <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 dark:bg-[#2D2412] px-3 py-2 text-xs text-[#92400E] dark:text-[#FCD34D]"><span>Inventory could not refresh. Available listings and filter choices cannot be confirmed.</span><button type="button" className="min-h-11 rounded-lg border border-current px-3 font-semibold" onClick={() => void retryInventory()} disabled={refreshingInventory}>{refreshingInventory ? 'Refreshing…' : 'Retry'}</button></div>}
      {/* Results Count + Shortlist / Compare Bar */}
      <div id="home-property-results" tabIndex={-1} aria-busy={searchPending} className="flex flex-wrap items-end justify-between gap-2 px-1 text-xs scroll-mt-20 focus-visible:outline-2 focus-visible:outline-[#E96932]">
        <div className="min-w-0">
          <h2 className="text-xl font-bold tracking-tight text-[#202629] dark:text-[#F5F5F2]">{hasActiveFilters ? 'Matching commercial properties' : 'Featured commercial properties'}</h2>
          <div className="flex flex-wrap items-center gap-2 text-[#646D72] dark:text-[#9AA3A8]">
          {inventoryLoading ? <span role="status">Loading verified listings…</span> : <span role="status" aria-live="polite">
            Showing{' '}
            <strong className="font-mono-num text-[#202629] dark:text-[#F5F5F2]">
              {Math.min(visibleCount, homeFilteredProperties.length)}
            </strong>{' '}
            of {homeFilteredProperties.length} matching properties{searchPending ? ' · Updating search…' : ''}
          </span>}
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
            View all →
          </button>
        </div>
      </div>

      {/* High-Density Property Cards Grid (1 col mobile, 2 col tablet, 3 col laptop, 4 col wide desktop) */}
      {inventoryLoading ? (
        <div aria-hidden="true" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1,2,3].map(i=><div key={i} className="h-48 rounded-xl bg-slate-100 motion-safe:animate-pulse dark:bg-slate-800" />)}
        </div>
      ) : homeFilteredProperties.length === 0 ? (
        <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-10 text-center space-y-2.5">
          <div className="text-sm font-semibold">{inventoryLoadError ? 'Inventory temporarily unavailable' : 'No properties match your current filters'}</div>
          <p className="text-xs text-[#646D72] dark:text-[#9AA3A8] max-w-md mx-auto">
            Try clearing a filter, or send TLC your requirement for assistance finding suitable commercial spaces.
          </p>
          <div className="flex flex-wrap justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={resetHomeFilters}
              className="inline-flex min-h-11 items-center px-3.5 py-2 rounded-lg bg-[#E96932] text-[#121619] text-xs font-semibold"
            >
              Reset Filters
            </button>
            <a
              href={requirementUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#166534] text-white text-xs font-semibold"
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

      <PuneMarketPulseCard
        properties={browsableProps.map((p) => {
          const isLease = isRentalTab(p.tab);
          const amt = primaryAmountForProperty(p);
          return {
            id: p.id,
            location: p.location,
            propertyType: p.propertyType,
            transactionType: p.transactionType || (isLease ? 'Lease' : 'Sale'),
            tab: p.tab,
            carpetAreaSqFt: p.carpetAreaSqFt,
            builtUpAreaSqFt: p.builtUpAreaSqFt,
            priceOrRent: isLease ? amt : 0,
            priceSale: isLease ? 0 : amt,
            isPublic: true,
          };
        })}
      />

      <section aria-label="Property assistance" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E6E3DD] dark:border-[#343D44] bg-[#FFF5EF] dark:bg-[#28201C] px-3 py-3">
        <div className="min-w-0"><h2 className="text-sm font-bold">Need help finding or listing a property?</h2><p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Send your current search criteria to TLC or submit a listing for review.</p></div>
        <div className="flex flex-wrap items-center gap-2"><button type="button" onClick={() => setMatcherOpen(true)} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-[#E96932] hover:bg-[#D45B26] px-3 text-xs font-bold text-[#121619]"><Sparkles className="w-4 h-4" aria-hidden="true"/>Find My Space (30s Match)</button><button type="button" onClick={() => setRoute('matcher')} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[#DCD8D0] dark:border-[#343D44] bg-white dark:bg-[#171C20] px-3 text-xs font-semibold text-[#202629] dark:text-[#F5F5F2] hover:border-[#E96932]"><Sparkles className="w-4 h-4 text-[#E96932]" aria-hidden="true"/>AI Requirement Match</button><a href={requirementUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-[#157A3D] px-3 text-white text-xs font-semibold"><WhatsAppIcon className="w-4 h-4"/>Send requirement</a><button type="button" onClick={() => startUploadProperty(null)} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[#E96932] px-3 text-xs font-semibold text-[#B84514] dark:text-[#F48A5D]"><Upload className="w-4 h-4"/>List Property Free</button></div>
      </section>
      <section aria-label="Commercial projects" className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2 px-1">
          <div><h2 className="text-lg sm:text-xl font-bold">Commercial projects in Pune</h2><p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Verified commercial buildings with available published units.</p></div>
          <button type="button" onClick={() => setRoute('projects')} className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-[#B84514] dark:text-[#F48A5D]">All projects <ArrowRight className="w-4 h-4"/></button>
        </div>
        {featuredProjects.length ? <div className="grid grid-cols-2 lg:grid-cols-3 gap-2 sm:gap-3">{featuredProjects.map(({project,count,photo}) => <button key={project.id} type="button" onClick={() => openProjectPage(project)} className="group flex flex-col min-w-0 text-left rounded-xl border border-[#E6E3DD] dark:border-[#343D44] bg-white dark:bg-[#171C20] overflow-hidden hover:border-[#E96932] focus-visible:outline-2 focus-visible:outline-[#E96932]">
          <PublicProjectPhoto id={project.id} url={photo?.url} name={project.officialName}/>
          <span className="flex flex-1 items-start gap-2 p-2.5 sm:p-3 w-full"><span className="min-w-0 flex-1"><span className="block font-semibold break-words text-sm leading-snug">{project.officialName}</span><span className="block mt-1 text-xs text-[#646D72] dark:text-[#9AA3A8] break-words">{project.locality || 'Pune'} · {project.constructionStatus}</span><span className="block mt-1 text-xs font-semibold text-[#166534] dark:text-[#86EFAC]">{count} available {count === 1 ? 'listing' : 'listings'}</span></span><ArrowRight className="w-4 h-4 shrink-0 text-[#737C82] hidden sm:block" aria-hidden="true"/></span>
        </button>)}</div> : <div className="rounded-xl border border-[#E6E3DD] dark:border-[#343D44] p-4 text-sm text-[#646D72] dark:text-[#9AA3A8]">Browse the project directory for commercial developments and available details.</div>}
      </section>
      <section aria-label="Pune micro-markets" className="space-y-3">
        <div className="px-1"><h2 className="text-lg sm:text-xl font-bold">Explore by location</h2><p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Find offices, shops and showrooms across Pune's commercial micro-markets.</p></div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">{visibleMarkets.map(({location,count}) => <button key={location} type="button" onClick={() => selectMarket(location)} aria-label={`Search commercial listings in ${location}: ${count} published`} aria-pressed={selectedLocation===location} className="flex items-center gap-2 rounded-xl border border-[#E6E3DD] dark:border-[#343D44] bg-white dark:bg-[#171C20] p-3 min-h-14 text-left hover:border-[#E96932] focus-visible:outline-2 focus-visible:outline-[#E96932]"><MapPin className="w-4 h-4 shrink-0 text-[#E96932]" aria-hidden="true"/><span className="min-w-0"><span className="block text-sm font-semibold break-words">{location}</span><span className="block text-xs text-[#646D72] dark:text-[#9AA3A8]">{count} published {count === 1 ? 'listing' : 'listings'}</span></span></button>)}</div>
        {locationCounts.length > 12 && <button type="button" aria-expanded={showAllMarkets} onClick={() => setShowAllMarkets(v=>!v)} className="min-h-11 px-3 text-sm font-semibold text-[#B84514] dark:text-[#F48A5D] focus-visible:outline-2 focus-visible:outline-[#E96932]">{showAllMarkets ? 'Show fewer locations' : 'Explore all ' + locationCounts.length + ' locations'}</button>}
      </section>
      <div className="grid grid-cols-3 gap-2 rounded-xl bg-[#FFF5EF] dark:bg-[#28201C] px-3 py-3 text-center">
        <div><strong className="block text-lg sm:text-xl font-bold">{browsableProps.length}</strong><span className="text-xs">Published listings</span></div>
        <div className="border-x border-[#E6E3DD] dark:border-[#343D44]"><strong className="block text-lg sm:text-xl font-bold">{projects.filter(p=>p.division==='Commercial').length}</strong><span className="text-xs">Commercial projects</span></div>
        <div><strong className="block text-lg sm:text-xl font-bold">{browsableProps.filter(p=>p.tab===InventoryTab.PRE_LEASED).length}</strong><span className="text-xs">Pre-leased listings</span></div>
      </div>

      <section aria-label="Commercial marketplace and tools" className="space-y-3">
        <div className="px-1">
          <h2 className="text-lg sm:text-xl font-bold text-[#202629] dark:text-[#F5F5F2]">Commercial marketplace &amp; tools</h2>
          <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Explore flexible workspaces, video reels, post-lease services, and investment calculators.</p>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-2 sm:gap-3">
          <button
            type="button"
            onClick={() => setRoute('flex')}
            className="flex flex-col justify-between gap-2 rounded-xl border border-[#E6E3DD] dark:border-[#343D44] bg-white dark:bg-[#171C20] p-3.5 min-h-24 text-left hover:border-[#E96932] focus-visible:outline-2 focus-visible:outline-[#E96932]"
          >
            <span className="inline-flex items-center gap-1.5 text-sm font-bold text-[#202629] dark:text-[#F5F5F2]">
              <Sparkles className="w-4 h-4 text-[#E96932] shrink-0" aria-hidden="true" />
              Flex &amp; Coworking
            </span>
            <span className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Managed suites, cabins &amp; dedicated seats</span>
          </button>
          <button
            type="button"
            onClick={() => setRoute('shorts')}
            className="flex flex-col justify-between gap-2 rounded-xl border border-[#E6E3DD] dark:border-[#343D44] bg-white dark:bg-[#171C20] p-3.5 min-h-24 text-left hover:border-[#E96932] focus-visible:outline-2 focus-visible:outline-[#E96932]"
          >
            <span className="inline-flex items-center gap-1.5 text-sm font-bold text-[#202629] dark:text-[#F5F5F2]">
              <Video className="w-4 h-4 text-[#E96932] shrink-0" aria-hidden="true" />
              TLC Shorts &amp; Reels
            </span>
            <span className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Rights-verified property &amp; project videos</span>
          </button>
          <button
            type="button"
            onClick={() => setRoute('services')}
            className="flex flex-col justify-between gap-2 rounded-xl border border-[#E6E3DD] dark:border-[#343D44] bg-white dark:bg-[#171C20] p-3.5 min-h-24 text-left hover:border-[#E96932] focus-visible:outline-2 focus-visible:outline-[#E96932]"
          >
            <span className="inline-flex items-center gap-1.5 text-sm font-bold text-[#202629] dark:text-[#F5F5F2]">
              <Briefcase className="w-4 h-4 text-[#E96932] shrink-0" aria-hidden="true" />
              Commercial Services
            </span>
            <span className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Fit-out, legal, IT, security &amp; facility desk</span>
          </button>
          <button
            type="button"
            onClick={() => setRoute('compare')}
            className="flex flex-col justify-between gap-2 rounded-xl border border-[#E6E3DD] dark:border-[#343D44] bg-white dark:bg-[#171C20] p-3.5 min-h-24 text-left hover:border-[#E96932] focus-visible:outline-2 focus-visible:outline-[#E96932]"
          >
            <span className="inline-flex items-center gap-1.5 text-sm font-bold text-[#202629] dark:text-[#F5F5F2]">
              <MapPin className="w-4 h-4 text-[#E96932] shrink-0" aria-hidden="true" />
              Compare Properties{compareIds.length > 0 ? ` (${compareIds.length})` : ''}
            </span>
            <span className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Side-by-side built-up PSF &amp; commercial terms</span>
          </button>
          <button
            type="button"
            onClick={() => setRoute('brokerage-calc')}
            className="flex flex-col justify-between gap-2 rounded-xl border border-[#E6E3DD] dark:border-[#343D44] bg-white dark:bg-[#171C20] p-3.5 min-h-24 text-left hover:border-[#E96932] focus-visible:outline-2 focus-visible:outline-[#E96932]"
          >
            <span className="inline-flex items-center gap-1.5 text-sm font-bold text-[#202629] dark:text-[#F5F5F2]">
              <Calculator className="w-4 h-4 text-[#E96932] shrink-0" aria-hidden="true" />
              Commercial Calculators
            </span>
            <span className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Yield, lease-vs-buy, escalation &amp; occupancy cost</span>
          </button>
          <button
            type="button"
            onClick={() => setRoute('pune-intel')}
            className="flex flex-col justify-between gap-2 rounded-xl border border-[#E6E3DD] dark:border-[#343D44] bg-white dark:bg-[#171C20] p-3.5 min-h-24 text-left hover:border-[#E96932] focus-visible:outline-2 focus-visible:outline-[#E96932]"
          >
            <span className="inline-flex items-center gap-1.5 text-sm font-bold text-[#202629] dark:text-[#F5F5F2]">
              <ClipboardList className="w-4 h-4 text-[#E96932] shrink-0" aria-hidden="true" />
              Market Intelligence
            </span>
            <span className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Pune micro-market built-up PSF benchmarks</span>
          </button>
        </div>
      </section>

      <section aria-label="Corporate and investment solutions" className="space-y-3">
        <div className="px-1">
          <h2 className="text-lg sm:text-xl font-bold text-[#202629] dark:text-[#F5F5F2]">Corporate, investment &amp; partner solutions</h2>
          <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Dedicated commercial leasing, yield advisory, and verified broker beta onboarding.</p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 sm:gap-3">
          <div className="rounded-xl border border-[#E6E3DD] dark:border-[#343D44] bg-white dark:bg-[#171C20] p-4 flex flex-col justify-between gap-3">
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2]">Corporate &amp; Managed Offices</h3>
              <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Seat-to-floor workspace sourcing, managed suites, and post-lease fit-out execution across Pune.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setRoute('flex')} className="min-h-11 px-3 rounded-lg bg-[#202629] dark:bg-[#F5F5F2] text-white dark:text-[#121619] text-xs font-semibold">Explore Flex &amp; Managed</button>
              <button type="button" onClick={() => setRoute('services')} className="min-h-11 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-semibold hover:border-[#E96932]">Post-Lease Services</button>
            </div>
          </div>
          <div className="rounded-xl border border-[#E6E3DD] dark:border-[#343D44] bg-white dark:bg-[#171C20] p-4 flex flex-col justify-between gap-3">
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2]">Pre-Leased &amp; Yield Investments</h3>
              <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Verified tenant-backed commercial assets with built-up PSF benchmarks and ROI calculators.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => openExploreTransactionShortcut('Pre-Leased')} className="min-h-11 px-3 rounded-lg bg-[#E96932] text-[#121619] text-xs font-semibold">Browse Pre-Leased</button>
              <button type="button" onClick={() => setRoute('brokerage-calc')} className="min-h-11 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-semibold hover:border-[#E96932]">Yield Calculators</button>
            </div>
          </div>
          <div className="rounded-xl border border-[#E6E3DD] dark:border-[#343D44] bg-white dark:bg-[#171C20] p-4 flex flex-col justify-between gap-3">
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2]">Broker &amp; Developer Partner Desk</h3>
              <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Free beta registration for Pune commercial brokers, owners and developers with TLC CRM routing.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => openAuthModal('signin')} className="min-h-11 px-3 rounded-lg border border-[#E96932] text-[#B84514] dark:text-[#F48A5D] text-xs font-semibold">Partner Sign In</button>
              <button type="button" onClick={() => startUploadProperty(null)} className="min-h-11 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-semibold hover:border-[#E96932]">List Free</button>
            </div>
          </div>
        </div>
      </section>

      <section aria-label="List or find commercial property" className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="rounded-xl border border-[#E6E3DD] dark:border-[#343D44] bg-white dark:bg-[#171C20] p-4 space-y-2"><h2 className="font-bold">Have a commercial property?</h2><p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Submit your office, shop or showroom for TLC review.</p><button type="button" onClick={() => startUploadProperty(null)} className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#E96932] px-4 text-sm font-semibold text-[#121619]"><Upload className="w-4 h-4"/>Post property</button></div>
        <div className="rounded-xl border border-[#E6E3DD] dark:border-[#343D44] bg-white dark:bg-[#171C20] p-4 space-y-2"><h2 className="font-bold">Looking for a commercial space?</h2><p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Tell TLC your preferred location, area and budget.</p><a href={requirementUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-[#166534] px-4 text-sm font-semibold text-[#166534] dark:text-[#86EFAC] dark:border-[#86EFAC]"><WhatsAppIcon className="w-4 h-4"/>Send requirement</a></div>
      </section>
      <section id="home-faq-section" aria-label="Frequently asked questions" className="rounded-xl border border-[#E6E3DD] dark:border-[#343D44] bg-white dark:bg-[#171C20] p-4 sm:p-5 space-y-3 scroll-mt-20">
        <div>
          <h2 className="text-lg font-bold text-[#202629] dark:text-[#F5F5F2]">Frequently asked questions</h2>
          <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">How commercial discovery, verification and enquiries work on TLC.</p>
        </div>
        <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32] text-xs sm:text-sm">
          {[
            {
              q: 'How are commercial listings verified on TLC?',
              a: 'Every public listing goes through TLC verification checks for building identity, built-up/carpet area basis and availability before publication. Owner contacts and exact unit numbers remain protected until an approved enquiry.',
            },
            {
              q: 'Why do public maps show approximate zones?',
              a: 'Public maps show an approximate ~500m micro-market zone to protect owner and tenant confidentiality. Exact building floor and unit details are shared after a TLC-confirmed enquiry or site visit.',
            },
            {
              q: 'What is TLC’s brokerage and beta listing model?',
              a: 'Discovery and site visits are free for buyers and tenants. Direct developer primary sales carry zero buyer brokerage; resale and pre-leased transactions carry standard 2% brokerage, and standard commercial leases carry one month rent. Paid services remain disabled during beta.',
            },
            {
              q: 'Does TLC support coworking and post-lease fit-out services?',
              a: 'Yes. Use Flex & Coworking to request managed suites or cabins, and Commercial Services to connect with vetted interiors, legal, IT, security and facility partners.',
            },
          ].map((faq) => (
            <details key={faq.q} className="py-2.5 group">
              <summary className="cursor-pointer min-h-11 flex items-center justify-between gap-2 font-semibold text-[#202629] dark:text-[#F5F5F2] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E96932] rounded">
                <span>{faq.q}</span>
              </summary>
              <p className="mt-1.5 pb-1 text-xs leading-relaxed text-[#525A5F] dark:text-[#A5AEB4]">{faq.a}</p>
            </details>
          ))}
        </div>
      </section>
      <footer className="rounded-2xl bg-[#202629] text-[#F5F5F2] overflow-hidden">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 p-5 sm:p-8">
          <div className="col-span-2 lg:col-span-1 space-y-3">
            <div>
              <h2 className="text-xl font-bold tracking-tight">The Leasing Company<span className="text-[#F48A5D]">.</span></h2>
              <p className="mt-1 text-xs font-semibold uppercase tracking-[0.08em] text-[#F48A5D]">
                India&apos;s First &amp; Only Commercial Property Portal
              </p>
            </div>
            <p className="text-sm text-[#C8CFD3] leading-relaxed">Commercial-only marketplace — Grade-A offices, retail, showrooms &amp; pre-leased investments. Free for Developers, Channel Partners &amp; Clients.</p>
            <a href="https://wa.me/919766880099" target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#166534] px-3 text-sm font-semibold text-white"><WhatsAppIcon className="w-4 h-4"/> +91 9766880099</a>
          </div>
          <div className="space-y-1"><h3 className="font-bold text-sm text-[#F48A5D]">Discover</h3>
            <button type="button" onClick={() => setRoute('explore')} className="block min-h-11 text-left text-sm hover:underline">Explore properties</button>
            <button type="button" onClick={() => openExploreTransactionShortcut('Pre-Leased')} className="block min-h-11 text-left text-sm hover:underline">Pre-leased investments</button>
            <button type="button" onClick={() => setRoute('projects')} className="block min-h-11 text-left text-sm hover:underline">Commercial projects</button>
            <button type="button" onClick={() => { try { window.sessionStorage.setItem('tlc.projects.initialTab', 'developers'); } catch {} setRoute('projects'); }} className="block min-h-11 text-left text-sm hover:underline">Developer directory</button>
            <button type="button" onClick={() => setRoute('flex')} className="block min-h-11 text-left text-sm hover:underline">Flex coworking</button>
            <button type="button" onClick={() => setRoute('shorts')} className="block min-h-11 text-left text-sm hover:underline">TLC Shorts &amp; Reels</button>
            <button type="button" onClick={() => setRoute('services')} className="block min-h-11 text-left text-sm hover:underline">Commercial services</button>
            <button type="button" onClick={() => setRoute('compare')} className="block min-h-11 text-left text-sm hover:underline">Compare properties</button>
            <button type="button" onClick={() => setRoute('brokerage-calc')} className="block min-h-11 text-left text-sm hover:underline">Calculators</button>
            <button type="button" onClick={() => setRoute('pune-intel')} className="block min-h-11 text-left text-sm hover:underline">Market intelligence</button>
            <button type="button" onClick={() => setRoute('matcher')} className="block min-h-11 text-left text-sm hover:underline">AI requirement matcher</button>
            <button type="button" onClick={() => startUploadProperty(null)} className="block min-h-11 text-left text-sm hover:underline">List property free</button>
            <a href={requirementUrl} target="_blank" rel="noopener noreferrer" className="flex min-h-11 items-center text-sm hover:underline">Send requirement</a>
          </div>
          <div className="space-y-2"><h3 className="font-bold text-sm text-[#F48A5D]">Pune locations</h3>
            <a
              href="/office-for-lease/kharadi"
              onClick={(e) => { e.preventDefault(); openDirectoryPage('office-for-lease', 'kharadi'); }}
              className="flex min-h-11 items-center text-sm hover:underline"
            >
              Offices for lease in Kharadi
            </a>
            <a
              href="/office-for-sale/viman-nagar"
              onClick={(e) => { e.preventDefault(); openDirectoryPage('office-for-sale', 'viman-nagar'); }}
              className="flex min-h-11 items-center text-sm hover:underline"
            >
              Offices for sale in Viman Nagar
            </a>
            <a
              href="/showroom-for-lease/pune"
              onClick={(e) => { e.preventDefault(); openDirectoryPage('showroom-for-lease', 'pune'); }}
              className="flex min-h-11 items-center text-sm hover:underline"
            >
              Showrooms for lease in Pune
            </a>
            <a
              href="/pre-leased-properties/pune"
              onClick={(e) => { e.preventDefault(); openDirectoryPage('pre-leased-properties', 'pune'); }}
              className="flex min-h-11 items-center text-sm hover:underline"
            >
              Pre-leased properties in Pune
            </a>
            {visibleMarkets.slice(0,4).map(({location}) => <button key={location} type="button" onClick={() => selectMarket(location)} className="block min-h-11 text-left text-sm hover:underline">{location}</button>)}
          </div>
          <div className="col-span-2 lg:col-span-1 space-y-2"><h3 className="font-bold text-sm text-[#F48A5D]">Connect with TLC</h3>
            <a href="https://wa.me/919766880099" target="_blank" rel="noopener noreferrer" className="flex min-h-11 items-center text-sm hover:underline">WhatsApp enquiries</a>
            <button type="button" onClick={() => { document.getElementById('home-faq-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }} className="block min-h-11 text-left text-sm hover:underline">Brokerage &amp; verification FAQs</button>
            <button type="button" onClick={() => openAuthModal('signin')} className="block min-h-11 text-left text-sm hover:underline">Partner &amp; Broker sign in</button>
            <button type="button" onClick={() => openAuthModal('team')} className="block min-h-11 text-left text-sm hover:underline">Team Portal</button>
            <div className="pt-1 text-[#202629] dark:text-[#F5F5F2] [&_button]:bg-white/10 [&_button]:text-[#F5F5F2] [&_button]:border-white/25 [&_button]:hover:bg-white/20 [&_p]:text-[#C8CFD3]">
              <InstallAppButton />
            </div>
          </div>
        </div>
        <div className="border-t border-white/15 px-5 py-4 text-xs text-[#C8CFD3] flex flex-wrap items-center justify-between gap-2"><span>© {new Date().getFullYear()} The Leasing Company</span><div className="flex flex-wrap items-center gap-4"><a href="/developers" className="hover:text-[#D4AF37] font-medium">Developers</a><a href="/requirements" className="text-[#D4AF37] hover:underline font-semibold">Requirements Board</a><a href="/lease-checker" className="hover:text-[#D4AF37] font-medium">Lease Checker</a><a href="/vastu-scanner" className="hover:text-[#D4AF37] font-medium">Vastu Scanner</a><a href="/tools" className="text-[#D4AF37] hover:underline font-semibold">Tools &amp; Calculators</a><a href="/compare-locations" className="hover:text-[#D4AF37] font-medium">Compare Hubs</a><a href="/site-visit-planner" className="hover:text-[#D4AF37] font-medium">Site Visit Planner</a><a href="/list-property" className="text-[#D4AF37] hover:underline font-semibold">List Property</a><a href="/commercial-office-rent-kharadi-pune" className="hover:text-[#D4AF37]">Kharadi Offices</a><a href="/commercial-office-rent-baner-pune" className="hover:text-[#D4AF37]">Baner Offices</a><a href="/commercial-office-rent-viman-nagar-pune" className="hover:text-[#D4AF37]">Viman Nagar Offices</a><a href="/commercial-office-rent-hinjewadi-pune" className="hover:text-[#D4AF37]">Hinjewadi Offices</a><a href="/commercial-office-rent-wakad-pune" className="hover:text-[#D4AF37]">Wakad Offices</a><a href="/commercial-office-rent-hadapsar-pune" className="hover:text-[#D4AF37]">Hadapsar Offices</a><a href="/commercial-office-rent-balewadi-pune" className="hover:text-[#D4AF37]">Balewadi Offices</a><span>theleasingcompany.in · Pune, India</span></div></div>
      </footer>
      <RequirementMatcherModal
        open={matcherOpen}
        properties={browsableProps.map((p) => ({
          id: p.id,
          propertyCode: p.propertyCode,
          projectName: p.projectName,
          location: p.location,
          propertyType: p.propertyType,
          transactionType: p.transactionType,
          tab: p.tab,
          carpetAreaSqFt: p.carpetAreaSqFt,
          builtUpAreaSqFt: p.builtUpAreaSqFt,
          priceOrRent: isRentalTab(p.tab) ? primaryAmountForProperty(p) : 0,
          priceSale: isRentalTab(p.tab) ? 0 : primaryAmountForProperty(p),
          furnishing: p.furnishing,
          isPublic: true,
        }))}
        onClose={() => setMatcherOpen(false)}
      />
    </div>
  );
};
