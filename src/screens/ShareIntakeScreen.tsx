import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  FileText,
  Image as ImageIcon,
  Link2,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { useTlcStore } from '../store/useTlcStore';
import { tlcApi } from '../lib/apiClient';
import {
  ArchiveStatus,
  AvailabilityStatus,
  InventoryTab,
  UserRole,
  VerificationStatus,
  type MediaCategory,
  type PropertyItem,
} from '../types/tlc';
import {
  blobToBase64,
  clearLatestShareBatch,
  compressImageForUpload,
  readLatestShareBatch,
} from '../utils/shareIntakeDb';
import { renderPdfBrochurePagesToWebP } from '../utils/pdfBrochureRenderer';
import {
  findLikelyDuplicateProjects,
  formatProjectCodeLabel,
} from '../utils/projectDuplicateMatcher';

type ShareFileCategory =
  | 'Project Photos'
  | 'Unit Interior Photos'
  | 'Floor Plan'
  | 'Brochure PDF';

type Step3Tab = 'attach' | 'create';

interface ShareIntakeItem {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  isPdf: boolean;
  previewUrl: string;
  blob: Blob;
  category: ShareFileCategory;
}

interface ExtractedDraftFields {
  projectName: string | null;
  developerName: string | null;
  mahareraNumber: string | null;
  microMarket: string | null;
  address: string | null;
  totalTowers: number | null;
  totalFloors: number | null;
  totalUnits: number | null;
  possessionStatus: string | null;
  possessionDate: string | null;
  unitSizes: string | null;
  typicalFloorPlate: string | null;
  carpetAreaSqft: number | null;
  loadingPercent: number | null;
  parkingRatio: string | null;
  powerBackup: string | null;
  floorHeight: string | null;
  askingPsf: number | null;
  askingRent: number | null;
  amenities: string[];
  highlights: string[];
  description: string | null;
}

const EMPTY_EXTRACTED: ExtractedDraftFields = {
  projectName: null,
  developerName: null,
  mahareraNumber: null,
  microMarket: null,
  address: null,
  totalTowers: null,
  totalFloors: null,
  totalUnits: null,
  possessionStatus: null,
  possessionDate: null,
  unitSizes: null,
  typicalFloorPlate: null,
  carpetAreaSqft: null,
  loadingPercent: null,
  parkingRatio: null,
  powerBackup: null,
  floorHeight: null,
  askingPsf: null,
  askingRent: null,
  amenities: [],
  highlights: [],
  description: null,
};

function mapCategoryToCentralMedia(cat: ShareFileCategory): MediaCategory {
  switch (cat) {
    case 'Project Photos':
      return 'Building Exterior';
    case 'Unit Interior Photos':
      return 'Interior';
    case 'Floor Plan':
      return 'Floor Plan';
    case 'Brochure PDF':
      return 'Building';
  }
}

export const ShareIntakeScreen: React.FC = () => {
  const {
    activeAccount,
    isStaffSession,
    openAuthModal,
    setRoute,
    projects,
    properties,
  } = useTlcStore();

  const isAuthorizedTeam =
    activeAccount.status === 'Active' &&
    isStaffSession &&
    activeAccount.role !== UserRole.READ_ONLY;

  // Step 1: Shared files & notes
  const [items, setItems] = useState<ShareIntakeItem[]>([]);
  const [sharedTitle, setSharedTitle] = useState('');
  const [sharedText, setSharedText] = useState('');
  const [sharedUrl, setSharedUrl] = useState('');
  const [defaultCategory, setDefaultCategory] = useState<ShareFileCategory>('Project Photos');
  const [loadingBatch, setLoadingBatch] = useState(true);

  // Step 2: AI extraction
  const [extracting, setExtracting] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [hasRunAiExtract, setHasRunAiExtract] = useState(false);
  const [extracted, setExtracted] = useState<ExtractedDraftFields>(EMPTY_EXTRACTED);

  // Step 3: Segmented Attach vs. Create switcher
  const [step3Tab, setStep3Tab] = useState<Step3Tab>('attach');

  // Attach to Existing state
  const [targetSearch, setTargetSearch] = useState('');
  const [selectedTargetKind, setSelectedTargetKind] = useState<'project' | 'unit'>('project');
  const [selectedTargetId, setSelectedTargetId] = useState('');
  const [attaching, setAttaching] = useState(false);
  const [attachResult, setAttachResult] = useState<{ ok: boolean; text: string } | null>(null);

  // Create New Draft state
  const [draftMode, setDraftMode] = useState<'project' | 'unit'>('project');
  const [unitNumber, setUnitNumber] = useState('');
  const [contactInfo, setContactInfo] = useState('');
  const [savingDraft, setSavingDraft] = useState(false);
  const [saveMessage, setSaveMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirmedNonDuplicate, setConfirmedNonDuplicate] = useState(false);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const batch = await readLatestShareBatch();
        if (!active || !batch) return;
        setSharedTitle(batch.title || '');
        setSharedText(batch.text || '');
        setSharedUrl(batch.url || '');
        const mapped: ShareIntakeItem[] = batch.files.map((f, idx) => {
          const isPdf =
            f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf');
          return {
            id: `share-${Date.now()}-${idx}`,
            name: f.name,
            mimeType: f.type || (isPdf ? 'application/pdf' : 'image/jpeg'),
            size: f.size,
            isPdf,
            previewUrl: isPdf ? '' : URL.createObjectURL(f.blob),
            blob: f.blob,
            category: isPdf ? 'Brochure PDF' : 'Project Photos',
          };
        });
        setItems(mapped);
      } finally {
        if (active) setLoadingBatch(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, []);

  // Reset explicit duplicate override confirmation whenever project name or MahaRERA changes
  useEffect(() => {
    setConfirmedNonDuplicate(false);
  }, [extracted.projectName, extracted.mahareraNumber, draftMode]);

  const duplicateMatches = useMemo(() => {
    if (draftMode !== 'project') return [];
    return findLikelyDuplicateProjects(
      {
        projectName: extracted.projectName,
        mahareraNumber: extracted.mahareraNumber,
        microMarket: extracted.microMarket,
      },
      projects,
      3
    );
  }, [draftMode, extracted.projectName, extracted.mahareraNumber, extracted.microMarket, projects]);

  const hasStrongDuplicate = duplicateMatches.some((m) => m.isStrong);

  const filteredTargets = useMemo(() => {
    const q = targetSearch.trim().toLowerCase();
    if (selectedTargetKind === 'project') {
      const matched = projects.filter((p) => {
        if (!q) return true;
        return (
          p.officialName.toLowerCase().includes(q) ||
          (p.locality || '').toLowerCase().includes(q) ||
          (p.developerName || '').toLowerCase().includes(q) ||
          (p.reraNumber || '').toLowerCase().includes(q) ||
          formatProjectCodeLabel(p.id).toLowerCase().includes(q)
        );
      });
      // Always keep the currently selected project visible in the dropdown
      if (selectedTargetId && !matched.some((p) => p.id === selectedTargetId)) {
        const pinned = projects.find((p) => p.id === selectedTargetId);
        if (pinned) return [pinned, ...matched].slice(0, 30);
      }
      return matched.slice(0, 30);
    }
    const matched = properties.filter((p) => {
      if (!q) return true;
      return (
        (p.projectName || '').toLowerCase().includes(q) ||
        (p.location || '').toLowerCase().includes(q) ||
        (p.propertyCode || '').toLowerCase().includes(q) ||
        (p.unitNumber || '').toLowerCase().includes(q)
      );
    });
    if (selectedTargetId && !matched.some((p) => p.id === selectedTargetId)) {
      const pinned = properties.find((p) => p.id === selectedTargetId);
      if (pinned) return [pinned, ...matched].slice(0, 30);
    }
    return matched.slice(0, 30);
  }, [projects, properties, selectedTargetKind, targetSearch, selectedTargetId]);

  const handleAddFiles = (fileList: FileList | null) => {
    if (!fileList) return;
    const next: ShareIntakeItem[] = Array.from(fileList).map((file, idx) => {
      const isPdf =
        file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
      return {
        id: `manual-${Date.now()}-${idx}`,
        name: file.name,
        mimeType: file.type || (isPdf ? 'application/pdf' : 'image/jpeg'),
        size: file.size,
        isPdf,
        previewUrl: isPdf ? '' : URL.createObjectURL(file),
        blob: file,
        category: isPdf ? 'Brochure PDF' : defaultCategory,
      };
    });
    setItems((prev) => [...prev, ...next]);
  };

  const moveItem = (idx: number, dir: -1 | 1) => {
    setItems((prev) => {
      const target = idx + dir;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(idx, 1);
      copy.splice(target, 0, moved);
      return copy;
    });
  };

  const removeItem = (id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  };

  const handleAttachExistingInstead = (projectId: string, officialName: string) => {
    setSelectedTargetKind('project');
    setSelectedTargetId(projectId);
    setTargetSearch(officialName);
    setAttachResult(null);
    setStep3Tab('attach');
  };

  const handleAttachToExisting = async () => {
    if (!selectedTargetId || items.length === 0) return;
    setAttaching(true);
    setAttachResult(null);
    try {
      let uploaded = 0;
      for (let i = 0; i < items.length; i += 1) {
        const item = items[i];
        if (item.isPdf && selectedTargetKind === 'project') {
          const base64 = await blobToBase64(item.blob);
          const pdfDataUrl = `data:application/pdf;base64,${base64}`;
          const renderedPages = await renderPdfBrochurePagesToWebP(item.blob);
          const brochureRes = await tlcApi.uploadAdminProjectBrochure(selectedTargetId, {
            pdfDataUrl,
            pages: renderedPages,
          });
          if (brochureRes.ok) uploaded += 1;
          continue;
        }
        let dataUrl: string;
        if (item.isPdf) {
          const base64 = await blobToBase64(item.blob);
          dataUrl = `data:application/pdf;base64,${base64}`;
        } else {
          const compressed = await compressImageForUpload(item.blob, {
            maxWidth: 1600,
            quality: 0.8,
          });
          dataUrl = compressed.dataUrl;
        }
        const res = await tlcApi.upsertCentralMedia({
          ...(selectedTargetKind === 'project'
            ? { projectId: selectedTargetId, scope: 'PROJECT' as const }
            : { propertyId: selectedTargetId, scope: 'UNIT' as const }),
          category: mapCategoryToCentralMedia(item.category),
          url: dataUrl,
          caption: item.name,
          displayOrder: i,
          isCover: i === 0 && !item.isPdf,
        });
        if (res.ok) uploaded += 1;
      }
      await clearLatestShareBatch();
      setAttachResult({
        ok: uploaded > 0,
        text: `Attached ${uploaded} of ${items.length} file(s) successfully.`,
      });
    } catch (err) {
      setAttachResult({
        ok: false,
        text: err instanceof Error ? err.message : 'Failed to upload shared files.',
      });
    } finally {
      setAttaching(false);
    }
  };

  const handleAiExtract = async () => {
    setExtracting(true);
    setExtractError(null);
    setSaveMessage(null);
    try {
      const pdfItem = items.find((i) => i.isPdf);
      const imageItems = items.filter((i) => !i.isPdf).slice(0, 4);

      const pdfPayload = pdfItem
        ? {
            data: await blobToBase64(pdfItem.blob),
            mimeType: 'application/pdf',
            fileName: pdfItem.name,
          }
        : undefined;

      const imagePayloads = await Promise.all(
        imageItems.map(async (img) => {
          const compressed = await compressImageForUpload(img.blob, {
            maxWidth: 1600,
            quality: 0.8,
          });
          return {
            data: compressed.base64,
            mimeType: compressed.mimeType,
            fileName: img.name,
          };
        })
      );

      const res = await tlcApi.extractShareIntake({
        title: sharedTitle,
        text: sharedText,
        url: sharedUrl,
        pdf: pdfPayload,
        images: imagePayloads,
      });
      if (!res.ok || !res.data?.result) {
        setExtractError(res.message || 'AI extraction failed.');
        return;
      }
      const nextExtracted = res.data.result.extracted;
      setExtracted(nextExtracted);
      setHasRunAiExtract(true);
      setConfirmedNonDuplicate(false);
      // Automatically open Create New Draft so extracted fields & duplicate warning appear immediately
      setStep3Tab('create');
      if (nextExtracted.projectName) {
        setTargetSearch(nextExtracted.projectName);
      }
    } catch (err) {
      setExtractError(err instanceof Error ? err.message : 'AI extraction failed.');
    } finally {
      setExtracting(false);
    }
  };

  const missingChecklist = useMemo(() => {
    const list: string[] = [];
    if (!extracted.projectName?.trim()) list.push('Project / Building Name');
    if (!extracted.microMarket?.trim()) list.push('Micro-Market / Locality');
    if (draftMode === 'unit') {
      if (!unitNumber.trim()) list.push('Unit / Suite Number');
      if (!extracted.carpetAreaSqft) list.push('Carpet Area (sq.ft)');
      if (!extracted.askingPsf && !extracted.askingRent) list.push('Asking Price / Rent (or PSF)');
      if (!contactInfo.trim()) list.push('Owner / Broker / Developer Contact');
    }
    return list;
  }, [extracted, draftMode, unitNumber, contactInfo]);

  const isPublishBlockedByDuplicate =
    draftMode === 'project' && hasStrongDuplicate && !confirmedNonDuplicate;

  const handleSaveAiDraft = async (publishNow: boolean) => {
    if (publishNow && isPublishBlockedByDuplicate) return;
    setSavingDraft(true);
    setSaveMessage(null);
    try {
      if (draftMode === 'project') {
        const created = await tlcApi.createAdminProjectDraft({
          officialName: extracted.projectName || 'Untitled Commercial Project',
          developerName: extracted.developerName || 'Developer TBD',
          locality: extracted.microMarket || 'Pune',
          reraNumber: extracted.mahareraNumber || '',
          totalFloors: extracted.totalFloors ?? undefined,
          totalUnits: extracted.totalUnits ?? undefined,
          areaRange:
            extracted.unitSizes ||
            (extracted.carpetAreaSqft ? `${extracted.carpetAreaSqft} sq.ft` : ''),
          priceRange: extracted.askingPsf ? `₹${extracted.askingPsf}/sq.ft` : '',
          floorPlateDetails: extracted.typicalFloorPlate || undefined,
          parkingRatioDetails: extracted.parkingRatio || undefined,
          powerBackupDetails: extracted.powerBackup || undefined,
          expectedPossession: extracted.possessionDate || '',
          constructionStatus:
            extracted.possessionStatus === 'Ready to Move'
              ? 'Ready to Move'
              : extracted.possessionStatus === 'Completed'
                ? 'Completed'
                : 'Under Construction',
          publicationState: publishNow ? 'Published' : 'Draft',
        });
        const newProjectId = (created.data?.project as { id?: string } | undefined)?.id;
        if (newProjectId && items.length > 0) {
          for (let i = 0; i < items.length; i += 1) {
            const item = items[i];
            const url = item.isPdf
              ? `data:application/pdf;base64,${await blobToBase64(item.blob)}`
              : (await compressImageForUpload(item.blob)).dataUrl;
            await tlcApi.upsertCentralMedia({
              projectId: newProjectId,
              scope: 'PROJECT',
              category: mapCategoryToCentralMedia(item.category),
              url,
              caption: item.name,
              displayOrder: i,
              isCover: i === 0 && !item.isPdf,
            });
          }
        }
        await clearLatestShareBatch();
        setSaveMessage({
          ok: Boolean(created.ok),
          text: created.ok
            ? `Saved Project ${publishNow ? 'and Published' : 'Draft'}: ${extracted.projectName || 'Project'}`
            : created.message || 'Could not save project draft.',
        });
      } else {
        const now = new Date().toISOString();
        const builtUp = Math.round(
          (extracted.carpetAreaSqft ?? 1000) * (1 + (extracted.loadingPercent ?? 35) / 100)
        );
        const computedSale =
          !extracted.askingRent && extracted.askingPsf
            ? Math.round(extracted.askingPsf * builtUp)
            : null;
        const itemPayload: PropertyItem = {
          id: `share-unit-${Date.now()}`,
          propertyCode: `TLC-SH-${Date.now().toString().slice(-4)}`,
          dateAdded: now.slice(0, 10),
          tab: extracted.askingRent ? InventoryTab.OFFICE_LEASE : InventoryTab.OFFICE_OUTRIGHT,
          portfolio: 'Commercial',
          transactionType: extracted.askingRent ? 'Lease' : 'Sale',
          projectName: extracted.projectName || 'Commercial Building',
          location: extracted.microMarket || 'Pune',
          unitNumber: unitNumber.trim() || 'Unit TBD',
          floor: '1',
          propertyType: 'Office',
          subType: 'Commercial Office',
          carpetAreaSqFt: extracted.carpetAreaSqft ?? 1000,
          builtUpAreaSqFt: builtUp,
          priceOrRent: extracted.askingRent ?? computedSale ?? 0,
          priceSale: computedSale,
          rent: extracted.askingRent ?? null,
          deposit: null,
          roiPercent: null,
          possession: extracted.possessionStatus || 'Ready to Move',
          furnishing: 'Unfurnished' as PropertyItem['furnishing'],
          lastVerifiedDate: now.slice(0, 10),
          verifiedBy: activeAccount.name || 'TLC Team',
          ownerName: contactInfo.trim() || 'TLC Team Intake',
          ownerPhone: '',
          source: 'Mobile Share Intake',
          remarks: extracted.description || sharedText || '',
          images: [],
          availabilityStatus: AvailabilityStatus.AVAILABLE,
          verificationStatus: VerificationStatus.PENDING,
          archiveStatus: ArchiveStatus.ACTIVE,
          approvalStatus: publishNow ? 'Approved' : 'Draft',
          lastUpdated: now,
        };
        const res = await tlcApi.createProperty(itemPayload, publishNow);
        await clearLatestShareBatch();
        setSaveMessage({
          ok: Boolean(res.ok),
          text: res.ok
            ? `Saved Unit ${publishNow ? 'and Published' : 'Draft'} successfully.`
            : res.message || 'Could not save unit draft.',
        });
      }
    } catch (err) {
      setSaveMessage({
        ok: false,
        text: err instanceof Error ? err.message : 'Failed to save draft.',
      });
    } finally {
      setSavingDraft(false);
    }
  };

  if (!isAuthorizedTeam) {
    return (
      <section className="max-w-lg mx-auto my-8 px-5 py-7 rounded-2xl border border-[#E6E3DD] bg-white dark:bg-[#171C20] dark:border-[#272E34] space-y-4 text-center">
        <h1 className="text-xl font-bold text-[#202629] dark:text-[#F5F5F2]">
          TLC Team Share Intake
        </h1>
        <p className="text-sm text-[#646D72] dark:text-[#9AA3A8]">
          This intake workspace is restricted to active TLC Admin &amp; Team accounts.
        </p>
        <button
          type="button"
          onClick={() => openAuthModal('signin')}
          className="min-h-11 w-full rounded-xl bg-[#E96932] text-[#121619] font-semibold"
        >
          Sign in as TLC Team
        </button>
        <button
          type="button"
          onClick={() => setRoute('dashboard')}
          className="min-h-11 text-sm font-semibold underline"
        >
          Return to Homepage
        </button>
      </section>
    );
  }

  return (
    <div className="max-w-3xl mx-auto w-full min-w-0 overflow-x-hidden px-3.5 sm:px-4 pt-4 pb-[calc(6rem+env(safe-area-inset-bottom))] space-y-3.5">
      {/* Compact Header */}
      <header className="flex items-center justify-between gap-2.5">
        <div className="min-w-0">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#FFF1EB] text-[#C84E1D] dark:bg-[#2B201B] dark:text-[#F48A5D]">
            <UploadCloud className="w-3.5 h-3.5 shrink-0" />
            <span>Share to TLC</span>
          </span>
          <h1 className="text-lg sm:text-xl font-bold text-[#202629] dark:text-[#F5F5F2] mt-1 truncate">
            Mobile Brochure &amp; Photo Intake
          </h1>
        </div>
        <button
          type="button"
          onClick={() => setRoute('projects')}
          className="min-h-10 px-3 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] text-xs font-semibold text-[#202629] dark:text-[#F5F5F2] whitespace-nowrap shrink-0"
        >
          Projects
        </button>
      </header>

      {/* STEP 1 — Shared Files & Notes */}
      <section
        aria-label="Step 1: Shared Files and Notes"
        className="rounded-2xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3.5 sm:p-4 space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="h-6 w-6 rounded-full bg-[#202629] dark:bg-[#F5F5F2] text-white dark:text-[#121619] text-[11px] font-bold inline-flex items-center justify-center shrink-0">
              1
            </span>
            <h2 className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2] truncate">
              Shared Files &amp; Notes{items.length > 0 ? ` (${items.length})` : ''}
            </h2>
          </div>
          <label className="min-h-9 inline-flex items-center gap-1.5 px-3 rounded-xl bg-[#202629] dark:bg-[#F5F5F2] text-white dark:text-[#121619] text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0">
            <Plus className="w-3.5 h-3.5" />
            <span>Add Files</span>
            <input
              type="file"
              multiple
              accept="application/pdf,.pdf,image/*,.jpg,.jpeg,.png,.webp"
              className="hidden"
              onChange={(e) => handleAddFiles(e.target.files)}
            />
          </label>
        </div>

        {/* Compact Category Pill Row */}
        <div
          role="group"
          aria-label="Default media category"
          className="flex items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none]"
        >
          {(
            [
              'Project Photos',
              'Unit Interior Photos',
              'Floor Plan',
              'Brochure PDF',
            ] as ShareFileCategory[]
          ).map((cat) => {
            const active = defaultCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setDefaultCategory(cat);
                  setItems((prev) =>
                    prev.map((it) => (it.isPdf ? it : { ...it, category: cat }))
                  );
                }}
                className={`h-8 px-2.5 rounded-full text-[11px] font-semibold border whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-[#E96932] text-[#121619] border-[#E96932]'
                    : 'border-[#DCD8D0] dark:border-[#2F373D] bg-[#FAF9F6] dark:bg-[#121619] text-[#525A5F] dark:text-[#B4BDC2]'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>

        {/* Compact Queued File Rows */}
        {loadingBatch ? (
          <div className="py-2 text-xs text-[#646D72] dark:text-[#9AA3A8] flex items-center gap-2">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#E96932]" />
            <span>Loading shared batch…</span>
          </div>
        ) : items.length === 0 ? (
          <p className="py-2 px-3 rounded-xl border border-dashed border-[#DCD8D0] dark:border-[#2F373D] bg-[#FAF9F6] dark:bg-[#121619] text-xs text-[#646D72] dark:text-[#9AA3A8]">
            Share a PDF or photo batch from WhatsApp/Gallery, or tap <strong>Add Files</strong>.
          </p>
        ) : (
          <div className="space-y-1.5">
            {items.map((item, idx) => (
              <div
                key={item.id}
                className="flex items-center gap-2.5 p-2 rounded-xl border border-[#ECE9E3] dark:border-[#272E34] bg-[#FAF9F6] dark:bg-[#121619] min-w-0"
              >
                {item.isPdf ? (
                  <div className="w-10 h-10 rounded-lg bg-[#FFF1EB] dark:bg-[#2B201B] text-[#C84E1D] dark:text-[#F48A5D] flex items-center justify-center shrink-0">
                    <FileText className="w-5 h-5" />
                  </div>
                ) : item.previewUrl ? (
                  <img
                    src={item.previewUrl}
                    alt={item.name}
                    className="w-10 h-10 rounded-lg object-cover shrink-0"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-lg bg-[#EFECE6] dark:bg-[#1E2429] flex items-center justify-center shrink-0">
                    <ImageIcon className="w-4 h-4 text-[#646D72]" />
                  </div>
                )}

                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="text-xs font-semibold text-[#202629] dark:text-[#F5F5F2] truncate">
                    {item.name}
                  </p>
                  <div className="flex items-center gap-1.5 text-[10.5px] text-[#646D72] dark:text-[#9AA3A8] min-w-0">
                    <span className="font-mono-num shrink-0">
                      {item.size >= 1024 * 1024
                        ? `${(item.size / (1024 * 1024)).toFixed(1)} MB`
                        : `${Math.max(1, Math.round(item.size / 1024))} KB`}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="px-1.5 py-0.5 rounded bg-white dark:bg-[#1B2126] border border-[#E6E3DD] dark:border-[#2F373D] font-medium truncate">
                      {item.category}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    aria-label="Move up"
                    disabled={idx === 0}
                    onClick={() => moveItem(idx, -1)}
                    className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] disabled:opacity-35"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Move down"
                    disabled={idx === items.length - 1}
                    onClick={() => moveItem(idx, 1)}
                    className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] disabled:opacity-35"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Remove file"
                    onClick={() => removeItem(item.id)}
                    className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-red-200 dark:border-red-900/60 bg-white dark:bg-[#171C20] text-red-600 dark:text-red-400"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        <div>
          <label
            htmlFor="tlc-share-notes"
            className="block text-xs font-semibold text-[#202629] dark:text-[#F5F5F2] mb-1"
          >
            Shared WhatsApp / Listing Notes
          </label>
          <textarea
            id="tlc-share-notes"
            rows={3}
            value={sharedText}
            onChange={(e) => setSharedText(e.target.value)}
            placeholder="Paste WhatsApp message, MahaRERA, carpet area, rent/PSF…"
            className="w-full rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-[#FAF9F6] dark:bg-[#121619] p-2.5 text-sm text-[#202629] dark:text-[#F5F5F2] focus-visible:outline-2 focus-visible:outline-[#E96932]"
          />
        </div>
      </section>

      {/* STEP 2 — AI-First Action */}
      <section
        aria-label="Step 2: Extract Details with Gemini AI"
        className="rounded-2xl border border-[#E96932]/35 dark:border-[#E96932]/30 bg-[#FFF9F6] dark:bg-[#1C1816] p-3.5 sm:p-4 space-y-2.5"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="h-6 w-6 rounded-full bg-[#E96932] text-[#121619] text-[11px] font-bold inline-flex items-center justify-center shrink-0">
              2
            </span>
            <h2 className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2] truncate">
              AI-First Extraction
            </h2>
          </div>
          {hasRunAiExtract && !extracting && (
            <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1 shrink-0">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Extracted</span>
            </span>
          )}
        </div>

        <button
          type="button"
          disabled={extracting || (items.length === 0 && !sharedText.trim())}
          onClick={() => void handleAiExtract()}
          className="min-h-12 w-full rounded-xl bg-[#E96932] hover:bg-[#D85A24] text-[#121619] font-bold text-sm inline-flex items-center justify-center gap-2 shadow-xs transition-colors disabled:opacity-50"
        >
          {extracting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Extracting with Gemini AI…</span>
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4" />
              <span>Extract Details with Gemini AI</span>
            </>
          )}
        </button>

        {extractError && (
          <p role="alert" className="text-xs font-semibold text-red-700 dark:text-red-400">
            {extractError}
          </p>
        )}

        {hasRunAiExtract && (extracted.projectName || extracted.microMarket || extracted.mahareraNumber) && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            {extracted.projectName && (
              <span className="px-2 py-0.5 rounded-full bg-white dark:bg-[#171C20] border border-[#E6E3DD] dark:border-[#2F373D] font-semibold text-[#202629] dark:text-[#F5F5F2] truncate max-w-full">
                {extracted.projectName}
              </span>
            )}
            {extracted.microMarket && (
              <span className="px-2 py-0.5 rounded-full bg-white dark:bg-[#171C20] border border-[#E6E3DD] dark:border-[#2F373D] text-[#525A5F] dark:text-[#B4BDC2]">
                {extracted.microMarket}
              </span>
            )}
            {extracted.mahareraNumber && (
              <span className="px-2 py-0.5 rounded-full bg-white dark:bg-[#171C20] border border-[#E6E3DD] dark:border-[#2F373D] font-mono-num text-[#525A5F] dark:text-[#B4BDC2]">
                {extracted.mahareraNumber}
              </span>
            )}
            {duplicateMatches.length > 0 && step3Tab === 'attach' && (
              <span className="px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/50 text-amber-900 dark:text-amber-200 font-bold">
                ⚠ Possible Match
              </span>
            )}
          </div>
        )}
      </section>

      {/* STEP 3 — Attach vs. Create Tabs (Two-Tab Segmented Switcher) */}
      <section
        aria-label="Step 3: Attach to Existing or Create New Draft"
        className="rounded-2xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3.5 sm:p-4 space-y-3.5"
      >
        <div className="flex items-center gap-2">
          <span className="h-6 w-6 rounded-full bg-[#202629] dark:bg-[#F5F5F2] text-white dark:text-[#121619] text-[11px] font-bold inline-flex items-center justify-center shrink-0">
            3
          </span>
          <h2 className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2]">
            Choose Destination
          </h2>
        </div>

        {/* Two-Tab Segmented Switcher */}
        <div
          role="tablist"
          aria-label="Intake destination mode"
          className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#F4F2EE] dark:bg-[#121619] border border-[#E6E3DD] dark:border-[#272E34]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={step3Tab === 'attach'}
            onClick={() => setStep3Tab('attach')}
            className={`min-h-11 px-2.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
              step3Tab === 'attach'
                ? 'bg-[#202629] text-white dark:bg-[#F5F5F2] dark:text-[#121619] shadow-xs'
                : 'text-[#5C6469] dark:text-[#9AA3A8] hover:text-[#202629] dark:hover:text-[#F5F5F2]'
            }`}
          >
            Attach to Existing
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={step3Tab === 'create'}
            onClick={() => setStep3Tab('create')}
            className={`min-h-11 px-2.5 rounded-lg text-xs font-bold transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap ${
              step3Tab === 'create'
                ? 'bg-[#202629] text-white dark:bg-[#F5F5F2] dark:text-[#121619] shadow-xs'
                : 'text-[#5C6469] dark:text-[#9AA3A8] hover:text-[#202629] dark:hover:text-[#F5F5F2]'
            }`}
          >
            <span>Create New Draft</span>
            {duplicateMatches.length > 0 && draftMode === 'project' && (
              <span
                aria-label="Duplicate project warning"
                className="h-2 w-2 rounded-full bg-amber-500 shrink-0"
              />
            )}
          </button>
        </div>

        {/* TAB A: Attach to Existing */}
        {step3Tab === 'attach' && (
          <div role="tabpanel" className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              {(['project', 'unit'] as const).map((k) => {
                const active = selectedTargetKind === k;
                return (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setSelectedTargetKind(k);
                      setSelectedTargetId('');
                    }}
                    className={`min-h-10 px-3 rounded-xl text-xs font-semibold border transition-colors ${
                      active
                        ? 'border-[#E96932] bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]'
                        : 'border-[#DCD8D0] dark:border-[#2F373D] text-[#5C6469] dark:text-[#9AA3A8]'
                    }`}
                  >
                    {k === 'project' ? 'Existing Project' : 'Existing Unit'}
                  </button>
                );
              })}
            </div>

            <input
              type="search"
              value={targetSearch}
              onChange={(e) => setTargetSearch(e.target.value)}
              placeholder={`Search ${selectedTargetKind} by name, ID, locality…`}
              className="w-full min-h-11 px-3 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-[#FAF9F6] dark:bg-[#121619] text-sm text-[#202629] dark:text-[#F5F5F2]"
            />

            <select
              aria-label={`Select existing ${selectedTargetKind}`}
              value={selectedTargetId}
              onChange={(e) => setSelectedTargetId(e.target.value)}
              className="w-full min-h-11 px-3 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] text-sm text-[#202629] dark:text-[#F5F5F2]"
            >
              <option value="">Select {selectedTargetKind}…</option>
              {filteredTargets.map((t) => (
                <option key={t.id} value={t.id}>
                  {'officialName' in t
                    ? `${t.officialName} (${formatProjectCodeLabel(t.id)} · ${t.locality})`
                    : `${t.projectName || t.propertyCode} · ${t.unitNumber || t.location}`}
                </option>
              ))}
            </select>

            <button
              type="button"
              disabled={attaching || !selectedTargetId || items.length === 0}
              onClick={() => void handleAttachToExisting()}
              className="min-h-12 w-full rounded-xl bg-[#202629] dark:bg-[#F5F5F2] text-white dark:text-[#121619] font-bold text-sm inline-flex items-center justify-center gap-2 disabled:opacity-45"
            >
              {attaching ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Compressing &amp; Uploading…</span>
                </>
              ) : (
                <>
                  <Link2 className="w-4 h-4" />
                  <span>Compress &amp; Attach Media</span>
                </>
              )}
            </button>

            {attachResult && (
              <p
                role="status"
                className={`text-xs font-semibold ${
                  attachResult.ok
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-red-700 dark:text-red-400'
                }`}
              >
                {attachResult.text}
              </p>
            )}
          </div>
        )}

        {/* TAB B: Create New Draft */}
        {step3Tab === 'create' && (
          <div role="tabpanel" className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              {(['project', 'unit'] as const).map((m) => {
                const active = draftMode === m;
                return (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setDraftMode(m)}
                    className={`min-h-10 px-3 rounded-xl text-xs font-semibold border transition-colors ${
                      active
                        ? 'border-[#E96932] bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]'
                        : 'border-[#DCD8D0] dark:border-[#2F373D] text-[#5C6469] dark:text-[#9AA3A8]'
                    }`}
                  >
                    {m === 'project' ? 'New Project Draft' : 'New Unit Draft'}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <label className="space-y-1">
                <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                  Project Name *
                </span>
                <input
                  value={extracted.projectName || ''}
                  onChange={(e) =>
                    setExtracted((prev) => ({
                      ...prev,
                      projectName: e.target.value || null,
                    }))
                  }
                  placeholder="e.g. Epitome Business Center"
                  className="w-full min-h-11 px-3 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-[#FAF9F6] dark:bg-[#121619] text-sm text-[#202629] dark:text-[#F5F5F2]"
                />
              </label>

              <label className="space-y-1">
                <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                  Developer
                </span>
                <input
                  value={extracted.developerName || ''}
                  onChange={(e) =>
                    setExtracted((prev) => ({
                      ...prev,
                      developerName: e.target.value || null,
                    }))
                  }
                  placeholder="Builder / Group name"
                  className="w-full min-h-11 px-3 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-[#FAF9F6] dark:bg-[#121619] text-sm text-[#202629] dark:text-[#F5F5F2]"
                />
              </label>

              <label className="space-y-1">
                <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                  Micro-Market *
                </span>
                <input
                  value={extracted.microMarket || ''}
                  onChange={(e) =>
                    setExtracted((prev) => ({
                      ...prev,
                      microMarket: e.target.value || null,
                    }))
                  }
                  placeholder="e.g. Kharadi, Hadapsar, Baner"
                  className="w-full min-h-11 px-3 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-[#FAF9F6] dark:bg-[#121619] text-sm text-[#202629] dark:text-[#F5F5F2]"
                />
              </label>

              <label className="space-y-1">
                <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                  MahaRERA Number
                </span>
                <input
                  value={extracted.mahareraNumber || ''}
                  onChange={(e) =>
                    setExtracted((prev) => ({
                      ...prev,
                      mahareraNumber: e.target.value.toUpperCase() || null,
                    }))
                  }
                  placeholder="e.g. P52100012345"
                  className="w-full min-h-11 px-3 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-[#FAF9F6] dark:bg-[#121619] text-sm font-mono-num text-[#202629] dark:text-[#F5F5F2]"
                />
              </label>
            </div>

            {draftMode === 'unit' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <label className="space-y-1">
                  <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                    Unit / Suite Number *
                  </span>
                  <input
                    value={unitNumber}
                    onChange={(e) => setUnitNumber(e.target.value)}
                    placeholder="e.g. 602, Wing A"
                    className="w-full min-h-11 px-3 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-[#FAF9F6] dark:bg-[#121619] text-sm text-[#202629] dark:text-[#F5F5F2]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                    Owner / Broker Contact *
                  </span>
                  <input
                    value={contactInfo}
                    onChange={(e) => setContactInfo(e.target.value)}
                    placeholder="Name / Mobile"
                    className="w-full min-h-11 px-3 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-[#FAF9F6] dark:bg-[#121619] text-sm text-[#202629] dark:text-[#F5F5F2]"
                  />
                </label>
              </div>
            )}

            {missingChecklist.length > 0 && (
              <div className="rounded-xl bg-[#FAF9F6] dark:bg-[#121619] border border-[#DCD8D0] dark:border-[#2F373D] px-3 py-2 text-xs text-[#525A5F] dark:text-[#B4BDC2]">
                <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                  Needed to Publish:
                </span>{' '}
                {missingChecklist.join(' · ')}
              </div>
            )}

            {/* LIVE DUPLICATE PROJECT WARNING BANNER */}
            {draftMode === 'project' && duplicateMatches.length > 0 && (
              <div
                role="alert"
                data-duplicate-warning-banner="true"
                className="rounded-xl border-2 border-amber-500 bg-amber-50 dark:bg-[#2C200B] p-3.5 space-y-2.5 text-xs"
              >
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <p className="font-bold text-amber-950 dark:text-amber-100">
                      Possible Duplicate Project Found
                    </p>
                    <p className="text-[11px] text-amber-900 dark:text-amber-200/90">
                      Avoid duplicate entries by attaching media to the existing building record.
                    </p>
                  </div>
                </div>

                <div className="space-y-2">
                  {duplicateMatches.map((match) => (
                    <div
                      key={match.project.id}
                      className="rounded-lg border border-amber-300 dark:border-amber-600/60 bg-white dark:bg-[#1A150B] p-2.5 flex flex-col gap-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1.5 min-w-0">
                        <div className="min-w-0">
                          <div className="font-bold text-[#202629] dark:text-[#F5F5F2] break-words">
                            {match.project.officialName}
                          </div>
                          <div className="text-[11px] text-[#5C6469] dark:text-[#B4BDC2]">
                            <span className="font-mono-num font-semibold">
                              {match.projectCodeLabel}
                            </span>
                            {match.project.locality ? ` · ${match.project.locality}` : ''}
                          </div>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap shrink-0 ${
                            match.reason === 'Same MahaRERA'
                              ? 'bg-red-100 text-red-800 dark:bg-red-900/50 dark:text-red-200'
                              : 'bg-amber-200 text-amber-950 dark:bg-amber-800/70 dark:text-amber-100'
                          }`}
                        >
                          {match.reason}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          handleAttachExistingInstead(
                            match.project.id,
                            match.project.officialName
                          )
                        }
                        className="min-h-10 w-full rounded-lg bg-[#202629] dark:bg-amber-400 text-white dark:text-[#121619] font-bold text-xs inline-flex items-center justify-center gap-1.5"
                      >
                        <Link2 className="w-3.5 h-3.5" />
                        <span>Attach to Existing Instead</span>
                      </button>
                    </div>
                  ))}
                </div>

                {hasStrongDuplicate && (
                  <label className="flex items-start gap-2 pt-1 cursor-pointer text-[11px] font-semibold text-amber-950 dark:text-amber-100">
                    <input
                      type="checkbox"
                      checked={confirmedNonDuplicate}
                      onChange={(e) => setConfirmedNonDuplicate(e.target.checked)}
                      className="mt-0.5 h-4 w-4 accent-amber-700 shrink-0"
                    />
                    <span>
                      I confirm this is a separate, non-duplicate project and want to publish it as new.
                    </span>
                  </label>
                )}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                disabled={savingDraft}
                onClick={() => void handleSaveAiDraft(false)}
                className="min-h-12 rounded-xl border border-[#202629] dark:border-[#E6E3DD] text-[#202629] dark:text-[#F5F5F2] font-bold text-sm disabled:opacity-45"
              >
                {savingDraft ? 'Saving…' : 'Save Draft'}
              </button>
              <button
                type="button"
                disabled={
                  savingDraft ||
                  missingChecklist.length > 0 ||
                  isPublishBlockedByDuplicate
                }
                onClick={() => void handleSaveAiDraft(true)}
                className="min-h-12 rounded-xl bg-[#E96932] hover:bg-[#D85A24] text-[#121619] font-bold text-sm disabled:opacity-45"
              >
                Publish
              </button>
            </div>

            {saveMessage && (
              <p
                role="status"
                className={`text-xs font-semibold ${
                  saveMessage.ok
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-red-700 dark:text-red-400'
                }`}
              >
                {saveMessage.text}
              </p>
            )}
          </div>
        )}
      </section>
    </div>
  );
};

export default ShareIntakeScreen;
