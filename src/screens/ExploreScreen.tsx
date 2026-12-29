import { apiRequest } from '../lib/apiClient';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { applyPageSeoMeta } from '../utils/seoMeta';
import { CascadingSearchBar } from '../components/CascadingSearchBar';
import { RevealOnScroll, Tilt3DCard } from '../components/ui/MotionPrimitives';
import { PropertyCompareDrawer } from '../components/PropertyCompareDrawer';
import { RequirementMatcherModal } from '../components/RequirementMatcherModal';
import { saveShortlistIds } from '../utils/propertyShortlist';
import {
  type CascadingFilterState,
  classifyItemPropertyType,
  classifyItemTransactionType,
  hasActiveCascadingFilters,
  normalizePuneLocality,
  parseCascadingFiltersFromQuery,
  serializeCascadingFiltersToQuery,
} from '../utils/cascadingSearchFilters';
import {
  Filter,
  Building2,
  Store,
  ShoppingBag,
  LayoutGrid,
  List,
  Map as MapIcon,
  Bookmark,
  Camera,
  Pencil,
  Phone,
  RotateCcw,
  Search,
  Sparkles,
} from 'lucide-react';
import { PuneCommercialMapView } from '../components/PuneCommercialMapView';
import { buildVaultSafeMapPins } from '../utils/puneMapCoords';
import {
  buildOwnerReverifyWhatsAppUrl,
  evaluateListingFreshness,
} from '../utils/listingFreshness';
import { ShortlistFloatingBar } from '../components/ShortlistFloatingBar';
import {
  ArchiveStatus,
  AreaRateBasis,
  AvailabilityStatus,
  FurnishingType,
  InventoryTab,
  PropertyItem,
  VerificationStatus,
  UserRole,
} from '../types/tlc';
import {
  calculateGrossYield,
  calculateRateForBasis,
  formatIndianCurrency,
  formatNumber,
  formatRateForBasis,
  isClosedOrArchived,
  isRentalTab,
  primaryAmountForProperty,
} from '../utils/calculations';
import { countUnitPhotos } from '../utils/missingPhotos';
import { isPricePrivate } from '../utils/publicPrice';
import { canAccessReverificationInventory } from '../utils/permissions';
import {
  AREA_PRESETS,
  CANONICAL_PUNE_LOCATIONS,
  LEASE_BUDGET_PRESETS,
  SALE_BUDGET_PRESETS,
  classifyLocationMatch,
  canonicalizeLocation,
} from '../utils/matching';
import { buildPublicSearchIndex, discoveryRows, isPublicDiscoveryRowForView, scorePublicSearchIndex, publicSearchSuggestions } from '../utils/publicPropertySearch';
import { normalizeProjectKey } from '../utils/projectMedia';
import { parseCommercialSeoPath } from '../utils/publicSearchUrl';
import { usePublicSearchUrl } from '../utils/usePublicSearchUrl';
import {
  buildDirectorySeoPath,
  DIRECTORY_LOCATION_LABELS,
  normalizeLocationSeoSlug,
  parseDirectorySeoPath,
  SEO_CANONICAL_ORIGIN,
  type DirectoryCategorySlug,
} from '../utils/seoUrls';
import { selectPublicShortlist } from '../utils/publicShortlist';
import { GeographicDiscovery } from '../components/GeographicDiscovery';
import { PublicRequirementRecommendations } from '../components/PublicRequirementRecommendations';
import { PublicPagination } from '../components/PublicPagination';
import { PUBLIC_PAGE_SIZE, searchPageScope, sortPublicResults } from '../utils/publicPagination';
import { useBoundedPage } from '../utils/useBoundedPage';
import { uniqueShortlistInventory } from '../utils/publicShortlist';
import { useTlcStore } from '../store/useTlcStore';
import { SegmentedButtons } from '../components/ui/MobileFormControls';
import { COMPARISON_LIMIT } from '../utils/propertyComparison';
import { PropertyCard } from '../components/PropertyCard';
import { AdminCard } from '../components/AdminCard';
import { WhatsAppIcon } from '../components/WhatsAppIcon';
import { isWaDumpVisible } from '../utils/waDumpSimple';

interface ExploreScreenProps {
  onOpenProperty: (p: PropertyItem) => void;
  onShareProperties: (list: PropertyItem[]) => void;
}

const RECENT_SEARCH_KEY = 'tlc.explore.recentQueries';
const MAX_RECENT_QUERIES = 5;

function isSafeRecentQuery(raw: string): boolean {
  const q = raw.trim();
  if (q.length < 2 || q.length > 80) return false;
  if (/[\w.+-]+@[\w.-]+\.[a-z]{2,}/i.test(q)) return false;
  if (/(?:\+?91[\s-]*)?[6-9](?:[\s-]*\d){9}(?!\d)/.test(q)) return false;
  return true;
}

function loadRecentQueries(): string[] {
  try {
    const raw = window.localStorage.getItem(RECENT_SEARCH_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is string => typeof item === 'string' && isSafeRecentQuery(item))
      .slice(0, MAX_RECENT_QUERIES);
  } catch {
    return [];
  }
}

function saveRecentQueries(list: string[]) {
  try {
    window.localStorage.setItem(RECENT_SEARCH_KEY, JSON.stringify(list.slice(0, MAX_RECENT_QUERIES)));
  } catch {
    /* Storage unavailable */
  }
}

export const ExploreScreen: React.FC<ExploreScreenProps> = ({
  onOpenProperty,
  onShareProperties,
}) => {
  const {
    properties,
    projects,
    filter,
    setFilter,
    resetFilter,
    compareIds,
    toggleCompare,
    clearCompare,
    shortlistIds,
    toggleShortlist,
    clearShortlist,
    toggleFavorite,
    canRevealPhones,
    startUploadProperty,
    setRoute,
    openPropertyPage,
    activeAccount,
    isStaffSession,
    portalView,
    inventoryLoadError,
    refreshLiveWorkspace,
  } = useTlcStore();


  const initialDirectory = useMemo(
    () => (typeof window !== 'undefined' ? parseDirectorySeoPath(window.location.pathname) : null),
    []
  );
  const seoPreset = useMemo(
    () => (typeof window !== 'undefined' ? parseCommercialSeoPath(window.location.pathname) : null),
    []
  );

  const [filtersExpanded, setFiltersExpanded] = useState(false);
  const [matcherOpen, setMatcherOpen] = useState(false);
  const [publicationFilter, setPublicationFilter] = useState<'All' | 'Published' | 'Draft'>('All');
  const [missingUnitPhotosOnly, setMissingUnitPhotosOnly] = useState(false);
  const [publicType, setPublicType] = useState<string>(
    () => initialDirectory?.propertyTypeFilter ?? seoPreset?.propertyType ?? 'All'
  );
  const [staffType, setStaffType] = useState('All');
  const [txMode, setTxMode] = useState<'All' | 'Lease' | 'Sale' | 'Pre-Leased'>(
    () => initialDirectory?.transactionFilter ?? seoPreset?.transaction ?? 'All'
  );
  const [selectedProject, setSelectedProject] = useState('All');
  const [maxBuiltUpPsf, setMaxBuiltUpPsf] = useState<number | null>(null);
  const [buildingGradeFilter, setBuildingGradeFilter] = useState('All');
  const [minWorkstations, setMinWorkstations] = useState<number | null>(null);
  const [minYieldPercent, setMinYieldPercent] = useState<number | null>(null);
  const [availabilityMode, setAvailabilityMode] = useState<'All' | 'AvailableOnly' | 'NegotiationOrHold'>('All');
  const [minFrontageFt, setMinFrontageFt] = useState<number | null>(null);
  const [minCeilingHeightFt, setMinCeilingHeightFt] = useState<number | null>(null);
  const [minPowerLoadKw, setMinPowerLoadKw] = useState<number | null>(null);
  const [parkingOnly, setParkingOnly] = useState(false);
  const [recentQueries, setRecentQueries] = useState<string[]>(() =>
    typeof window !== 'undefined' ? loadRecentQueries() : []
  );
  const [cascadingFilters, setCascadingFilters] = useState<CascadingFilterState>(() =>
    typeof window !== 'undefined'
      ? parseCascadingFiltersFromQuery(window.location.search)
      : { propertyType: 'All', transactionType: 'All', locality: 'All', furnishing: 'All' }
  );

  const isStaff = isStaffSession && portalView === 'admin';
  const includeLandOrPlot = !isStaff && publicType === 'Land / Plot';
  const hydratedSeoRef = useRef(false);
  useEffect(() => {
    if (isStaff || !seoPreset || hydratedSeoRef.current) return;
    hydratedSeoRef.current = true;
    setFilter((f) => ({
      ...f,
      portfolio: 'Commercial',
      tab: seoPreset.transaction === 'Pre-Leased' ? InventoryTab.PRE_LEASED : 'All',
      locations: [seoPreset.location],
    }));
  }, [isStaff, seoPreset, setFilter]);
  const selectedType = isStaff ? staffType : publicType;

  useEffect(() => {
    if (isStaff || typeof window === 'undefined') return;
    const syncDirectoryFromPath = () => {
      const dir = parseDirectorySeoPath(window.location.pathname);
      if (dir) {
        setPublicType(dir.propertyTypeFilter);
        setTxMode(dir.transactionFilter);
        return;
      }
      const seo = parseCommercialSeoPath(window.location.pathname);
      if (seo) {
        setPublicType(seo.propertyType);
        setTxMode(seo.transaction);
      }
    };
    window.addEventListener('popstate', syncDirectoryFromPath);
    return () => window.removeEventListener('popstate', syncDirectoryFromPath);
  }, [isStaff]);

  const rawShareSearchUrl = usePublicSearchUrl({isStaff,filter,propertyType:publicType,transaction:txMode,setFilter,setPropertyType:setPublicType,setTransaction:setTxMode});
  const shareSearchUrl = useMemo(() => {
    if (isStaff) return '';
    const hasAdvancedBounds =
      filter.minAreaSqFt !== null ||
      filter.maxAreaSqFt !== null ||
      filter.minBudget !== null ||
      filter.maxBudget !== null ||
      filter.furnishing !== 'All' ||
      filter.locations.length > 1 ||
      selectedProject !== 'All' ||
      maxBuiltUpPsf !== null ||
      buildingGradeFilter !== 'All' ||
      minWorkstations !== null ||
      minYieldPercent !== null ||
      availabilityMode !== 'All' ||
      minFrontageFt !== null ||
      minCeilingHeightFt !== null ||
      minPowerLoadKw !== null ||
      parkingOnly;
    if (!hasAdvancedBounds) {
      const locSlug = filter.locations.length === 1 ? normalizeLocationSeoSlug(filter.locations[0], 'pune') : 'pune';
      if (DIRECTORY_LOCATION_LABELS[locSlug]) {
        const isPreLeased = txMode === 'Pre-Leased' || filter.tab === InventoryTab.PRE_LEASED;
        let cat: DirectoryCategorySlug | null = null;
        if (isPreLeased && publicType === 'All') {
          cat = 'pre-leased-properties';
        } else if (!isPreLeased && (txMode === 'Lease' || txMode === 'Sale')) {
          const suffix = txMode === 'Lease' ? 'for-lease' : 'for-sale';
          if (publicType === 'Office') cat = `office-${suffix}`;
          else if (publicType === 'Showroom') cat = `showroom-${suffix}`;
          else if (publicType === 'Shop') cat = `retail-shop-${suffix}`;
        }
        if (cat) {
          return `${SEO_CANONICAL_ORIGIN}${buildDirectorySeoPath(cat, locSlug)}`;
        }
      }
    }
    return rawShareSearchUrl;
  }, [isStaff, filter, publicType, txMode, rawShareSearchUrl, selectedProject, maxBuiltUpPsf, buildingGradeFilter, minWorkstations, minYieldPercent, availabilityMode, minFrontageFt, minCeilingHeightFt, minPowerLoadKw, parkingOnly]);
  const [showSearchLink,setShowSearchLink]=useState(false);
  const [searchLinkStatus,setSearchLinkStatus]=useState('');
  const copySearchLink=async()=>{
    setShowSearchLink(true);
    try{await navigator.clipboard.writeText(shareSearchUrl);setSearchLinkStatus('Filter link copied.');}
    catch{setSearchLinkStatus('Select and copy the filter link below.');}
  };
  const scopedProperties = useMemo(() => {
    const rows = discoveryRows(properties, isStaff);
    if (isStaff) return rows;
    const publicRows = new Set(
      includeLandOrPlot
        ? properties.filter((p) => isPublicDiscoveryRowForView(p, { includeLandOrPlot }))
        : rows
    );
    return uniqueShortlistInventory(properties).filter((p) => publicRows.has(p));
  }, [properties, isStaff, includeLandOrPlot]);
  const projectFilterOptions = useMemo(() => {
    const set = new Set<string>();
    for (const p of scopedProperties) {
      const name = p.projectName?.trim();
      if (name) set.add(name);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [scopedProperties]);
  const gradeFilterOptions = useMemo(() => {
    const set = new Set<string>();
    for (const p of scopedProperties) {
      const grade = p.buildingGrade?.trim();
      if (grade) set.add(grade);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [scopedProperties]);
  useEffect(() => {
    if (isStaff) return;
    const trimmed = filter.query.trim();
    if (!isSafeRecentQuery(trimmed)) return;
    const timer = window.setTimeout(() => {
      setRecentQueries((prev) => {
        const next = [trimmed, ...prev.filter((item) => item.toLowerCase() !== trimmed.toLowerCase())].slice(0, MAX_RECENT_QUERIES);
        saveRecentQueries(next);
        return next;
      });
    }, 800);
    return () => window.clearTimeout(timer);
  }, [filter.query, isStaff]);
  const publicSearchIndex = useMemo(() => isStaff ? [] : buildPublicSearchIndex(scopedProperties, canonicalizeLocation, normalizeProjectKey, { includeLandOrPlot }), [scopedProperties, isStaff, includeLandOrPlot]);
  const publicScores = useMemo(() => scorePublicSearchIndex(filter.query, publicSearchIndex), [publicSearchIndex, filter.query]);
  const [dismissedSuggestionQuery, setDismissedSuggestionQuery] = useState<string | null>(null);
  const suggestions = useMemo(() => isStaff || dismissedSuggestionQuery === filter.query ? [] : publicSearchSuggestions(filter.query, publicSearchIndex, canonicalizeLocation, { includeLandOrPlot }), [isStaff, dismissedSuggestionQuery, filter.query, publicSearchIndex, includeLandOrPlot]);
  type ExploreView = 'grid' | 'table' | 'geography' | 'requirements';
  const viewPreferenceKey = isStaff ? 'tlc.explore.admin.view' : 'tlc.explore.public.view';
  const [viewPreferences, setViewPreferences] = useState<Record<string, ExploreView>>(() => {
    const preferences: Record<string, ExploreView> = {};
    try {
      for (const key of ['tlc.explore.admin.view', 'tlc.explore.public.view']) {
        const saved = window.localStorage.getItem(key);
        if (saved === 'grid' || saved === 'table' || (saved === 'geography' && key === 'tlc.explore.public.view')) preferences[key] = saved;
      }
    } catch { /* Storage can be unavailable in private browsing. */ }
    return preferences;
  });
  const storedView = viewPreferences[viewPreferenceKey];
  const viewMode = isStaff && (storedView === 'geography' || storedView === 'requirements') ? 'table' : storedView ?? (isStaff ? 'table' : 'grid');
  const setViewMode = (mode: ExploreView) => {
    if (isStaff && (mode === 'geography' || mode === 'requirements')) return;
    setViewPreferences(previous => ({ ...previous, [viewPreferenceKey]: mode }));
    try { if (mode !== 'requirements') window.localStorage.setItem(viewPreferenceKey, mode); } catch { /* Keep in-memory preference. */ }
  };
  const [displayLayout, setDisplayLayout] = useState<'list' | 'map'>('list');
  const [staleOnly, setStaleOnly] = useState(false);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const handleMarkStillAvailable = async (p: PropertyItem) => {
    setVerifyingId(p.id);
    try {
      await apiRequest(`/api/properties/${encodeURIComponent(p.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          availabilityStatus: AvailabilityStatus.AVAILABLE,
          updatedAt: new Date().toISOString(),
        }),
      });
      await refreshLiveWorkspace(false);
    } catch {
      /* keep UI stable */
    } finally {
      setVerifyingId(null);
    }
  };
  useEffect(() => { if (!isStaff && filter.tab === InventoryTab.PRE_LEASED) setTxMode('All'); }, [isStaff, filter.tab]);
  const canSeeReverification = canAccessReverificationInventory(activeAccount.role);

  const canSearchPrivate = isStaff && activeAccount.role === UserRole.SUPER_ADMIN && activeAccount.status === 'Active';
  const showOwner = canSearchPrivate && canRevealPhones;
  const [privateRow, setPrivateRow] = useState<string | null>(null);
  useEffect(() => { setPrivateRow(null); }, [activeAccount.id, showOwner]);
  const searchQuery = filter.query.trim();
  const [privateSearch, setPrivateSearch] = useState<{ accountId: string; query: string; ids: Set<string>; failed: boolean }>();
  const privateResult = canSearchPrivate && privateSearch?.accountId === activeAccount.id && privateSearch.query === searchQuery ? privateSearch : undefined;
  useEffect(() => {
    setPrivateSearch(undefined);
    if (!canSearchPrivate || !searchQuery) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      const response = await apiRequest<{ ids: string[] }>('/api/admin/property-search', {
        method: 'POST',
        body: JSON.stringify({ query: searchQuery }),
        signal: controller.signal,
      });
      if (!controller.signal.aborted) {
        setPrivateSearch({ accountId: activeAccount.id, query: searchQuery, ids: new Set(response.ok ? response.data?.ids : []), failed: !response.ok });
      }
    }, 250);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [canSearchPrivate, searchQuery, activeAccount.id]);

  const filteredProperties = useMemo(() => {
    const q = filter.query.trim().toLowerCase();
    const toleranceFactor = 1 + filter.tolerancePercent / 100;

    const list = scopedProperties.filter((p) => {
      if (isStaff && filter.verificationFilter === 'Archive') {
        if (!isClosedOrArchived(p)) return false;
      } else {
        // Never display Sold, Leased, Withdrawn, Not Available, or Archived properties as available inventory
        if (p.archiveStatus === ArchiveStatus.ARCHIVED || isClosedOrArchived(p)) return false;
        const approvedWhatsApp = /^WA-/i.test(p.propertyCode) && p.approvalStatus === 'Approved' && p.availabilityStatus === AvailabilityStatus.AVAILABLE && !p.sourceMissingFromMasterSheet;
        if ((!isStaff || !canSeeReverification) && p.verificationStatus !== VerificationStatus.VERIFIED && !approvedWhatsApp) {
          return false;
        }
        if (
          isStaff && filter.verificationFilter === 'Verified' &&
          p.verificationStatus !== VerificationStatus.VERIFIED
        ) {
          return false;
        }
        if (
          isStaff && filter.verificationFilter === 'Pending' &&
          p.verificationStatus !== VerificationStatus.PENDING
        ) {
          return false;
        }
      }

      if (isStaff && filter.portfolio !== 'All' && p.portfolio !== filter.portfolio) return false;
      if (isStaff && publicationFilter === 'Published') {
        const isLivePublic =
          p.archiveStatus !== ArchiveStatus.ARCHIVED &&
          !isClosedOrArchived(p) &&
          p.verificationStatus === VerificationStatus.VERIFIED &&
          p.approvalStatus !== 'Draft' &&
          p.approvalStatus !== 'Rejected' &&
          p.availabilityStatus === AvailabilityStatus.AVAILABLE &&
          !p.sourceMissingFromMasterSheet;
        if (!isLivePublic) return false;
      }
      if (isStaff && publicationFilter === 'Draft' && p.approvalStatus !== 'Draft') return false;
      if (isStaff && missingUnitPhotosOnly && countUnitPhotos(p) > 0) return false;
      if (selectedType !== 'All') {
        const pt = `${p.propertyType || p.tab} ${p.subType || ''}`.toLowerCase();
        if (selectedType === 'Office' && !/office|co.?work|managed workspace/.test(pt)) return false;
        if (selectedType === 'Coworking / Flex' && !/cowork|co.?work|managed\s*(?:office|workspace)|flex/.test(pt)) return false;
        if (selectedType === 'Shop' && (!/shop|retail/.test(pt) || /showroom/.test(pt))) return false;
        if (selectedType === 'Showroom' && !/showroom/.test(pt)) return false;
        if (selectedType === 'Commercial Building' && !/building|\bbts\b/.test(pt)) return false;
        if (selectedType === 'Land / Plot' && !/land|plot/.test(pt)) return false;
        if (selectedType === 'Warehouse' && !/warehouse|industrial|godown|logistics/.test(pt)) return false;
        if (selectedType === 'Industrial' && !/industrial|factory|manufacturing|gala|shed/.test(pt)) return false;
        if (selectedType === 'Hospitality' && !/hospitality|hotel|resort/.test(pt)) return false;
        if (selectedType === 'Food & Beverage' && !/food|beverage|f&b|restaurant|cafe/.test(pt)) return false;
        if (selectedType === 'Healthcare' && !/healthcare|wellness|clinic|hospital/.test(pt)) return false;
        if (selectedType === 'Education' && !/education|institutional|school|college/.test(pt)) return false;
      }
      if (filter.tab !== 'All' && p.tab !== filter.tab) return false;

      if (txMode === 'Lease' && !isRentalTab(p.tab)) return false;
      if (txMode === 'Sale' && (isRentalTab(p.tab) || p.tab === InventoryTab.PRE_LEASED)) {
        return false;
      }
      if (txMode === 'Pre-Leased' && p.tab !== InventoryTab.PRE_LEASED) return false;

      if (filter.furnishing !== 'All' && (filter.furnishing === FurnishingType.FURNISHED ? !['furnished','fully furnished','plug & play','plug and play'].includes((p.furnishing || '').toLowerCase()) : p.furnishing !== filter.furnishing)) return false;
      if (filter.availability !== 'All' && p.availabilityStatus !== filter.availability) return false;
      if (!isStaff) {
        if (availabilityMode === 'AvailableOnly' && p.availabilityStatus !== AvailabilityStatus.AVAILABLE) return false;
        if (
          availabilityMode === 'NegotiationOrHold' &&
          p.availabilityStatus !== AvailabilityStatus.ON_HOLD &&
          p.availabilityStatus !== AvailabilityStatus.UNDER_NEGOTIATION
        ) {
          return false;
        }
        if (selectedProject !== 'All' && p.projectName.trim() !== selectedProject) return false;
        if (buildingGradeFilter !== 'All' && (p.buildingGrade || '').trim() !== buildingGradeFilter) return false;
        if (minWorkstations != null && (!Number.isFinite(p.workstations) || (p.workstations ?? 0) < minWorkstations)) {
          return false;
        }
        if (maxBuiltUpPsf != null) {
          if (isPricePrivate(p)) return false;
          const psf = calculateRateForBasis(p, AreaRateBasis.BUILT_UP);
          if (psf == null || !Number.isFinite(psf) || psf <= 0 || psf > maxBuiltUpPsf) return false;
        }
        if (minYieldPercent != null) {
          if (isPricePrivate(p) || p.tab !== InventoryTab.PRE_LEASED) return false;
          const yieldVal =
            p.rent && p.priceSale
              ? calculateGrossYield(p.rent, p.priceSale)
              : p.roiPercent;
          if (yieldVal == null || !Number.isFinite(yieldVal) || yieldVal < minYieldPercent) {
            return false;
          }
        }
        if (minFrontageFt != null && (!Number.isFinite(p.frontageFt) || (p.frontageFt ?? 0) < minFrontageFt)) {
          return false;
        }
        if (minCeilingHeightFt != null && (!Number.isFinite(p.ceilingHeightFt) || (p.ceilingHeightFt ?? 0) < minCeilingHeightFt)) {
          return false;
        }
        if (minPowerLoadKw != null && (!Number.isFinite(p.powerLoadKw) || (p.powerLoadKw ?? 0) < minPowerLoadKw)) {
          return false;
        }
        if (parkingOnly) {
          const park = (p.parking || '').trim().toLowerCase();
          if (!park || /^(?:-|no|none|nil|n\/?a)$/i.test(park)) return false;
        }
      }

      if (filter.locations.length > 0) {
        const locType = classifyLocationMatch(
          p.location,
          filter.locations,
          filter.includeNearby
        );
        if (locType === 'OTHER' || locType === 'MISSING') return false;
      }

      const builtUpArea = p.builtUpAreaSqFt ?? 0;
      if ((filter.minAreaSqFt != null || filter.maxAreaSqFt != null) && (!Number.isFinite(builtUpArea) || builtUpArea <= 0)) return false;
      if (filter.minAreaSqFt != null && builtUpArea < filter.minAreaSqFt) return false;
      if (filter.maxAreaSqFt != null && builtUpArea > filter.maxAreaSqFt * toleranceFactor) {
        return false;
      }

      const amt = primaryAmountForProperty(p);
      // Missing asking amounts must not be represented as within a public budget.
      if (!isStaff && (filter.minBudget != null || filter.maxBudget != null) && amt <= 0) return false;
      if (filter.minBudget != null && amt > 0 && amt < filter.minBudget) return false;
      if (filter.maxBudget != null && amt > 0 && amt > filter.maxBudget * toleranceFactor) {
        return false;
      }

      if (q && !isStaff) {
        if (publicScores.get(p.id) == null) return false;
      } else if (q) {
        const haystack = [
          p.propertyCode,
          p.projectName,
          p.location,
          isStaff ? p.unitNumber : '',
          p.propertyType,
          isStaff ? p.ownerName : '',
          isStaff ? p.remarks : '',
          p.bhk || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q) && !privateResult?.ids.has(p.id)) return false;
      }

      if (!isStaff && /whatsapp|wa[\s_-]?dump/i.test(String(p.source ?? ''))) {
        if (!isWaDumpVisible({ isRental: isRentalTab(p.tab), amountInr: amt, lastPostedAt: p.lastUpdated })) {
          return false;
        }
      }

      return true;
    });

    if(!isStaff)return sortPublicResults(list,filter.sortBy,q,publicScores);
    const sorted = [...list];
    sorted.sort((a, b) => {
      if (filter.sortBy === 'PriceLowHigh') {
        return primaryAmountForProperty(a) - primaryAmountForProperty(b);
      }
      if (filter.sortBy === 'PriceHighLow') {
        return primaryAmountForProperty(b) - primaryAmountForProperty(a);
      }
      if (filter.sortBy === 'AreaHighLow') {
        return (b.builtUpAreaSqFt ?? 0) - (a.builtUpAreaSqFt ?? 0);
      }
      if (!isStaff && q) {
        const relevance = (publicScores.get(b.id) ?? 0) - (publicScores.get(a.id) ?? 0);
        if (relevance) return relevance;
      }
      const aVer = a.verificationStatus === VerificationStatus.VERIFIED ? 1 : 0;
      const bVer = b.verificationStatus === VerificationStatus.VERIFIED ? 1 : 0;
      if (aVer !== bVer) return bVer - aVer;
      return String(b.lastUpdated ?? '').localeCompare(String(a.lastUpdated ?? '')) || (!isStaff && q ? a.id.localeCompare(b.id, 'en') : 0);
    });

    return sorted;
  }, [
    scopedProperties,
    filter,
    txMode,
    isStaff,
    canSeeReverification,
    privateResult,
    selectedType,
    publicScores,
    selectedProject,
    maxBuiltUpPsf,
    buildingGradeFilter,
    minWorkstations,
    minYieldPercent,
    availabilityMode,
    minFrontageFt,
    minCeilingHeightFt,
    minPowerLoadKw,
    parkingOnly,
  ]);

  const pageScope=searchPageScope(filter,selectedType,txMode,viewMode,activeAccount.id+':'+(isStaff?'staff':'public'))+JSON.stringify([selectedProject,maxBuiltUpPsf,buildingGradeFilter,minWorkstations,minYieldPercent,availabilityMode,minFrontageFt,minCeilingHeightFt,minPowerLoadKw,parkingOnly]);
  useEffect(() => {
    if (isStaff || typeof window === 'undefined' || !hasActiveCascadingFilters(cascadingFilters)) return;
    const qs = serializeCascadingFiltersToQuery(cascadingFilters);
    const nextUrl = `${window.location.pathname}${qs}${window.location.hash}`;
    try {
      if (`${window.location.pathname}${window.location.search}${window.location.hash}` !== nextUrl) {
        window.history.replaceState(window.history.state, '', nextUrl);
      }
    } catch {
      // Ignore restricted history contexts
    }
  }, [isStaff, cascadingFilters]);

  const cascadingFilteredProperties = useMemo(() => {
    if (isStaff || !hasActiveCascadingFilters(cascadingFilters)) return filteredProperties;
    return filteredProperties.filter((item) => {
      if (
        cascadingFilters.propertyType !== 'All' &&
        classifyItemPropertyType(item) !== cascadingFilters.propertyType
      ) {
        return false;
      }
      if (cascadingFilters.transactionType !== 'All') {
        const tx = classifyItemTransactionType(item);
        if (cascadingFilters.propertyType === 'Coworking / Managed' && cascadingFilters.transactionType === 'Lease') {
          if (tx !== 'Lease' && tx !== 'Managed') return false;
        } else if (tx !== cascadingFilters.transactionType) {
          return false;
        }
      }
      if (
        cascadingFilters.locality !== 'All' &&
        normalizePuneLocality(item.location).toLowerCase() !== cascadingFilters.locality.toLowerCase()
      ) {
        return false;
      }
      if (cascadingFilters.furnishing !== 'All') {
        const furn = `${item.furnishing || ''} ${item.subType || ''} ${item.remarks || ''}`.toLowerCase();
        const needle = cascadingFilters.furnishing.toLowerCase();
        if (!furn.includes(needle.split(' ')[0])) return false;
      }
      return true;
    });
  }, [isStaff, filteredProperties, cascadingFilters]);

  const publicPage=useBoundedPage(isStaff?[]:cascadingFilteredProperties,pageScope,PUBLIC_PAGE_SIZE);
  const displayedProperties=isStaff?filteredProperties:publicPage.items;

  useEffect(() => {
    return applyPageSeoMeta({ noindex: cascadingFilteredProperties.length === 0 });
  }, [cascadingFilteredProperties.length]);

  useEffect(() => {
    saveShortlistIds(compareIds);
  }, [compareIds]);

  const shortlistedItems = useMemo(
    () => selectPublicShortlist(properties, shortlistIds).items,
    [properties, shortlistIds]
  );

  const toggleLocation = (loc: string) => {
    setFilter((f) => ({
      ...f,
      locations: f.locations.includes(loc)
        ? f.locations.filter((x) => x !== loc)
        : [...f.locations, loc],
    }));
  };

  const budgetPresets =
    txMode === 'Sale' ||
    txMode === 'Pre-Leased' ||
    filter.tab === InventoryTab.OFFICE_OUTRIGHT ||
    filter.tab === InventoryTab.SHOP_OUTRIGHT ||
    filter.tab === InventoryTab.PRE_LEASED ||
    filter.tab === InventoryTab.RESIDENTIAL_RESALE ||
    filter.tab === InventoryTab.UNDER_CONSTRUCTION
      ? SALE_BUDGET_PRESETS
      : LEASE_BUDGET_PRESETS;

  const psfPresets =
    txMode === 'Sale' ||
    txMode === 'Pre-Leased' ||
    filter.tab === InventoryTab.OFFICE_OUTRIGHT ||
    filter.tab === InventoryTab.SHOP_OUTRIGHT ||
    filter.tab === InventoryTab.PRE_LEASED
      ? [
          { label: 'Up to ₹12,000/sq.ft', value: 12000 },
          { label: 'Up to ₹18,000/sq.ft', value: 18000 },
          { label: 'Up to ₹25,000/sq.ft', value: 25000 },
          { label: 'Up to ₹35,000/sq.ft', value: 35000 },
        ]
      : [
          { label: 'Up to ₹75/sq.ft', value: 75 },
          { label: 'Up to ₹100/sq.ft', value: 100 },
          { label: 'Up to ₹150/sq.ft', value: 150 },
          { label: 'Up to ₹250/sq.ft', value: 250 },
        ];

  const resetAllPublicFilters = () => {
    setPublicType('All');
    setTxMode('All');
    setSelectedProject('All');
    setMaxBuiltUpPsf(null);
    setBuildingGradeFilter('All');
    setMinWorkstations(null);
    setMinYieldPercent(null);
    setAvailabilityMode('All');
    setMinFrontageFt(null);
    setMinCeilingHeightFt(null);
    setMinPowerLoadKw(null);
    setParkingOnly(false);
    resetFilter();
    setFiltersExpanded(false);
  };

  const primaryLocationValue = filter.locations.length === 1 ? filter.locations[0] : '';
  const advancedPublicFiltersCount =
    (filter.minBudget !== null || filter.maxBudget !== null ? 1 : 0) +
    (filter.minAreaSqFt !== null || filter.maxAreaSqFt !== null ? 1 : 0) +
    (selectedProject !== 'All' ? 1 : 0) +
    (maxBuiltUpPsf !== null ? 1 : 0) +
    (buildingGradeFilter !== 'All' ? 1 : 0) +
    (minWorkstations !== null ? 1 : 0) +
    (minYieldPercent !== null ? 1 : 0) +
    (availabilityMode !== 'All' ? 1 : 0) +
    (minFrontageFt !== null ? 1 : 0) +
    (minCeilingHeightFt !== null ? 1 : 0) +
    (minPowerLoadKw !== null ? 1 : 0) +
    (parkingOnly ? 1 : 0);

  const chip = (selected:boolean) => `active:scale-[0.98] transition-all min-h-11 rounded-lg border px-3 py-2 text-xs sm:text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E96932] ${selected?'border-[#E96932] bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]':'border-[#E6E3DD] dark:border-[#343D44] hover:border-[#E96932]'}`;
  const renderPropertyCards = (gridClassName: string) => (
    <div className={gridClassName}>
      {displayedProperties.map((p, idx) => (
        <RevealOnScroll key={p.id} delayMs={Math.min(idx % 6, 5) * 45}>
          <Tilt3DCard className="rounded-2xl tlc-img-zoom">
            <PropertyCard
              property={p}
              areaBasis={AreaRateBasis.BUILT_UP}
              isCompared={compareIds.includes(p.id)}
              isShortlisted={shortlistIds.includes(p.id)}
              revealPhones={canRevealPhones}
              onOpenDetail={() => onOpenProperty(p)}
              onToggleCompare={() => toggleCompare(p.id)}
              onToggleShortlist={() => toggleShortlist(p.id)}
              onToggleFavorite={() => toggleFavorite(p.id)}
              onShareWhatsApp={() => onShareProperties([p])}
            />
          </Tilt3DCard>
        </RevealOnScroll>
      ))}
    </div>
  );
  const advancedStaffFiltersActive = filter.verificationFilter !== 'All Active' || filter.tab !== 'All';
  return (
    <div className="space-y-3.5">
      {isStaff && (
        <section
          aria-label="Admin inventory quick tabs"
          className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3 sm:p-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h1 className="text-base sm:text-lg font-bold text-[#202629] dark:text-[#F5F5F2]">
                Admin Inventory
              </h1>
              <p className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                {properties.length} total records · filter by transaction or status
              </p>
            </div>
            <div className="inline-flex rounded-lg bg-[#F4F2EE] dark:bg-[#20272C] p-1 text-xs font-semibold">
              <span className="px-3 py-1.5 rounded-md bg-white dark:bg-[#171C20] text-[#202629] dark:text-[#F5F5F2] shadow-xs">
                Inventory
              </span>
              <button
                type="button"
                onClick={() => setRoute('projects')}
                className="px-3 py-1.5 rounded-md text-[#646D72] dark:text-[#9AA3A8] hover:text-[#202629] dark:hover:text-[#F5F5F2]"
              >
                Projects
              </button>
            </div>
          </div>

          <SegmentedButtons<'all' | 'lease' | 'sale' | 'archived'>
            label="Inventory Tabs"
            value={
              filter.verificationFilter === 'Archive'
                ? 'archived'
                : filter.tab === InventoryTab.OFFICE_LEASE || filter.tab === InventoryTab.SHOP_LEASE
                  ? 'lease'
                  : filter.tab === InventoryTab.OFFICE_OUTRIGHT ||
                      filter.tab === InventoryTab.SHOP_OUTRIGHT ||
                      filter.tab === InventoryTab.PRE_LEASED
                    ? 'sale'
                    : 'all'
            }
            onChange={(next) => {
              if (next === 'archived') {
                setFilter((f) => ({ ...f, verificationFilter: 'Archive', tab: 'All' }));
              } else if (next === 'lease') {
                setFilter((f) => ({ ...f, verificationFilter: 'All Active', tab: InventoryTab.OFFICE_LEASE }));
              } else if (next === 'sale') {
                setFilter((f) => ({ ...f, verificationFilter: 'All Active', tab: InventoryTab.OFFICE_OUTRIGHT }));
              } else {
                setFilter((f) => ({ ...f, verificationFilter: 'All Active', tab: 'All' }));
              }
            }}
            options={[
              { value: 'all', label: 'All', count: properties.length },
              {
                value: 'lease',
                label: 'Lease',
                count: properties.filter(
                  (p) => p.tab === InventoryTab.OFFICE_LEASE || p.tab === InventoryTab.SHOP_LEASE
                ).length,
              },
              {
                value: 'sale',
                label: 'Sale',
                count: properties.filter(
                  (p) =>
                    p.tab === InventoryTab.OFFICE_OUTRIGHT ||
                    p.tab === InventoryTab.SHOP_OUTRIGHT ||
                    p.tab === InventoryTab.PRE_LEASED
                ).length,
              },
              {
                value: 'archived',
                label: 'Archived',
                count: properties.filter((p) => p.archiveStatus === ArchiveStatus.ARCHIVED).length,
              },
            ]}
          />

          {(() => {
            const staleRows = properties.filter(
              (p) =>
                p.archiveStatus !== ArchiveStatus.ARCHIVED &&
                evaluateListingFreshness(p as unknown as Record<string, unknown>).tier === 'stale'
            );
            return (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    aria-pressed={staleOnly}
                    onClick={() => setStaleOnly((prev) => !prev)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-semibold transition-colors cursor-pointer ${
                      staleOnly
                        ? 'bg-[#0F1115] border-[#D4AF37] text-[#D4AF37]'
                        : 'bg-[#FFFBEB] dark:bg-[#2A2112] border-amber-300 dark:border-amber-700/60 text-amber-900 dark:text-amber-200'
                    }`}
                  >
                    <span>Stale (45+ Days)</span>
                    <span className="px-1.5 py-0.2 rounded-full bg-black/10 dark:bg-white/10 font-mono text-[11px]">
                      {staleRows.length}
                    </span>
                  </button>
                </div>

                {staleOnly && (
                  <div className="rounded-xl border border-amber-300/70 dark:border-amber-700/50 bg-[#FFFBEB]/60 dark:bg-[#1E1A12] p-3 space-y-2">
                    {staleRows.length === 0 ? (
                      <p className="text-xs text-[#525A5F] dark:text-[#B4BDC2]">
                        All active commercial listings have been verified within the last 45 days.
                      </p>
                    ) : (
                      <div className="divide-y divide-amber-200/60 dark:divide-amber-800/40">
                        {staleRows.slice(0, 25).map((p) => {
                          const freshness = evaluateListingFreshness(p as unknown as Record<string, unknown>);
                          const pAny = p as unknown as Record<string, unknown>;
                          const pingUrl = buildOwnerReverifyWhatsAppUrl({
                            id: p.id,
                            projectName: p.projectName,
                            location: p.location,
                            carpetAreaSqFt: p.carpetAreaSqFt,
                            builtUpAreaSqFt: p.builtUpAreaSqFt,
                            ownerName: typeof pAny.ownerName === 'string' ? pAny.ownerName : undefined,
                            ownerPhone: typeof pAny.ownerPhone === 'string' ? pAny.ownerPhone : undefined,
                            pocName: typeof pAny.pocName === 'string' ? pAny.pocName : undefined,
                            pocPhone: typeof pAny.pocPhone === 'string' ? pAny.pocPhone : undefined,
                          });
                          return (
                            <div
                              key={p.id}
                              className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                            >
                              <div className="min-w-0">
                                <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                                  {p.projectName || p.propertyType}
                                </span>{' '}
                                <span className="text-[#646D72] dark:text-[#9AA3A8]">
                                  · {p.location} · {freshness.daysSinceUpdate}d ago
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {pingUrl && (
                                  <a
                                    href={pingUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#25D366] hover:bg-[#1EBE5B] text-white text-[11px] font-semibold"
                                  >
                                    Ping Owner
                                  </a>
                                )}
                                <button
                                  type="button"
                                  disabled={verifyingId === p.id}
                                  onClick={() => void handleMarkStillAvailable(p)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#0F1115] text-[#D4AF37] border border-[#D4AF37]/50 text-[11px] font-semibold disabled:opacity-50 cursor-pointer"
                                >
                                  {verifyingId === p.id ? 'Updating…' : 'Mark Still Available'}
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })()}

          <div className="flex flex-wrap items-end justify-between gap-2">
            <SegmentedButtons<'Verified' | 'Pending' | 'All Active' | 'Archive'>
              label="Verification & Archive Status"
              value={filter.verificationFilter}
              onChange={(status) => setFilter((f) => ({ ...f, verificationFilter: status }))}
              options={[
                { value: 'All Active', label: 'All Active' },
                { value: 'Verified', label: 'Verified' },
                { value: 'Pending', label: 'Pending Review' },
                { value: 'Archive', label: 'Archived' },
              ]}
            />
            <button
              type="button"
              onClick={() => setRoute('reverification')}
              className="min-h-11 px-3 rounded-lg border border-[#E96932] bg-white dark:bg-[#171C20] text-[#B84514] dark:text-[#F48A5D] text-xs font-semibold hover:bg-[#FFF1EB] dark:hover:bg-[#2B201B] whitespace-nowrap"
            >
              Action Required Queue
            </button>
          </div>

          <SegmentedButtons<'All' | 'Published' | 'Draft'>
            label="Publication Status"
            value={publicationFilter}
            onChange={(status) => setPublicationFilter(status)}
            options={[
              { value: 'All', label: 'All Publication', count: properties.length },
              {
                value: 'Published',
                label: 'Published',
                count: properties.filter(
                  (p) =>
                    p.archiveStatus !== ArchiveStatus.ARCHIVED &&
                    !isClosedOrArchived(p) &&
                    p.verificationStatus === VerificationStatus.VERIFIED &&
                    p.approvalStatus !== 'Draft' &&
                    p.approvalStatus !== 'Rejected' &&
                    p.availabilityStatus === AvailabilityStatus.AVAILABLE &&
                    !p.sourceMissingFromMasterSheet
                ).length,
              },
              {
                value: 'Draft',
                label: 'Draft',
                count: properties.filter((p) => p.approvalStatus === 'Draft').length,
              },
            ]}
          />
        </section>
      )}
      {!isStaff ? (
        <section aria-label="Commercial property filters" className="rounded-2xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-2.5 sm:p-5 space-y-2.5 sm:space-y-4 shadow-sm">
          <div className="flex items-center justify-between gap-2 px-0.5">
            <div className="sm:hidden min-w-0"><h1 className="text-xl font-bold tracking-tight">Explore properties</h1><p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Find verified commercial spaces in Pune.</p></div>
            <button
              type="button"
              onClick={() => setMatcherOpen(true)}
              className="ml-auto shrink-0 min-h-10 px-3.5 rounded-xl bg-[#E96932] hover:bg-[#D45B26] text-[#121619] text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              Find My Space (30s Match)
            </button>
          </div>
          {viewMode !== 'requirements' && <>
          <div className="flex items-center gap-2 rounded-xl border border-[#E96932] bg-white dark:bg-[#121619] p-1.5 sm:p-2">
            <Search className="w-5 h-5 ml-1 text-[#E96932] shrink-0"/>
            <input type="search" maxLength={160} value={filter.query} onChange={e=>{setDismissedSuggestionQuery(null);setFilter(f=>({...f,query:e.target.value}));}} onKeyDown={e=>{if(e.key==='Escape')setDismissedSuggestionQuery(filter.query);}} aria-label="Search commercial properties" placeholder="Search project or location" className="flex-1 min-w-0 bg-transparent p-2 text-base focus:outline-2 focus:outline-[#E96932] rounded-md"/>
          </div>
          <CascadingSearchBar
            items={properties}
            value={cascadingFilters}
            onChange={setCascadingFilters}
          />
          {!filter.query.trim() && recentQueries.length > 0 && (
            <div role="group" aria-label="Recent searches" className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-[#646D72] dark:text-[#9AA3A8] font-medium">Recent:</span>
              {recentQueries.map((rq) => (
                <button
                  key={rq}
                  type="button"
                  onClick={() => {
                    setDismissedSuggestionQuery(null);
                    setFilter((f) => ({ ...f, query: rq }));
                  }}
                  className="min-h-11 rounded-full border border-[#DCD8D0] dark:border-[#2F373D] px-3 py-1 text-xs font-medium text-[#202629] dark:text-[#F5F5F2] hover:border-[#E96932] focus-visible:outline-2 focus-visible:outline-[#E96932]"
                >
                  {rq}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  setRecentQueries([]);
                  saveRecentQueries([]);
                }}
                className="min-h-11 px-2 text-xs font-semibold text-[#B84514] dark:text-[#F48A5D] hover:underline"
              >
                Clear recent
              </button>
            </div>
          )}
          {suggestions.length > 0 && <div role="group" aria-label="Project and location suggestions" className="space-y-1">
            <p className="text-xs font-semibold text-[#525A5F] dark:text-[#A5AEB4]">Search suggestions</p>
            <div className="flex flex-wrap gap-1.5">{suggestions.map(suggestion => <button key={suggestion.kind+':'+suggestion.label} type="button" className={chip(false)+' text-left'} onClick={()=>{setFilter(f=>({...f,query:suggestion.label}));setDismissedSuggestionQuery(suggestion.label);}}>
              <span className="text-xs opacity-75 mr-1">{suggestion.kind}:</span>{suggestion.label}
            </button>)}</div>
          </div>}
          <div className="grid gap-2 sm:gap-3 xl:grid-cols-[1.45fr_1fr_1.4fr]">
            <div><h2 className="text-xs sm:text-sm font-semibold mb-1 sm:mb-2">Property type</h2><div className="grid grid-cols-4 gap-1 sm:gap-1.5">{([{label:'All',icon:Building2},{label:'Office',icon:Building2},{label:'Shop',icon:Store},{label:'Showroom',icon:ShoppingBag}] as const).map(({label,icon:Icon})=><button key={label} type="button" aria-pressed={publicType===label} className={chip(publicType===label)+' flex flex-col gap-0.5 items-center justify-center min-h-11 sm:min-h-14 !px-1 !py-1 !text-[11px] sm:!text-sm'} onClick={()=>{setPublicType(label);setFilter(f=>({...f,tab:f.tab===InventoryTab.PRE_LEASED?InventoryTab.PRE_LEASED:'All'}));}}><Icon aria-hidden="true" className="w-4 h-4 sm:w-5 sm:h-5"/>{label}</button>)}</div><div className={`${filtersExpanded ? "flex" : "hidden sm:flex"} flex-wrap gap-1.5 mt-2`}>{['Coworking / Flex','Commercial Building','Land / Plot','Warehouse','Industrial','Hospitality','Food & Beverage','Healthcare','Education'].map(label=><button key={label} type="button" aria-pressed={publicType===label} className={chip(publicType===label)} onClick={()=>{setPublicType(publicType===label?'All':label);setFilter(f=>({...f,tab:f.tab===InventoryTab.PRE_LEASED?InventoryTab.PRE_LEASED:'All'}));}}>{label}</button>)}</div></div>
            <div><h2 className="text-xs sm:text-sm font-semibold mb-1 sm:mb-2">Transaction</h2><div className="grid grid-cols-4 gap-1 sm:flex sm:flex-wrap sm:gap-1.5">{(['All','Lease','Sale','Pre-Leased'] as const).map(tx=><button key={tx} type="button" aria-pressed={(filter.tab===InventoryTab.PRE_LEASED?'Pre-Leased':txMode)===tx} className={chip((filter.tab===InventoryTab.PRE_LEASED?'Pre-Leased':txMode)===tx)+' !px-1 !text-[11px] sm:!px-3 sm:!text-sm'} onClick={()=>{setTxMode(tx);setMaxBuiltUpPsf(null);if(tx!=='Pre-Leased')setMinYieldPercent(null);setFilter(f=>({...f,tab:'All',minBudget:null,maxBudget:null}));}}>{tx}</button>)}</div></div>
            <div className="min-w-0"><h2 className="text-xs sm:text-sm font-semibold mb-1 sm:mb-2">Furnishing</h2><div role="group" aria-label="Furnishing" className="flex min-w-0 gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:flex-wrap">{(['All',...Object.values(FurnishingType)] as const).map(ft=><button key={ft} type="button" aria-pressed={filter.furnishing===ft} className={chip(filter.furnishing===ft)+' shrink-0 whitespace-nowrap'} onClick={()=>setFilter(f=>({...f,furnishing:ft}))}>{ft}</button>)}</div></div>
          </div>
          <div className="min-w-0 space-y-2 border-t border-[#ECE9E3] dark:border-[#2F373D] pt-2 sm:pt-3">
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
              <span id="explore-top-locations" className="text-xs font-semibold shrink-0">Top locations</span>
              <div className="flex flex-wrap items-center justify-end gap-1.5">
                <button type="button" aria-expanded={filtersExpanded} aria-controls="explore-advanced-filters" className={chip(filtersExpanded || advancedPublicFiltersCount > 0)+' inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap'} onClick={()=>setFiltersExpanded(v=>!v)}><Filter className="w-4 h-4 shrink-0"/>More filters{advancedPublicFiltersCount > 0 ? ` (${advancedPublicFiltersCount})` : ''}</button>
                <button type="button" className="min-h-11 px-2 text-xs sm:text-sm text-[#B84514] dark:text-[#F48A5D] font-semibold whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#E96932]" onClick={resetAllPublicFilters}>Clear all</button>
              </div>
            </div>
            <div role="group" aria-labelledby="explore-top-locations" className="flex w-full min-w-0 max-w-full gap-1.5 overflow-x-auto px-1 py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <button type="button" aria-pressed={!filter.locations.length} className={chip(!filter.locations.length)+' shrink-0 whitespace-nowrap'} onClick={()=>setFilter(f=>({...f,locations:[]}))}>All Pune</button>
              {CANONICAL_PUNE_LOCATIONS.slice(0,14).map(loc=><button key={loc} type="button" aria-pressed={filter.locations.includes(loc)} className={chip(filter.locations.includes(loc))+' shrink-0 whitespace-nowrap'} onClick={()=>toggleLocation(loc)}>{loc}</button>)}
            </div>
          </div>
          {(filter.query.trim() !== '' || txMode !== 'All' || filter.tab === InventoryTab.PRE_LEASED || publicType !== 'All' || filter.furnishing !== 'All' || filter.locations.length > 0 || (filter.locations.length > 0 && filter.includeNearby) || filter.minBudget !== null || filter.maxBudget !== null || filter.minAreaSqFt !== null || filter.maxAreaSqFt !== null || selectedProject !== 'All' || maxBuiltUpPsf !== null || buildingGradeFilter !== 'All' || minWorkstations !== null || minYieldPercent !== null || availabilityMode !== 'All' || minFrontageFt !== null || minCeilingHeightFt !== null || minPowerLoadKw !== null || parkingOnly) && (
            <div className="flex flex-wrap items-center gap-1.5 border-t border-[#ECE9E3] dark:border-[#2F373D] pt-2" aria-label="Active filters">
              <span className="text-[11px] font-semibold text-[#646D72] dark:text-[#9AA3A8] mr-1">Active:</span>
              {filter.query.trim() !== '' && (
                <button type="button" aria-label="Clear search text" onClick={() => { setDismissedSuggestionQuery(null); setFilter(f => ({ ...f, query: '' })); }} className="inline-flex min-h-11 items-center gap-1 rounded-full border border-[#E96932] bg-[#FFF1EB] dark:bg-[#2B201B] px-3 py-1 text-xs font-medium text-[#B84514] dark:text-[#F48A5D]">
                  &ldquo;{filter.query.trim()}&rdquo; <span aria-hidden="true">×</span>
                </button>
              )}
              {(txMode !== 'All' || filter.tab === InventoryTab.PRE_LEASED) && (
                <button type="button" aria-label={`Remove ${filter.tab === InventoryTab.PRE_LEASED ? 'Pre-Leased' : txMode} filter`} onClick={() => { setTxMode('All'); setFilter(f => ({ ...f, tab: 'All' })); }} className="inline-flex min-h-11 items-center gap-1 rounded-full border border-[#E96932] bg-[#FFF1EB] dark:bg-[#2B201B] px-3 py-1 text-xs font-medium text-[#B84514] dark:text-[#F48A5D]">
                  {filter.tab === InventoryTab.PRE_LEASED ? 'Pre-Leased' : txMode} <span aria-hidden="true">×</span>
                </button>
              )}
              {publicType !== 'All' && (
                <button type="button" aria-label={`Remove ${publicType} filter`} onClick={() => { setPublicType('All'); setFilter(f => ({ ...f, tab: 'All' })); }} className="inline-flex min-h-11 items-center gap-1 rounded-full border border-[#E96932] bg-[#FFF1EB] dark:bg-[#2B201B] px-3 py-1 text-xs font-medium text-[#B84514] dark:text-[#F48A5D]">
                  {publicType} <span aria-hidden="true">×</span>
                </button>
              )}
              {filter.furnishing !== 'All' && (
                <button type="button" aria-label={`Remove ${filter.furnishing} furnishing filter`} onClick={() => setFilter(f => ({ ...f, furnishing: 'All' }))} className="inline-flex min-h-11 items-center gap-1 rounded-full border border-[#E96932] bg-[#FFF1EB] dark:bg-[#2B201B] px-3 py-1 text-xs font-medium text-[#B84514] dark:text-[#F48A5D]">
                  {filter.furnishing} <span aria-hidden="true">×</span>
                </button>
              )}
              {filter.locations.map((loc) => (
                <button key={loc} type="button" aria-label={`Remove ${loc} location filter`} onClick={() => toggleLocation(loc)} className="inline-flex min-h-11 items-center gap-1 rounded-full border border-[#E96932] bg-[#FFF1EB] dark:bg-[#2B201B] px-3 py-1 text-xs font-medium text-[#B84514] dark:text-[#F48A5D]">
                  {loc} <span aria-hidden="true">×</span>
                </button>
              ))}
              {filter.locations.length > 0 && filter.includeNearby && (
                <button type="button" aria-label="Disable nearby location belts" onClick={() => setFilter(f => ({ ...f, includeNearby: false }))} className="inline-flex min-h-11 items-center gap-1 rounded-full border border-[#E96932] bg-[#FFF1EB] dark:bg-[#2B201B] px-3 py-1 text-xs font-medium text-[#B84514] dark:text-[#F48A5D]">
                  Nearby belts <span aria-hidden="true">×</span>
                </button>
              )}
              {(filter.minBudget !== null || filter.maxBudget !== null) && (
                <button type="button" aria-label="Remove budget cap filter" onClick={() => setFilter(f => ({ ...f, minBudget: null, maxBudget: null }))} className="inline-flex min-h-11 items-center gap-1 rounded-full border border-[#E96932] bg-[#FFF1EB] dark:bg-[#2B201B] px-3 py-1 text-xs font-medium text-[#B84514] dark:text-[#F48A5D]">
                  Budget range <span aria-hidden="true">×</span>
                </button>
              )}
              {(filter.minAreaSqFt !== null || filter.maxAreaSqFt !== null) && (
                <button type="button" aria-label="Remove area filter" onClick={() => setFilter(f => ({ ...f, minAreaSqFt: null, maxAreaSqFt: null }))} className="inline-flex min-h-11 items-center gap-1 rounded-full border border-[#E96932] bg-[#FFF1EB] dark:bg-[#2B201B] px-3 py-1 text-xs font-medium text-[#B84514] dark:text-[#F48A5D]">
                  Area filter <span aria-hidden="true">×</span>
                </button>
              )}
              {selectedProject !== 'All' && (
                <button type="button" aria-label={`Remove ${selectedProject} project filter`} onClick={() => setSelectedProject('All')} className="inline-flex min-h-11 items-center gap-1 rounded-full border border-[#E96932] bg-[#FFF1EB] dark:bg-[#2B201B] px-3 py-1 text-xs font-medium text-[#B84514] dark:text-[#F48A5D]">
                  {selectedProject} <span aria-hidden="true">×</span>
                </button>
              )}
              {maxBuiltUpPsf !== null && (
                <button type="button" aria-label="Remove built-up rate filter" onClick={() => setMaxBuiltUpPsf(null)} className="inline-flex min-h-11 items-center gap-1 rounded-full border border-[#E96932] bg-[#FFF1EB] dark:bg-[#2B201B] px-3 py-1 text-xs font-medium text-[#B84514] dark:text-[#F48A5D]">
                  ≤ ₹{formatNumber(maxBuiltUpPsf)}/sq.ft <span aria-hidden="true">×</span>
                </button>
              )}
              {buildingGradeFilter !== 'All' && (
                <button type="button" aria-label={`Remove ${buildingGradeFilter} grade filter`} onClick={() => setBuildingGradeFilter('All')} className="inline-flex min-h-11 items-center gap-1 rounded-full border border-[#E96932] bg-[#FFF1EB] dark:bg-[#2B201B] px-3 py-1 text-xs font-medium text-[#B84514] dark:text-[#F48A5D]">
                  {buildingGradeFilter} <span aria-hidden="true">×</span>
                </button>
              )}
              {minWorkstations !== null && (
                <button type="button" aria-label="Remove minimum workstations filter" onClick={() => setMinWorkstations(null)} className="inline-flex min-h-11 items-center gap-1 rounded-full border border-[#E96932] bg-[#FFF1EB] dark:bg-[#2B201B] px-3 py-1 text-xs font-medium text-[#B84514] dark:text-[#F48A5D]">
                  {minWorkstations}+ seats <span aria-hidden="true">×</span>
                </button>
              )}
              {minYieldPercent !== null && (
                <button type="button" aria-label="Remove minimum yield filter" onClick={() => setMinYieldPercent(null)} className="inline-flex min-h-11 items-center gap-1 rounded-full border border-[#E96932] bg-[#FFF1EB] dark:bg-[#2B201B] px-3 py-1 text-xs font-medium text-[#B84514] dark:text-[#F48A5D]">
                  {minYieldPercent}%+ yield <span aria-hidden="true">×</span>
                </button>
              )}
              {availabilityMode !== 'All' && (
                <button type="button" aria-label="Remove availability filter" onClick={() => setAvailabilityMode('All')} className="inline-flex min-h-11 items-center gap-1 rounded-full border border-[#E96932] bg-[#FFF1EB] dark:bg-[#2B201B] px-3 py-1 text-xs font-medium text-[#B84514] dark:text-[#F48A5D]">
                  {availabilityMode === 'AvailableOnly' ? 'Available only' : 'On Hold / Negotiation'} <span aria-hidden="true">×</span>
                </button>
              )}
              {minFrontageFt !== null && (
                <button type="button" aria-label="Remove minimum frontage filter" onClick={() => setMinFrontageFt(null)} className="inline-flex min-h-11 items-center gap-1 rounded-full border border-[#E96932] bg-[#FFF1EB] dark:bg-[#2B201B] px-3 py-1 text-xs font-medium text-[#B84514] dark:text-[#F48A5D]">
                  {minFrontageFt}+ ft frontage <span aria-hidden="true">×</span>
                </button>
              )}
              {minCeilingHeightFt !== null && (
                <button type="button" aria-label="Remove minimum ceiling height filter" onClick={() => setMinCeilingHeightFt(null)} className="inline-flex min-h-11 items-center gap-1 rounded-full border border-[#E96932] bg-[#FFF1EB] dark:bg-[#2B201B] px-3 py-1 text-xs font-medium text-[#B84514] dark:text-[#F48A5D]">
                  {minCeilingHeightFt}+ ft ceiling <span aria-hidden="true">×</span>
                </button>
              )}
              {minPowerLoadKw !== null && (
                <button type="button" aria-label="Remove minimum power load filter" onClick={() => setMinPowerLoadKw(null)} className="inline-flex min-h-11 items-center gap-1 rounded-full border border-[#E96932] bg-[#FFF1EB] dark:bg-[#2B201B] px-3 py-1 text-xs font-medium text-[#B84514] dark:text-[#F48A5D]">
                  {minPowerLoadKw}+ kW power <span aria-hidden="true">×</span>
                </button>
              )}
              {parkingOnly && (
                <button type="button" aria-label="Remove parking available filter" onClick={() => setParkingOnly(false)} className="inline-flex min-h-11 items-center gap-1 rounded-full border border-[#E96932] bg-[#FFF1EB] dark:bg-[#2B201B] px-3 py-1 text-xs font-medium text-[#B84514] dark:text-[#F48A5D]">
                  Parking recorded <span aria-hidden="true">×</span>
                </button>
              )}
            </div>
          )}
          {filtersExpanded && <div id="explore-advanced-filters" className="space-y-3 border-t border-[#ECE9E3] dark:border-[#2F373D] pt-3">
            <div><h3 className="text-sm font-semibold mb-2">All locations</h3><div className="flex flex-wrap gap-1.5">{CANONICAL_PUNE_LOCATIONS.map(loc=><button key={loc} type="button" aria-pressed={filter.locations.includes(loc)} className={chip(filter.locations.includes(loc))} onClick={()=>toggleLocation(loc)}>{loc}</button>)}</div>
            <label className="mt-2 inline-flex min-h-11 items-center gap-2 text-xs font-medium text-[#525A5F] dark:text-[#A5AEB4] cursor-pointer"><input type="checkbox" checked={filter.includeNearby} onChange={e=>setFilter(f=>({...f,includeNearby:e.target.checked}))} className="accent-[#E96932]"/><span>Include nearby location belts</span></label></div>
            <div className="space-y-2"><h3 className="text-sm font-semibold">Maximum budget (₹ range)</h3>{txMode==='All'&&filter.tab==='All'?<p className="text-xs">Choose Lease, Sale or Pre-Leased first.</p>:<div className="space-y-2"><div className="grid grid-cols-2 gap-2 max-w-md"><label className="flex items-center gap-1.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 min-h-11 text-xs"><span className="text-[#646D72] shrink-0">Min ₹</span><input type="number" inputMode="numeric" min="0" placeholder="0" aria-label="Minimum budget in INR" value={filter.minBudget??''} onChange={e=>setFilter(f=>({...f,minBudget:e.target.value?Number(e.target.value):null}))} className="w-full bg-transparent text-sm font-mono-num focus:outline-none"/></label><label className="flex items-center gap-1.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 min-h-11 text-xs"><span className="text-[#646D72] shrink-0">Max ₹</span><input type="number" inputMode="numeric" min="0" placeholder="Any" aria-label="Maximum budget in INR" value={filter.maxBudget??''} onChange={e=>setFilter(f=>({...f,maxBudget:e.target.value?Number(e.target.value):null}))} className="w-full bg-transparent text-sm font-mono-num focus:outline-none"/></label></div><div className="flex flex-wrap gap-1.5">{budgetPresets.map(bp=><button key={bp.label} type="button" aria-pressed={filter.maxBudget===bp.value} className={chip(filter.maxBudget===bp.value)} onClick={()=>setFilter(f=>({...f,minBudget:null,maxBudget:bp.value}))}>{bp.label}</button>)}</div></div>}</div>
            <div className="space-y-2"><h3 className="text-sm font-semibold">Built-up area range (sq.ft.)</h3><div className="grid grid-cols-2 gap-2 max-w-md"><label className="flex items-center gap-1.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 min-h-11 text-xs"><span className="text-[#646D72] shrink-0">Min</span><input type="number" inputMode="numeric" min="0" placeholder="0" aria-label="Minimum built-up area in sq.ft." value={filter.minAreaSqFt??''} onChange={e=>setFilter(f=>({...f,minAreaSqFt:e.target.value?Number(e.target.value):null}))} className="w-full bg-transparent text-sm font-mono-num focus:outline-none"/><span className="text-[#646D72] shrink-0">sq.ft.</span></label><label className="flex items-center gap-1.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 min-h-11 text-xs"><span className="text-[#646D72] shrink-0">Max</span><input type="number" inputMode="numeric" min="0" placeholder="Any" aria-label="Maximum built-up area in sq.ft." value={filter.maxAreaSqFt??''} onChange={e=>setFilter(f=>({...f,maxAreaSqFt:e.target.value?Number(e.target.value):null}))} className="w-full bg-transparent text-sm font-mono-num focus:outline-none"/><span className="text-[#646D72] shrink-0">sq.ft.</span></label></div><div className="flex flex-wrap gap-1.5">{AREA_PRESETS.map(ap=><button key={ap.label} type="button" aria-pressed={filter.minAreaSqFt===ap.min&&filter.maxAreaSqFt===ap.max} className={chip(filter.minAreaSqFt===ap.min&&filter.maxAreaSqFt===ap.max)} onClick={()=>setFilter(f=>({...f,minAreaSqFt:ap.min,maxAreaSqFt:ap.max}))}>{ap.label}</button>)}</div></div>
            <div>
              <h3 className="text-sm font-semibold mb-2">Built-up rate (₹/sq.ft.)</h3>
              {txMode === 'All' && filter.tab === 'All' ? (
                <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Choose Lease, Sale or Pre-Leased first to filter by built-up rate.</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  <button type="button" aria-pressed={maxBuiltUpPsf === null} className={chip(maxBuiltUpPsf === null)} onClick={() => setMaxBuiltUpPsf(null)}>Any rate</button>
                  {psfPresets.map((rp) => (
                    <button key={rp.value} type="button" aria-pressed={maxBuiltUpPsf === rp.value} className={chip(maxBuiltUpPsf === rp.value)} onClick={() => setMaxBuiltUpPsf(maxBuiltUpPsf === rp.value ? null : rp.value)}>
                      {rp.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {projectFilterOptions.length > 0 && (
                <div>
                  <label htmlFor="explore-project-filter" className="block text-xs font-semibold mb-1.5">Commercial project</label>
                  <select id="explore-project-filter" value={selectedProject} onChange={(e) => setSelectedProject(e.target.value)} className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-3 text-xs font-medium">
                    <option value="All">All commercial projects</option>
                    {projectFilterOptions.map((projName) => (
                      <option key={projName} value={projName}>{projName}</option>
                    ))}
                  </select>
                </div>
              )}
              {gradeFilterOptions.length > 0 && (
                <div>
                  <label htmlFor="explore-grade-filter" className="block text-xs font-semibold mb-1.5">Building grade</label>
                  <select id="explore-grade-filter" value={buildingGradeFilter} onChange={(e) => setBuildingGradeFilter(e.target.value)} className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-3 text-xs font-medium">
                    <option value="All">All building grades</option>
                    {gradeFilterOptions.map((grade) => (
                      <option key={grade} value={grade}>{grade}</option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label htmlFor="explore-availability-filter" className="block text-xs font-semibold mb-1.5">Availability status</label>
                <select id="explore-availability-filter" value={availabilityMode} onChange={(e) => setAvailabilityMode(e.target.value as typeof availabilityMode)} className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-3 text-xs font-medium">
                  <option value="All">All active statuses</option>
                  <option value="AvailableOnly">Available immediately</option>
                  <option value="NegotiationOrHold">On Hold / Under Negotiation</option>
                </select>
              </div>
            </div>
            {(publicType === 'All' || publicType === 'Office' || publicType === 'Coworking / Flex') && (
              <div>
                <h3 className="text-sm font-semibold mb-2">Minimum workstations</h3>
                <div className="flex flex-wrap gap-1.5">
                  {[null, 10, 25, 50, 100].map((seats) => (
                    <button key={String(seats)} type="button" aria-pressed={minWorkstations === seats} className={chip(minWorkstations === seats)} onClick={() => setMinWorkstations(minWorkstations === seats ? null : seats)}>
                      {seats == null ? 'Any capacity' : `${seats}+ seats`}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {(txMode === 'Pre-Leased' || filter.tab === InventoryTab.PRE_LEASED) && (
              <div>
                <h3 className="text-sm font-semibold mb-2">Minimum gross yield</h3>
                <div className="flex flex-wrap gap-1.5">
                  {[null, 6, 7, 8].map((yld) => (
                    <button key={String(yld)} type="button" aria-pressed={minYieldPercent === yld} className={chip(minYieldPercent === yld)} onClick={() => setMinYieldPercent(minYieldPercent === yld ? null : yld)}>
                      {yld == null ? 'Any yield' : `${yld}%+ p.a.`}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {(publicType === 'All' || publicType === 'Shop' || publicType === 'Showroom' || publicType === 'Food & Beverage') && (
              <div>
                <h3 className="text-sm font-semibold mb-2">Retail frontage</h3>
                <div className="flex flex-wrap gap-1.5">
                  {[null, 15, 25, 40].map((ft) => (
                    <button key={String(ft)} type="button" aria-pressed={minFrontageFt === ft} className={chip(minFrontageFt === ft)} onClick={() => setMinFrontageFt(minFrontageFt === ft ? null : ft)}>
                      {ft == null ? 'Any frontage' : `${ft}+ ft`}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {(publicType === 'All' || publicType === 'Warehouse' || publicType === 'Industrial' || publicType === 'Showroom') && (
              <div>
                <h3 className="text-sm font-semibold mb-2">Minimum ceiling height</h3>
                <div className="flex flex-wrap gap-1.5">
                  {[null, 12, 18, 24].map((ht) => (
                    <button key={String(ht)} type="button" aria-pressed={minCeilingHeightFt === ht} className={chip(minCeilingHeightFt === ht)} onClick={() => setMinCeilingHeightFt(minCeilingHeightFt === ht ? null : ht)}>
                      {ht == null ? 'Any height' : `${ht}+ ft`}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
              <div>
                <h3 className="text-sm font-semibold mb-2">Minimum power load</h3>
                <div className="flex flex-wrap gap-1.5">
                  {[null, 25, 50, 100].map((kw) => (
                    <button key={String(kw)} type="button" aria-pressed={minPowerLoadKw === kw} className={chip(minPowerLoadKw === kw)} onClick={() => setMinPowerLoadKw(minPowerLoadKw === kw ? null : kw)}>
                      {kw == null ? 'Any load' : `${kw}+ kW`}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="inline-flex min-h-11 items-center gap-2 text-xs font-medium text-[#202629] dark:text-[#F5F5F2] cursor-pointer">
                  <input type="checkbox" checked={parkingOnly} onChange={(e) => setParkingOnly(e.target.checked)} className="h-4 w-4 accent-[#E96932]" />
                  <span>Only listings with recorded parking</span>
                </label>
              </div>
            </div>
          </div>}
          <div className={`${filtersExpanded ? "flex" : "hidden sm:flex"} flex-wrap items-center gap-2`}>
            <button type="button" className={chip(false)} onClick={()=>void copySearchLink()}>Copy filter link</button>
            <a className={chip(false)+' inline-flex items-center'} href={'https://wa.me/?text='+encodeURIComponent('Explore commercial properties on TLC: '+shareSearchUrl)} target="_blank" rel="noopener noreferrer">Share filters on WhatsApp</a>
            <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Links include structured filters only, not search text or private details.</p>
          </div>
          {showSearchLink && <div className="space-y-1">
            <p role="status" className="text-xs">{searchLinkStatus}</p>
            <input readOnly aria-label="Shareable commercial filter link" value={shareSearchUrl} onFocus={e=>e.currentTarget.select()} className="w-full rounded-md border p-2 text-xs bg-transparent"/>
          </div>}
          </>}
          <div className="flex flex-wrap items-center justify-start sm:justify-end gap-1.5 sm:gap-2 border-t border-[#ECE9E3] dark:border-[#2F373D] pt-2 sm:border-0 sm:pt-0">
            {viewMode !== 'requirements' && <select aria-label="Sort results" value={filter.sortBy} onChange={e=>setFilter(f=>({...f,sortBy:e.target.value as typeof f.sortBy}))} className="min-h-11 min-w-0 max-w-full rounded-lg border border-[#E6E3DD] dark:border-[#343D44] bg-white dark:bg-[#171C20] px-2 py-2 text-xs"><option value="Newest">Recommended</option><option value="PriceLowHigh">Price: low to high</option><option value="PriceHighLow">Price: high to low</option><option value="AreaHighLow">Largest area</option></select>}
            <button type="button" aria-label="Grid view" aria-pressed={viewMode==='grid'} className={chip(viewMode==='grid')} onClick={()=>setViewMode('grid')}><LayoutGrid className="w-4 h-4"/></button>
            <button type="button" aria-label="Table view" aria-pressed={viewMode==='table'} className={chip(viewMode==='table')} onClick={()=>setViewMode('table')}><List className="w-4 h-4"/></button>
            <button type="button" aria-label="Locations — geographic discovery" aria-pressed={viewMode==='geography'} className={chip(viewMode==='geography')} onClick={()=>setViewMode('geography')}>Locations</button>
            <button type="button" aria-pressed={viewMode==='requirements'} className={chip(viewMode==='requirements')} onClick={()=>setViewMode('requirements')}>Find matches</button>
          </div>
        </section>
      ) : (<>
      {/* Compact Filter Bar */}
      <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3.5 space-y-2.5">
        {/* Row 1: Search + Transaction + Portfolio + View Mode */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-[#737C82] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              placeholder={canSearchPrivate ? "Search project, unit, owner or mobile" : "Search code, project or location"}
              aria-label="Search properties"
              maxLength={160}
              value={filter.query}
              onChange={(e) => setFilter((f) => ({ ...f, query: e.target.value }))}
              className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] pl-9 pr-3 py-1.5 text-xs focus:outline-2 focus:outline-[#E96932]"
            />
            {canSearchPrivate && searchQuery && (
              <span role="status" className="block pt-1 text-xs text-slate-500">
                {privateResult?.failed ? 'Owner and unit search is temporarily unavailable.' : !privateResult ? 'Checking private property details…' : ''}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {/* Transaction Filter */}
            <div className="flex items-center p-0.5 rounded-lg bg-[#F4F2EE] dark:bg-[#121619] border border-[#E6E3DD] dark:border-[#272E34]">
              {(['All', 'Lease', 'Sale', 'Pre-Leased'] as const).map((tx) => (
                <button
                  key={tx}
                  type="button"
                  onClick={() => { setTxMode(tx); setFilter((f) => ({ ...f, tab: 'All', minBudget: null, maxBudget: null })); }}
                  aria-pressed={txMode === tx}
                  className={`min-h-11 px-2.5 rounded-md text-xs font-semibold whitespace-nowrap ${
                    txMode === tx
                      ? 'bg-[#202629] text-white dark:bg-[#F5F5F2] dark:text-[#121619]'
                      : 'text-[#646D72] dark:text-[#9AA3A8]'
                  }`}
                >
                  {tx}
                </button>
              ))}
            </div>

            {/* Portfolio Segmented Control */}
            <div className="flex items-center p-0.5 rounded-lg bg-[#F4F2EE] dark:bg-[#121619] border border-[#E6E3DD] dark:border-[#272E34]">
              {(['All', 'Commercial'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setFilter((f) => ({ ...f, portfolio: p, tab: 'All' }))}
                  aria-pressed={filter.portfolio === p}
                  className={`min-h-11 px-2.5 rounded-md text-xs font-medium whitespace-nowrap ${
                    filter.portfolio === p
                      ? 'bg-white dark:bg-[#20272C] text-[#202629] dark:text-[#F5F5F2] shadow-xs'
                      : 'text-[#646D72] dark:text-[#9AA3A8]'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setFiltersExpanded((v) => !v)}
              aria-expanded={filtersExpanded}
              aria-controls="staff-explore-advanced"
              className={`inline-flex min-h-11 items-center gap-1 px-2.5 rounded-lg border text-xs font-medium whitespace-nowrap ${
                filtersExpanded
                  ? 'border-[#E96932] bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]'
                  : 'border-[#DCD8D0] dark:border-[#2F373D] text-[#3A4247] dark:text-[#C5CDD2]'
              }`}
            >
              <Filter className="w-3.5 h-3.5" />
              <span>More filters{advancedStaffFiltersActive ? ' (active)' : ''}</span>
            </button>

            <div className="flex items-center border border-[#DCD8D0] dark:border-[#2F373D] rounded-lg overflow-hidden">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                aria-label="Grid view"
                className={`min-h-11 min-w-11 inline-flex items-center justify-center ${
                  viewMode === 'grid'
                    ? 'bg-[#F4F2EE] dark:bg-[#20272C] text-[#202629] dark:text-[#F5F5F2]'
                    : 'text-[#646D72]'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                aria-label="Table view"
                className={`min-h-11 min-w-11 inline-flex items-center justify-center ${
                  viewMode === 'table'
                    ? 'bg-[#F4F2EE] dark:bg-[#20272C] text-[#202629] dark:text-[#F5F5F2]'
                    : 'text-[#646D72]'
                }`}
              >
                <List className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        <div className="grid gap-2 border-t border-[#F0EDE7] dark:border-[#232A30] pt-3 lg:grid-cols-2">
          <fieldset className="min-w-0">
            <legend className="mb-1.5 text-xs font-semibold">Property type</legend>
            <div className="flex flex-wrap gap-1.5">
              {(['All', 'Office', 'Coworking / Flex', 'Shop', 'Showroom', 'Commercial Building', 'Land / Plot', 'Warehouse'] as const).map(type => (
                <button key={type} type="button" aria-pressed={staffType === type} className={chip(staffType === type)} onClick={() => { setStaffType(type); setFilter(f => ({ ...f, tab: 'All' })); }}>{type}</button>
              ))}
            </div>
          </fieldset>
          <fieldset className="min-w-0">
            <legend className="mb-1.5 text-xs font-semibold">Furnishing</legend>
            <div className="flex flex-wrap gap-1.5">
              {(['All', ...Object.values(FurnishingType)] as const).map(ft => (
                <button key={ft} type="button" aria-pressed={filter.furnishing === ft} className={chip(filter.furnishing === ft)} onClick={() => setFilter(f => ({ ...f, furnishing: ft }))}>{ft}</button>
              ))}
            </div>
          </fieldset>
        </div>
        {/* Keep precision filters compact without changing their existing values. */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 pt-1">
          <select
            aria-label="Location filter"
            value={primaryLocationValue}
            onChange={(e) =>
              setFilter((f) => ({
                ...f,
                locations: e.target.value ? [e.target.value] : [],
              }))
            }
            className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 py-1.5 text-xs font-medium"
          >
            <option value="">
              {filter.locations.length > 1
                ? `${filter.locations.length} Locations`
                : 'All Locations'}
            </option>
            {CANONICAL_PUNE_LOCATIONS.map((loc) => (
              <option key={loc} value={loc}>
                {loc}
              </option>
            ))}
          </select>

          <select
            aria-label="Budget filter"
            value={filter.maxBudget ?? ''}
            onChange={(e) =>
              setFilter((f) => ({
                ...f,
                maxBudget: e.target.value ? Number(e.target.value) : null,
              }))
            }
            className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 py-1.5 text-xs font-medium"
          >
            {budgetPresets.map((bp) => (
              <option key={bp.label} value={bp.value ?? ''}>
                {bp.value ? `Budget: Up to ${bp.label}` : 'Any Budget'}
              </option>
            ))}
          </select>

          <select
            aria-label="Built-up area filter"
            value={`${filter.minAreaSqFt ?? ''}-${filter.maxAreaSqFt ?? ''}`}
            onChange={(e) => {
              const [minS, maxS] = e.target.value.split('-');
              setFilter((f) => ({
                ...f,
                minAreaSqFt: minS ? Number(minS) : null,
                maxAreaSqFt: maxS ? Number(maxS) : null,
              }));
            }}
            className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 py-1.5 text-xs font-medium"
          >
            {AREA_PRESETS.map((ap) => (
              <option key={ap.label} value={`${ap.min ?? ''}-${ap.max ?? ''}`}>
                {ap.label === 'Any' ? 'Any Built-up Area' : `Area: ${ap.label}`}
              </option>
            ))}
          </select>

          <select
            aria-label="Sort by"
            value={filter.sortBy}
            onChange={(e) =>
              setFilter((f) => ({
                ...f,
                sortBy: e.target.value as typeof f.sortBy,
              }))
            }
            className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 py-1.5 text-xs font-medium"
          >
            <option value="Newest">Sort: Verified First</option>
            <option value="PriceLowHigh">Price: Low–High</option>
            <option value="PriceHighLow">Price: High–Low</option>
            <option value="AreaHighLow">Area: Largest</option>
          </select>
        </div>

        {/* Expandable Multi-Location & Tolerance Panel */}
        <div className="flex justify-end">
          <button type="button" className="min-h-11 inline-flex items-center gap-1.5 px-3 text-xs font-semibold text-[#B84514] dark:text-[#F48A5D]" onClick={() => { setStaffType('All'); setTxMode('All'); resetFilter(); }}><RotateCcw className="w-4 h-4" aria-hidden="true" /> Clear filters</button>
        </div>
        {filtersExpanded && (
          <div id="staff-explore-advanced" className="pt-2.5 border-t border-[#F0EDE7] dark:border-[#232A30] space-y-3 text-xs">
            <div className="grid gap-2 lg:grid-cols-[2fr_1fr]">
              <fieldset><legend className="mb-1.5 font-semibold">Verification / lifecycle</legend>
            {/* Verification Filter */}
            <div className="flex flex-wrap items-center p-0.5 rounded-lg bg-[#F4F2EE] dark:bg-[#121619] border border-[#E6E3DD] dark:border-[#272E34]">
              {(isStaff
                ? (['All Active', 'Verified', 'Pending', 'Archive'] as const)
                : canSeeReverification
                  ? (['All Active', 'Verified', 'Pending'] as const)
                  : (['All Active', 'Verified'] as const)
              ).map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setFilter((f) => ({ ...f, verificationFilter: v }))}
                  aria-pressed={filter.verificationFilter === v}
                  className={`min-h-11 px-2.5 rounded-md text-xs font-medium whitespace-nowrap ${
                    filter.verificationFilter === v
                      ? 'bg-white dark:bg-[#20272C] text-[#202629] dark:text-[#F5F5F2] shadow-xs'
                      : 'text-[#646D72] dark:text-[#9AA3A8]'
                  }`}
                >
                  {v === 'All Active'
                    ? 'All Listings'
                    : v === 'Verified'
                      ? 'Confirmed'
                      : v === 'Pending'
                        ? 'Reverification Required'
                        : 'Closed / Archive'}
                </button>
              ))}
            </div>

              </fieldset>
              <div><label className="block mb-1.5 font-semibold">Exact inventory category</label>
          <select
            aria-label="Exact inventory category"
            value={filter.tab}
            onChange={(e) =>
              setFilter((f) => ({
                ...f,
                tab: e.target.value as InventoryTab | 'All',
              }))
            }
            className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 py-1.5 text-xs font-medium"
          >
            <option value="All">All Inventory Categories</option>
            {Object.values(InventoryTab).filter(t => ![InventoryTab.RESIDENTIAL_RENT, InventoryTab.RESIDENTIAL_RESALE, InventoryTab.UNDER_CONSTRUCTION].includes(t)).map((tab) => (
              <option key={tab} value={tab}>
                {tab}
              </option>
            ))}
          </select>

              </div>
            </div>
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="font-semibold text-[#525A5F] dark:text-[#A5AEB4]">
                  Multi-Select Micro-Markets ({filter.locations.length || 'All'})
                </span>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={filter.includeNearby}
                    onChange={(e) =>
                      setFilter((f) => ({ ...f, includeNearby: e.target.checked }))
                    }
                    className="accent-[#E96932]"
                  />
                  <span>Include Nearby Adjacency Belts</span>
                </label>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {CANONICAL_PUNE_LOCATIONS.slice(0, 16).map((loc) => {
                  const selected = filter.locations.includes(loc);
                  return (
                    <button
                      key={loc}
                      type="button"
                      onClick={() => toggleLocation(loc)}
                      className={`px-2.5 py-1 rounded-md border text-xs ${
                        selected
                          ? 'border-[#E96932] bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]'
                          : 'border-[#E2DFD8] dark:border-[#2C343A] text-[#525A5F] dark:text-[#A5AEB4]'
                      }`}
                    >
                      {loc}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-1.5">
                <span className="text-[#646D72] dark:text-[#9AA3A8]">Budget/Area Tolerance:</span>
                {[0, 10, 15, 25, 50].map((tol) => (
                  <button
                    key={tol}
                    type="button"
                    onClick={() => setFilter((f) => ({ ...f, tolerancePercent: tol }))}
                    className={`px-2 py-0.5 rounded font-mono-num ${
                      filter.tolerancePercent === tol
                        ? 'bg-[#202629] text-white dark:bg-[#F5F5F2] dark:text-[#121619]'
                        : 'bg-[#F4F2EE] dark:bg-[#20272C]'
                    }`}
                  >
                    +{tol}%
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  setStaffType('All');
                  setTxMode('All');
                  resetFilter();
                }}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#646D72] hover:text-[#202629] dark:hover:text-[#F5F5F2]"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Filters</span>
              </button>
            </div>
          </div>
        )}
      </div>


      </>)}

      {/* Results Header & Batch Shortlist Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs">
        <div className="text-[#646D72] dark:text-[#9AA3A8]" role="status" aria-live="polite">
          {!isStaff && viewMode === 'requirements' ? 'Requirement recommendations' : <>{!isStaff && viewMode !== 'geography' && filteredProperties.length>0 ? 'Showing '+publicPage.first+'–'+publicPage.last+' of ' : 'Showing '}
          <span className="font-mono-num font-semibold text-[#202629] dark:text-[#F5F5F2]">
            {filteredProperties.length}
          </span>{' '}
          properties</>}
          {compareIds.length > 0 && (
            <>
              {' · '}
              <button
                type="button"
                onClick={() => setRoute('compare')}
                className="font-semibold text-[#B84514] dark:text-[#F48A5D] hover:underline"
              >
                Compare ({compareIds.length}/{COMPARISON_LIMIT})
              </button>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="List or Map view"
            className="inline-flex items-center p-0.5 rounded-lg bg-[#F4F2EE] dark:bg-[#121619] border border-[#E6E3DD] dark:border-[#272E34]"
          >
            <button
              type="button"
              aria-pressed={displayLayout === 'list'}
              onClick={() => setDisplayLayout('list')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                displayLayout === 'list'
                  ? 'bg-[#0F1115] text-[#D4AF37] shadow-xs'
                  : 'text-[#646D72] dark:text-[#9AA3A8] hover:text-[#202629] dark:hover:text-[#F5F5F2]'
              }`}
            >
              <List className="w-3.5 h-3.5" aria-hidden="true" />
              <span>List</span>
            </button>
            <button
              type="button"
              aria-pressed={displayLayout === 'map'}
              onClick={() => setDisplayLayout('map')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                displayLayout === 'map'
                  ? 'bg-[#0F1115] text-[#D4AF37] shadow-xs'
                  : 'text-[#646D72] dark:text-[#9AA3A8] hover:text-[#202629] dark:hover:text-[#F5F5F2]'
              }`}
            >
              <MapIcon className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Map</span>
            </button>
          </div>

          {shortlistedItems.length > 0 && (
            <div className="flex items-center gap-2">
              <span className="font-mono-num font-medium">
                {shortlistedItems.length} in Shortlist
              </span>
              <button
                type="button"
                onClick={() => setRoute('saved')}
                className="inline-flex min-h-11 items-center gap-1.5 px-3 rounded-md bg-[#25D366] hover:bg-[#1EBE5B] text-white font-semibold"
              >
                <WhatsAppIcon className="w-3.5 h-3.5" />
                <span>Review shortlist ({shortlistedItems.length})</span>
              </button>
              <button
                type="button"
                onClick={clearShortlist}
                className="min-h-11 px-3 rounded-md border border-[#DCD8D0] dark:border-[#2F373D] text-[#646D72]"
              >
                Clear
              </button>
            </div>
          )}
        </div>
      </div>

      {inventoryLoadError && scopedProperties.length > 0 && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:bg-amber-950 dark:text-amber-100">
          <span>Live inventory refresh failed. Displayed records may not reflect current availability.</span>
          <button type="button" onClick={() => void refreshLiveWorkspace(false)} className="rounded-md border border-current px-3 py-2 font-semibold">Retry refresh</button>
        </div>
      )}
      {!isStaff && displayLayout === 'list' && (viewMode==='grid'||viewMode==='table') && publicPage.total>0 && <PublicPagination label="Property search results" {...publicPage} onPage={publicPage.setPage}/>}
      {/* Empty State / Interactive Map / High-Density 4-Column Grid / Table View */}
      {displayLayout === 'map' ? (
        <PuneCommercialMapView
          pins={buildVaultSafeMapPins(
            filteredProperties.map((p) => {
              const rawAmt = primaryAmountForProperty(p);
              const priceLabel = isPricePrivate(p)
                ? 'Price on Request'
                : rawAmt > 0
                  ? `${formatIndianCurrency(rawAmt)}${isRentalTab(p.tab) ? '/mo' : ''}`
                  : 'Price on Request';
              const areaVal = p.carpetAreaSqFt || p.builtUpAreaSqFt || 0;
              const areaLabel = areaVal > 0 ? `${formatNumber(areaVal)} sq.ft` : 'Area on Request';
              const pAny = p as { media?: Array<{ url?: string }>; photos?: string[]; coverImageUrl?: string };
              const imgCandidate =
                pAny.coverImageUrl ??
                (Array.isArray(pAny.photos) && pAny.photos.length > 0 ? pAny.photos[0] : null) ??
                (Array.isArray(pAny.media) && pAny.media.length > 0 ? pAny.media[0]?.url : null);
              return {
                id: p.id,
                title: p.projectName || p.propertyType || 'Commercial Space',
                locality: p.location || 'Pune',
                lat: (p as any).latitude ?? (p as any).lat ?? null,
                lng: (p as any).longitude ?? (p as any).lng ?? null,
                badge: p.tab || p.propertyType || 'Commercial',
                priceLabel,
                areaLabel,
                href: `/property/${encodeURIComponent(p.id)}`,
                imageUrl: typeof imgCandidate === 'string' ? imgCandidate : null,
              };
            })
          )}
          emptyLabel="No matching properties found. Adjust filters to see commercial locations on the map."
        />
      ) : !isStaff && viewMode === 'requirements' ? <PublicRequirementRecommendations key={activeAccount.id} inventory={properties} inventoryLoadError={inventoryLoadError} shortlistIds={shortlistIds} onOpenProperty={openPropertyPage} onToggleShortlist={toggleShortlist}/> : !isStaff && viewMode === 'geography' ? (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
          <div className="min-w-0 xl:col-span-6 order-2 xl:order-1 space-y-3">
            {filteredProperties.length === 0 ? (
              <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-8 text-center space-y-2.5">
                <div className="text-sm font-semibold">No matching inventory found</div>
                <p className="text-xs text-[#646D72] dark:text-[#9AA3A8] max-w-md mx-auto">
                  Try clearing active filters or enabling nearby location belts to view properties alongside the map.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <button type="button" onClick={resetAllPublicFilters} className="min-h-11 px-4 py-2 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold">
                    Reset All Filters
                  </button>
                  <button type="button" onClick={() => setViewMode('requirements')} className="min-h-11 px-4 py-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] text-xs font-semibold hover:border-[#E96932]">
                    Match Requirement
                  </button>
                </div>
              </div>
            ) : (
              <>
                <PublicPagination label="Map split search results" {...publicPage} onPage={publicPage.setPage} />
                {renderPropertyCards('grid grid-cols-1 md:grid-cols-2 xl:grid-cols-1 gap-3')}
              </>
            )}
          </div>
          <div className="min-w-0 xl:col-span-6 order-1 xl:order-2 xl:sticky xl:top-20">
            <GeographicDiscovery scope={pageScope} filtered={filteredProperties} inventory={properties} projects={projects} inventoryLoadError={inventoryLoadError} onOpenProperty={openPropertyPage}/>
          </div>
        </div>
      ) : filteredProperties.length === 0 ? (
        inventoryLoadError && scopedProperties.length === 0 ? (
          <div className="rounded-xl border border-[#F59E0B]/40 bg-[#FFFBEB] dark:bg-[#2A2112] p-8 text-center space-y-2.5">
            <div className="text-sm font-semibold text-[#92400E] dark:text-[#FCD34D]">
              Live inventory database temporarily unavailable
            </div>
            <p className="text-xs text-[#92400E]/90 dark:text-[#FCD34D]/90 max-w-lg mx-auto">
              {isStaff ? inventoryLoadError : 'Please retry shortly or contact TLC for assistance.'}
            </p>
            <button
              type="button"
              onClick={() => void refreshLiveWorkspace(false)}
              className="px-4 py-1.5 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold"
            >
              Retry Live Inventory
            </button>
          </div>
        ) : (
          <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-10 text-center space-y-2.5">
            <div className="text-sm font-semibold">No matching inventory found</div>
            <p className="text-xs text-[#646D72] dark:text-[#9AA3A8] max-w-md mx-auto">
              Try increasing tolerance flexibility, enabling nearby location belts, or clearing active filters.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setStaffType('All');
                  resetAllPublicFilters();
                }}
                className="min-h-11 px-4 py-2 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E96932]"
              >
                Reset All Filters
              </button>
              {!isStaff && (
                <>
                  <button
                    type="button"
                    onClick={() => setViewMode('requirements')}
                    className="min-h-11 px-4 py-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] text-xs font-semibold hover:border-[#E96932] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E96932]"
                  >
                    Match Requirement
                  </button>
                  <a
                    href={`https://wa.me/919766880099?text=${encodeURIComponent('Hi TLC, please help me find a commercial property in Pune.\nTransaction: \nLocation: \nArea: \nBudget: ')}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#166534] hover:bg-[#14532D] text-white text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E96932]"
                  >
                    <WhatsAppIcon className="w-4 h-4" /> Send Your Requirement
                  </a>
                </>
              )}
            </div>
          </div>
        )
      ) : viewMode === 'grid' ? (
        renderPropertyCards('grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 sm:gap-5')
      ) : canSearchPrivate ? (
        <ul aria-label="Super Admin inventory" className="divide-y divide-[#E6E3DD] rounded-xl border border-[#E6E3DD] bg-white dark:divide-[#343D44] dark:border-[#343D44] dark:bg-[#171C20]">
          {filteredProperties.map(p => {
            const amount = primaryAmountForProperty(p);
            const verified = p.verificationStatus === VerificationStatus.VERIFIED;
            const linkedProject = p.projectId ? projects.find(pr => pr.id === p.projectId) : undefined;
            const unitCover =
              (!p.coverImageIsProjectFallback && p.coverImageUrl) ||
              (p.mediaItems?.find(m => m?.url && (!m.scope || m.scope === 'UNIT') && m.isCover)?.url) ||
              (p.mediaItems?.find(m => m?.url && (!m.scope || m.scope === 'UNIT'))?.url) ||
              (p.images?.find(u => typeof u === 'string' && u.trim().length > 0)) ||
              '';
            const buildingCover =
              (p.coverImageIsProjectFallback && p.coverImageUrl) ||
              linkedProject?.coverImageUrl ||
              '';
            const thumbUrl = unitCover || buildingCover;
            const isBuildingFallback = !unitCover && Boolean(buildingCover);
            const pocName =
              (p.ownerName && p.ownerName !== 'TLC Protected Owner' ? p.ownerName.trim() : '') ||
              (p.brokerName ? p.brokerName.trim() : '');
            const pocPhone = (p.ownerPhone || p.brokerPhone || '').trim();
            const telHref = pocPhone ? `tel:${pocPhone.replace(/[^+\d]/g, '')}` : '';
            const unitLabel = p.unitNumber?.trim()
              ? `Unit ${p.unitNumber.trim()}${p.floor?.trim() ? ` · Floor ${p.floor.trim()}` : ''}`
              : `Unit —${p.floor?.trim() ? ` · Floor ${p.floor.trim()}` : ''}`;

            return (
              <li key={p.id} className="grid min-w-0 grid-cols-2 items-start gap-x-2.5 gap-y-2 px-2.5 py-2.5 text-xs sm:gap-x-3 sm:px-3 sm:py-3 lg:grid-cols-[minmax(0,2.2fr)_minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)_auto]">
                <div className="col-span-2 flex min-w-0 items-start gap-2.5 lg:col-span-1">
                  <button
                    type="button"
                    onClick={() => onOpenProperty(p)}
                    aria-label={`Open ${p.projectName} ${p.propertyCode}`}
                    className="relative h-16 w-16 sm:h-20 sm:w-20 shrink-0 overflow-hidden rounded-lg border border-[#E6E3DD] dark:border-[#343D44] bg-[#F4F2EE] dark:bg-[#121619]"
                  >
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
                    {isBuildingFallback && (
                      <span className="absolute bottom-1 left-1 rounded bg-[#121619]/80 px-1.5 py-0.5 text-[9px] font-semibold leading-none text-white">
                        Building
                      </span>
                    )}
                  </button>
                  <button type="button" onClick={() => onOpenProperty(p)} className="min-w-0 flex-1 min-h-11 break-words text-left">
                    <span className="block text-sm font-semibold leading-snug text-[#202629] dark:text-[#F5F5F2]">{p.projectName}</span>
                    <span className="mt-0.5 inline-flex items-center rounded-md bg-[#FFF1EB] px-1.5 py-0.5 text-[11px] font-semibold text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]">
                      {unitLabel}
                    </span>
                    {isStaff && countUnitPhotos(p) === 0 && (
                      <span className="ml-1.5 mt-0.5 inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-1.5 py-0.5 text-[10px] font-bold text-red-700 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-200">
                        No Unit Photos
                      </span>
                    )}
                    <span className="mt-0.5 block text-[11px] text-[#646D72] dark:text-[#9AA3A8]">{p.propertyCode} · {p.location} · {p.transactionType}</span>
                  </button>
                </div>
                <div className="break-words min-w-0">
                  {showOwner && (pocName || pocPhone) ? (
                    <div className="space-y-0.5">
                      <span className="block font-semibold text-[#202629] dark:text-[#F5F5F2]">
                        {pocName || 'Owner / POC'}
                      </span>
                      {pocPhone && (
                        <a
                          href={telHref}
                          className="inline-flex items-center gap-1 font-mono-num text-[11px] font-semibold text-[#B84514] hover:underline dark:text-[#F48A5D]"
                        >
                          <Phone className="h-3 w-3 shrink-0" aria-hidden="true" />
                          <span>{pocPhone}</span>
                        </a>
                      )}
                    </div>
                  ) : (
                    <span className="block font-semibold text-[#646D72] dark:text-[#9AA3A8]">Owner details protected</span>
                  )}
                  <span className="block text-[11px]">{p.propertyType} · {p.furnishing || '—'}</span>
                  <span className="block text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                    {p.carpetAreaSqFt > 0 ? formatNumber(p.carpetAreaSqFt) + ' sq.ft carpet' : '—'}{p.builtUpAreaSqFt ? ' · ' + formatNumber(p.builtUpAreaSqFt) + ' sq.ft BUA' : ''}
                  </span>
                </div>
                <div>
                  <span className="block font-semibold">{amount > 0 ? formatIndianCurrency(amount, isRentalTab(p.tab)) : 'Price on Request'}</span>
                  {formatRateForBasis(p, AreaRateBasis.BUILT_UP, false)}
                </div>
                <div>
                  <span className={verified ? 'font-semibold text-green-700 dark:text-green-300' : 'font-semibold text-amber-800 dark:text-amber-300'}>
                    {verified ? 'TLC Verified' : 'Needs verification'}
                  </span>
                  <span className="block">{p.approvalStatus} · {p.availabilityStatus}</span>
                </div>
                <div className="flex flex-wrap justify-end gap-1">
                  <button type="button" aria-label={'Shortlist ' + p.propertyCode} aria-pressed={shortlistIds.includes(p.id)}
                    onClick={() => toggleShortlist(p.id)} className="grid h-11 w-11 place-items-center rounded-lg border">
                    <Bookmark className="h-4 w-4" fill={shortlistIds.includes(p.id) ? 'currentColor' : 'none'} />
                  </button>
                  <button type="button" aria-label={'Edit ' + p.propertyCode} title="Edit listing" onClick={() => startUploadProperty(p)} className="grid h-11 w-11 place-items-center rounded-lg border">
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button type="button" aria-label={'Share ' + p.propertyCode + ' on WhatsApp'} title="Share on WhatsApp" onClick={() => onShareProperties([p])} className="grid h-11 w-11 place-items-center rounded-lg bg-green-800 text-white">
                    <WhatsAppIcon className="h-5 w-5" />
                  </button>
                </div>
                {showOwner && <div className="col-span-2 min-w-0 lg:col-span-full flex flex-col gap-2 border-t border-[#ECE9E3] dark:border-[#343D44] pt-1.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button type="button" aria-expanded={privateRow === p.id} aria-label={'Private contacts for ' + p.propertyCode} onClick={() => setPrivateRow(current => current === p.id ? null : p.id)} className="min-h-11 rounded-lg border px-2.5 font-semibold text-left">{privateRow === p.id ? 'Hide private contacts' : 'Owner / broker contacts'}</button>
                    <button type="button" aria-label={'Review publication for ' + p.propertyCode} onClick={() => startUploadProperty(p)} className="min-h-11 rounded-lg border border-[#E96932] px-2.5 font-semibold text-[#B84514] dark:text-[#F48A5D]">Review &amp; publish</button>
                    {countUnitPhotos(p) === 0 && (
                      <button
                        type="button"
                        aria-label={'Add photo for ' + p.propertyCode}
                        onClick={() => {
                          if (typeof window !== 'undefined') {
                            const qs = new URLSearchParams({
                              mode: 'unit_photos',
                              targetKind: 'unit',
                              targetId: p.id,
                              ...(p.projectId ? { projectId: p.projectId } : {}),
                            });
                            window.history.pushState(null, '', `/share-intake?${qs.toString()}`);
                          }
                          setRoute('share-intake');
                        }}
                        className="min-h-11 inline-flex items-center gap-1 rounded-lg border border-red-300 bg-red-50 px-2.5 font-semibold text-red-800 hover:bg-red-100 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200"
                      >
                        <Camera className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>+ Add Photo</span>
                      </button>
                    )}
                  </div>
                  {privateRow === p.id && <AdminCard key={activeAccount.id + ':' + p.id} property={p}/>}
                </div>}
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#ECE9E3] dark:border-[#252C32] text-[#646D72] dark:text-[#9AA3A8]">
                <th className="py-2.5 px-3 font-medium">Code</th>
                <th className="py-2.5 px-3 font-medium">Project</th>
                <th className="py-2.5 px-3 font-medium">Location</th>
                <th className="py-2.5 px-3 font-medium">Type</th>
                <th className="py-2.5 px-3 font-medium text-right">Carpet</th>
                <th className="py-2.5 px-3 font-medium text-right">Built-up</th>
                <th className="py-2.5 px-3 font-medium">Furnishing</th>
                <th className="py-2.5 px-3 font-medium text-right">Rent / Price</th>
                <th className="py-2.5 px-3 font-medium text-right">Rate (Built-up)</th>
                <th className="py-2.5 px-3 font-medium">Status</th>
                <th className="py-2.5 px-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0EDE7] dark:divide-[#232A30]">
              {displayedProperties.map((p) => {
                const isRental = isRentalTab(p.tab);
                const amount = primaryAmountForProperty(p);
                return (
                  <tr
                    key={p.id}
                    className="hover:bg-[#F8F7F4] dark:hover:bg-[#1D2429] transition-colors"
                  >
                    <td className="py-2 px-3 font-mono-num font-semibold whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => isStaff ? onOpenProperty(p) : openPropertyPage(p)}
                        className="min-h-11 inline-flex items-center hover:text-[#E96932] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E96932] rounded"
                      >
                        {p.propertyCode}
                      </button>
                    </td>
                    <td className="py-2 px-3 font-medium">
                      <button
                        type="button"
                        onClick={() => isStaff ? onOpenProperty(p) : openPropertyPage(p)}
                        className="min-h-11 text-left hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E96932] rounded"
                      >
                        {p.projectName}
                        {isStaff && p.unitNumber ? ` (${p.unitNumber})` : ''}
                      </button>
                    </td>
                    <td className="py-2 px-3 text-[#525A5F] dark:text-[#A5AEB4]">{p.location}</td>
                    <td className="py-2 px-3 whitespace-nowrap">{p.propertyType || p.tab}</td>
                    <td className="py-2 px-3 text-right font-mono-num whitespace-nowrap">
                      {p.carpetAreaSqFt > 0 ? `${formatNumber(p.carpetAreaSqFt)} sq.ft` : '—'}
                    </td>
                    <td className="py-2 px-3 text-right font-mono-num whitespace-nowrap text-[#646D72] dark:text-[#9AA3A8]">
                      {p.builtUpAreaSqFt ? `${formatNumber(p.builtUpAreaSqFt)} sq.ft` : '—'}
                    </td>
                    <td className="py-2 px-3 whitespace-nowrap">{p.furnishing || '—'}</td>
                    <td className="py-2 px-3 text-right font-mono-num font-semibold whitespace-nowrap">
                      {amount > 0 ? formatIndianCurrency(amount, isRental) : 'Price on Request'}
                    </td>
                    <td className="py-2 px-3 text-right font-mono-num whitespace-nowrap">
                      {formatRateForBasis(p, AreaRateBasis.BUILT_UP, false)}
                    </td>
                    <td className="py-2 px-3 whitespace-nowrap">
                      {p.verificationStatus === VerificationStatus.VERIFIED
                        ? `${p.availabilityStatus} · TLC Verified`
                        : p.approvalStatus === 'Approved' && /^WA-/i.test(p.propertyCode) ? 'Availability subject to confirmation' : 'Availability Requires Reconfirmation · Reverification Required'}
                    </td>
                    <td className="py-2 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => toggleShortlist(p.id)}
                          className="min-h-11 px-2.5 rounded-lg text-[#B84514] dark:text-[#F48A5D] font-medium hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E96932]"
                        >
                          {shortlistIds.includes(p.id) ? 'Shortlisted' : 'Shortlist'}
                        </button>
                        <button
                          type="button"
                          onClick={() => onShareProperties([p])}
                          aria-label="WhatsApp"
                          title="Share on WhatsApp"
                          className="inline-flex items-center justify-center min-h-11 min-w-11 rounded-lg bg-[#25D366] hover:bg-[#1EBE5B] text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E96932]"
                        >
                          <WhatsAppIcon className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {!isStaff && compareIds.length > 0 ? (
        <PropertyCompareDrawer
          items={compareIds
            .map((id) => properties.find((p) => p.id === id))
            .filter((p): p is PropertyItem => Boolean(p))
            .map((p) => ({
              id: p.id,
              propertyCode: p.propertyCode,
              projectName: p.projectName,
              location: p.location,
              propertyType: p.propertyType,
              transactionType: p.transactionType,
              carpetAreaSqFt: p.carpetAreaSqFt,
              builtUpAreaSqFt: p.builtUpAreaSqFt,
              priceOrRent: p.priceOrRent,
              priceSale: p.priceSale,
              furnishing: p.furnishing,
              canonicalUrl: `https://www.theleasingcompany.in/properties?q=${encodeURIComponent(p.propertyCode || p.id)}`,
            }))}
          onRemove={(id) => toggleCompare(id)}
          onClear={clearCompare}
        />
      ) : null}
      <RequirementMatcherModal
        open={matcherOpen}
        properties={properties.map((p) => ({
          id: p.id,
          propertyCode: p.propertyCode,
          projectName: p.projectName,
          location: p.location,
          propertyType: p.propertyType,
          transactionType: p.transactionType,
          tab: p.tab,
          carpetAreaSqFt: p.carpetAreaSqFt,
          builtUpAreaSqFt: p.builtUpAreaSqFt,
          priceOrRent: p.priceOrRent,
          priceSale: p.priceSale,
          furnishing: p.furnishing,
          isPublic: true,
        }))}
        onClose={() => setMatcherOpen(false)}
      />
      <ShortlistFloatingBar ids={shortlistIds} onClear={clearShortlist} />
    </div>
  );
};
