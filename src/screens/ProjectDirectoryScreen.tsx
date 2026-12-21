import { positiveRange, projectLeaseRateDisplay } from '../utils/projectRangeDisplay';
import { projectSpecificationFields, developerStockStates } from '../utils/operationalSpecificationFields';
import { apiRequest, getSessionGeneration } from '../lib/apiClient';
import { isPublicDiscoveryRow } from '../utils/publicPropertySearch';
import React, { useMemo, useState } from 'react';
import {
  ExternalLink,
  Plus,
  Search,
  X,
} from 'lucide-react';
import {
  AreaRateBasis,
  DirectoryProject,
  PropertyItem,
  VerificationStatus,
  UserRole,
} from '../types/tlc';
import {
  calculateRateForBasis,
  formatIndianCurrency,
  formatNumber,
  isRentalTab,
  primaryAmountForProperty,
} from '../utils/calculations';
import {
  matchProjectForProperty,
  resolveProjectPageMedia,
} from '../utils/projectMedia';
import { useTlcStore } from '../store/useTlcStore';
import { ProjectCard, ProjectMarketTelemetry } from '../components/ProjectCard';
import { ResponsiveDataList } from '../components/ResponsiveDataList';
import { ProjectQuickViewModal } from '../components/ProjectQuickViewModal';
import { SuperAdminPocDirectory } from '../components/SuperAdminPocDirectory';
import { SuperAdminProjectCleanup } from '../components/SuperAdminProjectCleanup';
import { AdminProjectManagementWorkspace } from '../components/AdminProjectManagementWorkspace';
import { getProjectWorkspaceCapabilities } from '../utils/projectManagementWorkspace';

interface ProjectDirectoryScreenProps {
  onOpenProperty: (p: PropertyItem) => void;
  onShareProject?: (project: DirectoryProject, verifiedUnitsCount: number) => void;
}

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
    openProjectPage,
    openPropertyPage,
    setFilter,
    setRoute,
    isStaffSession,
    portalView,
    activeAccount,
  } = useTlcStore();

  const totalProjectCount = projectStats.total || projects.length;
  const commercialProjectCount = useMemo(
    () =>
      projectStats.commercial ||
      projects.filter((p) => p.division === 'Commercial').length,
    [projectStats.commercial, projects]
  );

  const isStaff = isStaffSession && portalView === 'admin';
  const workspaceCapabilities = useMemo(
    () => getProjectWorkspaceCapabilities(activeAccount.role, activeAccount.status, portalView),
    [activeAccount.role, activeAccount.status, portalView]
  );
  const [workspaceMode, setWorkspaceMode] = useState<'management' | 'public'>('management');

  const [tab, setTab] = useState<'projects' | 'developers'>('projects');
  const [divisionFilter, setDivisionFilter] = useState<'All' | 'Commercial' | 'Residential'>('Commercial');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const statusOptions = Array.from(new Set(projects.filter(p => p.division === 'Commercial').map(p => p.constructionStatus).filter(Boolean))).sort();
  const [visibleCount, setVisibleCount] = useState(48);
  const [selectedProject, setSelectedProject] = useState<DirectoryProject | null>(null);
  const [assetsId,setAssetsId]=useState('');
  const [manageId,setManageId]=useState('');
  const reviewState = (project: DirectoryProject) => (project as DirectoryProject & {publicationState?:string}).publicationState ?? 'Draft';
  const [editing, setEditing] = useState<DirectoryProject | null>(null);
  const lockIdentity = editing?.id.startsWith('TLC-PRJ-DRAFT-') ?? false;
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const canEdit = isStaff && activeAccount.role === UserRole.SUPER_ADMIN && activeAccount.status === 'Active';
  const [addOpen, setAddOpen] = useState(false);

  // Add project form state
  const [officialName, setOfficialName] = useState('');
  const [developerName, setDeveloperName] = useState('');
  const [division, setDivision] = useState<'Commercial' | 'Residential'>('Commercial');
  const [locality, setLocality] = useState('');
  const [reraNumber, setReraNumber] = useState('');
  const [constructionStatus, setConstructionStatus] =
    useState<DirectoryProject['constructionStatus'] | ''>('');
  const [areaRange, setAreaRange] = useState('');
  const [priceRange, setPriceRange] = useState('');

  const [queue, setQueue] = useState('All projects');
  const queueActive = canEdit && queue !== 'All projects';
  const filteredProjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects.filter((prj) => {
      if (String((prj as any).publicationState || 'Published').toLowerCase().includes('archiv')) return false;
      if (queueActive && (prj.division !== 'Commercial' || !prj.id.startsWith('TLC-PRJ-DRAFT-') || reviewState(prj) !== queue)) return false;
      if (!isStaff && prj.division !== 'Commercial') return false;
      if (divisionFilter !== 'All' && prj.division !== divisionFilter) return false;
      if (statusFilter && prj.constructionStatus !== statusFilter) return false;
      if (q) {
        const hay = `${prj.officialName} ${prj.alternateName ?? ''} ${prj.developerName} ${prj.locality} ${prj.reraNumber}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [projects, divisionFilter, search, statusFilter, isStaff, queueActive, queue]);

  const visibleProjects = useMemo(
    () => filteredProjects.slice(0, visibleCount),
    [filteredProjects, visibleCount]
  );

  const linkedUnitsForProject = (prj: DirectoryProject) => {
    return properties.filter((p) => {
      if (!isStaff && !isPublicDiscoveryRow(p)) return false;
      const matched = matchProjectForProperty(p, projects);
      if (matched) return matched.id === prj.id;
      const needle = prj.officialName.trim().toLowerCase();
      const alt = (prj.alternateName || '').trim().toLowerCase();
      const pn = (p.projectName || '').trim().toLowerCase();
      if (!pn) return false;
      return Boolean((needle && pn === needle) || (alt && pn === alt));
    });
  };

  /**
   * Computes actual asking rent, built-up rate/sq.ft., sale price, and carpet area summary
   * strictly from the real linked inventory records for a project.
   */
  const computeActualProjectMarketStats = (units: PropertyItem[]): ProjectMarketTelemetry => {
    const leaseUnits = units.filter((u) => isRentalTab(u.tab) && primaryAmountForProperty(u) > 0);
    const saleUnits = units.filter((u) => !isRentalTab(u.tab) && primaryAmountForProperty(u) > 0);
    const carpets = units.map((u) => u.carpetAreaSqFt).filter((c) => c > 0);

    const leaseRents = leaseUnits.map((u) => primaryAmountForProperty(u));
    const leaseRatesBuiltUp = leaseUnits
      .map((u) => calculateRateForBasis(u, AreaRateBasis.BUILT_UP))
      .filter((r): r is number => r != null && r > 0);

    const salePrices = saleUnits.map((u) => primaryAmountForProperty(u));

    return {
      totalUnits: units.length,
      leaseCount: leaseUnits.length,
      saleCount: saleUnits.length,
      verifiedCount: units.filter((u) => u.verificationStatus === VerificationStatus.VERIFIED).length,
      carpetRangeText: positiveRange(carpets,formatNumber) ? positiveRange(carpets,formatNumber)+' sq.ft. Carpet' : 'Area on Request',
      leaseRentRangeText: positiveRange(leaseRents,n=>formatIndianCurrency(n,true)),
      leaseCarpetRateRangeText: projectLeaseRateDisplay(leaseRatesBuiltUp),
      salePriceRangeText: positiveRange(salePrices,n=>formatIndianCurrency(n,false)),
    };
  };

  const [projectSpecs,setProjectSpecs]=useState<Record<string,string>>({});
  const [expectedPossession,setExpectedPossession]=useState('');
  const [configurationsSummary,setConfigurationsSummary]=useState('');
  const openEditor = (project: DirectoryProject) => {
    setEditing(project);setProjectSpecs(Object.fromEntries([...projectSpecificationFields.map(([k])=>[k,project[k]||'']),['developerStockStatus',project.developerStockStatus||'']]));
    setOfficialName(project.officialName ?? '');
    setDeveloperName(project.developerName ?? '');
    setLocality(project.locality ?? '');
    setReraNumber(project.reraNumber ?? '');
    setConstructionStatus(project.constructionStatus);
    setAreaRange(project.areaRange ?? '');
    setPriceRange(project.priceRange ?? '');
    setExpectedPossession(project.expectedPossession || '');setConfigurationsSummary(project.configurationsSummary || '');
    setSaveError('');
    setAddOpen(true);
  };

  const closeEditor = () => {
    setEditing(null);setProjectSpecs({});
    setAddOpen(false);
    setOfficialName('');
    setDeveloperName('');
    setLocality('');
    setReraNumber('');
    setConstructionStatus('');
    setAreaRange('');
    setPriceRange('');setExpectedPossession('');setConfigurationsSummary('');
    setSaveError('');
  };

  const [reviewBusy,setReviewBusy]=useState(false);
  const [reviewError,setReviewError]=useState('');
  const [reviewReason,setReviewReason]=useState('');
  const [reviewId,setReviewId]=useState('');
  const changeReview=async(project:DirectoryProject,action:'submit'|'withdraw'|'reopen'|'approve'|'publish')=>{
    if(!canEdit||reviewBusy||!reviewReason.trim())return;
    const session=getSessionGeneration();
    setReviewBusy(true);setReviewError('');
    try{
      const result=await apiRequest<{state:string}>('/api/admin/projects/'+encodeURIComponent(project.id)+'/publication',{method:'POST',body:JSON.stringify({action,reason:reviewReason.trim()})});
      if(session!==getSessionGeneration())return;
      if(!result.ok||!result.data?.state){setReviewError(result.message||'Transition not confirmed.');return;}
      upsertProject({...project,publicationState:result.data.state} as DirectoryProject);
      setReviewReason('');setReviewId('');
    }catch{if(session===getSessionGeneration())setReviewError('Transition not confirmed. Refresh before retrying.');}
    finally{setReviewBusy(false);}
  };

    const fields:Record<string,string>={officialName,developerName,locality,reraNumber,constructionStatus,areaRange,priceRange,expectedPossession,configurationsSummary,...projectSpecs};
    const changes=editing?Object.fromEntries(Object.entries(fields).filter(([k,v])=>v.trim()!==String(editing[k as keyof DirectoryProject]??'').trim())):fields;
    const reviewRows=Object.entries(changes).filter(([,value])=>editing||value.trim());
    const labels:Record<string,string>={
      ...Object.fromEntries(projectSpecificationFields),officialName:'Project name',developerName:'Developer',
      locality:'Locality',reraNumber:'RERA number',constructionStatus:'Construction status',
      areaRange:'Area range',priceRange:'Price guidance',expectedPossession:'Expected possession',
      configurationsSummary:'Configurations',developerStockStatus:'Developer stock'
    };

  const handleAddProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || !officialName.trim() || !locality.trim() || !constructionStatus || saving) return;
    const session=getSessionGeneration();
    if(editing&&!Object.keys(changes).length){closeEditor();return;}
    setSaving(true);setSaveError('');
    try {
      const result=await apiRequest<{project:DirectoryProject}>(editing?'/api/admin/projects/'+encodeURIComponent(editing.id):'/api/admin/projects',{method:editing?'PATCH':'POST',body:JSON.stringify(changes)});
      if(session!==getSessionGeneration())return;
      const project=result.data?.project;
      if(!result.ok||!project?.id||(editing?project.id!==editing.id:!project.id.startsWith('TLC-PRJ-DRAFT-'))){setSaveError(result.message||'Save not confirmed. Your entries are preserved.');return;}
      upsertProject(project);closeEditor();
    }catch{if(session===getSessionGeneration())setSaveError('Save not confirmed. Check the connection and search before retrying.');}
    finally{setSaving(false);}
  };

  if (workspaceCapabilities.canViewWorkspace && workspaceMode === 'management') {
    return (
      <div className="space-y-4">
        <AdminProjectManagementWorkspace
          onOpenPublicPreview={(prj) => setSelectedProject(prj)}
          onSwitchToPublicView={() => {
            setTab('projects');
            setWorkspaceMode('public');
          }}
          onOpenDevelopersTab={() => {
            setTab('developers');
            setWorkspaceMode('public');
          }}
        />
        {selectedProject &&
          (() => {
            const allUnits = linkedUnitsForProject(selectedProject);
            const stats = computeActualProjectMarketStats(allUnits);
            return (
              <ProjectQuickViewModal
                project={selectedProject}
                units={allUnits}
                stats={stats}
                onClose={() => setSelectedProject(null)}
                onOpenFullPage={(prj) => openProjectPage(prj)}
                onOpenUnitQuickView={(unit) => onOpenProperty(unit)}
                onOpenUnitFullPage={(unit) => openPropertyPage(unit)}
                onShareProject={onShareProject}
                onOpenInExplorer={(prj) => {
                  setFilter((f) => ({ ...f, query: prj.officialName }));
                  setRoute('explore');
                }}
              />
            );
          })()}
      </div>
    );
  }

  return (
    <div className="space-y-3 sm:space-y-4">
      {workspaceCapabilities.canViewWorkspace && (
        <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-[#F8F7F4] dark:bg-[#121619] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span>
            Viewing <strong>Public Directory Preview</strong> ({tab === 'developers' ? 'Developers' : 'Commercial Projects'}).
          </span>
          <button
            type="button"
            onClick={() => setWorkspaceMode('management')}
            className="min-h-10 px-3 rounded-lg bg-[#E96932] text-[#121619] font-semibold whitespace-nowrap"
          >
            Back to Project Management Workspace
          </button>
        </div>
      )}
      <div className="sm:hidden px-1"><h1 className="text-2xl font-bold tracking-tight">Commercial projects</h1><p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Explore Pune buildings, developers and available spaces.</p></div>
      <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-2.5 sm:p-4 flex flex-col md:flex-row md:items-center justify-between gap-2 sm:gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center p-1 rounded-lg bg-[#F4F2EE] dark:bg-[#121619]">
            <button
              type="button"
              onClick={() => setTab('projects')}
              aria-pressed={tab === 'projects'}
              className={`min-h-11 px-3 rounded-md text-xs font-medium ${
                tab === 'projects'
                  ? 'bg-white dark:bg-[#20272C] text-[#202629] dark:text-[#F5F5F2] shadow-xs'
                  : 'text-[#646D72] dark:text-[#9AA3A8]'
              }`}
            >
              Projects ({isStaff ? totalProjectCount : commercialProjectCount})
            </button>
            <button
              type="button"
              onClick={() => setTab('developers')}
              aria-pressed={tab === 'developers'}
              className={`min-h-11 px-3 rounded-md text-xs font-medium ${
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
                  ['Commercial', commercialProjectCount],
                ] as const
              ).map(([div, count]) => (
                <button
                  key={div}
                  type="button"
                  onClick={() => { setDivisionFilter(div); setVisibleCount(48); }}
                  aria-pressed={divisionFilter === div}
                  className={`min-h-11 px-2.5 rounded-md text-xs font-medium ${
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

        {canEdit && <div role="group" aria-label="Project review queue" className="flex flex-wrap gap-2">
          {['All projects','Draft','Under Review','Approved','Published','Withdrawn'].map(label => (
            <button key={label} type="button" aria-pressed={queue===label}
              onClick={()=>{setQueue(label); setVisibleCount(48);}}
              className={'min-h-11 rounded-lg border px-3 text-sm font-semibold '+(queue===label?'bg-[#B84514] text-white':'border-slate-300')}>
              {label}
            </button>
          ))}
        </div>}
        <div className="flex items-center gap-2">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-3.5 h-3.5 text-[#737C82] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              placeholder="Project, developer or locality"
              aria-label="Search projects and developers"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setVisibleCount(48); }}
              className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] pl-8 pr-3 text-base sm:text-sm focus-visible:outline-2 focus-visible:outline-[#E96932]"
            />
          </div>
          {canEdit && <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="inline-flex min-h-11 items-center gap-1 px-3 rounded-lg bg-[#E96932] text-[#121619] text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Project</span>
          </button>}
        </div>
      </div>

      {tab === 'projects' ? (
        <div className="space-y-4">
          <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3 space-y-2">
            <fieldset className="min-w-0">
              <legend className="mb-2 text-xs font-semibold">Construction status</legend>
              <div className="flex min-w-0 gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:flex-wrap">
                {['', ...statusOptions].map(status => (
                  <button key={status || 'all'} type="button" aria-pressed={statusFilter === status}
                    onClick={() => { setStatusFilter(status); setVisibleCount(48); }}
                    className={`min-h-11 shrink-0 whitespace-nowrap rounded-lg border px-3 text-xs sm:text-sm font-medium focus-visible:outline-2 focus-visible:outline-[#E96932] ${statusFilter === status ? 'border-[#E96932] bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]' : 'border-[#DCD8D0] dark:border-[#2F373D] text-[#525A5F] dark:text-[#A5AEB4]'}`}>
                    {status || 'All statuses'}
                  </button>
                ))}
              </div>
            </fieldset>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span role="status" aria-live="polite" className="font-medium">{filteredProjects.length} matching projects</span>
              {(search || statusFilter || queueActive) && <button type="button" className="min-h-11 px-3 font-semibold text-[#B84514] dark:text-[#F48A5D]" onClick={() => { setQueue('All projects'); setSearch(''); setStatusFilter(''); setVisibleCount(48); }}>Clear filters</button>}
            </div>
          </div>
          {filteredProjects.length === 0 && (
            <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-6 text-center">
              <h3 className="text-base font-semibold">{projects.length === 0 ? 'Project directory unavailable' : 'No matching projects'}</h3>
              <p className="mt-1 text-sm text-[#646D72] dark:text-[#9AA3A8]">{projects.length === 0 ? 'Project records are not currently loaded. Please try again later.' : 'Try a different project name, locality or construction status.'}</p>
              {(search || statusFilter || queueActive) && <button type="button" onClick={() => { setQueue('All projects'); setSearch(''); setStatusFilter(''); setVisibleCount(48); }} className="mt-3 min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] px-4 text-sm font-semibold">Reset search</button>}
            </div>
          )}
          {canEdit ? <>
            <ResponsiveDataList items={visibleProjects} keyExtractor={prj=>prj.id}
              columns={[
                {key:'project',header:'Project',render:prj=><div><strong className="break-words">{prj.officialName}</strong><div className="text-xs opacity-70">{prj.developerName}</div></div>},
                {key:'locality',header:'Locality',render:prj=>prj.locality},
                {key:'status',header:'Status',render:prj=><div>{prj.constructionStatus || 'Not provided'}<div className="text-xs opacity-70">{prj.developerStockStatus || ''}</div></div>},
                {key:'actions',header:'Actions',render:prj=><button type="button" aria-label={`Manage ${prj.officialName}`} aria-expanded={manageId===prj.id} className="min-h-11 rounded-lg border px-3 font-semibold" onClick={()=>{setManageId(prj.id);setAssetsId('');setReviewId('');requestAnimationFrame(()=>document.getElementById('project-management-panel')?.scrollIntoView({block:'start'}));}}>Manage</button>},
              ]}
              renderMobileCard={prj=><div className="rounded-lg border p-3 space-y-2"><strong>{prj.officialName}</strong><p className="text-xs">{prj.developerName} · {prj.locality} · {prj.constructionStatus}</p><button type="button" aria-label={`Manage ${prj.officialName}`} aria-expanded={manageId===prj.id} className="min-h-11 rounded-lg border px-3 font-semibold" onClick={()=>{setManageId(prj.id);setAssetsId('');setReviewId('');requestAnimationFrame(()=>document.getElementById('project-management-panel')?.scrollIntoView({block:'start'}));}}>Manage project</button></div>}/>
            {projects.filter(prj=>prj.id===manageId).map(prj=><section key={prj.id} id="project-management-panel" className="scroll-mt-24 rounded-xl border p-3 sm:p-5 space-y-3" aria-label={'Manage '+prj.officialName}>
              <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-lg font-bold">{prj.officialName}</h3><button type="button" className="min-h-11 rounded-lg border px-3" onClick={()=>{setManageId('');setAssetsId('');setReviewId('');}}>Close management</button></div>
              <div className="flex flex-wrap gap-2">
                {(!prj.id.startsWith('TLC-PRJ-DRAFT-') || reviewState(prj)==='Draft') && <button type="button" onClick={()=>openEditor(prj)} className="min-h-11 rounded-lg bg-[#E96932] px-3 font-semibold text-[#121619]">Edit project</button>}
                <button type="button" className="min-h-11 rounded-lg border px-3" onClick={()=>setSelectedProject(prj)}>Quick View</button>
                <button type="button" className="min-h-11 rounded-lg border px-3" onClick={()=>openProjectPage(prj)}>View project</button>
              </div>
                {canEdit &&
                  <SourcingAccess key={JSON.stringify([prj.id,activeAccount.id,getSessionGeneration(),prj.developerStockStatus])} project={prj} admin={canEdit}/>}
                {canEdit && <PrivateContacts key={JSON.stringify([prj.id,getSessionGeneration()])} project={prj}/>}
                {canEdit && <section className="rounded-lg border">
                  <button type="button" className="min-h-11 w-full px-3 text-left text-sm font-semibold" aria-expanded={assetsId===prj.id} onClick={()=>setAssetsId(assetsId===prj.id?'':prj.id)}>{assetsId===prj.id?'Close':'Manage'} photos &amp; specifications</button>
                  {assetsId===prj.id&&<ProjectAssets key={prj.id} project={prj} published={!prj.id.startsWith('TLC-PRJ-DRAFT-')||reviewState(prj)==='Published'}/>}
                </section>}
                {canEdit && prj.id.startsWith('TLC-PRJ-DRAFT-') && <div className="rounded-lg border p-3 text-sm">
                  <p className="font-semibold">{reviewState(prj)==='Published'?'Public project':'Private project'} · {(prj as DirectoryProject & {publicationState?:string}).publicationState||'Draft'}</p>
                  <button type="button" className="min-h-11 underline" disabled={reviewBusy} onClick={()=>{setReviewId(prj.id);setReviewReason('');setReviewError('');}}>Manage review</button>
                  {reviewId===prj.id && <div className="space-y-2"><label className="block">{reviewState(prj)==='Under Review'?'For approval, enter the official HTTPS source you checked. For withdrawal, enter a reason.':'Review reason'}<textarea maxLength={500} className="block w-full rounded border p-2" value={reviewReason} onChange={e=>setReviewReason(e.target.value)}/></label>
                  <div className="flex flex-wrap gap-2"><button type="button" disabled={reviewBusy||!reviewReason.trim()||!['Draft','Withdrawn'].includes(reviewState(prj))} className="min-h-11 rounded border px-3" onClick={()=>void changeReview(prj,'submit')}>Submit for review</button>
                    {reviewState(prj)==='Under Review' && <button type="button" className="min-h-11 rounded border px-3" disabled={reviewBusy||!reviewReason.trim().startsWith('https://')} onClick={()=>void changeReview(prj,'approve')}>I verified the source · Approve</button>}
                    {reviewState(prj)==='Approved' && <button type="button" className="min-h-11 rounded bg-[#B84514] px-3 text-white" disabled={reviewBusy||!reviewReason.trim()} onClick={()=>{if(window.confirm('Publish '+prj.officialName+' in the public directory?')) void changeReview(prj,'publish');}}>Publish project</button>}
                    <button type="button" disabled={reviewBusy||!reviewReason.trim()||!['Under Review','Approved','Published'].includes(reviewState(prj))} className="min-h-11 rounded border px-3" onClick={()=>void changeReview(prj,'withdraw')}>Withdraw</button><button type="button" disabled={reviewBusy||!reviewReason.trim()||(prj as DirectoryProject & {publicationState?:string}).publicationState!=='Withdrawn'} className="min-h-11 rounded border px-3" onClick={()=>void changeReview(prj,'reopen')}>Reopen for editing</button></div>
                  {reviewError && <p role="alert">{reviewError}</p>}<p className="text-xs">Approval and publication are separate steps. Only publish after checking the official source.</p></div>}
                </div>}
                {prj.developerStockStatus === 'Sold Out' && <div className="rounded-lg border p-3 text-sm"><p className="font-semibold">Developer stock sold out</p><p className="mt-1">Lease, resale and pre-leased opportunities may still be available.</p><a className="mt-2 inline-flex min-h-11 items-center font-semibold underline" href={`https://wa.me/919766880099?text=${encodeURIComponent('Hi TLC, I would like to request lease, resale or pre-leased inventory at '+prj.officialName+' in '+prj.locality+'.')}`} target="_blank" rel="noopener noreferrer">Request inventory from TLC</a></div>}
            </section>)}
          </> : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 sm:gap-4">
            {visibleProjects.map((prj) => {
              const linked = linkedUnitsForProject(prj);
              const media = resolveProjectPageMedia(prj, centralMediaLibrary, isStaff);
              const stats = computeActualProjectMarketStats(linked);
              const towerCount = Object.keys(media.towerGalleries).length;

              return (
                <div key={prj.id} className="flex min-w-0 flex-col gap-2">
                <ProjectCard
                  key={prj.id}
                  project={prj}
                  coverPhoto={media.coverPhoto}
                  commonPhotoCount={media.projectGallery.length}
                  towerCount={towerCount}
                  stats={stats}
                  onQuickView={() => setSelectedProject(prj)}
                  onOpenFullPage={() => openProjectPage(prj)}
                  onShareWhatsApp={
                    onShareProject
                      ? () => onShareProject(prj, stats.verifiedCount)
                      : undefined
                  }
                />
                {activeAccount.role===UserRole.DEVELOPER && activeAccount.status==='Active' && prj.developerStockStatus!=='Sold Out' &&
                  <SourcingAccess key={JSON.stringify([prj.id,activeAccount.id,getSessionGeneration(),prj.developerStockStatus])} project={prj} admin={false}/>}
                </div>
              );
            })}
          </div>
          )}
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
                  className="min-h-11 px-4 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] font-semibold text-[#202629] dark:text-[#F5F5F2] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
                >
                  Load More Projects
                </button>
                <button
                  type="button"
                  onClick={() => setVisibleCount(filteredProjects.length)}
                  className="min-h-11 px-3.5 rounded-lg bg-[#202629] dark:bg-[#F5F5F2] text-white dark:text-[#121619] font-semibold"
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

      {!isStaff && tab === 'developers' && (
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4">
          <div><h2 className="text-base font-bold">Partner with The Leasing Company</h2><p className="mt-1 text-xs text-[#646D72] dark:text-[#9AA3A8]">Commercial developers can discuss project marketing and channel partner collaboration with TLC.</p></div>
          <a href={`https://wa.me/919766880099?text=${encodeURIComponent('Hi TLC, I would like to discuss a commercial developer partnership.\nDeveloper / Company: \nProject: \nLocation: \nContact person: ')}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center rounded-lg bg-[#166534] px-4 text-sm font-semibold text-white">Discuss partnership on WhatsApp</a>
        </section>
      )}
      {/* Project Quick-View UI Modal */}
      {selectedProject &&
        (() => {
          const allUnits = linkedUnitsForProject(selectedProject);
          const stats = computeActualProjectMarketStats(allUnits);
          return (
            <ProjectQuickViewModal
              project={selectedProject}
              units={allUnits}
              stats={stats}
              onClose={() => setSelectedProject(null)}
              onOpenFullPage={(prj) => openProjectPage(prj)}
              onOpenUnitQuickView={(unit) => onOpenProperty(unit)}
              onOpenUnitFullPage={(unit) => openPropertyPage(unit)}
              onShareProject={onShareProject}
              onOpenInExplorer={(prj) => {
                setFilter((f) => ({ ...f, query: prj.officialName }));
                setRoute('explore');
              }}
            />
          );
        })()}

      {/* Add Project Modal */}
      {addOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print">
          <div className="fixed inset-0 bg-black/45" onClick={()=>{if(!saving)closeEditor();}} />
          <form
            onSubmit={handleAddProject}
            className="relative z-10 max-h-[90dvh] overflow-y-auto w-full max-w-lg rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 sm:p-6 space-y-3 text-xs"
          >
            <div className="flex items-center justify-between pb-2 border-b border-[#ECE9E3] dark:border-[#252C32]">
              <div>
                <h3 className="text-base font-bold">{editing ? 'Edit project' : 'Add Directory Project'}</h3>
                <p className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                  Completeness: {Math.round((([name, developerName, locality, status, reraNumber, areaRange, priceRange, expectedPossession, configurationsSummary].filter((v) => Boolean(String(v || '').trim())).length + (Object.values(projectSpecs).some((v) => Boolean(String(v || '').trim())) ? 1 : 0)) / 10) * 100)}%
                </p>
              </div>
              <button type="button" onClick={()=>{if(!saving)closeEditor();}}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block font-medium mb-1">Official Project Name *</label>
              <input
                type="text"
                required
                readOnly={lockIdentity} value={officialName}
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
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-medium mb-1">Locality</label>
                <input
                  type="text"
                  required readOnly={lockIdentity} value={locality}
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
                  required value={constructionStatus}
                  onChange={(e) =>
                    setConstructionStatus(e.target.value as DirectoryProject['constructionStatus'])
                  }
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
                >
                  <option value="" disabled>Select confirmed status</option>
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
            <label className="block font-medium">Expected possession<input className="mt-1 w-full min-h-11 rounded-lg border px-3 text-base bg-transparent" value={expectedPossession} onChange={e=>setExpectedPossession(e.target.value)}/></label>
            <label className="block font-medium">Configurations / specifications<textarea className="mt-1 w-full min-h-20 rounded-lg border p-3 text-base bg-transparent" value={configurationsSummary} onChange={e=>setConfigurationsSummary(e.target.value)}/></label>
            <fieldset className="space-y-3 border-t pt-3"><legend className="font-semibold text-sm">Building specifications &amp; developer stock</legend><label className="block font-medium">Developer stock<select className="mt-1 min-h-11 w-full rounded-lg border px-3 text-base bg-transparent" value={projectSpecs.developerStockStatus||''} onChange={e=>{const value=e.currentTarget.value;setProjectSpecs(v=>({...v,developerStockStatus:value}));}}>{developerStockStates.map(x=><option key={x} value={x}>{x||'Not recorded'}</option>)}</select></label><p className="text-xs text-slate-500">Sold out affects developer stock only, not leasing or resale listings.</p>{projectSpecificationFields.map(([key,label])=><label key={key} className="block font-medium">{label}<input maxLength={240} className="mt-1 min-h-11 w-full rounded-lg border px-3 text-base bg-transparent" value={projectSpecs[key]||''} onChange={e=>{const value=e.currentTarget.value;setProjectSpecs(v=>({...v,[key]:value}));}}/></label>)}</fieldset>
            {lockIdentity && <p className="text-xs text-slate-600">Project name and locality identify this private draft and cannot be edited here.</p>}
              {!editing && <p className="text-xs text-slate-600">New projects are saved privately for review. They are not published automatically.</p>}
            <details className="rounded-lg border p-3">
              <summary className="cursor-pointer font-semibold">{editing?'Review changes':'Preview draft'} ({reviewRows.length})</summary>
              <dl className="divide-y">
                {reviewRows.map(([key,value])=>{
                  const previous=String(editing?.[key as keyof DirectoryProject]??'').trim();
                  return <div key={key} className="py-2 break-words">
                    <dt className="text-xs font-semibold">{labels[key]||key}</dt>
                    {previous && <dd><del>{previous}</del></dd>}
                    <dd>{value.trim()||'Will be cleared'}</dd>
                  </div>;
                })}
              </dl>
            </details>
            {saveError && <p role="alert" className="text-red-600">{saveError}</p>}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={()=>{if(!saving)closeEditor();}}
                className="px-3 py-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-lg bg-[#E96932] text-[#121619] font-semibold"
              >
                {saving ? 'Saving…' : editing?'Save Project':'Save private draft'}
              </button>
            </div>
          </form>
        </div>
      )}
      <SuperAdminProjectCleanup
        key={JSON.stringify([activeAccount.id, getSessionGeneration()])}
        enabled={isStaffSession && activeAccount.role === UserRole.SUPER_ADMIN}
        projects={projects}
        properties={properties}
        onOpenProject={(prj) => openProjectPage(prj)}
        onUpdateProjectState={(prj, nextState, reason) => {
          const updated: Record<string, unknown> = {
            ...prj,
            publicationState: nextState,
          };
          if (reason) {
            updated.archiveReason = reason;
          } else {
            delete updated.archiveReason;
          }
          upsertProject(updated as unknown as DirectoryProject);
        }}
      />

      {canEdit && <SuperAdminPocDirectory
        key={JSON.stringify([activeAccount.id, getSessionGeneration()])}
        enabled
        accountKey={`${activeAccount.id}:${activeAccount.role}`}
        onOpenProjectById={(projectId) => {
          const found = projects.find((p) => p.id === projectId);
          if (found) openProjectPage(found);
        }}
      />}
    </div>
  );
};

const photoKinds = ['Building Elevation','Common Entrance','Entrance Lobby','Lifts','Common Amenities','Parking'] as const;
function ProjectAssets({project, published}:{project:DirectoryProject;published:boolean}) {
  const {centralMediaLibrary,upsertCentralMedia,approveOrRejectMedia,setProjectCoverMedia,isAuthenticated}=useTlcStore();
  const [kind,setKind]=useState<typeof photoKinds[number]>(photoKinds[0]);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const photos=centralMediaLibrary.filter(m=>m.projectId===project.id && m.scope==='PROJECT' && !m.propertyId && !m.propertyCode);
  const known=projectSpecificationFields.filter(([k])=>String(project[k]??'').trim());
  type PhotoJob={file:File;id:string};
  const [retry,setRetry]=useState<{session:number;category:typeof kind;jobs:PhotoJob[]}|null>(null);
  const upload=async(jobs:PhotoJob[],category:typeof kind)=>{
    const files=jobs.map(job=>job.file);
    if(!isAuthenticated||busy||!files.length)return;
    if(files.length>10){setNotice('Choose up to 10 photos at a time.');return;}
    const session=getSessionGeneration();
    const seen=new Set(centralMediaLibrary.map(m=>m.url));
    setBusy(true);
    setRetry(null);
    let saved=0,duplicates=0;
    const failed:PhotoJob[]=[];
    const invalid:string[]=[];
    try{
      for(const job of jobs){
        const {file,id}=job;
        if(getSessionGeneration()!==session)return;
        setNotice('Processing '+(saved+duplicates+failed.length+invalid.length+1)+' of '+jobs.length+' · '+file.name);
        try{
          if(!['image/jpeg','image/png','image/webp'].includes(file.type)||!file.size||file.size>12*1024*1024){invalid.push(file.name);continue;}
          const bitmap=await createImageBitmap(file);
          const canvas=document.createElement('canvas');
          try{
            const ratio=Math.min(1,1440/Math.max(bitmap.width,bitmap.height));
            canvas.width=Math.max(1,Math.round(bitmap.width*ratio));
            canvas.height=Math.max(1,Math.round(bitmap.height*ratio));
            const ctx=canvas.getContext('2d');if(!ctx)throw Error();
            ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
            ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
          }finally{bitmap.close();}
          const url=canvas.toDataURL('image/jpeg',0.8);
          if(!url.startsWith('data:image/jpeg;'))throw Error();
          if(seen.has(url)){duplicates++;continue;}
          if(getSessionGeneration()!==session)return;
          const ok=await upsertCentralMedia({id,url,scope:'PROJECT',category,
            projectId:project.id,projectName:project.officialName,approvedForPublic:false,approvalStatus:'Pending Review',
            watermarked:false,addedAt:new Date().toISOString()});
          if(!ok)throw Error();
          saved++;seen.add(url);
        }catch{failed.push(job);}
      }
      if(getSessionGeneration()!==session)return;
      if(failed.length)setRetry({session,category,jobs:failed});
      setNotice(saved+' pending review · '+duplicates+' duplicates skipped'+(failed.length?' · Retry failed files: '+failed.map(j=>j.file.name).join(', '):'')+(invalid.length?' · Check format or size: '+invalid.join(', '):''));
    }finally{setBusy(false);}
  };
  if(!isAuthenticated)return null;
  return <div className="space-y-3 p-3 text-sm">
    <h4 className="font-semibold">Building specifications · {known.length}/{projectSpecificationFields.length}</h4>
    <dl>{projectSpecificationFields.map(([k,label])=><div className="border-b py-2" key={k}><dt className="font-medium">{label}</dt><dd className="break-words">{project[k]||'Missing'}</dd></div>)}</dl>
    <h4 className="font-semibold">Project photos · {photos.length}</h4>
    <div className="flex flex-wrap gap-2">{photoKinds.map(k=><button key={k} type="button" disabled={busy} aria-pressed={kind===k} className={'min-h-11 rounded border px-2 '+(kind===k?'bg-[#B84514] text-white':'')} onClick={()=>setKind(k)}>{k}</button>)}</div>
    <label className="block">Add up to 10 authorised project photos (JPEG, PNG or WebP, 12 MB each)
      <input className="block min-h-11 w-full py-2" type="file" multiple accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={e=>{const files=Array.from(e.currentTarget.files??[]);e.currentTarget.value='';void upload(files.map(file=>({file,id:'cm-'+crypto.randomUUID()})),kind);}}/>
    </label>
    <p role="status" className="break-words">{notice}</p>
    {retry&&retry.session===getSessionGeneration()&&!busy&&<div>
      <button type="button" className="min-h-11 rounded border px-3 font-semibold" onClick={()=>{if(retry.session===getSessionGeneration())void upload(retry.jobs,retry.category);}}>Retry {retry.jobs.length} failed · {retry.category}</button>
      <button type="button" className="min-h-11 px-3 underline" onClick={()=>{setRetry(null);setNotice('');}}>Dismiss</button>
    </div>}
    {!published&&<p>Photos stay private until the project is published and photos are approved.</p>}
    {photos.map(m=><div key={m.id} className="space-y-1 rounded border p-2">
      <img loading="lazy" className="h-40 w-full object-contain" src={m.url} alt={project.officialName+' '+m.category}/>
      <p>{m.category} · {m.approvalStatus||'Pending Review'} {m.isProjectCover?'· Cover':''}</p>
      {published && <div className="flex flex-wrap gap-2">
        {m.approvalStatus==='Approved'&&m.approvedForPublic ? !m.isProjectCover&&<button type="button" className="min-h-11 underline" onClick={()=>void setProjectCoverMedia(m.id,project.id)}>Set as cover</button> :
        <button type="button" className="min-h-11 underline" onClick={()=>{if(window.confirm('Approve this photo for public use at '+project.officialName+'?'))void approveOrRejectMedia(m.id,'Approved');}}>Approve photo</button>}
        {m.approvalStatus!=='Rejected'&&<button type="button" className="min-h-11 underline" onClick={()=>{if(window.confirm('Reject this photo and remove it from public view?'))void approveOrRejectMedia(m.id,'Rejected');}}>Reject</button>}
      </div>}
    </div>)}
  </div>;
}

type ContactRow={name:string;phone:string;role:string};
function PrivateContacts({project}:{project:DirectoryProject}){
  const [rows,setRows]=useState<ContactRow[]>([]);
  const [revision,setRevision]=useState<number|null>(null);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const sold=project.developerStockStatus==='Sold Out';
  const request=async(save:boolean)=>{
    if(busy)return;
    const session=getSessionGeneration();
    setBusy(true);setMessage('');
    try{
      const result=await apiRequest<{contacts:ContactRow[];revision:number}>(
        '/api/admin/projects/'+encodeURIComponent(project.id)+'/contacts',
        save?{method:'POST',body:JSON.stringify({revision,contacts:rows})}:{cache:'no-store'});
      if(session!==getSessionGeneration())return;
      if(!result.ok||!Array.isArray(result.data?.contacts)||!Number.isInteger(result.data.revision)){
        setMessage(result.message||'Contacts unavailable. Reload before retrying.');return;
      }
      setRows(result.data.contacts);setRevision(result.data.revision);
      setMessage(save?'Contacts saved.':'');
    }finally{setBusy(false);}
  };
  const update=(index:number,patch:Partial<ContactRow>)=>{
    setRows(old=>old.map((row,i)=>i===index?{...row,...patch}:row));setMessage('Unsaved changes');
  };
  return <section className="rounded-lg border p-3 text-sm space-y-2">
    {revision===null?<button type="button" disabled={busy} className="min-h-11 font-semibold" onClick={()=>void request(false)}>Manage private contacts</button>:<>
      <h4 className="font-semibold">Private contacts · {rows.length}</h4>
      <p>Super Admin only. Contacts receive no account permissions.</p>
      {sold&&<p>Sold out · TLC handles enquiries. Previous sourcing contacts are inactive.</p>}
      <fieldset disabled={busy} className="space-y-3">
        {rows.map((row,i)=><div key={i} className="grid gap-2 border-t pt-2">
          <input aria-label="Contact name" placeholder="Full name" maxLength={100} className="min-h-11 w-full rounded border bg-transparent px-2" value={row.name} onChange={e=>update(i,{name:e.currentTarget.value})}/>
          <input aria-label="Mobile number" placeholder="Indian mobile number" type="tel" maxLength={22} className="min-h-11 w-full rounded border bg-transparent px-2" value={row.phone} onChange={e=>update(i,{phone:e.currentTarget.value})}/>
          <select aria-label="Contact role" className="min-h-11 w-full rounded border bg-transparent" value={row.role} onChange={e=>update(i,{role:e.currentTarget.value})}>
            {['Sales','Leasing','Sourcing manager','Other'].map(role=><option key={role} disabled={sold&&role==='Sourcing manager'}>{role}</option>)}
          </select>
          <button type="button" className="min-h-11 text-left underline" onClick={()=>{setRows(rows.filter((_,j)=>i!==j));setMessage('Unsaved changes');}}>Remove contact</button>
        </div>)}
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={rows.length>=20} className="min-h-11 rounded border px-3" onClick={()=>{setRows([...rows,{name:'',phone:'',role:'Sales'}]);setMessage('Unsaved changes');}}>Add contact</button>
          <button type="button" className="min-h-11 rounded bg-[#B84514] px-3 text-white" onClick={()=>void request(true)}>Save contacts</button>
          <button type="button" className="min-h-11 underline" onClick={()=>{if(window.confirm('Close and discard unsaved changes?')){setRevision(null);setRows([]);setMessage('');}}}>Close</button>
        </div>
      </fieldset>
    </>}
    <p role="status">{busy?'Please wait…':message}</p>
  </section>;
}

type SourcingRow={account_id:string;account_email:string;affiliation:string;state:string;proposal:string;revision:number};
function SourcingAccess({project,admin}:{project:DirectoryProject;admin:boolean}){
  const [rows,setRows]=useState<SourcingRow[]|null>(null);
  const [note,setNote]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const call=async(action:string,row?:SourcingRow)=>{
    if(busy)return;
    if(action==='approve'&&!window.confirm('Have you verified '+row?.account_email+' represents '+project.officialName+'? Approval permits proposed updates only.'))return;
    if(['decline','revoke','review'].includes(action)&&!window.confirm(action==='review'?'Clear this proposal after review? Public project details remain unchanged.':'Confirm '+action+' for '+row?.account_email+'?'))return;
    const session=getSessionGeneration();
    const request=(body:object)=>apiRequest<{rows:SourcingRow[]}>('/api/projects/'+encodeURIComponent(project.id)+'/sourcing',{method:'POST',body:JSON.stringify(body)});
    setBusy(true);setError('');
    try{
      if(action!=='list'){
        const result=await request({action,accountId:admin?row?.account_id:undefined,revision:row?.revision,note:admin?'':note});
        if(session!==getSessionGeneration())return;
        if(!result.ok){setError(result.message||'Could not confirm this change. Reload before retrying.');return;}
        setNote('');setRows(null);
      }
      const result=await request({action:'list'});
      if(session!==getSessionGeneration())return;
      if(result.ok&&Array.isArray(result.data?.rows))setRows(result.data.rows);
      else setError(result.message||'Cannot load requests. Please retry.');
    }finally{setBusy(false);}
  };
  const mine=rows?.[0];
  return <fieldset disabled={busy} className="rounded-lg border p-3 text-sm space-y-2 break-words">
    <button type="button" className="min-h-11 text-left font-semibold" aria-expanded={rows!==null} onClick={()=>{if(rows){setRows(null);setError('');}else void call('list');}}>
      {rows?'Close · ':''}{admin?'Sourcing manager requests':'Sourcing manager access'}
    </button>
    {rows&&<>
      <p>Updates go to TLC for review. They never publish automatically.</p>
      {admin&&!rows.length&&<p>No requests for this project.</p>}
      {rows.map(r=><div key={r.account_id} className="border-t py-2 space-y-2">
        <strong>{r.state}</strong>
        <p>{r.account_email}</p><p>{r.affiliation}</p>
        {r.proposal&&<p className="whitespace-pre-wrap rounded border p-2">Submitted for review · {r.proposal}</p>}
        {admin&&<div className="flex flex-wrap gap-2">
          {r.state==='Pending'&&<>
            {project.developerStockStatus!=='Sold Out'&&<button className="min-h-11 rounded border px-2" type="button" onClick={()=>void call('approve',r)}>Approve after verification</button>}
            <button className="min-h-11 underline" type="button" onClick={()=>void call('decline',r)}>Decline</button>
          </>}
          {r.state==='Approved'&&<button type="button" className="min-h-11 underline" onClick={()=>void call('revoke',r)}>Revoke access</button>}
          {r.proposal&&<button type="button" className="min-h-11 rounded border px-2" onClick={()=>void call('review',r)}>Mark reviewed and clear</button>}
        </div>}
      </div>)}
      {!admin&&(!mine||(mine.state==='Approved'&&!mine.proposal))&&<>
        <label className="block">{mine?'Describe the project update and its source':'Your name, developer company and role'}
          <textarea className="mt-1 w-full rounded border bg-transparent p-2" maxLength={1000} value={note} onChange={e=>setNote(e.currentTarget.value)}/>
        </label>
        <button type="button" className="min-h-11 rounded bg-[#B84514] px-3 text-white" disabled={!note.trim()} onClick={()=>void call(mine?'submit':'apply',mine)}>{mine?'Submit update for review':'Request access'}</button>
      </>}
      <button type="button" className="min-h-11 px-2 underline" onClick={()=>void call('list')}>Reload requests</button>
    </>}
    <p role="status">{busy?'Please wait…':error}</p>
  </fieldset>;
}
