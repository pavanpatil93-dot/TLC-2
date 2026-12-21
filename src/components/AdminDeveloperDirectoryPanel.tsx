import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Building2,
  CheckCircle2,
  ExternalLink,
  GitCompare,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { DeveloperProfile, DeveloperRepresentative } from '../types/tlc';
import { tlcApi, getSessionGeneration } from '../lib/apiClient';
import { useTlcStore } from '../store/useTlcStore';
import { ResponsiveDataList } from './ResponsiveDataList';
import { ProjectWorkspaceCapabilities } from '../utils/projectManagementWorkspace';

interface AdminDeveloperDirectoryPanelProps {
  capabilities: ProjectWorkspaceCapabilities;
  onFilterProjectsByDeveloper: (developerName: string) => void;
}

interface DeveloperAdminSummary extends DeveloperProfile {
  associatedProjectsCount: number;
  publishedProjectsCount: number;
  activeListingsCount: number;
}

interface DuplicateDeveloperPair {
  primaryId: string;
  primaryName: string;
  candidateId: string;
  candidateName: string;
  confidence: 'high' | 'medium';
  reason: string;
}

type DeveloperVerificationValue = 'Developer Verified' | 'Portal Listed' | 'Needs Review';

interface DeveloperFormState {
  id?: string;
  name: string;
  group: string;
  specialization: string;
  hqCity: string;
  address: string;
  websiteUrl: string;
  logoUrl: string;
  description: string;
  verificationStatus: DeveloperVerificationValue;
  authorizedReps: DeveloperRepresentative[];
}

const EMPTY_FORM: DeveloperFormState = {
  name: '',
  group: '',
  specialization: 'Grade A Commercial & IT Parks',
  hqCity: 'Pune',
  address: '',
  websiteUrl: '',
  logoUrl: '',
  description: '',
  verificationStatus: 'Needs Review',
  authorizedReps: [],
};

export const AdminDeveloperDirectoryPanel: React.FC<AdminDeveloperDirectoryPanelProps> = ({
  capabilities,
  onFilterProjectsByDeveloper,
}) => {
  const { developers, projects, properties, upsertDeveloper } = useTlcStore();
  const [summaries, setSummaries] = useState<DeveloperAdminSummary[]>([]);
  const [duplicates, setDuplicates] = useState<DuplicateDeveloperPair[]>([]);
  const [dismissedPairs, setDismissedPairs] = useState<Set<string>>(() => new Set());
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'' | DeveloperVerificationValue | 'Archived'>('');

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<DeveloperFormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const [viewDev, setViewDev] = useState<DeveloperAdminSummary | null>(null);
  const [dupModalPair, setDupModalPair] = useState<DuplicateDeveloperPair | null>(null);
  const [dupCompareDetail, setDupCompareDetail] = useState<string>('');
  const [dupNote, setDupNote] = useState('');

  const loadAdminDevelopers = useCallback(async () => {
    const session = getSessionGeneration();
    setLoading(true);
    try {
      const res = await tlcApi.getAdminDevelopers();
      if (session !== getSessionGeneration()) return;
      if (res.ok && res.data && Array.isArray(res.data.developers)) {
        const mapped: DeveloperAdminSummary[] = [];
        const pairMap = new Map<string, DuplicateDeveloperPair>();
        for (const entry of res.data.developers) {
          const dev = entry.developer;
          const devLower = dev.name.toLowerCase();
          const assocProjects = projects.filter(
            (p) =>
              p.division === 'Commercial' &&
              p.publicationState !== 'Archived' &&
              (p.developerId === dev.id || (p.developerName || '').toLowerCase() === devLower)
          );
          const assocNames = new Set(assocProjects.map((p) => p.officialName.toLowerCase()));
          const activeUnits = properties.filter(
            (u) =>
              u.portfolio === 'Commercial' &&
              u.archiveStatus === 'Active' &&
              u.availabilityStatus === 'Available' &&
              (assocNames.has((u.projectName || '').toLowerCase()) ||
                (u.developerName || '').toLowerCase() === devLower)
          ).length;

          mapped.push({
            ...dev,
            associatedProjectsCount: entry.associatedProjectCount,
            publishedProjectsCount: entry.activeProjectCount,
            activeListingsCount: activeUnits,
          });

          if (dev.archiveStatus !== 'Archived') {
            for (const cand of entry.duplicateCandidates ?? []) {
              const pairKey = [dev.id, cand.developerId].sort().join('::');
              if (!pairMap.has(pairKey)) {
                pairMap.set(pairKey, {
                  primaryId: dev.id,
                  primaryName: dev.name,
                  candidateId: cand.developerId,
                  candidateName: cand.name,
                  confidence: cand.score >= 90 ? 'high' : 'medium',
                  reason: cand.reasons.join(', '),
                });
              }
            }
          }
        }
        setSummaries(mapped);
        setDuplicates(Array.from(pairMap.values()));
      }
    } finally {
      if (session === getSessionGeneration()) setLoading(false);
    }
  }, [projects, properties]);

  useEffect(() => {
    void loadAdminDevelopers();
  }, [loadAdminDevelopers]);

  const resolvedRows = useMemo<DeveloperAdminSummary[]>(() => {
    if (summaries.length > 0) return summaries;
    return developers.map((dev) => {
      const devName = dev.name.toLowerCase();
      const assoc = projects.filter(
        (p) =>
          p.division === 'Commercial' &&
          p.publicationState !== 'Archived' &&
          (p.developerId === dev.id || (p.developerName || '').toLowerCase() === devName)
      );
      const published = assoc.filter((p) => (p.publicationState || 'Published') === 'Published');
      const assocNames = new Set(assoc.map((p) => p.officialName.toLowerCase()));
      const units = properties.filter(
        (u) =>
          u.portfolio === 'Commercial' &&
          u.archiveStatus === 'Active' &&
          u.availabilityStatus === 'Available' &&
          (assocNames.has((u.projectName || '').toLowerCase()) ||
            (u.developerName || '').toLowerCase() === devName)
      );
      return {
        ...dev,
        associatedProjectsCount: assoc.length,
        publishedProjectsCount: published.length,
        activeListingsCount: units.length,
      };
    });
  }, [summaries, developers, projects, properties]);

  const activeDuplicates = useMemo(
    () => duplicates.filter((p) => !dismissedPairs.has([p.primaryId, p.candidateId].sort().join('::'))),
    [duplicates, dismissedPairs]
  );

  const counts = useMemo(() => {
    const active = resolvedRows.filter((d) => d.archiveStatus !== 'Archived');
    return {
      total: active.length,
      verified: active.filter((d) => d.verificationStatus === 'Developer Verified').length,
      pending: active.filter((d) => d.verificationStatus !== 'Developer Verified').length,
      archived: resolvedRows.filter((d) => d.archiveStatus === 'Archived').length,
      duplicates: activeDuplicates.length,
    };
  }, [resolvedRows, activeDuplicates]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return resolvedRows.filter((d) => {
      if (statusFilter === 'Archived') {
        if (d.archiveStatus !== 'Archived') return false;
      } else {
        if (d.archiveStatus === 'Archived') return false;
        if (statusFilter && d.verificationStatus !== statusFilter) return false;
      }
      if (!q) return true;
      return [d.name, d.group, d.hqCity, d.specialization, d.verificationStatus]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [resolvedRows, query, statusFilter]);

  const openCreateModal = () => {
    setForm(EMPTY_FORM);
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (dev: DeveloperAdminSummary) => {
    setForm({
      id: dev.id,
      name: dev.name,
      group: dev.group || dev.name,
      specialization: dev.specialization || 'Commercial Office & Retail',
      hqCity: dev.hqCity || 'Pune',
      address: dev.address || '',
      websiteUrl: dev.websiteUrl || '',
      logoUrl: dev.logoUrl || '',
      description: dev.description || '',
      verificationStatus:
        dev.verificationStatus === 'Developer Verified' ||
        dev.verificationStatus === 'Portal Listed' ||
        dev.verificationStatus === 'Needs Review'
          ? dev.verificationStatus
          : 'Needs Review',
      authorizedReps: Array.isArray(dev.authorizedReps)
        ? dev.authorizedReps.map((r) => ({ ...r }))
        : [],
    });
    setFormError('');
    setModalOpen(true);
  };

  const handleSaveDeveloper = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    if (!form.name.trim()) {
      setFormError('Official Developer Name is required.');
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      const payload = {
        name: form.name.trim(),
        group: form.group.trim() || form.name.trim(),
        specialization: form.specialization.trim(),
        hqCity: form.hqCity.trim() || 'Pune',
        address: form.address.trim(),
        websiteUrl: form.websiteUrl.trim(),
        logoUrl: form.logoUrl.trim(),
        description: form.description.trim(),
        verificationStatus: form.verificationStatus,
        authorizedReps: form.authorizedReps.filter((r) => r.name.trim()),
      };
      const res = form.id
        ? await tlcApi.updateDeveloper(form.id, payload)
        : await tlcApi.createDeveloper(payload);
      if (!res.ok || !res.data?.developer) {
        setFormError(res.message || 'Could not save developer record.');
        return;
      }
      upsertDeveloper(res.data.developer);
      setModalOpen(false);
      setNotice(`${form.id ? 'Updated' : 'Created'} developer ${res.data.developer.name}.`);
      await loadAdminDevelopers();
    } finally {
      setSaving(false);
    }
  };

  const handleVerifyToggle = async (dev: DeveloperAdminSummary) => {
    const nextStatus: DeveloperVerificationValue =
      dev.verificationStatus === 'Developer Verified' ? 'Needs Review' : 'Developer Verified';
    const res = await tlcApi.updateDeveloper(dev.id, { verificationStatus: nextStatus });
    if (!res.ok || !res.data?.developer) {
      setNotice(res.message || 'Could not update developer verification status.');
      return;
    }
    upsertDeveloper(res.data.developer);
    setNotice(`${dev.name} marked as ${nextStatus}.`);
    await loadAdminDevelopers();
  };

  const handleArchiveToggle = async (dev: DeveloperAdminSummary) => {
    const archiving = dev.archiveStatus !== 'Archived';
    const res = archiving
      ? await tlcApi.archiveDeveloper(dev.id, 'Archived from Developer Governance Directory')
      : await tlcApi.restoreDeveloper(dev.id);
    if (!res.ok || !res.data?.developer) {
      setNotice(res.message || 'Developer status update failed.');
      return;
    }
    upsertDeveloper(res.data.developer);
    setNotice(`${dev.name} ${archiving ? 'archived' : 'restored'}.`);
    await loadAdminDevelopers();
  };

  const openDuplicateReview = async (pair: DuplicateDeveloperPair) => {
    setDupModalPair(pair);
    setDupNote('');
    setDupCompareDetail('');
    const res = await tlcApi.compareDuplicateDevelopers(pair.primaryId, pair.candidateId);
    if (res.ok && res.data?.nonDestructiveNote) {
      setDupCompareDetail(
        `${res.data.primary.developer.name} (${res.data.primary.associatedProjectCount} projects) vs ${res.data.candidate.developer.name} (${res.data.candidate.associatedProjectCount} projects). ${res.data.nonDestructiveNote}`
      );
    }
  };

  const handleDuplicateDecision = async (decision: 'merge' | 'dismiss') => {
    if (!dupModalPair) return;
    const pairKey = [dupModalPair.primaryId, dupModalPair.candidateId].sort().join('::');
    if (decision === 'dismiss') {
      setDismissedPairs((prev) => new Set(prev).add(pairKey));
      setDupModalPair(null);
      setDupNote('');
      setNotice(`Marked ${dupModalPair.primaryName} and ${dupModalPair.candidateName} as distinct entities.`);
      return;
    }

    const res = await tlcApi.archiveDeveloper(
      dupModalPair.candidateId,
      dupNote.trim() || `Consolidated duplicate into ${dupModalPair.primaryName}`,
      dupModalPair.primaryId
    );
    if (!res.ok || !res.data?.developer) {
      setNotice(res.message || 'Duplicate developer consolidation failed.');
      return;
    }
    upsertDeveloper(res.data.developer);
    setDupModalPair(null);
    setDupNote('');
    setNotice(`Safely archived ${dupModalPair.candidateName} and linked into ${dupModalPair.primaryName}.`);
    await loadAdminDevelopers();
  };

  return (
    <div className="space-y-4">
      {/* Developer Directory Metrics Bar */}
      <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold tracking-tight">Developer Directory &amp; Governance</h2>
            <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
              Verified commercial builders · normalized identity keys · non-destructive duplicate consolidation.
            </p>
          </div>
          {capabilities.canCreateDraft && (
            <button
              type="button"
              onClick={openCreateModal}
              className="min-h-11 px-4 rounded-lg bg-[#E96932] text-[#121619] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Add Developer</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
          {[
            { label: 'Active Developers', count: counts.total, filter: '' as const },
            { label: 'Developer Verified', count: counts.verified, filter: 'Developer Verified' as const },
            { label: 'Needs Review', count: counts.pending, filter: 'Needs Review' as const },
            { label: 'Potential Duplicates', count: counts.duplicates, filter: null },
            { label: 'Archived', count: counts.archived, filter: 'Archived' as const },
          ].map((stat) => (
            <button
              key={stat.label}
              type="button"
              disabled={stat.filter === null}
              onClick={() => stat.filter !== null && setStatusFilter(stat.filter)}
              className={`rounded-lg border p-2.5 text-left transition-colors ${
                stat.filter !== null && statusFilter === stat.filter
                  ? 'border-[#E96932] bg-[#FFF5EF] dark:bg-[#2A1D16]'
                  : 'border-[#E6E3DD] dark:border-[#272E34] bg-[#F8F7F4] dark:bg-[#121619]'
              }`}
            >
              <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">{stat.label}</div>
              <div className="mt-0.5 text-xl font-bold font-mono-num">{stat.count}</div>
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <div className="relative sm:col-span-2">
            <Search className="w-3.5 h-3.5 text-[#737C82] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              aria-label="Search developers"
              placeholder="Search developer name, group, city, specialization…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] pl-8 pr-3 text-xs"
            />
          </div>
          <select
            aria-label="Filter developer status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
            className="min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 text-xs"
          >
            <option value="">All Active Developers</option>
            <option value="Developer Verified">Developer Verified</option>
            <option value="Portal Listed">Portal Listed</option>
            <option value="Needs Review">Needs Review</option>
            <option value="Archived">Archived</option>
          </select>
        </div>
      </section>

      {notice && (
        <div role="status" className="rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3.5 py-2.5 text-xs flex items-center justify-between gap-2">
          <span>{notice}</span>
          <button
            type="button"
            aria-label="Dismiss developer notice"
            onClick={() => setNotice('')}
            className="min-h-8 min-w-8 inline-flex items-center justify-center rounded border border-[#DCD8D0] dark:border-[#2F373D]"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Duplicate Developer Review Callout */}
      {activeDuplicates.length > 0 && (
        <section className="rounded-xl border border-[#D97706]/40 bg-[#FFFBEB] dark:bg-[#2A2212] p-3.5 space-y-2 text-xs">
          <div className="flex items-center gap-2 font-bold text-[#92400E] dark:text-[#FBBF24]">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>Potential Duplicate Developers Detected ({activeDuplicates.length})</span>
          </div>
          <div className="space-y-1.5">
            {activeDuplicates.map((pair) => (
              <div
                key={`${pair.primaryId}:${pair.candidateId}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white/80 dark:bg-[#171C20] px-3 py-2 border border-[#E6E3DD] dark:border-[#272E34]"
              >
                <div>
                  <strong>{pair.primaryName}</strong> ↔ <strong>{pair.candidateName}</strong>
                  <span className="ml-2 text-[#646D72] dark:text-[#9AA3A8]">
                    ({pair.confidence} · {pair.reason})
                  </span>
                </div>
                {capabilities.canApproveOrPublish && (
                  <button
                    type="button"
                    onClick={() => void openDuplicateReview(pair)}
                    className="min-h-9 px-3 rounded-md border border-[#E96932] text-[#B84514] dark:text-[#F48A5D] font-semibold inline-flex items-center gap-1"
                  >
                    <GitCompare className="w-3.5 h-3.5" /> Review &amp; Consolidate
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Developer Table / Mobile Cards */}
      <ResponsiveDataList
        stickyHeader
        items={filtered}
        keyExtractor={(d) => d.id}
        emptyState={
          <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-8 text-center space-y-2">
            <Building2 className="w-6 h-6 mx-auto text-[#646D72]" />
            <h3 className="text-sm font-bold">
              {loading ? 'Loading developer directory…' : 'No matching commercial developers'}
            </h3>
          </div>
        }
        columns={[
          {
            key: 'developer',
            header: 'Developer',
            render: (d) => (
              <div className="flex items-center gap-2.5 min-w-[200px]">
                {d.logoUrl ? (
                  <img src={d.logoUrl} alt={d.name} className="w-9 h-9 rounded-lg object-cover border border-[#E6E3DD] dark:border-[#272E34] shrink-0" />
                ) : (
                  <div className="w-9 h-9 rounded-lg bg-[#F4F2EE] dark:bg-[#121619] border border-[#E6E3DD] dark:border-[#272E34] grid place-items-center text-xs font-bold text-[#646D72] shrink-0">
                    {d.name.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <button
                    type="button"
                    onClick={() => setViewDev(d)}
                    className="font-semibold text-left hover:text-[#B84514] dark:hover:text-[#F48A5D] truncate block max-w-[220px]"
                  >
                    {d.name}
                  </button>
                  <div className="text-xs text-[#646D72] dark:text-[#9AA3A8] truncate">
                    {d.group !== d.name ? `${d.group} · ` : ''}{d.hqCity || 'Pune'}
                  </div>
                </div>
              </div>
            ),
          },
          {
            key: 'status',
            header: 'Verification',
            render: (d) => (
              <div className="text-xs space-y-0.5">
                <span className={`font-semibold ${
                  d.verificationStatus === 'Developer Verified'
                    ? 'text-[#166534] dark:text-[#4ADE80]'
                    : 'text-[#92400E] dark:text-[#FBBF24]'
                }`}>
                  {d.verificationStatus}
                </span>
                {d.archiveStatus === 'Archived' && (
                  <div className="text-[11px] text-[#B91C1C]">Archived</div>
                )}
              </div>
            ),
          },
          {
            key: 'projects',
            header: 'Projects & Units',
            align: 'right',
            render: (d) => (
              <div className="text-xs font-mono-num">
                <button
                  type="button"
                  onClick={() => onFilterProjectsByDeveloper(d.name)}
                  className="font-semibold underline hover:text-[#B84514]"
                >
                  {d.associatedProjectsCount} projects
                </button>
                <div className="text-[#646D72] dark:text-[#9AA3A8]">
                  {d.publishedProjectsCount} active · {d.activeListingsCount} live units
                </div>
              </div>
            ),
          },
          {
            key: 'reps',
            header: 'Reps & Contact',
            render: (d) => (
              <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                <span className="font-mono-num">{(d.authorizedReps ?? []).length} authorized rep(s)</span>
                {d.websiteUrl && (
                  <div className="truncate max-w-[160px]">{d.websiteUrl.replace(/^https?:\/\//, '')}</div>
                )}
              </div>
            ),
          },
          {
            key: 'actions',
            header: 'Actions',
            render: (d) => (
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <button
                  type="button"
                  onClick={() => setViewDev(d)}
                  className="min-h-9 px-2.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-semibold"
                >
                  View
                </button>
                {capabilities.canEditProject && (
                  <button
                    type="button"
                    onClick={() => openEditModal(d)}
                    className="min-h-9 px-2.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-semibold inline-flex items-center gap-1"
                  >
                    <Pencil className="w-3 h-3" /> Edit
                  </button>
                )}
                {capabilities.canApproveOrPublish && (
                  <button
                    type="button"
                    onClick={() => void handleVerifyToggle(d)}
                    className="min-h-9 px-2.5 rounded-lg border border-[#166534]/50 text-[#166534] dark:text-[#4ADE80] font-semibold inline-flex items-center gap-1"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    {d.verificationStatus === 'Developer Verified' ? 'Unverify' : 'Verify'}
                  </button>
                )}
                {capabilities.canArchiveOrRestore && (
                  <button
                    type="button"
                    onClick={() => void handleArchiveToggle(d)}
                    className="min-h-9 px-2.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-semibold inline-flex items-center gap-1"
                  >
                    {d.archiveStatus === 'Archived' ? (
                      <>
                        <RotateCcw className="w-3 h-3" /> Restore
                      </>
                    ) : (
                      <>
                        <Archive className="w-3 h-3" /> Archive
                      </>
                    )}
                  </button>
                )}
              </div>
            ),
          },
        ]}
        renderMobileCard={(d) => (
          <article className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3.5 space-y-2.5 text-xs">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold">{d.name}</h3>
                <p className="text-[#646D72] dark:text-[#9AA3A8]">
                  {d.hqCity || 'Pune'} · {d.verificationStatus}
                </p>
              </div>
              <span className="font-mono-num font-semibold">
                {d.associatedProjectsCount} projects
              </span>
            </div>
            <div className="font-mono-num text-[#646D72] dark:text-[#9AA3A8]">
              {d.publishedProjectsCount} active · {d.activeListingsCount} live units · {(d.authorizedReps ?? []).length} reps
            </div>
            <div className="flex flex-wrap gap-1.5 pt-2 border-t border-[#ECE9E3] dark:border-[#252C32]">
              <button
                type="button"
                onClick={() => setViewDev(d)}
                className="min-h-10 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-semibold"
              >
                View
              </button>
              {capabilities.canEditProject && (
                <button
                  type="button"
                  onClick={() => openEditModal(d)}
                  className="min-h-10 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-semibold"
                >
                  Edit
                </button>
              )}
              {capabilities.canArchiveOrRestore && (
                <button
                  type="button"
                  onClick={() => void handleArchiveToggle(d)}
                  className="min-h-10 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-semibold"
                >
                  {d.archiveStatus === 'Archived' ? 'Restore' : 'Archive'}
                </button>
              )}
            </div>
          </article>
        )}
      />

      {/* Add / Edit Developer Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print"
          role="dialog"
          aria-modal="true"
          aria-label={form.id ? `Edit ${form.name}` : 'Add Commercial Developer'}
        >
          <div className="fixed inset-0 bg-black/50" onClick={() => { if (!saving) setModalOpen(false); }} />
          <form
            onSubmit={handleSaveDeveloper}
            className="relative z-10 w-full max-w-2xl max-h-[90dvh] overflow-y-auto rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-5 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between border-b border-[#ECE9E3] dark:border-[#252C32] pb-2.5">
              <h3 className="text-base font-bold">
                {form.id ? `Edit Developer · ${form.name}` : 'Add Commercial Developer'}
              </h3>
              <button
                type="button"
                aria-label="Close developer dialog"
                onClick={() => { if (!saving) setModalOpen(false); }}
                className="min-h-9 min-w-9 inline-flex items-center justify-center rounded-lg border border-[#DCD8D0] dark:border-[#2F373D]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="font-semibold">Official Developer Name *</span>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="e.g. Panchshil Realty"
                  className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 text-sm"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-semibold">Parent Group / Holding Entity</span>
                <input
                  type="text"
                  value={form.group}
                  onChange={(e) => setForm((f) => ({ ...f, group: e.target.value }))}
                  placeholder="e.g. Panchshil Group"
                  className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 text-sm"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-semibold">HQ City</span>
                <input
                  type="text"
                  value={form.hqCity}
                  onChange={(e) => setForm((f) => ({ ...f, hqCity: e.target.value }))}
                  placeholder="Pune"
                  className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 text-sm"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-semibold">Verification Status</span>
                <select
                  value={form.verificationStatus}
                  disabled={!capabilities.canApproveOrPublish}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      verificationStatus: e.target.value as DeveloperVerificationValue,
                    }))
                  }
                  className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 text-sm"
                >
                  <option value="Needs Review">Needs Review</option>
                  <option value="Portal Listed">Portal Listed</option>
                  <option value="Developer Verified">Developer Verified</option>
                </select>
              </label>
              <label className="block space-y-1">
                <span className="font-semibold">Website URL</span>
                <input
                  type="url"
                  value={form.websiteUrl}
                  onChange={(e) => setForm((f) => ({ ...f, websiteUrl: e.target.value }))}
                  placeholder="https://www.developer.in"
                  className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 text-sm"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-semibold">Logo Image URL</span>
                <input
                  type="url"
                  value={form.logoUrl}
                  onChange={(e) => setForm((f) => ({ ...f, logoUrl: e.target.value }))}
                  placeholder="https://.../logo.png"
                  className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 text-sm"
                />
              </label>
              <label className="block space-y-1 sm:col-span-2">
                <span className="font-semibold">Specialization</span>
                <input
                  type="text"
                  value={form.specialization}
                  onChange={(e) => setForm((f) => ({ ...f, specialization: e.target.value }))}
                  className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 text-sm"
                />
              </label>
              <label className="block space-y-1 sm:col-span-2">
                <span className="font-semibold">Office Address</span>
                <input
                  type="text"
                  value={form.address}
                  onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
                  placeholder="Corporate headquarters address"
                  className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 text-sm"
                />
              </label>
              <label className="block space-y-1 sm:col-span-2">
                <span className="font-semibold">Corporate Overview &amp; Track Record</span>
                <textarea
                  rows={2}
                  maxLength={800}
                  value={form.description}
                  onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] p-3 text-sm"
                />
              </label>
            </div>

            {/* Authorized Representatives */}
            <div className="space-y-2 border-t border-[#ECE9E3] dark:border-[#252C32] pt-3">
              <div className="flex items-center justify-between">
                <span className="font-bold">Authorized Developer Representatives</span>
                <button
                  type="button"
                  onClick={() =>
                    setForm((f) => ({
                      ...f,
                      authorizedReps: [...f.authorizedReps, { name: '', role: 'Leasing Head', phone: '', email: '', publicDisplay: false }],
                    }))
                  }
                  className="min-h-8 px-2.5 rounded border border-[#DCD8D0] dark:border-[#2F373D] font-semibold inline-flex items-center gap-1"
                >
                  <UserPlus className="w-3.5 h-3.5" /> Add Representative
                </button>
              </div>
              {form.authorizedReps.map((rep, idx) => (
                <div key={idx} className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-center">
                  <input
                    type="text"
                    placeholder="Rep Name"
                    value={rep.name}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        authorizedReps: f.authorizedReps.map((r, i) => (i === idx ? { ...r, name: e.target.value } : r)),
                      }))
                    }
                    className="min-h-9 rounded border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent px-2"
                  />
                  <input
                    type="text"
                    placeholder="Title / Role"
                    value={rep.role}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        authorizedReps: f.authorizedReps.map((r, i) => (i === idx ? { ...r, role: e.target.value } : r)),
                      }))
                    }
                    className="min-h-9 rounded border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent px-2"
                  />
                  <input
                    type="tel"
                    placeholder="Phone (Staff only)"
                    value={rep.phone || ''}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        authorizedReps: f.authorizedReps.map((r, i) => (i === idx ? { ...r, phone: e.target.value } : r)),
                      }))
                    }
                    className="min-h-9 rounded border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent px-2 font-mono-num"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setForm((f) => ({
                        ...f,
                        authorizedReps: f.authorizedReps.filter((_, i) => i !== idx),
                      }))
                    }
                    className="min-h-9 px-2 rounded border border-[#DC2626]/40 text-[#DC2626] font-semibold inline-flex items-center justify-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Remove
                  </button>
                </div>
              ))}
            </div>

            {formError && (
              <p role="alert" className="text-xs font-semibold text-[#B91C1C]">
                {formError}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-[#ECE9E3] dark:border-[#252C32]">
              <button
                type="button"
                disabled={saving}
                onClick={() => setModalOpen(false)}
                className="min-h-10 px-4 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="min-h-10 px-4 rounded-lg bg-[#E96932] text-[#121619] font-semibold"
              >
                {saving ? 'Saving…' : form.id ? 'Save Developer' : 'Create Developer'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* View Developer Drawer / Modal */}
      {viewDev && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print"
          role="dialog"
          aria-modal="true"
          aria-label={`Developer profile ${viewDev.name}`}
        >
          <div className="fixed inset-0 bg-black/50" onClick={() => setViewDev(null)} />
          <div className="relative z-10 w-full max-w-lg rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-5 space-y-3 text-xs">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold">{viewDev.name}</h3>
                <p className="text-[#646D72] dark:text-[#9AA3A8]">
                  {viewDev.group} · {viewDev.hqCity} · {viewDev.verificationStatus}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close developer view"
                onClick={() => setViewDev(null)}
                className="min-h-9 min-w-9 inline-flex items-center justify-center rounded-lg border border-[#DCD8D0] dark:border-[#2F373D]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {viewDev.description && <p className="text-[#3C4449] dark:text-[#C5CDD2]">{viewDev.description}</p>}
            <dl className="grid grid-cols-2 gap-2 rounded-lg bg-[#F8F7F4] dark:bg-[#121619] p-3">
              <div>
                <dt className="text-[#646D72]">Associated Projects</dt>
                <dd className="font-mono-num font-bold text-sm">{viewDev.associatedProjectsCount}</dd>
              </div>
              <div>
                <dt className="text-[#646D72]">Active Public Units</dt>
                <dd className="font-mono-num font-bold text-sm">{viewDev.activeListingsCount}</dd>
              </div>
              <div className="col-span-2">
                <dt className="text-[#646D72]">Office Address</dt>
                <dd>{viewDev.address || 'Not recorded'}</dd>
              </div>
            </dl>
            <div className="flex flex-wrap justify-between gap-2 pt-2 border-t border-[#ECE9E3] dark:border-[#252C32]">
              {viewDev.websiteUrl ? (
                <a
                  href={viewDev.websiteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-[#B84514]"
                >
                  Official Website <ExternalLink className="w-3.5 h-3.5" />
                </a>
              ) : (
                <span />
              )}
              <button
                type="button"
                onClick={() => {
                  onFilterProjectsByDeveloper(viewDev.name);
                  setViewDev(null);
                }}
                className="min-h-9 px-3 rounded-lg bg-[#E96932] text-[#121619] font-semibold inline-flex items-center gap-1"
              >
                <CheckCircle2 className="w-3.5 h-3.5" /> View Developer Projects
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Duplicate Developer Merge / Dismiss Modal */}
      {dupModalPair && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print"
          role="dialog"
          aria-modal="true"
          aria-label="Review Duplicate Developer"
        >
          <div className="fixed inset-0 bg-black/50" onClick={() => setDupModalPair(null)} />
          <div className="relative z-10 w-full max-w-lg rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-5 space-y-3 text-xs">
            <h3 className="text-base font-bold">Duplicate Developer Review</h3>
            <p className="text-[#646D72] dark:text-[#9AA3A8]">
              Consolidating will safely archive <strong>{dupModalPair.candidateName}</strong> and preserve all project links into <strong>{dupModalPair.primaryName}</strong>.
            </p>
            {dupCompareDetail && (
              <p className="rounded-lg bg-[#F8F7F4] dark:bg-[#121619] p-2.5 text-[11px] text-[#3C4449] dark:text-[#C5CDD2]">
                {dupCompareDetail}
              </p>
            )}
            <input
              type="text"
              placeholder="Audit note / reason"
              value={dupNote}
              onChange={(e) => setDupNote(e.target.value)}
              className="w-full min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3"
            />
            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => void handleDuplicateDecision('dismiss')}
                className="min-h-10 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-semibold"
              >
                Mark Distinct (Dismiss)
              </button>
              <button
                type="button"
                onClick={() => void handleDuplicateDecision('merge')}
                className="min-h-10 px-4 rounded-lg bg-[#E96932] text-[#121619] font-semibold"
              >
                Consolidate into {dupModalPair.primaryName}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
