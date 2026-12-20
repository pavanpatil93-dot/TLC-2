import { apiRequest } from '../lib/apiClient';
import { reviewDue } from '../utils/reviewDue';
import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Edit3,
  FileSpreadsheet,
  RotateCcw,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  AvailabilityStatus,
  InventoryTab,
  PropertyItem,
} from '../types/tlc';
import { useTlcStore } from '../store/useTlcStore';
import {
  canAccessReverificationInventory,
  canApprovePublish,
  getPrimaryRoleCategory,
} from '../utils/permissions';
import {
  formatIndianCurrency,
  formatNumber,
  formatRateValue,
  isRentalTab,
  primaryAmountForProperty,
} from '../utils/calculations';
import {
  AUTHORIZED_MASTER_SHEET_ID,
  buildReverificationWhatsAppMessage,
  buildReverificationWhatsAppUrl,
  isConfirmedAvailableProperty,
  isReverificationRequiredProperty,
  parseMasterSheetCsv,
} from '../utils/masterSheetSync';
import {
  AREA_PRESETS,
  LEASE_BUDGET_PRESETS,
  SALE_BUDGET_PRESETS,
} from '../utils/matching';
import { WhatsAppIcon } from '../components/WhatsAppIcon';

interface ReverificationRequiredScreenProps {
  onOpenProperty: (property: PropertyItem) => void;
}

export const ReverificationRequiredScreen: React.FC<ReverificationRequiredScreenProps> = ({
  onOpenProperty,
}) => {
  const {
    activeAccount,
    properties,
    reverificationRequests,
    requestPropertyReverification,
    approveReverificationAndPublish,
    syncMasterSheetFromServer,
    updatePropertyAvailability,
    startUploadProperty,
    bulkUpsertProperties,
    setRoute,
    notify,
  } = useTlcStore();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const roleCategory = getPrimaryRoleCategory(activeAccount.role);
  const isAdmin = roleCategory === 'admin';
  const canApprove = canApprovePublish(activeAccount.role);

  const [query, setQuery] = useState('');
  const [locationFilter, setLocationFilter] = useState('All');
  const [projectFilter, setProjectFilter] = useState('All');
  const [propertyTypeFilter, setPropertyTypeFilter] = useState('All');
  const [txFilter, setTxFilter] = useState<'All' | 'Lease' | 'Sale' | 'Pre-Leased'>('All');
  const [maxBudget, setMaxBudget] = useState<number | null>(null);
  const [areaRangeKey, setAreaRangeKey] = useState('-');
  const [onlyRequested, setOnlyRequested] = useState(false);
  const publishLocks = useRef(new Set<string>());
  const [publishingIds, setPublishingIds] = useState<Set<string>>(new Set());
  const handlePublish = async (item: PropertyItem) => {
    if (!canApprove || publishLocks.current.has(item.id)) return;
    if (reviewDue(item) && item.lastVerifiedDate) {
      if (!window.confirm('Confirm unchanged terms and status (' + item.availabilityStatus + ') for ' + item.propertyCode + '? This keeps publication unchanged.')) return;
      publishLocks.current.add(item.id);
      setPublishingIds(new Set(publishLocks.current));
      try {
        const {propertyCode,availabilityStatus,lastVerifiedDate,priceOrRent} = item;
        const result = await apiRequest('/api/admin/reverification/'+encodeURIComponent(item.id)+'/confirm',{
          method:'PATCH',body:JSON.stringify({confirmed:true,propertyCode,availabilityStatus,lastVerifiedDate,priceOrRent})
        });
        if (result.ok) window.location.reload();
        else notify(result.message || 'Review could not be confirmed.', 'warning');
      } catch { notify('Refresh to check the review result.', 'warning'); }
      finally { publishLocks.current.delete(item.id); setPublishingIds(new Set(publishLocks.current)); }
      return;
    }
    if (!window.confirm('Confirm current availability and verified details for ' + item.propertyCode + ' before publishing?')) return;
    publishLocks.current.add(item.id);
    setPublishingIds(new Set(publishLocks.current));
    try { await approveReverificationAndPublish(item.id, AvailabilityStatus.AVAILABLE); }
    catch { notify('Publication result could not be confirmed. Refresh inventory before retrying.', 'warning'); }
    finally {
      publishLocks.current.delete(item.id);
      setPublishingIds(new Set(publishLocks.current));
    }
  };
  const syncLock = useRef(false);
  const [syncing, setSyncing] = useState(false);
  const handleSync = async () => {
    if (!isAdmin || syncLock.current) return;
    syncLock.current = true;
    setSyncing(true);
    try { await syncMasterSheetFromServer(); }
    catch { notify('Sync or refresh failed. Check current inventory before retrying.', 'warning'); }
    finally { syncLock.current = false; setSyncing(false); }
  };

  // Active Request Reverification modal state
  const [requestTarget, setRequestTarget] = useState<PropertyItem | null>(null);
  const [requestNote, setRequestNote] = useState('');
  const [submittedWhatsAppUrl, setSubmittedWhatsAppUrl] = useState<string | null>(null);
  const [submittedMessageText, setSubmittedMessageText] = useState<string | null>(null);

  const reverificationItems = useMemo(
    () => properties.filter(item => isReverificationRequiredProperty(item) || (canApprove && reviewDue(item))),
    [properties, canApprove]
  );

  const confirmedCount = useMemo(
    () => properties.filter(isConfirmedAvailableProperty).length,
    [properties]
  );

  const openRequestsByPropertyId = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of reverificationRequests) {
      if (r.status === 'Requested') {
        map.set(r.propertyId, (map.get(r.propertyId) || 0) + 1);
      }
    }
    return map;
  }, [reverificationRequests]);

  const openRequestList = useMemo(
    () => reverificationRequests.filter((r) => r.status === 'Requested'),
    [reverificationRequests]
  );

  const locationOptions = useMemo(() => {
    const set = new Set<string>();
    for (const p of reverificationItems) {
      if (p.location?.trim()) set.add(p.location.trim());
    }
    return Array.from(set).sort();
  }, [reverificationItems]);

  const projectOptions = useMemo(() => {
    const set = new Set<string>();
    for (const p of reverificationItems) {
      if (locationFilter !== 'All' && p.location !== locationFilter) continue;
      if (p.projectName?.trim()) set.add(p.projectName.trim());
    }
    return Array.from(set).sort();
  }, [reverificationItems, locationFilter]);

  const propertyTypeOptions = useMemo(() => {
    const set = new Set<string>();
    for (const p of reverificationItems) {
      const label = (p.propertyType || p.tab || '').trim();
      if (label) set.add(label);
    }
    return Array.from(set).sort();
  }, [reverificationItems]);

  const budgetPresets =
    txFilter === 'Sale' || txFilter === 'Pre-Leased'
      ? SALE_BUDGET_PRESETS
      : LEASE_BUDGET_PRESETS;

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    const [minAreaStr, maxAreaStr] = areaRangeKey.split('-');
    const minArea = minAreaStr ? Number(minAreaStr) : null;
    const maxArea = maxAreaStr ? Number(maxAreaStr) : null;

    return reverificationItems.filter((p) => {
      if (onlyRequested && !openRequestsByPropertyId.has(p.id)) return false;
      if (locationFilter !== 'All' && p.location !== locationFilter) return false;
      if (projectFilter !== 'All' && p.projectName !== projectFilter) return false;

      if (propertyTypeFilter !== 'All') {
        const pt = (p.propertyType || p.tab || '').trim();
        if (pt !== propertyTypeFilter) return false;
      }

      if (txFilter === 'Lease' && !isRentalTab(p.tab)) return false;
      if (txFilter === 'Sale' && (isRentalTab(p.tab) || p.tab === InventoryTab.PRE_LEASED)) {
        return false;
      }
      if (txFilter === 'Pre-Leased' && p.tab !== InventoryTab.PRE_LEASED) return false;

      const builtUp = p.builtUpAreaSqFt ?? 0;
      if ((minArea != null || maxArea != null) && (!Number.isFinite(builtUp) || builtUp <= 0)) return false;
      if (minArea != null && builtUp < minArea) return false;
      if (maxArea != null && builtUp > maxArea) return false;

      const amt = primaryAmountForProperty(p);
      if (maxBudget != null && amt > 0 && amt > maxBudget) return false;

      if (q) {
        const hay = `${p.propertyCode} ${p.projectName} ${p.location} ${p.propertyType} ${p.furnishing}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    reverificationItems,
    onlyRequested,
    openRequestsByPropertyId,
    locationFilter,
    projectFilter,
    propertyTypeFilter,
    txFilter,
    areaRangeKey,
    maxBudget,
    query,
  ]);

  const resetFilters = () => {
    setQuery('');
    setLocationFilter('All');
    setProjectFilter('All');
    setPropertyTypeFilter('All');
    setTxFilter('All');
    setMaxBudget(null);
    setAreaRangeKey('-');
    setOnlyRequested(false);
  };

  const handleOpenReverifyModal = (item: PropertyItem) => {
    setRequestTarget(item);
    setRequestNote('');
    setSubmittedWhatsAppUrl(null);
    setSubmittedMessageText(null);
  };

  const handleSubmitReverification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requestTarget) return;
    const res = await requestPropertyReverification(requestTarget, requestNote);
    if (!res.ok) return;
    const requester = {
      name: activeAccount.name,
      role: activeAccount.role,
      company: activeAccount.company,
    };
    setSubmittedWhatsAppUrl(
      res.whatsappUrl || buildReverificationWhatsAppUrl(requestTarget, requester, requestNote)
    );
    setSubmittedMessageText(
      buildReverificationWhatsAppMessage(requestTarget, requester, requestNote)
    );
  };

  const handleCopyMessage = async () => {
    if (!submittedMessageText) return;
    try {
      await navigator.clipboard.writeText(submittedMessageText);
      notify('Reverification WhatsApp message copied', 'success');
    } catch {
      notify('Unable to copy automatically — please select and copy text.', 'warning');
    }
  };

  const handleCsvFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const parsed = parseMasterSheetCsv(text);
    if (parsed.length === 0) {
      notify('No valid property rows found in CSV file.', 'warning');
    } else {
      bulkUpsertProperties(parsed);
    }
    e.target.value = '';
  };

  // Access guard (belt-and-suspenders in addition to router check)
  if (!canAccessReverificationInventory(activeAccount.role, activeAccount.status)) {
    return (
      <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-8 text-center space-y-3">
        <AlertTriangle className="w-6 h-6 text-[#D97706] mx-auto" />
        <h2 className="text-base font-bold">Restricted to Registered Brokers &amp; TLC Admins</h2>
        <p className="text-xs text-[#646D72] dark:text-[#9AA3A8] max-w-md mx-auto">
          Reverification Required inventory is accessible only to registered Brokers and authorized TLC Admins.
        </p>
        <button
          type="button"
          onClick={() => setRoute('explore')}
          className="px-4 py-2 rounded-lg bg-[#E96932] text-[#121619] text-xs font-semibold"
        >
          Browse Confirmed Inventory
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header & Clear Inventory Separation Summary */}
      <div className="flex flex-wrap items-end justify-between gap-4 pb-4 border-b border-[#E6E3DD] dark:border-[#272E34]">
        <div>
          <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
            Master Sheet Snapshot ({AUTHORIZED_MASTER_SHEET_ID.slice(0, 12)}…) · Registered Brokers &amp; Admins Only
          </div>
          <h2 className="mt-1 text-xl font-bold tracking-tight text-[#202629] dark:text-[#F5F5F2]">
            {isAdmin ? 'Property Verification Centre' : 'Reverification Required Inventory'}
          </h2>
          <p className="mt-0.5 text-xs text-[#646D72] dark:text-[#9AA3A8]">
            Historical listings whose current availability and commercials require TLC reconfirmation before client commitment. Sold, leased, and withdrawn listings are excluded.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setRoute('explore')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <CheckCircle2 className="w-3.5 h-3.5 text-[#16A34A]" />
            <span>Confirmed Inventory ({confirmedCount})</span>
          </button>

          {isAdmin && (
            <>
              <button
                type="button"
                onClick={() => void handleSync()}
                disabled={syncing}
                aria-busy={syncing}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{syncing ? 'Syncing Master Sheet…' : 'Sync Live Master Sheet'}</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,text/csv"
                onChange={handleCsvFileUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#202629] dark:bg-[#F5F5F2] text-white dark:text-[#121619] text-xs font-semibold whitespace-nowrap shrink-0 hover:opacity-90"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Import Master Sheet CSV</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* KPI Strip: Clear Distinction vs Confirmed Inventory */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4">
          <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Reverification Required</div>
          <div className="mt-1 text-2xl font-bold font-mono-num tabular-nums text-[#B45309] dark:text-[#FBBF24]">
            {reverificationItems.length}
          </div>
          <div className="mt-0.5 text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
            Availability Requires Reconfirmation
          </div>
        </div>

        <button
          type="button"
          onClick={() => setRoute('explore')}
          className="text-left rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 hover:border-[#16A34A]/50 transition-colors"
        >
          <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Confirmed Available</div>
          <div className="mt-1 text-2xl font-bold font-mono-num tabular-nums text-[#15803D] dark:text-[#4ADE80]">
            {confirmedCount}
          </div>
          <div className="mt-0.5 text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
            TLC Verified &amp; Live Inventory
          </div>
        </button>

        <button
          type="button"
          onClick={() => setOnlyRequested((v) => !v)}
          className={`text-left rounded-xl border p-4 transition-colors ${
            onlyRequested
              ? 'border-[#E96932] bg-[#FFF1EB] dark:bg-[#2B201B]'
              : 'border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] hover:border-[#E96932]/50'
          }`}
        >
          <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Open Reverification Requests</div>
          <div className="mt-1 text-2xl font-bold font-mono-num tabular-nums text-[#202629] dark:text-[#F5F5F2]">
            {openRequestList.length}
          </div>
          <div className="mt-0.5 text-[11px] text-[#B84514] dark:text-[#F48A5D]">
            {onlyRequested ? 'Showing requested only (click to clear)' : 'Click to filter requested units'}
          </div>
        </button>

        <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4">
          <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Matching Current Filters</div>
          <div className="mt-1 text-2xl font-bold font-mono-num tabular-nums text-[#202629] dark:text-[#F5F5F2]">
            {filteredItems.length}
          </div>
          <div className="mt-0.5 text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
            {locationOptions.length} micro-markets · {projectOptions.length} projects
          </div>
        </div>
      </div>

      {/* Admin Live Broker Request Queue Banner */}
      {isAdmin && openRequestList.length > 0 && (
        <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20]">
          <div className="px-5 py-3.5 border-b border-[#ECE9E3] dark:border-[#252C32] flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold">Pending Broker Reverification Requests</h3>
              <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                Verify availability and click Verify &amp; Publish to promote directly into Confirmed Inventory
              </p>
            </div>
            <span className="text-xs font-mono-num font-semibold text-[#B84514] dark:text-[#F48A5D]">
              {openRequestList.length} open
            </span>
          </div>
          <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32]">
            {openRequestList.slice(0, 5).map((req) => {
              const targetProp = properties.find((p) => p.id === req.propertyId);
              return (
                <div
                  key={req.id}
                  className="px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                      {req.propertyCode} · {req.projectName} ({req.location})
                    </div>
                    <div className="text-[#646D72] dark:text-[#9AA3A8]">
                      Requested by {req.requestedByName} ({req.requestedByRole}) on {req.requestedAt}
                      {req.note ? ` · "${req.note}"` : ''}
                    </div>
                  </div>
                  {targetProp && canApprove && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => startUploadProperty(targetProp)}
                        className="px-3 py-1.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-medium hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => void handlePublish(targetProp)}
                        disabled={publishingIds.has(targetProp.id)}
                        aria-busy={publishingIds.has(targetProp.id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#16A34A] hover:bg-[#15803D] text-white font-semibold"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>{publishingIds.has(targetProp.id) ? 'Saving…' : reviewDue(targetProp) && targetProp.lastVerifiedDate ? 'Confirm unchanged' : 'Verify & Publish'}</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Filter Bar: Location, Project, Property Type, Transaction Type, Budget, Area */}
      <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-[#737C82] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search code (LO-029), project (WTC), location..."
              className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] pl-9 pr-3 py-2 text-xs"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Transaction Type Segmented Control */}
            <div className="inline-flex items-center p-0.5 rounded-lg bg-[#F4F2EE] dark:bg-[#121619] border border-[#E6E3DD] dark:border-[#272E34]">
              {(['All', 'Lease', 'Sale', 'Pre-Leased'] as const).map((tx) => (
                <button
                  key={tx}
                  type="button"
                  onClick={() => {
                    setTxFilter(tx);
                    setMaxBudget(null);
                  }}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap ${
                    txFilter === tx
                      ? 'bg-[#202629] text-white dark:bg-[#F5F5F2] dark:text-[#121619]'
                      : 'text-[#646D72] dark:text-[#9AA3A8]'
                  }`}
                >
                  {tx}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-medium text-[#646D72] hover:text-[#202629] dark:hover:text-[#F5F5F2] whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
          <select
            aria-label="Filter by location"
            value={locationFilter}
            onChange={(e) => {
              setLocationFilter(e.target.value);
              setProjectFilter('All');
            }}
            className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 py-2 text-xs font-medium"
          >
            <option value="All">All Locations ({locationOptions.length})</option>
            {locationOptions.map((loc) => (
              <option key={loc} value={loc}>
                {loc}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by project"
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value)}
            className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 py-2 text-xs font-medium"
          >
            <option value="All">All Projects ({projectOptions.length})</option>
            {projectOptions.map((proj) => (
              <option key={proj} value={proj}>
                {proj}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by property type"
            value={propertyTypeFilter}
            onChange={(e) => setPropertyTypeFilter(e.target.value)}
            className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 py-2 text-xs font-medium"
          >
            <option value="All">All Property Types</option>
            {propertyTypeOptions.map((pt) => (
              <option key={pt} value={pt}>
                {pt}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by budget"
            value={maxBudget ?? ''}
            onChange={(e) => setMaxBudget(e.target.value ? Number(e.target.value) : null)}
            className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 py-2 text-xs font-medium"
          >
            {budgetPresets.map((bp) => (
              <option key={bp.label} value={bp.value ?? ''}>
                {bp.value ? `Budget: Up to ${bp.label}` : 'Any Budget'}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by built-up area"
            value={areaRangeKey}
            onChange={(e) => setAreaRangeKey(e.target.value)}
            className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 py-2 text-xs font-medium"
          >
            {AREA_PRESETS.map((ap) => (
              <option key={ap.label} value={`${ap.min ?? ''}-${ap.max ?? ''}`}>
                {ap.label === 'Any' ? 'Any Carpet Area' : `Area: ${ap.label}`}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Inventory Table / List */}
      <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] overflow-hidden">
        {filteredItems.length === 0 ? (
          <div className="p-8 text-center space-y-2.5">
            <p className="text-sm font-semibold text-[#202629] dark:text-[#F5F5F2]">
              No matching properties in Reverification Required
            </p>
            <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
              Try broadening location, project, budget, or area filters.
            </p>
            <button
              type="button"
              onClick={resetFilters}
              className="px-4 py-2 rounded-lg bg-[#E96932] text-[#121619] text-xs font-semibold"
            >
              Clear Filters
            </button>
          </div>
        ) : (
          <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32]">
            {filteredItems.map((item) => {
              const isRental = isRentalTab(item.tab);
              const amount = primaryAmountForProperty(item);
              const ratePsf =
                amount > 0 && item.builtUpAreaSqFt != null && Number.isFinite(item.builtUpAreaSqFt) && item.builtUpAreaSqFt > 0 ? amount / item.builtUpAreaSqFt : null;
              const openReqs = openRequestsByPropertyId.get(item.id) || 0;

              return (
                <div
                  key={item.id}
                  className="p-4 sm:px-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-[#FAF9F6] dark:hover:bg-[#1B2126]"
                >
                  {/* Property Specifications (Owner/Broker Confidential Info Strictly Omitted for Non-Admins) */}
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                      <button
                        type="button"
                        onClick={() => onOpenProperty(item)}
                        className="font-mono-num font-bold text-[#202629] dark:text-[#F5F5F2] hover:text-[#E96932]"
                      >
                        {item.propertyCode}
                      </button>
                      <span aria-hidden="true" className="text-[#C8C2B8]">·</span>
                      <span className="font-medium text-[#525A5F] dark:text-[#A5AEB4]">
                        {item.propertyType || item.tab}
                      </span>
                      <span aria-hidden="true" className="text-[#C8C2B8]">·</span>
                      <span className="font-medium text-[#202629] dark:text-[#F5F5F2]">
                        {isRental ? 'Lease' : item.transactionType || 'Sale'}
                      </span>
                      <span aria-hidden="true" className="text-[#C8C2B8]">·</span>
                      <span className="font-semibold text-[#B45309] dark:text-[#FBBF24]">
                        Availability Requires Reconfirmation
                      </span>
                      {openReqs > 0 && (
                        <>
                          <span aria-hidden="true" className="text-[#C8C2B8]">·</span>
                          <span className="font-semibold text-[#E96932]">
                            Reverification Requested ({openReqs})
                          </span>
                        </>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => onOpenProperty(item)}
                      className="text-left block"
                    >
                      <span className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2] hover:underline">
                        {item.projectName}
                      </span>
                      <span className="ml-2 text-xs text-[#646D72] dark:text-[#9AA3A8]">
                        {item.location}, Pune
                        {isAdmin && item.unitNumber && item.unitNumber !== '-'
                          ? ` · Unit ${item.unitNumber}`
                          : ''}
                      </span>
                    </button>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#646D72] dark:text-[#9AA3A8]">
                      <span className="font-mono-num tabular-nums">
                        Carpet: <strong className="text-[#202629] dark:text-[#F5F5F2]">{item.carpetAreaSqFt > 0 ? `${formatNumber(item.carpetAreaSqFt)} sq.ft` : '—'}</strong>
                      </span>
                      {item.builtUpAreaSqFt ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-num tabular-nums">
                            Built-up: {formatNumber(item.builtUpAreaSqFt)} sq.ft
                          </span>
                        </>
                      ) : null}
                      <span aria-hidden="true">·</span>
                      <span>{item.furnishing || 'Furnishing Not Specified'}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-num tabular-nums">
                        {canApprove && reviewDue(item) && <strong>Follow-up due · </strong>}Last Verified: {item.lastVerifiedDate?.trim() || 'Not Yet Verified'}
                      </span>
                    </div>
                  </div>

                  {/* Asking Price & Role-Scoped Actions */}
                  <div className="flex flex-wrap items-center justify-between lg:justify-end gap-3 shrink-0">
                    <div className="text-left lg:text-right mr-1">
                      <div className="text-sm font-bold font-mono-num tabular-nums text-[#202629] dark:text-[#F5F5F2]">
                        {amount > 0 ? formatIndianCurrency(amount, isRental) : 'Price on Request'}
                      </div>
                      <div className="text-[11px] font-mono-num tabular-nums text-[#646D72] dark:text-[#9AA3A8]">
                        {ratePsf ? `${formatRateValue(ratePsf)} / sq.ft Built-up` : 'Rate N/A'}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleOpenReverifyModal(item)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E96932] text-[#B84514] dark:text-[#F48A5D] hover:bg-[#FFF1EB] dark:hover:bg-[#2B201B] text-xs font-semibold whitespace-nowrap shrink-0"
                      >
                        <WhatsAppIcon className="w-3.5 h-3.5 text-[#25D366]" />
                        <span>Request Reverification</span>
                      </button>

                      {isAdmin && (
                        <>
                          <select
                            aria-label={`Update availability for ${item.propertyCode}`}
                            value={item.availabilityStatus}
                            onChange={(e) =>
                              updatePropertyAvailability(
                                item.id,
                                e.target.value as AvailabilityStatus
                              )
                            }
                            className="rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 py-1.5 text-xs"
                          >
                            <option value={AvailabilityStatus.NOT_CONFIRMED}>Not Confirmed</option>
                            <option value={AvailabilityStatus.AVAILABLE}>Available</option>
                            <option value={AvailabilityStatus.ON_HOLD}>On Hold</option>
                            <option value={AvailabilityStatus.UNDER_NEGOTIATION}>Under Negotiation</option>
                            <option value={AvailabilityStatus.LEASED}>Leased (Remove)</option>
                            <option value={AvailabilityStatus.SOLD}>Sold (Remove)</option>
                            <option value={AvailabilityStatus.WITHDRAWN}>Withdrawn (Remove)</option>
                            <option value={AvailabilityStatus.NOT_AVAILABLE}>Not Available (Remove)</option>
                          </select>

                          <button
                            type="button"
                            onClick={() => startUploadProperty(item)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] text-xs font-medium whitespace-nowrap"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>Edit</span>
                          </button>

                          {canApprove && (
                            <button
                              type="button"
                              onClick={() => void handlePublish(item)}
                        disabled={publishingIds.has(item.id)}
                        aria-busy={publishingIds.has(item.id)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-semibold whitespace-nowrap shrink-0"
                            >
                              <ShieldCheck className="w-3.5 h-3.5" />
                              <span>{publishingIds.has(item.id) ? 'Saving…' : reviewDue(item) && item.lastVerifiedDate ? 'Confirm unchanged' : 'Verify & Publish'}</span>
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Request Reverification Modal (Logs to TLC Admin Queue + Direct WhatsApp Notification to +91 9766880099) */}
      {requestTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setRequestTarget(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-lg rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-5 space-y-4">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#ECE9E3] dark:border-[#252C32]">
              <div>
                <div className="text-xs font-semibold text-[#B45309] dark:text-[#FBBF24]">
                  Availability Requires Reconfirmation
                </div>
                <h3 className="mt-0.5 text-base font-bold text-[#202629] dark:text-[#F5F5F2]">
                  Request Reverification · {requestTarget.propertyCode}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setRequestTarget(null)}
                aria-label="Close modal"
                className="p-1.5 rounded-lg hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-lg border border-[#ECE9E3] dark:border-[#252C32] bg-[#F8F7F4] dark:bg-[#121619] p-3.5 text-xs space-y-1">
              <div className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                {requestTarget.projectName} · {requestTarget.location}, Pune
              </div>
              <div className="text-[#646D72] dark:text-[#9AA3A8] font-mono-num tabular-nums">
                {formatNumber(requestTarget.carpetAreaSqFt)} sq.ft Carpet
                {requestTarget.builtUpAreaSqFt
                  ? ` · ${formatNumber(requestTarget.builtUpAreaSqFt)} sq.ft Built-up`
                  : ''}{' '}
                · {requestTarget.furnishing}
              </div>
              <div className="text-[#646D72] dark:text-[#9AA3A8] font-mono-num tabular-nums">
                Asking:{' '}
                <strong className="text-[#202629] dark:text-[#F5F5F2]">
                  {formatIndianCurrency(
                    primaryAmountForProperty(requestTarget),
                    isRentalTab(requestTarget.tab)
                  )}
                </strong>{' '}
                · Last Verified: {requestTarget.lastVerifiedDate?.trim() || 'Not Yet Verified'}
              </div>
            </div>

            {!submittedWhatsAppUrl ? (
              <form onSubmit={handleSubmitReverification} className="space-y-3 text-xs">
                <div>
                  <label className="block font-medium mb-1">
                    Client Requirement / Urgency Note (Optional)
                  </label>
                  <textarea
                    rows={3}
                    value={requestNote}
                    onChange={(e) => setRequestNote(e.target.value)}
                    placeholder="e.g. Client ready for site visit tomorrow at 3 PM, please confirm live availability and final rent..."
                    className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
                  />
                </div>
                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setRequestTarget(null)}
                    className="px-3.5 py-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-medium"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] font-semibold"
                  >
                    Submit &amp; Prepare TLC WhatsApp
                  </button>
                </div>
              </form>
            ) : (
              <div className="space-y-3 text-xs">
                <div className="rounded-lg border border-[#86EFAC] bg-[#F0FDF4] dark:bg-[#132A1B] dark:border-[#166534] p-3 text-[#166534] dark:text-[#86EFAC]">
                  Reverification request logged with TLC Admin Desk. Send the pre-filled WhatsApp alert to +91 9766880099 for immediate reconfirmation.
                </div>

                <pre className="rounded-lg border border-[#ECE9E3] dark:border-[#252C32] bg-[#F8F7F4] dark:bg-[#121619] p-3 text-[11px] whitespace-pre-wrap font-mono overflow-x-auto max-h-44">
                  {submittedMessageText}
                </pre>

                <div className="flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={handleCopyMessage}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-medium hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Message</span>
                  </button>
                  <a
                    href={submittedWhatsAppUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#25D366] hover:bg-[#1EBE5B] text-white font-semibold"
                  >
                    <WhatsAppIcon className="w-3.5 h-3.5" />
                    <span>Notify TLC on WhatsApp</span>
                  </a>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
