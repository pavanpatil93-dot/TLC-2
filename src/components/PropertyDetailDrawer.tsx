import React, { useEffect, useState } from 'react';
import {
  Archive,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Edit3,
  ExternalLink,
  MapPin,
  MessageSquare,
  ShieldAlert,
  X,
} from 'lucide-react';
import {
  AreaRateBasis,
  AvailabilityStatus,
  CrmLead,
  InventoryTab,
  PropertyItem,
  VerificationStatus,
} from '../types/tlc';
import {
  calculateGrossYield,
  calculateLoadingPercentage,
  computeDetailedCompleteness,
  formatIndianCurrency,
  formatIndianCurrencyFull,
  formatNumber,
  formatRateForBasis,
  isRentalTab,
  maskPhoneNumber,
  minimumRequiredMissingFields,
  primaryAmountForProperty,
} from '../utils/calculations';
import { buildWhatsAppUrl, getCanonicalPropertyUrl } from '../utils/whatsapp';
import { resolvePropertyMedia } from '../utils/projectMedia';
import { useTlcStore } from '../store/useTlcStore';
import { canApprovePublish } from '../utils/permissions';
import { WhatsAppIcon } from './WhatsAppIcon';

interface PropertyDetailDrawerProps {
  property: PropertyItem | null;
  areaBasis: AreaRateBasis;
  onClose: () => void;
  onEdit: (property: PropertyItem) => void;
  onShareWhatsApp: (property: PropertyItem) => void;
}

const TLC_DESK_WHATSAPP = '919766880099';

export const PropertyDetailDrawer: React.FC<PropertyDetailDrawerProps> = ({
  property,
  areaBasis,
  onClose,
  onEdit,
  onShareWhatsApp,
}) => {
  const {
    verifyProperty,
    updatePropertyAvailability,
    archiveProperty,
    canRevealPhones,
    activeAccount,
    isAuthenticated,
    isStaffSession,
    portalView,
    centralMediaLibrary,
    projects,
    upsertLead,
    addEnquiry,
    submitPublicEnquiry,
    openPropertyPage,
    myReferralToken,
    activeReferral,
    fetchConfidentialVault,
    notify,
  } = useTlcStore();

  const [activePhotoIdx, setActivePhotoIdx] = useState(0);
  const [touchStartX, setTouchStartX] = useState<number | null>(null);
  const [enquiryOpen, setEnquiryOpen] = useState(false);
  const [enquiryType, setEnquiryType] = useState<'Enquiry' | 'Site Visit'>('Enquiry');
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [visitDate, setVisitDate] = useState('');
  const [clientMessage, setClientMessage] = useState('');
  const [enquirySubmitted, setEnquirySubmitted] = useState(false);
  const [vaultDetails, setVaultDetails] = useState<{
    unitNumber: string;
    ownerName: string;
    ownerPhone: string;
    brokerName?: string;
    brokerPhone?: string;
    source: string;
    remarks: string;
  } | null>(null);

  const isStaff = isStaffSession && portalView === 'admin';

  useEffect(() => {
    setActivePhotoIdx(0);
    setEnquiryOpen(false);
    setEnquirySubmitted(false);
    setVaultDetails(null);
    if (isAuthenticated) {
      setClientName(activeAccount.name || '');
      setClientPhone(activeAccount.phone || '');
    } else {
      setClientName('');
      setClientPhone('');
    }
    setVisitDate('');
    setClientMessage('');
  }, [property?.id, isAuthenticated, activeAccount.name, activeAccount.phone]);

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

  if (!property) return null;

  const canVerify = isStaff && canApprovePublish(activeAccount.role);
  const displayUnitNumber = vaultDetails?.unitNumber ?? property.unitNumber;
  const displayOwnerName = vaultDetails?.ownerName ?? property.ownerName;
  const displayOwnerPhone = vaultDetails?.ownerPhone ?? property.ownerPhone;
  const displayBrokerName = vaultDetails?.brokerName ?? property.brokerName;
  const displayBrokerPhone = vaultDetails?.brokerPhone ?? property.brokerPhone;
  const displaySource = vaultDetails?.source ?? property.source;
  const displayRemarks = vaultDetails?.remarks ?? property.remarks;

  const isRental = isRentalTab(property.tab);
  const amount = primaryAmountForProperty(property);
  // Commercial rent/sq.ft. MUST be calculated on Carpet Area
  const effectiveBasis =
    property.portfolio === 'Commercial' && isRental ? AreaRateBasis.CARPET : areaBasis;

  const completeness = computeDetailedCompleteness(property);
  const verificationMissing = minimumRequiredMissingFields(property);
  const loadingPct = calculateLoadingPercentage(property.carpetAreaSqFt, property.builtUpAreaSqFt);
  const computedYield =
    property.rent && property.priceSale
      ? calculateGrossYield(property.rent, property.priceSale)
      : property.roiPercent;

  // 5-Step Media Resolution Hierarchy (Actual Unit Cover -> Unit Gallery -> Tower -> Project -> Neutral Placeholder)
  const resolvedMedia = resolvePropertyMedia(property, centralMediaLibrary, projects, isStaff);
  const galleryPhotos = resolvedMedia.gallery;
  const safeIdx =
    galleryPhotos.length > 0
      ? Math.min(activePhotoIdx, galleryPhotos.length - 1)
      : 0;
  const activePhoto = galleryPhotos[safeIdx] ?? null;
  const canonicalUrl = getCanonicalPropertyUrl(
    property,
    myReferralToken || activeReferral?.refToken || undefined
  );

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
    `Please share availability and site visit details.`,
  ]
    .filter(Boolean)
    .join('\n');

  const directDeskWhatsAppUrl = buildWhatsAppUrl(directDeskWhatsAppText, TLC_DESK_WHATSAPP);

  const handleEnquirySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPhone = clientPhone.replace(/\D/g, '').slice(-10);
    if (!clientName.trim() || cleanPhone.length !== 10) {
      notify('Enter your name and a valid 10-digit mobile number.', 'warning');
      return;
    }

    const today = new Date().toISOString().slice(0, 10);
    const newLead: CrmLead = {
      id: `CRM-WEB-${Date.now().toString().slice(-5)}`,
      name: clientName.trim(),
      phone: cleanPhone,
      clientType: 'Direct Client',
      segment: property.portfolio,
      requirement: `${enquiryType} for ${property.propertyCode} (${property.projectName})`,
      propertyType: property.propertyType || property.tab,
      transaction:
        property.tab === InventoryTab.PRE_LEASED
          ? 'Pre-Leased'
          : isRental
            ? 'Lease'
            : 'Sale',
      location: property.location,
      budget: amount > 0 ? String(amount) : '',
      budgetNumeric: amount > 0 ? amount : undefined,
      carpetSqFt: property.carpetAreaSqFt > 0 ? property.carpetAreaSqFt : undefined,
      status: enquiryType === 'Site Visit' ? 'Site Visit Pending' : 'New',
      nextFollowUp: visitDate || today,
      notes: [
        `${enquiryType} submitted on website for ${property.propertyCode}.`,
        visitDate ? `Preferred visit date: ${visitDate}.` : '',
        clientMessage.trim() ? `Client note: ${clientMessage.trim()}` : '',
      ]
        .filter(Boolean)
        .join(' '),
      assignedTo: 'TLC Advisory Desk',
      source: 'Website Property Enquiry',
      priority: 'High',
      createdAt: today,
      shortlistedPropertyIds: [property.id],
      activities: [
        {
          id: `act-${Date.now()}`,
          timestamp: `${today}`,
          type: enquiryType === 'Site Visit' ? 'Site Visit' : 'Note',
          summary: `${enquiryType} received for ${property.propertyCode} (${property.projectName}, ${property.location}).`,
          actor: clientName.trim(),
        },
      ],
    };

    upsertLead(newLead);
    if (isAuthenticated) {
      void addEnquiry({
        kind: enquiryType === 'Site Visit' ? 'Site Visit' : 'Property Enquiry',
        propertyId: property.id,
        propertyCode: property.propertyCode,
        projectName: property.projectName,
        location: property.location,
        requesterId: activeAccount.id,
        requesterName: clientName.trim(),
        requesterRole: activeAccount.role,
        requesterCompany: activeAccount.company,
        ownerAccountId: property.submittedById,
        preferredDate: visitDate || undefined,
        message: clientMessage.trim() || `${enquiryType} for ${property.propertyCode}`,
      });
    } else {
      void submitPublicEnquiry({
        kind: enquiryType === 'Site Visit' ? 'Site Visit' : 'Property Enquiry',
        propertyId: property.id,
        propertyCode: property.propertyCode,
        projectId: property.projectId,
        projectName: property.projectName,
        location: property.location,
        requesterName: clientName.trim(),
        requesterPhone: cleanPhone,
        preferredDate: visitDate || undefined,
        message: clientMessage.trim() || `${enquiryType} for ${property.propertyCode}`,
      });
    }
    setEnquirySubmitted(true);
    notify(`${enquiryType} request registered for ${property.propertyCode}`, 'success');
  };

  // Build dynamic specification rows strictly from available actual data
  const specRows: { label: string; value: string }[] = [];
  if (property.propertyType) specRows.push({ label: 'Property Type', value: property.propertyType });
  if (property.transactionType) specRows.push({ label: 'Transaction', value: property.transactionType });
  if (property.bhk) specRows.push({ label: 'Configuration', value: property.bhk });
  if (property.furnishing) specRows.push({ label: 'Furnishing / Condition', value: property.furnishing });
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
  if (property.facing) {
    specRows.push({ label: 'Facing', value: property.facing });
  }
  if (property.powerLoadKw != null && property.powerLoadKw > 0) {
    specRows.push({ label: 'Power Load', value: `${property.powerLoadKw} kW` });
  }
  if (property.ceilingHeightFt != null && property.ceilingHeightFt > 0) {
    specRows.push({ label: 'Ceiling Height', value: `${property.ceilingHeightFt} ft` });
  }
  if (property.frontageFt != null && property.frontageFt > 0) {
    specRows.push({ label: 'Frontage', value: `${property.frontageFt} ft` });
  }
  if (property.buildingGrade) {
    specRows.push({ label: 'Building Grade', value: property.buildingGrade });
  }
  if (property.developerName) {
    specRows.push({ label: 'Developer', value: property.developerName });
  }
  if (computedYield != null && computedYield > 0) {
    specRows.push({ label: 'Gross ROI / Yield', value: `${computedYield.toFixed(2)}% p.a.` });
  }
  if (property.lockInMonths != null && property.lockInMonths > 0) {
    specRows.push({ label: 'Lock-in Period', value: `${property.lockInMonths} Months` });
  }
  if (property.leaseTenureMonths != null && property.leaseTenureMonths > 0) {
    specRows.push({ label: 'Lease Tenure', value: `${property.leaseTenureMonths} Months` });
  }
  if (property.escalationText) {
    specRows.push({ label: 'Rent Escalation', value: property.escalationText });
  }
  if (property.maintenanceText) {
    specRows.push({ label: 'Maintenance', value: property.maintenanceText });
  }
  if (property.tenantName) {
    specRows.push({ label: 'Sitting Tenant', value: property.tenantName });
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end no-print">
      <div
        className="fixed inset-0 bg-black/45"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside className="relative z-10 w-full max-w-2xl h-full overflow-y-auto bg-white dark:bg-[#171C20] border-l border-[#E6E3DD] dark:border-[#272E34] p-5 sm:p-6 space-y-5">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 pb-3.5 border-b border-[#ECE9E3] dark:border-[#252C32]">
          <div>
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="font-mono-num font-bold text-[#202629] dark:text-[#F5F5F2]">
                {property.propertyCode}
              </span>
              <span aria-hidden="true" className="text-[#C8C2B8]">·</span>
              <span className="text-[#646D72] dark:text-[#9AA3A8]">{property.portfolio}</span>
              <span aria-hidden="true" className="text-[#C8C2B8]">·</span>
              <span className="text-[#646D72] dark:text-[#9AA3A8]">{property.propertyType || property.tab}</span>
              <span aria-hidden="true" className="text-[#C8C2B8]">·</span>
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
                    : 'Reverification Required · Availability Requires Reconfirmation'}
                </span>
              </span>
            </div>

            <h2 className="mt-1 text-xl font-bold tracking-tight text-[#202629] dark:text-[#F5F5F2]">
              {property.projectName || property.propertyType}
            </h2>
            <p className="mt-0.5 text-xs text-[#646D72] dark:text-[#9AA3A8] flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-[#E96932] shrink-0" />
              <span>
                {property.location}, Pune
                {isStaff && displayUnitNumber && displayUnitNumber !== '-'
                  ? ` · Unit ${displayUnitNumber}`
                  : ''}
                {property.floor && property.floor !== '-' ? ` · ${property.floor} Floor` : ''}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close detail view"
            className="p-2 rounded-lg hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Photo Gallery Viewer — Clearly Separating Actual Property Photos & Project/Building Photos */}
        {activePhoto ? (
          <div className="space-y-3">
            <div
              onTouchStart={(e) => setTouchStartX(e.touches[0]?.clientX ?? null)}
              onTouchEnd={(e) => {
                if (touchStartX == null || galleryPhotos.length <= 1) return;
                const endX = e.changedTouches[0]?.clientX ?? touchStartX;
                const delta = endX - touchStartX;
                if (delta > 40) {
                  setActivePhotoIdx((i) => (i - 1 + galleryPhotos.length) % galleryPhotos.length);
                } else if (delta < -40) {
                  setActivePhotoIdx((i) => (i + 1) % galleryPhotos.length);
                }
                setTouchStartX(null);
              }}
              className="relative h-56 sm:h-64 w-full rounded-xl overflow-hidden border border-[#E6E3DD] dark:border-[#272E34] bg-[#F8F7F4] dark:bg-[#121619] select-none touch-pan-y"
            >
              <img
                src={activePhoto.url}
                alt={activePhoto.caption || `${property.projectName} — ${activePhoto.category}`}
                decoding="async"
                className="w-full h-full object-cover"
              />
              {activePhoto.isInherited ? (
                <div className="absolute top-2.5 left-2.5 max-w-[85%] px-2.5 py-1 rounded-md bg-black/80 text-white text-xs font-medium backdrop-blur-xs flex flex-wrap items-center gap-1.5">
                  <span>{activePhoto.inheritedBadgeText}</span>
                  <span className="opacity-75">· {activePhoto.category}</span>
                </div>
              ) : (
                <div className="absolute top-2.5 left-2.5 max-w-[85%] px-2.5 py-1 rounded-md bg-[#16A34A]/90 text-white text-xs font-semibold flex flex-wrap items-center gap-1.5">
                  <span>Actual Property Photo</span>
                  <span className="opacity-90">· {activePhoto.category}</span>
                </div>
              )}

              {activePhoto.caption && (
                <div className="absolute bottom-2.5 left-2.5 max-w-[70%] px-2 py-0.5 rounded bg-black/65 text-white text-[11px] truncate">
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
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-full bg-black/60 text-white hover:bg-black/80"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setActivePhotoIdx((i) => (i + 1) % galleryPhotos.length)}
                    aria-label="Next photo"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-full bg-black/60 text-white hover:bg-black/80"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                  <span className="absolute bottom-2.5 right-2.5 px-2 py-0.5 rounded bg-black/65 text-white text-[11px] font-mono-num">
                    {safeIdx + 1} / {galleryPhotos.length}
                  </span>
                </>
              )}
            </div>

            {/* Section A: Actual Property Photos (Exclusive to this unit) */}
            <div className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-[#F8F7F4]/70 dark:bg-[#121619]/70 p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="font-bold text-[#15803D] dark:text-[#4ADE80]">
                  Actual Property Photos ({resolvedMedia.actualUnitPhotos.length})
                </span>
                <span className="text-[#646D72] dark:text-[#9AA3A8]">
                  Unit-specific interiors, workstations, cabins &amp; floor plans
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
                        className={`relative h-14 w-24 rounded-lg overflow-hidden border-2 shrink-0 transition-all ${
                          globalIdx === safeIdx
                            ? 'border-[#16A34A]'
                            : 'border-transparent opacity-75 hover:opacity-100'
                        }`}
                      >
                        <img
                          src={item.url}
                          alt={item.caption || `${property.projectName} — ${item.category}`}
                          loading="lazy"
                          decoding="async"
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
                  No actual interior photographs uploaded for this specific unit yet. Approved building &amp; project photographs are shown separately below for reference only.
                </p>
              )}
            </div>

            {/* Section B: Project & Building Photos (Automatically synced from Central Project Library) */}
            {resolvedMedia.projectBuildingPhotos.length > 0 && (
              <div className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-[#F8F7F4]/70 dark:bg-[#121619]/70 p-2.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="font-bold text-[#202629] dark:text-[#F5F5F2]">
                    Project &amp; Building Photos ({resolvedMedia.projectBuildingPhotos.length})
                  </span>
                  <span className="text-[#B45309] dark:text-[#FCD34D] font-medium">
                    Shared Building Reference — Not Actual Unit Interiors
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
                        className={`relative h-14 w-24 rounded-lg overflow-hidden border-2 shrink-0 transition-all ${
                          globalIdx === safeIdx
                            ? 'border-[#E96932]'
                            : 'border-transparent opacity-75 hover:opacity-100'
                        }`}
                      >
                        <img
                          src={item.url}
                          alt={item.caption || `${property.projectName} — ${item.category}`}
                          loading="lazy"
                          decoding="async"
                          className="w-full h-full object-cover"
                        />
                        <span className="absolute bottom-0 inset-x-0 bg-black/75 text-white text-[9px] px-1 py-0.5 truncate">
                          {item.towerName ? `${item.towerName} · ` : ''}{item.category}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-[#F4F2EE] dark:bg-[#121619] p-5 text-center space-y-1">
            <div className="text-xs font-semibold text-[#444D52] dark:text-[#C5CDD2]">
              No Approved Unit or Project Photograph Available Yet
            </div>
            <p className="text-[11px] text-[#737C82] dark:text-[#8E989E]">
              TLC never displays unrelated stock imagery or another unit&apos;s interiors. Request a guided site visit or upload verified photos.
            </p>
          </div>
        )}

        {/* Canonical Property URL & Referral Tracking Bar */}
        <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-[#ECE9E3] dark:border-[#252C32] bg-[#F8F7F4] dark:bg-[#121619] text-[11px]">
          <span className="truncate font-mono text-[#525A5F] dark:text-[#A5AEB4]">
            {canonicalUrl}
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                onClose();
                openPropertyPage(property);
              }}
              className="px-2 py-0.5 rounded bg-[#E96932] text-[#121619] font-semibold hover:bg-[#D85A24]"
            >
              Open Page ↗
            </button>
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(canonicalUrl);
                  notify('Canonical shareable property link copied', 'success');
                } catch {
                  notify('Copy blocked by browser', 'warning');
                }
              }}
              className="px-2 py-0.5 rounded border border-[#DCD8D0] dark:border-[#2F373D] font-semibold text-[#202629] dark:text-[#F5F5F2] hover:bg-white dark:hover:bg-[#1C2226]"
            >
              Copy Link
            </button>
          </div>
        </div>

        {/* Primary Financials & Separate Area Measurements */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3.5 rounded-xl border border-[#ECE9E3] dark:border-[#252C32] bg-[#F8F7F4] dark:bg-[#121619]">
          <div>
            <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
              {isRental ? 'Monthly Rent' : 'Asking Price'}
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
              Rate ({effectiveBasis})
            </div>
            <div className="mt-0.5 text-base font-semibold font-mono-num text-[#202629] dark:text-[#F5F5F2]">
              {formatRateForBasis(property, effectiveBasis, false)}
            </div>
            <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
              per sq.ft.
            </div>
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

        {/* Enquiry & Action Toolbar */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setEnquiryType('Enquiry');
              setEnquiryOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold whitespace-nowrap"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>Enquire Now</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setEnquiryType('Site Visit');
              setEnquiryOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#202629] dark:bg-[#F5F5F2] text-white dark:text-[#121619] text-xs font-semibold whitespace-nowrap"
          >
            <Calendar className="w-3.5 h-3.5" />
            <span>Request Site Visit</span>
          </button>

          <a
            href={directDeskWhatsAppUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="WhatsApp Enquiry to TLC Desk"
            title="Enquire on WhatsApp (+91 9766880099)"
            className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-[#25D366] hover:bg-[#1EBE5B] text-white transition-colors shrink-0"
          >
            <WhatsAppIcon className="w-4 h-4" />
          </a>

          <button
            type="button"
            onClick={() => onShareWhatsApp(property)}
            aria-label="Share property on WhatsApp"
            title="Share formatted pitch on WhatsApp"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-medium hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] whitespace-nowrap"
          >
            <WhatsAppIcon className="w-3.5 h-3.5 text-[#25D366]" />
            <span>Share Pitch</span>
          </button>

          <a
            href={mapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-medium hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] whitespace-nowrap"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Map</span>
          </a>

          {(isStaff || property.submittedById === activeAccount.id) && (
            <button
              type="button"
              onClick={() => onEdit(property)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-medium hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] whitespace-nowrap"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>Edit / Photos</span>
            </button>
          )}

          {canVerify && (
            <button
              type="button"
              onClick={() => verifyProperty(property.id)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-medium hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] whitespace-nowrap"
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-[#16A34A]" />
              <span>
                {property.verificationStatus === VerificationStatus.VERIFIED
                  ? 'Re-verify'
                  : 'Verify'}
              </span>
            </button>
          )}

          {canVerify && (
            <button
              type="button"
              onClick={() => archiveProperty(property.id)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-medium hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] whitespace-nowrap"
            >
              <Archive className="w-3.5 h-3.5" />
              <span>{property.archiveStatus === 'Archived' ? 'Unarchive' : 'Archive'}</span>
            </button>
          )}
        </div>

        {/* Inline Property Enquiry / Site Visit Form */}
        {enquiryOpen && (
          <div className="rounded-xl border border-[#E96932]/40 bg-[#FFF8F5] dark:bg-[#1E1917] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-xs font-bold text-[#202629] dark:text-[#F5F5F2]">
                {enquiryType === 'Site Visit'
                  ? `Schedule Guided Site Visit · ${property.propertyCode}`
                  : `Enquire About ${property.projectName} (${property.propertyCode})`}
              </div>
              <button
                type="button"
                onClick={() => setEnquiryOpen(false)}
                className="text-xs text-[#646D72] hover:text-[#202629] dark:hover:text-[#F5F5F2]"
              >
                Close
              </button>
            </div>

            {enquirySubmitted ? (
              <div className="space-y-2 text-xs">
                <div className="flex items-center gap-1.5 font-semibold text-[#15803D] dark:text-[#4ADE80]">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Your request has been logged with the TLC Advisory Desk.</span>
                </div>
                <p className="text-[#525A5F] dark:text-[#A5AEB4]">
                  For instant coordination on WhatsApp (+91 9766880099), tap the WhatsApp button below:
                </p>
                <a
                  href={buildWhatsAppUrl(
                    `${directDeskWhatsAppText}\n*Name:* ${clientName}\n*Phone:* ${clientPhone}${visitDate ? `\n*Preferred Visit Date:* ${visitDate}` : ''}`,
                    TLC_DESK_WHATSAPP
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#25D366] hover:bg-[#1EBE5B] text-white font-semibold"
                >
                  <WhatsAppIcon className="w-4 h-4" />
                  <span>Send on WhatsApp (+91 9766880099)</span>
                </a>
              </div>
            ) : (
              <form onSubmit={handleEnquirySubmit} className="space-y-2.5 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div>
                    <label className="block font-medium mb-1">Your Name *</label>
                    <input
                      type="text"
                      required
                      placeholder="Full name"
                      value={clientName}
                      onChange={(e) => setClientName(e.target.value)}
                      className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-2.5 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block font-medium mb-1">Mobile Number *</label>
                    <input
                      type="tel"
                      required
                      placeholder="10-digit mobile"
                      value={clientPhone}
                      onChange={(e) => setClientPhone(e.target.value)}
                      className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-2.5 py-1.5 font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="block font-medium mb-1">Preferred Visit Date</label>
                    <input
                      type="date"
                      value={visitDate}
                      onChange={(e) => setVisitDate(e.target.value)}
                      className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-2.5 py-1.5"
                    />
                  </div>
                </div>
                <div>
                  <label className="block font-medium mb-1">Requirement / Notes (optional)</label>
                  <input
                    type="text"
                    placeholder="Seating capacity, possession timeline, or questions..."
                    value={clientMessage}
                    onChange={(e) => setClientMessage(e.target.value)}
                    className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-2.5 py-1.5"
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] font-semibold"
                  >
                    Submit {enquiryType}
                  </button>
                  <a
                    href={directDeskWhatsAppUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#25D366] hover:bg-[#1EBE5B] text-white font-semibold"
                  >
                    <WhatsAppIcon className="w-3.5 h-3.5" />
                    <span>Instant WhatsApp</span>
                  </a>
                </div>
              </form>
            )}
          </div>
        )}

        {/* Availability Quick Control */}
        <div className="space-y-1.5">
          <div className="text-xs font-semibold text-[#646D72] dark:text-[#9AA3A8]">
            Availability Status
          </div>
          {isStaff || property.submittedById === activeAccount.id ? (
            <div className="flex flex-wrap gap-1.5">
              {[
                AvailabilityStatus.AVAILABLE,
                AvailabilityStatus.NOT_CONFIRMED,
                AvailabilityStatus.UNDER_NEGOTIATION,
                AvailabilityStatus.ON_HOLD,
                AvailabilityStatus.TOKEN_RECEIVED,
                isRental ? AvailabilityStatus.LEASED : AvailabilityStatus.SOLD,
              ].map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => updatePropertyAvailability(property.id, status)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-colors ${
                    property.availabilityStatus === status
                      ? 'border-[#E96932] bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]'
                      : 'border-[#E2DFD8] dark:border-[#2C343A] text-[#525A5F] dark:text-[#A5AEB4] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]'
                  }`}
                >
                  {status}
                </button>
              ))}
            </div>
          ) : (
            <div className="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-semibold border border-[#E2DFD8] dark:border-[#2C343A] bg-[#F8F7F4] dark:bg-[#121619]">
              {property.availabilityStatus}
            </div>
          )}
        </div>

        {/* Specifications & Advisory Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <div className="space-y-2">
            <h3 className="text-xs font-semibold text-[#646D72] dark:text-[#9AA3A8]">
              Property Specifications
            </h3>
            <dl className="space-y-1.5 text-xs">
              {specRows.map((row) => (
                <div
                  key={row.label}
                  className="flex justify-between gap-2 py-1 border-b border-[#F0EDE7] dark:border-[#232A30]"
                >
                  <dt className="text-[#646D72] dark:text-[#9AA3A8]">{row.label}</dt>
                  <dd className="font-medium text-right">{row.value}</dd>
                </div>
              ))}
            </dl>
          </div>

          {/* Confidential Contact & Advisory Desk */}
          <div className="space-y-2">
            <h3 className="text-xs font-semibold text-[#646D72] dark:text-[#9AA3A8]">
              {isStaff ? 'Confidential Owner / Source' : 'TLC Advisory Desk'}
            </h3>
            {isStaff ? (
              <dl className="space-y-1.5 text-xs">
                <div className="flex justify-between py-1 border-b border-[#F0EDE7] dark:border-[#232A30]">
                  <dt className="text-[#646D72] dark:text-[#9AA3A8]">Owner / POC</dt>
                  <dd className="font-medium">{displayOwnerName || 'Not Mentioned'}</dd>
                </div>
                <div className="flex justify-between py-1 border-b border-[#F0EDE7] dark:border-[#232A30]">
                  <dt className="text-[#646D72] dark:text-[#9AA3A8]">Contact Phone</dt>
                  <dd className="font-mono-num font-medium">
                    {maskPhoneNumber(displayOwnerPhone, canRevealPhones)}
                  </dd>
                </div>
                <div className="flex justify-between py-1 border-b border-[#F0EDE7] dark:border-[#232A30]">
                  <dt className="text-[#646D72] dark:text-[#9AA3A8]">Source</dt>
                  <dd className="font-medium">{displaySource || 'Inventory TLC'}</dd>
                </div>
                {displayBrokerName && (
                  <div className="flex justify-between py-1 border-b border-[#F0EDE7] dark:border-[#232A30]">
                    <dt className="text-[#646D72] dark:text-[#9AA3A8]">Channel Partner</dt>
                    <dd className="font-medium">
                      {displayBrokerName} ({maskPhoneNumber(displayBrokerPhone, canRevealPhones)})
                    </dd>
                  </div>
                )}
                <div className="flex justify-between py-1 border-b border-[#F0EDE7] dark:border-[#232A30]">
                  <dt className="text-[#646D72] dark:text-[#9AA3A8]">Last Verified</dt>
                  <dd className="font-mono-num font-medium">
                    {property.lastVerifiedDate || 'Never'}{' '}
                    {property.verifiedBy ? `by ${property.verifiedBy}` : ''}
                  </dd>
                </div>
              </dl>
            ) : (
              <div className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-[#F8F7F4] dark:bg-[#121619] p-3 text-xs space-y-2">
                <div className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                  The Leasing Company · Pune Advisory
                </div>
                <p className="text-[#646D72] dark:text-[#9AA3A8] leading-relaxed">
                  Direct unit numbers and owner/broker contacts remain protected. Enquire or connect on WhatsApp for verified terms, floor plans, and site visits.
                </p>
                {property.lastVerifiedDate && (
                  <div className="text-[11px] font-mono-num text-[#646D72]">
                    Last Verified: {property.lastVerifiedDate}
                  </div>
                )}
                <a
                  href={directDeskWhatsAppUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#25D366] hover:bg-[#1EBE5B] text-white font-semibold"
                >
                  <WhatsAppIcon className="w-3.5 h-3.5" />
                  <span>+91 9766880099</span>
                </a>
              </div>
            )}
          </div>
        </div>

        {/* Remarks (Internal Staff Only) */}
        {isStaff && displayRemarks && (
          <div className="p-3.5 rounded-lg bg-[#F8F7F4] dark:bg-[#121619] border border-[#E6E3DD] dark:border-[#272E34]">
            <div className="text-xs font-semibold text-[#646D72] dark:text-[#9AA3A8]">
              Internal Remarks
            </div>
            <p className="mt-1 text-xs leading-relaxed text-[#202629] dark:text-[#F5F5F2]">
              {displayRemarks}
            </p>
          </div>
        )}

        {/* Verification & Completeness Gate (Internal Staff Only) */}
        {isStaff && (
          <div className="p-4 rounded-xl border border-[#E6E3DD] dark:border-[#272E34] space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold">Data Quality &amp; Live Verification Gate</span>
              <span className="font-mono-num font-semibold">{completeness.percent}% complete</span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-[#ECE9E3] dark:bg-[#272E34] overflow-hidden">
              <div
                className="h-full bg-[#E96932]"
                style={{ width: `${completeness.percent}%` }}
              />
            </div>
            {verificationMissing.length > 0 ? (
              <div className="flex items-start gap-2 text-xs text-[#D97706]">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  Missing for Verified &amp; Live status: {verificationMissing.join(', ')}.
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2 text-xs text-[#16A34A]">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Meets all mandatory fields for live client circulation.</span>
              </div>
            )}
          </div>
        )}
      </aside>
    </div>
  );
};
