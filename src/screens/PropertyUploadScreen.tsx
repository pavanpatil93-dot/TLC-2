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
  normalizeTenDigitMobile,
  parseBulkPropertyCsv,
  parseWhatsAppPropertyText,
} from '../utils/propertyIntake';
import { deriveProjectInheritance } from '../utils/projectInheritance';
import { buildProjectUnitPrefill } from '../utils/developerRepInvite';
import {
  isContactPickerSupported,
  pickSinglePhoneContact,
} from '../utils/contactPicker';
import {
  ALL_CANONICAL_MEDIA_CATEGORIES,
  PROJECT_MEDIA_CATEGORIES,
  TOWER_MEDIA_CATEGORIES,
  UNIT_MEDIA_CATEGORIES,
  extractTowerFromUnitOrProperty,
  normalizeProjectKey,
  suggestScopeForCategory,
} from '../utils/projectMedia';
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

function Choices({label,options,value,choose,compact=false}:{label:string;options:readonly string[];value:string;choose:(choice:string)=>void;compact?:boolean}){
  return <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">{options.map(o=>
    <button type="button" key={o} aria-pressed={value===o} onClick={()=>choose(o)}
      className={(compact?'min-h-9 px-2.5 text-xs ':'min-h-11 px-3 text-sm ')+'rounded-lg border font-medium transition-colors '+(value===o?'border-[#E96932] bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]':'border-[#DCD8D0] dark:border-[#2F373D]')}>{o}</button>
  )}</div>;
}
// Launch safety: re-enable only after multilingual intake acceptance.
const ENABLE_WHATSAPP_INTAKE = false;

type UploadStudioMode = 'single' | 'bulk' | 'whatsapp' | 'queue';
type PostingMethod = 'quick' | 'smart' | 'detailed';
type FormStepTab = 'property' | 'pricing' | 'photos' | 'contacts' | 'all';

export const CORE_COMMERCIAL_CATEGORIES: ReadonlyArray<CommercialAssetCategory> = [
  'Office',
  'Retail',
  'Warehouse / Logistics',
  'Industrial',
  'Food & Beverage',
];

export const MORE_COMMERCIAL_CATEGORIES: ReadonlyArray<CommercialAssetCategory> = [
  'Coworking / Flexible Workspace',
  'Commercial Land',
  'Hospitality',
  'Healthcare / Wellness',
  'Education / Institutional',
  'Specialized Commercial',
  'Commercial Building / Development',
];

export const QUICK_LOADING_CHIPS = [30, 35, 40, 45, 50] as const;

export function ordinalFloorLabel(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th Floor`;
  const mod10 = n % 10;
  if (mod10 === 1) return `${n}st Floor`;
  if (mod10 === 2) return `${n}nd Floor`;
  if (mod10 === 3) return `${n}rd Floor`;
  return `${n}th Floor`;
}

export const FLOOR_STEP_OPTIONS: readonly string[] = [
  'Basement 2',
  'Basement 1',
  'Lower Ground',
  'Ground Floor',
  'Upper Ground',
  ...Array.from({ length: 35 }, (_, idx) => ordinalFloorLabel(idx + 1)),
  'Entire Building',
];

export function normalizeFloorOption(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  const exact = FLOOR_STEP_OPTIONS.find((opt) => opt.toLowerCase() === trimmed.toLowerCase());
  if (exact) return exact;
  const low = trimmed.toLowerCase().replace(/\s+/g, ' ');
  if (/^(?:b[-\s]?2|basement\s*2|second\s*basement)$/.test(low)) return 'Basement 2';
  if (/^(?:b[-\s]?1|basement(?:\s*1)?|first\s*basement)$/.test(low)) return 'Basement 1';
  if (/^(?:lg|lgf|lower\s*ground(?:\s*floor)?)$/.test(low)) return 'Lower Ground';
  if (/^(?:0|g|gf|gr|ground|ground\s*floor)$/.test(low)) return 'Ground Floor';
  if (/^(?:ug|ugf|upper\s*ground(?:\s*floor)?|mezzanine)$/.test(low)) return 'Upper Ground';
  if (/^(?:entire|entire\s*building|full\s*building|whole\s*building)$/.test(low)) {
    return 'Entire Building';
  }
  const numMatch = low.match(/^(\d{1,2})(?:st|nd|rd|th)?(?:\s*(?:floor|flr|fl))?$/);
  if (numMatch) {
    const num = Number(numMatch[1]);
    if (num === 0) return 'Ground Floor';
    if (num >= 1 && num <= 35) return ordinalFloorLabel(num);
  }
  return trimmed;
}

export function stepFloorOption(current: string, delta: 1 | -1): string {
  const norm = normalizeFloorOption(current);
  if (!norm) {
    return delta > 0 ? '1st Floor' : 'Ground Floor';
  }
  const idx = FLOOR_STEP_OPTIONS.indexOf(norm);
  if (idx === -1) {
    return delta > 0 ? '1st Floor' : 'Ground Floor';
  }
  const nextIdx = Math.max(0, Math.min(FLOOR_STEP_OPTIONS.length - 1, idx + delta));
  return FLOOR_STEP_OPTIONS[nextIdx];
}

export const PARKING_TYPE_CHIPS = ['Covered', 'Open', 'Common / Visitor'] as const;
export type CompactParkingType = (typeof PARKING_TYPE_CHIPS)[number];

export function parseCompactParkingState(
  rawParking?: string | null,
  carCol?: number | null,
  twoCol?: number | null
): { car: number; two: number; type: CompactParkingType } {
  const text = (rawParking || '').trim();
  const type: CompactParkingType = /common|visitor/i.test(text)
    ? 'Common / Visitor'
    : /\bopen\b/i.test(text)
      ? 'Open'
      : 'Covered';

  let car =
    typeof carCol === 'number' && Number.isFinite(carCol) && carCol >= 0
      ? Math.min(50, Math.round(carCol))
      : null;
  let two =
    typeof twoCol === 'number' && Number.isFinite(twoCol) && twoCol >= 0
      ? Math.min(100, Math.round(twoCol))
      : null;

  if (car === null && text) {
    const m4w =
      text.match(/(\d+)\s*\+?\s*(?:4w|car|four[-\s]?wheeler|covered|reserved)/i) ||
      text.match(/^\s*(\d+)(?:\s*;|\s*$)/);
    if (m4w) {
      car = Math.max(0, Math.min(50, Number(m4w[1]) || 0));
    }
  }

  if (two === null && text) {
    const m2w =
      text.match(/two[-\s]?wheelers?\s*:\s*(\d+)/i) ||
      text.match(/(\d+)\s*\+?\s*(?:2w|two[-\s]?wheeler|bike|scooter)/i);
    if (m2w) {
      two = Math.max(0, Math.min(100, Number(m2w[1]) || 0));
    }
  }

  return {
    car: car ?? 0,
    two: two ?? 0,
    type,
  };
}

export function formatCompactParkingString(
  car: number,
  two: number,
  type: CompactParkingType,
  touched = true
): string {
  const safeCar = Math.max(0, Math.min(50, Math.round(Number(car) || 0)));
  const safeTwo = Math.max(0, Math.min(100, Math.round(Number(two) || 0)));
  if (safeCar === 0 && safeTwo === 0) {
    if (!touched) return '';
    return type === 'Common / Visitor' ? 'Common / Visitor' : 'None';
  }
  const parts: string[] = [];
  if (safeCar > 0) parts.push(`${safeCar} 4W`);
  if (safeTwo > 0) parts.push(`${safeTwo} 2W`);
  return `${parts.join(' + ')} (${type})`;
}

const QUICK_PHOTO_CATEGORY_PILLS: ReadonlyArray<{ label: string; value: MediaCategory }> = [
  { label: 'Interior', value: 'Interior' },
  { label: 'Workstations', value: 'Workstations' },
  { label: 'Cabins', value: 'Cabin' },
  { label: 'Frontage', value: 'Frontage' },
  { label: 'Floor Plan', value: 'Floor Plan' },
  { label: 'Exterior', value: 'Exterior' },
];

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
  const [activeFormTab, setActiveFormTab] = useState<FormStepTab>('property');
  const [waQuickOpen, setWaQuickOpen] = useState(false);
  const [moreTypesExpanded, setMoreTypesExpanded] = useState(false);
  const [parking4W, setParking4W] = useState<number>(0);
  const [parking2W, setParking2W] = useState<number>(0);
  const [parkingType, setParkingType] = useState<CompactParkingType>('Covered');
  const [parkingTouched, setParkingTouched] = useState<boolean>(false);
  const parkingTouchYRef = useRef<{ car: number | null; two: number | null }>({
    car: null,
    two: null,
  });
  const [showDetailedMediaCards, setShowDetailedMediaCards] = useState(false);
  const [loadingPreset, setLoadingPreset] = useState<number>(DEFAULT_COMMERCIAL_LOADING_PERCENT);
  const [psfInput, setPsfInput] = useState('');
  const [psfBasis, setPsfBasis] = useState<'carpet' | 'builtup'>('builtup');
  const [replacingPhotoId, setReplacingPhotoId] = useState<string | null>(null);
  const replacePhotoRef = useRef<HTMLInputElement | null>(null);
  const brochureFileRef = useRef<HTMLInputElement | null>(null);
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
  const [priceMode, setPriceMode] = useState<'public'|'on-request'>(() =>
    canApprovePublish(activeAccount.role) ? 'public' : 'on-request'
  );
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
  const [possession, setPossession] = useState('Immediately');
  const [furnishing, setFurnishing] = useState<FurnishingType>(FurnishingType.BARE_SHELL);
  const [availability, setAvailability] = useState<AvailabilityStatus>(() =>
    canApprovePublish(activeAccount.role) ? AvailabilityStatus.AVAILABLE : AvailabilityStatus.NOT_CONFIRMED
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
      ? 'Broker / CP'
      : activeAccount.role === UserRole.OWNER
        ? 'Direct Owner'
        : activeAccount.role === UserRole.DEVELOPER
          ? 'Developer'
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
    useState<MediaCategory>('Interior');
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
    setFloor(normalizeFloorOption(item.floor || ''));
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
    const hydratedParking = parseCompactParkingState(
      item.parking || '',
      item.carParkingCount,
      item.twoWheelerParkingCount
    );
    setParking(item.parking || '');
    setParking4W(hydratedParking.car);
    setParking2W(hydratedParking.two);
    setParkingType(hydratedParking.type);
    setParkingTouched(
      Boolean((item.parking || '').trim()) ||
        hydratedParking.car > 0 ||
        hydratedParking.two > 0
    );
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
          const prefill = buildProjectUnitPrefill(found);
          setSelectedProjectId(prefill.projectId);
          setProjectName(prefill.projectName);
          setProjectSearch(prefill.projectName);
          setDeveloperName(prefill.developerName);
          if (prefill.location) {
            setLocation(prefill.location);
            setLocalSearch(false);
          }
          if (prefill.googleMapsUrl) {
            setGoogleMapsUrl(prefill.googleMapsUrl);
          }
          if (prefill.reraNumber) {
            setNewProjRera(prefill.reraNumber);
          }
          setBuildingGrade(prefill.buildingGrade);
          if (prefill.loadingPreset !== null) {
            setLoadingPreset(prefill.loadingPreset);
          }
          setUnitSpecs((prev) => ({
            ...prev,
            ...(prefill.ocStatus ? { occupancyCertificateStatus: prefill.ocStatus } : {}),
            ...(prefill.fireNocStatus ? { fireNocStatus: prefill.fireNocStatus } : {}),
            ...(prefill.powerBackupStatus ? { powerBackupStatus: prefill.powerBackupStatus } : {}),
          }));
          setPicked(true);
          setKindPicked(true);
        }
      }
    }
  }, [editingUploadProperty, projects]);

  const resetForm = (nextTab: InventoryTab = InventoryTab.OFFICE_LEASE) => {
    requestId.current++;
    clearOffer();setPicked(false);setKindPicked(false);setLocation('');setLocalSearch(false);
    setMoreTypesExpanded(false);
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
    setPossession('Immediately');
    setAvailability(
      canApprovePublish(activeAccount.role)
        ? AvailabilityStatus.AVAILABLE
        : AvailabilityStatus.NOT_CONFIRMED
    );
    setFurnishing(FurnishingType.BARE_SHELL);
    setPropertyType(nextTab === InventoryTab.SHOP_LEASE || nextTab === InventoryTab.SHOP_OUTRIGHT ? 'Retail' : TAB_METADATA[nextTab].portfolio === 'Residential' ? 'Apartment' : 'Office');
    setDeveloperName('');
    setUnitNumber('');
    setFloor('');
    setCarpetArea('');
    setBuiltUpArea('');
    setSaleableArea('');
    setAmountStr('');
    setPriceMode(canApprovePublish(activeAccount.role) ? 'public' : 'on-request');
    setRoiStr('');
    setTenantName('');
    setWorkstations('');
    setCabins('');
    setConferenceRooms('');
    setParking('');
    setParking4W(0);
    setParking2W(0);
    setParkingType('Covered');
    setParkingTouched(false);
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
        ? normalizeTenDigitMobile(activeAccount.phone || '')
        : ''
    );
    setGoogleMapsUrl('');
    setVideoUrl('');
    setBrochureName('');
    setRemarks('');
    setDefaultMediaScope('UNIT');
    setDefaultMediaCategory('Interior');
    setActiveFormTab('property');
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

  const applyParkingFromRaw = (raw: string) => {
    setParking(raw);
    const parsedPark = parseCompactParkingState(raw);
    setParking4W(parsedPark.car);
    setParking2W(parsedPark.two);
    setParkingType(parsedPark.type);
    setParkingTouched(Boolean(raw.trim()));
  };

  const updateCompactParking = (
    nextCar: number,
    nextTwo: number,
    nextType: CompactParkingType
  ) => {
    const safeCar = Math.max(0, Math.min(50, Math.round(Number(nextCar) || 0)));
    const safeTwo = Math.max(0, Math.min(100, Math.round(Number(nextTwo) || 0)));
    setParking4W(safeCar);
    setParking2W(safeTwo);
    setParkingType(nextType);
    setParkingTouched(true);
    setParking(formatCompactParkingString(safeCar, safeTwo, nextType, true));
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
      const compressed = await compressImageFileToDataUrl(file, 1920, 0.82);
      setMediaItems((prev) =>
        prev.map((m) =>
          m.id === targetId
            ? {
                ...m,
                url: compressed.url,
                sizeBytes: compressed.sizeBytes,
                approvedForPublic: canApprove,
                approvalStatus: canApprove ? 'Approved' : 'Pending Review',
              }
            : m
        )
      );
      notify(
        canApprove
          ? 'Photo replaced and auto-approved'
          : 'Photo replaced (queued for verification)',
        'success'
      );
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
      ...(parkingTouched || editingId
        ? {
            carParkingCount:
              parking4W > 0 ? Math.min(50, parking4W) : editingId ? null : undefined,
            twoWheelerParkingCount:
              parking2W > 0 && parking2W <= 50 ? parking2W : editingId ? null : undefined,
            ...(editingId &&
            originalEdit?.parkingCharges === 'Not available' &&
            (parking4W > 0 || parking2W > 0)
              ? { parkingCharges: null }
              : {}),
          }
        : {}),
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
    parking4W,
    parking2W,
    parkingTouched,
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
    if(tx!==transaction){clearOffer();setAmountStr('');setPossession(tx==='Lease'?'Immediately':'');setDepositText('');setSavedDeposit(null);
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
    const prefill = buildProjectUnitPrefill(found);
    setSelectedProjectId(inherited.projectId);
    setProjectName(inherited.projectName);
    setProjectSearch(inherited.projectName);
    setDeveloperName(inherited.developerName);
    const autoLocation = inherited.location || prefill.location;
    if (autoLocation) {
      setLocation(autoLocation);
      setLocalSearch(false);
    }
    if (prefill.googleMapsUrl && !googleMapsUrl.trim()) {
      setGoogleMapsUrl(prefill.googleMapsUrl);
    }
    if (prefill.reraNumber && !newProjRera.trim()) {
      setNewProjRera(prefill.reraNumber);
    }
    setBuildingGrade(prefill.buildingGrade);
    if (prefill.loadingPreset !== null) {
      setLoadingPreset(prefill.loadingPreset);
    }
    if (inherited.inheritedFields.possession) {
      setPossession(inherited.inheritedFields.possession);
    }
    setUnitSpecs((prev) => ({
      ...prev,
      ...(prefill.ocStatus && !prev.occupancyCertificateStatus
        ? { occupancyCertificateStatus: prefill.ocStatus }
        : {}),
      ...(prefill.fireNocStatus && !prev.fireNocStatus
        ? { fireNocStatus: prefill.fireNocStatus }
        : {}),
      ...((inherited.inheritedFields.powerBackupStatus || prefill.powerBackupStatus) && !prev.powerBackupStatus
        ? { powerBackupStatus: inherited.inheritedFields.powerBackupStatus || prefill.powerBackupStatus }
        : {}),
      ...(inherited.inheritedFields.waterSupplyStatus && !prev.waterSupplyStatus
        ? { waterSupplyStatus: inherited.inheritedFields.waterSupplyStatus }
        : {}),
    }));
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
    if (!canApprove) {
      const suggested = suggestScopeForCategory(nextCategory);
      setDefaultMediaScope(suggested);
    }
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

  const handleProcessPhotoFiles = async (
    files: FileList | File[],
    overrideCategory?: MediaCategory
  ) => {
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
    const existingHasCover = mediaItems.some((m) => m.isCover);
    const targetCategory = overrideCategory || defaultMediaCategory;
    const autoApprove = canApprove;
    let totalSavedKb = 0;
    let processed = 0;
    let skipped = 0;
    let failed = 0;

    for (const file of arr) {
      try {
        if(!currentBatch())break;
        const compressed = await compressImageFileToDataUrl(file, 1920, 0.82);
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
          category: targetCategory,
          caption: '',
          displayOrder: mediaItems.length + added.length,
          scope: defaultMediaScope,
          projectId: selectedProjectId || undefined,
          projectName: projectName.trim() || undefined,
          towerName: defaultMediaScope === 'TOWER' ? towerName.trim() : undefined,
          propertyId: editingId || undefined,
          propertyCode: propertyCode.trim().toUpperCase(),
          isCover: !existingHasCover && added.length === 0,
          approvedForPublic: autoApprove,
          approvalStatus: autoApprove ? 'Approved' : 'Pending Review',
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
        autoApprove
          ? `Added ${added.length} auto-approved photo(s) (${defaultMediaScope} scope)${totalSavedKb > 0 ? ` · saved ${totalSavedKb} KB` : ''}`
          : `Staged ${added.length} optimized photo(s) (${defaultMediaScope} scope)${totalSavedKb > 0 ? ` · saved ${totalSavedKb} KB` : ''} — Save to submit for review`,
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
    setMediaItems((prev) => {
      const existingHasCover = prev.some((m) => m.isCover);
      return [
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
          isCover: !existingHasCover,
          displayOrder: prev.length,
          approvedForPublic: canApprove,
          approvalStatus: canApprove ? 'Approved' : 'Pending Review',
          watermarked: watermarkEnabled,
          uploadedBy: activeAccount.name,
          uploadedByRole: activeAccount.role,
          addedAt: new Date().toISOString().slice(0, 10),
        },
      ];
    });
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
    if (photoBatchLock.current || idx < 0 || idx >= mediaItems.length) return;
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
    if(!editingId && (!picked||!kindPicked)){notify('Choose transaction and property type first.','warning');setActiveFormTab('property');return;}
    const categoryCheck = validateCommercialSubtypeSelection({
      portfolio: meta.portfolio,
      propertyType,
      tab,
    });
    if (!categoryCheck.valid || !categoryCheck.normalizedCategory) {
      notify(categoryCheck.error || 'Select a valid commercial asset category.', 'warning');
      setActiveFormTab('property');
      return;
    }
    if(paired && (intent!=='review'||!Number.isSafeInteger(secondAmount)||secondAmount<=(isRental?500:0)||amountNum<=0)){
      notify('Enter both asking amounts in full rupees before submitting for review.','warning');return;
    }
    if (!location.trim() || !projectName.trim() || !propertyCode.trim() || exactCodeConflict) {
      notify('Check the location, project and possible duplicates.', 'warning');
      setActiveFormTab('property');
      return;
    }
    if (intent !== 'draft' && blockingUnitConflict && (!canApprove || !duplicateAcknowledged)) {
      notify(
        canApprove
          ? 'A matching active unit already exists in this project. Inspect the duplicate or confirm this is a distinct unit.'
          : 'An active commercial listing already exists for this project, unit, and transaction type.',
        'warning'
      );
      setActiveFormTab('property');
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
    const hasAnyArea = carpetNum > 0 || (buaNum ?? 0) > 0 || (Number(saleableArea) || 0) > 0;
    if (intent !== 'draft') {
      if (!hasAnyArea || amountNum <= 0 || !ownerName.trim() || !hasValidPhoneDigits(ownerPhone)) {
        notify('Enter Built-up or Carpet Area, Asking Price/Rent, Contact Name, and a valid 10-digit mobile before submitting.', 'warning');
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
    setFloor(normalizeFloorOption(parsed.floor));
    setCarpetArea(parsed.carpetAreaSqFt);
    setBuiltUpArea(parsed.builtUpAreaSqFt);
    setAmountStr(parsed.amountStr);
    setFurnishing(parsed.furnishing);
    setWorkstations(parsed.workstations);
    setCabins(parsed.cabins);
    applyParkingFromRaw(parsed.parking);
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
    setFloor(normalizeFloorOption(parsed.floor));
    setCarpetArea(parsed.carpetAreaSqFt);
    setBuiltUpArea(parsed.builtUpAreaSqFt);
    setAmountStr(parsed.amountStr);
    setFurnishing(parsed.furnishing);
    setWorkstations(parsed.workstations);
    setCabins(parsed.cabins);
    applyParkingFromRaw(parsed.parking);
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

  const handleQuickWhatsAppFill = () => {
    if (!waText.trim() || saving || mediaUploading || loadingEdit) return;
    const parsed = parseWhatsAppPropertyText(waText);
    const place = matchPlace(waText, projects, CANONICAL_PUNE_LOCATIONS, location);
    setWaHighlights(parsed.detectedHighlights);
    if (!isIdentityGovernanceLocked) {
      setTab(parsed.tab);
      setPropertyType(
        parsed.tab === InventoryTab.SHOP_LEASE || parsed.tab === InventoryTab.SHOP_OUTRIGHT
          ? 'Retail'
          : 'Office'
      );
      clearOffer();
      setPicked(true);
      setKindPicked(true);
      if (place?.project) {
        handlePickProject(place.project.id);
      } else if (parsed.projectName) {
        setProjectName(parsed.projectName);
        setProjectSearch(parsed.projectName);
        const matched = projects.find(
          (pr) =>
            pr.division === 'Commercial' &&
            pr.officialName.toLowerCase() === parsed.projectName.trim().toLowerCase()
        );
        if (matched) {
          handlePickProject(matched.id);
        }
      }
      if (place?.location) {
        setLocation(place.location);
        setLocalSearch(false);
      } else if (parsed.location) {
        setLocation(parsed.location);
        setLocalSearch(false);
      }
    }
    if (parsed.unitNumber) setUnitNumber(parsed.unitNumber);
    if (parsed.floor) setFloor(normalizeFloorOption(parsed.floor));
    if (parsed.carpetAreaSqFt) setCarpetArea(parsed.carpetAreaSqFt);
    if (parsed.builtUpAreaSqFt) setBuiltUpArea(parsed.builtUpAreaSqFt);
    if (parsed.amountStr) setAmountStr(parsed.amountStr);
    if (parsed.furnishing) setFurnishing(parsed.furnishing);
    if (parsed.workstations) setWorkstations(parsed.workstations);
    if (parsed.cabins) setCabins(parsed.cabins);
    if (parsed.parking) applyParkingFromRaw(parsed.parking);
    if (parsed.ownerName) setOwnerName(parsed.ownerName);
    if (parsed.ownerPhone) {
      const cleanPhone = normalizeTenDigitMobile(parsed.ownerPhone);
      if (cleanPhone) setOwnerPhone(cleanPhone);
    }
    if (parsed.source) {
      const normalizedSource = /broker|cp|channel/i.test(parsed.source)
        ? 'Broker / CP'
        : /developer|builder/i.test(parsed.source)
          ? 'Developer'
          : /field/i.test(parsed.source)
            ? 'Field Visit'
            : 'Direct Owner';
      setSource(normalizedSource);
      if (normalizedSource === 'Broker / CP' && canApprove) {
        if (parsed.ownerName) setBrokerName(parsed.ownerName);
        if (parsed.ownerPhone) setBrokerPhone(normalizeTenDigitMobile(parsed.ownerPhone));
      }
    }
    if (parsed.remarks && !remarks.trim()) setRemarks(parsed.remarks);
    setWaQuickOpen(false);
    notify('Auto-filled fields from WhatsApp forward — review tabs and save', 'success');
  };

  const handlePhotoPaste = (e: React.ClipboardEvent<HTMLElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const files: File[] = [];
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      if (item && item.type.startsWith('image/')) {
        const f = item.getAsFile();
        if (f) files.push(f);
      }
    }
    if (files.length > 0) {
      e.preventDefault();
      void handleProcessPhotoFiles(files);
    }
  };

  const handleBrochureOrPlanUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || mediaUploading || photoBatchLock.current) return;
    if (file.type.startsWith('image/')) {
      const isExteriorName =
        /\b(exterior|elevation|facade|building|tower)\b/i.test(file.name) &&
        !/\b(floor[\s_-]?plan|floorplan|layout|blueprint|cad)\b/i.test(file.name);
      await handleProcessPhotoFiles([file], isExteriorName ? 'Building Exterior' : 'Floor Plan');
      return;
    }
    if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
      if (file.size > 15 * 1024 * 1024) {
        notify('PDF exceeds 15 MB limit.', 'warning');
        return;
      }
      const isExplicitPlanPdf = /\b(floor[\s_-]?plan|floorplan|layout|blueprint|cad)\b/i.test(
        file.name
      );
      const pdfPreviewCategory: MediaCategory = isExplicitPlanPdf
        ? 'Actual Unit Floor Plan'
        : 'Building Exterior';
      const pdfPreviewScope: MediaScope = isExplicitPlanPdf ? 'UNIT' : 'PROJECT';
      setBrochureName(file.name);
      if (mediaItems.length < MAX_PROPERTY_PHOTOS) {
        try {
          setMediaUploading(true);
          const pdfjs = await import('pdfjs-dist');
          pdfjs.GlobalWorkerOptions.workerSrc = '/readers/pdf.worker.min.mjs';
          const bytes = new Uint8Array(await file.arrayBuffer());
          const doc = await pdfjs.getDocument({ data: bytes }).promise;
          const page = await doc.getPage(1);
          const baseVp = page.getViewport({ scale: 1 });
          const scale = Math.min(2, 1920 / Math.max(baseVp.width, baseVp.height, 1));
          const vp = page.getViewport({ scale });
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(vp.width);
          canvas.height = Math.round(vp.height);
          const ctx = canvas.getContext('2d');
          if (ctx) {
            await page.render({ canvasContext: ctx, viewport: vp }).promise;
            const webp = canvas.toDataURL('image/webp', 0.82);
            const dataUrl = webp.startsWith('data:image/webp')
              ? webp
              : canvas.toDataURL('image/jpeg', 0.82);
            const today = new Date().toISOString().slice(0, 10);
            setMediaItems((prev) => {
              const hasCover = prev.some((m) => m.isCover);
              return [
                ...prev,
                {
                  id: `media-${Date.now()}-pdf`,
                  url: dataUrl,
                  category: pdfPreviewCategory,
                  caption: file.name,
                  scope: pdfPreviewScope,
                  projectId: selectedProjectId || undefined,
                  projectName: projectName.trim() || undefined,
                  propertyId: editingId || undefined,
                  propertyCode: propertyCode.trim().toUpperCase(),
                  isCover: !hasCover,
                  displayOrder: prev.length,
                  approvedForPublic: canApprove,
                  approvalStatus: canApprove ? 'Approved' : 'Pending Review',
                  watermarked: watermarkEnabled,
                  fileName: file.name,
                  sizeBytes: Math.round((dataUrl.length * 3) / 4),
                  uploadedBy: activeAccount.name,
                  uploadedByRole: activeAccount.role,
                  addedAt: today,
                },
              ];
            });
          }
          notify(
            `Attached PDF "${file.name}" & generated ${isExplicitPlanPdf ? 'Floor Plan' : 'Brochure Cover'} preview`,
            'success'
          );
        } catch {
          notify(`Attached PDF brochure reference "${file.name}"`, 'success');
        } finally {
          setMediaUploading(false);
        }
      } else {
        notify(`Attached PDF brochure reference "${file.name}"`, 'success');
      }
      return;
    }
    notify('Select a PDF, JPG, PNG, or WebP file.', 'warning');
  };

  const sevenPointCompleted = useMemo(() => {
    const checks = [
      Boolean((editingId || (picked && kindPicked)) && propertyType.trim()),
      Boolean(projectName.trim() && location.trim()),
      Boolean(carpetNum > 0 || (buaNum ?? 0) > 0 || (Number(saleableArea) || 0) > 0),
      Boolean(amountNum > 0),
      Boolean(
        furnishing &&
          availability !== AvailabilityStatus.NOT_CONFIRMED &&
          availability !== AvailabilityStatus.VERIFICATION_PENDING
      ),
      Boolean(mediaItems.length > 0),
      Boolean(
        (ownerName.trim() || brokerName.trim()) &&
          (hasValidPhoneDigits(ownerPhone) || hasValidPhoneDigits(brokerPhone))
      ),
    ];
    return checks.filter(Boolean).length;
  }, [
    editingId,
    picked,
    kindPicked,
    propertyType,
    projectName,
    location,
    carpetNum,
    buaNum,
    saleableArea,
    amountNum,
    furnishing,
    availability,
    mediaItems.length,
    ownerName,
    brokerName,
    ownerPhone,
    brokerPhone,
  ]);

  const resolveMissingItemTab = (missingLabel: string): Exclude<FormStepTab, 'all'> => {
    const low = missingLabel.toLowerCase();
    if (
      low.includes('project') ||
      low.includes('location') ||
      low.includes('category') ||
      low.includes('transaction')
    ) {
      return 'property';
    }
    if (low.includes('photo')) return 'photos';
    if (low.includes('contact') || low.includes('owner') || low.includes('phone')) return 'contacts';
    return 'pricing';
  };

  const jumpToFormTab = (targetTab: Exclude<FormStepTab, 'all'>) => {
    if (activeFormTab !== 'all') {
      setActiveFormTab(targetTab);
    }
    const elId =
      targetTab === 'property'
        ? 'tlc-upload-identity'
        : targetTab === 'pricing'
          ? 'tlc-upload-pricing'
          : targetTab === 'photos'
            ? 'tlc-upload-media'
            : 'tlc-upload-source';
    if (typeof window !== 'undefined') {
      window.requestAnimationFrame(() => {
        const el = document.getElementById(elId);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
  };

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
              { value: 'whatsapp', label: 'WhatsApp / Smart Intake' },
              { value: 'bulk', label: 'Bulk CSV / Excel' },
              { value: 'queue', label: 'Review & Audit', count: submissionQueue.length },
            ] as { value: UploadStudioMode; label: string; count?: number }[]
          ).filter((opt) => ENABLE_WHATSAPP_INTAKE || opt.value !== 'whatsapp')}
        />
      </section>

      {/* MODE 1: SINGLE PROPERTY FORM + MEDIA STUDIO */}
      {mode === 'single' && (
        <div className="space-y-3 pb-36 max-w-4xl mx-auto">
          <input
            ref={replacePhotoRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={handleReplacePhotoFile}
          />
          <input
            ref={brochureFileRef}
            type="file"
            accept="application/pdf,image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => void handleBrochureOrPlanUpload(e)}
          />

          {/* Compact ~44px Single-Row Sticky 4-Tab Stepper + X/7 Pill + Optional Desktop "All" Toggle */}
          <div className="sticky top-14 z-20 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-white/95 dark:bg-[#171C20]/95 backdrop-blur px-1.5 sm:px-2.5 py-1 shadow-sm flex items-center justify-between gap-1">
            <progress aria-label="Listing completeness" className="sr-only" max="100" value={progress} />
            <nav
              aria-label="Listing form sections"
              className="flex items-center gap-0.5 sm:gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden min-w-0 flex-1"
            >
              {(
                [
                  ['property', '1. Property'],
                  ['pricing', '2. Specs'],
                  ['photos', '3. Photos'],
                  ['contacts', '4. Contact'],
                ] as const
              ).map(([tabId, label]) => {
                const isActive = activeFormTab === tabId;
                return (
                  <button
                    key={tabId}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => setActiveFormTab(tabId)}
                    className={`min-h-9 shrink-0 whitespace-nowrap rounded-lg px-1.5 sm:px-2.5 text-[11px] sm:text-xs font-semibold transition-colors ${
                      isActive
                        ? 'bg-[#E96932] text-[#121619]'
                        : 'text-[#444D52] dark:text-[#C5CCD0] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]'
                    }`}
                  >
                    {label}
                    {tabId === 'photos' && mediaItems.length > 0 ? ` (${mediaItems.length})` : ''}
                  </button>
                );
              })}
            </nav>

            <div className="flex items-center gap-1 shrink-0">
              <span
                title={`${sevenPointCompleted} of 7 core checks complete (${progress}% detailed completeness)`}
                className={`inline-flex items-center rounded-full px-1.5 sm:px-2 py-0.5 text-[10px] sm:text-[11px] font-bold font-mono-num ${
                  sevenPointCompleted === 7
                    ? 'bg-[#DCFCE7] text-[#166534] dark:bg-[#142D1E] dark:text-[#86EFAC]'
                    : 'bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]'
                }`}
              >
                {sevenPointCompleted}/7
              </span>
              <button
                type="button"
                aria-pressed={activeFormTab === 'all'}
                onClick={() => setActiveFormTab((prev) => (prev === 'all' ? 'property' : 'all'))}
                title="Toggle single-page view of all 4 sections"
                className={`hidden sm:inline-flex min-h-9 items-center rounded-lg border px-2 text-[11px] font-semibold transition-colors ${
                  activeFormTab === 'all'
                    ? 'border-[#E96932] bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]'
                    : 'border-[#DCD8D0] dark:border-[#2F373D] text-[#525A5F] dark:text-[#A5AEB4]'
                }`}
              >
                All
              </button>
            </div>
          </div>

          {dqReport.warnings.length > 0 && (
            <div aria-label="Property data quality summary" className="rounded-lg border border-[#F59E0B]/40 bg-[#FFFBEB] dark:bg-[#282112] px-3 py-2 space-y-0.5">
              {dqReport.warnings.map((w) => (
                <p key={w.id} className="text-[11px] text-[#92400E] dark:text-[#FCD34D]">
                  • {w.message}
                </p>
              ))}
            </div>
          )}

          {/* Form Sections */}
          <div className="min-w-0 space-y-3 sm:space-y-4">
            {/* TAB 1: PROPERTY */}
            {(activeFormTab === 'property' || activeFormTab === 'all') && (
              <section id="tlc-upload-identity" className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3.5 sm:p-5 scroll-mt-24 space-y-4 text-xs">
                {/* Collapsible WhatsApp Forward Quick-Fill Bar at Top of Tab 1 */}
                <div className="rounded-xl border border-[#E96932]/35 bg-[#FFF8F5] dark:bg-[#221A17] p-2.5 sm:p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      aria-expanded={waQuickOpen || postingMethod === 'smart'}
                      onClick={() => {
                        const next = !(waQuickOpen || postingMethod === 'smart');
                        setWaQuickOpen(next);
                        if (!next && postingMethod === 'smart') setPostingMethod('detailed');
                      }}
                      className="inline-flex min-h-9 items-center gap-1.5 text-left text-xs font-bold text-[#B84514] dark:text-[#F48A5D]"
                    >
                      <span>⚡ Paste WhatsApp Forward to Auto-Fill</span>
                      <span className="text-[11px] font-normal text-[#646D72] dark:text-[#9AA3A8]">
                        {waQuickOpen || postingMethod === 'smart' ? '(Hide)' : '(Optional 1-tap fill)'}
                      </span>
                    </button>
                    <div role="group" aria-label="Select posting method" className="hidden sm:flex items-center gap-1">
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
                          onClick={() => {
                            setPostingMethod(id);
                            if (id === 'smart') setWaQuickOpen(true);
                          }}
                          className={`min-h-8 px-2 rounded-md border text-[11px] font-semibold transition-colors ${
                            postingMethod === id
                              ? 'border-[#E96932] bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]'
                              : 'border-[#DCD8D0] dark:border-[#2F373D] text-[#525A5F] dark:text-[#A5AEB4]'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {(waQuickOpen || postingMethod === 'smart') && (
                    <div className="space-y-2 pt-1">
                      <textarea
                        rows={3}
                        value={waText}
                        onChange={(e) => setWaText(e.target.value)}
                        placeholder="Paste WhatsApp forward (e.g. Gera Imperium Alpha Kharadi, 1850 sq.ft carpet office for lease @ 1.45L/mo, furnished, 25 seats, 2 cabins, Call 98220XXXXX)..."
                        className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] p-2.5 text-base sm:text-xs"
                      />
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={!waText.trim() || saving || mediaUploading || loadingEdit}
                          onClick={handleQuickWhatsAppFill}
                          className="min-h-10 px-3.5 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-bold disabled:opacity-50"
                        >
                          ⚡ Auto-Fill Fields
                        </button>
                        {waText.trim() && (
                          <button
                            type="button"
                            onClick={() => setWaText('')}
                            className="min-h-10 px-2.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-medium"
                          >
                            Clear
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#F0EDE7] dark:border-[#232A30]">
                  <div>
                    <h3 className="text-sm font-bold">
                      {editingId ? `1. Property · Editing ${propertyCode}` : '1. Property & Building'}
                    </h3>
                    <p className="text-[#646D72] dark:text-[#9AA3A8]">
                      Select transaction, category, and building (auto-fills locality)
                    </p>
                  </div>
                  {editingId && (
                    <button
                      type="button"
                      onClick={() => resetForm()}
                      className="min-h-9 px-2.5 py-1 rounded-md border border-[#DCD8D0] dark:border-[#2F373D] font-medium"
                    >
                      + New Listing
                    </button>
                  )}
                </div>

              <div className="space-y-3">
                <strong>Transaction type</strong>
                <Choices label="Transaction type" options={['Lease','Sale','Pre-Leased']} value={editingId || picked ? transaction : ''}
                  choose={tx=>{selectKind(tx,propertyType);setPicked(true)}}/>
                {(editingId || picked) && (() => {
                  const activeKind = editingId || kindPicked ? propertyType : '';
                  const isNicheSelected = (MORE_COMMERCIAL_CATEGORIES as readonly string[]).includes(activeKind);
                  const showNiche = moreTypesExpanded || isNicheSelected;
                  return (
                    <>
                      <strong>Property type</strong>
                      <div role="group" aria-label="Property type" className="flex flex-wrap gap-1.5">
                        {CORE_COMMERCIAL_CATEGORIES.map((opt) => (
                          <button
                            type="button"
                            key={opt}
                            aria-pressed={activeKind === opt}
                            onClick={() => {
                              selectKind(transaction, opt);
                              setKindPicked(true);
                            }}
                            className={`min-h-10 px-3 text-xs sm:text-sm rounded-lg border font-medium transition-colors ${
                              activeKind === opt
                                ? 'border-[#E96932] bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]'
                                : 'border-[#DCD8D0] dark:border-[#2F373D]'
                            }`}
                          >
                            {opt}
                          </button>
                        ))}
                        {showNiche &&
                          MORE_COMMERCIAL_CATEGORIES.map((opt) => (
                            <button
                              type="button"
                              key={opt}
                              aria-pressed={activeKind === opt}
                              onClick={() => {
                                selectKind(transaction, opt);
                                setKindPicked(true);
                              }}
                              className={`min-h-10 px-3 text-xs sm:text-sm rounded-lg border font-medium transition-colors ${
                                activeKind === opt
                                  ? 'border-[#E96932] bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]'
                                  : 'border-[#DCD8D0] dark:border-[#2F373D]'
                              }`}
                            >
                              {opt}
                            </button>
                          ))}
                        <button
                          type="button"
                          aria-expanded={showNiche}
                          onClick={() => setMoreTypesExpanded((prev) => !prev)}
                          className="min-h-10 px-2.5 text-xs rounded-lg border border-dashed border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] text-[#525A5F] dark:text-[#A5AEB4] font-semibold"
                        >
                          {showNiche ? '− Less Types ▴' : '+ More Types ▾'}
                        </button>
                      </div>
                    </>
                  );
                })()}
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

                {/* Project Directory Search & Compact Locked Project Card (internal projectId hidden) */}
                <div className="sm:col-span-2">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="font-medium">Project / Building Name *</label>
                    <button
                      type="button"
                      onClick={() => setShowNewProject((v) => !v)}
                      aria-expanded={showNewProject}
                      className="min-h-9 text-xs font-semibold text-[#B84514] dark:text-[#F48A5D] hover:underline"
                    >
                      {showNewProject ? 'Hide New Project Form' : '+ Submit New Project'}
                    </button>
                  </div>

                  {linkedProject ? (
                    <div
                      aria-label="Linked directory project"
                      className="rounded-lg border border-[#16A34A]/40 bg-[#F0FDF4] dark:bg-[#12241A] px-3 py-2 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#166534] dark:text-[#86EFAC] truncate">
                          ✓ {linkedProject.officialName} ({linkedProject.locality}) ·{' '}
                          {linkedProject.constructionStatus || linkedProject.verificationStatus}
                        </p>
                        <p className="text-[11px] text-[#646D72] dark:text-[#9AA3A8] truncate">
                          MahaRERA:{' '}
                          {linkedProject.reraNumber?.trim() &&
                          linkedProject.reraNumber.trim() !== '-'
                            ? linkedProject.reraNumber.trim()
                            : 'Not Registered / Exempt'}
                          {reusableProjectPhotos.length > 0
                            ? ` · ${reusableProjectPhotos.length} project photo(s)`
                            : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedProjectId('')}
                        className="shrink-0 min-h-8 px-2.5 rounded-md border border-[#16A34A]/35 bg-white dark:bg-[#171C20] text-[11px] font-semibold text-[#202629] dark:text-[#F5F5F2] hover:bg-[#F8F7F4]"
                      >
                        Change ✕
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-[#737C82] absolute left-3 top-3.5" />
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
                          className="w-full h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] pl-8 pr-3 text-base sm:text-sm"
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
                    </>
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

                {/* Strictly 1-Row Side-by-Side Tower & Floor Selector (44px / h-11) */}
                <div className="sm:col-span-2 grid grid-cols-2 gap-2.5">
                  <div className="min-w-0">
                    <label htmlFor="posting-tower" className="block font-medium mb-1 truncate">
                      Tower / Wing
                    </label>
                    <input
                      id="posting-tower"
                      type="text"
                      list={linkedProjectInheritance?.towers.length ? 'tlc-project-towers-list' : undefined}
                      placeholder="e.g. Tower 1 / Wing B"
                      value={towerName}
                      onChange={(e) => setTowerName(e.target.value)}
                      className="h-11 w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 text-base sm:text-sm focus-visible:outline-2 focus-visible:outline-[#E96932]"
                    />
                    {linkedProjectInheritance?.towers.length ? (
                      <datalist id="tlc-project-towers-list">
                        {linkedProjectInheritance.towers.map((tw) => (
                          <option key={tw} value={tw} />
                        ))}
                      </datalist>
                    ) : null}
                  </div>

                  <div className="min-w-0">
                    <label htmlFor="posting-floor-select" className="block font-medium mb-1 truncate">
                      Floor
                    </label>
                    {(() => {
                      const normalizedFloor = normalizeFloorOption(floor);
                      const hasCustomLegacyFloor =
                        Boolean(normalizedFloor) && !FLOOR_STEP_OPTIONS.includes(normalizedFloor);
                      return (
                        <div
                          onWheel={(e) => {
                            if (Math.abs(e.deltaY) < 4) return;
                            e.preventDefault();
                            setFloor((prev) => stepFloorOption(prev, e.deltaY < 0 ? 1 : -1));
                          }}
                          className="h-11 w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] flex items-stretch overflow-hidden focus-within:outline-2 focus-within:outline-[#E96932]"
                        >
                          <select
                            id="posting-floor-select"
                            aria-label="Floor"
                            value={normalizedFloor}
                            onChange={(e) => setFloor(e.target.value)}
                            className="h-full flex-1 min-w-0 appearance-none bg-transparent px-2.5 text-xs sm:text-sm font-medium text-[#202629] dark:text-[#F5F5F2] focus:outline-none truncate cursor-pointer"
                          >
                            <option value="">Select Floor</option>
                            {hasCustomLegacyFloor && (
                              <option value={normalizedFloor}>{normalizedFloor}</option>
                            )}
                            {FLOOR_STEP_OPTIONS.map((fl) => (
                              <option key={fl} value={fl}>
                                {fl}
                              </option>
                            ))}
                          </select>
                          <div className="w-7 shrink-0 border-l border-[#DCD8D0] dark:border-[#2F373D] flex flex-col divide-y divide-[#DCD8D0] dark:divide-[#2F373D]">
                            <button
                              type="button"
                              aria-label="Step floor up"
                              title="Step up 1 floor"
                              onClick={() => setFloor((prev) => stepFloorOption(prev, 1))}
                              className="flex-1 flex items-center justify-center text-[9px] leading-none text-[#444D52] dark:text-[#C5CCD0] hover:bg-[#ECE9E3] dark:hover:bg-[#20272C] active:bg-[#E96932]/20"
                            >
                              ▲
                            </button>
                            <button
                              type="button"
                              aria-label="Step floor down"
                              title="Step down 1 floor"
                              onClick={() => setFloor((prev) => stepFloorOption(prev, -1))}
                              className="flex-1 flex items-center justify-center text-[9px] leading-none text-[#444D52] dark:text-[#C5CCD0] hover:bg-[#ECE9E3] dark:hover:bg-[#20272C] active:bg-[#E96932]/20"
                            >
                              ▼
                            </button>
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                </div>
              </div>

              {activeFormTab !== 'all' && (
                <div className="flex items-center justify-end pt-3 border-t border-[#F0EDE7] dark:border-[#232A30]">
                  <button
                    type="button"
                    onClick={() => jumpToFormTab('pricing')}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[#202629] dark:bg-[#F5F5F2] px-3.5 text-xs font-semibold text-white dark:text-[#121619]"
                  >
                    <span>Next: 2. Specs</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
              </section>
            )}

            {/* TAB 2: PRICE & SPECS */}
            {(activeFormTab === 'pricing' || activeFormTab === 'all') && (
              <section id="tlc-upload-pricing" className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3.5 sm:p-5 scroll-mt-24 space-y-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#F0EDE7] dark:border-[#232A30]">
                  <div>
                    <h3 className="text-sm font-bold">2. Price &amp; Core Commercial Specs</h3>
                    <p className="text-[#646D72] dark:text-[#9AA3A8]">
                      Enter Built-up OR Carpet area — live ₹ &amp; PSF preview prevents zero-typos
                    </p>
                  </div>
                </div>

                {/* Flexible Area Row + Loading % Quick-Convert Chips */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium mb-1">
                      Built-up Area (Sq.Ft) {carpetNum <= 0 ? '*' : ''}
                    </label>
                    <input
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="any"
                      placeholder="e.g. 1500"
                      value={builtUpArea}
                      onChange={(e) => setBuiltUpArea(e.target.value)}
                      className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm focus-visible:outline-2 focus-visible:outline-[#E96932] font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="block font-medium mb-1">
                      Carpet Area (Sq.Ft) {(buaNum ?? 0) <= 0 ? '*' : ''}
                    </label>
                    <input
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="any"
                      placeholder="e.g. 1100"
                      value={carpetArea}
                      onChange={(e) => {
                        const val = e.target.value;
                        setCarpetArea(val);
                        const c = Number(val);
                        if (Number.isFinite(c) && c > 0 && loadingPreset > 0 && !builtUpArea.trim()) {
                          const nextBua = calculateBuiltUpFromCarpet(c, loadingPreset);
                          if (nextBua) setBuiltUpArea(String(nextBua));
                        }
                      }}
                      className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm focus-visible:outline-2 focus-visible:outline-[#E96932] font-mono-num"
                    />
                  </div>

                  <div className="sm:col-span-2 rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium text-[11px]">
                      Quick-Convert Carpet ↔ Built-up (Loading %)
                      {loadingPct !== null && (
                        <strong className="ml-1.5 text-[#B84514] dark:text-[#F48A5D]">
                          · {loadingPct.toFixed(1)}%
                        </strong>
                      )}
                    </span>
                    <div role="group" aria-label="Approved loading percentage" className="flex flex-wrap gap-1">
                      {QUICK_LOADING_CHIPS.map((pct) => (
                        <button
                          key={pct}
                          type="button"
                          aria-pressed={loadingPreset === pct}
                          onClick={() => applyLoadingPercent(pct)}
                          className={`min-h-8 px-2 rounded-md border text-[11px] font-semibold ${
                            loadingPreset === pct
                              ? 'border-[#E96932] bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]'
                              : 'border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20]'
                          }`}
                        >
                          +{pct}%
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Price / Rent + Live INR & PSF Preview */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="posting-amount" className="block font-medium mb-1">
                      {isRental ? 'Monthly Rent (INR) *' : 'Asking Price (INR) *'}
                    </label>
                    <input
                      id="posting-amount"
                      inputMode="numeric"
                      type="number"
                      min="1"
                      step="any"
                      placeholder={isRental ? 'e.g. 145000' : 'e.g. 25000000'}
                      value={amountStr}
                      onChange={(e) => setAmountStr(e.target.value)}
                      className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm focus-visible:outline-2 focus-visible:outline-[#E96932] font-mono-num"
                    />
                    {amountNum > 0 && (
                      <div
                        role="status"
                        className="mt-1.5 rounded-md bg-[#FFF8F5] dark:bg-[#221A17] border border-[#E96932]/30 px-2.5 py-1.5 text-xs text-[#B84514] dark:text-[#F48A5D] font-bold font-mono-num"
                      >
                        {formatIndianCurrency(amountNum, isRental)}
                        {rateBua
                          ? ` · ₹${Math.round(rateBua).toLocaleString('en-IN')} / sq.ft. Built-up`
                          : carpetNum > 0
                            ? ` · ₹${Math.round(calculatePsfFromTotal(amountNum, carpetNum) ?? 0).toLocaleString('en-IN')} / sq.ft. Carpet`
                            : ''}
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
                        placeholder="e.g. 97"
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
                </div>

                {/* Core Commercial Specs */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[#F0EDE7] dark:border-[#232A30]">
                  <div>
                    <label className="block font-medium mb-1">Furnishing / Fit-out</label>
                    <Choices
                      compact
                      label="Furnishing"
                      options={Object.values(FurnishingType)}
                      value={furnishing}
                      choose={(x) => setFurnishing(x as FurnishingType)}
                    />
                  </div>

                  {/* 1-Row Calendar Available From */}
                  <div>
                    <label htmlFor="posting-available-date" className="block font-medium mb-1">
                      Available From
                    </label>
                    {(() => {
                      const isIsoDate = /^\d{4}-\d{2}-\d{2}$/.test(possession);
                      const isImmediate = possession === 'Immediately' || !possession.trim();
                      return (
                        <div className="grid grid-cols-2 gap-2.5">
                          <button
                            type="button"
                            aria-pressed={isImmediate}
                            onClick={() => setPossession('Immediately')}
                            className={`h-11 w-full rounded-lg border px-2.5 text-xs font-semibold transition-colors truncate ${
                              isImmediate
                                ? 'border-[#E96932] bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]'
                                : 'border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] text-[#444D52] dark:text-[#C5CCD0]'
                            }`}
                          >
                            ⚡ Immediately
                          </button>
                          <div
                            title={
                              !isImmediate && !isIsoDate
                                ? `Saved possession: ${possession}`
                                : 'Pick availability date'
                            }
                            className={`relative h-11 w-full rounded-lg border px-2.5 flex items-center gap-1.5 transition-colors ${
                              isIsoDate
                                ? 'border-[#E96932] bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]'
                                : 'border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] text-[#444D52] dark:text-[#C5CCD0]'
                            }`}
                          >
                            {!isIsoDate && (
                              <span className="pointer-events-none text-[11px] font-semibold text-[#525A5F] dark:text-[#A5AEB4] truncate">
                                {!isImmediate && possession ? possession : 'Pick Date'}
                              </span>
                            )}
                            <input
                              id="posting-available-date"
                              aria-label="Pick Date"
                              type="date"
                              value={isIsoDate ? possession : ''}
                              onChange={(e) =>
                                setPossession(e.target.value ? e.target.value : 'Immediately')
                              }
                              className={`h-full w-full bg-transparent text-xs font-semibold focus:outline-none cursor-pointer ${
                                isIsoDate ? 'opacity-100' : 'opacity-0 absolute inset-0 px-2.5'
                              }`}
                            />
                          </div>
                        </div>
                      );
                    })()}
                  </div>

                  {/* Ultra-Compact 2-Row Parking Section with 1-Row (h-11) Boxes */}
                  <div>
                    <label className="block font-medium mb-1">Parking Slots</label>
                    <div className="grid grid-cols-2 gap-2.5">
                      {/* Left h-11 Box: 4W (0..50) */}
                      <div
                        onWheel={(e) => {
                          if (Math.abs(e.deltaY) < 4) return;
                          e.preventDefault();
                          updateCompactParking(
                            parking4W + (e.deltaY < 0 ? 1 : -1),
                            parking2W,
                            parkingType
                          );
                        }}
                        onTouchStart={(e) => {
                          parkingTouchYRef.current.car = e.touches[0]?.clientY ?? null;
                        }}
                        onTouchMove={(e) => {
                          const startY = parkingTouchYRef.current.car;
                          const currY = e.touches[0]?.clientY;
                          if (startY == null || currY == null) return;
                          const diff = startY - currY;
                          if (Math.abs(diff) >= 18) {
                            parkingTouchYRef.current.car = currY;
                            updateCompactParking(
                              parking4W + (diff > 0 ? 1 : -1),
                              parking2W,
                              parkingType
                            );
                          }
                        }}
                        className="h-11 w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] flex items-stretch overflow-hidden focus-within:outline-2 focus-within:outline-[#E96932]"
                      >
                        <span className="pl-2.5 pr-1 flex items-center text-xs font-semibold text-[#525A5F] dark:text-[#A5AEB4] select-none shrink-0">
                          🚗 4W:
                        </span>
                        <input
                          type="number"
                          inputMode="numeric"
                          aria-label="4W parking slots"
                          min={0}
                          max={50}
                          value={parking4W}
                          onChange={(e) => {
                            const raw = e.target.value;
                            const num = raw === '' ? 0 : Number(raw);
                            if (Number.isFinite(num)) {
                              updateCompactParking(num, parking2W, parkingType);
                            }
                          }}
                          className="h-full flex-1 min-w-0 bg-transparent px-1 text-xs sm:text-sm font-bold font-mono-num text-[#202629] dark:text-[#F5F5F2] focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                        />
                        <div className="w-7 shrink-0 border-l border-[#DCD8D0] dark:border-[#2F373D] flex flex-col divide-y divide-[#DCD8D0] dark:divide-[#2F373D]">
                          <button
                            type="button"
                            aria-label="Increment 4W parking"
                            onClick={() =>
                              updateCompactParking(parking4W + 1, parking2W, parkingType)
                            }
                            className="flex-1 flex items-center justify-center text-[9px] leading-none text-[#444D52] dark:text-[#C5CCD0] hover:bg-[#ECE9E3] dark:hover:bg-[#20272C] active:bg-[#E96932]/20"
                          >
                            ▲
                          </button>
                          <button
                            type="button"
                            aria-label="Decrement 4W parking"
                            onClick={() =>
                              updateCompactParking(parking4W - 1, parking2W, parkingType)
                            }
                            className="flex-1 flex items-center justify-center text-[9px] leading-none text-[#444D52] dark:text-[#C5CCD0] hover:bg-[#ECE9E3] dark:hover:bg-[#20272C] active:bg-[#E96932]/20"
                          >
                            ▼
                          </button>
                        </div>
                      </div>

                      {/* Right h-11 Box: 2W (0..100) */}
                      <div
                        onWheel={(e) => {
                          if (Math.abs(e.deltaY) < 4) return;
                          e.preventDefault();
                          updateCompactParking(
                            parking4W,
                            parking2W + (e.deltaY < 0 ? 1 : -1),
                            parkingType
                          );
                        }}
                        onTouchStart={(e) => {
                          parkingTouchYRef.current.two = e.touches[0]?.clientY ?? null;
                        }}
                        onTouchMove={(e) => {
                          const startY = parkingTouchYRef.current.two;
                          const currY = e.touches[0]?.clientY;
                          if (startY == null || currY == null) return;
                          const diff = startY - currY;
                          if (Math.abs(diff) >= 18) {
                            parkingTouchYRef.current.two = currY;
                            updateCompactParking(
                              parking4W,
                              parking2W + (diff > 0 ? 1 : -1),
                              parkingType
                            );
                          }
                        }}
                        className="h-11 w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] flex items-stretch overflow-hidden focus-within:outline-2 focus-within:outline-[#E96932]"
                      >
                        <span className="pl-2.5 pr-1 flex items-center text-xs font-semibold text-[#525A5F] dark:text-[#A5AEB4] select-none shrink-0">
                          🛵 2W:
                        </span>
                        <input
                          type="number"
                          inputMode="numeric"
                          aria-label="2W parking slots"
                          min={0}
                          max={100}
                          value={parking2W}
                          onChange={(e) => {
                            const raw = e.target.value;
                            const num = raw === '' ? 0 : Number(raw);
                            if (Number.isFinite(num)) {
                              updateCompactParking(parking4W, num, parkingType);
                            }
                          }}
                          className="h-full flex-1 min-w-0 bg-transparent px-1 text-xs sm:text-sm font-bold font-mono-num text-[#202629] dark:text-[#F5F5F2] focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                        />
                        <div className="w-7 shrink-0 border-l border-[#DCD8D0] dark:border-[#2F373D] flex flex-col divide-y divide-[#DCD8D0] dark:divide-[#2F373D]">
                          <button
                            type="button"
                            aria-label="Increment 2W parking"
                            onClick={() =>
                              updateCompactParking(parking4W, parking2W + 1, parkingType)
                            }
                            className="flex-1 flex items-center justify-center text-[9px] leading-none text-[#444D52] dark:text-[#C5CCD0] hover:bg-[#ECE9E3] dark:hover:bg-[#20272C] active:bg-[#E96932]/20"
                          >
                            ▲
                          </button>
                          <button
                            type="button"
                            aria-label="Decrement 2W parking"
                            onClick={() =>
                              updateCompactParking(parking4W, parking2W - 1, parkingType)
                            }
                            className="flex-1 flex items-center justify-center text-[9px] leading-none text-[#444D52] dark:text-[#C5CCD0] hover:bg-[#ECE9E3] dark:hover:bg-[#20272C] active:bg-[#E96932]/20"
                          >
                            ▼
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Row 2: Compact Parking Type Chips */}
                    <div
                      role="group"
                      aria-label="Parking type"
                      className="flex flex-wrap items-center gap-1.5 mt-2"
                    >
                      {PARKING_TYPE_CHIPS.map((opt) => {
                        const active = parkingType === opt && (parkingTouched || parking4W > 0 || parking2W > 0);
                        return (
                          <button
                            key={opt}
                            type="button"
                            aria-pressed={active}
                            onClick={() => updateCompactParking(parking4W, parking2W, opt)}
                            className={`min-h-8 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors ${
                              active
                                ? 'border-[#E96932] bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]'
                                : 'border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] text-[#525A5F] dark:text-[#C5CCD0]'
                            }`}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block font-medium mb-1">Washrooms</label>
                      <input
                        type="number"
                        inputMode="numeric"
                        min="0"
                        placeholder="e.g. 2"
                        value={bathrooms}
                        onChange={(e) => setBathrooms(e.target.value)}
                        className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 text-base sm:text-xs font-mono-num"
                      />
                    </div>
                    {!isResi && (
                      <div>
                        <p className="block font-medium mb-1">Pantry</p>
                        <Choices
                          compact
                          label="Pantry"
                          options={['Available', 'Not available', 'Not confirmed']}
                          value={unitSpecs.pantryStatus || 'Not confirmed'}
                          choose={(choice) =>
                            setUnitSpecs((v) => ({
                              ...v,
                              pantryStatus: choice === 'Not confirmed' ? '' : choice,
                            }))
                          }
                        />
                      </div>
                    )}
                  </div>
                </div>

                {/* Deposit & Lock-in for Lease */}
                {isRental && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[#F0EDE7] dark:border-[#232A30]">
                    <div>
                      <label className="block font-medium mb-1">Security Deposit</label>
                      <div className="flex flex-wrap gap-1 mb-1.5">
                        {['3 Months', '6 Months', '12 Months'].map((opt) => (
                          <button
                            key={opt}
                            type="button"
                            aria-pressed={depositText === opt}
                            onClick={() => setDepositText(opt)}
                            className={`min-h-8 rounded-md border px-2 text-[11px] font-medium ${
                              depositText === opt
                                ? 'border-[#E96932] bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]'
                                : 'border-[#DCD8D0] dark:border-[#2F373D]'
                            }`}
                          >
                            {opt}
                          </button>
                        ))}
                      </div>
                      <input
                        type="text"
                        placeholder="e.g. 6 Months or ₹8,70,000"
                        value={depositText}
                        onChange={(e) => setDepositText(e.target.value)}
                        className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-10 px-3 text-base sm:text-xs"
                      />
                    </div>
                    <div>
                      <label className="block font-medium mb-1">Lock-in (Months)</label>
                      <input
                        type="number"
                        inputMode="numeric"
                        min="0"
                        placeholder="e.g. 36"
                        value={lockInMonths}
                        onChange={(e) => setLockInMonths(e.target.value)}
                        className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-10 px-3 text-base sm:text-xs font-mono-num"
                      />
                    </div>
                  </div>
                )}

                {/* Dynamic Furnished Office Seats / Cabins */}
                {!isResi && !isShop && !isLand && furnishing !== FurnishingType.BARE_SHELL && (
                  <div className="grid grid-cols-3 gap-2.5 pt-2 border-t border-[#F0EDE7] dark:border-[#232A30]">
                    <div>
                      <label className="block font-medium mb-1">Workstations</label>
                      <input
                        type="number"
                        inputMode="numeric"
                        min="0"
                        value={workstations}
                        onChange={(e) => setWorkstations(e.target.value)}
                        className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-10 px-3 text-base sm:text-xs font-mono-num"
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
                        className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-10 px-3 text-base sm:text-xs font-mono-num"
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
                        className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-10 px-3 text-base sm:text-xs font-mono-num"
                      />
                    </div>
                  </div>
                )}

                {/* Dynamic Retail / Showroom / F&B Specs */}
                {isShop && (
                  <div className="pt-2 border-t border-[#F0EDE7] dark:border-[#232A30] grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div>
                      <label className="block font-medium mb-1">Frontage (Ft)</label>
                      <input type="number" inputMode="decimal" min="0" step="any" value={frontageFt} onChange={(e) => setFrontageFt(e.target.value)} className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-10 px-3 text-base sm:text-xs font-mono-num" />
                    </div>
                    <div>
                      <label className="block font-medium mb-1">Road Width (Ft)</label>
                      <input type="number" inputMode="decimal" min="0" step="any" value={roadWidthFt} onChange={(e) => setRoadWidthFt(e.target.value)} className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-10 px-3 text-base sm:text-xs font-mono-num" />
                    </div>
                    <div>
                      <label className="block font-medium mb-1">Ceiling Height (Ft)</label>
                      <input type="number" inputMode="decimal" min="0" step="any" value={ceilingHeightFt} onChange={(e) => setCeilingHeightFt(e.target.value)} className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-10 px-3 text-base sm:text-xs font-mono-num" />
                    </div>
                    <div>
                      <label className="block font-medium mb-1">Power Load (kW)</label>
                      <input type="number" inputMode="decimal" min="0" step="any" value={powerLoadKw} onChange={(e) => setPowerLoadKw(e.target.value)} className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-10 px-3 text-base sm:text-xs font-mono-num" />
                    </div>
                  </div>
                )}

                {/* Dynamic Commercial Land / Plot Specs */}
                {isLand && (
                  <div className="pt-2 border-t border-[#F0EDE7] dark:border-[#232A30] grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div>
                      <label className="block font-medium mb-1">Land Area (Guntha)</label>
                      <input type="number" inputMode="decimal" min="0" step="any" value={landAreaGuntha} onChange={(e) => setLandAreaGuntha(e.target.value)} className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-10 px-3 text-base sm:text-xs font-mono-num" />
                    </div>
                    <div>
                      <label className="block font-medium mb-1">Land Area (Acres)</label>
                      <input type="number" inputMode="decimal" min="0" step="any" value={landAreaAcres} onChange={(e) => setLandAreaAcres(e.target.value)} className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-10 px-3 text-base sm:text-xs font-mono-num" />
                    </div>
                    <div>
                      <label className="block font-medium mb-1">FSI Potential</label>
                      <input type="text" value={fsiPotential} onChange={(e) => setFsiPotential(e.target.value)} className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-10 px-3 text-base sm:text-xs" />
                    </div>
                    <div>
                      <label className="block font-medium mb-1">Zoning / Land Use</label>
                      <input type="text" value={zoningType} onChange={(e) => setZoningType(e.target.value)} className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-10 px-3 text-base sm:text-xs" />
                    </div>
                  </div>
                )}

                {/* Dynamic Pre-Leased Specs */}
                {tab === InventoryTab.PRE_LEASED && (
                  <div className="pt-2 border-t border-[#F0EDE7] dark:border-[#232A30] grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                    <div>
                      <label className="block font-medium mb-1">Actual Monthly Rent (₹)</label>
                      <input type="number" inputMode="numeric" min="0" value={preLeasedRent} onChange={(e) => setPreLeasedRent(e.target.value)} placeholder="Current lease" className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-10 px-3 text-base sm:text-xs font-mono-num" />
                    </div>
                    <div>
                      <label className="block font-medium mb-1">Gross Yield %</label>
                      <input
                        type="number"
                        inputMode="decimal"
                        step="0.01"
                        value={Number(preLeasedRent) > 0 && amountNum > 0 ? (autoYield ?? 0).toFixed(2) : roiStr}
                        readOnly={Number(preLeasedRent) > 0 && amountNum > 0}
                        onChange={(e) => setRoiStr(e.target.value)}
                        className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-10 px-3 text-base sm:text-xs font-mono-num"
                      />
                    </div>
                    <div>
                      <label className="block font-medium mb-1">Sitting Tenant (Confidential)</label>
                      <input type="text" value={tenantName} onChange={(e) => setTenantName(e.target.value)} className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-10 px-3 text-base sm:text-xs" />
                    </div>
                    <div>
                      <label className="block font-medium mb-1">Escalation</label>
                      <input type="text" value={escalationText} onChange={(e) => setEscalationText(e.target.value)} className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-10 px-3 text-base sm:text-xs" />
                    </div>
                  </div>
                )}

                {/* Availability Status & Price Visibility */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[#F0EDE7] dark:border-[#232A30]">
                  <div>
                    <p className="block font-medium mb-1">Availability Status</p>
                    <Choices
                      compact
                      label="Availability"
                      options={
                        editingId
                          ? Object.values(AvailabilityStatus)
                          : [
                              AvailabilityStatus.AVAILABLE,
                              AvailabilityStatus.ON_HOLD,
                              AvailabilityStatus.UNDER_NEGOTIATION,
                              AvailabilityStatus.NOT_CONFIRMED,
                            ]
                      }
                      value={availability}
                      choose={(x) => setAvailability(x as AvailabilityStatus)}
                    />
                  </div>
                  {canApprove && (
                    <div>
                      <p className="block font-medium mb-1">Public Price Visibility</p>
                      <Choices
                        compact
                        label="Public price visibility"
                        options={['Public price', 'Price on request']}
                        value={priceMode === 'public' ? 'Public price' : 'Price on request'}
                        choose={(value) => setPriceMode(value === 'Public price' ? 'public' : 'on-request')}
                      />
                    </div>
                  )}
                </div>

                {/* Collapsed Advanced Compliance & Building Specs Accordion */}
                {!isResi && (
                  <details className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-[#F8F7F4]/70 dark:bg-[#121619] p-3 space-y-3">
                    <summary className="cursor-pointer min-h-9 flex items-center justify-between text-xs font-semibold text-[#202629] dark:text-[#F5F5F2]">
                      <span>Advanced Compliance &amp; Building Specs (Optional)</span>
                      <span className="text-[11px] font-normal text-[#646D72] dark:text-[#9AA3A8]">
                        Fire NOC, OC, Power Backup, Grade, GST &amp; Lease Terms
                      </span>
                    </summary>

                    <div className="space-y-3 pt-2 border-t border-[#ECE9E3] dark:border-[#232A30]">
                      {!isShop && !isLand && (
                        <div>
                          <label className="block font-medium mb-1">Building Grade</label>
                          <Choices
                            compact
                            label="Building grade"
                            options={['Grade A+', 'Grade A', 'Grade B', 'Boutique']}
                            value={buildingGrade}
                            choose={(x) => setBuildingGrade(x as typeof buildingGrade)}
                          />
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {unitSpecificationFields
                          .filter(([key]) => key !== 'pantryStatus')
                          .map(([key, label]) => {
                            const states = legalSpecificationField(key)
                              ? legalEvidenceStates
                              : specificationStates;
                            const options = states
                              .filter((v) => v !== '' && (v !== 'Verified by TLC' || canApprove));
                            return (
                              <div key={key} className="min-w-0">
                                <p className="mb-1 font-medium">{label}</p>
                                <Choices
                                  compact
                                  label={label}
                                  options={options}
                                  value={unitSpecs[key] || 'Not confirmed'}
                                  choose={(choice) =>
                                    setUnitSpecs((v) => ({
                                      ...v,
                                      [key]: choice === 'Not confirmed' ? '' : choice,
                                    }))
                                  }
                                />
                              </div>
                            );
                          })}
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2 border-t border-[#ECE9E3] dark:border-[#232A30]">
                        <div>
                          <label className="block font-medium mb-1">Saleable Area (Sq.Ft)</label>
                          <input type="number" inputMode="decimal" min="0" step="any" value={saleableArea} onChange={(e) => setSaleableArea(e.target.value)} className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] min-h-9 px-2.5 text-xs font-mono-num" />
                        </div>
                        <div>
                          <label className="block font-medium mb-1">Maintenance / CAM</label>
                          <input type="text" placeholder="e.g. ₹8/sq.ft" value={maintenanceText} onChange={(e) => setMaintenanceText(e.target.value)} className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] min-h-9 px-2.5 text-xs" />
                        </div>
                        {!isShop && (
                          <>
                            <div>
                              <label className="block font-medium mb-1">Ceiling Height (Ft)</label>
                              <input type="number" inputMode="decimal" min="0" step="any" value={ceilingHeightFt} onChange={(e) => setCeilingHeightFt(e.target.value)} className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] min-h-9 px-2.5 text-xs font-mono-num" />
                            </div>
                            <div>
                              <label className="block font-medium mb-1">Power Load (kW)</label>
                              <input type="number" inputMode="decimal" min="0" step="any" value={powerLoadKw} onChange={(e) => setPowerLoadKw(e.target.value)} className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] min-h-9 px-2.5 text-xs font-mono-num" />
                            </div>
                          </>
                        )}
                        {isRental && (
                          <>
                            <div>
                              <label className="block font-medium mb-1">Tenure (Months)</label>
                              <input type="number" inputMode="numeric" min="0" value={leaseTenureMonths} onChange={(e) => setLeaseTenureMonths(e.target.value)} className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] min-h-9 px-2.5 text-xs font-mono-num" />
                            </div>
                            <div>
                              <label className="block font-medium mb-1">Rent-Free (Days)</label>
                              <input type="number" inputMode="numeric" min="0" value={rentFreeDays} onChange={(e) => setRentFreeDays(e.target.value)} className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] min-h-9 px-2.5 text-xs font-mono-num" />
                            </div>
                            <div className="col-span-2">
                              <label className="block font-medium mb-1">Escalation Terms</label>
                              <input type="text" placeholder="e.g. 5% annually" value={escalationText} onChange={(e) => setEscalationText(e.target.value)} className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] min-h-9 px-2.5 text-xs" />
                            </div>
                          </>
                        )}
                        {!isRental && (
                          <div>
                            <label className="block font-medium mb-1">Est. Stamp Duty %</label>
                            <input type="number" inputMode="decimal" min="0" step="0.5" value={stampDutyPct} onChange={(e) => setStampDutyPct(e.target.value)} className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] min-h-9 px-2.5 text-xs font-mono-num" />
                          </div>
                        )}
                      </div>

                      <div className="pt-2 border-t border-[#ECE9E3] dark:border-[#232A30] space-y-2">
                        <label className="inline-flex items-center gap-2 cursor-pointer">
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
                            {isRental ? 'GST Applicable on Commercial Rent' : 'GST Applicable (Commercial Sale)'}
                          </span>
                        </label>
                        {gstApplicable && (
                          <Choices
                            compact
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
                        )}
                      </div>

                      {(editingId || (picked && kindPicked)) && (
                        <SpecReview
                          key={JSON.stringify([activeAccount.id, getSessionGeneration(), editingId, propertyCode, tab, propertyType, selectedProjectId, unitNumber, priceMode])}
                          busy={saving || mediaUploading || loadingEdit}
                          projects={projects}
                          location={location}
                          allowPlace={!selectedProjectId && !projectName.trim() && !developerName.trim() && !mediaItems.length}
                          applyPlace={(id, area) => {
                            if (id) handlePickProject(id);
                            setLocation(area);
                            setLocalSearch(false);
                          }}
                          fields={[
                            { key: 'rent', label: 'Monthly rent', value: amountStr, apply: setAmountStr, visible: isRental, financial: true },
                            { key: 'sale', label: 'Asking price', value: amountStr, apply: setAmountStr, visible: !isRental, financial: true },
                            { key: 'currentRent', label: 'Current monthly rent', value: preLeasedRent, apply: setPreLeasedRent, visible: tab === InventoryTab.PRE_LEASED, financial: true },
                            { key: 'depositMonths', label: 'Security deposit', value: depositText, apply: setDepositText, visible: isRental, financial: true },
                            { key: 'carpet', label: 'Carpet · sq ft', value: carpetArea, apply: setCarpetArea, visible: true },
                            { key: 'built', label: 'Built-up · sq ft', value: builtUpArea, apply: setBuiltUpArea, visible: true },
                            { key: 'saleable', label: 'Saleable · sq ft', value: saleableArea, apply: setSaleableArea, visible: true },
                            { key: 'washrooms', label: 'Washrooms', value: bathrooms, apply: setBathrooms, visible: true },
                            { key: 'power', label: 'Power · kW', value: powerLoadKw, apply: setPowerLoadKw, visible: !isShop },
                            { key: 'height', label: 'Ceiling · ft', value: ceilingHeightFt, apply: setCeilingHeightFt, visible: !isShop },
                            { key: 'seats', label: 'Workstations', value: workstations, apply: setWorkstations, visible: !isShop && furnishing !== FurnishingType.BARE_SHELL },
                            { key: 'cabins', label: 'Cabins', value: cabins, apply: setCabins, visible: !isShop && furnishing !== FurnishingType.BARE_SHELL },
                            { key: 'tenure', label: 'Tenure · months', value: leaseTenureMonths, apply: setLeaseTenureMonths, visible: isRental },
                            { key: 'lock', label: 'Lock-in · months', value: lockInMonths, apply: setLockInMonths, visible: isRental },
                            { key: 'free', label: 'Rent-free · days', value: rentFreeDays, apply: setRentFreeDays, visible: isRental },
                          ]}
                        />
                      )}
                    </div>
                  </details>
                )}

                {activeFormTab !== 'all' && (
                  <div className="flex items-center justify-between pt-3 border-t border-[#F0EDE7] dark:border-[#232A30]">
                    <button
                      type="button"
                      onClick={() => jumpToFormTab('property')}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] px-3 text-xs font-semibold"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>Back: 1. Property</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => jumpToFormTab('photos')}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[#202629] dark:bg-[#F5F5F2] px-3.5 text-xs font-semibold text-white dark:text-[#121619]"
                    >
                      <span>Next: 3. Photos</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </section>
            )}

            {/* TAB 3: PHOTOS */}
            {(activeFormTab === 'photos' || activeFormTab === 'all') && (
              <section
                id="tlc-upload-media"
                onPaste={handlePhotoPaste}
                className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3.5 sm:p-5 scroll-mt-24 space-y-4 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#F0EDE7] dark:border-[#232A30]">
                  <div>
                    <h3 className="text-sm font-bold">3. Photos &amp; Floor Plan</h3>
                    <p className="text-[#646D72] dark:text-[#9AA3A8]">
                      Auto-compresses &gt;1 MB photos (max 1920px · 0.82 WebP/JPEG) · Ctrl+V paste supported
                    </p>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                      canApprove
                        ? 'bg-[#DCFCE7] text-[#166534] dark:bg-[#142D1E] dark:text-[#86EFAC]'
                        : 'bg-[#FEF3C7] text-[#92400E] dark:bg-[#2E2310] dark:text-[#FCD34D]'
                    }`}
                  >
                    {canApprove
                      ? `✓ Instant Admin Approval · ${defaultMediaScope}`
                      : 'Queued for TLC Review'}
                  </span>
                </div>

                {/* Top-of-Tab 1-Tap Dropzone + Mobile Camera + PDF Brochure / Floor Plan */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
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
                        void handleProcessPhotoFiles(e.dataTransfer.files);
                      }
                    }}
                    role="group"
                    aria-label="Photo gallery upload"
                    className={`sm:col-span-2 rounded-xl border-2 border-dashed p-3.5 sm:p-4 text-center transition-colors ${
                      dragActive
                        ? 'border-[#E96932] bg-[#FFF1EB] dark:bg-[#2B201B]'
                        : 'border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] hover:border-[#E96932]'
                    }`}
                  >
                    <button
                      type="button"
                      disabled={mediaUploading}
                      onClick={() => filePhotoRef.current?.click()}
                      className="min-h-11 w-full sm:w-auto px-4 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] font-bold disabled:opacity-50 inline-flex items-center justify-center gap-2"
                    >
                      <Camera className="w-4 h-4" aria-hidden="true" />
                      <span>Choose Photos / Drop Here</span>
                    </button>
                    <p role="status" className="mt-1.5 text-[11px] font-medium text-[#525A5F] dark:text-[#A5AEB4]">
                      {mediaUploading
                        ? 'Compressing & staging photos…'
                        : 'Select multiple photos, drag & drop, or paste image from clipboard'}
                    </p>
                    <input
                      ref={filePhotoRef}
                      aria-label="Choose multiple property photos"
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      multiple
                      onChange={(e) => {
                        if (e.target.files) void handleProcessPhotoFiles(e.target.files);
                        e.target.value = '';
                      }}
                      className="hidden"
                    />
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-1 gap-2">
                    <button
                      type="button"
                      disabled={mediaUploading}
                      onClick={() => cameraPhotoRef.current?.click()}
                      className="min-h-11 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] hover:border-[#E96932] disabled:opacity-50 px-3 py-2 flex items-center justify-center gap-1.5 font-semibold"
                    >
                      <ImagePlus className="w-4 h-4 text-[#E96932] shrink-0" />
                      <span>Camera</span>
                    </button>
                    <input
                      ref={cameraPhotoRef}
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={(e) => {
                        if (e.target.files) void handleProcessPhotoFiles(e.target.files);
                        e.target.value = '';
                      }}
                      className="hidden"
                    />

                    <button
                      type="button"
                      disabled={mediaUploading}
                      onClick={() => brochureFileRef.current?.click()}
                      className="min-h-11 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] hover:border-[#E96932] disabled:opacity-50 px-3 py-2 flex items-center justify-center gap-1.5 font-semibold"
                    >
                      <Upload className="w-4 h-4 text-[#E96932] shrink-0" />
                      <span className="truncate">PDF / Floor Plan</span>
                    </button>
                  </div>
                </div>

                {brochureName && (
                  <div className="rounded-lg border border-[#16A34A]/35 bg-[#F0FDF4] dark:bg-[#12241A] px-3 py-1.5 flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-semibold text-[#166534] dark:text-[#86EFAC] truncate">
                      Attached Brochure / Floor Plan: {brochureName}
                    </span>
                    <button
                      type="button"
                      onClick={() => setBrochureName('')}
                      className="text-[#991B1B] dark:text-[#FCA5A5] font-semibold hover:underline shrink-0"
                    >
                      Clear
                    </button>
                  </div>
                )}

                {!!retryPhotos.length && !mediaUploading && (
                  <div className="rounded-lg border border-[#F59E0B]/40 p-2.5 flex flex-wrap items-center gap-2">
                    <span>Could not process {retryPhotos.map((f) => f.name).join(', ')}</span>
                    <button
                      type="button"
                      className="min-h-9 rounded-lg border px-2.5 font-semibold"
                      onClick={() => void handleProcessPhotoFiles(retryPhotos)}
                    >
                      Retry ({retryPhotos.length})
                    </button>
                    <button type="button" className="min-h-9 px-2 underline" onClick={() => setRetryPhotos([])}>
                      Dismiss
                    </button>
                  </div>
                )}

                {photoBatchProgress && mediaUploading && (
                  <div role="status" className="rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] p-2.5 space-y-1.5">
                    <progress className="w-full h-1.5 accent-[#E96932]" value={photoBatchProgress.processed} max={photoBatchProgress.total} />
                    <p className="text-[11px]">
                      {photoBatchProgress.processed}/{photoBatchProgress.total} processed · {photoBatchProgress.staged} added
                    </p>
                  </div>
                )}

                {/* Existing Approved Project & Tower Photographs Available for Reuse */}
                {projectName.trim() && reusableProjectPhotos.length > 0 && (
                  <div className="rounded-lg border border-[#16A34A]/30 bg-[#F0FDF4]/60 dark:bg-[#11241A]/50 p-2.5 space-y-1.5">
                    <div className="text-[11px] font-semibold text-[#15803D] dark:text-[#4ADE80]">
                      Inheritable Approved Project Photos ({reusableProjectPhotos.length})
                    </div>
                    <div className="flex items-center gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                      {reusableProjectPhotos.map((rp) => (
                        <div
                          key={rp.id}
                          className="relative w-24 h-16 rounded-md overflow-hidden border border-[#DCD8D0] dark:border-[#2C343A] shrink-0 bg-[#121619]"
                        >
                          <img src={rp.url} alt={rp.category} className="w-full h-full object-cover" />
                          <span className="absolute bottom-0 inset-x-0 bg-black/75 text-white text-[9px] px-1 py-0.5 truncate">
                            {rp.category}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Fast 2-Column Mobile Photo Grid (1-Tap ★ Cover, ✕ Remove, Quick Category Pills) */}
                {mediaItems.length > 0 && !showDetailedMediaCards && (
                  <div className="space-y-2" aria-label="Staged property photos" role="group">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-xs font-bold">
                        {mediaItems.length}/{MAX_PROPERTY_PHOTOS} Photos · 1st / ★ is Cover
                      </h4>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                      {mediaItems.map((m, idx) => {
                        const isCover = Boolean(m.isCover || idx === 0);
                        const isPlan = /plan|document|brochure/i.test(m.category);
                        return (
                          <div
                            key={m.id}
                            className={`rounded-xl border overflow-hidden bg-[#F8F7F4] dark:bg-[#121619] flex flex-col ${
                              isCover
                                ? 'border-[#E96932] ring-1 ring-[#E96932]'
                                : 'border-[#DCD8D0] dark:border-[#2F373D]'
                            }`}
                          >
                            <div className="relative aspect-[16/10] bg-[#121619]">
                              <img
                                src={m.url}
                                alt={m.category}
                                className={`w-full h-full ${isPlan ? 'object-contain' : 'object-cover'}`}
                              />
                              <button
                                type="button"
                                onClick={() => setAsCover(idx)}
                                aria-pressed={isCover}
                                className={`absolute top-1.5 left-1.5 min-h-7 px-2 rounded-md text-[10px] font-bold transition-colors ${
                                  isCover
                                    ? 'bg-[#E96932] text-[#121619]'
                                    : 'bg-black/70 text-white hover:bg-black/85'
                                }`}
                              >
                                {isCover ? '★ Cover' : '★ Cover'}
                              </button>
                              <button
                                type="button"
                                aria-label={`Remove photo ${idx + 1}`}
                                onClick={() =>
                                  setMediaItems((prev) =>
                                    prev
                                      .filter((x) => x.id !== m.id)
                                      .map((item, i) => ({
                                        ...item,
                                        isCover: i === 0,
                                        displayOrder: i,
                                      }))
                                  )
                                }
                                className="absolute top-1.5 right-1.5 min-h-7 min-w-7 rounded-md bg-black/70 hover:bg-[#DC2626] text-white text-[11px] font-bold grid place-items-center"
                              >
                                ✕
                              </button>
                            </div>

                            <div className="p-1.5 flex flex-wrap gap-1">
                              {QUICK_PHOTO_CATEGORY_PILLS.map((pill) => {
                                const selected = m.category === pill.value;
                                return (
                                  <button
                                    key={pill.label}
                                    type="button"
                                    aria-pressed={selected}
                                    onClick={() =>
                                      setMediaItems((prev) =>
                                        prev.map((x) =>
                                          x.id === m.id ? { ...x, category: pill.value } : x
                                        )
                                      )
                                    }
                                    className={`min-h-6 px-1.5 rounded text-[10px] font-medium border ${
                                      selected
                                        ? 'border-[#E96932] bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]'
                                        : 'border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] text-[#525A5F] dark:text-[#A5AEB4]'
                                    }`}
                                  >
                                    {pill.label}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {mediaItems.length > 0 && showDetailedMediaCards && (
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
                        canApprove={canApprove}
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
                                patch.scope ??
                                (!canApprove && patch.category
                                  ? suggestScopeForCategory(nextCat)
                                  : x.scope);
                              return { ...x, ...patch, category: nextCat, scope: nextScope };
                            })
                          )
                        }
                        onReplaceFile={async (id, file) => {
                          try {
                            const compressed = await compressImageFileToDataUrl(file, 1920, 0.82);
                            setMediaItems((prev) =>
                              prev.map((x) =>
                                x.id === id
                                  ? {
                                      ...x,
                                      url: compressed.url,
                                      sizeBytes: compressed.sizeBytes,
                                      approvedForPublic: canApprove,
                                      approvalStatus: canApprove ? 'Approved' : 'Pending Review',
                                    }
                                  : x
                              )
                            );
                            notify(
                              canApprove ? 'Photo replaced & approved' : 'Photo replaced (queued)',
                              'success'
                            );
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
                )}

                {/* Collapsed Advanced Media Options */}
                <details className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-[#F8F7F4]/70 dark:bg-[#121619] p-3 space-y-3">
                  <summary className="cursor-pointer min-h-9 flex items-center justify-between text-xs font-semibold text-[#202629] dark:text-[#F5F5F2]">
                    <span>Advanced media options</span>
                    <span className="text-[11px] font-normal text-[#646D72] dark:text-[#9AA3A8]">
                      Scope ({defaultMediaScope}), Hosted URL, Video &amp; Maps
                    </span>
                  </summary>

                  <div className="space-y-3 pt-2 border-t border-[#ECE9E3] dark:border-[#232A30]">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block font-medium mb-1">Media Scope Assignment</label>
                        <Choices
                          compact
                          label="Photo scope"
                          options={['UNIT', 'TOWER', 'PROJECT']}
                          value={defaultMediaScope}
                          choose={(x) => setDefaultMediaScope(x as MediaScope)}
                        />
                      </div>

                      <div>
                        <label className="block font-medium mb-1">Add Hosted Photo URL</label>
                        <div className="flex gap-1.5">
                          <input
                            type="url"
                            placeholder="https://..."
                            value={photoUrlInput}
                            onChange={(e) => setPhotoUrlInput(e.target.value)}
                            className="min-w-0 flex-1 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] min-h-9 px-2.5 text-xs"
                          />
                          <button
                            type="button"
                            onClick={handleAddPhotoUrl}
                            className="shrink-0 min-h-9 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] font-semibold"
                          >
                            Add URL
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={watermarkEnabled}
                          onChange={(e) => setWatermarkEnabled(e.target.checked)}
                          className="accent-[#E96932]"
                        />
                        <span className="font-medium">Apply TLC Watermark</span>
                      </label>

                      {mediaItems.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setShowDetailedMediaCards((v) => !v)}
                          className="text-xs font-semibold text-[#B84514] dark:text-[#F48A5D] hover:underline"
                        >
                          {showDetailedMediaCards
                            ? 'Switch to compact 2-column grid'
                            : 'Edit captions / reorder in detailed cards'}
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="block font-medium mb-1">Google Maps Link</label>
                        <input
                          type="url"
                          placeholder="https://maps.google.com/..."
                          value={googleMapsUrl}
                          onChange={(e) => setGoogleMapsUrl(e.target.value)}
                          className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] min-h-9 px-2.5 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block font-medium mb-1">Walkthrough Video URL</label>
                        <input
                          type="url"
                          placeholder="YouTube / Drive link"
                          value={videoUrl}
                          onChange={(e) => setVideoUrl(e.target.value)}
                          className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] min-h-9 px-2.5 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block font-medium mb-1">PDF Brochure Reference</label>
                        <input
                          type="text"
                          placeholder="e.g. Brochure.pdf"
                          value={brochureName}
                          onChange={(e) => setBrochureName(e.target.value)}
                          className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] min-h-9 px-2.5 text-xs"
                        />
                      </div>
                    </div>
                  </div>
                </details>

                {activeFormTab !== 'all' && (
                  <div className="flex items-center justify-between pt-3 border-t border-[#F0EDE7] dark:border-[#232A30]">
                    <button
                      type="button"
                      onClick={() => jumpToFormTab('pricing')}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] px-3 text-xs font-semibold"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>Back: 2. Specs</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => jumpToFormTab('contacts')}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[#202629] dark:bg-[#F5F5F2] px-3.5 text-xs font-semibold text-white dark:text-[#121619]"
                    >
                      <span>Next: 4. Contact</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </section>
            )}

            {/* TAB 4: CONTACTS — SINGLE INTERNAL VAULT CARD */}
            {(activeFormTab === 'contacts' || activeFormTab === 'all') && (
              <section
                id="tlc-upload-source"
                className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3.5 sm:p-5 scroll-mt-24 space-y-4 text-xs"
              >
                <div className="pb-2 border-b border-[#F0EDE7] dark:border-[#232A30] flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold">
                      🔒 Internal Source Contact (Excluded from Public &amp; WhatsApp Shares)
                    </h3>
                    <p className="text-[#646D72] dark:text-[#9AA3A8]">
                      Stored in TLC private vault only — never shown on public pages or shared links
                    </p>
                  </div>
                  {isContactPickerSupported() && (
                    <button
                      type="button"
                      onClick={async () => {
                        const picked = await pickSinglePhoneContact();
                        if (!picked) return;
                        if (picked.name) {
                          setOwnerName(picked.name);
                          if (canApprove && /broker|cp/i.test(source)) {
                            setBrokerName(picked.name);
                          }
                        }
                        if (picked.phone) {
                          setOwnerPhone(picked.phone);
                          if (canApprove && /broker|cp/i.test(source)) {
                            setBrokerPhone(picked.phone);
                          }
                        }
                        if (picked.email) {
                          setRemarks((prev) => {
                            const emailLine = `Email: ${picked.email}`;
                            if (!prev.trim()) return emailLine;
                            if (prev.toLowerCase().includes(picked.email!.toLowerCase())) return prev;
                            return `${prev.trim()}\n${emailLine}`;
                          });
                        }
                      }}
                      className="h-10 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] text-xs font-semibold text-[#202629] dark:text-[#F5F5F2] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                    >
                      <span aria-hidden="true">📱</span>
                      <span>Pick from Contacts</span>
                    </button>
                  )}
                </div>

                <div>
                  <label className="block font-medium mb-1.5">Source Type</label>
                  <Choices
                    compact
                    label="Listing source"
                    options={['Direct Owner', 'Broker / CP', 'Developer', 'Field Visit']}
                    value={
                      /broker|cp/i.test(source)
                        ? 'Broker / CP'
                        : /developer/i.test(source)
                          ? 'Developer'
                          : /field/i.test(source)
                            ? 'Field Visit'
                            : 'Direct Owner'
                    }
                    choose={(nextSource) => {
                      setSource(nextSource);
                      if (canApprove) {
                        if (nextSource === 'Broker / CP') {
                          setBrokerName(ownerName);
                          setBrokerPhone(ownerPhone);
                        } else {
                          setBrokerName('');
                          setBrokerPhone('');
                        }
                      }
                    }}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-medium mb-1">Contact Name *</label>
                    <input
                      type="text"
                      placeholder="Owner / CP / Rep name"
                      value={ownerName}
                      onChange={(e) => {
                        const val = e.target.value;
                        setOwnerName(val);
                        if (canApprove && /broker|cp/i.test(source)) {
                          setBrokerName(val);
                        }
                      }}
                      className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm focus-visible:outline-2 focus-visible:outline-[#E96932]"
                    />
                  </div>

                  <div>
                    <label className="block font-medium mb-1">10-Digit Mobile *</label>
                    <input
                      type="tel"
                      inputMode="numeric"
                      placeholder="9822012345 (auto-strips +91)"
                      value={ownerPhone}
                      onChange={(e) => {
                        const clean = normalizeTenDigitMobile(e.target.value);
                        setOwnerPhone(clean);
                        if (canApprove && /broker|cp/i.test(source)) {
                          setBrokerPhone(clean);
                        }
                      }}
                      onPaste={(e) => {
                        const pasted = e.clipboardData?.getData('text');
                        if (pasted) {
                          e.preventDefault();
                          const clean = normalizeTenDigitMobile(pasted);
                          setOwnerPhone(clean);
                          if (canApprove && /broker|cp/i.test(source)) {
                            setBrokerPhone(clean);
                          }
                        }
                      }}
                      className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm focus-visible:outline-2 focus-visible:outline-[#E96932] font-mono-num"
                    />
                  </div>

                  <div>
                    <label className="block font-medium mb-1">Unit / Office No.</label>
                    <input
                      type="text"
                      placeholder="Confidential unit / office no."
                      value={unitNumber}
                      onChange={(e) => setUnitNumber(e.target.value)}
                      className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm focus-visible:outline-2 focus-visible:outline-[#E96932]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-medium mb-1">Internal Remarks</label>
                  <textarea
                    rows={2}
                    placeholder="Key handover, brokerage terms, negotiation notes (internal only)..."
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm focus-visible:outline-2 focus-visible:outline-[#E96932]"
                  />
                </div>

                {/* Optional Dual Lease+Sale Offer & Generated Copy */}
                {!isResi &&
                  (editingId || (picked && kindPicked)) &&
                  (CANONICAL_PUNE_LOCATIONS as readonly string[]).includes(location) &&
                  (carpetNum > 0 || (buaNum ?? 0) > 0) && (
                    <ListingText
                      key={JSON.stringify([activeAccount.id, getSessionGeneration(), propertyCode, editingId])}
                      generated={listingCopy(
                        propertyType,
                        transaction,
                        location,
                        projects.find(
                          (p) =>
                            p.id === selectedProjectId &&
                            eligibleForIntake(p) &&
                            p.locality === location &&
                            p.officialName === projectName
                        )?.officialName || '',
                        carpetNum || (buaNum ?? 0),
                        buaNum || 0
                      )}
                    />
                  )}

                {!editingId && tab !== InventoryTab.PRE_LEASED && picked && kindPicked && (
                  <details className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] p-3 space-y-2.5">
                    <summary className="cursor-pointer min-h-9 flex items-center justify-between font-semibold">
                      <span>Also available for {isRental ? 'Sale' : 'Lease'}? (Optional dual listing)</span>
                    </summary>
                    <div className="space-y-2.5 pt-2">
                      <Choices
                        compact
                        label="Create a second listing"
                        options={['Yes', 'No']}
                        value={offer}
                        choose={(x) => {
                          setOffer(x);
                          setPreview(false);
                          if (x === 'No') setTerms({});
                        }}
                      />
                      {paired && (
                        <>
                          <label className="block">
                            {isRental ? 'Expected selling price' : 'Monthly rent'} (₹) *
                            <input
                              inputMode="numeric"
                              className="mt-1 block min-h-10 w-full rounded-lg border bg-transparent px-3 text-base sm:text-xs font-mono-num"
                              value={terms.amount || ''}
                              onChange={(e) => {
                                const val = e.target.value.replace(/,/g, '');
                                if (/^\d{0,15}$/.test(val)) term('amount', val);
                              }}
                            />
                          </label>
                          {secondAmount > 0 && (
                            <p className="font-semibold text-[#B84514] dark:text-[#F48A5D]">
                              {formatIndianCurrency(secondAmount, !isRental)}
                              {buaNum && buaNum > 0
                                ? ' · ₹' +
                                  (secondAmount / buaNum).toLocaleString('en-IN', {
                                    maximumFractionDigits: 0,
                                  }) +
                                  ' / sq.ft. Built-up'
                                : ''}
                            </p>
                          )}
                        </>
                      )}
                    </div>
                  </details>
                )}

                {editingId && originalEdit && (
                  <div className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-[#F8F7F4] dark:bg-[#121619] p-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <strong className="text-[#202629] dark:text-[#F5F5F2]">Governance &amp; Archive</strong>
                      <p className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                        {originalEdit.propertyCode} · {originalEdit.approvalStatus || originalEdit.verificationStatus} · {originalEdit.archiveStatus}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={archiveUpdating || saving || loadingEdit}
                      onClick={handleArchiveToggle}
                      className="min-h-9 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] text-xs font-semibold disabled:opacity-50"
                    >
                      {archiveUpdating
                        ? 'Updating…'
                        : originalEdit.archiveStatus === ArchiveStatus.ARCHIVED
                          ? 'Restore Listing'
                          : 'Archive Listing'}
                    </button>
                  </div>
                )}

                {activeFormTab !== 'all' && (
                  <div className="flex items-center justify-between pt-3 border-t border-[#F0EDE7] dark:border-[#232A30]">
                    <button
                      type="button"
                      onClick={() => jumpToFormTab('photos')}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] px-3 text-xs font-semibold"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>Back: 3. Photos</span>
                    </button>
                  </div>
                )}
              </section>
            )}
          </div>

          {/* ONE Slim Sticky Bottom Footer with Clickable Missing-Field Jump Pills */}
          <div
            role="region"
            aria-label="Sticky listing actions"
            className="fixed sm:sticky inset-x-2 sm:inset-x-auto bottom-[calc(4.25rem+env(safe-area-inset-bottom,0px))] lg:bottom-3 z-30 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-white/95 dark:bg-[#171C20]/95 backdrop-blur px-3 py-2 shadow-lg space-y-1.5 text-xs"
          >
            {result && (
              <p role="status" className="text-xs font-semibold text-[#15803D] dark:text-[#86EFAC]">
                {result}
              </p>
            )}

            {missingForLive.length > 0 && (
              <div className="flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden pb-0.5">
                <span className="shrink-0 text-[11px] font-semibold text-[#B45309] dark:text-[#FCD34D]">
                  Missing:
                </span>
                {missingForLive.map((m) => {
                  const targetTab = resolveMissingItemTab(m);
                  const shortLabel = m.includes('approved property photo') ? 'Photos' : m;
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() => jumpToFormTab(targetTab)}
                      className="shrink-0 min-h-7 rounded-full border border-[#F59E0B]/50 bg-[#FFFBEB] dark:bg-[#282112] px-2.5 text-[11px] font-semibold text-[#B45309] dark:text-[#FCD34D] hover:border-[#E96932]"
                    >
                      {shortLabel} →
                    </button>
                  );
                })}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0 text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                <strong className="font-mono-num text-[#202629] dark:text-[#F5F5F2]">
                  {sevenPointCompleted}/7 ready
                </strong>
                {amountNum > 0 && (
                  <span className="hidden sm:inline font-mono-num text-[#B84514] dark:text-[#F48A5D] font-semibold">
                    · {formatIndianCurrency(amountNum, isRental)}
                  </span>
                )}
                {(saving || loadingEdit) && (
                  <span role="status" className="font-semibold text-[#E96932]">
                    · {saving ? 'Saving…' : 'Loading…'}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5 ml-auto">
                <button
                  type="button"
                  disabled={paired || saving || loadingEdit || mediaUploading || exactCodeConflict}
                  onClick={() => saveListing('draft')}
                  className="min-h-10 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] text-xs font-semibold text-[#202629] dark:text-[#F5F5F2] disabled:opacity-50"
                >
                  Save Draft
                </button>
                {(!canApprove || paired) && (
                  <button
                    type="button"
                    disabled={saving || loadingEdit || mediaUploading || hasUnacknowledgedDuplicate}
                    onClick={() => saveListing('review')}
                    className="min-h-10 px-3.5 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-bold disabled:opacity-50"
                  >
                    {paired ? 'Submit 2 Listings' : editingId ? 'Save Changes' : 'Submit'}
                  </button>
                )}
                {canApprove && !paired && (
                  <>
                    <button
                      type="button"
                      disabled={saving || loadingEdit || mediaUploading || hasUnacknowledgedDuplicate}
                      onClick={() => saveListing('review')}
                      className="min-h-10 px-3 rounded-lg border border-[#E96932] text-[#B84514] dark:text-[#F48A5D] text-xs font-semibold disabled:opacity-50"
                    >
                      {editingId ? 'Save Review' : 'Queue Review'}
                    </button>
                    <button
                      type="button"
                      disabled={
                        saving ||
                        loadingEdit ||
                        mediaUploading ||
                        hasUnacknowledgedDuplicate ||
                        missingForLive.length > 0
                      }
                      onClick={() => saveListing('publish')}
                      className="min-h-10 px-4 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-bold disabled:opacity-50"
                    >
                      {editingId ? 'Update & Publish' : 'Publish Live'}
                    </button>
                  </>
                )}
              </div>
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

