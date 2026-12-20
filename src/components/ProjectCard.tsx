import { projectAreaDisplay } from '../utils/projectRangeDisplay';
import { CardPhotos } from './CardPhotos';
import React, { useEffect, useState } from 'react';
import { Building2, MapPin, Pencil } from 'lucide-react';
import { DirectoryProject, PropertyMediaItem } from '../types/tlc';
import { WhatsAppIcon } from './WhatsAppIcon';
import { BrandedMediaPlaceholder } from './BrandedMediaPlaceholder';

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

interface ProjectCardProps {
  project: DirectoryProject;
  coverPhoto: PropertyMediaItem | null;
  commonPhotoCount: number;
  towerCount: number;
  stats: ProjectMarketTelemetry;
  onEdit?: () => void;
  onQuickView: () => void;
  onOpenFullPage: () => void;
  onShareWhatsApp?: () => void;
}

export const ProjectCard: React.FC<ProjectCardProps> = ({
  project,
  coverPhoto,
  commonPhotoCount,
  towerCount,
  stats,
  onQuickView,
  onEdit,
  onOpenFullPage,
  onShareWhatsApp,
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  useEffect(() => setImgFailed(false), [coverPhoto?.url]);

  return (
    <article data-card-kind="project" className="group flex h-full min-w-0 flex-col justify-between rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] overflow-hidden transition-colors duration-200 hover:border-[#C8C2B8] dark:hover:border-[#3A444C] hover:shadow-sm">
      <div>
        <div className="relative">
        {/* Full-bleed 16:9 Project Cover */}
        <button
          type="button"
          onClick={onOpenFullPage}
          aria-label={`View ${project.officialName} project details`}
          className="relative block aspect-[16/9] w-full bg-[#F4F2EE] dark:bg-[#121619] border-b border-[#ECE9E3] dark:border-[#252C32] overflow-hidden text-left focus-visible:outline-2 focus-visible:outline-[#E96932]"
        >
          {coverPhoto && !imgFailed ? (
            <>
              <img
                src={coverPhoto.url}
                alt={`${project.officialName} — ${coverPhoto.category}`}
                referrerPolicy="no-referrer"
                loading="lazy"
                decoding="async"
                onError={() => setImgFailed(true)}
                className="w-full h-full object-cover motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:scale-[1.03]"
              />
              <div
                className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/75 via-black/25 to-transparent"
                aria-hidden="true"
              />
              <span className="absolute bottom-2.5 left-3 px-2 py-0.5 rounded bg-black/75 text-white text-[10px] font-semibold backdrop-blur-xs">
                {coverPhoto.category}
              </span>
              <span className="absolute bottom-2.5 right-3 px-2 py-0.5 rounded bg-black/75 text-white text-[10px] font-mono-num">
                {commonPhotoCount} Common{towerCount > 0 ? ` · ${towerCount} Tower` : ''}
              </span>
            </>
          ) : (
            <BrandedMediaPlaceholder label="Project photos coming soon" />
          )}
        </button>

          <CardPhotos project={project} />
          {onEdit && <button type="button" onClick={onEdit}
            aria-label={`Edit ${project.officialName}`}
            className="absolute right-2 top-2 z-10 inline-flex min-h-11 items-center gap-2 rounded-xl bg-white px-3 text-xs font-semibold text-slate-900 shadow hover:bg-orange-50 focus-visible:ring-2">
            <Pencil size={15} aria-hidden="true" /> Edit
          </button>}
        </div>
        {/* Body */}
        <div className="p-3 sm:p-4 space-y-2 sm:space-y-2.5">
          {/* Unboxed Metadata Line */}
          <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
            <div className="flex items-center gap-1.5 min-w-0 truncate">
              <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                {project.division}
              </span>
              <span aria-hidden="true" className="text-[#C8C2B8] dark:text-[#3A444C]">
                ·
              </span>
              <span className="inline-flex items-center gap-1 truncate">
                <MapPin className="w-3 h-3 text-[#E96932] shrink-0" />
                <span className="truncate">{project.locality}</span>
              </span>
            </div>
            <span className="font-medium text-[#525A5F] dark:text-[#B4BDC2] shrink-0">
              {project.constructionStatus}
            </span>
          </div>

          {/* Title & Developer */}
          <button
            type="button"
            onClick={onOpenFullPage}
            className="block w-full text-left focus-visible:outline-2 focus-visible:outline-[#E96932]"
          >
            <h3 className="text-lg sm:text-[16px] font-bold tracking-tight text-[#202629] dark:text-[#F5F5F2] group-hover:text-[#B84514] dark:group-hover:text-[#F48A5D] transition-colors break-words">
              {project.officialName}
            </h3>
            <p className="mt-0.5 text-xs text-[#646D72] dark:text-[#9AA3A8] break-words">
              {project.developerName} · {project.subcategory}
            </p>
          </button>

          {project.developerStockStatus === 'Sold Out' && <div className="rounded-md border p-2 text-xs"><strong>Developer stock sold out</strong><p>Lease, resale and pre-leased opportunities may still be available.</p><a className="inline-flex min-h-11 items-center font-semibold underline" href={`https://wa.me/919766880099?text=${encodeURIComponent('Hi TLC, I would like to request lease, resale or pre-leased inventory at '+project.officialName+' in '+project.locality+'.')}`} target="_blank" rel="noopener noreferrer">Request inventory from TLC</a></div>}
          {/* Hairline Telemetry Rows */}
          <div className="pt-3 border-t border-[#F0EDE7] dark:border-[#232A30] space-y-1.5 text-xs">
            <div className="flex justify-between gap-2">
              <span className="text-[#646D72] dark:text-[#9AA3A8]">{stats.totalUnits > 0 ? 'Linked carpet range' : 'Project area range'}</span>
              <span className="font-semibold text-[#202629] dark:text-[#F5F5F2] text-right break-words min-w-0">
                {stats.totalUnits > 0 ? stats.carpetRangeText : projectAreaDisplay(project.areaRange)}
              </span>
            </div>

            {stats.leaseCarpetRateRangeText && (
              <div className="flex justify-between gap-2">
                <span className="text-[#646D72] dark:text-[#9AA3A8]">Lease Rate (Built-up)</span>
                <span className="font-semibold text-[#15803D] dark:text-[#4ADE80] text-right break-words min-w-0">
                  {stats.leaseCarpetRateRangeText}
                </span>
              </div>
            )}

            {stats.salePriceRangeText && (
              <div className="flex justify-between gap-2">
                <span className="text-[#646D72] dark:text-[#9AA3A8]">Asking Sale Range</span>
                <span className="font-semibold text-[#202629] dark:text-[#F5F5F2] text-right break-words min-w-0">
                  {stats.salePriceRangeText}
                </span>
              </div>
            )}

            <div className="flex justify-between gap-2">
              <span className="text-[#646D72] dark:text-[#9AA3A8]">MahaRERA</span>
              <span className="text-[#444D52] dark:text-[#B4BDC2] truncate">
                {project.reraNumber || 'Not provided'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Footer Action Bar */}
      <div data-card-footer="true" className="px-3 sm:px-4 py-2.5 border-t border-[#F0EDE7] dark:border-[#232A30] bg-[#FAF9F6] dark:bg-[#14191D] flex flex-col gap-2 text-xs">
        <span className="font-semibold text-[#B84514] dark:text-[#F48A5D] truncate">
          {stats.totalUnits > 0 ? `${stats.totalUnits} linked unit${stats.totalUnits === 1 ? '' : 's'} (${stats.leaseCount} lease · ${stats.saleCount} sale)` : 'No linked listings'}
        </span>

        <div className="flex items-stretch gap-1.5 w-full">
          {onShareWhatsApp && (
            <button
              type="button"
              onClick={onShareWhatsApp}
              aria-label={`Share ${project.officialName} on WhatsApp`}
              title="Share project on WhatsApp"
              className="inline-flex items-center justify-center min-h-11 min-w-11 rounded-md bg-[#157A3D] hover:bg-[#116631] text-white transition-colors"
            >
              <WhatsAppIcon className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onQuickView}
            className="min-h-11 px-2 rounded-md border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] text-[11px] font-semibold text-[#202629] dark:text-[#F5F5F2] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] transition-colors"
          >
            Quick View
          </button>
          <button
            type="button"
            onClick={onOpenFullPage}
            className="flex-1 min-w-0 min-h-11 px-2 rounded-md bg-[#E96932] hover:bg-[#D95C25] text-[11px] font-semibold text-[#121619] transition-colors"
          >
            View Project
          </button>
        </div>
      </div>
    </article>
  );
};
