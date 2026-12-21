import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Flag,
  GitCompare,
  History,
  Lock,
  RotateCcw,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { DirectoryProject } from '../types/tlc';
import { tlcApi } from '../lib/apiClient';
import {
  EnrichedAdminProjectRow,
  PROJECT_DATA_QUALITY_ISSUES,
  ProjectWorkspaceCapabilities,
} from '../utils/projectManagementWorkspace';

interface DataQualitySidePanelProps {
  row: EnrichedAdminProjectRow;
  capabilities: ProjectWorkspaceCapabilities;
  onClose: () => void;
  onOpenEditor: (project: DirectoryProject, initialStep?: number) => void;
  onOpenCompare: (primaryId: string, candidateId: string) => void;
  onOpenLinkedProperties: (project: DirectoryProject) => void;
  onOpenAudit: (project: DirectoryProject) => void;
  onProjectUpdated: (project: DirectoryProject) => void;
}

export const ProjectDataQualitySidePanel: React.FC<DataQualitySidePanelProps> = ({
  row,
  capabilities,
  onClose,
  onOpenEditor,
  onOpenCompare,
  onOpenLinkedProperties,
  onOpenAudit,
  onProjectUpdated,
}) => {
  const { project, completeness, duplicateWarnings, linkedPropertyCount, approvedMediaCount } = row;
  const [issueType, setIssueType] = useState<string>(
    project.dataQualityIssueType || PROJECT_DATA_QUALITY_ISSUES[0]
  );
  const [issueNote, setIssueNote] = useState<string>(project.dataQualityNote || '');
  const [transitionReason, setTransitionReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');

  const handleMarkIncorrect = async (flagged: boolean) => {
    if (busy || !capabilities.canMarkIncorrect) return;
    if (flagged && issueNote.trim().length < 3) {
      setFeedback('Enter a brief data quality note (min 3 chars) before flagging.');
      return;
    }
    setBusy(true);
    setFeedback('');
    try {
      const res = await tlcApi.markProjectIncorrect(project.id, {
        flagged,
        issueType,
        note: issueNote.trim(),
      });
      if (!res.ok || !res.data?.project) {
        setFeedback(res.message || 'Unable to update issue flag.');
        return;
      }
      onProjectUpdated(res.data.project);
      setFeedback(flagged ? 'Flagged in Incorrect Data queue.' : 'Issue cleared.');
    } finally {
      setBusy(false);
    }
  };

  const handleLifecycle = async (
    action: 'submit' | 'approve' | 'publish' | 'unpublish' | 'return-for-correction' | 'archive' | 'restore'
  ) => {
    if (busy) return;
    const reason = transitionReason.trim();
    if (!reason && action !== 'archive' && action !== 'restore') {
      setFeedback('Provide a verification HTTPS URL or governance reason below.');
      return;
    }
    setBusy(true);
    setFeedback('');
    try {
      if (action === 'archive') {
        const res = await tlcApi.archiveAdminProject(project.id, reason || 'Archived from review panel');
        if (!res.ok || !res.data?.project) {
          setFeedback(res.message || 'Project could not be archived.');
          return;
        }
        onProjectUpdated(res.data.project);
        return;
      }
      if (action === 'restore') {
        const res = await tlcApi.restoreAdminProject(project.id, reason || 'Restored from review panel');
        if (!res.ok || !res.data?.project) {
          setFeedback(res.message || 'Project could not be restored.');
          return;
        }
        onProjectUpdated(res.data.project);
        return;
      }
      const res = await tlcApi.transitionProjectPublication(project.id, action, reason);
      if (!res.ok || !res.data?.state) {
        setFeedback(res.message || 'Transition rejected by workflow rules.');
        return;
      }
      onProjectUpdated({ ...project, publicationState: res.data.state } as DirectoryProject);
      setTransitionReason('');
      setFeedback(`Updated publication state to ${res.data.state}.`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <aside
      aria-label="Data quality review side panel"
      className="fixed inset-y-0 right-0 z-40 w-full sm:w-[440px] border-l border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] shadow-2xl flex flex-col no-print"
    >
      <div className="shrink-0 px-4 py-3 border-b border-[#E6E3DD] dark:border-[#272E34] bg-[#F8F7F4] dark:bg-[#121619] flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-bold truncate">{project.officialName}</h3>
          <p className="text-[11px] font-mono-num text-[#646D72] dark:text-[#9AA3A8] truncate">
            {row.publicationState} · {project.locality} · Updated {row.updatedLabel}
          </p>
        </div>
        <button
          type="button"
          aria-label="Close review panel"
          onClick={onClose}
          className="min-h-10 min-w-10 inline-flex items-center justify-center rounded-lg border border-[#DCD8D0] dark:border-[#2F373D]"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
        {/* Completeness Breakdown */}
        <section className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] p-3 space-y-2">
          <div className="flex items-center justify-between font-bold">
            <span>Completeness Score</span>
            <span className="font-mono-num">{completeness.score}/100 ({completeness.tier})</span>
          </div>
          <div className="h-2 rounded-full bg-[#ECE9E3] dark:bg-[#272E34] overflow-hidden">
            <div className="h-full bg-[#E96932]" style={{ width: `${completeness.score}%` }} />
          </div>
          <div className="grid grid-cols-2 gap-1.5 font-mono-num text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
            <div>Identity: {completeness.breakdown.identity}/40</div>
            <div>Specifications: {completeness.breakdown.specifications}/35</div>
            <div>Media: {completeness.breakdown.media}/15</div>
            <div>Inventory: {completeness.breakdown.inventory}/10</div>
          </div>
          {completeness.missingRequiredFields.length > 0 && (
            <p className="text-[#B91C1C] dark:text-[#FCA5A5]">
              Required missing: {completeness.missingRequiredFields.join(', ')}
            </p>
          )}
          {completeness.missingRecommendedFields.length > 0 && (
            <p className="text-[#646D72] dark:text-[#9AA3A8]">
              Recommended gaps: {completeness.missingRecommendedFields.join(', ')}
            </p>
          )}
        </section>

        {/* Zero Inventory Non-Blocking Notice */}
        <section className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-[#F8F7F4] dark:bg-[#121619] p-3 space-y-1">
          <div className="flex items-center gap-1.5 font-semibold">
            <CheckCircle2 className="w-4 h-4 text-[#166534] dark:text-[#4ADE80]" />
            <span>
              {linkedPropertyCount > 0
                ? `${linkedPropertyCount} linked unit(s) · ${approvedMediaCount} approved photo(s)`
                : '0 linked units (Non-blocking)'}
            </span>
          </div>
          <p className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
            Projects without active inventory can still publish under All Commercial Buildings once identity and verification pass.
          </p>
        </section>

        {/* Duplicate Candidates */}
        {duplicateWarnings.length > 0 && (
          <section className="rounded-lg border border-[#D97706]/50 bg-[#FFFBEB] dark:bg-[#2A2212] p-3 space-y-2">
            <div className="flex items-center gap-1.5 font-bold text-[#92400E] dark:text-[#FBBF24]">
              <AlertTriangle className="w-4 h-4" />
              <span>Duplicate Candidates ({duplicateWarnings.length})</span>
            </div>
            {duplicateWarnings.map((dup) => (
              <div key={dup.projectId} className="flex items-center justify-between gap-2 border-t border-[#D97706]/20 pt-1.5">
                <div className="min-w-0">
                  <div className="font-semibold truncate">{dup.officialName}</div>
                  <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">{dup.reasons[0]}</div>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenCompare(project.id, dup.projectId)}
                  className="min-h-8 px-2.5 rounded border border-[#92400E]/40 font-semibold whitespace-nowrap"
                >
                  Compare
                </button>
              </div>
            ))}
          </section>
        )}

        {/* Quick Navigation to Editor Steps & Related Views */}
        <div className="grid grid-cols-2 gap-2">
          {capabilities.canEditProject && (
            <button
              type="button"
              onClick={() => onOpenEditor(project, 1)}
              className="min-h-10 px-3 rounded-lg bg-[#E96932] text-[#121619] font-semibold"
            >
              Open Full Editor
            </button>
          )}
          <button
            type="button"
            onClick={() => onOpenEditor(project, 3)}
            className="min-h-10 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-semibold"
          >
            Manage Media ({row.totalMediaCount})
          </button>
          <button
            type="button"
            onClick={() => onOpenLinkedProperties(project)}
            className="min-h-10 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-semibold"
          >
            Linked Units ({linkedPropertyCount})
          </button>
          {capabilities.canViewAudit && (
            <button
              type="button"
              onClick={() => onOpenAudit(project)}
              className="min-h-10 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-semibold inline-flex items-center justify-center gap-1"
            >
              <History className="w-3.5 h-3.5" /> Audit History
            </button>
          )}
        </div>

        {/* Mark Incorrect / Data Quality Flag */}
        {capabilities.canMarkIncorrect && (
          <section className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] p-3 space-y-2">
            <div className="flex items-center justify-between">
              <h4 className="font-bold flex items-center gap-1.5">
                <Flag className="w-3.5 h-3.5 text-[#D97706]" /> Data Quality Review Flag
              </h4>
              {project.dataQualityFlagged && (
                <span className="font-mono-num text-[11px] font-semibold text-[#B91C1C]">Flagged</span>
              )}
            </div>
            <select
              value={issueType}
              onChange={(e) => setIssueType(e.target.value)}
              className="w-full min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 text-xs"
            >
              {PROJECT_DATA_QUALITY_ISSUES.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
            <textarea
              rows={2}
              value={issueNote}
              onChange={(e) => setIssueNote(e.target.value)}
              placeholder="Note what is inaccurate or needs verification…"
              className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] p-2 text-xs"
            />
            <div className="flex gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleMarkIncorrect(true)}
                className="min-h-9 px-3 rounded border border-[#D97706] text-[#92400E] dark:text-[#FBBF24] font-semibold"
              >
                {project.dataQualityFlagged ? 'Update Issue Flag' : 'Mark Incorrect'}
              </button>
              {project.dataQualityFlagged && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleMarkIncorrect(false)}
                  className="min-h-9 px-3 rounded border border-[#166534] text-[#166534] dark:text-[#4ADE80] font-semibold"
                >
                  Clear Flag
                </button>
              )}
            </div>
          </section>
        )}

        {/* Governance Lifecycle Quick Actions */}
        {(capabilities.canSubmitForReview || capabilities.canApproveOrPublish) && (
          <section className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] p-3 space-y-2">
            <h4 className="font-bold flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5" /> Lifecycle &amp; Governance
            </h4>
            <input
              type="text"
              value={transitionReason}
              onChange={(e) => setTransitionReason(e.target.value)}
              placeholder="Verification HTTPS URL or governance reason…"
              className="w-full min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 text-xs"
            />
            <div className="flex flex-wrap gap-1.5">
              {capabilities.canSubmitForReview &&
                ['Draft', 'Returned for Correction', 'Withdrawn'].includes(row.publicationState) && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleLifecycle('submit')}
                    className="min-h-9 px-2.5 rounded border border-[#DCD8D0] dark:border-[#2F373D] font-semibold"
                  >
                    Submit Review
                  </button>
                )}
              {capabilities.canApproveOrPublish && row.publicationState === 'Under Review' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleLifecycle('approve')}
                  className="min-h-9 px-2.5 rounded border border-[#166534] text-[#166534] dark:text-[#4ADE80] font-semibold"
                >
                  Approve
                </button>
              )}
              {capabilities.canApproveOrPublish && row.publicationState === 'Approved' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleLifecycle('publish')}
                  className="min-h-9 px-2.5 rounded bg-[#166534] text-white font-semibold"
                >
                  Publish
                </button>
              )}
              {capabilities.canApproveOrPublish && row.publicationState === 'Published' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleLifecycle('unpublish')}
                  className="min-h-9 px-2.5 rounded border border-[#D97706] text-[#92400E] dark:text-[#FBBF24] font-semibold"
                >
                  Unpublish
                </button>
              )}
              {capabilities.canArchiveOrRestore && !row.isArchived && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleLifecycle('archive')}
                  className="min-h-9 px-2.5 rounded border border-[#DCD8D0] dark:border-[#2F373D] font-semibold inline-flex items-center gap-1"
                >
                  <Archive className="w-3.5 h-3.5" /> Archive
                </button>
              )}
              {capabilities.canArchiveOrRestore && row.isArchived && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleLifecycle('restore')}
                  className="min-h-9 px-2.5 rounded border border-[#166534] text-[#166534] dark:text-[#4ADE80] font-semibold inline-flex items-center gap-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Restore
                </button>
              )}
            </div>
          </section>
        )}

        {feedback && (
          <p role="status" className="rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] p-2.5 text-xs font-medium">
            {feedback}
          </p>
        )}
      </div>
    </aside>
  );
};

interface DuplicateCompareModalProps {
  primaryId: string;
  initialCandidateId?: string;
  allProjects: readonly DirectoryProject[];
  canPrepareMerge: boolean;
  onClose: () => void;
}

export const ProjectDuplicateCompareModal: React.FC<DuplicateCompareModalProps> = ({
  primaryId,
  initialCandidateId,
  allProjects,
  canPrepareMerge,
  onClose,
}) => {
  const [candidateId, setCandidateId] = useState(initialCandidateId || '');
  const [comparison, setComparison] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [mergeReason, setMergeReason] = useState('');
  const [status, setStatus] = useState('');

  useEffect(() => {
    if (!candidateId || candidateId === primaryId) {
      setComparison(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setStatus('');
    void tlcApi.compareProjectDuplicates(primaryId, candidateId).then((res) => {
      if (cancelled) return;
      if (res.ok && res.data?.comparison) setComparison(res.data.comparison);
      else setStatus(res.message || 'Could not load comparison.');
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [primaryId, candidateId]);

  const handlePrepareMerge = async () => {
    if (!comparison || !mergeReason.trim()) return;
    const recommendedId = comparison.recommendedCanonicalId;
    const sourceId = recommendedId === primaryId ? candidateId : primaryId;
    const targetId = recommendedId;
    const res = await tlcApi.prepareProjectMerge(sourceId, targetId, mergeReason.trim());
    if (!res.ok) {
      setStatus(res.message || 'Merge preparation blocked.');
      return;
    }
    setStatus('Non-destructive merge preparation plan recorded. Both projects remain untouched until controlled execution.');
  };

  const candidates = allProjects.filter((p) => p.division === 'Commercial' && p.id !== primaryId);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print" role="dialog" aria-modal="true" aria-label="Compare Duplicate Projects">
      <div className="fixed inset-0 bg-black/50" onClick={onClose} />
      <div className="relative z-10 w-full max-w-3xl max-h-[90dvh] overflow-y-auto rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 sm:p-5 space-y-4 text-xs">
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#ECE9E3] dark:border-[#252C32]">
          <div className="flex items-center gap-2 font-bold text-sm">
            <GitCompare className="w-4 h-4 text-[#E96932]" />
            <span>Compare &amp; Prepare Duplicate Merge</span>
          </div>
          <button type="button" onClick={onClose} className="min-h-10 min-w-10 inline-flex items-center justify-center rounded-lg border border-[#DCD8D0] dark:border-[#2F373D]">
            <X className="w-4 h-4" />
          </button>
        </div>

        <label className="block space-y-1">
          <span className="font-semibold">Compare against project:</span>
          <select
            value={candidateId}
            onChange={(e) => setCandidateId(e.target.value)}
            className="w-full min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 text-xs"
          >
            <option value="">Select duplicate candidate…</option>
            {candidates.map((c) => (
              <option key={c.id} value={c.id}>
                {c.officialName} ({c.locality}{c.reraNumber ? ` · ${c.reraNumber}` : ''})
              </option>
            ))}
          </select>
        </label>

        {loading && <p>Comparing records…</p>}

        {comparison && (
          <div className="space-y-3">
            <div className="rounded-lg border border-[#166534]/40 bg-[#F0FDF4] dark:bg-[#132518] p-3 space-y-1">
              <div className="font-bold">
                Recommended Canonical Record:{' '}
                {comparison.recommendedCanonicalId === comparison.primary.id
                  ? comparison.primary.officialName
                  : comparison.candidate.officialName}
              </div>
              <p className="text-[11px]">{(comparison.recommendationReasons || []).join(' · ')}</p>
            </div>

            <div className="overflow-x-auto border border-[#E6E3DD] dark:border-[#272E34] rounded-lg">
              <table className="w-full text-left border-collapse">
                <thead className="bg-[#F8F7F4] dark:bg-[#121619] text-[11px] font-semibold">
                  <tr>
                    <th className="p-2 border-b border-[#E6E3DD] dark:border-[#272E34]">Field</th>
                    <th className="p-2 border-b border-[#E6E3DD] dark:border-[#272E34]">
                      {comparison.primary.officialName} ({comparison.primary.linkedPropertyCount} units · {comparison.primary.completenessScore}pts)
                    </th>
                    <th className="p-2 border-b border-[#E6E3DD] dark:border-[#272E34]">
                      {comparison.candidate.officialName} ({comparison.candidate.linkedPropertyCount} units · {comparison.candidate.completenessScore}pts)
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECE9E3] dark:divide-[#252C32]">
                  {comparison.fields.map((row: any) => (
                    <tr key={row.field} className={row.differs ? 'bg-[#FFFBEB]/60 dark:bg-[#2A2212]/40' : ''}>
                      <td className="p-2 font-semibold">{row.label}</td>
                      <td className="p-2">{row.primaryValue ?? '—'}</td>
                      <td className="p-2">{row.candidateValue ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {canPrepareMerge && (
              <div className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] p-3 space-y-2">
                <label className="block space-y-1">
                  <span className="font-semibold">Controlled Merge Preparation Reason (Non-Destructive)</span>
                  <input
                    type="text"
                    value={mergeReason}
                    onChange={(e) => setMergeReason(e.target.value)}
                    placeholder="Reason for consolidating into recommended canonical project…"
                    className="w-full min-h-10 rounded border border-[#DCD8D0] dark:border-[#2F373D] bg-transparent px-3 text-xs"
                  />
                </label>
                <button
                  type="button"
                  disabled={!mergeReason.trim()}
                  onClick={() => void handlePrepareMerge()}
                  className="min-h-10 px-4 rounded-lg bg-[#E96932] text-[#121619] font-semibold disabled:opacity-40"
                >
                  Create Controlled Merge Plan
                </button>
              </div>
            )}
          </div>
        )}

        {status && <p role="status" className="rounded border p-2.5 font-medium">{status}</p>}
      </div>
    </div>
  );
};

interface DeleteDraftSafetyModalProps {
  project: DirectoryProject;
  onClose: () => void;
  onDeleted: (projectId: string) => void;
}

export const ProjectSafeDeleteDraftModal: React.FC<DeleteDraftSafetyModalProps> = ({
  project,
  onClose,
  onDeleted,
}) => {
  const [loading, setLoading] = useState(true);
  const [eligibility, setEligibility] = useState<{
    eligible: boolean;
    blockers: string[];
    linkedPropertyCount: number;
    linkedMediaCount: number;
    linkedContactCount: number;
    linkedEnquiryCount: number;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    void tlcApi.getProjectDeletionEligibility(project.id).then((res) => {
      if (cancelled) return;
      if (res.ok && res.data?.eligibility) {
        setEligibility(res.data.eligibility);
      } else {
        setError(res.message || 'Unable to verify deletion eligibility.');
      }
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [project.id]);

  const confirmDelete = async () => {
    if (!eligibility?.eligible || deleting) return;
    setDeleting(true);
    setError('');
    try {
      const res = await tlcApi.deleteEmptyProjectDraft(project.id);
      if (!res.ok) {
        setError(res.message || 'Deletion blocked on server.');
        return;
      }
      onDeleted(project.id);
      onClose();
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print" role="dialog" aria-modal="true" aria-label="Empty Draft Deletion Safety Check">
      <div className="fixed inset-0 bg-black/50" onClick={onClose} />
      <div className="relative z-10 w-full max-w-md rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 sm:p-5 space-y-3 text-xs">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold flex items-center gap-1.5">
            <Lock className="w-4 h-4 text-[#DC2626]" /> Safe Empty-Draft Deletion Check
          </h3>
          <button type="button" onClick={onClose} className="min-h-9 min-w-9 inline-flex items-center justify-center rounded border">
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="font-semibold">{project.officialName} ({project.id})</p>

        {loading ? (
          <p>Verifying server deletion eligibility…</p>
        ) : eligibility ? (
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-1.5 font-mono-num text-[11px] rounded-lg border p-2.5">
              <div>Linked Units: {eligibility.linkedPropertyCount}</div>
              <div>Media Items: {eligibility.linkedMediaCount}</div>
              <div>Contacts: {eligibility.linkedContactCount}</div>
              <div>Enquiries: {eligibility.linkedEnquiryCount}</div>
            </div>
            {eligibility.eligible ? (
              <p className="text-[#166534] dark:text-[#4ADE80] font-medium">
                Confirmed empty draft with zero dependencies. Eligible for permanent draft removal.
              </p>
            ) : (
              <div className="rounded border border-[#DC2626]/40 bg-[#FEF2F2] dark:bg-[#2B1414] p-2.5 space-y-1 text-[#B91C1C] dark:text-[#FCA5A5]">
                <div className="font-bold">Deletion Blocked:</div>
                {eligibility.blockers.map((b) => (
                  <p key={b}>{b}</p>
                ))}
              </div>
            )}
          </div>
        ) : null}

        {error && <p role="alert" className="text-[#DC2626] font-medium">{error}</p>}

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="min-h-10 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-semibold">
            Cancel
          </button>
          {eligibility?.eligible && (
            <button
              type="button"
              disabled={deleting}
              onClick={() => void confirmDelete()}
              className="min-h-10 px-4 rounded-lg bg-[#DC2626] text-white font-semibold inline-flex items-center gap-1"
            >
              <Trash2 className="w-3.5 h-3.5" /> {deleting ? 'Deleting…' : 'Confirm Delete Empty Draft'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

interface AuditHistoryModalProps {
  project: DirectoryProject;
  onClose: () => void;
}

export const ProjectAuditHistoryModal: React.FC<AuditHistoryModalProps> = ({ project, onClose }) => {
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState<Array<Record<string, unknown>>>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    void tlcApi.getProjectFieldAudit(project.id).then((res) => {
      if (cancelled) return;
      if (res.ok && res.data) {
        setItems(res.data.items || []);
      } else {
        setError(res.message || 'Audit history unavailable.');
      }
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [project.id]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print" role="dialog" aria-modal="true" aria-label="Project Audit History">
      <div className="fixed inset-0 bg-black/50" onClick={onClose} />
      <div className="relative z-10 w-full max-w-2xl max-h-[85dvh] overflow-y-auto rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 sm:p-5 space-y-3 text-xs">
        <div className="flex items-center justify-between pb-2 border-b border-[#ECE9E3] dark:border-[#252C32]">
          <h3 className="text-sm font-bold flex items-center gap-1.5">
            <History className="w-4 h-4 text-[#E96932]" /> Field &amp; Governance Audit · {project.officialName}
          </h3>
          <button type="button" onClick={onClose} className="min-h-9 min-w-9 inline-flex items-center justify-center rounded border">
            <X className="w-4 h-4" />
          </button>
        </div>

        {loading && <p>Loading audit trail…</p>}
        {error && <p role="alert" className="text-[#DC2626]">{error}</p>}
        {!loading && !error && items.length === 0 && (
          <p className="text-[#646D72] dark:text-[#9AA3A8]">No recorded field audit entries yet for this project.</p>
        )}
        <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32]">
          {items.map((entry, idx) => (
            <div key={String(entry.id ?? idx)} className="py-2.5 space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold">{String(entry.action)}</span>
                <span className="font-mono-num text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                  {String(entry.createdAt || '').slice(0, 19).replace('T', ' ')} · {String(entry.actorRole)}
                </span>
              </div>
              {Boolean(entry.reason) && <p className="text-[#525A5F] dark:text-[#A5AEB4]">Reason: {String(entry.reason)}</p>}
              {Array.isArray(entry.changedFields) && entry.changedFields.length > 0 && (
                <div className="font-mono-num text-[11px] bg-[#F8F7F4] dark:bg-[#121619] rounded p-2 space-y-0.5">
                  {entry.changedFields.map((diff: any, i: number) => (
                    <div key={i}>
                      <strong>{diff.field}:</strong> {JSON.stringify(diff.before)} → {JSON.stringify(diff.after)}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
