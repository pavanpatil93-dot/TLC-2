import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  History,
  Lock,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  DeveloperProfile,
  DirectoryProject,
  MediaCategory,
  MediaScope,
  PropertyItem,
  PropertyMediaItem,
  PuneMicroMarket,
  UserAccount,
  UserRole,
} from '../types/tlc';
import { tlcApi, getSessionGeneration } from '../lib/apiClient';
import { projectSpecificationFields } from '../utils/operationalSpecificationFields';
import {
  buildProjectEditorStorageKey,
  clearProjectEditorAutosave,
  hasAutosaveDraftDiff,
  loadProjectEditorAutosave,
  ProjectEditorFormValues,
  saveProjectEditorAutosave,
} from '../utils/projectEditorAutosave';
import {
  buildProjectSlugPreview,
  detectProtectedIdentityChanges,
  evaluateProjectCompletenessPreview,
  findClientDuplicateWarnings,
  PROJECT_AMENITY_OPTIONS,
  PROJECT_EDITOR_STEPS,
  ProjectWorkspaceCapabilities,
  resolveProjectStateLabel,
} from '../utils/projectManagementWorkspace';

interface ProjectFiveStepEditorProps {
  mode: 'create' | 'edit' | 'quick-edit';
  initialStep?: number;
  project: DirectoryProject | null;
  allProjects: readonly DirectoryProject[];
  properties: readonly PropertyItem[];
  centralMediaLibrary: readonly PropertyMediaItem[];
  developers: readonly DeveloperProfile[];
  microMarkets: readonly PuneMicroMarket[];
  accounts: readonly UserAccount[];
  activeAccount: UserAccount;
  capabilities: ProjectWorkspaceCapabilities;
  onClose: () => void;
  onSaved: (project: DirectoryProject) => void;
  onOpenCompare?: (primaryId: string, candidateId: string) => void;
  onUpsertCentralMedia: (item: PropertyMediaItem) => Promise<boolean>;
  onApproveOrRejectMedia: (mediaId: string, decision: 'Approved' | 'Rejected') => Promise<void>;
  onSetProjectCoverMedia: (mediaId: string, projectId: string) => Promise<void>;
}

const COMMERCIAL_CATEGORIES = [
  'Commercial',
  'IT / ITeS Business Park',
  'Commercial Office Tower',
  'Retail & High-Street Complex',
  'Mixed-Use Commercial',
] as const;

const PHOTO_CATEGORIES: MediaCategory[] = [
  'Building Elevation',
  'Common Entrance',
  'Reception Lobby',
  'Lifts',
  'Common Amenities',
  'Parking',
  'Tower Exterior',
  'Tower Lobby',
];

function createBaselineValues(project: DirectoryProject | null): ProjectEditorFormValues {
  return {
    officialName: project?.officialName ?? '',
    alternateName: project?.alternateName ?? '',
    developerId: project?.developerId ?? '',
    developerName: project?.developerName ?? '',
    zone: project?.zone ?? 'Pune',
    locality: project?.locality ?? '',
    sublocality: project?.sublocality ?? '',
    category: project?.category || 'Commercial',
    subcategory: project?.subcategory ?? '',
    reraNumber: project?.reraNumber ?? '',
    officialUrl: project?.officialUrl ?? '',
    towers: Array.isArray(project?.towers) ? [...project.towers] : [],
    constructionStatus: project?.constructionStatus ?? '',
    developerStockStatus:
      (project?.developerStockStatus as ProjectEditorFormValues['developerStockStatus']) ?? '',
    expectedPossession: project?.expectedPossession ?? '',
    totalFloors: project?.totalFloors != null ? String(project.totalFloors) : '',
    totalUnits: project?.totalUnits != null ? String(project.totalUnits) : '',
    areaRange: project?.areaRange ?? '',
    priceRange: project?.priceRange ?? '',
    configurationsSummary: project?.configurationsSummary ?? '',
    amenities: Array.isArray(project?.amenities) ? [...project.amenities] : [],
    floorPlateDetails: project?.floorPlateDetails ?? '',
    parkingRatioDetails: project?.parkingRatioDetails ?? '',
    visitorParkingDetails: project?.visitorParkingDetails ?? '',
    powerBackupDetails: project?.powerBackupDetails ?? '',
    waterStpDetails: project?.waterStpDetails ?? '',
    liftDetails: project?.liftDetails ?? '',
    hvacDetails: project?.hvacDetails ?? '',
    authorizedAccountIds: Array.isArray(project?.authorizedAccountIds)
      ? [...project.authorizedAccountIds]
      : [],
    verificationSourceUrl: '',
    developerProposalNote: '',
    overviewDescription: project?.overviewDescription ?? '',
    city: project?.city ?? 'Pune',
    completeAddress: project?.completeAddress ?? '',
    pincode: project?.pincode ?? '',
    latitude: project?.latitude != null ? String(project.latitude) : '',
    longitude: project?.longitude != null ? String(project.longitude) : '',
    launchDate: project?.launchDate ?? '',
    landAreaSqFt: project?.landAreaSqFt ?? '',
    totalDevelopmentSqFt: project?.totalDevelopmentSqFt ?? '',
    numberOfBuildings: project?.numberOfBuildings != null ? String(project.numberOfBuildings) : '',
    loadingPercent: project?.loadingPercent ?? '',
    floorToFloorHeight: project?.floorToFloorHeight ?? '',
    fireSafetyDetails: project?.fireSafetyDetails ?? '',
    buildingGrade: project?.buildingGrade ?? '',
    greenCertification: project?.greenCertification ?? '',
    mahareraApplicable: (project?.mahareraApplicable as ProjectEditorFormValues['mahareraApplicable']) ?? '',
    mahareraValidityDate: project?.mahareraValidityDate ?? '',
    ocStatus: project?.ocStatus ?? '',
    ccStatus: project?.ccStatus ?? '',
    fireNocStatus: project?.fireNocStatus ?? '',
    indicativeLeaseRate: project?.indicativeLeaseRate ?? '',
    indicativeSaleRate: project?.indicativeSaleRate ?? '',
    maintenanceCharges: project?.maintenanceCharges ?? '',
    camCharges: project?.camCharges ?? '',
    pricingSource: project?.pricingSource ?? '',
    lastPricingVerifiedAt: project?.lastPricingVerifiedAt ?? '',
  };
}

export const ProjectFiveStepEditor: React.FC<ProjectFiveStepEditorProps> = ({
  mode,
  initialStep = 1,
  project,
  allProjects,
  properties,
  centralMediaLibrary,
  developers,
  microMarkets,
  accounts,
  activeAccount,
  capabilities,
  onClose,
  onSaved,
  onOpenCompare,
  onUpsertCentralMedia,
  onApproveOrRejectMedia,
  onSetProjectCoverMedia,
}) => {
  const editing = mode !== 'create' && Boolean(project);
  const baseline = useMemo(() => createBaselineValues(project), [project]);
  const storageKey = useMemo(
    () => buildProjectEditorStorageKey(activeAccount.id, project?.id),
    [activeAccount.id, project?.id]
  );

  const [step, setStep] = useState<number>(initialStep);
  const [quickEditMode, setQuickEditMode] = useState<boolean>(mode === 'quick-edit');
  const [form, setForm] = useState<ProjectEditorFormValues>(baseline);
  const [autosaveBanner, setAutosaveBanner] = useState<{
    savedAt: string;
    step: number;
    values: ProjectEditorFormValues;
  } | null>(null);
  const [lastAutosavedAt, setLastAutosavedAt] = useState<string>('');

  // Searchable dropdown UI state
  const [devQuery, setDevQuery] = useState(baseline.developerName);
  const [devOpen, setDevOpen] = useState(false);
  const [locQuery, setLocQuery] = useState(baseline.locality);
  const [locOpen, setLocOpen] = useState(false);

  // Inputs for towers & custom amenities
  const [towerInput, setTowerInput] = useState('');
  const [customAmenity, setCustomAmenity] = useState('');
  const [buildingSpecsExpanded, setBuildingSpecsExpanded] = useState(true);

  // Identity lock & override UI
  const [confirmIdentityChange, setConfirmIdentityChange] = useState(false);
  const [identityOverrideReason, setIdentityOverrideReason] = useState('');

  // Contacts sub-editor (Step 4)
  const [contacts, setContacts] = useState<Array<{ name: string; phone: string; role: string }>>([]);
  const [contactsRevision, setContactsRevision] = useState<number | null>(null);
  const [contactsBusy, setContactsBusy] = useState(false);
  const [contactsMsg, setContactsMsg] = useState('');

  // Media upload state (Step 3)
  const [mediaScope, setMediaScope] = useState<MediaScope>('PROJECT');
  const [mediaCategory, setMediaCategory] = useState<MediaCategory>('Building Elevation');
  const [mediaTower, setMediaTower] = useState('');
  const [mediaBusy, setMediaBusy] = useState(false);
  const [mediaNotice, setMediaNotice] = useState('');

  // Save & workflow transition state
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [returnReason, setReturnReason] = useState('');
  const [proposalBusy, setProposalBusy] = useState(false);

  // Load any matching autosaved draft banner on mount
  useEffect(() => {
    const recovered = loadProjectEditorAutosave(storageKey);
    if (recovered && hasAutosaveDraftDiff(recovered.values, baseline)) {
      setAutosaveBanner({
        savedAt: recovered.savedAt,
        step: recovered.step,
        values: recovered.values,
      });
    }
  }, [storageKey, baseline]);

  // Debounced autosave
  useEffect(() => {
    if (!hasAutosaveDraftDiff(form, baseline)) return;
    const handle = window.setTimeout(() => {
      const savedAt = new Date().toISOString();
      const ok = saveProjectEditorAutosave(storageKey, {
        version: 1,
        savedAt,
        step,
        values: form,
      });
      if (ok) setLastAutosavedAt(savedAt);
    }, 350);
    return () => window.clearTimeout(handle);
  }, [form, baseline, step, storageKey]);

  const setField = <K extends keyof ProjectEditorFormValues>(
    key: K,
    value: ProjectEditorFormValues[K]
  ) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setErrorMsg('');
  };

  // Linked inventory & media metrics
  const linkedPropertyCount = useMemo(() => {
    if (!project) return 0;
    return properties.filter((p) => p.projectId === project.id || p.projectName === project.officialName).length;
  }, [project, properties]);

  const projectMedia = useMemo(() => {
    if (!project) return [];
    return centralMediaLibrary.filter(
      (m) =>
        !m.propertyId &&
        !m.propertyCode &&
        (m.scope === 'PROJECT' || m.scope === 'TOWER') &&
        (m.projectId === project.id || m.projectName === project.officialName)
    );
  }, [centralMediaLibrary, project]);

  const approvedMediaCount = useMemo(
    () => projectMedia.filter((m) => m.approvedForPublic && m.approvalStatus === 'Approved').length,
    [projectMedia]
  );

  // Live completeness preview based on current form inputs
  const liveCompleteness = useMemo(() => {
    return evaluateProjectCompletenessPreview(
      {
        officialName: form.officialName,
        developerName: form.developerName,
        locality: form.locality,
        reraNumber: form.reraNumber,
        constructionStatus: form.constructionStatus || undefined,
        expectedPossession: form.expectedPossession,
        areaRange: form.areaRange,
        floorPlateDetails: form.floorPlateDetails,
        configurationsSummary: form.configurationsSummary,
        parkingRatioDetails: form.parkingRatioDetails,
        powerBackupDetails: form.powerBackupDetails,
        waterStpDetails: form.waterStpDetails,
        liftDetails: form.liftDetails,
        hvacDetails: form.hvacDetails,
        developerStockStatus: form.developerStockStatus,
      },
      approvedMediaCount,
      linkedPropertyCount
    );
  }, [form, approvedMediaCount, linkedPropertyCount]);

  // Real-time duplicate warnings
  const duplicateWarnings = useMemo(() => {
    return findClientDuplicateWarnings(
      {
        officialName: form.officialName,
        alternateName: form.alternateName,
        locality: form.locality,
        reraNumber: form.reraNumber,
      },
      allProjects,
      project?.id
    );
  }, [form.officialName, form.alternateName, form.locality, form.reraNumber, allProjects, project?.id]);

  // Protected identity detection
  const publicationState = project ? resolveProjectStateLabel(project) : 'Draft';
  const isDraftRecord = Boolean(project?.id.startsWith('TLC-PRJ-DRAFT-'));
  const identityLocked =
    Boolean(project) &&
    (Boolean(project?.identityLocked) ||
      ['Published', 'Approved', 'Under Review'].includes(publicationState) ||
      linkedPropertyCount > 0 ||
      isDraftRecord);

  const touchedProtectedFields = useMemo(
    () =>
      detectProtectedIdentityChanges(project, {
        officialName: form.officialName,
        locality: form.locality,
        reraNumber: form.reraNumber,
      }),
    [project, form.officialName, form.locality, form.reraNumber]
  );

  const slugPreview = useMemo(
    () =>
      buildProjectSlugPreview({
        id: project?.id ?? 'new-project',
        canonicalSlug: project?.canonicalSlug,
        officialName: form.officialName,
        locality: form.locality,
      }),
    [project?.id, project?.canonicalSlug, form.officialName, form.locality]
  );

  // Filtered searchable catalogs
  const filteredDevelopers = useMemo(() => {
    const q = devQuery.trim().toLowerCase();
    return developers.filter((d) => !q || d.name.toLowerCase().includes(q) || d.group.toLowerCase().includes(q)).slice(0, 12);
  }, [developers, devQuery]);

  const localityChoices = useMemo(() => {
    const set = new Set<string>(microMarkets.map((m) => m.name));
    for (const p of allProjects) {
      if (p.locality?.trim()) set.add(p.locality.trim());
    }
    const q = locQuery.trim().toLowerCase();
    return Array.from(set)
      .sort((a, b) => a.localeCompare(b))
      .filter((name) => !q || name.toLowerCase().includes(q))
      .slice(0, 16);
  }, [microMarkets, allProjects, locQuery]);

  const developerAccounts = useMemo(
    () => accounts.filter((a) => a.role === UserRole.DEVELOPER && a.status === 'Active'),
    [accounts]
  );

  // Build normalized API patch / payload
  const buildDraftCreatePayload = () => {
    const payload: Record<string, unknown> = {
      officialName: form.officialName.trim(),
      locality: form.locality.trim(),
      constructionStatus: form.constructionStatus,
    };
    const optionalStrings: Array<keyof ProjectEditorFormValues> = [
      'alternateName',
      'developerId',
      'developerName',
      'zone',
      'sublocality',
      'category',
      'subcategory',
      'reraNumber',
      'officialUrl',
      'expectedPossession',
      'areaRange',
      'priceRange',
      'configurationsSummary',
      'floorPlateDetails',
      'parkingRatioDetails',
      'visitorParkingDetails',
      'powerBackupDetails',
      'waterStpDetails',
      'liftDetails',
      'hvacDetails',
      'developerStockStatus',
      'overviewDescription',
      'city',
      'completeAddress',
      'pincode',
      'launchDate',
      'landAreaSqFt',
      'totalDevelopmentSqFt',
      'loadingPercent',
      'floorToFloorHeight',
      'fireSafetyDetails',
      'buildingGrade',
      'greenCertification',
      'mahareraApplicable',
      'mahareraValidityDate',
      'ocStatus',
      'ccStatus',
      'fireNocStatus',
      'indicativeLeaseRate',
      'indicativeSaleRate',
      'maintenanceCharges',
      'camCharges',
      'pricingSource',
      'lastPricingVerifiedAt',
    ];
    for (const k of optionalStrings) {
      const val = String(form[k] ?? '').trim();
      if (val) payload[k] = val;
    }
    if (form.towers.length > 0) payload.towers = form.towers;
    if (form.amenities.length > 0) payload.amenities = form.amenities;
    if (form.totalFloors.trim()) payload.totalFloors = Number(form.totalFloors.trim());
    if (form.totalUnits.trim()) payload.totalUnits = Number(form.totalUnits.trim());
    if (form.numberOfBuildings.trim()) payload.numberOfBuildings = Number(form.numberOfBuildings.trim());
    if (form.latitude.trim()) payload.latitude = Number(form.latitude.trim());
    if (form.longitude.trim()) payload.longitude = Number(form.longitude.trim());
    return payload;
  };

  const buildEditPatchPayload = () => {
    if (!project) return {};
    const patch: Record<string, unknown> = {};
    const strKeys: Array<keyof ProjectEditorFormValues> = [
      'officialName',
      'alternateName',
      'developerId',
      'developerName',
      'zone',
      'locality',
      'sublocality',
      'category',
      'subcategory',
      'reraNumber',
      'officialUrl',
      'constructionStatus',
      'developerStockStatus',
      'expectedPossession',
      'areaRange',
      'priceRange',
      'configurationsSummary',
      'floorPlateDetails',
      'parkingRatioDetails',
      'visitorParkingDetails',
      'powerBackupDetails',
      'waterStpDetails',
      'liftDetails',
      'hvacDetails',
      'overviewDescription',
      'city',
      'completeAddress',
      'pincode',
      'launchDate',
      'landAreaSqFt',
      'totalDevelopmentSqFt',
      'loadingPercent',
      'floorToFloorHeight',
      'fireSafetyDetails',
      'buildingGrade',
      'greenCertification',
      'mahareraApplicable',
      'mahareraValidityDate',
      'ocStatus',
      'ccStatus',
      'fireNocStatus',
      'indicativeLeaseRate',
      'indicativeSaleRate',
      'maintenanceCharges',
      'camCharges',
      'pricingSource',
      'lastPricingVerifiedAt',
    ];
    for (const k of strKeys) {
      const cur = String(form[k] ?? '').trim();
      const orig = String(baseline[k] ?? '').trim();
      if (cur !== orig) patch[k] = cur;
    }
    if (JSON.stringify(form.towers) !== JSON.stringify(baseline.towers)) patch.towers = form.towers;
    if (JSON.stringify(form.amenities) !== JSON.stringify(baseline.amenities)) patch.amenities = form.amenities;
    if (
      capabilities.canManageContacts &&
      JSON.stringify(form.authorizedAccountIds) !== JSON.stringify(baseline.authorizedAccountIds)
    ) {
      patch.authorizedAccountIds = form.authorizedAccountIds;
    }
    if (form.totalFloors.trim() !== baseline.totalFloors.trim()) {
      patch.totalFloors = form.totalFloors.trim() ? Number(form.totalFloors.trim()) : null;
    }
    if (form.totalUnits.trim() !== baseline.totalUnits.trim()) {
      patch.totalUnits = form.totalUnits.trim() ? Number(form.totalUnits.trim()) : null;
    }
    if (form.numberOfBuildings.trim() !== baseline.numberOfBuildings.trim()) {
      patch.numberOfBuildings = form.numberOfBuildings.trim() ? Number(form.numberOfBuildings.trim()) : null;
    }
    if (form.latitude.trim() !== baseline.latitude.trim()) {
      patch.latitude = form.latitude.trim() ? Number(form.latitude.trim()) : null;
    }
    if (form.longitude.trim() !== baseline.longitude.trim()) {
      patch.longitude = form.longitude.trim() ? Number(form.longitude.trim()) : null;
    }
    if (confirmIdentityChange && identityOverrideReason.trim()) {
      patch.confirmIdentityChange = true;
      patch.identityOverrideReason = identityOverrideReason.trim();
    }
    return patch;
  };

  const diffPreviewRows = useMemo(() => {
    const src = editing ? buildEditPatchPayload() : buildDraftCreatePayload();
    return Object.entries(src).filter(([k]) => !['confirmIdentityChange', 'identityOverrideReason'].includes(k));
  }, [editing, form, baseline, confirmIdentityChange, identityOverrideReason]);

  // Contacts loader/saver (Step 4)
  const loadOrSaveContacts = async (save: boolean) => {
    if (!project || !capabilities.canManageContacts || contactsBusy) return;
    const session = getSessionGeneration();
    setContactsBusy(true);
    setContactsMsg('');
    try {
      const res = save
        ? await tlcApi.saveAdminProjectContacts(project.id, contactsRevision, contacts)
        : await tlcApi.getAdminProjectContacts(project.id);
      if (session !== getSessionGeneration()) return;
      if (!res.ok || !Array.isArray(res.data?.contacts) || !Number.isInteger(res.data.revision)) {
        setContactsMsg(res.message || 'Contacts unavailable. Reload before retrying.');
        return;
      }
      setContacts(res.data.contacts);
      setContactsRevision(res.data.revision);
      setContactsMsg(save ? 'Private contacts saved.' : '');
    } finally {
      setContactsBusy(false);
    }
  };

  // Upload project media (Step 3)
  const handleMediaFiles = async (files: File[]) => {
    if (!project || mediaBusy || files.length === 0) return;
    if (files.length > 10) {
      setMediaNotice('Upload up to 10 photos per batch.');
      return;
    }
    const session = getSessionGeneration();
    setMediaBusy(true);
    setMediaNotice('');
    let uploaded = 0;
    let failed = 0;
    try {
      for (const file of files) {
        if (session !== getSessionGeneration()) return;
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || !file.size || file.size > 12 * 1024 * 1024) {
          failed++;
          continue;
        }
        try {
          const bitmap = await createImageBitmap(file);
          const canvas = document.createElement('canvas');
          try {
            const ratio = Math.min(1, 1440 / Math.max(bitmap.width, bitmap.height));
            canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
            canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
            const ctx = canvas.getContext('2d');
            if (!ctx) throw new Error('Canvas error');
            ctx.fillStyle = '#fff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
          } finally {
            bitmap.close();
          }
          const url = canvas.toDataURL('image/jpeg', 0.8);
          const ok = await onUpsertCentralMedia({
            id: `cm-${crypto.randomUUID().slice(0, 12)}`,
            url,
            scope: mediaScope,
            category: mediaCategory,
            towerName: mediaScope === 'TOWER' ? mediaTower.trim() || undefined : undefined,
            projectId: project.id,
            projectName: project.officialName,
            approvedForPublic: false,
            approvalStatus: 'Pending Review',
            watermarked: true,
            fileName: file.name,
            addedAt: new Date().toISOString().slice(0, 10),
          });
          if (ok) uploaded++;
          else failed++;
        } catch {
          failed++;
        }
      }
      setMediaNotice(`${uploaded} uploaded for review${failed ? ` · ${failed} skipped/failed` : ''}`);
    } finally {
      setMediaBusy(false);
    }
  };

  // Save draft / Save edits / Submit Developer proposal
  const handleSave = async (): Promise<DirectoryProject | null> => {
    if (saving || capabilities.isReadOnly) return null;
    if (!form.officialName.trim() || !form.locality.trim() || !form.constructionStatus) {
      setErrorMsg('Official Project Name, Locality, and Construction Status are required.');
      setStep(1);
      return null;
    }

    const session = getSessionGeneration();
    setSaving(true);
    setErrorMsg('');
    setStatusMsg('');

    try {
      if (capabilities.isDeveloperMode && project) {
        const patch = buildEditPatchPayload();
        delete patch.officialName;
        delete patch.locality;
        delete patch.reraNumber;
        const note = form.developerProposalNote.trim();
        if (!note) {
          setErrorMsg('Describe your project update note before submitting for TLC review.');
          setStep(5);
          return null;
        }
        const res = await tlcApi.submitDeveloperProjectProposal(project.id, patch, note);
        if (session !== getSessionGeneration()) return null;
        if (!res.ok || !res.data?.project) {
          // NEVER clear entered form data on API failure
          setErrorMsg(res.message || 'Unable to submit update proposal. Your form entries remain preserved.');
          return null;
        }
        clearProjectEditorAutosave(storageKey);
        setStatusMsg('Update proposal submitted for TLC review.');
        onSaved(res.data.project);
        return res.data.project;
      }

      if (editing && project) {
        const patch = buildEditPatchPayload();
        if (Object.keys(patch).length === 0) {
          setStatusMsg('No unsaved field changes.');
          return project;
        }
        const res = await tlcApi.updateAdminProject(project.id, patch);
        if (session !== getSessionGeneration()) return null;
        if (!res.ok || !res.data?.project) {
          // Preserve all user entries on error
          setErrorMsg(res.message || 'Save failed. Your entered values have been preserved.');
          return null;
        }
        clearProjectEditorAutosave(storageKey);
        setStatusMsg('Project changes saved cleanly.');
        onSaved(res.data.project);
        return res.data.project;
      }

      // Create draft
      const res = await tlcApi.createAdminProjectDraft(buildDraftCreatePayload());
      if (session !== getSessionGeneration()) return null;
      if (!res.ok || !res.data?.project) {
        setErrorMsg(res.message || 'Could not create draft. All entered details are preserved.');
        return null;
      }
      clearProjectEditorAutosave(storageKey);
      setStatusMsg('Private draft saved.');
      onSaved(res.data.project);
      return res.data.project;
    } catch {
      if (session === getSessionGeneration()) {
        setErrorMsg('Connection error while saving. All entered fields remain preserved.');
      }
      return null;
    } finally {
      setSaving(false);
    }
  };

  const handleWorkflowTransition = async (
    action: 'submit' | 'approve' | 'publish' | 'return-for-correction'
  ) => {
    if (saving || capabilities.isReadOnly) return;
    const savedProject = editing && project ? (await handleSave()) ?? project : await handleSave();
    if (!savedProject) return;

    const reason =
      action === 'return-for-correction'
        ? returnReason.trim()
        : form.verificationSourceUrl.trim() ||
          (action === 'submit'
            ? 'Project verified and submitted for review'
            : action === 'publish'
              ? 'Approved and released to commercial directory'
              : '');

    if (!reason) {
      setErrorMsg(
        action === 'approve'
          ? 'Enter a direct HTTPS official verification source URL (no query params) before approving.'
          : 'Provide a review reason before completing this workflow action.'
      );
      return;
    }

    setSaving(true);
    setErrorMsg('');
    try {
      const res = await tlcApi.transitionProjectPublication(savedProject.id, action, reason);
      if (!res.ok || !res.data?.state) {
        setErrorMsg(res.message || 'Workflow transition could not be confirmed. Your data is preserved.');
        return;
      }
      clearProjectEditorAutosave(storageKey);
      onSaved({ ...savedProject, publicationState: res.data.state } as DirectoryProject);
      onClose();
    } catch {
      setErrorMsg('Workflow request failed. Your entered details remain preserved.');
    } finally {
      setSaving(false);
    }
  };

  const handleProposalDecision = async (decision: 'apply' | 'dismiss') => {
    if (!project || proposalBusy) return;
    setProposalBusy(true);
    setErrorMsg('');
    try {
      const res = await tlcApi.decideDeveloperProjectProposal(
        project.id,
        decision,
        decision === 'apply' ? 'Approved & applied via 5-step Project Editor' : 'Dismissed after review'
      );
      if (!res.ok || !res.data?.project) {
        setErrorMsg(res.message || 'Could not process developer proposal.');
        return;
      }
      onSaved(res.data.project);
      setForm(createBaselineValues(res.data.project));
    } finally {
      setProposalBusy(false);
    }
  };

  const publicationChecklist = [
    {
      label: 'Official Project Name, Locality & Construction Status',
      met: Boolean(form.officialName.trim() && form.locality.trim() && form.constructionStatus),
      required: true,
    },
    {
      label: 'Developer Attribution',
      met: Boolean(form.developerName.trim()),
      required: true,
    },
    {
      label: 'No Duplicate Conflict (same Name+Locality or MahaRERA)',
      met: duplicateWarnings.filter((d) => d.confidence === 'high').length === 0,
      required: true,
    },
    {
      label: 'Linked Property Inventory (Optional — 0 units can publish)',
      met: true,
      note:
        linkedPropertyCount > 0
          ? `${linkedPropertyCount} unit(s) linked`
          : '0 linked units — still eligible under All Commercial Buildings',
      required: false,
    },
    {
      label: 'Approved Project Photos (Recommended)',
      met: approvedMediaCount > 0,
      note: `${approvedMediaCount} approved`,
      required: false,
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center sm:p-4 no-print"
      role="dialog"
      aria-modal="true"
      aria-label={editing ? `Edit ${project?.officialName}` : 'Add Commercial Project'}
    >
      <div className="fixed inset-0 bg-black/50" onClick={() => { if (!saving) onClose(); }} />
      <div className="relative z-10 flex flex-col w-full h-full sm:h-auto sm:max-h-[92dvh] sm:max-w-4xl sm:rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] overflow-hidden">
        {/* Header */}
        <header className="shrink-0 flex items-center justify-between gap-3 px-4 py-3 border-b border-[#E6E3DD] dark:border-[#272E34] bg-[#F8F7F4] dark:bg-[#121619]">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base sm:text-lg font-bold tracking-tight truncate">
                {capabilities.isDeveloperMode
                  ? `Submit Update · ${project?.officialName}`
                  : editing
                    ? `Edit ${project?.officialName}`
                    : 'Add Commercial Project'}
              </h2>
              <span className="text-xs font-mono-num text-[#646D72] dark:text-[#9AA3A8]">
                {publicationState} · {liveCompleteness.score}/100 ({liveCompleteness.tier})
              </span>
            </div>
            <p className="text-[11px] text-[#646D72] dark:text-[#9AA3A8] truncate">
              {project ? `ID: ${project.id} · ` : ''}Slug: /projects/{slugPreview}
              {lastAutosavedAt ? ` · Autosaved ${lastAutosavedAt.slice(11, 16)}` : ''}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {editing && (
              <button
                type="button"
                onClick={() => setQuickEditMode((v) => !v)}
                className="min-h-11 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-semibold whitespace-nowrap"
              >
                {quickEditMode ? '5-Step View' : 'Quick Edit'}
              </button>
            )}
            <button
              type="button"
              aria-label="Close project editor"
              onClick={() => { if (!saving) onClose(); }}
              className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-lg border border-[#DCD8D0] dark:border-[#2F373D]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Stepper Nav (hidden only when compact Quick Edit single-sheet is active) */}
        {!quickEditMode && (
          <nav
            aria-label="Project editor steps"
            className="shrink-0 flex overflow-x-auto border-b border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] px-2 sm:px-4 gap-1 [scrollbar-width:none]"
          >
            {PROJECT_EDITOR_STEPS.map((s) => {
              const active = step === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setStep(s.id)}
                  aria-current={active ? 'step' : undefined}
                  className={`min-h-11 shrink-0 whitespace-nowrap px-3 text-xs font-semibold border-b-2 transition-colors ${
                    active
                      ? 'border-[#E96932] text-[#B84514] dark:text-[#F48A5D]'
                      : 'border-transparent text-[#646D72] dark:text-[#9AA3A8] hover:text-[#202629] dark:hover:text-[#F5F5F2]'
                  }`}
                >
                  <span className="font-mono-num mr-1.5">{s.id}.</span>
                  {s.title}
                </button>
              );
            })}
          </nav>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 text-xs sm:text-sm">
          {/* Autosave Recovery Banner */}
          {autosaveBanner && (
            <div
              role="status"
              className="rounded-lg border border-[#E96932]/60 bg-[#FFF5EF] dark:bg-[#2A1D16] p-3 flex flex-wrap items-center justify-between gap-2"
            >
              <div className="flex items-center gap-2 text-xs">
                <History className="w-4 h-4 text-[#B84514] dark:text-[#F48A5D] shrink-0" />
                <span>
                  Unsaved draft found from{' '}
                  <strong className="font-mono-num">{autosaveBanner.savedAt.slice(0, 16).replace('T', ' ')}</strong>.
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setForm(autosaveBanner.values);
                    setDevQuery(autosaveBanner.values.developerName);
                    setLocQuery(autosaveBanner.values.locality);
                    setStep(autosaveBanner.step || 1);
                    setAutosaveBanner(null);
                  }}
                  className="min-h-9 px-3 rounded-md bg-[#E96932] text-[#121619] text-xs font-semibold whitespace-nowrap"
                >
                  Restore autosaved draft
                </button>
                <button
                  type="button"
                  onClick={() => {
                    clearProjectEditorAutosave(storageKey);
                    setAutosaveBanner(null);
                  }}
                  className="min-h-9 px-2.5 rounded-md border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-medium"
                >
                  Discard
                </button>
              </div>
            </div>
          )}

          {/* Live Duplicate Alert Banner */}
          {duplicateWarnings.length > 0 && (
            <div
              role="alert"
              className="rounded-lg border border-[#D97706]/50 bg-[#FFFBEB] dark:bg-[#2A2212] p-3 space-y-1.5 text-xs"
            >
              <div className="flex items-center gap-2 font-semibold text-[#92400E] dark:text-[#FBBF24]">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  Possible duplicate project{duplicateWarnings.length > 1 ? 's' : ''} detected ({duplicateWarnings.length})
                </span>
              </div>
              {duplicateWarnings.slice(0, 3).map((dup) => (
                <div key={dup.projectId} className="flex flex-wrap items-center justify-between gap-2 pl-6">
                  <span>
                    <strong>{dup.officialName}</strong> · {dup.locality}
                    {dup.reraNumber ? ` · RERA ${dup.reraNumber}` : ''} — {dup.reasons.join(', ')}
                  </span>
                  {project && onOpenCompare && (
                    <button
                      type="button"
                      onClick={() => onOpenCompare(project.id, dup.projectId)}
                      className="underline font-semibold text-[#B84514] dark:text-[#F48A5D]"
                    >
                      Compare side-by-side
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* STEP 1: IDENTITY (or Quick Edit) */}
          {(quickEditMode || step === 1) && (
            <section className="space-y-3" aria-label="Step 1 Identity">
              <div className="flex items-center justify-between border-b border-[#ECE9E3] dark:border-[#252C32] pb-2">
                <h3 className="text-sm font-bold">1. Project Identity &amp; Classification</h3>
                {identityLocked && (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-[#92400E] dark:text-[#FBBF24]">
                    <Lock className="w-3.5 h-3.5" /> Protected Identity
                  </span>
                )}
              </div>

              {editing && identityLocked && (
                <div className="rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] p-3 text-xs space-y-2">
                  <p className="font-medium">
                    {isDraftRecord
                      ? 'Draft Official Name and Locality anchor the draft ID and cannot be changed once created.'
                      : 'Protected identity fields (Official Name, Locality, MahaRERA) are locked because this project is published/verified or linked to units.'}
                  </p>
                  {!isDraftRecord && capabilities.canOverrideIdentity && touchedProtectedFields.length > 0 && (
                    <div className="space-y-2 pt-1 border-t border-[#E6E3DD] dark:border-[#272E34]">
                      <label className="flex items-center gap-2 font-semibold cursor-pointer">
                        <input
                          type="checkbox"
                          checked={confirmIdentityChange}
                          onChange={(e) => setConfirmIdentityChange(e.target.checked)}
                        />
                        <span>Confirm Super Admin protected identity override ({touchedProtectedFields.join(', ')})</span>
                      </label>
                      {confirmIdentityChange && (
                        <input
                          type="text"
                          placeholder="Document official MahaRERA / reason for changing identity (min 5 chars)"
                          value={identityOverrideReason}
                          onChange={(e) => setIdentityOverrideReason(e.target.value)}
                          maxLength={500}
                          className="w-full min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 text-xs"
                        />
                      )}
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs font-semibold">Official Project Name *</span>
                  <input
                    type="text"
                    required
                    readOnly={Boolean(editing && (isDraftRecord || capabilities.isDeveloperMode))}
                    value={form.officialName}
                    onChange={(e) => setField('officialName', e.target.value)}
                    placeholder="e.g. World Trade Center Pune"
                    className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 text-sm"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold">Alternate / Marketing Name</span>
                  <input
                    type="text"
                    value={form.alternateName}
                    readOnly={capabilities.isDeveloperMode}
                    onChange={(e) => setField('alternateName', e.target.value)}
                    placeholder="Optional alias (e.g. WTC Kharadi)"
                    className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 text-sm"
                  />
                </label>

                {/* Searchable Developer Picker */}
                <div className="relative space-y-1">
                  <label className="block text-xs font-semibold" htmlFor="project-developer-search">
                    Developer *
                  </label>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#737C82] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="project-developer-search"
                      type="text"
                      readOnly={capabilities.isDeveloperMode}
                      value={devQuery}
                      onFocus={() => setDevOpen(true)}
                      onChange={(e) => {
                        const v = e.target.value;
                        setDevQuery(v);
                        setField('developerName', v);
                        setField('developerId', '');
                        setDevOpen(true);
                      }}
                      placeholder="Search or enter developer name"
                      className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] pl-8 pr-3 text-sm"
                    />
                  </div>
                  {devOpen && !capabilities.isDeveloperMode && filteredDevelopers.length > 0 && (
                    <div className="absolute z-20 left-0 right-0 mt-1 max-h-48 overflow-y-auto rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] shadow-lg divide-y divide-[#ECE9E3] dark:divide-[#252C32]">
                      {filteredDevelopers.map((d) => (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => {
                            setDevQuery(d.name);
                            setForm((prev) => ({
                              ...prev,
                              developerId: d.id,
                              developerName: d.name,
                            }));
                            setDevOpen(false);
                          }}
                          className="w-full text-left px-3 py-2 text-xs hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] flex items-center justify-between"
                        >
                          <span className="font-semibold">{d.name}</span>
                          <span className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">{d.hqCity}</span>
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => setDevOpen(false)}
                        className="w-full text-left px-3 py-1.5 text-[11px] font-semibold text-[#646D72]"
                      >
                        Close developer list
                      </button>
                    </div>
                  )}
                </div>

                {/* Searchable Locality Picker */}
                <div className="relative space-y-1">
                  <label className="block text-xs font-semibold" htmlFor="project-locality-search">
                    Locality / Micro-Market *
                  </label>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#737C82] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="project-locality-search"
                      type="text"
                      required
                      readOnly={Boolean(editing && (isDraftRecord || capabilities.isDeveloperMode))}
                      value={locQuery}
                      onFocus={() => setLocOpen(true)}
                      onChange={(e) => {
                        const v = e.target.value;
                        setLocQuery(v);
                        setField('locality', v);
                        setLocOpen(true);
                      }}
                      placeholder="Search Kharadi, Baner, Hinjewadi, Viman Nagar…"
                      className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] pl-8 pr-3 text-sm"
                    />
                  </div>
                  {locOpen && !isDraftRecord && !capabilities.isDeveloperMode && localityChoices.length > 0 && (
                    <div className="absolute z-20 left-0 right-0 mt-1 max-h-48 overflow-y-auto rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] shadow-lg divide-y divide-[#ECE9E3] dark:divide-[#252C32]">
                      {localityChoices.map((locName) => {
                        const mm = microMarkets.find((m) => m.name.toLowerCase() === locName.toLowerCase());
                        return (
                          <button
                            key={locName}
                            type="button"
                            onClick={() => {
                              setLocQuery(locName);
                              setForm((prev) => ({
                                ...prev,
                                locality: locName,
                                zone: mm ? `${mm.region} Pune` : prev.zone || 'Pune',
                              }));
                              setLocOpen(false);
                            }}
                            className="w-full text-left px-3 py-2 text-xs hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] flex items-center justify-between"
                          >
                            <span className="font-semibold">{locName}</span>
                            <span className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                              {mm ? `${mm.region} Pune` : 'Commercial Hub'}
                            </span>
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => setLocOpen(false)}
                        className="w-full text-left px-3 py-1.5 text-[11px] font-semibold text-[#646D72]"
                      >
                        Close locality list
                      </button>
                    </div>
                  )}
                </div>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold">Zone / Region</span>
                  <input
                    type="text"
                    value={form.zone}
                    readOnly={capabilities.isDeveloperMode}
                    onChange={(e) => setField('zone', e.target.value)}
                    placeholder="e.g. East Pune"
                    className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 text-sm"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold">Sublocality / Landmark</span>
                  <input
                    type="text"
                    value={form.sublocality}
                    readOnly={capabilities.isDeveloperMode}
                    onChange={(e) => setField('sublocality', e.target.value)}
                    placeholder="e.g. EON IT Park Road"
                    className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 text-sm"
                  />
                </label>

                <div className="sm:col-span-2 space-y-1.5">
                  <span className="block text-xs font-semibold">Commercial Category</span>
                  <div className="flex flex-wrap gap-1.5">
                    {COMMERCIAL_CATEGORIES.map((c) => {
                      const active = form.category === c;
                      return (
                        <button
                          key={c}
                          type="button"
                          disabled={capabilities.isDeveloperMode}
                          onClick={() => setField('category', c)}
                          className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors disabled:opacity-60 ${
                            active
                              ? 'bg-[#E96932] text-[#121619] font-semibold'
                              : 'bg-[#F8F7F4] dark:bg-[#121619] border border-[#DCD8D0] dark:border-[#2F373D] hover:border-[#E96932]'
                          }`}
                        >
                          {c}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold">Subcategory / Grade</span>
                  <input
                    type="text"
                    value={form.subcategory}
                    readOnly={capabilities.isDeveloperMode}
                    onChange={(e) => setField('subcategory', e.target.value)}
                    placeholder="e.g. Grade A+ Office Campus"
                    className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 text-sm"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold">MahaRERA Registration Number</span>
                  <input
                    type="text"
                    readOnly={capabilities.isDeveloperMode}
                    value={form.reraNumber}
                    onChange={(e) => setField('reraNumber', e.target.value.toUpperCase())}
                    placeholder="e.g. P52100012345"
                    className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 text-sm font-mono-num"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold">Official Project Webpage</span>
                  <input
                    type="url"
                    value={form.officialUrl}
                    onChange={(e) => setField('officialUrl', e.target.value)}
                    placeholder="https://..."
                    className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 text-sm"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold">City</span>
                  <input
                    type="text"
                    value={form.city}
                    onChange={(e) => setField('city', e.target.value)}
                    placeholder="Pune"
                    className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 text-sm"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold">Pincode</span>
                  <input
                    type="text"
                    maxLength={12}
                    value={form.pincode}
                    onChange={(e) => setField('pincode', e.target.value)}
                    placeholder="e.g. 411014"
                    className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 text-sm font-mono-num"
                  />
                </label>

                <label className="block space-y-1 sm:col-span-2">
                  <span className="text-xs font-semibold">Complete Site Address</span>
                  <input
                    type="text"
                    value={form.completeAddress}
                    onChange={(e) => setField('completeAddress', e.target.value)}
                    placeholder="Survey / Plot No., Road, Micro-Market, Pune"
                    className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 text-sm"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold">Latitude</span>
                  <input
                    type="number" inputMode="decimal"
                    step="0.000001"
                    min={-90}
                    max={90}
                    value={form.latitude}
                    onChange={(e) => setField('latitude', e.target.value)}
                    placeholder="18.5538"
                    className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 text-sm font-mono-num"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold">Longitude</span>
                  <input
                    type="number" inputMode="decimal"
                    step="0.000001"
                    min={-180}
                    max={180}
                    value={form.longitude}
                    onChange={(e) => setField('longitude', e.target.value)}
                    placeholder="73.9477"
                    className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 text-sm font-mono-num"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold">Launch Date / Year</span>
                  <input
                    type="text"
                    value={form.launchDate}
                    onChange={(e) => setField('launchDate', e.target.value)}
                    placeholder="e.g. Oct 2023"
                    className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 text-sm"
                  />
                </label>

                <label className="block space-y-1 sm:col-span-2">
                  <span className="text-xs font-semibold">Project Overview &amp; Positioning</span>
                  <textarea
                    rows={2}
                    maxLength={1200}
                    value={form.overviewDescription}
                    onChange={(e) => setField('overviewDescription', e.target.value)}
                    placeholder="Concise institutional positioning, transit connectivity, and anchor ecosystem…"
                    className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] p-3 text-sm"
                  />
                </label>
              </div>

              {/* Towers list */}
              {!quickEditMode && (
                <div className="space-y-2 pt-2 border-t border-[#ECE9E3] dark:border-[#252C32]">
                  <span className="block text-xs font-semibold">Towers / Wings ({form.towers.length})</span>
                  <div className="flex flex-wrap gap-1.5">
                    {form.towers.map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() =>
                          setField(
                            'towers',
                            form.towers.filter((item) => item !== t)
                          )
                        }
                        className="inline-flex items-center gap-1 min-h-9 px-2.5 rounded-md border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] text-xs font-medium"
                      >
                        <span>{t}</span>
                        <X className="w-3 h-3 opacity-60" />
                      </button>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={towerInput}
                      onChange={(e) => setTowerInput(e.target.value)}
                      placeholder="Add tower name (e.g. Tower A)"
                      className="flex-1 min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const clean = towerInput.trim();
                        if (clean && !form.towers.includes(clean)) {
                          setField('towers', [...form.towers, clean]);
                        }
                        setTowerInput('');
                      }}
                      className="min-h-10 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-semibold whitespace-nowrap"
                    >
                      Add Tower
                    </button>
                  </div>
                </div>
              )}
            </section>
          )}

          {/* STEP 2: SPECIFICATIONS */}
          {(quickEditMode || step === 2) && (
            <section className="space-y-4" aria-label="Step 2 Specifications">
              <div className="border-b border-[#ECE9E3] dark:border-[#252C32] pb-2">
                <h3 className="text-sm font-bold">2. Status, Stock, Scale &amp; Building Specifications</h3>
              </div>

              {/* Segmented Controls: Construction Status & Developer Stock */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <fieldset className="space-y-1.5">
                  <legend className="text-xs font-semibold">Construction Status *</legend>
                  <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-[#F4F2EE] dark:bg-[#121619]">
                    {(['Completed', 'Ready to Move', 'Under Construction', 'New Launch'] as const).map((status) => {
                      const active = form.constructionStatus === status;
                      return (
                        <button
                          key={status}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setField('constructionStatus', status)}
                          className={`min-h-10 px-2.5 rounded-md text-xs font-semibold transition-colors ${
                            active
                              ? 'bg-white dark:bg-[#20272C] text-[#B84514] dark:text-[#F48A5D] shadow-xs border border-[#E96932]/40'
                              : 'text-[#646D72] dark:text-[#9AA3A8]'
                          }`}
                        >
                          {status}
                        </button>
                      );
                    })}
                  </div>
                </fieldset>

                <fieldset className="space-y-1.5">
                  <legend className="text-xs font-semibold">Developer Primary Stock</legend>
                  <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-[#F4F2EE] dark:bg-[#121619]">
                    {(
                      [
                        ['Available', 'Available'],
                        ['Sold Out', 'Sold Out'],
                        ['Unknown', 'Unconfirmed'],
                        ['', 'Not Recorded'],
                      ] as const
                    ).map(([val, label]) => {
                      const active = form.developerStockStatus === val;
                      return (
                        <button
                          key={label}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setField('developerStockStatus', val)}
                          className={`min-h-10 px-2.5 rounded-md text-xs font-semibold transition-colors ${
                            active
                              ? 'bg-white dark:bg-[#20272C] text-[#202629] dark:text-[#F5F5F2] shadow-xs border border-[#DCD8D0] dark:border-[#3A434B]'
                              : 'text-[#646D72] dark:text-[#9AA3A8]'
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                    Developer stock sold-out applies to builder inventory only; leasing/resale stays open.
                  </p>
                </fieldset>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs font-semibold">Expected Possession</span>
                  <input
                    type="text"
                    value={form.expectedPossession}
                    onChange={(e) => setField('expectedPossession', e.target.value)}
                    placeholder="e.g. Immediate / Q4 2027"
                    className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 text-sm"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold">Total Floors</span>
                  <input
                    type="number" inputMode="decimal"
                    min={0}
                    max={200}
                    value={form.totalFloors}
                    onChange={(e) => setField('totalFloors', e.target.value)}
                    placeholder="e.g. 18"
                    className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 text-sm font-mono-num"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold">Total Units</span>
                  <input
                    type="number" inputMode="decimal"
                    min={0}
                    max={50000}
                    value={form.totalUnits}
                    onChange={(e) => setField('totalUnits', e.target.value)}
                    placeholder="e.g. 240"
                    className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 text-sm font-mono-num"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold">Area Range</span>
                  <input
                    type="text"
                    value={form.areaRange}
                    onChange={(e) => setField('areaRange', e.target.value)}
                    placeholder="e.g. 1,200 – 45,000 sq.ft."
                    className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 text-sm"
                  />
                </label>

                <label className="block space-y-1 sm:col-span-2">
                  <span className="text-xs font-semibold">Price / Lease Guidance</span>
                  <input
                    type="text"
                    value={form.priceRange}
                    onChange={(e) => setField('priceRange', e.target.value)}
                    placeholder="e.g. ₹85–110/sq.ft. Built-up Lease · ₹11,500–14,000/sq.ft. Sale"
                    className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 text-sm"
                  />
                </label>
              </div>

              {!quickEditMode && (
                <>
                  <label className="block space-y-1">
                    <span className="text-xs font-semibold">Configurations &amp; Summary</span>
                    <textarea
                      rows={2}
                      value={form.configurationsSummary}
                      onChange={(e) => setField('configurationsSummary', e.target.value)}
                      placeholder="Warm-shell / plug-and-play IT suites, retail ground-floor showrooms..."
                      className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] p-3 text-sm"
                    />
                  </label>

                  {/* Amenity Multi-Select */}
                  <div className="space-y-2 border-t border-[#ECE9E3] dark:border-[#252C32] pt-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold">Building Amenities ({form.amenities.length} selected)</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5">
                      {PROJECT_AMENITY_OPTIONS.map((amenity) => {
                        const selected = form.amenities.includes(amenity);
                        return (
                          <button
                            key={amenity}
                            type="button"
                            aria-pressed={selected}
                            onClick={() =>
                              setField(
                                'amenities',
                                selected
                                  ? form.amenities.filter((a) => a !== amenity)
                                  : [...form.amenities, amenity]
                              )
                            }
                            className={`min-h-10 px-2.5 rounded-lg border text-left text-xs flex items-center justify-between gap-2 transition-colors ${
                              selected
                                ? 'border-[#E96932] bg-[#FFF5EF] text-[#B84514] dark:bg-[#2A1D16] dark:text-[#F48A5D] font-semibold'
                                : 'border-[#DCD8D0] dark:border-[#2F373D] text-[#525A5F] dark:text-[#A5AEB4]'
                            }`}
                          >
                            <span className="truncate">{amenity}</span>
                            {selected && <Check className="w-3.5 h-3.5 shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={customAmenity}
                        onChange={(e) => setCustomAmenity(e.target.value)}
                        placeholder="Add custom amenity (e.g. Helipad / Metro Skywalk)"
                        className="flex-1 min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const clean = customAmenity.trim();
                          if (clean && !form.amenities.includes(clean)) {
                            setField('amenities', [...form.amenities, clean]);
                          }
                          setCustomAmenity('');
                        }}
                        className="min-h-10 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-semibold"
                      >
                        Add
                      </button>
                    </div>
                  </div>

                  {/* Collapsible Engineering & Building Specifications */}
                  <div className="rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] overflow-hidden">
                    <button
                      type="button"
                      aria-expanded={buildingSpecsExpanded}
                      onClick={() => setBuildingSpecsExpanded((v) => !v)}
                      className="w-full min-h-11 px-3 py-2 flex items-center justify-between bg-[#F8F7F4] dark:bg-[#121619] text-xs font-semibold"
                    >
                      <span>Collapsible Building &amp; Engineering Specifications</span>
                      {buildingSpecsExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </button>
                    {buildingSpecsExpanded && (
                      <div className="p-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {projectSpecificationFields.map(([specKey, label]) => (
                          <label key={specKey} className="block space-y-1">
                            <span className="text-xs font-medium">{label}</span>
                            <input
                              type="text"
                              maxLength={240}
                              value={form[specKey] as string}
                              onChange={(e) => setField(specKey as keyof ProjectEditorFormValues, e.target.value)}
                              className="w-full min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 text-xs"
                            />
                          </label>
                        ))}
                        <label className="block space-y-1">
                          <span className="text-xs font-medium">Land Area (Acres / Sq.Ft.)</span>
                          <input
                            type="text"
                            maxLength={240}
                            value={form.landAreaSqFt}
                            onChange={(e) => setField('landAreaSqFt', e.target.value)}
                            placeholder="e.g. 5.5 Acres (2,40,000 sq.ft.)"
                            className="w-full min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 text-xs"
                          />
                        </label>
                        <label className="block space-y-1">
                          <span className="text-xs font-medium">Total Development Area</span>
                          <input
                            type="text"
                            maxLength={240}
                            value={form.totalDevelopmentSqFt}
                            onChange={(e) => setField('totalDevelopmentSqFt', e.target.value)}
                            placeholder="e.g. 1.2M sq.ft. Built-up"
                            className="w-full min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 text-xs"
                          />
                        </label>
                        <label className="block space-y-1">
                          <span className="text-xs font-medium">Number of Buildings / Wings</span>
                          <input
                            type="number" inputMode="decimal"
                            min={0}
                            max={100}
                            value={form.numberOfBuildings}
                            onChange={(e) => setField('numberOfBuildings', e.target.value)}
                            placeholder="e.g. 3"
                            className="w-full min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 text-xs font-mono-num"
                          />
                        </label>
                        <label className="block space-y-1">
                          <span className="text-xs font-medium">Loading / Efficiency (%)</span>
                          <input
                            type="text"
                            maxLength={240}
                            value={form.loadingPercent}
                            onChange={(e) => setField('loadingPercent', e.target.value)}
                            placeholder="e.g. 28% / 72% efficiency"
                            className="w-full min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 text-xs"
                          />
                        </label>
                        <label className="block space-y-1">
                          <span className="text-xs font-medium">Floor-to-Floor Height</span>
                          <input
                            type="text"
                            maxLength={240}
                            value={form.floorToFloorHeight}
                            onChange={(e) => setField('floorToFloorHeight', e.target.value)}
                            placeholder="e.g. 3.95m (13 ft clear)"
                            className="w-full min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 text-xs"
                          />
                        </label>
                        <label className="block space-y-1">
                          <span className="text-xs font-medium">Fire Safety Details</span>
                          <input
                            type="text"
                            maxLength={240}
                            value={form.fireSafetyDetails}
                            onChange={(e) => setField('fireSafetyDetails', e.target.value)}
                            placeholder="NBC compliant sprinklers, refuge floors"
                            className="w-full min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 text-xs"
                          />
                        </label>
                        <div className="space-y-1.5">
                          <span className="block text-xs font-medium">Building Grade</span>
                          <div className="flex flex-wrap gap-1.5">
                            {['Grade A+', 'Grade A', 'Grade B', 'Boutique'].map((grade) => {
                              const active = form.buildingGrade === grade;
                              return (
                                <button
                                  key={grade}
                                  type="button"
                                  onClick={() => setField('buildingGrade', active ? '' : grade)}
                                  className={`px-2.5 py-1 rounded-full text-xs font-medium transition-colors ${
                                    active
                                      ? 'bg-[#E96932] text-[#121619] font-semibold'
                                      : 'bg-[#F8F7F4] dark:bg-[#121619] border border-[#DCD8D0] dark:border-[#2F373D] hover:border-[#E96932]'
                                  }`}
                                >
                                  {grade}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                        <label className="block space-y-1">
                          <span className="text-xs font-medium">Green Building Certification</span>
                          <input
                            type="text"
                            maxLength={240}
                            value={form.greenCertification}
                            onChange={(e) => setField('greenCertification', e.target.value)}
                            placeholder="e.g. IGBC Platinum / LEED Gold"
                            className="w-full min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 text-xs"
                          />
                        </label>
                      </div>
                    )}
                  </div>
                </>
              )}
            </section>
          )}

          {/* STEP 3: MEDIA */}
          {!quickEditMode && step === 3 && (
            <section className="space-y-4" aria-label="Step 3 Media">
              <div className="border-b border-[#ECE9E3] dark:border-[#252C32] pb-2">
                <h3 className="text-sm font-bold">3. Project &amp; Tower Media Workflow</h3>
                <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                  Approved building photos render across the directory and all linked unit pages. Draft photos stay private until approved &amp; published.
                </p>
              </div>

              {!project ? (
                <div className="rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] p-4 space-y-2 text-xs">
                  <p className="font-semibold">Save project draft first to attach photos</p>
                  <p className="text-[#646D72] dark:text-[#9AA3A8]">
                    Project photos link permanently to the verified project ID. Click &ldquo;Save Draft&rdquo; below or advance to Review &amp; Publish to create the draft ID, then upload photos.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div className="space-y-1.5">
                      <span className="block text-xs font-semibold">Scope</span>
                      <div className="flex flex-wrap gap-1.5">
                        {([
                          { value: 'PROJECT', label: 'Project Exterior / Common' },
                          { value: 'TOWER', label: 'Tower Specific' },
                        ] as const).map((opt) => {
                          const active = mediaScope === opt.value;
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() => setMediaScope(opt.value)}
                              className={`px-2.5 py-1.5 rounded-full text-xs font-medium transition-colors ${
                                active
                                  ? 'bg-[#E96932] text-[#121619] font-semibold'
                                  : 'bg-[#F8F7F4] dark:bg-[#121619] border border-[#DCD8D0] dark:border-[#2F373D] hover:border-[#E96932]'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    <div className="sm:col-span-2 space-y-1.5">
                      <span className="block text-xs font-semibold">Category</span>
                      <div className="flex flex-wrap gap-1.5">
                        {PHOTO_CATEGORIES.map((c) => {
                          const active = mediaCategory === c;
                          return (
                            <button
                              key={c}
                              type="button"
                              onClick={() => setMediaCategory(c as MediaCategory)}
                              className={`px-2.5 py-1.5 rounded-full text-xs font-medium transition-colors ${
                                active
                                  ? 'bg-[#E96932] text-[#121619] font-semibold'
                                  : 'bg-[#F8F7F4] dark:bg-[#121619] border border-[#DCD8D0] dark:border-[#2F373D] hover:border-[#E96932]'
                              }`}
                            >
                              {c}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    {mediaScope === 'TOWER' && (
                      <label className="block space-y-1">
                        <span className="text-xs font-semibold">Tower Name</span>
                        <input
                          type="text"
                          value={mediaTower}
                          onChange={(e) => setMediaTower(e.target.value)}
                          placeholder={form.towers[0] || 'Tower 1'}
                          className="w-full min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 text-xs"
                        />
                      </label>
                    )}
                  </div>

                  {!capabilities.isReadOnly && (
                    <label
                      onDragOver={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        const dropped = Array.from(e.dataTransfer.files ?? []);
                        if (dropped.length > 0) void handleMediaFiles(dropped);
                      }}
                      className="flex items-center justify-center gap-2 min-h-14 rounded-lg border border-dashed border-[#E96932]/70 bg-[#FFF5EF]/40 dark:bg-[#2A1D16]/40 px-4 py-3 text-xs font-semibold cursor-pointer hover:bg-[#FFF5EF]/80 transition-colors"
                    >
                      <Upload className="w-4 h-4 text-[#B84514] dark:text-[#F48A5D]" />
                      <span>{mediaBusy ? 'Uploading project photos…' : 'Drag & drop or click to select project / tower photos (JPEG, PNG, WebP)'}</span>
                      <input
                        type="file"
                        multiple
                        accept="image/jpeg,image/png,image/webp"
                        disabled={mediaBusy}
                        className="sr-only"
                        onChange={(e) => {
                          const list = Array.from(e.currentTarget.files ?? []);
                          e.currentTarget.value = '';
                          void handleMediaFiles(list);
                        }}
                      />
                    </label>
                  )}
                  {mediaNotice && <p role="status" className="text-xs font-medium text-[#166534] dark:text-[#4ADE80]">{mediaNotice}</p>}

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {projectMedia.map((m) => (
                      <div key={m.id} className="rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] overflow-hidden bg-[#F8F7F4] dark:bg-[#121619]">
                        <img src={m.url} alt={`${project.officialName} ${m.category}`} className="w-full h-36 object-cover" />
                        <div className="p-2.5 space-y-2 text-xs">
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-semibold truncate">{m.category}</span>
                            <span className="font-mono-num text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                              {m.approvalStatus || 'Pending Review'}
                            </span>
                          </div>
                          {m.isProjectCover && (
                            <div className="text-[11px] font-semibold text-[#B84514] dark:text-[#F48A5D]">
                              Primary Project Cover
                            </div>
                          )}
                          {capabilities.canModerateMedia && (
                            <div className="flex flex-wrap gap-1.5 pt-1">
                              {m.approvalStatus !== 'Approved' && (
                                <button
                                  type="button"
                                  disabled={isDraftRecord && publicationState !== 'Published'}
                                  onClick={() => void onApproveOrRejectMedia(m.id, 'Approved')}
                                  className="min-h-8 px-2 rounded border border-[#166534] text-[#166534] dark:text-[#4ADE80] font-semibold disabled:opacity-40"
                                >
                                  Approve
                                </button>
                              )}
                              {m.approvalStatus === 'Approved' && !m.isProjectCover && (
                                <button
                                  type="button"
                                  onClick={() => void onSetProjectCoverMedia(m.id, project.id)}
                                  className="min-h-8 px-2 rounded border border-[#E96932] text-[#B84514] dark:text-[#F48A5D] font-semibold"
                                >
                                  Set Cover
                                </button>
                              )}
                              {m.approvalStatus !== 'Rejected' && (
                                <button
                                  type="button"
                                  onClick={() => void onApproveOrRejectMedia(m.id, 'Rejected')}
                                  className="min-h-8 px-2 rounded border border-[#DC2626] text-[#DC2626] font-semibold"
                                >
                                  Reject
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}

          {/* STEP 4: CONTACTS & PERMISSIONS */}
          {!quickEditMode && step === 4 && (
            <section className="space-y-4" aria-label="Step 4 Contacts and Permissions">
              <div className="border-b border-[#ECE9E3] dark:border-[#252C32] pb-2">
                <h3 className="text-sm font-bold">4. Contacts, Permissions &amp; Verification Source</h3>
              </div>

              {/* Super Admin Builder/Private Contacts */}
              <div className="rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-bold">Private Developer &amp; Builder Contacts</h4>
                    <p className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                      Restricted strictly to verified Super Admin. Never exposed on public or staff summaries.
                    </p>
                  </div>
                  {project && capabilities.canManageContacts && contactsRevision === null && (
                    <button
                      type="button"
                      disabled={contactsBusy}
                      onClick={() => void loadOrSaveContacts(false)}
                      className="min-h-10 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-semibold"
                    >
                      {contactsBusy ? 'Loading…' : 'Load Private Contacts'}
                    </button>
                  )}
                </div>

                {!capabilities.canManageContacts && (
                  <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                    Private project phone numbers are confidential and managed only by Founder / Super Admin.
                  </p>
                )}

                {project && capabilities.canManageContacts && contactsRevision !== null && (
                  <div className="space-y-2 pt-2 border-t border-[#ECE9E3] dark:border-[#252C32]">
                    {contacts.map((c, idx) => (
                      <div key={idx} className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-center">
                        <input
                          type="text"
                          value={c.name}
                          placeholder="Full name"
                          onChange={(e) =>
                            setContacts((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, name: e.target.value } : item))
                            )
                          }
                          className="min-h-10 rounded border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent px-2 text-xs"
                        />
                        <input
                          type="tel" inputMode="tel"
                          value={c.phone}
                          placeholder="10-digit Indian mobile"
                          onChange={(e) =>
                            setContacts((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, phone: e.target.value } : item))
                            )
                          }
                          className="min-h-10 rounded border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent px-2 text-xs font-mono-num"
                        />
                        <div className="flex flex-wrap gap-1">
                          {['Sales', 'Leasing', 'Sourcing manager', 'Other'].map((r) => {
                            const active = c.role === r;
                            const disabled = form.developerStockStatus === 'Sold Out' && r === 'Sourcing manager';
                            return (
                              <button
                                key={r}
                                type="button"
                                disabled={disabled}
                                onClick={() =>
                                  setContacts((prev) =>
                                    prev.map((item, i) => (i === idx ? { ...item, role: r } : item))
                                  )
                                }
                                className={`px-2 py-1 rounded-full text-[11px] font-medium transition-colors disabled:opacity-40 ${
                                  active
                                    ? 'bg-[#E96932] text-[#121619] font-semibold'
                                    : 'bg-[#F8F7F4] dark:bg-[#121619] border border-[#DCD8D0] dark:border-[#2F373D] hover:border-[#E96932]'
                                }`}
                              >
                                {r}
                              </button>
                            );
                          })}
                        </div>
                        <button
                          type="button"
                          onClick={() => setContacts((prev) => prev.filter((_, i) => i !== idx))}
                          className="min-h-10 px-2 rounded border border-[#DC2626]/40 text-[#DC2626] text-xs font-semibold inline-flex items-center justify-center gap-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Remove
                        </button>
                      </div>
                    ))}
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setContacts((prev) => [...prev, { name: '', phone: '', role: 'Sales' }])}
                        className="min-h-9 px-3 rounded border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-semibold inline-flex items-center gap-1"
                      >
                        <Plus className="w-3.5 h-3.5" /> Add Contact
                      </button>
                      <button
                        type="button"
                        disabled={contactsBusy}
                        onClick={() => void loadOrSaveContacts(true)}
                        className="min-h-9 px-3 rounded bg-[#E96932] text-[#121619] text-xs font-semibold"
                      >
                        Save Contacts
                      </button>
                    </div>
                  </div>
                )}
                {contactsMsg && <p role="status" className="text-xs font-medium">{contactsMsg}</p>}
              </div>

              {/* Developer Account Assignment (Super Admin) */}
              {capabilities.canManageContacts && developerAccounts.length > 0 && (
                <div className="rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] p-3 space-y-2">
                  <h4 className="text-xs font-bold">Assigned Developer Staff Accounts</h4>
                  <p className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                    Assigned developer accounts may propose specification &amp; stock updates for TLC approval (never direct auto-publish).
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {developerAccounts.map((acc) => {
                      const assigned = form.authorizedAccountIds.includes(acc.id);
                      return (
                        <button
                          key={acc.id}
                          type="button"
                          aria-pressed={assigned}
                          onClick={() =>
                            setField(
                              'authorizedAccountIds',
                              assigned
                                ? form.authorizedAccountIds.filter((id) => id !== acc.id)
                                : [...form.authorizedAccountIds, acc.id]
                            )
                          }
                          className={`min-h-10 px-3 rounded-lg border text-left text-xs flex items-center justify-between ${
                            assigned
                              ? 'border-[#E96932] bg-[#FFF5EF] dark:bg-[#2A1D16] font-semibold'
                              : 'border-[#DCD8D0] dark:border-[#2F373D]'
                          }`}
                        >
                          <span className="truncate">{acc.name} · {acc.company || acc.email}</span>
                          {assigned && <Check className="w-3.5 h-3.5 text-[#B84514]" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Pending Developer Proposal Review */}
              {project?.pendingDeveloperProposal && (
                <div className="rounded-lg border border-[#E96932]/60 bg-[#FFF5EF] dark:bg-[#2A1D16] p-3 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2 font-bold">
                    <span>Pending Developer Change Proposal</span>
                    <span className="font-mono-num">{project.pendingDeveloperProposal.submittedAt.slice(0, 10)}</span>
                  </div>
                  <p>
                    By <strong>{project.pendingDeveloperProposal.submittedByName}</strong>: &ldquo;{project.pendingDeveloperProposal.note}&rdquo;
                  </p>
                  <pre className="p-2 rounded bg-white/80 dark:bg-[#121619] overflow-x-auto font-mono-num text-[11px]">
                    {JSON.stringify(project.pendingDeveloperProposal.proposedChanges, null, 2)}
                  </pre>
                  {capabilities.canApproveOrPublish && (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={proposalBusy}
                        onClick={() => void handleProposalDecision('apply')}
                        className="min-h-9 px-3 rounded bg-[#166534] text-white font-semibold"
                      >
                        Approve &amp; Apply Changes
                      </button>
                      <button
                        type="button"
                        disabled={proposalBusy}
                        onClick={() => void handleProposalDecision('dismiss')}
                        className="min-h-9 px-3 rounded border border-[#DCD8D0] dark:border-[#2F373D] font-semibold"
                      >
                        Dismiss Proposal
                      </button>
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          {/* STEP 5: REVIEW & PUBLISH */}
          {!quickEditMode && step === 5 && (
            <section className="space-y-4" aria-label="Step 5 Review and Publish">
              <div className="border-b border-[#ECE9E3] dark:border-[#252C32] pb-2">
                <h3 className="text-sm font-bold">5. Completeness, Verification &amp; Publication</h3>
              </div>

              {/* Completeness Breakdown Meter */}
              <div className="rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] p-3 space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span>Project Completeness Score</span>
                  <span className="font-mono-num">
                    {liveCompleteness.score}/100 · {liveCompleteness.tier}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-[#ECE9E3] dark:bg-[#272E34] overflow-hidden">
                  <div
                    className="h-full bg-[#E96932] transition-all"
                    style={{ width: `${liveCompleteness.score}%` }}
                  />
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-[11px] font-mono-num text-[#646D72] dark:text-[#9AA3A8]">
                  <div>Identity: {liveCompleteness.breakdown.identity}/40</div>
                  <div>Specs: {liveCompleteness.breakdown.specifications}/35</div>
                  <div>Media: {liveCompleteness.breakdown.media}/15</div>
                  <div>Inventory: {liveCompleteness.breakdown.inventory}/10</div>
                </div>
              </div>

              {/* Compliance & Commercial Rate Guidance */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs">
                <div className="rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] p-3 space-y-2.5">
                  <h4 className="font-bold">Statutory Compliance &amp; Certificates</h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div className="space-y-1.5">
                      <span className="block font-semibold">MahaRERA Applicable</span>
                      <div className="flex flex-wrap gap-1.5">
                        {([
                          { value: '', label: 'Unconfirmed' },
                          { value: 'Yes', label: 'Yes (RERA Registered)' },
                          { value: 'No', label: 'No (Pre-RERA / Completed)' },
                          { value: 'Exempt', label: 'Exempt' },
                        ] as const).map((opt) => {
                          const active = form.mahareraApplicable === opt.value;
                          return (
                            <button
                              key={opt.label}
                              type="button"
                              onClick={() =>
                                setField('mahareraApplicable', opt.value as ProjectEditorFormValues['mahareraApplicable'])
                              }
                              className={`px-2.5 py-1 rounded-full text-xs font-medium transition-colors ${
                                active
                                  ? 'bg-[#E96932] text-[#121619] font-semibold'
                                  : 'bg-[#F8F7F4] dark:bg-[#121619] border border-[#DCD8D0] dark:border-[#2F373D] hover:border-[#E96932]'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    <label className="block space-y-1">
                      <span className="font-semibold">RERA Validity Date</span>
                      <input
                        type="text"
                        value={form.mahareraValidityDate}
                        onChange={(e) => setField('mahareraValidityDate', e.target.value)}
                        placeholder="e.g. 2028-12-31"
                        className="w-full min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 text-xs font-mono-num"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="font-semibold">OC Status</span>
                      <input
                        type="text"
                        value={form.ocStatus}
                        onChange={(e) => setField('ocStatus', e.target.value)}
                        placeholder="Received / Part OC / Pending"
                        className="w-full min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 text-xs"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="font-semibold">CC Status</span>
                      <input
                        type="text"
                        value={form.ccStatus}
                        onChange={(e) => setField('ccStatus', e.target.value)}
                        placeholder="Full CC / Plinth CC"
                        className="w-full min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 text-xs"
                      />
                    </label>
                    <label className="block space-y-1 sm:col-span-2">
                      <span className="font-semibold">Fire NOC Status</span>
                      <input
                        type="text"
                        value={form.fireNocStatus}
                        onChange={(e) => setField('fireNocStatus', e.target.value)}
                        placeholder="Final Fire NOC Active"
                        className="w-full min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 text-xs"
                      />
                    </label>
                  </div>
                </div>

                <div className="rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="font-bold">Commercial Rate Guidance</h4>
                    <span className="text-[11px] font-mono-num text-[#646D72] dark:text-[#9AA3A8]">
                      Asking vs Verified Source
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <label className="block space-y-1">
                      <span className="font-semibold">Indicative Lease Rate</span>
                      <input
                        type="text"
                        value={form.indicativeLeaseRate}
                        onChange={(e) => setField('indicativeLeaseRate', e.target.value)}
                        placeholder="₹85–110 / sq.ft. / mo"
                        className="w-full min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 text-xs"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="font-semibold">Indicative Sale Rate</span>
                      <input
                        type="text"
                        value={form.indicativeSaleRate}
                        onChange={(e) => setField('indicativeSaleRate', e.target.value)}
                        placeholder="₹12,000–14,500 / sq.ft."
                        className="w-full min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 text-xs"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="font-semibold">CAM Charges</span>
                      <input
                        type="text"
                        value={form.camCharges}
                        onChange={(e) => setField('camCharges', e.target.value)}
                        placeholder="₹14 / sq.ft."
                        className="w-full min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 text-xs"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="font-semibold">Maintenance Charges</span>
                      <input
                        type="text"
                        value={form.maintenanceCharges}
                        onChange={(e) => setField('maintenanceCharges', e.target.value)}
                        placeholder="Included / Actuals"
                        className="w-full min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 text-xs"
                      />
                    </label>
                    <div className="space-y-1.5">
                      <span className="block font-semibold">Pricing Source</span>
                      <div className="flex flex-wrap gap-1.5">
                        {([
                          { value: '', label: 'Asking / Unverified' },
                          { value: 'Verified Developer Sheet', label: 'Verified Developer Sheet' },
                          { value: 'Verified Active Listing', label: 'Verified Active Listing' },
                          { value: 'Broker Asking Guidance', label: 'Broker Asking Guidance' },
                        ] as const).map((opt) => {
                          const active = form.pricingSource === opt.value;
                          return (
                            <button
                              key={opt.label}
                              type="button"
                              onClick={() => setField('pricingSource', opt.value)}
                              className={`px-2.5 py-1 rounded-full text-xs font-medium transition-colors ${
                                active
                                  ? 'bg-[#E96932] text-[#121619] font-semibold'
                                  : 'bg-[#F8F7F4] dark:bg-[#121619] border border-[#DCD8D0] dark:border-[#2F373D] hover:border-[#E96932]'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    <label className="block space-y-1">
                      <span className="font-semibold">Pricing Verified Date</span>
                      <input
                        type="text"
                        value={form.lastPricingVerifiedAt}
                        onChange={(e) => setField('lastPricingVerifiedAt', e.target.value)}
                        placeholder="YYYY-MM-DD"
                        className="w-full min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 text-xs font-mono-num"
                      />
                    </label>
                  </div>
                </div>
              </div>

              {/* Publication Checklist (explicitly showing Zero Inventory does NOT block publish) */}
              <div className="rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] p-3 space-y-2 text-xs">
                <h4 className="font-bold">Publication Requirements Checklist</h4>
                <ul className="space-y-1.5">
                  {publicationChecklist.map((item) => (
                    <li key={item.label} className="flex items-start justify-between gap-2">
                      <span className="flex items-center gap-2">
                        {item.met ? (
                          <ShieldCheck className="w-4 h-4 text-[#166534] dark:text-[#4ADE80] shrink-0" />
                        ) : (
                          <AlertTriangle className="w-4 h-4 text-[#D97706] shrink-0" />
                        )}
                        <span>{item.label}</span>
                      </span>
                      <span className="font-mono-num text-[11px] text-[#646D72] dark:text-[#9AA3A8] whitespace-nowrap">
                        {item.note || (item.required ? 'Required' : 'Optional')}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Field Change Diff Summary */}
              <div className="rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] p-3 space-y-2 text-xs">
                <h4 className="font-bold">
                  {editing ? `Pending Changes (${diffPreviewRows.length})` : `New Draft Summary (${diffPreviewRows.length} fields)`}
                </h4>
                {diffPreviewRows.length === 0 ? (
                  <p className="text-[#646D72] dark:text-[#9AA3A8]">No pending field edits.</p>
                ) : (
                  <dl className="divide-y divide-[#ECE9E3] dark:divide-[#252C32]">
                    {diffPreviewRows.map(([k, v]) => (
                      <div key={k} className="py-1.5 flex flex-wrap justify-between gap-2">
                        <dt className="font-semibold text-[#525A5F] dark:text-[#A5AEB4]">{k}</dt>
                        <dd className="font-mono-num text-right break-all">
                          {Array.isArray(v) ? v.join(', ') : String(v ?? '')}
                        </dd>
                      </div>
                    ))}
                  </dl>
                )}
              </div>

              {/* Role-specific submission / approval controls */}
              {capabilities.isDeveloperMode ? (
                <label className="block space-y-1">
                  <span className="text-xs font-semibold">Developer Update Summary &amp; Source Note *</span>
                  <textarea
                    rows={2}
                    maxLength={500}
                    value={form.developerProposalNote}
                    onChange={(e) => setField('developerProposalNote', e.target.value)}
                    placeholder="Explain what changed and cite the official brochure / RERA update link…"
                    className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] p-2.5 text-xs"
                  />
                </label>
              ) : (
                <div className="space-y-2">
                  <label className="block space-y-1">
                    <span className="text-xs font-semibold">
                      Official Verification Source URL / Review Reason
                    </span>
                    <input
                      type="url"
                      maxLength={500}
                      value={form.verificationSourceUrl}
                      onChange={(e) => setField('verificationSourceUrl', e.target.value)}
                      placeholder="https://maharera.maharashtra.gov.in/... or review summary"
                      className="w-full min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 text-xs"
                    />
                  </label>
                  {capabilities.canApproveOrPublish && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        disabled={saving || !['Draft', 'Returned for Correction', 'Withdrawn'].includes(publicationState)}
                        onClick={() => void handleWorkflowTransition('submit')}
                        className="min-h-10 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-semibold disabled:opacity-40"
                      >
                        Submit for Review
                      </button>
                      <button
                        type="button"
                        disabled={saving || publicationState !== 'Under Review'}
                        onClick={() => void handleWorkflowTransition('approve')}
                        className="min-h-10 px-3 rounded-lg border border-[#166534] text-[#166534] dark:text-[#4ADE80] text-xs font-semibold disabled:opacity-40"
                      >
                        Verify Source &amp; Approve
                      </button>
                      <button
                        type="button"
                        disabled={saving || publicationState !== 'Approved'}
                        onClick={() => void handleWorkflowTransition('publish')}
                        className="min-h-10 px-3 rounded-lg bg-[#166534] text-white text-xs font-semibold disabled:opacity-40"
                      >
                        Publish to Directory
                      </button>
                    </div>
                  )}
                  {capabilities.canApproveOrPublish && ['Under Review', 'Approved'].includes(publicationState) && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      <input
                        type="text"
                        value={returnReason}
                        onChange={(e) => setReturnReason(e.target.value)}
                        placeholder="Correction reason (if returning)"
                        className="flex-1 min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent px-3 text-xs"
                      />
                      <button
                        type="button"
                        disabled={saving || !returnReason.trim()}
                        onClick={() => void handleWorkflowTransition('return-for-correction')}
                        className="min-h-10 px-3 rounded-lg border border-[#D97706] text-[#92400E] dark:text-[#FBBF24] text-xs font-semibold disabled:opacity-40"
                      >
                        Return for Correction
                      </button>
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          {/* Error / Status Alerts */}
          {errorMsg && (
            <div role="alert" className="rounded-lg border border-[#DC2626]/50 bg-[#FEF2F2] dark:bg-[#2B1414] p-3 text-xs font-medium text-[#B91C1C] dark:text-[#FCA5A5]">
              {errorMsg}
            </div>
          )}
          {statusMsg && (
            <div role="status" className="rounded-lg border border-[#166534]/40 bg-[#F0FDF4] dark:bg-[#132518] p-3 text-xs font-medium text-[#166534] dark:text-[#4ADE80]">
              {statusMsg}
            </div>
          )}
        </div>

        {/* Compact Sticky Action Footer (<= 15% mobile height) */}
        <footer className="sticky bottom-0 z-10 shrink-0 flex items-center justify-between gap-2 px-3 sm:px-4 py-2.5 border-t border-[#E6E3DD] dark:border-[#272E34] bg-[#F8F7F4] dark:bg-[#121619]">
          <div className="flex items-center gap-1.5">
            {!quickEditMode && step > 1 && (
              <button
                type="button"
                disabled={saving}
                onClick={() => setStep((s) => Math.max(1, s - 1))}
                className="min-h-11 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap"
              >
                <ChevronLeft className="w-3.5 h-3.5" /> Back
              </button>
            )}
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="min-h-11 px-3 rounded-lg text-xs font-medium text-[#646D72] dark:text-[#9AA3A8] whitespace-nowrap"
            >
              Cancel
            </button>
          </div>

          <div className="flex items-center gap-2">
            {!capabilities.isReadOnly && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSave()}
                className="min-h-11 px-4 rounded-lg bg-[#E96932] text-[#121619] text-xs font-semibold whitespace-nowrap inline-flex items-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>
                  {saving
                    ? 'Saving…'
                    : capabilities.isDeveloperMode
                      ? 'Submit Proposal'
                      : editing
                        ? 'Save Changes'
                        : 'Save Draft'}
                </span>
              </button>
            )}
            {!quickEditMode && step < 5 && (
              <button
                type="button"
                disabled={saving}
                onClick={() => setStep((s) => Math.min(5, s + 1))}
                className="min-h-11 px-3 rounded-lg bg-[#202629] dark:bg-[#F5F5F2] text-white dark:text-[#121619] text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap"
              >
                Next <ChevronRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </footer>
      </div>
    </div>
  );
};
