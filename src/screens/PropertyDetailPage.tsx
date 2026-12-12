import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Award,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  Layers,
  MapPin,
  MessageSquare,
  Phone,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import {
  AreaRateBasis,
  DirectoryProject,
  InventoryTab,
  PropertyItem,
  PropertyMediaItem,
  VerificationStatus,
} from '../types/tlc';
import { tlcApi } from '../lib/apiClient';
import {
  calculateGrossYield,
  calculateLoadingPercentage,
  formatIndianCurrency,
  formatIndianCurrencyFull,
  formatNumber,
  formatRateForBasis,
  isRentalTab,
  maskPhoneNumber,
  primaryAmountForProperty,
} from '../utils/calculations';
import { matchProjectForProperty, resolvePropertyMedia } from '../utils/projectMedia';
import { buildWhatsAppUrl, getCanonicalPropertyUrl } from '../utils/whatsapp';
import { useTlcStore } from '../store/useTlcStore';
import { WhatsAppIcon } from '../components/WhatsAppIcon';

interface PropertyDetailPageProps {
  onShareWhatsApp: (property: PropertyItem) => void;
  onEditProperty?: (property: PropertyItem) => void;
}

const TLC_DESK_WHATSAPP = '919766880099';

export const PropertyDetailPage: React.FC<PropertyDetailPageProps> = ({
  onShareWhatsApp,
  onEditProperty,
}) => {
  const {
    selectedPropertySlug,
    properties,
    projects,
    centralMediaLibrary,
    activeReferral,
    myReferralToken,
    isAuthenticated,
    isStaffSession,
    portalView,
    canRevealPhones,
    activeAccount,
    filter,
    setRoute,
    openProjectPage,
    submitPublicEnquiry,
    fetchConfidentialVault,
    notify,
  } = useTlcStore();

  const isStaff = isStaffSession && portalView === 'admin';

  const [fetchedProperty, setFetchedProperty] = useState<PropertyItem | null>(null);
  const [fetchedProject, setFetchedProject] = useState<DirectoryProject | null>(null);
  const [fetchedCentralMedia, setFetchedCentralMedia] = useState<PropertyMediaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFoundError, setNotFoundError] = useState<string | null>(null);

  const [activePhotoIdx, setActivePhotoIdx] = useState(0);
  const [copiedLink, setCopiedLink] = useState(false);

  // Public Enquiry / Site Visit Form State
  const [enquiryMode, setEnquiryMode] = useState<'Site Visit' | 'Property Enquiry'>('Site Visit');
  const [requesterName, setRequesterName] = useState('');
  const [requesterPhone, setRequesterPhone] = useState('');
  const [requesterEmail, setRequesterEmail] = useState('');
  const [preferredDate, setPreferredDate] = useState('');
  const [preferredTime, setPreferredTime] = useState('11:30 AM');
  const [enquiryMessage, setEnquiryMessage] = useState('');
  const [submittingEnquiry, setSubmittingEnquiry] = useState(false);
  const [submittedEnquiryId, setSubmittedEnquiryId] = useState<string | null>(null);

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
    if (isAuthenticated) {
      setRequesterName((prev) => prev || activeAccount.name || '');
      setRequesterPhone((prev) => prev || activeAccount.phone || '');
      setRequesterEmail((prev) => prev || activeAccount.email || '');
    }
  }, [isAuthenticated, activeAccount.name, activeAccount.phone, activeAccount.email]);

  useEffect(() => {
    let active = true;
    const slug = (selectedPropertySlug || '').trim();
    setActivePhotoIdx(0);
    setSubmittedEnquiryId(null);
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
      const res = await tlcApi.getPublicPropertyDetail(slug);
      if (!active) return;
      if (res.ok && res.data?.property) {
        setFetchedProperty(res.data.property);
        setFetchedProject(res.data.project);
        setFetchedCentralMedia(res.data.centralMediaLibrary || []);
        setNotFoundError(null);
      } else {
        const localMatch = properties.find(
          (p) =>
            p.propertyCode.toLowerCase() === slug.toLowerCase() ||
            p.id.toLowerCase() === slug.toLowerCase()
        );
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
    if (fetchedProperty) return fetchedProperty;
    if (!selectedPropertySlug) return null;
    const needle = selectedPropertySlug.toLowerCase();
    const local = properties.find(
      (p) => p.propertyCode.toLowerCase() === needle || p.id.toLowerCase() === needle
    );
    return isStaff ? local ?? null : null;
  }, [fetchedProperty, selectedPropertySlug, properties, isStaff]);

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
            className="px-4 py-2 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold"
          >
            Browse Active Pune Inventory
          </button>
          <button
            type="button"
            onClick={() => setRoute('projects')}
            className="px-4 py-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-semibold hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
          >
            Explore Project Directory
          </button>
        </div>
      </div>
    );
  }

  const isRental = isRentalTab(property.tab);
  const amount = primaryAmountForProperty(property);
  const effectiveBasis =
    property.portfolio === 'Commercial' && isRental ? AreaRateBasis.CARPET : filter.areaBasis;
  const loadingPct = calculateLoadingPercentage(property.carpetAreaSqFt, property.builtUpAreaSqFt);
  const computedYield =
    property.rent && property.priceSale
      ? calculateGrossYield(property.rent, property.priceSale)
      : property.roiPercent;

  const resolvedMedia = resolvePropertyMedia(
    property,
    effectiveCentralMedia,
    effectiveProjects,
    isStaff
  );
  const galleryPhotos = resolvedMedia.gallery;
  const safeIdx = galleryPhotos.length > 0 ? Math.min(activePhotoIdx, galleryPhotos.length - 1) : 0;
  const activePhoto = galleryPhotos[safeIdx] ?? null;

  const shareRefToken = myReferralToken || activeReferral?.refToken || undefined;
  const canonicalUrl = getCanonicalPropertyUrl(property, shareRefToken);

  const mapsQuery = encodeURIComponent(`${property.projectName} ${property.location} Pune`);
  const mapsUrl =
    property.googleMapsUrl || `https://www.google.com/maps/search/?api=1&query=${mapsQuery}`;

  const directDeskWhatsAppText = [
    `Hi The Leasing Company, I would like to enquire about:`,
    `*Ref Code:* ${property.propertyCode}`,
    `*Project:* ${property.projectName || property.propertyType} (${property.location})`,
    property.carpetAreaSqFt > 0
      ? `*Carpet Area:* ${formatNumber(property.carpetAreaSqFt)} sq.ft.`
      : '',
    amount > 0 ? `*Listed ${isRental ? 'Rent' : 'Price'}:* ${formatIndianCurrency(amount, isRental)}` : '',
    activeReferral ? `*Referred Partner:* ${activeReferral.name} (${activeReferral.company})` : '',
    `Link: ${canonicalUrl}`,
  ]
    .filter(Boolean)
    .join('\n');

  const directDeskWhatsAppUrl = buildWhatsAppUrl(directDeskWhatsAppText, TLC_DESK_WHATSAPP);

  const specRows: { label: string; value: string }[] = [];
  if (property.propertyType) specRows.push({ label: 'Property Type', value: property.propertyType });
  if (property.transactionType) specRows.push({ label: 'Transaction', value: property.transactionType });
  if (property.bhk) specRows.push({ label: 'Configuration', value: property.bhk });
  if (property.furnishing) specRows.push({ label: 'Furnishing / Fit-out', value: property.furnishing });
  if (property.floor && property.floor !== '-') specRows.push({ label: 'Floor', value: property.floor });
  if (property.possession) specRows.push({ label: 'Possession', value: property.possession });
  if (property.parking) specRows.push({ label: 'Parking', value: property.parking });
  if (property.depositText || property.deposit) {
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
  if (property.buildingGrade) specRows.push({ label: 'Building Grade', value: property.buildingGrade });
  if (property.developerName) specRows.push({ label: 'Developer', value: property.developerName });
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
  if (property.tenantName) specRows.push({ label: 'Sitting Tenant', value: property.tenantName });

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

  const handleSubmitPublicEnquiry = async (e: React.FormEvent) => {
    e.preventDefault();
    const digits = requesterPhone.replace(/\D/g, '').slice(-10);
    if (!requesterName.trim() || digits.length !== 10) {
      notify('Enter your full name and a valid 10-digit mobile number.', 'warning');
      return;
    }
    setSubmittingEnquiry(true);
    const res = await submitPublicEnquiry({
      kind: enquiryMode,
      propertyId: property.id,
      propertyCode: property.propertyCode,
      projectId: parentProject?.id || property.projectId,
      projectName: property.projectName,
      location: property.location,
      requesterName: requesterName.trim(),
      requesterPhone: digits,
      requesterEmail: requesterEmail.trim() || undefined,
      preferredDate: preferredDate || undefined,
      preferredTime: preferredDate ? preferredTime : undefined,
      message:
        enquiryMessage.trim() ||
        `${enquiryMode} requested for ${property.propertyCode} (${property.projectName})`,
    });
    setSubmittingEnquiry(false);
    if (res.ok) {
      setSubmittedEnquiryId(res.enquiryId || 'CONFIRMED');
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-5">
      {/* Top Breadcrumb Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => setRoute('explore')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] font-medium hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Inventory</span>
          </button>

          {parentProject && (
            <button
              type="button"
              onClick={() => openProjectPage(parentProject)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] font-medium hover:border-[#E96932]"
            >
              <Building2 className="w-3.5 h-3.5 text-[#E96932]" />
              <span>{parentProject.officialName} Project Page</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopyCanonicalUrl}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] text-xs font-medium hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
          >
            {copiedLink ? <Check className="w-3.5 h-3.5 text-[#16A34A]" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedLink ? 'Link Copied' : 'Copy Share Link'}</span>
          </button>
          <button
            type="button"
            onClick={() => onShareWhatsApp(property)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#25D366] hover:bg-[#1EBE5B] text-white text-xs font-semibold"
          >
            <WhatsAppIcon className="w-3.5 h-3.5" />
            <span>Share on WhatsApp</span>
          </button>
        </div>
      </div>

      {/* Server-Verified Partner Branding Banner (Only shown when HMAC token verifies cleanly) */}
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
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E96932]/40 bg-white dark:bg-[#171C20] font-mono-num font-semibold text-[#202629] dark:text-[#F5F5F2] hover:border-[#E96932]"
            >
              <Phone className="w-3.5 h-3.5 text-[#E96932]" />
              <span>+91 {activeReferral.phone.replace(/\D/g, '').slice(-10)}</span>
            </a>
          )}
        </div>
      )}

      {/* Main Layout: 2-Column on Desktop (Left Details & Gallery, Right Schedule Visit / Enquiries) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
        <div className="lg:col-span-2 space-y-5">
          {/* Header & Primary Financials */}
          <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-5 space-y-4">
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
                        : 'Reverification Required'}
                    </span>
                  </span>
                </div>

                <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-[#202629] dark:text-[#F5F5F2]">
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

            {/* Key KPI Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3.5 rounded-xl border border-[#ECE9E3] dark:border-[#252C32] bg-[#F8F7F4] dark:bg-[#121619]">
              <div>
                <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                  {isRental ? 'Expected Monthly Rent' : 'Asking Price'}
                </div>
                <div className="mt-0.5 text-lg font-bold font-mono-num text-[#202629] dark:text-[#F5F5F2]">
                  {amount > 0 ? formatIndianCurrency(amount, isRental) : 'On Request'}
                </div>
                {amount > 0 && (
                  <div className="text-[11px] font-mono-num text-[#646D72] dark:text-[#9AA3A8]">
                    {formatIndianCurrencyFull(amount)}
                  </div>
                )}
              </div>

              <div>
                <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                  Indicative Rate ({effectiveBasis})
                </div>
                <div className="mt-0.5 text-base font-semibold font-mono-num text-[#202629] dark:text-[#F5F5F2]">
                  {formatRateForBasis(property, effectiveBasis, false)}
                </div>
                <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">per sq.ft.</div>
              </div>

              <div>
                <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">Carpet Area</div>
                <div className="mt-0.5 text-base font-semibold font-mono-num text-[#202629] dark:text-[#F5F5F2]">
                  {property.carpetAreaSqFt > 0 ? `${formatNumber(property.carpetAreaSqFt)} sq.ft.` : '—'}
                </div>
                {isStaff && loadingPct != null && (
                  <div className="text-[11px] font-mono-num text-[#646D72] dark:text-[#9AA3A8]">
                    +{loadingPct.toFixed(1)}% loading
                  </div>
                )}
              </div>

              <div>
                <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                  {property.saleableAreaSqFt ? 'Built-up / Saleable' : 'Built-up Area'}
                </div>
                <div className="mt-0.5 text-base font-semibold font-mono-num text-[#202629] dark:text-[#F5F5F2]">
                  {property.builtUpAreaSqFt && property.builtUpAreaSqFt > 0
                    ? `${formatNumber(property.builtUpAreaSqFt)} sq.ft.`
                    : '—'}
                </div>
                {property.saleableAreaSqFt && property.saleableAreaSqFt > 0 && (
                  <div className="text-[11px] font-mono-num text-[#646D72] dark:text-[#9AA3A8]">
                    Saleable: {formatNumber(property.saleableAreaSqFt)} sq.ft.
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Photography Section: Strict Separation Between Unit Interiors & Approved Project Media */}
          <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold flex items-center gap-1.5">
                <Layers className="w-4 h-4 text-[#E96932]" />
                <span>Verified Property &amp; Project Photography</span>
              </h2>
              <span className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                {resolvedMedia.actualUnitPhotos.length} Unit Photo(s) ·{' '}
                {resolvedMedia.projectBuildingPhotos.length} Shared Project Photo(s)
              </span>
            </div>

            {activePhoto ? (
              <div className="space-y-3">
                <div className="relative h-64 sm:h-80 w-full rounded-xl overflow-hidden border border-[#E6E3DD] dark:border-[#272E34] bg-[#F8F7F4] dark:bg-[#121619]">
                  <img
                    src={activePhoto.url}
                    alt={activePhoto.caption || `${property.projectName} — ${activePhoto.category}`}
                    className="w-full h-full object-cover"
                  />
                  {activePhoto.isInherited ? (
                    <div className="absolute top-3 left-3 max-w-[85%] px-2.5 py-1 rounded-md bg-black/80 text-white text-xs font-medium backdrop-blur-xs flex flex-wrap items-center gap-1.5">
                      <span>{activePhoto.inheritedBadgeText}</span>
                      <span className="opacity-75">· {activePhoto.category}</span>
                    </div>
                  ) : (
                    <div className="absolute top-3 left-3 max-w-[85%] px-2.5 py-1 rounded-md bg-[#16A34A]/90 text-white text-xs font-semibold flex flex-wrap items-center gap-1.5">
                      <span>Actual Unit Photograph</span>
                      <span className="opacity-90">· {activePhoto.category}</span>
                    </div>
                  )}

                  {activePhoto.caption && (
                    <div className="absolute bottom-3 left-3 max-w-[70%] px-2.5 py-1 rounded bg-black/70 text-white text-xs truncate">
                      {activePhoto.caption}
                    </div>
                  )}

                  {galleryPhotos.length > 1 && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          setActivePhotoIdx((i) => (i - 1 + galleryPhotos.length) % galleryPhotos.length)
                        }
                        aria-label="Previous photo"
                        className="absolute left-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-black/60 text-white hover:bg-black/80"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setActivePhotoIdx((i) => (i + 1) % galleryPhotos.length)}
                        aria-label="Next photo"
                        className="absolute right-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-black/60 text-white hover:bg-black/80"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                      <span className="absolute bottom-3 right-3 px-2.5 py-1 rounded bg-black/70 text-white text-xs font-mono-num">
                        {safeIdx + 1} / {galleryPhotos.length}
                      </span>
                    </>
                  )}
                </div>

                {/* Strip A: Actual Unit Photos */}
                <div className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-[#F8F7F4]/70 dark:bg-[#121619]/70 p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="font-bold text-[#15803D] dark:text-[#4ADE80]">
                      Actual Unit Photographs ({resolvedMedia.actualUnitPhotos.length})
                    </span>
                    <span className="text-[#646D72] dark:text-[#9AA3A8]">
                      Exclusive to {property.propertyCode}
                    </span>
                  </div>
                  {resolvedMedia.actualUnitPhotos.length > 0 ? (
                    <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
                      {resolvedMedia.actualUnitPhotos.map((item) => {
                        const globalIdx = galleryPhotos.findIndex((g) => g.id === item.id);
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => setActivePhotoIdx(globalIdx >= 0 ? globalIdx : 0)}
                            className={`relative h-16 w-28 rounded-lg overflow-hidden border-2 shrink-0 ${
                              globalIdx === safeIdx
                                ? 'border-[#16A34A]'
                                : 'border-transparent opacity-75 hover:opacity-100'
                            }`}
                          >
                            <img
                              src={item.url}
                              alt={item.caption || item.category}
                              className="w-full h-full object-cover"
                            />
                            <span className="absolute bottom-0 inset-x-0 bg-[#15803D]/85 text-white text-[9px] px-1 py-0.5 truncate">
                              {item.category}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                      No actual interior photographs uploaded for {property.propertyCode} yet. Approved project &amp; building exterior photos are shown below as building reference only.
                    </p>
                  )}
                </div>

                {/* Strip B: Inherited Project / Tower Photos */}
                {resolvedMedia.projectBuildingPhotos.length > 0 && (
                  <div className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-[#F8F7F4]/70 dark:bg-[#121619]/70 p-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="font-bold text-[#202629] dark:text-[#F5F5F2]">
                        Project &amp; Building Photographs ({resolvedMedia.projectBuildingPhotos.length})
                      </span>
                      <span className="text-[#B45309] dark:text-[#FCD34D] font-medium">
                        Project Photograph — Not Actual Unit Interior
                      </span>
                    </div>
                    <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
                      {resolvedMedia.projectBuildingPhotos.map((item) => {
                        const globalIdx = galleryPhotos.findIndex((g) => g.id === item.id);
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => setActivePhotoIdx(globalIdx >= 0 ? globalIdx : 0)}
                            className={`relative h-16 w-28 rounded-lg overflow-hidden border-2 shrink-0 ${
                              globalIdx === safeIdx
                                ? 'border-[#E96932]'
                                : 'border-transparent opacity-75 hover:opacity-100'
                            }`}
                          >
                            <img
                              src={item.url}
                              alt={item.caption || item.category}
                              className="w-full h-full object-cover"
                            />
                            <span className="absolute bottom-0 inset-x-0 bg-black/75 text-white text-[9px] px-1 py-0.5 truncate">
                              {item.towerName ? `${item.towerName} · ` : ''}
                              {item.category}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-[#F4F2EE] dark:bg-[#121619] p-8 text-center space-y-2">
                <Building2 className="w-7 h-7 text-[#737C82] mx-auto opacity-70" />
                <div className="text-sm font-semibold text-[#202629] dark:text-[#F5F5F2]">
                  Photograph Pending Verification
                </div>
                <p className="text-xs text-[#646D72] dark:text-[#9AA3A8] max-w-md mx-auto">
                  No verified photographs have been uploaded for this unit or project yet. TLC never displays stock images or photos from another unit.
                </p>
              </div>
            )}
          </section>

          {/* Property Specifications */}
          <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-5 space-y-3">
            <h2 className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2]">
              Verified Specifications &amp; Commercial Terms
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {specRows.map((row) => (
                <div
                  key={row.label}
                  className="p-3 rounded-lg border border-[#ECE9E3] dark:border-[#252C32] bg-[#FAF9F6] dark:bg-[#121619]"
                >
                  <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">{row.label}</div>
                  <div className="mt-0.5 text-xs font-semibold text-[#202629] dark:text-[#F5F5F2]">
                    {row.value}
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#ECE9E3] dark:border-[#252C32] text-xs">
              <div className="flex items-center gap-1.5 text-[#646D72] dark:text-[#9AA3A8]">
                <ShieldCheck className="w-3.5 h-3.5 text-[#16A34A]" />
                <span>
                  Verified via The Leasing Company (Owner contacts &amp; unit door numbers masked publicly)
                </span>
              </div>
              <a
                href={mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-[#B84514] dark:text-[#F48A5D] hover:underline"
              >
                <span>Open Micro-Market on Google Maps</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </section>

          {/* Staff Confidential Vault (Visible strictly to authenticated TLC Staff in Admin View) */}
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
                    {vaultDetails?.brokerName || property.brokerName || vaultDetails?.source || property.source || '—'}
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

        {/* Right Sticky Column: Schedule Site Visit / Enquiry + Quick Actions */}
        <aside className="space-y-4 lg:sticky lg:top-20">
          <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-5 space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#ECE9E3] dark:border-[#252C32]">
              <div>
                <h2 className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2]">
                  Arrange Inspection or Enquiry
                </h2>
                <p className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                  Direct TLC Advisory coordination — no account required
                </p>
              </div>
            </div>

            {/* Mode Switch */}
            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#F4F2EE] dark:bg-[#121619] text-xs">
              {(['Site Visit', 'Property Enquiry'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setEnquiryMode(m)}
                  className={`py-1.5 rounded-md font-semibold transition-colors ${
                    enquiryMode === m
                      ? 'bg-white dark:bg-[#20272C] text-[#202629] dark:text-[#F5F5F2] shadow-xs'
                      : 'text-[#646D72] dark:text-[#9AA3A8]'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>

            {submittedEnquiryId ? (
              <div className="rounded-xl border border-[#16A34A]/40 bg-[#F0FDF4] dark:bg-[#13261A] p-4 space-y-2 text-xs">
                <div className="flex items-center gap-2 font-bold text-[#15803D] dark:text-[#4ADE80]">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{enquiryMode} Confirmed ({submittedEnquiryId})</span>
                </div>
                <p className="text-[#444D52] dark:text-[#C5CDD2] leading-relaxed">
                  Our TLC coordination desk has received your request for{' '}
                  <strong>{property.propertyCode}</strong> and will confirm timing with you shortly.
                  {activeReferral
                    ? ` Attributed to Partner ${activeReferral.name} (${activeReferral.company}).`
                    : ''}
                </p>
                <button
                  type="button"
                  onClick={() => setSubmittedEnquiryId(null)}
                  className="text-[11px] font-semibold text-[#15803D] dark:text-[#4ADE80] hover:underline"
                >
                  Submit another request
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmitPublicEnquiry} className="space-y-3 text-xs">
                <div>
                  <label className="block font-medium mb-1">Full Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="Your full name"
                    value={requesterName}
                    onChange={(e) => setRequesterName(e.target.value)}
                    className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
                  />
                </div>

                <div>
                  <label className="block font-medium mb-1">10-Digit Mobile / WhatsApp *</label>
                  <input
                    type="tel"
                    required
                    placeholder="e.g. 9822012345"
                    value={requesterPhone}
                    onChange={(e) => setRequesterPhone(e.target.value)}
                    className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 font-mono-num"
                  />
                </div>

                <div>
                  <label className="block font-medium mb-1">Work Email (optional)</label>
                  <input
                    type="email"
                    placeholder="name@company.com"
                    value={requesterEmail}
                    onChange={(e) => setRequesterEmail(e.target.value)}
                    className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
                  />
                </div>

                {enquiryMode === 'Site Visit' && (
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block font-medium mb-1">Preferred Date</label>
                      <input
                        type="date"
                        value={preferredDate}
                        onChange={(e) => setPreferredDate(e.target.value)}
                        className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 py-2"
                      />
                    </div>
                    <div>
                      <label className="block font-medium mb-1">Time Slot</label>
                      <select
                        value={preferredTime}
                        onChange={(e) => setPreferredTime(e.target.value)}
                        className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2 py-2"
                      >
                        <option value="10:30 AM">10:30 AM</option>
                        <option value="11:30 AM">11:30 AM</option>
                        <option value="02:30 PM">02:30 PM</option>
                        <option value="04:00 PM">04:00 PM</option>
                        <option value="05:30 PM">05:30 PM</option>
                      </select>
                    </div>
                  </div>
                )}

                <div>
                  <label className="block font-medium mb-1">Requirement / Note</label>
                  <textarea
                    rows={2}
                    placeholder="Share seating needs, move-in timeline, or questions..."
                    value={enquiryMessage}
                    onChange={(e) => setEnquiryMessage(e.target.value)}
                    className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submittingEnquiry}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] font-semibold disabled:opacity-60"
                >
                  {enquiryMode === 'Site Visit' ? (
                    <Calendar className="w-4 h-4" />
                  ) : (
                    <MessageSquare className="w-4 h-4" />
                  )}
                  <span>
                    {submittingEnquiry
                      ? 'Submitting Request...'
                      : enquiryMode === 'Site Visit'
                        ? 'Request Guided Site Visit'
                        : 'Submit Property Enquiry'}
                  </span>
                </button>
              </form>
            )}

            <div className="pt-3 border-t border-[#ECE9E3] dark:border-[#252C32] space-y-2">
              <a
                href={directDeskWhatsAppUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#25D366] hover:bg-[#1EBE5B] text-white text-xs font-semibold"
              >
                <WhatsAppIcon className="w-4 h-4" />
                <span>WhatsApp TLC Advisory Desk</span>
              </a>
              <p className="text-[10px] text-center text-[#646D72] dark:text-[#9AA3A8] font-mono">
                {canonicalUrl}
              </p>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
};
