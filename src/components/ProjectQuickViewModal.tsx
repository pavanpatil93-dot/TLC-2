import React, { useEffect, useState } from 'react';
import { ArrowUpRight, Building2, Check, Copy, MapPin, X } from 'lucide-react';
import { DirectoryProject, PropertyItem } from '../types/tlc';
import { getCanonicalProjectUrl } from '../utils/whatsapp';
import { resolveProjectPageMedia } from '../utils/projectMedia';
import { useTlcStore } from '../store/useTlcStore';
import { ArchitecturalMediaShowcase } from './ArchitecturalMediaShowcase';
import { getProjectFallbackUrl } from '../lib/fallbackMedia';
import { ProjectMarketTelemetry } from './ProjectCard';
import { ProjectUnitMatrix } from './ProjectUnitMatrix';
import { StickyEnquiryBookingRail } from './StickyEnquiryBookingRail';

interface ProjectQuickViewModalProps {
  project: DirectoryProject | null;
  units: PropertyItem[];
  stats: ProjectMarketTelemetry;
  onClose: () => void;
  onOpenFullPage: (project: DirectoryProject) => void;
  onOpenUnitQuickView: (unit: PropertyItem) => void;
  onOpenUnitFullPage: (unit: PropertyItem) => void;
  onShareProject?: (project: DirectoryProject, verifiedUnitsCount: number) => void;
  onOpenInExplorer: (project: DirectoryProject) => void;
}

export const ProjectQuickViewModal: React.FC<ProjectQuickViewModalProps> = ({
  project,
  units,
  stats,
  onClose,
  onOpenFullPage,
  onOpenUnitQuickView,
  onOpenUnitFullPage,
  onShareProject,
  onOpenInExplorer,
}) => {
  const {
    centralMediaLibrary,
    isStaffSession,
    portalView,
    myReferralToken,
    activeReferral,
    notify,
  } = useTlcStore();

  const [copiedLink, setCopiedLink] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const isStaff = isStaffSession && portalView === 'admin';

  useEffect(() => {
    setCopiedLink(false);
    setLightboxOpen(false);
  }, [project?.id]);

  useEffect(() => {
    if (!project) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !lightboxOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [project, lightboxOpen, onClose]);

  if (!project) return null;

  const media = resolveProjectPageMedia(project, centralMediaLibrary, isStaff);
  const canonicalUrl = getCanonicalProjectUrl(
    project,
    myReferralToken || activeReferral?.refToken || undefined
  );
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    `${project.officialName} ${project.locality} Pune`
  )}`;

  const handleCopyCanonicalUrl = async () => {
    try {
      await navigator.clipboard.writeText(canonicalUrl);
      setCopiedLink(true);
      notify('Shareable project link copied', 'success');
      window.setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      notify('Copy blocked by browser', 'warning');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center md:items-stretch md:justify-end no-print"
      role="dialog"
      aria-modal="true"
      aria-label={`${project.officialName} quick view`}
    >
      <div
        className="fixed inset-0 bg-black/55 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full md:max-w-[680px] max-h-[92dvh] md:max-h-[100dvh] rounded-t-2xl md:rounded-none border border-[#E6E3DD] dark:border-[#272E34] bg-[#F8F7F4] dark:bg-[#121619] shadow-2xl flex flex-col overflow-hidden">
        {/* Sticky Header */}
        <header className="px-4 sm:px-6 py-4 bg-white dark:bg-[#171C20] border-b border-[#E6E3DD] dark:border-[#272E34] flex flex-wrap items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#646D72] dark:text-[#9AA3A8]">
              <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                {project.division}
              </span>
              <span aria-hidden="true" className="text-[#C8C2B8]">·</span>
              <span>{project.zone}</span>
              <span aria-hidden="true" className="text-[#C8C2B8]">·</span>
              <span>{project.locality}</span>
              {project.reraNumber && (
                <>
                  <span aria-hidden="true" className="text-[#C8C2B8]">·</span>
                  <span>
                    MahaRERA: <strong className="font-mono-num">{project.reraNumber}</strong>
                  </span>
                </>
              )}
            </div>

            <h2 className="mt-1 text-lg sm:text-2xl font-bold tracking-tight text-[#202629] dark:text-[#F5F5F2]">
              {project.officialName}
            </h2>
            <p className="mt-0.5 text-xs text-[#646D72] dark:text-[#9AA3A8] flex flex-wrap items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-[#E96932] shrink-0" />
              <span>
                {project.sublocality
                  ? `${project.sublocality}, ${project.locality}`
                  : project.locality}
                {' · '}Developed by <strong>{project.developerName}</strong>
              </span>
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopyCanonicalUrl}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] text-xs font-medium text-[#202629] dark:text-[#F5F5F2] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
            >
              {copiedLink ? <Check className="w-3.5 h-3.5 text-[#16A34A]" /> : <Copy className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{copiedLink ? 'Link Copied' : 'Copy Link'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenFullPage(project);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold transition-colors"
            >
              <span>Open Full Page</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close project quick view"
              className="p-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-[#525A5F] dark:text-[#A5AEB4] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Scrollable Two-Column Architectural Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {/* Structured Telemetry & Building Specs Strip */}
          <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#ECE9E3] dark:divide-[#252C32]">
            <div className="p-4">
              <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">Active Linked Units</div>
              <div className="mt-1 text-lg font-bold font-mono-num text-[#202629] dark:text-[#F5F5F2]">
                {stats.totalUnits} Units
              </div>
              <div className="text-[11px] text-[#15803D] dark:text-[#4ADE80]">
                {stats.verifiedCount} TLC Verified
              </div>
            </div>

            <div className="p-4">
              <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">Active Carpet Range</div>
              <div className="mt-1 text-sm font-bold font-mono-num text-[#202629] dark:text-[#F5F5F2]">
                {stats.totalUnits > 0 ? stats.carpetRangeText : project.areaRange || 'On Request'}
              </div>
              <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8] truncate">
                {project.configurationsSummary}
              </div>
            </div>

            <div className="p-4">
              <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">Lease Rate (Built-up)</div>
              <div className="mt-1 text-sm font-bold font-mono-num text-[#15803D] dark:text-[#4ADE80]">
                {stats.leaseCarpetRateRangeText || 'Rate unavailable'}
              </div>
              {stats.leaseRentRangeText && (
                <div className="text-[11px] font-mono-num text-[#646D72] dark:text-[#9AA3A8] truncate">
                  {stats.leaseRentRangeText}
                </div>
              )}
            </div>

            <div className="p-4">
              <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                {stats.salePriceRangeText ? 'Asking Sale Range' : 'Building Structure'}
              </div>
              <div className="mt-1 text-sm font-bold font-mono-num text-[#202629] dark:text-[#F5F5F2]">
                {stats.salePriceRangeText ||
                  (project.totalFloors ? `${project.totalFloors} Floors` : project.constructionStatus)}
              </div>
              <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                {project.expectedPossession || project.constructionStatus}
              </div>
            </div>
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left Main Column */}
            <div className="lg:col-span-7 space-y-5">
              <ArchitecturalMediaShowcase
                mode="project"
                title={project.officialName}
                subtitle={`${project.locality}, Pune`}
                projectGallery={media.projectGallery}
                towerGalleries={media.towerGalleries}
                aspectClassName="aspect-[16/10]"
                fallbackUrl={getProjectFallbackUrl(project)}
                onLightboxChange={setLightboxOpen}
              />

              <ProjectUnitMatrix
                project={project}
                units={units}
                isStaff={isStaff}
                onQuickViewUnit={(unit) => {
                  onClose();
                  onOpenUnitQuickView(unit);
                }}
                onOpenUnitPage={(unit) => {
                  onClose();
                  onOpenUnitFullPage(unit);
                }}
                onOpenInExplorer={() => {
                  onClose();
                  onOpenInExplorer(project);
                }}
              />
            </div>

            {/* Right Enquiry & Specs Rail */}
            <div className="lg:col-span-5 space-y-4">
              <StickyEnquiryBookingRail
                mode="project"
                project={project}
                sticky={false}
                onShareWhatsApp={
                  onShareProject ? () => onShareProject(project, stats.verifiedCount) : undefined
                }
                mapsUrl={mapsUrl}
                canonicalUrl={canonicalUrl}
              />

              {/* Structured Building Fact Sheet */}
              <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 space-y-2.5 text-xs">
                <div className="flex items-center gap-2 font-bold text-[#202629] dark:text-[#F5F5F2]">
                  <Building2 className="w-4 h-4 text-[#E96932]" />
                  <span>Building Profile</span>
                </div>
                <dl className="divide-y divide-[#F0EDE7] dark:divide-[#232A30]">
                  <div className="py-1.5 flex justify-between gap-2">
                    <dt className="text-[#646D72] dark:text-[#9AA3A8]">Developer</dt>
                    <dd className="font-semibold text-right">{project.developerName}</dd>
                  </div>
                  <div className="py-1.5 flex justify-between gap-2">
                    <dt className="text-[#646D72] dark:text-[#9AA3A8]">Asset Category</dt>
                    <dd className="font-medium text-right">{project.subcategory || project.category}</dd>
                  </div>
                  <div className="py-1.5 flex justify-between gap-2">
                    <dt className="text-[#646D72] dark:text-[#9AA3A8]">Status</dt>
                    <dd className="font-medium text-right">{project.constructionStatus}</dd>
                  </div>
                  {project.totalFloors != null && project.totalFloors > 0 && (
                    <div className="py-1.5 flex justify-between gap-2">
                      <dt className="text-[#646D72] dark:text-[#9AA3A8]">Total Floors</dt>
                      <dd className="font-mono-num font-medium text-right">{project.totalFloors}</dd>
                    </div>
                  )}
                  {project.totalUnits != null && project.totalUnits > 0 && (
                    <div className="py-1.5 flex justify-between gap-2">
                      <dt className="text-[#646D72] dark:text-[#9AA3A8]">Total Campus Units</dt>
                      <dd className="font-mono-num font-medium text-right">{project.totalUnits}</dd>
                    </div>
                  )}
                  <div className="py-1.5 flex justify-between gap-2">
                    <dt className="text-[#646D72] dark:text-[#9AA3A8]">MahaRERA</dt>
                    <dd className="font-mono-num font-medium text-right">{project.reraNumber}</dd>
                  </div>
                </dl>
              </section>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
