import { CardPhotos } from './CardPhotos';
import { PhotoSlider } from './PhotoSlider';
import { AdminCard } from './AdminCard';
import { UserRole } from '../types/tlc';
import React from 'react';
import { getAttributionDisplay } from '../utils/attributionTimeline';
import { evaluateListingFreshness } from '../utils/listingFreshness';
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
import { buildPropertySeoPath } from '../utils/seoUrls';
import { useTlcStore } from '../store/useTlcStore';
import { WhatsAppIcon } from './WhatsAppIcon';
import { formatRelativeLastPosted } from '../utils/waDumpSimple';
import { getPropertyFallbackUrl } from '../lib/fallbackMedia';

interface PropertyCardProps {
  property: PropertyItem;
  density?: 'default' | 'homepage';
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
  density = 'default',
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
  const { activeAccount, isStaffSession, portalView, centralMediaLibrary, projects, openPropertyPage } = useTlcStore();
  const superAdmin = isStaffSession && portalView === "admin" && activeAccount.role === UserRole.SUPER_ADMIN && activeAccount.status === "Active";

  const isStaff = isStaffSession && portalView === 'admin';
  // Homepage styling is opt-in; staff and all existing consumers keep their current card.
  const compact = density === 'homepage' && !isStaff;
  const isRental = isRentalTab(property.tab);
  const amount = primaryAmountForProperty(property);

  const effectiveBasis = property.portfolio === 'Commercial' ? AreaRateBasis.BUILT_UP : areaBasis;
  const rateVal = calculateRateForBasis(property, effectiveBasis);
  const ageState = getVerificationAgeState(property);
  const isVerified = property.verificationStatus === VerificationStatus.VERIFIED;
  const isApprovedWhatsApp = /^WA-/i.test(property.propertyCode) && property.approvalStatus === 'Approved' && property.availabilityStatus === 'Available' && !property.sourceMissingFromMasterSheet;

  const actionContext = `${property.projectName || property.propertyType || 'Property'} · ${property.propertyCode}`;
  const detailActionLabel = !isStaff && (isVerified || isApprovedWhatsApp) ? 'View details' : 'Quick View';

  const openListing = () => {
    if (!isStaff && (isVerified || isApprovedWhatsApp)) openPropertyPage(property);
    else onOpenDetail();
  };

  // 5-Step Media Resolution Hierarchy
  const resolvedMedia = resolvePropertyMedia(property, centralMediaLibrary, projects, isStaff);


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
    <article data-card-kind="property" data-canonical-url={buildPropertySeoPath(property)} className={`group flex h-full min-w-0 flex-col justify-between rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] overflow-hidden transition-colors duration-200 hover:border-[#C8C2B8] dark:hover:border-[#3A444C] hover:shadow-sm ${compact ? "focus-within:border-[#E96932]" : ""}`}>
      <div className={isStaff ? '' : compact ? 'flex flex-col' : 'flex flex-col'}>
        {/* Cover photograph: standardized 16:9 aspect ratio across public and staff cards */}
        <div className={`relative w-full aspect-[16/9] bg-[#F4F2EE] dark:bg-[#121619] border-b border-[#ECE9E3] dark:border-[#252C32] overflow-hidden ${isStaff ? 'max-h-40' : ''}`}>
          <PhotoSlider
            key={property.id}
            photos={resolvedMedia.gallery}
            title={property.projectName || property.propertyType}
            open={openListing}
            fallbackUrl={getPropertyFallbackUrl(property)}
          />
          <CardPhotos property={property} />
          {!resolvedMedia.gallery.some((g) => g.scope === 'UNIT') && (
            <span className="pointer-events-none absolute bottom-2 left-2 rounded-full bg-white/90 px-2 py-0.5 text-[10px] font-semibold text-[#202629] shadow-xs backdrop-blur-xs">
              Actual photos on request
            </span>
          )}

          <button
            type="button"
            onClick={onToggleFavorite}
            aria-label={`${property.isFavorite ? 'Remove from saved' : 'Save property'}: ${actionContext}`}
            aria-pressed={Boolean(property.isFavorite)}
            className={`absolute top-2 right-2 min-h-11 min-w-11 rounded-lg flex items-center justify-center backdrop-blur-xs transition-colors ${
              property.isFavorite
                ? 'bg-[#E96932] text-[#121619]'
                : 'bg-black/45 text-white hover:bg-black/70'
            }`}
          >
            <Bookmark className="w-3.5 h-3.5" fill={property.isFavorite ? 'currentColor' : 'none'} />
          </button>
        </div>

        {/* Architectural Body */}
        <div className={`p-4 space-y-3 ${isStaff ? "!p-3 !space-y-2" : compact ? "!p-3 !space-y-2 min-w-0 min-[400px]:max-md:!p-2.5" : "max-md:p-2.5 max-md:space-y-1.5 max-md:min-w-0"}`}>
          {/* Unboxed Kicker Line */}
          <div className={`flex flex-wrap items-center gap-1.5 text-[11px] text-[#646D72] dark:text-[#9AA3A8] ${compact ? "leading-tight" : ""}`}>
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
                    : isApprovedWhatsApp ? 'Availability to Confirm' : 'Reverification'}
              </span>
            </span>
            {evaluateListingFreshness(property as unknown as Record<string, unknown>).showVerifiedBadge && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-[#D4AF37] dark:bg-[#D4AF37]/10 dark:border-[#D4AF37]/30 whitespace-nowrap">
                <CheckCircle2 className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                <span>Verified Recently</span>
              </span>
            )}
          </div>

          {/* Primary Title, Price & Location + Rate */}
          <button
            type="button"
            onClick={openListing}
            className="block w-full text-left focus-visible:outline-2 focus-visible:outline-[#E96932]"
          >
            <div className={compact ? "space-y-1" : "flex flex-wrap items-baseline justify-between gap-x-2.5 gap-y-1"}>
              <h3 className={`font-bold tracking-tight text-[#202629] dark:text-[#F5F5F2] group-hover:text-[#B84514] dark:group-hover:text-[#F48A5D] transition-colors break-words min-w-0 ${compact ? "text-sm md:text-base leading-snug" : "text-[16px]"}`}>
                {property.projectName || property.propertyType}
              </h3>
              <span className={`font-bold font-mono-num text-[#202629] dark:text-[#F5F5F2] ${compact ? "block text-xl leading-snug [overflow-wrap:anywhere]" : "text-[16px] min-w-0 max-w-full [overflow-wrap:anywhere]"}`}>
                {amount > 0 ? formatIndianCurrency(amount, isRental) : 'Price on Request'}
              </span>
            </div>

            <div className={`mt-1 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs text-[#646D72] dark:text-[#9AA3A8] ${compact ? "leading-snug" : ""}`}>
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
                <span className="text-[11px] font-mono-num font-semibold text-[#525A5F] dark:text-[#B4BDC2] min-w-0 max-w-full [overflow-wrap:anywhere]">
                  {formatRateValue(rateVal)}/sq.ft ({effectiveBasis})
                </span>
              )}
            </div>
          </button>

          {/* Clean Hairline Spec Grid */}
          <div className={`pt-3 border-t border-[#F0EDE7] dark:border-[#232A30] grid grid-cols-3 gap-2.5 text-xs ${isStaff ? "" : compact ? "!pt-2 !gap-2 min-[400px]:max-md:grid-cols-2" : "max-md:grid-cols-2 max-md:gap-2 max-md:pt-2"}`}>
            <div>
              <div className="text-[10px] uppercase tracking-wider text-[#737C82] dark:text-[#8E989E]">
                Carpet Area
              </div>
              <div className={`mt-0.5 font-mono-num font-semibold text-[#202629] dark:text-[#F5F5F2] ${compact ? "leading-snug" : ""} [overflow-wrap:anywhere]`}>
                {hasCarpet ? `${formatNumber(property.carpetAreaSqFt)} sq.ft` : '—'}
              </div>
            </div>

            <div>
              <div className="text-[10px] uppercase tracking-wider text-[#737C82] dark:text-[#8E989E]">
                Built-up
              </div>
              <div className={`mt-0.5 font-mono-num font-medium text-[#444D52] dark:text-[#B4BDC2] ${compact ? "leading-snug" : ""} [overflow-wrap:anywhere]`}>
                {hasBuiltUp ? `${formatNumber(property.builtUpAreaSqFt)} sq.ft` : '—'}
              </div>
            </div>

            <div>
              <div className="text-[10px] uppercase tracking-wider text-[#737C82] dark:text-[#8E989E]">
                {property.bhk ? 'Config / Fit-out' : 'Fit-out'}
              </div>
              <div className="mt-0.5 font-medium text-[#202629] dark:text-[#F5F5F2] break-words">
                {configOrFitout}
              </div>
            </div>
          </div>

          {/* Attribution & IST Posted Age */}
          {(() => {
            const pExt = property as PropertyItem & {
              submittedByName?: string;
              submittedByOrganization?: string;
              firstPublishedAt?: string;
              createdAt?: string;
              updatedAt?: string;
              consentToDisplayAttribution?: boolean;
            };
            const attr = getAttributionDisplay({
              submittedByName: pExt.submittedByName,
              submittedByOrganization: pExt.submittedByOrganization,
              submitterVerified: property.verificationStatus === VerificationStatus.VERIFIED,
              consentToDisplayAttribution: pExt.consentToDisplayAttribution,
              firstPublishedAt: pExt.firstPublishedAt,
              createdAt: pExt.createdAt,
              updatedAt: pExt.updatedAt,
            });
            return (
              <div className="pt-2 border-t border-[#F0EDE7] dark:border-[#232A30] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                <span className="truncate flex items-center gap-1" title={attr.postedTooltip}>
                  <span>
                    {/whatsapp|wa[\s_-]?dump/i.test(String(property.source ?? '')) && property.lastUpdated
                      ? `Last Posted: ${formatRelativeLastPosted(property.lastUpdated)}`
                      : attr.postedAgeLabel}
                  </span>
                  {attr.displayName && (
                    <>
                      <span>·</span>
                      <span className="font-medium text-[#202629] dark:text-[#F5F5F2]">
                        {attr.displayName}{attr.organization ? ` (${attr.organization})` : ''}
                      </span>
                      {attr.isVerified && (
                        <CheckCircle2 className="w-3 h-3 text-[#15803D] shrink-0" aria-label="Verified broker" />
                      )}
                    </>
                  )}
                </span>
              </div>
            );
          })()}

          {/* Staff-only POC line */}
          {superAdmin ? <AdminCard key={activeAccount.id+":"+property.id} property={property}/> : isStaff && (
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
      <div data-card-footer="true" className={`px-3 sm:px-4 py-2 border-t border-[#F0EDE7] dark:border-[#232A30] bg-[#FAF9F6] dark:bg-[#14191D] grid gap-1.5`}>
        <span className={`text-[11px] font-medium text-[#525A5F] dark:text-[#A5AEB4] ${compact ? "flex items-center gap-1.5" : "truncate"}`}>
          {compact && <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-current"/>}{property.availabilityStatus}
        </span>

        <div className={"grid grid-cols-[44px_minmax(0,1fr)_44px_minmax(0,1.2fr)] items-stretch gap-1 w-full"}>
          <button
            type="button"
            onClick={onToggleCompare}
            aria-label={`${isCompared ? 'Remove from comparison' : 'Add to compare'}: ${actionContext}`}
            title={isCompared ? 'Remove from comparison' : 'Add to compare'}
            aria-pressed={isCompared}
            className={`min-h-11 min-w-11 justify-center px-2 rounded-md text-[11px] font-medium inline-flex items-center gap-1 border transition-colors ${
              isCompared
                ? 'border-[#E96932] bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]'
                : 'border-[#E2DFD8] dark:border-[#2C343A] bg-white dark:bg-[#171C20] text-[#444D52] dark:text-[#B4BDC2] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]'
            }`}
          >
            <GitCompare className="w-4 h-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onToggleShortlist}
            aria-pressed={isShortlisted}
            aria-label={`${isShortlisted ? 'Saved — remove from shortlist' : 'Shortlist — add to shortlist'}: ${actionContext}`}
            className={`min-h-11 rounded-md text-[11px] font-medium border transition-colors px-1 break-words min-w-0 ${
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
            aria-label={`Share on WhatsApp: ${actionContext}`}
            title="Share or enquire on WhatsApp"
            className="inline-flex items-center justify-center min-h-11 min-w-11 rounded-md bg-[#157A3D] hover:bg-[#116631] text-white transition-colors shrink-0"
          >
            <WhatsAppIcon className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={openListing}
            aria-label={`${detailActionLabel}: ${actionContext}`}
            className={`min-h-11 rounded-md bg-[#E96932] hover:bg-[#D95C25] text-xs font-semibold text-[#121619] transition-colors focus-visible:ring-2 focus-visible:ring-[#E96932] px-1 min-w-0 leading-tight break-words`}
          >
            {detailActionLabel}
          </button>
        </div>
      </div>
    </article>
  );
};
