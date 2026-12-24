import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Clock,
  Layers,
  Plus,
  RefreshCw,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { tlcApi } from '../lib/apiClient';
import { useTlcStore } from '../store/useTlcStore';
import type { DeveloperReadinessSummary, DirectoryProject } from '../types/tlc';

interface DeveloperClaimItem {
  id: string;
  developerId: string;
  projectId: string;
  projectName?: string;
  type: 'Claim' | 'Correction';
  note: string;
  status: string;
  createdAt: string;
}

interface SalesContactItem {
  id: string;
  name: string;
  role: 'Sourcing manager' | 'Sales' | 'Director';
  phone: string;
  email?: string;
}

interface DeveloperProjectsWorkspaceProps {
  onOpenUnitStock: () => void;
  onOpenTlcConnect: () => void;
  onOpenPublicPreview: (project: DirectoryProject) => void;
}

export const DeveloperProjectsWorkspace: React.FC<DeveloperProjectsWorkspaceProps> = ({
  onOpenUnitStock,
  onOpenTlcConnect,
  onOpenPublicPreview,
}) => {
  const { activeAccount, setRoute } = useTlcStore();
  const [projects, setProjects] = useState<DirectoryProject[]>([]);
  const [claims, setClaims] = useState<DeveloperClaimItem[]>([]);
  const [readiness, setReadiness] = useState<DeveloperReadinessSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Claim Existing Project form
  const [showClaimForm, setShowClaimForm] = useState(false);
  const [claimProjectId, setClaimProjectId] = useState('');
  const [claimProjectName, setClaimProjectName] = useState('');
  const [claimType, setClaimType] = useState<'Claim' | 'Correction'>('Claim');
  const [claimNote, setClaimNote] = useState('');
  const [submittingClaim, setSubmittingClaim] = useState(false);

  // Sales team modal/panel
  const [managingTeamProjectId, setManagingTeamProjectId] = useState<string | null>(null);
  const [teamRevision, setTeamRevision] = useState(0);
  const [teamContacts, setTeamContacts] = useState<SalesContactItem[]>([]);
  const [teamLoading, setTeamLoading] = useState(false);
  const [newContactName, setNewContactName] = useState('');
  const [newContactRole, setNewContactRole] = useState<'Sourcing manager' | 'Sales' | 'Director'>('Sales');
  const [newContactPhone, setNewContactPhone] = useState('');
  const [newContactEmail, setNewContactEmail] = useState('');

  const loadWorkspace = async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const [projRes, claimsRes, readyRes] = await Promise.all([
        tlcApi.getProjects(),
        tlcApi.listDeveloperClaims(),
        tlcApi.getDeveloperReadiness(),
      ]);
      if (projRes.ok && projRes.data?.projects) {
        setProjects(projRes.data.projects);
      }
      if (claimsRes.ok && claimsRes.data?.claims) {
        setClaims(claimsRes.data.claims);
      }
      if (readyRes.ok && readyRes.data?.readiness) {
        setReadiness(readyRes.data.readiness);
      }
    } catch {
      setErrorMessage('Unable to load developer projects right now.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadWorkspace();
  }, [activeAccount.id]);

  const authorizedProjects = useMemo(() => {
    return projects.filter(
      (p) =>
        p.developerId === activeAccount.id ||
        p.developerName?.toLowerCase() === activeAccount.name?.toLowerCase(),
    );
  }, [projects, activeAccount.id, activeAccount.name]);

  const pendingClaims = useMemo(
    () => claims.filter((c) => c.status.toLowerCase() === 'pending' || c.status.toLowerCase() === 'submitted'),
    [claims],
  );

  const handleSubmitClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!claimProjectId.trim() && !claimProjectName.trim()) {
      setErrorMessage('Select or enter a project to claim.');
      return;
    }
    setSubmittingClaim(true);
    setErrorMessage(null);
    setStatusMessage(null);
    const matched = projects.find((p) => p.id === claimProjectId);
    const res = await tlcApi.createDeveloperClaim({
      projectId: claimProjectId.trim() || `manual-${Date.now()}`,
      projectName: matched?.projectName || claimProjectName.trim(),
      type: claimType,
      note: claimNote.trim() || 'Developer project association claim',
    });
    setSubmittingClaim(false);
    if (res.ok) {
      setStatusMessage('Project claim submitted for Super Admin review.');
      setShowClaimForm(false);
      setClaimProjectId('');
      setClaimProjectName('');
      setClaimNote('');
      void loadWorkspace();
    } else {
      setErrorMessage(res.message || 'Failed to submit project claim.');
    }
  };

  const openTeamManager = async (projectId: string) => {
    setManagingTeamProjectId(projectId);
    setTeamLoading(true);
    setTeamContacts([]);
    const res = await tlcApi.getDeveloperProjectContacts(projectId);
    setTeamLoading(false);
    if (res.ok && res.data && Array.isArray(res.data.contacts)) {
      setTeamContacts(res.data.contacts);
      setTeamRevision(res.data.revision ?? 0);
    }
  };

  const handleAddContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!managingTeamProjectId || !newContactName.trim() || !newContactPhone.trim()) return;
    const updated: SalesContactItem[] = [
      ...teamContacts,
      {
        id: `contact-${Date.now()}`,
        name: newContactName.trim(),
        role: newContactRole,
        phone: newContactPhone.trim(),
        email: newContactEmail.trim() || undefined,
      },
    ];
    setTeamLoading(true);
    const res = await tlcApi.saveDeveloperProjectContacts(managingTeamProjectId, {
      expectedRevision: teamRevision,
      contacts: updated,
    });
    setTeamLoading(false);
    if (res.ok) {
      setTeamContacts(res.data?.contacts ?? updated);
      setTeamRevision(res.data?.revision ?? teamRevision + 1);
      setNewContactName('');
      setNewContactPhone('');
      setNewContactEmail('');
      setStatusMessage('Project sales team updated.');
    } else {
      setErrorMessage(res.message || 'Could not save sales team contact.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#121619] dark:text-[#F4F5F6]">My Projects</h1>
          <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
            Manage authorized projects, pending claims, unit stock, and project sales teams.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowClaimForm((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] text-xs font-semibold hover:bg-[#F7F6F2] dark:hover:bg-[#1E252B]"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-[#E96932]" />
            Claim Existing Project
          </button>
          <button
            type="button"
            onClick={() => setRoute('upload')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#E96932] text-[#121619] text-xs font-semibold hover:opacity-95"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Project / Unit
          </button>
          <button
            type="button"
            onClick={() => void loadWorkspace()}
            className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg border border-[#E6E3DD] dark:border-[#272E34] text-xs"
            title="Refresh"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Application & Project Approval Status */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4">
          <div className="text-[11px] uppercase tracking-wider text-[#646D72] dark:text-[#9AA3A8]">
            Developer Account Status
          </div>
          <div className="mt-1 flex items-center gap-2">
            {activeAccount.status === 'Active' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            ) : (
              <Clock className="w-4 h-4 text-amber-500" />
            )}
            <span className="text-sm font-bold">{activeAccount.status}</span>
          </div>
        </div>
        <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4">
          <div className="text-[11px] uppercase tracking-wider text-[#646D72] dark:text-[#9AA3A8]">
            Authorized Projects
          </div>
          <div className="mt-1 text-lg font-bold">{authorizedProjects.length}</div>
        </div>
        <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4">
          <div className="text-[11px] uppercase tracking-wider text-[#646D72] dark:text-[#9AA3A8]">
            Pending Claims / Approvals
          </div>
          <div className="mt-1 text-lg font-bold text-amber-600">{pendingClaims.length}</div>
          {readiness && (
            <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8] mt-0.5">
              {readiness.eligibleForExport ? 'Partner Hub Ready' : 'Readiness in progress'}
            </div>
          )}
        </div>
      </div>

      {statusMessage && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 dark:bg-emerald-950/30 dark:border-emerald-800 px-4 py-2.5 text-xs text-emerald-800 dark:text-emerald-200">
          {statusMessage}
        </div>
      )}
      {errorMessage && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 dark:bg-rose-950/30 dark:border-rose-800 px-4 py-2.5 text-xs text-rose-800 dark:text-rose-200 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          {errorMessage}
        </div>
      )}

      {showClaimForm && (
        <form
          onSubmit={handleSubmitClaim}
          className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 space-y-3"
        >
          <h2 className="text-sm font-bold">Claim Existing Project</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-semibold mb-1">Select Directory Project</label>
              <select
                value={claimProjectId}
                onChange={(e) => setClaimProjectId(e.target.value)}
                className="w-full rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-transparent px-3 py-2 text-xs"
              >
                <option value="">-- Choose Project --</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.projectName} ({p.microMarket || p.city || 'Pune'})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold mb-1">Or Enter Project Name</label>
              <input
                type="text"
                value={claimProjectName}
                onChange={(e) => setClaimProjectName(e.target.value)}
                placeholder="e.g. Gagan Grant Bay"
                className="w-full rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-transparent px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold mb-1">Request Type</label>
              <select
                value={claimType}
                onChange={(e) => setClaimType(e.target.value as 'Claim' | 'Correction')}
                className="w-full rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-transparent px-3 py-2 text-xs"
              >
                <option value="Claim">Claim Ownership</option>
                <option value="Correction">Request Correction</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-semibold mb-1">Verification Note / RERA / Authorization</label>
            <textarea
              value={claimNote}
              onChange={(e) => setClaimNote(e.target.value)}
              rows={2}
              placeholder="Provide RERA ID or authorization details for Super Admin verification..."
              className="w-full rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-transparent px-3 py-2 text-xs"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowClaimForm(false)}
              className="px-3 py-1.5 rounded-lg border border-[#E6E3DD] dark:border-[#272E34] text-xs"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submittingClaim}
              className="px-4 py-1.5 rounded-lg bg-[#E96932] text-[#121619] text-xs font-semibold disabled:opacity-50"
            >
              {submittingClaim ? 'Submitting...' : 'Submit Claim'}
            </button>
          </div>
        </form>
      )}

      {/* Authorized Projects */}
      <section className="space-y-3">
        <h2 className="text-sm font-bold flex items-center gap-2">
          <Building2 className="w-4 h-4 text-[#E96932]" />
          Authorized Projects
        </h2>
        {authorizedProjects.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#E6E3DD] dark:border-[#272E34] p-6 text-center text-xs text-[#646D72] dark:text-[#9AA3A8]">
            No authorized projects linked yet. Claim an existing project or add a new project to get started.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {authorizedProjects.map((prj) => (
              <div
                key={prj.id}
                className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold">{prj.projectName}</h3>
                    <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                      {prj.microMarket || prj.city || 'Location pending'}
                    </p>
                  </div>
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300">
                    {prj.status || 'Authorized'}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={onOpenUnitStock}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E6E3DD] dark:border-[#272E34] text-xs font-medium hover:bg-[#F7F6F2] dark:hover:bg-[#1E252B]"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    Unit Stock
                  </button>
                  <button
                    type="button"
                    onClick={() => void openTeamManager(prj.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E6E3DD] dark:border-[#272E34] text-xs font-medium hover:bg-[#F7F6F2] dark:hover:bg-[#1E252B]"
                  >
                    <Users className="w-3.5 h-3.5" />
                    Sales Team
                  </button>
                  <button
                    type="button"
                    onClick={onOpenTlcConnect}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E6E3DD] dark:border-[#272E34] text-xs font-medium hover:bg-[#F7F6F2] dark:hover:bg-[#1E252B]"
                  >
                    TLC Connect
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenPublicPreview(prj)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#E96932] hover:underline"
                  >
                    Public Preview
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Sales Team Management */}
      {managingTeamProjectId && (
        <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold flex items-center gap-2">
              <Users className="w-4 h-4 text-[#E96932]" />
              Project Sales Team
            </h3>
            <button
              type="button"
              onClick={() => setManagingTeamProjectId(null)}
              className="text-xs text-[#646D72] hover:underline"
            >
              Close
            </button>
          </div>
          {teamLoading ? (
            <p className="text-xs text-[#646D72]">Loading sales team...</p>
          ) : (
            <div className="space-y-2">
              {teamContacts.length === 0 ? (
                <p className="text-xs text-[#646D72]">No project sales contacts added yet.</p>
              ) : (
                teamContacts.map((c, idx) => (
                  <div
                    key={`${c.phone}-${idx}`}
                    className="flex items-center justify-between rounded-lg border border-[#E6E3DD] dark:border-[#272E34] px-3 py-2 text-xs"
                  >
                    <div>
                      <span className="font-semibold">{c.name}</span> — {c.role}
                    </div>
                    <div className="text-[#646D72] dark:text-[#9AA3A8]">{c.phone}</div>
                  </div>
                ))
              )}
              <form onSubmit={handleAddContact} className="grid grid-cols-1 md:grid-cols-4 gap-2 pt-2">
                <input
                  type="text"
                  value={newContactName}
                  onChange={(e) => setNewContactName(e.target.value)}
                  placeholder="Name"
                  required
                  className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-transparent px-2.5 py-1.5 text-xs"
                />
                <select
                  value={newContactRole}
                  onChange={(e) => setNewContactRole(e.target.value as 'Sourcing manager' | 'Sales' | 'Director')}
                  className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-transparent px-2.5 py-1.5 text-xs"
                >
                  <option value="Sales">Sales</option>
                  <option value="Sourcing manager">Sourcing manager</option>
                  <option value="Director">Director</option>
                </select>
                <input
                  type="text"
                  value={newContactPhone}
                  onChange={(e) => setNewContactPhone(e.target.value)}
                  placeholder="Phone"
                  required
                  className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-transparent px-2.5 py-1.5 text-xs"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-[#E96932] text-[#121619] text-xs font-semibold px-3 py-1.5"
                >
                  Add Member
                </button>
              </form>
            </div>
          )}
        </section>
      )}

      {/* Pending Claims */}
      <section className="space-y-3">
        <h2 className="text-sm font-bold flex items-center gap-2">
          <Clock className="w-4 h-4 text-amber-500" />
          Pending Claims &amp; Association Requests
        </h2>
        {claims.length === 0 ? (
          <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 text-xs text-[#646D72] dark:text-[#9AA3A8]">
            No project claims submitted.
          </div>
        ) : (
          <div className="space-y-2">
            {claims.map((c) => (
              <div
                key={c.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] px-4 py-3 text-xs"
              >
                <div>
                  <span className="font-bold">{c.projectName || c.projectId}</span>
                  <span className="ml-2 text-[#646D72] dark:text-[#9AA3A8]">({c.type})</span>
                  {c.note && <p className="text-[11px] text-[#646D72] dark:text-[#9AA3A8] mt-0.5">{c.note}</p>}
                </div>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                  {c.status}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
