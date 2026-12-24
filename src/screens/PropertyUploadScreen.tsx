import { basicPropertyVerificationMissing } from '../utils/basicPropertyVerification';
import { eligibleForIntake, listingCopy, matchPlace, type ListingProject } from '../utils/listingMatch';
import { extractOfferTerms, extractUnitSpecs } from '../utils/extractUnitSpecs';
import { unitSpecificationFields, specificationStates, legalEvidenceStates, legalSpecificationField } from '../utils/operationalSpecificationFields';
import { apiRequest, getSessionGeneration, tlcApi } from '../lib/apiClient';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Camera,
  CheckCircle2,
  ClipboardPaste,
  Copy,
  Download,
  FileSpreadsheet,
  GripVertical,
  ImagePlus,
  Layers,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import {
  ArchiveStatus,
  AvailabilityStatus,
  FurnishingType,
  InventoryTab,
  MediaCategory,
  MediaScope,
  PropertyItem,
  PropertyMediaItem,
  UserRole,
  VerificationStatus,
} from '../types/tlc';
import {
  APPROVED_LOADING_PRESETS,
  DEFAULT_COMMERCIAL_LOADING_PERCENT,
  MAX_PROPERTY_PHOTOS,
  MIN_SUBMISSION_COMPLETENESS_PERCENT,
  TAB_METADATA,
  calculateBuiltUpFromCarpet,
  calculateCarpetFromBuiltUp,
  calculateGrossYield,
  calculateLoadingPercentage,
  calculatePsfFromTotal,
  calculateTotalFromPsf,
  computeDetailedCompleteness,
  evaluateSubmissionCompleteness,
  formatIndianCurrency,
  hasValidPhoneDigits,
  isRentalTab,
  minimumRequiredMissingFields,
} from '../utils/calculations';
import { CANONICAL_PUNE_LOCATIONS } from '../utils/matching';
import { canApprovePublish } from '../utils/permissions';
import { SegmentedButtons } from '../components/ui/MobileFormControls';
import {
  calculatePsfFromAmount,
  evaluatePropertyDataQuality,
} from '../utils/propertyDataQuality';
import {
  BulkCsvRowPreview,
  SAMPLE_UPLOAD_CSV,
  compressImageFileToDataUrl,
  findPotentialDuplicates,
  parseBulkPropertyCsv,
  parseWhatsAppPropertyText,
} from '../utils/propertyIntake';
import { deriveProjectInheritance } from '../utils/projectInheritance';
import {
  ALL_CANONICAL_MEDIA_CATEGORIES,
  PROJECT_MEDIA_CATEGORIES,
  TOWER_MEDIA_CATEGORIES,
  UNIT_MEDIA_CATEGORIES,
  extractTowerFromUnitOrProperty,
  normalizeProjectKey,
  suggestScopeForCategory,
} from '../utils/projectMedia';
import { CentralizedMediaAdminPanel } from '../components/CentralizedMediaAdminPanel';
import { PropertyMediaCard } from '../components/PropertyMediaCard';
import { useTlcStore } from '../store/useTlcStore';
import {
  COMMERCIAL_ASSET_CATEGORIES,
  type CommercialAssetCategory,
  resolveCommercialAssetCategory,
  validateCommercialSubtypeSelection,
} from '../utils/commercialCategories';

export {
  COMMERCIAL_ASSET_CATEGORIES,
  type CommercialAssetCategory,
  resolveCommercialAssetCategory,
  validateCommercialSubtypeSelection,
};

function Choices({label,options,value,choose}:{label:string;options:readonly string[];value:string;choose:(choice:string)=>void}){
  return <div role="group" aria-label={label} className="flex flex-wrap gap-2">{options.map(o=>
    <button type="button" key={o} aria-pressed={value===o} onClick={()=>choose(o)}
      className={'min-h-11 rounded-lg border px-3 text-sm font-medium '+(value===o?'border-orange-600 bg-orange-50 text-orange-900':'border-stone-300')}>{o}</button>
  )}</div>;
}
// Launch safety: re-enable only after multilingual intake acceptance.
const ENABLE_WHATSAPP_INTAKE = false;

type UploadStudioMode = 'single' | 'bulk' | 'whatsapp' | 'queue' | 'central-media';
type PostingMethod = 'quick' | 'smart' | 'detailed';

interface PropertyUploadScreenProps {
  onOpenProperty: (p: PropertyItem) => void;
}

export const PropertyUploadScreen: React.FC<PropertyUploadScreenProps> = ({
  onOpenProperty,
}) => {
  const {
    properties,
    projects,
    centralMediaLibrary,
    upsertProperty,
    bulkUpsertProperties,
    reviewPropertySubmission,
    activeAccount,
    editingUploadProperty,
    clearEditingUploadProperty,
    refreshOwnListingSummaries,
    notify,
    setRoute,
  } = useTlcStore();

  const [mode, setMode] = useState<UploadStudioMode>('single');
  const [postingMethod, setPostingMethod] = useState<PostingMethod>('detailed');
  const [loadingPreset, setLoadingPreset] = useState<number>(DEFAULT_COMMERCIAL_LOADING_PERCENT);
  const [psfInput, setPsfInput] = useState('');
  const [psfBasis, setPsfBasis] = useState<'carpet' | 'builtup'>('builtup');
  const [replacingPhotoId, setReplacingPhotoId] = useState<string | null>(null);
  const replacePhotoRef = useRef<HTMLInputElement | null>(null);
  const [archiveUpdating, setArchiveUpdating] = useState(false);
  const [queueFilter, setQueueFilter] = useState<'review' | 'no-photos'>('review');

  // Single Property Form State
  const [editingId, setEditingId] = useState<string | null>(null);
  const [tab, setTab] = useState<InventoryTab>(InventoryTab.OFFICE_LEASE);
  const [offer,setOffer]=useState('');
  const [terms,setTerms]=useState<Record<string,string>>({});
  const [picked,setPicked]=useState(false);
  const [kindPicked,setKindPicked]=useState(false);
  const [localSearch,setLocalSearch]=useState(false);
  const [preview,setPreview]=useState(false);
  const clearOffer=()=>{setOffer('');setTerms({});setPreview(false)};
  const term=(key:string,value:string)=>setTerms(prev=>({...prev,[key]:value}));
  const secondAmount=Number(terms.amount);
  const paired=!editingId && tab!==InventoryTab.PRE_LEASED && offer==='Yes';
  const [propertyCode, setPropertyCode] = useState(() =>
    'TLC-'+crypto.randomUUID()
  );
  const [projectSearch, setProjectSearch] = useState('');
  const [selectedProjectId, setSelectedProjectId] = useState('');
  const [projectName, setProjectName] = useState('');
  const [towerName, setTowerName] = useState('');
  const [developerName, setDeveloperName] = useState('');
  const [location,setLocation]=useState('');
  const [unitNumber, setUnitNumber] = useState('');
  const [floor, setFloor] = useState('');
  const [propertyType, setPropertyType] = useState('Office');
  const [buildingGrade, setBuildingGrade] = useState<'Grade A+' | 'Grade A' | 'Grade B' | 'Boutique'>('Grade A');
  const [carpetArea, setCarpetArea] = useState('');
  const [builtUpArea, setBuiltUpArea] = useState('');
  const [saleableArea, setSaleableArea] = useState('');
  const [amountStr, setAmountStr] = useState('');
  const [priceMode, setPriceMode] = useState<'public'|'on-request'>('on-request');
  const [depositText, setDepositText] = useState('');
  const [maintenanceText, setMaintenanceText] = useState('');
  const [leaseTenureMonths, setLeaseTenureMonths] = useState('');
  const [lockInMonths, setLockInMonths] = useState('');
  const [rentFreeDays, setRentFreeDays] = useState('');
  const [escalationText, setEscalationText] = useState('');
  const [roiStr, setRoiStr] = useState('');
  const [preLeasedRent, setPreLeasedRent] = useState('');
  const [savedDeposit, setSavedDeposit] = useState<number | null>(null);
  const [savedDepositText, setSavedDepositText] = useState('');
  const [tenantName, setTenantName] = useState('');
  const [possession, setPossession] = useState('');
  const [furnishing, setFurnishing] = useState<FurnishingType>(FurnishingType.BARE_SHELL);
  const [availability, setAvailability] = useState<AvailabilityStatus>(
    AvailabilityStatus.NOT_CONFIRMED
  );
  const [workstations, setWorkstations] = useState('');
  const [cabins, setCabins] = useState('');
  const [conferenceRooms, setConferenceRooms] = useState('');
  const [parking, setParking] = useState('');
  const [frontageFt, setFrontageFt] = useState('');
  const [roadWidthFt, setRoadWidthFt] = useState('');
  const [powerLoadKw, setPowerLoadKw] = useState('');
  const [ceilingHeightFt, setCeilingHeightFt] = useState('');
  const [bhk, setBhk] = useState('');
  const [bathrooms, setBathrooms] = useState('');
  const [balconies, setBalconies] = useState('');
  const [landAreaGuntha, setLandAreaGuntha] = useState('');
  const [landAreaAcres, setLandAreaAcres] = useState('');
  const [fsiPotential, setFsiPotential] = useState('');
  const [zoningType, setZoningType] = useState('');
  const [submittingNewProject, setSubmittingNewProject] = useState(false);
  const [facing, setFacing] = useState('East');
  const [familyOrBachelor, setFamilyOrBachelor] = useState('Family');
  const [petFriendly, setPetFriendly] = useState(true);
  const [stampDutyPct, setStampDutyPct] = useState('7');
  const [gstApplicable, setGstApplicable] = useState(false);
  const [gstIncluded, setGstIncluded] = useState<'included' | 'extra' | ''>('');
  const [duplicateAcknowledged, setDuplicateAcknowledged] = useState(false);
  const [serverDuplicateMatches, setServerDuplicateMatches] = useState<
    Array<{
      matchedPropertyId: string;
      matchedPropertyCode: string;
      projectName: string;
      location: string;
      tab: string;
      reason: string;
      severity: 'blocking' | 'warning';
    }>
  >([]);

  const [unitSpecs,setUnitSpecs]=useState<Record<string,string>>({});
  const [brokerName,setBrokerName]=useState('');
  const [brokerPhone,setBrokerPhone]=useState('');
  const [originalEdit,setOriginalEdit]=useState<PropertyItem|null>(null);
  const [ownerName, setOwnerName] = useState('');
  const [ownerPhone, setOwnerPhone] = useState('');
  const [source, setSource] = useState(() =>
    activeAccount.role === UserRole.BROKER
      ? `Broker (${activeAccount.company || activeAccount.name})`
      : activeAccount.role === UserRole.OWNER
        ? 'Direct Owner'
        : activeAccount.role === UserRole.DEVELOPER
          ? `Developer (${activeAccount.company || activeAccount.name})`
          : 'Direct Owner'
  );
  const [googleMapsUrl, setGoogleMapsUrl] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [brochureName, setBrochureName] = useState('');
  const [remarks, setRemarks] = useState('');

  // Inline New Project Modal/Panel
  const [showNewProject, setShowNewProject] = useState(false);
  const [newProjRera, setNewProjRera] = useState('');

  // Media Studio State
  const [mediaItems, setMediaItems] = useState<PropertyMediaItem[]>([]);
  const [defaultMediaCategory, setDefaultMediaCategory] =
    useState<MediaCategory>('Actual Office Interiors');
  const [defaultMediaScope, setDefaultMediaScope] = useState<MediaScope>('UNIT');
  const [watermarkEnabled, setWatermarkEnabled] = useState(true);
  const [photoUrlInput, setPhotoUrlInput] = useState('');
  const [dragActive, setDragActive] = useState(false);
  const [mediaUploading, setMediaUploading] = useState(false);
  const photoBatchLock = useRef(false);
  const [photoBatchProgress, setPhotoBatchProgress] = useState<{ processed: number; total: number; staged: number; skipped: number; failed: number } | null>(null);
  const [mediaUploadError, setMediaUploadError] = useState<string | null>(null);
  const filePhotoRef = useRef<HTMLInputElement | null>(null);
  const cameraPhotoRef = useRef<HTMLInputElement | null>(null);

  // Bulk CSV State
  const [csvText, setCsvText] = useState('');
  const [csvPreviews, setCsvPreviews] = useState<BulkCsvRowPreview[]>([]);
  const [csvImporting, setCsvImporting] = useState(false);
  const [csvSample, setCsvSample] = useState(false);
  const [csvResults, setCsvResults] = useState<{code: string; status: 'saved' | 'skipped' | 'failed'; message: string}[]>([]);
  const csvLock = useRef(false);
  const csvAbort=useRef<AbortController|null>(null);
  const csvRead=useRef(0);
  const [excluded,setExcluded]=useState<number[]>([]);
  const [processed,setProcessed]=useState(0);
  const [batchTotal,setBatchTotal]=useState(0);
  const [stopping,setStopping]=useState(false);
  const [queueQuery,setQueueQuery]=useState('');
  const [reviewStatus,setReviewStatus]=useState('All');
  const [queueLimit,setQueueLimit]=useState(40);
  useEffect(()=>{
    setCsvText('');setCsvResults([]);setCsvPreviews([]);setExcluded([]);setReviewNotes({});
    setQueueQuery('');setReviewStatus('All');setQueueLimit(40);
    return ()=>{csvRead.current++;csvAbort.current?.abort();};
  },[activeAccount.id]);
  const csvFileRef = useRef<HTMLInputElement | null>(null);

  // WhatsApp Intake State
  const [waText, setWaText] = useState('');
  const [waHighlights, setWaHighlights] = useState<string[]>([]);

  // Queue Rejection Note State
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});

  const [saving, setSaving] = useState(false);
  const [loadingEdit, setLoadingEdit] = useState(false);
  const [result, setResult] = useState('');
  const requestId = useRef(0);
  const savingRef = useRef(false);
  useEffect(() => () => { requestId.current++; }, [activeAccount.id]);
  const loadPropertyIntoForm = async (item: PropertyItem) => {
    const request = ++requestId.current;
    const session = getSessionGeneration();
    setResult('');
    if (canApprovePublish(activeAccount.role)) {
      setLoadingEdit(true);
      const response = await tlcApi.getListingEditor(item.id).catch(() => null);
      if (request !== requestId.current) return;
      setLoadingEdit(false);
      if (getSessionGeneration() !== session) return;
      if (!response) {
        notify('Could not load the listing. Check your connection and reopen it.', 'warning');
        return;
      }
      if (!response.ok || response.data?.item?.id !== item.id) {
        notify(response.message || 'Unable to load full listing. Edit cancelled to protect saved details.', 'warning');
        return;
      }
      item = response.data.item;
    } else if (item.id) {
      setLoadingEdit(true);
      const response = await tlcApi.getMyPropertyEditor(item.id).catch(() => null);
      if (request !== requestId.current) return;
      setLoadingEdit(false);
      if (getSessionGeneration() !== session) return;
      if (response?.ok && response.data?.item?.id === item.id) {
        item = response.data.item;
      }
    }
    setMode('single');
    setEditingId(item.id);setOriginalEdit(item);
    setUnitSpecs(Object.fromEntries(unitSpecificationFields.map(([k])=>[k,item[k]||''])));
    setBrokerName(item.brokerName||'');setBrokerPhone(item.brokerPhone||'');
    setTab(item.tab);
    clearOffer();setPicked(true);setKindPicked(true);
    setPropertyCode(item.propertyCode);
    setSelectedProjectId(item.projectId || '');
    setProjectName(item.projectName || '');
    setTowerName(item.towerName || extractTowerFromUnitOrProperty(item));
    setProjectSearch(item.projectName || '');
    setDeveloperName(item.developerName || '');
    setLocation(item.location || '');
    setUnitNumber(item.unitNumber || '');
    setFloor(item.floor || '');
    setPropertyType(item.propertyType || 'Office');
    setBuildingGrade(item.buildingGrade || 'Grade A');
    setCarpetArea(item.carpetAreaSqFt ? String(item.carpetAreaSqFt) : '');
    setBuiltUpArea(item.builtUpAreaSqFt ? String(item.builtUpAreaSqFt) : '');
    setSaleableArea(item.saleableAreaSqFt ? String(item.saleableAreaSqFt) : '');
    const amt = isRentalTab(item.tab)
      ? item.rent ?? item.priceOrRent
      : item.priceSale ?? item.priceOrRent;
    setAmountStr(amt ? String(amt) : '');
    setPriceMode(item.priceMode === undefined || item.priceMode === 'public' ? 'public' : 'on-request');
    setDepositText(item.depositText || '');
    setSavedDeposit(item.deposit ?? null);
    setSavedDepositText(item.depositText || '');
    setPreLeasedRent(item.tab === InventoryTab.PRE_LEASED && item.rent ? String(item.rent) : '');
    setMaintenanceText(item.maintenanceText || '');
    setLeaseTenureMonths(item.leaseTenureMonths != null ? String(item.leaseTenureMonths) : '');
    setLockInMonths(item.lockInMonths != null ? String(item.lockInMonths) : '');
    setRentFreeDays(item.rentFreeDays != null ? String(item.rentFreeDays) : '');
    setEscalationText(item.escalationText || '');
    setRoiStr(item.roiPercent ? String(item.roiPercent) : '');
    setTenantName(item.tenantName || '');
    setPossession(item.possession || '');
    setFurnishing(item.furnishing);
    setAvailability(item.availabilityStatus);
    setWorkstations(item.workstations ? String(item.workstations) : '');
    setCabins(item.cabins ? String(item.cabins) : '');
    setConferenceRooms(item.conferenceRooms ? String(item.conferenceRooms) : '');
    setParking(item.parking || '');
    setFrontageFt(item.frontageFt ? String(item.frontageFt) : '');
    setRoadWidthFt(item.roadWidthFt ? String(item.roadWidthFt) : '');
    setPowerLoadKw(item.powerLoadKw ? String(item.powerLoadKw) : '');
    setCeilingHeightFt(item.ceilingHeightFt ? String(item.ceilingHeightFt) : '');
    setBhk(item.bhk || '');
    setBathrooms(item.bathrooms ? String(item.bathrooms) : '');
    setBalconies(item.balconies ? String(item.balconies) : '');
    setLandAreaGuntha(item.landAreaGuntha ? String(item.landAreaGuntha) : '');
    setLandAreaAcres(item.landAreaAcres ? String(item.landAreaAcres) : '');
    setFsiPotential(item.fsiPotential || '');
    setZoningType(item.zoningType || '');
    setFacing(item.facing || 'East');
    setFamilyOrBachelor(item.familyOrBachelor || 'Family');
    setPetFriendly(item.petFriendly ?? true);
    setStampDutyPct(item.stampDutyPercent ? String(item.stampDutyPercent) : '7');
    setGstApplicable(item.gstApplicable ?? false);
    setGstIncluded(
      item.gstApplicable
        ? item.gstIncluded === true
          ? 'included'
          : item.gstIncluded === false
            ? 'extra'
            : ''
        : ''
    );
    setDuplicateAcknowledged(false);
    setOwnerName(item.ownerName || '');
    setOwnerPhone(item.ownerPhone || '');
    setSource(item.source || 'Direct Owner');
    setGoogleMapsUrl(item.googleMapsUrl || '');
    setVideoUrl(item.videoUrl || '');
    setBrochureName(item.brochureName || '');
    setRemarks(item.remarks || '');

    if (item.mediaItems && item.mediaItems.length > 0) {
      setMediaItems(item.mediaItems);
    } else if (item.images && item.images.length > 0) {
      setMediaItems(
        item.images.map((url, idx) => ({
          id: `media-${idx}-${Date.now()}`,
          url,
          category: idx === 0 ? 'Cover' : 'Interior',
          approvedForPublic: true,
          watermarked: true,
          addedAt: item.lastUpdated || new Date().toISOString().slice(0, 10),
        }))
      );
    } else {
      setMediaItems([]);setRetryPhotos([]);batchVersion.current++;
    }
  };

  useEffect(() => {
    if (editingUploadProperty) {
      loadPropertyIntoForm(editingUploadProperty);
      clearEditingUploadProperty();
    } else if (typeof window !== 'undefined') {
      const prefillId = window.sessionStorage.getItem('tlc_prefill_project_id');
      if (prefillId) {
        window.sessionStorage.removeItem('tlc_prefill_project_id');
        const found = projects.find((p) => p.id === prefillId);
        if (found) {
          setSelectedProjectId(found.id);
          setProjectName(found.officialName);
          setProjectSearch(found.officialName);
          setDeveloperName(found.developerName || '');
          if (found.locality) {
            setLocation(found.locality);
            setLocalSearch(false);
          }
          setPicked(true);
          setKindPicked(true);
        }
      }
    }
  }, [editingUploadProperty, projects]);

  const resetForm = (nextTab: InventoryTab = InventoryTab.OFFICE_LEASE) => {
    requestId.current++;
    clearOffer();setPicked(false);setKindPicked(false);setLocation('');setLocalSearch(false);
    setLoadingEdit(false);
    setResult('');
    setEditingId(null);setOriginalEdit(null);setUnitSpecs({});setBrokerName('');setBrokerPhone('');
    setTab(nextTab);
    setPropertyCode('TLC-'+crypto.randomUUID());
    setProjectSearch('');
    setSelectedProjectId('');
    setProjectName('');
    setTowerName('');
    setDepositText('');
    setSavedDeposit(null);
    setSavedDepositText('');
    setPreLeasedRent('');
    setMaintenanceText('');
    setLeaseTenureMonths('');
    setLockInMonths('');
    setRentFreeDays('');
    setEscalationText('');
    setPossession('');
    setAvailability(AvailabilityStatus.NOT_CONFIRMED);
    setFurnishing(FurnishingType.BARE_SHELL);
    setPropertyType(nextTab === InventoryTab.SHOP_LEASE || nextTab === InventoryTab.SHOP_OUTRIGHT ? 'Retail' : TAB_METADATA[nextTab].portfolio === 'Residential' ? 'Apartment' : 'Office');
    setDeveloperName('');
    setUnitNumber('');
    setFloor('');
    setCarpetArea('');
    setBuiltUpArea('');
    setSaleableArea('');
    setAmountStr('');
    setPriceMode('on-request');
    setRoiStr('');
    setTenantName('');
    setWorkstations('');
    setCabins('');
    setConferenceRooms('');
    setParking('');
    setFrontageFt('');
    setRoadWidthFt('');
    setPowerLoadKw('');
    setCeilingHeightFt('');
    setBhk('');
    setBathrooms('');
    setBalconies('');
    setLandAreaGuntha('');
    setLandAreaAcres('');
    setFsiPotential('');
    setZoningType('');
    setStampDutyPct('7');
    setGstApplicable(false);
    setGstIncluded('');
    setDuplicateAcknowledged(false);
    setServerDuplicateMatches([]);
    setOwnerName(
      activeAccount.role === UserRole.OWNER ||
        activeAccount.role === UserRole.BROKER ||
        activeAccount.role === UserRole.DEVELOPER
        ? activeAccount.name || ''
        : ''
    );
    setOwnerPhone(
      activeAccount.role === UserRole.OWNER ||
        activeAccount.role === UserRole.BROKER ||
        activeAccount.role === UserRole.DEVELOPER
        ? activeAccount.phone || ''
        : ''
    );
    setGoogleMapsUrl('');
    setVideoUrl('');
    setBrochureName('');
    setRemarks('');
    setMediaItems([]);setRetryPhotos([]);batchVersion.current++;
  };

  const isRental = isRentalTab(tab);
  const meta = TAB_METADATA[tab];
  const isShop = tab === InventoryTab.SHOP_LEASE || tab === InventoryTab.SHOP_OUTRIGHT || (tab===InventoryTab.PRE_LEASED && /retail|shop|showroom|food/i.test(propertyType));
  const isLand = /land|plot/i.test(propertyType);
  const isResi = meta.portfolio === 'Residential';
  const canApprove = canApprovePublish(activeAccount.role);

  const carpetNum = Number(carpetArea) || 0;
  const buaNum = builtUpArea ? Number(builtUpArea) || null : null;
  const amountNum = Number(amountStr) || 0;
  const loadingPct = calculateLoadingPercentage(carpetNum, buaNum);
  const rateBua = buaNum && buaNum > 0 && amountNum > 0 ? amountNum / buaNum : null;
  const autoYield =
    tab === InventoryTab.PRE_LEASED
      ? Number(preLeasedRent) > 0 && amountNum > 0 ? calculateGrossYield(Number(preLeasedRent), amountNum) : Number(roiStr) || null
      : null;

  const isIdentityGovernanceLocked = Boolean(
    editingId &&
      originalEdit &&
      (originalEdit.verificationStatus === VerificationStatus.VERIFIED ||
        originalEdit.approvalStatus === 'Approved' ||
        Boolean(originalEdit.databasePublicationApprovedAt))
  );

  const applyLoadingPercent = (pct: number) => {
    setLoadingPreset(pct);
    const c = Number(carpetArea);
    const b = Number(builtUpArea);
    if (Number.isFinite(c) && c > 0) {
      const nextBua = calculateBuiltUpFromCarpet(c, pct);
      if (nextBua) setBuiltUpArea(String(nextBua));
    } else if (Number.isFinite(b) && b > 0) {
      const nextCarpet = calculateCarpetFromBuiltUp(b, pct);
      if (nextCarpet) setCarpetArea(String(nextCarpet));
    }
  };

  const handlePsfChange = (val: string, basis: 'carpet' | 'builtup' = psfBasis) => {
    setPsfInput(val);
    setPsfBasis(basis);
    const rate = Number(val);
    const area = basis === 'carpet' ? carpetNum : buaNum || carpetNum;
    if (Number.isFinite(rate) && rate > 0 && area > 0) {
      const total = calculateTotalFromPsf(area, rate);
      if (total) setAmountStr(String(total));
    }
  };

  const handleReplacePhotoFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const targetId = replacingPhotoId;
    e.target.value = '';
    setReplacingPhotoId(null);
    if (!file || !targetId) return;
    if (file.size > 15 * 1024 * 1024) {
      notify('Selected photo exceeds 15 MB limit', 'warning');
      return;
    }
    setMediaUploading(true);
    try {
      const compressed = await compressImageFileToDataUrl(file);
      setMediaItems((prev) =>
        prev.map((m) =>
          m.id === targetId
            ? {
                ...m,
                url: compressed.url,
                sizeBytes: compressed.sizeBytes,
                approvedForPublic: false,
                approvalStatus: 'Pending Review',
              }
            : m
        )
      );
      notify('Photo replaced (reset to Pending Review until verified)', 'success');
    } catch {
      notify('Could not process replacement photo', 'warning');
    } finally {
      setMediaUploading(false);
    }
  };

  const handleArchiveToggle = async () => {
    if (!editingId || !originalEdit || archiveUpdating) return;
    const willArchive = originalEdit.archiveStatus !== ArchiveStatus.ARCHIVED;
    setArchiveUpdating(true);
    try {
      const res = await tlcApi.archiveProperty(originalEdit.id, willArchive);
      if (res.ok && res.data?.item) {
        setOriginalEdit(res.data.item);
        void refreshOwnListingSummaries?.();
        notify(
          willArchive ? 'Listing archived' : 'Listing restored for TLC review',
          'success'
        );
      } else {
        notify(res.message || 'Could not update archive status', 'warning');
      }
    } finally {
      setArchiveUpdating(false);
    }
  };

  const projectSuggestions = useMemo(() => {
    const q = projectSearch.trim().toLowerCase();
    if (!q || q.length < 2) return [];
    return projects
      .filter(
        (pr) =>
          pr.division==='Commercial' && (!pr.id.startsWith('TLC-PRJ-DRAFT-') || (pr as typeof pr & {publicationState?:string}).publicationState==='Published') && (pr.officialName.toLowerCase().includes(q) ||
          pr.locality.toLowerCase().includes(q) ||
          pr.developerName.toLowerCase().includes(q))
      )
      .slice(0, 6);
  }, [projects, projectSearch]);

  const localDuplicateMatches = useMemo(
    () =>
      findPotentialDuplicates(
        {
          id: editingId ?? undefined,
          propertyCode,
          projectId: selectedProjectId || undefined,
          projectName,
          location,
          towerName,
          unitNumber,
          floor,
          carpetAreaSqFt: carpetNum,
          tab,
        },
        properties
      ),
    [editingId, propertyCode, selectedProjectId, projectName, location, towerName, unitNumber, floor, carpetNum, tab, properties]
  );

  useEffect(() => {
    const hasIdentitySignal = Boolean(
      propertyCode.trim() || (projectName.trim() && (unitNumber.trim() || (floor.trim() && carpetNum > 0)))
    );
    if (!hasIdentitySignal || activeAccount.role === UserRole.GUEST) {
      setServerDuplicateMatches([]);
      return;
    }
    const session = getSessionGeneration();
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const res = await tlcApi.checkPropertyDuplicates({
          id: editingId ?? undefined,
          propertyCode: propertyCode.trim() || undefined,
          projectId: selectedProjectId || undefined,
          projectName: projectName.trim() || undefined,
          location: location.trim() || undefined,
          towerName: towerName.trim() || undefined,
          unitNumber: unitNumber.trim() || undefined,
          floor: floor.trim() || undefined,
          carpetAreaSqFt: carpetNum > 0 ? carpetNum : undefined,
          tab,
        });
        if (cancelled || session !== getSessionGeneration()) return;
        if (res.ok && res.data?.matches) {
          setServerDuplicateMatches(res.data.matches);
        } else {
          setServerDuplicateMatches([]);
        }
      } catch {
        if (!cancelled && session === getSessionGeneration()) setServerDuplicateMatches([]);
      }
    }, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [activeAccount.role, editingId, propertyCode, selectedProjectId, projectName, location, towerName, unitNumber, floor, carpetNum, tab]);

  const duplicateMatches = useMemo(() => {
    const merged: Array<{
      id: string;
      propertyCode: string;
      projectName: string;
      towerName?: string;
      unitNumber?: string;
      reason: string;
      severity: 'blocking' | 'warning';
      property?: PropertyItem;
    }> = [];
    const seen = new Set<string>();
    for (const d of localDuplicateMatches) {
      const key = `${d.property.id}|${d.reason}`;
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push({
        id: d.property.id,
        propertyCode: d.property.propertyCode,
        projectName: d.property.projectName,
        towerName: d.property.towerName,
        unitNumber: d.property.unitNumber,
        reason: d.reason,
        severity: d.severity,
        property: d.property,
      });
    }
    for (const s of serverDuplicateMatches) {
      const key = `${s.matchedPropertyId}|${s.reason}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const localMatch = properties.find((p) => p.id === s.matchedPropertyId);
      merged.push({
        id: s.matchedPropertyId,
        propertyCode: s.matchedPropertyCode,
        projectName: s.projectName,
        towerName: localMatch?.towerName,
        unitNumber: localMatch?.unitNumber,
        reason: s.reason,
        severity: s.severity,
        property: localMatch,
      });
    }
    return merged;
  }, [localDuplicateMatches, serverDuplicateMatches, properties]);

  const exactCodeConflict = duplicateMatches.some(
    (d) => d.reason === 'Exact Property Code'
  );
  const blockingUnitConflict = duplicateMatches.some(
    (d) => d.reason === 'Same Project, Unit & Category'
  );
  const duplicateFingerprint = duplicateMatches
    .map((d) => `${d.id}:${d.reason}`)
    .join('|');
  useEffect(() => {
    setDuplicateAcknowledged(false);
  }, [duplicateFingerprint]);
  const hasUnacknowledgedDuplicate =
    exactCodeConflict || (blockingUnitConflict && (!canApprove || !duplicateAcknowledged));

  const draftCandidate = useMemo<PropertyItem>(() => {
    const today = new Date().toISOString().slice(0, 10);
    return {
      id: editingId ?? 'draft-preview',
      propertyCode: propertyCode.trim().toUpperCase(),
      dateAdded: originalEdit?.dateAdded || today,
      tab,
      portfolio: meta.portfolio,
      transactionType:
        tab === InventoryTab.PRE_LEASED
          ? 'Pre-Leased Sale'
          : isRental
            ? 'Lease'
            : 'Sale',
      projectName: projectName.trim(),
      location: location.trim(),
      towerName: towerName.trim() || undefined,
      unitNumber: unitNumber.trim(),
      floor: floor.trim(),
      propertyType: propertyType.trim(),
      subType: tab,
      bhk: isResi ? bhk.trim() : undefined,
      carpetAreaSqFt: carpetNum,
      builtUpAreaSqFt: buaNum,
      saleableAreaSqFt: saleableArea ? Number(saleableArea) || null : null,
      ...(canApprove ? {priceMode} : {}),
      priceOrRent: amountNum,
      priceSale: isRental ? null : amountNum,
      rent: isRental ? amountNum : tab === InventoryTab.PRE_LEASED && Number(preLeasedRent) > 0 ? Number(preLeasedRent) : null,
      deposit: (() => {
        if (!isRental && tab !== InventoryTab.PRE_LEASED) return null;
        const text = depositText.trim();
        const months = text.match(/^(\d+(?:\.\d+)?)\s*months?(?:\s*rent)?$/i);
        const monthly = isRental ? amountNum : Number(preLeasedRent);
        if (months && monthly > 0) return Number(months[1]) * monthly;
        if (text === savedDepositText) return savedDeposit;
        return null;
      })(),
      depositText: (isRental||tab===InventoryTab.PRE_LEASED) && depositText.trim() || undefined,
      maintenanceText: editingId ? maintenanceText.trim() : maintenanceText.trim() || undefined,
      roiPercent: autoYield,
      tenantName: tenantName.trim() || undefined,
      possession: possession.trim(),
      furnishing,
      availabilityStatus: availability,
      verificationStatus: VerificationStatus.PENDING,
      archiveStatus: originalEdit?.archiveStatus || ArchiveStatus.ACTIVE,
      lastVerifiedDate: '',
      verifiedBy: activeAccount.name,
      ownerName: ownerName.trim(),
      ownerPhone: ownerPhone.trim(),
      ...(canApprove?{brokerName:brokerName.trim(),brokerPhone:brokerPhone.trim()}:{}),
      ...unitSpecs,
      source: source.trim(),
      parking: editingId ? parking.trim() : parking.trim() || undefined,
      workstations: !isShop && furnishing!==FurnishingType.BARE_SHELL && workstations ? Number(workstations) || undefined : undefined,
      cabins: !isShop && furnishing!==FurnishingType.BARE_SHELL && cabins ? Number(cabins) || undefined : undefined,
      conferenceRooms: !isShop && furnishing!==FurnishingType.BARE_SHELL && conferenceRooms ? Number(conferenceRooms) || undefined : undefined,
      frontageFt: frontageFt ? Number(frontageFt) || null : null,
      roadWidthFt: roadWidthFt ? Number(roadWidthFt) || null : null,
      powerLoadKw: powerLoadKw ? Number(powerLoadKw) || null : null,
      ceilingHeightFt: ceilingHeightFt ? Number(ceilingHeightFt) || null : null,
      leaseTenureMonths: leaseTenureMonths ? Number(leaseTenureMonths) || null : null,
      lockInMonths: lockInMonths ? Number(lockInMonths) || undefined : undefined,
      rentFreeDays: rentFreeDays ? Number(rentFreeDays) || null : null,
      escalationText: escalationText.trim() || undefined,
      stampDutyPercent: !isRental && stampDutyPct ? Number(stampDutyPct) || null : null,
      gstApplicable,
      gstIncluded: gstApplicable
        ? gstIncluded === 'included'
          ? true
          : gstIncluded === 'extra'
            ? false
            : undefined
        : undefined,
      bathrooms: bathrooms ? Number(bathrooms) || null : null,
      balconies: balconies ? Number(balconies) || null : null,
      facing: isResi ? facing : undefined,
      familyOrBachelor: isResi ? familyOrBachelor : undefined,
      petFriendly: isResi ? petFriendly : undefined,
      landAreaGuntha: isLand && landAreaGuntha ? Number(landAreaGuntha) || undefined : undefined,
      landAreaAcres: isLand && landAreaAcres ? Number(landAreaAcres) || undefined : undefined,
      fsiPotential: isLand && fsiPotential.trim() ? fsiPotential.trim() : undefined,
      zoningType: isLand && zoningType.trim() ? zoningType.trim() : undefined,
      projectId: selectedProjectId || undefined,
      developerName: developerName.trim() || undefined,
      buildingGrade: !isResi ? buildingGrade : undefined,
      googleMapsUrl: googleMapsUrl.trim() || undefined,
      videoUrl: videoUrl.trim() || undefined,
      brochureName: brochureName.trim() || undefined,
      images: [], // mediaItems carries the photos once, including their approval state
      mediaItems,
      remarks: remarks.trim(),
      submittedById: activeAccount.id,
      submittedByName: activeAccount.name,
      submittedByRole: activeAccount.role,
      lastUpdated: today,
    };
  }, [
    editingId,
    originalEdit, unitSpecs, brokerName, brokerPhone,
    propertyCode,
    tab,
    meta.portfolio,
    isRental,
    projectName,
    location,
    towerName,
    unitNumber,
    floor,
    propertyType,
    isResi,
    bhk,
    carpetNum,
    buaNum,
    saleableArea,
    amountNum,
    priceMode,
    canApprove,
    preLeasedRent,
    savedDeposit,
    savedDepositText,
    depositText,
    maintenanceText,
    autoYield,
    tenantName,
    possession,
    furnishing,
    availability,
    activeAccount.id,
    activeAccount.name,
    activeAccount.role,
    ownerName,
    ownerPhone,
    source,
    parking,
    workstations,
    cabins,
    conferenceRooms,
    frontageFt,
    roadWidthFt,
    powerLoadKw,
    ceilingHeightFt,
    leaseTenureMonths,
    lockInMonths,
    rentFreeDays,
    escalationText,
    stampDutyPct,
    gstApplicable,
    gstIncluded,
    bathrooms,
    balconies,
    landAreaGuntha,
    landAreaAcres,
    fsiPotential,
    zoningType,
    isLand,
    facing,
    familyOrBachelor,
    petFriendly,
    selectedProjectId,
    developerName,
    buildingGrade,
    googleMapsUrl,
    videoUrl,
    brochureName,
    mediaItems,
    remarks,
  ]);

  
  const missingForLive = basicPropertyVerificationMissing(draftCandidate);
  const transaction=tab===InventoryTab.PRE_LEASED?'Pre-Leased':isRental?'Lease':'Sale';
  const completeness = useMemo(
    () =>
      picked
        ? evaluateSubmissionCompleteness(draftCandidate)
        : {
            percent: 0,
            minPercent: MIN_SUBMISSION_COMPLETENESS_PERCENT,
            ok: false,
            completedFields: [] as string[],
            missingFields: [] as string[],
          },
    [picked, draftCandidate]
  );
  const progress = completeness.percent;
  const selectKind=(tx:string,kind:string)=>{
    if(tx!==transaction){clearOffer();setAmountStr('');setPossession('');setDepositText('');setSavedDeposit(null);
      setSavedDepositText('');setLeaseTenureMonths('');setLockInMonths('');setRentFreeDays('');
      setEscalationText('');setTenantName('');setPreLeasedRent('');}
    const isRetailLike = /^(?:retail|shop|showroom|food)/i.test(kind);
    handleTabChange(tx==='Pre-Leased'?InventoryTab.PRE_LEASED:tx==='Lease'?
      (!isRetailLike?InventoryTab.OFFICE_LEASE:InventoryTab.SHOP_LEASE):
      (!isRetailLike?InventoryTab.OFFICE_OUTRIGHT:InventoryTab.SHOP_OUTRIGHT));
    setPropertyType(kind);
  };

  const handleTabChange = (nextTab: InventoryTab) => {
    setTab(nextTab);
    if (!editingId) {
      setPropertyCode('TLC-'+crypto.randomUUID());
    }
    if (nextTab === InventoryTab.SHOP_LEASE || nextTab === InventoryTab.SHOP_OUTRIGHT) {
      setPropertyType('Retail');
    } else if (TAB_METADATA[nextTab].portfolio === 'Residential') {
      setPropertyType('Apartment');
    } else {
      setPropertyType('Office');
    }
  };

  const linkedProject = useMemo(
    () => (selectedProjectId ? projects.find((p) => p.id === selectedProjectId) ?? null : null),
    [projects, selectedProjectId]
  );

  const linkedProjectInheritance = useMemo(
    () =>
      linkedProject
        ? deriveProjectInheritance(linkedProject, {
            location,
            developerName,
            possession,
            powerBackupStatus: unitSpecs.powerBackupStatus,
            waterSupplyStatus: unitSpecs.waterSupplyStatus,
            isRental,
            canonicalLocations: CANONICAL_PUNE_LOCATIONS,
          })
        : null,
    [linkedProject, location, developerName, possession, unitSpecs.powerBackupStatus, unitSpecs.waterSupplyStatus, isRental]
  );

  const handlePickProject = (prId: string) => {
    const found = projects.find((p) => p.id === prId);
    if (!found) return;
    const inherited = deriveProjectInheritance(found, {
      location,
      developerName,
      possession,
      powerBackupStatus: unitSpecs.powerBackupStatus,
      waterSupplyStatus: unitSpecs.waterSupplyStatus,
      isRental,
      canonicalLocations: CANONICAL_PUNE_LOCATIONS,
    });
    setSelectedProjectId(inherited.projectId);
    setProjectName(inherited.projectName);
    setProjectSearch(inherited.projectName);
    setDeveloperName(inherited.developerName);
    if (inherited.location) {
      setLocation(inherited.location);
      setLocalSearch(false);
    }
    if (inherited.inheritedFields.possession) {
      setPossession(inherited.inheritedFields.possession);
    }
    if (inherited.inheritedFields.powerBackupStatus || inherited.inheritedFields.waterSupplyStatus) {
      setUnitSpecs((prev) => ({
        ...prev,
        ...(inherited.inheritedFields.powerBackupStatus && !prev.powerBackupStatus
          ? { powerBackupStatus: inherited.inheritedFields.powerBackupStatus }
          : {}),
        ...(inherited.inheritedFields.waterSupplyStatus && !prev.waterSupplyStatus
          ? { waterSupplyStatus: inherited.inheritedFields.waterSupplyStatus }
          : {}),
      }));
    }
    const inheritedSuffix =
      inherited.inheritedFieldLabels.length > 0
        ? ` · Inherited: ${inherited.inheritedFieldLabels.join(', ')}`
        : '';
    notify(
      `Linked project ${found.officialName} (${found.reraNumber || 'Directory'})${inheritedSuffix}`,
      'info'
    );
  };

  const handleCreateInlineProject = async () => {
    if (!projectName.trim() || !location.trim()) {
      notify('Enter both the project/building name and locality before requesting a new directory project.', 'warning');
      return;
    }
    if (submittingNewProject) return;
    setSubmittingNewProject(true);
    try {
      const res = await tlcApi.submitNewProjectRequest({
        officialName: projectName.trim(),
        locality: location.trim(),
        developerName: developerName.trim() || undefined,
        reraNumber: newProjRera.trim() || undefined,
        category: propertyType || 'Commercial',
      });
      if (res.ok) {
        notify(`New project request for "${projectName.trim()}" submitted to TLC Super Admin for directory review.`, 'success');
        setShowNewProject(false);
      } else {
        notify(res.message || 'Could not submit new project request right now.', 'warning');
      }
    } finally {
      setSubmittingNewProject(false);
    }
  };

  // Reusable approved Project & Tower photographs for the currently selected project
  const reusableProjectPhotos = useMemo(() => {
    const key = normalizeProjectKey(projectName);
    if (!key) return [];
    return centralMediaLibrary.filter((m) => {
      if (!m.approvedForPublic || (m.approvalStatus && m.approvalStatus !== 'Approved')) return false;
      const sc = m.scope || suggestScopeForCategory(m.category);
      if (sc === 'UNIT') return false;
      if (sc === 'TOWER' && (!towerName.trim() || !m.towerName?.trim() || m.towerName.trim().toLowerCase().replace(/\s+/g, ' ') !== towerName.trim().toLowerCase().replace(/\s+/g, ' '))) return false;
      const mKey = normalizeProjectKey(m.projectName);
      return (
        m.projectId && selectedProjectId ? m.projectId === selectedProjectId : Boolean(mKey && mKey === key)
      );
    });
  }, [centralMediaLibrary, projectName, selectedProjectId, towerName]);

  const handleDefaultCategoryChange = (nextCategory: MediaCategory) => {
    setDefaultMediaCategory(nextCategory);
    const suggested = suggestScopeForCategory(nextCategory);
    setDefaultMediaScope(suggested);
  };

  const [draggedPhotoIdx, setDraggedPhotoIdx] = useState<number | null>(null);
  const [dragOverPhotoIdx, setDragOverPhotoIdx] = useState<number | null>(null);

  const reorderMediaByIndex = (fromIdx: number, toIdx: number) => {
    if (photoBatchLock.current || fromIdx === toIdx || fromIdx < 0 || toIdx < 0) return;
    setMediaItems((prev) => {
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      if (!moved) return prev;
      next.splice(toIdx, 0, moved);
      return next.map((item, idx) => ({
        ...item,
        isCover: idx === 0,
        displayOrder: idx,
      }));
    });
  };

  const [retryPhotos,setRetryPhotos]=useState<File[]>([]);
  const batchContext=JSON.stringify([getSessionGeneration(),activeAccount.id,editingId,propertyCode,selectedProjectId,projectName,towerName,defaultMediaScope,defaultMediaCategory,watermarkEnabled]);
  const batchVersion=useRef(0);
  useEffect(()=>{
    setRetryPhotos([]);
    setPhotoBatchProgress(null);
    return ()=>{batchVersion.current++;};
  },[batchContext]);

  const handleProcessPhotoFiles = async (files: FileList | File[]) => {
    const rawFiles = Array.from(files);
    if (rawFiles.length === 0 || mediaUploading || photoBatchLock.current) return;
    const remainingSlots = MAX_PROPERTY_PHOTOS - mediaItems.length;
    if (remainingSlots <= 0) {
      notify(`Maximum ${MAX_PROPERTY_PHOTOS} photos allowed per listing. Remove an existing photo before adding more.`, 'warning');
      return;
    }
    const arr = rawFiles.length > remainingSlots ? rawFiles.slice(0, remainingSlots) : rawFiles;
    if (rawFiles.length > remainingSlots) {
      notify(`Only ${remainingSlots} more photo(s) can be added (maximum ${MAX_PROPERTY_PHOTOS} per listing).`, 'warning');
    }
    if (defaultMediaScope === 'TOWER' && !towerName.trim()) { notify('Enter the actual tower name before adding tower photos.', 'warning'); return; }
    const version=batchVersion.current;
    const sessionAtStart=getSessionGeneration();
    const currentBatch=()=>version===batchVersion.current && sessionAtStart===getSessionGeneration();
    const failures:File[]=[];
    setRetryPhotos([]);
    photoBatchLock.current = true;
    setMediaUploading(true);
    setMediaUploadError(null);
    setPhotoBatchProgress({ processed: 0, total: arr.length, staged: 0, skipped: 0, failed: 0 });
    const today = new Date().toISOString().slice(0, 10);
    const added: PropertyMediaItem[] = [];
    let totalSavedKb = 0;
    let processed = 0;
    let skipped = 0;
    let failed = 0;

    for (const file of arr) {
      try {
        if(!currentBatch())break;
        const compressed = await compressImageFileToDataUrl(file, 1280, 0.78);
        if(!currentBatch())break;
        const dupByChecksum = [...mediaItems, ...added, ...centralMediaLibrary].some((m) => (Boolean(m.checksum) && m.checksum === compressed.checksum) || m.url === compressed.url);
        if (dupByChecksum) {
          skipped += 1;
          notify(`Duplicate image content detected for "${file.name}" — skipped automatically.`, 'warning');
          continue;
        }
        totalSavedKb += Math.max(
          0,
          Math.round((compressed.originalSizeBytes - compressed.sizeBytes) / 1024)
        );
        added.push({
          id: `media-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          url: compressed.url,
          category: defaultMediaCategory,
          caption: '',
          displayOrder: mediaItems.length + added.length,
          scope: defaultMediaScope,
          projectId: selectedProjectId || undefined,
          projectName: projectName.trim() || undefined,
          towerName: defaultMediaScope === 'TOWER' ? towerName.trim() : undefined,
          propertyId: editingId || undefined,
          propertyCode: propertyCode.trim().toUpperCase(),
          isCover: mediaItems.length === 0 && added.length === 0,
          // Never publish photographs automatically without approval
          approvedForPublic: false,
          approvalStatus: 'Pending Review',
          watermarked: watermarkEnabled,
          fileName: file.name,
          sizeBytes: compressed.sizeBytes,
          checksum: compressed.checksum,
          uploadedBy: activeAccount.name,
          uploadedByRole: activeAccount.role,
          usageRights:
            activeAccount.role === UserRole.OWNER
              ? 'Owner Authorized'
              : activeAccount.role === UserRole.DEVELOPER
                ? 'Developer Official Asset'
                : activeAccount.role === UserRole.BROKER
                  ? 'Broker Submitted (Restricted)'
                  : 'TLC Field Team Verified',
          addedAt: today,
        });
      } catch (err) {
        if(!currentBatch())break;
        failures.push(file);
        failed += 1;
        const msg = err instanceof Error ? err.message : `Could not process ${file.name}`;
        setMediaUploadError(msg);
        notify(msg, 'warning');
      } finally {
        processed += 1;
        if(currentBatch())setPhotoBatchProgress({ processed, total: arr.length, staged: added.length, skipped, failed });
      }
    }

    if(!currentBatch()){
      photoBatchLock.current=false;
      setMediaUploading(false);
      return;
    }
    setRetryPhotos(failures);
    if (added.length > 0) {
      setMediaItems((prev) => [...prev, ...added]);
      notify(
        `Staged ${added.length} optimized photo(s) as ${defaultMediaScope} scope${totalSavedKb > 0 ? ` (saved ${totalSavedKb} KB)` : ''} — Save the property to submit for review`,
        failed > 0 ? 'warning' : 'success'
      );
    }
    photoBatchLock.current = false;
    setMediaUploading(false);
  };

  const handleAddPhotoUrl = () => {
    const clean = photoUrlInput.trim();
    if (!clean || mediaUploading || photoBatchLock.current) return;
    if (mediaItems.length >= MAX_PROPERTY_PHOTOS) {
      notify(`Maximum ${MAX_PROPERTY_PHOTOS} photos allowed per listing. Remove an existing photo before adding more.`, 'warning');
      return;
    }
    if (defaultMediaScope === 'TOWER' && !towerName.trim()) { notify('Enter the actual tower name before adding tower photos.', 'warning'); return; }
    try { const parsed = new URL(clean); if (!['https:', 'http:'].includes(parsed.protocol)) throw new Error(); } catch { notify('Enter a valid HTTP or HTTPS image URL.', 'warning'); return; }
    if (
      mediaItems.some((m) => m.url === clean) ||
      centralMediaLibrary.some((m) => m.url === clean)
    ) {
      notify('Duplicate warning: This image URL is already in the gallery or central library.', 'warning');
      return;
    }
    setMediaItems((prev) => [
      ...prev,
      {
        id: `media-${Date.now()}`,
        url: clean,
        category: defaultMediaCategory,
        scope: defaultMediaScope,
        projectId: selectedProjectId || undefined,
        projectName: projectName.trim() || undefined,
        towerName: defaultMediaScope === 'TOWER' ? towerName.trim() : undefined,
        propertyCode: propertyCode.trim().toUpperCase(),
        isCover: prev.length === 0,
        displayOrder: prev.length,
        approvedForPublic: false,
        approvalStatus: 'Pending Review',
        watermarked: watermarkEnabled,
        uploadedBy: activeAccount.name,
        uploadedByRole: activeAccount.role,
        addedAt: new Date().toISOString().slice(0, 10),
      },
    ]);
    setPhotoUrlInput('');
  };

  const moveMedia = (idx: number, dir: -1 | 1) => {
    if (photoBatchLock.current) return;
    const target = idx + dir;
    if (target < 0 || target >= mediaItems.length) return;
    setMediaItems((prev) => {
      const copy = [...prev];
      const [picked] = copy.splice(idx, 1);
      copy.splice(target, 0, picked);
      return copy.map((item, i) => ({ ...item, isCover: i === 0, displayOrder: i }));
    });
  };

  const setAsCover = (idx: number) => {
    if (photoBatchLock.current || idx === 0) return;
    setMediaItems((prev) => {
      const copy = [...prev];
      const [picked] = copy.splice(idx, 1);
      return [picked, ...copy].map((item, i) => ({ ...item, isCover: i === 0, displayOrder: i }));
    });
  };

  const saveListing = async (intent: 'draft' | 'review' | 'publish') => {
    if (savingRef.current || saving || photoBatchLock.current || mediaUploading || loadingEdit) return;
    const session = getSessionGeneration();
    const formVersion = requestId.current;
    const isCurrent = () => session === getSessionGeneration() && formVersion === requestId.current;
    if(!editingId && (!picked||!kindPicked)){notify('Choose transaction and property type first.','warning');return;}
    const categoryCheck = validateCommercialSubtypeSelection({
      portfolio: meta.portfolio,
      propertyType,
      tab,
    });
    if (!categoryCheck.valid || !categoryCheck.normalizedCategory) {
      notify(categoryCheck.error || 'Select a valid commercial asset category.', 'warning');
      return;
    }
    if(paired && (intent!=='review'||!Number.isSafeInteger(secondAmount)||secondAmount<=(isRental?500:0)||amountNum<=0)){
      notify('Enter both asking amounts in full rupees before submitting for review.','warning');return;
    }
    if (!location.trim() || !projectName.trim() || !propertyCode.trim() || exactCodeConflict) {
      notify('Check the location, project and possible duplicates.', 'warning');
      return;
    }
    if (intent !== 'draft' && blockingUnitConflict && (!canApprove || !duplicateAcknowledged)) {
      notify(
        canApprove
          ? 'A matching active unit already exists in this project. Inspect the duplicate or confirm this is a distinct unit.'
          : 'An active commercial listing already exists for this project, unit, and transaction type.',
        'warning'
      );
      return;
    }
    if (intent === 'publish') {
      if (!canApprove) {
        notify('Only Managers or Admins can publish directly. Submitting for review instead.', 'warning');
        intent = 'review';
      } else if (missingForLive.length > 0) {
        notify(
          `Cannot publish live yet — missing: ${missingForLive.slice(0, 3).join(', ')}`,
          'warning'
        );
        return;
      }
    }
    if (intent !== 'draft') {
      if (!carpetNum || carpetNum <= 0 || amountNum <= 0 || !ownerName.trim() || !hasValidPhoneDigits(ownerPhone)) {
        notify('Enter Carpet Area, Asking Price/Rent, Owner/Source Name, and a valid 10-digit phone before submitting.', 'warning');
        return;
      }
      if (!completeness.ok) {
        notify(
          `Complete at least ${MIN_SUBMISSION_COMPLETENESS_PERCENT}% of applicable listing details (currently ${completeness.percent}%) before submitting, or Save as Draft. Missing: ${completeness.missingFields.slice(0, 3).join(', ')}`,
          'warning'
        );
        return;
      }
    }

    const today = new Date().toISOString().slice(0, 10);
    const finalItem: PropertyItem = {
      ...draftCandidate,
      propertyType: categoryCheck.normalizedCategory,
      id: editingId ?? `prop-${Date.now()}`,
      approvalStatus:
        intent === 'publish'
          ? 'Approved'
          : intent === 'review'
            ? 'Pending Review'
            : 'Draft',
      verificationStatus:
        intent === 'publish' ? VerificationStatus.VERIFIED : VerificationStatus.PENDING,
      lastVerifiedDate: intent === 'publish' ? today : '',
      verifiedBy: activeAccount.name,
      lastUpdated: today,
    };

    savingRef.current = true;
    setSaving(true);
    setResult('');
    try {
      const editAwareItem = editingId
        ? ({
            ...finalItem,
            gstIncluded: finalItem.gstApplicable ? (finalItem.gstIncluded ?? null) : null,
          } as unknown as PropertyItem)
        : finalItem;
      const request=paired?{...finalItem,secondListing:{...Object.fromEntries(Object.entries(terms).filter(([,v])=>v.trim())),amount:secondAmount}}:editAwareItem;
      const saved = await upsertProperty(request, !!editingId, {
        confirmDistinctUnit: Boolean(canApprove && blockingUnitConflict && duplicateAcknowledged),
      });
      if (!isCurrent()) return;
      if (!saved) {
        setResult('Save not confirmed. Your entries are still here.');
        return;
      }
      const pending = saved.mediaItems?.filter(m => !m.approvedForPublic || m.approvalStatus !== 'Approved').length || 0;
      const status = intent === 'publish' ? 'approved and verified' : saved.approvalStatus === 'Draft' ? 'saved as draft' : 'submitted for review';
      const message = paired?'Both listings submitted for separate review.':`${saved.propertyCode} ${status}.` + (pending ? ` ${pending} photos still need approval.` : '');
      if (!editingId) resetForm(tab);
      setResult(message);
      notify(message, 'success');
    } catch {
      if (isCurrent()) setResult('Save could not be confirmed. Check My Listings before retrying.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  // Bulk CSV Handlers
  const handleParseCsv = (raw: string, sample = false) => {
    if (csvLock.current) return;
    csvRead.current++;
    setExcluded([]);setProcessed(0);setBatchTotal(0);
    setCsvSample(sample);
    setCsvResults([]);
    setCsvText(raw);
    const rows = parseBulkPropertyCsv(raw, properties, {
      id: activeAccount.id,
      name: activeAccount.name,
      role: activeAccount.role,
    });
    setCsvPreviews(rows);
  };

  const handleCsvFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const session=getSessionGeneration(),read=++csvRead.current;
    const reader = new FileReader();
    reader.onerror=()=>{if(read===csvRead.current&&session===getSessionGeneration())notify('Cannot read file. Try exporting as CSV again.','warning');};
    reader.onload = () => {
      if(read!==csvRead.current||session!==getSessionGeneration())return;
      if (typeof reader.result === 'string') {
        handleParseCsv(reader.result);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleDownloadSampleCsv = () => {
    const blob = new Blob([SAMPLE_UPLOAD_CSV], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'tlc-property-upload-template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const eligible=useMemo(()=>csvPreviews.filter(r => r.isValidForImport && r.property.portfolio === 'Commercial' && !r.duplicates.some(d => d.reason !== 'Similar Floor & Carpet Area') && !csvResults.some(result => result.code === r.property.propertyCode && result.status === 'saved')),[csvPreviews,csvResults]);
  const selectedRows=eligible.filter(r=>!excluded.includes(r.rowIndex));
  const handleImportValidCsv = async () => {
    if (csvLock.current || csvSample) return;
    const candidates = selectedRows;
    if (!candidates.length) { notify('No eligible commercial rows to import.', 'warning'); return; }
    const session=getSessionGeneration();
    const controller=new AbortController();
    csvAbort.current=controller;
    csvRead.current++;setBatchTotal(candidates.length);setProcessed(0);setStopping(false);
    csvLock.current = true;
    setCsvImporting(true);
    try {
      const result = await bulkUpsertProperties(candidates.map(r => r.property),{signal:controller.signal,progress:setProcessed});
      if(session!==getSessionGeneration())return;
      setCsvResults(prev => [...prev.filter(r=>!result.results.some(next=>next.code===r.code)),...result.results]);
      const attempted=new Set(result.results.map(r=>r.code));
      setExcluded(prev=>Array.from(new Set([...prev,...candidates.filter(r=>attempted.has(r.property.propertyCode)).map(r=>r.rowIndex)])));
      const saved = result.results.filter(r => r.status === 'saved').length;
      notify(`${saved} of ${candidates.length} submitted to the server for review. Check the row results.`, saved === candidates.length ? 'success' : 'warning');
    } catch {
      if(session===getSessionGeneration()){
        setExcluded(csvPreviews.map(r=>r.rowIndex));
        notify('Import interrupted. Check saved listings before selecting rows again.','warning');
      }
    } finally {
      csvAbort.current=null;
      csvLock.current = false;
      setCsvImporting(false);
    }
  };

  // WhatsApp Extractor Handler
  const handleExtractWhatsApp = () => {
    if (!ENABLE_WHATSAPP_INTAKE || !waText.trim() || saving || mediaUploading || loadingEdit) return;
    if (editingId && !window.confirm('Start a new listing from this message? Unsaved changes to the current form will be discarded.')) return;
    const parsed = parseWhatsAppPropertyText(waText);
    resetForm(parsed.tab);
    setWaHighlights(parsed.detectedHighlights);
    setTab(parsed.tab);
    clearOffer();setPicked(true);setKindPicked(true);
    setPropertyCode('TLC-'+crypto.randomUUID());
    if (parsed.projectName) {
      setProjectName(parsed.projectName);
      setProjectSearch(parsed.projectName);
    }
    setLocation(parsed.location);
    setUnitNumber(parsed.unitNumber);
    setFloor(parsed.floor);
    setCarpetArea(parsed.carpetAreaSqFt);
    setBuiltUpArea(parsed.builtUpAreaSqFt);
    setAmountStr(parsed.amountStr);
    setFurnishing(parsed.furnishing);
    setWorkstations(parsed.workstations);
    setCabins(parsed.cabins);
    setParking(parsed.parking);
    setBhk(parsed.bhk);
    setOwnerName(parsed.ownerName);
    setOwnerPhone(parsed.ownerPhone);
    setSource(parsed.source);
    setRemarks(parsed.remarks);
    notify('Extracted fields from message — review and complete before saving', 'success');
    setMode('single');
  };

  const handleSmartPostExtract = () => {
    if (!waText.trim() || saving || mediaUploading || loadingEdit) return;
    if (editingId && !window.confirm('Populate form from smart text? Unsaved changes to the current listing will be replaced.')) return;
    const parsed = parseWhatsAppPropertyText(waText);
    resetForm(parsed.tab);
    setWaHighlights(parsed.detectedHighlights);
    setTab(parsed.tab);
    clearOffer();
    setPicked(true);
    setKindPicked(true);
    setPropertyCode('TLC-' + crypto.randomUUID());
    if (parsed.projectName) {
      setProjectName(parsed.projectName);
      setProjectSearch(parsed.projectName);
      const matched = projects.find(
        (pr) =>
          pr.division === 'Commercial' &&
          pr.officialName.toLowerCase() === parsed.projectName.trim().toLowerCase()
      );
      if (matched) {
        setSelectedProjectId(matched.id);
        if (matched.developerName) setDeveloperName(matched.developerName);
        if (matched.locality) setLocation(matched.locality);
      }
    }
    if (parsed.location) setLocation(parsed.location);
    setUnitNumber(parsed.unitNumber);
    setFloor(parsed.floor);
    setCarpetArea(parsed.carpetAreaSqFt);
    setBuiltUpArea(parsed.builtUpAreaSqFt);
    setAmountStr(parsed.amountStr);
    setFurnishing(parsed.furnishing);
    setWorkstations(parsed.workstations);
    setCabins(parsed.cabins);
    setParking(parsed.parking);
    setOwnerName(parsed.ownerName);
    setOwnerPhone(parsed.ownerPhone);
    setSource(parsed.source);
    setRemarks(parsed.remarks);
    notify('AI Smart Post populated structured fields — review and Save Draft or Submit', 'success');
    setPostingMethod('detailed');
  };

  // Queue Data
  const submissionQueue = useMemo(
    () =>
      properties.filter(
        (p) =>
          p.archiveStatus === ArchiveStatus.ACTIVE &&
          (p.verificationStatus === VerificationStatus.PENDING ||
            p.approvalStatus === 'Pending Review' ||
            p.approvalStatus === 'Draft' ||
            p.approvalStatus === 'Returned for Correction')
      ),
    [properties]
  );

  const missingPhotosList = useMemo(
    () =>
      properties.filter(
        (p) => p.archiveStatus === ArchiveStatus.ACTIVE && !p.images?.length && !p.mediaItems?.length
      ),
    [properties]
  );

  const queueRows=useMemo(()=>{
    const words=queueQuery.trim().toLowerCase().split(/\s+/);
    return (queueFilter==='review'?submissionQueue:missingPhotosList).filter(item=>{
      if(queueFilter==='review'&&reviewStatus!=='All'&&item.approvalStatus!==reviewStatus)return false;
      const label=[item.propertyCode,item.projectName,item.location,item.propertyType].join(' ').toLowerCase();
      return words.every(word=>label.includes(word));
    });
  },[queueQuery,queueFilter,reviewStatus,submissionQueue,missingPhotosList]);

  const dqCarpet = Number(carpetArea) || 0;
  const dqBuiltUp = Number(builtUpArea) || 0;
  const dqAmount = Number(amountStr) || 0;
  const dqPsf = calculatePsfFromAmount(dqAmount, dqBuiltUp || dqCarpet);
  const dqReport = evaluatePropertyDataQuality({
    projectName,
    location,
    propertyType,
    carpetAreaSqFt: dqCarpet || null,
    builtUpAreaSqFt: dqBuiltUp || null,
    amountInr: dqAmount || null,
    psfRate: dqPsf || null,
    lastUpdatedAt: originalEdit?.lastUpdated ?? null,
    ownerName,
    ownerPhone,
  });

  return (
    <div className="space-y-3 sm:space-y-5">
      {/* Studio Mode Bar */}
      <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3 sm:p-4 flex flex-wrap items-center justify-between gap-2 sm:gap-4">
        <div>
          <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
            Submitting as <strong className="text-[#202629] dark:text-[#F5F5F2]">{activeAccount.name}</strong> ({activeAccount.role})
          </div>
          <h2 className="text-base font-bold mt-0.5">
            Property Upload &amp; Media Studio
          </h2>
        </div>

        <SegmentedButtons<UploadStudioMode>
          value={mode}
          onChange={(next) => setMode(next)}
          options={(
            [
              { value: 'single', label: 'Single Property Form' },
              { value: 'central-media', label: 'Media Library' },
              { value: 'whatsapp', label: 'WhatsApp / Smart Intake' },
              { value: 'bulk', label: 'Bulk CSV / Excel' },
              { value: 'queue', label: 'Review & Audit', count: submissionQueue.length },
            ] as { value: UploadStudioMode; label: string; count?: number }[]
          ).filter((opt) => ENABLE_WHATSAPP_INTAKE || opt.value !== 'whatsapp')}
        />
      </section>

      {/* MODE 1: SINGLE PROPERTY FORM + MEDIA STUDIO */}
      {mode === 'single' && (
        <div className="space-y-4 max-w-4xl mx-auto">
          <input
            ref={replacePhotoRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={handleReplacePhotoFile}
          />
          <section aria-label="Property data quality summary" className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                  Completion: <span className="font-mono-num">{dqReport.completionPercent}%</span>
                </span>
                {dqPsf > 0 && (
                  <span className="text-[#646D72] dark:text-[#9AA3A8] font-mono-num">
                    · Built-up PSF: ₹{dqPsf}/sq.ft
                  </span>
                )}
              </div>
              <span
                className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                  dqReport.publicationEligible
                    ? 'bg-[#DCFCE7] text-[#15803D] dark:bg-[#142D1E] dark:text-[#4ADE80]'
                    : 'bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]'
                }`}
              >
                {dqReport.publicationEligible ? 'Ready to publish' : 'Not publishable'}
              </span>
            </div>
            {dqReport.warnings.length > 0 && (
              <div className="space-y-1 border-t border-[#ECE9E3] dark:border-[#252C32] pt-2">
                {dqReport.warnings.map((w) => (
                  <p key={w.id} className="text-[11px] text-[#92400E] dark:text-[#FCD34D]">
                    {w.message}
                  </p>
                ))}
              </div>
            )}
          </section>
          <section aria-label="Property posting method" className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3 flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs">
              <strong className="text-[#202629] dark:text-[#F5F5F2]">
                {editingId ? `Editing ${propertyCode} · ` : ''}Posting Method:
              </strong>{' '}
              <span className="text-[#646D72] dark:text-[#9AA3A8]">
                {postingMethod === 'quick'
                  ? 'Quick Post (essential fields)'
                  : postingMethod === 'smart'
                    ? 'AI Smart Post (paste text to auto-fill)'
                    : 'Detailed Post (full specs & terms)'}
              </span>
            </div>
            <div role="group" aria-label="Select posting method" className="flex flex-wrap gap-1.5">
              {(
                [
                  ['quick', 'Quick Post'],
                  ['smart', 'AI Smart Post'],
                  ['detailed', 'Detailed Post'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={postingMethod === id}
                  onClick={() => setPostingMethod(id)}
                  className={`min-h-11 px-3 rounded-lg border text-xs font-semibold transition-colors ${
                    postingMethod === id
                      ? 'border-[#E96932] bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]'
                      : 'border-[#DCD8D0] dark:border-[#2F373D] text-[#525A5F] dark:text-[#A5AEB4]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </section>

          {postingMethod === 'smart' && (
            <section aria-label="AI Smart Post extractor" className="rounded-xl border border-[#E96932]/40 bg-[#FFF8F5] dark:bg-[#221A17] p-3.5 sm:p-4 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2]">AI Smart Post — Paste Listing Text</h3>
                  <p className="text-[#646D72] dark:text-[#9AA3A8]">
                    Paste WhatsApp/brochure text (project, locality, carpet/built-up sq.ft., rent/price, furnishing, parking) to auto-fill the form.
                  </p>
                </div>
              </div>
              <textarea
                rows={4}
                value={waText}
                onChange={(e) => setWaText(e.target.value)}
                placeholder="e.g. Gera Imperium Alpha Kharadi 1850 sq.ft. carpet office for lease @ ₹1,45,000/month, furnished, 25 workstations, 2 car parks..."
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] p-3 text-base sm:text-xs"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={!waText.trim() || saving || mediaUploading || loadingEdit}
                  onClick={handleSmartPostExtract}
                  className="min-h-11 px-4 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] font-semibold disabled:opacity-50"
                >
                  Extract &amp; Fill Listing
                </button>
                <button
                  type="button"
                  onClick={() => setPostingMethod('detailed')}
                  className="min-h-11 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-medium"
                >
                  Switch to Detailed Post
                </button>
              </div>
            </section>
          )}

          <div className="sticky top-14 z-20 rounded-xl border bg-white dark:bg-[#171C20] p-2.5 sm:p-3 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <strong>Listing completeness</strong>
              <span className="text-xs font-semibold text-[#646D72] dark:text-[#9AA3A8]">
                {progress}% details completed{picked && !completeness.ok ? ` (${MIN_SUBMISSION_COMPLETENESS_PERCENT}% required to submit)` : ''}
              </span>
            </div>
            <progress aria-label="Listing completeness" className="w-full h-2 accent-orange-600" max="100" value={progress}/><nav aria-label="Listing form sections" className="mt-2 flex gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">{[["Property","identity"],["Price & specs","pricing"],["Photos","media"],["Contacts","source"],["Review","review"]].map(([label,id])=><a key={id} href={"#tlc-upload-"+id} className="inline-flex min-h-11 shrink-0 items-center rounded-lg border px-2.5 text-xs font-semibold">{label}</a>)}</nav></div>

          {/* Left 2 Columns: Dynamic Form */}
          <div className="min-w-0 xl:col-span-2 space-y-3 sm:space-y-5">
            {/* Category & Reference */}
            <details open id="tlc-upload-identity" className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3.5 sm:p-5 scroll-mt-24 space-y-4 text-xs"><summary className="cursor-pointer min-h-11 text-sm font-semibold py-2">Property and location</summary>
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#F0EDE7] dark:border-[#232A30]">
                <div>
                  <h3 className="text-sm font-bold">
                    {editingId ? `Editing ${propertyCode}` : '1. Transaction, property and location'}
                  </h3>
                  <p className="text-[#646D72] dark:text-[#9AA3A8]">
                    Form adapts automatically for Office, Retail and Pre-Leased listings
                  </p>
                </div>
                {editingId && (
                  <button
                    type="button"
                    onClick={() => resetForm()}
                    className="px-2.5 py-1 rounded-md border border-[#DCD8D0] dark:border-[#2F373D] font-medium"
                  >
                    + Switch to New Upload
                  </button>
                )}
              </div>

              <div className="space-y-3">
                <strong>Transaction type</strong>
                <Choices label="Transaction type" options={['Lease','Sale','Pre-Leased']} value={editingId || picked ? transaction : ''}
                  choose={tx=>{selectKind(tx,propertyType);setPicked(true)}}/>
                {(editingId || picked) && <><strong>Property type</strong>
                  <Choices label="Property type" options={COMMERCIAL_ASSET_CATEGORIES} value={editingId || kindPicked ? propertyType : ''}
                    choose={kind=>{selectKind(transaction,kind);setKindPicked(true)}}/></>}
              </div>

              {/* Duplicate Warning Banner */}
              {duplicateMatches.length > 0 && (
                <div className={`rounded-lg border p-3 space-y-2 ${
                  exactCodeConflict || blockingUnitConflict
                    ? 'border-[#DC2626]/50 bg-[#FEF2F2] dark:bg-[#2A1515]'
                    : 'border-[#F59E0B]/50 bg-[#FFFBEB] dark:bg-[#282112]'
                }`}>
                  <div className={`flex items-center gap-1.5 font-semibold ${
                    exactCodeConflict || blockingUnitConflict
                      ? 'text-[#B91C1C] dark:text-[#FCA5A5]'
                      : 'text-[#B45309] dark:text-[#FCD34D]'
                  }`}>
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>
                      {exactCodeConflict || blockingUnitConflict
                        ? `Blocking Duplicate Detected (${duplicateMatches.length})`
                        : `Potential Duplicate Detected (${duplicateMatches.length})`}
                    </span>
                  </div>
                  {duplicateMatches.map((d) => (
                    <div
                      key={`${d.id}-${d.reason}`}
                      className="flex items-center justify-between gap-2 text-[11px]"
                    >
                      <span>
                        <strong>{d.propertyCode}</strong> · {d.projectName}{' '}
                        {d.towerName ? `(${d.towerName}) ` : ''}
                        {d.unitNumber ? `Unit ${d.unitNumber}` : ''} ({d.reason})
                      </span>
                      {d.property && (
                        <button
                          type="button"
                          onClick={() => onOpenProperty(d.property!)}
                          className="text-[#E96932] font-semibold hover:underline shrink-0"
                        >
                          Inspect
                        </button>
                      )}
                    </div>
                  ))}
                  {blockingUnitConflict && !exactCodeConflict && canApprove && (
                    <label className="flex items-start gap-2 pt-1.5 border-t border-[#DC2626]/20 text-[11px] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={duplicateAcknowledged}
                        onChange={(e) => setDuplicateAcknowledged(e.target.checked)}
                        className="mt-0.5 accent-[#E96932]"
                      />
                      <span>
                        Admin override: confirm this is a legitimate distinct unit or separate commercial mandate.
                      </span>
                    </label>
                  )}
                  {blockingUnitConflict && !exactCodeConflict && !canApprove && (
                    <p className="pt-1.5 border-t border-[#DC2626]/20 text-[11px] text-[#991B1B] dark:text-[#FCA5A5]">
                      An active listing already exists for this project, tower, unit, and transaction type. Contact TLC Admin if this is a distinct split unit.
                    </p>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">

                <div>
                  <label className="block font-medium mb-1">Pune Micro-Market *</label>
                  <input type="search" aria-label="Pune locality" placeholder="Type a locality" className="min-h-11 w-full rounded-lg border bg-transparent px-3 text-base"
                    value={location} onFocus={()=>setLocalSearch(true)} onChange={e=>{setLocation(e.target.value);setSelectedProjectId('');setLocalSearch(true)}}/>
                  {localSearch && <Choices label="Matching localities" options={CANONICAL_PUNE_LOCATIONS.filter(x=>x.toLowerCase().includes(location.trim().toLowerCase())).slice(0,6)}
                    value={location} choose={x=>{setLocation(x);setLocalSearch(false);setSelectedProjectId('')}}/>}

                </div>

                {/* Project Directory Search & Link */}
                <div className="sm:col-span-2">
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-medium">
                      Project / Building Name *{' '}
                      {selectedProjectId && (
                        <span className="text-[#16A34A] font-mono-num ml-1">
                          ({selectedProjectId})
                        </span>
                      )}
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowNewProject((v) => !v)}
                      aria-expanded={showNewProject}
                      className="min-h-11 text-xs font-semibold text-[#B84514] dark:text-[#F48A5D] hover:underline"
                    >
                      {showNewProject ? 'Hide New Project Form' : '+ Submit New Project to Directory'}
                    </button>
                  </div>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#737C82] absolute left-3 top-2.5" />
                    <input
                      type="text"
                      aria-label="Search or enter project name"
                      placeholder="Search existing project or building"
                      value={projectName}
                      onChange={(e) => {
                        setProjectName(e.target.value);
                        setProjectSearch(e.target.value);
                        setSelectedProjectId('');
                      }}
                      className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] pl-8 pr-3 py-2"
                    />
                  </div>
                  {projectSuggestions.length > 0 && !selectedProjectId && (
                    <div className="mt-1 max-h-[42vh] overflow-y-auto rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-[#F8F7F4] dark:bg-[#121619] divide-y divide-[#ECE9E3] dark:divide-[#252C32]">
                      {projectSuggestions.map((pr) => (
                        <button
                          key={pr.id}
                          type="button"
                          onClick={() => handlePickProject(pr.id)}
                          className="w-full min-h-11 text-left px-3 py-2 hover:bg-white dark:hover:bg-[#1C2226] flex items-center justify-between gap-2"
                        >
                          <span>
                            <strong>{pr.officialName}</strong> · {pr.locality}
                          </span>
                          <span className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                            {pr.developerName}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                  {linkedProject && linkedProjectInheritance && (
                    <div className="mt-2 rounded-lg border border-[#16A34A]/35 bg-[#F0FDF4] dark:bg-[#12241A] p-2.5 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-[#166534] dark:text-[#86EFAC]">
                          Linked Directory Project: {linkedProject.officialName} ({linkedProject.locality})
                          {reusableProjectPhotos.length > 0 && ` · ${reusableProjectPhotos.length} approved project photo(s) inheritable`}
                        </span>
                        {!editingId && (
                          <button
                            type="button"
                            onClick={() => setSelectedProjectId('')}
                            className="text-[11px] font-semibold text-[#B45309] dark:text-[#FCD34D] hover:underline"
                          >
                            Unlink project
                          </button>
                        )}
                      </div>
                      {linkedProjectInheritance.buildingSummary.length > 0 && (
                        <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-[#374151] dark:text-[#CBD5E1]">
                          {linkedProjectInheritance.buildingSummary.slice(0, 6).map((item) => (
                            <span key={item.label}>
                              <strong>{item.label}:</strong> {item.value}
                            </span>
                          ))}
                        </div>
                      )}
                      {linkedProjectInheritance.towers.length > 0 && (
                        <div className="space-y-1">
                          <span className="text-[11px] font-medium text-[#166534] dark:text-[#86EFAC]">
                            Quick-select tower / wing from project:
                          </span>
                          <Choices
                            label="Project towers"
                            options={linkedProjectInheritance.towers}
                            value={towerName}
                            choose={(tw) => setTowerName(tw)}
                          />
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {showNewProject && (
                  <div className="sm:col-span-2 rounded-lg border border-[#E96932]/40 bg-[#FFF8F5] dark:bg-[#211A17] p-3 grid grid-cols-1 sm:grid-cols-3 gap-2 items-end">
                    <div>
                      <label className="block font-medium mb-1">Developer Name</label>
                      <input
                        type="text"
                        placeholder="e.g. Panchshil Realty"
                        value={developerName}
                        onChange={(e) => setDeveloperName(e.target.value)}
                        className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-2.5 py-1.5"
                      />
                    </div>
                    <div>
                      <label className="block font-medium mb-1">MahaRERA No.</label>
                      <input
                        type="text"
                        placeholder="e.g. P521000..."
                        value={newProjRera}
                        onChange={(e) => setNewProjRera(e.target.value)}
                        className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-2.5 py-1.5 font-mono-num"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={submittingNewProject}
                      onClick={() => void handleCreateInlineProject()}
                      className="min-h-11 px-3 py-1.5 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] font-semibold disabled:opacity-50"
                    >
                      {submittingNewProject ? 'Submitting…' : 'Submit New Project Request'}
                    </button>
                  </div>
                )}

                <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-medium mb-1">Tower / Wing (For Tower Media Library)</label>
                    <input
                      type="text"
                      placeholder="e.g. Tower 1, Tower 2"
                      value={towerName}
                      onChange={(e) => setTowerName(e.target.value)}
                      className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm focus-visible:outline-2 focus-visible:outline-[#E96932]"
                    />
                  </div>

                  <div>
                    <label className="block font-medium mb-1">Unit / Office / Flat No. (Confidential)</label>
                    <input
                      type="text"
                      placeholder="Confidential unit / office no."
                      value={unitNumber}
                      onChange={(e) => setUnitNumber(e.target.value)}
                      className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm focus-visible:outline-2 focus-visible:outline-[#E96932]"
                    />
                  </div>

                  <div>
                    <label className="block font-medium mb-1">Floor</label>
                    <input
                      type="text"
                      placeholder="e.g. 4th"
                      value={floor}
                      onChange={(e) => setFloor(e.target.value)}
                      className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm focus-visible:outline-2 focus-visible:outline-[#E96932]"
                    />
                  </div>
                </div>
              </div>
            </details>

            {/* Area, Pricing & Category Parameters */}
            <details open id="tlc-upload-pricing" className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3.5 sm:p-5 scroll-mt-24 space-y-4 text-xs"><summary className="cursor-pointer min-h-11 text-sm font-semibold py-2">Area, pricing and specifications</summary>
              <div className="pb-3 border-b border-[#F0EDE7] dark:border-[#232A30]">
                <h3 className="text-sm font-bold">2. Area, Pricing &amp; Category Specifications</h3>
              </div>

              {!isResi && (editingId || (picked && kindPicked)) && <SpecReview
                key={JSON.stringify([activeAccount.id,getSessionGeneration(),editingId,propertyCode,tab,propertyType,selectedProjectId,unitNumber,priceMode])}
                busy={saving||mediaUploading||loadingEdit}
                projects={projects} location={location}
                allowPlace={!selectedProjectId&&!projectName.trim()&&!developerName.trim()&&!mediaItems.length}
                applyPlace={(id,area)=>{if(id)handlePickProject(id);setLocation(area);setLocalSearch(false);}}
                fields={[
                  {key:'rent',label:'Monthly rent',value:amountStr,apply:setAmountStr,visible:isRental,financial:true},
                  {key:'sale',label:'Asking price',value:amountStr,apply:setAmountStr,visible:!isRental,financial:true},
                  {key:'currentRent',label:'Current monthly rent',value:preLeasedRent,apply:setPreLeasedRent,visible:tab===InventoryTab.PRE_LEASED,financial:true},
                  {key:'depositMonths',label:'Security deposit',value:depositText,apply:setDepositText,visible:isRental,financial:true},
                  {key:'carpet',label:'Carpet · sq ft',value:carpetArea,apply:setCarpetArea,visible:true},
                  {key:'built',label:'Built-up · sq ft',value:builtUpArea,apply:setBuiltUpArea,visible:true},
                  {key:'saleable',label:'Saleable · sq ft',value:saleableArea,apply:setSaleableArea,visible:true},
                  {key:'washrooms',label:'Washrooms',value:bathrooms,apply:setBathrooms,visible:true},
                  {key:'power',label:'Power · kW',value:powerLoadKw,apply:setPowerLoadKw,visible:!isShop},
                  {key:'height',label:'Ceiling · ft',value:ceilingHeightFt,apply:setCeilingHeightFt,visible:!isShop},
                  {key:'seats',label:'Workstations',value:workstations,apply:setWorkstations,visible:!isShop && furnishing!==FurnishingType.BARE_SHELL},
                  {key:'cabins',label:'Cabins',value:cabins,apply:setCabins,visible:!isShop && furnishing!==FurnishingType.BARE_SHELL},
                  {key:'tenure',label:'Tenure · months',value:leaseTenureMonths,apply:setLeaseTenureMonths,visible:isRental},
                  {key:'lock',label:'Lock-in · months',value:lockInMonths,apply:setLockInMonths,visible:isRental},
                  {key:'free',label:'Rent-free · days',value:rentFreeDays,apply:setRentFreeDays,visible:isRental},
                ]}/>}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium mb-1">Carpet Area (Sq.Ft) *</label>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="1"
                    step="any"
                    value={carpetArea}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCarpetArea(val);
                      const c = Number(val);
                      if (Number.isFinite(c) && c > 0 && loadingPreset > 0) {
                        const nextBua = calculateBuiltUpFromCarpet(c, loadingPreset);
                        if (nextBua) setBuiltUpArea(String(nextBua));
                      }
                    }}
                    className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm focus-visible:outline-2 focus-visible:outline-[#E96932] font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Built-up Area (Sq.Ft)</label>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="any"
                    value={builtUpArea}
                    onChange={(e) => setBuiltUpArea(e.target.value)}
                    className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm focus-visible:outline-2 focus-visible:outline-[#E96932] font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Saleable Area (Sq.Ft)</label>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="any"
                    value={saleableArea}
                    onChange={(e) => setSaleableArea(e.target.value)}
                    className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm focus-visible:outline-2 focus-visible:outline-[#E96932] font-mono-num"
                  />
                </div>

                <div className="sm:col-span-3 rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-[#F8F7F4] dark:bg-[#121619] p-2.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">
                      Auto-Convert Carpet ↔ Built-up (Approved Loading %)
                      {loadingPct !== null && (
                        <strong className="ml-2 text-[#B84514] dark:text-[#F48A5D]">
                          Current loading: {loadingPct.toFixed(1)}%
                        </strong>
                      )}
                    </span>
                    <div role="group" aria-label="Approved loading percentage" className="flex flex-wrap gap-1.5">
                      {APPROVED_LOADING_PRESETS.map((pct) => (
                        <button
                          key={pct}
                          type="button"
                          aria-pressed={loadingPreset === pct}
                          onClick={() => applyLoadingPercent(pct)}
                          className={`min-h-9 px-2.5 rounded-md border text-xs font-semibold ${
                            loadingPreset === pct
                              ? 'border-[#E96932] bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]'
                              : 'border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20]'
                          }`}
                        >
                          {pct}%
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div>
                  <label htmlFor="posting-amount" className="block font-medium mb-1">
                    {isRental ? 'Monthly Rent (INR) *' : 'Asking Price (INR) *'}
                  </label>
                  <input id="posting-amount" inputMode="numeric"
                    type="number"
                    min="1"
                    step="any"
                    value={amountStr}
                    onChange={(e) => setAmountStr(e.target.value)}
                    className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm focus-visible:outline-2 focus-visible:outline-[#E96932] font-mono-num"
                  />
                  {amountNum > 0 && (
                    <div role="status" className="mt-1 text-sm text-[#B84514] dark:text-[#F48A5D] font-semibold font-mono-num">
                      ₹{amountNum.toLocaleString('en-IN')} · {formatIndianCurrency(amountNum, isRental)}
                    {rateBua && <span className="block">₹{rateBua.toLocaleString('en-IN', { maximumFractionDigits: 2 })} / built-up sq.ft.</span>}
                    {carpetNum > 0 && <span className="block">₹{(calculatePsfFromTotal(amountNum, carpetNum) ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })} / carpet sq.ft.</span>}
                    </div>
                  )}
                </div>

                <div>
                  <label htmlFor="posting-psf" className="block font-medium mb-1">
                    Or Enter Rate (₹ / sq.ft.)
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      id="posting-psf"
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="any"
                      placeholder="e.g. 95"
                      value={psfInput}
                      onChange={(e) => handlePsfChange(e.target.value, psfBasis)}
                      className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm font-mono-num"
                    />
                    <div role="group" aria-label="PSF area basis" className="flex shrink-0 gap-1">
                      {(['builtup', 'carpet'] as const).map((basis) => (
                        <button
                          key={basis}
                          type="button"
                          aria-pressed={psfBasis === basis}
                          onClick={() => handlePsfChange(psfInput, basis)}
                          className={`min-h-11 rounded-lg border px-2.5 text-xs font-semibold transition-colors ${
                            psfBasis === basis
                              ? 'border-[#E96932] bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]'
                              : 'border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] text-[#525A5F] dark:text-[#C5CCD0]'
                          }`}
                        >
                          {basis === 'builtup' ? 'Built-up' : 'Carpet'}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {canApprove && <div>
                  <p className="block font-medium mb-1">Public price visibility</p>
                  <Choices label="Public price visibility" options={['Public price','Price on request']}
                    value={priceMode === 'public' ? 'Public price' : 'Price on request'}
                    choose={value=>setPriceMode(value === 'Public price' ? 'public' : 'on-request')}/>
                </div>}

                <div>
                  <label className="block font-medium mb-1">Furnishing / Fit-out</label>
                  <Choices label="Furnishing" options={Object.values(FurnishingType)} value={furnishing} choose={x=>setFurnishing(x as FurnishingType)}/>

                </div>

                {editingId && <div><p>Availability</p><Choices label="Availability" options={Object.values(AvailabilityStatus)} value={availability} choose={x=>setAvailability(x as AvailabilityStatus)}/></div>}
                {isRental ? <div><p>Available from</p>
                  <Choices label="Available from" options={['Immediately','Choose date']} value={possession==='Immediately'?'Immediately':possession?'Choose date':''}
                    choose={x=>setPossession(x==='Immediately'?x:new Date().toISOString().slice(0,10))}/>
                  {possession && possession!=='Immediately' && <input aria-label="Available from date" type="date" value={possession} className="min-h-11 rounded border bg-transparent" onChange={e=>setPossession(e.target.value)}/>}</div>
                  : <label>Possession terms<input className="w-full min-h-11 rounded border bg-transparent px-3" value={possession} onChange={e=>setPossession(e.target.value)}/></label>}

                <div>
                  <label className="block font-medium mb-1">Parking</label>
                  <div className="flex flex-wrap gap-1 mb-1.5">
                    {['1 Covered', '2 Covered', '3+ Covered', 'Open', 'None'].map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        aria-pressed={parking === opt}
                        onClick={() => setParking(opt)}
                        className={`min-h-8 rounded-md border px-2 text-[11px] font-medium ${
                          parking === opt
                            ? 'border-[#E96932] bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]'
                            : 'border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619]'
                        }`}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    placeholder="e.g. 2 Covered Car Parks"
                    value={parking}
                    onChange={(e) => setParking(e.target.value)}
                    className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm focus-visible:outline-2 focus-visible:outline-[#E96932]"
                  />
                </div>

                <div>
                  <label className="block font-medium mb-1">Maintenance Charges</label>
                  <input
                    type="text"
                    placeholder="e.g. ₹8/sq.ft. CAM"
                    value={maintenanceText}
                    onChange={(e) => setMaintenanceText(e.target.value)}
                    className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm focus-visible:outline-2 focus-visible:outline-[#E96932]"
                  />
                </div>
              </div>

              {/* Dynamic Lease Terms */}
              {isRental && (
                <div className="pt-3 border-t border-[#F0EDE7] dark:border-[#232A30] grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block font-medium mb-1">Security Deposit</label>
                    <input
                      type="text"
                      value={depositText}
                      onChange={(e) => setDepositText(e.target.value)}
                      className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm focus-visible:outline-2 focus-visible:outline-[#E96932]"
                    />
                    <div className="mt-1 flex flex-wrap gap-1">
                      {['3 Months', '6 Months', '12 Months'].map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => setDepositText(opt)}
                          className={`min-h-7 rounded border px-1.5 text-[10px] font-medium ${
                            depositText === opt
                              ? 'border-[#E96932] bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]'
                              : 'border-[#DCD8D0] dark:border-[#2F373D]'
                          }`}
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className="block font-medium mb-1">Tenure (Months)</label>
                    <input
                      type="number"
                      inputMode="numeric"
                      min="0"
                      value={leaseTenureMonths}
                      onChange={(e) => setLeaseTenureMonths(e.target.value)}
                      className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm focus-visible:outline-2 focus-visible:outline-[#E96932] font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="block font-medium mb-1">Lock-in (Months)</label>
                    <input
                      type="number"
                      inputMode="numeric"
                      min="0"
                      value={lockInMonths}
                      onChange={(e) => setLockInMonths(e.target.value)}
                      className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm focus-visible:outline-2 focus-visible:outline-[#E96932] font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="block font-medium mb-1">Rent-Free (Days)</label>
                    <input
                      type="number"
                      inputMode="numeric"
                      min="0"
                      value={rentFreeDays}
                      onChange={(e) => setRentFreeDays(e.target.value)}
                      className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm focus-visible:outline-2 focus-visible:outline-[#E96932] font-mono-num"
                    />
                  </div>
                </div>
              )}

              {isRental && <label className="block font-medium">Rent escalation terms<input type="text" value={escalationText} onChange={e=>setEscalationText(e.target.value)} placeholder="e.g. 5% annually" className="mt-1 w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm"/></label>}
              {!isResi && <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 border-t border-[#ECE9E3] dark:border-[#232A30] pt-3">
                <label className="block font-medium">Washrooms<input type="number" inputMode="numeric" min="0" value={bathrooms} onChange={e=>setBathrooms(e.target.value)} className="mt-1 w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 text-base sm:text-sm font-mono-num"/></label>
                {!isShop && <><label className="block font-medium">Ceiling height (ft)<input type="number" inputMode="decimal" min="0" step="any" value={ceilingHeightFt} onChange={e=>setCeilingHeightFt(e.target.value)} className="mt-1 w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 text-base sm:text-sm font-mono-num"/></label>
                <label className="block font-medium">Power load (kW)<input type="number" inputMode="decimal" min="0" step="any" value={powerLoadKw} onChange={e=>setPowerLoadKw(e.target.value)} className="mt-1 w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 text-base sm:text-sm font-mono-num"/></label></>}
              </div>}

              {!isResi && (
                <fieldset className="grid grid-cols-1 gap-4 border-t pt-3 lg:grid-cols-2">
                  <legend className="text-sm font-semibold">Unit facilities &amp; compliance</legend>
                  {unitSpecificationFields.map(([key,label])=>{
                    const states = legalSpecificationField(key) ? legalEvidenceStates : specificationStates;
                    const options = states.filter(v=>v!=='Verified by TLC'||canApprove);
                    return (
                      <div key={key} className="min-w-0">
                        <p className="mb-2 text-sm font-medium">{label}</p>
                        <Choices label={label} options={options.map(v=>v || 'Not recorded')}
                          value={unitSpecs[key] || 'Not recorded'}
                          choose={choice=>setUnitSpecs(v=>({...v,[key]:choice==='Not recorded'?'':choice}))}/>
                      </div>
                    );
                  })}
                  <p className="text-xs text-slate-500 lg:col-span-2">Compliance status is an internal record, not a certification. Confirm source documents before verification.</p>
                </fieldset>
              )}
              {/* Dynamic Commercial Land / Plot Specs */}
              {isLand && (
                <div className="pt-3 border-t border-[#F0EDE7] dark:border-[#232A30] grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block font-medium mb-1">Land Area (Guntha)</label>
                    <input
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="any"
                      value={landAreaGuntha}
                      onChange={(e) => setLandAreaGuntha(e.target.value)}
                      placeholder="e.g. 40"
                      className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm focus-visible:outline-2 focus-visible:outline-[#E96932] font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="block font-medium mb-1">Land Area (Acres)</label>
                    <input
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="any"
                      value={landAreaAcres}
                      onChange={(e) => setLandAreaAcres(e.target.value)}
                      placeholder="e.g. 1.5"
                      className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm focus-visible:outline-2 focus-visible:outline-[#E96932] font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="block font-medium mb-1">FSI Potential</label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={fsiPotential}
                      onChange={(e) => setFsiPotential(e.target.value)}
                      placeholder="e.g. 2.5 FSI"
                      className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm focus-visible:outline-2 focus-visible:outline-[#E96932]"
                    />
                  </div>
                  <div>
                    <label className="block font-medium mb-1">Zoning / Land Use</label>
                    <input
                      type="text"
                      value={zoningType}
                      onChange={(e) => setZoningType(e.target.value)}
                      placeholder="Commercial / IT / MIDC"
                      className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm focus-visible:outline-2 focus-visible:outline-[#E96932]"
                    />
                  </div>
                </div>
              )}

              {/* Dynamic Commercial Office Specs */}
              {!isResi && !isShop && !isLand && (
                <div className="pt-3 border-t border-[#F0EDE7] dark:border-[#232A30] grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block font-medium mb-1">Building Grade</label>
                    <Choices label="Building grade" options={['Grade A+','Grade A','Grade B','Boutique']} value={buildingGrade} choose={x=>setBuildingGrade(x as typeof buildingGrade)}/>

                  </div>
                  {furnishing!==FurnishingType.BARE_SHELL && <>
                  <div>
                    <label className="block font-medium mb-1">Workstations</label>
                    <input
                      type="number"
                      inputMode="numeric"
                      min="0"
                      value={workstations}
                      onChange={(e) => setWorkstations(e.target.value)}
                      className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm focus-visible:outline-2 focus-visible:outline-[#E96932] font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="block font-medium mb-1">Cabins</label>
                    <input
                      type="number"
                      inputMode="numeric"
                      min="0"
                      value={cabins}
                      onChange={(e) => setCabins(e.target.value)}
                      className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm focus-visible:outline-2 focus-visible:outline-[#E96932] font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="block font-medium mb-1">Conference Rooms</label>
                    <input
                      type="number"
                      inputMode="numeric"
                      min="0"
                      value={conferenceRooms}
                      onChange={(e) => setConferenceRooms(e.target.value)}
                      className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm focus-visible:outline-2 focus-visible:outline-[#E96932] font-mono-num"
                    />
                  </div>
                  </>}
                </div>
              )}

              {/* Dynamic Retail / Showroom / F&B Specs */}
              {isShop && (
                <div className="pt-3 border-t border-[#F0EDE7] dark:border-[#232A30] grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block font-medium mb-1">Frontage Width (Ft)</label>
                    <input
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="any"
                      value={frontageFt}
                      onChange={(e) => setFrontageFt(e.target.value)}
                      className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm focus-visible:outline-2 focus-visible:outline-[#E96932] font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="block font-medium mb-1">Road Width (Ft)</label>
                    <input
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="any"
                      value={roadWidthFt}
                      onChange={(e) => setRoadWidthFt(e.target.value)}
                      className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm focus-visible:outline-2 focus-visible:outline-[#E96932] font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="block font-medium mb-1">Ceiling Height (Ft)</label>
                    <input
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="any"
                      value={ceilingHeightFt}
                      onChange={(e) => setCeilingHeightFt(e.target.value)}
                      className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm focus-visible:outline-2 focus-visible:outline-[#E96932] font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="block font-medium mb-1">Power Load (kW)</label>
                    <input
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="any"
                      value={powerLoadKw}
                      onChange={(e) => setPowerLoadKw(e.target.value)}
                      className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm focus-visible:outline-2 focus-visible:outline-[#E96932] font-mono-num"
                    />
                  </div>
                </div>
              )}

              {/* Dynamic Pre-Leased Specs */}
              {tab === InventoryTab.PRE_LEASED && (
                <div className="pt-3 border-t border-[#F0EDE7] dark:border-[#232A30] grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-medium mb-1">Actual Monthly Rent (₹)</label>
                    <input type="number" inputMode="numeric" min="0" value={preLeasedRent} onChange={(e) => setPreLeasedRent(e.target.value)} placeholder="As per current lease" className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm focus-visible:outline-2 focus-visible:outline-[#E96932] font-mono-num" />
                  </div>
                  <div>
                    <label className="block font-medium mb-1">Gross Rental Yield %</label>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      value={Number(preLeasedRent) > 0 && amountNum > 0 ? (autoYield ?? 0).toFixed(2) : roiStr}
                      readOnly={Number(preLeasedRent) > 0 && amountNum > 0}
                      onChange={(e) => setRoiStr(e.target.value)}
                      placeholder="e.g. 7.8"
                      className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm focus-visible:outline-2 focus-visible:outline-[#E96932] font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="block font-medium mb-1">Sitting Tenant (Confidential)</label>
                    <input
                      type="text"
                      value={tenantName}
                      onChange={(e) => setTenantName(e.target.value)}
                      className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm focus-visible:outline-2 focus-visible:outline-[#E96932]"
                    />
                  </div>
                  <div>
                    <label className="block font-medium mb-1">Escalation Terms</label>
                    <input
                      type="text"
                      value={escalationText}
                      onChange={(e) => setEscalationText(e.target.value)}
                      className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm focus-visible:outline-2 focus-visible:outline-[#E96932]"
                    />
                  </div>
                </div>
              )}

              {/* Dynamic Residential Specs */}
              {isResi && (
                <div className="pt-3 border-t border-[#F0EDE7] dark:border-[#232A30] space-y-3">
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    <div className="col-span-2 sm:col-span-1">
                      <label className="block font-medium mb-1">BHK</label>
                      <div className="flex flex-wrap gap-1 mb-1.5">
                        {['1 BHK', '2 BHK', '3 BHK', '4 BHK', '4+ BHK'].map((opt) => (
                          <button
                            key={opt}
                            type="button"
                            aria-pressed={bhk === opt}
                            onClick={() => setBhk(opt)}
                            className={`min-h-8 rounded-md border px-2 text-[11px] font-medium ${
                              bhk === opt
                                ? 'border-[#E96932] bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]'
                                : 'border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619]'
                            }`}
                          >
                            {opt}
                          </button>
                        ))}
                      </div>
                      <input
                        type="text"
                        placeholder="e.g. 3 BHK"
                        value={bhk}
                        onChange={(e) => setBhk(e.target.value)}
                        className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm focus-visible:outline-2 focus-visible:outline-[#E96932]"
                      />
                    </div>
                    <div>
                      <label className="block font-medium mb-1">Bathrooms</label>
                      <input
                        type="number"
                        inputMode="numeric"
                        min="0"
                        value={bathrooms}
                        onChange={(e) => setBathrooms(e.target.value)}
                        className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm focus-visible:outline-2 focus-visible:outline-[#E96932] font-mono-num"
                      />
                    </div>
                    <div>
                      <label className="block font-medium mb-1">Balconies</label>
                      <input
                        type="number"
                        inputMode="numeric"
                        min="0"
                        value={balconies}
                        onChange={(e) => setBalconies(e.target.value)}
                        className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm focus-visible:outline-2 focus-visible:outline-[#E96932] font-mono-num"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <p className="font-medium mb-1">Facing</p>
                      <Choices label="Facing" options={['East', 'North', 'West', 'South']} value={facing} choose={setFacing} />
                    </div>
                    <div>
                      <p className="font-medium mb-1">Preference</p>
                      <Choices label="Preference" options={['Family', 'Family / Bachelor', 'Company Guest House']} value={familyOrBachelor} choose={setFamilyOrBachelor} />
                    </div>
                  </div>
                </div>
              )}

              {/* Stamp Duty & Commercial GST Applicability / Inclusion */}
              {!isResi && (
                <div className="pt-3 border-t border-[#F0EDE7] dark:border-[#232A30] space-y-3">
                  <div className="flex flex-wrap items-center gap-4">
                    {!isRental && (
                      <div>
                        <label className="block font-medium mb-1">Est. Stamp Duty %</label>
                        <input
                          type="number"
                          inputMode="decimal"
                          min="0"
                          step="0.5"
                          value={stampDutyPct}
                          onChange={(e) => setStampDutyPct(e.target.value)}
                          className="w-28 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-1.5 text-base sm:text-sm font-mono-num"
                        />
                      </div>
                    )}
                    <label className={`inline-flex items-center gap-2 cursor-pointer ${!isRental ? 'pt-4' : ''}`}>
                      <input
                        type="checkbox"
                        checked={gstApplicable}
                        onChange={(e) => {
                          const next = e.target.checked;
                          setGstApplicable(next);
                          if (!next) setGstIncluded('');
                        }}
                        className="accent-[#E96932]"
                      />
                      <span className="font-medium">
                        {isRental ? 'GST Applicable on Commercial Rent' : 'GST Applicable (Under-Construction / Commercial)'}
                      </span>
                    </label>
                  </div>
                  {gstApplicable && (
                    <div>
                      <p className="block font-medium mb-1">GST Inclusion in Asking Amount</p>
                      <Choices
                        label="GST inclusion"
                        options={['Included', 'Extra (Plus GST)', 'Not confirmed']}
                        value={
                          gstIncluded === 'included'
                            ? 'Included'
                            : gstIncluded === 'extra'
                              ? 'Extra (Plus GST)'
                              : 'Not confirmed'
                        }
                        choose={(choice) =>
                          setGstIncluded(
                            choice === 'Included'
                              ? 'included'
                              : choice === 'Extra (Plus GST)'
                                ? 'extra'
                                : ''
                          )
                        }
                      />
                    </div>
                  )}
                </div>
              )}
            </details>

            {/* Section 3: Photography & Media Studio */}
            <details open id="tlc-upload-media" className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3.5 sm:p-5 scroll-mt-24 space-y-4 text-xs"><summary className="cursor-pointer min-h-11 text-sm font-semibold py-2">Photographs and media</summary>
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#F0EDE7] dark:border-[#232A30]">
                <div>
                  <h3 className="text-sm font-bold">3. Photography &amp; Media Upload</h3>
                  <p className="text-[#646D72] dark:text-[#9AA3A8]">
                    Select multiple photos, categorize each image and choose a cover. Photos are compressed automatically and reviewed before publication.
                  </p>
                </div>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={watermarkEnabled}
                    onChange={(e) => setWatermarkEnabled(e.target.checked)}
                    className="accent-[#E96932]"
                  />
                  <span className="font-medium">Apply TLC Watermark</span>
                </label>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium mb-1">Batch photo category (suggests scope)</label>
                  <details><summary className="cursor-pointer min-h-11 py-3">{defaultMediaCategory} · Change photo category</summary><Choices label="Photo category" options={ALL_CANONICAL_MEDIA_CATEGORIES.flatMap(g=>[...g.categories])} value={defaultMediaCategory} choose={x=>handleDefaultCategoryChange(x as MediaCategory)}/></details>

                </div>

                <div>
                  <label className="block font-medium mb-1">Media Scope Assignment</label>
                  <Choices label="Photo scope" options={['UNIT','TOWER','PROJECT']} value={defaultMediaScope} choose={x=>setDefaultMediaScope(x as MediaScope)}/>

                </div>

                <div>
                  <label className="block font-medium mb-1">Or Add Hosted Photo URL</label>
                  <div className="flex gap-2">
                    <input
                      type="url"
                      placeholder="https://..."
                      value={photoUrlInput}
                      onChange={(e) => setPhotoUrlInput(e.target.value)}
                      className="min-w-0 flex-1 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm focus-visible:outline-2 focus-visible:outline-[#E96932]"
                    />
                    <button
                      type="button"
                      onClick={handleAddPhotoUrl}
                      className="shrink-0 px-3 py-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-medium hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
                    >
                      Add URL
                    </button>
                  </div>
                </div>
              </div>

              {/* Intelligent Scope Suggestion Banner */}
              <div className="rounded-lg border border-[#DCD8D0] dark:border-[#2C343A] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm focus-visible:outline-2 focus-visible:outline-[#E96932] text-[11px] flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                    Auto-Scope Active:{' '}
                  </span>
                  {defaultMediaScope === 'PROJECT' && (
                    <span className="text-[#B84514] dark:text-[#F48A5D]">
                      <strong>{defaultMediaCategory}</strong> is tagged as <strong>Project-Level Media</strong>. Once approved by Admin, all listings in{' '}
                      <strong>{projectName || 'this project'}</strong> without unit photos will inherit it with the label &ldquo;Project Photograph — Not Actual Unit&rdquo;.
                    </span>
                  )}
                  {defaultMediaScope === 'TOWER' && (
                    <span className="text-[#1D4ED8] dark:text-[#60A5FA]">
                      <strong>{defaultMediaCategory}</strong> is tagged as <strong>Tower-Level Media</strong> ({towerName || extractTowerFromUnitOrProperty({ unitNumber, projectName, towerName }) || 'specify Tower above'}). Once approved, units in the same tower will inherit it.
                    </span>
                  )}
                  {defaultMediaScope === 'UNIT' && (
                    <span className="text-[#15803D] dark:text-[#4ADE80]">
                      <strong>{defaultMediaCategory}</strong> is tagged as <strong>Exclusive Unit Media</strong>. It belongs strictly to this unit and will never be inherited by other listings.
                    </span>
                  )}
                </div>
                <span className="px-2 py-0.5 rounded bg-[#FEF3C7] text-[#92400E] dark:bg-[#2E2310] dark:text-[#FCD34D] font-semibold shrink-0">
                  Private Review Queue · Never Auto-Published
                </span>
              </div>

              {/* Existing Approved Project & Tower Photographs Available for Reuse */}
              {projectName.trim() && reusableProjectPhotos.length > 0 && (
                <div className="rounded-lg border border-[#16A34A]/30 bg-[#F0FDF4]/60 dark:bg-[#11241A]/50 p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-[11px] font-semibold text-[#15803D] dark:text-[#4ADE80]">
                      Existing Approved Centralized Photographs for {projectName} ({reusableProjectPhotos.length} available for automatic inheritance)
                    </div>
                    <button
                      type="button"
                      onClick={() => setMode('central-media')}
                      className="text-[11px] font-semibold text-[#E96932] hover:underline"
                    >
                      Open Centralized Project Library &rarr;
                    </button>
                  </div>
                  <div className="flex items-center gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                    {reusableProjectPhotos.map((rp) => (
                      <div
                        key={rp.id}
                        className="relative w-28 h-20 rounded-md overflow-hidden border border-[#DCD8D0] dark:border-[#2C343A] shrink-0 bg-[#121619]"
                      >
                        <img src={rp.url} alt={rp.category} className="w-full h-full object-cover" />
                        <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-black/75 text-white text-[9px] font-semibold">
                          {rp.scope === 'TOWER' ? rp.towerName || 'TOWER' : 'PROJECT'}
                        </span>
                        <span className="absolute bottom-0 inset-x-0 bg-black/75 text-white text-[9px] px-1.5 py-0.5 truncate">
                          {rp.category}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Dropzone + Mobile Camera Capture */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragActive(true);
                  }}
                  onDragLeave={() => setDragActive(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragActive(false);
                    if (e.dataTransfer.files) {
                      handleProcessPhotoFiles(e.dataTransfer.files);
                    }
                  }}
                  role="group" aria-label="Photo gallery upload"
                  className={`sm:col-span-2 rounded-xl border-2 border-dashed p-3 sm:p-5 text-center transition-colors ${
                    dragActive
                      ? 'border-[#E96932] bg-[#FFF1EB] dark:bg-[#2B201B]'
                      : 'border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] hover:border-[#E96932]'
                  }`}
                >
                  <Camera className="w-6 h-6 mx-auto text-[#E96932] mb-1.5" aria-hidden="true" />
                  <button type="button" disabled={mediaUploading} onClick={() => filePhotoRef.current?.click()} className="min-h-12 w-full sm:w-auto px-4 rounded-lg bg-[#202629] dark:bg-[#F5F5F2] text-white dark:text-[#121619] font-semibold disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-[#E96932]">Choose photos</button>
                  <p role="status" className="mt-2 font-medium">{mediaUploading ? 'Optimizing & compressing images…' : 'Or drop photos here'}</p>
                  <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8] mt-0.5">
                    Multi-photo selection · Matching image content or URL skipped · Staged locally until saved
                  </div>
                  <input
                    ref={filePhotoRef}
                    aria-label="Choose multiple property photos"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    multiple
                    onChange={(e) => {
                      if (e.target.files) handleProcessPhotoFiles(e.target.files);
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                </div>

                <div className="min-w-0">
                <button
                  type="button"
                  disabled={mediaUploading}
                  onClick={() => cameraPhotoRef.current?.click()}
                  className="w-full min-h-11 rounded-xl border-2 border-dashed border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] hover:border-[#E96932] disabled:opacity-50 p-4 flex flex-col items-center justify-center text-center transition-colors"
                >
                  <ImagePlus className="w-6 h-6 text-[#E96932] mb-1.5" />
                  <span className="font-semibold">Mobile Camera Capture</span>
                  <span className="text-[11px] text-[#646D72] dark:text-[#9AA3A8] mt-0.5">
                    Take live site visit photo directly from phone camera
                  </span>
                </button>
                  <input
                    ref={cameraPhotoRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={(e) => {
                      if (e.target.files) handleProcessPhotoFiles(e.target.files);
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                </div>
              </div>

              {!!retryPhotos.length && !mediaUploading && <div className="space-y-2 break-words">
                <p>Could not process {retryPhotos.map(f=>f.name).join(', ')}</p>
                <button type="button" className="min-h-11 rounded-lg border px-3 font-semibold" onClick={()=>void handleProcessPhotoFiles(retryPhotos)}>Retry failed photos ({retryPhotos.length})</button>
                <button type="button" className="min-h-11 px-3 underline" onClick={()=>setRetryPhotos([])}>Dismiss</button>
              </div>}
              {photoBatchProgress && <div role="status" className="rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] p-3 space-y-2"><progress className="w-full" value={photoBatchProgress.processed} max={photoBatchProgress.total} /><p>{photoBatchProgress.processed}/{photoBatchProgress.total} processed · {photoBatchProgress.staged} staged · {photoBatchProgress.skipped} skipped · {photoBatchProgress.failed} failed</p></div>}
              {/* Photo Gallery Grid (Drag-and-Drop Reordering + Cover Selection + Caption Editing) */}
              {mediaItems.length > 0 && (
                <div className="space-y-2" aria-label="Staged property photos" role="group">
                  <h4 className="text-sm font-bold">{mediaItems.length} photos · Choose your cover</h4>
                  <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                    Up to {MAX_PROPERTY_PHOTOS} photos ({mediaItems.length}/{MAX_PROPERTY_PHOTOS} staged). Reorder photos or choose the intended cover. Cover selection does not approve a photo for public display.
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {mediaItems.map((m, idx) => (
                    <PropertyMediaCard
                      key={m.id}
                      media={m}
                      index={idx}
                      total={mediaItems.length}
                      categories={ALL_CANONICAL_MEDIA_CATEGORIES.flatMap((g) => [...g.categories])}
                      towerName={towerName}
                      projectName={projectName}
                      unitNumber={unitNumber}
                      disabled={mediaUploading}
                      canApprove={canApprovePublish(activeAccount.role)}
                      isDragOver={dragOverPhotoIdx === idx}
                      onDragStart={(i) => setDraggedPhotoIdx(i)}
                      onDragOver={(i) => {
                        if (draggedPhotoIdx == null || draggedPhotoIdx === i) return;
                        setDragOverPhotoIdx(i);
                      }}
                      onDrop={(i) => {
                        if (draggedPhotoIdx != null && draggedPhotoIdx !== i) {
                          reorderMediaByIndex(draggedPhotoIdx, i);
                        }
                        setDraggedPhotoIdx(null);
                        setDragOverPhotoIdx(null);
                      }}
                      onUpdate={(id, patch) =>
                        setMediaItems((prev) =>
                          prev.map((x) => {
                            if (x.id !== id) return x;
                            const nextCat = patch.category ?? x.category;
                            const nextScope =
                              patch.scope ?? (patch.category ? suggestScopeForCategory(nextCat) : x.scope);
                            return { ...x, ...patch, category: nextCat, scope: nextScope };
                          })
                        )
                      }
                      onReplaceFile={async (id, file) => {
                        try {
                          const compressed = await compressImageFileToDataUrl(file);
                          setMediaItems((prev) =>
                            prev.map((x) =>
                              x.id === id
                                ? {
                                    ...x,
                                    url: compressed.url,
                                    sizeBytes: compressed.sizeBytes,
                                    approvedForPublic: false,
                                    approvalStatus: 'Pending Review',
                                  }
                                : x
                            )
                          );
                          notify('Photo replaced and queued for verification', 'success');
                        } catch {
                          notify('Could not process replacement photo', 'warning');
                        }
                      }}
                      onMove={moveMedia}
                      onSetCover={setAsCover}
                      onRemove={(id) =>
                        setMediaItems((prev) =>
                          prev
                            .filter((x) => x.id !== id)
                            .map((item, i) => ({ ...item, isCover: i === 0, displayOrder: i }))
                        )
                      }
                    />
                  ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                <div>
                  <label className="block font-medium mb-1">Google Maps Link</label>
                  <input
                    type="url"
                    placeholder="https://maps.google.com/..."
                    value={googleMapsUrl}
                    onChange={(e) => setGoogleMapsUrl(e.target.value)}
                    className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm focus-visible:outline-2 focus-visible:outline-[#E96932]"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Walkthrough Video URL</label>
                  <input
                    type="url"
                    placeholder="YouTube / Drive link"
                    value={videoUrl}
                    onChange={(e) => setVideoUrl(e.target.value)}
                    className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm focus-visible:outline-2 focus-visible:outline-[#E96932]"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">PDF Brochure Reference</label>
                  <input
                    type="text"
                    placeholder="e.g. WTC-Brochure-2026.pdf"
                    value={brochureName}
                    onChange={(e) => setBrochureName(e.target.value)}
                    className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm focus-visible:outline-2 focus-visible:outline-[#E96932]"
                  />
                </div>
              </div>
            </details>

            {/* Section 4: Confidential Source & Remarks */}
            <details open id="tlc-upload-source" className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3.5 sm:p-5 scroll-mt-24 space-y-3 text-xs"><summary className="cursor-pointer min-h-11 text-sm font-semibold py-2">Private contact details</summary>
              <div className="pb-2 border-b border-[#F0EDE7] dark:border-[#232A30]">
                <h3 className="text-sm font-bold">
                  4. Owner / Source Verification (Private — Excluded from Public &amp; WhatsApp Shares)
                </h3>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium mb-1">Owner / Broker Contact Name *</label>
                  <input
                    type="text"
                    value={ownerName}
                    onChange={(e) => setOwnerName(e.target.value)}
                    className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm focus-visible:outline-2 focus-visible:outline-[#E96932]"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">10-Digit Mobile *</label>
                  <input
                    type="tel"
                    value={ownerPhone}
                    onChange={(e) => setOwnerPhone(e.target.value)}
                    className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm focus-visible:outline-2 focus-visible:outline-[#E96932] font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Listing Source</label>
                  {canApprove?<Choices label="Listing source" options={['Direct Owner','Broker','Developer','WhatsApp Group','Existing Database','Field Visit','Other']} value={source} choose={setSource}/>:<p>{activeAccount.role}</p>}

                </div>
              </div>
              <div>
                {canApprove && <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3"><label className="block font-medium">Broker / CP name<input className="mt-1 min-h-11 w-full rounded-lg border bg-transparent px-3 text-base" value={brokerName} onChange={e=>setBrokerName(e.target.value)}/></label><label className="block font-medium">Broker / CP mobile<input type="tel" className="mt-1 min-h-11 w-full rounded-lg border bg-transparent px-3 text-base" value={brokerPhone} onChange={e=>setBrokerPhone(e.target.value)}/></label></div>}
                <label className="block font-medium mb-1">Internal Verification &amp; Brokerage Remarks</label>
                <textarea
                  rows={2}
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm focus-visible:outline-2 focus-visible:outline-[#E96932]"
                />
              </div>
            </details>
          </div>

          {/* Right Column: Live Calculations, Quality Gate & Submission Controls */}
          <div className="space-y-4">
            <div className="xl:sticky xl:top-20 space-y-3 sm:space-y-4">
              {!isResi&&(editingId||(picked&&kindPicked))&&
                (CANONICAL_PUNE_LOCATIONS as readonly string[]).includes(location)&&carpetNum>0&&
                <ListingText key={JSON.stringify([activeAccount.id,getSessionGeneration(),propertyCode,editingId])}
                  generated={listingCopy(propertyType,transaction,location,
                    projects.find(p=>p.id===selectedProjectId&&eligibleForIntake(p)&&p.locality===location&&p.officialName===projectName)?.officialName||'',
                    carpetNum,buaNum||0)}/>}
              {/* Auto Calculations Summary */}
              <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3.5 sm:p-5 scroll-mt-24 space-y-3 text-xs">
                <h3 className="text-sm font-bold">Auto-Calculated Metrics</h3>
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="rounded-lg bg-[#F8F7F4] dark:bg-[#121619] p-2.5">
                    <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                      {isRental ? 'Monthly asking rent' : 'Asking sale price'}
                    </div>
                    <div className="text-sm font-bold font-mono-num mt-0.5">
                      {amountNum > 0 ? formatIndianCurrency(amountNum, isRental) : '—'}
                    </div>
                  </div>
                  <div className="rounded-lg bg-[#F8F7F4] dark:bg-[#121619] p-2.5">
                    <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                      {isRental ? 'Rent / Built-up Sq.Ft / month' : 'Price / Built-up Sq.Ft'}
                    </div>
                    <div className="text-sm font-bold font-mono-num mt-0.5">
                      {rateBua ? `₹${Math.round(rateBua).toLocaleString('en-IN')}` : '—'}
                    </div>
                  </div>
                  <div className="rounded-lg bg-[#F8F7F4] dark:bg-[#121619] p-2.5">
                    <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                      Loading %
                    </div>
                    <div className="text-sm font-bold font-mono-num mt-0.5">
                      {loadingPct !== null ? `${loadingPct.toFixed(1)}%` : '—'}
                    </div>
                  </div>
                  <div className="rounded-lg bg-[#F8F7F4] dark:bg-[#121619] p-2.5">
                    <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                      Completeness
                    </div>
                    <div className="text-sm font-bold font-mono-num mt-0.5">
                      {progress}%
                    </div>
                  </div>
                </div>

                {!isRental && amountNum > 0 && (
                  <div className="rounded-lg border border-[#ECE9E3] dark:border-[#252C32] p-2.5 space-y-1 text-[11px]">
                    <div className="flex justify-between">
                      <span className="text-[#646D72]">Est. Stamp Duty ({stampDutyPct}%):</span>
                      <span className="font-mono-num font-semibold">
                        {formatIndianCurrency((amountNum * (Number(stampDutyPct) || 0)) / 100)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#646D72]">
                        Est. Total Acquisition
                        {gstApplicable && gstIncluded === 'included' ? ' (GST included):' : ':'}
                      </span>
                      <span className="font-mono-num font-semibold">
                        {formatIndianCurrency(
                          amountNum *
                            (1 +
                              (Number(stampDutyPct) || 0) / 100 +
                              (gstApplicable && gstIncluded !== 'included' ? 0.05 : 0))
                        )}
                      </span>
                    </div>
                  </div>
                )}

                {tab === InventoryTab.PRE_LEASED && amountNum > 0 && autoYield && (
                  <div className="rounded-lg border border-[#ECE9E3] dark:border-[#252C32] p-2.5 text-[11px] flex justify-between">
                    <span className="text-[#646D72]">Implied Annual Rent:</span>
                    <span className="font-mono-num font-semibold">
                      {formatIndianCurrency((amountNum * autoYield) / 100)}/yr
                    </span>
                  </div>
                )}
              </section>

              {!editingId && tab!==InventoryTab.PRE_LEASED && picked && kindPicked && <section className="rounded-xl border border-orange-300 p-4 space-y-3 text-sm">
                <h3 className="font-bold">Is this property also available for {isRental?'sale':'lease'}?</h3>
                <p>Reuse your property details and photos. Each listing is reviewed separately.</p>
                <Choices label="Create a second listing" options={['Yes','No']} value={offer} choose={x=>{setOffer(x);setPreview(false);if(x==='No')setTerms({})}}/>
                {paired && <>
                  <label className="block">{isRental?'Expected selling price':'Monthly rent'} (₹) *
                    <input inputMode="numeric" className="mt-1 block min-h-11 w-full rounded-lg border bg-transparent px-3 text-base" value={terms.amount||''}
                      onChange={e=>{const val=e.target.value.replace(/,/g,'');if(/^\d{0,15}$/.test(val))term('amount',val)}}/></label>
                  {secondAmount>0 && <p className="font-semibold">{formatIndianCurrency(secondAmount,!isRental)} {buaNum && buaNum>0?' · ₹'+(secondAmount/buaNum).toLocaleString('en-IN',{maximumFractionDigits:2})+' / built-up sq.ft.':''}</p>}
                  {isRental && [['negotiable','Price negotiable'],['maintenanceIncluded','Maintenance included'],['parkingIncluded','Parking included']].map(([key,label])=>
                    <div key={key}><p>{label}</p><Choices label={label} options={['Yes','No']} value={terms[key]||''} choose={x=>term(key,x)}/></div>)}
                  {isRental?<div><p>Possession</p><Choices label="Sale possession" options={['Immediate','On transfer','Other']} value={terms.possession||''} choose={x=>term('possession',x)}/></div>:
                    [['depositText','Deposit (amount or months)'],['lockInMonths','Lock-in (months)'],['escalationText','Escalation'],['possession','Available from (date or immediately)']].map(([key,label])=>
                      <label key={key} className="block">{label}<input className="block w-full rounded border min-h-11 bg-transparent px-3" maxLength={400} value={terms[key]||''}
                        onChange={e=>{if(key!=='lockInMonths'||/^\d{0,3}$/.test(e.target.value))term(key,e.target.value)}}/></label>)}
                  <label className="block">Additional remarks for TLC<input className="block w-full min-h-11 rounded border px-3 bg-transparent" maxLength={400} value={terms.notes||''} onChange={e=>term('notes',e.target.value)}/></label>
                </>}
              </section>}
              <button type="button" className="w-full min-h-11 border rounded-lg font-semibold" aria-expanded={preview} onClick={()=>setPreview(!preview)}>{preview?'Hide preview':paired?'Preview both listings':'Preview listing'}</button>
              {preview && <div className="grid sm:grid-cols-2 gap-3">{(paired?[amountNum,secondAmount]:[amountNum]).map((amount,index)=>{
                const lease=index?!isRental:isRental;
                const publicMedia=mediaItems.filter(m=>m.approvedForPublic&&m.approvalStatus==='Approved');
                const cover=publicMedia.find(m=>m.isCover)??publicMedia[0];
                return <article key={index} className="rounded-xl border p-3 space-y-2">
                  {cover && <img src={cover.url} alt="Listing cover" className="w-full aspect-[16/9] object-cover rounded-lg"/>}
                  <b>{projectName} · {location}</b><p>{propertyType} · {index?(lease?'Lease':'Sale'):transaction}</p>
                  <p>{carpetNum} sq.ft. carpet · {buaNum?buaNum+' sq.ft. built-up · ':''}{furnishing}</p>
                  <strong>{(!canApprove||priceMode==='on-request')?'Price on request':amount>0?formatIndianCurrency(amount,lease):'Enter asking amount'}</strong>
                </article>})}</div>}
              <section id="tlc-upload-review" className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3.5 sm:p-5 scroll-mt-24 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-base font-bold">Review and submit</h3>
                  <span
                    className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                      missingForLive.length === 0
                        ? 'bg-[#DCFCE7] text-[#166534] dark:bg-[#142D1E] dark:text-[#86EFAC]'
                        : 'bg-[#FEF3C7] text-[#92400E] dark:bg-[#2D2412] dark:text-[#FCD34D]'
                    }`}
                  >
                    {missingForLive.length === 0 ? 'Required fields complete' : `${missingForLive.length} Missing`}
                  </span>
                </div>

                {missingForLive.length > 0 ? (
                  <ul className="space-y-1 text-[11px] text-[#B45309] dark:text-[#FCD34D]">
                    {missingForLive.map((m) => (
                      <li key={m}>• {m}</li>
                    ))}
                  </ul>
                ) : (
                  <div className="text-[11px] text-[#16A34A] flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>All mandatory verification fields satisfied.</span>
                  </div>
                )}

                {editingId && originalEdit && (
                  <div className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-[#F8F7F4] dark:bg-[#121619] p-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <strong className="text-[#202629] dark:text-[#F5F5F2]">Governance &amp; Audit History</strong>
                        <p className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                          Code: {originalEdit.propertyCode} · Status: {originalEdit.approvalStatus || originalEdit.verificationStatus} · Archive: {originalEdit.archiveStatus}
                        </p>
                        <p className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                          Added: {originalEdit.dateAdded || '—'} · Updated: {originalEdit.lastUpdated || '—'} · Verified: {originalEdit.lastVerifiedDate || 'Pending'} {originalEdit.verifiedBy ? `by ${originalEdit.verifiedBy}` : ''}
                        </p>
                        {isIdentityGovernanceLocked && (
                          <p className="text-[11px] font-medium text-[#B45309] dark:text-[#FCD34D] mt-0.5">
                            Published project, location, and transaction identity are governance-protected.
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        disabled={archiveUpdating || saving || loadingEdit}
                        onClick={handleArchiveToggle}
                        className="min-h-11 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] text-xs font-semibold disabled:opacity-50"
                      >
                        {archiveUpdating
                          ? 'Updating…'
                          : originalEdit.archiveStatus === ArchiveStatus.ARCHIVED
                            ? 'Restore Listing'
                            : 'Archive Listing'}
                      </button>
                    </div>
                  </div>
                )}

                <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Listings must meet the existing completeness and verification requirements. Choosing a cover does not approve photographs.</p>
                <div className="space-y-2 pt-2">
                  {result && <p role="status" className="text-sm font-semibold">{result}</p>}
                  {(saving || loadingEdit) && <p role="status">{saving ? 'Saving listing…' : 'Loading listing…'}</p>}
                  {canApprove && !paired && (
                    <button
                      type="button"
                      disabled={saving || loadingEdit || mediaUploading || hasUnacknowledgedDuplicate || missingForLive.length > 0}
                      onClick={() => saveListing('publish')}
                      className="w-full min-h-11 py-2.5 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] font-semibold disabled:opacity-50"
                    >
                      Approve &amp; Publish Verified Live
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={saving || loadingEdit || mediaUploading || hasUnacknowledgedDuplicate}
                    onClick={() => saveListing('review')}
                    className={`w-full min-h-11 py-2.5 rounded-lg font-semibold disabled:opacity-50 ${
                      canApprove
                        ? 'border border-[#E96932] text-[#B84514] dark:text-[#F48A5D] hover:bg-[#FFF1EB] dark:hover:bg-[#2B201B]'
                        : 'bg-[#E96932] hover:bg-[#D85A24] text-[#121619]'
                    }`}
                  >
                    {paired ? 'Submit 2 listings for review' : editingId ? 'Save Changes' : 'Submit for review'}
                  </button>
                  <button
                    type="button"
                    disabled={paired || saving || loadingEdit || mediaUploading || exactCodeConflict}
                    onClick={() => saveListing('draft')}
                    className="w-full min-h-11 py-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-medium hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] disabled:opacity-50"
                  >
                    {paired?"Draft saving unavailable for paired listings":"Save as Draft"}
                  </button>
                </div>
              </section>
            </div>
          </div>

          {/* Sticky Action Footer for Mobile & Desktop */}
          <div
            role="region"
            aria-label="Sticky listing actions"
            className="sticky bottom-[calc(4.25rem+env(safe-area-inset-bottom,0px))] lg:bottom-3 z-30 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-white/95 dark:bg-[#171C20]/95 backdrop-blur px-3 py-2.5 shadow-lg flex flex-wrap items-center justify-between gap-2 text-xs"
          >
            <div className="flex items-center gap-2 min-w-0 text-xs text-[#646D72] dark:text-[#9AA3A8]">
              <strong className="font-mono-num text-[#202629] dark:text-[#F5F5F2]">{progress}% complete</strong>
              {editingId && <span>· {propertyCode}</span>}
              {missingForLive.length > 0 && (
                <span className="text-[#B45309] dark:text-[#FCD34D] truncate">
                  · {missingForLive.length} required left
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={paired || saving || loadingEdit || mediaUploading || exactCodeConflict}
                onClick={() => saveListing('draft')}
                className="min-h-11 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] text-xs font-semibold text-[#202629] dark:text-[#F5F5F2] disabled:opacity-50"
              >
                Save Draft
              </button>
              <button
                type="button"
                disabled={saving || loadingEdit || mediaUploading || hasUnacknowledgedDuplicate}
                onClick={() => saveListing('review')}
                className="min-h-11 px-3.5 rounded-lg border border-[#E96932] text-[#B84514] dark:text-[#F48A5D] text-xs font-semibold disabled:opacity-50"
              >
                {editingId ? 'Save Changes' : 'Submit Review'}
              </button>
              {canApprove && !paired && (
                <button
                  type="button"
                  disabled={saving || loadingEdit || mediaUploading || hasUnacknowledgedDuplicate || missingForLive.length > 0}
                  onClick={() => saveListing('publish')}
                  className="min-h-11 px-4 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-bold disabled:opacity-50"
                >
                  {editingId ? 'Update & Publish' : 'Publish Live'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODE 2: WHATSAPP / SMART TEXT EXTRACTOR */}
      {ENABLE_WHATSAPP_INTAKE && mode === 'whatsapp' && (
        <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3 sm:p-6 space-y-4 text-xs max-w-4xl">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#F0EDE7] dark:border-[#232A30]">
            <div>
              <h3 className="text-base font-bold">WhatsApp &amp; Message Property Extractor</h3>
              <p className="text-[#646D72] dark:text-[#9AA3A8]">
                Paste any broker/owner forward — extracts project, location, area, rate/rent, furnishing &amp; contact for human verification before saving
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                setWaText(
                  'Available furnished office in World Trade Centre Kharadi, 5th floor, 2800 sq.ft carpet, 45 workstations, 2 cabins, 2 car parks, rent 92 rs/sqft, contact TLC Channel Partner Desk'
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-medium"
            >
              <ClipboardPaste className="w-3.5 h-3.5" />
              <span>Load Sample Message</span>
            </button>
          </div>

          <textarea
            rows={7}
            placeholder="Paste WhatsApp message or listing pitch here..."
            value={waText}
            onChange={(e) => setWaText(e.target.value)}
            className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] p-3 leading-relaxed"
          />

          {waHighlights.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {waHighlights.map((h) => (
                <span
                  key={h}
                  className="px-2.5 py-1 rounded bg-[#F4F2EE] dark:bg-[#20272C] text-[11px] font-medium"
                >
                  {h}
                </span>
              ))}
            </div>
          )}

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleExtractWhatsApp}
              disabled={!waText.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] font-semibold disabled:opacity-50"
            >
              <Sparkles className="w-4 h-4" />
              <span>Extract &amp; Open in Upload Form</span>
            </button>
          </div>
        </section>
      )}

      {/* MODE 3: BULK CSV / EXCEL UPLOAD */}
      {mode === 'bulk' && (
        <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-6 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#F0EDE7] dark:border-[#232A30]">
            <div>
              <h3 className="text-base font-bold">Bulk CSV / Excel Sheet Upload</h3>
              <p className="text-[#646D72] dark:text-[#9AA3A8]">
                Upload .csv / .tsv or paste Excel rows with automatic duplicate checks, reference code generation, and row validation
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadSampleCsv}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-medium"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Template CSV</span>
              </button>
              <button
                type="button"
                disabled={csvImporting}
                onClick={() => handleParseCsv(SAMPLE_UPLOAD_CSV, true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-medium"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Preview Sample 3 Rows</span>
              </button>
              <button
                type="button"
                disabled={csvImporting}
                onClick={() => csvFileRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E96932] text-[#121619] font-semibold"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Select CSV File</span>
              </button>
              <input
                ref={csvFileRef}
                type="file"
                accept=".csv,.tsv,text/csv"
                onChange={handleCsvFileUpload}
                className="hidden"
              />
            </div>
          </div>

          <textarea
            rows={5}
            placeholder="Or paste CSV / Excel tab-separated rows (header row required)..."
            value={csvText}
            disabled={csvImporting}
            onChange={(e) => handleParseCsv(e.target.value)}
            className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] p-3 font-mono text-[11px]"
          />

          {csvPreviews.length > 0 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold">
                  Parsed {csvPreviews.length} rows ·{' '}
                  {eligible.length} eligible · {selectedRows.length} selected
                </span>
                <button
                  type="button"
                  onClick={handleImportValidCsv}
                  disabled={csvImporting || csvSample || !selectedRows.length}
                  className="px-4 py-2 rounded-lg bg-[#E96932] text-[#121619] font-semibold"
                >
                  {csvImporting ? 'Saving to server…' : csvSample ? 'Sample preview only' : 'Submit selected for review'}
                </button>
              </div>

              {!csvSample&&<div className="flex flex-wrap items-center gap-3 text-sm">
                {csvImporting?<><progress value={processed} max={batchTotal}/><span role="status">{processed} of {batchTotal} processed</span>
                  <button type="button" className="min-h-11 underline" disabled={stopping} onClick={()=>{csvAbort.current?.abort();setStopping(true);}}>{stopping?'Stopping…':'Stop after current row'}</button></>:<>
                  <button type="button" className="min-h-11 underline" onClick={()=>setExcluded([])}>Select eligible</button>
                  <button type="button" className="min-h-11 underline" onClick={()=>setExcluded(eligible.map(r=>r.rowIndex))}>Clear selection</button>
                  {csvResults.some(r=>r.status==='failed')&&<button type="button" className="min-h-11 underline" onClick={()=>setExcluded(eligible.filter(r=>!csvResults.some(x=>x.status==='failed'&&x.code===r.property.propertyCode)).map(r=>r.rowIndex))}>Select failed only</button>}
                  {csvResults.length>0&&<p>Check saved listings before retrying. Unprocessed rows stay selected.</p>}
                </>}
              </div>}
              {csvResults.length > 0 && <div role="status" className="space-y-1 rounded-lg border p-3"><strong>{csvResults.filter(r => r.status === 'saved').length} saved · {csvResults.filter(r => r.status === 'skipped').length} skipped · {csvResults.filter(r => r.status === 'failed').length} failed</strong><div className="max-h-44 overflow-auto">{csvResults.map((r,i) => <div key={i} className="text-xs py-1">{r.code} — {r.status}: {r.message}</div>)}</div><button type="button" onClick={() => setMode('queue')} className="font-semibold underline">Open verification queue</button></div>}
              <div className="overflow-x-auto rounded-lg border border-[#E6E3DD] dark:border-[#272E34]">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead className="bg-[#F8F7F4] dark:bg-[#121619] text-[#646D72] dark:text-[#9AA3A8]">
                    <tr>
                      <th className="p-2.5">Row</th>
                      <th className="p-2.5">Code</th>
                      <th className="p-2.5">Category</th>
                      <th className="p-2.5">Project &amp; Location</th>
                      <th className="p-2.5">Carpet Sq.Ft</th>
                      <th className="p-2.5">Amount</th>
                      <th className="p-2.5">Validation &amp; Duplicates</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ECE9E3] dark:divide-[#252C32]">
                    {csvPreviews.map((r) => (
                      <tr key={r.rowIndex}>
                        <td className="p-2.5 font-mono-num"><label className="flex min-h-11 items-center gap-2">
                          <input type="checkbox" aria-label={'Include row '+r.rowIndex} checked={!csvSample&&selectedRows.includes(r)} disabled={csvSample||csvImporting||!eligible.includes(r)}
                            onChange={()=>setExcluded(old=>old.includes(r.rowIndex)?old.filter(i=>i!==r.rowIndex):[...old,r.rowIndex])}/>#{r.rowIndex}</label></td>
                        <td className="p-2.5 font-mono-num font-semibold">
                          {r.property.propertyCode}
                        </td>
                        <td className="p-2.5">{r.property.tab}</td>
                        <td className="p-2.5">
                          <div className="font-medium">{r.property.projectName || 'Missing Project'}</div>
                          <div className="text-[#646D72]">{r.property.location}</div>
                        </td>
                        <td className="p-2.5 font-mono-num">{r.property.carpetAreaSqFt}</td>
                        <td className="p-2.5 font-mono-num">
                          {formatIndianCurrency(
                            r.property.priceOrRent,
                            isRentalTab(r.property.tab)
                          )}
                        </td>
                        <td className="p-2.5">
                          {!r.isValidForImport && <div className="text-[#B45309]">Excluded: unsupported category or missing required import fields</div>}
                          {r.duplicates.length > 0 && (
                            <div className="text-[#B45309] dark:text-[#FCD34D]">
                              Dup: {r.duplicates[0].property.propertyCode} ({r.duplicates[0].reason})
                            </div>
                          )}
                          {r.missingFields.length > 0 ? (
                            <div className="text-[#646D72]">
                              Missing for Live: {r.missingFields.slice(0, 2).join(', ')}
                            </div>
                          ) : (
                            <span className="text-[#16A34A] font-semibold">Verified Gate Ready</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      )}

      {/* MODE 4: SUBMISSION REVIEW QUEUE & MISSING PHOTOS REPORT */}
      {mode === 'queue' && (
        <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#F0EDE7] dark:border-[#232A30]">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setQueueFilter('review')}
                className={`px-3 py-1.5 rounded-lg font-semibold ${
                  queueFilter === 'review'
                    ? 'bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]'
                    : 'text-[#646D72]'
                }`}
              >
                Pending Review / Drafts ({submissionQueue.length})
              </button>
              <button
                type="button"
                onClick={() => setQueueFilter('no-photos')}
                className={`px-3 py-1.5 rounded-lg font-semibold ${
                  queueFilter === 'no-photos'
                    ? 'bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]'
                    : 'text-[#646D72]'
                }`}
              >
                Missing Photographs ({missingPhotosList.length})
              </button>
            </div>
            <button
              type="button"
              onClick={() => setRoute('explore')}
              className="text-[#E96932] font-semibold hover:underline"
            >
              Open Full Inventory Explorer →
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input type="search" aria-label="Search review queue" placeholder="Code, project, locality or type" value={queueQuery}
              className="min-h-11 w-full rounded border bg-transparent px-3 text-base" onChange={e=>{setQueueQuery(e.currentTarget.value);setQueueLimit(40);}}/>
            {queueFilter==='review'&&['All','Draft','Pending Review','Returned for Correction'].map(status=>
              <button type="button" key={status} aria-pressed={reviewStatus===status} className="min-h-11 rounded border px-2 text-xs aria-pressed:bg-orange-100 aria-pressed:text-black"
                onClick={()=>{setReviewStatus(status);setQueueLimit(40);}}>{status}</button>)}
            <span role="status">Showing {Math.min(queueLimit,queueRows.length)} of {queueRows.length}</span>
            {queueRows.length>queueLimit&&<button type="button" className="min-h-11 underline" onClick={()=>setQueueLimit(n=>n+40)}>Show 40 more</button>}
            {queueFilter==='no-photos'&&!queueRows.length&&<p>No matching listings with missing photos.</p>}
          </div>
          {queueFilter === 'review' ? (
            queueRows.length === 0 ? (
              <div className="py-10 text-center text-[#646D72]">
                No matching listings in the current queue.
              </div>
            ) : (
              <div className="divide-y divide-[#F0EDE7] dark:divide-[#232A30]">
                {queueRows.slice(0,queueLimit).map((item) => {
                  const missing = minimumRequiredMissingFields(item);
                  return (
                    <div
                      key={item.id}
                      className="py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono-num font-bold text-sm">
                            {item.propertyCode}
                          </span>
                          <span className="font-semibold text-sm">{item.projectName}</span>
                          <span className="px-2 py-0.5 rounded bg-[#F4F2EE] dark:bg-[#20272C] text-[11px]">
                            {item.approvalStatus || item.verificationStatus}
                          </span>
                          {item.submittedByName && (
                            <span className="text-[11px] text-[#646D72]">
                              by {item.submittedByName} ({item.submittedByRole || 'Staff'})
                            </span>
                          )}
                        </div>
                        <div className="text-[#646D72] dark:text-[#9AA3A8]">
                          {item.tab} · {item.location} · {item.carpetAreaSqFt} sq.ft ·{' '}
                          {formatIndianCurrency(
                            item.priceOrRent,
                            isRentalTab(item.tab)
                          )}
                        </div>
                        {missing.length > 0 && (
                          <div className="text-[11px] text-[#B45309] dark:text-[#FCD34D]">
                            Missing for Live: {missing.join(', ')}
                          </div>
                        )}
                        {item.approvalNote && (
                          <div className="text-[11px] text-[#DC2626]">
                            Review Note: {item.approvalNote}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => loadPropertyIntoForm(item)}
                          className="px-3 py-1.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-medium"
                        >
                          {item.approvalStatus==='Draft'?'Resume draft':'Edit / Add Photos'}
                        </button>
                        {canApprove && (
                          <>
                            <input
                              type="text"
                              placeholder="Return/reject note..."
                              value={reviewNotes[item.id] || ''}
                              onChange={(e) =>
                                setReviewNotes((prev) => ({
                                  ...prev,
                                  [item.id]: e.target.value,
                                }))
                              }
                              className="w-40 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 py-1.5 text-[11px]"
                            />
                            <button
                              type="button"
                              disabled={missing.length > 0}
                              onClick={() => reviewPropertySubmission(item.id, 'Approved')}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#16A34A] text-white font-semibold disabled:opacity-45"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Approve &amp; Publish</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                reviewPropertySubmission(
                                  item.id,
                                  'Returned for Correction',
                                  reviewNotes[item.id]
                                )
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#F59E0B] text-[#B45309] font-medium"
                            >
                              Return
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                reviewPropertySubmission(
                                  item.id,
                                  'Rejected',
                                  reviewNotes[item.id]
                                )
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#FCA5A5] text-[#DC2626] font-medium"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              <span>Reject</span>
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : (
            <div className="divide-y divide-[#F0EDE7] dark:divide-[#232A30]">
              {queueRows.slice(0,queueLimit).map((item) => (
                <div
                  key={item.id}
                  className="py-3 flex flex-wrap items-center justify-between gap-2"
                >
                  <div>
                    <div className="font-semibold">
                      <span className="font-mono-num mr-2">{item.propertyCode}</span>
                      {item.projectName}
                    </div>
                    <div className="text-[#646D72] dark:text-[#9AA3A8]">
                      {item.tab} · {item.location} · {item.carpetAreaSqFt} sq.ft
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => loadPropertyIntoForm(item)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E96932] text-[#121619] font-semibold"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>Upload Photos</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* MODE 5: CENTRALIZED PROJECT MEDIA LIBRARY & HISTORICAL EXTERIOR PHOTO RECOVERY */}
      {mode === 'central-media' && (
        <CentralizedMediaAdminPanel onOpenProperty={onOpenProperty} />
      )}
    </div>
  );
};

function SpecReview({fields,busy,projects,location,allowPlace,applyPlace}:{
  projects:readonly ListingProject[];location:string;allowPlace:boolean;applyPlace:(id:string,area:string)=>void;
  fields:{key:string;label:string;value:string;visible:boolean;financial?:boolean;apply:(v:string)=>void}[];busy:boolean}){
  const [input,setInput]=useState('');
  const [toggled,setToggled]=useState<string[]>([]);
  const [result,setResult]=useState('');
  const [expanded,setExpanded]=useState(false);
  const [documentSource,setDocumentSource]=useState(false);
  const [aiEnabled,setAiEnabled]=useState(false);
  const [aiBusy,setAiBusy]=useState(false);
  const [aiValues,setAiValues]=useState<Record<string,string>>({});
  const [aiMessage,setAiMessage]=useState('');
  const [aiConfirmed,setAiConfirmed]=useState(false);
  const aiRun=useRef(0);
  useEffect(()=>{
    let current=true;
    if(expanded)void apiRequest<{enabled:boolean}>('/api/ai/text-intake/status').then(r=>{
      if(current)setAiEnabled(Boolean(r.ok&&r.data?.enabled));
    });
    return()=>{current=false;aiRun.current++;};
  },[expanded]);
  const resetAi=()=>{aiRun.current++;setAiValues({});setAiConfirmed(false);setAiMessage('');setAiBusy(false);};
  const askAi=async()=>{
    if(!aiConfirmed||aiBusy||documentSource)return;
    const generation=getSessionGeneration(),run=++aiRun.current;
    setAiBusy(true);setAiMessage('');setAiValues({});setToggled([]);
    const r=await apiRequest<{suggestions:Record<string,string>;usedFallback:boolean;hasConflicts:boolean}>('/api/ai/text-intake',{method:'POST',body:JSON.stringify({text:input,confirmNoConfidentialData:true})});
    if(run!==aiRun.current||generation!==getSessionGeneration())return;
    setAiBusy(false);
    if(!r.ok||!r.data){setAiMessage('AI unavailable or input rejected. Remove confidential details and use local suggestions.');return;}
    setAiValues(r.data.suggestions||{});
    setAiMessage(r.data.hasConflicts?'Conflicting details — verify manually.':r.data.usedFallback?'AI unavailable; local fallback suggestions.':'Gemini suggestions — verify every value before filling.');
  };
  const found=useMemo(()=>({...extractUnitSpecs(input),...extractOfferTerms(input),...aiValues}),[input,aiValues]);
  const display=(key:string,value:string)=>['rent','sale','currentRent'].includes(key)?'₹'+Number(value).toLocaleString('en-IN'):value;
  const place=useMemo(()=>allowPlace?matchPlace(input,projects,CANONICAL_PUNE_LOCATIONS,location):null,
    [input,projects,location,allowPlace]);
  const placeKey=place?JSON.stringify([place.project?.id,place.project?.officialName,place.location]):'';
  const usePlace=!!place&&toggled.includes(placeKey);
  const matches=fields.filter(f=>f.visible&&found[f.key]);
  const selected=matches.filter(f=>!f.value.trim()&&((documentSource||f.financial||Object.hasOwn(aiValues,f.key))?toggled.includes(f.key):!toggled.includes(f.key)));
  const clear=()=>{resetAi();setDocumentSource(false);setInput('');setToggled([]);setResult('');};
  return <details className="rounded-xl border p-3 space-y-2" onToggle={e=>{setExpanded(e.currentTarget.open);if(!e.currentTarget.open)clear();}}>
    <summary className="cursor-pointer py-2 text-sm font-semibold">Fill from text, PDF or image</summary>
    <p>Paste one unit at a time in English, Hindi or Marathi. Use one detail per line and include units. Local extraction stays on this device. Optional Gemini text review sends only explicitly confirmed non-confidential text to Google.</p>
    {expanded&&!input&&<DocumentReader busy={busy} onRead={text=>{setDocumentSource(true);setInput(text);setToggled([]);setResult('');}}/>}
    {documentSource&&<p role="status">Check the extracted text and tick each field you want to use. Clear text to read another page.</p>}
    <textarea aria-label="Unit specifications" rows={4} maxLength={6000} disabled={busy} value={input}
      autoComplete="off" spellCheck={false} placeholder={'Gera Imperium Alpha, Kharadi\nCarpet: 850 sq ft\nBuilt-up: 1,200 sq ft\nRent: ₹50,000/month\nSale price: ₹85 lakh\nCurrent rent: ₹35,000'}
      className="w-full rounded-lg border bg-transparent p-3 text-base"
      onChange={e=>{resetAi();if(!e.currentTarget.value)setDocumentSource(false);setInput(e.currentTarget.value);setToggled([]);setResult('');}}/>
    {aiEnabled&&!documentSource&&input.trim()&&<div className="rounded-lg border p-3 space-y-2">
      <label className="flex gap-2 items-start text-sm"><input type="checkbox" checked={aiConfirmed} disabled={aiBusy} onChange={e=>setAiConfirmed(e.currentTarget.checked)}/> I removed names, contacts, private prices and identifiers; send this text to Google Gemini for suggestions.</label>
      <button type="button" disabled={busy||aiBusy||!aiConfirmed} onClick={()=>void askAi()} className="min-h-11 rounded-lg border px-3 font-semibold disabled:opacity-50">{aiBusy?'Reviewing…':'Suggest with Gemini'}</button>
      <p role="status">{aiMessage}</p>
    </div>}
    {input.trim()&&<p>Review each suggestion. Existing values stay unchanged. Tick each financial figure to use it. Use total prices only. For pre-leased units, label tenant income “Current rent”. Price visibility stays unchanged.</p>}
    {place&&<label className="flex min-h-11 items-center gap-2 border-b text-sm">
      <input type="checkbox" disabled={busy} checked={usePlace}
        onChange={()=>setToggled(old=>old.includes(placeKey)?old.filter(k=>k!==placeKey):[...old,placeKey])}/>
      {place.project?'Link '+place.project.officialName+' · ':'Set location · '}{place.location}
    </label>}
    {matches.map(f=><label key={f.key} className="flex min-h-11 items-center gap-2 border-b text-sm">
      <input type="checkbox" disabled={busy||!!f.value.trim()} checked={selected.includes(f)}
        onChange={()=>setToggled(old=>old.includes(f.key)?old.filter(k=>k!==f.key):[...old,f.key])}/>
      {f.label} · {display(f.key,found[f.key])} {f.value.trim()&&<span>Keeping {display(f.key,f.value)}</span>}
    </label>)}
    {input.trim()&&!place&&!matches.length&&<p>No matching details. Check units, conflicting values and property type.</p>}
    <div className="flex flex-wrap gap-2">
      <button type="button" disabled={busy||(!selected.length&&!usePlace)} className="min-h-11 rounded-lg bg-[#B84514] px-3 text-white disabled:opacity-50"
        onClick={()=>{selected.forEach(f=>f.apply(found[f.key]));if(place&&usePlace)applyPlace(place.project?.id||'',place.location);clear();setResult('Review the updated form before saving.');}}>Fill selected ({selected.length+Number(usePlace)})</button>
      <button type="button" className="min-h-11 px-3 underline" onClick={clear}>Clear text</button>
    </div>
    <p role="status">{result}</p>
  </details>;
}

function DocumentReader({busy,onRead}:{busy:boolean;onRead:(text:string)=>void}){
  const [file,setFile]=useState<File|null>(null);
  const [page,setPage]=useState('1');
  const [language,setLanguage]=useState('eng');
  const [message,setMessage]=useState('');
  const [running,setRunning]=useState(false);
  const current=useRef<AbortController|null>(null);
  useEffect(()=>()=>{current.current?.abort();},[]);
  const read=async()=>{
    if(!file||running||busy)return;
    const controller=new AbortController();
    current.current=controller;
    const {signal}=controller;
    const timer=setTimeout(()=>{controller.abort();setRunning(false);setMessage('Reading timed out. Try a cropped image or paste the text.');},90000);
    signal.addEventListener("abort",()=>clearTimeout(timer),{once:true});
    setRunning(true);setMessage('Opening file…');
    try{
      const {readListingPage}=await import('../utils/readListingPage');
      const result=await readListingPage(file,Number(page),language,s=>{if(!signal.aborted)setMessage(s);},signal);
      if(signal.aborted)return;
      if(!result.text||result.text.length>6000){
        setMessage(result.text?'Too much text for one unit. Crop the page or paste a shorter section.':'No text found. Try a clearer image.');return;
      }
      onRead(result.text);
      setMessage((result.ocr?'Image text':'PDF text')+' · Page '+page+' of '+result.pages+'. Check all figures against the original.');
    }catch(err){
      if(!signal.aborted)setMessage(err instanceof Error&&/^(Choose a |Use a file|Use PDF)/.test(err.message)?err.message:'Could not read this file. Try an unlocked PDF, a clear screenshot or paste text.');
    }finally{clearTimeout(timer);if(!signal.aborted)setRunning(false);}
  };
  return <div className="space-y-2 rounded-lg border p-3">
    <p className="font-semibold">Read one page or screenshot · up to 12 MB</p>
    <input aria-label="Listing document" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" disabled={busy||running}
      className="block min-h-11 w-full" onChange={e=>{setFile(e.currentTarget.files?.[0]||null);setMessage('');setPage('1');}}/>
    {file&&<fieldset disabled={busy||running} className="space-y-2">
      {(/\.pdf$/i.test(file.name)||file.type==='application/pdf')&&<label className="block">PDF page <input type="number" inputMode="numeric" min="1" className="w-20 rounded border bg-transparent p-2 text-base font-mono-num" value={page} onChange={e=>setPage(e.target.value)}/></label>}
      <div>
        <p className="mb-1 font-medium">Image language</p>
        <div role="group" aria-label="Image language" className="flex flex-wrap gap-1.5">
          {([['eng','English'],['hin','Hindi + English'],['mar','Marathi + English']] as const).map(([code,label])=>(
            <button key={code} type="button" aria-pressed={language===code} onClick={()=>setLanguage(code)}
              className={`min-h-10 rounded-lg border px-2.5 text-xs font-semibold ${language===code?'border-[#E96932] bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]':'border-[#DCD8D0] dark:border-[#2F373D]'}`}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <button type="button" className="min-h-11 rounded-lg border px-3 font-semibold" onClick={()=>void read()}>Read into review</button>
    </fieldset>}
    {running&&<button type="button" className="min-h-11 underline" onClick={()=>{current.current?.abort();setRunning(false);setMessage('Cancelled');}}>Cancel reading</button>}
    <p role="status">{message}</p>
  </div>;
}

function ListingText({generated}:{generated:string}){
  const [edit,setEdit]=useState<{base:string;text:string}|null>(null);
  const [message,setMessage]=useState('');
  const value=edit?.text??generated;
  const stale=!!edit&&edit.base!==generated;
  if(!generated)return null;
  return <details className="rounded-xl border p-4 text-sm space-y-2">
    <summary className="cursor-pointer min-h-11 font-semibold">Listing description · edit and copy</summary>
    <p>For copying only. Edits stay here until you leave the form. Check details before sharing.</p>
    {stale&&<p role="alert">Listing details changed. Regenerate before copying.</p>}
    <textarea aria-label="Listing description" className="w-full rounded-lg border bg-transparent p-3 text-base" rows={6}
      value={value} onChange={e=>{setEdit({base:edit?.base??generated,text:e.currentTarget.value});setMessage('');}}/>
    <div className="flex flex-wrap gap-3">
      <button type="button" className="min-h-11 rounded-lg bg-[#B84514] px-3 text-white disabled:opacity-50" disabled={!value.trim()||stale}
        onClick={async()=>{try{await navigator.clipboard.writeText(value);setMessage('Copied.');}catch{setMessage('Select the text above and copy it manually.');}}}>Copy description</button>
      <button type="button" className="min-h-11 underline" onClick={()=>{if(!edit||window.confirm('Replace your edits with the current listing details?')){setEdit(null);setMessage('');}}}>Regenerate</button>
    </div>
    <p role="status">{message}</p>
  </details>;
}

