import React, { useEffect, useMemo, useState } from 'react';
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
  ShieldAlert,
  ShieldCheck,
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
import {
  matchProjectForProperty,
  resolveProjectPageMedia,
} from '../utils/projectMedia';
import {
  getProjectMapPreviewInfo,
  sanitizePublicDeveloperName,
  sanitizePublicReraNumber,
  validateProjectAreaRange,
} from '../utils/projectDirectoryClassifier';
import { projectLeaseRateDisplay } from '../utils/projectRangeDisplay';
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
            (p.canonicalSlug && p.canonicalSlug.toLowerCase() === slug.toLowerCase()) ||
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
          (p.canonicalSlug && p.canonicalSlug.toLowerCase() === needle) ||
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
    const eligible = (p: PropertyItem) =>
      !p.sourceMissingFromMasterSheet &&
      !isClosedOrArchived(p) &&
      (isStaff || p.verificationStatus === VerificationStatus.VERIFIED);
    const directory = projects.some((p) => p.id === project.id) ? projects : [...projects, project];
    for (const u of fetchedUnits) if (eligible(u)) map.set(u.id, u);
    for (const p of properties) {
      if (!eligible(p)) continue;
      const matched = matchProjectForProperty(p, directory);
      if (matched?.id === project.id && !map.has(p.id)) map.set(p.id, p);
    }
    return Array.from(map.values());
  }, [project, fetchedUnits, properties, projects, isStaff]);

  // Dynamic SEO & Schema.org structured metadata for canonical project pages
  useEffect(() => {
    if (!project || typeof document === 'undefined') return;

    const prevTitle = document.title;
    const metaDesc = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    const ogTitle = document.querySelector<HTMLMetaElement>('meta[property="og:title"]');
    const ogDesc = document.querySelector<HTMLMetaElement>('meta[property="og:description"]');
    const prevDesc = metaDesc?.getAttribute('content') || '';
    const prevOgTitle = ogTitle?.getAttribute('content') || '';
    const prevOgDesc = ogDesc?.getAttribute('content') || '';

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

    document.title = pageTitle;
    if (metaDesc) metaDesc.setAttribute('content', pageDesc);
    if (ogTitle) ogTitle.setAttribute('content', pageTitle);
    if (ogDesc) ogDesc.setAttribute('content', pageDesc);

    const canonicalHref = `https://www.theleasingcompany.in/projects/${encodeURIComponent(project.id)}`;
    let canonicalLink = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    const createdCanonical = !canonicalLink;
    const prevCanonicalHref = canonicalLink?.getAttribute('href') || '';
    if (!canonicalLink) {
      canonicalLink = document.createElement('link');
      canonicalLink.rel = 'canonical';
      document.head.appendChild(canonicalLink);
    }
    canonicalLink.href = canonicalHref;

    const schemaId = 'tlc-project-schema';
    let scriptEl = document.getElementById(schemaId) as HTMLScriptElement | null;
    if (!scriptEl) {
      scriptEl = document.createElement('script');
      scriptEl.id = schemaId;
      scriptEl.type = 'application/ld+json';
      document.head.appendChild(scriptEl);
    }
    scriptEl.text = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'RealEstateListing',
      name: `${project.officialName} — Commercial Properties in ${project.locality}, Pune`,
      url: canonicalHref,
      description: pageDesc,
      address: {
        '@type': 'PostalAddress',
        addressLocality: project.locality,
        addressRegion: 'Maharashtra',
        addressCountry: 'IN',
      },
      ...(safeDev
        ? {
            provider: {
              '@type': 'Organization',
              name: safeDev,
            },
          }
        : {}),
    });

    return () => {
      document.title = prevTitle;
      if (metaDesc) metaDesc.setAttribute('content', prevDesc);
      if (ogTitle) ogTitle.setAttribute('content', prevOgTitle);
      if (ogDesc) ogDesc.setAttribute('content', prevOgDesc);
      if (canonicalLink) {
        if (createdCanonical) canonicalLink.remove();
        else if (prevCanonicalHref) canonicalLink.href = prevCanonicalHref;
      }
      document.getElementById(schemaId)?.remove();
    };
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

  const media = resolveProjectPageMedia(project, effectiveMediaLibrary, isStaff);
  const safeDeveloperName = sanitizePublicDeveloperName(project.developerName);
  const safeReraNumber = sanitizePublicReraNumber(project.reraNumber);
  const validatedAreaFallback = validateProjectAreaRange(project.areaRange);
  const mapPreview = getProjectMapPreviewInfo(project);

  const leaseUnits = allUnits.filter((u) => isRentalTab(u.tab) && primaryAmountForProperty(u) > 0);
  const saleUnits = allUnits.filter((u) => !isRentalTab(u.tab) && primaryAmountForProperty(u) > 0);
  const verifiedCount = allUnits.filter((u) => u.verificationStatus === VerificationStatus.VERIFIED).length;
  const preLeasedCount = allUnits.filter((u) => u.tab === InventoryTab.PRE_LEASED).length;
  const leaseCount = allUnits.filter((u) => isRentalTab(u.tab)).length;
  const saleCount = allUnits.length - leaseCount - preLeasedCount;
  const carpets = allUnits.map((u) => u.carpetAreaSqFt).filter((c) => Number.isFinite(c) && c > 0);
  const builtUpAreas = allUnits
    .map((u) => u.builtUpAreaSqFt)
    .filter((a): a is number => a != null && Number.isFinite(a) && a > 0);
  const leaseRatesBuiltUp = leaseUnits
    .map((u) => calculateRateForBasis(u, AreaRateBasis.BUILT_UP))
    .filter((r): r is number => r != null && Number.isFinite(r) && r > 0);
  const salePrices = saleUnits.map((u) => primaryAmountForProperty(u));

  const shareRefToken = myReferralToken || activeReferral?.refToken || undefined;
  const canonicalUrl = getCanonicalProjectUrl(project, shareRefToken);
  const mapsUrl = mapPreview.mapsUrl;
  const isSoldOut = project.developerStockStatus === 'Sold Out';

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

  const scrollToSection = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="max-w-6xl mx-auto space-y-4 sm:space-y-5">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3">
        <button
          type="button"
          onClick={() => setRoute('projects')}
          className="inline-flex min-h-11 items-center gap-1.5 px-3.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] text-xs font-semibold text-[#202629] dark:text-[#F5F5F2] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Back to Projects</span>
        </button>

        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center">
          <button
            type="button"
            onClick={handleCopyCanonicalUrl}
            className="inline-flex min-h-11 items-center justify-center gap-1.5 px-3.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] text-xs font-semibold text-[#202629] dark:text-[#F5F5F2] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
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
            onClick={() => onShareProject(project, verifiedCount)}
            className="inline-flex min-h-11 items-center justify-center gap-1.5 px-4 rounded-lg bg-[#157A3D] hover:bg-[#116631] text-white text-xs font-semibold"
          >
            <WhatsAppIcon className="w-3.5 h-3.5" />
            <span>Share Project</span>
          </button>
        </div>
      </div>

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
          {/* Masthead & Calculated Telemetry */}
          <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] overflow-hidden">
            <div className="p-4 sm:p-6 space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#646D72] dark:text-[#9AA3A8]">
                {(project.verificationStatus === 'Developer Verified' ||
                  project.verificationStatus === 'Portal Listed') && (
                  <span className="inline-flex items-center gap-1 font-semibold text-[#15803D] dark:text-[#4ADE80]">
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>
                      {project.verificationStatus === 'Developer Verified'
                        ? 'Developer Verified'
                        : 'TLC Verified Directory'}
                    </span>
                  </span>
                )}
                <span>·</span>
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
                      <strong className="text-[#202629] dark:text-[#F5F5F2]">
                        {safeDeveloperName}
                      </strong>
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
                  {allUnits.length} Unit{allUnits.length === 1 ? '' : 's'}
                </div>
                <div className="text-[11px] text-[#15803D] dark:text-[#4ADE80]">
                  {verifiedCount} verified
                </div>
              </div>

              <div className="p-3.5 sm:p-4">
                <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                  {carpets.length > 0 ? 'Available Carpet Range' : 'Area Range'}
                </div>
                <div className="mt-1 text-sm font-bold font-mono-num text-[#202629] dark:text-[#F5F5F2] break-words">
                  {carpets.length > 0
                    ? Math.min(...carpets) === Math.max(...carpets)
                      ? `${formatNumber(carpets[0])} sq.ft.`
                      : `${formatNumber(Math.min(...carpets))}–${formatNumber(Math.max(...carpets))} sq.ft.`
                    : validatedAreaFallback || 'Available on enquiry'}
                </div>
                {builtUpAreas.length > 0 && (
                  <div className="text-[11px] font-mono-num text-[#646D72] dark:text-[#9AA3A8]">
                    {Math.min(...builtUpAreas) === Math.max(...builtUpAreas)
                      ? `BUA ${formatNumber(builtUpAreas[0])} sq.ft.`
                      : `BUA ${formatNumber(Math.min(...builtUpAreas))}–${formatNumber(Math.max(...builtUpAreas))} sq.ft.`}
                  </div>
                )}
              </div>

              <div className="p-3.5 sm:p-4">
                <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                  Lease Rate (Built-up)
                </div>
                <div className="mt-1 text-sm font-bold font-mono-num text-[#15803D] dark:text-[#4ADE80] break-words">
                  {projectLeaseRateDisplay(leaseRatesBuiltUp) ?? (leaseCount > 0 ? 'On Request' : '—')}
                </div>
              </div>

              <div className="p-3.5 sm:p-4">
                <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                  Asking Sale Range
                </div>
                <div className="mt-1 text-sm font-bold font-mono-num text-[#202629] dark:text-[#F5F5F2] break-words">
                  {salePrices.length > 0
                    ? Math.min(...salePrices) === Math.max(...salePrices)
                      ? formatIndianCurrency(salePrices[0], false)
                      : `${formatIndianCurrency(Math.min(...salePrices), false)}–${formatIndianCurrency(Math.max(...salePrices), false)}`
                    : saleCount + preLeasedCount > 0
                      ? 'On Request'
                      : '—'}
                </div>
              </div>
            </div>
          </section>

          {/* Separated Transaction Inventory Snapshot & Action Bar */}
          <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 space-y-3">
            <div className="grid grid-cols-3 gap-2.5 text-center">
              {[
                { label: 'For Lease', count: leaseCount },
                { label: 'For Sale', count: saleCount },
                { label: 'Pre-Leased', count: preLeasedCount },
              ].map((item) => (
                <div
                  key={item.label}
                  className="rounded-lg border border-[#ECE9E3] dark:border-[#252C32] bg-[#FAF9F6] dark:bg-[#121619] p-2.5"
                >
                  <div className="font-mono-num font-bold text-lg text-[#202629] dark:text-[#F5F5F2]">
                    {item.count}
                  </div>
                  <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                    {item.label}
                  </div>
                </div>
              ))}
            </div>

            {allUnits.length === 0 && (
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
              {allUnits.length > 0 ? (
                <button
                  type="button"
                  onClick={() => scrollToSection('tlc-project-units')}
                  className="min-h-11 px-4 rounded-lg bg-[#E96932] hover:bg-[#D95C25] text-[#121619] text-xs font-semibold transition-colors"
                >
                  View Properties ({allUnits.length})
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => scrollToSection('tlc-project-enquiry')}
                  className="min-h-11 px-4 rounded-lg bg-[#E96932] hover:bg-[#D95C25] text-[#121619] text-xs font-semibold transition-colors"
                >
                  Request Inventory
                </button>
              )}
              <button
                type="button"
                onClick={() => scrollToSection('tlc-project-enquiry')}
                className="min-h-11 px-4 rounded-lg bg-[#202629] dark:bg-[#F5F5F2] text-white dark:text-[#121619] text-xs font-semibold hover:opacity-90"
              >
                Schedule Site Visit
              </button>
              <button
                type="button"
                onClick={() => onShareProject(project, verifiedCount)}
                className="min-h-11 px-3.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-semibold text-[#202629] dark:text-[#F5F5F2] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
              >
                Share Project
              </button>
              <a
                href={mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 min-h-11 px-3.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-semibold text-[#202629] dark:text-[#F5F5F2] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
              >
                <MapPin className="w-3.5 h-3.5 text-[#E96932]" aria-hidden="true" />
                <span>Google Maps</span>
              </a>
            </div>
          </section>

          {/* Approved Project & Tower Media Gallery */}
          <ArchitecturalMediaShowcase
            mode="project"
            title={project.officialName}
            subtitle={`${project.locality}, Pune`}
            projectGallery={media.projectGallery}
            towerGalleries={media.towerGalleries}
            aspectClassName="aspect-[4/3] sm:aspect-[16/9]"
          />

          {/* Separated Live Inventory Matrix (Lease / Sale / Pre-leased) */}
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

          {/* Overview, Specifications & Towers */}
          <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 sm:p-5 space-y-4">
            <h2 className="text-sm font-bold flex items-center gap-2 text-[#202629] dark:text-[#F5F5F2]">
              <Building2 className="w-4 h-4 text-[#E96932]" aria-hidden="true" />
              <span>Overview &amp; Technical Specifications</span>
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              {safeDeveloperName && (
                <div className="p-3 rounded-lg border border-[#ECE9E3] dark:border-[#252C32] bg-[#FAF9F6] dark:bg-[#121619]">
                  <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">Developer</div>
                  <div className="mt-0.5 font-semibold text-[#202629] dark:text-[#F5F5F2]">
                    {safeDeveloperName}
                  </div>
                </div>
              )}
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
              {safeReraNumber && (
                <div className="p-3 rounded-lg border border-[#ECE9E3] dark:border-[#252C32] bg-[#FAF9F6] dark:bg-[#121619]">
                  <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                    MahaRERA Registration
                  </div>
                  <div className="mt-0.5 font-mono-num font-semibold text-[#202629] dark:text-[#F5F5F2]">
                    {safeReraNumber}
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

          {/* Location & Map Corridor Card */}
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
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#B84514] dark:text-[#F48A5D] hover:underline"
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
                className="inline-flex items-center justify-center gap-1.5 min-h-10 px-3.5 rounded-lg bg-[#202629] dark:bg-[#F5F5F2] text-white dark:text-[#121619] font-semibold shrink-0"
              >
                <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Directions</span>
              </a>
            </div>
          </section>
        </div>

        {/* Sticky Right Enquiry & Site-Visit Rail */}
        <div
          id="tlc-project-enquiry"
          className="min-w-0 lg:col-span-4 lg:sticky lg:top-20 space-y-3 scroll-mt-24"
        >
          {isSoldOut && (
            <div className="rounded-xl border border-[#E96932]/40 bg-[#FFF1EB] dark:bg-[#2B201B] p-3.5 text-xs text-[#9A3412] dark:text-[#FDBA74] space-y-1">
              <div className="font-bold">Sold Out by Developer</div>
              <p className="text-[11px] leading-relaxed">
                Developer stock is closed. Enquire directly with TLC for verified leasing, resale, and pre-leased inventory in {project.officialName}.
              </p>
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
          <p className="px-2 pb-16 lg:pb-0 text-[11px] text-center text-[#646D72] dark:text-[#9AA3A8]">
            Visit timing and property availability are subject to confirmation by TLC.
          </p>
        </div>
      </div>
    </div>
  );
};
