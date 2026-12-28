import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  ExternalLink,
  FileCheck2,
  FileQuestion,
  Image as ImageIcon,
  MessageSquare,
  RefreshCw,
  ShieldCheck,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { tlcApi, type AdminManagedUserRecord } from '../lib/apiClient';
import { useTlcStore } from '../store/useTlcStore';
import {
  ArchiveStatus,
  AvailabilityStatus,
  UserRole,
  VerificationStatus,
  type PropertyItem,
} from '../types/tlc';
import { findSilentDuplicateUnitMatches } from '../utils/aiPropertyParser';
import { NeedsReviewWorkbench } from './NeedsReviewWorkbench';
import { WhatsappIntakeQueuePanel } from './WhatsappIntakeQueuePanel';

type ApprovalTab =
  | 'needs-review'
  | 'developer-claims'
  | 'new-projects'
  | 'project-updates'
  | 'verifications'
  | 'properties-media'
  | 'whatsapp-intake';

interface DeveloperClaimRow {
  id: string;
  projectId: string;
  projectName: string;
  developerId: string;
  type: 'Claim' | 'Correction';
  status: string;
  note: string;
  createdAt: string;
  updatedAt: string;
  reviewDecision?: string;
  reviewReason?: string;
  requestedDocuments?: string[];
  developerName?: string;
  developerCompany?: string;
  developerEmail?: string;
  developerPhone?: string;
  developerAccountStatus?: string;
}

interface NewProjectReqRow {
  id: string;
  officialName: string;
  locality: string;
  developerName: string;
  reraNumber?: string;
  category: string;
  areaRange?: string;
  priceRange?: string;
  note?: string;
  submittedByName: string;
  submittedByRole: string;
  status: string;
  reviewReason?: string;
  createdProjectId?: string;
  createdAt: string;
}

export const SuperAdminApprovalsCenter: React.FC = () => {
  const {
    properties,
    projects,
    centralMediaLibrary,
    brokerProfiles,
    activeAccount,
    adminSummary,
    reviewPropertySubmission,
    approveOrRejectMedia,
    refreshLiveWorkspace,
    refreshAdminSummary,
    setRoute,
    notify,
  } = useTlcStore();

  const [tab, setTab] = useState<ApprovalTab>('needs-review');
  const [devClaims, setDevClaims] = useState<DeveloperClaimRow[]>([]);
  const [newProjReqs, setNewProjReqs] = useState<NewProjectReqRow[]>([]);
  const [pendingUsers, setPendingUsers] = useState<AdminManagedUserRecord[]>([]);
  const [waNeedsReviewCount, setWaNeedsReviewCount] = useState<number | null>(null);
  const [loadedTabs, setLoadedTabs] = useState<Partial<Record<ApprovalTab, boolean>>>({});
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notesById, setNotesById] = useState<Record<string, string>>({});
  const [mapProjectById, setMapProjectById] = useState<Record<string, string>>({});
  const [statusFilter, setStatusFilter] = useState<'pending' | 'all'>('pending');

  const isSuperAdmin = activeAccount.role === UserRole.SUPER_ADMIN;

  const loadTabQueue = useCallback(async (targetTab: ApprovalTab, force = false) => {
    if (targetTab === 'needs-review' || targetTab === 'project-updates' || targetTab === 'whatsapp-intake') return;
    if (!force && loadedTabs[targetTab]) return;
    setLoading(true);
    try {
      if (targetTab === 'developer-claims') {
        const claimsRes = await tlcApi.listAdminDeveloperClaims().catch(() => ({ ok: false as const }));
        if (claimsRes.ok && 'data' in claimsRes && claimsRes.data?.claims) {
          setDevClaims(claimsRes.data.claims);
        }
        setLoadedTabs((prev) => ({ ...prev, 'developer-claims': true }));
      } else if (targetTab === 'new-projects') {
        const reqsRes = await tlcApi.listNewProjectRequests().catch(() => ({ ok: false as const }));
        if (reqsRes.ok && 'data' in reqsRes && reqsRes.data?.requests) {
          setNewProjReqs(reqsRes.data.requests);
        }
        setLoadedTabs((prev) => ({ ...prev, 'new-projects': true }));
      } else if (targetTab === 'verifications') {
        const usersRes = await tlcApi.getAdminUsers().catch(() => ({ ok: false as const }));
        if (usersRes.ok && 'data' in usersRes && usersRes.data?.users) {
          setPendingUsers(usersRes.data.users.filter((u) => u.status === 'Pending Approval'));
        }
        setLoadedTabs((prev) => ({ ...prev, verifications: true }));
      } else if (targetTab === 'properties-media') {
        await refreshLiveWorkspace(false).catch(() => undefined);
        setLoadedTabs((prev) => ({ ...prev, 'properties-media': true }));
      }
    } finally {
      setLoading(false);
    }
  }, [loadedTabs, refreshLiveWorkspace]);

  const loadQueues = useCallback(async () => {
    await loadTabQueue(tab, true);
  }, [loadTabQueue, tab]);

  useEffect(() => {
    void loadTabQueue(tab, false);
  }, [tab, loadTabQueue]);

  const pendingDevClaims = useMemo(
    () =>
      devClaims.filter(
        (c) =>
          statusFilter === 'all' ||
          c.status === 'Submitted' ||
          c.status === 'Under Review' ||
          c.reviewDecision === 'Documents Requested',
      ),
    [devClaims, statusFilter],
  );

  const pendingDevClaimsCount = devClaims.filter(
    (c) => c.status === 'Submitted' || c.status === 'Under Review',
  ).length;

  const pendingNewProjReqs = useMemo(
    () =>
      newProjReqs.filter(
        (r) =>
          statusFilter === 'all' ||
          r.status === 'Pending Review' ||
          r.status === 'Documents Requested',
      ),
    [newProjReqs, statusFilter],
  );

  const pendingNewProjCount = newProjReqs.filter((r) => r.status === 'Pending Review').length;

  const pendingProposals = useMemo(
    () => projects.filter((p) => Boolean(p.pendingDeveloperProposal)),
    [projects],
  );

  const pendingBrokerClaims = useMemo(
    () =>
      brokerProfiles.filter(
        (b) =>
          b.claimStatus === 'Pending Review' ||
          b.verificationStatus === 'Pending Verification' ||
          b.membershipRequest?.status === 'Pending Admin Approval',
      ),
    [brokerProfiles],
  );

  const pendingProperties = useMemo(
    () =>
      properties.filter(
        (p) =>
          p.portfolio === 'Commercial' &&
          p.archiveStatus !== ArchiveStatus.ARCHIVED &&
          p.approvalStatus === 'Pending Review',
      ),
    [properties],
  );

  const pendingMedia = useMemo(
    () =>
      centralMediaLibrary.filter(
        (m) => m.approvalStatus === 'Pending Review' || (!m.approvedForPublic && m.approvalStatus !== 'Rejected'),
      ),
    [centralMediaLibrary],
  );

  const summaryStats = adminSummary?.stats;
  const effectiveDevClaimsCount = loadedTabs['developer-claims']
    ? pendingDevClaimsCount
    : (summaryStats?.pendingDeveloperClaims ?? pendingDevClaimsCount);
  const effectiveNewProjCount = loadedTabs['new-projects']
    ? pendingNewProjCount
    : (summaryStats?.pendingNewProjectRequests ?? pendingNewProjCount);
  const effectiveProposalsCount =
    pendingProposals.length || (summaryStats?.pendingDeveloperProposals ?? 0);
  const effectiveKycCount = loadedTabs.verifications
    ? pendingUsers.length + pendingBrokerClaims.length
    : (summaryStats?.accountsPendingApproval ?? 0) +
      (summaryStats?.pendingBrokerVerifications ?? pendingBrokerClaims.length);
  const effectivePropsMediaCount = loadedTabs['properties-media']
    ? pendingProperties.length + pendingMedia.length
    : (summaryStats?.pendingPropertyApprovals ?? pendingProperties.length) +
      (summaryStats?.pendingMediaApprovals ?? pendingMedia.length);
  const effectiveWaIntakeCount =
    waNeedsReviewCount ?? (summaryStats?.pendingWhatsappIntake ?? 0);

  const totalPending =
    effectiveDevClaimsCount +
    effectiveNewProjCount +
    effectiveProposalsCount +
    effectiveKycCount +
    effectivePropsMediaCount +
    effectiveWaIntakeCount;

  const getNote = (id: string) => (notesById[id] || '').trim();

  const handleReviewDevClaim = async (
    claim: DeveloperClaimRow,
    decision: 'Approved' | 'Rejected' | 'Documents Requested',
  ) => {
    const reason = getNote(claim.id);
    if ((decision === 'Rejected' || decision === 'Documents Requested') && !reason) {
      notify(`Enter a short reason or requested documents note before selecting ${decision}.`, 'warning');
      return;
    }
    setBusyId(claim.id);
    const res = await tlcApi.reviewAdminDeveloperClaim(claim.id, {
      decision,
      reason: reason || undefined,
      requestedDocuments:
        decision === 'Documents Requested' ? [reason || 'RERA Certificate / Developer Authorization Letter'] : undefined,
    });
    setBusyId(null);
    if (res.ok) {
      notify(
        decision === 'Approved'
          ? `Approved ${claim.projectName} claim${res.data?.associatedProject ? ' and automatically associated project to developer' : ''}.`
          : `${claim.projectName} claim updated: ${decision}. Developer notified.`,
        'success',
      );
      await Promise.all([loadQueues(), refreshLiveWorkspace(false), refreshAdminSummary()]);
    } else {
      notify(res.message || 'Could not review developer claim.', 'warning');
    }
  };

  const handleReviewNewProject = async (
    req: NewProjectReqRow,
    decision: 'Approved' | 'Rejected' | 'Documents Requested',
  ) => {
    const reason = getNote(req.id);
    if ((decision === 'Rejected' || decision === 'Documents Requested') && !reason) {
      notify(`Enter a note or requested documents list before selecting ${decision}.`, 'warning');
      return;
    }
    setBusyId(req.id);
    const res = await tlcApi.reviewAdminNewProjectRequest(req.id, {
      decision,
      reason: reason || undefined,
      requestedDocuments: decision === 'Documents Requested' ? [reason] : undefined,
    });
    setBusyId(null);
    if (res.ok) {
      notify(
        decision === 'Approved'
          ? `Approved new project ${req.officialName} and created directory draft.`
          : `New project request ${req.officialName} marked ${decision}.`,
        'success',
      );
      await Promise.all([loadQueues(), refreshLiveWorkspace(false), refreshAdminSummary()]);
    } else {
      notify(res.message || 'Could not review new project request.', 'warning');
    }
  };

  const handleReviewProposal = async (
    projectId: string,
    projectName: string,
    decision: 'apply' | 'dismiss' | 'request_documents',
  ) => {
    const note = getNote(projectId);
    if (decision === 'request_documents' && !note) {
      notify('Enter which documents are needed before requesting documents.', 'warning');
      return;
    }
    setBusyId(projectId);
    const res = await tlcApi.decideDeveloperProjectProposal(
      projectId,
      decision,
      note || undefined,
      decision === 'request_documents' ? [note] : undefined,
    );
    setBusyId(null);
    if (res.ok) {
      notify(
        decision === 'apply'
          ? `Applied developer project update for ${projectName}.`
          : decision === 'request_documents'
            ? `Requested documents for ${projectName} update.`
            : `Dismissed developer update for ${projectName}.`,
        'success',
      );
      await Promise.all([refreshLiveWorkspace(false), refreshAdminSummary()]);
    } else {
      notify(res.message || 'Could not process project update proposal.', 'warning');
    }
  };

  const handleReviewAccount = async (
    user: AdminManagedUserRecord,
    decision: 'Approved' | 'Rejected' | 'Documents Requested',
  ) => {
    const reason = getNote(user.id);
    if ((decision === 'Rejected' || decision === 'Documents Requested') && !reason) {
      notify(`Enter a note before selecting ${decision}.`, 'warning');
      return;
    }
    setBusyId(user.id);
    const res = await tlcApi.updateAdminUser(user.id, {
      decision,
      reason: reason || undefined,
      requestedDocuments: decision === 'Documents Requested' ? [reason] : undefined,
    });
    setBusyId(null);
    if (res.ok) {
      notify(`${user.name} (${user.role}): ${decision}. Notification sent.`, 'success');
      await Promise.all([loadQueues(), refreshAdminSummary()]);
    } else {
      notify(res.message || 'Could not review user account.', 'warning');
    }
  };

  const handleReviewBrokerClaim = async (
    brokerId: string,
    brokerName: string,
    decision: 'Approved' | 'Rejected' | 'Documents Requested',
  ) => {
    const reason = getNote(brokerId);
    if ((decision === 'Rejected' || decision === 'Documents Requested') && !reason) {
      notify(`Enter a note before selecting ${decision}.`, 'warning');
      return;
    }
    setBusyId(brokerId);
    const res = await tlcApi.reviewBrokerClaim(
      brokerId,
      decision,
      reason || undefined,
      decision === 'Documents Requested' ? [reason] : undefined,
    );
    setBusyId(null);
    if (res.ok) {
      notify(`Broker ${brokerName}: ${decision}. Notification sent.`, 'success');
      await Promise.all([refreshLiveWorkspace(false), refreshAdminSummary()]);
    } else {
      notify(res.message || 'Could not review broker claim.', 'warning');
    }
  };

  const handleReviewProperty = async (
    propId: string,
    decision: 'Approved' | 'Rejected' | 'Returned for Correction',
  ) => {
    const note = getNote(propId);
    if (decision !== 'Approved' && !note) {
      notify('Enter a note or requested documents details before returning/rejecting.', 'warning');
      return;
    }
    setBusyId(propId);
    await reviewPropertySubmission(propId, decision, note || undefined);
    setBusyId(null);
    await refreshAdminSummary();
  };

  const handleMapUnlistedAndPublish = async (p: PropertyItem) => {
    const targetId = mapProjectById[p.id];
    const target = projects.find((pr) => pr.id === targetId);
    if (!target) {
      notify('Select an existing project from the dropdown before mapping.', 'warning');
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    setBusyId(p.id);
    const res = await tlcApi.updateProperty(
      p.id,
      {
        projectId: target.id,
        projectName: target.officialName,
        location: target.locality || p.location,
        unlistedProjectName: '',
        approvalStatus: 'Approved',
        verificationStatus: VerificationStatus.VERIFIED,
        availabilityStatus: AvailabilityStatus.AVAILABLE,
        lastVerifiedDate: today,
        verifiedBy: activeAccount.name,
      },
      true,
      { confirmDistinctUnit: true }
    );
    setBusyId(null);
    if (res.ok) {
      notify(`Mapped ${p.propertyCode} to ${target.officialName} and published live.`, 'success');
      await Promise.all([refreshLiveWorkspace(false), refreshAdminSummary()]);
    } else {
      notify(res.message || 'Could not map and publish listing.', 'warning');
    }
  };

  const handleCreateProjectAndPublish = async (p: PropertyItem) => {
    const officialName = (p.unlistedProjectName || p.projectName || '').trim();
    const locality = (p.location || 'Pune').trim();
    if (!officialName) {
      notify('Missing project name on this submission.', 'warning');
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    setBusyId(p.id);
    const draftRes = await tlcApi.createAdminProjectDraft({
      officialName,
      locality,
      developerName: p.developerName?.trim() || 'Developer TBD',
      constructionStatus: 'Ready to Move',
    });
    const createdProject = draftRes.data?.project;
    if (!draftRes.ok || !createdProject?.id) {
      setBusyId(null);
      notify(draftRes.message || 'Could not create new project draft.', 'warning');
      return;
    }
    const pubRes = await tlcApi.publishAdminProjectDraft(createdProject.id);
    if (!pubRes.ok) {
      setBusyId(null);
      notify(pubRes.message || 'Project draft created, but could not publish it yet.', 'warning');
      return;
    }
    const mapRes = await tlcApi.updateProperty(
      p.id,
      {
        projectId: createdProject.id,
        projectName: createdProject.officialName,
        location: createdProject.locality,
        unlistedProjectName: '',
        approvalStatus: 'Approved',
        verificationStatus: VerificationStatus.VERIFIED,
        availabilityStatus: AvailabilityStatus.AVAILABLE,
        lastVerifiedDate: today,
        verifiedBy: activeAccount.name,
      },
      true,
      { confirmDistinctUnit: true }
    );
    setBusyId(null);
    if (mapRes.ok) {
      notify(`Created ${createdProject.officialName}, published it, and published ${p.propertyCode}.`, 'success');
      await Promise.all([refreshLiveWorkspace(false), refreshAdminSummary()]);
    } else {
      notify(mapRes.message || 'Project published, but could not link & publish the unit.', 'warning');
    }
  };

  const handleMergeDuplicateProperty = async (p: PropertyItem, match: PropertyItem) => {
    setBusyId(p.id);
    const mergePatch: Partial<PropertyItem> = {};
    if (p.remarks?.trim()) {
      mergePatch.remarks = [match.remarks?.trim(), `Merged from ${p.propertyCode}: ${p.remarks.trim()}`]
        .filter(Boolean)
        .join(' | ');
    }
    if (!match.googleMapsUrl && p.googleMapsUrl) {
      mergePatch.googleMapsUrl = p.googleMapsUrl;
    }
    if ((!match.carpetAreaSqFt || match.carpetAreaSqFt <= 0) && p.carpetAreaSqFt > 0) {
      mergePatch.carpetAreaSqFt = p.carpetAreaSqFt;
    }
    if ((!match.builtUpAreaSqFt || match.builtUpAreaSqFt <= 0) && p.builtUpAreaSqFt && p.builtUpAreaSqFt > 0) {
      mergePatch.builtUpAreaSqFt = p.builtUpAreaSqFt;
    }
    if (Object.keys(mergePatch).length > 0) {
      const patchRes = await tlcApi.updateProperty(match.id, mergePatch, false);
      if (!patchRes.ok) {
        setBusyId(null);
        notify(patchRes.message || 'Could not merge details into existing listing.', 'warning');
        return;
      }
    }
    await reviewPropertySubmission(p.id, 'Rejected', getNote(p.id) || `Merged into ${match.propertyCode}`);
    await tlcApi.archiveProperty(p.id, true).catch(() => undefined);
    setBusyId(null);
    notify(`Merged details into ${match.propertyCode} and archived ${p.propertyCode}.`, 'success');
    await Promise.all([refreshLiveWorkspace(false), refreshAdminSummary()]);
  };

  const handleApproveDistinctDuplicate = async (p: PropertyItem) => {
    const today = new Date().toISOString().slice(0, 10);
    setBusyId(p.id);
    const res = await tlcApi.updateProperty(
      p.id,
      {
        approvalStatus: 'Approved',
        verificationStatus: VerificationStatus.VERIFIED,
        availabilityStatus: AvailabilityStatus.AVAILABLE,
        lastVerifiedDate: today,
        verifiedBy: activeAccount.name,
        approvalNote: getNote(p.id) || 'Approved both as distinct unit listings',
      },
      true,
      { confirmDistinctUnit: true }
    );
    setBusyId(null);
    if (res.ok) {
      notify(`Approved ${p.propertyCode} alongside existing listing.`, 'success');
      await Promise.all([refreshLiveWorkspace(false), refreshAdminSummary()]);
    } else {
      notify(res.message || 'Could not approve listing.', 'warning');
    }
  };

  const handleRejectAndArchiveDuplicate = async (p: PropertyItem) => {
    setBusyId(p.id);
    await reviewPropertySubmission(p.id, 'Rejected', getNote(p.id) || 'Duplicate unit listing');
    await tlcApi.archiveProperty(p.id, true).catch(() => undefined);
    setBusyId(null);
    notify(`Rejected and archived duplicate ${p.propertyCode}.`, 'success');
    await Promise.all([refreshLiveWorkspace(false), refreshAdminSummary()]);
  };

  const handleReviewMedia = async (
    mediaId: string,
    decision: 'Approved' | 'Rejected' | 'Documents Requested',
  ) => {
    const reason = getNote(mediaId);
    setBusyId(mediaId);
    if (decision === 'Documents Requested') {
      const res = await tlcApi.patchCentralMedia(mediaId, {
        decision: 'Documents Requested',
        reason: reason || 'Please upload clear, unwatermarked commercial photos.',
      });
      if (res.ok) notify('Media document/re-upload request saved.', 'success');
      else notify(res.message || 'Could not update media.', 'warning');
    } else {
      await approveOrRejectMedia(mediaId, decision === 'Approved' ? 'Approved' : 'Rejected');
    }
    setBusyId(null);
    await refreshAdminSummary();
  };

  const tabs: Array<{
    id: ApprovalTab;
    label: string;
    count: number;
    Icon: React.FC<{ className?: string }>;
  }> = [
    { id: 'needs-review', label: 'Needs Review', count: effectivePropsMediaCount + effectiveWaIntakeCount, Icon: AlertTriangle },
    { id: 'developer-claims', label: 'Project Claims', count: effectiveDevClaimsCount, Icon: ShieldCheck },
    { id: 'new-projects', label: 'New Projects', count: effectiveNewProjCount, Icon: Building2 },
    { id: 'project-updates', label: 'Project Updates', count: effectiveProposalsCount, Icon: FileCheck2 },
    {
      id: 'verifications',
      label: 'Broker & Dev KYC',
      count: effectiveKycCount,
      Icon: UserCheck,
    },
    {
      id: 'properties-media',
      label: 'Properties & Media',
      count: effectivePropsMediaCount,
      Icon: ImageIcon,
    },
    {
      id: 'whatsapp-intake',
      label: 'WhatsApp Intake',
      count: effectiveWaIntakeCount,
      Icon: MessageSquare,
    },
  ];

  return (
    <section
      aria-label="Super Admin Pending Approvals Center"
      className="rounded-xl border border-[#E96932]/40 bg-white dark:bg-[#171C20] overflow-hidden shadow-xs"
    >
      <div className="px-4 py-3.5 sm:px-5 border-b border-[#ECE9E3] dark:border-[#252C32] bg-[#FFF8F4] dark:bg-[#1E1916] flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-bold text-[#202629] dark:text-[#F5F5F2]">
              Pending Portal Approvals
            </h2>
            <span className="rounded-full bg-[#E96932] px-2.5 py-0.5 text-xs font-bold text-[#121619] tabular-nums">
              {totalPending} Pending
            </span>
          </div>
          <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
            Review all Broker &amp; Developer verifications, project claims (including Gagan Grant Bay), new project requests, project updates, properties, and media.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setStatusFilter((s) => (s === 'pending' ? 'all' : 'pending'))}
            className="min-h-9 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] text-xs font-semibold"
          >
            {statusFilter === 'pending' ? 'Show All History' : 'Pending Only'}
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => void Promise.all([loadQueues(), refreshLiveWorkspace(false), refreshAdminSummary()])}
            className="min-h-9 inline-flex items-center gap-1.5 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] text-xs font-semibold"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh queues
          </button>
        </div>
      </div>

      {/* Category Tabs with Live Pending Counters */}
      <div className="px-4 pt-3 flex gap-1.5 overflow-x-auto pb-2 border-b border-[#ECE9E3] dark:border-[#252C32]" role="tablist">
        {tabs.map(({ id, label, count, Icon }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(id)}
              className={`min-h-10 inline-flex items-center gap-1.5 rounded-lg px-3 text-xs font-semibold whitespace-nowrap transition-colors ${
                active
                  ? 'bg-[#E96932] text-[#121619]'
                  : 'bg-[#F4F2EE] dark:bg-[#20272C] text-[#525A5F] dark:text-[#9AA3A8]'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{label}</span>
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                  active ? 'bg-[#121619]/15 text-[#121619]' : 'bg-white dark:bg-[#171C20]'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      <div className="p-4 space-y-3 text-xs">
        {/* TAB 1: Developer Project Claims & Corrections (Gagan Grant Bay visible here without auto-approval) */}
        {/* TAB 0: Unified Needs Review Workbench */}
        {tab === 'needs-review' && <NeedsReviewWorkbench />}

        {/* TAB 1: Developer Claims */}
        {tab === 'developer-claims' && (
          pendingDevClaims.length === 0 ? (
            <p className="text-[#646D72] dark:text-[#9AA3A8] py-3">
              No {statusFilter === 'pending' ? 'pending' : ''} developer project claims or correction requests.
            </p>
          ) : (
            <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32]">
              {pendingDevClaims.map((claim) => (
                <div key={claim.id} className="py-3 space-y-2">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2]">
                          {claim.projectName}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-[#FFF1EB] text-[#B84514] text-[10px] font-semibold">
                          {claim.type} · {claim.reviewDecision || claim.status}
                        </span>
                      </div>
                      <div className="text-[#646D72] dark:text-[#9AA3A8]">
                        Claimant: <strong>{claim.developerName || claim.developerId}</strong>
                        {claim.developerCompany ? ` (${claim.developerCompany})` : ''}
                        {claim.developerEmail ? ` · ${claim.developerEmail}` : ''}
                        {claim.developerPhone ? ` · ${claim.developerPhone}` : ''}
                      </div>
                      <p className="text-[#444D52] dark:text-[#C5CDD2]">{claim.note}</p>
                      {claim.reviewReason && (
                        <p className="text-[#B45309] dark:text-[#FCD34D]">Last review note: {claim.reviewReason}</p>
                      )}
                    </div>
                    <span className="text-[11px] text-[#737C82] font-mono-num">
                      {new Date(claim.createdAt).toLocaleDateString('en-IN')}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={notesById[claim.id] || ''}
                      onChange={(e) => setNotesById((prev) => ({ ...prev, [claim.id]: e.target.value }))}
                      placeholder="Review reason or required documents (e.g. MahaRERA, Authorization Letter)"
                      className="flex-1 min-w-[200px] min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3"
                    />
                    <button
                      type="button"
                      disabled={busyId === claim.id}
                      onClick={() => void handleReviewDevClaim(claim, 'Approved')}
                      className="min-h-10 inline-flex items-center gap-1 px-3 rounded-lg bg-[#16A34A] text-white font-semibold disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Approve &amp; Associate
                    </button>
                    <button
                      type="button"
                      disabled={busyId === claim.id}
                      onClick={() => void handleReviewDevClaim(claim, 'Documents Requested')}
                      className="min-h-10 inline-flex items-center gap-1 px-3 rounded-lg border border-amber-400 text-amber-800 dark:text-amber-300 font-semibold disabled:opacity-50"
                    >
                      <FileQuestion className="w-3.5 h-3.5" />
                      Request Documents
                    </button>
                    <button
                      type="button"
                      disabled={busyId === claim.id}
                      onClick={() => void handleReviewDevClaim(claim, 'Rejected')}
                      className="min-h-10 inline-flex items-center gap-1 px-3 rounded-lg border border-red-300 text-red-700 font-semibold disabled:opacity-50"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      Reject
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )
        )}

        {/* TAB 2: New Project Requests */}
        {tab === 'new-projects' && (
          pendingNewProjReqs.length === 0 ? (
            <p className="text-[#646D72] dark:text-[#9AA3A8] py-3">
              No {statusFilter === 'pending' ? 'pending' : ''} new project requests.
            </p>
          ) : (
            <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32]">
              {pendingNewProjReqs.map((req) => (
                <div key={req.id} className="py-3 space-y-2">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2]">
                        {req.officialName} · {req.locality}
                      </div>
                      <div className="text-[#646D72] dark:text-[#9AA3A8]">
                        Developer: {req.developerName} · By {req.submittedByName} ({req.submittedByRole}) · Status: <strong>{req.status}</strong>
                        {req.reraNumber ? ` · RERA ${req.reraNumber}` : ''}
                      </div>
                      {req.note && <p className="text-[#444D52] dark:text-[#C5CDD2] mt-0.5">{req.note}</p>}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={notesById[req.id] || ''}
                      onChange={(e) => setNotesById((prev) => ({ ...prev, [req.id]: e.target.value }))}
                      placeholder="Review note or requested documents"
                      className="flex-1 min-w-[200px] min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3"
                    />
                    <button
                      type="button"
                      disabled={busyId === req.id}
                      onClick={() => void handleReviewNewProject(req, 'Approved')}
                      className="min-h-10 inline-flex items-center gap-1 px-3 rounded-lg bg-[#16A34A] text-white font-semibold disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Approve &amp; Create Draft
                    </button>
                    <button
                      type="button"
                      disabled={busyId === req.id}
                      onClick={() => void handleReviewNewProject(req, 'Documents Requested')}
                      className="min-h-10 inline-flex items-center gap-1 px-3 rounded-lg border border-amber-400 text-amber-800 dark:text-amber-300 font-semibold disabled:opacity-50"
                    >
                      <FileQuestion className="w-3.5 h-3.5" />
                      Request Documents
                    </button>
                    <button
                      type="button"
                      disabled={busyId === req.id}
                      onClick={() => void handleReviewNewProject(req, 'Rejected')}
                      className="min-h-10 inline-flex items-center gap-1 px-3 rounded-lg border border-red-300 text-red-700 font-semibold disabled:opacity-50"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      Reject
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )
        )}

        {/* TAB 3: Developer Project Update Proposals */}
        {tab === 'project-updates' && (
          pendingProposals.length === 0 ? (
            <p className="text-[#646D72] dark:text-[#9AA3A8] py-3">
              No pending developer project update proposals.
            </p>
          ) : (
            <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32]">
              {pendingProposals.map((proj) => {
                const prop = proj.pendingDeveloperProposal!;
                return (
                  <div key={proj.id} className="py-3 space-y-2">
                    <div>
                      <div className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2]">
                        {proj.officialName} ({proj.locality})
                      </div>
                      <div className="text-[#646D72] dark:text-[#9AA3A8]">
                        Proposed by {prop.submittedByName} · {prop.note}
                      </div>
                      <div className="mt-1 rounded bg-[#F8F7F4] dark:bg-[#121619] p-2 font-mono-num text-[11px] overflow-x-auto">
                        {Object.entries(prop.proposedChanges || {})
                          .map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`)
                          .join(' · ')}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={notesById[proj.id] || ''}
                        onChange={(e) => setNotesById((prev) => ({ ...prev, [proj.id]: e.target.value }))}
                        placeholder="Decision note or requested proof documents"
                        className="flex-1 min-w-[200px] min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3"
                      />
                      <button
                        type="button"
                        disabled={busyId === proj.id}
                        onClick={() => void handleReviewProposal(proj.id, proj.officialName, 'apply')}
                        className="min-h-10 inline-flex items-center gap-1 px-3 rounded-lg bg-[#16A34A] text-white font-semibold disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Approve &amp; Apply
                      </button>
                      <button
                        type="button"
                        disabled={busyId === proj.id}
                        onClick={() => void handleReviewProposal(proj.id, proj.officialName, 'request_documents')}
                        className="min-h-10 inline-flex items-center gap-1 px-3 rounded-lg border border-amber-400 text-amber-800 dark:text-amber-300 font-semibold disabled:opacity-50"
                      >
                        <FileQuestion className="w-3.5 h-3.5" />
                        Request Documents
                      </button>
                      <button
                        type="button"
                        disabled={busyId === proj.id}
                        onClick={() => void handleReviewProposal(proj.id, proj.officialName, 'dismiss')}
                        className="min-h-10 inline-flex items-center gap-1 px-3 rounded-lg border border-red-300 text-red-700 font-semibold disabled:opacity-50"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Reject
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )
        )}

        {/* TAB 4: Broker & Developer Account + Profile Verifications */}
        {tab === 'verifications' && (
          pendingUsers.length === 0 && pendingBrokerClaims.length === 0 ? (
            <p className="text-[#646D72] dark:text-[#9AA3A8] py-3">
              All Broker and Developer verification requests are up to date.
            </p>
          ) : (
            <div className="space-y-4">
              {pendingUsers.length > 0 && (
                <div className="space-y-2">
                  <h3 className="font-bold text-[#202629] dark:text-[#F5F5F2]">
                    Pending Account Approvals ({pendingUsers.length})
                  </h3>
                  <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32] rounded-lg border border-[#E6E3DD] dark:border-[#272E34] px-3">
                    {pendingUsers.map((u) => (
                      <div key={u.id} className="py-2.5 space-y-2">
                        <div>
                          <span className="font-bold">{u.name}</span> · <span className="text-[#B84514] font-semibold">{u.role}</span>
                          <div className="text-[#646D72] dark:text-[#9AA3A8]">
                            {u.email} {u.company ? `· ${u.company}` : ''} {u.phone ? `· ${u.phone}` : ''} {u.reraNumber ? `· RERA ${u.reraNumber}` : ''}
                          </div>
                        </div>
                        {isSuperAdmin && (
                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              type="text"
                              value={notesById[u.id] || ''}
                              onChange={(e) => setNotesById((prev) => ({ ...prev, [u.id]: e.target.value }))}
                              placeholder="Approval note or requested KYC documents"
                              className="flex-1 min-w-[200px] min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3"
                            />
                            <button type="button" disabled={busyId === u.id} onClick={() => void handleReviewAccount(u, 'Approved')} className="min-h-10 px-3 rounded-lg bg-[#16A34A] text-white font-semibold">Approve</button>
                            <button type="button" disabled={busyId === u.id} onClick={() => void handleReviewAccount(u, 'Documents Requested')} className="min-h-10 px-3 rounded-lg border border-amber-400 text-amber-800 dark:text-amber-300 font-semibold">Request Documents</button>
                            <button type="button" disabled={busyId === u.id} onClick={() => void handleReviewAccount(u, 'Rejected')} className="min-h-10 px-3 rounded-lg border border-red-300 text-red-700 font-semibold">Reject</button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {pendingBrokerClaims.length > 0 && (
                <div className="space-y-2">
                  <h3 className="font-bold text-[#202629] dark:text-[#F5F5F2]">
                    Broker Verification Claims &amp; Evidence ({pendingBrokerClaims.length})
                  </h3>
                  <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32] rounded-lg border border-[#E6E3DD] dark:border-[#272E34] px-3">
                    {pendingBrokerClaims.map((b) => (
                      <div key={b.id} className="py-2.5 space-y-2">
                        <div>
                          <span className="font-bold">{b.name}</span> {b.company ? `· ${b.company}` : ''}
                          <div className="text-[#646D72] dark:text-[#9AA3A8]">
                            Claim: {b.claimStatus || b.verificationStatus}
                            {b.reraNumber ? ` · RERA ${b.reraNumber}` : ''}
                            {b.verificationEvidence?.evidenceType ? ` · Evidence: ${b.verificationEvidence.evidenceType} (${b.verificationEvidence.evidenceReference})` : ''}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            value={notesById[b.id] || ''}
                            onChange={(e) => setNotesById((prev) => ({ ...prev, [b.id]: e.target.value }))}
                            placeholder="Verification note or requested documents"
                            className="flex-1 min-w-[200px] min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3"
                          />
                          <button type="button" disabled={busyId === b.id} onClick={() => void handleReviewBrokerClaim(b.id, b.name, 'Approved')} className="min-h-10 px-3 rounded-lg bg-[#16A34A] text-white font-semibold">Approve</button>
                          <button type="button" disabled={busyId === b.id} onClick={() => void handleReviewBrokerClaim(b.id, b.name, 'Documents Requested')} className="min-h-10 px-3 rounded-lg border border-amber-400 text-amber-800 dark:text-amber-300 font-semibold">Request Documents</button>
                          <button type="button" disabled={busyId === b.id} onClick={() => void handleReviewBrokerClaim(b.id, b.name, 'Rejected')} className="min-h-10 px-3 rounded-lg border border-red-300 text-red-700 font-semibold">Reject</button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )
        )}

        {/* TAB 5: Property & Media Approvals */}
        {tab === 'properties-media' && (
          pendingProperties.length === 0 && pendingMedia.length === 0 ? (
            <p className="text-[#646D72] dark:text-[#9AA3A8] py-3">
              No pending commercial property or media approvals.
            </p>
          ) : (
            <div className="space-y-4">
              {pendingProperties.length > 0 && (
                <div className="space-y-2">
                  <h3 className="font-bold">Pending Property Listings ({pendingProperties.length})</h3>
                  <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32] rounded-lg border border-[#E6E3DD] dark:border-[#272E34] px-3">
                    {pendingProperties.slice(0, 12).map((p) => {
                      const isUnlistedProject = Boolean(
                        p.unlistedProjectName?.trim() || (!p.projectId && !p.isStandaloneProperty)
                      );
                      const dupMatches = findSilentDuplicateUnitMatches(p, properties);
                      const firstMatch = dupMatches[0];
                      const activeProjects = projects.filter(
                        (pr) => pr.publicationState !== 'Draft' && pr.publicationState !== 'Archived'
                      );
                      return (
                        <div key={p.id} className="py-3 space-y-2.5">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-bold">{p.projectName}</span>
                              <span>·</span>
                              <span className="font-mono-num">{p.propertyCode}</span>
                              {isUnlistedProject && (
                                <span
                                  data-unlisted-project-badge="true"
                                  className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 dark:bg-amber-900/50 dark:text-amber-200 text-[10px] font-bold"
                                >
                                  Unlisted Project
                                </span>
                              )}
                            </div>
                            <div className="text-[#646D72] dark:text-[#9AA3A8]">
                              {p.location} · {p.propertyType} · By {p.submittedByName || 'Partner'} ({p.submittedByRole || 'User'})
                            </div>
                            {p.googleMapsUrl && (
                              <a
                                href={p.googleMapsUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#C84E1D] dark:text-[#F48A5D] underline"
                              >
                                <ExternalLink className="w-3 h-3" />
                                <span>Google Maps Link</span>
                              </a>
                            )}
                          </div>

                          {isUnlistedProject && (
                            <div className="rounded-lg border border-amber-300 dark:border-amber-700/70 bg-amber-50/70 dark:bg-[#2C200B] p-2.5 space-y-2">
                              <div className="text-[11px] font-semibold text-amber-950 dark:text-amber-100">
                                Resolve Unlisted Project{p.unlistedProjectName ? `: ${p.unlistedProjectName}` : ''}
                              </div>
                              <div className="flex flex-wrap items-center gap-2">
                                <select
                                  aria-label={`Map ${p.propertyCode} to existing project`}
                                  value={mapProjectById[p.id] || ''}
                                  onChange={(e) =>
                                    setMapProjectById((prev) => ({ ...prev, [p.id]: e.target.value }))
                                  }
                                  className="flex-1 min-w-[180px] min-h-9 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-[#121619] px-2.5 text-xs"
                                >
                                  <option value="">Map to Existing Project…</option>
                                  {activeProjects.map((pr) => (
                                    <option key={pr.id} value={pr.id}>
                                      {pr.officialName} ({pr.locality})
                                    </option>
                                  ))}
                                </select>
                                <button
                                  type="button"
                                  disabled={busyId === p.id || !mapProjectById[p.id]}
                                  onClick={() => void handleMapUnlistedAndPublish(p)}
                                  className="min-h-9 px-3 rounded-lg bg-[#202629] text-white dark:bg-[#F5F5F2] dark:text-[#121619] text-xs font-semibold disabled:opacity-45"
                                >
                                  Map &amp; Publish
                                </button>
                                <button
                                  type="button"
                                  disabled={busyId === p.id}
                                  onClick={() => void handleCreateProjectAndPublish(p)}
                                  className="min-h-9 px-3 rounded-lg bg-[#E96932] text-[#121619] text-xs font-bold disabled:opacity-45"
                                >
                                  Create New Project &amp; Publish
                                </button>
                              </div>
                            </div>
                          )}

                          {firstMatch && (
                            <div
                              role="alert"
                              data-silent-duplicate-banner="true"
                              className="rounded-lg border border-yellow-400 bg-yellow-50 dark:bg-[#2B240E] p-2.5 space-y-2 text-xs"
                            >
                              <div className="flex items-start gap-1.5 font-semibold text-yellow-950 dark:text-yellow-100">
                                <AlertTriangle className="w-4 h-4 text-yellow-700 dark:text-yellow-400 shrink-0 mt-0.5" />
                                <span>
                                  Possible Duplicate: Matches existing {firstMatch.projectName} Unit{' '}
                                  {firstMatch.unitNumber || firstMatch.propertyCode} ({firstMatch.propertyCode})
                                </span>
                              </div>
                              <div className="flex flex-wrap gap-1.5">
                                <button
                                  type="button"
                                  disabled={busyId === p.id}
                                  onClick={() => void handleMergeDuplicateProperty(p, firstMatch)}
                                  className="min-h-9 px-2.5 rounded-lg border border-yellow-600 text-yellow-950 dark:text-yellow-100 font-semibold disabled:opacity-45"
                                >
                                  Merge Details
                                </button>
                                <button
                                  type="button"
                                  disabled={busyId === p.id}
                                  onClick={() => void handleApproveDistinctDuplicate(p)}
                                  className="min-h-9 px-2.5 rounded-lg bg-[#16A34A] text-white font-semibold disabled:opacity-45"
                                >
                                  Approve Both
                                </button>
                                <button
                                  type="button"
                                  disabled={busyId === p.id}
                                  onClick={() => void handleRejectAndArchiveDuplicate(p)}
                                  className="min-h-9 px-2.5 rounded-lg border border-red-300 text-red-700 dark:text-red-300 font-semibold disabled:opacity-45"
                                >
                                  Reject / Archive
                                </button>
                              </div>
                            </div>
                          )}

                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              type="text"
                              value={notesById[p.id] || ''}
                              onChange={(e) => setNotesById((prev) => ({ ...prev, [p.id]: e.target.value }))}
                              placeholder="Review note or requested documents/photos"
                              className="flex-1 min-w-[200px] min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3"
                            />
                            <button type="button" disabled={busyId === p.id} onClick={() => void handleReviewProperty(p.id, 'Approved')} className="min-h-10 px-3 rounded-lg bg-[#16A34A] text-white font-semibold">Approve</button>
                            <button type="button" disabled={busyId === p.id} onClick={() => void handleReviewProperty(p.id, 'Returned for Correction')} className="min-h-10 px-3 rounded-lg border border-amber-400 text-amber-800 dark:text-amber-300 font-semibold">Request Documents</button>
                            <button type="button" disabled={busyId === p.id} onClick={() => void handleReviewProperty(p.id, 'Rejected')} className="min-h-10 px-3 rounded-lg border border-red-300 text-red-700 font-semibold">Reject</button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {pendingMedia.length > 0 && (
                <div className="space-y-2">
                  <h3 className="font-bold">Pending Media Approvals ({pendingMedia.length})</h3>
                  <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32] rounded-lg border border-[#E6E3DD] dark:border-[#272E34] px-3">
                    {pendingMedia.slice(0, 12).map((m) => (
                      <div key={m.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <img src={m.url} alt={m.category} className="w-16 aspect-[16/9] object-cover rounded border border-[#E6E3DD]" />
                          <div className="min-w-0">
                            <div className="font-semibold truncate">{m.projectName || m.propertyCode || 'Media Asset'} · {m.category}</div>
                            <div className="text-[11px] text-[#646D72]">Scope: {m.scope || 'UNIT'} · Status: {m.approvalStatus || 'Pending Review'}</div>
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          <button type="button" disabled={busyId === m.id} onClick={() => void handleReviewMedia(m.id, 'Approved')} className="min-h-9 px-2.5 rounded-md bg-[#16A34A] text-white font-semibold">Approve</button>
                          <button type="button" disabled={busyId === m.id} onClick={() => void handleReviewMedia(m.id, 'Documents Requested')} className="min-h-9 px-2.5 rounded-md border border-amber-400 text-amber-800 dark:text-amber-300 font-semibold">Request Docs</button>
                          <button type="button" disabled={busyId === m.id} onClick={() => void handleReviewMedia(m.id, 'Rejected')} className="min-h-9 px-2.5 rounded-md border border-red-300 text-red-700 font-semibold">Reject</button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )
        )}

        {/* TAB 6: WhatsApp Webhook Intake Queue (needs_review items with missing fields) */}
        {tab === 'whatsapp-intake' && (
          <WhatsappIntakeQueuePanel
            compact
            onNeedsReviewCount={setWaNeedsReviewCount}
            onOpenInShareIntake={(row) => {
              if (typeof window !== 'undefined') {
                window.history.pushState(null, '', `/share-intake?reviewId=${encodeURIComponent(row.id)}`);
              }
              setRoute('share-intake');
            }}
          />
        )}
      </div>
    </section>
  );
};
