import { isPricePrivate } from '../utils/publicPrice';
import React, { useEffect, useState } from 'react';
import {
  Archive,
  ArrowUpRight,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  MapPin,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  AreaRateBasis,
  AvailabilityStatus,
  PropertyItem,
  VerificationStatus,
} from '../types/tlc';
import {
  calculateGrossYield,
  computeDetailedCompleteness,
  formatIndianCurrency,
  isRentalTab,
  maskPhoneNumber,
  minimumRequiredMissingFields,
} from '../utils/calculations';
import { getCanonicalPropertyUrl } from '../utils/whatsapp';
import { matchProjectForProperty, resolvePropertyMedia } from '../utils/projectMedia';
import {
  sanitizePublicDeveloperName,
  sanitizePublicReraNumber,
} from '../utils/projectDirectoryClassifier';
import { publicDetailMap } from '../utils/publicDetailDiscovery';
import { useTlcStore } from '../store/useTlcStore';
import { canApprovePublish } from '../utils/permissions';
import { ArchitecturalMediaShowcase } from './ArchitecturalMediaShowcase';
import { getPropertyFallbackUrl } from '../lib/fallbackMedia';
import { FinancialYieldBreakdown } from './FinancialYieldBreakdown';
import { StickyEnquiryBookingRail } from './StickyEnquiryBookingRail';

interface PropertyDetailDrawerProps {
  property: PropertyItem | null;
  areaBasis: AreaRateBasis;
  onClose: () => void;
  onEdit: (property: PropertyItem) => void;
  onShareWhatsApp: (property: PropertyItem) => void;
}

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
    isStaffSession,
    portalView,
    centralMediaLibrary,
    projects,
    properties,
    inventoryLoadError,
    openPropertyPage,
    openProjectPage,
    myReferralToken,
    activeReferral,
    fetchConfidentialVault,
    notify,
  } = useTlcStore();

  const [copiedLink, setCopiedLink] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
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
    setCopiedLink(false);
    setLightboxOpen(false);
    setVaultDetails(null);
  }, [property?.id]);

  useEffect(() => {
    if (!property) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !lightboxOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [property, lightboxOpen, onClose]);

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
  const completeness = computeDetailedCompleteness(property);
  const verificationMissing = minimumRequiredMissingFields(property);
  const computedYield = isPricePrivate(property) ? null :
    property.rent && property.priceSale
      ? calculateGrossYield(property.rent, property.priceSale)
      : property.roiPercent;

  const resolvedMedia = resolvePropertyMedia(property, centralMediaLibrary, projects, isStaff);
  const matchedProject = matchProjectForProperty(property, projects);
  const canonicalUrl = getCanonicalPropertyUrl(
    property,
    myReferralToken || activeReferral?.refToken || undefined
  );

  const mapsQuery = encodeURIComponent(`${property.projectName} ${property.location} Pune`);
  const safeMap = isStaff ? null : publicDetailMap(property, properties, inventoryLoadError);
  const mapsUrl = isStaff
    ? (property.googleMapsUrl || `https://www.google.com/maps/search/?api=1&query=${mapsQuery}`)
    : safeMap?.url ?? null;
  const mapsLabel = isStaff ? 'Open Micro-Market on Google Maps' : safeMap?.label;

  // Build dynamic specification rows strictly from available actual data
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
  const safeParentDeveloper = matchedProject ? sanitizePublicDeveloperName(matchedProject.developerName) : null;
  const safeParentRera = matchedProject ? sanitizePublicReraNumber(matchedProject.reraNumber) : null;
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
    <div
      className="fixed inset-0 z-50 flex items-end justify-center p-0 md:items-stretch md:justify-end no-print"
      role="dialog"
      aria-modal="true"
      aria-label={`${property.projectName || property.propertyType} quick view`}
    >
      <div
        className="fixed inset-0 bg-black/55 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-h-[90dvh] rounded-t-2xl md:max-w-[560px] md:h-full md:max-h-none md:rounded-none md:rounded-l-2xl border border-[#E6E3DD] dark:border-[#272E34] bg-[#F8F7F4] dark:bg-[#121619] shadow-2xl flex flex-col overflow-hidden">
        {/* Sticky Modal Header */}
        <header className="px-4 sm:px-6 py-4 bg-white dark:bg-[#171C20] border-b border-[#E6E3DD] dark:border-[#272E34] flex flex-wrap items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="font-mono-num font-bold text-[#202629] dark:text-[#F5F5F2]">
                {property.propertyCode}
              </span>
              <span aria-hidden="true" className="text-[#C8C2B8]">·</span>
              <span className="text-[#646D72] dark:text-[#9AA3A8]">{property.portfolio}</span>
              <span aria-hidden="true" className="text-[#C8C2B8]">·</span>
              <span className="text-[#646D72] dark:text-[#9AA3A8]">
                {property.propertyType || property.tab}
              </span>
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
                    : 'Reverification Required'}
                </span>
              </span>
            </div>

            <h2 className="mt-1 text-lg sm:text-2xl font-bold tracking-tight text-[#202629] dark:text-[#F5F5F2]">
              {property.projectName || property.propertyType}
            </h2>
            <p className="mt-0.5 text-xs text-[#646D72] dark:text-[#9AA3A8] flex flex-wrap items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-[#E96932] shrink-0" />
              <span>
                {property.location}, Pune
                {property.towerName ? ` · ${property.towerName}` : ''}
                {isStaff && displayUnitNumber && displayUnitNumber !== '-'
                  ? ` · Unit ${displayUnitNumber}`
                  : ''}
                {property.floor && property.floor !== '-' ? ` · ${property.floor} Floor` : ''}
              </span>
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopyCanonicalUrl}
              className="inline-flex min-h-11 items-center gap-1.5 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] text-xs font-medium text-[#202629] dark:text-[#F5F5F2] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E96932]"
            >
              {copiedLink ? <Check className="w-3.5 h-3.5 text-[#16A34A]" /> : <Copy className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{copiedLink ? 'Link Copied' : 'Copy Link'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onClose();
                openPropertyPage(property);
              }}
              className="inline-flex min-h-11 items-center gap-1.5 px-3.5 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E96932]"
            >
              <span>Open Full Page</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close quick view"
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-[#525A5F] dark:text-[#A5AEB4] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E96932]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Scrollable Two-Column Architectural Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left Main Column (7 cols) */}
            <div className="lg:col-span-7 space-y-5">
              <ArchitecturalMediaShowcase
                mode="property"
                title={property.projectName || property.propertyType}
                subtitle={`${property.location}, Pune`}
                propertyCode={property.propertyCode}
                actualUnitPhotos={resolvedMedia.actualUnitPhotos}
                projectBuildingPhotos={resolvedMedia.projectBuildingPhotos}
                aspectClassName="aspect-[16/10]"
                fallbackUrl={getPropertyFallbackUrl(property)}
                onLightboxChange={setLightboxOpen}
              />

              <FinancialYieldBreakdown
                property={property}
                initialAreaBasis={areaBasis}
                isStaff={isStaff}
              />

              {/* Structured Unit Specifications */}
              <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2]">
                    Verified Property Specifications
                  </h3>
                  <span className="text-xs font-semibold text-[#525A5F] dark:text-[#A5AEB4]">
                    {property.availabilityStatus}
                  </span>
                </div>

                {specRows.length > 0 ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {specRows.map((row) => (
                      <div
                        key={row.label}
                        className="p-3 rounded-lg border border-[#ECE9E3] dark:border-[#252C32] bg-[#FAF9F6] dark:bg-[#121619]"
                      >
                        <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                          {row.label}
                        </div>
                        <div className="mt-0.5 text-xs font-semibold text-[#202629] dark:text-[#F5F5F2]">
                          {row.value}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                    Additional fit-out specifications available on request via TLC Advisory.
                  </p>
                )}

                <div className="pt-2 border-t border-[#ECE9E3] dark:border-[#252C32] flex items-center gap-1.5 text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#16A34A] shrink-0" />
                  <span>
                    Direct owner/broker contacts &amp; unit door numbers remain protected in public view.
                  </span>
                </div>
              </section>

              {/* Staff-Only Controls & Confidential Vault */}
              {(isStaff || property.submittedById === activeAccount.id) && (
                <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 sm:p-5 space-y-4 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-bold text-[#202629] dark:text-[#F5F5F2]">
                      Inventory Controls &amp; Availability
                    </h3>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onEdit(property)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-medium hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Edit / Photos</span>
                      </button>

                      {canVerify && (
                        <>
                          <button
                            type="button"
                            onClick={() => verifyProperty(property.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-medium hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5 text-[#16A34A]" />
                            <span>
                              {property.verificationStatus === VerificationStatus.VERIFIED
                                ? 'Re-verify'
                                : 'Verify'}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => archiveProperty(property.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-medium hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
                          >
                            <Archive className="w-3.5 h-3.5" />
                            <span>
                              {property.archiveStatus === 'Archived' ? 'Unarchive' : 'Archive'}
                            </span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Quick Availability Switcher */}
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
                        className={`px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors ${
                          property.availabilityStatus === status
                            ? 'border-[#E96932] bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]'
                            : 'border-[#E2DFD8] dark:border-[#2C343A] text-[#525A5F] dark:text-[#A5AEB4] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]'
                        }`}
                      >
                        {status}
                      </button>
                    ))}
                  </div>

                  {/* Confidential Staff Vault */}
                  {isStaff && (
                    <div className="rounded-lg border border-[#E96932]/35 bg-[#FFF8F5] dark:bg-[#1E1917] p-3.5 space-y-2">
                      <div className="font-bold text-[#B84514] dark:text-[#F48A5D]">
                        TLC Confidential Staff Vault
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div>
                          <span className="text-[#646D72]">Exact Unit No:</span>{' '}
                          <strong className="font-mono-num">
                            {displayUnitNumber || 'Not Mentioned'}
                          </strong>
                        </div>
                        <div>
                          <span className="text-[#646D72]">Owner POC:</span>{' '}
                          <strong>{displayOwnerName || 'Not Mentioned'}</strong> (
                          {maskPhoneNumber(displayOwnerPhone, canRevealPhones)})
                        </div>
                        <div>
                          <span className="text-[#646D72]">Source:</span>{' '}
                          <strong>{displaySource || 'Inventory TLC'}</strong>
                        </div>
                        {displayBrokerName && (
                          <div>
                            <span className="text-[#646D72]">Channel Partner:</span>{' '}
                            <strong>{displayBrokerName}</strong> (
                            {maskPhoneNumber(displayBrokerPhone, canRevealPhones)})
                          </div>
                        )}
                      </div>
                      {displayRemarks && (
                        <p className="pt-1 text-[#444D52] dark:text-[#C5CDD2]">
                          <strong>Internal Remarks:</strong> {displayRemarks}
                        </p>
                      )}
                      <div className="pt-2 border-t border-[#E96932]/20 space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold">Completeness Score</span>
                          <span className="font-mono-num font-semibold">
                            {completeness.percent}%
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-[#ECE9E3] dark:bg-[#272E34] overflow-hidden">
                          <div
                            className="h-full bg-[#E96932]"
                            style={{ width: `${completeness.percent}%` }}
                          />
                        </div>
                        {verificationMissing.length > 0 && (
                          <div className="text-[11px] text-[#B45309] dark:text-[#FBBF24]">
                            Missing for Verified status: {verificationMissing.join(', ')}.
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </section>
              )}
            </div>

            {/* Right Sidebar Column (5 cols) */}
            <div className="lg:col-span-5 space-y-4">
              <StickyEnquiryBookingRail
                mode="property"
                property={property}
                project={matchedProject}
                sticky={false}
                hideMobileStickyBar
                onShareWhatsApp={() => onShareWhatsApp(property)}
                mapsUrl={mapsUrl}
                mapsLabel={mapsLabel}
                canonicalUrl={canonicalUrl}
              />

              {matchedProject && (
                <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#737C82] dark:text-[#8E989E]">
                      Parent Building / Campus
                    </span>
                    <span className="font-mono-num text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                      {matchedProject.constructionStatus}
                    </span>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <Building2 className="w-4 h-4 text-[#E96932] shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2]">
                        {matchedProject.officialName}
                      </div>
                      <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                        {[safeParentDeveloper, matchedProject.locality].filter(Boolean).join(' · ')}
                      </div>
                      {safeParentRera && (
                        <div className="mt-1 font-mono-num text-[11px] text-[#525A5F] dark:text-[#B4BDC2]">
                          MahaRERA: {safeParentRera}
                        </div>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      openProjectPage(matchedProject);
                    }}
                    className="w-full inline-flex min-h-11 items-center justify-center gap-1.5 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-semibold text-[#202629] dark:text-[#F5F5F2] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E96932]"
                  >
                    <span>Explore All Units in {matchedProject.officialName}</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </section>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export const PropertyQuickViewModal = PropertyDetailDrawer;
