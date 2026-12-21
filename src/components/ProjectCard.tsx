import React, { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Building2,
  CheckCircle2,
  Layers,
  MapPin,
  Pencil,
} from 'lucide-react';
import { DirectoryProject } from '../types/tlc';
import type {
  ProjectPublicTelemetry,
  ResolvedPublicProjectCardMedia,
} from '../utils/projectDirectoryClassifier';
import { CardPhotos } from './CardPhotos';

export interface ProjectMarketTelemetry {
  totalUnits: number;
  leaseCount: number;
  saleCount: number;
  verifiedCount: number;
  carpetRangeText: string;
  leaseRentRangeText: string | null;
  leaseCarpetRateRangeText: string | null;
  salePriceRangeText: string | null;
}

export interface ProjectCardProps {
  project: DirectoryProject;
  cardMedia: ResolvedPublicProjectCardMedia;
  telemetry: ProjectPublicTelemetry;
  safeDeveloperName: string | null;
  safeReraNumber: string | null;
  isVerified: boolean;
  layout?: 'grid' | 'list';
  enableAdminPhotoControls?: boolean;
  onEdit?: () => void;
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
  enableAdminPhotoControls = false,
  onEdit,
  onViewProperties,
  onRequestInventory,
  onOpenFullPage,
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const coverPhoto = cardMedia.media;
  useEffect(() => setImgFailed(false), [coverPhoto?.url]);

  const hasLivePhoto = Boolean(coverPhoto && !imgFailed);
  const isSoldOut = project.developerStockStatus === 'Sold Out';
  const hasInventory = telemetry.totalUnits > 0;
  const isList = layout === 'list';

  const localityText = [project.sublocality?.trim(), project.locality?.trim()]
    .filter((v, idx, arr) => Boolean(v) && arr.indexOf(v) === idx)
    .join(', ');

  const availabilityLabel = hasInventory
    ? [
        `${telemetry.totalUnits} Available`,
        [
          telemetry.leaseCount > 0 ? `${telemetry.leaseCount} Lease` : '',
          telemetry.saleCount > 0 ? `${telemetry.saleCount} Sale` : '',
          telemetry.preLeasedCount > 0 ? `${telemetry.preLeasedCount} Pre-leased` : '',
        ]
          .filter(Boolean)
          .join(' · '),
      ]
        .filter(Boolean)
        .join(' — ')
    : isSoldOut
      ? 'Developer Stock Sold Out · Resale & Lease Requests'
      : 'Verified Building Profile · Register Requirement';

  const areaRowText =
    telemetry.displayAreaRangeText ||
    (hasInventory ? telemetry.carpetRangeText : null);

  const transactionSummary =
    telemetry.transactionTypes.length > 0
      ? telemetry.transactionTypes.join(' / ')
      : isSoldOut
        ? 'Resale / Lease Requests'
        : 'Upcoming / Off-Market';

  const mediaStage = (
    <div
      className={`relative shrink-0 ${
        isList
          ? hasLivePhoto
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
            ? hasLivePhoto
              ? 'aspect-[16/10] md:h-full md:aspect-auto md:border-r border-b md:border-b-0'
              : 'h-[72px] md:h-full md:border-r border-b md:border-b-0'
            : hasLivePhoto
              ? 'aspect-[16/9] border-b'
              : 'h-[74px] border-b'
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
              className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/75 via-black/25 to-transparent"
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
          <div className="h-full w-full flex items-center justify-between px-3.5 py-2.5 bg-[#F4F2EE] dark:bg-[#121619]">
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
            <span className="text-[10px] uppercase tracking-wider text-[#8C9499] shrink-0">
              TLC
            </span>
          </div>
        )}
      </button>

      {enableAdminPhotoControls && <CardPhotos project={project} />}
      {onEdit && (
        <button
          type="button"
          onClick={onEdit}
          aria-label={`Edit ${project.officialName}`}
          className="absolute right-2 top-2 z-10 inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-white/95 dark:bg-[#171C20]/95 px-2.5 text-xs font-semibold text-[#202629] dark:text-[#F5F5F2] border border-[#DCD8D0] dark:border-[#2F373D] shadow-xs hover:border-[#E96932]"
        >
          <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Edit</span>
        </button>
      )}
    </div>
  );

  return (
    <article
      data-card-kind="project"
      className={`group min-w-0 rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] overflow-hidden transition-colors duration-200 hover:border-[#C8C2B8] dark:hover:border-[#3A444C] ${
        isList ? 'flex flex-col md:flex-row md:items-stretch' : 'flex h-full flex-col justify-between'
      }`}
    >
      {isList ? (
        <>
          {mediaStage}
          <div className="flex-1 min-w-0 flex flex-col lg:flex-row lg:items-center justify-between gap-3 p-4">
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                {isVerified && (
                  <span className="inline-flex items-center gap-1 font-semibold text-[#15803D] dark:text-[#4ADE80]">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{project.verificationStatus === 'Developer Verified' ? 'Verified' : 'TLC Verified'}</span>
                  </span>
                )}
                {project.constructionStatus && (
                  <>
                    <span aria-hidden="true" className="text-[#C8C2B8] dark:text-[#3A444C]">·</span>
                    <span className="font-medium text-[#202629] dark:text-[#F5F5F2]">
                      {project.constructionStatus}
                    </span>
                  </>
                )}
                {localityText && (
                  <>
                    <span aria-hidden="true" className="text-[#C8C2B8] dark:text-[#3A444C]">·</span>
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3 h-3 text-[#E96932] shrink-0" aria-hidden="true" />
                      <span>{localityText}</span>
                    </span>
                  </>
                )}
                {safeReraNumber && (
                  <>
                    <span aria-hidden="true" className="text-[#C8C2B8] dark:text-[#3A444C]">·</span>
                    <span className="font-mono-num">MahaRERA {safeReraNumber}</span>
                  </>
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

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs pt-1">
                <span className={`font-semibold ${hasInventory ? 'text-[#B84514] dark:text-[#F48A5D]' : 'text-[#525A5F] dark:text-[#B4BDC2]'}`}>
                  {availabilityLabel}
                </span>
                {areaRowText && (
                  <span className="font-mono-num font-semibold text-[#202629] dark:text-[#F5F5F2]">
                    {areaRowText}
                  </span>
                )}
                <span className="text-[#646D72] dark:text-[#9AA3A8]">
                  {transactionSummary}
                </span>
              </div>

              {(telemetry.leaseCarpetRateRangeText || telemetry.salePriceRangeText) && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                  {telemetry.leaseCarpetRateRangeText && (
                    <span className="font-mono-num font-semibold text-[#15803D] dark:text-[#4ADE80]">
                      Lease: {telemetry.leaseCarpetRateRangeText}
                    </span>
                  )}
                  {telemetry.salePriceRangeText && (
                    <span className="font-mono-num font-semibold text-[#202629] dark:text-[#F5F5F2]">
                      Sale: {telemetry.salePriceRangeText}
                    </span>
                  )}
                </div>
              )}
            </div>

            <div className="flex flex-row lg:flex-col items-stretch gap-2 shrink-0 lg:w-44 pt-2 lg:pt-0 border-t lg:border-t-0 border-[#F0EDE7] dark:border-[#232A30]">
              <button
                type="button"
                onClick={hasInventory ? onViewProperties : onRequestInventory}
                className="flex-1 lg:flex-none min-h-11 px-3.5 rounded-lg bg-[#E96932] hover:bg-[#D95C25] text-[#121619] text-xs font-semibold transition-colors whitespace-nowrap"
              >
                {hasInventory ? 'View Properties' : 'Request Inventory'}
              </button>
              <button
                type="button"
                onClick={onOpenFullPage}
                className="flex-1 lg:flex-none inline-flex items-center justify-center gap-1 min-h-11 px-3.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] text-xs font-semibold text-[#202629] dark:text-[#F5F5F2] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] transition-colors whitespace-nowrap"
              >
                <span>Project Details</span>
                <ArrowUpRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              </button>
            </div>
          </div>
        </>
      ) : (
        <>
          <div>
            {mediaStage}

            <div className="p-3.5 sm:p-4 space-y-2.5">
              {/* Verification + Construction Status + Locality Line */}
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

              {/* Official Name & Verified Developer */}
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

              {/* Hairline Telemetry Table */}
              <div className="pt-2.5 border-t border-[#F0EDE7] dark:border-[#232A30] space-y-1.5 text-xs">
                <div className="flex justify-between gap-2">
                  <span className="text-[#646D72] dark:text-[#9AA3A8]">Availability</span>
                  <span
                    className={`font-semibold text-right min-w-0 break-words ${
                      hasInventory
                        ? 'text-[#B84514] dark:text-[#F48A5D]'
                        : 'text-[#525A5F] dark:text-[#B4BDC2]'
                    }`}
                  >
                    {hasInventory
                      ? `${telemetry.totalUnits} unit${telemetry.totalUnits === 1 ? '' : 's'}`
                      : isSoldOut
                        ? 'Developer Stock Sold Out'
                        : 'Building Profile'}
                  </span>
                </div>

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

                <div className="flex justify-between gap-2">
                  <span className="text-[#646D72] dark:text-[#9AA3A8]">Transactions</span>
                  <span className="font-medium text-[#202629] dark:text-[#F5F5F2] text-right min-w-0 truncate">
                    {transactionSummary}
                  </span>
                </div>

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

          {/* Contextual Footer Actions */}
          <div
            data-card-footer="true"
            className="px-3.5 sm:px-4 py-3 border-t border-[#F0EDE7] dark:border-[#232A30] bg-[#FAF9F6] dark:bg-[#14191D] space-y-2.5 text-xs"
          >
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="inline-flex items-center gap-1.5 font-medium text-[#525A5F] dark:text-[#B4BDC2] truncate">
                <Layers className="w-3.5 h-3.5 text-[#E96932] shrink-0" aria-hidden="true" />
                <span className="truncate">{availabilityLabel}</span>
              </span>
            </div>

            <div className="flex items-stretch gap-2 w-full">
              <button
                type="button"
                onClick={hasInventory ? onViewProperties : onRequestInventory}
                className="flex-1 min-w-0 min-h-11 px-3 rounded-lg bg-[#E96932] hover:bg-[#D95C25] text-xs font-semibold text-[#121619] transition-colors whitespace-nowrap"
              >
                {hasInventory ? 'View Properties' : 'Request Inventory'}
              </button>
              <button
                type="button"
                onClick={onOpenFullPage}
                className="min-h-11 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] text-xs font-semibold text-[#202629] dark:text-[#F5F5F2] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] transition-colors whitespace-nowrap"
              >
                Project Details
              </button>
            </div>
          </div>
        </>
      )}
    </article>
  );
};
