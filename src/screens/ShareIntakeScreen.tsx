import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  FileText,
  Image as ImageIcon,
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

type ShareFileCategory =
  | 'Project Photos'
  | 'Unit Interior Photos'
  | 'Floor Plan'
  | 'Brochure PDF';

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

  const [items, setItems] = useState<ShareIntakeItem[]>([]);
  const [sharedTitle, setSharedTitle] = useState('');
  const [sharedText, setSharedText] = useState('');
  const [sharedUrl, setSharedUrl] = useState('');
  const [defaultCategory, setDefaultCategory] = useState<ShareFileCategory>('Project Photos');
  const [loadingBatch, setLoadingBatch] = useState(true);

  // Action (a): Attach to existing Project / Unit
  const [targetSearch, setTargetSearch] = useState('');
  const [selectedTargetKind, setSelectedTargetKind] = useState<'project' | 'unit'>('project');
  const [selectedTargetId, setSelectedTargetId] = useState('');
  const [attaching, setAttaching] = useState(false);
  const [attachResult, setAttachResult] = useState<string | null>(null);

  // Action (b): Create New Draft with AI
  const [extracting, setExtracting] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [extracted, setExtracted] = useState<{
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
  } | null>(null);
  const [draftMode, setDraftMode] = useState<'project' | 'unit'>('project');
  const [unitNumber, setUnitNumber] = useState('');
  const [contactInfo, setContactInfo] = useState('');
  const [savingDraft, setSavingDraft] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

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

  const filteredTargets = useMemo(() => {
    const q = targetSearch.trim().toLowerCase();
    if (selectedTargetKind === 'project') {
      return projects
        .filter((p) => {
          if (!q) return true;
          return (
            p.officialName.toLowerCase().includes(q) ||
            (p.locality || '').toLowerCase().includes(q) ||
            (p.developerName || '').toLowerCase().includes(q)
          );
        })
        .slice(0, 30);
    }
    return properties
      .filter((p) => {
        if (!q) return true;
        return (
          (p.projectName || '').toLowerCase().includes(q) ||
          (p.location || '').toLowerCase().includes(q) ||
          (p.propertyCode || '').toLowerCase().includes(q) ||
          (p.unitNumber || '').toLowerCase().includes(q)
        );
      })
      .slice(0, 30);
  }, [projects, properties, selectedTargetKind, targetSearch]);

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

  const handleAttachToExisting = async () => {
    if (!selectedTargetId || items.length === 0) return;
    setAttaching(true);
    setAttachResult(null);
    try {
      let uploaded = 0;
      for (let i = 0; i < items.length; i += 1) {
        const item = items[i];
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
      setAttachResult(`Attached ${uploaded} of ${items.length} file(s) successfully.`);
    } catch (err) {
      setAttachResult(
        err instanceof Error ? err.message : 'Failed to upload shared files.'
      );
    } finally {
      setAttaching(false);
    }
  };

  const handleAiExtract = async () => {
    setExtracting(true);
    setExtractError(null);
    try {
      const MAX_SIGNED_PDF_BYTES = 50 * 1024 * 1024;
      const MAX_INLINE_PDF_BYTES = 7 * 1024 * 1024;
      const pdfItem = items.find((i) => i.isPdf);
      const imageItems = items.filter((i) => !i.isPdf).slice(0, 4);

      let storagePath: string | undefined;
      let pdfPayload:
        | { data: string; mimeType?: string; fileName?: string }
        | undefined;

      if (pdfItem) {
        if (pdfItem.blob.size > MAX_SIGNED_PDF_BYTES) {
          const sizeMb = (pdfItem.blob.size / (1024 * 1024)).toFixed(1);
          setExtractError(
            `PDF "${pdfItem.name}" (${sizeMb} MB) exceeds the 50 MB maximum brochure upload limit.`
          );
          return;
        }

        const ticketRes = await tlcApi.createAiIntakeUploadUrl({
          fileName: pdfItem.name,
          mimeType: 'application/pdf',
          byteSize: pdfItem.blob.size,
        });

        if (
          ticketRes.ok &&
          ticketRes.data?.signedUploadUrl &&
          ticketRes.data?.objectPath
        ) {
          const putResp = await fetch(ticketRes.data.signedUploadUrl, {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/pdf',
            },
            body: pdfItem.blob,
          });
          if (putResp.ok) {
            storagePath = ticketRes.data.objectPath;
          } else if (pdfItem.blob.size <= MAX_INLINE_PDF_BYTES) {
            pdfPayload = {
              data: await blobToBase64(pdfItem.blob),
              mimeType: 'application/pdf',
              fileName: pdfItem.name,
            };
          } else {
            const sizeMb = (pdfItem.blob.size / (1024 * 1024)).toFixed(1);
            setExtractError(
              `Direct cloud upload failed (HTTP ${putResp.status}) for "${pdfItem.name}" (${sizeMb} MB). Please retry on a stable connection.`
            );
            return;
          }
        } else if (
          ticketRes.status === 413 ||
          ticketRes.status === 401 ||
          ticketRes.status === 403
        ) {
          setExtractError(
            ticketRes.message || 'Not authorized or file exceeds the 50 MB PDF limit.'
          );
          return;
        } else if (pdfItem.blob.size <= MAX_INLINE_PDF_BYTES) {
          pdfPayload = {
            data: await blobToBase64(pdfItem.blob),
            mimeType: 'application/pdf',
            fileName: pdfItem.name,
          };
        } else {
          const sizeMb = (pdfItem.blob.size / (1024 * 1024)).toFixed(1);
          setExtractError(
            ticketRes.message ||
              `PDF "${pdfItem.name}" (${sizeMb} MB) exceeds the 7 MB inline limit and direct cloud storage is unavailable.`
          );
          return;
        }
      }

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
        ...(storagePath
          ? { storagePath, mimeType: 'application/pdf' }
          : { pdf: pdfPayload }),
        images: imagePayloads,
      });
      if (!res.ok || !res.data?.result) {
        setExtractError(res.message || 'AI extraction failed.');
        return;
      }
      setExtracted(res.data.result.extracted);
    } catch (err) {
      setExtractError(err instanceof Error ? err.message : 'AI extraction failed.');
    } finally {
      setExtracting(false);
    }
  };

  const missingChecklist = useMemo(() => {
    if (!extracted) return [];
    const list: string[] = [];
    if (!extracted.projectName) list.push('Project / Building Name');
    if (!extracted.microMarket) list.push('Micro-Market / Locality');
    if (draftMode === 'unit') {
      if (!unitNumber.trim()) list.push('Unit / Suite Number');
      if (!extracted.carpetAreaSqft) list.push('Carpet Area (sq.ft)');
      if (!extracted.askingPsf && !extracted.askingRent) list.push('Asking Price / Rent (or PSF)');
      if (!contactInfo.trim()) list.push('Owner / Broker / Developer Contact');
    }
    return list;
  }, [extracted, draftMode, unitNumber, contactInfo]);

  const handleSaveAiDraft = async (publishNow: boolean) => {
    if (!extracted) return;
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
          areaRange: extracted.unitSizes || (extracted.carpetAreaSqft ? `${extracted.carpetAreaSqft} sq.ft` : ''),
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
        setSaveMessage(
          created.ok
            ? `Saved Project ${publishNow ? 'and Published' : 'Draft'}: ${extracted.projectName || 'Project'}`
            : created.message || 'Could not save project draft.'
        );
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
        setSaveMessage(
          res.ok
            ? `Saved Unit ${publishNow ? 'and Published' : 'Draft'} successfully.`
            : res.message || 'Could not save unit draft.'
        );
      }
    } catch (err) {
      setSaveMessage(err instanceof Error ? err.message : 'Failed to save draft.');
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
    <div className="max-w-3xl mx-auto px-4 py-5 pb-28 space-y-5">
      <header className="flex items-center justify-between gap-3">
        <div>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#FFF1EB] text-[#C84E1D]">
            <UploadCloud className="w-3.5 h-3.5" />
            Android Share to TLC
          </span>
          <h1 className="text-xl font-bold text-[#202629] dark:text-[#F5F5F2] mt-1">
            Mobile Brochure &amp; Photo Intake
          </h1>
        </div>
        <button
          type="button"
          onClick={() => setRoute('projects')}
          className="min-h-11 px-3 rounded-xl border border-[#E6E3DD] text-xs font-semibold"
        >
          Explore Projects
        </button>
      </header>

      {/* Shared Files + Upload */}
      <section className="rounded-2xl border border-[#E6E3DD] bg-white dark:bg-[#171C20] dark:border-[#272E34] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold">
            1. Shared Files ({items.length})
          </h2>
          <label className="min-h-11 inline-flex items-center gap-1.5 px-3 rounded-xl bg-[#202629] text-white text-xs font-semibold cursor-pointer">
            <Plus className="w-4 h-4" />
            Add PDF / Photos
            <input
              type="file"
              multiple
              accept="application/pdf,.pdf,image/*,.jpg,.jpeg,.png,.webp"
              className="hidden"
              onChange={(e) => handleAddFiles(e.target.files)}
            />
          </label>
        </div>

        <div className="flex flex-wrap gap-2">
          {(
            [
              'Project Photos',
              'Unit Interior Photos',
              'Floor Plan',
              'Brochure PDF',
            ] as ShareFileCategory[]
          ).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => {
                setDefaultCategory(cat);
                setItems((prev) =>
                  prev.map((it) =>
                    it.isPdf ? it : { ...it, category: cat }
                  )
                );
              }}
              className={`min-h-10 px-3 rounded-lg text-xs font-semibold border ${
                defaultCategory === cat
                  ? 'bg-[#E96932] text-[#121619] border-[#E96932]'
                  : 'border-[#E6E3DD] text-[#646D72]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {loadingBatch ? (
          <p className="text-xs text-[#646D72]">Loading shared batch…</p>
        ) : items.length === 0 ? (
          <p className="text-xs text-[#646D72]">
            No shared files yet. Share a PDF or photo batch from WhatsApp/Gallery or tap “Add PDF / Photos”.
          </p>
        ) : (
          <div className="space-y-2">
            {items.map((item, idx) => (
              <div
                key={item.id}
                className="flex items-center gap-3 p-2.5 rounded-xl border border-[#E6E3DD] dark:border-[#272E34]"
              >
                {item.isPdf ? (
                  <div className="w-12 h-12 rounded-lg bg-[#FFF1EB] text-[#C84E1D] flex items-center justify-center shrink-0">
                    <FileText className="w-6 h-6" />
                  </div>
                ) : item.previewUrl ? (
                  <img
                    src={item.previewUrl}
                    alt={item.name}
                    className="w-12 h-12 rounded-lg object-cover shrink-0"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-lg bg-[#F1EFEA] flex items-center justify-center shrink-0">
                    <ImageIcon className="w-5 h-5" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold truncate">{item.name}</p>
                  <p className="text-[11px] text-[#646D72]">
                    {item.category} · {(item.size / 1024).toFixed(0)} KB
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label="Move up"
                    onClick={() => moveItem(idx, -1)}
                    className="min-h-10 min-w-10 inline-flex items-center justify-center rounded-lg border border-[#E6E3DD]"
                  >
                    <ArrowUp className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Move down"
                    onClick={() => moveItem(idx, 1)}
                    className="min-h-10 min-w-10 inline-flex items-center justify-center rounded-lg border border-[#E6E3DD]"
                  >
                    <ArrowDown className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Remove file"
                    onClick={() => removeItem(item.id)}
                    className="min-h-10 min-w-10 inline-flex items-center justify-center rounded-lg border border-[#E6E3DD] text-red-600"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        <div>
          <label className="block text-xs font-semibold mb-1">
            Shared WhatsApp / Listing Notes
          </label>
          <textarea
            rows={4}
            value={sharedText}
            onChange={(e) => setSharedText(e.target.value)}
            placeholder="Paste or edit WhatsApp message, RERA, carpet area, rent/PSF…"
            className="w-full rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-transparent p-3 text-sm"
          />
        </div>
      </section>

      {/* Action (a): Attach to Existing */}
      <section className="rounded-2xl border border-[#E6E3DD] bg-white dark:bg-[#171C20] dark:border-[#272E34] p-4 space-y-3">
        <h2 className="text-sm font-bold">
          2A. Attach Photos / Brochure to Existing Project or Unit
        </h2>
        <div className="flex gap-2">
          {(['project', 'unit'] as const).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => {
                setSelectedTargetKind(k);
                setSelectedTargetId('');
              }}
              className={`min-h-11 px-4 rounded-xl text-xs font-semibold border ${
                selectedTargetKind === k
                  ? 'bg-[#202629] text-white border-[#202629]'
                  : 'border-[#E6E3DD]'
              }`}
            >
              {k === 'project' ? 'Existing Project' : 'Existing Unit'}
            </button>
          ))}
        </div>
        <input
          type="search"
          value={targetSearch}
          onChange={(e) => setTargetSearch(e.target.value)}
          placeholder={`Search ${selectedTargetKind} by name or locality…`}
          className="w-full min-h-11 px-3 rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-transparent text-sm"
        />
        <select
          value={selectedTargetId}
          onChange={(e) => setSelectedTargetId(e.target.value)}
          className="w-full min-h-11 px-3 rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] text-sm"
        >
          <option value="">Select {selectedTargetKind}…</option>
          {filteredTargets.map((t) => (
            <option key={t.id} value={t.id}>
              {'officialName' in t
                ? `${t.officialName} (${t.locality})`
                : `${t.projectName || t.propertyCode} · ${t.unitNumber || t.location}`}
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={attaching || !selectedTargetId || items.length === 0}
          onClick={() => void handleAttachToExisting()}
          className="min-h-11 w-full rounded-xl bg-[#202629] text-white font-semibold text-sm disabled:opacity-50"
        >
          {attaching ? 'Compressing & Uploading…' : 'Compress & Attach Media'}
        </button>
        {attachResult ? (
          <p className="text-xs font-semibold text-emerald-700">{attachResult}</p>
        ) : null}
      </section>

      {/* Action (b): Create New Draft with AI */}
      <section className="rounded-2xl border border-[#E6E3DD] bg-white dark:bg-[#171C20] dark:border-[#272E34] p-4 space-y-3">
        <h2 className="text-sm font-bold">2B. Create New Draft with AI</h2>
        <button
          type="button"
          disabled={extracting || (items.length === 0 && !sharedText.trim())}
          onClick={() => void handleAiExtract()}
          className="min-h-11 w-full rounded-xl bg-[#E96932] text-[#121619] font-semibold text-sm inline-flex items-center justify-center gap-2 disabled:opacity-50"
        >
          {extracting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" /> Extracting PDF / Photos / Text…
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4" /> Extract Details with Gemini AI
            </>
          )}
        </button>
        {extractError ? (
          <p className="text-xs font-semibold text-red-600">{extractError}</p>
        ) : null}

        {extracted ? (
          <div className="space-y-3 pt-2 border-t border-[#E6E3DD] dark:border-[#272E34]">
            <div className="flex gap-2">
              {(['project', 'unit'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setDraftMode(m)}
                  className={`min-h-10 px-3 rounded-lg text-xs font-semibold border ${
                    draftMode === m
                      ? 'bg-[#202629] text-white border-[#202629]'
                      : 'border-[#E6E3DD]'
                  }`}
                >
                  {m === 'project' ? 'New Project Draft' : 'New Unit Draft'}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <label className="space-y-1">
                <span className="font-semibold">Project Name</span>
                <input
                  value={extracted.projectName || ''}
                  onChange={(e) =>
                    setExtracted({ ...extracted, projectName: e.target.value || null })
                  }
                  className="w-full min-h-11 px-3 rounded-xl border border-[#E6E3DD] bg-transparent"
                />
              </label>
              <label className="space-y-1">
                <span className="font-semibold">Developer</span>
                <input
                  value={extracted.developerName || ''}
                  onChange={(e) =>
                    setExtracted({ ...extracted, developerName: e.target.value || null })
                  }
                  className="w-full min-h-11 px-3 rounded-xl border border-[#E6E3DD] bg-transparent"
                />
              </label>
              <label className="space-y-1">
                <span className="font-semibold">Micro-Market</span>
                <input
                  value={extracted.microMarket || ''}
                  onChange={(e) =>
                    setExtracted({ ...extracted, microMarket: e.target.value || null })
                  }
                  className="w-full min-h-11 px-3 rounded-xl border border-[#E6E3DD] bg-transparent"
                />
              </label>
              <label className="space-y-1">
                <span className="font-semibold">MahaRERA Number</span>
                <input
                  value={extracted.mahareraNumber || ''}
                  onChange={(e) =>
                    setExtracted({ ...extracted, mahareraNumber: e.target.value || null })
                  }
                  className="w-full min-h-11 px-3 rounded-xl border border-[#E6E3DD] bg-transparent"
                />
              </label>
            </div>

            {draftMode === 'unit' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <label className="space-y-1">
                  <span className="font-semibold">Unit / Suite Number *</span>
                  <input
                    value={unitNumber}
                    onChange={(e) => setUnitNumber(e.target.value)}
                    placeholder="e.g. 602, Wing A"
                    className="w-full min-h-11 px-3 rounded-xl border border-[#E6E3DD] bg-transparent"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold">Owner / Broker Contact *</span>
                  <input
                    value={contactInfo}
                    onChange={(e) => setContactInfo(e.target.value)}
                    placeholder="Name / Mobile"
                    className="w-full min-h-11 px-3 rounded-xl border border-[#E6E3DD] bg-transparent"
                  />
                </label>
              </div>
            ) : null}

            {missingChecklist.length > 0 ? (
              <div className="rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 p-3 text-xs space-y-1">
                <p className="font-bold text-amber-900 dark:text-amber-200">
                  Missing Required Fields (fill before Publish):
                </p>
                <ul className="list-disc pl-4 text-amber-800 dark:text-amber-300">
                  {missingChecklist.map((m) => (
                    <li key={m}>{m}</li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="text-xs font-semibold text-emerald-700 inline-flex items-center gap-1">
                <CheckCircle2 className="w-4 h-4" /> All required fields present.
              </p>
            )}

            <div className="flex gap-2">
              <button
                type="button"
                disabled={savingDraft}
                onClick={() => void handleSaveAiDraft(false)}
                className="min-h-11 flex-1 rounded-xl border border-[#202629] font-semibold text-sm"
              >
                Save Draft
              </button>
              <button
                type="button"
                disabled={savingDraft || missingChecklist.length > 0}
                onClick={() => void handleSaveAiDraft(true)}
                className="min-h-11 flex-1 rounded-xl bg-[#E96932] text-[#121619] font-semibold text-sm disabled:opacity-50"
              >
                Publish
              </button>
            </div>
            {saveMessage ? (
              <p className="text-xs font-semibold text-emerald-700">{saveMessage}</p>
            ) : null}
          </div>
        ) : null}
      </section>
    </div>
  );
};

export default ShareIntakeScreen;
