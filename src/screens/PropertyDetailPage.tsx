import { isPricePrivate } from '../utils/publicPrice';
import { useTraffic } from '../lib/traffic';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  Award,
  Bookmark,
  Briefcase,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  GitCompare,
  MapPin,
  Phone,
  Printer,
  ShieldAlert,
  ShieldCheck,
  Video,
} from 'lucide-react';
import {
  AreaRateBasis,
  DirectoryProject,
  PropertyItem,
  PropertyMediaItem,
  VerificationStatus,
} from '../types/tlc';
import { tlcApi } from '../lib/apiClient';
import {
  calculateGrossYield,
  calculateRateForBasis,
  formatRateValue,
  formatIndianCurrency,
  formatNumber,
  isRentalTab,
  primaryAmountForProperty,
  maskPhoneNumber,
} from '../utils/calculations';
import { matchProjectForProperty, resolvePropertyMedia } from '../utils/projectMedia';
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
import { selectPublicDetailResponse, selectRelatedPublicProperties, publicDetailMap } from '../utils/publicDetailDiscovery';
import { useTlcStore } from '../store/useTlcStore';
import { WhatsAppIcon } from '../components/WhatsAppIcon';
import { ArchitecturalMediaShowcase } from '../components/ArchitecturalMediaShowcase';
import { FinancialYieldBreakdown } from '../components/FinancialYieldBreakdown';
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

  const isStaff = isStaffSession && portalView === 'admin';

  const [fetchedProperty, setFetchedProperty] = useState<PropertyItem | null>(null);
  const [fetchedProject, setFetchedProject] = useState<DirectoryProject | null>(null);
  const [fetchedCentralMedia, setFetchedCentralMedia] = useState<PropertyMediaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFoundError, setNotFoundError] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  // Staff Confidential Vault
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
  useTraffic(property ? "property-detail" : "",isStaffSession,property?.id);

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

    const prevTitle = document.title;
    const metaDesc = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    const ogTitle = document.querySelector<HTMLMetaElement>('meta[property="og:title"]');
    const ogDesc = document.querySelector<HTMLMetaElement>('meta[property="og:description"]');
    const prevDesc = metaDesc?.getAttribute('content') || '';
    const prevOgTitle = ogTitle?.getAttribute('content') || '';
    const prevOgDesc = ogDesc?.getAttribute('content') || '';

    const isLeaseTx = isRentalTab(property.tab);
    const pricePrivate = isPricePrivate(property);
    const amt = !pricePrivate ? primaryAmountForProperty(property) : 0;
    const priceText = amt > 0 ? formatIndianCurrency(amt, isLeaseTx) : 'Price on Request';
    const cleanProj = scrubSeoText(property.projectName);
    const cleanType = scrubSeoText(property.propertyType || property.tab) || 'Commercial Space';
    const cleanLoc = scrubSeoText(property.location) || 'Pune';
    const isPreLeased = property.tab === 'Pre - Leased' || /pre[\s-]*leased/i.test(property.transactionType || '');
    const txHeading = isPreLeased ? `Pre-Leased ${cleanType}` : `${cleanType} for ${isLeaseTx ? 'Lease' : 'Sale'}`;
    const pageTitle = `${cleanProj ? `${cleanProj} — ${txHeading}` : txHeading} in ${cleanLoc}, Pune (${property.propertyCode}) | The Leasing Company`;
    const areaText =
      property.builtUpAreaSqFt != null && property.builtUpAreaSqFt > 0
        ? `${formatNumber(property.builtUpAreaSqFt)} sq.ft Built-up`
        : property.carpetAreaSqFt > 0
          ? `${formatNumber(property.carpetAreaSqFt)} sq.ft Carpet`
          : '';
    const pageDesc = [cleanProj, txHeading, `${cleanLoc}, Pune`, areaText, scrubSeoText(property.furnishing), priceText]
      .filter(Boolean)
      .join(' · ');

    document.title = pageTitle;
    if (metaDesc) metaDesc.setAttribute('content', pageDesc);
    if (ogTitle) ogTitle.setAttribute('content', pageTitle);
    if (ogDesc) ogDesc.setAttribute('content', pageDesc);

    const canonicalHref = getCanonicalPropertyUrl(property);
    let canonicalLink = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    const createdCanonical = !canonicalLink;
    const prevCanonicalHref = canonicalLink?.getAttribute('href') || '';
    if (!canonicalLink) {
      canonicalLink = document.createElement('link');
      canonicalLink.rel = 'canonical';
      document.head.appendChild(canonicalLink);
    }
    canonicalLink.href = canonicalHref;

    return () => {
      document.title = prevTitle;
      if (metaDesc) metaDesc.setAttribute('content', prevDesc);
      if (ogTitle) ogTitle.setAttribute('content', prevOgTitle);
      if (ogDesc) ogDesc.setAttribute('content', prevOgDesc);
      if (canonicalLink) {
        if (createdCanonical) canonicalLink.remove();
        else if (prevCanonicalHref) canonicalLink.href = prevCanonicalHref;
      }
    };
  }, [property?.id, property?.propertyCode, property?.projectName, property?.location, property?.propertyType, property?.tab]);

  useEffect(() => {
    let active = true;
    if (!property?.id || !isStaff) return;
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

  const computedYield = isPricePrivate(property) ? null :
    property.rent && property.priceSale
      ? calculateGrossYield(property.rent, property.priceSale)
      : property.roiPercent;

  const resolvedMedia = resolvePropertyMedia(
    property,
    effectiveCentralMedia,
    effectiveProjects,
    isStaff
  );

  const askingAmount = primaryAmountForProperty(property);
  const isLease = isRentalTab(property.tab);
  const builtUpRate = calculateRateForBasis(property, AreaRateBasis.BUILT_UP);
  const hasCarpet = Number.isFinite(property.carpetAreaSqFt) && property.carpetAreaSqFt > 0;
  const hasBuiltUp = property.builtUpAreaSqFt != null && Number.isFinite(property.builtUpAreaSqFt) && property.builtUpAreaSqFt > 0;

  const shareRefToken = myReferralToken || activeReferral?.refToken || undefined;
  const canonicalUrl = getCanonicalPropertyUrl(property, shareRefToken);
  const videoWalkthroughUrl = safeHttpsVideoUrl(property.videoUrl);

  const similarProperties = isStaff?[]:selectRelatedPublicProperties(property,properties,inventoryLoadError);
  const deskLink = `https://wa.me/919766880099?text=${encodeURIComponent(buildWaEnquiryMessage({
    canonicalUrl,
    propertyCode: property.propertyCode,
    projectName: property.projectName || property.propertyType,
  }))}`;
  const contactPhoneDigits =
    activeReferral?.contactSharingEnabled && activeReferral.phone
      ? activeReferral.phone.replace(/\D/g, '').slice(-10)
      : '';
  const callHref =
    contactPhoneDigits.length === 10 ? `tel:+91${contactPhoneDigits}` : 'tel:+919766880099';

  const mapsQuery = encodeURIComponent(`${property.projectName} ${property.location} Pune`);
  const safeMap=isStaff?null:publicDetailMap(property,properties,inventoryLoadError);
  const mapsUrl=isStaff?(property.googleMapsUrl || `https://www.google.com/maps/search/?api=1&query=${mapsQuery}`):safeMap?.url??null;
  const mapsLabel=isStaff?'Open Micro-Market on Google Maps':safeMap?.label;

  const specRows: { label: string; value: string }[] = [];
  if (property.propertyType) specRows.push({ label: 'Property Type', value: property.propertyType });
  if (property.transactionType) specRows.push({ label: 'Transaction', value: property.transactionType });
  if (property.bhk) specRows.push({ label: 'Configuration', value: property.bhk });
  if (property.furnishing) specRows.push({ label: 'Furnishing / Fit-out', value: property.furnishing });
  if (property.floor && property.floor !== '-') specRows.push({ label: 'Floor', value: property.floor });
  if (property.possession) specRows.push({ label: 'Possession', value: property.possession });
  if (property.parking) specRows.push({ label: 'Parking', value: property.parking });
  if (!isPricePrivate(property) && (property.depositText || property.deposit)) {
    specRows.push({
      label: 'Security Deposit',
      value: property.depositText || formatIndianCurrency(property.deposit || 0),
    });
  }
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
  const safeParentDeveloper = parentProject ? sanitizePublicDeveloperName(parentProject.developerName) : null;
  const safeParentRera = parentProject ? sanitizePublicReraNumber(parentProject.reraNumber) : null;
  if (property.buildingGrade) specRows.push({ label: 'Building Grade', value: property.buildingGrade });
  if (safeDeveloperName) specRows.push({ label: 'Developer', value: safeDeveloperName });
  if (computedYield != null && computedYield > 0) {
    specRows.push({ label: 'Gross ROI / Yield', value: `${computedYield.toFixed(2)}% p.a.` });
  }
  if (property.lockInMonths != null && property.lockInMonths > 0) {
    specRows.push({ label: 'Lock-in Period', value: `${property.lockInMonths} Months` });
  }
  if (property.leaseTenureMonths != null && property.leaseTenureMonths > 0) {
    specRows.push({ label: 'Lease Tenure', value: `${property.leaseTenureMonths} Months` });
  }
  if (property.escalationText) specRows.push({ label: 'Rent Escalation', value: property.escalationText });
  if (property.maintenanceText) specRows.push({ label: 'Maintenance', value: property.maintenanceText });
  if (!isPricePrivate(property) && property.gstApplicable != null) {
    specRows.push({
      label: 'GST',
      value: !property.gstApplicable
        ? 'Not Applicable'
        : property.gstIncluded === true
          ? 'Included in Asking Amount'
          : property.gstIncluded === false
            ? 'Extra (Plus GST)'
            : 'Applicable (Inclusion Not Confirmed)',
    });
  }
  if (property.tenantName) specRows.push({ label: 'Sitting Tenant', value: property.tenantName });

  const isShortlisted = property ? shortlistIds.includes(property.id) : false;
  const isCompared = property ? compareIds.includes(property.id) : false;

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

  return (
    <div className={`max-w-6xl mx-auto space-y-3 sm:space-y-5${!isStaff ? ' pb-24 lg:pb-0' : ''}`}>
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
      {/* Top Navigation & Share Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3 print:hidden">
        <div className="flex w-full min-w-0 flex-wrap items-center gap-1.5 text-xs sm:w-auto sm:gap-2">
          <button
            type="button"
            onClick={() => setRoute('explore')}
            className="inline-flex min-h-11 items-center gap-1.5 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] font-medium hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Inventory</span>
          </button>

          {parentProject && (
            <button
              type="button"
              onClick={() => openProjectPage(parentProject)}
              className="inline-flex min-h-11 items-center gap-1.5 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] font-medium hover:border-[#E96932]"
            >
              <Building2 className="w-3.5 h-3.5 text-[#E96932]" />
              <span className="sm:hidden">Project page</span><span className="hidden sm:inline">{parentProject.officialName} Project Page</span>
            </button>
          )}
        </div>

        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center">
          <button
            type="button"
            aria-pressed={isShortlisted}
            onClick={() => toggleShortlist(property.id)}
            className={`inline-flex min-h-11 items-center justify-center gap-1.5 px-3 rounded-lg border text-xs font-medium ${
              isShortlisted
                ? 'border-[#E96932] bg-[#FFF1EB] dark:bg-[#2B201B] text-[#B84514] dark:text-[#F48A5D]'
                : 'border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]'
            }`}
          >
            <Bookmark className="w-3.5 h-3.5" fill={isShortlisted ? 'currentColor' : 'none'} />
            <span>{isShortlisted ? 'Shortlisted' : 'Shortlist'}</span>
          </button>
          <button
            type="button"
            aria-pressed={isCompared}
            onClick={() => toggleCompare(property.id)}
            className={`inline-flex min-h-11 items-center justify-center gap-1.5 px-3 rounded-lg border text-xs font-medium ${
              isCompared
                ? 'border-[#E96932] bg-[#FFF1EB] dark:bg-[#2B201B] text-[#B84514] dark:text-[#F48A5D]'
                : 'border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]'
            }`}
          >
            <GitCompare className="w-3.5 h-3.5" />
            <span>{isCompared ? 'In Compare' : 'Compare'}</span>
          </button>
          {!isStaff && compareIds.length > 0 && (
            <button
              type="button"
              onClick={() => setRoute('compare')}
              className="inline-flex min-h-11 items-center justify-center gap-1.5 px-3 rounded-lg border border-[#E96932]/50 bg-[#FFF8F5] dark:bg-[#2B201B] text-xs font-semibold text-[#B84514] dark:text-[#F48A5D] hover:border-[#E96932]"
            >
              <span>Compare ({compareIds.length})</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleCopyCanonicalUrl}
            className="inline-flex min-h-11 items-center justify-center gap-1.5 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] text-xs font-medium hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
          >
            {copiedLink ? <Check className="w-3.5 h-3.5 text-[#16A34A]" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedLink ? 'Link Copied' : 'Copy link'}</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex min-h-11 items-center justify-center gap-1.5 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] text-xs font-medium hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print / Brochure</span>
          </button>
          <button
            type="button"
            onClick={() => onShareWhatsApp(property)}
            className="inline-flex min-h-11 items-center justify-center gap-1.5 px-3.5 rounded-lg bg-[#157A3D] hover:bg-[#116631] text-white text-xs font-semibold"
          >
            <WhatsAppIcon className="w-3.5 h-3.5" />
            <span>Share on WhatsApp</span>
          </button>
        </div>
      </div>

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

      {/* Editorial 2-Column Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 sm:gap-5 items-start">
        <div className="min-w-0 lg:col-span-8 space-y-3 sm:space-y-5">
          {/* Property Architectural Masthead */}
          <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3 sm:p-5 space-y-2.5 sm:space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="font-mono-num font-bold text-[#202629] dark:text-[#F5F5F2]">
                    {property.propertyCode}
                  </span>
                  <span className="text-[#C8C2B8]">·</span>
                  <span className="text-[#646D72] dark:text-[#9AA3A8]">{property.portfolio}</span>
                  <span className="text-[#C8C2B8]">·</span>
                  <span className="text-[#646D72] dark:text-[#9AA3A8]">
                    {property.propertyType || property.tab}
                  </span>
                  <span className="text-[#C8C2B8]">·</span>
                  <span
                    className={`inline-flex items-center gap-1 font-semibold ${
                      property.verificationStatus === VerificationStatus.VERIFIED
                        ? 'text-[#15803D] dark:text-[#4ADE80]'
                        : 'text-[#B45309] dark:text-[#FBBF24]'
                    }`}
                  >
                    {property.verificationStatus === VerificationStatus.VERIFIED ? (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    ) : (
                      <ShieldAlert className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {property.verificationStatus === VerificationStatus.VERIFIED
                        ? 'TLC Verified'
                        : 'Availability subject to confirmation'}
                    </span>
                  </span>
                </div>

                <h1 className="mt-1.5 text-2xl leading-tight sm:text-3xl font-bold tracking-tight break-words text-[#202629] dark:text-[#F5F5F2]">
                  {property.projectName || property.propertyType}
                </h1>

                <p className="mt-1 text-xs text-[#646D72] dark:text-[#9AA3A8] flex flex-wrap items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-[#E96932] shrink-0" />
                  <span>
                    {property.location}, Pune
                    {property.towerName ? ` · ${property.towerName}` : ''}
                    {isStaff && (vaultDetails?.unitNumber || property.unitNumber)
                      ? ` · Unit ${vaultDetails?.unitNumber || property.unitNumber}`
                      : ''}
                    {property.floor && property.floor !== '-' ? ` · ${property.floor} Floor` : ''}
                  </span>
                </p>

                {isStaff && (vaultDetails?.ownerPhone || property.ownerPhone) && (
                  <div className="mt-3 rounded-xl border border-[#E96932]/40 bg-[#FFF8F5] dark:bg-[#241B17] p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-semibold text-[#202629] dark:text-[#F5F5F2] truncate">
                        Source CP: {vaultDetails?.ownerName || property.ownerName || 'Unlisted'}
                      </div>
                      <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8] font-mono-num">
                        {vaultDetails?.ownerPhone || property.ownerPhone}
                        {property.lastUpdated
                          ? ` · Last Posted: ${formatRelativeLastPosted(property.lastUpdated)}`
                          : ''}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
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
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2">
                <span className="px-2.5 py-1 rounded-md bg-[#F4F2EE] dark:bg-[#20272C] text-xs font-semibold text-[#202629] dark:text-[#F5F5F2]">
                  {property.availabilityStatus}
                </span>
                {isStaff && onEditProperty && (
                  <button
                    type="button"
                    onClick={() => onEditProperty(property)}
                    className="px-3 py-1 rounded-md border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-medium hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
                  >
                    Edit Unit
                  </button>
                )}
              </div>
            </div>
            {/* Key decision information, sourced from the same listing as the full financial breakdown. */}
            <div className="rounded-lg border border-[#ECE9E3] dark:border-[#252C32] bg-[#FFF5EF] dark:bg-[#28201C] p-3 sm:p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-medium text-[#646D72] dark:text-[#9AA3A8]">{isLease ? 'Monthly asking rent' : 'Asking sale price'}</div>
                  <div className="mt-1 text-[clamp(1.5rem,7vw,1.875rem)] sm:text-4xl font-bold tracking-tight font-mono-num text-[#202629] dark:text-[#F5F5F2] break-words">{askingAmount > 0 ? formatIndianCurrency(askingAmount, isLease) : 'Price on Request'}</div>
                </div>
                {builtUpRate != null && Number.isFinite(builtUpRate) && builtUpRate > 0 && <div className="text-xs font-semibold text-[#525A5F] dark:text-[#B4BDC2]">{formatRateValue(builtUpRate)}/sq.ft{isLease ? '/month' : ''} <span className="block font-normal">Built-up basis</span></div>}
              </div>
              <dl className="mt-3 grid grid-cols-2 sm:grid-cols-3 gap-2 sm:gap-3 border-t border-[#E6E3DD] dark:border-[#2F373D] pt-3">
                <div className="min-w-0"><dt className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Carpet area</dt><dd className="mt-1 text-sm font-semibold">{hasCarpet ? `${formatNumber(property.carpetAreaSqFt)} sq.ft` : 'Not provided'}</dd></div>
                <div className="min-w-0"><dt className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Built-up area</dt><dd className="mt-1 text-sm font-semibold">{hasBuiltUp ? `${formatNumber(property.builtUpAreaSqFt)} sq.ft` : 'Not provided'}</dd></div>
                <div className="min-w-0 col-span-2 sm:col-span-1"><dt className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Furnishing / Fit-out</dt><dd className="mt-1 text-sm font-semibold break-words">{property.furnishing || 'Not provided'}</dd></div>
              </dl>
            </div>
          </section>

          {!isStaff && (
            <div aria-label="Property contact actions" className="grid grid-cols-3 gap-1.5 lg:hidden">
              <a
                href={callHref}
                className="flex items-center justify-center gap-1 rounded-lg min-h-12 px-2 border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] text-[#202629] dark:text-[#F5F5F2] font-semibold text-xs sm:text-sm"
              >
                <Phone className="w-3.5 h-3.5 text-[#E96932] shrink-0" />
                <span>Call</span>
              </a>
              <a
                href={deskLink}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-1 rounded-lg min-h-12 px-2 bg-[#166534] text-white font-semibold text-xs sm:text-sm"
              >
                <WhatsAppIcon className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">WhatsApp</span>
              </a>
              <a
                href="#tlc-property-enquiry"
                className="flex items-center justify-center rounded-lg min-h-12 px-2 bg-[#E96932] text-[#121619] font-semibold text-xs sm:text-sm text-center"
              >
                Site visit
              </a>
            </div>
          )}
          {/* Interactive Multi-Photo Gallery + Fullscreen Lightbox */}
          <ArchitecturalMediaShowcase
            mode="property"
            title={property.projectName || property.propertyType}
            subtitle={`${property.location}, Pune`}
            propertyCode={property.propertyCode}
            actualUnitPhotos={resolvedMedia.actualUnitPhotos}
            projectBuildingPhotos={resolvedMedia.projectBuildingPhotos}
            aspectClassName="aspect-[4/3] sm:aspect-[16/9]"
          />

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

          {/* Interactive Pricing, Rate Per Sq.Ft. & Yield Breakdown */}
          <FinancialYieldBreakdown
            property={property}
            initialAreaBasis={property.portfolio === 'Commercial' ? AreaRateBasis.BUILT_UP : filter.areaBasis}
            isStaff={isStaff}
          />

          {/* Verified Specifications Grid */}
          <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3 sm:p-5 space-y-3.5">
            <h2 className="text-base sm:text-sm font-bold tracking-tight text-[#202629] dark:text-[#F5F5F2]">
              {property.verificationStatus === VerificationStatus.VERIFIED ? 'Verified Specifications & Commercial Terms' : 'Advertised Specifications & Commercial Terms'}
            </h2>
            <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-2 sm:gap-x-3 gap-y-0">
              {specRows.map((row) => (
                <div key={row.label} className="min-w-0 py-2.5 border-b border-[#ECE9E3] dark:border-[#252C32]">
                  <dt className="text-xs text-[#646D72] dark:text-[#9AA3A8]">{row.label}</dt>
                  <dd className="mt-1 text-sm font-semibold break-words text-[#202629] dark:text-[#F5F5F2]">{row.value}</dd>
                </div>
              ))}
            </dl>
            {!specRows.length && <p className="text-sm text-[#646D72] dark:text-[#9AA3A8]">Additional specifications are available on request.</p>}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-[#ECE9E3] dark:border-[#252C32] text-xs">
              <div className="flex items-center gap-1.5 text-[#646D72] dark:text-[#9AA3A8]">
                <ShieldCheck className="w-3.5 h-3.5 text-[#16A34A]" />
                <span>
                  {property.verificationStatus === VerificationStatus.VERIFIED ? 'Verified via The Leasing Company' : 'Advertised details and availability subject to confirmation'} (Owner contacts &amp; unit door numbers masked publicly)
                </span>
              </div>
              {mapsUrl&&<a
                href={mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center gap-1 font-semibold text-[#B84514] dark:text-[#F48A5D] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E96932] rounded"
              >
                <span>{mapsLabel}</span>
                <ExternalLink className="w-3 h-3" />
              </a>}
            </div>
          </section>

          {/* Location & Approximate Micro-Market Context (Privacy-Safe) */}
          {mapsUrl && (
            <section aria-label="Location and micro-market context" className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3 sm:p-5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold flex items-center gap-2 text-[#202629] dark:text-[#F5F5F2]">
                  <MapPin className="w-4 h-4 text-[#E96932]" aria-hidden="true" />
                  <span>Location &amp; Micro-Market Context</span>
                </h2>
                <a
                  href={mapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center gap-1.5 text-xs font-semibold text-[#B84514] dark:text-[#F48A5D] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E96932] rounded print:hidden"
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
            <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
              <div className="space-y-1">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#737C82] dark:text-[#8E989E]">
                  Parent Project Overview
                </div>
                <h3 className="text-base font-bold text-[#202629] dark:text-[#F5F5F2]">
                  {parentProject.officialName}
                </h3>
                <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                  {[safeParentDeveloper, parentProject.locality, parentProject.constructionStatus, safeParentRera ? `RERA ${safeParentRera}` : '']
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => openProjectPage(parentProject)}
                className="inline-flex min-h-11 items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#202629] dark:bg-[#F5F5F2] text-white dark:text-[#121619] text-xs font-semibold shrink-0 hover:opacity-90"
              >
                <span>Open Project Page</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </section>
          )}

          {!isStaff && (
            <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 print:hidden">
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

          {/* Staff Confidential Vault */}
          {isStaff && (
            <section className="rounded-xl border border-[#E96932]/40 bg-[#FFF8F5] dark:bg-[#1E1917] p-5 space-y-2 text-xs">
              <div className="font-bold text-[#B84514] dark:text-[#F48A5D]">
                TLC Confidential Staff Vault (Admin View Only)
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <span className="text-[#646D72]">Exact Unit No:</span>{' '}
                  <strong className="font-mono-num">
                    {vaultDetails?.unitNumber || property.unitNumber || '—'}
                  </strong>
                </div>
                <div>
                  <span className="text-[#646D72]">Owner POC:</span>{' '}
                  <strong>{vaultDetails?.ownerName || property.ownerName || '—'}</strong> (
                  {maskPhoneNumber(vaultDetails?.ownerPhone || property.ownerPhone, canRevealPhones)})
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
                  ({maskPhoneNumber(vaultDetails?.brokerPhone || property.brokerPhone, canRevealPhones)})
                </div>
              </div>
              {(vaultDetails?.remarks || property.remarks) && (
                <div className="pt-1 text-[#444D52] dark:text-[#C5CDD2]">
                  <strong>Internal Remarks:</strong> {vaultDetails?.remarks || property.remarks}
                </div>
              )}
            </section>
          )}
        </div>

        {/* Sticky Right Enquiry & Site-Visit Column */}
        <div id="tlc-property-enquiry" className="min-w-0 lg:col-span-4 lg:sticky lg:top-20 space-y-3 scroll-mt-24 print:hidden">
          <StickyEnquiryBookingRail
            mode="property"
            property={property}
            project={parentProject}
            sticky={false}
            onShareWhatsApp={() => onShareWhatsApp(property)}
            mapsUrl={mapsUrl}
            mapsLabel={mapsLabel}
            canonicalUrl={canonicalUrl}
          />
          <p className="px-2 pb-2 lg:pb-0 text-[11px] text-center text-[#646D72] dark:text-[#9AA3A8]">Availability and visit timing are subject to confirmation.</p>
        </div>
      </div>
      {!isStaff && (
        <div
          aria-label="Sticky mobile property actions"
          className="fixed inset-x-0 bottom-16 z-30 border-t border-[#E6E3DD] dark:border-[#272E34] bg-white/95 dark:bg-[#171C20]/95 backdrop-blur-xs px-2.5 py-2 lg:hidden print:hidden"
        >
          <div className="max-w-lg mx-auto grid grid-cols-3 gap-1.5">
            <a
              href={callHref}
              className="flex items-center justify-center gap-1 rounded-lg min-h-11 px-2 border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] text-[#202629] dark:text-[#F5F5F2] font-semibold text-xs"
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
      {!isStaff && similarProperties.length > 0 && (
        <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 space-y-3 print:hidden">
          <h2 className="text-base font-bold">Similar properties in {property.location}</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {similarProperties.map((p) => (
              <button key={p.id} type="button" onClick={() => { openPropertyPage(p); window.scrollTo({ top: 0 }); }} className="min-h-11 text-left rounded-lg border border-[#E6E3DD] dark:border-[#272E34] p-3 hover:border-[#E96932] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E96932]">
                <div className="font-semibold text-sm">{p.projectName || p.propertyType}</div>
                <div className="mt-1 text-xs text-[#646D72] dark:text-[#9AA3A8]">{p.carpetAreaSqFt > 0 ? `${formatNumber(p.carpetAreaSqFt)} sq.ft carpet · ` : ''}{p.propertyType}</div>
                <div className="mt-1 flex justify-between gap-2 text-xs font-semibold"><span>{primaryAmountForProperty(p) > 0 ? formatIndianCurrency(primaryAmountForProperty(p), isRentalTab(p.tab)) : 'Price on request'}</span><span className="text-[#B84514] dark:text-[#F48A5D]">View details →</span></div>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
