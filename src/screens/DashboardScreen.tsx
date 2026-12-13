import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Building2,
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
  } = useTlcStore();

  const [quickSearch, setQuickSearch] = useState('');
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
    () => activeProps.filter((p) => canSeeReverification || p.verificationStatus === VerificationStatus.VERIFIED),
    [activeProps, canSeeReverification]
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
    const q = quickSearch.trim().toLowerCase();
    const [minAreaStr, maxAreaStr] = areaRangeKey.split('-');
    const minArea = minAreaStr ? Number(minAreaStr) : null;
    const maxArea = maxAreaStr ? Number(maxAreaStr) : null;

    const list = activeProps.filter((p) => {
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
        if (
          typeFilter === 'Office' &&
          !pt.includes('office') &&
          p.tab !== InventoryTab.OFFICE_LEASE &&
          p.tab !== InventoryTab.OFFICE_OUTRIGHT
        ) {
          return false;
        }
        if (
          typeFilter === 'Retail / Shop' &&
          !pt.includes('shop') &&
          !pt.includes('showroom') &&
          p.tab !== InventoryTab.SHOP_LEASE &&
          p.tab !== InventoryTab.SHOP_OUTRIGHT
        ) {
          return false;
        }
        if (typeFilter === 'Apartment' && p.portfolio !== 'Residential') {
          return false;
        }
        if (typeFilter === 'Pre-Leased' && p.tab !== InventoryTab.PRE_LEASED) {
          return false;
        }
        if (typeFilter === 'Land / Plot' && !pt.includes('land') && !pt.includes('plot')) {
          return false;
        }
      }

      if (selectedLocation !== 'All') {
        const match = classifyLocationMatch(p.location, [selectedLocation], false);
        if (match !== 'EXACT') return false;
      }

      if (!canSeeReverification && p.verificationStatus !== VerificationStatus.VERIFIED) {
        return false;
      }
      if (verificationMode === 'Verified' && p.verificationStatus !== VerificationStatus.VERIFIED) {
        return false;
      }
      if (
        verificationMode === 'Reverification Required' &&
        p.verificationStatus === VerificationStatus.VERIFIED
      ) {
        return false;
      }

      if (furnishingFilter !== 'All' && p.furnishing !== furnishingFilter) {
        return false;
      }

      if (minArea != null && p.carpetAreaSqFt < minArea) return false;
      if (maxArea != null && p.carpetAreaSqFt > maxArea) return false;

      const amt = primaryAmountForProperty(p);
      if (maxBudget != null && amt > 0 && amt > maxBudget) return false;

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
        if (!haystack.includes(q)) return false;
      }

      return true;
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      if (sortBy === 'PriceLowHigh') {
        return primaryAmountForProperty(a) - primaryAmountForProperty(b);
      }
      if (sortBy === 'PriceHighLow') {
        return primaryAmountForProperty(b) - primaryAmountForProperty(a);
      }
      if (sortBy === 'AreaHighLow') {
        return b.carpetAreaSqFt - a.carpetAreaSqFt;
      }
      // Prioritize TLC Verified and Available records first
      const aVer = a.verificationStatus === VerificationStatus.VERIFIED ? 1 : 0;
      const bVer = b.verificationStatus === VerificationStatus.VERIFIED ? 1 : 0;
      if (aVer !== bVer) return bVer - aVer;
      return b.lastUpdated.localeCompare(a.lastUpdated);
    });

    return sorted;
  }, [
    activeProps,
    quickSearch,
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
  ]);

  const shortlistedItems = useMemo(
    () => properties.filter((p) => shortlistIds.includes(p.id)),
    [properties, shortlistIds]
  );

  const budgetPresets =
    txFilter === 'Sale' || txFilter === 'Pre-Leased' || portfolioFilter === 'Investment' || typeFilter === 'Pre-Leased'
      ? SALE_BUDGET_PRESETS
      : LEASE_BUDGET_PRESETS;

  const budgetEnabled = txFilter !== 'All' || portfolioFilter === 'Investment' || typeFilter === 'Pre-Leased';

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
                          {formatIndianCurrency(amount, isRental)}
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
    <div className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-2 px-1">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#202629] dark:text-[#F5F5F2]">Commercial properties in Pune</h1>
          <p className="mt-0.5 text-xs sm:text-sm text-[#646D72] dark:text-[#9AA3A8]">Offices, showrooms and pre-leased investments. <a href="/locations" className="font-semibold text-[#B84514] dark:text-[#F48A5D] underline">Browse by location</a></p>
        </div>
        <a href="https://wa.me/919766880099?text=Hi%20TLC%2C%20I%20need%20help%20finding%20a%20commercial%20property%20in%20Pune."
          target="_blank" rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 min-h-10 px-3 rounded-lg border border-[#166534] text-[#166534] dark:text-[#86EFAC] dark:border-[#86EFAC] text-xs font-semibold">
          <WhatsAppIcon className="w-4 h-4" /> Send requirement
        </a>
      </header>
      {/* Compact Inventory Command Bar */}
      <section
        aria-label="Property Search and Filters"
        className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3 sm:p-4 space-y-2.5"
      >
        {/* Row 1: Search Input + Transaction Purpose + Category + Verification Toggle */}
        <div className="flex flex-col lg:flex-row lg:items-center gap-2">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-[#737C82] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              aria-label="Search commercial properties"
              placeholder="Search project, location or property code"
              value={quickSearch}
              onChange={(e) => setQuickSearch(e.target.value)}
              className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] pl-9 pr-3 py-2 text-xs focus:outline-2 focus:outline-[#E96932]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {/* Category Portfolio Filter: Commercial | Residential | Land | Investment */}
            <div className="inline-flex items-center p-0.5 rounded-lg bg-[#F4F2EE] dark:bg-[#121619] border border-[#E6E3DD] dark:border-[#272E34]">
              {(['All', 'Commercial', 'Land', 'Investment'] as const).map((pf) => (
                <button
                  key={pf}
                  type="button"
                  onClick={() => { setPortfolioFilter(pf); setMaxBudget(null); }}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                    portfolioFilter === pf
                      ? 'bg-[#202629] text-white dark:bg-[#F5F5F2] dark:text-[#121619]'
                      : 'text-[#525A5F] dark:text-[#A5AEB4] hover:text-[#202629] dark:hover:text-[#F5F5F2]'
                  }`}
                >
                  {pf}
                </button>
              ))}
            </div>

            {/* Transaction Selection: Rent/Lease | Buy */}
            <div className="inline-flex items-center p-0.5 rounded-lg bg-[#F4F2EE] dark:bg-[#121619] border border-[#E6E3DD] dark:border-[#272E34]">
              {(['All', 'Lease', 'Sale', 'Pre-Leased'] as const).map((tx) => (
                <button
                  key={tx}
                  type="button"
                  onClick={() => { setTxFilter(tx); setMaxBudget(null); }}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                    txFilter === tx
                      ? 'bg-white dark:bg-[#20272C] text-[#202629] dark:text-[#F5F5F2] shadow-xs font-semibold'
                      : 'text-[#646D72] dark:text-[#9AA3A8] hover:text-[#202629] dark:hover:text-[#F5F5F2]'
                  }`}
                >
                  {tx === 'All' ? 'All Transactions' : tx === 'Lease' ? 'Rent / Lease' : tx === 'Sale' ? 'Buy' : 'Pre-leased'}
                </button>
              ))}
            </div>

            {/* Verification Filter */}
            {canSeeReverification && (
              <div className="inline-flex items-center p-0.5 rounded-lg bg-[#F4F2EE] dark:bg-[#121619] border border-[#E6E3DD] dark:border-[#272E34]">
                {(['All', 'Verified', 'Reverification Required'] as const).map((vm) => (
                  <button
                    key={vm}
                    type="button"
                    onClick={() => setVerificationMode(vm)}
                    className={`px-2 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                      verificationMode === vm
                        ? 'bg-white dark:bg-[#20272C] text-[#202629] dark:text-[#F5F5F2] shadow-xs'
                        : 'text-[#646D72] dark:text-[#9AA3A8]'
                    }`}
                  >
                    {vm}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Row 2: Compact Dropdown Filters (Location, Property Type, Budget, Carpet Area, Furnishing, Sort) */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 pt-1">
          <select
            aria-label="Filter by location"
            value={selectedLocation}
            onChange={(e) => setSelectedLocation(e.target.value)}
            className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 py-2.5 text-xs font-medium"
          >
            <option value="All">All Locations</option>
            {CANONICAL_PUNE_LOCATIONS.map((loc) => (
              <option key={loc} value={loc}>
                {loc}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by property type"
            value={typeFilter}
            onChange={(e) => { setTypeFilter(e.target.value); setMaxBudget(null); }}
            className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 py-2.5 text-xs font-medium"
          >
            <option value="All">All Property Types</option>
            <option value="Office">Office Space</option>
            <option value="Retail / Shop">Shop / Showroom</option>
            <option value="Pre-Leased">Pre-Leased Investment</option>
            <option value="Land / Plot">Land / Commercial Plot</option>
          </select>

          <select
            aria-label="Filter by budget"
            disabled={!budgetEnabled}
            value={maxBudget ?? ''}
            onChange={(e) => setMaxBudget(e.target.value ? Number(e.target.value) : null)}
            className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 py-2.5 text-xs font-medium"
          >
            {budgetPresets.map((bp) => (
              <option key={bp.label} value={bp.value ?? ''}>
                {bp.value ? `Budget: Up to ${bp.label}` : budgetEnabled ? 'Any Budget' : 'Choose Lease / Buy first'}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by carpet area"
            value={areaRangeKey}
            onChange={(e) => setAreaRangeKey(e.target.value)}
            className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 py-2.5 text-xs font-medium"
          >
            {AREA_PRESETS.map((ap) => (
              <option key={ap.label} value={`${ap.min ?? ''}-${ap.max ?? ''}`}>
                {ap.label === 'Any' ? 'Any Carpet Area' : `Area: ${ap.label}`}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by furnishing"
            value={furnishingFilter}
            onChange={(e) => setFurnishingFilter(e.target.value as FurnishingType | 'All')}
            className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 py-2.5 text-xs font-medium"
          >
            <option value="All">Any Furnishing</option>
            {Object.values(FurnishingType).map((ft) => (
              <option key={ft} value={ft}>
                {ft}
              </option>
            ))}
          </select>

          <select
            aria-label="Sort properties"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 py-2.5 text-xs font-medium"
          >
            <option value="Newest">Sort: Verified First</option>
            <option value="PriceLowHigh">Price: Low to High</option>
            <option value="PriceHighLow">Price: High to Low</option>
            <option value="AreaHighLow">Carpet Area: Largest</option>
          </select>
        </div>

        {/* Row 3: Quick Location Chips (Horizontal scroll on mobile) */}
        <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#F0EDE7] dark:border-[#232A30]">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
            <button
              type="button"
              onClick={() => setSelectedLocation('All')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap border transition-colors ${
                selectedLocation === 'All'
                  ? 'border-[#202629] bg-[#202629] text-white dark:border-[#F5F5F2] dark:bg-[#F5F5F2] dark:text-[#121619]'
                  : 'border-[#E2DFD8] dark:border-[#2C343A] text-[#525A5F] dark:text-[#A5AEB4] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]'
              }`}
            >
              All Pune ({browsableProps.length})
            </button>
            {PRIORITY_LOCATIONS.map((loc) => {
              const count = browsableProps.filter(
                (p) => classifyLocationMatch(p.location, [loc], false) === 'EXACT'
              ).length;
              if (count === 0) return null;
              const active = selectedLocation === loc;
              return (
                <button
                  key={loc}
                  type="button"
                  onClick={() => setSelectedLocation(active ? 'All' : loc)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap border transition-colors ${
                    active
                      ? 'border-[#E96932] bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]'
                      : 'border-[#E2DFD8] dark:border-[#2C343A] text-[#525A5F] dark:text-[#A5AEB4] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]'
                  }`}
                >
                  {loc} <span className="font-mono-num opacity-75">({count})</span>
                </button>
              );
            })}
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetHomeFilters}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#B84514] dark:text-[#F48A5D] hover:underline whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Clear</span>
            </button>
          )}
        </div>
      </section>

      {/* Results Count + Shortlist / Compare Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs">
        <div className="flex items-center gap-2 text-[#646D72] dark:text-[#9AA3A8]">
          <span>
            Showing{' '}
            <strong className="font-mono-num text-[#202629] dark:text-[#F5F5F2]">
              {homeFilteredProperties.length}
            </strong>{' '}
            of {browsableProps.length} properties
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

        <div className="flex items-center gap-2">
          {shortlistedItems.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => onShareProperties(shortlistedItems)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#25D366] hover:bg-[#1EBE5B] text-white font-semibold"
              >
                <WhatsAppIcon className="w-3.5 h-3.5" />
                <span>Share ({shortlistedItems.length})</span>
              </button>
              <button
                type="button"
                onClick={clearShortlist}
                className="px-2 py-1 rounded-md border border-[#DCD8D0] dark:border-[#2F373D] text-[#646D72]"
              >
                Clear
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setRoute('explore')}
            className="font-medium text-[#525A5F] dark:text-[#A5AEB4] hover:text-[#202629] dark:hover:text-[#F5F5F2]"
          >
            Table &amp; Advanced View →
          </button>
        </div>
      </div>

      {/* High-Density Property Cards Grid (1 col mobile, 2 col tablet, 3 col laptop, 4 col wide desktop) */}
      {homeFilteredProperties.length === 0 ? (
        <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-10 text-center space-y-2.5">
          <div className="text-sm font-semibold">No properties match your current filters</div>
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
              href={`https://wa.me/919766880099?text=${encodeURIComponent('Hi TLC, please help me find a commercial property in Pune.\nTransaction: \nLocation: \nArea: \nBudget: ')}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#166534] text-white text-xs font-semibold"
            >
              <WhatsAppIcon className="w-4 h-4" /> Send Your Requirement
            </a>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-5">
          {homeFilteredProperties.map((p) => (
            <PropertyCard
              key={p.id}
              property={p}
              areaBasis={AreaRateBasis.CARPET}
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

      {/* Compact Footer Strip */}
      <footer className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs text-[#646D72] dark:text-[#9AA3A8]">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
            The Leasing Company (theleasingcompany.in)
          </span>
          <span aria-hidden="true">·</span>
          <span>Pune Commercial Marketplace</span>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <a
            href="https://wa.me/919766880099"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 font-semibold text-[#15803D] dark:text-[#4ADE80] hover:underline"
          >
            <WhatsAppIcon className="w-3.5 h-3.5" />
            <span>+91 9766880099</span>
          </a>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() => setRoute('projects')}
            className="font-medium hover:text-[#202629] dark:hover:text-[#F5F5F2]"
          >
            Projects ({projectStats.total || projects.length})
          </button>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() => openAuthModal('team')}
            className="font-medium hover:text-[#202629] dark:hover:text-[#F5F5F2]"
          >
            Team Portal
          </button>
        </div>
      </footer>
    </div>
  );
};
