import { isPricePrivate } from '../utils/publicPrice';
import { evaluateListingFreshness } from '../utils/listingFreshness';
import { useTraffic } from '../lib/traffic';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  Award,
  Bookmark,
  Briefcase,
  Building2,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Edit3,
  ExternalLink,
  Film,
  GitCompare,
  MapPin,
  Phone,
  Printer,
  ShieldAlert,
  ShieldCheck,
  Video,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  AreaRateBasis,
  AvailabilityStatus,
  DirectoryProject,
  PropertyItem,
  PropertyMediaItem,
  UserRole,
  VerificationStatus,
} from '../types/tlc';
import { tlcApi } from '../lib/apiClient';
import {
  calculateRateForBasis,
  formatRateValue,
  formatIndianCurrency,
  formatNumber,
  isRentalTab,
  primaryAmountForProperty,
  maskPhoneNumber,
} from '../utils/calculations';
import {
  matchProjectForProperty,
  normalizeMediaDisplayCategory,
  resolvePropertyMedia,
} from '../utils/projectMedia';
import { applyPageSeoMeta, buildVaultSafePropertyJsonLd } from '../utils/seoMeta';
import {
  sanitizePublicDeveloperName,
  sanitizePublicReraNumber,
} from '../utils/projectDirectoryClassifier';
import { getCanonicalPropertyUrl } from '../utils/whatsapp';
import {
  buildPropertySeoPath,
  findPropertyInListBySlugOrCode,
  resolvePrimaryPropertyCodeFromSlug,
  scrubSeoText,
} from '../utils/seoUrls';
import {
  selectPublicDetailResponse,
  selectRelatedPublicProperties,
  publicDetailMap,
} from '../utils/publicDetailDiscovery';
import { canAccessRoute, isInternalStaffRole } from '../utils/permissions';
import { useTlcStore } from '../store/useTlcStore';
import { WhatsAppIcon } from '../components/WhatsAppIcon';
import { SlidingPhoto } from '../components/PhotoSlider';
import { REPRESENTATIVE_IMAGE_LABEL, getPropertyFallbackUrl } from '../lib/fallbackMedia';
import { FinancialYieldBreakdown } from '../components/FinancialYieldBreakdown';
import { CommercialCalculatorCard } from '../components/CommercialCalculatorCard';
import { PropertyReelModal } from '../components/PropertyReelModal';
import { BrokerWhiteLabelModal } from '../components/BrokerWhiteLabelModal';
import { MarketingCopyPackModal } from '../components/MarketingCopyPackModal';
import { buildPropertyMarketingPack } from '../utils/marketingCopyPack';
import { buildPropertyReelStoryboard } from '../utils/propertyReelBuilder';
import { PropertyTearSheetPrint } from '../components/PropertyTearSheetPrint';
import { buildVaultSafeTearSheetData } from '../utils/propertyTearSheet';
import {
  buildSanitizedWhatsAppPitch,
  buildWhatsAppPitchShareUrl,
} from '../utils/whatsappPitchBuilder';
import { StickyEnquiryBookingRail } from '../components/StickyEnquiryBookingRail';
import {
  buildSourceCpConfirmUrl,
  buildWaEnquiryMessage,
  formatRelativeLastPosted,
} from '../utils/waDumpSimple';

interface PropertyDetailPageProps {
  onShareWhatsApp: (property: PropertyItem) => void;
  onEditProperty?: (property: PropertyItem) => void;
}

interface HeroMediaSlide {
  id: string;
  url: string;
  category: string;
  caption?: string;
  groupKey: 'UNIT' | 'PROJECT';
  isInherited: boolean;
  provenanceShortLabel: string;
  towerName?: string;
}

function safeHttpsVideoUrl(raw?: string | null): string | null {
  const trimmed = (raw || '').trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

function formatFloorBadge(rawFloor?: string | null): string | null {
  const trimmed = (rawFloor || '').trim();
  if (!trimmed || trimmed === '-') return null;
  return /floor|ground|mezzanine|basement|rooftop|penthouse/i.test(trimmed)
    ? trimmed
    : `Floor ${trimmed}`;
}

export const PropertyDetailPage: React.FC<PropertyDetailPageProps> = ({
  onShareWhatsApp,
  onEditProperty,
}) => {
  const {
    selectedPropertySlug,
    properties,
    projects,
    centralMediaLibrary,
    inventoryLoadError,
    activeReferral,
    myReferralToken,
    activeAccount,
    isAuthenticated,
    isStaffSession,
    portalView,
    canRevealPhones,
    filter,
    shortlistIds,
    compareIds,
    toggleShortlist,
    toggleCompare,
    setRoute,
    openProjectPage,
    openPropertyPage,
    fetchConfidentialVault,
    notify,
  } = useTlcStore();

  // Strictly gated to authenticated, active internal TLC staff in Admin view
  const isStaff = Boolean(
    isAuthenticated &&
      isStaffSession &&
      portalView === 'admin' &&
      activeAccount.status === 'Active' &&
      isInternalStaffRole(activeAccount.role)
  );

  const [fetchedProperty, setFetchedProperty] = useState<PropertyItem | null>(null);
  const [fetchedProject, setFetchedProject] = useState<DirectoryProject | null>(null);
  const [fetchedCentralMedia, setFetchedCentralMedia] = useState<PropertyMediaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFoundError, setNotFoundError] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedPitch, setCopiedPitch] = useState(false);
  const [reelModalOpen, setReelModalOpen] = useState(false);
  const [flyerModalOpen, setFlyerModalOpen] = useState(false);
  const [brokerShareModalOpen, setBrokerShareModalOpen] = useState(false);
  const [marketingModalOpen, setMarketingModalOpen] = useState(false);

  // Hero carousel & fullscreen zoom lightbox state
  const [heroScope, setHeroScope] = useState<'ALL' | 'UNIT' | 'PROJECT'>('ALL');
  const [heroIndex, setHeroIndex] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [lightboxZoomed, setLightboxZoomed] = useState(false);
  const [touchStartX, setTouchStartX] = useState<number | null>(null);
  const [failedUrls, setFailedUrls] = useState<Record<string, boolean>>({});
  const lightboxDialogRef = useRef<HTMLDivElement>(null);
  const lightboxCloseRef = useRef<HTMLButtonElement>(null);

  // Staff Confidential Vault (only loaded & rendered when `isStaff === true`)
  const [vaultDetails, setVaultDetails] = useState<{
    unitNumber: string;
    ownerName: string;
    ownerPhone: string;
    brokerName?: string;
    brokerPhone?: string;
    source: string;
    remarks: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    const slug = (selectedPropertySlug || '').trim();
    setNotFoundError(null);
    setVaultDetails(null);
    setHeroScope('ALL');
    setHeroIndex(0);
    setLightboxOpen(false);
    setLightboxZoomed(false);
    setFailedUrls({});

    if (!slug) {
      setLoading(false);
      setNotFoundError('Property identifier missing.');
      return () => {
        active = false;
      };
    }

    const load = async () => {
      setLoading(true);
      const lookupCode = resolvePrimaryPropertyCodeFromSlug(slug, properties);
      const res = await tlcApi.getPublicPropertyDetail(lookupCode);
      if (!active) return;
      const accepted =
        res.ok && res.data?.property
          ? isStaff
            ? res.data.property
            : selectPublicDetailResponse(res.data.property, lookupCode) ??
              selectPublicDetailResponse(res.data.property, res.data.property.propertyCode)
          : null;
      if (accepted && res.data) {
        setFetchedProperty(accepted);
        setFetchedProject(res.data.project);
        setFetchedCentralMedia(res.data.centralMediaLibrary || []);
        setNotFoundError(null);
      } else {
        const localMatch = findPropertyInListBySlugOrCode(properties, slug);
        if (localMatch && isStaff) {
          setFetchedProperty(localMatch);
          setFetchedProject(matchProjectForProperty(localMatch, projects));
        } else {
          setFetchedProperty(null);
          setNotFoundError(
            res.message || 'This property is unavailable or awaiting verification.'
          );
        }
      }
      setLoading(false);
    };

    void load();
    return () => {
      active = false;
    };
  }, [selectedPropertySlug, isStaff]);

  const property = useMemo(() => {
    if (fetchedProperty) {
      if (isStaff) return fetchedProperty;
      const lookupCode = resolvePrimaryPropertyCodeFromSlug(selectedPropertySlug || '', properties);
      return (
        selectPublicDetailResponse(fetchedProperty, lookupCode) ??
        selectPublicDetailResponse(fetchedProperty, fetchedProperty.propertyCode)
      );
    }
    if (!selectedPropertySlug) return null;
    const local = findPropertyInListBySlugOrCode(properties, selectedPropertySlug);
    return isStaff ? local ?? null : null;
  }, [fetchedProperty, selectedPropertySlug, properties, isStaff]);
  useTraffic(property ? 'property-detail' : '', isStaffSession, property?.id);

  // Upgrade legacy /properties/:code or short /property/:code URL in browser bar to full descriptive SEO URL & sync client SEO metadata
  useEffect(() => {
    if (!property || typeof window === 'undefined' || typeof document === 'undefined') return;
    const canonicalPath = buildPropertySeoPath(property);
    if (window.location.pathname !== canonicalPath) {
      try {
        window.history.replaceState(
          window.history.state,
          '',
          `${canonicalPath}${window.location.search}${window.location.hash}`
        );
      } catch {
        // Ignore restricted history contexts
      }
    }

    const isLeaseTx = isRentalTab(property.tab);
    const pricePrivate = isPricePrivate(property);
    const amt = !pricePrivate ? primaryAmountForProperty(property) : 0;
    const priceText = amt > 0 ? formatIndianCurrency(amt, isLeaseTx) : 'Price on Request';
    const cleanProj = scrubSeoText(property.projectName);
    const cleanType = scrubSeoText(property.propertyType || property.tab) || 'Commercial Space';
    const cleanLoc = scrubSeoText(property.location) || 'Pune';
    const isPreLeased =
      property.tab === 'Pre - Leased' || /pre[\s-]*leased/i.test(property.transactionType || '');
    const txHeading = isPreLeased
      ? `Pre-Leased ${cleanType}`
      : `${cleanType} for ${isLeaseTx ? 'Lease' : 'Sale'}`;
    const pageTitle = `${cleanProj ? `${cleanProj} — ${txHeading}` : txHeading} in ${cleanLoc}, Pune (${property.propertyCode}) | The Leasing Company`;
    const areaSqFt =
      property.builtUpAreaSqFt != null && property.builtUpAreaSqFt > 0
        ? property.builtUpAreaSqFt
        : property.carpetAreaSqFt > 0
          ? property.carpetAreaSqFt
          : null;
    const areaText =
      property.builtUpAreaSqFt != null && property.builtUpAreaSqFt > 0
        ? `${formatNumber(property.builtUpAreaSqFt)} sq.ft Built-up`
        : property.carpetAreaSqFt > 0
          ? `${formatNumber(property.carpetAreaSqFt)} sq.ft Carpet`
          : '';
    const pageDesc = [
      cleanProj,
      txHeading,
      `${cleanLoc}, Pune`,
      areaText,
      scrubSeoText(property.furnishing),
      priceText,
    ]
      .filter(Boolean)
      .join(' · ');

    const canonicalHref = getCanonicalPropertyUrl(property);
    const coverUrl =
      property.images?.find((u) => typeof u === 'string' && /^https:\/\//i.test(u)) || null;

    return applyPageSeoMeta({
      title: pageTitle,
      description: pageDesc,
      canonicalUrl: canonicalHref,
      ogImage: coverUrl ?? undefined,
      noindex: false,
      jsonLd: buildVaultSafePropertyJsonLd({
        title: cleanProj ? `${cleanProj} — ${txHeading}` : txHeading,
        locality: cleanLoc,
        url: canonicalHref,
        description: pageDesc,
        transactionType: isPreLeased ? 'Pre-Leased' : isLeaseTx ? 'Lease' : 'Sale',
        areaSqFt,
        priceInr: amt > 0 ? amt : null,
        imageUrl: coverUrl,
      }),
    });
  }, [
    property?.id,
    property?.propertyCode,
    property?.projectName,
    property?.location,
    property?.propertyType,
    property?.tab,
  ]);

  useEffect(() => {
    let active = true;
    if (!property?.id || !isStaff) {
      setVaultDetails(null);
      return;
    }
    void fetchConfidentialVault(property.id).then((res) => {
      if (active && res.ok && res.vault) {
        setVaultDetails({
          unitNumber: res.vault.unitNumber,
          ownerName: res.vault.ownerName,
          ownerPhone: res.vault.ownerPhone,
          brokerName: res.vault.brokerName,
          brokerPhone: res.vault.brokerPhone,
          source: res.vault.source,
          remarks: res.vault.remarks,
        });
      }
    });
    return () => {
      active = false;
    };
  }, [property?.id, isStaff, fetchConfidentialVault]);

  const effectiveProjects = useMemo(() => {
    const map = new Map<string, DirectoryProject>();
    for (const p of projects) map.set(p.id, p);
    if (fetchedProject) map.set(fetchedProject.id, fetchedProject);
    return Array.from(map.values());
  }, [projects, fetchedProject]);

  const effectiveCentralMedia = useMemo(() => {
    const map = new Map<string, PropertyMediaItem>();
    for (const m of centralMediaLibrary) map.set(m.id, m);
    for (const m of fetchedCentralMedia) {
      if (!map.has(m.id)) map.set(m.id, m);
    }
    return Array.from(map.values());
  }, [centralMediaLibrary, fetchedCentralMedia]);

  const parentProject = useMemo(() => {
    if (!property) return fetchedProject;
    return fetchedProject || matchProjectForProperty(property, effectiveProjects);
  }, [property, fetchedProject, effectiveProjects]);

  const resolvedMedia = useMemo(() => {
    if (!property) return null;
    return resolvePropertyMedia(property, effectiveCentralMedia, effectiveProjects, isStaff);
  }, [property, effectiveCentralMedia, effectiveProjects, isStaff]);

  const reelStoryboard = useMemo(() => {
    if (!property || !resolvedMedia) return null;
    const isLease = isRentalTab(property.tab);
    const safeAmount = !isPricePrivate(property) ? primaryAmountForProperty(property) : 0;
    return buildPropertyReelStoryboard(
      {
        id: property.id,
        propertyCode: property.propertyCode,
        projectName: property.projectName,
        location: property.location,
        propertyType: property.propertyType,
        transactionType: property.transactionType || (isLease ? 'Lease' : 'Sale'),
        carpetAreaSqFt: property.carpetAreaSqFt,
        builtUpAreaSqFt: property.builtUpAreaSqFt,
        priceOrRent: isLease ? safeAmount : 0,
        priceSale: isLease ? 0 : safeAmount,
        furnishing: property.furnishing,
        images: resolvedMedia.actualUnitPhotos.map((m) => m.url),
      },
      {
        officialName: parentProject?.officialName || property.projectName,
        locality: parentProject?.locality || property.location,
        coverImageUrl: resolvedMedia.projectBuildingPhotos[0]?.url || null,
        images: resolvedMedia.projectBuildingPhotos.map((m) => m.url),
      }
    );
  }, [property, resolvedMedia, parentProject]);

  const tearSheetData = useMemo(() => {
    if (!property || !resolvedMedia) return null;
    const isLease = isRentalTab(property.tab);
    const safeAmount = !isPricePrivate(property) ? primaryAmountForProperty(property) : 0;
    return buildVaultSafeTearSheetData(
      {
        id: property.id,
        propertyCode: property.propertyCode,
        projectName: property.projectName,
        location: property.location,
        propertyType: property.propertyType,
        transactionType: property.transactionType || (isLease ? 'Lease' : 'Sale'),
        carpetAreaSqFt: property.carpetAreaSqFt,
        builtUpAreaSqFt: property.builtUpAreaSqFt,
        priceOrRent: isLease ? safeAmount : 0,
        priceSale: isLease ? 0 : safeAmount,
        furnishing: property.furnishing,
        availabilityStatus: property.availabilityStatus,
        images: resolvedMedia.actualUnitPhotos.map((m) => m.url),
      },
      {
        officialName: parentProject?.officialName || property.projectName,
        locality: parentProject?.locality || property.location,
        developerName: sanitizePublicDeveloperName(parentProject?.developerName),
        reraNumber: sanitizePublicReraNumber(parentProject?.reraNumber),
        possessionStatus: parentProject?.constructionStatus,
        coverImageUrl: resolvedMedia.projectBuildingPhotos[0]?.url || null,
        images: resolvedMedia.projectBuildingPhotos.map((m) => m.url),
      }
    );
  }, [property, resolvedMedia, parentProject]);

  const allHeroSlides: HeroMediaSlide[] = useMemo(() => {
    if (!resolvedMedia) return [];
    const unitSlides: HeroMediaSlide[] = resolvedMedia.actualUnitPhotos.map((item) => ({
      id: item.id,
      url: item.url,
      category: normalizeMediaDisplayCategory({
        category: item.category,
        scope: 'UNIT',
        caption: item.caption,
        url: item.url,
        id: item.id,
      }),
      caption: item.caption,
      groupKey: 'UNIT',
      isInherited: false,
      provenanceShortLabel: 'Unit Photo',
      towerName: item.towerName,
    }));
    const buildingSlides: HeroMediaSlide[] = resolvedMedia.projectBuildingPhotos.map((item) => ({
      id: item.id,
      url: item.url,
      category: normalizeMediaDisplayCategory({
        category: item.category,
        scope: item.scope || 'PROJECT',
        caption: item.caption,
        url: item.url,
        id: item.id,
        isProjectCover: item.isProjectCover,
      }),
      caption: item.caption,
      groupKey: 'PROJECT',
      isInherited: true,
      provenanceShortLabel:
        item.inheritedBadgeText === "Artist's impression" ? "Artist's Impression" : 'Building Photo',
      towerName: item.towerName,
    }));
    return [...unitSlides, ...buildingSlides];
  }, [resolvedMedia]);

  const heroSlides = useMemo(() => {
    if (heroScope === 'ALL') return allHeroSlides;
    const scoped = allHeroSlides.filter((s) => s.groupKey === heroScope);
    return scoped.length > 0 ? scoped : allHeroSlides;
  }, [allHeroSlides, heroScope]);

  const safeHeroIndex =
    heroSlides.length > 0 ? Math.min(heroIndex, heroSlides.length - 1) : 0;
  const activeHeroSlide = heroSlides[safeHeroIndex] ?? null;

  useEffect(() => {
    setLightboxZoomed(false);
  }, [activeHeroSlide?.id]);

  useEffect(() => {
    if (!lightboxOpen) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    lightboxCloseRef.current?.focus();

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setLightboxOpen(false);
        setLightboxZoomed(false);
      } else if (e.key === 'ArrowLeft' && heroSlides.length > 1) {
        e.preventDefault();
        setHeroIndex((i) => (i - 1 + heroSlides.length) % heroSlides.length);
      } else if (e.key === 'ArrowRight' && heroSlides.length > 1) {
        e.preventDefault();
        setHeroIndex((i) => (i + 1) % heroSlides.length);
      } else if (e.key === 'Tab' && lightboxDialogRef.current) {
        const controls = Array.from(
          lightboxDialogRef.current.querySelectorAll<HTMLButtonElement>('button:not([disabled])')
        );
        if (!controls.length) return;
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (
          e.shiftKey &&
          (document.activeElement === first ||
            !lightboxDialogRef.current.contains(document.activeElement))
        ) {
          e.preventDefault();
          last.focus();
        } else if (
          !e.shiftKey &&
          (document.activeElement === last ||
            !lightboxDialogRef.current.contains(document.activeElement))
        ) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKey, true);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKey, true);
      previous?.focus();
    };
  }, [lightboxOpen, heroSlides.length]);

  if (loading && !property) {
    return (
      <div className="max-w-5xl mx-auto py-12 px-4 text-center space-y-3">
        <div className="w-8 h-8 rounded-full border-2 border-[#E96932] border-t-transparent animate-spin mx-auto" />
        <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
          Loading verified property specifications...
        </p>
      </div>
    );
  }

  if (!property) {
    return (
      <div className="max-w-2xl mx-auto my-8 rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-8 text-center space-y-4">
        <ShieldAlert className="w-8 h-8 text-[#E96932] mx-auto" />
        <h2 className="text-lg font-bold text-[#202629] dark:text-[#F5F5F2]">
          Listing Unavailable or Under Verification
        </h2>
        <p className="text-xs text-[#646D72] dark:text-[#9AA3A8] leading-relaxed">
          {notFoundError ||
            'This property may have been leased, sold, withdrawn, or moved back to TLC verification review.'}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
          <button
            type="button"
            onClick={() => setRoute('explore')}
            className="min-h-11 px-4 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E96932]"
          >
            Browse Active Pune Inventory
          </button>
          <button
            type="button"
            onClick={() => setRoute('projects')}
            className="min-h-11 px-4 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-semibold hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E96932]"
          >
            Explore Project Directory
          </button>
        </div>
      </div>
    );
  }

  const priceIsPrivate = isPricePrivate(property);
  const askingAmount = !priceIsPrivate ? primaryAmountForProperty(property) : 0;
  const isLease = isRentalTab(property.tab);
  const builtUpRate = !priceIsPrivate ? calculateRateForBasis(property, AreaRateBasis.BUILT_UP) : null;
  const hasCarpet = Number.isFinite(property.carpetAreaSqFt) && property.carpetAreaSqFt > 0;
  const hasBuiltUp =
    property.builtUpAreaSqFt != null &&
    Number.isFinite(property.builtUpAreaSqFt) &&
    property.builtUpAreaSqFt > 0;

  const shareRefToken = myReferralToken || activeReferral?.refToken || undefined;
  const canonicalUrl = getCanonicalPropertyUrl(property, shareRefToken);
  const videoWalkthroughUrl = safeHttpsVideoUrl(property.videoUrl);

  const similarProperties = isStaff
    ? []
    : selectRelatedPublicProperties(property, properties, inventoryLoadError);
  const deskLink = `https://wa.me/919766880099?text=${encodeURIComponent(
    buildWaEnquiryMessage({
      canonicalUrl,
      propertyCode: property.propertyCode,
      projectName: property.projectName || property.propertyType,
    })
  )}`;
  const contactPhoneDigits =
    activeReferral?.contactSharingEnabled && activeReferral.phone
      ? activeReferral.phone.replace(/\D/g, '').slice(-10)
      : '';
  const callHref =
    contactPhoneDigits.length === 10 ? `tel:+91${contactPhoneDigits}` : 'tel:+919766880099';

  const mapsQuery = encodeURIComponent(`${property.projectName} ${property.location} Pune`);
  const safeMap = isStaff ? null : publicDetailMap(property, properties, inventoryLoadError);
  const mapsUrl = isStaff
    ? property.googleMapsUrl || `https://www.google.com/maps/search/?api=1&query=${mapsQuery}`
    : safeMap?.url ?? null;

  // Physical & architectural unit specs only (areas & financial lease/sale terms live once in FinancialYieldBreakdown)
  const specRows: { label: string; value: string }[] = [];
  if (property.propertyType) specRows.push({ label: 'Property Type', value: property.propertyType });
  if (property.transactionType) specRows.push({ label: 'Transaction', value: property.transactionType });
  if (property.bhk) specRows.push({ label: 'Configuration', value: property.bhk });
  if (property.furnishing) specRows.push({ label: 'Furnishing / Fit-out', value: property.furnishing });
  if (property.floor && property.floor !== '-') specRows.push({ label: 'Floor', value: property.floor });
  if (property.possession) specRows.push({ label: 'Possession', value: property.possession });
  if (property.parking) specRows.push({ label: 'Parking', value: property.parking });
  if (property.workstations != null && property.workstations > 0) {
    specRows.push({ label: 'Workstations / Seats', value: `${property.workstations}` });
  }
  if (property.cabins != null && property.cabins > 0) {
    specRows.push({ label: 'Cabins', value: `${property.cabins}` });
  }
  if (property.conferenceRooms != null && property.conferenceRooms > 0) {
    specRows.push({ label: 'Conference Rooms', value: `${property.conferenceRooms}` });
  }
  if (property.bathrooms != null && property.bathrooms > 0) {
    specRows.push({ label: 'Washrooms / Bathrooms', value: `${property.bathrooms}` });
  }
  if (property.balconies != null && property.balconies > 0) {
    specRows.push({ label: 'Balconies', value: `${property.balconies}` });
  }
  if (property.facing) specRows.push({ label: 'Facing', value: property.facing });
  if (property.powerLoadKw != null && property.powerLoadKw > 0) {
    specRows.push({ label: 'Power Load', value: `${property.powerLoadKw} kW` });
  }
  if (property.ceilingHeightFt != null && property.ceilingHeightFt > 0) {
    specRows.push({ label: 'Ceiling Height', value: `${property.ceilingHeightFt} ft` });
  }
  if (property.frontageFt != null && property.frontageFt > 0) {
    specRows.push({ label: 'Frontage', value: `${property.frontageFt} ft` });
  }
  const safeDeveloperName = sanitizePublicDeveloperName(property.developerName);
  const safeParentDeveloper = parentProject
    ? sanitizePublicDeveloperName(parentProject.developerName)
    : null;
  const safeParentRera = parentProject ? sanitizePublicReraNumber(parentProject.reraNumber) : null;
  if (property.buildingGrade) specRows.push({ label: 'Building Grade', value: property.buildingGrade });
  if (safeDeveloperName) specRows.push({ label: 'Developer', value: safeDeveloperName });

  const isShortlisted = shortlistIds.includes(property.id);
  const isCompared = compareIds.includes(property.id);
  const canEditUnit = Boolean(
    onEditProperty &&
      isAuthenticated &&
      activeAccount.status === 'Active' &&
      activeAccount.role !== UserRole.READ_ONLY &&
      (isStaff ||
        (canAccessRoute(activeAccount.role, 'upload') &&
          Boolean(
            activeAccount.id &&
              property.submittedById &&
              property.submittedById === activeAccount.id
          )))
  );

  const floorBadge = formatFloorBadge(property.floor);
  const heroPrimaryAreaLabel = hasBuiltUp
    ? `${formatNumber(property.builtUpAreaSqFt)} sq.ft Built-up`
    : hasCarpet
      ? `${formatNumber(property.carpetAreaSqFt)} sq.ft Carpet`
      : null;

  const markUrlFailed = (url: string) => {
    setFailedUrls((prev) => (prev[url] ? prev : { ...prev, [url]: true }));
  };

  const goPrevSlide = () => {
    if (heroSlides.length <= 1) return;
    setHeroIndex((i) => (i - 1 + heroSlides.length) % heroSlides.length);
  };

  const goNextSlide = () => {
    if (heroSlides.length <= 1) return;
    setHeroIndex((i) => (i + 1) % heroSlides.length);
  };

  const handleCopyCanonicalUrl = async () => {
    try {
      await navigator.clipboard.writeText(canonicalUrl);
      setCopiedLink(true);
      notify('Shareable property link copied', 'success');
      window.setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      notify('Copy blocked by browser', 'warning');
    }
  };

  const unitPhotoCount = resolvedMedia?.actualUnitPhotos.length ?? 0;
  const buildingPhotoCount = resolvedMedia?.projectBuildingPhotos.length ?? 0;

  return (
    <div className={`max-w-6xl mx-auto space-y-3 sm:space-y-4${!isStaff ? ' pb-24 lg:pb-0' : ''}`}>
      {/* Branded Print / PDF Brochure Masthead (Q023) */}
      <div className="hidden print:flex items-center justify-between border-b-2 border-[#E96932] pb-3 mb-2 text-xs">
        <div>
          <div className="text-base font-bold text-[#202629]">The Leasing Company</div>
          <div className="text-[#525A5F]">Commercial Real Estate · Pune · +91 9766880099</div>
        </div>
        <div className="text-right">
          <div className="font-mono-num font-bold text-[#202629]">{property.propertyCode}</div>
          <div className="text-[11px] text-[#525A5F] break-all">{canonicalUrl}</div>
        </div>
      </div>

      {/* 1. Photo-First Top Hero Card */}
      <section
        aria-label="Property photo hero"
        className="rounded-2xl overflow-hidden border border-[#DFDBD2] dark:border-[#2A3238] bg-[#121619] shadow-[0_14px_34px_-12px_rgba(18,22,25,0.32)] print:border-[#DCD8D0]"
      >
        <div
          onTouchStart={(e) => setTouchStartX(e.touches[0]?.clientX ?? null)}
          onTouchCancel={() => setTouchStartX(null)}
          onTouchEnd={(e) => {
            if (touchStartX == null || heroSlides.length <= 1) {
              setTouchStartX(null);
              return;
            }
            const endX = e.changedTouches[0]?.clientX ?? touchStartX;
            const delta = endX - touchStartX;
            if (delta > 36) goPrevSlide();
            else if (delta < -36) goNextSlide();
            setTouchStartX(null);
          }}
          className="relative w-full min-h-[380px] sm:min-h-[440px] lg:min-h-[480px] aspect-[4/5] sm:aspect-[16/10] lg:aspect-[16/9] select-none touch-pan-y overflow-hidden bg-gradient-to-br from-[#1E252B] via-[#151A1F] to-[#0E1216]"
        >
          {activeHeroSlide && !failedUrls[activeHeroSlide.url] ? (
            <SlidingPhoto
              key={activeHeroSlide.url}
              src={activeHeroSlide.url}
              alt={
                activeHeroSlide.caption ||
                `${property.projectName || property.propertyType} — ${activeHeroSlide.category}`
              }
              referrerPolicy="no-referrer"
              decoding="async"
              onError={() => markUrlFailed(activeHeroSlide.url)}
              onClick={() => setLightboxOpen(true)}
              className="w-full h-full object-cover cursor-zoom-in motion-safe:transition-transform motion-safe:duration-300"
            />
          ) : (() => {
            const fallbackUrl = getPropertyFallbackUrl(property);
            if (!failedUrls[fallbackUrl]) {
              return (
                <>
                  <img
                    src={fallbackUrl}
                    alt={`${property.projectName || property.propertyType} (${REPRESENTATIVE_IMAGE_LABEL})`}
                    decoding="async"
                    onError={() => markUrlFailed(fallbackUrl)}
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute top-16 left-3 sm:left-4 z-10 flex flex-wrap items-center gap-1.5">
                    <span className="rounded-full bg-black/70 px-2.5 py-0.5 text-[10px] font-medium text-white backdrop-blur-xs">
                      {REPRESENTATIVE_IMAGE_LABEL}
                    </span>
                    <span className="rounded-full bg-white/90 px-2.5 py-0.5 text-[10px] font-semibold text-[#202629] backdrop-blur-xs">
                      Actual photos on request
                    </span>
                  </div>
                </>
              );
            }
            return (
              <div className="w-full h-full flex flex-col items-center justify-center px-6 pb-28 pt-16 text-center text-white/75 bg-gradient-to-br from-[#232B32] via-[#171D22] to-[#0F1317]">
                <div className="w-12 h-12 rounded-2xl bg-white/8 border border-white/15 flex items-center justify-center mb-2.5">
                  <Camera className="w-5 h-5 text-[#F48A5D]" aria-hidden="true" />
                </div>
                <div className="text-xs font-semibold text-white/90">Actual photos on request</div>
                <div className="text-[11px] text-white/60 max-w-xs mt-0.5">
                  Verified interior photography is shared directly during a guided TLC inspection.
                </div>
              </div>
            );
          })()}

          {/* Subtle top & bottom gradient scrims for high-contrast legibility */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-black/75 via-black/30 to-transparent"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-68 sm:h-64 bg-gradient-to-t from-[#0A0D10]/95 via-[#0A0D10]/72 to-transparent"
          />

          {/* Floating Top Actions: Back | Edit (role/owner-gated) | Shortlist | Zoom */}
          <div className="absolute top-3 inset-x-3 sm:top-4 sm:inset-x-4 z-20 flex items-center justify-between gap-2 print:hidden">
            <button
              type="button"
              onClick={() => setRoute('explore')}
              className="inline-flex min-h-11 items-center gap-1.5 px-3.5 rounded-full bg-black/55 hover:bg-black/75 backdrop-blur-md border border-white/18 text-white text-xs font-semibold shadow-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E96932]"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" />
              <span>Back</span>
            </button>

            <div className="flex items-center gap-1.5 sm:gap-2">
              {canEditUnit && onEditProperty && (
                <button
                  type="button"
                  onClick={() => onEditProperty(property)}
                  aria-label="Edit unit listing"
                  className="inline-flex min-h-11 items-center gap-1.5 px-3.5 rounded-full bg-black/55 hover:bg-black/75 backdrop-blur-md border border-white/18 text-white text-xs font-semibold shadow-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E96932]"
                >
                  <Edit3 className="w-3.5 h-3.5 text-[#F48A5D] shrink-0" />
                  <span>Edit</span>
                </button>
              )}

              <button
                type="button"
                aria-pressed={isShortlisted}
                aria-label={isShortlisted ? 'Remove from shortlist' : 'Add to shortlist'}
                onClick={() => toggleShortlist(property.id)}
                className={`inline-flex min-h-11 items-center gap-1.5 px-3.5 rounded-full backdrop-blur-md border text-xs font-semibold shadow-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E96932] ${
                  isShortlisted
                    ? 'bg-[#E96932] border-[#E96932] text-[#121619]'
                    : 'bg-black/55 hover:bg-black/75 border-white/18 text-white'
                }`}
              >
                <Bookmark
                  className="w-3.5 h-3.5 shrink-0"
                  fill={isShortlisted ? 'currentColor' : 'none'}
                />
                <span>{isShortlisted ? 'Saved' : 'Shortlist'}</span>
              </button>

              {activeHeroSlide && !failedUrls[activeHeroSlide.url] && (
                <button
                  type="button"
                  onClick={() => setLightboxOpen(true)}
                  aria-label="Zoom and inspect full photograph"
                  className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full bg-black/55 hover:bg-black/75 backdrop-blur-md border border-white/18 text-white shadow-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E96932]"
                >
                  <ZoomIn className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* Prev / Next Carousel Arrows (Tablet/Desktop + Accessible Tap Controls) */}
          {heroSlides.length > 1 && (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  goPrevSlide();
                }}
                aria-label="Previous photograph"
                className="hidden sm:flex absolute left-3 top-1/2 -translate-y-1/2 z-20 w-11 h-11 rounded-full bg-black/55 hover:bg-black/80 border border-white/15 text-white items-center justify-center transition-colors print:hidden focus-visible:outline-2 focus-visible:outline-[#E96932]"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  goNextSlide();
                }}
                aria-label="Next photograph"
                className="hidden sm:flex absolute right-3 top-1/2 -translate-y-1/2 z-20 w-11 h-11 rounded-full bg-black/55 hover:bg-black/80 border border-white/15 text-white items-center justify-center transition-colors print:hidden focus-visible:outline-2 focus-visible:outline-[#E96932]"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </>
          )}

          {/* Lower Hero Overlay: Category + Counter + Availability + Headline + Micro-Market/Floor + Primary Price/Rent */}
          <div className="absolute inset-x-0 bottom-0 z-20 p-3.5 sm:p-5 space-y-2">
            {/* Category Pill + Availability + Photo Counter */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold backdrop-blur-xs border ${
                    property.availabilityStatus === AvailabilityStatus.AVAILABLE
                      ? 'bg-[#15803D]/90 border-[#22C55E]/40 text-white'
                      : 'bg-white/15 border-white/20 text-white'
                  }`}
                >
                  <span>{property.availabilityStatus}</span>
                </span>

                {activeHeroSlide && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-black/60 backdrop-blur-xs border border-white/15 text-white/95 text-[11px] font-medium truncate max-w-[220px] sm:max-w-none">
                    <span className="text-[#F48A5D] font-semibold">
                      {activeHeroSlide.provenanceShortLabel}
                    </span>
                    <span aria-hidden="true" className="text-white/45">
                      ·
                    </span>
                    <span className="truncate">{activeHeroSlide.category}</span>
                  </span>
                )}

                {property.verificationStatus === VerificationStatus.VERIFIED && (
                  <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-black/60 backdrop-blur-xs border border-white/15 text-[#86EFAC] text-[11px] font-semibold">
                    <CheckCircle2 className="w-3 h-3" />
                    <span>TLC Verified</span>
                  </span>
                )}

                {evaluateListingFreshness(property as unknown as Record<string, unknown>).showVerifiedBadge && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#0F1115]/85 backdrop-blur-xs border border-[#D4AF37]/50 text-[#D4AF37] text-[11px] font-semibold">
                    <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                    <span>Verified Recently</span>
                  </span>
                )}
              </div>

              {heroSlides.length > 0 && (
                <button
                  type="button"
                  onClick={() => setLightboxOpen(true)}
                  aria-label={`Photo ${safeHeroIndex + 1} of ${heroSlides.length}. Tap to zoom`}
                  className="shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/65 hover:bg-black/85 backdrop-blur-xs border border-white/18 text-white text-[11px] font-mono-num font-semibold print:hidden focus-visible:outline-2 focus-visible:outline-[#E96932]"
                >
                  <span>
                    {safeHeroIndex + 1} / {heroSlides.length}
                  </span>
                </button>
              )}
            </div>

            {/* Headline Title & Micro-Market / Floor */}
            <div>
              <h1 className="text-xl sm:text-3xl font-bold tracking-tight text-white leading-tight break-words drop-shadow-xs">
                {property.projectName || property.propertyType}
              </h1>
              <p className="mt-1 text-xs text-white/85 flex flex-wrap items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-[#F48A5D] shrink-0" />
                <span>
                  {property.location}, Pune
                  {property.towerName ? ` · ${property.towerName}` : ''}
                  {floorBadge ? ` · ${floorBadge}` : ''}
                  {` · ${property.propertyType || property.tab}`}
                  {` · ${property.propertyCode}`}
                </span>
              </p>
            </div>

            {/* Primary Price / Rent Overlay Bar */}
            <div className="pt-2 border-t border-white/15 flex flex-wrap items-end justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[10px] sm:text-[11px] uppercase tracking-wider font-semibold text-white/65">
                  {isLease ? 'Monthly Asking Rent' : 'Asking Sale Price'}
                </div>
                <div className="mt-0.5 text-2xl sm:text-3xl font-extrabold tracking-tight font-mono-num text-white leading-none">
                  {askingAmount > 0 ? formatIndianCurrency(askingAmount, isLease) : 'Price on Request'}
                </div>
              </div>

              <div className="text-right">
                {builtUpRate != null && Number.isFinite(builtUpRate) && builtUpRate > 0 && (
                  <div className="text-xs sm:text-sm font-bold font-mono-num text-[#FDBA9B]">
                    {formatRateValue(builtUpRate)}/sq.ft{isLease ? '/mo' : ''}
                  </div>
                )}
                {heroPrimaryAreaLabel && (
                  <div className="text-[11px] text-white/75 font-medium">{heroPrimaryAreaLabel}</div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Compact Thumbnail & Scope Strip (only when multiple photos exist) */}
        {allHeroSlides.length > 1 && (
          <div className="px-3 py-2 bg-[#161C21] border-t border-white/10 flex items-center justify-between gap-2 overflow-x-auto print:hidden">
            {unitPhotoCount > 0 && buildingPhotoCount > 0 && (
              <div className="inline-flex items-center gap-1 shrink-0 pr-2 border-r border-white/10">
                {(
                  [
                    { key: 'ALL', label: `All (${allHeroSlides.length})` },
                    { key: 'UNIT', label: `Unit (${unitPhotoCount})` },
                    { key: 'PROJECT', label: `Building (${buildingPhotoCount})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    aria-pressed={heroScope === tab.key}
                    onClick={() => {
                      setHeroScope(tab.key);
                      setHeroIndex(0);
                    }}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition-colors whitespace-nowrap ${
                      heroScope === tab.key
                        ? 'bg-[#E96932] text-[#121619]'
                        : 'bg-white/8 text-white/75 hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            )}

            <div className="flex items-center gap-1.5 overflow-x-auto">
              {heroSlides.map((slide, idx) => (
                <button
                  key={slide.id}
                  type="button"
                  aria-label={`View photo ${idx + 1}: ${slide.category}`}
                  aria-pressed={idx === safeHeroIndex}
                  onClick={() => setHeroIndex(idx)}
                  className={`relative h-11 w-16 rounded-lg overflow-hidden border-2 shrink-0 transition-all bg-[#0F1317] ${
                    idx === safeHeroIndex
                      ? 'border-[#E96932] opacity-100'
                      : 'border-transparent opacity-65 hover:opacity-100'
                  }`}
                >
                  {!failedUrls[slide.url] ? (
                    <img
                      src={slide.url}
                      alt={slide.caption || slide.category}
                      referrerPolicy="no-referrer"
                      loading="lazy"
                      decoding="async"
                      onError={() => markUrlFailed(slide.url)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-[9px] text-white/50">
                      N/A
                    </div>
                  )}
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* 2. Single Compact Action Row: WhatsApp | Site Visit | Brochure | Copy Link */}
      <div
        aria-label="Quick property actions"
        className="grid grid-cols-4 gap-1.5 sm:gap-2.5 print:hidden"
      >
        <a
          href={deskLink}
          target="_blank"
          rel="noopener noreferrer"
          className="min-h-11 rounded-xl bg-[#157A3D] hover:bg-[#116631] text-white px-2 py-2 flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 text-[11px] sm:text-xs font-semibold shadow-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E96932]"
        >
          <WhatsAppIcon className="w-4 h-4 shrink-0" />
          <span className="truncate">WhatsApp</span>
        </a>

        <a
          href="#tlc-property-enquiry"
          className="min-h-11 rounded-xl bg-[#E96932] hover:bg-[#D85A24] text-[#121619] px-2 py-2 flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 text-[11px] sm:text-xs font-semibold shadow-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E96932]"
        >
          <Calendar className="w-4 h-4 shrink-0" />
          <span className="truncate">Site Visit</span>
        </a>

        <button
          type="button"
          onClick={() => window.print()}
          aria-label="Print / Brochure"
          className="min-h-11 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] text-[#202629] dark:text-[#F5F5F2] px-2 py-2 flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 text-[11px] sm:text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E96932]"
        >
          <Printer className="w-4 h-4 text-[#E96932] shrink-0" />
          <span className="truncate">Brochure</span>
        </button>

        <button
          type="button"
          onClick={handleCopyCanonicalUrl}
          className="min-h-11 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] text-[#202629] dark:text-[#F5F5F2] px-2 py-2 flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 text-[11px] sm:text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E96932]"
        >
          {copiedLink ? (
            <Check className="w-4 h-4 text-[#16A34A] shrink-0" />
          ) : (
            <Copy className="w-4 h-4 text-[#646D72] dark:text-[#9AA3A8] shrink-0" />
          )}
          <span className="truncate">{copiedLink ? 'Copied' : 'Copy Link'}</span>
        </button>
      </div>

      {/* 1-Click Sanitized WhatsApp Pitch Share Row (strictly vault-redacted) */}
      {(() => {
        const isLeaseTxPitch = isRentalTab(property.tab);
        const pitchArea =
          property.carpetAreaSqFt > 0
            ? property.carpetAreaSqFt
            : property.builtUpAreaSqFt || 0;
        const pitchBasis = property.carpetAreaSqFt > 0 ? 'Carpet' : 'Built-up';
        const pitchPrice = !isPricePrivate(property) ? primaryAmountForProperty(property) : 0;
        const pitchInput = {
          propertyType: property.propertyType || 'Commercial Space',
          transactionType: property.transactionType || (isLeaseTxPitch ? 'Lease' : 'Sale'),
          projectName: property.projectName,
          locality: property.location,
          areaSqFt: pitchArea,
          areaBasis: pitchBasis,
          furnishing: property.furnishing,
          priceInr: pitchPrice,
          isLease: isLeaseTxPitch,
          canonicalUrl: getCanonicalPropertyUrl(property),
        };
        const waPitchUrl = buildWhatsAppPitchShareUrl(pitchInput);
        const handleCopyPitch = async () => {
          try {
            await navigator.clipboard.writeText(buildSanitizedWhatsAppPitch(pitchInput));
            setCopiedPitch(true);
            setTimeout(() => setCopiedPitch(false), 2000);
          } catch {
            // Clipboard unavailable
          }
        };
        return (
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <a
              href={waPitchUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="tlc-cta-glow active:scale-[0.98] min-h-10 px-3.5 rounded-xl bg-[#157A3D]/10 hover:bg-[#157A3D]/15 border border-[#157A3D]/30 text-[#116631] dark:text-emerald-300 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <WhatsAppIcon className="w-3.5 h-3.5 shrink-0" />
              Share on WhatsApp
            </a>
            <button
              type="button"
              onClick={handleCopyPitch}
              className="active:scale-[0.98] min-h-10 px-3.5 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] hover:border-[#E96932] text-[#202629] dark:text-[#F5F5F2] text-xs font-semibold inline-flex items-center gap-1.5"
            >
              {copiedPitch ? (
                <Check className="w-3.5 h-3.5 text-[#16A34A] shrink-0" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-[#646D72] shrink-0" />
              )}
              {copiedPitch ? 'Copied!' : 'Copy Pitch'}
            </button>
            <button
              type="button"
              onClick={() => setBrokerShareModalOpen(true)}
              className="active:scale-[0.98] min-h-10 px-3.5 rounded-xl bg-[#0F1115] hover:bg-[#1A1E26] border border-[#D4AF37]/50 text-[#D4AF37] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Briefcase className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              Broker Share
            </button>
            <button
              type="button"
              onClick={() => setMarketingModalOpen(true)}
              className="active:scale-[0.98] min-h-10 px-3.5 rounded-xl bg-[#0F1115] hover:bg-[#1A1E26] border border-[#D4AF37]/50 text-[#D4AF37] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              Marketing Pack
            </button>
            {reelStoryboard?.canGenerateReel && (
              <button
                type="button"
                onClick={() => setReelModalOpen(true)}
                className="active:scale-[0.98] min-h-10 px-3.5 rounded-xl bg-[#0F1115] hover:bg-[#1A1E26] border border-[#D4AF37]/60 text-[#D4AF37] text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Film className="w-3.5 h-3.5 shrink-0" />
                Create Reel Video
              </button>
            )}
            {tearSheetData && (
              <button
                type="button"
                onClick={() => setFlyerModalOpen(true)}
                className="active:scale-[0.98] min-h-10 px-3.5 rounded-xl border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] hover:border-[#D4AF37] text-[#202629] dark:text-[#F5F5F2] text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Printer className="w-3.5 h-3.5 shrink-0" />
                1-Page Flyer (PDF)
              </button>
            )}
          </div>
        );
      })()}

      {/* Server-Verified Partner Branding Banner */}
      {activeReferral && (
        <div className="rounded-xl border border-[#E96932]/40 bg-[#FFF8F5] dark:bg-[#1E1917] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#E96932] text-[#121619] flex items-center justify-center shrink-0">
              <Award className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] uppercase tracking-wider font-bold text-[#B84514] dark:text-[#F48A5D]">
                  {activeReferral.roleLabel}
                </span>
                {activeReferral.reraNumber && (
                  <span className="font-mono-num text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                    · RERA {activeReferral.reraNumber}
                  </span>
                )}
              </div>
              <div className="font-bold text-sm text-[#202629] dark:text-[#F5F5F2] truncate">
                Shared by {activeReferral.name}
                {activeReferral.company ? ` · ${activeReferral.company}` : ''}
              </div>
            </div>
          </div>

          {activeReferral.contactSharingEnabled && activeReferral.phone && (
            <a
              href={`tel:+91${activeReferral.phone.replace(/\D/g, '').slice(-10)}`}
              className="inline-flex min-h-11 items-center gap-1.5 px-3 rounded-lg border border-[#E96932]/40 bg-white dark:bg-[#171C20] font-mono-num font-semibold text-[#202629] dark:text-[#F5F5F2] hover:border-[#E96932]"
            >
              <Phone className="w-3.5 h-3.5 text-[#E96932]" />
              <span>+91 {activeReferral.phone.replace(/\D/g, '').slice(-10)}</span>
            </a>
          )}
        </div>
      )}

      {/* Editorial 2-Column Body */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 sm:gap-5 items-start">
        <div className="min-w-0 lg:col-span-8 space-y-3 sm:space-y-4">
          {videoWalkthroughUrl && (
            <section
              aria-label="Property video walkthrough"
              className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3 sm:p-4 flex flex-wrap items-center justify-between gap-3 print:hidden"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-9 h-9 rounded-lg bg-[#FFF1EB] dark:bg-[#2B201B] text-[#E96932] flex items-center justify-center shrink-0">
                  <Video className="w-4 h-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[#202629] dark:text-[#F5F5F2]">
                    Recorded Property Video Walkthrough
                  </div>
                  <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                    Opens external video reference in a new tab without auto-loading third-party embeds.
                  </div>
                </div>
              </div>
              <a
                href={videoWalkthroughUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center gap-1.5 px-3.5 rounded-lg border border-[#E96932] text-[#B84514] dark:text-[#F48A5D] text-xs font-semibold hover:bg-[#FFF1EB] dark:hover:bg-[#2B201B]"
              >
                <span>Watch Video</span>
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              </a>
            </section>
          )}

          {/* Single Authoritative Area, Pricing, Rate Per Sq.Ft. & Commercial Terms Breakdown */}
          <FinancialYieldBreakdown
            property={property}
            initialAreaBasis={
              property.portfolio === 'Commercial' ? AreaRateBasis.BUILT_UP : filter.areaBasis
            }
            isStaff={isStaff}
          />

          <CommercialCalculatorCard
            defaultMode={isRentalTab(property.tab) ? 'lease' : 'investment'}
            initialAreaSqFt={
              property.carpetAreaSqFt > 0
                ? property.carpetAreaSqFt
                : property.builtUpAreaSqFt || 1500
            }
            initialMonthlyRent={
              !isPricePrivate(property) && isRentalTab(property.tab)
                ? primaryAmountForProperty(property) || 150000
                : Number((property as { rentMonthly?: number | null }).rentMonthly || 0) || 150000
            }
            initialAskingPrice={
              !isPricePrivate(property) && !isRentalTab(property.tab)
                ? primaryAmountForProperty(property) || 25000000
                : Number(property.priceSale || 0) || 25000000
            }
            defaultOpen={false}
          />
          <div className="px-1 -mt-1 flex justify-end">
            <a
              href="/lease-cost-calculator"
              className="text-[11px] font-semibold text-[#B84514] dark:text-[#D4AF37] hover:underline"
            >
              Open Maharashtra Stamp Duty &amp; 5-Year Cost Calculator →
            </a>
          </div>

          {/* Verified Unit Specifications Grid (Deduplicated: physical & building specs only, no duplicate Google Maps link) */}
          <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3.5 sm:p-5 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base sm:text-sm font-bold tracking-tight text-[#202629] dark:text-[#F5F5F2]">
                {property.verificationStatus === VerificationStatus.VERIFIED
                  ? 'Verified Unit Specifications'
                  : 'Advertised Unit Specifications'}
              </h2>

              <div className="flex items-center gap-1.5 print:hidden">
                <button
                  type="button"
                  aria-pressed={isCompared}
                  onClick={() => toggleCompare(property.id)}
                  className={`inline-flex min-h-9 items-center gap-1 px-2.5 rounded-lg border text-xs font-medium transition-colors ${
                    isCompared
                      ? 'border-[#E96932] bg-[#FFF1EB] dark:bg-[#2B201B] text-[#B84514] dark:text-[#F48A5D]'
                      : 'border-[#DCD8D0] dark:border-[#2F373D] bg-[#FAF9F6] dark:bg-[#121619] text-[#525A5F] dark:text-[#B4BDC2] hover:bg-[#F4F2EE]'
                  }`}
                >
                  <GitCompare className="w-3.5 h-3.5" />
                  <span>{isCompared ? 'In Compare' : 'Compare'}</span>
                </button>
                {!isStaff && compareIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setRoute('compare')}
                    className="inline-flex min-h-9 items-center px-2.5 rounded-lg border border-[#E96932]/50 bg-[#FFF8F5] dark:bg-[#2B201B] text-xs font-semibold text-[#B84514] dark:text-[#F48A5D]"
                  >
                    <span>Compare ({compareIds.length})</span>
                  </button>
                )}
              </div>
            </div>

            <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-2.5 sm:gap-x-4 gap-y-0">
              {specRows.map((row) => (
                <div
                  key={row.label}
                  className="min-w-0 py-2.5 border-b border-[#ECE9E3] dark:border-[#252C32]"
                >
                  <dt className="text-xs text-[#646D72] dark:text-[#9AA3A8]">{row.label}</dt>
                  <dd className="mt-0.5 text-sm font-semibold break-words text-[#202629] dark:text-[#F5F5F2]">
                    {row.value}
                  </dd>
                </div>
              ))}
            </dl>
            {!specRows.length && (
              <p className="text-sm text-[#646D72] dark:text-[#9AA3A8]">
                Additional specifications are available on request.
              </p>
            )}

            <div className="flex items-center gap-1.5 pt-2 text-xs text-[#646D72] dark:text-[#9AA3A8]">
              <ShieldCheck className="w-3.5 h-3.5 text-[#16A34A] shrink-0" />
              <span>
                {property.verificationStatus === VerificationStatus.VERIFIED
                  ? 'Verified via The Leasing Company'
                  : 'Advertised details and availability subject to confirmation'}{' '}
                (Owner contacts &amp; unit door numbers masked publicly)
              </span>
            </div>
          </section>

          {/* Single Deduplicated Location & Approximate Micro-Market Context (Privacy-Safe) */}
          {mapsUrl && (
            <section
              aria-label="Location and micro-market context"
              className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3.5 sm:p-5 space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold flex items-center gap-2 text-[#202629] dark:text-[#F5F5F2]">
                  <MapPin className="w-4 h-4 text-[#E96932]" aria-hidden="true" />
                  <span>Location &amp; Micro-Market Context</span>
                </h2>
                <a
                  href={mapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center gap-1 font-semibold text-xs text-[#B84514] dark:text-[#F48A5D] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E96932] rounded print:hidden"
                >
                  <span>Open Approximate Zone</span>
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              </div>
              <div className="rounded-lg border border-[#ECE9E3] dark:border-[#252C32] bg-[#FAF9F6] dark:bg-[#121619] p-3 text-xs space-y-1">
                <div className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                  {property.location}, Pune
                </div>
                <p className="text-[#646D72] dark:text-[#9AA3A8]">
                  {isStaff
                    ? 'Internal micro-market reference for staff coordination.'
                    : safeMap?.kind === 'recorded'
                      ? 'Approximate ~500m micro-market zone only. Exact building and unit details unlock after an approved TLC enquiry.'
                      : 'Canonical Pune micro-market preview. Exact building address is shared after an approved TLC enquiry.'}
                </p>
              </div>
            </section>
          )}

          {/* Parent Building Editorial Summary */}
          {parentProject && (
            <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3.5 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
              <div className="space-y-1 min-w-0">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#737C82] dark:text-[#8E989E]">
                  Parent Project Overview
                </div>
                <h3 className="text-base font-bold text-[#202629] dark:text-[#F5F5F2] flex items-center gap-1.5">
                  <Building2 className="w-4 h-4 text-[#E96932] shrink-0" />
                  <span className="truncate">{parentProject.officialName}</span>
                </h3>
                <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                  {[
                    safeParentDeveloper,
                    parentProject.locality,
                    parentProject.constructionStatus,
                    safeParentRera ? `RERA ${safeParentRera}` : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => openProjectPage(parentProject)}
                className="inline-flex min-h-11 items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#202629] dark:bg-[#F5F5F2] text-white dark:text-[#121619] text-xs font-semibold shrink-0 hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E96932]"
              >
                <span>Open Project Page</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </section>
          )}

          {/* Strictly Authenticated Staff/Admin-Only Confidential Vault */}
          {isStaff && (
            <section
              aria-label="TLC Confidential Staff Vault"
              className="rounded-xl border border-[#E96932]/40 bg-[#FFF8F5] dark:bg-[#1E1917] p-4 sm:p-5 space-y-3 text-xs print:hidden"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold text-[#B84514] dark:text-[#F48A5D]">
                  TLC Confidential Staff Vault (Admin View Only)
                </div>
                {property.lastUpdated && (
                  <span className="text-[11px] font-mono-num text-[#646D72] dark:text-[#9AA3A8]">
                    Last Posted: {formatRelativeLastPosted(property.lastUpdated)}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <span className="text-[#646D72]">Exact Unit No:</span>{' '}
                  <strong className="font-mono-num">
                    {vaultDetails?.unitNumber || property.unitNumber || '—'}
                  </strong>
                </div>
                <div>
                  <span className="text-[#646D72]">Owner POC:</span>{' '}
                  <strong>{vaultDetails?.ownerName || property.ownerName || '—'}</strong> (
                  {maskPhoneNumber(
                    vaultDetails?.ownerPhone || property.ownerPhone,
                    canRevealPhones
                  )}
                  )
                </div>
                <div>
                  <span className="text-[#646D72]">Source / Broker:</span>{' '}
                  <strong>
                    {vaultDetails?.brokerName ||
                      property.brokerName ||
                      vaultDetails?.source ||
                      property.source ||
                      '—'}
                  </strong>{' '}
                  (
                  {maskPhoneNumber(
                    vaultDetails?.brokerPhone || property.brokerPhone,
                    canRevealPhones
                  )}
                  )
                </div>
              </div>

              {(vaultDetails?.remarks || property.remarks) && (
                <div className="pt-1 text-[#444D52] dark:text-[#C5CDD2]">
                  <strong>Internal Remarks:</strong> {vaultDetails?.remarks || property.remarks}
                </div>
              )}

              {(vaultDetails?.ownerPhone || property.ownerPhone) && (
                <div className="pt-2 border-t border-[#E96932]/20 flex flex-wrap items-center gap-2">
                  <a
                    href={`tel:${(vaultDetails?.ownerPhone || property.ownerPhone).replace(/[^+\d]/g, '')}`}
                    className="min-h-10 inline-flex items-center gap-1.5 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] font-semibold text-[#202629] dark:text-[#F5F5F2]"
                  >
                    <Phone className="w-3.5 h-3.5 text-[#E96932]" />
                    <span>Call CP</span>
                  </a>
                  <a
                    href={buildSourceCpConfirmUrl({
                      phone: vaultDetails?.ownerPhone || property.ownerPhone,
                      propertyCode: property.propertyCode,
                      projectName: property.projectName,
                      canonicalUrl: getCanonicalPropertyUrl(property),
                    })}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-10 inline-flex items-center gap-1.5 px-3 rounded-lg bg-[#157A3D] hover:bg-[#116631] text-white font-semibold"
                  >
                    <WhatsAppIcon className="w-3.5 h-3.5" />
                    <span>WhatsApp CP to Confirm Availability</span>
                  </a>
                </div>
              )}
            </section>
          )}

          {!isStaff && (
            <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3.5 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 print:hidden">
              <div className="space-y-1">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#737C82] dark:text-[#8E989E]">
                  Post-Lease &amp; Fit-Out Desk
                </div>
                <h3 className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2]">
                  Need interiors, legal due diligence, IT, or facility setup?
                </h3>
                <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                  Request scoped proposals from TLC&apos;s vetted commercial services marketplace.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setRoute('brokerage-calc')}
                  className="inline-flex min-h-11 items-center justify-center gap-1.5 px-4 py-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-semibold hover:border-[#E96932]"
                >
                  <span>Yield &amp; Cost Calculators</span>
                </button>
                <button
                  type="button"
                  onClick={() => setRoute('services')}
                  className="inline-flex min-h-11 items-center justify-center gap-1.5 px-4 py-2 rounded-lg border border-[#E96932] text-[#B84514] dark:text-[#F48A5D] text-xs font-semibold hover:bg-[#FFF1EB] dark:hover:bg-[#2B201B]"
                >
                  <Briefcase className="w-3.5 h-3.5" />
                  <span>Explore Commercial Services</span>
                </button>
              </div>
            </section>
          )}
        </div>

        {/* Right Enquiry & Site-Visit Column (hideMobileStickyBar prevents double-stacked fixed bars above mobile nav; mapsUrl={null} avoids duplicate Google Maps button) */}
        <div
          id="tlc-property-enquiry"
          className="min-w-0 lg:col-span-4 lg:sticky lg:top-20 space-y-3 scroll-mt-24 print:hidden"
        >
          <StickyEnquiryBookingRail
            mode="property"
            property={property}
            project={parentProject}
            sticky={false}
            hideMobileStickyBar
            onShareWhatsApp={() => onShareWhatsApp(property)}
            mapsUrl={null}
            canonicalUrl={canonicalUrl}
          />
          <p className="px-2 pb-2 lg:pb-0 text-[11px] text-center text-[#646D72] dark:text-[#9AA3A8]">
            Availability and visit timing are subject to confirmation.
          </p>
        </div>
      </div>

      {!isStaff && similarProperties.length > 0 && (
        <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 space-y-3 print:hidden">
          <h2 className="text-base font-bold">Similar properties in {property.location}</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {similarProperties.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  openPropertyPage(p);
                  window.scrollTo({ top: 0 });
                }}
                className="min-h-11 text-left rounded-lg border border-[#E6E3DD] dark:border-[#272E34] p-3 hover:border-[#E96932] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E96932]"
              >
                <div className="font-semibold text-sm">{p.projectName || p.propertyType}</div>
                <div className="mt-1 text-xs text-[#646D72] dark:text-[#9AA3A8]">
                  {p.carpetAreaSqFt > 0 ? `${formatNumber(p.carpetAreaSqFt)} sq.ft carpet · ` : ''}
                  {p.propertyType}
                </div>
                <div className="mt-1 flex justify-between gap-2 text-xs font-semibold">
                  <span>
                    {primaryAmountForProperty(p) > 0
                      ? formatIndianCurrency(primaryAmountForProperty(p), isRentalTab(p.tab))
                      : 'Price on request'}
                  </span>
                  <span className="text-[#B84514] dark:text-[#F48A5D]">View details →</span>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Clean In-Flow Mobile Contact Footer (no fixed bar double-stacked above AppShell bottom navigation; safe-area bottom spacing preserved) */}
      {!isStaff && (
        <div
          aria-label="Sticky mobile property actions"
          className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-2.5 mb-[env(safe-area-inset-bottom,0px)] lg:hidden print:hidden"
        >
          <div className="grid grid-cols-3 gap-1.5">
            <a
              href={callHref}
              className="flex items-center justify-center gap-1 rounded-lg min-h-11 px-2 border border-[#DCD8D0] dark:border-[#2F373D] bg-[#FAF9F6] dark:bg-[#121619] text-[#202629] dark:text-[#F5F5F2] font-semibold text-xs"
            >
              <Phone className="w-3.5 h-3.5 text-[#E96932] shrink-0" />
              <span>Call TLC</span>
            </a>
            <a
              href={deskLink}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-center gap-1 rounded-lg min-h-11 px-2 bg-[#166534] text-white font-semibold text-xs"
            >
              <WhatsAppIcon className="w-3.5 h-3.5 shrink-0" />
              <span>WhatsApp</span>
            </a>
            <a
              href="#tlc-property-enquiry"
              className="flex items-center justify-center rounded-lg min-h-11 px-2 bg-[#E96932] text-[#121619] font-semibold text-xs"
            >
              Site Visit
            </a>
          </div>
        </div>
      )}

      {/* Fullscreen Zoomable Photo Lightbox */}
      {lightboxOpen && activeHeroSlide && (
        <div
          ref={lightboxDialogRef}
          role="dialog"
          aria-modal="true"
          aria-label={`${property.projectName || property.propertyType} photography viewer`}
          className="fixed inset-0 z-[70] bg-[#0B0E11]/95 backdrop-blur-sm flex flex-col justify-between p-3 sm:p-5 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] no-print"
        >
          <div className="flex items-center justify-between gap-3 text-white">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="px-2.5 py-0.5 rounded-full bg-white/12 text-[#F48A5D] font-semibold">
                  {activeHeroSlide.provenanceShortLabel}
                </span>
                <span className="text-white/90 font-medium">{activeHeroSlide.category}</span>
                <span className="font-mono-num text-white/60">
                  {safeHeroIndex + 1} / {heroSlides.length}
                </span>
              </div>
              <div className="mt-1 text-sm font-semibold truncate">
                {property.projectName || property.propertyType}
                <span className="text-white/60 font-normal"> · {property.location}, Pune</span>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setLightboxZoomed((z) => !z)}
                aria-label={lightboxZoomed ? 'Fit photo to screen' : 'Zoom photo'}
                aria-pressed={lightboxZoomed}
                disabled={Boolean(failedUrls[activeHeroSlide.url])}
                className="inline-flex min-h-11 min-w-11 justify-center items-center gap-1.5 px-3 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-medium transition-colors"
              >
                {lightboxZoomed ? (
                  <ZoomOut className="w-4 h-4" />
                ) : (
                  <ZoomIn className="w-4 h-4" />
                )}
                <span className="hidden sm:inline">{lightboxZoomed ? 'Fit' : 'Zoom 1.5x'}</span>
              </button>
              <button
                type="button"
                ref={lightboxCloseRef}
                onClick={() => {
                  setLightboxOpen(false);
                  setLightboxZoomed(false);
                }}
                aria-label="Close fullscreen gallery"
                className="inline-flex items-center justify-center w-11 h-11 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          <div
            onTouchStart={(e) => setTouchStartX(e.touches[0]?.clientX ?? null)}
            onTouchCancel={() => setTouchStartX(null)}
            onTouchEnd={(e) => {
              if (touchStartX == null || heroSlides.length <= 1) {
                setTouchStartX(null);
                return;
              }
              const endX = e.changedTouches[0]?.clientX ?? touchStartX;
              const delta = endX - touchStartX;
              if (delta > 36) goPrevSlide();
              else if (delta < -36) goNextSlide();
              setTouchStartX(null);
            }}
            className="relative min-h-0 flex-1 my-3 flex items-center justify-center overflow-hidden select-none"
          >
            {!failedUrls[activeHeroSlide.url] ? (
              <img
                src={activeHeroSlide.url}
                alt={
                  activeHeroSlide.caption ||
                  `${property.projectName || property.propertyType} — ${activeHeroSlide.category}`
                }
                referrerPolicy="no-referrer"
                onError={() => markUrlFailed(activeHeroSlide.url)}
                onClick={() => setLightboxZoomed((z) => !z)}
                className={`max-h-full max-w-full rounded-lg object-contain motion-safe:transition-transform motion-safe:duration-300 cursor-pointer ${
                  lightboxZoomed ? 'scale-150' : 'scale-100'
                }`}
              />
            ) : (
              <div className="flex flex-col items-center justify-center text-white/75 space-y-2">
                <Building2 className="w-10 h-10 text-[#E96932]" />
                <p className="text-xs">Photograph temporarily unavailable</p>
              </div>
            )}

            {heroSlides.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={goPrevSlide}
                  aria-label="Previous photo"
                  className="absolute left-2 sm:left-4 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-black/60 hover:bg-black/85 text-white flex items-center justify-center border border-white/15"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={goNextSlide}
                  aria-label="Next photo"
                  className="absolute right-2 sm:right-4 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-black/60 hover:bg-black/85 text-white flex items-center justify-center border border-white/15"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </>
            )}
          </div>

          <div className="space-y-2">
            {activeHeroSlide.caption && (
              <div className="text-center text-xs text-white/85">{activeHeroSlide.caption}</div>
            )}
            {heroSlides.length > 1 && (
              <div className="flex items-center gap-2 overflow-x-auto py-1">
                {heroSlides.map((slide, idx) => (
                  <button
                    key={slide.id}
                    type="button"
                    aria-label={`View photo ${idx + 1}: ${slide.category}`}
                    aria-pressed={idx === safeHeroIndex}
                    onClick={() => setHeroIndex(idx)}
                    className={`relative h-12 w-20 rounded-md overflow-hidden border-2 shrink-0 transition-all ${
                      idx === safeHeroIndex
                        ? 'border-[#E96932] opacity-100'
                        : 'border-transparent opacity-50 hover:opacity-90'
                    }`}
                  >
                    {!failedUrls[slide.url] ? (
                      <img
                        src={slide.url}
                        alt={slide.category}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full bg-white/10" />
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
      {reelStoryboard && (
        <PropertyReelModal
          open={reelModalOpen}
          storyboard={reelStoryboard}
          canonicalUrl={getCanonicalPropertyUrl(property)}
          onClose={() => setReelModalOpen(false)}
        />
      )}
      {tearSheetData && (
        <PropertyTearSheetPrint
          open={flyerModalOpen}
          data={tearSheetData}
          onClose={() => setFlyerModalOpen(false)}
        />
      )}
      <BrokerWhiteLabelModal
        open={brokerShareModalOpen}
        property={{
          id: property.id,
          propertyCode: property.propertyCode,
          projectName: property.projectName,
          propertyType: property.propertyType,
          tab: property.tab,
          location: property.location,
          carpetAreaSqFt: property.carpetAreaSqFt,
          builtUpAreaSqFt: property.builtUpAreaSqFt,
          furnishing: property.furnishing,
          monthlyRent: (property as { monthlyRent?: number | null }).monthlyRent ?? null,
          salePrice: (property as { salePrice?: number | null }).salePrice ?? null,
          description: (property as { description?: string | null }).description ?? null,
        }}
        project={
          parentProject
            ? {
                officialName: parentProject.officialName,
                locality: parentProject.locality,
              }
            : null
        }
        canonicalUrl={getCanonicalPropertyUrl(property)}
        onClose={() => setBrokerShareModalOpen(false)}
      />
      <MarketingCopyPackModal
        open={marketingModalOpen}
        title={property.projectName || property.propertyType}
        pack={buildPropertyMarketingPack(
          {
            id: property.id,
            propertyCode: property.propertyCode,
            projectName: property.projectName,
            propertyType: property.propertyType,
            tab: property.tab,
            location: property.location,
            carpetAreaSqFt: property.carpetAreaSqFt,
            builtUpAreaSqFt: property.builtUpAreaSqFt,
            monthlyRent: (property as { monthlyRent?: number | null }).monthlyRent ?? null,
            salePrice: (property as { salePrice?: number | null }).salePrice ?? null,
            furnishing: property.furnishing,
            description: (property as { description?: string | null }).description ?? null,
            canonicalUrl: getCanonicalPropertyUrl(property),
          },
          parentProject
            ? {
                officialName: parentProject.officialName,
                locality: parentProject.locality,
              }
            : null
        )}
        onClose={() => setMarketingModalOpen(false)}
      />
    </div>
  );
};
