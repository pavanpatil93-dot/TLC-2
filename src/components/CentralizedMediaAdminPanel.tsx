import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Camera,
  CheckCircle2,
  GripVertical,
  Layers,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import {
  MediaCategory,
  MediaScope,
  MediaUsageRights,
  PropertyItem,
  PropertyMediaItem,
} from '../types/tlc';
import {
  ALL_CANONICAL_MEDIA_CATEGORIES,
  PROJECT_MEDIA_CATEGORIES,
  TOWER_MEDIA_CATEGORIES,
  findListingsInheritingMedia,
  normalizeProjectKey,
  scanRecoverableExteriorPhotos,
  suggestScopeForCategory,
} from '../utils/projectMedia';
import { compressImageFileToDataUrl } from '../utils/propertyIntake';
import { canApprovePublish } from '../utils/permissions';
import { useTlcStore } from '../store/useTlcStore';

interface CentralizedMediaAdminPanelProps {
  onOpenProperty: (p: PropertyItem) => void;
}

type AdminMediaSubTab =
  | 'project-library'
  | 'tower-library'
  | 'unit-library'
  | 'pending-queue'
  | 'duplicates'
  | 'recovery';

const USAGE_RIGHTS_OPTIONS: MediaUsageRights[] = [
  'TLC Field Team Verified',
  'Owner Authorized',
  'Developer Official Asset',
  'Broker Submitted (Restricted)',
];

export const CentralizedMediaAdminPanel: React.FC<CentralizedMediaAdminPanelProps> = ({
  onOpenProperty,
}) => {
  const {
    properties,
    projects,
    centralMediaLibrary,
    activeAccount,
    upsertCentralMedia,
    deleteCentralMedia,
    reorderCentralMedia,
    approveOrRejectMedia,
    reclassifyCentralMedia,
    setProjectCoverMedia,
    recoverUnitExteriorToCentralLibrary,
    notify,
  } = useTlcStore();

  const canApprove = canApprovePublish(activeAccount.role);

  const [subTab, setSubTab] = useState<AdminMediaSubTab>('project-library');
  const [selectedProjectFilter, setSelectedProjectFilter] = useState<string>('ALL');
  const [expandedInheritorsId, setExpandedInheritorsId] = useState<string | null>(null);
  const [draggedMediaId, setDraggedMediaId] = useState<string | null>(null);
  const [dragOverMediaId, setDragOverMediaId] = useState<string | null>(null);

  // Centralized Multi-Photo Upload State
  const [showCentralUploader, setShowCentralUploader] = useState(false);
  const [uploadProjectName, setUploadProjectName] = useState(
    projects[0]?.officialName || 'World Trade Center Pune'
  );
  const [uploadCategory, setUploadCategory] = useState<MediaCategory>('Building Elevation');
  const [uploadScope, setUploadScope] = useState<MediaScope>('PROJECT');
  const [uploadTowerName, setUploadTowerName] = useState('');
  const [uploadCaption, setUploadCaption] = useState('');
  const [uploadApproveNow, setUploadApproveNow] = useState(true);
  const [centralUploading, setCentralUploading] = useState(false);
  const [uploadDragActive, setUploadDragActive] = useState(false);
  const centralFileInputRef = useRef<HTMLInputElement | null>(null);

  const handleCentralUploadFiles = async (files: FileList | File[]) => {
    const fileList = Array.from(files);
    if (!fileList.length) return;
    if (!uploadProjectName.trim()) {
      notify('Select a canonical project before uploading common photos.', 'warning');
      return;
    }

    setCentralUploading(true);
    const matchedProj = projects.find(
      (p) => normalizeProjectKey(p.officialName) === normalizeProjectKey(uploadProjectName)
    );
    const today = new Date().toISOString().slice(0, 10);
    let addedCount = 0;
    let duplicateCount = 0;
    let totalSavedKb = 0;

    for (const file of fileList) {
      try {
        const compressed = await compressImageFileToDataUrl(file, 1280, 0.78);
        const isDuplicate = centralMediaLibrary.some(
          (m) =>
            (m.checksum && m.checksum === compressed.checksum) ||
            (m.fileName && m.fileName.toLowerCase() === file.name.toLowerCase() && normalizeProjectKey(m.projectName) === normalizeProjectKey(uploadProjectName)) ||
            m.url === compressed.url
        );
        if (isDuplicate) {
          duplicateCount += 1;
          continue;
        }

        const shouldApprove = canApprove && uploadApproveNow;
        const newMedia: PropertyMediaItem = {
          id: `CENTRAL-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          url: compressed.url,
          category: uploadCategory,
          caption: uploadCaption.trim() || `${uploadProjectName} — ${uploadCategory}`,
          displayOrder: addedCount,
          scope: uploadScope,
          projectId: matchedProj?.id,
          projectName: matchedProj?.officialName || uploadProjectName.trim(),
          towerName: uploadScope === 'TOWER' ? uploadTowerName.trim() || 'Tower 1' : undefined,
          isProjectCover: false,
          approvedForPublic: shouldApprove,
          approvalStatus: shouldApprove ? 'Approved' : 'Pending Review',
          watermarked: true,
          fileName: file.name,
          sizeBytes: compressed.sizeBytes,
          checksum: compressed.checksum,
          uploadedBy: activeAccount.name,
          uploadedByRole: activeAccount.role,
          sourceAttribution: 'TLC Centralized Project Media Desk',
          usageRights: 'TLC Field Team Verified',
          addedAt: today,
          approvedAt: shouldApprove ? today : undefined,
          approvedBy: shouldApprove ? activeAccount.name : undefined,
        };
        await upsertCentralMedia(newMedia);
        addedCount += 1;
        totalSavedKb += Math.max(0, Math.round((compressed.originalSizeBytes - compressed.sizeBytes) / 1024));
      } catch (err) {
        notify(err instanceof Error ? err.message : `Failed to process ${file.name}`, 'warning');
      }
    }

    setCentralUploading(false);
    if (addedCount > 0) {
      notify(
        `Uploaded ${addedCount} optimized photo(s) to ${uploadProjectName}${totalSavedKb > 0 ? ` (saved ${totalSavedKb} KB)` : ''}${duplicateCount > 0 ? ` · ${duplicateCount} duplicate(s) skipped` : ''}`,
        'success'
      );
      setUploadCaption('');
    } else if (duplicateCount > 0) {
      notify(`Skipped ${duplicateCount} duplicate photograph(s) already in library.`, 'warning');
    }
  };

  // Gather all UNIT-scoped photographs from individual properties
  const unitMediaItems = useMemo(() => {
    const list: { item: PropertyMediaItem; property: PropertyItem }[] = [];
    for (const p of properties) {
      for (const m of p.mediaItems || []) {
        const sc = m.scope || suggestScopeForCategory(m.category);
        if (sc === 'UNIT') {
          list.push({ item: m, property: p });
        }
      }
    }
    return list;
  }, [properties]);

  // Project-level library items
  const projectScopeMedia = useMemo(() => {
    return centralMediaLibrary.filter((m) => {
      const sc = m.scope || suggestScopeForCategory(m.category);
      if (sc !== 'PROJECT') return false;
      if (
        selectedProjectFilter !== 'ALL' &&
        normalizeProjectKey(m.projectName) !== normalizeProjectKey(selectedProjectFilter)
      ) {
        return false;
      }
      return true;
    });
  }, [centralMediaLibrary, selectedProjectFilter]);

  // Tower-level library items
  const towerScopeMedia = useMemo(() => {
    return centralMediaLibrary.filter((m) => {
      const sc = m.scope || suggestScopeForCategory(m.category);
      if (sc !== 'TOWER') return false;
      if (
        selectedProjectFilter !== 'ALL' &&
        normalizeProjectKey(m.projectName) !== normalizeProjectKey(selectedProjectFilter)
      ) {
        return false;
      }
      return true;
    });
  }, [centralMediaLibrary, selectedProjectFilter]);

  // Pending approval queue across central library + unit items
  const pendingApprovalMedia = useMemo(() => {
    const centralPending = centralMediaLibrary.filter(
      (m) => m.approvalStatus === 'Pending Review' || !m.approvedForPublic
    );
    const unitPending = unitMediaItems
      .filter(({ item }) => item.approvalStatus === 'Pending Review' || !item.approvedForPublic)
      .map(({ item, property }) => ({
        ...item,
        propertyCode: item.propertyCode || property.propertyCode,
        projectName: item.projectName || property.projectName,
      }));
    const map = new Map<string, PropertyMediaItem>();
    for (const item of [...centralPending, ...unitPending]) {
      map.set(item.id, item);
    }
    return Array.from(map.values());
  }, [centralMediaLibrary, unitMediaItems]);

  // Duplicate detection across all media items (by URL or fileName)
  const duplicateGroups = useMemo(() => {
    const allItems: { media: PropertyMediaItem; contextLabel: string }[] = [
      ...centralMediaLibrary.map((m) => ({
        media: m,
        contextLabel: `${m.scope || 'PROJECT'} Library · ${m.projectName || 'Project'}`,
      })),
      ...unitMediaItems.map(({ item, property }) => ({
        media: item,
        contextLabel: `Unit ${property.propertyCode} · ${property.projectName}`,
      })),
    ];

    const byKey = new Map<string, { media: PropertyMediaItem; contextLabel: string }[]>();
    for (const entry of allItems) {
      const key = (entry.media.fileName || entry.media.url.slice(0, 120)).toLowerCase();
      const bucket = byKey.get(key) || [];
      bucket.push(entry);
      byKey.set(key, bucket);
    }

    return Array.from(byKey.entries())
      .filter(([, group]) => group.length > 1)
      .map(([key, group]) => ({ key, group }));
  }, [centralMediaLibrary, unitMediaItems]);

  // Recoverable historical exterior photos uploaded to individual units
  const recoverableCandidates = useMemo(
    () => scanRecoverableExteriorPhotos(properties, projects, centralMediaLibrary),
    [properties, projects, centralMediaLibrary]
  );

  const distinctProjectNames = useMemo(() => {
    const set = new Set<string>();
    for (const prj of projects) set.add(prj.officialName);
    for (const m of centralMediaLibrary) {
      if (m.projectName) set.add(m.projectName);
    }
    return Array.from(set);
  }, [projects, centralMediaLibrary]);

  const renderMediaManageCard = (m: PropertyMediaItem) => {
    const inheritors = findListingsInheritingMedia(m, properties, projects);
    const isExpanded = expandedInheritorsId === m.id;
    const status = m.approvalStatus || (m.approvedForPublic ? 'Approved' : 'Pending Review');
    const currentScope: MediaScope = m.scope || suggestScopeForCategory(m.category);

    return (
      <div
        key={m.id}
        draggable={canApprove && currentScope !== 'UNIT'}
        onDragStart={() => setDraggedMediaId(m.id)}
        onDragOver={(e) => {
          if (!draggedMediaId || draggedMediaId === m.id) return;
          e.preventDefault();
          setDragOverMediaId(m.id);
        }}
        onDragLeave={() => setDragOverMediaId((cur) => (cur === m.id ? null : cur))}
        onDrop={(e) => {
          e.preventDefault();
          if (draggedMediaId && draggedMediaId !== m.id) {
            reorderCentralMedia(draggedMediaId, m.id);
          }
          setDraggedMediaId(null);
          setDragOverMediaId(null);
        }}
        onDragEnd={() => {
          setDraggedMediaId(null);
          setDragOverMediaId(null);
        }}
        className={`rounded-xl border bg-[#F8F7F4] dark:bg-[#121619] overflow-hidden flex flex-col justify-between text-xs transition-all ${
          dragOverMediaId === m.id
            ? 'border-[#E96932] ring-2 ring-[#E96932]/40'
            : 'border-[#E6E3DD] dark:border-[#272E34]'
        }`}
      >
        <div>
          <div className="relative h-40 bg-[#ECE9E3] dark:bg-[#20272C]">
            <img
              src={m.url}
              alt={m.caption || `${m.projectName || 'Media'} — ${m.category}`}
              loading="lazy"
              decoding="async"
              className="w-full h-full object-cover"
            />
            <div className="absolute top-2 left-2 flex flex-wrap items-center gap-1">
              {canApprove && currentScope !== 'UNIT' && (
                <span
                  title="Drag card to reorder gallery"
                  className="p-1 rounded bg-black/75 text-white cursor-grab active:cursor-grabbing"
                >
                  <GripVertical className="w-3 h-3" />
                </span>
              )}
              <span className="px-2 py-0.5 rounded bg-black/75 text-white text-[10px] font-bold">
                {currentScope} SCOPE
              </span>
              {m.isProjectCover && (
                <span className="px-2 py-0.5 rounded bg-[#E96932] text-[#121619] text-[10px] font-bold inline-flex items-center gap-1">
                  <Star className="w-2.5 h-2.5 fill-current" />
                  PROJECT COVER
                </span>
              )}
            </div>
            <span
              className={`absolute top-2 right-2 px-2 py-0.5 rounded text-[10px] font-bold ${
                status === 'Approved'
                  ? 'bg-[#16A34A] text-white'
                  : status === 'Rejected'
                    ? 'bg-[#DC2626] text-white'
                    : 'bg-[#F59E0B] text-[#121619]'
              }`}
            >
              {status}
            </span>
          </div>

          <div className="p-3.5 space-y-2.5">
            <div>
              <div className="font-bold text-sm text-[#202629] dark:text-[#F5F5F2]">
                {m.projectName || 'Unassigned Project'}
                {m.towerName ? ` · ${m.towerName}` : ''}
              </div>
              <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                {m.fileName || 'Uploaded asset'}
                {m.sizeBytes ? ` · ${Math.max(1, Math.round(m.sizeBytes / 1024))} KB` : ''} · Added {m.addedAt}
                {m.uploadedBy ? ` by ${m.uploadedBy}` : ''}
              </div>
            </div>

            {/* Editable Photo Caption / Label */}
            <div>
              <label className="block text-[10px] uppercase tracking-wider text-[#737C82] mb-0.5">
                Photo Caption / Label (Auto-Syncs to All Linked Listings)
              </label>
              <input
                type="text"
                value={m.caption || ''}
                placeholder={`${m.projectName || 'Building'} — ${m.category}`}
                onChange={(e) =>
                  reclassifyCentralMedia(m.id, {
                    caption: e.target.value,
                  })
                }
                className="w-full rounded border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-2 py-1 text-[11px]"
              />
            </div>

            {/* Reclassification & Scope Reassignment */}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] uppercase tracking-wider text-[#737C82] mb-0.5">
                  Media Scope
                </label>
                <select
                  value={currentScope}
                  onChange={(e) =>
                    reclassifyCentralMedia(m.id, {
                      scope: e.target.value as MediaScope,
                    })
                  }
                  className="w-full rounded border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-2 py-1 text-[11px] font-medium"
                >
                  <option value="PROJECT">PROJECT (All Project Units)</option>
                  <option value="TOWER">TOWER (Matching Tower Units)</option>
                  <option value="UNIT">UNIT (Exclusive Single Unit)</option>
                </select>
              </div>

              <div>
                <label className="block text-[10px] uppercase tracking-wider text-[#737C82] mb-0.5">
                  Category
                </label>
                <select
                  value={m.category}
                  onChange={(e) => {
                    const nextCat = e.target.value as MediaCategory;
                    reclassifyCentralMedia(m.id, {
                      category: nextCat,
                      scope: suggestScopeForCategory(nextCat),
                    });
                  }}
                  className="w-full rounded border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-2 py-1 text-[11px] font-medium"
                >
                  {ALL_CANONICAL_MEDIA_CATEGORIES.map((group) => (
                    <optgroup key={group.scope} label={group.scopeLabel}>
                      {group.categories.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </div>
            </div>

            {/* Project & Tower Reassignment + Usage Rights */}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] uppercase tracking-wider text-[#737C82] mb-0.5">
                  Canonical Project
                </label>
                <select
                  value={m.projectName || ''}
                  onChange={(e) =>
                    reclassifyCentralMedia(m.id, {
                      projectName: e.target.value,
                    })
                  }
                  className="w-full rounded border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-2 py-1 text-[11px]"
                >
                  {distinctProjectNames.map((pName) => (
                    <option key={pName} value={pName}>
                      {pName}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[10px] uppercase tracking-wider text-[#737C82] mb-0.5">
                  {currentScope === 'TOWER' ? 'Tower Name' : 'Usage Rights'}
                </label>
                {currentScope === 'TOWER' ? (
                  <input
                    type="text"
                    placeholder="e.g. Tower 1"
                    value={m.towerName || ''}
                    onChange={(e) =>
                      reclassifyCentralMedia(m.id, {
                        towerName: e.target.value,
                      })
                    }
                    className="w-full rounded border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-2 py-1 text-[11px]"
                  />
                ) : (
                  <select
                    value={m.usageRights || 'TLC Field Team Verified'}
                    onChange={(e) =>
                      reclassifyCentralMedia(m.id, {
                        usageRights: e.target.value as MediaUsageRights,
                      })
                    }
                    className="w-full rounded border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-2 py-1 text-[11px]"
                  >
                    {USAGE_RIGHTS_OPTIONS.map((ur) => (
                      <option key={ur} value={ur}>
                        {ur}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>

            {/* Source Attribution */}
            <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8] flex items-center justify-between">
              <span>Source: {m.sourceAttribution || m.usageRights || 'TLC Verification Desk'}</span>
              {currentScope !== 'UNIT' && (
                <button
                  type="button"
                  onClick={() => setExpandedInheritorsId(isExpanded ? null : m.id)}
                  className="font-mono-num font-semibold text-[#B84514] dark:text-[#F48A5D] hover:underline"
                >
                  Inherited by {inheritors.length} listing(s) {isExpanded ? '▴' : '▾'}
                </button>
              )}
            </div>

            {/* Expandable List of Listings Currently Inheriting This Photograph */}
            {isExpanded && inheritors.length > 0 && (
              <div className="p-2 rounded-lg bg-white dark:bg-[#171C20] border border-[#E6E3DD] dark:border-[#272E34] max-h-28 overflow-y-auto space-y-1">
                <div className="text-[10px] font-semibold text-[#646D72] uppercase">
                  Listings Currently Inheriting This Photograph:
                </div>
                <div className="flex flex-wrap gap-1">
                  {inheritors.map((prop) => (
                    <button
                      key={prop.id}
                      type="button"
                      onClick={() => onOpenProperty(prop)}
                      className="px-2 py-0.5 rounded bg-[#F4F2EE] dark:bg-[#20272C] text-[11px] font-mono-num font-semibold hover:bg-[#FFF1EB] hover:text-[#B84514]"
                    >
                      {prop.propertyCode}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer Actions: Approve / Reject / Make Project Cover */}
        <div className="px-3.5 py-2.5 border-t border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {canApprove && (
              <>
                <button
                  type="button"
                  onClick={() => approveOrRejectMedia(m.id, 'Approved')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-semibold ${
                    status === 'Approved'
                      ? 'bg-[#DCFCE7] text-[#166534] dark:bg-[#142D1E] dark:text-[#86EFAC]'
                      : 'bg-[#16A34A] text-white'
                  }`}
                >
                  <CheckCircle2 className="w-3 h-3" />
                  <span>{status === 'Approved' ? 'Approved' : 'Approve'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => approveOrRejectMedia(m.id, 'Rejected')}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[#DCD8D0] dark:border-[#2F373D] text-[11px] font-medium text-[#DC2626] hover:bg-[#FEE2E2]"
                >
                  <XCircle className="w-3 h-3" />
                  <span>Reject</span>
                </button>
              </>
            )}
          </div>

          <div className="flex items-center gap-2">
            {currentScope === 'PROJECT' && m.projectName && !m.isProjectCover && (
              <button
                type="button"
                onClick={() => setProjectCoverMedia(m.id, m.projectId || m.projectName || '')}
                className="text-[11px] font-semibold text-[#E96932] hover:underline"
              >
                Set Cover
              </button>
            )}
            {canApprove && (
              <button
                type="button"
                onClick={() => deleteCentralMedia(m.id)}
                aria-label="Delete photograph"
                title="Delete from central library & all linked listings"
                className="p-1 rounded text-[#DC2626] hover:bg-[#FEE2E2] dark:hover:bg-[#2F1515]"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-5 space-y-5 text-xs">
      {/* Header & Sub-Navigation */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-[#F0EDE7] dark:border-[#232A30]">
        <div>
          <h3 className="text-base font-bold flex items-center gap-2">
            <Layers className="w-4 h-4 text-[#E96932]" />
            <span>Centralized Project, Tower &amp; Unit Media Library</span>
          </h3>
          <p className="text-[#646D72] dark:text-[#9AA3A8] mt-0.5">
            Manage reusable Project &amp; Tower exterior photographs, audit unit-exclusive interiors, and recover historical exterior uploads (e.g. World Trade Center, Kharadi)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedProjectFilter}
            onChange={(e) => setSelectedProjectFilter(e.target.value)}
            className="rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-1.5 text-xs font-medium"
          >
            <option value="ALL">All Canonical Projects</option>
            {distinctProjectNames.map((pName) => (
              <option key={pName} value={pName}>
                {pName}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setShowCentralUploader((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] font-semibold"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{showCentralUploader ? 'Hide Project Uploader' : '+ Upload Common Project Photos'}</span>
          </button>
        </div>
      </div>

      {/* Centralized Project & Tower Multi-Photo Uploader */}
      {showCentralUploader && (
        <div className="rounded-xl border border-[#E96932]/40 bg-[#FFF8F5] dark:bg-[#1E1917] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-bold text-sm text-[#202629] dark:text-[#F5F5F2]">
                Upload Common Project &amp; Building Photographs Centrally
              </div>
              <p className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                Photos uploaded here automatically reflect across every property listing in the selected project — never upload building exteriors twice.
              </p>
            </div>
            {canApprove && (
              <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={uploadApproveNow}
                  onChange={(e) => setUploadApproveNow(e.target.checked)}
                  className="accent-[#16A34A]"
                />
                <span>Approve &amp; sync live immediately</span>
              </label>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <div>
              <label className="block font-medium mb-1">Canonical Project *</label>
              <select
                value={uploadProjectName}
                onChange={(e) => setUploadProjectName(e.target.value)}
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-2.5 py-1.5"
              >
                {distinctProjectNames.map((pName) => (
                  <option key={pName} value={pName}>
                    {pName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-medium mb-1">Photo Category *</label>
              <select
                value={uploadCategory}
                onChange={(e) => {
                  const cat = e.target.value as MediaCategory;
                  setUploadCategory(cat);
                  setUploadScope(suggestScopeForCategory(cat));
                }}
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-2.5 py-1.5"
              >
                <optgroup label="Project-Level Common Media">
                  {PROJECT_MEDIA_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Tower-Level Media">
                  {TOWER_MEDIA_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </optgroup>
              </select>
            </div>

            <div>
              <label className="block font-medium mb-1">
                {uploadScope === 'TOWER' ? 'Tower Name' : 'Caption / Label (optional)'}
              </label>
              {uploadScope === 'TOWER' ? (
                <input
                  type="text"
                  placeholder="e.g. Tower 1, Tower 2"
                  value={uploadTowerName}
                  onChange={(e) => setUploadTowerName(e.target.value)}
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-2.5 py-1.5"
                />
              ) : (
                <input
                  type="text"
                  placeholder="e.g. Main Glass Elevation & Drop-Off"
                  value={uploadCaption}
                  onChange={(e) => setUploadCaption(e.target.value)}
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-2.5 py-1.5"
                />
              )}
            </div>

            <div className="flex items-end">
              <button
                type="button"
                onClick={() => centralFileInputRef.current?.click()}
                disabled={centralUploading}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#202629] dark:bg-[#F5F5F2] text-white dark:text-[#121619] font-semibold"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>{centralUploading ? 'Compressing WebP...' : 'Select Multiple Photos'}</span>
              </button>
            </div>
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setUploadDragActive(true);
            }}
            onDragLeave={() => setUploadDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setUploadDragActive(false);
              if (e.dataTransfer.files) handleCentralUploadFiles(e.dataTransfer.files);
            }}
            onClick={() => centralFileInputRef.current?.click()}
            className={`cursor-pointer rounded-xl border-2 border-dashed p-4 text-center transition-colors ${
              uploadDragActive
                ? 'border-[#E96932] bg-[#FFF1EB] dark:bg-[#2B201B]'
                : 'border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] hover:border-[#E96932]'
            }`}
          >
            <div className="font-semibold">
              Drop multiple project elevation, lobby, lift, amenity or parking photos here
            </div>
            <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8] mt-0.5">
              Auto-compressed to WebP/JPEG · SHA-256 duplicate prevention · Drag any card below to reorder
            </div>
            <input
              ref={centralFileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              onChange={(e) => {
                if (e.target.files) handleCentralUploadFiles(e.target.files);
                e.target.value = '';
              }}
              className="hidden"
            />
          </div>
        </div>
      )}

      {/* Sub-Tabs */}
      <div className="flex flex-wrap items-center gap-1.5">
        {(
          [
            ['project-library', `Project-Level Library (${projectScopeMedia.length})`, Building2],
            ['tower-library', `Tower-Level Library (${towerScopeMedia.length})`, Layers],
            ['unit-library', `Individual Unit Photos (${unitMediaItems.length})`, ShieldCheck],
            ['pending-queue', `Pending Approval (${pendingApprovalMedia.length})`, CheckCircle2],
            ['duplicates', `Duplicate Detection (${duplicateGroups.length})`, AlertTriangle],
            [
              'recovery',
              `Recover Exterior Photos (${recoverableCandidates.length})`,
              RefreshCw,
            ],
          ] as [AdminMediaSubTab, string, React.ComponentType<{ className?: string }>][]
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSubTab(id)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium border transition-colors ${
              subTab === id
                ? 'border-[#202629] bg-[#202629] text-white dark:border-[#F5F5F2] dark:bg-[#F5F5F2] dark:text-[#121619]'
                : 'border-[#E2DFD8] dark:border-[#2C343A] text-[#525A5F] dark:text-[#A5AEB4] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* SUB-TAB 1: PROJECT-LEVEL LIBRARY */}
      {subTab === 'project-library' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {projectScopeMedia.map((m) => renderMediaManageCard(m))}
        </div>
      )}

      {/* SUB-TAB 2: TOWER-LEVEL LIBRARY */}
      {subTab === 'tower-library' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {towerScopeMedia.length === 0 ? (
            <div className="col-span-full py-8 text-center text-[#646D72]">
              No Tower-scoped photographs match the selected project filter. Use the Recovery tab or upload a Tower Lobby / Tower Exterior photo.
            </div>
          ) : (
            towerScopeMedia.map((m) => renderMediaManageCard(m))
          )}
        </div>
      )}

      {/* SUB-TAB 3: INDIVIDUAL UNIT PHOTOGRAPHS */}
      {subTab === 'unit-library' && (
        <div className="space-y-3">
          <div className="rounded-lg bg-[#F8F7F4] dark:bg-[#121619] p-3 border border-[#ECE9E3] dark:border-[#252C32] text-[#525A5F] dark:text-[#A5AEB4]">
            <strong>Strict Isolation Rule:</strong> Individual unit photographs (Actual Office Interiors, Workstations, Cabins, Floor Plans) are locked exclusively to their single property code and are <strong>never</strong> inherited by other listings.
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {unitMediaItems.map(({ item, property }) => (
              <div
                key={item.id}
                className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-[#F8F7F4] dark:bg-[#121619] overflow-hidden flex flex-col justify-between"
              >
                <div className="relative h-36 bg-[#ECE9E3] dark:bg-[#20272C]">
                  <img
                    src={item.url}
                    alt={`${property.propertyCode} — ${item.category}`}
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-[#16A34A] text-white text-[10px] font-bold">
                    UNIT EXCLUSIVE · {property.propertyCode}
                  </span>
                </div>
                <div className="p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold">
                      {property.propertyCode} · {property.projectName}
                    </span>
                    <button
                      type="button"
                      onClick={() => onOpenProperty(property)}
                      className="text-[#E96932] font-semibold hover:underline"
                    >
                      Open Unit →
                    </button>
                  </div>
                  <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                    Category: <strong>{item.category}</strong> · Never shared with sibling units
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SUB-TAB 4: PENDING APPROVAL QUEUE */}
      {subTab === 'pending-queue' && (
        <div>
          {pendingApprovalMedia.length === 0 ? (
            <div className="py-10 text-center text-[#646D72]">
              All uploaded Project, Tower, and Unit photographs have been reviewed.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {pendingApprovalMedia.map((m) => renderMediaManageCard(m))}
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 5: DUPLICATE DETECTION */}
      {subTab === 'duplicates' && (
        <div className="space-y-3">
          {duplicateGroups.length === 0 ? (
            <div className="py-10 text-center text-[#16A34A] font-medium">
              Zero duplicate photographs detected across Project, Tower, and Unit libraries.
            </div>
          ) : (
            duplicateGroups.map(({ key, group }) => (
              <div
                key={key}
                className="rounded-xl border border-[#F59E0B]/50 bg-[#FFFBEB] dark:bg-[#282112] p-4 space-y-2"
              >
                <div className="flex items-center gap-2 font-bold text-[#B45309] dark:text-[#FCD34D]">
                  <AlertTriangle className="w-4 h-4" />
                  <span>Duplicate Asset Detected ({group.length} occurrences)</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {group.map((g, idx) => (
                    <div
                      key={`${g.media.id}-${idx}`}
                      className="p-2.5 rounded-lg bg-white dark:bg-[#171C20] border border-[#E6E3DD] dark:border-[#272E34] flex items-center justify-between"
                    >
                      <span>{g.contextLabel}</span>
                      <span className="font-mono-num text-[11px] text-[#646D72]">
                        {g.media.category}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* SUB-TAB 6: RECOVER HISTORICAL EXTERIOR PHOTOGRAPHS (e.g. World Trade Center, Kharadi) */}
      {subTab === 'recovery' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-[#E96932]/40 bg-[#FFF8F5] dark:bg-[#1E1917] p-4 space-y-1.5">
            <div className="font-bold text-sm flex items-center gap-1.5 text-[#202629] dark:text-[#F5F5F2]">
              <Sparkles className="w-4 h-4 text-[#E96932]" />
              <span>Historical Exterior Photograph Recovery Tool</span>
            </div>
            <p className="text-[#525A5F] dark:text-[#A5AEB4]">
              Automatically scans individual property listings for exterior, elevation, or tower photographs that were uploaded to a single unit (such as <strong>World Trade Centre, Kharadi · LO-028</strong>) and promotes them into the canonical Project or Tower media library so all sibling listings and the Project page inherit them.
            </p>
          </div>

          {recoverableCandidates.length === 0 ? (
            <div className="py-10 text-center text-[#16A34A] font-semibold">
              All unit-attached exterior photographs have been recovered into the Centralized Project &amp; Tower Media Library!
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {recoverableCandidates.map((cand) => (
                <div
                  key={cand.mediaItem.id}
                  className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-[#F8F7F4] dark:bg-[#121619] overflow-hidden flex flex-col justify-between"
                >
                  <div className="relative h-44 bg-[#ECE9E3] dark:bg-[#20272C]">
                    <img
                      src={cand.mediaItem.url}
                      alt={cand.mediaItem.category}
                      className="w-full h-full object-cover"
                    />
                    <span className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded bg-[#E96932] text-[#121619] text-[10px] font-bold">
                      FOUND ON UNIT {cand.sourceProperty.propertyCode}
                    </span>
                  </div>

                  <div className="p-4 space-y-3">
                    <div>
                      <div className="font-bold text-sm">
                        {cand.matchedProject?.officialName || cand.sourceProperty.projectName} ·{' '}
                        {cand.sourceProperty.location}
                      </div>
                      <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8] mt-0.5">
                        Originally uploaded on <strong>{cand.sourceProperty.propertyCode}</strong> (Unit{' '}
                        {cand.sourceProperty.unitNumber}) as <strong>{cand.mediaItem.category}</strong>
                      </div>
                      <div className="mt-1.5 text-[11px] font-semibold text-[#15803D] dark:text-[#4ADE80]">
                        Will unlock inherited display across {cand.eligibleSiblingCount} sibling listing(s) + Project Page
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#E6E3DD] dark:border-[#272E34]">
                      <button
                        type="button"
                        onClick={() =>
                          recoverUnitExteriorToCentralLibrary(
                            cand.mediaItem,
                            cand.sourceProperty,
                            'PROJECT',
                            'Building Exterior'
                          )
                        }
                        className="px-3 py-1.5 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] font-semibold"
                      >
                        Recover to Project-Level Library
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          recoverUnitExteriorToCentralLibrary(
                            cand.mediaItem,
                            cand.sourceProperty,
                            'TOWER',
                            'Tower Exterior',
                            cand.mediaItem.towerName || 'Tower 2'
                          )
                        }
                        className="px-3 py-1.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] font-semibold hover:bg-[#F4F2EE]"
                      >
                        Recover to Tower Library ({cand.mediaItem.towerName || 'Tower 2'})
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
