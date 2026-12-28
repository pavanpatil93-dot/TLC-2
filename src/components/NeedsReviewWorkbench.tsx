import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  GitMerge,
  Loader2,
  Phone,
  X,
} from 'lucide-react';
import {
  ArchiveStatus,
  AvailabilityStatus,
  UserRole,
  VerificationStatus,
  type PropertyItem,
} from '../types/tlc';
import { tlcApi } from '../lib/apiClient';
import { useTlcStore } from '../store/useTlcStore';
import { basicPropertyVerificationMissing } from '../utils/basicPropertyVerification';
import { findSilentDuplicateUnitMatches } from '../utils/aiPropertyParser';
import {
  buildEnrichAndMergePatch,
  classifyReviewSourceBucket,
  type ReviewSourceBucket,
} from '../utils/needsReviewMerge';
import {
  formatIndianCurrency,
  formatNumber,
  isRentalTab,
  primaryAmountForProperty,
} from '../utils/calculations';
import { buildPropertySeoSlug } from '../utils/seoUrls';

type WorkbenchTab = 'All' | ReviewSourceBucket;

const TABS: readonly WorkbenchTab[] = [
  'All',
  'WhatsApp',
  'Owner',
  'Broker',
  'Developer',
  'Reverification',
];

const FRESH_PRIORITY: Record<ReviewSourceBucket, number> = {
  WhatsApp: 0,
  Owner: 1,
  Broker: 2,
  Developer: 3,
  Reverification: 4,
};

export interface NeedsReviewWorkbenchProps {
  /** Optional WhatsApp queue row id mapping keyed by property id */
  whatsappReviewIdByPropId?: Record<string, string>;
}

export const NeedsReviewWorkbench: React.FC<NeedsReviewWorkbenchProps> = ({
  whatsappReviewIdByPropId,
}) => {
  const {
    properties,
    projects,
    activeAccount,
    refreshLiveWorkspace,
    refreshAdminSummary,
    notify,
  } = useTlcStore();

  const isSuperAdmin =
    activeAccount.role === UserRole.SUPER_ADMIN && activeAccount.status === 'Active';

  const [activeTab, setActiveTab] = useState<WorkbenchTab>('All');
  const [selectedItem, setSelectedItem] = useState<PropertyItem | null>(null);
  const [busy, setBusy] = useState(false);
  const [drawerError, setDrawerError] = useState<string | null>(null);

  // Inline "Complete Remaining Details" form state
  const [editProjectName, setEditProjectName] = useState('');
  const [editProjectId, setEditProjectId] = useState('');
  const [editLocation, setEditLocation] = useState('');
  const [editUnitNumber, setEditUnitNumber] = useState('');
  const [editArea, setEditArea] = useState('');
  const [editPrice, setEditPrice] = useState('');
  const [editOwnerName, setEditOwnerName] = useState('');
  const [editOwnerPhone, setEditOwnerPhone] = useState('');
  const [editAvailability, setEditAvailability] = useState<AvailabilityStatus>(
    AvailabilityStatus.AVAILABLE
  );

  const reviewItems = useMemo(() => {
    const candidates = properties.filter((p) => {
      if (p.portfolio !== 'Commercial') return false;
      if (p.archiveStatus === ArchiveStatus.ARCHIVED) return false;
      return (
        p.approvalStatus === 'Pending Review' ||
        p.verificationStatus !== VerificationStatus.VERIFIED ||
        p.availabilityStatus === AvailabilityStatus.NOT_CONFIRMED
      );
    });

    return candidates
      .map((item) => ({
        item,
        bucket: classifyReviewSourceBucket(item),
      }))
      .sort((a, b) => {
        const pa = FRESH_PRIORITY[a.bucket];
        const pb = FRESH_PRIORITY[b.bucket];
        if (pa !== pb) return pa - pb;
        return String(b.item.lastUpdated || '').localeCompare(String(a.item.lastUpdated || ''));
      });
  }, [properties]);

  const counts = useMemo(() => {
    const map: Record<WorkbenchTab, number> = {
      All: reviewItems.length,
      WhatsApp: 0,
      Owner: 0,
      Broker: 0,
      Developer: 0,
      Reverification: 0,
    };
    for (const row of reviewItems) {
      map[row.bucket] += 1;
    }
    return map;
  }, [reviewItems]);

  const visibleItems = useMemo(
    () =>
      activeTab === 'All'
        ? reviewItems.slice(0, 40)
        : reviewItems.filter((r) => r.bucket === activeTab).slice(0, 40),
    [reviewItems, activeTab]
  );

  const openDrawer = (p: PropertyItem) => {
    setSelectedItem(p);
    setDrawerError(null);
    setEditProjectName(p.projectName || '');
    setEditProjectId(p.projectId || '');
    setEditLocation(p.location || '');
    setEditUnitNumber(p.unitNumber || '');
    const areaVal = p.carpetAreaSqFt || p.builtUpAreaSqFt || p.saleableAreaSqFt || 0;
    setEditArea(areaVal > 0 ? String(areaVal) : '');
    const priceVal = primaryAmountForProperty(p);
    setEditPrice(priceVal > 0 ? String(priceVal) : '');
    setEditOwnerName(
      (p.ownerName && p.ownerName !== 'TLC Protected Owner' ? p.ownerName : '') ||
        p.brokerName ||
        ''
    );
    setEditOwnerPhone(p.ownerPhone || p.brokerPhone || '');
    setEditAvailability(
      p.availabilityStatus === AvailabilityStatus.NOT_CONFIRMED
        ? AvailabilityStatus.AVAILABLE
        : p.availabilityStatus
    );
  };

  const selectedDuplicates = useMemo(() => {
    if (!selectedItem) return [];
    const candidate: PropertyItem = {
      ...selectedItem,
      projectId: editProjectId || selectedItem.projectId,
      projectName: editProjectName || selectedItem.projectName,
      unitNumber: editUnitNumber || selectedItem.unitNumber,
    };
    return findSilentDuplicateUnitMatches(candidate, properties).filter(
      (m) => m.id !== selectedItem.id
    );
  }, [selectedItem, editProjectId, editProjectName, editUnitNumber, properties]);

  const selectedMissing = useMemo(() => {
    if (!selectedItem) return [];
    const areaNum = Number(editArea) || 0;
    const priceNum = Number(editPrice) || 0;
    const candidate: PropertyItem = {
      ...selectedItem,
      projectName: editProjectName.trim(),
      location: editLocation.trim(),
      carpetAreaSqFt: areaNum > 0 ? areaNum : selectedItem.carpetAreaSqFt,
      priceOrRent: priceNum > 0 ? priceNum : selectedItem.priceOrRent,
      ownerName: editOwnerName.trim(),
      ownerPhone: editOwnerPhone.trim(),
      availabilityStatus: editAvailability,
    };
    return basicPropertyVerificationMissing(candidate);
  }, [
    selectedItem,
    editProjectName,
    editLocation,
    editArea,
    editPrice,
    editOwnerName,
    editOwnerPhone,
    editAvailability,
  ]);

  const handlePublishSelected = async () => {
    if (!selectedItem) return;
    setBusy(true);
    setDrawerError(null);
    try {
      const today = new Date().toISOString().slice(0, 10);
      const areaNum = Number(editArea) || 0;
      const priceNum = Number(editPrice) || 0;
      const isLease = isRentalTab(selectedItem.tab);
      const patch: Partial<PropertyItem> = {
        projectName: editProjectName.trim() || selectedItem.projectName,
        projectId: editProjectId.trim() || undefined,
        location: editLocation.trim() || selectedItem.location,
        unitNumber: editUnitNumber.trim(),
        carpetAreaSqFt: areaNum > 0 ? areaNum : selectedItem.carpetAreaSqFt,
        builtUpAreaSqFt:
          selectedItem.builtUpAreaSqFt && selectedItem.builtUpAreaSqFt > 0
            ? selectedItem.builtUpAreaSqFt
            : areaNum > 0
              ? areaNum
              : selectedItem.builtUpAreaSqFt,
        priceOrRent: priceNum > 0 ? priceNum : selectedItem.priceOrRent,
        ...(isLease
          ? { rent: priceNum > 0 ? priceNum : selectedItem.rent }
          : { priceSale: priceNum > 0 ? priceNum : selectedItem.priceSale }),
        ownerName: editOwnerName.trim() || selectedItem.ownerName,
        ownerPhone: editOwnerPhone.trim() || selectedItem.ownerPhone,
        availabilityStatus: editAvailability,
        verificationStatus: VerificationStatus.VERIFIED,
        approvalStatus: 'Approved',
        lastVerifiedDate: today,
        verifiedBy: activeAccount.name || 'Super Admin',
      };

      const res = await tlcApi.updateProperty(selectedItem.id, patch, true, {
        confirmDistinctUnit: true,
      });
      if (!res.ok) {
        setDrawerError(res.message || 'Could not publish listing.');
        return;
      }

      const publishedItem = res.data?.item ?? { ...selectedItem, ...patch };
      const waReviewId = whatsappReviewIdByPropId?.[selectedItem.id];
      if (waReviewId) {
        try {
          const liveUrl = `https://www.theleasingcompany.in/property/${encodeURIComponent(
            buildPropertySeoSlug(publishedItem)
          )}`;
          await tlcApi.markWhatsappIntakePublished(waReviewId, {
            title: publishedItem.projectName,
            liveUrl,
            linkedUnitId: publishedItem.id,
            linkedProjectId: publishedItem.projectId || null,
          });
        } catch {
          // Non-blocking: listing remains live even if WhatsApp send fails
        }
      }

      notify(`Published ${publishedItem.propertyCode} live!`, 'success');
      setSelectedItem(null);
      await Promise.all([refreshLiveWorkspace(false), refreshAdminSummary()]);
    } catch (err) {
      setDrawerError(err instanceof Error ? err.message : 'Unexpected publish error.');
    } finally {
      setBusy(false);
    }
  };

  const handleEnrichAndMerge = async (target: PropertyItem) => {
    if (!selectedItem) return;
    setBusy(true);
    setDrawerError(null);
    try {
      const linkedProject =
        projects.find((pr) => pr.id === (target.projectId || editProjectId)) ?? null;
      const incomingCandidate: PropertyItem = {
        ...selectedItem,
        projectId: editProjectId || selectedItem.projectId,
        projectName: editProjectName || selectedItem.projectName,
        location: editLocation || selectedItem.location,
        unitNumber: editUnitNumber || selectedItem.unitNumber,
        ownerName: editOwnerName || selectedItem.ownerName,
        ownerPhone: editOwnerPhone || selectedItem.ownerPhone,
      };
      const { patch, mergedPhotoCount } = buildEnrichAndMergePatch(
        target,
        incomingCandidate,
        linkedProject
      );
      if (Object.keys(patch).length > 0) {
        const updateRes = await tlcApi.updateProperty(target.id, patch, false);
        if (!updateRes.ok) {
          setDrawerError(updateRes.message || 'Could not merge details into live listing.');
          return;
        }
      }
      await tlcApi.updateProperty(
        selectedItem.id,
        {
          approvalStatus: 'Rejected',
          approvalNote: `Merged into live listing ${target.propertyCode}`,
        },
        false
      );
      await tlcApi.archiveProperty(selectedItem.id, true).catch(() => undefined);

      notify(
        `Merged into 1 live listing (${target.propertyCode})${
          mergedPhotoCount > 0 ? ` + ${mergedPhotoCount} photo(s)` : ''
        } and archived duplicate.`,
        'success'
      );
      setSelectedItem(null);
      await Promise.all([refreshLiveWorkspace(false), refreshAdminSummary()]);
    } catch (err) {
      setDrawerError(err instanceof Error ? err.message : 'Unexpected merge error.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      data-needs-review-workbench="true"
      className="space-y-3 text-xs"
    >
      {/* Role Filter Tabs with live count badges */}
      <div
        role="tablist"
        aria-label="Needs Review source tabs"
        className="flex flex-wrap gap-1.5"
      >
        {TABS.map((t) => {
          const active = activeTab === t;
          return (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(t)}
              className={`min-h-9 inline-flex items-center gap-1.5 rounded-full px-3 text-xs font-semibold border transition-colors ${
                active
                  ? 'bg-[#202629] text-white border-[#202629] dark:bg-[#E96932] dark:text-[#121619] dark:border-[#E96932]'
                  : 'bg-[#FAF9F6] dark:bg-[#121619] text-[#525A5F] dark:text-[#B4BDC2] border-[#DCD8D0] dark:border-[#2F373D] hover:border-[#E96932]'
              }`}
            >
              <span>{t}</span>
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                  active
                    ? 'bg-white/20 text-inherit'
                    : 'bg-[#ECE9E3] dark:bg-[#232A30] text-[#202629] dark:text-[#F5F5F2]'
                }`}
              >
                {counts[t]}
              </span>
            </button>
          );
        })}
      </div>

      {/* Consistent Card List */}
      {visibleItems.length === 0 ? (
        <div className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-[#FAF9F6] dark:bg-[#121619] p-6 text-center text-[#646D72] dark:text-[#9AA3A8]">
          No items waiting in <strong>{activeTab}</strong>.
        </div>
      ) : (
        <ul className="divide-y divide-[#ECE9E3] dark:divide-[#252C32] rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20]">
          {visibleItems.map(({ item: p, bucket }) => {
            const linkedProject = p.projectId
              ? projects.find((pr) => pr.id === p.projectId)
              : undefined;
            const unitCover =
              (!p.coverImageIsProjectFallback && p.coverImageUrl) ||
              p.mediaItems?.find((m) => m?.url && (!m.scope || m.scope === 'UNIT'))?.url ||
              p.images?.[0] ||
              '';
            const buildingCover =
              (p.coverImageIsProjectFallback && p.coverImageUrl) ||
              linkedProject?.coverImageUrl ||
              '';
            const thumbUrl = unitCover || buildingCover;
            const hasNoUnitPhotos = !unitCover;
            const missing = basicPropertyVerificationMissing(p);
            const amount = primaryAmountForProperty(p);
            const area = p.carpetAreaSqFt || p.builtUpAreaSqFt || 0;
            const psf = amount > 0 && area > 0 ? Math.round(amount / area) : null;
            const pocName =
              (p.ownerName && p.ownerName !== 'TLC Protected Owner' ? p.ownerName : '') ||
              p.brokerName ||
              '';
            const pocPhone = (p.ownerPhone || p.brokerPhone || '').trim();

            return (
              <li
                key={p.id}
                className="flex flex-wrap sm:flex-nowrap items-start justify-between gap-3 p-3"
              >
                <div className="flex min-w-0 flex-1 items-start gap-2.5">
                  <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-lg border border-[#E6E3DD] dark:border-[#2F373D] bg-[#F4F2EE] dark:bg-[#121619]">
                    {thumbUrl ? (
                      <img
                        src={thumbUrl}
                        alt={p.projectName || p.propertyCode}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <span className="flex h-full w-full items-center justify-center text-[#9AA3A8]">
                        <Building2 className="h-5 w-5" aria-hidden="true" />
                      </span>
                    )}
                    {hasNoUnitPhotos && buildingCover && (
                      <span className="absolute bottom-1 left-1 rounded bg-[#121619]/80 px-1 py-0.5 text-[8.5px] font-semibold leading-none text-white">
                        Building
                      </span>
                    )}
                  </div>

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-bold text-sm text-[#202629] dark:text-[#F5F5F2] truncate">
                        {p.projectName || p.propertyCode}
                      </span>
                      <span className="rounded-full bg-[#F4F2EE] dark:bg-[#232A30] px-2 py-0.5 text-[10px] font-bold text-[#525A5F] dark:text-[#B4BDC2]">
                        {bucket}
                      </span>
                      <span className="rounded-md bg-[#FFF1EB] px-1.5 py-0.5 text-[10px] font-semibold text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]">
                        {p.unitNumber ? `Unit ${p.unitNumber}` : 'Unit —'}
                      </span>
                    </div>

                    <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                      {p.location} · {p.transactionType} ·{' '}
                      {area > 0 ? `${formatNumber(area)} sq.ft` : 'Area TBD'} ·{' '}
                      {amount > 0
                        ? formatIndianCurrency(amount, isRentalTab(p.tab))
                        : 'Price TBD'}
                      {psf ? ` (₹${formatNumber(psf)}/sq.ft)` : ''}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      {isSuperAdmin && (pocName || pocPhone) ? (
                        <span className="inline-flex items-center gap-1.5 text-[#202629] dark:text-[#F5F5F2] font-medium">
                          <span>{pocName || 'Source POC'}</span>
                          {pocPhone && (
                            <a
                              href={`tel:${pocPhone.replace(/[^+\d]/g, '')}`}
                              className="inline-flex items-center gap-1 font-mono-num text-[#B84514] dark:text-[#F48A5D] hover:underline font-semibold"
                            >
                              <Phone className="h-3 w-3" aria-hidden="true" />
                              {pocPhone}
                            </a>
                          )}
                        </span>
                      ) : (
                        <span className="text-[#646D72]">Contact protected</span>
                      )}

                      {hasNoUnitPhotos && (
                        <span className="rounded-full border border-[#DCD8D0] dark:border-[#2F373D] px-2 py-0.5 text-[10px] text-[#646D72] dark:text-[#9AA3A8]">
                          Actual photos on request
                        </span>
                      )}

                      {missing.length > 0 ? (
                        <span className="rounded-full bg-amber-100 dark:bg-amber-900/40 px-2 py-0.5 text-[10px] font-semibold text-amber-900 dark:text-amber-200">
                          Missing: {missing.length}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 dark:bg-emerald-900/40 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:text-emerald-200">
                          <CheckCircle2 className="h-3 w-3" /> Ready
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => openDrawer(p)}
                  className="min-h-10 shrink-0 rounded-lg bg-[#E96932] hover:bg-[#D85A24] px-3.5 text-xs font-bold text-[#121619] whitespace-nowrap"
                >
                  Review &amp; Publish
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {/* Inline "Complete Remaining Details" Drawer */}
      {selectedItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Complete Remaining Details"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4"
        >
          <div className="w-full sm:max-w-xl max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-white dark:bg-[#171C20] border border-[#E6E3DD] dark:border-[#272E34] p-4 sm:p-5 space-y-4">
            <div className="flex items-start justify-between gap-2 border-b border-[#ECE9E3] dark:border-[#252C32] pb-3">
              <div>
                <h3 className="text-base font-bold text-[#202629] dark:text-[#F5F5F2]">
                  Review &amp; Publish · {selectedItem.propertyCode}
                </h3>
                <p className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                  Photos are optional — listings publish cleanly with &ldquo;Actual photos on request&rdquo;.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close review drawer"
                onClick={() => setSelectedItem(null)}
                className="grid h-9 w-9 place-items-center rounded-lg border border-[#DCD8D0] dark:border-[#2F373D]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {selectedMissing.length > 0 && (
              <div className="rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-[#2C200B] px-3 py-2 text-xs text-amber-950 dark:text-amber-100">
                <strong className="block mb-0.5">Missing Required Fields:</strong>
                <span>{selectedMissing.join(' · ')}</span>
              </div>
            )}

            {selectedDuplicates.length > 0 && (
              <div
                data-possible-duplicate-banner="true"
                className="rounded-lg border border-yellow-400 bg-yellow-50 dark:bg-[#2B240E] p-3 space-y-2 text-xs"
              >
                <div className="flex items-start gap-2 font-semibold text-yellow-950 dark:text-yellow-100">
                  <AlertTriangle className="h-4 w-4 text-yellow-700 shrink-0 mt-0.5" />
                  <span>
                    Possible Duplicate: Matches existing{' '}
                    <strong>{selectedDuplicates[0].projectName}</strong> Unit{' '}
                    <strong>{selectedDuplicates[0].unitNumber || selectedDuplicates[0].propertyCode}</strong>{' '}
                    ({selectedDuplicates[0].propertyCode})
                  </span>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleEnrichAndMerge(selectedDuplicates[0])}
                  className="inline-flex min-h-10 items-center justify-center gap-1.5 w-full rounded-lg bg-[#202629] hover:bg-[#121619] text-white dark:bg-[#F5F5F2] dark:text-[#121619] text-xs font-bold disabled:opacity-50"
                >
                  <GitMerge className="h-3.5 w-3.5" />
                  <span>Enrich &amp; Merge into 1 Live Listing</span>
                </button>
              </div>
            )}

            {drawerError && (
              <div
                role="alert"
                className="rounded-lg border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs text-red-800 dark:text-red-200 font-medium"
              >
                {drawerError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <label className="space-y-1 sm:col-span-2">
                <span className="font-semibold">Link Directory Project (optional)</span>
                <select
                  value={editProjectId}
                  onChange={(e) => {
                    const pid = e.target.value;
                    setEditProjectId(pid);
                    const matched = projects.find((pr) => pr.id === pid);
                    if (matched) {
                      setEditProjectName(matched.officialName);
                      setEditLocation(matched.locality || editLocation);
                    }
                  }}
                  className="w-full min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#FAF9F6] dark:bg-[#121619] px-3"
                >
                  <option value="">Keep current / standalone</option>
                  {projects.slice(0, 200).map((pr) => (
                    <option key={pr.id} value={pr.id}>
                      {pr.officialName} ({pr.locality})
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="font-semibold">Project / Building Name *</span>
                <input
                  value={editProjectName}
                  onChange={(e) => setEditProjectName(e.target.value)}
                  className="w-full min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#FAF9F6] dark:bg-[#121619] px-3"
                />
              </label>

              <label className="space-y-1">
                <span className="font-semibold">Micro-Market / Location *</span>
                <input
                  value={editLocation}
                  onChange={(e) => setEditLocation(e.target.value)}
                  className="w-full min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#FAF9F6] dark:bg-[#121619] px-3"
                />
              </label>

              <label className="space-y-1">
                <span className="font-semibold">Unit No. (Admin only)</span>
                <input
                  value={editUnitNumber}
                  onChange={(e) => setEditUnitNumber(e.target.value)}
                  placeholder="e.g. 412"
                  className="w-full min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#FAF9F6] dark:bg-[#121619] px-3"
                />
              </label>

              <label className="space-y-1">
                <span className="font-semibold">Area (sq.ft.) *</span>
                <input
                  type="number"
                  inputMode="decimal"
                  value={editArea}
                  onChange={(e) => setEditArea(e.target.value)}
                  className="w-full min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#FAF9F6] dark:bg-[#121619] px-3 font-mono-num"
                />
              </label>

              <label className="space-y-1">
                <span className="font-semibold">
                  {isRentalTab(selectedItem.tab) ? 'Monthly Rent (₹) *' : 'Sale Price (₹) *'}
                </span>
                <input
                  type="number"
                  inputMode="decimal"
                  value={editPrice}
                  onChange={(e) => setEditPrice(e.target.value)}
                  className="w-full min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#FAF9F6] dark:bg-[#121619] px-3 font-mono-num"
                />
              </label>

              <label className="space-y-1">
                <span className="font-semibold">Availability</span>
                <select
                  value={editAvailability}
                  onChange={(e) => setEditAvailability(e.target.value as AvailabilityStatus)}
                  className="w-full min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#FAF9F6] dark:bg-[#121619] px-3"
                >
                  <option value={AvailabilityStatus.AVAILABLE}>Available</option>
                  <option value={AvailabilityStatus.UNDER_NEGOTIATION}>Under Negotiation</option>
                  <option value={AvailabilityStatus.ON_HOLD}>On Hold</option>
                  <option value={AvailabilityStatus.TOKEN_RECEIVED}>Token Received</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="font-semibold">Owner / Source Name *</span>
                <input
                  value={editOwnerName}
                  onChange={(e) => setEditOwnerName(e.target.value)}
                  className="w-full min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#FAF9F6] dark:bg-[#121619] px-3"
                />
              </label>

              <label className="space-y-1">
                <span className="font-semibold">Owner / Source Phone *</span>
                <input
                  type="tel"
                  inputMode="tel"
                  value={editOwnerPhone}
                  onChange={(e) => setEditOwnerPhone(e.target.value)}
                  className="w-full min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#FAF9F6] dark:bg-[#121619] px-3 font-mono-num"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[#ECE9E3] dark:border-[#252C32]">
              <button
                type="button"
                onClick={() => setSelectedItem(null)}
                className="min-h-11 px-4 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handlePublishSelected()}
                className="min-h-11 inline-flex items-center justify-center gap-1.5 px-5 rounded-xl bg-[#E96932] hover:bg-[#D85A24] text-[#121619] font-bold disabled:opacity-50"
              >
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>Publish Live</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
