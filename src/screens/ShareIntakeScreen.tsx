import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Building2,
  CheckCircle2,
  FileText,
  Home,
  Image as ImageIcon,
  Layers,
  Link2,
  Loader2,
  Lock,
  MessageSquare,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { useTlcStore } from '../store/useTlcStore';
import { tlcApi } from '../lib/apiClient';
import { isInternalStaffRole } from '../utils/permissions';
import {
  countProjectPhotos,
  countUnitPhotos,
  formatPhotoCountBadge,
  formatProjectPickerLabel,
  formatUnitPickerLabel,
  sortProjectsMissingPhotosFirst,
  sortUnitsMissingPhotosFirst,
} from '../utils/missingPhotos';
import { buildPropertySeoSlug } from '../utils/seoUrls';
import {
  WhatsappIntakeQueuePanel,
  type WhatsappIntakeRow,
} from '../components/WhatsappIntakeQueuePanel';
import { InventoryStudioPanel } from '../components/InventoryStudioPanel';
import { PdfPagePickerModal } from '../components/PdfPagePickerModal';
import {
  INTAKE_FILE_CATEGORY_OPTIONS,
  type IntakeFileCategory,
  classifyIntakeFile,
  filterPublicGalleryFiles,
} from '../utils/inventoryStudio';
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
import {
  TARGET_34_HEIGHT,
  TARGET_34_WIDTH,
  compressImageFileWithStats,
  shouldCompressImageFile,
  type ImageFocalY,
  type ImageFrameMode,
} from '../utils/imageCompressor';
import { renderPdfBrochurePagesToWebP } from '../utils/pdfBrochureRenderer';
import {
  findLikelyDuplicateProjects,
  formatProjectCodeLabel,
} from '../utils/projectDuplicateMatcher';
import {
  type AiPropertyParsePayload,
  type IntakeMode,
  type IntakeReviewStatus,
  type ParsedAreaBasis,
  type ParsedPropertyUnit,
  type ShareIntakeDraftRecord,
  FLOOR_OPTIONS,
  INTAKE_MODE_OPTIONS,
  buildQuickAskBackWhatsAppText,
  buildVaultStrippedShareText,
  calculateGrossYieldPct,
  computeFileDedupeKey,
  computeParserMissingFields,
  computePublishGateChecklist,
  computeUnitLiveMetrics,
  detectCombinedStockWarning,
  deterministicParsePropertyUpload,
  emptyUnit,
  extractContactsVault,
  findIntakeDuplicateUnitMatches,
  groundParsedProjectAgainstDirectory,
  loadLocalReviewDrafts,
  normalizeUnitNumberPreservingFormat,
  parseIndianMoney,
  removeLocalReviewDraft,
  saveLocalReviewDraft,
  suggestIntakeMode,
} from '../utils/aiPropertyParser';

function formatInrCompact(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return '—';
  if (value >= 10_000_000) return `₹${(value / 10_000_000).toFixed(value % 10_000_000 === 0 ? 0 : 2)} Cr`;
  if (value >= 100_000) return `₹${(value / 100_000).toFixed(value % 100_000 === 0 ? 0 : 2)} Lac`;
  return `₹${Math.round(value).toLocaleString('en-IN')}`;
}

function kindBadgeMeta(kind: AiPropertyParsePayload['kind']): { label: string; className: string } {
  switch (kind) {
    case 'demand':
      return {
        label: 'DEMAND / REQUIREMENT',
        className: 'bg-purple-100 text-purple-900 dark:bg-purple-900/40 dark:text-purple-200',
      };
    case 'project_proposal':
      return {
        label: 'PROJECT PROPOSAL',
        className: 'bg-blue-100 text-blue-900 dark:bg-blue-900/40 dark:text-blue-200',
      };
    case 'floor_plan':
      return {
        label: 'FLOOR PLAN',
        className: 'bg-teal-100 text-teal-900 dark:bg-teal-900/40 dark:text-teal-200',
      };
    default:
      return {
        label: 'SUPPLY',
        className: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-200',
      };
  }
}

const MISSING_FIELD_LABELS: Record<string, string> = {
  'project.name': 'Project / Building Name',
  'project.micro_market': 'Micro-Market / Locality',
  'project.maharera': 'MahaRERA Number',
  'unit.unit_number': 'Unit / Floor No.',
  'unit.area_sqft': 'Area (sq.ft.)',
  'unit.area_basis': 'Area Basis',
  contacts_vault: 'Private Broker / Owner Contact',
};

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
  fileCategory?: IntakeFileCategory;
  manualCategoryOverride?: boolean;
  compressionNote?: string;
  originalFile?: File;
  frameMode?: ImageFrameMode;
  focalY?: ImageFocalY;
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
    canRevealPhones,
    openAuthModal,
    setRoute,
    projects,
    properties,
    centralMediaLibrary,
  } = useTlcStore();

  const roleKind: 'admin' | 'developer' | 'broker' | 'owner' | 'blocked' =
    activeAccount.status !== 'Active'
      ? 'blocked'
      : isStaffSession && isInternalStaffRole(activeAccount.role) && activeAccount.role !== UserRole.READ_ONLY
        ? 'admin'
        : activeAccount.role === UserRole.DEVELOPER
          ? 'developer'
          : activeAccount.role === UserRole.BROKER
            ? 'broker'
            : activeAccount.role === UserRole.OWNER
              ? 'owner'
              : 'blocked';
  const isAuthorizedTeam = roleKind !== 'blocked';

  const [activeIntakeView, setActiveIntakeView] = useState<'intake' | 'wa-queue'>(() => {
    if (typeof window === 'undefined') return 'intake';
    const params = new URLSearchParams(window.location.search);
    return params.get('tab') === 'whatsapp' ? 'wa-queue' : 'intake';
  });
  const [waReviewNotice, setWaReviewNotice] = useState<string | null>(null);
  const [waNeedsReviewCount, setWaNeedsReviewCount] = useState<number | null>(null);
  const [activeWhatsappReviewId, setActiveWhatsappReviewId] = useState<string | null>(null);

  // Role-specific unified workspace state
  const [adminTopCard, setAdminTopCard] = useState<'new_project' | 'unit_type' | 'single_property' | 'wa_queue'>('single_property');
  const [developerAction, setDeveloperAction] = useState<'unit_type' | 'developer_unit'>('developer_unit');
  const [developerAssignedIds, setDeveloperAssignedIds] = useState<string[]>([]);
  const [developerSelectedProjectId, setDeveloperSelectedProjectId] = useState('');
  const [brokerLocationMode, setBrokerLocationMode] = useState<'project' | 'standalone'>('project');
  const [brokerSelectedProjectId, setBrokerSelectedProjectId] = useState('');
  const [standalonePropertyType, setStandalonePropertyType] = useState('Office');
  const [unlistedProjectName, setUnlistedProjectName] = useState('');
  const [roadLocalityName, setRoadLocalityName] = useState('');
  const [googleMapsUrl, setGoogleMapsUrl] = useState('');
  const [manualTxType, setManualTxType] = useState<'Lease' | 'Sale' | 'Pre-Leased Sale'>('Lease');
  const [manualAreaSqft, setManualAreaSqft] = useState('');
  const [manualRentInput, setManualRentInput] = useState('');
  const [manualSaleInput, setManualSaleInput] = useState('');
  const [ownerTxType, setOwnerTxType] = useState<'Lease' | 'Sale'>('Lease');
  const [ownerAreaSqft, setOwnerAreaSqft] = useState('');
  const [ownerExpectedAmount, setOwnerExpectedAmount] = useState('');
  const [ownerPropertyType, setOwnerPropertyType] = useState('Office');
  const [ownerPhoneInput, setOwnerPhoneInput] = useState(() => activeAccount.phone || '');
  const [ownerContactName, setOwnerContactName] = useState(() => activeAccount.name || '');
  const [autosaveStatus, setAutosaveStatus] = useState<string | null>(null);
  const autosaveKey = `tlc_unified_intake_autosave_v1:${activeAccount.id || 'anon'}`;

  useEffect(() => {
    if (activeAccount.phone && !ownerPhoneInput) setOwnerPhoneInput(activeAccount.phone);
    if (activeAccount.name && !ownerContactName) setOwnerContactName(activeAccount.name);
  }, [activeAccount.phone, activeAccount.name]);

  // Step 1: Shared files & notes
  const [items, setItems] = useState<ShareIntakeItem[]>([]);
  const [pdfPickerItem, setPdfPickerItem] = useState<ShareIntakeItem | null>(null);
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
  const [parsed, setParsed] = useState<AiPropertyParsePayload | null>(null);
  const [selectedUnitIndices, setSelectedUnitIndices] = useState<number[]>([]);
  const [vaultDraftInput, setVaultDraftInput] = useState('');
  const [dedupeNotice, setDedupeNotice] = useState<string | null>(null);
  const [editingUnitIdx, setEditingUnitIdx] = useState<number | null>(null);
  const [demandBudget, setDemandBudget] = useState('');
  const [demandLocalities, setDemandLocalities] = useState('');
  const [demandSizeRange, setDemandSizeRange] = useState('');
  const [intakeMode, setIntakeMode] = useState<IntakeMode>('add_individual_property');
  const [userOverrodeMode, setUserOverrodeMode] = useState(false);
  const [rawInstruction, setRawInstruction] = useState('');
  const [reviewDrafts, setReviewDrafts] = useState<ShareIntakeDraftRecord[]>(() =>
    loadLocalReviewDrafts()
  );
  const [reviewStatus, setReviewStatus] = useState<IntakeReviewStatus>('Queued');
  const [batchFloor, setBatchFloor] = useState('');
  const [batchWing, setBatchWing] = useState('');
  const [batchSource, setBatchSource] = useState('Mobile Share Intake');
  const [sharePreviewCopied, setSharePreviewCopied] = useState(false);
  const [quickAskBackCopied, setQuickAskBackCopied] = useState(false);

  // Step 3: Segmented Attach vs. Create switcher
  const [step3Tab, setStep3Tab] = useState<Step3Tab>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const modeParam = params.get('mode');
      if (
        params.get('targetId') ||
        modeParam === 'unit_photos' ||
        modeParam === 'add_photo_property' ||
        modeParam === 'project_photos' ||
        modeParam === 'add_photo_project'
      ) {
        return 'attach';
      }
    }
    return roleKind === 'broker' || roleKind === 'developer' || roleKind === 'owner' ? 'create' : 'attach';
  });

  // Attach to Existing state
  const [targetSearch, setTargetSearch] = useState('');
  const [missingPhotosOnly, setMissingPhotosOnly] = useState(false);
  const [selectedTargetKind, setSelectedTargetKind] = useState<'project' | 'unit'>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const kindParam = params.get('targetKind');
      const modeParam = params.get('mode');
      if (kindParam === 'unit' || modeParam === 'unit_photos' || modeParam === 'add_photo_property') return 'unit';
      if (kindParam === 'project' || modeParam === 'project_photos' || modeParam === 'add_photo_project') return 'project';
    }
    return 'project';
  });
  const [selectedTargetId, setSelectedTargetId] = useState(() => {
    if (typeof window !== 'undefined') {
      return new URLSearchParams(window.location.search).get('targetId') || '';
    }
    return '';
  });
  const [attaching, setAttaching] = useState(false);
  const [attachResult, setAttachResult] = useState<{ ok: boolean; text: string } | null>(null);

  // Create New Draft state
  const [draftMode, setDraftMode] = useState<'project' | 'unit'>(() =>
    roleKind === 'admin' ? 'project' : 'unit'
  );
  const [unitNumber, setUnitNumber] = useState('');
  const [contactInfo, setContactInfo] = useState('');
  const [savingDraft, setSavingDraft] = useState(false);
  const [saveMessage, setSaveMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirmedNonDuplicate, setConfirmedNonDuplicate] = useState(false);

  // Keep Broker/Owner/Developer defaulted cleanly into Create mode when auth resolves
  useEffect(() => {
    if (roleKind === 'broker' || roleKind === 'developer' || roleKind === 'owner') {
      setActiveIntakeView('intake');
      setStep3Tab('create');
      setDraftMode('unit');
    }
  }, [roleKind]);

  // Load assigned project(s) for Developer Salesperson
  useEffect(() => {
    if (roleKind !== 'developer') return;
    let active = true;
    const localIds = projects
      .filter((p) => {
        const authIds = Array.isArray(p.authorizedAccountIds) ? p.authorizedAccountIds : [];
        return authIds.includes(activeAccount.id) || (p as { submittedById?: string }).submittedById === activeAccount.id;
      })
      .map((p) => p.id);
    if (localIds.length > 0) {
      setDeveloperAssignedIds(localIds);
      setDeveloperSelectedProjectId((prev) => prev || localIds[0]);
    }
    void tlcApi
      .getDeveloperAssignedProjects()
      .then((res) => {
        if (!active || !res.ok || !Array.isArray(res.data?.projectIds)) return;
        const merged = Array.from(new Set([...localIds, ...res.data.projectIds]));
        setDeveloperAssignedIds(merged);
        if (merged.length > 0) {
          setDeveloperSelectedProjectId((prev) => (prev && merged.includes(prev) ? prev : merged[0]));
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [roleKind, activeAccount.id, projects]);

  const developerAssignedProjects = useMemo(
    () => projects.filter((p) => developerAssignedIds.includes(p.id)),
    [projects, developerAssignedIds]
  );

  const activeDeveloperProject = useMemo(
    () =>
      developerAssignedProjects.find((p) => p.id === developerSelectedProjectId) ??
      developerAssignedProjects[0] ??
      null,
    [developerAssignedProjects, developerSelectedProjectId]
  );

  // Sync Developer project selection into extracted draft fields
  useEffect(() => {
    if (roleKind !== 'developer' || !activeDeveloperProject) return;
    setExtracted((prev) => ({
      ...prev,
      projectName: activeDeveloperProject.officialName,
      developerName: activeDeveloperProject.developerName || prev.developerName,
      microMarket: activeDeveloperProject.locality || prev.microMarket,
      mahareraNumber: activeDeveloperProject.reraNumber || prev.mahareraNumber,
    }));
    setSelectedTargetId(activeDeveloperProject.id);
    setSelectedTargetKind('project');
  }, [roleKind, activeDeveloperProject]);

  // Restore auto-saved form text from localStorage (skip when opening a fresh share batch or ?reviewId=)
  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const hasReviewId =
          typeof window !== 'undefined' &&
          Boolean(new URLSearchParams(window.location.search).get('reviewId'));
        const batch = await readLatestShareBatch();
        if (!active) return;
        if (batch) {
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
          return;
        }
        if (!hasReviewId && typeof localStorage !== 'undefined') {
          try {
            const savedRaw = localStorage.getItem(autosaveKey);
            if (savedRaw) {
              const saved = JSON.parse(savedRaw) as Record<string, string>;
              if (saved.sharedTitle) setSharedTitle(saved.sharedTitle);
              if (saved.sharedText) setSharedText(saved.sharedText);
              if (saved.sharedUrl) setSharedUrl(saved.sharedUrl);
              if (saved.rawInstruction) setRawInstruction(saved.rawInstruction);
              if (saved.unitNumber) setUnitNumber(saved.unitNumber);
              if (saved.contactInfo) setContactInfo(saved.contactInfo);
              if (saved.unlistedProjectName) setUnlistedProjectName(saved.unlistedProjectName);
              if (saved.roadLocalityName) setRoadLocalityName(saved.roadLocalityName);
              if (saved.googleMapsUrl) setGoogleMapsUrl(saved.googleMapsUrl);
              if (saved.ownerAreaSqft) setOwnerAreaSqft(saved.ownerAreaSqft);
              if (saved.ownerExpectedAmount) setOwnerExpectedAmount(saved.ownerExpectedAmount);
              if (saved.ownerTxType === 'Lease' || saved.ownerTxType === 'Sale') setOwnerTxType(saved.ownerTxType);
              if (saved.projectName || saved.microMarket || saved.developerName) {
                setExtracted((prev) => ({
                  ...prev,
                  projectName: saved.projectName || prev.projectName,
                  microMarket: saved.microMarket || prev.microMarket,
                  developerName: saved.developerName || prev.developerName,
                }));
              }
            }
          } catch {
            // ignore corrupted localStorage
          }
        }
      } finally {
        if (active) setLoadingBatch(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [autosaveKey]);

  // Debounced auto-save form text in localStorage so mobile users on 4G/5G don't lose progress
  useEffect(() => {
    if (typeof localStorage === 'undefined' || loadingBatch) return;
    const hasContent = Boolean(
      sharedTitle ||
        sharedText ||
        sharedUrl ||
        rawInstruction ||
        unitNumber ||
        unlistedProjectName ||
        roadLocalityName ||
        googleMapsUrl ||
        ownerAreaSqft ||
        ownerExpectedAmount ||
        extracted.projectName ||
        extracted.microMarket
    );
    if (!hasContent) return;
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(
          autosaveKey,
          JSON.stringify({
            sharedTitle,
            sharedText,
            sharedUrl,
            rawInstruction,
            unitNumber,
            contactInfo,
            unlistedProjectName,
            roadLocalityName,
            googleMapsUrl,
            ownerAreaSqft,
            ownerExpectedAmount,
            ownerTxType,
            projectName: extracted.projectName || '',
            microMarket: extracted.microMarket || '',
            developerName: extracted.developerName || '',
          })
        );
        setAutosaveStatus('Draft auto-saved');
      } catch {
        // ignore quota errors
      }
    }, 600);
    return () => window.clearTimeout(timer);
  }, [
    autosaveKey,
    loadingBatch,
    sharedTitle,
    sharedText,
    sharedUrl,
    rawInstruction,
    unitNumber,
    contactInfo,
    unlistedProjectName,
    roadLocalityName,
    googleMapsUrl,
    ownerAreaSqft,
    ownerExpectedAmount,
    ownerTxType,
    extracted.projectName,
    extracted.microMarket,
    extracted.developerName,
  ]);

  const clearAutosave = () => {
    try {
      if (typeof localStorage !== 'undefined') localStorage.removeItem(autosaveKey);
    } catch {
      // ignore
    }
    setAutosaveStatus(null);
  };

  const applyWhatsappQueueRow = (row: WhatsappIntakeRow) => {
    setActiveIntakeView('intake');
    setAdminTopCard('single_property');
    setActiveWhatsappReviewId(row.id);
    if (row.raw_text) setSharedText(row.raw_text);
    const payload = row.parsed_payload as AiPropertyParsePayload | null;
    if (payload && typeof payload === 'object' && payload.project) {
      setParsed(payload);
      setHasRunAiExtract(true);
      setStep3Tab('create');
      setDraftMode(Array.isArray(payload.units) && payload.units.length > 0 ? 'unit' : 'project');
      setExtracted((prev) => ({
        ...prev,
        projectName: payload.project?.name || prev.projectName,
        microMarket: payload.project?.micro_market || prev.microMarket,
        mahareraNumber: payload.project?.maharera || prev.mahareraNumber,
        description: row.raw_text || prev.description,
      }));
      if (Array.isArray(payload.units)) {
        setSelectedUnitIndices(payload.units.map((_, idx) => idx));
        if (payload.units[0]?.unit_number) setUnitNumber(payload.units[0].unit_number);
      }
    }
    const missingLabel = row.missing_fields?.length
      ? ` Missing: ${row.missing_fields.join(', ')}.`
      : '';
    setWaReviewNotice(
      `Loaded WhatsApp intake (${row.status.replace('_', ' ')})${missingLabel}`
    );
  };

  // Eagerly load WhatsApp queue count badge and any requested ?reviewId= for Admin / Staff
  useEffect(() => {
    if (roleKind !== 'admin' || typeof window === 'undefined') return;
    const reviewId = new URLSearchParams(window.location.search).get('reviewId');
    let active = true;
    void tlcApi
      .listWhatsappIntakeQueue(100)
      .then((res) => {
        if (!active || !res.ok || !Array.isArray(res.data?.items)) return;
        const pendingCount = res.data.items.filter(
          (r) => r.status === 'needs_review' || r.status === 'queued' || r.status === 'processing'
        ).length;
        setWaNeedsReviewCount(pendingCount);
        if (!reviewId) return;
        const match = res.data.items.find(
          (item) => item.id === reviewId || item.wa_message_id === reviewId
        );
        if (match) {
          applyWhatsappQueueRow(match);
        } else {
          setWaReviewNotice('Requested WhatsApp intake record was not found in the recent queue.');
          setActiveIntakeView('wa-queue');
          setAdminTopCard('wa_queue');
        }
      })
      .catch(() => {
        if (active && reviewId) {
          setActiveIntakeView('wa-queue');
          setAdminTopCard('wa_queue');
        }
      });
    return () => {
      active = false;
    };
  }, [roleKind]);

  // Reset explicit duplicate override confirmation whenever project name or MahaRERA changes
  useEffect(() => {
    setConfirmedNonDuplicate(false);
  }, [extracted.projectName, extracted.mahareraNumber, draftMode]);

  const duplicateMatches = useMemo(() => {
    if (draftMode !== 'project') return [];
    const baseName = extracted.projectName || '';
    const phase = parsed?.project.phase_or_tower?.trim();
    const candidateName =
      baseName && phase && !baseName.toLowerCase().includes(phase.toLowerCase())
        ? `${baseName} ${phase}`
        : baseName;
    return findLikelyDuplicateProjects(
      {
        projectName: candidateName || null,
        mahareraNumber: extracted.mahareraNumber,
        microMarket: extracted.microMarket,
      },
      projects,
      3
    );
  }, [
    draftMode,
    extracted.projectName,
    extracted.mahareraNumber,
    extracted.microMarket,
    parsed?.project.phase_or_tower,
    projects,
  ]);

  const hasStrongDuplicate = duplicateMatches.some((m) => m.isStrong);

  const duplicateUnitMatches = useMemo(() => {
    if (draftMode !== 'unit') return [];
    const primaryUnit = parsed?.units[0];
    const manualAreaNum = Number(manualAreaSqft.replace(/[^0-9.]/g, '')) || 0;
    const candidateUnitNumber = (unitNumber || primaryUnit?.unit_number || '').trim();
    const candidatePhone =
      parsed?.contacts_vault?.[0]?.phone ||
      contactInfo ||
      ownerPhoneInput ||
      '';
    const areaSqft =
      primaryUnit?.carpet_sqft ||
      primaryUnit?.built_up_sqft ||
      primaryUnit?.saleable_sqft ||
      extracted.carpetAreaSqft ||
      manualAreaNum ||
      0;
    return findIntakeDuplicateUnitMatches(
      {
        projectId:
          selectedTargetKind === 'project' && selectedTargetId
            ? selectedTargetId
            : activeDeveloperProject?.id || undefined,
        projectName: extracted.projectName || parsed?.project.name || unlistedProjectName || undefined,
        unitNumber: candidateUnitNumber || undefined,
        ownerPhone: candidatePhone || undefined,
        carpetAreaSqFt: areaSqft > 0 ? areaSqft : null,
      },
      properties
    );
  }, [
    draftMode,
    parsed,
    manualAreaSqft,
    unitNumber,
    contactInfo,
    ownerPhoneInput,
    extracted.carpetAreaSqft,
    extracted.projectName,
    selectedTargetKind,
    selectedTargetId,
    activeDeveloperProject?.id,
    unlistedProjectName,
    properties,
  ]);

  const canViewPrivatePickerFields = roleKind === 'admin' && canRevealPhones;

  const missingProjectPhotosCount = useMemo(
    () => projects.filter((p) => countProjectPhotos(p, centralMediaLibrary) === 0).length,
    [projects, centralMediaLibrary]
  );

  const missingUnitPhotosCount = useMemo(
    () => properties.filter((p) => countUnitPhotos(p) === 0).length,
    [properties]
  );

  const filteredTargets = useMemo(() => {
    const q = targetSearch.trim().toLowerCase();
    if (selectedTargetKind === 'project') {
      const matched = sortProjectsMissingPhotosFirst(
        projects.filter((p) => {
          if (missingPhotosOnly && countProjectPhotos(p, centralMediaLibrary) > 0) return false;
          if (!q) return true;
          return (
            p.officialName.toLowerCase().includes(q) ||
            (p.locality || '').toLowerCase().includes(q) ||
            (p.developerName || '').toLowerCase().includes(q) ||
            (p.reraNumber || '').toLowerCase().includes(q) ||
            formatProjectCodeLabel(p.id).toLowerCase().includes(q)
          );
        }),
        centralMediaLibrary
      );
      if (selectedTargetId && !matched.some((p) => p.id === selectedTargetId)) {
        const pinned = projects.find((p) => p.id === selectedTargetId);
        if (pinned) return [pinned, ...matched].slice(0, 60);
      }
      return matched.slice(0, 60);
    }
    const matched = sortUnitsMissingPhotosFirst(
      properties.filter((p) => {
        if (missingPhotosOnly && countUnitPhotos(p) > 0) return false;
        if (!q) return true;
        const areaText = `${p.carpetAreaSqFt || ''} ${p.builtUpAreaSqFt || ''}`;
        const priceText = `${p.rent || ''} ${p.priceSale || ''} ${p.priceOrRent || ''}`;
        const ownerText = canViewPrivatePickerFields ? (p.ownerName || '') : '';
        const unitText = canViewPrivatePickerFields ? (p.unitNumber || '') : '';
        return (
          (p.projectName || '').toLowerCase().includes(q) ||
          (p.location || '').toLowerCase().includes(q) ||
          (p.propertyCode || '').toLowerCase().includes(q) ||
          unitText.toLowerCase().includes(q) ||
          ownerText.toLowerCase().includes(q) ||
          areaText.toLowerCase().includes(q) ||
          priceText.toLowerCase().includes(q)
        );
      })
    );
    if (selectedTargetId && !matched.some((p) => p.id === selectedTargetId)) {
      const pinned = properties.find((p) => p.id === selectedTargetId);
      if (pinned) return [pinned, ...matched].slice(0, 60);
    }
    return matched.slice(0, 60);
  }, [projects, properties, centralMediaLibrary, selectedTargetKind, targetSearch, selectedTargetId, missingPhotosOnly, canViewPrivatePickerFields]);

  const handleAddFiles = (fileList: FileList | null) => {
    if (!fileList) return;
    setDedupeNotice(null);
    const pendingCompressions: Array<{ id: string; file: File; tag: IntakeFileCategory }> = [];
    setItems((prev) => {
      const seen = new Set(
        prev.map((it) => computeFileDedupeKey({ name: it.name, size: it.size, type: it.mimeType }))
      );
      const added: ShareIntakeItem[] = [];
      let skipped = 0;
      Array.from(fileList).forEach((file, idx) => {
        const key = computeFileDedupeKey({ name: file.name, size: file.size, type: file.type });
        if (seen.has(key)) {
          skipped += 1;
          return;
        }
        seen.add(key);
        const isPdf =
          file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
        const autoTag = classifyIntakeFile(file.name, file.type || (isPdf ? 'application/pdf' : 'image/jpeg'));
        const legacyCat: ShareFileCategory =
          autoTag === 'brochure_pdf' || autoTag === 'costing_doc'
            ? 'Brochure PDF'
            : autoTag === 'floor_plan'
              ? 'Floor Plan'
              : autoTag === 'project_exterior'
                ? 'Project Photos'
                : 'Unit Interior Photos';
        const itemId = `manual-${Date.now()}-${idx}`;
        added.push({
          id: itemId,
          name: file.name,
          mimeType: file.type || (isPdf ? 'application/pdf' : 'image/jpeg'),
          size: file.size,
          isPdf,
          previewUrl: isPdf ? '' : URL.createObjectURL(file),
          blob: file,
          category: legacyCat,
          fileCategory: autoTag,
          manualCategoryOverride: false,
          originalFile: isPdf ? undefined : file,
          focalY: isPdf ? undefined : 'center',
        });
        if (!isPdf && (shouldCompressImageFile(file) || file.type.startsWith('image/'))) {
          pendingCompressions.push({ id: itemId, file, tag: autoTag });
        }
      });
      if (skipped > 0) {
        setDedupeNotice(`Skipped ${skipped} duplicate file(s) already in this batch.`);
      }
      return [...prev, ...added];
    });

    for (const entry of pendingCompressions) {
      void compressImageFileWithStats(entry.file, {
        frameMode: 'auto',
        tag: entry.tag,
        maxWidth: TARGET_34_WIDTH,
        maxHeight: TARGET_34_HEIGHT,
        focalY: 'center',
        forceFrame: true,
      }).then((result) => {
        if (!result.compressed && !result.frameMode) return;
        const nextPreviewUrl =
          typeof URL !== 'undefined' && result.file !== entry.file
            ? URL.createObjectURL(result.file)
            : '';
        setItems((prev) =>
          prev.map((it) => {
            if (it.id !== entry.id) return it;
            if (nextPreviewUrl && it.previewUrl && it.previewUrl.startsWith('blob:')) {
              try {
                URL.revokeObjectURL(it.previewUrl);
              } catch {
                // Ignore revoke error
              }
            }
            return {
              ...it,
              blob: result.file,
              size: result.compressedBytes,
              mimeType: result.file.type || 'image/webp',
              name: result.file.name,
              previewUrl: nextPreviewUrl || it.previewUrl,
              compressionNote: result.savedLabel ?? undefined,
              frameMode: result.frameMode ?? it.frameMode,
              focalY: it.focalY ?? 'center',
            };
          })
        );
      });
    }
  };

  const handleReframeImage = (
    itemId: string,
    nextMode: ImageFrameMode,
    nextFocalY: ImageFocalY = 'center'
  ) => {
    const target = items.find((it) => it.id === itemId);
    if (!target || target.isPdf) return;
    const sourceFile =
      target.originalFile ??
      new File([target.blob], target.name, { type: target.mimeType || 'image/webp' });
    void compressImageFileWithStats(sourceFile, {
      frameMode: nextMode,
      focalY: nextFocalY,
      maxWidth: TARGET_34_WIDTH,
      maxHeight: TARGET_34_HEIGHT,
      forceFrame: true,
    }).then((result) => {
      const nextPreviewUrl =
        typeof URL !== 'undefined' && result.file !== sourceFile
          ? URL.createObjectURL(result.file)
          : '';
      setItems((prev) =>
        prev.map((it) => {
          if (it.id !== itemId) return it;
          if (nextPreviewUrl && it.previewUrl && it.previewUrl.startsWith('blob:')) {
            try {
              URL.revokeObjectURL(it.previewUrl);
            } catch {
              // Ignore revoke error
            }
          }
          return {
            ...it,
            blob: result.file,
            size: result.compressedBytes,
            mimeType: result.file.type || 'image/webp',
            name: result.file.name,
            previewUrl: nextPreviewUrl || it.previewUrl,
            compressionNote: result.savedLabel ?? undefined,
            frameMode: nextMode,
            focalY: nextFocalY,
          };
        })
      );
    });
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

  const updateParsed = (
    updater: (prev: AiPropertyParsePayload) => AiPropertyParsePayload
  ) => {
    setParsed((prev) => {
      if (!prev) return prev;
      const next = updater(prev);
      return {
        ...next,
        missing_fields: computeParserMissingFields(next),
      };
    });
  };

  const toggleUnitSelection = (idx: number) => {
    setSelectedUnitIndices((prev) =>
      prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx].sort((a, b) => a - b)
    );
  };

  const handleAiExtract = async () => {
    setExtracting(true);
    setExtractError(null);
    setSaveMessage(null);
    try {
      const pdfItem = items.find((i) => i.isPdf);
      const imageItems = items.filter((i) => !i.isPdf).slice(0, 8);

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
        instruction: rawInstruction.trim() || undefined,
        pdf: pdfPayload,
        images: imagePayloads,
      });
      if (!res.ok || !res.data?.result) {
        setExtractError(res.message || 'AI extraction failed.');
        return;
      }
      const nextExtracted = res.data.result.extracted;
      const nextParsed: AiPropertyParsePayload =
        res.data.result.parsed ??
        deterministicParsePropertyUpload({
          title: sharedTitle,
          text: sharedText,
          fileNames: items.map((i) => i.name),
          hasPdf: Boolean(pdfItem),
        });

      setExtracted({
        ...nextExtracted,
        projectName: nextExtracted.projectName ?? nextParsed.project.name,
        developerName: nextExtracted.developerName ?? nextParsed.project.developer,
        microMarket: nextExtracted.microMarket ?? nextParsed.project.micro_market,
        mahareraNumber: nextExtracted.mahareraNumber ?? nextParsed.project.maharera,
      });
      setParsed(nextParsed);
      setSelectedUnitIndices(nextParsed.units.map((_, idx) => idx));
      if (nextParsed.units[0]?.unit_number) {
        setUnitNumber(nextParsed.units[0].unit_number);
      }
      if (nextParsed.contacts_vault[0]) {
        const c = nextParsed.contacts_vault[0];
        setContactInfo([c.name || c.firm, c.phone].filter(Boolean).join(' · '));
      }
      const suggestedMode = suggestIntakeMode(nextParsed, {
        hasOnlyImages: !pdfItem && imageItems.length > 0,
        hasPdf: Boolean(pdfItem),
        instruction: rawInstruction,
      });
      if (!userOverrodeMode) {
        setIntakeMode(suggestedMode);
        if (suggestedMode === 'add_photo_project' || suggestedMode === 'add_photo_property') {
          setSelectedTargetKind(suggestedMode === 'add_photo_property' ? 'unit' : 'project');
          setStep3Tab('attach');
        } else if (suggestedMode === 'add_project') {
          setDraftMode('project');
          setStep3Tab('create');
        } else {
          setDraftMode('unit');
          setStep3Tab('create');
        }
      } else {
        setStep3Tab(
          intakeMode === 'add_photo_project' || intakeMode === 'add_photo_property'
            ? 'attach'
            : 'create'
        );
      }
      setReviewStatus(nextParsed.missing_fields.length > 0 ? 'Needs Review' : 'Extracted');
      setHasRunAiExtract(true);
      setConfirmedNonDuplicate(false);
      if (nextExtracted.projectName || nextParsed.project.name) {
        setTargetSearch(nextExtracted.projectName || nextParsed.project.name || '');
      }
    } catch (err) {
      setExtractError(err instanceof Error ? err.message : 'AI extraction failed.');
    } finally {
      setExtracting(false);
    }
  };

  const updateParsedUnit = (idx: number, patch: Partial<ParsedPropertyUnit>) => {
    updateParsed((prev) => {
      const units = prev.units.length > 0 ? [...prev.units] : [emptyUnit()];
      units[idx] = { ...units[idx], ...patch };
      return { ...prev, units };
    });
  };

  const handleSaveDemandMandate = async () => {
    setSavingDraft(true);
    setSaveMessage(null);
    try {
      const note = [
        'DEMAND / MANDATE INTAKE',
        demandLocalities.trim() ? `Preferred Localities: ${demandLocalities.trim()}` : '',
        demandSizeRange.trim() ? `Size Range: ${demandSizeRange.trim()}` : '',
        demandBudget.trim() ? `Budget: ${demandBudget.trim()}` : '',
        sharedText.trim(),
      ]
        .filter(Boolean)
        .join(' | ');
      const payload: PropertyItem = {
        id: `share-mandate-${Date.now()}`,
        propertyCode: `TLC-REQ-${Date.now().toString().slice(-4)}`,
        dateAdded: new Date().toISOString().slice(0, 10),
        tab: InventoryTab.OFFICE_LEASE,
        portfolio: 'Commercial',
        transactionType: 'Lease',
        projectName: extracted.projectName || 'Client Mandate / Requirement',
        location: demandLocalities.trim() || extracted.microMarket || 'Pune',
        unitNumber: demandSizeRange.trim() || 'Flexible',
        floor: 'Any',
        propertyType: parsed?.units[0]?.asset_type || 'Office',
        subType: 'Client Requirement',
        carpetAreaSqFt: 0,
        builtUpAreaSqFt: 0,
        priceOrRent: parseIndianMoney(demandBudget) ?? 0,
        priceSale: null,
        rent: null,
        deposit: null,
        roiPercent: null,
        possession: 'Immediate',
        furnishing: 'Unfurnished' as PropertyItem['furnishing'],
        lastVerifiedDate: new Date().toISOString().slice(0, 10),
        verifiedBy: activeAccount.name || 'TLC Team',
        ownerName: contactInfo.trim() || parsed?.contacts_vault[0]?.name || 'Mandate Intake',
        ownerPhone: parsed?.contacts_vault[0]?.phone || '',
        source: 'Demand / Mandate Share Intake',
        remarks: note,
        images: [],
        availabilityStatus: AvailabilityStatus.AVAILABLE,
        verificationStatus: VerificationStatus.PENDING,
        archiveStatus: ArchiveStatus.ACTIVE,
        approvalStatus: 'Draft',
        lastUpdated: new Date().toISOString(),
      };
      const res = await tlcApi.createProperty(payload, false);
      await clearLatestShareBatch();
      setSaveMessage({
        ok: Boolean(res.ok),
        text: res.ok
          ? 'Saved Demand / Mandate to Enquiries queue.'
          : res.message || 'Could not save mandate.',
      });
    } catch (err) {
      setSaveMessage({
        ok: false,
        text: err instanceof Error ? err.message : 'Failed to save mandate.',
      });
    } finally {
      setSavingDraft(false);
    }
  };

  const publishGateItems = useMemo(() => {
    const primaryUnit = parsed?.units[0];
    const metrics = primaryUnit ? computeUnitLiveMetrics(primaryUnit) : null;
    const manualAreaNum = Number(manualAreaSqft.replace(/[^0-9.]/g, '')) || null;
    const manualRentNum = parseIndianMoney(manualRentInput);
    const manualSaleNum = parseIndianMoney(manualSaleInput);
    const effectiveArea = metrics?.effectiveAreaSqft ?? extracted.carpetAreaSqft ?? manualAreaNum ?? null;
    return computePublishGateChecklist({
      draftMode,
      projectName: extracted.projectName || parsed?.project.name || null,
      microMarket: extracted.microMarket || parsed?.project.micro_market || null,
      constructionStatus: extracted.possessionStatus || 'Ready to Move',
      areaSqft: effectiveArea,
      areaBasis: primaryUnit?.area_basis || 'unknown',
      priceOrRent:
        primaryUnit?.rent_monthly ??
        primaryUnit?.asking_price ??
        extracted.askingRent ??
        extracted.askingPsf ??
        manualRentNum ??
        manualSaleNum ??
        null,
      hasSource: Boolean(
        batchSource.trim() || sharedText.trim() || items.length > 0 || parsed || manualAreaNum || manualRentNum || manualSaleNum
      ),
      availabilityStatus: AvailabilityStatus.AVAILABLE,
      archived: false,
    });
  }, [draftMode, extracted, parsed, batchSource, sharedText, items.length, manualAreaSqft, manualRentInput, manualSaleInput]);

  const combinedStockWarning = useMemo(
    () => (parsed ? detectCombinedStockWarning(parsed.units) : null),
    [parsed]
  );

  const selectedExistingProject = useMemo(
    () => (selectedTargetKind === 'project' ? projects.find((p) => p.id === selectedTargetId) ?? null : null),
    [projects, selectedTargetKind, selectedTargetId]
  );

  const handleSelectIntakeMode = (mode: IntakeMode) => {
    setUserOverrodeMode(true);
    setIntakeMode(mode);
    if (mode === 'add_photo_project') {
      setSelectedTargetKind('project');
      setStep3Tab('attach');
    } else if (mode === 'add_photo_property') {
      setSelectedTargetKind('unit');
      setStep3Tab('attach');
    } else if (mode === 'add_project') {
      setDraftMode('project');
      setStep3Tab('create');
    } else if (mode === 'demand_mandate') {
      setDraftMode('unit');
      setStep3Tab('create');
      setParsed((prev) =>
        prev
          ? { ...prev, kind: 'demand' }
          : {
              kind: 'demand',
              brand: 'TLC',
              project: {
                name: extracted.projectName,
                developer: extracted.developerName,
                micro_market: extracted.microMarket,
                maharera: extracted.mahareraNumber,
                phase_or_tower: null,
              },
              units: [],
              contacts_vault: [],
              missing_fields: [],
              warnings: [],
            }
      );
    } else {
      setDraftMode('unit');
      setStep3Tab('create');
    }
  };

  const handleApplyBatchOverrides = () => {
    if (!parsed || selectedUnitIndices.length === 0) return;
    updateParsed((prev) => ({
      ...prev,
      units: prev.units.map((u, idx) =>
        selectedUnitIndices.includes(idx)
          ? {
              ...u,
              ...(batchFloor ? { floor: batchFloor } : {}),
              ...(batchWing.trim() ? { wing: batchWing.trim() } : {}),
            }
          : u
      ),
    }));
  };

  const handleOpenReviewDraft = (draft: ShareIntakeDraftRecord) => {
    setIntakeMode(draft.intake_mode);
    setUserOverrodeMode(true);
    setSelectedTargetId(draft.selected_project_id || draft.selected_unit_id || '');
    setRawInstruction(draft.raw_instruction || '');
    setReviewStatus(draft.status);
    if (draft.parsed) {
      setParsed(draft.parsed);
      setExtracted((prev) => ({
        ...prev,
        projectName: draft.parsed!.project.name ?? draft.projectName,
        developerName: draft.parsed!.project.developer ?? prev.developerName,
        microMarket: draft.parsed!.project.micro_market ?? draft.microMarket,
        mahareraNumber: draft.parsed!.project.maharera ?? prev.mahareraNumber,
      }));
      setSelectedUnitIndices(draft.parsed.units.map((_, idx) => idx));
    } else {
      setExtracted((prev) => ({
        ...prev,
        projectName: draft.projectName || prev.projectName,
        microMarket: draft.microMarket || prev.microMarket,
      }));
    }
    setStep3Tab(
      draft.intake_mode === 'add_photo_project' || draft.intake_mode === 'add_photo_property'
        ? 'attach'
        : 'create'
    );
    setDraftMode(draft.intake_mode === 'add_project' ? 'project' : 'unit');
    setHasRunAiExtract(true);
  };

  const handleCopySharePreview = async () => {
    const text = buildVaultStrippedShareText({
      projectName: extracted.projectName || parsed?.project.name || 'Commercial Project',
      microMarket: extracted.microMarket || parsed?.project.micro_market || 'Pune',
      unit: parsed?.units[0] ?? null,
      highlights: parsed?.units[0]?.features,
    });
    try {
      await navigator.clipboard.writeText(text);
      setSharePreviewCopied(true);
      window.setTimeout(() => setSharePreviewCopied(false), 2000);
    } catch {
      setSaveMessage({ ok: true, text });
    }
  };

  const missingChecklist = useMemo(
    () => publishGateItems.filter((item) => !item.ok).map((item) => item.label),
    [publishGateItems]
  );

  const groundedProject = useMemo(
    () =>
      groundParsedProjectAgainstDirectory(
        {
          projectName: extracted.projectName || parsed?.project.name || null,
          microMarket: extracted.microMarket || parsed?.project.micro_market || null,
          maharera: extracted.mahareraNumber || parsed?.project.maharera || null,
        },
        projects
      ),
    [extracted.projectName, extracted.microMarket, extracted.mahareraNumber, parsed?.project, projects]
  );

  const handleCopyQuickAskBack = async () => {
    const text = buildQuickAskBackWhatsAppText({
      projectName: groundedProject.officialName || extracted.projectName || parsed?.project.name || null,
      missingFields: missingChecklist,
    });
    try {
      await navigator.clipboard.writeText(text);
      setQuickAskBackCopied(true);
      window.setTimeout(() => setQuickAskBackCopied(false), 2000);
    } catch {
      setSaveMessage({ ok: true, text });
    }
  };

  const isPublishBlockedByDuplicate =
    draftMode === 'project' && hasStrongDuplicate && !confirmedNonDuplicate;

  const handleSaveAiDraft = async (publishNow: boolean) => {
    const canDirectPublish = roleKind === 'admin' || roleKind === 'developer';
    const effectivePublish = canDirectPublish ? publishNow : false;

    if (effectivePublish && isPublishBlockedByDuplicate) return;
    if (roleKind === 'developer' && !activeDeveloperProject) {
      setSaveMessage({
        ok: false,
        text: 'No project is currently assigned to your Developer account. Contact TLC Admin to get assigned.',
      });
      return;
    }

    setSavingDraft(true);
    setSaveMessage(null);
    if (!publishNow) {
      const savedDraftRecord: ShareIntakeDraftRecord = {
        id: `draft-${Date.now()}`,
        createdAt: new Date().toISOString(),
        status: (parsed?.missing_fields.length ?? 0) > 0 ? 'Needs Review' : 'Draft Saved',
        intake_mode: intakeMode,
        selected_project_id: selectedTargetKind === 'project' ? selectedTargetId : '',
        selected_unit_id: selectedTargetKind === 'unit' ? selectedTargetId : '',
        raw_instruction: rawInstruction,
        missing_fields: parsed?.missing_fields ?? [],
        projectName:
          (brokerLocationMode === 'standalone'
            ? roadLocalityName.trim()
            : brokerSelectedProjectId === '__UNLISTED_PROJECT__'
              ? unlistedProjectName.trim()
              : extracted.projectName) ||
          parsed?.project.name ||
          'Untitled Draft',
        microMarket: extracted.microMarket || parsed?.project.micro_market || 'Pune',
        parsed,
      };
      setReviewDrafts(saveLocalReviewDraft(savedDraftRecord));
      setReviewStatus(savedDraftRecord.status);
    }

    try {
      if (roleKind === 'admin' && draftMode === 'project') {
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
        });
        const createdProject = created.data?.project as { id?: string; slug?: string } | undefined;
        const newProjectId = createdProject?.id;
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
        let publishedOk = !effectivePublish;
        let publishError = '';
        if (effectivePublish && created.ok && newProjectId) {
          const pubRes = await tlcApi.publishAdminProjectDraft(newProjectId);
          publishedOk = Boolean(pubRes.ok);
          if (!pubRes.ok) {
            publishError = pubRes.message || 'Project draft saved, but publishing failed.';
          }
        }
        if (effectivePublish && created.ok && publishedOk && activeWhatsappReviewId) {
          try {
            const slugOrId = createdProject?.slug || newProjectId || '';
            const liveUrl = slugOrId
              ? `https://www.theleasingcompany.in/projects/${encodeURIComponent(slugOrId)}`
              : 'https://www.theleasingcompany.in/projects';
            await tlcApi.markWhatsappIntakePublished(activeWhatsappReviewId, {
              title: extracted.projectName || 'Commercial Project',
              liveUrl,
              linkedProjectId: newProjectId || null,
            });
            setActiveWhatsappReviewId(null);
            setWaNeedsReviewCount((c) => (c !== null && c > 0 ? c - 1 : c));
          } catch {
            // Non-blocking: listing stays published even if WhatsApp send fails
          }
        }
        if (created.ok) {
          await clearLatestShareBatch();
          clearAutosave();
        }
        setSaveMessage({
          ok: Boolean(created.ok && publishedOk),
          text: created.ok
            ? publishedOk
              ? `Saved Project ${effectivePublish ? 'and Published' : 'Draft'}: ${extracted.projectName || 'Project'}`
              : publishError
            : created.message || 'Could not save project draft.',
        });
      } else {
        const now = new Date().toISOString();
        const candidateUnits: ParsedPropertyUnit[] =
          parsed && parsed.units.length > 0 && selectedUnitIndices.length > 0
            ? selectedUnitIndices
                .map((idx) => parsed.units[idx])
                .filter((u): u is ParsedPropertyUnit => Boolean(u))
            : [];

        const unitsToSave: Array<{ label: string; unit: ParsedPropertyUnit | null }> =
          candidateUnits.length > 0
            ? candidateUnits.map((u, idx) => ({
                label: u.unit_number || u.label || `Unit ${idx + 1}`,
                unit: u,
              }))
            : [{ label: unitNumber.trim() || 'Unit TBD', unit: null }];

        const selectedBrokerProject =
          roleKind === 'broker' &&
          brokerLocationMode === 'project' &&
          brokerSelectedProjectId &&
          brokerSelectedProjectId !== '__UNLISTED_PROJECT__'
            ? projects.find((p) => p.id === brokerSelectedProjectId) ?? null
            : null;
        const isBrokerUnlisted =
          roleKind === 'broker' &&
          brokerLocationMode === 'project' &&
          brokerSelectedProjectId === '__UNLISTED_PROJECT__';
        const isBrokerStandalone = roleKind === 'broker' && brokerLocationMode === 'standalone';
        const safeGoogleMapsUrl =
          googleMapsUrl.trim().startsWith('https://') ? googleMapsUrl.trim() : undefined;

        if (roleKind === 'broker' && publishNow) {
          if (isBrokerUnlisted && !unlistedProjectName.trim() && !extracted.projectName?.trim()) {
            setSaveMessage({ ok: false, text: 'Enter the new project name before submitting.' });
            return;
          }
          if (isBrokerStandalone && !roadLocalityName.trim() && !extracted.microMarket?.trim()) {
            setSaveMessage({ ok: false, text: 'Enter the Road / Locality Name before submitting.' });
            return;
          }
        }

        let savedCount = 0;
        let lastError = '';
        let firstSavedItem: PropertyItem | null = null;
        for (let i = 0; i < unitsToSave.length; i += 1) {
          const entry = unitsToSave[i];
          const u = entry.unit;
          const manualAreaNum = Number(manualAreaSqft.replace(/[^0-9.]/g, '')) || 0;
          const manualRentNum = parseIndianMoney(manualRentInput);
          const manualSaleNum = parseIndianMoney(manualSaleInput);
          const carpet = u?.carpet_sqft ?? u?.area_sqft ?? extracted.carpetAreaSqft ?? manualAreaNum;
          const builtUp =
            u?.built_up_sqft ??
            (carpet > 0
              ? Math.round(carpet * (1 + (extracted.loadingPercent ?? 35) / 100))
              : 0);
          const rentVal = u?.rent_monthly ?? extracted.askingRent ?? manualRentNum ?? null;
          const psfVal = u?.cost_breakdown?.psf ?? extracted.askingPsf ?? null;
          const saleVal =
            u?.asking_price ??
            manualSaleNum ??
            (!rentVal && psfVal && builtUp > 0 ? Math.round(psfVal * builtUp) : null);
          const hasBothSaleAndRent = Boolean(
            rentVal && rentVal > 0 && saleVal && saleVal > 0
          );
          const isPreLeased =
            hasBothSaleAndRent ||
            u?.transaction_type === 'pre_leased' ||
            (!u && manualTxType === 'Pre-Leased Sale');
          const isLease =
            !isPreLeased &&
            (Boolean(rentVal && !saleVal) || (!u && manualTxType === 'Lease'));
          const resolvedAssetType = isBrokerStandalone
            ? standalonePropertyType
            : u?.asset_type || 'Office';
          const isRetailAsset = /shop|retail|showroom/i.test(resolvedAssetType);
          const tab = isPreLeased
            ? InventoryTab.PRE_LEASED
            : isLease
              ? isRetailAsset
                ? InventoryTab.SHOP_LEASE
                : InventoryTab.OFFICE_LEASE
              : isRetailAsset
                ? InventoryTab.SHOP_OUTRIGHT
                : InventoryTab.OFFICE_OUTRIGHT;
          const transactionType = isPreLeased
            ? 'Pre-Leased Sale'
            : isLease
              ? 'Lease'
              : 'Sale';
          const detailNotes = [
            extracted.description || sharedText || '',
            u?.plan_status ? `Plan: ${u.plan_status}` : '',
            u?.dimensions_label ? `Dimensions: ${u.dimensions_label}` : '',
            u?.parking_note ? `Parking: ${u.parking_note}` : '',
            u?.cost_breakdown?.gst_rate_pct
              ? `GST: ${u.cost_breakdown.gst_rate_pct}% (${u.cost_breakdown.gst_segment_cue})`
              : '',
            u?.features?.length ? `Features: ${u.features.join(', ')}` : '',
            isBrokerStandalone && roadLocalityName.trim()
              ? `Road/Locality: ${roadLocalityName.trim()}`
              : '',
          ]
            .filter(Boolean)
            .join(' | ');

          const primaryVault = parsed?.contacts_vault[0];
          const resolvedProjectId =
            roleKind === 'developer' && activeDeveloperProject
              ? activeDeveloperProject.id
              : selectedBrokerProject
                ? selectedBrokerProject.id
                : roleKind === 'admin' && selectedTargetKind === 'project' && selectedTargetId
                  ? selectedTargetId
                  : undefined;
          const resolvedProjectName =
            roleKind === 'developer' && activeDeveloperProject
              ? activeDeveloperProject.officialName
              : selectedBrokerProject
                ? selectedBrokerProject.officialName
                : isBrokerUnlisted
                  ? unlistedProjectName.trim() || extracted.projectName || 'Unlisted Project'
                  : isBrokerStandalone
                    ? roadLocalityName.trim() || extracted.projectName || 'Standalone Commercial Property'
                    : extracted.projectName || parsed?.project.name || 'Commercial Building';
          const resolvedLocation =
            roleKind === 'developer' && activeDeveloperProject
              ? activeDeveloperProject.locality || extracted.microMarket || 'Pune'
              : selectedBrokerProject
                ? selectedBrokerProject.locality || extracted.microMarket || 'Pune'
                : extracted.microMarket ||
                  (isBrokerStandalone ? roadLocalityName.trim() : '') ||
                  parsed?.project.micro_market ||
                  'Pune';
          const itemPayload: PropertyItem = {
            id: `share-unit-${Date.now()}-${i}`,
            propertyCode: `TLC-SH-${Date.now().toString().slice(-4)}${unitsToSave.length > 1 ? `-${i + 1}` : ''}`,
            dateAdded: now.slice(0, 10),
            tab,
            portfolio: 'Commercial',
            transactionType,
            projectId: resolvedProjectId,
            unlistedProjectName: isBrokerUnlisted
              ? unlistedProjectName.trim() || extracted.projectName || undefined
              : undefined,
            isStandaloneProperty: isBrokerStandalone ? true : undefined,
            googleMapsUrl: safeGoogleMapsUrl,
            projectName: resolvedProjectName,
            location: resolvedLocation,
            unitNumber: entry.label,
            floor: u?.floor || '1',
            propertyType: resolvedAssetType,
            subType:
              roleKind === 'developer' && developerAction === 'unit_type'
                ? 'Unit Type / Floor Plan'
                : isBrokerStandalone
                  ? standalonePropertyType
                  : u?.asset_type || 'Commercial Office',
            carpetAreaSqFt: carpet,
            builtUpAreaSqFt: builtUp,
            priceOrRent: isPreLeased
              ? saleVal ?? rentVal ?? 0
              : isLease
                ? rentVal ?? 0
                : saleVal ?? rentVal ?? 0,
            priceSale: saleVal,
            rent: rentVal,
            deposit: u?.deposit ?? null,
            roiPercent: u?.gross_yield_pct ?? calculateGrossYieldPct(rentVal, saleVal),
            possession: extracted.possessionStatus || 'Ready to Move',
            furnishing: 'Unfurnished' as PropertyItem['furnishing'],
            lastVerifiedDate: now.slice(0, 10),
            verifiedBy: activeAccount.name || 'TLC Team',
            ownerName:
              contactInfo.trim() ||
              primaryVault?.name ||
              primaryVault?.firm ||
              activeAccount.name ||
              'TLC Team Intake',
            ownerPhone: primaryVault?.phone || activeAccount.phone || '',
            source:
              roleKind === 'developer'
                ? 'Developer Direct'
                : roleKind === 'broker'
                  ? 'Broker Submission'
                  : batchSource.trim() || 'Mobile Share Intake',
            remarks: detailNotes,
            images: [],
            availabilityStatus: AvailabilityStatus.AVAILABLE,
            verificationStatus:
              effectivePublish && canDirectPublish
                ? VerificationStatus.VERIFIED
                : VerificationStatus.PENDING,
            archiveStatus: ArchiveStatus.ACTIVE,
            approvalStatus: effectivePublish
              ? 'Approved'
              : publishNow && !canDirectPublish
                ? 'Pending Review'
                : 'Draft',
            lastUpdated: now,
          };
          const res = await tlcApi.createProperty(
            itemPayload,
            effectivePublish,
            roleKind === 'broker' && publishNow
              ? { silentDuplicateReview: true }
              : undefined
          );
          if (res.ok) {
            savedCount += 1;
            if (!firstSavedItem) {
              firstSavedItem = res.data?.item ?? itemPayload;
            }
          } else {
            lastError = res.message || 'Could not save unit draft.';
          }
        }

        if (
          effectivePublish &&
          roleKind === 'admin' &&
          savedCount > 0 &&
          activeWhatsappReviewId &&
          firstSavedItem
        ) {
          try {
            const liveUrl = `https://www.theleasingcompany.in/property/${encodeURIComponent(
              buildPropertySeoSlug(firstSavedItem)
            )}`;
            await tlcApi.markWhatsappIntakePublished(activeWhatsappReviewId, {
              title: firstSavedItem.projectName,
              liveUrl,
              linkedUnitId: firstSavedItem.id,
              linkedProjectId: firstSavedItem.projectId || null,
            });
            setActiveWhatsappReviewId(null);
            setWaNeedsReviewCount((c) => (c !== null && c > 0 ? c - 1 : c));
          } catch {
            // Non-blocking: listing remains live if WhatsApp notification fails
          }
        }

        if (savedCount > 0) {
          await clearLatestShareBatch();
          clearAutosave();
        }
        const statusNoun = effectivePublish
          ? 'published live'
          : !canDirectPublish && publishNow
            ? 'submitted for review'
            : 'saved as draft';
        setSaveMessage({
          ok: savedCount > 0,
          text:
            savedCount > 0
              ? `${savedCount} of ${unitsToSave.length} unit(s) ${statusNoun}.`
              : lastError || 'Could not save unit draft.',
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

  const handleSaveOwnerSubmission = async (asDraft: boolean) => {
    const buildingOrLocation = (
      brokerLocationMode === 'standalone' ? roadLocalityName : extracted.projectName || ''
    ).trim();
    const microMarket = (extracted.microMarket || '').trim();
    const areaNum = Number(ownerAreaSqft.replace(/[^0-9.]/g, '')) || 0;
    const amountNum = parseIndianMoney(ownerExpectedAmount) ?? 0;
    const phoneDigits = ownerPhoneInput.replace(/\D/g, '');

    if (!asDraft) {
      if (!buildingOrLocation) {
        setSaveMessage({ ok: false, text: 'Enter the Building Name or Location.' });
        return;
      }
      if (!microMarket) {
        setSaveMessage({ ok: false, text: 'Enter the Micro-Market / Area (e.g. Kharadi, Baner).' });
        return;
      }
      if (areaNum <= 0) {
        setSaveMessage({ ok: false, text: 'Enter the property area in sq.ft.' });
        return;
      }
      if (amountNum <= 0) {
        setSaveMessage({
          ok: false,
          text: ownerTxType === 'Lease' ? 'Enter your expected monthly rent.' : 'Enter your expected sale price.',
        });
        return;
      }
      if (phoneDigits.length < 10) {
        setSaveMessage({
          ok: false,
          text: 'Enter a valid 10-digit mobile number (stored privately in our Contact Vault).',
        });
        return;
      }
    }

    setSavingDraft(true);
    setSaveMessage(null);
    try {
      const mediaItems: PropertyItem['mediaItems'] = [];
      const imageFiles = items.filter((it) => !it.isPdf).slice(0, 6);
      for (let i = 0; i < imageFiles.length; i += 1) {
        try {
          const compressed = await compressImageForUpload(imageFiles[i].blob, {
            maxWidth: 1600,
            quality: 0.8,
          });
          mediaItems.push({
            id: `owner-img-${Date.now()}-${i}`,
            url: compressed.dataUrl,
            category: 'Actual Office Interiors',
            caption: imageFiles[i].name,
            scope: 'UNIT',
            displayOrder: i,
            isCover: i === 0,
            approvedForPublic: false,
            approvalStatus: 'Pending Review',
            watermarked: false,
            addedAt: new Date().toISOString().slice(0, 10),
          });
        } catch {
          // continue without blocking submission on a single unreadable photo
        }
      }

      const now = new Date().toISOString();
      const isRetail = /shop|retail|showroom/i.test(ownerPropertyType);
      const tab =
        ownerTxType === 'Sale'
          ? isRetail
            ? InventoryTab.SHOP_OUTRIGHT
            : InventoryTab.OFFICE_OUTRIGHT
          : isRetail
            ? InventoryTab.SHOP_LEASE
            : InventoryTab.OFFICE_LEASE;
      const payload: PropertyItem = {
        id: `owner-unit-${Date.now()}`,
        propertyCode: `TLC-OW-${Date.now().toString().slice(-4)}`,
        dateAdded: now.slice(0, 10),
        tab,
        portfolio: 'Commercial',
        transactionType: ownerTxType,
        isStandaloneProperty: brokerLocationMode === 'standalone' ? true : undefined,
        projectName: buildingOrLocation || 'Owner Listed Commercial Property',
        location: microMarket || buildingOrLocation || 'Pune',
        unitNumber: unitNumber.trim() || 'Unit TBD',
        floor: parsed?.units[0]?.floor || '1',
        propertyType: ownerPropertyType,
        subType: ownerPropertyType,
        carpetAreaSqFt: areaNum,
        builtUpAreaSqFt: areaNum,
        priceOrRent: amountNum,
        priceSale: ownerTxType === 'Sale' ? amountNum : null,
        rent: ownerTxType === 'Lease' ? amountNum : null,
        deposit: parsed?.units[0]?.deposit ?? null,
        roiPercent: null,
        possession: extracted.possessionStatus || 'Ready to Move',
        furnishing: 'Unfurnished' as PropertyItem['furnishing'],
        lastVerifiedDate: now.slice(0, 10),
        verifiedBy: activeAccount.name || 'Owner Submission',
        ownerName: ownerContactName.trim() || activeAccount.name || 'Property Owner',
        ownerPhone: ownerPhoneInput.trim() || activeAccount.phone || '',
        source: 'Owner Direct',
        remarks: [sharedText.trim(), extracted.description || ''].filter(Boolean).join(' | '),
        images: [],
        mediaItems,
        availabilityStatus: AvailabilityStatus.AVAILABLE,
        verificationStatus: VerificationStatus.PENDING,
        archiveStatus: ArchiveStatus.ACTIVE,
        approvalStatus: asDraft ? 'Draft' : 'Pending Review',
        lastUpdated: now,
      };

      const res = await tlcApi.createProperty(payload, false, {
        silentDuplicateReview: !asDraft,
      });
      if (res.ok) {
        await clearLatestShareBatch();
        clearAutosave();
        setSaveMessage({
          ok: true,
          text: asDraft
            ? 'Draft saved privately.'
            : 'Submitted for Review! Your phone number stays hidden in our Private Contact Vault.',
        });
      } else {
        setSaveMessage({
          ok: false,
          text: res.message || 'Could not submit your property. Please try again.',
        });
      }
    } catch (err) {
      setSaveMessage({
        ok: false,
        text: err instanceof Error ? err.message : 'Failed to submit property.',
      });
    } finally {
      setSavingDraft(false);
    }
  };

  if (!isAuthorizedTeam) {
    return (
      <section className="max-w-lg mx-auto my-8 px-5 py-7 rounded-2xl border border-[#E6E3DD] bg-white dark:bg-[#171C20] dark:border-[#272E34] space-y-4 text-center">
        <h1 className="text-xl font-bold text-[#202629] dark:text-[#F5F5F2]">
          TLC Property Intake
        </h1>
        <p className="text-sm text-[#646D72] dark:text-[#9AA3A8]">
          Sign in with an active TLC Admin, Staff, Developer, Broker, or Property Owner account to add or submit a commercial listing.
        </p>
        <button
          type="button"
          onClick={() => openAuthModal('signin')}
          className="min-h-11 w-full rounded-xl bg-[#E96932] text-[#121619] font-semibold"
        >
          Sign in to Add / Intake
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
      <header className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#FFF1EB] text-[#C84E1D] dark:bg-[#2B201B] dark:text-[#F48A5D]">
              <UploadCloud className="w-3.5 h-3.5 shrink-0" />
              <span>
                {roleKind === 'owner'
                  ? 'Owner Direct'
                  : roleKind === 'developer'
                    ? 'Developer Direct'
                    : roleKind === 'broker'
                      ? 'Channel Partner'
                      : 'Unified Intake'}
              </span>
            </span>
            {autosaveStatus && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-medium bg-[#F4F2EE] dark:bg-[#20272C] text-[#525A5F] dark:text-[#B4BDC2]">
                <span>{autosaveStatus}</span>
                <button
                  type="button"
                  onClick={() => {
                    clearAutosave();
                    setSharedTitle('');
                    setSharedText('');
                    setSharedUrl('');
                    setRawInstruction('');
                    setUnitNumber('');
                    setUnlistedProjectName('');
                    setRoadLocalityName('');
                    setGoogleMapsUrl('');
                    setOwnerAreaSqft('');
                    setOwnerExpectedAmount('');
                    setExtracted(EMPTY_EXTRACTED);
                    setParsed(null);
                  }}
                  className="underline font-semibold ml-1 text-[#C84E1D] dark:text-[#F48A5D]"
                >
                  Clear form
                </button>
              </span>
            )}
          </div>
          <h1 className="text-lg sm:text-xl font-bold text-[#202629] dark:text-[#F5F5F2] mt-1 truncate">
            {roleKind === 'owner'
              ? 'List My Property'
              : roleKind === 'developer'
                ? 'Developer Project Intake'
                : roleKind === 'broker'
                  ? 'Add Property / Intake'
                  : '+ Add / Intake'}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <a
            href="https://wa.me/919766080099?text=I%20want%20to%20post%20a%20property"
            target="_blank"
            rel="noopener noreferrer"
            data-post-via-whatsapp="true"
            className="min-h-10 inline-flex items-center gap-1.5 px-3 rounded-xl border border-emerald-600 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold whitespace-nowrap transition-colors"
          >
            <MessageSquare className="w-3.5 h-3.5 shrink-0" />
            <span>Post via WhatsApp</span>
          </a>
          {roleKind === 'admin' && (
            <button
              type="button"
              onClick={() => setRoute('upload')}
              className="min-h-10 inline-flex items-center gap-1.5 px-3 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] text-xs font-semibold text-[#202629] dark:text-[#F5F5F2] whitespace-nowrap shrink-0 hover:border-[#E96932]"
            >
              <Plus className="w-3.5 h-3.5 text-[#E96932]" />
              <span>Full Unit Editor</span>
            </button>
          )}
        </div>
      </header>

      {/* TLC Admin / Staff: 4 Unified Top Mode Cards */}
      {roleKind === 'admin' && (
        <div
          role="tablist"
          aria-label="Admin intake modes"
          data-admin-mode-cards="true"
          className="grid grid-cols-2 sm:grid-cols-4 gap-2"
        >
          {(
            [
              {
                id: 'new_project' as const,
                label: 'New Project',
                sub: 'Add building',
                Icon: Building2,
              },
              {
                id: 'unit_type' as const,
                label: 'Unit Type',
                sub: 'Floor plan / spec',
                Icon: Layers,
              },
              {
                id: 'single_property' as const,
                label: 'Single Property',
                sub: 'AI / Manual',
                Icon: Home,
              },
              {
                id: 'wa_queue' as const,
                label: 'WhatsApp Queue',
                sub: 'Needs review',
                Icon: MessageSquare,
                badge: waNeedsReviewCount,
              },
            ]
          ).map(({ id, label, sub, Icon, badge }) => {
            const active =
              id === 'wa_queue'
                ? activeIntakeView === 'wa-queue'
                : activeIntakeView === 'intake' && adminTopCard === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setAdminTopCard(id);
                  if (id === 'wa_queue') {
                    setActiveIntakeView('wa-queue');
                    return;
                  }
                  setActiveIntakeView('intake');
                  setStep3Tab('create');
                  if (id === 'new_project') {
                    setDraftMode('project');
                    handleSelectIntakeMode('add_project');
                  } else {
                    setDraftMode('unit');
                    handleSelectIntakeMode('add_individual_property');
                  }
                }}
                className={`min-h-14 rounded-xl border p-2.5 text-left transition-colors flex flex-col justify-between gap-1 ${
                  active
                    ? 'border-[#E96932] bg-[#FFF1EB] dark:bg-[#2B201B] text-[#202629] dark:text-[#F5F5F2]'
                    : 'border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] text-[#525A5F] dark:text-[#B4BDC2] hover:border-[#E96932]/60'
                }`}
              >
                <div className="flex items-center justify-between gap-1 w-full">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      active ? 'text-[#E96932]' : 'text-[#646D72] dark:text-[#9AA3A8]'
                    }`}
                  />
                  {typeof badge === 'number' && badge > 0 && (
                    <span className="rounded-full bg-[#E96932] px-1.5 py-0.5 text-[10px] font-bold text-[#121619] tabular-nums">
                      {badge}
                    </span>
                  )}
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold truncate">{label}</div>
                  <div className="text-[10px] text-[#646D72] dark:text-[#9AA3A8] truncate">
                    {sub}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Developer Salesperson: Locked Assigned Project + 2 Action Cards */}
      {roleKind === 'developer' && (
        <section className="rounded-2xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3.5 space-y-3">
          {activeDeveloperProject ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs font-bold text-emerald-900 dark:text-emerald-200">
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span>Assigned Project: {activeDeveloperProject.officialName}</span>
              </div>
              {developerAssignedProjects.length > 1 && (
                <select
                  aria-label="Switch assigned project"
                  value={developerSelectedProjectId}
                  onChange={(e) => setDeveloperSelectedProjectId(e.target.value)}
                  className="min-h-9 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#FAF9F6] dark:bg-[#121619] px-2.5 text-xs font-semibold"
                >
                  {developerAssignedProjects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.officialName}
                    </option>
                  ))}
                </select>
              )}
            </div>
          ) : (
            <div className="rounded-xl border border-amber-300 bg-amber-50 dark:bg-[#2C200B] px-3 py-2 text-xs font-semibold text-amber-950 dark:text-amber-200">
              No project is currently assigned to your Developer account. Ask TLC Admin to send a project invite link.
            </div>
          )}

          <div data-developer-mode-cards="true" className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setDeveloperAction('unit_type');
                setStep3Tab('create');
                setDraftMode('unit');
              }}
              className={`min-h-12 rounded-xl border p-3 text-left transition-colors ${
                developerAction === 'unit_type'
                  ? 'border-[#E96932] bg-[#FFF1EB] dark:bg-[#2B201B]'
                  : 'border-[#DCD8D0] dark:border-[#2F373D] bg-[#FAF9F6] dark:bg-[#121619]'
              }`}
            >
              <div className="text-xs font-bold text-[#202629] dark:text-[#F5F5F2]">
                Add / Edit Unit Type &amp; Floor Plan
              </div>
              <div className="text-[10.5px] text-[#646D72] dark:text-[#9AA3A8]">
                Publishes directly to your assigned project
              </div>
            </button>
            <button
              type="button"
              onClick={() => {
                setDeveloperAction('developer_unit');
                setStep3Tab('create');
                setDraftMode('unit');
              }}
              className={`min-h-12 rounded-xl border p-3 text-left transition-colors ${
                developerAction === 'developer_unit'
                  ? 'border-[#E96932] bg-[#FFF1EB] dark:bg-[#2B201B]'
                  : 'border-[#DCD8D0] dark:border-[#2F373D] bg-[#FAF9F6] dark:bg-[#121619]'
              }`}
            >
              <div className="text-xs font-bold text-[#202629] dark:text-[#F5F5F2]">
                Add Available Developer Unit
              </div>
              <div className="text-[10.5px] text-[#646D72] dark:text-[#9AA3A8]">
                Instant live publish with Developer Direct badge
              </div>
            </button>
          </div>
        </section>
      )}

      {/* Broker / Channel Partner: Inside a Project vs Standalone Toggle */}
      {roleKind === 'broker' && (
        <section
          aria-label="Property location mode"
          className="rounded-2xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3.5 space-y-3"
        >
          <div
            role="group"
            aria-label="Inside a Project or Standalone Property"
            data-property-location-mode="true"
            className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#F4F2EE] dark:bg-[#121619]"
          >
            <button
              type="button"
              aria-pressed={brokerLocationMode === 'project'}
              onClick={() => setBrokerLocationMode('project')}
              className={`min-h-10 rounded-lg px-2.5 text-xs font-bold transition-colors ${
                brokerLocationMode === 'project'
                  ? 'bg-[#202629] text-white dark:bg-[#F5F5F2] dark:text-[#121619]'
                  : 'text-[#5C6469] dark:text-[#9AA3A8]'
              }`}
            >
              Inside a Project
            </button>
            <button
              type="button"
              aria-pressed={brokerLocationMode === 'standalone'}
              onClick={() => setBrokerLocationMode('standalone')}
              className={`min-h-10 rounded-lg px-2.5 text-xs font-bold transition-colors ${
                brokerLocationMode === 'standalone'
                  ? 'bg-[#202629] text-white dark:bg-[#F5F5F2] dark:text-[#121619]'
                  : 'text-[#5C6469] dark:text-[#9AA3A8]'
              }`}
            >
              Standalone Property
            </button>
          </div>

          {brokerLocationMode === 'project' ? (
            <div className="space-y-2.5 text-xs">
              <label className="block space-y-1">
                <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                  Select Commercial Project
                </span>
                <select
                  aria-label="Select commercial project"
                  value={brokerSelectedProjectId}
                  onChange={(e) => {
                    const val = e.target.value;
                    setBrokerSelectedProjectId(val);
                    if (val && val !== '__UNLISTED_PROJECT__') {
                      const proj = projects.find((p) => p.id === val);
                      if (proj) {
                        setExtracted((prev) => ({
                          ...prev,
                          projectName: proj.officialName,
                          microMarket: proj.locality || prev.microMarket,
                        }));
                      }
                    }
                  }}
                  className="w-full min-h-11 px-3 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-[#FAF9F6] dark:bg-[#121619] text-sm text-[#202629] dark:text-[#F5F5F2]"
                >
                  <option value="">Choose an existing project…</option>
                  {projects.slice(0, 120).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.officialName} ({p.locality || 'Pune'})
                    </option>
                  ))}
                  <option value="__UNLISTED_PROJECT__">
                    + Can&apos;t find project? Enter new project name
                  </option>
                </select>
              </label>

              {brokerSelectedProjectId === '__UNLISTED_PROJECT__' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 rounded-xl border border-amber-300 dark:border-amber-700/70 bg-amber-50/70 dark:bg-[#2C200B] p-3">
                  <label className="space-y-1">
                    <span className="font-semibold text-amber-950 dark:text-amber-100">
                      New Project Name *
                    </span>
                    <input
                      value={unlistedProjectName}
                      onChange={(e) => {
                        setUnlistedProjectName(e.target.value);
                        setExtracted((prev) => ({ ...prev, projectName: e.target.value || null }));
                      }}
                      placeholder="e.g. Gera Business Tower"
                      className="w-full min-h-10 px-2.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-[#121619] text-sm text-[#202629] dark:text-[#F5F5F2]"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-semibold text-amber-950 dark:text-amber-100">
                      Micro-Market *
                    </span>
                    <input
                      value={extracted.microMarket || ''}
                      onChange={(e) =>
                        setExtracted((prev) => ({ ...prev, microMarket: e.target.value || null }))
                      }
                      placeholder="e.g. Kharadi, Baner"
                      className="w-full min-h-10 px-2.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-[#121619] text-sm text-[#202629] dark:text-[#F5F5F2]"
                    />
                  </label>
                  <label className="space-y-1 sm:col-span-2">
                    <span className="font-semibold text-amber-950 dark:text-amber-100">
                      Google Maps Link (optional, https://)
                    </span>
                    <input
                      type="url"
                      value={googleMapsUrl}
                      onChange={(e) => setGoogleMapsUrl(e.target.value)}
                      placeholder="https://maps.google.com/..."
                      className="w-full min-h-10 px-2.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-[#121619] text-sm text-[#202629] dark:text-[#F5F5F2]"
                    />
                  </label>
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <label className="space-y-1">
                <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                  Property Type *
                </span>
                <select
                  aria-label="Standalone property type"
                  value={standalonePropertyType}
                  onChange={(e) => setStandalonePropertyType(e.target.value)}
                  className="w-full min-h-11 px-3 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-[#FAF9F6] dark:bg-[#121619] text-sm text-[#202629] dark:text-[#F5F5F2]"
                >
                  <option value="Office">Office</option>
                  <option value="Retail">Retail</option>
                  <option value="Warehouse / Logistics">Warehouse / Logistics</option>
                  <option value="Industrial">Industrial</option>
                  <option value="Food & Beverage">Food &amp; Beverage</option>
                  <option value="Commercial Land">Commercial Land</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                  Road / Locality Name *
                </span>
                <input
                  value={roadLocalityName}
                  onChange={(e) => {
                    setRoadLocalityName(e.target.value);
                    setExtracted((prev) => ({ ...prev, projectName: e.target.value || null }));
                  }}
                  placeholder="e.g. High Street, Baner Road"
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
                    setExtracted((prev) => ({ ...prev, microMarket: e.target.value || null }))
                  }
                  placeholder="e.g. Baner, Kharadi"
                  className="w-full min-h-11 px-3 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-[#FAF9F6] dark:bg-[#121619] text-sm text-[#202629] dark:text-[#F5F5F2]"
                />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                  Google Maps Link (optional)
                </span>
                <input
                  type="url"
                  value={googleMapsUrl}
                  onChange={(e) => setGoogleMapsUrl(e.target.value)}
                  placeholder="https://maps.google.com/..."
                  className="w-full min-h-11 px-3 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-[#FAF9F6] dark:bg-[#121619] text-sm text-[#202629] dark:text-[#F5F5F2]"
                />
              </label>
            </div>
          )}

          <div className="flex items-start gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#13191F] px-3 py-2 text-[11px] text-slate-700 dark:text-slate-300">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <span>
              Submissions go to TLC Admin as <strong>Pending Review</strong>. Your contact number stays protected inside our Private Contact Vault.
            </span>
          </div>
        </section>
      )}

      {/* Property Owner: Simplified Jargon-Free Form */}
      {roleKind === 'owner' && (
        <section
          aria-label="List My Property"
          data-owner-simplified-mode="true"
          className="rounded-2xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 space-y-4 text-xs"
        >
          <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/30 p-3">
            <ShieldCheck className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="font-bold text-emerald-950 dark:text-emerald-100">
                Private Contact Vault Protected
              </p>
              <p className="text-[11px] text-emerald-900 dark:text-emerald-200/90">
                Your number stays hidden from public &amp; brokers; verified TLC team only.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#F4F2EE] dark:bg-[#121619]">
            {(['Lease', 'Sale'] as const).map((tx) => (
              <button
                key={tx}
                type="button"
                aria-pressed={ownerTxType === tx}
                onClick={() => setOwnerTxType(tx)}
                className={`min-h-11 rounded-lg text-xs font-bold transition-colors ${
                  ownerTxType === tx
                    ? 'bg-[#202629] text-white dark:bg-[#F5F5F2] dark:text-[#121619]'
                    : 'text-[#5C6469] dark:text-[#9AA3A8]'
                }`}
              >
                For {tx}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                Property Type
              </span>
              <select
                value={ownerPropertyType}
                onChange={(e) => setOwnerPropertyType(e.target.value)}
                className="w-full min-h-11 px-3 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-[#FAF9F6] dark:bg-[#121619] text-sm text-[#202629] dark:text-[#F5F5F2]"
              >
                <option value="Office">Office Space</option>
                <option value="Shop">Shop / Retail</option>
                <option value="Showroom">Showroom</option>
                <option value="Warehouse">Warehouse / Industrial</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                Building Name or Road *
              </span>
              <input
                value={brokerLocationMode === 'standalone' ? roadLocalityName : extracted.projectName || ''}
                onChange={(e) => {
                  setRoadLocalityName(e.target.value);
                  setExtracted((prev) => ({ ...prev, projectName: e.target.value || null }));
                }}
                placeholder="e.g. Gera Imperium Alpha"
                className="w-full min-h-11 px-3 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-[#FAF9F6] dark:bg-[#121619] text-sm text-[#202629] dark:text-[#F5F5F2]"
              />
            </label>

            <label className="space-y-1">
              <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                Micro-Market / Area *
              </span>
              <input
                value={extracted.microMarket || ''}
                onChange={(e) =>
                  setExtracted((prev) => ({ ...prev, microMarket: e.target.value || null }))
                }
                placeholder="e.g. Kharadi, Baner, Hinjewadi"
                className="w-full min-h-11 px-3 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-[#FAF9F6] dark:bg-[#121619] text-sm text-[#202629] dark:text-[#F5F5F2]"
              />
            </label>

            <label className="space-y-1">
              <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                Area (sq.ft.) *
              </span>
              <input
                inputMode="decimal"
                value={ownerAreaSqft}
                onChange={(e) => setOwnerAreaSqft(e.target.value)}
                placeholder="e.g. 1200"
                className="w-full min-h-11 px-3 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-[#FAF9F6] dark:bg-[#121619] text-sm font-mono-num text-[#202629] dark:text-[#F5F5F2]"
              />
            </label>

            <label className="space-y-1">
              <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                {ownerTxType === 'Lease' ? 'Expected Monthly Rent (₹) *' : 'Expected Sale Price (₹) *'}
              </span>
              <input
                inputMode="decimal"
                value={ownerExpectedAmount}
                onChange={(e) => setOwnerExpectedAmount(e.target.value)}
                placeholder={ownerTxType === 'Lease' ? 'e.g. 1.2 Lac or 120000' : 'e.g. 2.5 Cr'}
                className="w-full min-h-11 px-3 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-[#FAF9F6] dark:bg-[#121619] text-sm font-mono-num text-[#202629] dark:text-[#F5F5F2]"
              />
            </label>

            <label className="space-y-1">
              <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                Your Mobile (Private Vault) *
              </span>
              <input
                type="tel"
                inputMode="tel"
                value={ownerPhoneInput}
                onChange={(e) => setOwnerPhoneInput(e.target.value)}
                placeholder="10-digit mobile number"
                className="w-full min-h-11 px-3 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-[#FAF9F6] dark:bg-[#121619] text-sm font-mono-num text-[#202629] dark:text-[#F5F5F2]"
              />
            </label>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                Photos ({items.filter((it) => !it.isPdf).length}/6)
              </span>
              <label className="min-h-9 inline-flex items-center gap-1.5 px-3 rounded-xl bg-[#202629] dark:bg-[#F5F5F2] text-white dark:text-[#121619] text-xs font-semibold cursor-pointer">
                <Plus className="w-3.5 h-3.5" />
                <span>Add Photos</span>
                <input
                  type="file"
                  multiple
                  accept="image/*,.jpg,.jpeg,.png,.webp"
                  className="hidden"
                  onChange={(e) => handleAddFiles(e.target.files)}
                />
              </label>
            </div>
            {items.filter((it) => !it.isPdf).length > 0 && (
              <div className="flex gap-2 overflow-x-auto pb-1">
                {items
                  .filter((it) => !it.isPdf)
                  .slice(0, 6)
                  .map((it) => (
                    <div key={it.id} className="relative shrink-0">
                      <img
                        src={it.previewUrl}
                        alt={it.name}
                        className="w-16 h-16 rounded-lg object-cover border border-[#E6E3DD]"
                      />
                      <button
                        type="button"
                        aria-label="Remove photo"
                        onClick={() => removeItem(it.id)}
                        className="absolute -top-1.5 -right-1.5 h-5 w-5 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center"
                      >
                        ×
                      </button>
                    </div>
                  ))}
              </div>
            )}
          </div>

          <details className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-[#FAF9F6] dark:bg-[#121619] p-3">
            <summary className="cursor-pointer font-semibold text-[#202629] dark:text-[#F5F5F2]">
              More details (optional)
            </summary>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mt-3">
              <label className="space-y-1">
                <span className="font-semibold">Contact Name</span>
                <input
                  value={ownerContactName}
                  onChange={(e) => setOwnerContactName(e.target.value)}
                  placeholder="Your name"
                  className="w-full min-h-10 px-2.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] text-sm"
                />
              </label>
              <label className="space-y-1">
                <span className="font-semibold">Unit / Floor No.</span>
                <input
                  value={unitNumber}
                  onChange={(e) => setUnitNumber(e.target.value)}
                  placeholder="e.g. 502"
                  className="w-full min-h-10 px-2.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] text-sm"
                />
              </label>
              <label className="space-y-1">
                <span className="font-semibold">MahaRERA (optional)</span>
                <input
                  value={extracted.mahareraNumber || ''}
                  onChange={(e) =>
                    setExtracted((prev) => ({ ...prev, mahareraNumber: e.target.value.toUpperCase() || null }))
                  }
                  placeholder="Optional"
                  className="w-full min-h-10 px-2.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] text-sm font-mono-num"
                />
              </label>
              <label className="space-y-1">
                <span className="font-semibold">Loading % / Notes</span>
                <input
                  value={sharedText}
                  onChange={(e) => setSharedText(e.target.value)}
                  placeholder="CAM, parking, furnishing, possession..."
                  className="w-full min-h-10 px-2.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] text-sm"
                />
              </label>
            </div>
          </details>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              disabled={savingDraft}
              onClick={() => void handleSaveOwnerSubmission(true)}
              className="min-h-12 rounded-xl border border-[#202629] dark:border-[#E6E3DD] text-[#202629] dark:text-[#F5F5F2] font-bold text-sm disabled:opacity-45"
            >
              Save Draft
            </button>
            <button
              type="button"
              disabled={savingDraft}
              onClick={() => void handleSaveOwnerSubmission(false)}
              className="min-h-12 rounded-xl bg-[#E96932] hover:bg-[#D85A24] text-[#121619] font-bold text-sm disabled:opacity-45"
            >
              {savingDraft ? 'Submitting…' : 'Submit for Review'}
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
        </section>
      )}

      {waReviewNotice && roleKind === 'admin' && (
        <div role="status" className="rounded-xl border border-amber-300 bg-amber-50 dark:bg-[#2D2412] px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200 flex items-center justify-between gap-2">
          <span>{waReviewNotice}</span>
          <button
            type="button"
            onClick={() => setWaReviewNotice(null)}
            className="text-[11px] font-semibold underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {roleKind === 'admin' && activeIntakeView === 'wa-queue' ? (
        <WhatsappIntakeQueuePanel
          onOpenInShareIntake={applyWhatsappQueueRow}
          onNeedsReviewCount={setWaNeedsReviewCount}
        />
      ) : roleKind === 'owner' ? null : (
      <>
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

        <p className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
          Each file is auto-tagged individually (costing sheets stay private for AI extraction only). Adjust any file&apos;s tag below.
        </p>

        {/* Compact Queued File Rows */}
        {loadingBatch ? (
          <div className="py-2 text-xs text-[#646D72] dark:text-[#9AA3A8] flex items-center gap-2">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#E96932]" />
            <span>Loading shared batch…</span>
          </div>
        ) : items.length === 0 ? (
          <p className="py-2 px-3 rounded-xl border border-dashed border-[#DCD8D0] dark:border-[#2F373D] bg-[#FAF9F6] dark:bg-[#121619] text-xs text-[#646D72] dark:text-[#9AA3A8]">
            Drop mixed photos, floor plans, costing sheets, or brochure PDFs — or tap <strong>Add Files</strong>.
          </p>
        ) : (
          <div className="space-y-1.5">
            {items.map((item, idx) => {
              const currentFileCat: IntakeFileCategory =
                item.fileCategory || classifyIntakeFile(item.name, item.mimeType);
              return (
              <div
                key={item.id}
                data-file-category={currentFileCat}
                className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 p-2 rounded-xl border border-[#ECE9E3] dark:border-[#272E34] bg-[#FAF9F6] dark:bg-[#121619] min-w-0"
              >
                {item.isPdf ? (
                  <div className="w-10 h-10 rounded-lg bg-[#FFF1EB] dark:bg-[#2B201B] text-[#C84E1D] dark:text-[#F48A5D] flex items-center justify-center shrink-0">
                    <FileText className="w-5 h-5" />
                  </div>
                ) : item.previewUrl ? (
                  <img
                    src={item.previewUrl}
                    alt={item.name}
                    className="w-12 aspect-[3/4] rounded-lg object-cover border border-[#E6E3DD] dark:border-[#2F373D] shrink-0 bg-[#FFFFFF]"
                  />
                ) : (
                  <div className="w-12 aspect-[3/4] rounded-lg bg-[#EFECE6] dark:bg-[#1E2429] flex items-center justify-center shrink-0">
                    <ImageIcon className="w-4 h-4 text-[#646D72]" />
                  </div>
                )}

                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-xs font-semibold text-[#202629] dark:text-[#F5F5F2] truncate">
                    {item.name}
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] text-[#646D72] dark:text-[#9AA3A8] min-w-0">
                    <span className="font-mono-num shrink-0">
                      {item.size >= 1024 * 1024
                        ? `${(item.size / (1024 * 1024)).toFixed(1)} MB`
                        : `${Math.max(1, Math.round(item.size / 1024))} KB`}
                    </span>
                    {item.compressionNote ? (
                      <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800 text-[10px] font-semibold">
                        {item.compressionNote}
                      </span>
                    ) : null}
                    <select
                      aria-label={`Category for ${item.name}`}
                      value={currentFileCat}
                      onChange={(e) => {
                        const nextCat = e.target.value as IntakeFileCategory;
                        const nextLegacy: ShareFileCategory =
                          nextCat === 'brochure_pdf' || nextCat === 'costing_doc'
                            ? 'Brochure PDF'
                            : nextCat === 'floor_plan'
                              ? 'Floor Plan'
                              : nextCat === 'project_exterior'
                                ? 'Project Photos'
                                : 'Unit Interior Photos';
                        setItems((prev) =>
                          prev.map((it) =>
                            it.id === item.id
                              ? { ...it, fileCategory: nextCat, category: nextLegacy, manualCategoryOverride: true }
                              : it
                          )
                        );
                        if (!item.isPdf && nextCat === 'floor_plan') {
                          handleReframeImage(item.id, 'white-fit', 'center');
                        }
                      }}
                      className={`h-7 px-2 rounded-md border text-[11px] font-semibold ${
                        currentFileCat === 'costing_doc'
                          ? 'border-amber-400 bg-amber-50 text-amber-950 dark:bg-[#2C200B] dark:text-amber-200'
                          : 'border-[#E6E3DD] dark:border-[#2F373D] bg-white dark:bg-[#1B2126] text-[#202629] dark:text-[#F5F5F2]'
                      }`}
                    >
                      {INTAKE_FILE_CATEGORY_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    {item.isPdf ? (
                      <button
                        type="button"
                        onClick={() => setPdfPickerItem(item)}
                        className="h-7 px-2.5 rounded-md border border-[#E96932]/50 bg-[#FFF8F4] dark:bg-[#2B201B] text-[#B84514] dark:text-[#F48A5D] text-[11px] font-semibold hover:bg-[#FFEFE6] transition-colors"
                      >
                        Extract Pages as Images
                      </button>
                    ) : null}
                  </div>
                  {!item.isPdf ? (
                    <div className="flex flex-wrap items-center gap-1 pt-0.5 text-[10px] font-semibold">
                      <button
                        type="button"
                        onClick={() => handleReframeImage(item.id, 'cover', item.focalY || 'center')}
                        className={`px-2 py-0.5 rounded border transition-colors ${
                          (item.frameMode || 'cover') === 'cover'
                            ? 'bg-[#202629] text-white border-[#202629] dark:bg-[#E96932] dark:text-[#121619] dark:border-[#E96932]'
                            : 'bg-white dark:bg-[#171C20] text-[#646D72] dark:text-[#9AA3A8] border-[#DCD8D0] dark:border-[#2F373D]'
                        }`}
                      >
                        Fill 3:4
                      </button>
                      <button
                        type="button"
                        onClick={() => handleReframeImage(item.id, 'blur-fit', 'center')}
                        className={`px-2 py-0.5 rounded border transition-colors ${
                          item.frameMode === 'blur-fit'
                            ? 'bg-[#202629] text-white border-[#202629] dark:bg-[#E96932] dark:text-[#121619] dark:border-[#E96932]'
                            : 'bg-white dark:bg-[#171C20] text-[#646D72] dark:text-[#9AA3A8] border-[#DCD8D0] dark:border-[#2F373D]'
                        }`}
                      >
                        Blur Fit (9:16)
                      </button>
                      <button
                        type="button"
                        onClick={() => handleReframeImage(item.id, 'white-fit', 'center')}
                        className={`px-2 py-0.5 rounded border transition-colors ${
                          item.frameMode === 'white-fit'
                            ? 'bg-[#202629] text-white border-[#202629] dark:bg-[#E96932] dark:text-[#121619] dark:border-[#E96932]'
                            : 'bg-white dark:bg-[#171C20] text-[#646D72] dark:text-[#9AA3A8] border-[#DCD8D0] dark:border-[#2F373D]'
                        }`}
                      >
                        Plan Fit
                      </button>
                      {(item.frameMode || 'cover') === 'cover' ? (
                        <span className="inline-flex items-center rounded border border-[#DCD8D0] dark:border-[#2F373D] overflow-hidden ml-0.5">
                          {(['top', 'center', 'bottom'] as const).map((fy) => (
                            <button
                              key={fy}
                              type="button"
                              onClick={() => handleReframeImage(item.id, 'cover', fy)}
                              className={`px-1.5 py-0.5 capitalize transition-colors ${
                                (item.focalY || 'center') === fy
                                  ? 'bg-[#E96932]/15 text-[#B84514] dark:text-[#F48A5D]'
                                  : 'bg-white dark:bg-[#171C20] text-[#646D72] dark:text-[#9AA3A8]'
                              }`}
                            >
                              {fy}
                            </button>
                          ))}
                        </span>
                      ) : null}
                    </div>
                  ) : null}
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
              );
            })}
          </div>
        )}

        {dedupeNotice && (
          <p
            role="status"
            data-file-dedupe-notice="true"
            className="rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-[#2C200B] px-3 py-1.5 text-[11px] font-semibold text-amber-950 dark:text-amber-200"
          >
            {dedupeNotice}
          </p>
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

        <div data-instruction-box="true">
          <label
            htmlFor="tlc-share-instruction"
            className="block text-xs font-semibold text-[#202629] dark:text-[#F5F5F2] mb-1"
          >
            What to do with this file (optional)
          </label>
          <input
            id="tlc-share-instruction"
            type="text"
            value={rawInstruction}
            onChange={(e) => setRawInstruction(e.target.value)}
            placeholder="e.g. only add 601 & 602, keep phone in vault, ignore RERA"
            className="w-full min-h-10 px-3 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-[#FAF9F6] dark:bg-[#121619] text-sm text-[#202629] dark:text-[#F5F5F2] focus-visible:outline-2 focus-visible:outline-[#E96932]"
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

        {hasRunAiExtract && (parsed || extracted.projectName || extracted.microMarket || extracted.mahareraNumber) && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            {parsed && (
              <span
                className={`px-2 py-0.5 rounded-full font-bold text-[10px] tracking-wide ${kindBadgeMeta(parsed.kind).className}`}
              >
                {kindBadgeMeta(parsed.kind).label}
              </span>
            )}
            {parsed && (
              <span className="px-2 py-0.5 rounded-full bg-[#202629] text-white dark:bg-[#F5F5F2] dark:text-[#121619] font-bold text-[10px] uppercase">
                {parsed.brand}
              </span>
            )}
            {parsed && parsed.units.length > 1 && (
              <span className="px-2 py-0.5 rounded-full bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D] font-bold text-[10px]">
                Found {parsed.units.length} units
              </span>
            )}
            {extracted.projectName && (
              <span className="px-2 py-0.5 rounded-full bg-white dark:bg-[#171C20] border border-[#E6E3DD] dark:border-[#2F373D] font-semibold text-[#202629] dark:text-[#F5F5F2] truncate max-w-full">
                {extracted.projectName}
              </span>
            )}
            {parsed?.project.phase_or_tower && (
              <span className="px-2 py-0.5 rounded-full bg-white dark:bg-[#171C20] border border-[#E6E3DD] dark:border-[#2F373D] font-medium text-[#525A5F] dark:text-[#B4BDC2]">
                {parsed.project.phase_or_tower}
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

      {/* ZONE 2 — Full Editable Multi-Segment Inventory Studio */}
      <InventoryStudioPanel
        parsed={parsed}
        projects={projects}
        properties={properties}
        publicMediaUrls={filterPublicGalleryFiles(
          items.map((it) => ({
            ...it,
            category: it.fileCategory || classifyIntakeFile(it.name, it.mimeType),
          }))
        )
          .map((it) => it.previewUrl)
          .filter((u): u is string => Boolean(u && !u.startsWith('blob:')))}
        brochureUrls={items
          .filter((it) => (it.fileCategory || classifyIntakeFile(it.name, it.mimeType)) === 'brochure_pdf')
          .map((it) => it.name)}
        isAdmin={roleKind === 'admin'}
        onCopyQuickAskBack={() => void handleCopyQuickAskBack()}
      />

      <PdfPagePickerModal
        open={Boolean(pdfPickerItem)}
        pdfName={pdfPickerItem?.name || 'brochure.pdf'}
        pdfBlob={pdfPickerItem?.blob || null}
        onClose={() => setPdfPickerItem(null)}
        onConvert={(convertedFiles) => {
          const added: ShareIntakeItem[] = convertedFiles.map((file, idx) => {
            const autoTag = classifyIntakeFile(file.name, file.type || 'image/webp');
            const legacyCat: ShareFileCategory =
              autoTag === 'floor_plan'
                ? 'Floor Plan'
                : autoTag === 'project_exterior'
                  ? 'Project Photos'
                  : 'Unit Interior Photos';
            return {
              id: `pdf-page-${Date.now()}-${idx}`,
              name: file.name,
              mimeType: file.type || 'image/webp',
              size: file.size,
              isPdf: false,
              previewUrl: URL.createObjectURL(file),
              blob: file,
              category: legacyCat,
              fileCategory: autoTag,
              manualCategoryOverride: false,
            };
          });
          setItems((prev) => [...prev, ...added]);
        }}
      />

      {/* STEP 3 — Attach vs. Create Tabs (Two-Tab Segmented Switcher) */}
      <section
        aria-label="Step 3: Attach to Existing or Create New Draft"
        className="rounded-2xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3.5 sm:p-4 space-y-3.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="h-6 w-6 rounded-full bg-[#202629] dark:bg-[#F5F5F2] text-white dark:text-[#121619] text-[11px] font-bold inline-flex items-center justify-center shrink-0">
              3
            </span>
            <h2 className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2]">
              Choose Action (TLC)
            </h2>
          </div>
          <span
            data-review-status-badge="true"
            className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold ${
              reviewStatus === 'Needs Review'
                ? 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200'
                : reviewStatus === 'Draft Saved'
                  ? 'bg-blue-100 text-blue-900 dark:bg-blue-900/40 dark:text-blue-200'
                  : reviewStatus === 'Extracted'
                    ? 'bg-emerald-100 text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-200'
                    : 'bg-[#F4F2EE] text-[#525A5F] dark:bg-[#232A30] dark:text-[#B4BDC2]'
            }`}
          >
            {reviewStatus}
          </span>
        </div>

        {/* 6-Mode + Demand/Mandate 1-Tap Selector (Admin only) */}
        {roleKind === 'admin' && (
        <div
          role="group"
          aria-label="TLC Intake Mode Selector"
          data-intake-mode-selector="true"
          className="grid grid-cols-2 sm:grid-cols-4 gap-1.5"
        >
          {INTAKE_MODE_OPTIONS.map((opt) => {
            const active = intakeMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={active}
                onClick={() => handleSelectIntakeMode(opt.id)}
                title={opt.hint}
                className={`min-h-10 px-2.5 py-1.5 rounded-xl text-left border transition-colors ${
                  active
                    ? 'bg-[#E96932] text-[#121619] border-[#E96932]'
                    : 'bg-[#FAF9F6] dark:bg-[#121619] text-[#202629] dark:text-[#F5F5F2] border-[#DCD8D0] dark:border-[#2F373D]'
                }`}
              >
                <span className="block text-[11px] font-bold leading-tight truncate">
                  {opt.shortLabel}
                </span>
                <span
                  className={`block text-[9.5px] leading-tight truncate ${
                    active ? 'text-[#121619]/80' : 'text-[#646D72] dark:text-[#9AA3A8]'
                  }`}
                >
                  {opt.label}
                </span>
              </button>
            );
          })}
        </div>
        )}

        {/* Two-Tab Segmented Switcher (Admin only) */}
        {roleKind === 'admin' && (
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
        )}

        {/* TAB A: Attach to Existing (Admin only) */}
        {roleKind === 'admin' && step3Tab === 'attach' && (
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

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="search"
                value={targetSearch}
                onChange={(e) => setTargetSearch(e.target.value)}
                placeholder={
                  selectedTargetKind === 'unit'
                    ? 'Search unit #, area, price, code, owner…'
                    : 'Search project by name, ID, locality…'
                }
                className="flex-1 min-w-[180px] min-h-11 px-3 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-[#FAF9F6] dark:bg-[#121619] text-sm text-[#202629] dark:text-[#F5F5F2]"
              />
              <button
                type="button"
                aria-pressed={missingPhotosOnly}
                onClick={() => setMissingPhotosOnly((v) => !v)}
                className={`min-h-11 px-3 rounded-xl text-xs font-bold border whitespace-nowrap transition-colors ${
                  missingPhotosOnly
                    ? 'border-red-500 bg-red-50 text-red-800 dark:bg-red-950/50 dark:text-red-200 dark:border-red-700'
                    : 'border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] text-[#5C6469] dark:text-[#9AA3A8]'
                }`}
              >
                Missing Photos Only (
                {selectedTargetKind === 'project' ? missingProjectPhotosCount : missingUnitPhotosCount})
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <select
                aria-label={`Select existing ${selectedTargetKind}`}
                value={selectedTargetId}
                onChange={(e) => setSelectedTargetId(e.target.value)}
                className="flex-1 min-w-0 min-h-11 px-3 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] text-xs font-medium text-[#202629] dark:text-[#F5F5F2]"
              >
                <option value="">Select {selectedTargetKind}…</option>
                {filteredTargets.map((t) => (
                  <option key={t.id} value={t.id}>
                    {'officialName' in t
                      ? formatProjectPickerLabel(t, formatProjectCodeLabel(t.id), centralMediaLibrary)
                      : formatUnitPickerLabel(t, { showPrivateFields: canViewPrivatePickerFields })}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => {
                  setDraftMode(selectedTargetKind);
                  setIntakeMode(selectedTargetKind === 'project' ? 'add_project' : 'add_individual_property');
                  setStep3Tab('create');
                }}
                className="min-h-11 px-3 rounded-xl border border-[#E96932] text-[#B84514] dark:text-[#F48A5D] text-xs font-bold whitespace-nowrap shrink-0"
              >
                + Add New
              </button>
            </div>

            {filteredTargets.length > 0 && (
              <div
                role="listbox"
                aria-label={`Quick pick ${selectedTargetKind}`}
                className="max-h-56 overflow-y-auto rounded-xl border border-[#ECE9E3] dark:border-[#272E34] bg-[#FAF9F6] dark:bg-[#121619] divide-y divide-[#ECE9E3] dark:divide-[#272E34]"
              >
                {filteredTargets.slice(0, 12).map((t) => {
                  const isSelected = selectedTargetId === t.id;
                  const count =
                    'officialName' in t
                      ? countProjectPhotos(t, centralMediaLibrary)
                      : countUnitPhotos(t);
                  const label =
                    'officialName' in t
                      ? formatProjectPickerLabel(t, formatProjectCodeLabel(t.id), centralMediaLibrary)
                      : formatUnitPickerLabel(t, { showPrivateFields: canViewPrivatePickerFields });
                  return (
                    <button
                      key={t.id}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onClick={() => setSelectedTargetId(t.id)}
                      className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 transition-colors ${
                        isSelected
                          ? 'bg-[#FFF1EB] dark:bg-[#2B201B] text-[#B84514] dark:text-[#F48A5D] font-semibold'
                          : 'hover:bg-white dark:hover:bg-[#171C20] text-[#202629] dark:text-[#F5F5F2]'
                      }`}
                    >
                      <span className="min-w-0 truncate">{label}</span>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          count === 0
                            ? 'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-200'
                            : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200'
                        }`}
                      >
                        {formatPhotoCountBadge(count)}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {selectedExistingProject &&
              (selectedExistingProject.publicationState === 'Archived' ||
                selectedExistingProject.mergedIntoProjectId) && (
                <p className="rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-[#2C200B] px-2.5 py-1.5 text-[11px] font-semibold text-amber-950 dark:text-amber-200">
                  ⚠ Matched project is Archived / missing from active Master Sheet. Double-check before attaching.
                </p>
              )}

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
        {(roleKind !== 'admin' || step3Tab === 'create') && (
          <div role="tabpanel" className="space-y-3">
            {roleKind === 'admin' && (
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
            )}

            {parsed?.kind === 'demand' && (
              <div
                data-demand-mandate-card="true"
                className="rounded-xl border border-purple-300 dark:border-purple-700/70 bg-purple-50 dark:bg-purple-950/30 p-3 space-y-2.5 text-xs text-purple-950 dark:text-purple-100"
              >
                <p className="font-bold">
                  Requirement / Mandate Detected — route directly to Enquiries / Mandates
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <label className="space-y-1">
                    <span className="font-semibold">Preferred Micro-Markets</span>
                    <input
                      value={demandLocalities}
                      onChange={(e) => setDemandLocalities(e.target.value)}
                      placeholder={extracted.microMarket || 'e.g. Baner, Kharadi'}
                      className="w-full min-h-10 px-2.5 rounded-lg border border-purple-300 dark:border-purple-700 bg-white dark:bg-[#121619] text-sm text-[#202629] dark:text-[#F5F5F2]"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-semibold">Size Range (sq.ft.)</span>
                    <input
                      value={demandSizeRange}
                      onChange={(e) => setDemandSizeRange(e.target.value)}
                      placeholder={parsed.units[0]?.area_range_sqft || 'e.g. 600 - 5,000'}
                      className="w-full min-h-10 px-2.5 rounded-lg border border-purple-300 dark:border-purple-700 bg-white dark:bg-[#121619] text-sm text-[#202629] dark:text-[#F5F5F2]"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-semibold">Budget Range</span>
                    <input
                      inputMode="decimal"
                      value={demandBudget}
                      onChange={(e) => setDemandBudget(e.target.value)}
                      placeholder="e.g. ₹1.5 Lac/mo or ₹2 Cr"
                      className="w-full min-h-10 px-2.5 rounded-lg border border-purple-300 dark:border-purple-700 bg-white dark:bg-[#121619] text-sm text-[#202629] dark:text-[#F5F5F2]"
                    />
                  </label>
                </div>
              </div>
            )}

            {roleKind === 'developer' && activeDeveloperProject && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/60 dark:bg-emerald-950/20 p-3">
                <div>
                  <span className="block font-semibold text-emerald-900 dark:text-emerald-200">
                    Locked Project
                  </span>
                  <span className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2]">
                    {activeDeveloperProject.officialName}
                  </span>
                </div>
                <div>
                  <span className="block font-semibold text-emerald-900 dark:text-emerald-200">
                    Micro-Market
                  </span>
                  <span className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2]">
                    {activeDeveloperProject.locality || extracted.microMarket || 'Pune'}
                  </span>
                </div>
              </div>
            )}

            {roleKind === 'admin' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <label className="space-y-1">
                <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                  Project Name *
                </span>
                <input
                  value={extracted.projectName || ''}
                  onChange={(e) => {
                    const val = e.target.value || null;
                    setExtracted((prev) => ({ ...prev, projectName: val }));
                    updateParsed((p) => ({ ...p, project: { ...p.project, name: val } }));
                  }}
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
                  onChange={(e) => {
                    const val = e.target.value || null;
                    setExtracted((prev) => ({ ...prev, developerName: val }));
                    updateParsed((p) => ({ ...p, project: { ...p.project, developer: val } }));
                  }}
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
                  onChange={(e) => {
                    const val = e.target.value || null;
                    setExtracted((prev) => ({ ...prev, microMarket: val }));
                    updateParsed((p) => ({ ...p, project: { ...p.project, micro_market: val } }));
                  }}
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
                  onChange={(e) => {
                    const val = e.target.value.toUpperCase() || null;
                    setExtracted((prev) => ({ ...prev, mahareraNumber: val }));
                    updateParsed((p) => ({ ...p, project: { ...p.project, maharera: val } }));
                  }}
                  placeholder="e.g. P52100012345"
                  className="w-full min-h-11 px-3 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-[#FAF9F6] dark:bg-[#121619] text-sm font-mono-num text-[#202629] dark:text-[#F5F5F2]"
                />
              </label>
            </div>
            )}

            {draftMode === 'unit' && (!parsed || parsed.units.length <= 1) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <label className="space-y-1">
                  <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                    Unit / Suite Number *
                  </span>
                  <input
                    value={unitNumber}
                    onChange={(e) => {
                      const val = e.target.value;
                      setUnitNumber(val);
                      updateParsed((p) => {
                        const units = p.units.length > 0 ? [...p.units] : [emptyUnit()];
                        units[0] = { ...units[0], unit_number: val.trim() || null };
                        return { ...p, units };
                      });
                    }}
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

            {draftMode === 'unit' && (!parsed || parsed.units.length === 0) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-[#FAF9F6] dark:bg-[#121619] p-3">
                <label className="space-y-1">
                  <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                    Transaction Type
                  </span>
                  <select
                    aria-label="Manual transaction type"
                    value={manualTxType}
                    onChange={(e) =>
                      setManualTxType(e.target.value as 'Lease' | 'Sale' | 'Pre-Leased Sale')
                    }
                    className="w-full min-h-11 px-3 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] text-sm text-[#202629] dark:text-[#F5F5F2]"
                  >
                    <option value="Lease">Lease</option>
                    <option value="Sale">Outright Sale</option>
                    <option value="Pre-Leased Sale">Pre-Leased Sale</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                    Area (sq.ft.) *
                  </span>
                  <input
                    inputMode="decimal"
                    value={manualAreaSqft}
                    onChange={(e) => setManualAreaSqft(e.target.value)}
                    placeholder="e.g. 1200"
                    className="w-full min-h-11 px-3 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] text-sm font-mono-num text-[#202629] dark:text-[#F5F5F2]"
                  />
                </label>
                {(manualTxType === 'Lease' || manualTxType === 'Pre-Leased Sale') && (
                  <label className="space-y-1">
                    <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                      Monthly Rent (₹) *
                    </span>
                    <input
                      inputMode="decimal"
                      value={manualRentInput}
                      onChange={(e) => setManualRentInput(e.target.value)}
                      placeholder="e.g. 1.2 Lac or 120000"
                      className="w-full min-h-11 px-3 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] text-sm font-mono-num text-[#202629] dark:text-[#F5F5F2]"
                    />
                  </label>
                )}
                {(manualTxType === 'Sale' || manualTxType === 'Pre-Leased Sale') && (
                  <label className="space-y-1">
                    <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                      All-In Sale Price (₹) *
                    </span>
                    <input
                      inputMode="decimal"
                      value={manualSaleInput}
                      onChange={(e) => setManualSaleInput(e.target.value)}
                      placeholder="e.g. 2.5 Cr"
                      className="w-full min-h-11 px-3 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] text-sm font-mono-num text-[#202629] dark:text-[#F5F5F2]"
                    />
                  </label>
                )}
              </div>
            )}

            {/* MULTI-UNIT CHECKLIST / EXTRACTED UNIT REVIEW */}
            {parsed && parsed.units.length > 0 && (
              <div
                data-parsed-units-list="true"
                className="rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-[#FAF9F6] dark:bg-[#121619] p-3 space-y-2.5 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="font-bold text-[#202629] dark:text-[#F5F5F2]">
                    {parsed.units.length > 1
                      ? `Found ${parsed.units.length} units (shared parent project)`
                      : 'Extracted Unit Summary'}
                  </p>
                  {parsed.units.length > 1 && (
                    <span className="text-[11px] font-semibold text-[#5C6469] dark:text-[#9AA3A8]">
                      {selectedUnitIndices.length}/{parsed.units.length} selected
                    </span>
                  )}
                </div>

                {combinedStockWarning && (
                  <p
                    data-combined-stock-warning="true"
                    className="rounded-lg border border-amber-400 bg-amber-50 dark:bg-[#2C200B] px-2.5 py-1.5 text-[11px] font-semibold text-amber-950 dark:text-amber-200"
                  >
                    ⚠ {combinedStockWarning}
                  </p>
                )}

                {parsed.units.length > 1 && (
                  <div
                    data-batch-overrides="true"
                    className="flex flex-wrap items-center gap-1.5 rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-2 text-[11px]"
                  >
                    <span className="font-semibold text-[#525A5F]">Batch Apply:</span>
                    <select
                      aria-label="Batch floor"
                      value={batchFloor}
                      onChange={(e) => setBatchFloor(e.target.value)}
                      className="h-8 px-1.5 rounded border border-[#DCD8D0] dark:border-[#2F373D] bg-[#FAF9F6] dark:bg-[#121619] text-[11px]"
                    >
                      <option value="">Floor…</option>
                      {FLOOR_OPTIONS.map((fl) => (
                        <option key={fl} value={fl}>
                          {fl}
                        </option>
                      ))}
                    </select>
                    <input
                      value={batchWing}
                      onChange={(e) => setBatchWing(e.target.value)}
                      placeholder="Wing"
                      className="w-16 h-8 px-2 rounded border border-[#DCD8D0] dark:border-[#2F373D] bg-[#FAF9F6] dark:bg-[#121619] text-[11px]"
                    />
                    <input
                      value={batchSource}
                      onChange={(e) => setBatchSource(e.target.value)}
                      placeholder="Source"
                      className="w-28 h-8 px-2 rounded border border-[#DCD8D0] dark:border-[#2F373D] bg-[#FAF9F6] dark:bg-[#121619] text-[11px]"
                    />
                    <button
                      type="button"
                      onClick={handleApplyBatchOverrides}
                      className="h-8 px-2.5 rounded bg-[#202629] text-white dark:bg-[#F5F5F2] dark:text-[#121619] text-[10.5px] font-bold"
                    >
                      Apply ({selectedUnitIndices.length})
                    </button>
                  </div>
                )}

                <div className="space-y-2">
                  {parsed.units.map((u, idx) => {
                    const checked = selectedUnitIndices.includes(idx);
                    const cb = u.cost_breakdown;
                    const metrics = computeUnitLiveMetrics(u);
                    const isEditing = editingUnitIdx === idx;
                    const isPreLeased = u.transaction_type === 'pre_leased';
                    return (
                      <div
                        key={`parsed-unit-${idx}`}
                        className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-2.5 space-y-2"
                      >
                        <div className="flex items-start gap-2 min-w-0">
                          {parsed.units.length > 1 && (
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleUnitSelection(idx)}
                              aria-label={`Select ${u.label || u.unit_number || `Unit ${idx + 1}`}`}
                              className="mt-0.5 h-4 w-4 accent-[#E96932] shrink-0"
                            />
                          )}
                          <div className="min-w-0 flex-1 space-y-1.5">
                            <div className="flex flex-wrap items-center justify-between gap-1.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-bold text-[#202629] dark:text-[#F5F5F2]">
                                  {u.label || (u.unit_number ? `Unit ${u.unit_number}` : `Unit ${idx + 1}`)}
                                </span>
                                {u.floor && (
                                  <span className="px-1.5 py-0.5 rounded bg-[#F4F2EE] dark:bg-[#232A30] text-[10px] font-semibold text-[#525A5F] dark:text-[#B4BDC2]">
                                    Floor: {u.floor}
                                  </span>
                                )}
                                {u.wing && (
                                  <span className="px-1.5 py-0.5 rounded bg-[#F4F2EE] dark:bg-[#232A30] text-[10px] font-semibold text-[#525A5F] dark:text-[#B4BDC2]">
                                    Wing {u.wing}
                                  </span>
                                )}
                                {isPreLeased && (
                                  <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200 text-[10px] font-bold">
                                    Pre-Leased
                                  </span>
                                )}
                                {u.plan_status && (
                                  <span
                                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                      u.plan_status === 'Proposed'
                                        ? 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/50 dark:text-indigo-200'
                                        : 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200'
                                    }`}
                                  >
                                    {u.plan_status}
                                  </span>
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={() => setEditingUnitIdx(isEditing ? null : idx)}
                                className="h-7 px-2.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-[10.5px] font-semibold text-[#202629] dark:text-[#F5F5F2]"
                              >
                                {isEditing ? 'Done' : 'Edit & Recalc'}
                              </button>
                            </div>

                            {/* Live Summary Metrics */}
                            <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-[#3B4246] dark:text-[#C4CDD2]">
                              {u.area_range_sqft ? (
                                <span className="font-mono-num">Range: {u.area_range_sqft}</span>
                              ) : metrics.effectiveAreaSqft ? (
                                <span className="font-mono-num">
                                  {metrics.effectiveAreaSqft.toLocaleString('en-IN')} sq.ft. ({u.area_basis})
                                  {metrics.areaSqmSubtle ? (
                                    <span className="text-[#646D72] dark:text-[#8E989E] ml-1">
                                      · {metrics.areaSqmSubtle} sq.mt
                                    </span>
                                  ) : null}
                                </span>
                              ) : null}
                              {metrics.equivalentPsf && (
                                <span className="font-mono-num">
                                  Eq. PSF: ₹{metrics.equivalentPsf.toLocaleString('en-IN')}
                                </span>
                              )}
                              {u.rent_monthly && (
                                <span className="font-mono-num font-semibold">
                                  Rent: {formatInrCompact(u.rent_monthly)}/mo
                                </span>
                              )}
                              {metrics.allInTotal && (
                                <span className="font-mono-num font-semibold">
                                  All-In: {formatInrCompact(metrics.allInTotal)}
                                </span>
                              )}
                              {metrics.grossYieldPct !== null && (
                                <span className="font-mono-num font-bold text-emerald-700 dark:text-emerald-400">
                                  Gross Yield: {metrics.grossYieldPct}%
                                </span>
                              )}
                            </div>

                            {/* Pre-Leased Side-by-Side Breakdown */}
                            {isPreLeased && (
                              <div
                                data-preleased-grid="true"
                                className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 rounded-lg bg-emerald-50/60 dark:bg-emerald-950/25 border border-emerald-200 dark:border-emerald-800/50 p-2 text-[10.5px]"
                              >
                                <div>
                                  <span className="text-[#646D72] block">Tenant</span>
                                  <span className="font-semibold">{u.tenant_name || '—'}</span>
                                </div>
                                <div>
                                  <span className="text-[#646D72] block">Lease / Lock-in</span>
                                  <span className="font-mono-num font-semibold">
                                    {u.lease_years ? `${u.lease_years} yr` : '—'} /{' '}
                                    {u.lock_in_years ? `${u.lock_in_years} yr` : '—'}
                                  </span>
                                </div>
                                <div>
                                  <span className="text-[#646D72] block">Monthly Rent</span>
                                  <span className="font-mono-num font-semibold">
                                    {formatInrCompact(u.rent_monthly)}
                                  </span>
                                </div>
                                <div>
                                  <span className="text-[#646D72] block">Escalation</span>
                                  <span className="font-semibold">{u.escalation || '—'}</span>
                                </div>
                                <div>
                                  <span className="text-[#646D72] block">Deposit</span>
                                  <span className="font-mono-num font-semibold">
                                    {formatInrCompact(u.deposit)}
                                  </span>
                                </div>
                                <div>
                                  <span className="text-[#646D72] block">CAM / Maint.</span>
                                  <span className="font-mono-num font-semibold">
                                    {formatInrCompact(u.cam ?? u.maintenance)}
                                  </span>
                                </div>
                              </div>
                            )}

                            {/* Discrepancy Warning Badges (GST excl/incl, package vs itemized) */}
                            {metrics.discrepancyWarnings.length > 0 && (
                              <div className="space-y-1" data-unit-discrepancy-warnings="true">
                                {metrics.discrepancyWarnings.map((w, wi) => (
                                  <p
                                    key={`warn-${wi}`}
                                    className="rounded-lg bg-amber-50 dark:bg-[#2C200B] border border-amber-300 dark:border-amber-700 px-2 py-1 text-[10.5px] font-semibold text-amber-950 dark:text-amber-200"
                                  >
                                    ⚠ {w}
                                  </p>
                                ))}
                              </div>
                            )}

                            {/* Inline Edit-in-Place + Floor/Wing/Basis Controls */}
                            {isEditing && (
                              <div
                                data-unit-inline-editor="true"
                                className="rounded-lg border border-[#E96932]/40 bg-[#FFF9F6] dark:bg-[#1F1713] p-2.5 space-y-2 text-[11px]"
                              >
                                <div className="grid grid-cols-3 gap-1.5">
                                  <label className="space-y-0.5">
                                    <span className="font-semibold text-[#525A5F]">Unit No.</span>
                                    <input
                                      value={u.unit_number || ''}
                                      onChange={(e) =>
                                        updateParsedUnit(idx, {
                                          unit_number: normalizeUnitNumberPreservingFormat(e.target.value) || null,
                                        })
                                      }
                                      placeholder="01 / 702-A"
                                      className="w-full h-9 px-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] text-xs font-mono-num"
                                    />
                                  </label>
                                  <label className="space-y-0.5">
                                    <span className="font-semibold text-[#525A5F]">Floor</span>
                                    <select
                                      aria-label="Select floor"
                                      value={u.floor || ''}
                                      onChange={(e) =>
                                        updateParsedUnit(idx, { floor: e.target.value || null })
                                      }
                                      className="w-full h-9 px-1.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] text-xs"
                                    >
                                      <option value="">Floor…</option>
                                      {FLOOR_OPTIONS.map((fl) => (
                                        <option key={fl} value={fl}>
                                          {fl}
                                        </option>
                                      ))}
                                    </select>
                                  </label>
                                  <label className="space-y-0.5">
                                    <span className="font-semibold text-[#525A5F]">Wing</span>
                                    <input
                                      value={u.wing || ''}
                                      onChange={(e) =>
                                        updateParsedUnit(idx, { wing: e.target.value.trim() || null })
                                      }
                                      placeholder="e.g. A"
                                      className="w-full h-9 px-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] text-xs"
                                    />
                                  </label>
                                </div>

                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-semibold text-[#525A5F]">Area Basis:</span>
                                  {(['carpet', 'built_up', 'saleable'] as ParsedAreaBasis[]).map((basis) => {
                                    const active = u.area_basis === basis;
                                    return (
                                      <button
                                        key={basis}
                                        type="button"
                                        aria-pressed={active}
                                        onClick={() => updateParsedUnit(idx, { area_basis: basis })}
                                        className={`h-7 px-2.5 rounded-full text-[10.5px] font-semibold border ${
                                          active
                                            ? 'bg-[#E96932] text-[#121619] border-[#E96932]'
                                            : 'border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619]'
                                        }`}
                                      >
                                        {basis === 'built_up' ? 'Built-up' : basis === 'carpet' ? 'Carpet' : 'Saleable'}
                                      </button>
                                    );
                                  })}
                                </div>

                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                                  <label className="space-y-0.5">
                                    <span className="font-semibold text-[#525A5F]">Area sq.ft</span>
                                    <input
                                      inputMode="decimal"
                                      value={u.area_sqft ?? ''}
                                      onChange={(e) =>
                                        updateParsedUnit(idx, {
                                          area_sqft: parseIndianMoney(e.target.value),
                                          carpet_sqft:
                                            u.area_basis === 'carpet'
                                              ? parseIndianMoney(e.target.value)
                                              : u.carpet_sqft,
                                        })
                                      }
                                      className="w-full h-9 px-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] text-xs font-mono-num"
                                    />
                                  </label>
                                  <label className="space-y-0.5">
                                    <span className="font-semibold text-[#525A5F]">Rent/mo ₹</span>
                                    <input
                                      inputMode="decimal"
                                      value={u.rent_monthly ?? ''}
                                      onChange={(e) => {
                                        const rent_monthly = parseIndianMoney(e.target.value);
                                        updateParsedUnit(idx, {
                                          rent_monthly,
                                          gross_yield_pct: calculateGrossYieldPct(
                                            rent_monthly,
                                            u.asking_price
                                          ),
                                        });
                                      }}
                                      className="w-full h-9 px-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] text-xs font-mono-num"
                                    />
                                  </label>
                                  <label className="space-y-0.5">
                                    <span className="font-semibold text-[#525A5F]">Asking ₹</span>
                                    <input
                                      inputMode="decimal"
                                      value={u.asking_price ?? ''}
                                      onChange={(e) => {
                                        const asking_price = parseIndianMoney(e.target.value);
                                        updateParsedUnit(idx, {
                                          asking_price,
                                          gross_yield_pct: calculateGrossYieldPct(
                                            u.rent_monthly,
                                            asking_price
                                          ),
                                        });
                                      }}
                                      className="w-full h-9 px-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] text-xs font-mono-num"
                                    />
                                  </label>
                                  <label className="space-y-0.5">
                                    <span className="font-semibold text-[#525A5F]">Loading %</span>
                                    <input
                                      inputMode="decimal"
                                      value={u.loading_pct ?? ''}
                                      onChange={(e) =>
                                        updateParsedUnit(idx, {
                                          loading_pct: parseIndianMoney(e.target.value),
                                        })
                                      }
                                      className="w-full h-9 px-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] text-xs font-mono-num"
                                    />
                                  </label>
                                </div>
                              </div>
                            )}

                            {cb && (
                              <div className="flex flex-wrap gap-x-2.5 gap-y-0.5 text-[10.5px] text-[#5C6469] dark:text-[#9AA3A8] pt-0.5">
                                {cb.psf && <span className="font-mono-num">PSF: ₹{cb.psf.toLocaleString('en-IN')}</span>}
                                {cb.agreement_value && (
                                  <span className="font-mono-num">
                                    Agreement: {formatInrCompact(cb.agreement_value)}
                                  </span>
                                )}
                                {cb.stamp_duty && (
                                  <span className="font-mono-num">
                                    Stamp: {formatInrCompact(cb.stamp_duty)}
                                  </span>
                                )}
                                {cb.registration && (
                                  <span className="font-mono-num">
                                    Reg: {formatInrCompact(cb.registration)}
                                  </span>
                                )}
                                {(cb.gst || cb.gst_rate_pct) && (
                                  <span className="font-semibold text-[#C84E1D] dark:text-[#F48A5D]">
                                    GST {cb.gst_rate_pct ? `${cb.gst_rate_pct}%` : ''}
                                    {cb.gst_segment_cue !== 'unknown' ? ` (${cb.gst_segment_cue})` : ''}
                                    {cb.gst ? ` ${formatInrCompact(cb.gst)}` : ''}
                                  </span>
                                )}
                              </div>
                            )}

                            {u.parking_note && (
                              <p className="text-[10.5px] text-[#525A5F] dark:text-[#B4BDC2]">
                                Parking: {u.parking_note}
                              </p>
                            )}

                            {u.features.length > 0 && (
                              <div className="flex flex-wrap gap-1 pt-0.5">
                                {u.features.map((feat) => (
                                  <span
                                    key={feat}
                                    className="px-1.5 py-0.5 rounded-full bg-[#FFF1EB] dark:bg-[#2B201B] text-[#B84514] dark:text-[#F48A5D] text-[10px] font-semibold"
                                  >
                                    {feat}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* PRIVATE CONTACT VAULT (Strictly separated from public listing fields; Admin only) */}
            {roleKind === 'admin' && parsed && parsed.contacts_vault.length > 0 && (
              <div
                data-contacts-vault="true"
                className="rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#13191F] p-3 space-y-1.5 text-xs"
              >
                <div className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-slate-100">
                  <Lock className="w-3.5 h-3.5 text-slate-600 dark:text-slate-400 shrink-0" />
                  <span>Private Contact Vault (Internal Only)</span>
                </div>
                <div className="space-y-1">
                  {parsed.contacts_vault.map((c, idx) => (
                    <div
                      key={`vault-${idx}`}
                      className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-700 dark:text-slate-300"
                    >
                      <span className="font-semibold">
                        {[c.name, c.firm, c.role].filter(Boolean).join(' · ') || 'Contact'}
                      </span>
                      {c.phone && <span className="font-mono-num font-bold">{c.phone}</span>}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* DYNAMIC MISSING-FIELD INPUT BOXES */}
            {parsed && parsed.missing_fields.length > 0 && (
              <div
                data-missing-fields-card="true"
                className="rounded-xl border border-[#E96932]/45 bg-[#FFF9F6] dark:bg-[#1F1713] p-3 space-y-2.5 text-xs"
              >
                <p className="font-bold text-[#B84514] dark:text-[#F48A5D]">
                  Complete Missing Required Fields ({parsed.missing_fields.length})
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {parsed.missing_fields.map((key) => {
                    const label = MISSING_FIELD_LABELS[key] || key;
                    if (key === 'project.name') {
                      return (
                        <label key={key} className="space-y-1">
                          <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                            {label}
                          </span>
                          <input
                            data-missing-input={key}
                            value={extracted.projectName || ''}
                            onChange={(e) => {
                              const val = e.target.value || null;
                              setExtracted((prev) => ({ ...prev, projectName: val }));
                              updateParsed((p) => ({ ...p, project: { ...p.project, name: val } }));
                            }}
                            placeholder="Enter project name"
                            className="w-full min-h-10 px-2.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] text-sm text-[#202629] dark:text-[#F5F5F2]"
                          />
                        </label>
                      );
                    }
                    if (key === 'project.micro_market') {
                      return (
                        <label key={key} className="space-y-1">
                          <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                            {label}
                          </span>
                          <input
                            data-missing-input={key}
                            value={extracted.microMarket || ''}
                            onChange={(e) => {
                              const val = e.target.value || null;
                              setExtracted((prev) => ({ ...prev, microMarket: val }));
                              updateParsed((p) => ({
                                ...p,
                                project: { ...p.project, micro_market: val },
                              }));
                            }}
                            placeholder="e.g. Kharadi, Baner, Hadapsar"
                            className="w-full min-h-10 px-2.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] text-sm text-[#202629] dark:text-[#F5F5F2]"
                          />
                        </label>
                      );
                    }
                    if (key === 'project.maharera') {
                      return (
                        <label key={key} className="space-y-1">
                          <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                            {label}
                          </span>
                          <input
                            data-missing-input={key}
                            value={extracted.mahareraNumber || ''}
                            onChange={(e) => {
                              const val = e.target.value.toUpperCase() || null;
                              setExtracted((prev) => ({ ...prev, mahareraNumber: val }));
                              updateParsed((p) => ({
                                ...p,
                                project: { ...p.project, maharera: val },
                              }));
                            }}
                            placeholder="e.g. P52100012345"
                            className="w-full min-h-10 px-2.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] text-sm font-mono-num text-[#202629] dark:text-[#F5F5F2]"
                          />
                        </label>
                      );
                    }
                    if (key === 'unit.unit_number') {
                      return (
                        <label key={key} className="space-y-1">
                          <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                            {label}
                          </span>
                          <input
                            data-missing-input={key}
                            value={unitNumber}
                            onChange={(e) => {
                              const val = e.target.value;
                              setUnitNumber(val);
                              updateParsed((p) => {
                                const units = p.units.length > 0 ? [...p.units] : [emptyUnit()];
                                units[0] = { ...units[0], unit_number: val.trim() || null };
                                return { ...p, units };
                              });
                            }}
                            placeholder="e.g. 601 / 602"
                            className="w-full min-h-10 px-2.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] text-sm text-[#202629] dark:text-[#F5F5F2]"
                          />
                        </label>
                      );
                    }
                    if (key === 'unit.area_sqft') {
                      return (
                        <label key={key} className="space-y-1">
                          <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                            {label}
                          </span>
                          <input
                            data-missing-input={key}
                            type="number"
                            inputMode="decimal"
                            min={1}
                            value={parsed.units[0]?.area_sqft ?? extracted.carpetAreaSqft ?? ''}
                            onChange={(e) => {
                              const num = parseIndianMoney(e.target.value);
                              setExtracted((prev) => ({ ...prev, carpetAreaSqft: num }));
                              updateParsed((p) => {
                                const units = p.units.length > 0 ? [...p.units] : [emptyUnit()];
                                units[0] = { ...units[0], area_sqft: num };
                                return { ...p, units };
                              });
                            }}
                            placeholder="e.g. 1500"
                            className="w-full min-h-10 px-2.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] text-sm font-mono-num text-[#202629] dark:text-[#F5F5F2]"
                          />
                        </label>
                      );
                    }
                    if (key === 'unit.area_basis') {
                      const currentBasis = parsed.units[0]?.area_basis || 'unknown';
                      return (
                        <div key={key} className="space-y-1 sm:col-span-2">
                          <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                            {label}
                          </span>
                          <div className="flex flex-wrap gap-1.5" data-missing-input={key}>
                            {(['carpet', 'built_up', 'saleable'] as ParsedAreaBasis[]).map((basis) => {
                              const active = currentBasis === basis;
                              return (
                                <button
                                  key={basis}
                                  type="button"
                                  aria-pressed={active}
                                  onClick={() =>
                                    updateParsed((p) => {
                                      const units = p.units.length > 0 ? [...p.units] : [emptyUnit()];
                                      units[0] = { ...units[0], area_basis: basis };
                                      return { ...p, units };
                                    })
                                  }
                                  className={`h-9 px-3 rounded-full text-[11px] font-semibold border transition-colors ${
                                    active
                                      ? 'bg-[#E96932] text-[#121619] border-[#E96932]'
                                      : 'border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] text-[#525A5F] dark:text-[#B4BDC2]'
                                  }`}
                                >
                                  {basis.replace('_', ' ')}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    }
                    if (key === 'contacts_vault') {
                      return (
                        <div key={key} className="space-y-1 sm:col-span-2">
                          <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                            {label}
                          </span>
                          <div className="flex gap-1.5">
                            <input
                              data-missing-input={key}
                              type="tel"
                              inputMode="tel"
                              value={vaultDraftInput}
                              onChange={(e) => setVaultDraftInput(e.target.value)}
                              placeholder="Name & 10-digit mobile (stored privately)"
                              className="flex-1 min-h-10 px-2.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] text-sm text-[#202629] dark:text-[#F5F5F2]"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const trimmed = vaultDraftInput.trim();
                                if (!trimmed) return;
                                const extractedVault = extractContactsVault(trimmed);
                                const nextEntry =
                                  extractedVault[0] ?? {
                                    name: trimmed,
                                    phone: null,
                                    firm: null,
                                    role: null,
                                  };
                                setContactInfo(trimmed);
                                updateParsed((p) => ({
                                  ...p,
                                  contacts_vault: [...p.contacts_vault, nextEntry],
                                }));
                                setVaultDraftInput('');
                              }}
                              className="min-h-10 px-3 rounded-lg bg-[#202629] dark:bg-[#F5F5F2] text-white dark:text-[#121619] text-xs font-bold shrink-0"
                            >
                              Add
                            </button>
                          </div>
                        </div>
                      );
                    }
                    return null;
                  })}
                </div>
              </div>
            )}

            {parsed?.kind !== 'demand' && (
              <div
                data-publish-gate-checklist="true"
                className="flex flex-wrap items-center gap-1.5 rounded-xl bg-[#FAF9F6] dark:bg-[#121619] border border-[#DCD8D0] dark:border-[#2F373D] px-3 py-2 text-[11px]"
              >
                {publishGateItems.map((item) => (
                  <span
                    key={item.key}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold ${
                      item.ok
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
                        : 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200'
                    }`}
                  >
                    {item.ok ? '✓' : '•'} {item.label}
                  </span>
                ))}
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

            {parsed?.kind === 'demand' ? (
              <div className="sticky bottom-0 z-10 -mx-3.5 sm:-mx-4 px-3.5 sm:px-4 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] bg-white/95 dark:bg-[#171C20]/95 backdrop-blur border-t border-[#E6E3DD] dark:border-[#272E34]">
                <button
                  type="button"
                  disabled={savingDraft}
                  onClick={() => void handleSaveDemandMandate()}
                  className="min-h-12 w-full rounded-xl bg-purple-700 hover:bg-purple-800 text-white font-bold text-sm disabled:opacity-45"
                >
                  {savingDraft ? 'Saving…' : 'Save to Enquiries / Mandates'}
                </button>
              </div>
            ) : (
              <div className="sticky bottom-0 z-10 -mx-3.5 sm:-mx-4 px-3.5 sm:px-4 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] bg-white/95 dark:bg-[#171C20]/95 backdrop-blur border-t border-[#E6E3DD] dark:border-[#272E34] grid grid-cols-2 gap-2">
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
                    roleKind === 'broker'
                      ? savingDraft
                      : roleKind === 'developer'
                        ? savingDraft || !activeDeveloperProject
                        : savingDraft ||
                          missingChecklist.length > 0 ||
                          isPublishBlockedByDuplicate
                  }
                  onClick={() => void handleSaveAiDraft(true)}
                  className="min-h-12 rounded-xl bg-[#E96932] hover:bg-[#D85A24] text-[#121619] font-bold text-sm disabled:opacity-45"
                >
                  {roleKind === 'broker'
                    ? 'Submit for Review'
                    : roleKind === 'developer'
                      ? 'Publish Live'
                      : 'Publish'}
                </button>
              </div>
            )}

            {draftMode === 'unit' && duplicateUnitMatches.length > 0 && (
              <div
                role="alert"
                data-duplicate-unit-warning="true"
                className="rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-[#2C200B] p-3 text-xs text-amber-950 dark:text-amber-200 space-y-1.5"
              >
                <div className="flex items-center gap-1.5 font-bold">
                  <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span>
                    Possible Duplicate Unit ({duplicateUnitMatches.length})
                  </span>
                </div>
                <ul className="space-y-1 pl-5 list-disc">
                  {duplicateUnitMatches.slice(0, 3).map(({ item, reasons }) => (
                    <li key={item.id} className="leading-snug">
                      <span className="font-semibold">
                        {item.projectName || item.propertyCode}
                        {canViewPrivatePickerFields && item.unitNumber ? ` · Unit ${item.unitNumber}` : ''}
                      </span>{' '}
                      <span className="text-[11px] opacity-85">
                        ({item.propertyCode} — {reasons.join(', ')})
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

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

            {groundedProject.unmatchedForReview && (extracted.projectName || parsed?.project.name) && (
              <p className="text-[11px] font-medium text-amber-800 dark:text-amber-300">
                Unmatched building ({extracted.projectName || parsed?.project.name}) — flagged for Review Queue.
              </p>
            )}

            {missingChecklist.length > 0 && parsed?.kind !== 'demand' && (
              <button
                type="button"
                data-copy-quick-ask-back="true"
                onClick={() => void handleCopyQuickAskBack()}
                className="min-h-10 w-full rounded-xl border border-amber-400 bg-amber-50 dark:border-amber-700 dark:bg-[#2C200B] px-3 text-xs font-semibold text-amber-950 dark:text-amber-200 transition-colors"
              >
                {quickAskBackCopied
                  ? '✓ Copied Quick Ask-Back (WhatsApp)'
                  : `Copy Quick Ask-Back (WhatsApp) — ${missingChecklist.length} missing`}
              </button>
            )}

            {parsed && parsed.kind !== 'demand' && (
              <button
                type="button"
                data-copy-share-preview="true"
                onClick={() => void handleCopySharePreview()}
                className={`min-h-10 w-full rounded-xl border text-xs font-semibold transition-colors ${
                  saveMessage?.ok
                    ? 'border-emerald-400 bg-emerald-50 text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-200'
                    : 'border-[#DCD8D0] dark:border-[#2F373D] bg-[#FAF9F6] dark:bg-[#121619] text-[#202629] dark:text-[#F5F5F2]'
                }`}
              >
                {sharePreviewCopied
                  ? '✓ Copied Sanitized WhatsApp Pitch'
                  : 'Copy Sanitized WhatsApp Pitch (No Owner/Unit #)'}
              </button>
            )}
          </div>
        )}
      </section>

      {/* Draft-First Review Queue (Admin only) */}
      {roleKind === 'admin' && reviewDrafts.length > 0 && (
        <section
          aria-label="Draft Review Queue"
          data-review-queue="true"
          className="rounded-2xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3.5 sm:p-4 space-y-2.5 text-xs"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2]">
              Review Queue ({reviewDrafts.length})
            </h2>
            <span className="text-[10.5px] text-[#646D72] dark:text-[#9AA3A8]">
              Tap Resume to finish missing fields
            </span>
          </div>
          <div className="space-y-1.5">
            {reviewDrafts.slice(0, 6).map((draft) => (
              <div
                key={draft.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-[#FAF9F6] dark:bg-[#121619] px-3 py-2"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-bold text-[#202629] dark:text-[#F5F5F2] truncate">
                      {draft.projectName}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[9.5px] font-bold ${
                        draft.status === 'Needs Review'
                          ? 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200'
                          : 'bg-blue-100 text-blue-900 dark:bg-blue-900/40 dark:text-blue-200'
                      }`}
                    >
                      {draft.status}
                    </span>
                  </div>
                  <p className="text-[10.5px] text-[#646D72] truncate">
                    {draft.microMarket} · {draft.intake_mode.replace(/_/g, ' ')}
                    {draft.missing_fields.length > 0
                      ? ` · Missing: ${draft.missing_fields.length}`
                      : ''}
                  </p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleOpenReviewDraft(draft)}
                    className="h-8 px-2.5 rounded-lg bg-[#202629] text-white dark:bg-[#F5F5F2] dark:text-[#121619] text-[10.5px] font-bold"
                  >
                    Resume
                  </button>
                  <button
                    type="button"
                    aria-label="Remove draft"
                    onClick={() => setReviewDrafts(removeLocalReviewDraft(draft.id))}
                    className="h-8 w-8 rounded-lg border border-red-200 dark:border-red-900/60 text-red-600 inline-flex items-center justify-center"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
      </>
      )}
    </div>
  );
};

export default ShareIntakeScreen;
