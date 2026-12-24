import React, { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Edit3,
  FileText,
  Plus,
  Search,
  Settings,
  Share2,
  ShieldCheck,
  Trash2,
  Users,
} from 'lucide-react';
import { AreaRateBasis, type DirectoryProject } from '../types/tlc';
import { tlcApi } from '../lib/apiClient';
import { useTlcStore } from '../store/useTlcStore';
import { DeveloperPartnerPortalPanel } from './DeveloperPartnerPortalPanel';
import { WhatsAppShareModal } from './WhatsAppShareModal';

interface DeveloperProjectsWorkspaceProps {
  assignedProjects: DirectoryProject[];
  onEditProject: (project: DirectoryProject) => void;
  onOpenPublicPreview?: (project: DirectoryProject) => void;
}

type PocRole = 'Sourcing manager' | 'Sales' | 'Director';
const POC_ROLES: PocRole[] = ['Sourcing manager', 'Sales', 'Director'];

export const DeveloperProjectsWorkspace: React.FC<DeveloperProjectsWorkspaceProps> = ({
  assignedProjects,
  onEditProject,
  onOpenPublicPreview,
}) => {
  const { projects, activeAccount, startUploadProperty, notify } = useTlcStore();

  const [expandedProjectId, setExpandedProjectId] = useState<string>(assignedProjects[0]?.id || '');
  const [expandedTab, setExpandedTab] = useState<'team' | 'settings'>('team');
  const [shareProject, setShareProject] = useState<DirectoryProject | null>(null);

  // Project-level POC / Sales Team / Sourcing Manager management
  const [contactsByProject, setContactsByProject] = useState<
    Record<
      string,
      {
        revision: number;
        soldOutTlcRouting: boolean;
        contacts: Array<{ id: string; name: string; role: PocRole; phone: string; email?: string }>;
      }
    >
  >({});
  const [newPocName, setNewPocName] = useState('');
  const [newPocRole, setNewPocRole] = useState<PocRole>('Sales');
  const [newPocPhone, setNewPocPhone] = useState('');
  const [newPocEmail, setNewPocEmail] = useState('');
  const [pocBusy, setPocBusy] = useState(false);

  // Claim / Correction & New Project Request composer
  const [activeComposer, setActiveComposer] = useState<'none' | 'claim' | 'new-project'>('none');
  const [claimSearch, setClaimSearch] = useState('');
  const [claimProjectId, setClaimProjectId] = useState('');
  const [claimType, setClaimType] = useState<'Claim' | 'Correction'>('Claim');
  const [claimNote, setClaimNote] = useState('');
  const [claimSubmitting, setClaimSubmitting] = useState(false);
  const [myClaims, setMyClaims] = useState<
    Array<{
      id: string;
      projectId: string;
      projectName: string;
      type: 'Claim' | 'Correction';
      status: string;
      reviewDecision?: string;
      reviewReason?: string;
      requestedDocuments?: string[];
      note: string;
      createdAt: string;
    }>
  >([]);

  // New project request fields
  const [newProjName, setNewProjName] = useState('');
  const [newProjLocality, setNewProjLocality] = useState('');
  const [newProjRera, setNewProjRera] = useState('');
  const [newProjAreaRange, setNewProjAreaRange] = useState('');
  const [newProjPriceRange, setNewProjPriceRange] = useState('');
  const [newProjNote, setNewProjNote] = useState('');
  const [newProjSubmitting, setNewProjSubmitting] = useState(false);
  const [myProjectRequests, setMyProjectRequests] = useState<
    Array<{
      id: string;
      officialName: string;
      locality: string;
      reraNumber?: string;
      status: string;
      reviewReason?: string;
      createdAt: string;
    }>
  >([]);

  useEffect(() => {
    if (!expandedProjectId && assignedProjects[0]?.id) {
      setExpandedProjectId(assignedProjects[0].id);
    }
  }, [assignedProjects, expandedProjectId]);

  const loadClaimsAndRequests = () => {
    tlcApi
      .listDeveloperClaims()
      .then((res) => {
        if (res.ok && res.data?.claims) setMyClaims(res.data.claims);
      })
      .catch(() => undefined);
    tlcApi
      .listNewProjectRequests()
      .then((res) => {
        if (res.ok && res.data?.requests) setMyProjectRequests(res.data.requests);
      })
      .catch(() => undefined);
  };

  useEffect(() => {
    loadClaimsAndRequests();
  }, [activeAccount.id]);

  // Load POC contacts when expanding a project
  useEffect(() => {
    if (!expandedProjectId || activeAccount.status !== 'Active') return;
    let cancelled = false;
    tlcApi
      .getDeveloperProjectContacts(expandedProjectId)
      .then((res) => {
        if (cancelled || !res.ok || !res.data) return;
        setContactsByProject((prev) => ({
          ...prev,
          [expandedProjectId]: {
            revision: res.data!.revision,
            soldOutTlcRouting: res.data!.soldOutTlcRouting,
            contacts: res.data!.contacts,
          },
        }));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [expandedProjectId, activeAccount.status]);

  const commercialProjects = useMemo(
    () =>
      projects.filter(
        (p) =>
          p.division === 'Commercial' &&
          (!claimSearch.trim() ||
            `${p.officialName} ${p.locality} ${p.developerName || ''}`
              .toLowerCase()
              .includes(claimSearch.trim().toLowerCase())),
      ),
    [projects, claimSearch],
  );

  const handleAddPoc = async (projectId: string) => {
    const current = contactsByProject[projectId] ?? { revision: 0, soldOutTlcRouting: false, contacts: [] };
    if (!newPocName.trim() || !newPocPhone.trim() || pocBusy) return;
    setPocBusy(true);
    const nextContacts = [
      ...current.contacts,
      {
        id: `poc_${Date.now()}`,
        name: newPocName.trim(),
        role: newPocRole,
        phone: newPocPhone.trim(),
        ...(newPocEmail.trim() ? { email: newPocEmail.trim() } : {}),
      },
    ];
    const res = await tlcApi.saveDeveloperProjectContacts(projectId, {
      expectedRevision: current.revision,
      contacts: nextContacts,
    });
    setPocBusy(false);
    if (res.ok && res.data) {
      setContactsByProject((prev) => ({
        ...prev,
        [projectId]: {
          revision: res.data!.revision,
          soldOutTlcRouting: res.data!.soldOutTlcRouting,
          contacts: res.data!.contacts,
        },
      }));
      setNewPocName('');
      setNewPocPhone('');
      setNewPocEmail('');
      notify('Project POC / Team member saved.', 'success');
    } else {
      notify(res.message || 'Could not save POC contact.', 'warning');
    }
  };

  const handleRemovePoc = async (projectId: string, contactId: string) => {
    const current = contactsByProject[projectId];
    if (!current || pocBusy) return;
    setPocBusy(true);
    const res = await tlcApi.saveDeveloperProjectContacts(projectId, {
      expectedRevision: current.revision,
      contacts: current.contacts.filter((c) => c.id !== contactId),
    });
    setPocBusy(false);
    if (res.ok && res.data) {
      setContactsByProject((prev) => ({
        ...prev,
        [projectId]: {
          revision: res.data!.revision,
          soldOutTlcRouting: res.data!.soldOutTlcRouting,
          contacts: res.data!.contacts,
        },
      }));
      notify('POC contact removed.', 'success');
    } else {
      notify(res.message || 'Could not remove POC contact.', 'warning');
    }
  };

  const handleSubmitClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!claimProjectId || !claimNote.trim() || claimSubmitting) return;
    setClaimSubmitting(true);
    const picked = projects.find((p) => p.id === claimProjectId);
    const res = await tlcApi.createDeveloperClaim({
      projectId: claimProjectId,
      projectName: picked?.officialName,
      type: claimType,
      note: claimNote.trim(),
    });
    setClaimSubmitting(false);
    if (res.ok) {
      setClaimNote('');
      setClaimProjectId('');
      setActiveComposer('none');
      notify('Project claim submitted to TLC Super Admin for verification.', 'success');
      loadClaimsAndRequests();
    } else {
      notify(res.message || 'Could not submit project claim.', 'warning');
    }
  };

  const handleSubmitNewProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProjName.trim() || !newProjLocality.trim() || newProjSubmitting) return;
    setNewProjSubmitting(true);
    const res = await tlcApi.submitNewProjectRequest({
      officialName: newProjName.trim(),
      locality: newProjLocality.trim(),
      developerName: activeAccount.company || activeAccount.name,
      reraNumber: newProjRera.trim() || undefined,
      areaRange: newProjAreaRange.trim() || undefined,
      priceRange: newProjPriceRange.trim() || undefined,
      note: newProjNote.trim() || undefined,
    });
    setNewProjSubmitting(false);
    if (res.ok) {
      setNewProjName('');
      setNewProjLocality('');
      setNewProjRera('');
      setNewProjAreaRange('');
      setNewProjPriceRange('');
      setNewProjNote('');
      setActiveComposer('none');
      notify('New commercial project submitted to TLC Super Admin for approval.', 'success');
      loadClaimsAndRequests();
    } else {
      notify(res.message || 'Could not submit new project request.', 'warning');
    }
  };

  const openContextualUnitUpload = (projectId: string) => {
    if (typeof window !== 'undefined') {
      window.sessionStorage.setItem('tlc_prefill_project_id', projectId);
    }
    startUploadProperty(null);
  };

  const inputClass =
    'w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 text-xs';

  return (
    <div className="space-y-4">
      {/* Header & Quick Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E6E3DD] dark:border-[#272E34]">
        <div>
          <h2 className="text-xl font-bold text-[#202629] dark:text-[#F5F5F2]">My Projects</h2>
          <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
            Manage linked projects, Sales Team &amp; Sourcing Manager POCs, unit stock, brochures, and 30-day stock reconfirmation.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setActiveComposer(activeComposer === 'claim' ? 'none' : 'claim')}
            className="min-h-11 inline-flex items-center gap-1.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] px-3.5 text-xs font-semibold"
          >
            <ShieldCheck className="w-4 h-4 text-[#E96932]" />
            <span>Claim / Correct Project</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveComposer(activeComposer === 'new-project' ? 'none' : 'new-project')}
            className="min-h-11 inline-flex items-center gap-1.5 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] px-4 text-xs font-semibold"
          >
            <Plus className="w-4 h-4" />
            <span>Submit New Project</span>
          </button>
        </div>
      </div>

      {/* Composer 1: Claim / Correct Existing Project */}
      {activeComposer === 'claim' && (
        <form
          onSubmit={(e) => void handleSubmitClaim(e)}
          className="rounded-xl border border-[#E96932]/40 bg-white dark:bg-[#171C20] p-4 space-y-3 text-xs"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold">Claim Commercial Project or Request Correction</h3>
            <button type="button" onClick={() => setActiveComposer('none')} className="text-[#646D72] font-semibold">
              Close
            </button>
          </div>
          <div role="group" aria-label="Request type" className="flex flex-wrap gap-1.5">
            {(['Claim', 'Correction'] as const).map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={claimType === t}
                onClick={() => setClaimType(t)}
                className={`min-h-10 px-3 rounded-lg border font-semibold ${
                  claimType === t
                    ? 'border-[#E96932] bg-[#FFF1EB] text-[#B84514]'
                    : 'border-[#DCD8D0] dark:border-[#2F373D]'
                }`}
              >
                {t === 'Claim' ? 'Claim Project Authorization' : 'Request Project Data Correction'}
              </button>
            ))}
          </div>
          <div className="relative">
            <Search className="w-4 h-4 text-[#737C82] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={claimSearch}
              onChange={(e) => setClaimSearch(e.target.value)}
              placeholder="Search Pune commercial project name (e.g. Gagan Grant Bay, Gera Imperium...)"
              className="w-full min-h-11 pl-9 pr-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619]"
            />
          </div>
          <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto">
            {commercialProjects.slice(0, 12).map((p) => (
              <button
                key={p.id}
                type="button"
                aria-pressed={claimProjectId === p.id}
                onClick={() => setClaimProjectId(p.id)}
                className={`min-h-9 px-2.5 rounded-md border text-[11px] font-semibold ${
                  claimProjectId === p.id
                    ? 'border-[#E96932] bg-[#FFF1EB] text-[#B84514]'
                    : 'border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619]'
                }`}
              >
                {p.officialName} ({p.locality})
              </button>
            ))}
          </div>
          <textarea
            rows={2}
            required
            value={claimNote}
            onChange={(e) => setClaimNote(e.target.value)}
            placeholder="Provide MahaRERA registration, developer authorization note, or correction details for TLC Super Admin review"
            className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] p-2.5"
          />
          <button
            type="submit"
            disabled={!claimProjectId || !claimNote.trim() || claimSubmitting}
            className="min-h-11 px-4 rounded-lg bg-[#E96932] text-[#121619] font-semibold disabled:opacity-50"
          >
            {claimSubmitting ? 'Submitting…' : 'Submit to Super Admin'}
          </button>
        </form>
      )}

      {/* Composer 2: Submit New Commercial Project */}
      {activeComposer === 'new-project' && (
        <form
          onSubmit={(e) => void handleSubmitNewProject(e)}
          className="rounded-xl border border-[#E96932]/40 bg-white dark:bg-[#171C20] p-4 space-y-3 text-xs"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold">Submit New Commercial Project for TLC Approval</h3>
            <button type="button" onClick={() => setActiveComposer('none')} className="text-[#646D72] font-semibold">
              Close
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input
              type="text"
              required
              value={newProjName}
              onChange={(e) => setNewProjName(e.target.value)}
              placeholder="Official Project Name *"
              className={inputClass}
            />
            <input
              type="text"
              required
              value={newProjLocality}
              onChange={(e) => setNewProjLocality(e.target.value)}
              placeholder="Locality / Micro-market (e.g. Kharadi) *"
              className={inputClass}
            />
            <input
              type="text"
              value={newProjRera}
              onChange={(e) => setNewProjRera(e.target.value)}
              placeholder="MahaRERA Registration Number"
              className={inputClass}
            />
            <input
              type="text"
              value={newProjAreaRange}
              onChange={(e) => setNewProjAreaRange(e.target.value)}
              placeholder="Unit Area Range (e.g. 600 – 5,000 sq.ft.)"
              className={inputClass}
            />
            <input
              type="text"
              value={newProjPriceRange}
              onChange={(e) => setNewProjPriceRange(e.target.value)}
              placeholder="Indicative Price Range (e.g. ₹85L – ₹6 Cr)"
              className={inputClass}
            />
            <input
              type="text"
              value={newProjNote}
              onChange={(e) => setNewProjNote(e.target.value)}
              placeholder="Highlights / brochure or possession note"
              className={inputClass}
            />
          </div>
          <button
            type="submit"
            disabled={newProjSubmitting}
            className="min-h-11 px-4 rounded-lg bg-[#E96932] text-[#121619] font-semibold disabled:opacity-50"
          >
            {newProjSubmitting ? 'Submitting…' : 'Submit New Project Request'}
          </button>
        </form>
      )}

      {/* Linked Commercial Projects */}
      {assignedProjects.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] p-6 text-center space-y-2">
          <Building2 className="w-7 h-7 text-[#E96932] mx-auto" />
          <p className="text-sm font-semibold">No commercial projects linked to your account yet</p>
          <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
            Use <strong>Claim / Correct Project</strong> to claim an existing Pune project, or <strong>Submit New Project</strong> to add a new commercial development. Once TLC Super Admin approves your claim, it links automatically.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {assignedProjects.map((project) => {
            const isExpanded = expandedProjectId === project.id;
            const pocRecord = contactsByProject[project.id];
            return (
              <article
                key={project.id}
                className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] overflow-hidden"
              >
                <div className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-bold text-[#202629] dark:text-[#F5F5F2]">
                        {project.officialName}
                      </h3>
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#F4F2EE] dark:bg-[#242B30]">
                        {project.developerStockStatus || 'Available'}
                      </span>
                      {project.pendingDeveloperProposal && (
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800">
                          Update Pending Review
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                      {project.locality}
                      {project.reraNumber ? ` · RERA ${project.reraNumber}` : ''}
                      {project.areaRange ? ` · ${project.areaRange}` : ''}
                      {project.priceRange ? ` · ${project.priceRange}` : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openContextualUnitUpload(project.id)}
                      className="min-h-10 inline-flex items-center gap-1 px-3 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Post Unit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onEditProject(project)}
                      className="min-h-10 inline-flex items-center gap-1 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-semibold"
                    >
                      <Edit3 className="w-3.5 h-3.5 text-[#E96932]" />
                      <span>Update Project</span>
                    </button>
                    {onOpenPublicPreview && (
                      <button
                        type="button"
                        onClick={() => onOpenPublicPreview(project)}
                        className="min-h-10 inline-flex items-center gap-1 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-semibold"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>Brochure</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setShareProject(project)}
                      className="min-h-10 inline-flex items-center gap-1 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-semibold"
                    >
                      <Share2 className="w-3.5 h-3.5 text-[#16A34A]" />
                      <span>WhatsApp</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setExpandedProjectId(isExpanded ? '' : project.id)}
                      className="min-h-10 inline-flex items-center gap-1 px-3 rounded-lg border border-[#E96932]/50 text-[#B84514] dark:text-[#F48A5D] text-xs font-semibold"
                    >
                      <Settings className="w-3.5 h-3.5" />
                      <span>{isExpanded ? 'Hide Settings' : 'Team & Settings'}</span>
                    </button>
                  </div>
                </div>

                {/* Project-scoped Sales Team / Sourcing Manager POCs + Reconfirmation & Completeness Settings */}
                {isExpanded && (
                  <div className="border-t border-[#ECE9E3] dark:border-[#252C32] bg-[#FAF9F6] dark:bg-[#121619] p-4 space-y-4">
                    <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Project management sections">
                      <button
                        type="button"
                        role="tab"
                        aria-selected={expandedTab === 'team'}
                        onClick={() => setExpandedTab('team')}
                        className={`min-h-10 inline-flex items-center gap-1.5 px-3 rounded-lg text-xs font-semibold ${
                          expandedTab === 'team'
                            ? 'bg-[#202629] text-white dark:bg-[#F5F5F2] dark:text-[#121619]'
                            : 'bg-white dark:bg-[#171C20] border border-[#DCD8D0] dark:border-[#2F373D]'
                        }`}
                      >
                        <Users className="w-3.5 h-3.5" />
                        <span>Sales Team, Sourcing Manager &amp; POCs</span>
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={expandedTab === 'settings'}
                        onClick={() => setExpandedTab('settings')}
                        className={`min-h-10 inline-flex items-center gap-1.5 px-3 rounded-lg text-xs font-semibold ${
                          expandedTab === 'settings'
                            ? 'bg-[#202629] text-white dark:bg-[#F5F5F2] dark:text-[#121619]'
                            : 'bg-white dark:bg-[#171C20] border border-[#DCD8D0] dark:border-[#2F373D]'
                        }`}
                      >
                        <Settings className="w-3.5 h-3.5" />
                        <span>Reconfirmation &amp; Completeness Settings</span>
                      </button>
                    </div>

                    {expandedTab === 'team' ? (
                      <div className="space-y-3 text-xs">
                        {pocRecord?.soldOutTlcRouting && (
                          <div className="rounded-lg border border-amber-300 bg-amber-50 dark:bg-[#2D2412] px-3 py-2 text-amber-900 dark:text-[#FCD34D]">
                            This project is marked <strong>Sold Out</strong>. Resale and leasing enquiries route through TLC Desk (+91 9766880099); Sourcing Manager contacts are disabled.
                          </div>
                        )}
                        <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32] rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20]">
                          {!pocRecord || pocRecord.contacts.length === 0 ? (
                            <p className="p-3 text-[#646D72]">
                              No Sales Team, Sourcing Manager, or Director POCs added for {project.officialName} yet.
                            </p>
                          ) : (
                            pocRecord.contacts.map((c) => (
                              <div key={c.id} className="p-3 flex flex-wrap items-center justify-between gap-2">
                                <div>
                                  <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">{c.name}</span>
                                  <span className="ml-2 px-2 py-0.5 rounded-full bg-[#FFF1EB] text-[#B84514] text-[10px] font-semibold">
                                    {c.role}
                                  </span>
                                  <div className="text-[11px] text-[#646D72]">
                                    {c.phone} {c.email ? `· ${c.email}` : ''}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  disabled={pocBusy}
                                  onClick={() => void handleRemovePoc(project.id, c.id)}
                                  className="min-h-9 inline-flex items-center gap-1 px-2.5 rounded-md border border-red-200 text-red-700 text-[11px] font-semibold"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  Remove
                                </button>
                              </div>
                            ))
                          )}
                        </div>

                        <div className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3 space-y-2.5">
                          <div className="font-semibold">Add Project POC</div>
                          <div role="group" aria-label="POC role" className="flex flex-wrap gap-1.5">
                            {POC_ROLES.map((r) => (
                              <button
                                key={r}
                                type="button"
                                aria-pressed={newPocRole === r}
                                disabled={r === 'Sourcing manager' && Boolean(pocRecord?.soldOutTlcRouting)}
                                onClick={() => setNewPocRole(r)}
                                className={`min-h-9 px-3 rounded-md border font-semibold disabled:opacity-40 ${
                                  newPocRole === r
                                    ? 'border-[#E96932] bg-[#FFF1EB] text-[#B84514]'
                                    : 'border-[#DCD8D0] dark:border-[#2F373D]'
                                }`}
                              >
                                {r}
                              </button>
                            ))}
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <input
                              type="text"
                              value={newPocName}
                              onChange={(e) => setNewPocName(e.target.value)}
                              placeholder="Contact Name *"
                              className={inputClass}
                            />
                            <input
                              type="tel"
                              inputMode="numeric"
                              value={newPocPhone}
                              onChange={(e) => setNewPocPhone(e.target.value)}
                              placeholder="10-digit Mobile *"
                              className={inputClass}
                            />
                            <input
                              type="email"
                              value={newPocEmail}
                              onChange={(e) => setNewPocEmail(e.target.value)}
                              placeholder="Email (optional)"
                              className={inputClass}
                            />
                          </div>
                          <button
                            type="button"
                            disabled={pocBusy || !newPocName.trim() || !newPocPhone.trim()}
                            onClick={() => void handleAddPoc(project.id)}
                            className="min-h-10 px-4 rounded-lg bg-[#E96932] text-[#121619] font-semibold disabled:opacity-50"
                          >
                            {pocBusy ? 'Saving…' : 'Add POC to Project'}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <DeveloperPartnerPortalPanel
                        mode="reconfirmation"
                        associatedProjects={[project]}
                        selectedProjectId={project.id}
                      />
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Submitted Project Claims & New Project Requests Status Tracker */}
      {(myClaims.length > 0 || myProjectRequests.length > 0) && (
        <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 space-y-3 text-xs">
          <h3 className="text-sm font-bold">My Project Claims &amp; New Project Submissions</h3>
          <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32]">
            {myClaims.map((c) => (
              <div key={c.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                    {c.projectName} ({c.type})
                  </span>
                  <div className="text-[11px] text-[#646D72]">{c.note}</div>
                  {c.reviewReason && (
                    <div className="text-[11px] text-[#B45309] dark:text-[#FCD34D] mt-0.5">
                      Super Admin Note: {c.reviewReason}
                    </div>
                  )}
                </div>
                <span className="px-2.5 py-1 rounded-full bg-[#FFF1EB] text-[#B84514] font-semibold text-[11px]">
                  {c.reviewDecision || c.status}
                </span>
              </div>
            ))}
            {myProjectRequests.map((r) => (
              <div key={r.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                    New Project: {r.officialName} ({r.locality})
                  </span>
                  {r.reraNumber && <span className="text-[11px] text-[#646D72]"> · RERA {r.reraNumber}</span>}
                  {r.reviewReason && (
                    <div className="text-[11px] text-[#B45309] dark:text-[#FCD34D] mt-0.5">
                      Super Admin Note: {r.reviewReason}
                    </div>
                  )}
                </div>
                <span className="px-2.5 py-1 rounded-full bg-[#FFF1EB] text-[#B84514] font-semibold text-[11px]">
                  {r.status}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {shareProject && (
        <WhatsAppShareModal
          open={Boolean(shareProject)}
          properties={[]}
          project={shareProject}
          projectUnitsCount={0}
          areaBasis={AreaRateBasis.CARPET}
          onClose={() => setShareProject(null)}
        />
      )}
    </div>
  );
};
