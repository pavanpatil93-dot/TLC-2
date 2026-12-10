import React from 'react';
import {
  Archive,
  CheckCircle2,
  Edit3,
  ExternalLink,
  Share2,
  ShieldAlert,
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
import { useTlcStore } from '../store/useTlcStore';
import { canApprovePublish } from '../utils/permissions';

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
  } = useTlcStore();

  if (!property) return null;

  const isStaff = isStaffSession && portalView === 'admin';
  const canVerify = isStaff && canApprovePublish(activeAccount.role);

  const isRental = isRentalTab(property.tab);
  const amount = primaryAmountForProperty(property);
  const completeness = computeDetailedCompleteness(property);
  const verificationMissing = minimumRequiredMissingFields(property);
  const loadingPct = calculateLoadingPercentage(property.carpetAreaSqFt, property.builtUpAreaSqFt);
  const computedYield =
    property.rent && property.priceSale
      ? calculateGrossYield(property.rent, property.priceSale)
      : property.roiPercent;

  const mapsQuery = encodeURIComponent(`${property.projectName} ${property.location} Pune`);
  const mapsUrl =
    property.googleMapsUrl || `https://www.google.com/maps/search/?api=1&query=${mapsQuery}`;

  return (
    <div className="fixed inset-0 z-50 flex justify-end no-print">
      <div
        className="fixed inset-0 bg-black/40"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside className="relative z-10 w-full max-w-2xl h-full overflow-y-auto bg-white dark:bg-[#171C20] border-l border-[#E6E3DD] dark:border-[#272E34] p-6 space-y-6">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#ECE9E3] dark:border-[#252C32]">
          <div>
            <div className="text-xs font-mono-num text-[#646D72] dark:text-[#9AA3A8]">
              {property.propertyCode} · {property.portfolio} · {property.tab}
            </div>
            <h2 className="mt-1 text-xl font-bold text-[#202629] dark:text-[#F5F5F2]">
              {property.projectName || property.propertyType}
            </h2>
            <p className="mt-0.5 text-sm text-[#646D72] dark:text-[#9AA3A8]">
              {property.location}
              {isStaff && property.unitNumber && property.unitNumber !== '-'
                ? ` · Unit ${property.unitNumber}`
                : ''}
              {property.floor ? ` · ${property.floor} Floor` : ''}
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

        {/* Photo Strip */}
        {property.images.length > 0 && (
          <div className="grid grid-cols-3 gap-2">
            {property.images.slice(0, 3).map((src, i) => (
              <div
                key={`${src.slice(0, 24)}-${i}`}
                className="h-28 rounded-lg overflow-hidden border border-[#E6E3DD] dark:border-[#272E34] bg-[#F8F7F4] dark:bg-[#121619]"
              >
                <img
                  src={src}
                  alt={`${property.projectName} ${i + 1}`}
                  className="w-full h-full object-cover"
                />
              </div>
            ))}
          </div>
        )}

        {/* Action Toolbar */}
        <div className="flex flex-wrap items-center gap-2">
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

          <button
            type="button"
            onClick={() => onShareWhatsApp(property)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold whitespace-nowrap"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>WhatsApp Share</span>
          </button>

          {canVerify && (
            <button
              type="button"
              onClick={() => verifyProperty(property.id)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-medium hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] whitespace-nowrap"
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-[#16A34A]" />
              <span>
                {property.verificationStatus === VerificationStatus.VERIFIED
                  ? 'Re-verify Today'
                  : 'Verify & Publish'}
              </span>
            </button>
          )}

          <a
            href={mapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-medium hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] whitespace-nowrap"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Google Maps</span>
          </a>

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

        {/* Financials & Measurements */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-4 border-y border-[#ECE9E3] dark:border-[#252C32]">
          <div>
            <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
              {isRental ? 'Monthly Rent' : 'Asking Price'}
            </div>
            <div className="mt-1 text-lg font-bold font-mono-num">
              {amount > 0 ? formatIndianCurrency(amount, isRental) : 'On Request'}
            </div>
            {amount > 0 && (
              <div className="text-[11px] font-mono-num text-[#646D72] dark:text-[#9AA3A8]">
                {formatIndianCurrencyFull(amount)}
              </div>
            )}
          </div>
          <div>
            <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
              Rate ({areaBasis})
            </div>
            <div className="mt-1 text-base font-semibold font-mono-num">
              {formatRateForBasis(property, areaBasis, false)}
            </div>
          </div>
          <div>
            <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Carpet Area</div>
            <div className="mt-1 text-base font-semibold font-mono-num">
              {formatNumber(property.carpetAreaSqFt)} sq.ft.
            </div>
            {loadingPct != null && (
              <div className="text-[11px] font-mono-num text-[#646D72] dark:text-[#9AA3A8]">
                +{loadingPct.toFixed(1)}% loading
              </div>
            )}
          </div>
          <div>
            <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Built-up Area</div>
            <div className="mt-1 text-base font-semibold font-mono-num">
              {property.builtUpAreaSqFt ? `${formatNumber(property.builtUpAreaSqFt)} sq.ft.` : 'Not Listed'}
            </div>
          </div>
        </div>

        {/* Availability Quick Control */}
        <div className="space-y-2">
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

        {/* Specifications Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <div className="space-y-2">
            <h3 className="text-xs font-semibold text-[#646D72] dark:text-[#9AA3A8]">
              Property Specifications
            </h3>
            <dl className="space-y-1.5 text-xs">
              <div className="flex justify-between py-1 border-b border-[#F0EDE7] dark:border-[#232A30]">
                <dt className="text-[#646D72] dark:text-[#9AA3A8]">Furnishing</dt>
                <dd className="font-medium">{property.furnishing}</dd>
              </div>
              <div className="flex justify-between py-1 border-b border-[#F0EDE7] dark:border-[#232A30]">
                <dt className="text-[#646D72] dark:text-[#9AA3A8]">Possession</dt>
                <dd className="font-medium">{property.possession || 'Immediate'}</dd>
              </div>
              <div className="flex justify-between py-1 border-b border-[#F0EDE7] dark:border-[#232A30]">
                <dt className="text-[#646D72] dark:text-[#9AA3A8]">Parking</dt>
                <dd className="font-medium">{property.parking || 'Standard'}</dd>
              </div>
              {(property.depositText || property.deposit) && (
                <div className="flex justify-between py-1 border-b border-[#F0EDE7] dark:border-[#232A30]">
                  <dt className="text-[#646D72] dark:text-[#9AA3A8]">Deposit</dt>
                  <dd className="font-medium font-mono-num">
                    {property.depositText || formatIndianCurrency(property.deposit || 0)}
                  </dd>
                </div>
              )}
              {computedYield != null && (
                <div className="flex justify-between py-1 border-b border-[#F0EDE7] dark:border-[#232A30]">
                  <dt className="text-[#646D72] dark:text-[#9AA3A8]">Gross ROI / Yield</dt>
                  <dd className="font-semibold font-mono-num text-[#16A34A]">
                    {computedYield.toFixed(2)}% p.a.
                  </dd>
                </div>
              )}
              {property.tenantName && (
                <div className="flex justify-between py-1 border-b border-[#F0EDE7] dark:border-[#232A30]">
                  <dt className="text-[#646D72] dark:text-[#9AA3A8]">Sitting Tenant</dt>
                  <dd className="font-medium">{property.tenantName}</dd>
                </div>
              )}
            </dl>
          </div>

          {/* Confidential Contact & Verification */}
          <div className="space-y-2">
            <h3 className="text-xs font-semibold text-[#646D72] dark:text-[#9AA3A8]">
              {isStaff ? 'Confidential Owner / Source' : 'TLC Relationship Desk'}
            </h3>
            {isStaff ? (
              <dl className="space-y-1.5 text-xs">
                <div className="flex justify-between py-1 border-b border-[#F0EDE7] dark:border-[#232A30]">
                  <dt className="text-[#646D72] dark:text-[#9AA3A8]">Owner / POC</dt>
                  <dd className="font-medium">{property.ownerName || 'Not Mentioned'}</dd>
                </div>
                <div className="flex justify-between py-1 border-b border-[#F0EDE7] dark:border-[#232A30]">
                  <dt className="text-[#646D72] dark:text-[#9AA3A8]">Contact Phone</dt>
                  <dd className="font-mono-num font-medium">
                    {maskPhoneNumber(property.ownerPhone, canRevealPhones)}
                  </dd>
                </div>
                <div className="flex justify-between py-1 border-b border-[#F0EDE7] dark:border-[#232A30]">
                  <dt className="text-[#646D72] dark:text-[#9AA3A8]">Source</dt>
                  <dd className="font-medium">{property.source || 'Inventory TLC'}</dd>
                </div>
                {property.brokerName && (
                  <div className="flex justify-between py-1 border-b border-[#F0EDE7] dark:border-[#232A30]">
                    <dt className="text-[#646D72] dark:text-[#9AA3A8]">Channel Partner</dt>
                    <dd className="font-medium">
                      {property.brokerName} ({maskPhoneNumber(property.brokerPhone, canRevealPhones)})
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
              <div className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-[#F8F7F4] dark:bg-[#121619] p-3 text-xs space-y-1.5">
                <div className="font-medium text-[#202629] dark:text-[#F5F5F2]">
                  Owner, unit &amp; source contacts protected
                </div>
                <p className="text-[#646D72] dark:text-[#9AA3A8] leading-relaxed">
                  All inquiries and site visits are routed centrally through The Leasing Company advisory desk.
                </p>
                <div className="text-[11px] font-mono-num text-[#646D72]">
                  Last Verified: {property.lastVerifiedDate || 'Pending Verification'}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Remarks (Internal Staff Only) */}
        {isStaff && property.remarks && (
          <div className="p-3.5 rounded-lg bg-[#F8F7F4] dark:bg-[#121619] border border-[#E6E3DD] dark:border-[#272E34]">
            <div className="text-xs font-semibold text-[#646D72] dark:text-[#9AA3A8]">
              Internal Remarks
            </div>
            <p className="mt-1 text-xs leading-relaxed text-[#202629] dark:text-[#F5F5F2]">
              {property.remarks}
            </p>
          </div>
        )}

        {/* Verification & Completeness Gate */}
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
      </aside>
    </div>
  );
};
