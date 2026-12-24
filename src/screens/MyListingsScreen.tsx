import React, { useEffect, useMemo, useState } from 'react';
import { Archive, Building2, Download, Edit3, Plus, RotateCcw, Search, Share2 } from 'lucide-react';
import {
  ArchiveStatus,
  AvailabilityStatus,
  PropertyItem,
  VerificationStatus,
  UserRole,
} from '../types/tlc';
import { useTlcStore } from '../store/useTlcStore';
import { tlcApi } from '../lib/apiClient';
import { getPrimaryRoleCategory } from '../utils/permissions';
import {
  formatIndianCurrency,
  formatNumber,
  isRentalTab,
  primaryAmountForProperty,
} from '../utils/calculations';
import { getListingsForAccount } from './RoleDashboardScreen';

interface MyListingsScreenProps {
  onOpenProperty: (property: PropertyItem) => void;
  onShareProperties: (list: PropertyItem[]) => void;
}

function projectKey(item: { projectId?: string; projectName: string; location: string }): string {
  return item.projectId?.trim()
    ? 'id:' + item.projectId.trim()
    : 'label:' + JSON.stringify([item.projectName.trim().toLowerCase(), item.location.trim().toLowerCase()]);
}

export const MyListingsScreen: React.FC<MyListingsScreenProps> = ({
  onOpenProperty,
  onShareProperties,
}) => {
  const {
    activeAccount,
    ownListingSummaries = [],
    ownListingQuota = null,
    ownListingSummaryStatus = 'loading',
    refreshOwnListingSummaries,
    properties,
    startUploadProperty,
    updatePropertyAvailability,
    inventoryLoadError,
    refreshLiveWorkspace,
    notify,
  } = useTlcStore();

  const roleCategory = getPrimaryRoleCategory(activeAccount.role);
  const [exportBusy, setExportBusy] = useState(false);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const isDeveloper = activeAccount.role === UserRole.DEVELOPER;
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | 'Verified' | 'Pending' | 'Drafts' | 'Returned' | 'Archived'>('All');
  const [projectFilter, setProjectFilter] = useState<string>('All');
  const [archivedSummaries, setArchivedSummaries] = useState<Array<PropertyItem & { isLive: boolean | null }>>([]);
  const [archivingId, setArchivingId] = useState<string | null>(null);

  const handleExportOwnListings = async () => {
    if (exportBusy) return;
    setExportBusy(true);
    setExportNotice(null);
    const res = await tlcApi.exportMyPropertiesCsv();
    setExportBusy(false);
    if (!res.ok || !res.data?.csv) {
      setExportNotice(res.message || 'Unable to export your listings right now.');
      return;
    }
    const blob = new Blob([res.data.csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = res.data.filename || 'tlc-my-properties.csv';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    setExportNotice(`Exported ${res.data.count} of your own commercial listing(s) to CSV.`);
  };

  useEffect(() => {
    if (roleCategory === 'admin') return;
    let active = true;
    tlcApi
      .getMyPropertySummaries(true)
      .then((res) => {
        if (!active || !res.ok || !res.data?.items) return;
        setArchivedSummaries(res.data.items.filter((p) => p.archiveStatus === ArchiveStatus.ARCHIVED));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [roleCategory, ownListingSummaries]);

  const activeAccountListings = useMemo(() => {
    const active = properties.filter((p) => p.archiveStatus === ArchiveStatus.ACTIVE);
    return roleCategory === 'admin'
      ? active
      : getListingsForAccount(ownListingSummaries, activeAccount.id, activeAccount.name).filter(
          (p) => p.archiveStatus !== ArchiveStatus.ARCHIVED,
        );
  }, [properties, roleCategory, activeAccount.id, activeAccount.name, ownListingSummaries]);

  const archivedAccountListings = useMemo(() => {
    if (roleCategory === 'admin') {
      return properties.filter((p) => p.archiveStatus === ArchiveStatus.ARCHIVED);
    }
    return archivedSummaries;
  }, [properties, roleCategory, archivedSummaries]);

  const developerProjectChips = useMemo(() => {
    if (!isDeveloper) return [];
    const groups = new Map<string, { key: string; name: string; location: string; count: number }>();
    for (const item of activeAccountListings) {
      if (item.portfolio !== 'Commercial' || item.submittedById !== activeAccount.id) continue;
      const key = projectKey(item);
      const existing = groups.get(key) ?? {
        key,
        name: item.projectName || 'Unlinked Unit',
        location: item.location,
        count: 0,
      };
      existing.count += 1;
      groups.set(key, existing);
    }
    return Array.from(groups.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [isDeveloper, activeAccount.id, activeAccountListings]);

  const verifiedCount = activeAccountListings.filter(
    (p) => p.verificationStatus === VerificationStatus.VERIFIED,
  ).length;
  const counts = {
    All: activeAccountListings.length,
    Verified: verifiedCount,
    Pending: activeAccountListings.length - verifiedCount,
    Drafts: activeAccountListings.filter((p) => p.approvalStatus === 'Draft').length,
    Returned: activeAccountListings.filter((p) => p.approvalStatus === 'Returned for Correction').length,
    Archived: archivedAccountListings.length,
  };

  const availabilityOptions = [
    AvailabilityStatus.AVAILABLE,
    AvailabilityStatus.ON_HOLD,
    AvailabilityStatus.UNDER_NEGOTIATION,
    AvailabilityStatus.LEASED,
    AvailabilityStatus.SOLD,
  ];

  const myListings = useMemo(() => {
    const sourceList = statusFilter === 'Archived' ? archivedAccountListings : activeAccountListings;
    return sourceList.filter((p) => {
      if (statusFilter === 'Drafts' && p.approvalStatus !== 'Draft') return false;
      if (statusFilter === 'Returned' && p.approvalStatus !== 'Returned for Correction') return false;
      if (statusFilter === 'Verified' && p.verificationStatus !== VerificationStatus.VERIFIED) return false;
      if (statusFilter === 'Pending' && p.verificationStatus === VerificationStatus.VERIFIED) return false;
      if (
        isDeveloper &&
        projectFilter !== 'All' &&
        (p.submittedById !== activeAccount.id || projectKey(p) !== projectFilter)
      ) {
        return false;
      }
      if (query.trim()) {
        const q = query.trim().toLowerCase();
        const hay = `${p.propertyCode} ${p.projectName} ${p.location} ${p.propertyType}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    activeAccountListings,
    archivedAccountListings,
    statusFilter,
    query,
    isDeveloper,
    projectFilter,
    activeAccount.id,
  ]);

  const handleArchiveToggle = async (item: PropertyItem) => {
    const willArchive = item.archiveStatus !== ArchiveStatus.ARCHIVED;
    setArchivingId(item.id);
    try {
      const res = await tlcApi.archiveProperty(item.id, willArchive);
      if (res.ok) {
        notify(willArchive ? `${item.propertyCode} archived.` : `${item.propertyCode} restored for review.`, 'success');
        await refreshOwnListingSummaries?.();
        if (roleCategory === 'admin') await refreshLiveWorkspace();
        else {
          const allRes = await tlcApi.getMyPropertySummaries(true).catch(() => null);
          if (allRes?.ok && allRes.data?.items) {
            setArchivedSummaries(allRes.data.items.filter((p) => p.archiveStatus === ArchiveStatus.ARCHIVED));
          }
        }
      } else {
        notify(res.message || 'Could not update archive status.', 'warning');
      }
    } finally {
      setArchivingId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3 pb-3 border-b border-[#E6E3DD] dark:border-[#272E34]">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-[#202629] dark:text-[#F5F5F2]">
            {isDeveloper ? 'Unit Stock' : 'My Property Listings'}
          </h2>
          <p className="mt-0.5 text-xs text-[#646D72] dark:text-[#9AA3A8]">
            {isDeveloper
              ? 'Post, edit, and update live availability for your commercial project units.'
              : 'Manage pricing, availability, photos, and archive status for your submitted properties.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {roleCategory !== 'admin' && (
            <button
              type="button"
              disabled={exportBusy || activeAccountListings.length === 0}
              onClick={() => void handleExportOwnListings()}
              className="inline-flex min-h-11 items-center gap-1.5 px-3.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] text-xs font-semibold whitespace-nowrap shrink-0 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-[#E96932]"
            >
              <Download className="w-3.5 h-3.5 text-[#E96932]" />
              <span>{exportBusy ? 'Exporting…' : 'Export My Listings (CSV)'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => startUploadProperty(null)}
            className="inline-flex min-h-11 items-center gap-1.5 px-4 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{isDeveloper ? 'Post Unit Stock' : 'Post New Property'}</span>
          </button>
        </div>
      </div>

      {exportNotice && (
        <div role="status" className="rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 text-xs text-[#202629] dark:text-[#F5F5F2]">
          {exportNotice}
        </div>
      )}

      {inventoryLoadError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 dark:bg-[#2D2412] px-3 py-2 text-xs text-[#92400E] dark:text-[#FCD34D]"
        >
          <span>Inventory refresh failed. Displayed listings may be out of date.</span>
          <button
            type="button"
            onClick={() => void refreshLiveWorkspace()}
            className="min-h-11 rounded-lg border border-current px-3 font-semibold"
          >
            Retry refresh
          </button>
        </div>
      )}

      {roleCategory === 'broker' &&
        (() => {
          const localActiveSlots = activeAccountListings.filter(
            (p) =>
              p.portfolio === 'Commercial' &&
              p.archiveStatus !== ArchiveStatus.ARCHIVED &&
              p.approvalStatus !== 'Draft' &&
              ![
                AvailabilityStatus.SOLD,
                AvailabilityStatus.LEASED,
                AvailabilityStatus.NOT_AVAILABLE,
                AvailabilityStatus.WITHDRAWN,
              ].includes(p.availabilityStatus),
          ).length;
          const activeSlots = ownListingQuota ? ownListingQuota.activeCount : localActiveSlots;
          const limit = ownListingQuota ? ownListingQuota.freeLimit : 50;
          const remaining = ownListingQuota ? ownListingQuota.remaining : Math.max(0, limit - activeSlots);
          return (
            <div
              role="status"
              className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-[#F8F7F4] dark:bg-[#121619] px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2"
            >
              <span>
                <strong>Broker Free Quota:</strong> {activeSlots} / {limit} active free listings used
                {remaining === 0
                  ? ' (limit reached — archive or close an existing listing, or save as Draft)'
                  : ` (${remaining} remaining)`}
                .
              </span>
              <span className="text-[#646D72] dark:text-[#9AA3A8]">Joint deals settle 50:50 net</span>
            </div>
          );
        })()}

      {roleCategory !== 'admin' && ownListingSummaryStatus !== 'ready' && (
        <div role="status" className="rounded-lg border p-3 text-xs flex items-center justify-between gap-2">
          <span>
            {ownListingSummaryStatus === 'loading'
              ? 'Loading your account listings…'
              : 'Unable to load your account listings.'}
          </span>
          <button
            type="button"
            onClick={() => void refreshOwnListingSummaries?.()}
            className="min-h-11 px-3 font-semibold text-[#B84514]"
          >
            Retry
          </button>
        </div>
      )}

      {/* Project filter chips for Developers (tap-to-select, zero dropdowns) */}
      {isDeveloper && developerProjectChips.length > 0 && (
        <div role="group" aria-label="Filter unit stock by project" className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            aria-pressed={projectFilter === 'All'}
            onClick={() => setProjectFilter('All')}
            className={`min-h-10 px-3 rounded-lg border text-xs font-semibold transition-colors ${
              projectFilter === 'All'
                ? 'border-[#E96932] bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]'
                : 'border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] text-[#646D72] dark:text-[#9AA3A8]'
            }`}
          >
            All Projects ({activeAccountListings.length})
          </button>
          {developerProjectChips.map((proj) => (
            <button
              key={proj.key}
              type="button"
              aria-pressed={projectFilter === proj.key}
              onClick={() => setProjectFilter(proj.key)}
              className={`min-h-10 px-3 rounded-lg border text-xs font-semibold transition-colors ${
                projectFilter === proj.key
                  ? 'border-[#E96932] bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]'
                  : 'border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] text-[#646D72] dark:text-[#9AA3A8]'
              }`}
            >
              {proj.name} ({proj.count})
            </button>
          ))}
        </div>
      )}

      {/* Status Filter Tabs & Search */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#EFECE6] dark:bg-[#171C20] border border-[#E6E3DD] dark:border-[#272E34]">
          {(['All', 'Verified', 'Pending', 'Drafts', 'Returned', 'Archived'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusFilter(tab)}
              aria-pressed={statusFilter === tab}
              className={`min-h-10 px-3 rounded-md focus-visible:outline-2 focus-visible:outline-[#E96932] text-xs font-medium whitespace-nowrap transition-colors ${
                statusFilter === tab
                  ? 'bg-white dark:bg-[#232A30] text-[#202629] dark:text-[#F5F5F2] shadow-xs'
                  : 'text-[#646D72] dark:text-[#9AA3A8] hover:text-[#202629] dark:hover:text-[#F5F5F2]'
              }`}
            >
              {tab === 'Pending' ? 'Not verified' : tab} ({counts[tab]})
            </button>
          ))}
        </div>

        <div className="relative min-w-0 w-full sm:w-72">
          <Search className="w-4 h-4 text-[#737C82] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            aria-label="Search my listings"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Project, code or location"
            className="w-full min-h-11 pl-9 pr-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] text-base sm:text-sm focus-visible:outline-2 focus-visible:outline-[#E96932]"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span role="status" aria-live="polite" className="text-[#646D72] dark:text-[#9AA3A8]">
          Showing {myListings.length} listing{myListings.length === 1 ? '' : 's'}
        </span>
        {(query || statusFilter !== 'All' || projectFilter !== 'All') && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setStatusFilter('All');
              setProjectFilter('All');
            }}
            className="min-h-10 px-3 font-semibold text-[#B84514] dark:text-[#F48A5D]"
          >
            Clear filters
          </button>
        )}
      </div>

      {/* Listings List */}
      <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] overflow-hidden">
        {myListings.length === 0 ? (
          <div className="p-8 text-center space-y-3">
            <Building2 className="w-6 h-6 text-[#737C82] mx-auto" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-[#202629] dark:text-[#F5F5F2]">
                {statusFilter === 'Archived'
                  ? 'No archived listings'
                  : (inventoryLoadError || (roleCategory !== 'admin' && ownListingSummaryStatus !== 'ready')) &&
                      activeAccountListings.length === 0
                    ? 'Listings temporarily unavailable'
                    : activeAccountListings.length > 0
                      ? 'No matching listings'
                      : isDeveloper
                        ? 'No unit stock posted yet'
                        : 'No listings posted under this account yet'}
              </p>
              <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                {statusFilter === 'Archived'
                  ? 'Archived properties appear here and can be restored for TLC review anytime.'
                  : activeAccountListings.length > 0
                    ? 'Try another project, location, or verification filter.'
                    : 'Post a property with carpet area, asking price, and photos to get started.'}
              </p>
            </div>
            {activeAccountListings.length > 0 || statusFilter === 'Archived' ? (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setStatusFilter('All');
                  setProjectFilter('All');
                }}
                className="min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] px-4 text-xs font-semibold"
              >
                Reset filters
              </button>
            ) : (
              !inventoryLoadError && (
                <button
                  type="button"
                  onClick={() => startUploadProperty(null)}
                  className="inline-flex min-h-11 items-center gap-1.5 px-4 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{isDeveloper ? 'Post First Unit' : 'Post Your First Property'}</span>
                </button>
              )
            )}
          </div>
        ) : (
          <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32]">
            {myListings.map((item) => {
              const amount = primaryAmountForProperty(item);
              const priceText = amount > 0 ? formatIndianCurrency(amount, isRentalTab(item.tab)) : 'On request';
              const photoCount = item.mediaItems?.length || item.images?.length || 0;
              const isArchived = item.archiveStatus === ArchiveStatus.ARCHIVED;
              const liveEntry = ownListingSummaries.find((p) => p.id === item.id);

              return (
                <div
                  key={item.id}
                  className="p-3.5 sm:p-4 space-y-3 hover:bg-[#FAF9F6] dark:hover:bg-[#1B2126]"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenProperty(item)}
                      className="text-left min-w-0 flex-1 focus-visible:outline-2 focus-visible:outline-[#E96932]"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-[#202629] dark:text-[#F5F5F2]">
                          {item.projectName}
                        </span>
                        <span className="font-mono-num text-xs text-[#646D72] dark:text-[#9AA3A8]">
                          · {item.propertyCode}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                            isArchived
                              ? 'bg-[#EFECE6] text-[#646D72] dark:bg-[#232A30] dark:text-[#9AA3A8]'
                              : item.verificationStatus === VerificationStatus.VERIFIED
                                ? 'bg-[#DCFCE7] text-[#166534] dark:bg-[#142D1E] dark:text-[#86EFAC]'
                                : 'bg-[#FEF3C7] text-[#92400E] dark:bg-[#2D2412] dark:text-[#FCD34D]'
                          }`}
                        >
                          {isArchived ? 'Archived' : item.approvalStatus || item.verificationStatus}
                        </span>
                        {!isArchived && roleCategory !== 'admin' && liveEntry?.isLive === true && (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                            Live
                          </span>
                        )}
                      </div>
                      <div className="mt-1 text-xs text-[#646D72] dark:text-[#9AA3A8]">
                        {item.location} ·{' '}
                        {item.carpetAreaSqFt > 0
                          ? `${formatNumber(item.carpetAreaSqFt)} sq.ft carpet`
                          : 'Carpet not provided'}{' '}
                        {item.builtUpAreaSqFt && item.builtUpAreaSqFt > 0
                          ? `· ${formatNumber(item.builtUpAreaSqFt)} sq.ft built-up`
                          : ''}{' '}
                        · {item.furnishing || 'Fit-out not provided'} · {photoCount} photo
                        {photoCount === 1 ? '' : 's'}
                      </div>
                      {item.approvalNote && item.approvalStatus !== 'Approved' && (
                        <p className="mt-1 text-xs text-[#B45309] dark:text-[#FCD34D]">
                          TLC Review Note: {item.approvalNote}
                        </p>
                      )}
                    </button>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <span className="text-base font-bold font-mono-num tabular-nums text-[#202629] dark:text-[#F5F5F2] mr-1">
                        {priceText}
                      </span>

                      {(roleCategory === 'admin' || item.submittedById === activeAccount.id) && (
                        <button
                          type="button"
                          onClick={() => startUploadProperty(item)}
                          className="inline-flex min-h-10 items-center gap-1 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] text-xs font-semibold whitespace-nowrap"
                        >
                          <Edit3 className="w-3.5 h-3.5 text-[#E8622A]" />
                          <span>Edit Property</span>
                        </button>
                      )}

                      {(roleCategory === 'admin' || item.submittedById === activeAccount.id) && (
                        <button
                          type="button"
                          disabled={archivingId === item.id}
                          onClick={() => void handleArchiveToggle(item)}
                          className="inline-flex min-h-10 items-center gap-1 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] text-xs font-medium whitespace-nowrap disabled:opacity-50"
                        >
                          {isArchived ? (
                            <>
                              <RotateCcw className="w-3.5 h-3.5 text-[#16A34A]" />
                              <span>{archivingId === item.id ? 'Restoring…' : 'Restore'}</span>
                            </>
                          ) : (
                            <>
                              <Archive className="w-3.5 h-3.5 text-[#646D72]" />
                              <span>{archivingId === item.id ? 'Archiving…' : 'Archive'}</span>
                            </>
                          )}
                        </button>
                      )}

                      {!isArchived &&
                        (roleCategory === 'admin' ||
                          (roleCategory === 'broker' && liveEntry?.isLive === true) ||
                          (roleCategory === 'owner' &&
                            item.submittedById === activeAccount.id &&
                            item.approvalStatus === 'Approved')) && (
                          <button
                            type="button"
                            onClick={() => onShareProperties([item])}
                            className="inline-flex min-h-10 items-center gap-1 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] text-xs font-medium whitespace-nowrap"
                          >
                            <Share2 className="w-3.5 h-3.5 text-[#E96932]" />
                            <span>Share</span>
                          </button>
                        )}
                    </div>
                  </div>

                  {/* Tap-to-select Availability Chips (Zero dropdowns) */}
                  {!isArchived && (
                    <div
                      role="group"
                      aria-label={`Availability for ${item.propertyCode}`}
                      className="flex flex-wrap items-center gap-1.5 pt-1"
                    >
                      <span className="text-[11px] font-semibold text-[#646D72] dark:text-[#9AA3A8] mr-1">
                        Availability:
                      </span>
                      {availabilityOptions.map((st) => {
                        const selected = item.availabilityStatus === st;
                        return (
                          <button
                            key={st}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => updatePropertyAvailability(item.id, st)}
                            className={`min-h-9 px-2.5 rounded-md border text-[11px] font-semibold transition-colors ${
                              selected
                                ? 'border-[#E96932] bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]'
                                : 'border-[#E6E3DD] dark:border-[#272E34] bg-[#F8F7F4] dark:bg-[#121619] text-[#646D72] dark:text-[#9AA3A8] hover:border-[#E96932]/50'
                            }`}
                          >
                            {st}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
