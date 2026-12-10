import React, { useState } from 'react';
import {
  ArrowRight,
  Briefcase,
  Building2,
  Calculator,
  CheckCircle2,
  ClipboardList,
  Compass,
  Home,
  Lock,
  MapPin,
  PhoneCall,
  Search,
  Sparkles,
  Store,
  TrendingUp,
  Upload,
  Users,
  Warehouse,
} from 'lucide-react';
import {
  ArchiveStatus,
  AvailabilityStatus,
  InventoryTab,
  PropertyItem,
  UserRole,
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
import { useTlcStore } from '../store/useTlcStore';
import { canAccessRoute } from '../utils/permissions';
import { PropertyCard } from '../components/PropertyCard';

interface DashboardScreenProps {
  onOpenProperty: (p: PropertyItem) => void;
  onShareProperties: (properties: PropertyItem[]) => void;
}

export const DashboardScreen: React.FC<DashboardScreenProps> = ({
  onOpenProperty,
  onShareProperties,
}) => {
  const {
    properties,
    leads,
    calls,
    tenants,
    deals,
    projects,
    currentEmployee,
    activeAccount,
    isStaffSession,
    portalView,
    filter,
    setRoute,
    setFilter,
    compareIds,
    shortlistIds,
    toggleCompare,
    toggleShortlist,
    toggleFavorite,
    canRevealPhones,
    openAuthModal,
    startUploadProperty,
  } = useTlcStore();

  const [quickSearch, setQuickSearch] = useState('');
  const [heroIntent, setHeroIntent] = useState<'All' | 'Commercial' | 'Residential' | 'Pre-Leased'>('All');

  const isAdminView = isStaffSession && portalView === 'admin';

  const istDate = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date());

  const activeProps = properties.filter(
    (p) => p.archiveStatus === ArchiveStatus.ACTIVE && !isClosedOrArchived(p)
  );
  const commercialCount = activeProps.filter((p) => p.portfolio === 'Commercial').length;
  const residentialCount = activeProps.filter((p) => p.portfolio === 'Residential').length;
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

  const handleQuickSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setFilter((f) => ({
      ...f,
      query: quickSearch.trim(),
      portfolio:
        heroIntent === 'Commercial'
          ? 'Commercial'
          : heroIntent === 'Residential'
            ? 'Residential'
            : 'All',
      tab: heroIntent === 'Pre-Leased' ? InventoryTab.PRE_LEASED : 'All',
      verificationFilter: isAdminView ? f.verificationFilter : 'All Active',
    }));
    setRoute('explore');
  };

  const browseCategory = (portfolio: 'All' | 'Commercial' | 'Residential', tab: InventoryTab | 'All') => {
    setFilter((f) => ({
      ...f,
      query: '',
      locations: [],
      portfolio,
      tab,
      verificationFilter: 'All Active',
    }));
    setRoute('explore');
  };

  const browseLocation = (location: string) => {
    setFilter((f) => ({
      ...f,
      query: '',
      portfolio: 'All',
      tab: 'All',
      locations: [location],
    }));
    setRoute('explore');
  };

  const featuredLive = activeProps
    .filter((p) => p.availabilityStatus === AvailabilityStatus.AVAILABLE)
    .slice(0, 6);

  // ============================================================================
  // ADMIN & TEAM PORTAL VIEW (Restricted to Authorized Staff in Admin Mode)
  // ============================================================================
  if (isAdminView) {
    return (
      <div className="space-y-6">
        {/* Greeting + Instant Search */}
        <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-5 sm:p-6">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div>
              <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                {istDate} · {currentEmployee.role} ({currentEmployee.division})
              </div>
              <h2 className="mt-1 text-2xl font-bold tracking-tight text-[#202629] dark:text-[#F5F5F2]">
                Welcome back, {currentEmployee.name.split(' ')[0]}
              </h2>
              <p className="mt-1 text-sm text-[#525A5F] dark:text-[#A5AEB4]">
                {activeProps.length} active units across Pune · {activeLeads.length} active CRM mandates · {deals.length} deals in closing pipeline.
              </p>
            </div>

            <form onSubmit={handleQuickSearch} className="flex items-center gap-2 w-full lg:w-auto lg:min-w-[380px]">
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

          {/* Quick Action Shortcuts */}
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

        {/* Primary KPI Grid */}
        <section className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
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
              setFilter((f) => ({ ...f, portfolio: 'Residential', verificationFilter: 'All Active' }));
              setRoute('explore');
            }}
            className="text-left rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 hover:border-[#C8C2B8] dark:hover:border-[#3A444C]"
          >
            <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Residential Stock</div>
            <div className="mt-1.5 text-2xl font-bold font-mono-num">{residentialCount}</div>
            <div className="mt-1 text-[11px] text-[#646D72] dark:text-[#9AA3A8]">Rent, resale &amp; UC</div>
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

        {/* 2-Column Operational Deck */}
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
  // PUBLIC WEBSITE HOMEPAGE (theleasingcompany.in)
  // ============================================================================
  const popularLocations = [
    'Kharadi',
    'Viman Nagar',
    'Baner',
    'Kalyani Nagar',
    'Hinjawadi',
    'Magarpatta',
  ];

  const categories = [
    {
      title: 'Offices for Lease',
      subtitle: 'Grade-A IT parks & furnished floors',
      icon: Briefcase,
      count: activeProps.filter((p) => p.tab === InventoryTab.OFFICE_LEASE).length,
      onClick: () => browseCategory('Commercial', InventoryTab.OFFICE_LEASE),
    },
    {
      title: 'Pre-Leased Investments',
      subtitle: 'Yield-backed commercial assets',
      icon: TrendingUp,
      count: activeProps.filter((p) => p.tab === InventoryTab.PRE_LEASED).length,
      onClick: () => browseCategory('Commercial', InventoryTab.PRE_LEASED),
    },
    {
      title: 'Offices for Sale & Outright',
      subtitle: 'Corporate offices & commercial ownership',
      icon: Store,
      count: activeProps.filter((p) => p.tab === InventoryTab.OFFICE_OUTRIGHT).length,
      onClick: () => browseCategory('Commercial', InventoryTab.OFFICE_OUTRIGHT),
    },
    {
      title: 'Shops, Showrooms & F&B',
      subtitle: 'High-street retail lease & outright',
      icon: Warehouse,
      count: activeProps.filter(
        (p) =>
          p.tab === InventoryTab.SHOP_LEASE || p.tab === InventoryTab.SHOP_OUTRIGHT
      ).length,
      onClick: () => browseCategory('Commercial', InventoryTab.SHOP_LEASE),
    },
    {
      title: 'Residential Rentals',
      subtitle: 'Premium apartments & gated societies',
      icon: Home,
      count: activeProps.filter((p) => p.tab === InventoryTab.RESIDENTIAL_RENT).length,
      onClick: () => browseCategory('Residential', InventoryTab.RESIDENTIAL_RENT),
    },
    {
      title: 'Residential Resale & New Launch',
      subtitle: 'Verified flats, villas & under-construction',
      icon: Building2,
      count: activeProps.filter(
        (p) =>
          p.tab === InventoryTab.RESIDENTIAL_RESALE ||
          p.tab === InventoryTab.UNDER_CONSTRUCTION
      ).length,
      onClick: () => browseCategory('Residential', 'All'),
    },
  ];

  return (
    <div className="space-y-8">
      {/* 1. Public Hero + Instant Search */}
      <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-6 sm:p-8">
        <div className="max-w-3xl">
          <div className="text-xs font-semibold uppercase tracking-wide text-[#E96932]">
            Pune Commercial &amp; Residential Advisory · theleasingcompany.in
          </div>
          <h2 className="mt-2 text-2xl sm:text-4xl font-bold tracking-tight text-[#202629] dark:text-[#F5F5F2]">
            Verified Commercial Spaces &amp; Prime Homes Across Pune
          </h2>
          <p className="mt-2.5 text-sm text-[#525A5F] dark:text-[#A5AEB4] leading-relaxed">
            Explore {activeProps.length} active properties including {verifiedLiveCount} verified live mandates across Kharadi, Viman Nagar, Baner, Koregaon Park, and Hinjawadi.
          </p>
        </div>

        {/* Intent Tabs + Search Bar */}
        <div className="mt-6 space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {(['All', 'Commercial', 'Residential', 'Pre-Leased'] as const).map((intent) => (
              <button
                key={intent}
                type="button"
                onClick={() => setHeroIntent(intent)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                  heroIntent === intent
                    ? 'border-[#202629] bg-[#202629] text-white dark:border-[#F5F5F2] dark:bg-[#F5F5F2] dark:text-[#121619]'
                    : 'border-[#DCD8D0] dark:border-[#2F373D] text-[#525A5F] dark:text-[#A5AEB4] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]'
                }`}
              >
                {intent === 'All' ? 'All Properties' : intent}
              </button>
            ))}
          </div>

          <form onSubmit={handleQuickSearch} className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#737C82] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                placeholder="Search by location (Kharadi, Baner), project (World Trade Centre, Panchshil), or property code..."
                value={quickSearch}
                onChange={(e) => setQuickSearch(e.target.value)}
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] pl-10 pr-4 py-3 text-sm focus:outline-2 focus:outline-[#E96932]"
              />
            </div>
            <button
              type="submit"
              className="px-6 py-3 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-sm font-semibold whitespace-nowrap shrink-0"
            >
              Search Properties
            </button>
          </form>
        </div>

        {/* Subtle Hero Highlights */}
        <div className="mt-5 pt-4 border-t border-[#F0EDE7] dark:border-[#232A30] flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-[#646D72] dark:text-[#9AA3A8]">
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-[#16A34A]" />
            <span>{verifiedLiveCount} Verified Live Listings</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Building2 className="w-3.5 h-3.5 text-[#E96932]" />
            <span>{projects.length} Pune Projects Indexed</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-[#E96932]" />
            <span>Smart Requirement Matching &amp; Pre-Leased ROI Tools</span>
          </span>
        </div>
      </section>

      {/* 2. Property Categories */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-lg font-bold text-[#202629] dark:text-[#F5F5F2]">
              Browse by Property Category
            </h3>
            <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
              Commercial offices, retail, pre-leased assets, residential homes &amp; development land
            </p>
          </div>
          <button
            type="button"
            onClick={() => setRoute('explore')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#B84514] dark:text-[#F48A5D] hover:underline"
          >
            <span>Explore All</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {categories.map((cat) => {
            const Icon = cat.icon;
            return (
              <button
                key={cat.title}
                type="button"
                onClick={cat.onClick}
                className="text-left rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 hover:border-[#E96932] transition-colors flex items-start justify-between gap-3"
              >
                <div className="flex items-start gap-3">
                  <div className="p-2 rounded-lg bg-[#FFF1EB] dark:bg-[#2B201B] text-[#E96932] shrink-0">
                    <Icon className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-[#202629] dark:text-[#F5F5F2]">
                      {cat.title}
                    </div>
                    <div className="text-xs text-[#646D72] dark:text-[#9AA3A8] mt-0.5">
                      {cat.subtitle}
                    </div>
                  </div>
                </div>
                <span className="font-mono-num text-xs font-semibold text-[#646D72] dark:text-[#9AA3A8] shrink-0">
                  {cat.count}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 3. Featured Available Properties */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h3 className="text-lg font-bold text-[#202629] dark:text-[#F5F5F2]">
              Featured Available Properties
            </h3>
            <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
              Compare specs, inspect rates per sq.ft., or shortlist options directly
            </p>
          </div>
          <button
            type="button"
            onClick={() => setRoute('explore')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#B84514] dark:text-[#F48A5D] hover:underline whitespace-nowrap"
          >
            <span>View All {activeProps.length} Listings</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {featuredLive.map((p) => (
            <PropertyCard
              key={p.id}
              property={p}
              areaBasis={filter.areaBasis}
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
      </section>

      {/* 4. Popular Pune Locations */}
      <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold">Popular Pune Micro-Markets</h3>
            <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
              Filter verified commercial &amp; residential stock by corridor
            </p>
          </div>
          <button
            type="button"
            onClick={() => setRoute('pune-intel')}
            className="text-xs font-semibold text-[#B84514] dark:text-[#F48A5D] hover:underline"
          >
            View Market Guide →
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {popularLocations.map((loc) => {
            const count = activeProps.filter((p) =>
              p.location.toLowerCase().includes(loc.toLowerCase())
            ).length;
            return (
              <button
                key={loc}
                type="button"
                onClick={() => browseLocation(loc)}
                className="text-left p-3 rounded-lg border border-[#E6E3DD] dark:border-[#272E34] hover:border-[#E96932] bg-[#F8F7F4] dark:bg-[#121619] transition-colors"
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold">
                  <MapPin className="w-3.5 h-3.5 text-[#E96932] shrink-0" />
                  <span className="truncate">{loc}</span>
                </div>
                <div className="mt-1 text-[11px] font-mono-num text-[#646D72] dark:text-[#9AA3A8]">
                  {count} properties
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 5. Dual CTA: Find Space + List Your Property */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-5 flex flex-col justify-between gap-4">
          <div>
            <div className="text-xs font-semibold text-[#E96932]">For Corporate &amp; Home Seekers</div>
            <h3 className="mt-1 text-lg font-bold">Submit Your Property Requirement</h3>
            <p className="mt-1 text-xs text-[#646D72] dark:text-[#9AA3A8] leading-relaxed">
              Match your exact carpet area, budget, furnishing, and location tolerance across our active Pune inventory in seconds.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setRoute('matcher')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#202629] dark:bg-[#F5F5F2] text-white dark:text-[#121619] text-xs font-semibold"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Open Smart Matcher</span>
            </button>
            {activeAccount.role === UserRole.GUEST && (
              <button
                type="button"
                onClick={() => openAuthModal('register')}
                className="px-4 py-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-medium hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
              >
                Create Client Account
              </button>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-5 flex flex-col justify-between gap-4">
          <div>
            <div className="text-xs font-semibold text-[#E96932]">For Owners, Brokers &amp; Developers</div>
            <h3 className="mt-1 text-lg font-bold">List Your Property With TLC</h3>
            <p className="mt-1 text-xs text-[#646D72] dark:text-[#9AA3A8] leading-relaxed">
              Upload single properties, photos, or bulk sheets directly to The Leasing Company. Our verification team reviews and publishes approved listings live.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                if (canAccessRoute(activeAccount.role, 'upload')) {
                  startUploadProperty(null);
                } else {
                  openAuthModal('register');
                }
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{canAccessRoute(activeAccount.role, 'upload') ? 'Open Upload Studio' : 'Register & List Property'}</span>
            </button>
            <button
              type="button"
              onClick={() => setRoute('explore')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-medium hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
            >
              <Compass className="w-3.5 h-3.5" />
              <span>Browse Inventory</span>
            </button>
          </div>
        </div>
      </section>

      {/* 6. Public Website Footer + Team Portal Access */}
      <footer className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 text-xs text-[#646D72] dark:text-[#9AA3A8]">
        <div>
          <div className="font-bold text-[#202629] dark:text-[#F5F5F2]">
            The Leasing Company (theleasingcompany.in)
          </div>
          <div className="mt-0.5">
            Pune Commercial Leasing · Investment Sales · Pre-Leased Assets · Prime Residential Advisory
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => openAuthModal('signin')}
            className="font-medium hover:text-[#202629] dark:hover:text-[#F5F5F2]"
          >
            Sign In / Account
          </button>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() => openAuthModal('team')}
            className="inline-flex items-center gap-1 font-semibold text-[#B84514] dark:text-[#F48A5D] hover:underline"
          >
            <Lock className="w-3 h-3" />
            <span>TLC Team &amp; Admin Portal</span>
          </button>
        </div>
      </footer>
    </div>
  );
};
