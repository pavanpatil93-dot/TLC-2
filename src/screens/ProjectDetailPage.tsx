import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Award,
  Building2,
  Check,
  Copy,
  MapPin,
  Phone,
  ShieldAlert,
} from 'lucide-react';
import {
  AreaRateBasis,
  DirectoryProject,
  InventoryTab,
  PropertyItem,
  PropertyMediaItem,
  VerificationStatus,
} from '../types/tlc';
import { tlcApi } from '../lib/apiClient';
import {
  calculateRateForBasis,
  formatIndianCurrency,
  formatNumber,
  isClosedOrArchived,
  isRentalTab,
  primaryAmountForProperty,
} from '../utils/calculations';
import { matchProjectForProperty, resolveProjectPageMedia } from '../utils/projectMedia';
import { getCanonicalProjectUrl } from '../utils/whatsapp';
import { useTlcStore } from '../store/useTlcStore';
import { WhatsAppIcon } from '../components/WhatsAppIcon';
import { ArchitecturalMediaShowcase } from '../components/ArchitecturalMediaShowcase';
import { ProjectUnitMatrix } from '../components/ProjectUnitMatrix';
import { StickyEnquiryBookingRail } from '../components/StickyEnquiryBookingRail';

interface ProjectDetailPageProps {
  onShareProject: (project: DirectoryProject, verifiedUnitsCount: number) => void;
  onOpenProperty?: (property: PropertyItem) => void;
}

export const ProjectDetailPage: React.FC<ProjectDetailPageProps> = ({
  onShareProject,
  onOpenProperty,
}) => {
  const {
    selectedProjectSlug,
    projects,
    properties,
    centralMediaLibrary,
    activeReferral,
    myReferralToken,
    isStaffSession,
    portalView,
    setRoute,
    setFilter,
    openPropertyPage,
    notify,
  } = useTlcStore();

  const isStaff = isStaffSession && portalView === 'admin';

  const [fetchedProject, setFetchedProject] = useState<DirectoryProject | null>(null);
  const [fetchedCentralMedia, setFetchedCentralMedia] = useState<PropertyMediaItem[]>([]);
  const [fetchedUnits, setFetchedUnits] = useState<PropertyItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    let active = true;
    const slug = (selectedProjectSlug || '').trim();
    setNotFound(false);
    setFetchedProject(null);
    setFetchedUnits([]);
    setFetchedCentralMedia([]);

    if (!slug) {
      setLoading(false);
      setNotFound(true);
      return () => {
        active = false;
      };
    }

    const load = async () => {
      setLoading(true);
      const res = await tlcApi.getPublicProjectDetail(slug);
      if (!active) return;
      if (res.ok && res.data?.project) {
        setFetchedProject(res.data.project);
        setFetchedCentralMedia(res.data.centralMedia || []);
        setFetchedUnits(res.data.properties || []);
        setNotFound(false);
      } else {
        const local = projects.find(
          (p) =>
            p.id.toLowerCase() === slug.toLowerCase() ||
            p.officialName.toLowerCase().replace(/[^a-z0-9]+/g, '-') === slug.toLowerCase()
        );
        if (local) {
          setFetchedProject(local);
        } else {
          setFetchedProject(null);
          setNotFound(true);
        }
      }
      setLoading(false);
    };

    void load();
    return () => {
      active = false;
    };
  }, [selectedProjectSlug]);

  const project = useMemo(() => {
    if (fetchedProject) return fetchedProject;
    if (!selectedProjectSlug) return null;
    const needle = selectedProjectSlug.toLowerCase();
    return (
      projects.find(
        (p) =>
          p.id.toLowerCase() === needle ||
          p.officialName.toLowerCase().replace(/[^a-z0-9]+/g, '-') === needle
      ) ?? null
    );
  }, [fetchedProject, selectedProjectSlug, projects]);

  const effectiveMediaLibrary = useMemo(() => {
    const map = new Map<string, PropertyMediaItem>();
    for (const m of centralMediaLibrary) map.set(m.id, m);
    for (const m of fetchedCentralMedia) {
      if (!map.has(m.id)) map.set(m.id, m);
    }
    return Array.from(map.values());
  }, [centralMediaLibrary, fetchedCentralMedia]);

  const allUnits = useMemo(() => {
    if (!project) return [];
    if (!isStaff) return fetchedUnits;
    const map = new Map<string, PropertyItem>();
    const eligible = (p: PropertyItem) => !p.sourceMissingFromMasterSheet &&
      !isClosedOrArchived(p) && (isStaff || p.verificationStatus === VerificationStatus.VERIFIED);
    const directory = projects.some((p) => p.id === project.id) ? projects : [...projects, project];
    for (const u of fetchedUnits) if (eligible(u)) map.set(u.id, u);
    for (const p of properties) {
      if (!eligible(p)) continue;
      const matched = matchProjectForProperty(p, directory);
      if (matched?.id === project.id && !map.has(p.id)) map.set(p.id, p);
    }
    return Array.from(map.values());
  }, [project, fetchedUnits, properties, projects, isStaff]);

  if (loading && !project) {
    return (
      <div className="max-w-5xl mx-auto py-12 px-4 text-center space-y-3">
        <div className="w-8 h-8 rounded-full border-2 border-[#E96932] border-t-transparent animate-spin mx-auto" />
        <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
          Loading Pune project specifications and live verified inventory...
        </p>
      </div>
    );
  }

  if (!project || notFound) {
    return (
      <div className="max-w-2xl mx-auto my-8 rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-8 text-center space-y-4">
        <ShieldAlert className="w-8 h-8 text-[#E96932] mx-auto" />
        <h2 className="text-lg font-bold text-[#202629] dark:text-[#F5F5F2]">
          Project Not Found
        </h2>
        <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
          We could not locate this project in the authorized TLC Pune Project Directory.
        </p>
        <button
          type="button"
          onClick={() => setRoute('projects')}
          className="px-4 py-2 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold"
        >
          Browse All Pune Projects
        </button>
      </div>
    );
  }

  const media = resolveProjectPageMedia(project, effectiveMediaLibrary, isStaff);

  const leaseUnits = allUnits.filter((u) => isRentalTab(u.tab) && primaryAmountForProperty(u) > 0);
  const saleUnits = allUnits.filter((u) => !isRentalTab(u.tab) && primaryAmountForProperty(u) > 0);
  const verifiedCount = allUnits.filter((u) => u.verificationStatus === VerificationStatus.VERIFIED).length;
  const preLeasedCount = allUnits.filter((u) => u.tab === InventoryTab.PRE_LEASED).length;
  const leaseCount = allUnits.filter((u) => isRentalTab(u.tab)).length;
  const saleCount = allUnits.length - leaseCount - preLeasedCount;
  const carpets = allUnits.map((u) => u.carpetAreaSqFt).filter((c) => Number.isFinite(c) && c > 0);
  const builtUpAreas = allUnits.map((u) => u.builtUpAreaSqFt).filter((a): a is number => a != null && Number.isFinite(a) && a > 0);
  const leaseRatesBuiltUp = leaseUnits
    .map((u) => calculateRateForBasis(u, AreaRateBasis.BUILT_UP))
    .filter((r): r is number => r != null && Number.isFinite(r) && r > 0);
  const salePrices = saleUnits.map((u) => primaryAmountForProperty(u));

  const shareRefToken = myReferralToken || activeReferral?.refToken || undefined;
  const canonicalUrl = getCanonicalProjectUrl(project, shareRefToken);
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
    <div className="max-w-6xl mx-auto space-y-3 sm:space-y-5">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3">
        <button
          type="button"
          onClick={() => setRoute('projects')}
          className="inline-flex min-h-11 items-center gap-1.5 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] text-xs font-medium hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Project Directory</span>
        </button>

        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center">
          <button
            type="button"
            onClick={handleCopyCanonicalUrl}
            className="inline-flex min-h-11 items-center gap-1.5 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] text-xs font-medium hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
          >
            {copiedLink ? <Check className="w-3.5 h-3.5 text-[#16A34A]" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedLink ? 'Link Copied' : 'Copy Share Link'}</span>
          </button>
          <button
            type="button"
            onClick={() => onShareProject(project, verifiedCount)}
            className="inline-flex min-h-11 items-center gap-1.5 px-3.5 rounded-lg bg-[#157A3D] hover:bg-[#116631] text-white text-xs font-semibold"
          >
            <WhatsAppIcon className="w-3.5 h-3.5" />
            <span>Share on WhatsApp</span>
          </button>
        </div>
      </div>

      {/* Verified Partner Attribution Banner */}
      {activeReferral && (
        <div className="rounded-xl border-l-4 border border-[#E96932]/60 bg-[#FFF8F5] dark:bg-[#1E1917] px-4 py-4 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#E96932] text-[#121619] flex items-center justify-center shrink-0">
              <Award className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] uppercase tracking-wider font-bold text-[#B84514] dark:text-[#F48A5D]">
                  {activeReferral.roleLabel}
                </span>
                {activeReferral.reraNumber && (
                  <span className="font-mono-num text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                    · RERA {activeReferral.reraNumber}
                  </span>
                )}
              </div>
              <div className="font-bold text-sm text-[#202629] dark:text-[#F5F5F2] truncate">
                Shared by {activeReferral.name}
                {activeReferral.company ? ` · ${activeReferral.company}` : ''}
              </div>
            </div>
          </div>

          {activeReferral.contactSharingEnabled && activeReferral.phone && (
            <a
              href={`tel:+91${activeReferral.phone.replace(/\D/g, '').slice(-10)}`}
              className="inline-flex min-h-11 items-center gap-1.5 px-3 rounded-lg border border-[#E96932]/40 bg-white dark:bg-[#171C20] font-mono-num font-semibold"
            >
              <Phone className="w-3.5 h-3.5 text-[#E96932]" />
              <span>+91 {activeReferral.phone.replace(/\D/g, '').slice(-10)}</span>
            </a>
          )}
        </div>
      )}

      {/* Editorial 2-Column Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 sm:gap-5 items-start">
        <div className="min-w-0 lg:col-span-8 space-y-3 sm:space-y-5">
          {/* Project Masthead & Structured Telemetry */}
          <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] overflow-hidden">
            <div className="p-3.5 sm:p-5 space-y-2">
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#646D72] dark:text-[#9AA3A8]">
                <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                  {project.division}
                </span>
                <span>·</span>
                <span>{project.zone}</span>
                <span>·</span>
                <span>{project.locality}</span>
                {project.reraNumber && (
                  <>
                    <span>·</span>
                    <span>
                      MahaRERA: <strong className="font-mono-num">{project.reraNumber}</strong>
                    </span>
                  </>
                )}
              </div>

              {project.id === 'prj-cp-0197' && <p className="text-xs font-bold uppercase tracking-wide text-[#B84514] dark:text-[#F48A5D]">TLC Leasing Mandate</p>}
              <h1 className="text-2xl leading-tight sm:text-3xl font-bold tracking-tight break-words text-[#202629] dark:text-[#F5F5F2]">
                {project.officialName}
              </h1>
              <p className="text-xs text-[#646D72] dark:text-[#9AA3A8] flex flex-wrap items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-[#E96932] shrink-0" />
                <span>
                  {project.sublocality
                    ? `${project.sublocality}, ${project.locality}`
                    : project.locality}
                  {' · '}Developed by <strong>{project.developerName}</strong>
                </span>
              </p>
              <div className="flex flex-wrap gap-2 text-xs font-medium">
                {project.constructionStatus && <span className="rounded-md bg-[#F4F2EE] dark:bg-[#20272C] px-2.5 py-1.5">{project.constructionStatus}</span>}
                {project.expectedPossession && <span className="rounded-md border border-[#E6E3DD] dark:border-[#343D44] px-2.5 py-1.5">Possession: {project.expectedPossession}</span>}
              </div>
            </div>

            <div className="border-t border-[#ECE9E3] dark:border-[#252C32] bg-[#FFF5EF] dark:bg-[#28201C] grid grid-cols-2 sm:grid-cols-3 gap-px text-xs">
              <div className="min-w-0 border-t border-[#ECE9E3] dark:border-[#252C32] p-3 sm:p-4">
                <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">Verified listings</div>
                <div className="mt-0.5 text-lg font-bold font-mono-num text-[#202629] dark:text-[#F5F5F2]">
                  {verifiedCount}
                </div>
                <div className="text-[11px] text-[#15803D] dark:text-[#4ADE80]">
                  Subject to availability
                </div>
              </div>

              <div className="min-w-0 border-t border-[#ECE9E3] dark:border-[#252C32] p-3 sm:p-4">
                <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">Carpet Range</div>
                <div className="mt-0.5 text-sm font-bold font-mono-num text-[#202629] dark:text-[#F5F5F2]">
                  {carpets.length > 0
                    ? `${formatNumber(Math.min(...carpets))}–${formatNumber(Math.max(...carpets))} sq.ft`
                    : 'On Request'}
                </div>
              </div>

              <div className="min-w-0 border-t border-[#ECE9E3] dark:border-[#252C32] p-3 sm:p-4">
                <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">Built-up range</div>
                <div className="mt-0.5 text-sm font-bold font-mono-num break-words text-[#202629] dark:text-[#F5F5F2]">{builtUpAreas.length > 0 ? `${formatNumber(Math.min(...builtUpAreas))}–${formatNumber(Math.max(...builtUpAreas))} sq.ft` : 'On request'}</div>
              </div>
              <div className="min-w-0 border-t border-[#ECE9E3] dark:border-[#252C32] p-3 sm:p-4">
                <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                  Lease rate (Built-up)
                </div>
                <div className="mt-0.5 text-sm font-bold font-mono-num text-[#15803D] dark:text-[#4ADE80]">
                  {leaseRatesBuiltUp.length > 0
                    ? `₹${Math.round(Math.min(...leaseRatesBuiltUp))}–₹${Math.round(Math.max(...leaseRatesBuiltUp))}/sq.ft/mo`
                    : 'On request'}
                </div>
              </div>

              <div className="min-w-0 border-t border-[#ECE9E3] dark:border-[#252C32] p-3 sm:p-4">
                <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                  Asking sale range
                </div>
                <div className="mt-0.5 text-sm font-bold font-mono-num text-[#202629] dark:text-[#F5F5F2]">
                  {salePrices.length > 0
                    ? `${formatIndianCurrency(Math.min(...salePrices), false)}–${formatIndianCurrency(Math.max(...salePrices), false)}`
                    : 'On request'}
                </div>
              </div>
            </div>
          </section>

          <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3 sm:p-4 space-y-3">
            <div className="grid grid-cols-3 gap-2 text-center">
              {[{label:'For lease',count:leaseCount},{label:'For sale',count:saleCount},{label:'Pre-leased',count:preLeasedCount}].map((item) => (
                <div key={item.label} className="rounded-lg bg-[#F4F2EE] dark:bg-[#121619] p-2"><div className="font-bold text-lg">{item.count}</div><div className="text-xs">{item.label}</div></div>
              ))}
            </div>
            <p className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">{isStaff ? 'Active listings, including pending verification.' : 'Verified listings; availability subject to confirmation.'}</p>
            <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2">
              <a href="#tlc-project-units" className="inline-flex items-center justify-center min-h-11 px-3 rounded-lg bg-[#202629] dark:bg-[#F5F5F2] text-white dark:text-[#121619] text-xs font-semibold">View properties</a>
              <a href="#tlc-project-enquiry" className="inline-flex items-center justify-center min-h-11 px-3 rounded-lg bg-[#E96932] text-[#121619] text-xs font-semibold">Enquire / site visit</a>
              <a href={mapsUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 min-h-11 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-semibold"><MapPin className="w-4 h-4"/> Location</a>
              <a href={`https://wa.me/919766880099?text=${encodeURIComponent(`Hi TLC, please share the brochure for ${project.officialName} (${project.locality}).\n${canonicalUrl}`)}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 min-h-11 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-semibold"><WhatsAppIcon className="w-4 h-4"/> Request brochure</a>
            </div>
          </section>
          {/* Centralized Project & Tower Gallery with Lightbox */}
          <ArchitecturalMediaShowcase
            mode="project"
            title={project.officialName}
            subtitle={`${project.locality}, Pune`}
            projectGallery={media.projectGallery}
            towerGalleries={media.towerGalleries}
            aspectClassName="aspect-[4/3] sm:aspect-[16/9]"
          />

          {/* Structured Building Specifications */}
          <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3.5 sm:p-5 space-y-3">
            <h2 className="text-base sm:text-sm font-bold flex items-center gap-1.5 text-[#202629] dark:text-[#F5F5F2]">
              <Building2 className="w-4 h-4 text-[#E96932]" />
              <span>Building Specifications &amp; Campus Profile</span>
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 sm:gap-3 text-xs">
              <div className="min-w-0 p-2.5 sm:p-3 rounded-lg border border-[#ECE9E3] dark:border-[#252C32] bg-[#FAF9F6] dark:bg-[#121619] break-words">
                <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">Developer</div>
                <div className="mt-0.5 font-semibold">{project.developerName}</div>
              </div>
              <div className="min-w-0 p-2.5 sm:p-3 rounded-lg border border-[#ECE9E3] dark:border-[#252C32] bg-[#FAF9F6] dark:bg-[#121619] break-words">
                <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">Asset Subtype</div>
                <div className="mt-0.5 font-semibold">{project.subcategory || project.category}</div>
              </div>
              <div className="min-w-0 p-2.5 sm:p-3 rounded-lg border border-[#ECE9E3] dark:border-[#252C32] bg-[#FAF9F6] dark:bg-[#121619] break-words">
                <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">Construction Status</div>
                <div className="mt-0.5 font-semibold">{project.constructionStatus}</div>
              </div>
              {project.expectedPossession && (
                <div className="min-w-0 p-2.5 sm:p-3 rounded-lg border border-[#ECE9E3] dark:border-[#252C32] bg-[#FAF9F6] dark:bg-[#121619] break-words">
                  <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">Possession</div>
                  <div className="mt-0.5 font-semibold">{project.expectedPossession}</div>
                </div>
              )}
              {project.totalFloors != null && project.totalFloors > 0 && (
                <div className="min-w-0 p-2.5 sm:p-3 rounded-lg border border-[#ECE9E3] dark:border-[#252C32] bg-[#FAF9F6] dark:bg-[#121619] break-words">
                  <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">Total Floors</div>
                  <div className="mt-0.5 font-mono-num font-semibold">{project.totalFloors}</div>
                </div>
              )}
              {project.areaRange && <div className="min-w-0 p-2.5 sm:p-3 rounded-lg border border-[#ECE9E3] dark:border-[#252C32] bg-[#FAF9F6] dark:bg-[#121619] break-words"><div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">Recorded project area range</div><div className="mt-0.5 font-semibold">{project.areaRange}</div></div>}
              {project.configurationsSummary && (
                <div className="min-w-0 p-2.5 sm:p-3 rounded-lg border border-[#ECE9E3] dark:border-[#252C32] bg-[#FAF9F6] dark:bg-[#121619] break-words">
                  <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">Configurations</div>
                  <div className="mt-0.5 font-semibold">{project.configurationsSummary}</div>
                </div>
              )}
            </div>
          </section>

          {/* Filterable & Sortable Available Unit Matrix */}
          <div id="tlc-project-units" className="scroll-mt-24">
          <ProjectUnitMatrix
            project={project}
            units={allUnits}
            isStaff={isStaff}
            onQuickViewUnit={onOpenProperty}
            onOpenUnitPage={(u) => openPropertyPage(u)}
            onOpenInExplorer={() => {
              setFilter((f) => ({ ...f, query: project.officialName }));
              setRoute('explore');
            }}
          />
          </div>
        </div>

        {/* Sticky Right Enquiry & Site-Visit Column */}
        <div id="tlc-project-enquiry" className="min-w-0 lg:col-span-4 lg:sticky lg:top-20 space-y-3 scroll-mt-24">
          {String(project.constructionStatus) === 'Sold Out' && (
            <div className="rounded-xl border border-[#E96932]/40 bg-[#FFF1EB] dark:bg-[#2B201B] p-3 text-xs text-[#9A3412] dark:text-[#FDBA74]">
              <div className="font-semibold">Sold Out by Developer</div>
              <p className="mt-0.5 text-[11px]">Enquire with TLC for verified resale and leasing opportunities in this building.</p>
            </div>
          )}
          <StickyEnquiryBookingRail
            mode="project"
            project={project}
            eligibleProjectUnits={fetchedUnits}
            sticky={false}
            onShareWhatsApp={() => onShareProject(project, verifiedCount)}
            mapsUrl={mapsUrl}
            canonicalUrl={canonicalUrl}
          />
          <p className="px-2 pb-16 lg:pb-0 text-[11px] text-center text-[#646D72] dark:text-[#9AA3A8]">Visit timing and property availability are subject to confirmation.</p>
        </div>
      </div>
    </div>
  );
};
