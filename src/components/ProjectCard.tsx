import React, { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Building2,
  CheckCircle2,
  MapPin,
  Scale,
} from 'lucide-react';
import { DirectoryProject } from '../types/tlc';
import { buildProjectSeoPath } from '../utils/seoUrls';
import { REPRESENTATIVE_IMAGE_LABEL, getProjectFallbackUrl } from '../lib/fallbackMedia';
import type {
  ProjectPublicTelemetry,
  ResolvedPublicProjectCardMedia,
} from '../utils/projectDirectoryClassifier';

export interface ProjectMarketTelemetry {
  totalUnits: number;
  leaseCount: number;
  saleCount: number;
  verifiedCount: number;
  carpetRangeText: string;
  leaseRentRangeText: string | null;
  leaseCarpetRateRangeText: string | null;
  salePriceRangeText: string | null;
  yieldRangeText?: string | null;
}

export interface ProjectCardAdminOverlay {
  onEdit: () => void;
  onAddUnit: () => void;
  statusBadge?: string | null;
}

export interface ProjectCardProps {
  project: DirectoryProject;
  cardMedia: ResolvedPublicProjectCardMedia;
  telemetry: ProjectPublicTelemetry;
  safeDeveloperName: string | null;
  safeReraNumber: string | null;
  isVerified: boolean;
  layout?: 'grid' | 'list';
  adminOverlay?: ProjectCardAdminOverlay | null;
  compareSelected?: boolean;
  compareDisabled?: boolean;
  onToggleCompare?: () => void;
  onViewProperties: () => void;
  onRequestInventory: () => void;
  onOpenFullPage: () => void;
}

export const ProjectCard: React.FC<ProjectCardProps> = ({
  project,
  cardMedia,
  telemetry,
  safeDeveloperName,
  safeReraNumber,
  isVerified,
  layout = 'grid',
  adminOverlay = null,
  compareSelected = false,
  compareDisabled = false,
  onToggleCompare,
  onViewProperties,
  onRequestInventory,
  onOpenFullPage,
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const [fallbackFailed, setFallbackFailed] = useState(false);
  const coverPhoto = cardMedia.media;
  const fallbackUrl = getProjectFallbackUrl(project);
  useEffect(() => setImgFailed(false), [coverPhoto?.url]);
  useEffect(() => setFallbackFailed(false), [fallbackUrl]);

  const hasLivePhoto = Boolean(coverPhoto && !imgFailed);
  const hasFallbackPhoto = !hasLivePhoto && !fallbackFailed;
  const hasAnyPhoto = hasLivePhoto || hasFallbackPhoto;
  const isSoldOut = project.developerStockStatus === 'Sold Out';
  const hasInventory = telemetry.totalUnits > 0;
  const isList = layout === 'list';

  const localityText = [project.sublocality?.trim(), project.locality?.trim()]
    .filter((v, idx, arr) => Boolean(v) && arr.indexOf(v) === idx)
    .join(', ');

  const areaRowText =
    telemetry.displayAreaRangeText ||
    (hasInventory ? telemetry.carpetRangeText : null);

  const primaryCtaLabel = hasInventory
    ? `View ${telemetry.totalUnits} ${telemetry.totalUnits === 1 ? 'Property' : 'Properties'}`
    : 'Request Inventory';

  const nonZeroCounts: Array<{ label: string; count: number }> = [
    ...(telemetry.leaseCount > 0 ? [{ label: 'Offices for lease', count: telemetry.leaseCount }] : []),
    ...(telemetry.saleCount > 0 ? [{ label: 'Properties for sale', count: telemetry.saleCount }] : []),
    ...(telemetry.preLeasedCount > 0
      ? [{ label: 'Pre-leased properties', count: telemetry.preLeasedCount }]
      : []),
  ];

  const showYieldRow = telemetry.preLeasedCount > 0 && Boolean(telemetry.yieldRangeText);

  const mediaStage = (
    <div
      className={`relative shrink-0 ${
        isList
          ? hasAnyPhoto
            ? 'w-full md:w-64 lg:w-72 md:self-stretch'
            : 'w-full md:w-52 lg:w-56 md:self-stretch'
          : 'w-full'
      }`}
    >
      <button
        type="button"
        onClick={onOpenFullPage}
        aria-label={`Open ${project.officialName} project page`}
        className={`relative block w-full overflow-hidden text-left border-[#ECE9E3] dark:border-[#252C32] bg-[#F4F2EE] dark:bg-[#121619] focus-visible:outline-2 focus-visible:outline-[#E96932] ${
          isList
            ? hasAnyPhoto
              ? 'aspect-[16/10] md:h-full md:aspect-auto md:border-r border-b md:border-b-0'
              : 'h-[72px] md:h-full md:border-r border-b md:border-b-0'
            : hasAnyPhoto
              ? 'aspect-[16/9] max-h-44 border-b'
              : 'h-[72px] border-b'
        }`}
      >
        {hasLivePhoto && coverPhoto ? (
          <>
            <img
              src={coverPhoto.url}
              alt={`${project.officialName} — ${coverPhoto.category}`}
              referrerPolicy="no-referrer"
              loading="lazy"
              decoding="async"
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:scale-[1.02]"
            />
            <div
              className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/75 via-black/30 to-transparent"
              aria-hidden="true"
            />
            <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between gap-2 text-[10px] text-white">
              <span className="px-2 py-0.5 rounded bg-black/75 font-semibold backdrop-blur-xs truncate">
                {cardMedia.tier === 'approved-render' ? "Artist's impression" : coverPhoto.category}
              </span>
              <span className="px-2 py-0.5 rounded bg-black/75 font-mono-num shrink-0">
                {cardMedia.totalApprovedPhotos} Photo{cardMedia.totalApprovedPhotos === 1 ? '' : 's'}
              </span>
            </div>
          </>
        ) : hasFallbackPhoto ? (
          <>
            <img
              src={fallbackUrl}
              alt={`${project.officialName} (${REPRESENTATIVE_IMAGE_LABEL})`}
              loading="lazy"
              decoding="async"
              onError={() => setFallbackFailed(true)}
              className="w-full h-full object-cover motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:scale-[1.02]"
            />
            <div
              className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/65 via-black/25 to-transparent"
              aria-hidden="true"
            />
            <span className="absolute bottom-2 left-2.5 rounded-full bg-black/70 px-2.5 py-0.5 text-[10px] font-medium text-white backdrop-blur-xs">
              {REPRESENTATIVE_IMAGE_LABEL}
            </span>
          </>
        ) : cardMedia.tier === 'map-preview' ? (
          <div className="relative h-full w-full flex flex-col justify-between px-3.5 py-2.5 bg-[#F6F3EC] dark:bg-[#151A1E] bg-[linear-gradient(to_right,rgba(140,132,120,0.09)_1px,transparent_1px),linear-gradient(to_bottom,rgba(140,132,120,0.09)_1px,transparent_1px)] bg-[size:20px_20px]">
            <div className="flex items-center justify-between gap-2 min-w-0">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#B84514] dark:text-[#F48A5D] min-w-0">
                <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{cardMedia.mapPreview.localityLabel}</span>
              </div>
              <span className="text-[10px] font-mono-num text-[#646D72] dark:text-[#9AA3A8] shrink-0">
                {project.zone || 'Pune'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-mono-num text-[#646D72] dark:text-[#9AA3A8] truncate">
                {cardMedia.mapPreview.coordinatesLabel}
              </span>
              <span className="text-[10px] font-medium text-[#525A5F] dark:text-[#B4BDC2] shrink-0">
                Location Preview
              </span>
            </div>
          </div>
        ) : (
          <div className="h-full w-full flex items-center justify-between px-3.5 py-2.5 bg-gradient-to-br from-[#F4F2EE] via-[#ECE8E0] to-[#E2DDD4] dark:from-[#1A2025] dark:via-[#14191D] dark:to-[#101418]">
            <div className="flex items-center gap-2.5 min-w-0">
              <Building2 className="w-4 h-4 text-[#E96932]/85 shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#202629] dark:text-[#F5F5F2] truncate">
                  {project.officialName}
                </div>
                <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8] truncate">
                  {project.subcategory || project.category || 'Commercial Building'}
                </div>
              </div>
            </div>
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#8C9499] shrink-0">
              TLC
            </span>
          </div>
        )}
      </button>
      {adminOverlay && (
        <div
          data-admin-card-overlay="true"
          className="absolute top-2 left-2 right-2 z-10 flex items-center justify-between gap-1.5 pointer-events-none"
        >
          <div>
            {adminOverlay.statusBadge ? (
              <span className="pointer-events-auto inline-flex items-center px-2 py-0.5 rounded-md bg-black/75 text-white text-[10px] font-bold backdrop-blur-xs">
                {adminOverlay.statusBadge}
              </span>
            ) : null}
          </div>
          <div className="flex items-center gap-1 pointer-events-auto">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                adminOverlay.onEdit();
              }}
              aria-label={`Edit ${project.officialName}`}
              className="h-7 px-2.5 rounded-md bg-white/95 dark:bg-[#14191D]/95 border border-[#DCD8D0] dark:border-[#2F373D] text-[#202629] dark:text-[#F5F5F2] text-[11px] font-bold shadow-xs hover:bg-[#FFF5F0]"
            >
              ✏️ Edit
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                adminOverlay.onAddUnit();
              }}
              aria-label={`Add unit to ${project.officialName}`}
              className="h-7 px-2.5 rounded-md bg-[#E96932] hover:bg-[#D85A24] text-white text-[11px] font-bold shadow-xs"
            >
              + Unit
            </button>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <article
      data-card-kind="project"
      data-canonical-url={buildProjectSeoPath(project)}
      className={`group min-w-0 rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] overflow-hidden transition-colors duration-200 hover:border-[#C8C2B8] dark:hover:border-[#3A444C] ${
        isList ? 'flex flex-col md:flex-row md:items-stretch' : 'flex h-full flex-col justify-between'
      }`}
    >
      {isList ? (
        <>
          {mediaStage}
          <div className="flex-1 min-w-0 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 p-4">
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                {isVerified && (
                  <span className="inline-flex items-center gap-1 font-semibold text-[#15803D] dark:text-[#4ADE80]">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{project.verificationStatus === 'Developer Verified' ? 'Verified' : 'TLC Verified'}</span>
                  </span>
                )}
                {project.constructionStatus && (
                  <span className="font-medium text-[#202629] dark:text-[#F5F5F2]">
                    {isVerified ? '· ' : ''}
                    {project.constructionStatus}
                  </span>
                )}
                {localityText && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3 h-3 text-[#E96932] shrink-0" aria-hidden="true" />
                    <span>{localityText}</span>
                  </span>
                )}
                {safeReraNumber && (
                  <span className="font-mono-num">MahaRERA {safeReraNumber}</span>
                )}
              </div>

              <button
                type="button"
                onClick={onOpenFullPage}
                className="block w-full text-left focus-visible:outline-2 focus-visible:outline-[#E96932]"
              >
                <h3 className="text-base sm:text-lg font-bold tracking-tight text-[#202629] dark:text-[#F5F5F2] group-hover:text-[#B84514] dark:group-hover:text-[#F48A5D] transition-colors break-words">
                  {project.officialName}
                </h3>
                {(safeDeveloperName || project.subcategory) && (
                  <p className="mt-0.5 text-xs text-[#646D72] dark:text-[#9AA3A8] break-words">
                    {[safeDeveloperName, project.subcategory || project.category].filter(Boolean).join(' · ')}
                  </p>
                )}
              </button>

              {hasInventory ? (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1 text-xs">
                  {nonZeroCounts.map((item) => (
                    <span
                      key={item.label}
                      className="font-medium text-[#202629] dark:text-[#F5F5F2]"
                    >
                      <span className="font-mono-num font-bold text-[#B84514] dark:text-[#F48A5D]">
                        {item.count}
                      </span>{' '}
                      {item.label}
                    </span>
                  ))}
                  {areaRowText && (
                    <span className="font-mono-num font-semibold text-[#202629] dark:text-[#F5F5F2]">
                      {areaRowText}
                    </span>
                  )}
                  {showYieldRow && (
                    <span className="font-mono-num font-semibold text-[#15803D] dark:text-[#4ADE80]">
                      Yield {telemetry.yieldRangeText}
                    </span>
                  )}
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-xs">
                  <span className="font-medium text-[#525A5F] dark:text-[#B4BDC2]">
                    {isSoldOut ? 'Developer Stock Sold Out' : 'Verified Building Profile'}
                  </span>
                  {areaRowText && (
                    <span className="font-mono-num font-semibold text-[#202629] dark:text-[#F5F5F2]">
                      {areaRowText}
                    </span>
                  )}
                </div>
              )}

              {(telemetry.leaseCarpetRateRangeText || telemetry.salePriceRangeText) && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                  {telemetry.leaseCarpetRateRangeText && (
                    <span className="font-mono-num font-semibold text-[#15803D] dark:text-[#4ADE80]">
                      Lease Rate: {telemetry.leaseCarpetRateRangeText}
                    </span>
                  )}
                  {telemetry.salePriceRangeText && (
                    <span className="font-mono-num font-semibold text-[#202629] dark:text-[#F5F5F2]">
                      Asking Sale: {telemetry.salePriceRangeText}
                    </span>
                  )}
                </div>
              )}
            </div>

            <div className="flex flex-row lg:flex-col items-stretch gap-2 shrink-0 lg:w-48 pt-2 lg:pt-0 border-t lg:border-t-0 border-[#F0EDE7] dark:border-[#232A30]">
              <button
                type="button"
                onClick={hasInventory ? onViewProperties : onRequestInventory}
                className="flex-1 lg:flex-none min-h-11 px-3.5 rounded-lg bg-[#E96932] hover:bg-[#D95C25] text-[#121619] text-xs font-semibold transition-colors whitespace-nowrap"
              >
                {primaryCtaLabel}
              </button>
              <button
                type="button"
                onClick={onOpenFullPage}
                className="flex-1 lg:flex-none inline-flex items-center justify-center gap-1 min-h-11 px-3.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] text-xs font-semibold text-[#202629] dark:text-[#F5F5F2] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] transition-colors whitespace-nowrap"
              >
                <span>Project Details</span>
                <ArrowUpRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              </button>
              {onToggleCompare && (
                <button
                  type="button"
                  aria-pressed={compareSelected}
                  disabled={!compareSelected && compareDisabled}
                  onClick={onToggleCompare}
                  aria-label={`${compareSelected ? 'Remove' : 'Add'} ${project.officialName} ${compareSelected ? 'from' : 'to'} comparison`}
                  className={`inline-flex items-center justify-center gap-1.5 min-h-9 px-3 rounded-lg border text-[11px] font-semibold transition-colors whitespace-nowrap disabled:opacity-45 ${
                    compareSelected
                      ? 'border-[#E96932] bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]'
                      : 'border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] text-[#525A5F] dark:text-[#B4BDC2] hover:border-[#B84514]'
                  }`}
                >
                  <Scale className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{compareSelected ? 'Added' : 'Compare'}</span>
                </button>
              )}
            </div>
          </div>
        </>
      ) : (
        <>
          <div>
            {mediaStage}

            <div className="p-3.5 sm:p-4 space-y-2.5">
              {/* Verification + Locality + Construction Status */}
              <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                <div className="flex items-center gap-1.5 min-w-0">
                  {isVerified && (
                    <span className="inline-flex items-center gap-1 font-semibold text-[#15803D] dark:text-[#4ADE80] shrink-0">
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Verified</span>
                    </span>
                  )}
                  {isVerified && localityText && (
                    <span aria-hidden="true" className="text-[#C8C2B8] dark:text-[#3A444C]">·</span>
                  )}
                  {localityText && (
                    <span className="inline-flex items-center gap-1 min-w-0 truncate">
                      <MapPin className="w-3 h-3 text-[#E96932] shrink-0" aria-hidden="true" />
                      <span className="truncate">{localityText}</span>
                    </span>
                  )}
                </div>
                {project.constructionStatus && (
                  <span className="font-medium text-[#444D52] dark:text-[#B4BDC2] shrink-0">
                    {project.constructionStatus}
                  </span>
                )}
              </div>

              {/* Official Name & Sanitized Developer */}
              <button
                type="button"
                onClick={onOpenFullPage}
                className="block w-full text-left focus-visible:outline-2 focus-visible:outline-[#E96932]"
              >
                <h3 className="text-base sm:text-[17px] font-bold leading-snug tracking-tight text-[#202629] dark:text-[#F5F5F2] group-hover:text-[#B84514] dark:group-hover:text-[#F48A5D] transition-colors break-words">
                  {project.officialName}
                </h3>
                {(safeDeveloperName || project.subcategory) && (
                  <p className="mt-0.5 text-xs text-[#646D72] dark:text-[#9AA3A8] break-words">
                    {[safeDeveloperName, project.subcategory || project.category].filter(Boolean).join(' · ')}
                  </p>
                )}
              </button>

              {/* Compact Non-Zero Availability & Yield Telemetry */}
              <div className="pt-2.5 border-t border-[#F0EDE7] dark:border-[#232A30] space-y-1.5 text-xs">
                {nonZeroCounts.map((item) => (
                  <div key={item.label} className="flex justify-between gap-2">
                    <span className="text-[#646D72] dark:text-[#9AA3A8]">{item.label}</span>
                    <span className="font-mono-num font-bold text-[#B84514] dark:text-[#F48A5D] shrink-0">
                      {item.count}
                    </span>
                  </div>
                ))}

                {!hasInventory && (
                  <div className="flex justify-between gap-2">
                    <span className="text-[#646D72] dark:text-[#9AA3A8]">Building Status</span>
                    <span className="font-medium text-[#525A5F] dark:text-[#B4BDC2] text-right min-w-0 break-words">
                      {isSoldOut ? 'Developer Stock Sold Out' : 'Verified Building Profile'}
                    </span>
                  </div>
                )}

                {areaRowText && (
                  <div className="flex justify-between gap-2">
                    <span className="text-[#646D72] dark:text-[#9AA3A8]">
                      {hasInventory ? 'Available Area' : 'Typical Area'}
                    </span>
                    <span className="font-mono-num font-semibold text-[#202629] dark:text-[#F5F5F2] text-right min-w-0 break-words">
                      {areaRowText}
                    </span>
                  </div>
                )}

                {showYieldRow && (
                  <div className="flex justify-between gap-2">
                    <span className="text-[#646D72] dark:text-[#9AA3A8]">Yield</span>
                    <span className="font-mono-num font-semibold text-[#15803D] dark:text-[#4ADE80] text-right shrink-0">
                      {telemetry.yieldRangeText}
                    </span>
                  </div>
                )}

                {telemetry.leaseCarpetRateRangeText && (
                  <div className="flex justify-between gap-2">
                    <span className="text-[#646D72] dark:text-[#9AA3A8]">Lease Rate (Built-up)</span>
                    <span className="font-mono-num font-semibold text-[#15803D] dark:text-[#4ADE80] text-right min-w-0 break-words">
                      {telemetry.leaseCarpetRateRangeText}
                    </span>
                  </div>
                )}

                {telemetry.salePriceRangeText && (
                  <div className="flex justify-between gap-2">
                    <span className="text-[#646D72] dark:text-[#9AA3A8]">Asking Sale</span>
                    <span className="font-mono-num font-semibold text-[#202629] dark:text-[#F5F5F2] text-right min-w-0 break-words">
                      {telemetry.salePriceRangeText}
                    </span>
                  </div>
                )}

                {safeReraNumber && (
                  <div className="flex justify-between gap-2">
                    <span className="text-[#646D72] dark:text-[#9AA3A8]">MahaRERA</span>
                    <span className="font-mono-num text-[#444D52] dark:text-[#B4BDC2] truncate">
                      {safeReraNumber}
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Primary & Secondary Card Actions */}
          <div
            data-card-footer="true"
            className="px-3.5 sm:px-4 py-3 border-t border-[#F0EDE7] dark:border-[#232A30] bg-[#FAF9F6] dark:bg-[#14191D] space-y-2"
          >
            <div className="flex items-stretch gap-2 w-full">
              <button
                type="button"
                onClick={hasInventory ? onViewProperties : onRequestInventory}
                className="flex-1 min-w-0 min-h-11 px-3 rounded-lg bg-[#E96932] hover:bg-[#D95C25] text-xs font-semibold text-[#121619] transition-colors whitespace-nowrap"
              >
                {primaryCtaLabel}
              </button>
              <button
                type="button"
                onClick={onOpenFullPage}
                className="min-h-11 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] text-xs font-semibold text-[#202629] dark:text-[#F5F5F2] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] transition-colors whitespace-nowrap"
              >
                Project Details
              </button>
            </div>
            {onToggleCompare && (
              <button
                type="button"
                aria-pressed={compareSelected}
                disabled={!compareSelected && compareDisabled}
                onClick={onToggleCompare}
                aria-label={`${compareSelected ? 'Remove' : 'Add'} ${project.officialName} ${compareSelected ? 'from' : 'to'} comparison`}
                className={`w-full inline-flex items-center justify-center gap-1.5 min-h-9 px-3 rounded-lg border text-[11px] font-semibold transition-colors whitespace-nowrap disabled:opacity-45 ${
                  compareSelected
                    ? 'border-[#E96932] bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]'
                    : 'border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] text-[#525A5F] dark:text-[#B4BDC2] hover:border-[#B84514]'
                }`}
              >
                <Scale className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{compareSelected ? 'Added to Compare' : 'Compare'}</span>
              </button>
            )}
          </div>
        </>
      )}
    </article>
  );
};
