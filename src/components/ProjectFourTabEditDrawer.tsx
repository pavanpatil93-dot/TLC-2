import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  FileText,
  Film,
  GitMerge,
  Loader2,
  Lock,
  MapPin,
  Plus,
  RefreshCw,
  Star,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import type { DeveloperProfile, DirectoryProject, MediaCategory, PropertyMediaItem } from '../types/tlc';
import { tlcApi } from '../lib/apiClient';
import { compressImageFileToDataUrl } from '../utils/propertyIntake';
import { evaluateProjectCompletenessPreview } from '../utils/projectManagementWorkspace';
import { WhatsAppIcon } from './WhatsAppIcon';
import {
  PUNE_ZONES,
  PROJECT_ASSET_MIX_CORE,
  PROJECT_ASSET_MIX_MORE,
  inferPuneZoneFromLocality,
  parseAssetMixChips,
  parseAssetSizeRanges,
  parseRateBandPair,
  serializeAssetMixSubcategory,
  serializeAssetSizeRanges,
  serializeIndicativeRateBands,
  type AssetSizeRangeMap,
  type PuneZone,
} from '../utils/developerRepInvite';

export interface ProjectFourTabEditDrawerProps {
  project: DirectoryProject | null;
  isCreateMode?: boolean;
  isStaff: boolean;
  isSuperAdmin?: boolean;
  isDeveloperRep?: boolean;
  allProjects?: DirectoryProject[];
  existingMedia?: PropertyMediaItem[];
  onClose: () => void;
  onSaved: (updated: DirectoryProject) => void;
  onOpenInviteRep?: (proj: DirectoryProject) => void;
}

type DrawerTabId = 1 | 2 | 3 | 4;

const QUICK_PHOTO_TAGS: Array<{ label: string; category: MediaCategory }> = [
  { label: 'Exterior', category: 'Building Elevation' },
  { label: 'Lobby', category: 'Reception Lobby' },
  { label: 'Floor Plan', category: 'Floor Plan' },
  { label: 'Amenities', category: 'Common Amenities' },
];

const MAHARERA_FORMAT_RE = /^P\d{3}\d{8}$/i;

function parseFirstPositiveInt(raw?: string | number | null, fallback = 1, max = 50): number {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 1) {
    return Math.min(max, Math.max(1, Math.round(raw)));
  }
  const m = String(raw || '').match(/\d+/);
  if (!m) return fallback;
  const n = Number(m[0]);
  return Number.isFinite(n) && n >= 1 ? Math.min(max, n) : fallback;
}

/**
 * Compact 1-row (`h-11` / 44px) step + native scroll/jump selector (never multi-row open wheels).
 */
const OneRowStepSelect: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  unitSingular: string;
  unitPlural: string;
  onChange: (next: number) => void;
}> = ({ label, value, min, max, unitSingular, unitPlural, onChange }) => {
  const options = useMemo(() => {
    const arr: number[] = [];
    for (let i = min; i <= max; i++) arr.push(i);
    return arr;
  }, [min, max]);

  return (
    <div className="space-y-1">
      <span className="block text-[11px] font-semibold text-[#202629] dark:text-[#F5F5F2] truncate">
        {label}
      </span>
      <div className="h-11 flex items-center rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] overflow-hidden">
        <select
          aria-label={label}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          className="flex-1 h-full bg-transparent px-2.5 text-xs font-semibold text-[#202629] dark:text-[#F5F5F2] focus:outline-none"
        >
          {options.map((n) => (
            <option key={n} value={n}>
              {n} {n === 1 ? unitSingular : unitPlural}
            </option>
          ))}
        </select>
        <div className="flex flex-col border-l border-[#E6E3DD] dark:border-[#272E34] h-full w-8 shrink-0">
          <button
            type="button"
            aria-label={`Increase ${label}`}
            onClick={() => onChange(Math.min(max, value + 1))}
            className="flex-1 flex items-center justify-center hover:bg-[#F4F2EE] dark:hover:bg-[#1E2429] text-[#4E565B] dark:text-[#C5CCD0]"
          >
            <ChevronUp className="w-3 h-3" />
          </button>
          <button
            type="button"
            aria-label={`Decrease ${label}`}
            onClick={() => onChange(Math.max(min, value - 1))}
            className="flex-1 flex items-center justify-center border-t border-[#E6E3DD] dark:border-[#272E34] hover:bg-[#F4F2EE] dark:hover:bg-[#1E2429] text-[#4E565B] dark:text-[#C5CCD0]"
          >
            <ChevronDown className="w-3 h-3" />
          </button>
        </div>
      </div>
    </div>
  );
};

export const ProjectFourTabEditDrawer: React.FC<ProjectFourTabEditDrawerProps> = ({
  project,
  isCreateMode = false,
  isStaff,
  isSuperAdmin = false,
  isDeveloperRep = false,
  allProjects = [],
  existingMedia = [],
  onClose,
  onSaved,
  onOpenInviteRep,
}) => {
  const [activeTab, setActiveTab] = useState<DrawerTabId>(1);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Tab 1: Core
  const [officialName, setOfficialName] = useState(project?.officialName || '');
  const [locality, setLocality] = useState(project?.locality || '');
  const [zone, setZone] = useState<PuneZone | ''>(() => {
    const existing = (project?.zone || '').trim() as PuneZone;
    if (PUNE_ZONES.includes(existing)) return existing;
    return inferPuneZoneFromLocality(project?.locality);
  });
  const [zoneManuallySet, setZoneManuallySet] = useState(Boolean(project?.zone?.trim()));
  const [assetMix, setAssetMix] = useState<string[]>(() =>
    parseAssetMixChips(project?.subcategory, project?.configurationsSummary)
  );
  const [showMoreAssets, setShowMoreAssets] = useState(() =>
    parseAssetMixChips(project?.subcategory, project?.configurationsSummary).some((c) =>
      (PROJECT_ASSET_MIX_MORE as readonly string[]).includes(c)
    )
  );
  const [launchDate, setLaunchDate] = useState(() => {
    const raw = (project?.launchDate || '').trim();
    return /^\d{4}-\d{2}/.test(raw) ? raw.slice(0, 7) : '';
  });
  const [readyToMove, setReadyToMove] = useState(
    project?.constructionStatus === 'Ready to Move' || project?.constructionStatus === 'Completed'
  );
  const [expectedPossession, setExpectedPossession] = useState(() => {
    const raw = (project?.expectedPossession || '').trim();
    return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : '';
  });
  const [totalFloors, setTotalFloors] = useState<number>(() =>
    parseFirstPositiveInt(project?.totalFloors, 10, 50)
  );

  // Tab 2: Sizes & Rates
  const [sizeRanges, setSizeRanges] = useState<AssetSizeRangeMap>(() =>
    parseAssetSizeRanges(
      project?.configurationsSummary,
      project?.areaRange,
      parseAssetMixChips(project?.subcategory, project?.configurationsSummary)
    )
  );
  const initialLeaseBand = useMemo(
    () => parseRateBandPair(project?.indicativeLeaseRate),
    [project?.indicativeLeaseRate]
  );
  const initialSaleBand = useMemo(
    () => parseRateBandPair(project?.indicativeSaleRate),
    [project?.indicativeSaleRate]
  );
  const [leaseMin, setLeaseMin] = useState(initialLeaseBand.min);
  const [leaseMax, setLeaseMax] = useState(initialLeaseBand.max);
  const [saleMin, setSaleMin] = useState(initialSaleBand.min);
  const [saleMax, setSaleMax] = useState(initialSaleBand.max);
  const [priceOnRequest, setPriceOnRequest] = useState(
    () => (project?.priceRange || '').trim().toLowerCase() === 'price on request'
  );

  // Tab 3: Specs & RERA
  const [developers, setDevelopers] = useState<DeveloperProfile[]>([]);
  const [developerName, setDeveloperName] = useState(project?.developerName || '');
  const [developerId, setDeveloperId] = useState(project?.developerId || '');
  const [developerLocked, setDeveloperLocked] = useState(Boolean(project?.developerName?.trim()));
  const [devQuery, setDevQuery] = useState(project?.developerName || '');
  const [addingNewDeveloper, setAddingNewDeveloper] = useState(false);

  const [reraExempt, setReraExempt] = useState(
    project?.mahareraApplicable === 'Exempt' || project?.mahareraApplicable === 'No'
  );
  const [reraNumber, setReraNumber] = useState(project?.reraNumber || '');
  const [mahareraValidityDate, setMahareraValidityDate] = useState(() => {
    const raw = (project?.mahareraValidityDate || '').trim();
    return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : '';
  });
  const [buildingGrade, setBuildingGrade] = useState<'A+' | 'A' | 'B'>(() => {
    const g = (project?.buildingGrade || '').trim().toUpperCase();
    if (g.includes('A+')) return 'A+';
    if (g === 'B' || g.includes('GRADE B')) return 'B';
    return 'A';
  });
  const [towersCount, setTowersCount] = useState<number>(() =>
    parseFirstPositiveInt(project?.numberOfBuildings || project?.towers?.length, 1, 15)
  );
  const [floorPlateSqFt, setFloorPlateSqFt] = useState(() =>
    (project?.floorPlateDetails || '').replace(/[^\d]/g, '')
  );
  const [loadingPreset, setLoadingPreset] = useState<string>(() => {
    const digits = (project?.loadingPercent || '').replace(/[^\d]/g, '');
    return ['35', '40', '45', '50'].includes(digits) ? `${digits}%` : '40%';
  });
  const [ocStatus, setOcStatus] = useState<'Received' | 'Part OC' | 'Applied' | 'Pending'>(() => {
    const v = (project?.ocStatus || '').toLowerCase();
    if (v.includes('part')) return 'Part OC';
    if (v.includes('receiv') || v.includes('yes')) return 'Received';
    if (v.includes('appl')) return 'Applied';
    return 'Pending';
  });
  const [fireNocStatus, setFireNocStatus] = useState<'Yes' | 'Pending'>(() => {
    const v = (project?.fireNocStatus || '').toLowerCase();
    return v.includes('yes') || v.includes('receiv') || v.includes('approv') ? 'Yes' : 'Pending';
  });
  const [dgBackup, setDgBackup] = useState<'100%' | 'Partial' | 'None'>(() => {
    const v = (project?.powerBackupDetails || '').toLowerCase();
    if (v.includes('none') || v.includes('no')) return 'None';
    if (v.includes('partial')) return 'Partial';
    return '100%';
  });
  const [elevatorsCount, setElevatorsCount] = useState<number>(() =>
    parseFirstPositiveInt(project?.liftDetails, 4, 24)
  );
  const [googleMapsLink, setGoogleMapsLink] = useState(project?.officialUrl || '');

  // Tab 4: Media & Access
  const [mediaList, setMediaList] = useState<PropertyMediaItem[]>(existingMedia);
  const [uploadingPhotos, setUploadingPhotos] = useState(false);
  const [brochureDocName, setBrochureDocName] = useState<string>(() => {
    const doc = existingMedia.find((m) => m.category === 'Floor Plan' && m.caption?.includes('Brochure'));
    return doc?.fileName || doc?.caption || '';
  });
  const [assignedReps, setAssignedReps] = useState<
    Array<{ userId: string; name: string; mobile: string; designation: string; status?: string }>
  >([]);
  const [vaultContacts, setVaultContacts] = useState<
    Array<{ name: string; role: string; phone: string }>
  >([]);
  const [vaultRevision, setVaultRevision] = useState<number | null>(null);
  const [vaultLoading, setVaultLoading] = useState(false);
  const [vaultError, setVaultError] = useState<string | null>(null);
  const [vaultSaving, setVaultSaving] = useState(false);
  const [addingVaultContact, setAddingVaultContact] = useState(false);
  const [newVaultName, setNewVaultName] = useState('');
  const [newVaultRole, setNewVaultRole] = useState('Sales');
  const [newVaultMobile, setNewVaultMobile] = useState('');
  const [invitingKey, setInvitingKey] = useState<string | null>(null);
  const [imageCandidates, setImageCandidates] = useState<
    Array<{
      id: string;
      source_url: string;
      source_provider: string;
      license: string;
      title: string;
    }>
  >([]);
  const [reviewingCandidateId, setReviewingCandidateId] = useState<string | null>(null);

  useEffect(() => {
    if (!isSuperAdmin || isDeveloperRep || isCreateMode || !project?.id) return;
    let active = true;
    void tlcApi.listProjectImageCandidates(project.id).then((res) => {
      if (!active) return;
      if (res.ok && Array.isArray(res.data?.candidates)) {
        setImageCandidates(res.data.candidates);
      }
    }).catch(() => {});
    return () => {
      active = false;
    };
  }, [isSuperAdmin, isDeveloperRep, isCreateMode, project?.id]);

  const handleReviewImageCandidate = async (
    candidateId: string,
    action: 'approve_cover' | 'reject'
  ) => {
    if (!project?.id || reviewingCandidateId) return;
    setReviewingCandidateId(candidateId);
    try {
      const res = await tlcApi.reviewProjectImageCandidate(project.id, candidateId, action);
      if (res.ok) {
        const target = imageCandidates.find((c) => c.id === candidateId);
        setImageCandidates((prev) => prev.filter((c) => c.id !== candidateId));
        if (action === 'approve_cover' && target) {
          const nowIso = new Date().toISOString();
          setMediaList((prev) => [
            {
              id: `prj-wm-${candidateId}`,
              projectId: project.id,
              scope: 'PROJECT',
              category: 'Building Elevation',
              url: target.source_url,
              caption: target.title || target.license,
              isCover: true,
              approvedForPublic: true,
              watermarked: false,
              addedAt: nowIso,
              approvalStatus: 'Approved',
              uploadedBy: 'Super Admin',
            },
            ...prev.map((m) => ({ ...m, isCover: false })),
          ]);
        }
      } else {
        setError(res.message || 'Could not review candidate.');
      }
    } finally {
      setReviewingCandidateId(null);
    }
  };

  const [isPublicLive, setIsPublicLive] = useState<boolean>(() => {
    if (isCreateMode) return true;
    const state = project?.publicationState || 'Published';
    return state === 'Published';
  });
  const [showMergeBox, setShowMergeBox] = useState(false);
  const [mergeTargetId, setMergeTargetId] = useState('');
  const [mergeBusy, setMergeBusy] = useState(false);

  const draftStorageKey = `tlc.project4tab.draft.${project?.id || 'new'}`;
  const [pendingDraft, setPendingDraft] = useState<{ savedAt: string; data: Record<string, unknown> } | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      const raw = window.localStorage.getItem(`tlc.project4tab.draft.${project?.id || 'new'}`);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { savedAt?: string; data?: Record<string, unknown> };
      return parsed?.savedAt && parsed?.data ? { savedAt: parsed.savedAt, data: parsed.data } : null;
    } catch {
      return null;
    }
  });

  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const pdfInputRef = useRef<HTMLInputElement | null>(null);

  const completenessPreview = useMemo(() => {
    const serializedSizes = serializeAssetSizeRanges(assetMix, sizeRanges);
    return evaluateProjectCompletenessPreview(
      {
        officialName,
        developerName,
        locality,
        reraNumber: reraExempt ? 'Exempt' : reraNumber,
        constructionStatus: readyToMove ? 'Ready to Move' : 'Under Construction',
        expectedPossession: readyToMove ? 'Ready to Move' : expectedPossession,
        areaRange: serializedSizes.areaRange || project?.areaRange || '',
        configurationsSummary: serializedSizes.configurationsSummary || project?.configurationsSummary || '',
        floorPlateDetails: floorPlateSqFt ? `${floorPlateSqFt} sq.ft.` : project?.floorPlateDetails || '',
        powerBackupDetails: dgBackup,
        liftDetails: `${elevatorsCount} Elevators`,
        developerStockStatus: project?.developerStockStatus || 'Available',
      },
      mediaList.filter((m) => m.approvedForPublic || m.approvalStatus === 'Approved').length,
      project?.totalUnits || 0
    );
  }, [
    officialName,
    developerName,
    locality,
    reraExempt,
    reraNumber,
    readyToMove,
    expectedPossession,
    assetMix,
    sizeRanges,
    floorPlateSqFt,
    dgBackup,
    elevatorsCount,
    mediaList,
    project,
  ]);

  const loadPrivateVaultContacts = async (projectId: string) => {
    setVaultLoading(true);
    setVaultError(null);
    try {
      const res = await Promise.race([
        tlcApi.getAdminProjectContacts(projectId),
        new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 5000)),
      ]);
      if (!res) {
        setVaultError('Private vault request timed out. Tap Retry.');
        return;
      }
      if (!res.ok || !Array.isArray(res.data?.contacts)) {
        setVaultError(res.message || 'Private contacts unavailable for this project.');
        return;
      }
      setVaultContacts(res.data.contacts);
      setVaultRevision(typeof res.data.revision === 'number' ? res.data.revision : 0);
    } catch {
      setVaultError('Unable to reach Private Developer Contacts vault.');
    } finally {
      setVaultLoading(false);
    }
  };

  // Load developers, assigned reps, and Super Admin Private Contacts Vault (fast 5s timeout, never hangs)
  useEffect(() => {
    if (!isStaff) return;
    let active = true;
    void tlcApi.getAdminDevelopers().then((res) => {
      if (active && res.ok && res.data?.developers) {
        setDevelopers(
          res.data.developers
            .map((row) => row.developer)
            .filter((d) => d.archiveStatus !== 'Archived')
        );
      }
    });
    if (project?.id && !isCreateMode) {
      void tlcApi.listProjectDeveloperReps(project.id).then((res) => {
        if (active && res.ok && res.data?.reps) {
          setAssignedReps(res.data.reps);
        }
      });
      if (isSuperAdmin && !isDeveloperRep) {
        void loadPrivateVaultContacts(project.id);
      }
    }
    return () => {
      active = false;
    };
  }, [isStaff, isSuperAdmin, isDeveloperRep, project?.id, isCreateMode]);

  const handleLocalityChange = (val: string) => {
    setLocality(val);
    if (!zoneManuallySet) {
      const inferred = inferPuneZoneFromLocality(val);
      if (inferred) setZone(inferred);
    }
  };

  const toggleAssetChip = (chip: string) => {
    setAssetMix((prev) => {
      if (prev.includes(chip)) {
        return prev.length > 1 ? prev.filter((c) => c !== chip) : prev;
      }
      return [...prev, chip];
    });
  };

  const matchedDevelopers = useMemo(() => {
    const q = devQuery.trim().toLowerCase();
    if (!q) return developers.slice(0, 8);
    return developers
      .filter((d) => d.name.toLowerCase().includes(q) || (d.group || '').toLowerCase().includes(q))
      .slice(0, 8);
  }, [developers, devQuery]);

  const reraClean = reraNumber.trim().toUpperCase();
  const isReraFormatVerified = !reraExempt && MAHARERA_FORMAT_RE.test(reraClean);

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length) return;
    if (!project?.id && isCreateMode) {
      setError('Save Tab 1 project name & micro-market first, then tap + Add Building Photos.');
      return;
    }
    setUploadingPhotos(true);
    setError(null);
    try {
      const nextItems = [...mediaList];
      for (let idx = 0; idx < files.length; idx++) {
        const file = files[idx];
        const compressed = await compressImageFileToDataUrl(file, 1920, 0.82);
        const isFirstPhoto = nextItems.length === 0 && idx === 0;
        const res = await tlcApi.upsertCentralMedia({
          url: compressed.url,
          sizeBytes: compressed.sizeBytes,
          checksum: compressed.checksum,
          category: 'Building Elevation',
          scope: 'PROJECT',
          projectId: project?.id,
          projectName: officialName.trim() || project?.officialName,
          isCover: isFirstPhoto,
          isProjectCover: isFirstPhoto,
          approvedForPublic: true,
          approvalStatus: 'Approved',
          fileName: file.name,
        });
        if (res.ok && res.data?.item) {
          nextItems.push(res.data.item);
        }
      }
      setMediaList(nextItems);
      setToast(`${files.length} building photo${files.length > 1 ? 's' : ''} compressed & published.`);
    } catch {
      setError('Could not compress or upload one of the selected photos.');
    } finally {
      setUploadingPhotos(false);
    }
  };

  const handleSetCoverPhoto = async (mediaItem: PropertyMediaItem) => {
    const res = await tlcApi.patchCentralMedia(mediaItem.id, {
      isCover: true,
      isProjectCover: true,
    });
    if (res.ok) {
      setMediaList((prev) =>
        prev.map((m) => ({
          ...m,
          isCover: m.id === mediaItem.id,
          isProjectCover: m.id === mediaItem.id,
        }))
      );
      setToast('Project cover photo updated.');
    }
  };

  const handleTagPhotoCategory = async (mediaItem: PropertyMediaItem, category: MediaCategory) => {
    const res = await tlcApi.patchCentralMedia(mediaItem.id, { category });
    if (res.ok && res.data?.item) {
      setMediaList((prev) => prev.map((m) => (m.id === mediaItem.id ? { ...m, category } : m)));
    }
  };

  const handleDeletePhoto = async (mediaId: string) => {
    const res = await tlcApi.deleteCentralMedia(mediaId);
    if (res.ok) {
      setMediaList((prev) => prev.filter((m) => m.id !== mediaId));
    }
  };

  const handlePdfBrochureSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBrochureDocName(file.name);
    setToast(`Attached "${file.name}" to project record.`);
  };

  const handleRevokeRep = async (userId: string) => {
    if (!project?.id) return;
    const res = await tlcApi.revokeProjectDeveloperRep(project.id, userId);
    if (res.ok) {
      setAssignedReps((prev) => prev.filter((r) => r.userId !== userId));
      setToast('Developer Rep access revoked immediately.');
    }
  };

  const handleMergeDuplicate = async () => {
    if (!project?.id || !mergeTargetId || mergeBusy) return;
    setMergeBusy(true);
    setError(null);
    const res = await tlcApi.prepareProjectMerge(
      project.id,
      mergeTargetId,
      'Consolidated duplicate project record from Unified Explore Projects drawer'
    );
    setMergeBusy(false);
    if (!res.ok) {
      setError(res.message || 'Could not merge duplicate project.');
      return;
    }
    setToast('Duplicate project merged cleanly.');
    onClose();
  };

  const handleSaveVaultContacts = async (
    nextContacts: Array<{ name: string; role: string; phone: string }>
  ) => {
    if (!project?.id || vaultSaving) return;
    setVaultSaving(true);
    setVaultError(null);
    const rev = vaultRevision ?? 0;
    const res = await tlcApi.saveAdminProjectContacts(project.id, rev, nextContacts);
    setVaultSaving(false);
    if (!res.ok || !Array.isArray(res.data?.contacts)) {
      setVaultError(res.message || 'Could not save private vault contacts.');
      return;
    }
    setVaultContacts(res.data.contacts);
    setVaultRevision(res.data.revision);
    setToast('Private Builder Vault updated.');
  };

  const handleAddVaultContact = async () => {
    const cleanPhone = newVaultMobile.replace(/\D/g, '').slice(-10);
    if (!newVaultName.trim() || cleanPhone.length !== 10) {
      setVaultError('Enter contact name and valid 10-digit Indian mobile.');
      return;
    }
    const next = [
      ...vaultContacts,
      { name: newVaultName.trim(), role: newVaultRole, phone: cleanPhone },
    ];
    await handleSaveVaultContacts(next);
    setNewVaultName('');
    setNewVaultMobile('');
    setAddingVaultContact(false);
  };

  const handleOneTapInviteContact = async (contact: {
    name: string;
    role: string;
    phone: string;
  }) => {
    if (!project?.id || invitingKey) return;
    const cleanPhone = contact.phone.replace(/\D/g, '').slice(-10);
    const key = `${cleanPhone}:${contact.name}`;
    setInvitingKey(key);
    setError(null);
    try {
      const origin =
        typeof window !== 'undefined' ? window.location.origin : 'https://www.theleasingcompany.in';
      const roleMap: Record<string, string> = {
        Sales: 'Sales Person',
        Leasing: 'Leasing Manager',
        'Sourcing manager': 'Sourcing Manager',
      };
      const designation = roleMap[contact.role] || contact.role || 'Sourcing Manager';
      const res = await tlcApi.createProjectDeveloperRepInvite(project.id, {
        designation,
        repName: contact.name,
        repPhone: cleanPhone || undefined,
        origin,
      });
      if (!res.ok || !res.data?.invite) {
        setError(res.message || 'Could not generate 7-day WhatsApp invite.');
        return;
      }
      setToast(`7-day WhatsApp invite ready for ${contact.name}`);
      if (typeof window !== 'undefined' && res.data.invite.whatsappUrl) {
        window.open(res.data.invite.whatsappUrl, '_blank', 'noopener,noreferrer');
      }
    } finally {
      setInvitingKey(null);
    }
  };

  const handleRestoreDraft = () => {
    if (!pendingDraft?.data) return;
    const d = pendingDraft.data;
    if (typeof d.officialName === 'string') setOfficialName(d.officialName);
    if (typeof d.locality === 'string') setLocality(d.locality);
    if (typeof d.zone === 'string' && PUNE_ZONES.includes(d.zone as PuneZone)) {
      setZone(d.zone as PuneZone);
    }
    if (typeof d.launchDate === 'string') setLaunchDate(d.launchDate);
    if (typeof d.expectedPossession === 'string') setExpectedPossession(d.expectedPossession);
    if (typeof d.totalFloors === 'number') setTotalFloors(d.totalFloors);
    if (typeof d.reraNumber === 'string') setReraNumber(d.reraNumber);
    if (typeof d.mahareraValidityDate === 'string') setMahareraValidityDate(d.mahareraValidityDate);
    if (typeof d.googleMapsLink === 'string') setGoogleMapsLink(d.googleMapsLink);
    setPendingDraft(null);
    setToast('Unsaved draft restored.');
  };

  const handleDismissDraft = () => {
    setPendingDraft(null);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.removeItem(draftStorageKey);
      } catch {
        /* ignore */
      }
    }
  };

  const handleSave = async () => {
    if (saving) return;
    if (!officialName.trim() || !locality.trim()) {
      setActiveTab(1);
      setError('Enter both Project Name and Pune Micro-Market on Tab 1.');
      return;
    }

    setSaving(true);
    setError(null);

    const serializedSizes = serializeAssetSizeRanges(assetMix, sizeRanges);
    const serializedRates = serializeIndicativeRateBands({
      leaseMin,
      leaseMax,
      saleMin,
      saleMax,
      priceOnRequest,
    });
    const constructionStatus = readyToMove ? 'Ready to Move' : 'Under Construction';
    const possessionVal = readyToMove ? 'Ready to Move' : expectedPossession;

    const fullPatch: Record<string, unknown> = {
      zone: zone || inferPuneZoneFromLocality(locality),
      subcategory: serializeAssetMixSubcategory(assetMix),
      constructionStatus,
      launchDate,
      expectedPossession: possessionVal,
      totalFloors,
      configurationsSummary: serializedSizes.configurationsSummary,
      areaRange: serializedSizes.areaRange,
      indicativeLeaseRate: serializedRates.indicativeLeaseRate,
      indicativeSaleRate: serializedRates.indicativeSaleRate,
      priceRange: serializedRates.priceRange,
      buildingGrade,
      numberOfBuildings: towersCount,
      floorPlateDetails: floorPlateSqFt ? `${floorPlateSqFt} sq.ft.` : '',
      loadingPercent: loadingPreset,
      ocStatus,
      fireNocStatus,
      powerBackupDetails: dgBackup === '100%' ? '100% DG Backup' : dgBackup,
      liftDetails: `${elevatorsCount} Elevators`,
      officialUrl: googleMapsLink.trim(),
      mahareraValidityDate: reraExempt ? '' : mahareraValidityDate,
      ...(brochureDocName
        ? {
            overviewDescription: project?.overviewDescription
              ? project.overviewDescription
              : `Brochure on file: ${brochureDocName}`,
          }
        : {}),
    };

    // Identity & Developer fields are sent only by TLC Staff (Developer Reps have scoped non-identity edit rights)
    if (isStaff && !isDeveloperRep) {
      if (isCreateMode || officialName.trim() !== (project?.officialName || '').trim()) {
        fullPatch.officialName = officialName.trim();
        fullPatch.confirmIdentityChange = true;
        fullPatch.identityOverrideReason = 'Updated from 4-Tab Unified Project Editor';
      }
      if (isCreateMode || locality.trim() !== (project?.locality || '').trim()) {
        fullPatch.locality = locality.trim();
        fullPatch.confirmIdentityChange = true;
        fullPatch.identityOverrideReason = 'Updated from 4-Tab Unified Project Editor';
      }
      fullPatch.developerName = developerName.trim();
      if (developerId) fullPatch.developerId = developerId;
      fullPatch.mahareraApplicable = reraExempt ? 'Exempt' : 'Yes';
      if (!reraExempt && (isCreateMode || reraClean !== (project?.reraNumber || '').trim().toUpperCase())) {
        fullPatch.reraNumber = reraClean;
        if (!isCreateMode) {
          fullPatch.confirmIdentityChange = true;
          fullPatch.identityOverrideReason = 'MahaRERA updated from 4-Tab Unified Project Editor';
        }
      }
    }

    try {
      let savedProject: DirectoryProject | null = null;
      if (isCreateMode) {
        const createRes = await tlcApi.createAdminProjectDraft({
          officialName: officialName.trim(),
          locality: locality.trim(),
          developerName: developerName.trim(),
          category: 'Commercial',
          ...fullPatch,
        });
        if (!createRes.ok || !createRes.data?.project) {
          setError(createRes.message || 'Could not create project.');
          setSaving(false);
          return;
        }
        savedProject = createRes.data.project;
        if (isPublicLive && savedProject.id) {
          await tlcApi.transitionProjectPublication(
            savedProject.id,
            'publish',
            'Published directly from Unified Explore Projects 4-Tab Editor'
          );
          savedProject = { ...savedProject, publicationState: 'Published' };
        }
      } else if (project?.id) {
        const updateRes = await tlcApi.updateAdminProject(project.id, fullPatch);
        if (!updateRes.ok || !updateRes.data?.project) {
          setError(updateRes.message || 'Could not save project updates.');
          setSaving(false);
          return;
        }
        savedProject = updateRes.data.project;

        if (isStaff && !isDeveloperRep) {
          const currentlyLive = (project.publicationState || 'Published') === 'Published';
          if (isPublicLive && !currentlyLive) {
            await tlcApi.transitionProjectPublication(
              project.id,
              'publish',
              'Published live on Explore Projects'
            );
            savedProject = { ...savedProject, publicationState: 'Published' };
          } else if (!isPublicLive && currentlyLive) {
            await tlcApi.transitionProjectPublication(
              project.id,
              'unpublish',
              'Hidden to Draft from Explore Projects drawer'
            );
            savedProject = { ...savedProject, publicationState: 'Unpublished' };
          }
        }
      }

      if (savedProject) {
        onSaved(savedProject);
      }
    } catch {
      setError('Network error while saving project. Please retry.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[75] flex justify-end bg-black/55 no-print"
      role="dialog"
      aria-modal="true"
      aria-label={isCreateMode ? 'Add Commercial Project' : `Edit ${project?.officialName || 'Project'}`}
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl h-full bg-white dark:bg-[#14191D] shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Compact Drawer Header (hides internal prj-cp-... IDs) */}
        <div className="px-4 py-3 border-b border-[#E6E3DD] dark:border-[#252C32] flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <Building2 className="w-4 h-4 text-[#E96932] shrink-0" />
              <h2 className="text-sm sm:text-base font-bold text-[#202629] dark:text-[#F5F5F2] truncate">
                {isCreateMode ? 'Add Commercial Project' : officialName || project?.officialName}
              </h2>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                  completenessPreview.missingRequiredFields.length === 0
                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                    : 'bg-[#FFF3ED] text-[#C84E1B] dark:bg-[#2C1D16] dark:text-[#F7A37E]'
                }`}
              >
                {completenessPreview.score}% · {completenessPreview.missingRequiredFields.length === 0 ? 'Ready to publish' : 'Needs details'}
              </span>
            </div>
            <p className="text-[11px] text-[#646D72] dark:text-[#9AA3A8] truncate">
              {[locality || 'Pune', zone].filter(Boolean).join(' · ')}
              {isDeveloperRep ? ' · Scoped Builder Access' : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close project editor"
            className="h-9 w-9 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] inline-flex items-center justify-center hover:bg-[#F4F2EE] dark:hover:bg-[#1F262B] shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Single-line Slim Unsaved Draft Banner */}
        {pendingDraft && (
          <div className="px-3 py-1.5 bg-[#FFF8F5] dark:bg-[#221915] border-b border-[#E96932]/25 flex items-center justify-between gap-2 text-[11px] shrink-0">
            <span className="truncate text-[#7A3B1E] dark:text-[#F4B497] font-medium">
              ⏱ Draft {pendingDraft.savedAt}
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleRestoreDraft}
                className="px-2 py-0.5 rounded bg-[#E96932] text-white font-bold text-[10px]"
              >
                Restore
              </button>
              <button
                type="button"
                aria-label="Dismiss draft"
                onClick={handleDismissDraft}
                className="px-1.5 py-0.5 rounded border border-[#DCD8D0] dark:border-[#3A434A] text-[#646D72] font-bold text-[10px]"
              >
                ✕
              </button>
            </div>
          </div>
        )}

        {/* Sticky 1-Row 4-Tab Bar (fits cleanly on 360px-412px mobile) */}
        <div className="px-2.5 py-1.5 border-b border-[#E6E3DD] dark:border-[#252C32] bg-[#FAF9F6] dark:bg-[#181E23] grid grid-cols-4 gap-1 shrink-0">
          {(
            [
              [1, '1. Core'],
              [2, '2. Sizes & Rates'],
              [3, '3. Specs & RERA'],
              [4, '4. Media & Access'],
            ] as const
          ).map(([tabNum, label]) => {
            const active = activeTab === tabNum;
            return (
              <button
                key={tabNum}
                type="button"
                onClick={() => setActiveTab(tabNum)}
                className={`h-10 px-1 rounded-lg text-[11px] font-bold truncate transition-colors ${
                  active
                    ? 'bg-[#202629] text-white dark:bg-[#F5F5F2] dark:text-[#121619] shadow-sm'
                    : 'text-[#5A6368] dark:text-[#A3ACB2] hover:bg-[#EFECE6] dark:hover:bg-[#222A30]'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        {/* Scrollable Tab Body */}
        <div className="flex-1 overflow-y-auto p-4 pb-28 space-y-4 text-xs">
          {error && (
            <div
              role="alert"
              className="rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 px-3 py-2.5 text-red-700 dark:text-red-300 font-medium"
            >
              {error}
            </div>
          )}
          {toast && (
            <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 px-3 py-2 text-emerald-800 dark:text-emerald-300 font-medium flex items-center justify-between">
              <span>{toast}</span>
              <button type="button" onClick={() => setToast(null)} className="text-[11px] underline">
                Dismiss
              </button>
            </div>
          )}

          {/* TAB 1: 1. CORE */}
          {activeTab === 1 && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">Project Name *</span>
                  <input
                    type="text"
                    disabled={isDeveloperRep && !isCreateMode}
                    value={officialName}
                    onChange={(e) => setOfficialName(e.target.value)}
                    placeholder="e.g. Gera Imperium Alpha"
                    className="w-full h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-3 text-xs text-[#202629] dark:text-[#F5F5F2] disabled:opacity-60"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">Pune Micro-Market *</span>
                  <input
                    type="text"
                    disabled={isDeveloperRep && !isCreateMode}
                    value={locality}
                    onChange={(e) => handleLocalityChange(e.target.value)}
                    placeholder="e.g. Kharadi, Baner, Hinjewadi"
                    className="w-full h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-3 text-xs text-[#202629] dark:text-[#F5F5F2] disabled:opacity-60"
                  />
                </label>
              </div>

              {/* Pune Zone selectable pills */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">Pune Zone</span>
                  {zone && !zoneManuallySet && (
                    <span className="text-[10px] text-[#646D72]">Auto-matched from {locality}</span>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {PUNE_ZONES.map((z) => {
                    const active = zone === z;
                    return (
                      <button
                        key={z}
                        type="button"
                        onClick={() => {
                          setZone(z);
                          setZoneManuallySet(true);
                        }}
                        className={`h-9 px-3 rounded-lg border font-semibold transition-colors ${
                          active
                            ? 'bg-[#202629] text-white border-[#202629] dark:bg-[#F5F5F2] dark:text-[#121619] dark:border-[#F5F5F2]'
                            : 'bg-white dark:bg-[#121619] text-[#4E565B] dark:text-[#C5CCD0] border-[#DCD8D0] dark:border-[#2F373D]'
                        }`}
                      >
                        {z}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Commercial Asset Mix multi-select chips */}
              <div className="space-y-1.5">
                <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                  Commercial Asset Mix
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {PROJECT_ASSET_MIX_CORE.map((chip) => {
                    const active = assetMix.includes(chip);
                    return (
                      <button
                        key={chip}
                        type="button"
                        onClick={() => toggleAssetChip(chip)}
                        className={`h-9 px-3 rounded-lg border font-semibold transition-colors ${
                          active
                            ? 'bg-[#FFF3ED] text-[#C84E1B] border-[#E96932] dark:bg-[#2C1D16] dark:text-[#F7A37E]'
                            : 'bg-white dark:bg-[#121619] text-[#4E565B] dark:text-[#C5CCD0] border-[#DCD8D0] dark:border-[#2F373D]'
                        }`}
                      >
                        {active ? `✓ ${chip}` : chip}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => setShowMoreAssets((v) => !v)}
                    className="h-9 px-2.5 rounded-lg border border-dashed border-[#C7C2B8] dark:border-[#3A434A] text-[#5C6469] dark:text-[#9AA3A8] font-semibold"
                  >
                    {showMoreAssets ? 'Less' : '+ More'}
                  </button>
                </div>
                {showMoreAssets && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {PROJECT_ASSET_MIX_MORE.map((chip) => {
                      const active = assetMix.includes(chip);
                      return (
                        <button
                          key={chip}
                          type="button"
                          onClick={() => toggleAssetChip(chip)}
                          className={`h-9 px-3 rounded-lg border font-semibold transition-colors ${
                            active
                              ? 'bg-[#FFF3ED] text-[#C84E1B] border-[#E96932] dark:bg-[#2C1D16] dark:text-[#F7A37E]'
                              : 'bg-white dark:bg-[#121619] text-[#4E565B] dark:text-[#C5CCD0] border-[#DCD8D0] dark:border-[#2F373D]'
                          }`}
                        >
                          {active ? `✓ ${chip}` : chip}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Timeline & Structure: side-by-side 1-row controls */}
              <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-[#FAF9F6] dark:bg-[#181E23] p-3 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[#202629] dark:text-[#F5F5F2]">
                    Timeline &amp; Structure
                  </span>
                  <button
                    type="button"
                    onClick={() => setReadyToMove((v) => !v)}
                    className={`h-8 px-2.5 rounded-lg border text-[11px] font-semibold transition-colors ${
                      readyToMove
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white dark:bg-[#121619] text-[#4E565B] dark:text-[#C5CCD0] border-[#DCD8D0] dark:border-[#2F373D]'
                    }`}
                  >
                    ✓ Ready to Move
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  <label className="space-y-1">
                    <span className="block text-[11px] font-semibold text-[#202629] dark:text-[#F5F5F2]">
                      Launch Date
                    </span>
                    <input
                      type="month"
                      value={launchDate}
                      onChange={(e) => setLaunchDate(e.target.value)}
                      className="w-full h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-2.5 text-xs text-[#202629] dark:text-[#F5F5F2]"
                    />
                  </label>

                  <label className="space-y-1">
                    <span className="block text-[11px] font-semibold text-[#202629] dark:text-[#F5F5F2]">
                      Expected Possession
                    </span>
                    <input
                      type="date"
                      disabled={readyToMove}
                      value={expectedPossession}
                      onChange={(e) => setExpectedPossession(e.target.value)}
                      className="w-full h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-2.5 text-xs text-[#202629] dark:text-[#F5F5F2] disabled:opacity-50"
                    />
                  </label>

                  <div className="col-span-2 sm:col-span-1">
                    <OneRowStepSelect
                      label="Total Building Floors"
                      value={totalFloors}
                      min={1}
                      max={50}
                      unitSingular="Floor"
                      unitPlural="Floors"
                      onChange={setTotalFloors}
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: 2. SIZES & RATES */}
          {activeTab === 2 && (
            <div className="space-y-4">
              <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-[#FAF9F6] dark:bg-[#181E23] p-3 space-y-2.5">
                <div className="font-bold text-[#202629] dark:text-[#F5F5F2]">
                  Unit Size Range by Asset Type (Carpet sq.ft.)
                </div>
                {assetMix.map((asset) => {
                  const row = sizeRanges[asset] || { min: '', max: '' };
                  return (
                    <div key={asset} className="grid grid-cols-12 items-center gap-2">
                      <span className="col-span-4 font-semibold text-[#202629] dark:text-[#F5F5F2] truncate">
                        {asset}
                      </span>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={row.min}
                        onChange={(e) =>
                          setSizeRanges((prev) => ({
                            ...prev,
                            [asset]: { ...row, min: e.target.value.replace(/[^\d]/g, '') },
                          }))
                        }
                        placeholder="Min sq.ft."
                        className="col-span-4 h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-2.5 text-xs text-[#202629] dark:text-[#F5F5F2]"
                      />
                      <input
                        type="text"
                        inputMode="numeric"
                        value={row.max}
                        onChange={(e) =>
                          setSizeRanges((prev) => ({
                            ...prev,
                            [asset]: { ...row, max: e.target.value.replace(/[^\d]/g, '') },
                          }))
                        }
                        placeholder="Max sq.ft."
                        className="col-span-4 h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-2.5 text-xs text-[#202629] dark:text-[#F5F5F2]"
                      />
                    </div>
                  );
                })}
              </div>

              <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-[#FAF9F6] dark:bg-[#181E23] p-3 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[#202629] dark:text-[#F5F5F2]">
                    Indicative Market Rate Band (₹ / sq.ft.)
                  </span>
                  <button
                    type="button"
                    onClick={() => setPriceOnRequest((v) => !v)}
                    className={`h-8 px-2.5 rounded-lg border text-[11px] font-semibold transition-colors ${
                      priceOnRequest
                        ? 'bg-[#202629] text-white border-[#202629] dark:bg-[#F5F5F2] dark:text-[#121619]'
                        : 'bg-white dark:bg-[#121619] text-[#4E565B] dark:text-[#C5CCD0] border-[#DCD8D0] dark:border-[#2F373D]'
                    }`}
                  >
                    {priceOnRequest ? '✓ Price on Request' : 'Price on Request'}
                  </button>
                </div>

                <div className="space-y-2.5">
                  <div className="space-y-1">
                    <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                      Lease Rent Band (₹/sq.ft./mo)
                    </span>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        inputMode="numeric"
                        disabled={priceOnRequest}
                        value={leaseMin}
                        onChange={(e) => setLeaseMin(e.target.value.replace(/[^\d]/g, ''))}
                        placeholder="Min ₹ / sq.ft."
                        className="h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-3 text-xs text-[#202629] dark:text-[#F5F5F2] disabled:opacity-50"
                      />
                      <input
                        type="text"
                        inputMode="numeric"
                        disabled={priceOnRequest}
                        value={leaseMax}
                        onChange={(e) => setLeaseMax(e.target.value.replace(/[^\d]/g, ''))}
                        placeholder="Max ₹ / sq.ft."
                        className="h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-3 text-xs text-[#202629] dark:text-[#F5F5F2] disabled:opacity-50"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                      Outright Sale Rate (₹/sq.ft.)
                    </span>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        inputMode="numeric"
                        disabled={priceOnRequest}
                        value={saleMin}
                        onChange={(e) => setSaleMin(e.target.value.replace(/[^\d]/g, ''))}
                        placeholder="Min ₹ / sq.ft."
                        className="h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-3 text-xs text-[#202629] dark:text-[#F5F5F2] disabled:opacity-50"
                      />
                      <input
                        type="text"
                        inputMode="numeric"
                        disabled={priceOnRequest}
                        value={saleMax}
                        onChange={(e) => setSaleMax(e.target.value.replace(/[^\d]/g, ''))}
                        placeholder="Max ₹ / sq.ft."
                        className="h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-3 text-xs text-[#202629] dark:text-[#F5F5F2] disabled:opacity-50"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: 3. SPECS & RERA */}
          {activeTab === 3 && (
            <div className="space-y-4">
              {/* Developer Name Autocomplete (hides internal dev-... IDs) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                    Developer / Builder
                  </span>
                  {isStaff && !isDeveloperRep && !developerLocked && (
                    <button
                      type="button"
                      onClick={() => {
                        setAddingNewDeveloper((v) => !v);
                        setDeveloperId('');
                      }}
                      className="text-[11px] font-semibold text-[#E96932]"
                    >
                      {addingNewDeveloper ? 'Search existing' : '+ New Developer'}
                    </button>
                  )}
                </div>

                {developerLocked && developerName ? (
                  <div className="h-11 px-3 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 flex items-center justify-between gap-2">
                    <span className="font-semibold text-emerald-900 dark:text-emerald-200 truncate">
                      ✓ {developerName}
                    </span>
                    {isStaff && !isDeveloperRep && (
                      <button
                        type="button"
                        onClick={() => {
                          setDeveloperLocked(false);
                          setDevQuery(developerName);
                        }}
                        className="text-[11px] font-semibold text-[#646D72] hover:text-[#202629]"
                      >
                        Change ✕
                      </button>
                    )}
                  </div>
                ) : addingNewDeveloper || isDeveloperRep ? (
                  <input
                    type="text"
                    disabled={isDeveloperRep}
                    value={developerName}
                    onChange={(e) => setDeveloperName(e.target.value)}
                    placeholder="Enter developer / builder company name"
                    className="w-full h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-3 text-xs text-[#202629] dark:text-[#F5F5F2]"
                  />
                ) : (
                  <div className="space-y-1.5">
                    <input
                      type="search"
                      value={devQuery}
                      onChange={(e) => {
                        setDevQuery(e.target.value);
                        setDeveloperName(e.target.value);
                      }}
                      placeholder="Search existing builder (e.g. Gera, Panchshil, Amar)…"
                      className="w-full h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-3 text-xs text-[#202629] dark:text-[#F5F5F2]"
                    />
                    {matchedDevelopers.length > 0 && (
                      <div className="max-h-32 overflow-y-auto rounded-lg border border-[#E6E3DD] dark:border-[#272E34] divide-y divide-[#EFECE6] dark:divide-[#232A30]">
                        {matchedDevelopers.map((dev) => (
                          <button
                            key={dev.id}
                            type="button"
                            onClick={() => {
                              setDeveloperName(dev.name);
                              setDeveloperId(dev.id);
                              setDeveloperLocked(true);
                            }}
                            className="w-full px-3 py-2 text-left hover:bg-[#F8F7F4] dark:hover:bg-[#1D2328] flex items-center justify-between"
                          >
                            <span className="font-semibold text-[#202629] dark:text-[#F5F5F2] truncate">
                              {dev.name}
                            </span>
                            <span className="text-[10px] text-[#646D72]">Select</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* MahaRERA Registration Number & Validity Date */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                    MahaRERA Registration
                  </span>
                  <div className="flex items-center gap-1.5">
                    {isReraFormatVerified && (
                      <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 text-[10px] font-bold">
                        ✓ Verified
                      </span>
                    )}
                    {!isDeveloperRep && (
                      <button
                        type="button"
                        onClick={() => setReraExempt((v) => !v)}
                        className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${
                          reraExempt
                            ? 'bg-[#202629] text-white border-[#202629] dark:bg-[#F5F5F2] dark:text-[#121619]'
                            : 'border-[#DCD8D0] dark:border-[#2F373D] text-[#646D72]'
                        }`}
                      >
                        Exempt / Pre-RERA
                      </button>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    disabled={reraExempt || isDeveloperRep}
                    value={reraExempt ? 'Exempt / Pre-RERA' : reraNumber}
                    onChange={(e) => setReraNumber(e.target.value.toUpperCase())}
                    placeholder="e.g. P52100012345"
                    className="w-full h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-3 text-xs font-mono text-[#202629] dark:text-[#F5F5F2] disabled:opacity-60"
                  />
                  <label className="relative flex items-center">
                    <span className="sr-only">RERA Validity Date</span>
                    <input
                      type="date"
                      disabled={reraExempt}
                      value={mahareraValidityDate}
                      onChange={(e) => setMahareraValidityDate(e.target.value)}
                      aria-label="RERA Validity Date"
                      className="w-full h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-3 text-xs text-[#202629] dark:text-[#F5F5F2] disabled:opacity-50"
                    />
                  </label>
                </div>
              </div>

              {/* Side-by-side Building Grade + Towers/Wings */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <span className="block text-[11px] font-semibold text-[#202629] dark:text-[#F5F5F2]">
                    Building Grade
                  </span>
                  <div className="grid grid-cols-3 gap-1.5 h-11">
                    {(['A+', 'A', 'B'] as const).map((g) => {
                      const active = buildingGrade === g;
                      return (
                        <button
                          key={g}
                          type="button"
                          onClick={() => setBuildingGrade(g)}
                          className={`h-full rounded-lg border font-bold transition-colors ${
                            active
                              ? 'bg-[#202629] text-white border-[#202629] dark:bg-[#F5F5F2] dark:text-[#121619]'
                              : 'bg-white dark:bg-[#121619] text-[#4E565B] dark:text-[#C5CCD0] border-[#DCD8D0] dark:border-[#2F373D]'
                          }`}
                        >
                          {g}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <OneRowStepSelect
                  label="Towers / Wings"
                  value={towersCount}
                  min={1}
                  max={15}
                  unitSingular="Tower"
                  unitPlural="Towers"
                  onChange={setTowersCount}
                />
              </div>

              {/* Side-by-side Typical Floor Plate + Standard Loading */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="block text-[11px] font-semibold text-[#202629] dark:text-[#F5F5F2]">
                    Typical Floor Plate (sq.ft.)
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={floorPlateSqFt}
                    onChange={(e) => setFloorPlateSqFt(e.target.value.replace(/[^\d]/g, ''))}
                    placeholder="e.g. 22000"
                    className="w-full h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-3 text-xs text-[#202629] dark:text-[#F5F5F2]"
                  />
                </label>

                <div className="space-y-1">
                  <span className="block text-[11px] font-semibold text-[#202629] dark:text-[#F5F5F2]">
                    Standard Loading %
                  </span>
                  <div className="grid grid-cols-4 gap-1.5 h-11">
                    {(['35%', '40%', '45%', '50%'] as const).map((pct) => {
                      const active = loadingPreset === pct;
                      return (
                        <button
                          key={pct}
                          type="button"
                          onClick={() => setLoadingPreset(pct)}
                          className={`h-full rounded-lg border font-bold text-[11px] transition-colors ${
                            active
                              ? 'bg-[#FFF3ED] text-[#C84E1B] border-[#E96932]'
                              : 'bg-white dark:bg-[#121619] text-[#4E565B] dark:text-[#C5CCD0] border-[#DCD8D0] dark:border-[#2F373D]'
                          }`}
                        >
                          {pct}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* 2x2 Compliance & Infra Grid */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <span className="block text-[11px] font-semibold text-[#202629] dark:text-[#F5F5F2]">
                    OC Status
                  </span>
                  <div className="grid grid-cols-4 gap-1 h-11">
                    {(['Received', 'Part OC', 'Applied', 'Pending'] as const).map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setOcStatus(opt)}
                        className={`h-full rounded-lg border text-[10px] font-bold truncate px-0.5 ${
                          ocStatus === opt
                            ? 'bg-[#202629] text-white border-[#202629] dark:bg-[#F5F5F2] dark:text-[#121619]'
                            : 'bg-white dark:bg-[#121619] text-[#4E565B] dark:text-[#C5CCD0] border-[#DCD8D0] dark:border-[#2F373D]'
                        }`}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1">
                  <span className="block text-[11px] font-semibold text-[#202629] dark:text-[#F5F5F2]">
                    Fire NOC
                  </span>
                  <div className="grid grid-cols-2 gap-1.5 h-11">
                    {(['Yes', 'Pending'] as const).map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setFireNocStatus(opt)}
                        className={`h-full rounded-lg border text-[11px] font-bold ${
                          fireNocStatus === opt
                            ? 'bg-[#202629] text-white border-[#202629] dark:bg-[#F5F5F2] dark:text-[#121619]'
                            : 'bg-white dark:bg-[#121619] text-[#4E565B] dark:text-[#C5CCD0] border-[#DCD8D0] dark:border-[#2F373D]'
                        }`}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1">
                  <span className="block text-[11px] font-semibold text-[#202629] dark:text-[#F5F5F2]">
                    DG Power Backup
                  </span>
                  <div className="grid grid-cols-3 gap-1 h-11">
                    {(['100%', 'Partial', 'None'] as const).map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setDgBackup(opt)}
                        className={`h-full rounded-lg border text-[10px] font-bold ${
                          dgBackup === opt
                            ? 'bg-[#202629] text-white border-[#202629] dark:bg-[#F5F5F2] dark:text-[#121619]'
                            : 'bg-white dark:bg-[#121619] text-[#4E565B] dark:text-[#C5CCD0] border-[#DCD8D0] dark:border-[#2F373D]'
                        }`}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                </div>

                <OneRowStepSelect
                  label="Elevators"
                  value={elevatorsCount}
                  min={1}
                  max={24}
                  unitSingular="Lift"
                  unitPlural="Lifts"
                  onChange={setElevatorsCount}
                />
              </div>

              {/* 1-row Google Maps Pin / Link */}
              <label className="block space-y-1">
                <span className="font-semibold text-[#202629] dark:text-[#F5F5F2] inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-[#E96932]" />
                  Google Maps Pin / Official Location Link
                </span>
                <input
                  type="url"
                  value={googleMapsLink}
                  onChange={(e) => setGoogleMapsLink(e.target.value)}
                  placeholder="https://maps.google.com/..."
                  className="w-full h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-3 text-xs text-[#202629] dark:text-[#F5F5F2]"
                />
              </label>
            </div>
          )}

          {/* TAB 4: 4. MEDIA & REPS */}
          {activeTab === 4 && (
            <div className="space-y-4">
              {/* 1-Tap Auto-Compressed Building Gallery */}
              <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-[#FAF9F6] dark:bg-[#181E23] p-3 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-[#202629] dark:text-[#F5F5F2]">
                      Building Photo Gallery ({mediaList.length})
                    </div>
                    <p className="text-[11px] text-[#646D72]">
                      Auto-compressed (1920px) &amp; published live immediately
                    </p>
                  </div>
                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={(e) => void handlePhotoSelect(e)}
                  />
                  <button
                    type="button"
                    disabled={uploadingPhotos}
                    onClick={() => photoInputRef.current?.click()}
                    className="h-10 px-3 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-white font-semibold inline-flex items-center gap-1.5 shrink-0 disabled:opacity-60"
                  >
                    {uploadingPhotos ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Camera className="w-3.5 h-3.5" />
                    )}
                    <span>{uploadingPhotos ? 'Uploading…' : '+ Add Photos'}</span>
                  </button>
                </div>

                {mediaList.length > 0 && (
                  <div className="grid grid-cols-2 gap-2.5">
                    {mediaList.map((item) => {
                      const isCover = Boolean(item.isProjectCover || item.isCover);
                      return (
                        <div
                          key={item.id}
                          className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#121619] overflow-hidden"
                        >
                          <div className="relative aspect-video bg-[#EFECE6] dark:bg-[#1E2429]">
                            <img
                              src={item.url}
                              alt={item.caption || 'Project photo'}
                              className="w-full h-full object-cover"
                            />
                            <button
                              type="button"
                              onClick={() => void handleSetCoverPhoto(item)}
                              className={`absolute top-1.5 left-1.5 px-2 py-0.5 rounded text-[10px] font-bold inline-flex items-center gap-1 ${
                                isCover
                                  ? 'bg-[#E96932] text-white'
                                  : 'bg-black/65 text-white hover:bg-black/80'
                              }`}
                            >
                              <Star className="w-2.5 h-2.5 fill-current" />
                              {isCover ? 'Cover' : 'Set Cover'}
                            </button>
                            <button
                              type="button"
                              aria-label="Remove photo"
                              onClick={() => void handleDeletePhoto(item.id)}
                              className="absolute top-1.5 right-1.5 h-6 w-6 rounded bg-black/65 text-white inline-flex items-center justify-center hover:bg-red-600"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                          <div className="p-1.5 flex flex-wrap gap-1">
                            {QUICK_PHOTO_TAGS.map((t) => {
                              const active = item.category === t.category;
                              return (
                                <button
                                  key={t.label}
                                  type="button"
                                  onClick={() => void handleTagPhotoCategory(item, t.category)}
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                    active
                                      ? 'bg-[#202629] text-white dark:bg-[#F5F5F2] dark:text-[#121619]'
                                      : 'bg-[#F4F2EE] dark:bg-[#1E2429] text-[#5C6469] dark:text-[#A3ACB2]'
                                  }`}
                                >
                                  {t.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Super Admin Only: Discovered Wikimedia Photo Candidates (Needs Review) */}
              {isSuperAdmin && !isDeveloperRep && imageCandidates.length > 0 && (
                <div className="rounded-xl border border-[#E96932]/40 bg-[#FFF8F4] dark:bg-[#221914] p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-xs text-[#202629] dark:text-[#F5F5F2]">
                      Discovered Photo Candidates ({imageCandidates.length} needs review)
                    </span>
                    <span className="text-[10px] font-semibold text-[#C84E1B] dark:text-[#F48A5D]">
                      Wikimedia Commons
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {imageCandidates.map((cand) => (
                      <div
                        key={cand.id}
                        className="rounded-lg border border-[#E6E3DD] dark:border-[#2F373D] bg-white dark:bg-[#121619] overflow-hidden flex flex-col"
                      >
                        <div className="aspect-[16/9] bg-[#F4F2EE] dark:bg-[#1C2227] overflow-hidden">
                          <img
                            src={cand.source_url}
                            alt={cand.title || 'Discovered candidate'}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="p-2 space-y-1.5">
                          <div className="text-[11px] font-semibold text-[#202629] dark:text-[#F5F5F2] truncate">
                            {cand.title || 'Wikimedia Candidate'}
                          </div>
                          <div className="text-[10px] text-[#646D72] dark:text-[#9AA3A8] truncate">
                            License: {cand.license || 'Wikimedia Commons'}
                          </div>
                          <div className="flex items-center gap-1.5 pt-0.5">
                            <button
                              type="button"
                              disabled={reviewingCandidateId === cand.id}
                              onClick={() => void handleReviewImageCandidate(cand.id, 'approve_cover')}
                              className="flex-1 h-8 px-2 rounded-lg bg-[#E96932] hover:bg-[#D95C25] text-[#121619] text-[11px] font-bold whitespace-nowrap disabled:opacity-50"
                            >
                              Approve as Cover
                            </button>
                            <button
                              type="button"
                              disabled={reviewingCandidateId === cand.id}
                              onClick={() => void handleReviewImageCandidate(cand.id, 'reject')}
                              className="h-8 px-2.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-[11px] font-semibold text-[#525A5F] dark:text-[#C5CCD0] hover:bg-[#F4F2EE] dark:hover:bg-[#1E2429] disabled:opacity-50"
                            >
                              Reject
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Single-row Project Brochure & Master Floor Plan (PDF) */}
              <div className="h-12 px-3 rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#121619] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <FileText className="w-4 h-4 text-[#E96932] shrink-0" />
                  <div className="min-w-0">
                    <div className="font-semibold text-[#202629] dark:text-[#F5F5F2] truncate">
                      {brochureDocName || 'Project Brochure & Master Floor Plan (PDF)'}
                    </div>
                  </div>
                </div>
                <input
                  ref={pdfInputRef}
                  type="file"
                  accept="application/pdf"
                  className="hidden"
                  onChange={handlePdfBrochureSelect}
                />
                <button
                  type="button"
                  onClick={() => pdfInputRef.current?.click()}
                  className="h-8 px-2.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-semibold text-[11px] shrink-0 hover:bg-[#F4F2EE] dark:hover:bg-[#1E2429]"
                >
                  {brochureDocName ? 'Replace PDF' : 'Upload PDF'}
                </button>
              </div>

              {/* 1-Row TLC Shorts Vertical Video Hook */}
              <div className="h-12 px-3 rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#121619] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Film className="w-4 h-4 text-[#E96932] shrink-0" />
                  <span className="font-semibold text-[#202629] dark:text-[#F5F5F2] truncate">
                    TLC Shorts Vertical Video Reel
                  </span>
                </div>
                <a
                  href="/shorts"
                  onClick={(e) => {
                    e.preventDefault();
                    onClose();
                    window.history.pushState({}, '', '/shorts');
                    window.dispatchEvent(new PopStateEvent('popstate'));
                  }}
                  className="h-8 px-2.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-semibold text-[11px] inline-flex items-center shrink-0 hover:bg-[#F4F2EE] dark:hover:bg-[#1E2429]"
                >
                  Open Shorts →
                </a>
              </div>

              {/* Super Admin Only: Private Developer & Builder Contacts Vault (never rendered for Developer Reps) */}
              {isSuperAdmin && !isDeveloperRep && !isCreateMode && project && (
                <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#121619] p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 font-bold text-[#202629] dark:text-[#F5F5F2]">
                        <Lock className="w-3.5 h-3.5 text-[#E96932] shrink-0" />
                        <span className="truncate">Private Developer &amp; Builder Contacts</span>
                      </div>
                      <p className="text-[11px] text-[#646D72]">
                        Super Admin Vault · Never exposed on public or broker views
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void loadPrivateVaultContacts(project.id)}
                        aria-label="Reload private contacts"
                        className="h-8 w-8 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] inline-flex items-center justify-center hover:bg-[#F4F2EE] dark:hover:bg-[#1E2429]"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${vaultLoading ? 'animate-spin' : ''}`} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setAddingVaultContact((v) => !v)}
                        className="h-8 px-2.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-[11px] font-semibold inline-flex items-center gap-1"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Add Vault Contact</span>
                      </button>
                    </div>
                  </div>

                  {vaultError && (
                    <div className="rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 px-3 py-2 text-[11px] text-amber-900 dark:text-amber-200 flex items-center justify-between gap-2">
                      <span>{vaultError}</span>
                      <button
                        type="button"
                        onClick={() => void loadPrivateVaultContacts(project.id)}
                        className="font-bold underline shrink-0"
                      >
                        Retry
                      </button>
                    </div>
                  )}

                  {addingVaultContact && (
                    <div className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-[#FAF9F6] dark:bg-[#181E23] p-2.5 space-y-2">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <input
                          type="text"
                          value={newVaultName}
                          onChange={(e) => setNewVaultName(e.target.value)}
                          placeholder="Contact Name"
                          className="h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-2.5 text-xs"
                        />
                        <select
                          value={newVaultRole}
                          onChange={(e) => setNewVaultRole(e.target.value)}
                          className="h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-2 text-xs"
                        >
                          {['Sales', 'Leasing', 'Sourcing manager', 'Other'].map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                        </select>
                        <input
                          type="tel"
                          inputMode="numeric"
                          maxLength={10}
                          value={newVaultMobile}
                          onChange={(e) => setNewVaultMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
                          placeholder="10-digit mobile"
                          className="h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-2.5 text-xs font-mono"
                        />
                      </div>
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setAddingVaultContact(false)}
                          className="h-8 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-[11px] font-semibold"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={vaultSaving}
                          onClick={() => void handleAddVaultContact()}
                          className="h-8 px-3 rounded-lg bg-[#202629] text-white text-[11px] font-bold disabled:opacity-50"
                        >
                          {vaultSaving ? 'Saving…' : 'Save Contact'}
                        </button>
                      </div>
                    </div>
                  )}

                  {vaultLoading ? (
                    <div className="py-2 text-[11px] text-[#646D72] flex items-center gap-1.5">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Checking private builder vault…</span>
                    </div>
                  ) : vaultContacts.length === 0 ? (
                    <p className="text-[11px] text-[#646D72]">
                      No private builder contacts saved yet. Add a contact to enable 1-tap WhatsApp onboarding.
                    </p>
                  ) : (
                    <div className="divide-y divide-[#EFECE6] dark:divide-[#232A30] rounded-lg border border-[#E6E3DD] dark:border-[#272E34]">
                      {vaultContacts.map((vc, idx) => {
                        const inviteKey = `${vc.phone.replace(/\D/g, '').slice(-10)}:${vc.name}`;
                        const isInviting = invitingKey === inviteKey;
                        return (
                          <div
                            key={`${vc.phone}-${idx}`}
                            className="px-3 py-2 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <span className="font-semibold text-[#202629] dark:text-[#F5F5F2] truncate">
                                {vc.name}
                              </span>
                              <span className="text-[11px] text-[#646D72] ml-1.5">
                                · {vc.role} · <span className="font-mono">+91 {vc.phone.replace(/\D/g, '').slice(-10)}</span>
                              </span>
                            </div>
                            <button
                              type="button"
                              disabled={isInviting}
                              onClick={() => void handleOneTapInviteContact(vc)}
                              className="h-8 px-2.5 rounded-lg bg-[#157A3D] hover:bg-[#116631] text-white text-[11px] font-bold inline-flex items-center gap-1 shrink-0 disabled:opacity-60"
                            >
                              <WhatsAppIcon className="w-3 h-3" />
                              <span>{isInviting ? 'Sending…' : '📲 Invite'}</span>
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Staff-only: Unified Assigned Developer Accounts + Visibility & Governance */}
              {isStaff && !isDeveloperRep && !isCreateMode && project && (
                <>
                  <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-[#FAF9F6] dark:bg-[#181E23] p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="font-bold text-[#202629] dark:text-[#F5F5F2]">
                          Assigned Developer Accounts ({assignedReps.length})
                        </div>
                        <p className="text-[11px] text-[#646D72]">
                          Assigned reps can propose specification &amp; stock updates for TLC approval (never direct auto-publish).
                        </p>
                      </div>
                      {onOpenInviteRep && (
                        <button
                          type="button"
                          onClick={() => onOpenInviteRep(project)}
                          className="h-9 px-3 rounded-lg bg-[#157A3D] hover:bg-[#116631] text-white font-semibold inline-flex items-center gap-1.5 shrink-0"
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          <span>+ Invite New via WhatsApp</span>
                        </button>
                      )}
                    </div>

                    {assignedReps.length > 0 && (
                      <div className="divide-y divide-[#E6E3DD] dark:divide-[#272E34] rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#121619]">
                        {assignedReps.map((rep) => (
                          <div
                            key={rep.userId}
                            className="px-3 py-2 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="font-semibold text-[#202629] dark:text-[#F5F5F2] truncate">
                                  {rep.name}
                                </span>
                                <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 text-[10px] font-bold">
                                  {rep.status || 'Active'}
                                </span>
                              </div>
                              <div className="text-[11px] text-[#646D72] truncate">
                                {rep.designation}
                                {rep.mobile ? ` · +91 ${rep.mobile}` : ''}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {rep.mobile && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleOneTapInviteContact({
                                      name: rep.name,
                                      role: rep.designation,
                                      phone: rep.mobile,
                                    })
                                  }
                                  className="h-7 px-2 rounded border border-[#157A3D]/40 text-[#157A3D] dark:text-[#4ADE80] text-[11px] font-semibold hover:bg-[#157A3D]/10"
                                >
                                  Resend WA
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => void handleRevokeRep(rep.userId)}
                                className="h-7 px-2 rounded border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 text-[11px] font-semibold hover:bg-red-50 dark:hover:bg-red-950/40"
                              >
                                ✕ Revoke
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Visibility & Governance */}
                  <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#121619] p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <div className="font-bold text-[#202629] dark:text-[#F5F5F2]">
                          Public on Explore Projects (Live)
                        </div>
                        <p className="text-[11px] text-[#646D72]">
                          Turn off to hide as an internal Draft
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={isPublicLive}
                        onClick={() => setIsPublicLive((v) => !v)}
                        className={`h-7 w-12 rounded-full transition-colors p-0.5 flex items-center ${
                          isPublicLive ? 'bg-emerald-600 justify-end' : 'bg-[#C9C4BA] justify-start'
                        }`}
                      >
                        <span className="h-6 w-6 rounded-full bg-white shadow" />
                      </button>
                    </div>

                    <div className="pt-1 border-t border-[#EFECE6] dark:border-[#232A30]">
                      <button
                        type="button"
                        onClick={() => setShowMergeBox((v) => !v)}
                        className="text-[11px] font-semibold text-[#646D72] hover:text-[#202629] dark:hover:text-[#F5F5F2] inline-flex items-center gap-1"
                      >
                        <GitMerge className="w-3.5 h-3.5" />
                        <span>Merge Duplicate into Another Project…</span>
                      </button>
                      {showMergeBox && (
                        <div className="mt-2 flex gap-2">
                          <select
                            value={mergeTargetId}
                            onChange={(e) => setMergeTargetId(e.target.value)}
                            className="flex-1 h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#181E23] px-2 text-xs"
                          >
                            <option value="">Select primary canonical project…</option>
                            {allProjects
                              .filter((p) => p.id !== project.id && !p.mergedIntoProjectId)
                              .slice(0, 150)
                              .map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.officialName} ({p.locality})
                                </option>
                              ))}
                          </select>
                          <button
                            type="button"
                            disabled={!mergeTargetId || mergeBusy}
                            onClick={() => void handleMergeDuplicate()}
                            className="h-10 px-3 rounded-lg bg-[#202629] text-white font-semibold disabled:opacity-50"
                          >
                            {mergeBusy ? 'Merging…' : 'Merge'}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        {/* Single Slim Sticky Footer */}
        <div className="px-4 py-3 border-t border-[#E6E3DD] dark:border-[#252C32] bg-white dark:bg-[#14191D] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1.5">
            {activeTab > 1 && (
              <button
                type="button"
                onClick={() => setActiveTab((t) => (t - 1) as DrawerTabId)}
                className="h-11 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-semibold text-xs hover:bg-[#F4F2EE] dark:hover:bg-[#1F262B]"
              >
                ← Back
              </button>
            )}
            {activeTab < 4 && (
              <button
                type="button"
                onClick={() => setActiveTab((t) => (t + 1) as DrawerTabId)}
                className="h-11 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-semibold text-xs hover:bg-[#F4F2EE] dark:hover:bg-[#1F262B]"
              >
                Next →
              </button>
            )}
          </div>

          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="h-11 px-5 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-white font-bold text-xs inline-flex items-center justify-center gap-2 disabled:opacity-60"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
            <span>{saving ? 'Saving…' : isCreateMode ? 'Create Project' : 'Save Project'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export default ProjectFourTabEditDrawer;
