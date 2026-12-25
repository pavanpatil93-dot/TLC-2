import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  FileText,
  Film,
  GitMerge,
  Loader2,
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
import { WhatsAppIcon } from './WhatsAppIcon';
import {
  PUNE_ZONES,
  PROJECT_ASSET_MIX_CORE,
  PROJECT_ASSET_MIX_MORE,
  buildDeveloperRepInviteWhatsAppUrl,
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
  const [reraValidityDate, setReraValidityDate] = useState(() => {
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

  // Tab 4: Media, Builder Vault & Reps
  const [mediaList, setMediaList] = useState<PropertyMediaItem[]>(existingMedia);
  const [uploadingPhotos, setUploadingPhotos] = useState(false);
  const [brochureDocName, setBrochureDocName] = useState<string>(() => {
    const doc = existingMedia.find((m) => m.category === 'Floor Plan' && m.caption?.includes('Brochure'));
    return doc?.fileName || doc?.caption || '';
  });
  const [vaultContacts, setVaultContacts] = useState<
    Array<{ name: string; phone: string; role: string; source: 'vault' | 'directory' }>
  >([]);
  const [vaultStatus, setVaultStatus] = useState<'idle' | 'loading' | 'ready' | 'timeout' | 'error'>('idle');
  const [vaultError, setVaultError] = useState<string | null>(null);
  const [vaultReloadTick, setVaultReloadTick] = useState(0);
  const [invitingKey, setInvitingKey] = useState<string | null>(null);
  const [assignedReps, setAssignedReps] = useState<
    Array<{ userId: string; name: string; mobile: string; designation: string }>
  >([]);
  const [isPublicLive, setIsPublicLive] = useState<boolean>(() => {
    if (isCreateMode) return true;
    const state = project?.publicationState || 'Published';
    return state === 'Published';
  });
  const [showMergeBox, setShowMergeBox] = useState(false);
  const [mergeTargetId, setMergeTargetId] = useState('');
  const [mergeBusy, setMergeBusy] = useState(false);

  // Compact 1-line unsaved draft strip (localStorage-backed per project)
  const draftStorageKey = `tlc_proj4_draft_${isCreateMode ? 'new' : project?.id || 'unknown'}`;
  const [pendingDraft, setPendingDraft] = useState<{
    savedAt: string;
    officialName: string;
    locality: string;
    zone: PuneZone | '';
    assetMix: string[];
    launchDate: string;
    expectedPossession: string;
    readyToMove: boolean;
    totalFloors: number;
    reraNumber: string;
    reraValidityDate: string;
  } | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      const raw = window.localStorage.getItem(draftStorageKey);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed.savedAt === 'string' ? parsed : null;
    } catch {
      return null;
    }
  });

  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const pdfInputRef = useRef<HTMLInputElement | null>(null);

  const loadVaultContactsFast = async (signalCancelled: () => boolean) => {
    if (!isStaff || !project?.id || isCreateMode) return;
    setVaultStatus('loading');
    setVaultError(null);

    const timeoutPromise = new Promise<'TIMEOUT'>((resolve) => {
      window.setTimeout(() => resolve('TIMEOUT'), 6000);
    });

    try {
      const fetchPromise = Promise.allSettled([
        tlcApi.getAdminProjectContacts(project.id),
        tlcApi.searchDeveloperRepDirectory({
          projectId: project.id,
          developerName: project.developerName,
          limit: 12,
        }),
      ]);

      const race = await Promise.race([fetchPromise, timeoutPromise]);
      if (signalCancelled()) return;

      if (race === 'TIMEOUT') {
        setVaultStatus('timeout');
        setVaultError('Contact lookup timed out. Tap Retry or invite a new rep below.');
        return;
      }

      const [vaultRes, dirRes] = race;
      const dedup = new Map<string, { name: string; phone: string; role: string; source: 'vault' | 'directory' }>();

      if (vaultRes.status === 'fulfilled' && vaultRes.value.ok && Array.isArray(vaultRes.value.data?.contacts)) {
        for (const c of vaultRes.value.data.contacts) {
          const digits = String(c.phone || '').replace(/\D/g, '').slice(-10);
          if (!c.name?.trim() && digits.length !== 10) continue;
          const key = digits || c.name.trim().toLowerCase();
          dedup.set(key, {
            name: c.name?.trim() || 'Builder Contact',
            phone: digits,
            role: c.role?.trim() || 'Sales',
            source: 'vault',
          });
        }
      }

      if (dirRes.status === 'fulfilled' && dirRes.value.ok && Array.isArray(dirRes.value.data?.items)) {
        for (const item of dirRes.value.data.items) {
          if (!item.matchedProjectDeveloper) continue;
          const digits = String(item.mobile || '').replace(/\D/g, '').slice(-10);
          const key = digits || item.name.trim().toLowerCase();
          if (!dedup.has(key)) {
            dedup.set(key, {
              name: item.name?.trim() || 'Builder Rep',
              phone: digits,
              role: item.designation?.trim() || 'Sourcing Manager',
              source: 'directory',
            });
          }
        }
      }

      setVaultContacts(Array.from(dedup.values()));
      setVaultStatus('ready');
    } catch {
      if (signalCancelled()) return;
      setVaultStatus('error');
      setVaultError('Private contacts unavailable right now. Retry or invite directly.');
    }
  };

  // Load developers for autocomplete + assigned reps + fast Builder Vault contacts for Tab 4 (Staff only)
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
    }
    return () => {
      active = false;
    };
  }, [isStaff, project?.id, isCreateMode]);

  useEffect(() => {
    if (!isStaff || isDeveloperRep || !project?.id || isCreateMode || activeTab !== 4) return;
    if (vaultStatus === 'ready' && vaultReloadTick === 0) return;
    let cancelled = false;
    void loadVaultContactsFast(() => cancelled);
    return () => {
      cancelled = true;
    };
  }, [isStaff, isDeveloperRep, project?.id, isCreateMode, activeTab, vaultReloadTick]);

  // Persist compact draft on meaningful edits
  const isDirtyRef = useRef(false);
  useEffect(() => {
    if (!isDirtyRef.current) {
      isDirtyRef.current = true;
      return;
    }
    if (typeof window === 'undefined') return;
    const timer = window.setTimeout(() => {
      try {
        window.localStorage.setItem(
          draftStorageKey,
          JSON.stringify({
            savedAt: new Date().toISOString().slice(5, 16).replace('T', ' '),
            officialName,
            locality,
            zone,
            assetMix,
            launchDate,
            expectedPossession,
            readyToMove,
            totalFloors,
            reraNumber,
            reraValidityDate,
          })
        );
      } catch {
        // Ignore storage quota restrictions
      }
    }, 500);
    return () => window.clearTimeout(timer);
  }, [draftStorageKey, officialName, locality, zone, assetMix, launchDate, expectedPossession, readyToMove, totalFloors, reraNumber, reraValidityDate]);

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

  const handleQuickWhatsAppInvite = async (target: {
    key: string;
    name: string;
    phone: string;
    designation: string;
  }) => {
    if (!project?.id || invitingKey) return;
    const cleanDigits = target.phone.replace(/\D/g, '').slice(-10);
    setInvitingKey(target.key);
    setError(null);
    try {
      const origin =
        typeof window !== 'undefined' ? window.location.origin : 'https://www.theleasingcompany.in';
      const res = await tlcApi.createProjectDeveloperRepInvite(project.id, {
        designation: target.designation || 'Sourcing Manager',
        repName: target.name || undefined,
        repPhone: cleanDigits.length === 10 ? cleanDigits : undefined,
        origin,
      });
      if (res.ok && res.data?.invite?.whatsappUrl) {
        window.open(res.data.invite.whatsappUrl, '_blank', 'noopener,noreferrer');
        setToast(`WhatsApp invite ready for ${target.name}.`);
        return;
      }
      if (onOpenInviteRep) {
        onOpenInviteRep(project);
      } else {
        setError(res.message || 'Could not generate WhatsApp invite link.');
      }
    } catch {
      const fallbackUrl = buildDeveloperRepInviteWhatsAppUrl({
        projectName: project.officialName,
        inviteUrl: `${typeof window !== 'undefined' ? window.location.origin : 'https://www.theleasingcompany.in'}/projects`,
        designation: target.designation,
        repName: target.name,
        phone: cleanDigits.length === 10 ? `91${cleanDigits}` : undefined,
      });
      window.open(fallbackUrl, '_blank', 'noopener,noreferrer');
    } finally {
      setInvitingKey(null);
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
      mahareraValidityDate: reraExempt ? '' : reraValidityDate,
      ocStatus,
      fireNocStatus,
      powerBackupDetails: dgBackup === '100%' ? '100% DG Backup' : dgBackup,
      liftDetails: `${elevatorsCount} Elevators`,
      officialUrl: googleMapsLink.trim(),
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
        try {
          window.localStorage.removeItem(draftStorageKey);
        } catch {
          /* ignore */
        }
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
            <div className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-[#E96932] shrink-0" />
              <h2 className="text-sm sm:text-base font-bold text-[#202629] dark:text-[#F5F5F2] truncate">
                {isCreateMode ? 'Add Commercial Project' : officialName || project?.officialName}
              </h2>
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

        {/* Sticky 1-Row 4-Tab Bar (unclipped on 360px mobile) */}
        <div className="px-2 py-1.5 border-b border-[#E6E3DD] dark:border-[#252C32] bg-[#FAF9F6] dark:bg-[#181E23] flex items-center gap-1 overflow-x-auto [scrollbar-width:none] shrink-0">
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
                className={`h-9 flex-1 min-w-fit px-2 rounded-lg text-[10.5px] sm:text-[11px] font-bold whitespace-nowrap transition-colors ${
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
          {/* Compact 1-line Unsaved Draft Strip */}
          {pendingDraft && (
            <div
              role="status"
              className="h-9 px-2.5 rounded-lg border border-[#E96932]/45 bg-[#FFF5EF] dark:bg-[#2A1D16] flex items-center justify-between gap-2 text-[11px]"
            >
              <span className="inline-flex items-center gap-1.5 text-[#7A3415] dark:text-[#F7A37E] font-medium truncate">
                <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">Draft {pendingDraft.savedAt}</span>
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    if (pendingDraft.officialName) setOfficialName(pendingDraft.officialName);
                    if (pendingDraft.locality) setLocality(pendingDraft.locality);
                    if (pendingDraft.zone) setZone(pendingDraft.zone);
                    if (Array.isArray(pendingDraft.assetMix) && pendingDraft.assetMix.length > 0) {
                      setAssetMix(pendingDraft.assetMix);
                    }
                    if (pendingDraft.launchDate) setLaunchDate(pendingDraft.launchDate);
                    if (pendingDraft.expectedPossession) setExpectedPossession(pendingDraft.expectedPossession);
                    setReadyToMove(Boolean(pendingDraft.readyToMove));
                    if (pendingDraft.totalFloors) setTotalFloors(pendingDraft.totalFloors);
                    if (pendingDraft.reraNumber) setReraNumber(pendingDraft.reraNumber);
                    if (pendingDraft.reraValidityDate) setReraValidityDate(pendingDraft.reraValidityDate);
                    setPendingDraft(null);
                  }}
                  className="h-6 px-2 rounded bg-[#E96932] text-white font-bold text-[10px]"
                >
                  Restore
                </button>
                <button
                  type="button"
                  aria-label="Dismiss saved draft"
                  onClick={() => {
                    try {
                      window.localStorage.removeItem(draftStorageKey);
                    } catch {
                      /* ignore */
                    }
                    setPendingDraft(null);
                  }}
                  className="h-6 w-6 rounded border border-[#E96932]/35 text-[#7A3415] dark:text-[#F7A37E] inline-flex items-center justify-center font-bold"
                >
                  ✕
                </button>
              </div>
            </div>
          )}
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

              {/* MahaRERA Registration Number + Validity Date */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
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
                      <div
                        role="group"
                        aria-label="MahaRERA applicability"
                        className="inline-flex rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] overflow-hidden text-[10px] font-bold"
                      >
                        <button
                          type="button"
                          aria-pressed={!reraExempt}
                          onClick={() => setReraExempt(false)}
                          className={`h-7 px-2.5 transition-colors ${
                            !reraExempt
                              ? 'bg-[#202629] text-white dark:bg-[#F5F5F2] dark:text-[#121619]'
                              : 'bg-white dark:bg-[#121619] text-[#646D72]'
                          }`}
                        >
                          RERA Registered
                        </button>
                        <button
                          type="button"
                          aria-pressed={reraExempt}
                          onClick={() => setReraExempt(true)}
                          className={`h-7 px-2.5 border-l border-[#DCD8D0] dark:border-[#2F373D] transition-colors ${
                            reraExempt
                              ? 'bg-[#202629] text-white dark:bg-[#F5F5F2] dark:text-[#121619]'
                              : 'bg-white dark:bg-[#121619] text-[#646D72]'
                          }`}
                        >
                          Exempt
                        </button>
                      </div>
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
                    aria-label="MahaRERA Registration Number"
                    className="w-full h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-3 text-xs font-mono text-[#202629] dark:text-[#F5F5F2] disabled:opacity-60"
                  />
                  <label className="relative flex items-center h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-2.5 gap-2">
                    <span className="text-[10px] font-semibold text-[#646D72] dark:text-[#9AA3A8] whitespace-nowrap shrink-0">
                      Valid Till
                    </span>
                    <input
                      type="date"
                      disabled={reraExempt || isDeveloperRep}
                      value={reraExempt ? '' : reraValidityDate}
                      onChange={(e) => setReraValidityDate(e.target.value)}
                      aria-label="RERA Validity Date"
                      className="flex-1 min-w-0 h-full bg-transparent text-xs text-[#202629] dark:text-[#F5F5F2] focus:outline-none disabled:opacity-50"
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
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                        className={`h-full rounded-lg border text-[10px] font-bold whitespace-nowrap px-1 ${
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

              {/* Staff-only: Builder Contacts Vault, Assigned Developer Accounts + Visibility & Governance */}
              {isStaff && !isDeveloperRep && !isCreateMode && project && (
                <>
                  {/* Private Developer & Builder Contacts (Fast query + timeout/empty state + 1-tap green Invite) */}
                  <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-[#FAF9F6] dark:bg-[#181E23] p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-bold text-[#202629] dark:text-[#F5F5F2]">
                          Private Developer &amp; Builder Contacts
                          {vaultStatus === 'ready' ? ` (${vaultContacts.length})` : ''}
                        </div>
                        <p className="text-[11px] text-[#646D72] truncate">
                          TLC Staff-only vault · 1-tap WhatsApp invite per contact
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setVaultReloadTick((n) => n + 1)}
                        disabled={vaultStatus === 'loading'}
                        aria-label="Refresh builder contacts"
                        className="h-8 px-2.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 disabled:opacity-50"
                      >
                        <RefreshCw className={`w-3 h-3 ${vaultStatus === 'loading' ? 'animate-spin' : ''}`} />
                        <span>{vaultStatus === 'timeout' || vaultStatus === 'error' ? 'Retry' : 'Refresh'}</span>
                      </button>
                    </div>

                    {vaultStatus === 'loading' ? (
                      <div className="py-2.5 px-3 rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#121619] flex items-center gap-2 text-[#646D72]">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#E96932]" />
                        <span>Checking builder contacts (max 6s)…</span>
                      </div>
                    ) : vaultStatus === 'timeout' || vaultStatus === 'error' ? (
                      <div className="py-2.5 px-3 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 flex items-center justify-between gap-2">
                        <span>{vaultError || 'Contacts unavailable right now.'}</span>
                        <button
                          type="button"
                          onClick={() => setVaultReloadTick((n) => n + 1)}
                          className="font-bold underline shrink-0"
                        >
                          Retry
                        </button>
                      </div>
                    ) : vaultContacts.length === 0 ? (
                      <div className="py-2.5 px-3 rounded-lg border border-dashed border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] text-[#646D72]">
                        No private builder contacts saved yet. Use <strong className="text-[#202629] dark:text-[#F5F5F2]">+ Invite New via WhatsApp</strong> below.
                      </div>
                    ) : (
                      <div className="divide-y divide-[#E6E3DD] dark:divide-[#272E34] rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#121619]">
                        {vaultContacts.map((c, idx) => {
                          const key = `vault-${c.phone || idx}`;
                          const isBusy = invitingKey === key;
                          return (
                            <div
                              key={key}
                              className="px-3 py-2 flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <div className="font-semibold text-[#202629] dark:text-[#F5F5F2] truncate">
                                  {c.name}
                                </div>
                                <div className="text-[11px] text-[#646D72] truncate">
                                  {c.role}
                                  {c.phone ? ` · +91 ${c.phone}` : ''}
                                </div>
                              </div>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  void handleQuickWhatsAppInvite({
                                    key,
                                    name: c.name,
                                    phone: c.phone,
                                    designation: c.role,
                                  })
                                }
                                className="h-8 px-2.5 rounded-lg bg-[#157A3D] hover:bg-[#116631] text-white text-[11px] font-bold inline-flex items-center gap-1 shrink-0 disabled:opacity-60"
                              >
                                <WhatsAppIcon className="w-3.5 h-3.5" />
                                <span>{isBusy ? 'Sending…' : 'Invite'}</span>
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Unified Assigned Developer Accounts Card */}
                  <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-[#FAF9F6] dark:bg-[#181E23] p-3 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-bold text-[#202629] dark:text-[#F5F5F2]">
                          Assigned Developer Accounts ({assignedReps.length})
                        </div>
                        <p className="text-[11px] text-[#646D72]">
                          Scoped project access (account activation &amp; ownership remain governed by TLC approval)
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

                    {assignedReps.length === 0 ? (
                      <div className="py-2.5 px-3 rounded-lg border border-dashed border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] text-[#646D72]">
                        No developer accounts assigned to this project yet.
                      </div>
                    ) : (
                      <div className="divide-y divide-[#E6E3DD] dark:divide-[#272E34] rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#121619]">
                        {assignedReps.map((rep) => {
                          const resendKey = `resend-${rep.userId}`;
                          return (
                            <div
                              key={rep.userId}
                              className="px-3 py-2 flex flex-wrap items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <div className="font-semibold text-[#202629] dark:text-[#F5F5F2] truncate">
                                  {rep.name}
                                </div>
                                <div className="text-[11px] text-[#646D72] truncate">
                                  {rep.designation}
                                  {rep.mobile ? ` · +91 ${rep.mobile}` : ''}
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  disabled={invitingKey === resendKey}
                                  onClick={() =>
                                    void handleQuickWhatsAppInvite({
                                      key: resendKey,
                                      name: rep.name,
                                      phone: rep.mobile || '',
                                      designation: rep.designation,
                                    })
                                  }
                                  className="h-7 px-2.5 rounded border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300 text-[11px] font-semibold inline-flex items-center gap-1 hover:bg-emerald-100 disabled:opacity-60"
                                >
                                  <WhatsAppIcon className="w-3 h-3" />
                                  <span>{invitingKey === resendKey ? 'Sending…' : 'Resend WA'}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleRevokeRep(rep.userId)}
                                  className="h-7 px-2.5 rounded border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 text-[11px] font-semibold hover:bg-red-50 dark:hover:bg-red-950/40 shrink-0"
                                >
                                  ✕ Revoke
                                </button>
                              </div>
                            </div>
                          );
                        })}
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
