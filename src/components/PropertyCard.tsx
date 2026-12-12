import { CardPhotos } from './CardPhotos';
import React, { useState } from 'react';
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
  const [coverImgFailed, setCoverImgFailed] = useState(false);

  const isStaff = isStaffSession && portalView === 'admin';
  const isRental = isRentalTab(property.tab);
  const amount = primaryAmountForProperty(property);

  // Commercial rent/sq.ft. MUST always use Carpet Area
  const effectiveBasis =
    property.portfolio === 'Commercial' && isRental ? AreaRateBasis.CARPET : areaBasis;
  const rateVal = calculateRateForBasis(property, effectiveBasis);
  const ageState = getVerificationAgeState(property);
  const isVerified = property.verificationStatus === VerificationStatus.VERIFIED;

  // 5-Step Media Resolution Hierarchy
  const resolvedMedia = resolvePropertyMedia(property, centralMediaLibrary, projects, isStaff);
  const coverPhoto = resolvedMedia.coverPhoto;

  const hasCarpet = Number.isFinite(property.carpetAreaSqFt) && property.carpetAreaSqFt > 0;
  const hasBuiltUp =
    property.builtUpAreaSqFt != null &&
    Number.isFinite(property.builtUpAreaSqFt) &&
    property.builtUpAreaSqFt > 0;
  const hasFurnishing = Boolean(property.furnishing && property.furnishing.trim());

  const transactionLabel =
    property.tab === InventoryTab.PRE_LEASED
      ? 'Pre-Leased'
      : isRental
        ? 'Lease'
        : 'Sale';

  const configOrFitout = property.bhk
    ? `${property.bhk}${hasFurnishing ? ` · ${property.furnishing}` : ''}`
    : hasFurnishing
      ? property.furnishing
      : '—';

  return (
    <article className="group flex flex-col justify-between rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] overflow-hidden transition-all duration-200 hover:-translate-y-0.5 hover:border-[#C8C2B8] dark:hover:border-[#3A444C] hover:shadow-sm">
      <div>
        {/* Full-bleed 16:10 Cover Photograph */}
        <div className="relative aspect-[16/10] w-full bg-[#F4F2EE] dark:bg-[#121619] border-b border-[#ECE9E3] dark:border-[#252C32] overflow-hidden">
          <button
            type="button"
            onClick={onOpenDetail}
            aria-label={`Open ${property.projectName || property.propertyType} quick view`}
            className="block w-full h-full text-left focus-visible:outline-2 focus-visible:outline-[#E96932]"
          >
            {coverPhoto && !coverImgFailed ? (
              <>
                <img
                  src={coverPhoto.url}
                  alt={
                    coverPhoto.caption ||
                    `${property.projectName || property.propertyType} — ${coverPhoto.category}`
                  }
                  referrerPolicy="no-referrer"
                  loading="lazy"
                  decoding="async"
                  onError={() => setCoverImgFailed(true)}
                  className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                />
                <div
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/75 via-black/25 to-transparent"
                  aria-hidden="true"
                />
                <span
                  className={`absolute bottom-2.5 left-3 px-2 py-0.5 rounded text-[10px] font-semibold ${
                    coverPhoto.isInherited
                      ? 'bg-black/75 text-white backdrop-blur-xs'
                      : 'bg-[#15803D]/90 text-white'
                  }`}
                >
                  {coverPhoto.isInherited
                    ? coverPhoto.inheritedBadgeText
                    : 'Actual Unit Photograph'}
                </span>
                {resolvedMedia.gallery.length > 1 && (
                  <span className="absolute bottom-2.5 right-3 px-2 py-0.5 rounded bg-black/75 text-white text-[10px] font-mono-num">
                    1/{resolvedMedia.gallery.length}
                  </span>
                )}
              </>
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center px-4 text-center bg-gradient-to-br from-[#F4F2EE] to-[#EAE6DF] dark:from-[#161B20] dark:to-[#111518] text-[#737C82] dark:text-[#8E989E]">
                <Building2 className="w-6 h-6 mb-1.5 opacity-60 text-[#E96932]" />
                <span className="text-xs font-semibold text-[#202629] dark:text-[#F5F5F2]">
                  Photograph Pending Verification
                </span>
                <span className="text-[11px] mt-0.5 opacity-85 truncate max-w-full">
                  {property.projectName || property.location}
                </span>
              </div>
            )}
          </button>
          <CardPhotos property={property} />

          <button
            type="button"
            onClick={onToggleFavorite}
            aria-label={property.isFavorite ? 'Remove from saved' : 'Save property'}
            className={`absolute top-2.5 right-2.5 w-8 h-8 rounded-lg flex items-center justify-center backdrop-blur-xs transition-colors ${
              property.isFavorite
                ? 'bg-[#E96932] text-[#121619]'
                : 'bg-black/45 text-white hover:bg-black/70'
            }`}
          >
            <Bookmark className="w-3.5 h-3.5" fill={property.isFavorite ? 'currentColor' : 'none'} />
          </button>
        </div>

        {/* Architectural Body */}
        <div className="p-4 space-y-3">
          {/* Unboxed Kicker Line */}
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
            <span className="font-mono-num font-bold text-[#202629] dark:text-[#F5F5F2]">
              {property.propertyCode}
            </span>
            <span aria-hidden="true" className="text-[#C8C2B8] dark:text-[#3A444C]">
              ·
            </span>
            <span className="font-medium truncate">
              {property.propertyType || property.tab}
            </span>
            <span aria-hidden="true" className="text-[#C8C2B8] dark:text-[#3A444C]">
              ·
            </span>
            <span className="font-medium text-[#202629] dark:text-[#F5F5F2]">
              {transactionLabel}
            </span>
            <span aria-hidden="true" className="text-[#C8C2B8] dark:text-[#3A444C]">
              ·
            </span>
            <span
              className={`inline-flex items-center gap-1 font-semibold whitespace-nowrap ${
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
                    ? 'Verified'
                    : 'Reverification'}
              </span>
            </span>
          </div>

          {/* Primary Title, Price & Location + Rate */}
          <button
            type="button"
            onClick={onOpenDetail}
            className="block w-full text-left focus-visible:outline-2 focus-visible:outline-[#E96932]"
          >
            <div className="flex items-baseline justify-between gap-2.5">
              <h3 className="text-[16px] font-bold tracking-tight text-[#202629] dark:text-[#F5F5F2] group-hover:text-[#B84514] dark:group-hover:text-[#F48A5D] transition-colors truncate">
                {property.projectName || property.propertyType}
              </h3>
              <span className="text-[16px] font-bold font-mono-num text-[#202629] dark:text-[#F5F5F2] whitespace-nowrap shrink-0">
                {amount > 0 ? formatIndianCurrency(amount, isRental) : 'On Request'}
              </span>
            </div>

            <div className="mt-1 flex items-center justify-between gap-2 text-xs text-[#646D72] dark:text-[#9AA3A8]">
              <span className="inline-flex items-center gap-1 min-w-0 truncate">
                <MapPin className="w-3.5 h-3.5 text-[#E96932] shrink-0" />
                <span className="truncate">{property.location}</span>
                {isStaff && property.unitNumber && property.unitNumber !== '-' && (
                  <span className="font-mono-num text-[#202629] dark:text-[#F5F5F2]">
                    · Unit {property.unitNumber}
                  </span>
                )}
              </span>
              {rateVal != null && (
                <span className="text-[11px] font-mono-num font-semibold text-[#525A5F] dark:text-[#B4BDC2] whitespace-nowrap shrink-0">
                  {formatRateValue(rateVal)}/sq.ft ({effectiveBasis})
                </span>
              )}
            </div>
          </button>

          {/* Clean Hairline Spec Grid */}
          <div className="pt-3 border-t border-[#F0EDE7] dark:border-[#232A30] grid grid-cols-3 gap-2.5 text-xs">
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
                {property.bhk ? 'Config / Fit-out' : 'Fit-out'}
              </div>
              <div className="mt-0.5 font-medium text-[#202629] dark:text-[#F5F5F2] truncate">
                {configOrFitout}
              </div>
            </div>
          </div>

          {/* Staff-only POC line */}
          {isStaff && (
            <div className="pt-2.5 border-t border-[#F0EDE7] dark:border-[#232A30] flex items-center justify-between gap-2 text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
              <span className="truncate">
                POC: {property.ownerName || property.source || 'TLC Desk'}
              </span>
              <span className="font-mono-num shrink-0">
                {maskPhoneNumber(property.ownerPhone || property.brokerPhone, revealPhones)}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Footer Action Bar */}
      <div className="px-4 py-2.5 border-t border-[#F0EDE7] dark:border-[#232A30] bg-[#FAF9F6] dark:bg-[#14191D] flex items-center justify-between gap-2">
        <span className="text-[11px] font-medium text-[#525A5F] dark:text-[#A5AEB4] truncate">
          {property.availabilityStatus}
        </span>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onToggleCompare}
            aria-label={isCompared ? 'Remove from comparison' : 'Add to compare'}
            title={isCompared ? 'Remove from comparison' : 'Add to compare'}
            className={`px-2 py-1 rounded-md text-[11px] font-medium inline-flex items-center gap-1 border transition-colors ${
              isCompared
                ? 'border-[#E96932] bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]'
                : 'border-[#E2DFD8] dark:border-[#2C343A] bg-white dark:bg-[#171C20] text-[#444D52] dark:text-[#B4BDC2] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]'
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
                : 'border-[#E2DFD8] dark:border-[#2C343A] bg-white dark:bg-[#171C20] text-[#444D52] dark:text-[#B4BDC2] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]'
            }`}
          >
            {isShortlisted ? 'Saved' : 'Shortlist'}
          </button>

          <button
            type="button"
            onClick={onShareWhatsApp}
            aria-label="Share on WhatsApp"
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
            Quick View
          </button>
        </div>
      </div>
    </article>
  );
};
