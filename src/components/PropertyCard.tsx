import React from 'react';
import {
  Bookmark,
  Building2,
  CheckCircle2,
  GitCompare,
  MapPin,
  ShieldAlert,
} from 'lucide-react';
import {
  AreaRateBasis,
  AvailabilityStatus,
  InventoryTab,
  PropertyItem,
  VerificationAgeState,
  VerificationStatus,
} from '../types/tlc';
import {
  calculateRateForBasis,
  formatIndianCurrency,
  formatNumber,
  formatRateValue,
  getVerificationAgeState,
  isRentalTab,
  maskPhoneNumber,
  primaryAmountForProperty,
} from '../utils/calculations';
import { resolvePropertyMedia } from '../utils/projectMedia';
import { useTlcStore } from '../store/useTlcStore';
import { WhatsAppIcon } from './WhatsAppIcon';

interface PropertyCardProps {
  property: PropertyItem;
  areaBasis: AreaRateBasis;
  isCompared: boolean;
  isShortlisted: boolean;
  revealPhones: boolean;
  onOpenDetail: () => void;
  onToggleCompare: () => void;
  onToggleShortlist: () => void;
  onToggleFavorite: () => void;
  onShareWhatsApp: () => void;
}

export const PropertyCard: React.FC<PropertyCardProps> = ({
  property,
  areaBasis,
  isCompared,
  isShortlisted,
  revealPhones,
  onOpenDetail,
  onToggleCompare,
  onToggleShortlist,
  onToggleFavorite,
  onShareWhatsApp,
}) => {
  const { isStaffSession, portalView, centralMediaLibrary, projects } = useTlcStore();
  const isStaff = isStaffSession && portalView === 'admin';
  const isRental = isRentalTab(property.tab);
  const amount = primaryAmountForProperty(property);

  // Commercial rent/sq.ft. MUST always use Carpet Area
  const effectiveBasis =
    property.portfolio === 'Commercial' && isRental ? AreaRateBasis.CARPET : areaBasis;
  const rateVal = calculateRateForBasis(property, effectiveBasis);
  const ageState = getVerificationAgeState(property);
  const isVerified = property.verificationStatus === VerificationStatus.VERIFIED;

  // 5-Step Media Resolution Hierarchy (Unit Cover -> Unit Gallery -> Tower -> Project -> Neutral Placeholder)
  const resolvedMedia = resolvePropertyMedia(property, centralMediaLibrary, projects, isStaff);
  const coverPhoto = resolvedMedia.coverPhoto;

  const hasCarpet = Number.isFinite(property.carpetAreaSqFt) && property.carpetAreaSqFt > 0;
  const hasBuiltUp =
    property.builtUpAreaSqFt != null &&
    Number.isFinite(property.builtUpAreaSqFt) &&
    property.builtUpAreaSqFt > 0;
  const hasFurnishing = Boolean(property.furnishing && property.furnishing.trim());

  const transactionBadge =
    property.tab === InventoryTab.PRE_LEASED
      ? 'Pre-Leased Investment'
      : isRental
        ? 'For Rent / Lease'
        : 'For Sale';

  const availabilityDot =
    property.availabilityStatus === AvailabilityStatus.AVAILABLE
      ? 'bg-[#16A34A]'
      : property.availabilityStatus === AvailabilityStatus.UNDER_NEGOTIATION ||
          property.availabilityStatus === AvailabilityStatus.TOKEN_RECEIVED
        ? 'bg-[#D97706]'
        : 'bg-[#737C82]';

  return (
    <article className="group flex flex-col justify-between rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3.5 transition-all hover:border-[#C8C2B8] dark:hover:border-[#3A444C] hover:shadow-xs">
      <div>
        {/* Row 1: Ref Code · Property Type · Transaction Type · Verification Status + Save Icon */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 min-w-0 text-[11px]">
            <span className="font-mono-num font-semibold text-[#202629] dark:text-[#F5F5F2]">
              {property.propertyCode}
            </span>
            <span aria-hidden="true" className="text-[#C8C2B8] dark:text-[#3A444C]">
              ·
            </span>
            <span className="font-medium text-[#525A5F] dark:text-[#A5AEB4] truncate">
              {property.propertyType || property.tab}
            </span>
            <span aria-hidden="true" className="text-[#C8C2B8] dark:text-[#3A444C]">
              ·
            </span>
            <span className="font-medium text-[#202629] dark:text-[#F5F5F2]">
              {transactionBadge}
            </span>
            <span aria-hidden="true" className="text-[#C8C2B8] dark:text-[#3A444C]">
              ·
            </span>
            <span
              className={`inline-flex items-center gap-1 font-medium whitespace-nowrap ${
                isVerified
                  ? 'text-[#15803D] dark:text-[#4ADE80]'
                  : 'text-[#B45309] dark:text-[#FBBF24]'
              }`}
            >
              {isVerified ? (
                <CheckCircle2 className="w-3 h-3 shrink-0" />
              ) : (
                <ShieldAlert className="w-3 h-3 shrink-0" />
              )}
              <span>
                {isStaff && ageState === VerificationAgeState.DUE
                  ? 'Recheck Due'
                  : isVerified
                    ? 'TLC Verified'
                    : 'Reverification Required'}
              </span>
            </span>
          </div>

          <button
            type="button"
            onClick={onToggleFavorite}
            aria-label={property.isFavorite ? 'Remove from saved' : 'Save property'}
            className={`p-1 rounded-md transition-colors shrink-0 ${
              property.isFavorite
                ? 'text-[#E96932]'
                : 'text-[#8D969B] hover:text-[#202629] dark:hover:text-[#F5F5F2]'
            }`}
          >
            <Bookmark className="w-3.5 h-3.5" fill={property.isFavorite ? 'currentColor' : 'none'} />
          </button>
        </div>

        {/* Cover Photograph (Priority 1–4) or Neutral Image-Unavailable Placeholder (Priority 5) */}
        <button
          type="button"
          onClick={onOpenDetail}
          className="mt-2 relative block h-28 w-full rounded-lg overflow-hidden border border-[#ECE9E3] dark:border-[#252C32] bg-[#F4F2EE] dark:bg-[#121619] text-left focus-visible:outline-2 focus-visible:outline-[#E96932]"
        >
          {coverPhoto ? (
            <>
              <img
                src={coverPhoto.url}
                alt={coverPhoto.caption || `${property.projectName || property.propertyType} — ${coverPhoto.category}`}
                className="w-full h-full object-cover"
                loading="lazy"
                decoding="async"
              />
              {coverPhoto.isInherited ? (
                <span className="absolute bottom-1.5 left-1.5 px-2 py-0.5 rounded bg-black/75 text-white text-[10px] font-medium backdrop-blur-xs">
                  {coverPhoto.inheritedBadgeText}
                </span>
              ) : (
                <span className="absolute bottom-1.5 left-1.5 px-2 py-0.5 rounded bg-[#16A34A]/90 text-white text-[10px] font-semibold">
                  Actual Unit Photograph
                </span>
              )}
              {resolvedMedia.gallery.length > 1 && (
                <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/65 text-white text-[10px] font-mono-num">
                  1/{resolvedMedia.gallery.length}
                </span>
              )}
            </>
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center px-3 text-center text-[#737C82] dark:text-[#8E989E]">
              <Building2 className="w-5 h-5 mb-1 opacity-60" />
              <span className="text-[11px] font-medium">Photograph Pending Verification</span>
              <span className="text-[10px] opacity-80">
                {property.projectName || property.location}
              </span>
            </div>
          )}
        </button>

        {/* Row 2: Project Name, Asking Price / Rent & Location */}
        <button
          type="button"
          onClick={onOpenDetail}
          className="mt-2 text-left w-full focus-visible:outline-2 focus-visible:outline-[#E96932]"
        >
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-[15px] font-bold tracking-tight text-[#202629] dark:text-[#F5F5F2] group-hover:text-[#B84514] dark:group-hover:text-[#F48A5D] transition-colors truncate">
              {property.projectName || property.propertyType}
            </h3>
            {amount > 0 && (
              <span className="text-[15px] font-bold font-mono-num text-[#202629] dark:text-[#F5F5F2] whitespace-nowrap shrink-0">
                {formatIndianCurrency(amount, isRental)}
              </span>
            )}
          </div>

          <div className="mt-0.5 flex items-center justify-between gap-2 text-xs text-[#646D72] dark:text-[#9AA3A8]">
            <span className="inline-flex items-center gap-1 min-w-0 truncate">
              <MapPin className="w-3 h-3 text-[#E96932] shrink-0" />
              <span className="truncate">{property.location}</span>
              {isStaff && property.unitNumber && property.unitNumber !== '-' && (
                <span className="font-mono-num text-[#202629] dark:text-[#F5F5F2]">
                  · Unit {property.unitNumber}
                </span>
              )}
            </span>
            {rateVal != null && (
              <span className="text-[11px] font-mono-num text-[#646D72] dark:text-[#9AA3A8] whitespace-nowrap shrink-0">
                {formatRateValue(rateVal)}/sq.ft ({effectiveBasis})
              </span>
            )}
          </div>
        </button>

        {/* Row 3: Compact Data Grid (Carpet Area | Built-up Area | Furnishing / Config) — Zero loading % shown to clients */}
        <div className="mt-2.5 pt-2.5 border-t border-[#F0EDE7] dark:border-[#232A30] grid grid-cols-3 gap-2 text-xs">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-[#737C82] dark:text-[#8E989E]">
              Carpet Area
            </div>
            <div className="mt-0.5 font-mono-num font-semibold text-[#202629] dark:text-[#F5F5F2] truncate">
              {hasCarpet ? `${formatNumber(property.carpetAreaSqFt)} sq.ft` : '—'}
            </div>
          </div>

          <div>
            <div className="text-[10px] uppercase tracking-wider text-[#737C82] dark:text-[#8E989E]">
              Built-up
            </div>
            <div className="mt-0.5 font-mono-num font-medium text-[#444D52] dark:text-[#B4BDC2] truncate">
              {hasBuiltUp ? `${formatNumber(property.builtUpAreaSqFt)} sq.ft` : '—'}
            </div>
          </div>

          <div>
            <div className="text-[10px] uppercase tracking-wider text-[#737C82] dark:text-[#8E989E]">
              {property.bhk ? 'Config / Fit-out' : 'Furnishing'}
            </div>
            <div className="mt-0.5 font-medium text-[#202629] dark:text-[#F5F5F2] truncate">
              {property.bhk
                ? `${property.bhk}${hasFurnishing ? ` · ${property.furnishing}` : ''}`
                : hasFurnishing
                  ? property.furnishing
                  : '—'}
            </div>
          </div>
        </div>

        {/* Staff-only POC line */}
        {isStaff && (
          <div className="mt-2 pt-2 border-t border-[#F0EDE7] dark:border-[#232A30] flex items-center justify-between gap-2 text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
            <span className="truncate">
              POC: {property.ownerName || property.source || 'TLC Desk'}
            </span>
            <span className="font-mono-num shrink-0">
              {maskPhoneNumber(property.ownerPhone || property.brokerPhone, revealPhones)}
            </span>
          </div>
        )}
      </div>

      {/* Row 4: Availability + Actions (Save, Compare, WhatsApp Logo, View Details) */}
      <div className="mt-2.5 pt-2.5 border-t border-[#F0EDE7] dark:border-[#232A30] flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#525A5F] dark:text-[#A5AEB4] truncate">
          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${availabilityDot}`} />
          <span className="truncate">{property.availabilityStatus}</span>
        </span>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onToggleCompare}
            title={isCompared ? 'Remove from comparison' : 'Add to compare'}
            className={`px-2 py-1 rounded-md text-[11px] font-medium inline-flex items-center gap-1 border transition-colors ${
              isCompared
                ? 'border-[#E96932] bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]'
                : 'border-[#E2DFD8] dark:border-[#2C343A] text-[#444D52] dark:text-[#B4BDC2] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]'
            }`}
          >
            <GitCompare className="w-3 h-3" />
          </button>

          <button
            type="button"
            onClick={onToggleShortlist}
            className={`px-2 py-1 rounded-md text-[11px] font-medium border transition-colors ${
              isShortlisted
                ? 'border-[#202629] bg-[#202629] text-white dark:border-[#F5F5F2] dark:bg-[#F5F5F2] dark:text-[#121619]'
                : 'border-[#E2DFD8] dark:border-[#2C343A] text-[#444D52] dark:text-[#B4BDC2] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]'
            }`}
          >
            {isShortlisted ? 'Saved' : 'Shortlist'}
          </button>

          <button
            type="button"
            onClick={onShareWhatsApp}
            aria-label="WhatsApp"
            title="Share or enquire on WhatsApp"
            className="inline-flex items-center justify-center w-7 h-7 rounded-md bg-[#25D366] hover:bg-[#1EBE5B] text-white transition-colors shrink-0"
          >
            <WhatsAppIcon className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onOpenDetail}
            className="px-2.5 py-1 rounded-md bg-[#202629] hover:bg-[#333B40] dark:bg-[#F5F5F2] dark:hover:bg-[#E2E0DC] text-[11px] font-semibold text-white dark:text-[#121619] transition-colors whitespace-nowrap"
          >
            View Details
          </button>
        </div>
      </div>
    </article>
  );
};
