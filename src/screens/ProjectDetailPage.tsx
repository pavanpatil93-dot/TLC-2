import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Award,
  Building2,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Layers,
  MapPin,
  MessageSquare,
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
  formatRateValue,
  isRentalTab,
  primaryAmountForProperty,
} from '../utils/calculations';
import {
  extractTowerFromUnitOrProperty,
  matchProjectForProperty,
  resolveProjectPageMedia,
} from '../utils/projectMedia';
import { buildWhatsAppUrl, getCanonicalProjectUrl } from '../utils/whatsapp';
import { useTlcStore } from '../store/useTlcStore';
import { WhatsAppIcon } from '../components/WhatsAppIcon';

interface ProjectDetailPageProps {
  onShareProject: (project: DirectoryProject, verifiedUnitsCount: number) => void;
}

const TLC_DESK_WHATSAPP = '919766880099';

export const ProjectDetailPage: React.FC<ProjectDetailPageProps> = ({
  onShareProject,
}) => {
  const {
    selectedProjectSlug,
    projects,
    properties,
    centralMediaLibrary,
    activeReferral,
    myReferralToken,
    isAuthenticated,
    isStaffSession,
    portalView,
    activeAccount,
    setRoute,
    openPropertyPage,
    submitPublicEnquiry,
    notify,
  } = useTlcStore();

  const isStaff = isStaffSession && portalView === 'admin';

  const [fetchedProject, setFetchedProject] = useState<DirectoryProject | null>(null);
  const [fetchedCentralMedia, setFetchedCentralMedia] = useState<PropertyMediaItem[]>([]);
  const [fetchedUnits, setFetchedUnits] = useState<PropertyItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const [selectedTowerTab, setSelectedTowerTab] = useState<string>('ALL_COMMON');
  const [activeGalleryUrl, setActiveGalleryUrl] = useState<string | null>(null);
  const [unitTxFilter, setUnitTxFilter] = useState<'All' | 'Lease' | 'Sale' | 'Pre-Leased'>('All');
  const [unitTypeFilter, setUnitTypeFilter] = useState<'All' | 'Office' | 'Shop' | 'Residential'>('All');
  const [copiedLink, setCopiedLink] = useState(false);

  // Public Project Enquiry / Visit Form State
  const [enquiryMode, setEnquiryMode] = useState<'Site Visit' | 'Property Enquiry'>('Site Visit');
  const [requesterName, setRequesterName] = useState('');
  const [requesterPhone, setRequesterPhone] = useState('');
  const [requesterEmail, setRequesterEmail] = useState('');
  const [preferredDate, setPreferredDate] = useState('');
  const [preferredTime, setPreferredTime] = useState('11:30 AM');
  const [enquiryMessage, setEnquiryMessage] = useState('');
  const [submittingEnquiry, setSubmittingEnquiry] = useState(false);
  const [submittedEnquiryId, setSubmittedEnquiryId] = useState<string | null>(null);

  useEffect(() => {
    if (isAuthenticated) {
      setRequesterName((prev) => prev || activeAccount.name || '');
      setRequesterPhone((prev) => prev || activeAccount.phone || '');
      setRequesterEmail((prev) => prev || activeAccount.email || '');
    }
  }, [isAuthenticated, activeAccount.name, activeAccount.phone, activeAccount.email]);

  useEffect(() => {
    let active = true;
    const slug = (selectedProjectSlug || '').trim();
    setSelectedTowerTab('ALL_COMMON');
    setActiveGalleryUrl(null);
    setSubmittedEnquiryId(null);
    setNotFound(false);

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
    const map = new Map<string, PropertyItem>();
    for (const u of fetchedUnits) map.set(u.id, u);
    for (const p of properties) {
      if (p.sourceMissingFromMasterSheet) continue;
      const matched = matchProjectForProperty(p, projects.length > 0 ? projects : [project]);
      const pn = p.projectName.toLowerCase();
      const official = project.officialName.toLowerCase();
      const alt = (project.alternateName || '').toLowerCase();
      const isLinked =
        (matched && matched.id === project.id) ||
        pn.includes(official) ||
        official.includes(pn) ||
        Boolean(alt && (pn.includes(alt) || alt.includes(pn)));
      if (isLinked && (p.verificationStatus === VerificationStatus.VERIFIED || isStaff)) {
        if (!map.has(p.id)) map.set(p.id, p);
      }
    }
    return Array.from(map.values());
  }, [project, fetchedUnits, properties, projects, isStaff]);

  const filteredUnits = useMemo(() => {
    return allUnits.filter((u) => {
      if (unitTxFilter === 'Lease' && !isRentalTab(u.tab)) return false;
      if (
        unitTxFilter === 'Sale' &&
        (isRentalTab(u.tab) || u.tab === InventoryTab.PRE_LEASED)
      ) {
        return false;
      }
      if (unitTxFilter === 'Pre-Leased' && u.tab !== InventoryTab.PRE_LEASED) return false;

      if (unitTypeFilter !== 'All') {
        const pt = (u.propertyType || u.tab).toLowerCase();
        if (
          unitTypeFilter === 'Office' &&
          !pt.includes('office') &&
          u.tab !== InventoryTab.OFFICE_LEASE &&
          u.tab !== InventoryTab.OFFICE_OUTRIGHT
        ) {
          return false;
        }
        if (
          unitTypeFilter === 'Shop' &&
          !pt.includes('shop') &&
          !pt.includes('showroom') &&
          u.tab !== InventoryTab.SHOP_LEASE &&
          u.tab !== InventoryTab.SHOP_OUTRIGHT
        ) {
          return false;
        }
        if (unitTypeFilter === 'Residential' && u.portfolio !== 'Residential') {
          return false;
        }
      }
      return true;
    });
  }, [allUnits, unitTxFilter, unitTypeFilter]);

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
  const towerNames = Object.keys(media.towerGalleries);
  const displayedGallery =
    selectedTowerTab === 'ALL_COMMON'
      ? media.projectGallery
      : media.towerGalleries[selectedTowerTab] ?? [];
  const heroImage =
    activeGalleryUrl || displayedGallery[0]?.url || media.coverPhoto?.url || null;

  const leaseUnits = allUnits.filter((u) => isRentalTab(u.tab) && primaryAmountForProperty(u) > 0);
  const saleUnits = allUnits.filter((u) => !isRentalTab(u.tab) && primaryAmountForProperty(u) > 0);
  const carpets = allUnits.map((u) => u.carpetAreaSqFt).filter((c) => c > 0);
  const leaseRatesCarpet = leaseUnits
    .map((u) => calculateRateForBasis(u, AreaRateBasis.CARPET))
    .filter((r): r is number => r != null && r > 0);
  const salePrices = saleUnits.map((u) => primaryAmountForProperty(u));

  const shareRefToken = myReferralToken || activeReferral?.refToken || undefined;
  const canonicalUrl = getCanonicalProjectUrl(project, shareRefToken);
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    `${project.officialName} ${project.locality} Pune`
  )}`;

  const projectWaText = [
    `Hi The Leasing Company, I am interested in properties at *${project.officialName}* (${project.locality}, Pune).`,
    activeReferral ? `Referred by: ${activeReferral.name} (${activeReferral.company})` : '',
    `Link: ${canonicalUrl}`,
  ]
    .filter(Boolean)
    .join('\n');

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

  const handleSubmitProjectEnquiry = async (e: React.FormEvent) => {
    e.preventDefault();
    const digits = requesterPhone.replace(/\D/g, '').slice(-10);
    if (!requesterName.trim() || digits.length !== 10) {
      notify('Enter your full name and a valid 10-digit mobile number.', 'warning');
      return;
    }
    setSubmittingEnquiry(true);
    const res = await submitPublicEnquiry({
      kind: enquiryMode,
      projectId: project.id,
      projectName: project.officialName,
      location: project.locality,
      requesterName: requesterName.trim(),
      requesterPhone: digits,
      requesterEmail: requesterEmail.trim() || undefined,
      preferredDate: preferredDate || undefined,
      preferredTime: preferredDate ? preferredTime : undefined,
      message:
        enquiryMessage.trim() ||
        `${enquiryMode} requested for ${project.officialName} (${project.locality})`,
    });
    setSubmittingEnquiry(false);
    if (res.ok) {
      setSubmittedEnquiryId(res.enquiryId || 'CONFIRMED');
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-5">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => setRoute('projects')}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] text-xs font-medium hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Project Directory</span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopyCanonicalUrl}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] text-xs font-medium hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
          >
            {copiedLink ? <Check className="w-3.5 h-3.5 text-[#16A34A]" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedLink ? 'Link Copied' : 'Copy Share Link'}</span>
          </button>
          <button
            type="button"
            onClick={() => onShareProject(project, allUnits.length)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#25D366] hover:bg-[#1EBE5B] text-white text-xs font-semibold"
          >
            <WhatsAppIcon className="w-3.5 h-3.5" />
            <span>Share on WhatsApp</span>
          </button>
        </div>
      </div>

      {/* Verified Partner Attribution Banner */}
      {activeReferral && (
        <div className="rounded-xl border border-[#E96932]/40 bg-[#FFF8F5] dark:bg-[#1E1917] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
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
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E96932]/40 bg-white dark:bg-[#171C20] font-mono-num font-semibold"
            >
              <Phone className="w-3.5 h-3.5 text-[#E96932]" />
              <span>+91 {activeReferral.phone.replace(/\D/g, '').slice(-10)}</span>
            </a>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
        <div className="lg:col-span-2 space-y-5">
          {/* Project Header & Overview */}
          <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-5 space-y-4">
            <div>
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

              <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-[#202629] dark:text-[#F5F5F2]">
                {project.officialName}
              </h1>
              <p className="mt-1 text-xs text-[#646D72] dark:text-[#9AA3A8] flex flex-wrap items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-[#E96932] shrink-0" />
                <span>
                  {project.sublocality
                    ? `${project.sublocality}, ${project.locality}`
                    : project.locality}
                  {' · '}Developed by <strong>{project.developerName}</strong>
                </span>
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
              <div className="p-3 rounded-lg border border-[#ECE9E3] dark:border-[#252C32] bg-[#F8F7F4] dark:bg-[#121619]">
                <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">Live Units</div>
                <div className="mt-0.5 text-base font-bold font-mono-num">{allUnits.length}</div>
                <div className="text-[11px] text-[#15803D] dark:text-[#4ADE80]">
                  TLC Verified Catalog
                </div>
              </div>

              <div className="p-3 rounded-lg border border-[#ECE9E3] dark:border-[#252C32] bg-[#F8F7F4] dark:bg-[#121619]">
                <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                  Carpet Range
                </div>
                <div className="mt-0.5 text-sm font-bold font-mono-num">
                  {carpets.length > 0
                    ? `${formatNumber(Math.min(...carpets))}–${formatNumber(Math.max(...carpets))} sq.ft`
                    : project.areaRange || 'On Request'}
                </div>
              </div>

              <div className="p-3 rounded-lg border border-[#ECE9E3] dark:border-[#252C32] bg-[#F8F7F4] dark:bg-[#121619]">
                <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                  Lease Rate (Carpet)
                </div>
                <div className="mt-0.5 text-sm font-bold font-mono-num">
                  {leaseRatesCarpet.length > 0
                    ? `₹${Math.round(Math.min(...leaseRatesCarpet))}–₹${Math.round(Math.max(...leaseRatesCarpet))}/sq.ft`
                    : '—'}
                </div>
              </div>

              <div className="p-3 rounded-lg border border-[#ECE9E3] dark:border-[#252C32] bg-[#F8F7F4] dark:bg-[#121619]">
                <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                  {salePrices.length > 0 ? 'Sale Range' : 'Status'}
                </div>
                <div className="mt-0.5 text-sm font-bold font-mono-num">
                  {salePrices.length > 0
                    ? `${formatIndianCurrency(Math.min(...salePrices), false)}–${formatIndianCurrency(Math.max(...salePrices), false)}`
                    : project.constructionStatus}
                </div>
              </div>
            </div>
          </section>

          {/* Project & Tower Media Gallery */}
          <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-sm font-bold">
                <Layers className="w-4 h-4 text-[#E96932]" />
                <span>Centralized Project &amp; Tower Media Gallery</span>
              </div>

              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedTowerTab('ALL_COMMON');
                    setActiveGalleryUrl(null);
                  }}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors ${
                    selectedTowerTab === 'ALL_COMMON'
                      ? 'border-[#202629] bg-[#202629] text-white dark:border-[#F5F5F2] dark:bg-[#F5F5F2] dark:text-[#121619]'
                      : 'border-[#E2DFD8] dark:border-[#2C343A] text-[#525A5F] dark:text-[#A5AEB4]'
                  }`}
                >
                  Common Project ({media.projectGallery.length})
                </button>
                {towerNames.map((tName) => (
                  <button
                    key={tName}
                    type="button"
                    onClick={() => {
                      setSelectedTowerTab(tName);
                      setActiveGalleryUrl(null);
                    }}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors ${
                      selectedTowerTab === tName
                        ? 'border-[#E96932] bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]'
                        : 'border-[#E2DFD8] dark:border-[#2C343A] text-[#525A5F] dark:text-[#A5AEB4]'
                    }`}
                  >
                    {tName} ({media.towerGalleries[tName].length})
                  </button>
                ))}
              </div>
            </div>

            {heroImage ? (
              <div className="space-y-2.5">
                <div className="relative h-64 sm:h-72 w-full rounded-xl overflow-hidden border border-[#E6E3DD] dark:border-[#272E34] bg-[#F4F2EE] dark:bg-[#121619]">
                  <img
                    src={heroImage}
                    alt={`${project.officialName} photograph`}
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute top-3 left-3 px-2.5 py-1 rounded bg-black/75 text-white text-xs font-semibold">
                    {selectedTowerTab === 'ALL_COMMON'
                      ? 'Approved Common Project Gallery'
                      : `${selectedTowerTab} Gallery`}
                  </span>
                </div>

                {displayedGallery.length > 0 && (
                  <div className="flex items-center gap-2 overflow-x-auto py-0.5">
                    {displayedGallery.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setActiveGalleryUrl(m.url)}
                        className={`relative h-16 w-28 rounded-lg overflow-hidden border-2 shrink-0 ${
                          heroImage === m.url
                            ? 'border-[#E96932]'
                            : 'border-transparent opacity-75 hover:opacity-100'
                        }`}
                      >
                        <img
                          src={m.url}
                          alt={m.category}
                          className="w-full h-full object-cover"
                        />
                        <span className="absolute bottom-0 inset-x-0 bg-black/75 text-white text-[9px] px-1 py-0.5 truncate">
                          {m.category}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-[#F4F2EE] dark:bg-[#121619] p-7 text-center space-y-1.5 text-xs text-[#646D72] dark:text-[#9AA3A8]">
                <Camera className="w-6 h-6 mx-auto opacity-60" />
                <div className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                  No Approved Common Photographs Yet
                </div>
                <p>
                  Approved building elevation, lobby, and amenity photographs added centrally by TLC will automatically appear here and on linked listings.
                </p>
              </div>
            )}
          </section>

          {/* Verified Units in This Project */}
          <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold flex items-center gap-1.5">
                <Building2 className="w-4 h-4 text-[#E96932]" />
                <span>
                  Verified Available Units in {project.officialName} ({filteredUnits.length})
                </span>
              </h2>

              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <div className="inline-flex items-center p-0.5 rounded-lg bg-[#F4F2EE] dark:bg-[#121619]">
                  {(['All', 'Lease', 'Sale', 'Pre-Leased'] as const).map((tx) => (
                    <button
                      key={tx}
                      type="button"
                      onClick={() => setUnitTxFilter(tx)}
                      className={`px-2 py-1 rounded-md font-medium ${
                        unitTxFilter === tx
                          ? 'bg-white dark:bg-[#20272C] text-[#202629] dark:text-[#F5F5F2] shadow-xs font-semibold'
                          : 'text-[#646D72] dark:text-[#9AA3A8]'
                      }`}
                    >
                      {tx}
                    </button>
                  ))}
                </div>
                <div className="inline-flex items-center p-0.5 rounded-lg bg-[#F4F2EE] dark:bg-[#121619]">
                  {(['All', 'Office', 'Shop', 'Residential'] as const).map((ut) => (
                    <button
                      key={ut}
                      type="button"
                      onClick={() => setUnitTypeFilter(ut)}
                      className={`px-2 py-1 rounded-md font-medium ${
                        unitTypeFilter === ut
                          ? 'bg-white dark:bg-[#20272C] text-[#202629] dark:text-[#F5F5F2] shadow-xs font-semibold'
                          : 'text-[#646D72] dark:text-[#9AA3A8]'
                      }`}
                    >
                      {ut}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="divide-y divide-[#F0EDE7] dark:divide-[#232A30] border border-[#E6E3DD] dark:border-[#272E34] rounded-xl overflow-hidden">
              {filteredUnits.length === 0 ? (
                <div className="p-6 text-center text-xs text-[#646D72] dark:text-[#9AA3A8]">
                  No verified units currently published under this filter. Submit a project enquiry on the right to request upcoming options in {project.officialName}.
                </div>
              ) : (
                filteredUnits.map((u) => {
                  const isRental = isRentalTab(u.tab);
                  const amt = primaryAmountForProperty(u);
                  const rateCarpet = calculateRateForBasis(u, AreaRateBasis.CARPET);
                  const tower = extractTowerFromUnitOrProperty(u);
                  return (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => openPropertyPage(u)}
                      className="w-full text-left px-4 py-3 hover:bg-[#F8F7F4] dark:hover:bg-[#1D2429] flex items-center justify-between gap-3 text-xs transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono-num font-bold text-[#202629] dark:text-[#F5F5F2]">
                            {u.propertyCode}
                          </span>
                          <span>·</span>
                          <span className="font-semibold">
                            {u.propertyType || u.tab} ({isRental ? 'Lease' : 'Sale'})
                          </span>
                          {tower && (
                            <span className="px-1.5 py-0.5 rounded bg-[#F4F2EE] dark:bg-[#20272C] text-[10px] font-medium">
                              {tower}
                            </span>
                          )}
                          <span className="text-[11px] font-medium text-[#15803D] dark:text-[#4ADE80]">
                            TLC Verified
                          </span>
                        </div>
                        <div className="mt-0.5 text-[#646D72] dark:text-[#9AA3A8]">
                          Carpet:{' '}
                          <strong className="font-mono-num">
                            {formatNumber(u.carpetAreaSqFt)} sq.ft.
                          </strong>
                          {u.builtUpAreaSqFt
                            ? ` · Built-up: ${formatNumber(u.builtUpAreaSqFt)} sq.ft.`
                            : ''}
                          {' · '}
                          {u.furnishing} · {u.availabilityStatus}
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="font-mono-num font-bold text-sm text-[#202629] dark:text-[#F5F5F2]">
                          {amt > 0 ? formatIndianCurrency(amt, isRental) : 'On Request'}
                        </div>
                        {rateCarpet != null && (
                          <div className="text-[11px] font-mono-num text-[#646D72] dark:text-[#9AA3A8]">
                            {formatRateValue(rateCarpet)}/sq.ft
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </section>
        </div>

        {/* Right Sticky Column: Project Site Visit / Enquiry Form */}
        <aside className="space-y-4 lg:sticky lg:top-20">
          <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-5 space-y-4">
            <div className="pb-3 border-b border-[#ECE9E3] dark:border-[#252C32]">
              <h2 className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2]">
                Enquire or Schedule Project Visit
              </h2>
              <p className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                {project.officialName} · {project.locality}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#F4F2EE] dark:bg-[#121619] text-xs">
              {(['Site Visit', 'Property Enquiry'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setEnquiryMode(m)}
                  className={`py-1.5 rounded-md font-semibold transition-colors ${
                    enquiryMode === m
                      ? 'bg-white dark:bg-[#20272C] text-[#202629] dark:text-[#F5F5F2] shadow-xs'
                      : 'text-[#646D72] dark:text-[#9AA3A8]'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>

            {submittedEnquiryId ? (
              <div className="rounded-xl border border-[#16A34A]/40 bg-[#F0FDF4] dark:bg-[#13261A] p-4 space-y-2 text-xs">
                <div className="flex items-center gap-2 font-bold text-[#15803D] dark:text-[#4ADE80]">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Request Confirmed ({submittedEnquiryId})</span>
                </div>
                <p className="text-[#444D52] dark:text-[#C5CDD2]">
                  Our advisory team has received your {enquiryMode.toLowerCase()} for{' '}
                  <strong>{project.officialName}</strong> and will contact you shortly.
                </p>
              </div>
            ) : (
              <form onSubmit={handleSubmitProjectEnquiry} className="space-y-3 text-xs">
                <div>
                  <label className="block font-medium mb-1">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={requesterName}
                    onChange={(e) => setRequesterName(e.target.value)}
                    placeholder="Your full name"
                    className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">10-Digit Mobile / WhatsApp *</label>
                  <input
                    type="tel"
                    required
                    value={requesterPhone}
                    onChange={(e) => setRequesterPhone(e.target.value)}
                    placeholder="e.g. 9822012345"
                    className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Work Email (optional)</label>
                  <input
                    type="email"
                    value={requesterEmail}
                    onChange={(e) => setRequesterEmail(e.target.value)}
                    placeholder="name@company.com"
                    className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
                  />
                </div>
                {enquiryMode === 'Site Visit' && (
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block font-medium mb-1">Preferred Date</label>
                      <input
                        type="date"
                        value={preferredDate}
                        onChange={(e) => setPreferredDate(e.target.value)}
                        className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 py-2"
                      />
                    </div>
                    <div>
                      <label className="block font-medium mb-1">Time Slot</label>
                      <select
                        value={preferredTime}
                        onChange={(e) => setPreferredTime(e.target.value)}
                        className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2 py-2"
                      >
                        <option value="10:30 AM">10:30 AM</option>
                        <option value="11:30 AM">11:30 AM</option>
                        <option value="02:30 PM">02:30 PM</option>
                        <option value="04:00 PM">04:00 PM</option>
                        <option value="05:30 PM">05:30 PM</option>
                      </select>
                    </div>
                  </div>
                )}
                <div>
                  <label className="block font-medium mb-1">Requirement / Area Needed</label>
                  <textarea
                    rows={2}
                    value={enquiryMessage}
                    onChange={(e) => setEnquiryMessage(e.target.value)}
                    placeholder="e.g. Looking for 2,500–4,000 sq.ft furnished office"
                    className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
                  />
                </div>
                <button
                  type="submit"
                  disabled={submittingEnquiry}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] font-semibold disabled:opacity-60"
                >
                  {enquiryMode === 'Site Visit' ? (
                    <Calendar className="w-4 h-4" />
                  ) : (
                    <MessageSquare className="w-4 h-4" />
                  )}
                  <span>
                    {submittingEnquiry ? 'Submitting...' : `Submit ${enquiryMode}`}
                  </span>
                </button>
              </form>
            )}

            <div className="pt-3 border-t border-[#ECE9E3] dark:border-[#252C32] space-y-2">
              <a
                href={buildWhatsAppUrl(projectWaText, TLC_DESK_WHATSAPP)}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#25D366] hover:bg-[#1EBE5B] text-white text-xs font-semibold"
              >
                <WhatsAppIcon className="w-4 h-4" />
                <span>WhatsApp TLC Advisory Desk</span>
              </a>
              <a
                href={mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-medium hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Open Location in Google Maps</span>
              </a>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
};
