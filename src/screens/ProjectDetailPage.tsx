import React, { Suspense, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Award,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  Compass,
  Copy,
  ExternalLink,
  Layers,
  MapPin,
  Phone,
  Printer,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import {
  DirectoryProject,
  PropertyItem,
  PropertyMediaItem,
} from '../types/tlc';
import { tlcApi } from '../lib/apiClient';
import { resolveProjectPageMedia } from '../utils/projectMedia';
import {
  computeProjectPublicTelemetry,
  getProjectMapPreviewInfo,
  matchPublicProjectProperties,
  resolvePublicProjectRouting,
  sanitizePublicDeveloperName,
  sanitizePublicReraNumber,
  validateProjectAreaRange,
} from '../utils/projectDirectoryClassifier';
import { getCanonicalProjectUrl } from '../utils/whatsapp';
import { buildProjectSeoPath, buildSingleProjectSeoSlug, slugifySeoToken } from '../utils/seoUrls';
import { useTlcStore } from '../store/useTlcStore';
import { UserRole } from '../types/tlc';
import { isInternalStaffRole } from '../utils/permissions';
import { WhatsAppIcon } from '../components/WhatsAppIcon';
import { DeveloperInviteModal, type DeveloperInviteProjectRef } from '../components/DeveloperInviteModal';
import { ArchitecturalMediaShowcase } from '../components/ArchitecturalMediaShowcase';
import { getProjectFallbackUrl } from '../lib/fallbackMedia';
import {
  ProjectTransactionTab,
  ProjectUnitMatrix,
} from '../components/ProjectUnitMatrix';
import { StickyEnquiryBookingRail } from '../components/StickyEnquiryBookingRail';
import { BrochurePreviewCarousel } from '../components/BrochurePreviewCarousel';
import {
  ProjectUnitAvailabilityTable,
  type PublicAvailableProjectUnit,
} from '../components/ProjectUnitAvailabilityTable';
import { ProjectLiveInventorySection } from '../components/ProjectLiveInventorySection';
import { slugifyDeveloperName } from '../utils/developerPortfolios';
import { MarketingCopyPackModal } from '../components/MarketingCopyPackModal';
import { buildProjectMarketingPack } from '../utils/marketingCopyPack';
import { applyPageSeoMeta, buildVaultSafeProjectJsonLd } from '../utils/seoMeta';

const LazyProjectFourTabEditDrawer = React.lazy(
  () => import('../components/ProjectFourTabEditDrawer')
);

type PublicRoutingMeta = {
  mode?: 'tlc-sold-out' | 'tlc-sourcing-assigned' | 'tlc-desk-fallback';
  deskName?: string;
  coordinatorLabel?: string;
};

type FetchedPublicProject = DirectoryProject & {
  publicRouting?: PublicRoutingMeta;
};

interface ProjectDetailPageProps {
  onShareProject: (project: DirectoryProject, verifiedUnitsCount: number) => void;
  onOpenProperty?: (property: PropertyItem) => void;
}

export const ProjectDetailPage: React.FC<ProjectDetailPageProps> = ({
  onShareProject,
}) => {
  const {
    isAuthenticated,
    activeAccount,
    selectedProjectSlug,
    projects,
    developers,
    properties,
    centralMediaLibrary,
    activeReferral,
    myReferralToken,
    setRoute,
    setFilter,
    openPropertyPage,
    upsertProject,
    startUploadProperty,
    notify,
  } = useTlcStore();

  const [fetchedProject, setFetchedProject] = useState<FetchedPublicProject | null>(null);
  const [fetchedCentralMedia, setFetchedCentralMedia] = useState<PropertyMediaItem[]>([]);
  const [fetchedUnits, setFetchedUnits] = useState<PropertyItem[]>([]);
  const [loadedFromServer, setLoadedFromServer] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [inviteProject, setInviteProject] = useState<DeveloperInviteProjectRef | null>(null);
  const [editDrawerOpen, setEditDrawerOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [activeTxTab, setActiveTxTab] = useState<ProjectTransactionTab | undefined>(undefined);
  const [marketingModalOpen, setMarketingModalOpen] = useState(false);

  useEffect(() => {
    let active = true;
    const slug = (selectedProjectSlug || '').trim();
    setNotFound(false);
    setFetchedProject(null);
    setFetchedUnits([]);
    setFetchedCentralMedia([]);
    setLoadedFromServer(false);
    setActiveTxTab(undefined);

    if (!slug) {
      setLoading(false);
      setNotFound(true);
      return () => {
        active = false;
      };
    }

    const findLocalProject = (needle: string) => {
      const lower = needle.toLowerCase();
      const token = slugifySeoToken(lower, 96);
      return (
        projects.find(
          (p) =>
            p.id.toLowerCase() === lower ||
            buildSingleProjectSeoSlug(p) === token ||
            (p.canonicalSlug && slugifySeoToken(p.canonicalSlug, 96) === token) ||
            slugifySeoToken(p.officialName, 96) === token
        ) ?? null
      );
    };

    const load = async () => {
      setLoading(true);
      const localCandidate = findLocalProject(slug);
      const apiIdentifier = localCandidate ? localCandidate.id : slug;
      const res = await tlcApi.getPublicProjectDetail(apiIdentifier);
      if (!active) return;
      if (res.ok && res.data?.project) {
        setFetchedProject(res.data.project);
        setFetchedCentralMedia(res.data.centralMedia || []);
        setFetchedUnits(res.data.properties || []);
        setLoadedFromServer(true);
        setNotFound(false);
      } else {
        const local = localCandidate ?? findLocalProject(slug);
        if (local) {
          setFetchedProject(local);
          setLoadedFromServer(false);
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
    const lower = selectedProjectSlug.toLowerCase();
    const token = slugifySeoToken(lower, 96);
    return (
      projects.find(
        (p) =>
          p.id.toLowerCase() === lower ||
          buildSingleProjectSeoSlug(p) === token ||
          (p.canonicalSlug && slugifySeoToken(p.canonicalSlug, 96) === token) ||
          slugifySeoToken(p.officialName, 96) === token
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

  // Pure public verified units (never leaks unverified/staff drafts on public views)
  const allUnits = useMemo(() => {
    if (!project) return [];
    if (loadedFromServer) return fetchedUnits;
    const commercialDirectory = projects.filter((p) => p.division === 'Commercial');
    const directory = commercialDirectory.some((p) => p.id === project.id)
      ? commercialDirectory
      : [...commercialDirectory, project];
    return matchPublicProjectProperties(project, properties, directory, false);
  }, [project, loadedFromServer, fetchedUnits, properties, projects]);

  const rollupSourceProperties = useMemo(() => {
    const map = new Map<string, (typeof properties)[number]>();
    for (const u of allUnits) {
      if (u?.id) map.set(u.id, u);
    }
    for (const p of properties) {
      if (p?.id && !map.has(p.id)) map.set(p.id, p);
    }
    return Array.from(map.values());
  }, [allUnits, properties]);

  const [masterUnits, setMasterUnits] = useState<PublicAvailableProjectUnit[]>([]);
  useEffect(() => {
    if (!project?.id || typeof window === 'undefined' || typeof fetch !== 'function') {
      setMasterUnits([]);
      return;
    }
    let active = true;
    fetch(`/api/projects/${encodeURIComponent(project.id)}/units`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data || !Array.isArray(data.units)) return;
        setMasterUnits(data.units);
      })
      .catch(() => {
        if (active) setMasterUnits([]);
      });
    return () => {
      active = false;
    };
  }, [project?.id]);

  // Dynamic SEO & Schema.org structured metadata for canonical project pages
  useEffect(() => {
    if (!project || typeof document === 'undefined') return;

    const safeDev = sanitizePublicDeveloperName(project.developerName);
    const pageTitle = `${project.officialName}, ${project.locality}, Pune | The Leasing Company`;
    const pageDesc = [
      project.officialName,
      safeDev ? `by ${safeDev}` : '',
      `${project.locality}, Pune`,
      project.constructionStatus,
      `${allUnits.length} verified commercial listing${allUnits.length === 1 ? '' : 's'}`,
    ]
      .filter(Boolean)
      .join(' · ');

    const canonicalPath = buildProjectSeoPath(project);
    if (typeof window !== 'undefined' && window.location.pathname !== canonicalPath) {
      try {
        window.history.replaceState(
          window.history.state,
          '',
          `${canonicalPath}${window.location.search}${window.location.hash}`
        );
      } catch {
        // Ignore restricted history contexts
      }
    }
    const canonicalHref = getCanonicalProjectUrl(project);
    const safeRera = sanitizePublicReraNumber(project.reraNumber);
    const coverImg =
      (project as { coverImageUrl?: string | null; heroImage?: string | null }).coverImageUrl ||
      (project as { coverImageUrl?: string | null; heroImage?: string | null }).heroImage ||
      null;

    return applyPageSeoMeta({
      title: pageTitle,
      description: pageDesc,
      canonicalUrl: canonicalHref,
      ogImage: coverImg && /^https:\/\//i.test(coverImg) ? coverImg : undefined,
      noindex: false,
      jsonLd: buildVaultSafeProjectJsonLd({
        name: project.officialName,
        locality: project.locality,
        url: canonicalHref,
        description: pageDesc,
        developerName: safeDev || null,
        reraNumber: safeRera || null,
        imageUrl: coverImg,
      }),
    });
  }, [project?.id, project?.officialName, project?.locality, project?.developerName, project?.constructionStatus, allUnits.length]);

  // Honor hash deep links when navigating directly to #tlc-project-units or #tlc-project-enquiry
  useEffect(() => {
    if (loading || !project || typeof window === 'undefined') return;
    const hash = window.location.hash.replace('#', '');
    if (hash === 'tlc-project-units' || hash === 'tlc-project-enquiry') {
      const target = document.getElementById(hash);
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  }, [loading, project?.id]);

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
        <h1 className="text-lg font-bold text-[#202629] dark:text-[#F5F5F2]">
          Project Not Found
        </h1>
        <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
          We could not locate this project in the authorized TLC Pune Commercial Project Directory.
        </p>
        <button
          type="button"
          onClick={() => setRoute('projects')}
          className="min-h-11 px-4 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold"
        >
          Browse Commercial Projects
        </button>
      </div>
    );
  }

  const media = resolveProjectPageMedia(project, effectiveMediaLibrary, false);
  const safeDeveloperName = sanitizePublicDeveloperName(project.developerName);
  const developerSlug = safeDeveloperName ? slugifyDeveloperName(safeDeveloperName) : '';
  const safeReraNumber = sanitizePublicReraNumber(project.reraNumber);
  const validatedAreaFallback = validateProjectAreaRange(project.areaRange);
  const mapPreview = getProjectMapPreviewInfo(project);
  const telemetry = computeProjectPublicTelemetry(project, allUnits);
  const publicRouting = resolvePublicProjectRouting(project);

  const matchedDeveloper = safeDeveloperName
    ? developers.find(
        (d) =>
          (project.developerId && d.id === project.developerId) ||
          d.name.trim().toLowerCase() === safeDeveloperName.toLowerCase()
      ) ?? null
    : null;

  const shareRefToken = myReferralToken || activeReferral?.refToken || undefined;
  const canonicalUrl = getCanonicalProjectUrl(project, shareRefToken);
  const mapsUrl = mapPreview.mapsUrl;
  const isSoldOut = publicRouting.isSoldOut;
  const contactPhoneDigits =
    activeReferral?.contactSharingEnabled && activeReferral.phone
      ? activeReferral.phone.replace(/\D/g, '').slice(-10)
      : '';
  const callHref =
    contactPhoneDigits.length === 10 ? `tel:+91${contactPhoneDigits}` : 'tel:+919766880099';
  const projectWhatsAppUrl = `https://wa.me/919766880099?text=${encodeURIComponent(
    `Hi TLC, I am interested in ${project.officialName} (${mapPreview.localityLabel}).\n${canonicalUrl}`
  )}`;

  const derivedTowers = Array.from(
    new Set([
      ...(project.towers ?? []).map((t) => t.trim()).filter(Boolean),
      ...Object.keys(media.towerGalleries),
      ...allUnits.map((u) => (u.towerName || '').trim()).filter(Boolean),
    ])
  );

  const infrastructureSpecs: Array<{ label: string; value: string }> = [
    { label: 'Floor Plate', value: project.floorPlateDetails || '' },
    { label: 'Parking Ratio', value: project.parkingRatioDetails || '' },
    { label: 'Visitor Parking', value: project.visitorParkingDetails || '' },
    { label: 'Power Backup', value: project.powerBackupDetails || '' },
    { label: 'Water & STP', value: project.waterStpDetails || '' },
    { label: 'Lifts & Vertical Transit', value: project.liftDetails || '' },
    { label: 'HVAC System', value: project.hvacDetails || '' },
  ].filter((item) => item.value.trim().length > 0);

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

  const scrollToSection = (id: string, tx?: ProjectTransactionTab) => {
    if (tx) setActiveTxTab(tx);
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const isVerifiedBadgeVisible =
    project.verificationStatus === 'Developer Verified' ||
    project.verificationStatus === 'Portal Listed';

  const isStaffAdmin = Boolean(
    isAuthenticated &&
      activeAccount &&
      isInternalStaffRole(activeAccount.role) &&
      activeAccount.role !== UserRole.READ_ONLY
  );
  const isAssignedDevRep = Boolean(
    isAuthenticated &&
      activeAccount?.role === UserRole.DEVELOPER &&
      Array.isArray(project.authorizedAccountIds) &&
      project.authorizedAccountIds.includes(activeAccount.id)
  );
  const canManageThisProject = isStaffAdmin || isAssignedDevRep;

  const handleAddUnitForProject = () => {
    try {
      window.sessionStorage.setItem('tlc_prefill_project_id', project.id);
    } catch {
      /* ignore */
    }
    startUploadProperty(null);
  };

  return (
    <div className="max-w-6xl mx-auto space-y-4 sm:space-y-5 pb-24 lg:pb-0">
      {/* Branded Print / PDF Brochure Masthead (Q024) */}
      <div className="hidden print:flex items-center justify-between border-b-2 border-[#E96932] pb-3 mb-2 text-xs">
        <div>
          <div className="text-base font-bold text-[#202629]">The Leasing Company</div>
          <div className="text-[#525A5F]">Commercial Project Brochure · Pune · +91 9766880099</div>
        </div>
        <div className="text-right">
          <div className="font-bold text-[#202629]">{project.officialName}</div>
          <div className="text-[11px] text-[#525A5F] break-all">{canonicalUrl}</div>
        </div>
      </div>

      {/* Floating Contextual Admin & Scoped Builder Rep Bar */}
      {canManageThisProject && (
        <div
          data-project-contextual-admin-bar="true"
          className="sticky top-2 z-30 rounded-xl border border-[#202629]/20 dark:border-[#3A444C] bg-[#202629] text-white px-3 py-2 shadow-lg flex flex-wrap items-center justify-between gap-2 text-xs print:hidden"
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="px-2 py-0.5 rounded bg-[#E96932] text-white text-[10px] font-bold uppercase tracking-wider shrink-0">
              {isStaffAdmin ? 'TLC Admin' : 'Builder Rep'}
            </span>
            <span className="font-semibold truncate text-white/90">{project.officialName}</span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 relative">
            <button
              type="button"
              onClick={() => setEditDrawerOpen(true)}
              className="h-9 px-3 rounded-lg bg-white text-[#202629] font-bold hover:bg-[#F4F2EE] whitespace-nowrap"
            >
              ✏️ Edit Project
            </button>
            {isStaffAdmin && (
              <button
                type="button"
                aria-label="Invite Developer Rep"
                onClick={() =>
                  setInviteProject({
                    id: project.id,
                    officialName: project.officialName,
                    locality: project.locality,
                    developerName: project.developerName,
                  })
                }
                className="h-9 px-3 rounded-lg bg-[#157A3D] hover:bg-[#116631] text-white font-bold whitespace-nowrap"
              >
                👤 Invite Rep
              </button>
            )}
            <button
              type="button"
              onClick={handleAddUnitForProject}
              className="h-9 px-3 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-white font-bold whitespace-nowrap"
            >
              + Add Unit
            </button>
            <button
              type="button"
              aria-label="More project actions"
              onClick={() => setMoreMenuOpen((v) => !v)}
              className="h-9 px-2.5 rounded-lg border border-white/25 hover:bg-white/10 font-bold"
            >
              ⋯ More
            </button>

            {moreMenuOpen && (
              <div className="absolute right-0 top-11 z-40 w-48 rounded-xl border border-[#E6E3DD] dark:border-[#2F373D] bg-white dark:bg-[#171C20] text-[#202629] dark:text-[#F5F5F2] shadow-xl py-1 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    void handleCopyCanonicalUrl();
                  }}
                  className="w-full px-3 py-2 text-left hover:bg-[#F4F2EE] dark:hover:bg-[#222A30] font-medium"
                >
                  Copy Canonical Link
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    window.print();
                  }}
                  className="w-full px-3 py-2 text-left hover:bg-[#F4F2EE] dark:hover:bg-[#222A30] font-medium"
                >
                  Print / Save PDF Brochure
                </button>
                {isStaffAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      setEditDrawerOpen(true);
                    }}
                    className="w-full px-3 py-2 text-left hover:bg-[#F4F2EE] dark:hover:bg-[#222A30] font-semibold text-[#E96932]"
                  >
                    Visibility &amp; Merge Duplicate…
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3 print:hidden">
        <button
          type="button"
          onClick={() => setRoute('projects')}
          className="inline-flex min-h-11 items-center gap-1.5 px-3.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] text-xs font-semibold text-[#202629] dark:text-[#F5F5F2] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] whitespace-nowrap"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Back to Projects</span>
        </button>

        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center">
          <button
            type="button"
            onClick={handleCopyCanonicalUrl}
            className="inline-flex min-h-11 items-center justify-center gap-1.5 px-3.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] text-xs font-semibold text-[#202629] dark:text-[#F5F5F2] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] whitespace-nowrap"
          >
            {copiedLink ? (
              <Check className="w-3.5 h-3.5 text-[#16A34A]" aria-hidden="true" />
            ) : (
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>{copiedLink ? 'Link Copied' : 'Copy Project Link'}</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex min-h-11 items-center justify-center gap-1.5 px-3.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] text-xs font-semibold text-[#202629] dark:text-[#F5F5F2] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Print / Brochure</span>
          </button>
          <button
            type="button"
            onClick={() => setMarketingModalOpen(true)}
            className="inline-flex min-h-11 items-center justify-center gap-1.5 px-3.5 rounded-lg bg-[#0F1115] hover:bg-[#1A1E26] border border-[#D4AF37]/50 text-[#D4AF37] text-xs font-semibold whitespace-nowrap cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Marketing Pack</span>
          </button>
          <button
            type="button"
            onClick={() => onShareProject(project, telemetry.verifiedCount)}
            className="inline-flex min-h-11 items-center justify-center gap-1.5 px-4 rounded-lg bg-[#157A3D] hover:bg-[#116631] text-white text-xs font-semibold whitespace-nowrap"
          >
            <WhatsAppIcon className="w-3.5 h-3.5" />
            <span>Share on WhatsApp</span>
          </button>
        </div>
      </div>

      {/* Invite Developer & 4-Tab Project Edit Drawers */}
      <DeveloperInviteModal project={inviteProject} onClose={() => setInviteProject(null)} />
      <MarketingCopyPackModal
        open={marketingModalOpen}
        title={project.officialName}
        pack={buildProjectMarketingPack({
          id: project.id,
          officialName: project.officialName,
          locality: project.locality,
          developerName: safeDeveloperName,
          category: project.category,
          subcategory: project.subcategory,
          constructionStatus: project.constructionStatus,
          reraNumber: safeReraNumber,
          description: (project as { description?: string | null }).description ?? null,
          canonicalUrl,
        })}
        onClose={() => setMarketingModalOpen(false)}
      />
      {editDrawerOpen && (
        <Suspense fallback={null}>
          <LazyProjectFourTabEditDrawer
            project={project}
            isCreateMode={false}
            isStaff={isStaffAdmin}
            isSuperAdmin={activeAccount?.role === UserRole.SUPER_ADMIN}
            isDeveloperRep={!isStaffAdmin && isAssignedDevRep}
            allProjects={projects}
            existingMedia={effectiveMediaLibrary.filter((m) => m.projectId === project.id)}
            onClose={() => setEditDrawerOpen(false)}
            onSaved={(saved) => {
              upsertProject(saved);
              setFetchedProject((prev) => (prev ? { ...prev, ...saved } : saved));
              setEditDrawerOpen(false);
              notify(`Saved updates for ${saved.officialName}`, 'success');
            }}
            onOpenInviteRep={(proj) =>
              setInviteProject({
                id: proj.id,
                officialName: proj.officialName,
                locality: proj.locality,
                developerName: proj.developerName,
              })
            }
          />
        </Suspense>
      )}
      {/* Verified Partner Attribution Banner */}
      {activeReferral && (
        <div className="rounded-xl border border-[#E96932]/50 bg-[#FFF8F5] dark:bg-[#1E1917] px-4 py-4 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#E96932] text-[#121619] flex items-center justify-center shrink-0">
              <Award className="w-4 h-4" aria-hidden="true" />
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
              <Phone className="w-3.5 h-3.5 text-[#E96932]" aria-hidden="true" />
              <span>+91 {activeReferral.phone.replace(/\D/g, '').slice(-10)}</span>
            </a>
          )}
        </div>
      )}

      {/* Main 2-Column Editorial Detail Stage */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-start">
        <div className="min-w-0 lg:col-span-8 space-y-4 sm:space-y-5">
          {/* Masthead & Live Calculated Telemetry */}
          <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] overflow-hidden">
            <div className="p-4 sm:p-6 space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#646D72] dark:text-[#9AA3A8]">
                {isVerifiedBadgeVisible && (
                  <span className="inline-flex items-center gap-1 font-semibold text-[#15803D] dark:text-[#4ADE80]">
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>
                      {project.verificationStatus === 'Developer Verified'
                        ? 'Developer Verified'
                        : 'TLC Verified Directory'}
                    </span>
                  </span>
                )}
                {isVerifiedBadgeVisible && <span>·</span>}
                <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                  {project.division}
                </span>
                {project.zone && (
                  <>
                    <span>·</span>
                    <span>{project.zone}</span>
                  </>
                )}
                {safeReraNumber && (
                  <>
                    <span>·</span>
                    <span>
                      MahaRERA:{' '}
                      <strong className="font-mono-num text-[#202629] dark:text-[#F5F5F2]">
                        {safeReraNumber}
                      </strong>
                    </span>
                  </>
                )}
              </div>

              {project.id === 'prj-cp-0197' && (
                <p className="text-xs font-bold uppercase tracking-wide text-[#B84514] dark:text-[#F48A5D]">
                  TLC Leasing Mandate
                </p>
              )}

              <h1 className="text-2xl sm:text-3xl font-bold leading-tight tracking-tight break-words text-[#202629] dark:text-[#F5F5F2]">
                {project.officialName}
              </h1>

              <p className="text-xs sm:text-sm text-[#646D72] dark:text-[#9AA3A8] flex items-start gap-1.5">
                <MapPin className="w-4 h-4 text-[#E96932] shrink-0 mt-0.5" aria-hidden="true" />
                <span className="min-w-0">
                  {mapPreview.localityLabel}
                  {safeDeveloperName ? (
                    <>
                      {' · '}Developed by{' '}
                      {developerSlug ? (
                        <a
                          href={`/developers/${encodeURIComponent(developerSlug)}`}
                          className="font-bold text-[#202629] dark:text-[#F5F5F2] hover:text-[#E96932] dark:hover:text-[#D4AF37] underline-offset-2 hover:underline"
                        >
                          {safeDeveloperName}
                        </a>
                      ) : (
                        <strong className="text-[#202629] dark:text-[#F5F5F2]">
                          {safeDeveloperName}
                        </strong>
                      )}
                    </>
                  ) : null}
                </span>
              </p>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-1 text-xs text-[#444D52] dark:text-[#C5CDD2]">
                {project.constructionStatus && (
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[#202629] dark:text-[#F5F5F2]">
                    <Building2 className="w-3.5 h-3.5 text-[#E96932]" aria-hidden="true" />
                    <span>{project.constructionStatus}</span>
                  </span>
                )}
                {project.expectedPossession && (
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-[#737C82]" aria-hidden="true" />
                    <span>Possession: {project.expectedPossession}</span>
                  </span>
                )}
                {project.subcategory && (
                  <span className="inline-flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-[#737C82]" aria-hidden="true" />
                    <span>{project.subcategory}</span>
                  </span>
                )}
              </div>
            </div>

            {/* Live Calculated Market Range Strip */}
            <div className="border-t border-[#ECE9E3] dark:border-[#252C32] bg-[#FAF8F4] dark:bg-[#14191D] grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 divide-x divide-[#ECE9E3] dark:divide-[#252C32] text-xs">
              <div className="p-3.5 sm:p-4">
                <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                  Live Availability
                </div>
                <div className="mt-1 text-base sm:text-lg font-bold font-mono-num text-[#202629] dark:text-[#F5F5F2]">
                  {telemetry.totalUnits} Unit{telemetry.totalUnits === 1 ? '' : 's'}
                </div>
                <div className="text-[11px] text-[#15803D] dark:text-[#4ADE80]">
                  {telemetry.verifiedCount} verified
                </div>
              </div>

              <div className="p-3.5 sm:p-4">
                <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                  {telemetry.totalUnits > 0 ? 'Available Area Range' : 'Area Profile'}
                </div>
                <div className="mt-1 text-sm font-bold font-mono-num text-[#202629] dark:text-[#F5F5F2] break-words">
                  {telemetry.displayAreaRangeText || validatedAreaFallback || 'Available on enquiry'}
                </div>
                {telemetry.builtUpRangeText && (
                  <div className="text-[11px] font-mono-num text-[#646D72] dark:text-[#9AA3A8]">
                    {telemetry.builtUpRangeText}
                  </div>
                )}
              </div>

              <div className="p-3.5 sm:p-4">
                <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                  Lease Rate (Built-up)
                </div>
                <div className="mt-1 text-sm font-bold font-mono-num text-[#15803D] dark:text-[#4ADE80] break-words">
                  {telemetry.leaseCarpetRateRangeText ??
                    (telemetry.leaseCount > 0 ? 'Via TLC Desk' : '—')}
                </div>
              </div>

              <div className="p-3.5 sm:p-4">
                <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                  {telemetry.preLeasedCount > 0 && telemetry.yieldRangeText
                    ? 'Asking Sale & Yield'
                    : 'Asking Sale Range'}
                </div>
                <div className="mt-1 text-sm font-bold font-mono-num text-[#202629] dark:text-[#F5F5F2] break-words">
                  {telemetry.salePriceRangeText ??
                    (telemetry.saleCount + telemetry.preLeasedCount > 0 ? 'Via TLC Desk' : '—')}
                </div>
                {telemetry.preLeasedCount > 0 && telemetry.yieldRangeText && (
                  <div className="text-[11px] font-mono-num font-semibold text-[#15803D] dark:text-[#4ADE80]">
                    Yield {telemetry.yieldRangeText}
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Separated Transaction Inventory Snapshot & Action Bar */}
          <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 space-y-3">
            <div className="grid grid-cols-3 gap-2.5 text-center">
              {(
                [
                  { label: 'For Lease', tx: 'Lease' as const, count: telemetry.leaseCount },
                  { label: 'For Sale', tx: 'Sale' as const, count: telemetry.saleCount },
                  { label: 'Pre-Leased', tx: 'Pre-Leased' as const, count: telemetry.preLeasedCount },
                ] as const
              ).map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => scrollToSection('tlc-project-units', item.tx)}
                  className="rounded-lg border border-[#ECE9E3] dark:border-[#252C32] bg-[#FAF9F6] dark:bg-[#121619] hover:border-[#E96932] p-2.5 transition-colors text-center min-h-11"
                >
                  <div className="font-mono-num font-bold text-lg text-[#202629] dark:text-[#F5F5F2]">
                    {item.count}
                  </div>
                  <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                    {item.label}
                  </div>
                </button>
              ))}
            </div>

            {telemetry.totalUnits === 0 && (
              <div className="rounded-lg border border-[#E96932]/35 bg-[#FFF8F5] dark:bg-[#231B17] p-3.5 text-xs space-y-1">
                <div className="font-bold text-[#B84514] dark:text-[#F48A5D]">
                  No Live Public Units Listed Right Now
                </div>
                <p className="text-[#444D52] dark:text-[#C5CDD2] leading-relaxed">
                  {isSoldOut
                    ? 'Developer primary stock is sold out. Submit a requirement below and The Leasing Company will source verified resale, sublease, and pre-leased options in this landmark.'
                    : 'This commercial building is verified in our Pune directory. Submit an inventory request or schedule a site visit and TLC will share matched floor availability directly.'}
                </p>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              {telemetry.totalUnits > 0 ? (
                <button
                  type="button"
                  onClick={() => scrollToSection('tlc-project-units')}
                  className="min-h-11 px-4 rounded-lg bg-[#E96932] hover:bg-[#D95C25] text-[#121619] text-xs font-semibold transition-colors whitespace-nowrap"
                >
                  View {telemetry.totalUnits} {telemetry.totalUnits === 1 ? 'Property' : 'Properties'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => scrollToSection('tlc-project-enquiry')}
                  className="min-h-11 px-4 rounded-lg bg-[#E96932] hover:bg-[#D95C25] text-[#121619] text-xs font-semibold transition-colors whitespace-nowrap"
                >
                  Request Inventory
                </button>
              )}
              <button
                type="button"
                onClick={() => scrollToSection('tlc-project-enquiry')}
                className="min-h-11 px-4 rounded-lg bg-[#202629] dark:bg-[#F5F5F2] text-white dark:text-[#121619] text-xs font-semibold hover:opacity-90 whitespace-nowrap"
              >
                Schedule Site Visit
              </button>
              <button
                type="button"
                onClick={() => onShareProject(project, telemetry.verifiedCount)}
                className="min-h-11 px-3.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-semibold text-[#202629] dark:text-[#F5F5F2] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] whitespace-nowrap"
              >
                Share Project
              </button>
              <a
                href={mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 min-h-11 px-3.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-semibold text-[#202629] dark:text-[#F5F5F2] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] whitespace-nowrap"
              >
                <MapPin className="w-3.5 h-3.5 text-[#E96932]" aria-hidden="true" />
                <span>Google Maps</span>
              </a>
            </div>
          </section>

          {/* Approved Project & Tower Media Gallery Only */}
          <ArchitecturalMediaShowcase
            mode="project"
            title={project.officialName}
            subtitle={`${project.locality}, Pune`}
            projectGallery={media.projectGallery}
            towerGalleries={media.towerGalleries}
            aspectClassName="aspect-[4/3] sm:aspect-[16/9]"
            fallbackUrl={getProjectFallbackUrl(project)}
          />

          {/* Dedicated Transaction Tabs Live Inventory (Lease / Sale / Pre-Leased) */}
          <div id="tlc-project-units" className="scroll-mt-24">
            <ProjectUnitMatrix
              project={project}
              units={allUnits}
              isStaff={false}
              activeTransactionTab={activeTxTab}
              onTransactionTabChange={setActiveTxTab}
              onOpenUnitPage={(u) => openPropertyPage(u)}
              onOpenInExplorer={() => {
                setFilter((f) => ({ ...f, query: project.officialName }));
                setRoute('explore');
              }}
            />
          </div>

          <ProjectUnitAvailabilityTable
            projectName={project.officialName}
            units={masterUnits}
          />

          <BrochurePreviewCarousel
            projectId={project.id}
            projectSlug={project.canonicalSlug || project.id}
            projectName={project.officialName}
            microMarket={project.locality || ''}
          />

          {/* Overview, Technical Specifications & Towers */}
          <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 sm:p-5 space-y-4">
            <h2 className="text-sm font-bold flex items-center gap-2 text-[#202629] dark:text-[#F5F5F2]">
              <Building2 className="w-4 h-4 text-[#E96932]" aria-hidden="true" />
              <span>Overview &amp; Technical Specifications</span>
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              <div className="p-3 rounded-lg border border-[#ECE9E3] dark:border-[#252C32] bg-[#FAF9F6] dark:bg-[#121619]">
                <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">Asset Category</div>
                <div className="mt-0.5 font-semibold text-[#202629] dark:text-[#F5F5F2]">
                  {project.subcategory || project.category || 'Commercial'}
                </div>
              </div>
              {project.constructionStatus && (
                <div className="p-3 rounded-lg border border-[#ECE9E3] dark:border-[#252C32] bg-[#FAF9F6] dark:bg-[#121619]">
                  <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                    Construction Status
                  </div>
                  <div className="mt-0.5 font-semibold text-[#202629] dark:text-[#F5F5F2]">
                    {project.constructionStatus}
                  </div>
                </div>
              )}
              {project.expectedPossession && (
                <div className="p-3 rounded-lg border border-[#ECE9E3] dark:border-[#252C32] bg-[#FAF9F6] dark:bg-[#121619]">
                  <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                    Expected Possession
                  </div>
                  <div className="mt-0.5 font-semibold text-[#202629] dark:text-[#F5F5F2]">
                    {project.expectedPossession}
                  </div>
                </div>
              )}
              {project.totalFloors != null && project.totalFloors > 0 && (
                <div className="p-3 rounded-lg border border-[#ECE9E3] dark:border-[#252C32] bg-[#FAF9F6] dark:bg-[#121619]">
                  <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">Total Floors</div>
                  <div className="mt-0.5 font-mono-num font-semibold text-[#202629] dark:text-[#F5F5F2]">
                    {project.totalFloors}
                  </div>
                </div>
              )}
              {project.configurationsSummary && (
                <div className="sm:col-span-2 lg:col-span-3 p-3 rounded-lg border border-[#ECE9E3] dark:border-[#252C32] bg-[#FAF9F6] dark:bg-[#121619]">
                  <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                    Configurations &amp; Floor Profile
                  </div>
                  <div className="mt-0.5 font-semibold text-[#202629] dark:text-[#F5F5F2]">
                    {project.configurationsSummary}
                  </div>
                </div>
              )}
              {infrastructureSpecs.map((spec) => (
                <div
                  key={spec.label}
                  className="p-3 rounded-lg border border-[#ECE9E3] dark:border-[#252C32] bg-[#FAF9F6] dark:bg-[#121619]"
                >
                  <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                    {spec.label}
                  </div>
                  <div className="mt-0.5 font-semibold text-[#202629] dark:text-[#F5F5F2] break-words">
                    {spec.value}
                  </div>
                </div>
              ))}
            </div>

            {/* Towers & Wings */}
            {derivedTowers.length > 0 && (
              <div className="pt-3 border-t border-[#F0EDE7] dark:border-[#232A30] space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#646D72] dark:text-[#9AA3A8]">
                  Towers &amp; Wings ({derivedTowers.length})
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 text-xs">
                  {derivedTowers.map((tower) => {
                    const count = allUnits.filter(
                      (u) => (u.towerName || '').trim().toLowerCase() === tower.toLowerCase()
                    ).length;
                    return (
                      <div
                        key={tower}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-[#ECE9E3] dark:border-[#252C32] bg-[#FAF9F6] dark:bg-[#121619]"
                      >
                        <span className="font-semibold text-[#202629] dark:text-[#F5F5F2] truncate">
                          {tower}
                        </span>
                        <span className="text-[11px] font-mono-num text-[#646D72] dark:text-[#9AA3A8] shrink-0">
                          {count > 0 ? `${count} unit${count === 1 ? '' : 's'}` : 'Directory Tower'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Amenities */}
            {Array.isArray(project.amenities) && project.amenities.length > 0 && (
              <div className="pt-3 border-t border-[#F0EDE7] dark:border-[#232A30] space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#646D72] dark:text-[#9AA3A8]">
                  Building Amenities &amp; Infrastructure
                </h3>
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs text-[#202629] dark:text-[#F5F5F2]">
                  {project.amenities.map((amenity) => (
                    <li
                      key={amenity}
                      className="flex items-center gap-2 py-1"
                    >
                      <ShieldCheck className="w-3.5 h-3.5 text-[#15803D] dark:text-[#4ADE80] shrink-0" aria-hidden="true" />
                      <span>{amenity}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          <ProjectLiveInventorySection
            project={project}
            allProperties={rollupSourceProperties}
          />

          {/* RERA & Developer Details */}
          {(safeReraNumber || safeDeveloperName) && (
            <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold flex items-center gap-2 text-[#202629] dark:text-[#F5F5F2]">
                  <ShieldCheck className="w-4 h-4 text-[#15803D] dark:text-[#4ADE80]" aria-hidden="true" />
                  <span>MahaRERA &amp; Developer Credentials</span>
                </h2>
                {matchedDeveloper?.websiteUrl && /^https:\/\//i.test(matchedDeveloper.websiteUrl) && (
                  <a
                    href={matchedDeveloper.websiteUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 items-center gap-1.5 px-2 text-xs font-semibold text-[#B84514] dark:text-[#F48A5D] hover:underline"
                  >
                    <span>Developer Website</span>
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                {safeReraNumber && (
                  <div className="p-3.5 rounded-lg border border-[#ECE9E3] dark:border-[#252C32] bg-[#FAF9F6] dark:bg-[#121619] space-y-1">
                    <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                      MahaRERA Registration No.
                    </div>
                    <div className="font-mono-num text-sm font-bold text-[#202629] dark:text-[#F5F5F2]">
                      {safeReraNumber}
                    </div>
                    {project.developerStockStatus && project.developerStockStatus !== 'Unknown' && (
                      <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                        Developer Stock Status: {project.developerStockStatus}
                      </div>
                    )}
                  </div>
                )}

                {safeDeveloperName && (
                  <div className="p-3.5 rounded-lg border border-[#ECE9E3] dark:border-[#252C32] bg-[#FAF9F6] dark:bg-[#121619] space-y-1">
                    <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                      Commercial Developer
                    </div>
                    <div className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2]">
                      {developerSlug ? (
                        <a
                          href={`/developers/${encodeURIComponent(developerSlug)}`}
                          className="hover:text-[#E96932] dark:hover:text-[#D4AF37] underline-offset-2 hover:underline"
                        >
                          {safeDeveloperName}
                        </a>
                      ) : (
                        safeDeveloperName
                      )}
                    </div>
                    {matchedDeveloper?.specialization && (
                      <p className="text-[11px] text-[#525A5F] dark:text-[#A5AEB4] leading-relaxed">
                        {matchedDeveloper.specialization}
                      </p>
                    )}
                    {matchedDeveloper?.hqCity && (
                      <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                        HQ: {matchedDeveloper.hqCity}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </section>
          )}

          {/* Location & Map Preview Card */}
          <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold flex items-center gap-2 text-[#202629] dark:text-[#F5F5F2]">
                <Compass className="w-4 h-4 text-[#E96932]" aria-hidden="true" />
                <span>Location &amp; Micro-Market Context</span>
              </h2>
              <a
                href={mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center gap-1.5 text-xs font-semibold text-[#B84514] dark:text-[#F48A5D] hover:underline"
              >
                <span>Open in Google Maps</span>
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              </a>
            </div>
            <div className="rounded-lg border border-[#ECE9E3] dark:border-[#252C32] bg-[#FAF9F6] dark:bg-[#121619] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div className="space-y-1">
                <div className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                  {project.officialName} — {mapPreview.localityLabel}
                </div>
                <div className="text-[#646D72] dark:text-[#9AA3A8]">
                  Commercial Corridor: {project.zone || 'Pune'} · Reference Coordinates:{' '}
                  <span className="font-mono-num">{mapPreview.coordinatesLabel}</span>
                </div>
              </div>
              <a
                href={mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 min-h-11 px-3.5 rounded-lg bg-[#202629] dark:bg-[#F5F5F2] text-white dark:text-[#121619] font-semibold shrink-0"
              >
                <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Directions</span>
              </a>
            </div>
          </section>
        </div>

        {/* Sticky Right Authorized TLC / Sourcing POC + Enquiry & Site-Visit Rail */}
        <div
          id="tlc-project-enquiry"
          className="min-w-0 lg:col-span-4 lg:sticky lg:top-20 space-y-3 scroll-mt-24 print:hidden"
        >
          {/* Authorized TLC / Sourcing POC Routing Card */}
          <section
            aria-label="Authorized TLC Sourcing Point of Contact"
            className={`rounded-xl border p-4 space-y-2 text-xs ${
              isSoldOut
                ? 'border-[#E96932]/40 bg-[#FFF1EB] dark:bg-[#2B201B]'
                : 'border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#B84514] dark:text-[#F48A5D]">
                <UserCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{publicRouting.routingBadge}</span>
              </span>
            </div>
            <div className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2]">
              {publicRouting.routingHeadline}
            </div>
            <p className="text-[11px] text-[#525A5F] dark:text-[#B4BDC2] leading-relaxed">
              {publicRouting.routingDescription}
            </p>
          </section>

          <StickyEnquiryBookingRail
            mode="project"
            project={project}
            eligibleProjectUnits={allUnits}
            sticky={false}
            onShareWhatsApp={() => onShareProject(project, telemetry.verifiedCount)}
            mapsUrl={mapsUrl}
            canonicalUrl={canonicalUrl}
          />
          <p className="px-2 pb-2 lg:pb-0 text-[11px] text-center text-[#646D72] dark:text-[#9AA3A8]">
            Visit timing and property availability are subject to confirmation by TLC.
          </p>
        </div>
      </div>

      <div
        aria-label="Sticky mobile project actions"
        className="fixed inset-x-0 bottom-16 z-30 border-t border-[#E6E3DD] dark:border-[#272E34] bg-white/95 dark:bg-[#171C20]/95 backdrop-blur-xs px-2.5 py-2 lg:hidden print:hidden"
      >
        <div className="max-w-lg mx-auto grid grid-cols-3 gap-1.5">
          <a
            href={callHref}
            className="flex items-center justify-center gap-1 rounded-lg min-h-11 px-2 border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] text-[#202629] dark:text-[#F5F5F2] font-semibold text-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E96932]"
          >
            <Phone className="w-3.5 h-3.5 text-[#E96932] shrink-0" aria-hidden="true" />
            <span>Call TLC</span>
          </a>
          <a
            href={projectWhatsAppUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-center gap-1 rounded-lg min-h-11 px-2 bg-[#157A3D] text-white font-semibold text-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E96932]"
          >
            <WhatsAppIcon className="w-3.5 h-3.5 shrink-0" />
            <span>WhatsApp</span>
          </a>
          <a
            href="#tlc-project-enquiry"
            className="flex items-center justify-center rounded-lg min-h-11 px-2 bg-[#E96932] text-[#121619] font-semibold text-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E96932]"
          >
            Site Visit
          </a>
        </div>
      </div>
    </div>
  );
};
