import React, { useMemo, useState } from 'react';
import {
  Building2,
  Calendar,
  Camera,
  CheckCircle2,
  ExternalLink,
  Layers,
  MapPin,
  MessageSquare,
  Plus,
  Search,
  X,
} from 'lucide-react';
import {
  AreaRateBasis,
  CrmLead,
  DirectoryProject,
  InventoryTab,
  PropertyItem,
  VerificationStatus,
} from '../types/tlc';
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
import { buildWhatsAppUrl } from '../utils/whatsapp';
import { useTlcStore } from '../store/useTlcStore';
import { WhatsAppIcon } from '../components/WhatsAppIcon';

interface ProjectDirectoryScreenProps {
  onOpenProperty: (p: PropertyItem) => void;
  onShareProject?: (project: DirectoryProject, verifiedUnitsCount: number) => void;
}

const TLC_DESK_WHATSAPP = '919766880099';

export const ProjectDirectoryScreen: React.FC<ProjectDirectoryScreenProps> = ({
  onOpenProperty,
  onShareProject,
}) => {
  const {
    projects,
    projectStats,
    developers,
    properties,
    centralMediaLibrary,
    upsertProject,
    upsertLead,
    openProjectPage,
    setFilter,
    setRoute,
    isStaffSession,
    portalView,
    isAuthenticated,
    activeAccount,
    notify,
  } = useTlcStore();

  const totalProjectCount = projectStats.total || projects.length;
  const commercialProjectCount = useMemo(
    () =>
      projectStats.commercial ||
      projects.filter((p) => p.division === 'Commercial').length,
    [projectStats.commercial, projects]
  );
  const residentialProjectCount = useMemo(
    () =>
      projectStats.residential ||
      projects.filter((p) => p.division === 'Residential').length,
    [projectStats.residential, projects]
  );

  const isStaff = isStaffSession && portalView === 'admin';

  const [tab, setTab] = useState<'projects' | 'developers'>('projects');
  const [divisionFilter, setDivisionFilter] = useState<'All' | 'Commercial' | 'Residential'>('All');
  const [search, setSearch] = useState('');
  const [visibleCount, setVisibleCount] = useState(48);
  const [selectedProject, setSelectedProject] = useState<DirectoryProject | null>(null);
  const [addOpen, setAddOpen] = useState(false);

  // Project Detail Page local filters & enquiry state
  const [unitTxFilter, setUnitTxFilter] = useState<'All' | 'Lease' | 'Sale' | 'Pre-Leased'>('All');
  const [unitTypeFilter, setUnitTypeFilter] = useState<'All' | 'Office' | 'Shop' | 'Residential'>('All');
  const [selectedTowerTab, setSelectedTowerTab] = useState<string>('ALL_COMMON');
  const [activeGalleryUrl, setActiveGalleryUrl] = useState<string | null>(null);

  // Project Enquiry Form State
  const [projEnquiryOpen, setProjEnquiryOpen] = useState(false);
  const [projEnquiryMode, setProjEnquiryMode] = useState<'Enquiry' | 'Site Visit'>('Enquiry');
  const [clientName, setClientName] = useState(isAuthenticated ? activeAccount.name : '');
  const [clientPhone, setClientPhone] = useState(isAuthenticated ? activeAccount.phone : '');
  const [visitDate, setVisitDate] = useState('');
  const [enquiryNotes, setEnquiryNotes] = useState('');
  const [projEnquiryDone, setProjEnquiryDone] = useState(false);

  // Add project form state
  const [officialName, setOfficialName] = useState('');
  const [developerName, setDeveloperName] = useState('Panchshil Realty');
  const [division, setDivision] = useState<'Commercial' | 'Residential'>('Commercial');
  const [locality, setLocality] = useState('Kharadi');
  const [reraNumber, setReraNumber] = useState('');
  const [constructionStatus, setConstructionStatus] =
    useState<DirectoryProject['constructionStatus']>('Ready to Move');
  const [areaRange, setAreaRange] = useState('500 - 5,000 sq.ft carpet');
  const [priceRange, setPriceRange] = useState('Price on Request');

  const filteredProjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects.filter((prj) => {
      if (divisionFilter !== 'All' && prj.division !== divisionFilter) return false;
      if (q) {
        const hay = `${prj.officialName} ${prj.alternateName ?? ''} ${prj.developerName} ${prj.locality} ${prj.reraNumber}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [projects, divisionFilter, search]);

  const visibleProjects = useMemo(
    () => filteredProjects.slice(0, visibleCount),
    [filteredProjects, visibleCount]
  );

  const linkedUnitsForProject = (prj: DirectoryProject) => {
    return properties.filter((p) => {
      const matched = matchProjectForProperty(p, projects);
      if (matched && matched.id === prj.id) return true;
      const needle = prj.officialName.toLowerCase();
      const alt = (prj.alternateName || '').toLowerCase();
      const pn = p.projectName.toLowerCase();
      return (
        pn.includes(needle) ||
        needle.includes(pn) ||
        Boolean(alt && (pn.includes(alt) || alt.includes(pn)))
      );
    });
  };

  /**
   * Computes actual asking rent, carpet rate/sq.ft., sale price, and carpet area summary
   * strictly from the real linked inventory records for a project.
   */
  const computeActualProjectMarketStats = (units: PropertyItem[]) => {
    const leaseUnits = units.filter((u) => isRentalTab(u.tab) && primaryAmountForProperty(u) > 0);
    const saleUnits = units.filter((u) => !isRentalTab(u.tab) && primaryAmountForProperty(u) > 0);
    const carpets = units.map((u) => u.carpetAreaSqFt).filter((c) => c > 0);

    const leaseRents = leaseUnits.map((u) => primaryAmountForProperty(u));
    const leaseRatesCarpet = leaseUnits
      .map((u) => calculateRateForBasis(u, AreaRateBasis.CARPET))
      .filter((r): r is number => r != null && r > 0);

    const salePrices = saleUnits.map((u) => primaryAmountForProperty(u));

    return {
      totalUnits: units.length,
      leaseCount: leaseUnits.length,
      saleCount: saleUnits.length,
      verifiedCount: units.filter((u) => u.verificationStatus === VerificationStatus.VERIFIED).length,
      carpetRangeText:
        carpets.length > 0
          ? `${formatNumber(Math.min(...carpets))} – ${formatNumber(Math.max(...carpets))} sq.ft. Carpet`
          : 'No active unit areas recorded',
      leaseRentRangeText:
        leaseRents.length > 0
          ? `${formatIndianCurrency(Math.min(...leaseRents), true)} – ${formatIndianCurrency(Math.max(...leaseRents), true)}`
          : null,
      leaseCarpetRateRangeText:
        leaseRatesCarpet.length > 0
          ? `₹${Math.round(Math.min(...leaseRatesCarpet)).toLocaleString('en-IN')} – ₹${Math.round(Math.max(...leaseRatesCarpet)).toLocaleString('en-IN')}/sq.ft. (Carpet)`
          : null,
      salePriceRangeText:
        salePrices.length > 0
          ? `${formatIndianCurrency(Math.min(...salePrices), false)} – ${formatIndianCurrency(Math.max(...salePrices), false)}`
          : null,
    };
  };

  const openProjectDetail = (prj: DirectoryProject) => {
    setSelectedProject(prj);
    setUnitTxFilter('All');
    setUnitTypeFilter('All');
    setSelectedTowerTab('ALL_COMMON');
    setActiveGalleryUrl(null);
    setProjEnquiryOpen(false);
    setProjEnquiryDone(false);
  };

  const handleProjectEnquirySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProject) return;
    const digits = clientPhone.replace(/\D/g, '').slice(-10);
    if (!clientName.trim() || digits.length !== 10) {
      notify('Enter your name and a valid 10-digit mobile number.', 'warning');
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    const lead: CrmLead = {
      id: `CRM-PRJ-${Date.now().toString().slice(-5)}`,
      name: clientName.trim(),
      phone: digits,
      clientType: 'Direct Client',
      segment: selectedProject.division,
      requirement: `${projEnquiryMode} for ${selectedProject.officialName} (${selectedProject.locality})`,
      propertyType: selectedProject.subcategory || selectedProject.category,
      transaction: unitTxFilter === 'Sale' ? 'Sale' : unitTxFilter === 'Pre-Leased' ? 'Pre-Leased' : 'Lease',
      location: selectedProject.locality,
      budget: selectedProject.priceRange,
      status: projEnquiryMode === 'Site Visit' ? 'Site Visit Pending' : 'New',
      nextFollowUp: visitDate || today,
      notes: [
        `Project page ${projEnquiryMode.toLowerCase()} for ${selectedProject.officialName}.`,
        visitDate ? `Preferred date: ${visitDate}.` : '',
        enquiryNotes.trim() ? `Notes: ${enquiryNotes.trim()}` : '',
      ]
        .filter(Boolean)
        .join(' '),
      assignedTo: 'TLC Advisory Desk',
      source: 'Website Project Page',
      priority: 'High',
      createdAt: today,
      shortlistedPropertyIds: [],
      activities: [
        {
          id: `act-${Date.now()}`,
          timestamp: today,
          type: projEnquiryMode === 'Site Visit' ? 'Site Visit' : 'Note',
          summary: `${projEnquiryMode} submitted from ${selectedProject.officialName} project page.`,
          actor: clientName.trim(),
        },
      ],
    };
    upsertLead(lead);
    setProjEnquiryDone(true);
    notify(`${projEnquiryMode} registered for ${selectedProject.officialName}`, 'success');
  };

  const handleAddProject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!officialName.trim()) return;
    upsertProject({
      id: `TLC-PRJ-${Date.now().toString().slice(-4)}`,
      officialName: officialName.trim(),
      developerId: 'DEV-CUSTOM',
      developerName: developerName.trim(),
      division,
      category: division,
      subcategory: division === 'Commercial' ? 'Commercial Towers' : 'Apartments',
      zone: 'Pune',
      locality: locality.trim(),
      reraNumber: reraNumber.trim() || 'Verification Pending',
      verificationStatus: 'Needs Review',
      constructionStatus,
      expectedPossession: constructionStatus,
      areaRange: areaRange.trim(),
      priceRange: priceRange.trim(),
      configurationsSummary: division === 'Commercial' ? 'Office & Retail' : '2, 3 BHK Residences',
    });
    setOfficialName('');
    setReraNumber('');
    setAddOpen(false);
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center p-1 rounded-lg bg-[#F4F2EE] dark:bg-[#121619]">
            <button
              type="button"
              onClick={() => setTab('projects')}
              className={`px-3 py-1 rounded-md text-xs font-medium ${
                tab === 'projects'
                  ? 'bg-white dark:bg-[#20272C] text-[#202629] dark:text-[#F5F5F2] shadow-xs'
                  : 'text-[#646D72] dark:text-[#9AA3A8]'
              }`}
            >
              Projects ({totalProjectCount})
            </button>
            <button
              type="button"
              onClick={() => setTab('developers')}
              className={`px-3 py-1 rounded-md text-xs font-medium ${
                tab === 'developers'
                  ? 'bg-white dark:bg-[#20272C] text-[#202629] dark:text-[#F5F5F2] shadow-xs'
                  : 'text-[#646D72] dark:text-[#9AA3A8]'
              }`}
            >
              Developers ({developers.length})
            </button>
          </div>

          {tab === 'projects' && (
            <div className="flex items-center p-1 rounded-lg bg-[#F4F2EE] dark:bg-[#121619]">
              {(
                [
                  ['All', totalProjectCount],
                  ['Commercial', commercialProjectCount],
                  ['Residential', residentialProjectCount],
                ] as const
              ).map(([div, count]) => (
                <button
                  key={div}
                  type="button"
                  onClick={() => setDivisionFilter(div)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium ${
                    divisionFilter === div
                      ? 'bg-white dark:bg-[#20272C] text-[#202629] dark:text-[#F5F5F2] shadow-xs'
                      : 'text-[#646D72] dark:text-[#9AA3A8]'
                  }`}
                >
                  {div} ({count})
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-3.5 h-3.5 text-[#737C82] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              placeholder="Search projects, builders, RERA..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] pl-8 pr-3 py-1.5 text-xs"
            />
          </div>
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#E96932] text-[#121619] text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Project</span>
          </button>
        </div>
      </div>

      {tab === 'projects' ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {visibleProjects.map((prj) => {
            const linked = linkedUnitsForProject(prj);
            const media = resolveProjectPageMedia(prj, centralMediaLibrary, isStaff);
            const stats = computeActualProjectMarketStats(linked);
            const towerCount = Object.keys(media.towerGalleries).length;

            return (
              <article
                key={prj.id}
                onClick={() => openProjectDetail(prj)}
                className="cursor-pointer rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] overflow-hidden hover:border-[#C8C2B8] dark:hover:border-[#3A444C] transition-colors flex flex-col justify-between"
              >
                <div>
                  {/* Project Cover Photograph */}
                  <div className="relative h-36 bg-[#F4F2EE] dark:bg-[#121619] border-b border-[#ECE9E3] dark:border-[#252C32]">
                    {media.coverPhoto ? (
                      <>
                        <img
                          src={media.coverPhoto.url}
                          alt={`${prj.officialName} — ${media.coverPhoto.category}`}
                          className="w-full h-full object-cover"
                          loading="lazy"
                        />
                        <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-black/75 text-white text-[10px] font-semibold">
                          {media.coverPhoto.category}
                        </span>
                        <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded bg-black/75 text-white text-[10px] font-mono-num">
                          {media.projectGallery.length} Common
                          {towerCount > 0 ? ` · ${towerCount} Tower` : ''} Photo(s)
                        </span>
                      </>
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center text-[#737C82] dark:text-[#8E989E] text-xs">
                        <Camera className="w-5 h-5 mb-1 opacity-60" />
                        <span>No Approved Project Cover Yet</span>
                      </div>
                    )}
                  </div>

                  <div className="p-4">
                    <div className="flex items-center justify-between text-xs text-[#646D72] dark:text-[#9AA3A8]">
                      <span>
                        {prj.division} · {prj.locality}
                      </span>
                      <span className="font-mono-num">{prj.constructionStatus}</span>
                    </div>
                    <h3 className="mt-1 text-[15px] font-bold text-[#202629] dark:text-[#F5F5F2]">
                      {prj.officialName}
                    </h3>
                    <div className="mt-0.5 text-xs text-[#646D72] dark:text-[#9AA3A8]">
                      {prj.developerName} · {prj.subcategory}
                    </div>

                    <div className="mt-3 pt-3 border-t border-[#F0EDE7] dark:border-[#232A30] space-y-1.5 text-xs">
                      <div className="flex justify-between gap-2">
                        <span className="text-[#646D72] dark:text-[#9AA3A8]">Active Carpet Range</span>
                        <span className="font-mono-num font-medium text-right">
                          {stats.totalUnits > 0 ? stats.carpetRangeText : prj.areaRange}
                        </span>
                      </div>
                      {stats.leaseCarpetRateRangeText && (
                        <div className="flex justify-between gap-2">
                          <span className="text-[#646D72] dark:text-[#9AA3A8]">Lease Rate (Carpet)</span>
                          <span className="font-mono-num font-semibold text-[#15803D] dark:text-[#4ADE80] text-right">
                            {stats.leaseCarpetRateRangeText}
                          </span>
                        </div>
                      )}
                      {stats.salePriceRangeText && (
                        <div className="flex justify-between gap-2">
                          <span className="text-[#646D72] dark:text-[#9AA3A8]">Asking Sale Range</span>
                          <span className="font-mono-num font-semibold text-right">
                            {stats.salePriceRangeText}
                          </span>
                        </div>
                      )}
                      <div className="flex justify-between gap-2">
                        <span className="text-[#646D72] dark:text-[#9AA3A8]">MahaRERA</span>
                        <span className="font-mono-num">{prj.reraNumber}</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="px-4 py-3 border-t border-[#F0EDE7] dark:border-[#232A30] bg-[#FAF9F6] dark:bg-[#14191D] flex items-center justify-between gap-2 text-xs">
                  <span className="font-mono-num font-semibold text-[#B84514] dark:text-[#F48A5D] truncate">
                    {stats.totalUnits} units ({stats.leaseCount} lease · {stats.saleCount} sale)
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {onShareProject && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onShareProject(prj, stats.verifiedCount);
                        }}
                        aria-label={`Share ${prj.officialName} on WhatsApp`}
                        title="Share project on WhatsApp"
                        className="inline-flex items-center justify-center w-7 h-7 rounded-md bg-[#25D366] hover:bg-[#1EBE5B] text-white transition-colors"
                      >
                        <WhatsAppIcon className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openProjectPage(prj);
                      }}
                      className="px-2.5 py-1 rounded-md bg-[#202629] dark:bg-[#F5F5F2] text-white dark:text-[#121619] text-[11px] font-semibold hover:opacity-90"
                    >
                      Open Page
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
          </div>
          {filteredProjects.length > visibleProjects.length && (
            <div className="flex flex-col sm:flex-row items-center justify-between gap-2 pt-2 text-xs text-[#646D72] dark:text-[#9AA3A8]">
              <span>
                Showing <strong className="font-mono-num text-[#202629] dark:text-[#F5F5F2]">{visibleProjects.length}</strong> of{' '}
                <strong className="font-mono-num text-[#202629] dark:text-[#F5F5F2]">{filteredProjects.length}</strong> active projects
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setVisibleCount((c) => c + 60)}
                  className="px-4 py-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] font-semibold text-[#202629] dark:text-[#F5F5F2] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
                >
                  Load More Projects
                </button>
                <button
                  type="button"
                  onClick={() => setVisibleCount(filteredProjects.length)}
                  className="px-3.5 py-2 rounded-lg bg-[#202629] dark:bg-[#F5F5F2] text-white dark:text-[#121619] font-semibold"
                >
                  Show All ({filteredProjects.length})
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {developers
            .filter((d) =>
              `${d.name} ${d.specialization} ${d.address}`
                .toLowerCase()
                .includes(search.trim().toLowerCase())
            )
            .map((dev) => (
              <div
                key={dev.id}
                className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 space-y-2"
              >
                <div className="flex items-center justify-between">
                  <div className="text-xs font-mono-num text-[#646D72] dark:text-[#9AA3A8]">
                    {dev.id} · {dev.hqCity}
                  </div>
                  <span className="text-xs font-medium text-[#16A34A]">
                    {dev.verificationStatus}
                  </span>
                </div>
                <h3 className="text-[15px] font-semibold">{dev.name}</h3>
                <p className="text-xs text-[#525A5F] dark:text-[#A5AEB4]">{dev.specialization}</p>
                <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">{dev.address}</p>
                <a
                  href={dev.websiteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#B84514] dark:text-[#F48A5D] hover:underline pt-1"
                >
                  <span>Developer Website</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            ))}
        </div>
      )}

      {/* Full Redesigned Project Detail Page / Drawer */}
      {selectedProject &&
        (() => {
          const allUnits = linkedUnitsForProject(selectedProject);
          const stats = computeActualProjectMarketStats(allUnits);
          const media = resolveProjectPageMedia(selectedProject, centralMediaLibrary, isStaff);
          const towerNames = Object.keys(media.towerGalleries);

          const displayedGallery =
            selectedTowerTab === 'ALL_COMMON'
              ? media.projectGallery
              : media.towerGalleries[selectedTowerTab] ?? [];

          const heroImage =
            activeGalleryUrl ||
            displayedGallery[0]?.url ||
            media.coverPhoto?.url ||
            null;

          const filteredUnits = allUnits.filter((u) => {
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

          const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
            `${selectedProject.officialName} ${selectedProject.locality} Pune`
          )}`;

          const projectWaText = [
            `Hi The Leasing Company, I am interested in properties at *${selectedProject.officialName}* (${selectedProject.locality}, Pune).`,
            `Please share available verified units and site visit options.`,
          ].join('\n');

          return (
            <div className="fixed inset-0 z-50 flex justify-end no-print">
              <div
                className="fixed inset-0 bg-black/45"
                onClick={() => setSelectedProject(null)}
                aria-hidden="true"
              />
              <aside className="relative z-10 w-full max-w-3xl h-full overflow-y-auto bg-white dark:bg-[#171C20] border-l border-[#E6E3DD] dark:border-[#272E34] p-5 sm:p-6 space-y-5">
                {/* Header */}
                <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#ECE9E3] dark:border-[#252C32]">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#646D72] dark:text-[#9AA3A8]">
                      <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                        {selectedProject.division}
                      </span>
                      <span>·</span>
                      <span>{selectedProject.zone}</span>
                      <span>·</span>
                      <span>{selectedProject.locality}</span>
                      <span>·</span>
                      <span>
                        MahaRERA: <strong className="font-mono-num">{selectedProject.reraNumber}</strong>
                      </span>
                    </div>
                    <h2 className="mt-1 text-xl sm:text-2xl font-bold tracking-tight text-[#202629] dark:text-[#F5F5F2]">
                      {selectedProject.officialName}
                    </h2>
                    <p className="mt-0.5 text-xs text-[#646D72] dark:text-[#9AA3A8] flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-[#E96932] shrink-0" />
                      <span>
                        {selectedProject.sublocality
                          ? `${selectedProject.sublocality}, ${selectedProject.locality}`
                          : selectedProject.locality}
                        {' · '}Developed by <strong>{selectedProject.developerName}</strong>
                      </span>
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setSelectedProject(null)}
                    aria-label="Close project page"
                    className="p-2 rounded-lg hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {/* Centralized Project Cover & Common / Tower Galleries */}
                <section className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold">
                      <Layers className="w-4 h-4 text-[#E96932]" />
                      <span>Centralized Project &amp; Tower Media Gallery</span>
                    </div>

                    {/* Scope Switcher: Common Project Exterior vs Tower-wise Photographs */}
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
                        Common Exterior &amp; Campus ({media.projectGallery.length})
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
                    <div className="space-y-2">
                      <div className="relative h-56 sm:h-64 w-full rounded-xl overflow-hidden border border-[#E6E3DD] dark:border-[#272E34] bg-[#F4F2EE] dark:bg-[#121619]">
                        <img
                          src={heroImage}
                          alt={`${selectedProject.officialName} photograph`}
                          className="w-full h-full object-cover"
                        />
                        <span className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded bg-black/75 text-white text-xs font-semibold">
                          {selectedTowerTab === 'ALL_COMMON'
                            ? 'Project-Level Common Gallery · Reusable Across All Project Listings'
                            : `${selectedTowerTab} Gallery · Reusable Across ${selectedTowerTab} Listings`}
                        </span>
                      </div>

                      {displayedGallery.length > 0 && (
                        <div className="flex items-center gap-2 overflow-x-auto py-0.5">
                          {displayedGallery.map((m) => (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => setActiveGalleryUrl(m.url)}
                              className={`relative h-14 w-24 rounded-lg overflow-hidden border-2 shrink-0 ${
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
                              <span className="absolute bottom-0 inset-x-0 bg-black/70 text-white text-[9px] px-1 py-0.5 truncate">
                                {m.category}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-[#F4F2EE] dark:bg-[#121619] p-5 text-center text-xs text-[#646D72] dark:text-[#9AA3A8]">
                      No approved common exterior photographs uploaded for {selectedProject.officialName} yet.
                      Approved exterior photos uploaded through any individual unit in this project will automatically appear here.
                    </div>
                  )}
                </section>

                {/* Project Overview, Building Specifications & Actual Market Pricing */}
                <section className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                  <div className="p-3 rounded-lg border border-[#ECE9E3] dark:border-[#252C32] bg-[#F8F7F4] dark:bg-[#121619]">
                    <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                      Active Linked Units
                    </div>
                    <div className="mt-0.5 text-base font-bold font-mono-num">
                      {stats.totalUnits} Units
                    </div>
                    <div className="text-[11px] text-[#15803D] dark:text-[#4ADE80]">
                      {stats.verifiedCount} TLC Verified
                    </div>
                  </div>

                  <div className="p-3 rounded-lg border border-[#ECE9E3] dark:border-[#252C32] bg-[#F8F7F4] dark:bg-[#121619]">
                    <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                      Actual Lease Rate (Carpet)
                    </div>
                    <div className="mt-0.5 text-sm font-bold font-mono-num">
                      {stats.leaseCarpetRateRangeText || 'No Active Leases'}
                    </div>
                    {stats.leaseRentRangeText && (
                      <div className="text-[11px] font-mono-num text-[#646D72] dark:text-[#9AA3A8] truncate">
                        {stats.leaseRentRangeText}
                      </div>
                    )}
                  </div>

                  <div className="p-3 rounded-lg border border-[#ECE9E3] dark:border-[#252C32] bg-[#F8F7F4] dark:bg-[#121619]">
                    <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                      Actual Asking Sale Range
                    </div>
                    <div className="mt-0.5 text-sm font-bold font-mono-num">
                      {stats.salePriceRangeText || selectedProject.priceRange}
                    </div>
                    <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                      {stats.saleCount} sale listing(s)
                    </div>
                  </div>

                  <div className="p-3 rounded-lg border border-[#ECE9E3] dark:border-[#252C32] bg-[#F8F7F4] dark:bg-[#121619]">
                    <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                      Building Specifications
                    </div>
                    <div className="mt-0.5 text-sm font-bold font-mono-num">
                      {selectedProject.totalFloors ? `${selectedProject.totalFloors} Floors` : selectedProject.constructionStatus}
                    </div>
                    <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8] truncate">
                      {selectedProject.configurationsSummary}
                    </div>
                  </div>
                </section>

                {/* Project Actions: Enquire, Request Site Visit, WhatsApp, Map */}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setProjEnquiryMode('Enquiry');
                      setProjEnquiryOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>Enquire About Project</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setProjEnquiryMode('Site Visit');
                      setProjEnquiryOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#202629] dark:bg-[#F5F5F2] text-white dark:text-[#121619] text-xs font-semibold"
                  >
                    <Calendar className="w-3.5 h-3.5" />
                    <span>Request Site Visit</span>
                  </button>

                  {onShareProject && (
                    <button
                      type="button"
                      onClick={() => onShareProject(selectedProject, stats.verifiedCount)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#25D366] hover:bg-[#1EBE5B] text-white text-xs font-semibold"
                    >
                      <WhatsAppIcon className="w-3.5 h-3.5" />
                      <span>Share Project</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      const target = selectedProject;
                      setSelectedProject(null);
                      openProjectPage(target);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-medium hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open Full Page</span>
                  </button>

                  <a
                    href={mapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-medium hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Google Maps</span>
                  </a>
                </div>

                {/* Inline Project Enquiry / Site Visit Form */}
                {projEnquiryOpen && (
                  <div className="rounded-xl border border-[#E96932]/40 bg-[#FFF8F5] dark:bg-[#1E1917] p-4 space-y-3 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold">
                        {projEnquiryMode} · {selectedProject.officialName}
                      </span>
                      <button
                        type="button"
                        onClick={() => setProjEnquiryOpen(false)}
                        className="text-[#646D72] hover:text-[#202629]"
                      >
                        Close
                      </button>
                    </div>
                    {projEnquiryDone ? (
                      <div className="flex items-center gap-2 text-[#15803D] dark:text-[#4ADE80] font-semibold">
                        <CheckCircle2 className="w-4 h-4" />
                        <span>
                          Your {projEnquiryMode.toLowerCase()} for {selectedProject.officialName} has been logged with TLC Advisory.
                        </span>
                      </div>
                    ) : (
                      <form onSubmit={handleProjectEnquirySubmit} className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-end">
                        <div>
                          <label className="block font-medium mb-1">Your Name *</label>
                          <input
                            type="text"
                            required
                            value={clientName}
                            onChange={(e) => setClientName(e.target.value)}
                            className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-2.5 py-1.5"
                          />
                        </div>
                        <div>
                          <label className="block font-medium mb-1">10-Digit Mobile *</label>
                          <input
                            type="tel"
                            required
                            value={clientPhone}
                            onChange={(e) => setClientPhone(e.target.value)}
                            className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-2.5 py-1.5 font-mono-num"
                          />
                        </div>
                        <div>
                          <label className="block font-medium mb-1">Area / Requirement</label>
                          <input
                            type="text"
                            placeholder="e.g. 2,500 sq.ft. office"
                            value={enquiryNotes}
                            onChange={(e) => setEnquiryNotes(e.target.value)}
                            className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-2.5 py-1.5"
                          />
                        </div>
                        <button
                          type="submit"
                          className="px-4 py-1.5 rounded-lg bg-[#E96932] text-[#121619] font-semibold"
                        >
                          Submit {projEnquiryMode}
                        </button>
                      </form>
                    )}
                  </div>
                )}

                {/* Available Offices, Shops & Properties with Lease/Sale Inventory Filters */}
                <section className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#ECE9E3] dark:border-[#252C32]">
                    <h3 className="text-sm font-bold flex items-center gap-1.5">
                      <Building2 className="w-4 h-4 text-[#E96932]" />
                      <span>
                        Available Inventory in {selectedProject.officialName} ({filteredUnits.length} of {allUnits.length})
                      </span>
                    </h3>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {/* Lease / Sale Filter */}
                      <div className="inline-flex items-center p-0.5 rounded-lg bg-[#F4F2EE] dark:bg-[#121619] text-[11px]">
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
                            {tx === 'All' ? 'All Deals' : tx}
                          </button>
                        ))}
                      </div>

                      {/* Unit Type Filter */}
                      <div className="inline-flex items-center p-0.5 rounded-lg bg-[#F4F2EE] dark:bg-[#121619] text-[11px]">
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
                        No units match the selected transaction or property type filter in {selectedProject.officialName}.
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
                            onClick={() => {
                              setSelectedProject(null);
                              onOpenProperty(u);
                            }}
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
                                <span
                                  className={`text-[11px] font-medium ${
                                    u.verificationStatus === VerificationStatus.VERIFIED
                                      ? 'text-[#15803D] dark:text-[#4ADE80]'
                                      : 'text-[#B45309] dark:text-[#FBBF24]'
                                  }`}
                                >
                                  {u.verificationStatus === VerificationStatus.VERIFIED
                                    ? 'TLC Verified'
                                    : 'Reverification Required'}
                                </span>
                              </div>
                              <div className="mt-0.5 text-[#646D72] dark:text-[#9AA3A8]">
                                Carpet: <strong className="font-mono-num">{formatNumber(u.carpetAreaSqFt)} sq.ft.</strong>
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
                                  {formatRateValue(rateCarpet)}/sq.ft (Carpet)
                                </div>
                              )}
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        setFilter((f) => ({ ...f, query: selectedProject.officialName }));
                        setSelectedProject(null);
                        setRoute('explore');
                      }}
                      className="text-xs font-semibold text-[#B84514] dark:text-[#F48A5D] hover:underline"
                    >
                      Open all {selectedProject.officialName} units in full Explorer →
                    </button>
                  </div>
                </section>
              </aside>
            </div>
          );
        })()}

      {/* Add Project Modal */}
      {addOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print">
          <div className="fixed inset-0 bg-black/45" onClick={() => setAddOpen(false)} />
          <form
            onSubmit={handleAddProject}
            className="relative z-10 w-full max-w-md rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-6 space-y-3 text-xs"
          >
            <div className="flex items-center justify-between pb-2 border-b border-[#ECE9E3] dark:border-[#252C32]">
              <h3 className="text-base font-bold">Add Directory Project</h3>
              <button type="button" onClick={() => setAddOpen(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block font-medium mb-1">Official Project Name *</label>
              <input
                type="text"
                required
                value={officialName}
                onChange={(e) => setOfficialName(e.target.value)}
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-medium mb-1">Developer</label>
                <input
                  type="text"
                  value={developerName}
                  onChange={(e) => setDeveloperName(e.target.value)}
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Division</label>
                <select
                  value={division}
                  onChange={(e) => setDivision(e.target.value as 'Commercial' | 'Residential')}
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
                >
                  <option value="Commercial">Commercial</option>
                  <option value="Residential">Residential</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-medium mb-1">Locality</label>
                <input
                  type="text"
                  value={locality}
                  onChange={(e) => setLocality(e.target.value)}
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">RERA Number</label>
                <input
                  type="text"
                  value={reraNumber}
                  onChange={(e) => setReraNumber(e.target.value)}
                  placeholder="e.g. P521000..."
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 font-mono-num"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-medium mb-1">Construction Status</label>
                <select
                  value={constructionStatus}
                  onChange={(e) =>
                    setConstructionStatus(e.target.value as DirectoryProject['constructionStatus'])
                  }
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
                >
                  <option value="Ready to Move">Ready to Move</option>
                  <option value="Completed">Completed</option>
                  <option value="Under Construction">Under Construction</option>
                  <option value="New Launch">New Launch</option>
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">Area Range</label>
                <input
                  type="text"
                  value={areaRange}
                  onChange={(e) => setAreaRange(e.target.value)}
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
                />
              </div>
            </div>
            <div>
              <label className="block font-medium mb-1">Price Guidance</label>
              <input
                type="text"
                value={priceRange}
                onChange={(e) => setPriceRange(e.target.value)}
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="px-3 py-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#E96932] text-[#121619] font-semibold"
              >
                Save Project
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
