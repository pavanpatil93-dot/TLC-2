import React, { useMemo, useState } from 'react';
import { Building2, ExternalLink, Plus, Search, X } from 'lucide-react';
import { DirectoryProject, PropertyItem } from '../types/tlc';
import { formatIndianCurrency, isRentalTab, primaryAmountForProperty } from '../utils/calculations';
import { useTlcStore } from '../store/useTlcStore';

interface ProjectDirectoryScreenProps {
  onOpenProperty: (p: PropertyItem) => void;
}

export const ProjectDirectoryScreen: React.FC<ProjectDirectoryScreenProps> = ({
  onOpenProperty,
}) => {
  const { projects, developers, properties, upsertProject, setFilter, setRoute } = useTlcStore();

  const [tab, setTab] = useState<'projects' | 'developers'>('projects');
  const [divisionFilter, setDivisionFilter] = useState<'All' | 'Commercial' | 'Residential'>('All');
  const [search, setSearch] = useState('');
  const [selectedProject, setSelectedProject] = useState<DirectoryProject | null>(null);
  const [addOpen, setAddOpen] = useState(false);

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

  const linkedUnitsForProject = (prj: DirectoryProject) => {
    const needle = prj.officialName.toLowerCase();
    const alt = (prj.alternateName || '').toLowerCase();
    return properties.filter((p) => {
      const pn = p.projectName.toLowerCase();
      return (
        pn.includes(needle) ||
        needle.includes(pn) ||
        (alt && (pn.includes(alt) || alt.includes(pn)))
      );
    });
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
              Projects ({projects.length})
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
              {(['All', 'Commercial', 'Residential'] as const).map((div) => (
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
                  {div}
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
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredProjects.map((prj) => {
            const linked = linkedUnitsForProject(prj);
            return (
              <article
                key={prj.id}
                onClick={() => setSelectedProject(prj)}
                className="cursor-pointer rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 hover:border-[#C8C2B8] dark:hover:border-[#3A444C] transition-colors flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between text-xs text-[#646D72] dark:text-[#9AA3A8]">
                    <span>
                      {prj.division} · {prj.locality}
                    </span>
                    <span className="font-mono-num">{prj.constructionStatus}</span>
                  </div>
                  <h3 className="mt-1.5 text-[15px] font-semibold text-[#202629] dark:text-[#F5F5F2]">
                    {prj.officialName}
                  </h3>
                  <div className="mt-0.5 text-xs text-[#646D72] dark:text-[#9AA3A8]">
                    {prj.developerName}
                  </div>
                  <div className="mt-3 pt-3 border-t border-[#F0EDE7] dark:border-[#232A30] space-y-1 text-xs">
                    <div className="flex justify-between">
                      <span className="text-[#646D72] dark:text-[#9AA3A8]">Configuration</span>
                      <span className="font-medium text-right">{prj.configurationsSummary}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#646D72] dark:text-[#9AA3A8]">Area Range</span>
                      <span className="font-mono-num text-right">{prj.areaRange}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#646D72] dark:text-[#9AA3A8]">RERA</span>
                      <span className="font-mono-num">{prj.reraNumber}</span>
                    </div>
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-[#F0EDE7] dark:border-[#232A30] flex items-center justify-between text-xs">
                  <span className="font-medium text-[#16A34A]">{prj.verificationStatus}</span>
                  <span className="font-mono-num font-semibold text-[#B84514] dark:text-[#F48A5D]">
                    {linked.length} active units →
                  </span>
                </div>
              </article>
            );
          })}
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

      {/* Project Detail Drawer */}
      {selectedProject && (
        <div className="fixed inset-0 z-50 flex justify-end no-print">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={() => setSelectedProject(null)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-full max-w-xl h-full overflow-y-auto bg-white dark:bg-[#171C20] border-l border-[#E6E3DD] dark:border-[#272E34] p-6 space-y-5">
            <div className="flex items-start justify-between pb-4 border-b border-[#ECE9E3] dark:border-[#252C32]">
              <div>
                <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                  {selectedProject.division} · {selectedProject.locality} · RERA:{' '}
                  <span className="font-mono-num">{selectedProject.reraNumber}</span>
                </div>
                <h2 className="mt-1 text-xl font-bold">{selectedProject.officialName}</h2>
                <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                  {selectedProject.developerName} · {selectedProject.subcategory}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedProject(null)}
                className="p-1.5 rounded-lg hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-lg bg-[#F8F7F4] dark:bg-[#121619]">
                <div className="text-[#646D72] dark:text-[#9AA3A8]">Status / Possession</div>
                <div className="mt-1 font-semibold">{selectedProject.expectedPossession}</div>
              </div>
              <div className="p-3 rounded-lg bg-[#F8F7F4] dark:bg-[#121619]">
                <div className="text-[#646D72] dark:text-[#9AA3A8]">Price Guidance</div>
                <div className="mt-1 font-semibold font-mono-num">{selectedProject.priceRange}</div>
              </div>
            </div>

            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold flex items-center gap-1.5">
                <Building2 className="w-4 h-4 text-[#E96932]" />
                <span>Linked Inventory ({linkedUnitsForProject(selectedProject).length})</span>
              </h3>
              <button
                type="button"
                onClick={() => {
                  setFilter((f) => ({ ...f, query: selectedProject.officialName }));
                  setSelectedProject(null);
                  setRoute('explore');
                }}
                className="text-xs font-semibold text-[#B84514] dark:text-[#F48A5D] hover:underline"
              >
                Filter in Explorer →
              </button>
            </div>

            <div className="divide-y divide-[#F0EDE7] dark:divide-[#232A30] border border-[#E6E3DD] dark:border-[#272E34] rounded-xl">
              {linkedUnitsForProject(selectedProject).length === 0 ? (
                <div className="p-6 text-center text-xs text-[#646D72] dark:text-[#9AA3A8]">
                  No individual units logged under this project yet.
                </div>
              ) : (
                linkedUnitsForProject(selectedProject)
                  .slice(0, 20)
                  .map((u) => {
                    const isRental = isRentalTab(u.tab);
                    const amt = primaryAmountForProperty(u);
                    return (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => {
                          setSelectedProject(null);
                          onOpenProperty(u);
                        }}
                        className="w-full text-left px-4 py-3 hover:bg-[#F8F7F4] dark:hover:bg-[#1D2429] flex items-center justify-between text-xs"
                      >
                        <div>
                          <div className="font-mono-num font-semibold">
                            {u.propertyCode} · Unit {u.unitNumber || '-'}
                          </div>
                          <div className="text-[#646D72] dark:text-[#9AA3A8]">
                            {u.carpetAreaSqFt} sq.ft · {u.furnishing} · {u.availabilityStatus}
                          </div>
                        </div>
                        <div className="font-mono-num font-semibold">
                          {amt > 0 ? formatIndianCurrency(amt, isRental) : 'On Request'}
                        </div>
                      </button>
                    );
                  })
              )}
            </div>
          </aside>
        </div>
      )}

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
