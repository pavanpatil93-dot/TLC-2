import React from 'react';
import {
  Bookmark,
  CheckCircle2,
  GitCompare,
  Share2,
  ShieldAlert,
} from 'lucide-react';
import {
  AreaRateBasis,
  AvailabilityStatus,
  PropertyItem,
  VerificationAgeState,
  VerificationStatus,
} from '../types/tlc';
import {
  computeDetailedCompleteness,
  formatIndianCurrency,
  formatNumber,
  formatRateForBasis,
  getVerificationAgeState,
  isRentalTab,
  maskPhoneNumber,
  primaryAmountForProperty,
} from '../utils/calculations';
import { useTlcStore } from '../store/useTlcStore';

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
  const { isStaffSession, portalView } = useTlcStore();
  const isStaff = isStaffSession && portalView === 'admin';
  const isRental = isRentalTab(property.tab);
  const amount = primaryAmountForProperty(property);
  const rateText = formatRateForBasis(property, areaBasis, true);
  const completeness = computeDetailedCompleteness(property);
  const ageState = getVerificationAgeState(property);

  const availabilityTone =
    property.availabilityStatus === AvailabilityStatus.AVAILABLE
      ? 'text-[#16A34A] dark:text-[#4ADE80]'
      : property.availabilityStatus === AvailabilityStatus.UNDER_NEGOTIATION ||
          property.availabilityStatus === AvailabilityStatus.TOKEN_RECEIVED
        ? 'text-[#D97706] dark:text-[#FBBF24]'
        : 'text-[#646D72] dark:text-[#9AA3A8]';

  return (
    <article className="group flex flex-col justify-between rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 transition-colors hover:border-[#C8C2B8] dark:hover:border-[#3A444C]">
      <div>
        {/* Quiet 1-line unboxed metadata kicker */}
        <div className="flex items-center justify-between gap-2 text-xs text-[#646D72] dark:text-[#9AA3A8]">
          <div className="flex items-center gap-1.5 min-w-0 truncate">
            <span className="font-mono-num font-semibold text-[#202629] dark:text-[#F5F5F2]">
              {property.propertyCode}
            </span>
            <span aria-hidden="true">·</span>
            <span className="truncate">{property.tab}</span>
            <span aria-hidden="true">·</span>
            <span className="truncate">{property.location}</span>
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
            <Bookmark className="w-4 h-4" fill={property.isFavorite ? 'currentColor' : 'none'} />
          </button>
        </div>

        {property.images.length > 0 && (
          <div className="mt-2.5 h-32 w-full rounded-lg overflow-hidden border border-[#ECE9E3] dark:border-[#252C32] bg-[#F8F7F4] dark:bg-[#121619]">
            <img
              src={property.images[0]}
              alt={property.projectName || property.propertyType}
              className="w-full h-full object-cover"
            />
          </div>
        )}

        {/* Title & Unit */}
        <button
          type="button"
          onClick={onOpenDetail}
          className="mt-2 text-left w-full focus-visible:outline-2 focus-visible:outline-[#E96932]"
        >
          <h3 className="text-[15px] font-semibold text-[#202629] dark:text-[#F5F5F2] group-hover:text-[#B84514] dark:group-hover:text-[#F48A5D] transition-colors truncate">
            {property.projectName || property.propertyType}
          </h3>
          <div className="mt-0.5 text-xs text-[#646D72] dark:text-[#9AA3A8] flex items-center gap-1.5 truncate">
            {isStaff && property.unitNumber && property.unitNumber !== '-' && (
              <>
                <span>Unit {property.unitNumber}</span>
                <span aria-hidden="true">·</span>
              </>
            )}
            {property.bhk && (
              <>
                <span>{property.bhk}</span>
                <span aria-hidden="true">·</span>
              </>
            )}
            <span>{property.furnishing}</span>
          </div>
        </button>

        {/* Primary Financials + Area */}
        <div className="mt-4 pt-3 border-t border-[#F0EDE7] dark:border-[#232A30] grid grid-cols-2 gap-3">
          <div>
            <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
              {isRental ? 'Monthly Rent' : 'Asking Price'}
            </div>
            <div className="mt-0.5 text-base font-semibold font-mono-num text-[#202629] dark:text-[#F5F5F2]">
              {amount > 0 ? formatIndianCurrency(amount, isRental) : 'Price on Request'}
            </div>
            <div className="mt-0.5 text-[11px] font-mono-num text-[#646D72] dark:text-[#9AA3A8] truncate">
              {rateText}
            </div>
          </div>

          <div>
            <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
              Carpet / Built-up
            </div>
            <div className="mt-0.5 text-sm font-semibold font-mono-num text-[#202629] dark:text-[#F5F5F2]">
              {formatNumber(property.carpetAreaSqFt)} sq.ft.
            </div>
            <div className="mt-0.5 text-[11px] font-mono-num text-[#646D72] dark:text-[#9AA3A8]">
              {property.builtUpAreaSqFt
                ? `${formatNumber(property.builtUpAreaSqFt)} BUA`
                : 'BUA not listed'}
            </div>
          </div>
        </div>

        {/* Status, Verification, Completeness */}
        <div className="mt-3 pt-3 border-t border-[#F0EDE7] dark:border-[#232A30] flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <span className={`font-medium truncate ${availabilityTone}`}>
              {property.availabilityStatus}
            </span>
            <span aria-hidden="true" className="text-[#B8BEC2]">·</span>
            <span className="inline-flex items-center gap-1 text-[#525A5F] dark:text-[#A5AEB4] whitespace-nowrap">
              {property.verificationStatus === VerificationStatus.VERIFIED ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-[#16A34A]" />
              ) : (
                <ShieldAlert className="w-3.5 h-3.5 text-[#D97706]" />
              )}
              {ageState === VerificationAgeState.DUE
                ? 'Recheck Due'
                : property.verificationStatus}
            </span>
          </div>
          <span className="font-mono-num text-[11px] text-[#646D72] dark:text-[#9AA3A8] shrink-0">
            {completeness.percent}% complete
          </span>
        </div>

        {/* Contact preview */}
        <div className="mt-2 text-[11px] text-[#646D72] dark:text-[#9AA3A8] truncate">
          {isStaff ? (
            <>
              POC: {property.ownerName || property.source || 'TLC Desk'} ·{' '}
              <span className="font-mono-num">
                {maskPhoneNumber(property.ownerPhone || property.brokerPhone, revealPhones)}
              </span>
            </>
          ) : (
            <span>TLC Advisory Desk · Confidential Contacts Protected</span>
          )}
        </div>
      </div>

      {/* Action Strip */}
      <div className="mt-4 pt-3 border-t border-[#F0EDE7] dark:border-[#232A30] flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleCompare}
            className={`px-2.5 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1 border transition-colors whitespace-nowrap shrink-0 ${
              isCompared
                ? 'border-[#E96932] bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]'
                : 'border-[#E2DFD8] dark:border-[#2C343A] text-[#444D52] dark:text-[#B4BDC2] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]'
            }`}
          >
            <GitCompare className="w-3.5 h-3.5" />
            <span>{isCompared ? 'Compared' : 'Compare'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleShortlist}
            className={`px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
              isShortlisted
                ? 'border-[#202629] bg-[#202629] text-white dark:border-[#F5F5F2] dark:bg-[#F5F5F2] dark:text-[#121619]'
                : 'border-[#E2DFD8] dark:border-[#2C343A] text-[#444D52] dark:text-[#B4BDC2] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]'
            }`}
          >
            {isShortlisted ? 'Shortlisted' : 'Shortlist'}
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onShareWhatsApp}
            aria-label="Share on WhatsApp"
            className="p-1.5 rounded-md border border-[#E2DFD8] dark:border-[#2C343A] text-[#444D52] dark:text-[#B4BDC2] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
          >
            <Share2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onOpenDetail}
            className="px-2.5 py-1.5 rounded-md bg-[#F4F2EE] dark:bg-[#20272C] hover:bg-[#EAE6DF] dark:hover:bg-[#2A3238] text-xs font-medium text-[#202629] dark:text-[#F5F5F2] whitespace-nowrap shrink-0"
          >
            Details
          </button>
        </div>
      </div>
    </article>
  );
};
