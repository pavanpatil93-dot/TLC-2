import { AdminBusinessOverview } from '../components/AdminBusinessOverview';
import { AdminRevenuePanel } from '../components/AdminRevenuePanel';
import { VisitorAnalytics } from '../components/VisitorAnalytics';
import { ResponsiveDataList } from '../components/ResponsiveDataList';
import { SuperAdminReconciliationCard } from '../components/SuperAdminReconciliationCard';
import { OperationalDashboard } from '../components/OperationalDashboard';
import { BetaIntakeAndFeedbackPanel } from '../components/BetaIntakeAndFeedbackPanel';
import { DeveloperPartnerPortalPanel } from '../components/DeveloperPartnerPortalPanel';
import { operationalSessionProvider, tlcApi } from '../lib/apiClient';
import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bookmark,
  Building2,
  Calendar,
  CheckCircle2,
  Compass,
  Database,
  Edit3,
  Eye,
  FileWarning,
  MessageSquare,
  Plus,
  RefreshCw,
  Share2,
  ShieldCheck,
  Upload,
  Users,
  X,
} from 'lucide-react';
import {
  ArchiveStatus,
  AvailabilityStatus,
  BrokerProfile,
  BrokerVerificationEvidenceType,
  DirectoryProject,
  FurnishingType,
  PropertyItem,
  UserRole,
  VerificationStatus,
} from '../types/tlc';
import type { BrokerMembershipSummary } from '../utils/brokerMembership';
import { IncompleteInventoryRecord } from '../lib/apiClient';
import { useTlcStore } from '../store/useTlcStore';
import { isPublicDiscoveryRow } from '../utils/publicPropertySearch';
import { uniqueShortlistInventory } from '../utils/publicShortlist';
import { comparisonSelection } from '../utils/propertyComparison';
import {
  canApprovePublish,
  canManageAccounts,
  canSubmitUpload,
  getPrimaryRoleCategory,
} from '../utils/permissions';
import {
  formatIndianCurrency,
  formatNumber,
  isRentalTab,
  primaryAmountForProperty,
} from '../utils/calculations';
import {
  isConfirmedAvailableProperty,
  isReverificationRequiredProperty,
} from '../utils/masterSheetSync';

interface RoleDashboardScreenProps {
  onOpenProperty: (property: PropertyItem) => void;
  onShareProperties: (list: PropertyItem[]) => void;
}

export function getListingsForAccount(
  properties: PropertyItem[],
  accountId: string,
  _accountName: string
): PropertyItem[] {
  // A name or contact label is not ownership evidence.
  return properties.filter(p=>p.submittedById === accountId && p.portfolio === 'Commercial');
}

export const RoleDashboardScreen: React.FC<RoleDashboardScreenProps> = ({
  onOpenProperty,
  onShareProperties,
}) => {
  const {
    activeAccount,
    ownListingSummaries = [],
    ownListingQuota = null,
    ownListingSummaryStatus = 'loading',
    refreshOwnListingSummaries,
    properties,
    projects,
    projectStats,
    accounts,
    brokerProfiles,
    brokerRequirements,
    enquiries,
    shortlistIds,
    compareIds,
    toggleFavorite,
    adminSummary,
    refreshAdminSummary,
    sourceMissingProperties,
    reconfirmSourceMissingProperty,
    incompleteInventory,
    duplicateExclusions,
    incompleteResolvedCount,
    completeIncompleteProperty,
    dismissIncompleteProperty,
    dryRunPreview,
    runMasterSheetDryRun,
    setRoute,
    startUploadProperty,
    reviewPropertySubmission,
    updatePropertyAvailability,
    toggleShortlist,
    inventoryLoadError,
    authHydrating = false,
    refreshLiveWorkspace,
    updateOwnProfile,
  } = useTlcStore();

  const [devCompanyInput, setDevCompanyInput] = useState('');
  const [devCompanyBusy, setDevCompanyBusy] = useState(false);
  const [devCompanyFeedback, setDevCompanyFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [devPocs, setDevPocs] = useState<Array<{ id: string; name: string; role: 'Sourcing manager' | 'Sales' | 'Director'; phone: string; email?: string }>>([]);
  const [pocName, setPocName] = useState('');
  const [pocRole, setPocRole] = useState<'Sourcing manager' | 'Sales' | 'Director'>('Sourcing manager');
  const [pocPhone, setPocPhone] = useState('');
  const [pocEmail, setPocEmail] = useState('');
  const [selectedDevProjectId, setSelectedDevProjectId] = useState('');
  const [devPocRevision, setDevPocRevision] = useState(0);
  const [devPocSoldOut, setDevPocSoldOut] = useState(false);
  const [devPocBusy, setDevPocBusy] = useState(false);
  const [devPocMessage, setDevPocMessage] = useState<string | null>(null);
  const [editingPocId, setEditingPocId] = useState<string | null>(null);
  const [editPocName, setEditPocName] = useState('');
  const [editPocRole, setEditPocRole] = useState<'Sourcing manager' | 'Sales' | 'Director'>('Sales');
  const [editPocPhone, setEditPocPhone] = useState('');
  const [editPocEmail, setEditPocEmail] = useState('');
  const [devClaims, setDevClaims] = useState<Array<{
    id: string;
    projectId: string;
    projectName: string;
    type: 'Claim' | 'Correction';
    status: string;
    note: string;
    adminNote?: string;
    reviewedAt?: string;
    verificationDocuments?: Array<{ label: string; url?: string; ref?: string; type?: string }>;
    createdAt: string;
  }>>([]);
  const [claimProjectQuery, setClaimProjectQuery] = useState('');
  const [devClaimsLoading, setDevClaimsLoading] = useState(false);
  const [devClaimsError, setDevClaimsError] = useState<string | null>(null);
  const [devClaimMessage, setDevClaimMessage] = useState<string | null>(null);
  const [claimProjectId, setClaimProjectId] = useState('');
  const [claimType, setClaimType] = useState<'Claim' | 'Correction'>('Claim');
  const [claimNote, setClaimNote] = useState('');
  const [claimDocLabel, setClaimDocLabel] = useState('');
  const [claimDocUrl, setClaimDocUrl] = useState('');
  const [claimBusy, setClaimBusy] = useState(false);
  const [devMonetization, setDevMonetization] = useState<{ freeLeadThreshold: number; uniqueLeadsUsed: number; freeLeadsRemaining: number; planLabel: string } | null>(null);
  const [devMonetizationLoading, setDevMonetizationLoading] = useState(false);
  const [devMonetizationError, setDevMonetizationError] = useState<string | null>(null);
  const [devPortalReloadTick, setDevPortalReloadTick] = useState(0);
  const [devOpsTab, setDevOpsTab] = useState<'poc' | 'claim' | 'reconfirm'>('poc');

  const [devAssignedProjects, setDevAssignedProjects] = useState<DirectoryProject[]>([]);

  const sortedClaimProjects = useMemo(() => {
    const q = claimProjectQuery.trim().toLowerCase();
    return [...projects]
      .filter((p) => !q || `${p.officialName} ${p.locality} ${p.developerName ?? ''}`.toLowerCase().includes(q))
      .sort((a, b) => a.officialName.localeCompare(b.officialName));
  }, [projects, claimProjectQuery]);

  const devAssociatedProjects = useMemo(() => {
    if (!activeAccount || activeAccount.role !== UserRole.DEVELOPER) return [];
    const byId = new Map<string, DirectoryProject>();
    for (const proj of devAssignedProjects) {
      byId.set(proj.id, proj);
    }
    for (const proj of projects) {
      const p = proj as { submittedById?: string; developerId?: string; authorizedAccountIds?: string[] };
      if (
        p.submittedById === activeAccount.id ||
        p.developerId === activeAccount.id ||
        (Array.isArray(p.authorizedAccountIds) && p.authorizedAccountIds.includes(activeAccount.id))
      ) {
        if (!byId.has(proj.id)) byId.set(proj.id, proj);
      }
    }
    return Array.from(byId.values());
  }, [devAssignedProjects, projects, activeAccount]);

  useEffect(() => {
    if (activeAccount?.role !== UserRole.DEVELOPER || activeAccount.status !== 'Active') {
      setDevAssignedProjects([]);
      return;
    }
    let cancelled = false;
    void tlcApi.getAssignedProjects().then((res) => {
      if (cancelled) return;
      if (res.ok && Array.isArray(res.data?.projects)) {
        setDevAssignedProjects(res.data.projects);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activeAccount?.id, activeAccount?.role, activeAccount?.status, devPortalReloadTick]);

  useEffect(() => {
    if (activeAccount?.role !== UserRole.DEVELOPER) return;
    if (!selectedDevProjectId && devAssociatedProjects.length > 0) {
      setSelectedDevProjectId(devAssociatedProjects[0].id);
    }
  }, [activeAccount?.role, devAssociatedProjects, selectedDevProjectId]);

  useEffect(() => {
    if (activeAccount?.role !== UserRole.DEVELOPER || !selectedDevProjectId) return;
    let cancelled = false;
    setDevPocBusy(true);
    setDevPocMessage(null);
    tlcApi
      .getDeveloperProjectContacts(selectedDevProjectId)
      .then((res) => {
        if (cancelled) return;
        if (res.ok && res.data && Array.isArray(res.data.contacts)) {
          setDevPocs(res.data.contacts);
          setDevPocRevision(typeof res.data.revision === 'number' ? res.data.revision : 0);
          setDevPocSoldOut(Boolean(res.data.soldOutTlcRouting));
        } else {
          setDevPocs([]);
          setDevPocMessage(res.message || 'Project contacts are currently unavailable.');
        }
      })
      .catch(() => {
        if (cancelled) return;
        setDevPocs([]);
        setDevPocMessage('Unable to reach project contacts right now. Please retry.');
      })
      .finally(() => {
        if (!cancelled) setDevPocBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeAccount?.role, selectedDevProjectId, devPortalReloadTick]);

  useEffect(() => {
    if (activeAccount?.role !== UserRole.DEVELOPER) return;
    let cancelled = false;
    setDevClaimsLoading(true);
    setDevClaimsError(null);
    setDevMonetizationLoading(true);
    setDevMonetizationError(null);

    tlcApi
      .listDeveloperClaims()
      .then((res) => {
        if (cancelled) return;
        if (res.ok && Array.isArray(res.data?.claims)) {
          setDevClaims(res.data.claims);
        } else {
          setDevClaims([]);
          setDevClaimsError(res.message || 'Unable to load project claims right now.');
        }
      })
      .catch(() => {
        if (cancelled) return;
        setDevClaims([]);
        setDevClaimsError('Unable to reach project claims right now.');
      })
      .finally(() => {
        if (!cancelled) setDevClaimsLoading(false);
      });

    tlcApi
      .getDeveloperMonetizationStatus()
      .then((res) => {
        if (cancelled) return;
        const m = res.data;
        if (
          res.ok &&
          m &&
          typeof m.freeLeadsRemaining === 'number' &&
          Number.isFinite(m.freeLeadsRemaining) &&
          typeof m.freeLeadThreshold === 'number' &&
          Number.isFinite(m.freeLeadThreshold)
        ) {
          setDevMonetization({
            freeLeadThreshold: m.freeLeadThreshold,
            uniqueLeadsUsed:
              typeof m.uniqueLeadsUsed === 'number' && Number.isFinite(m.uniqueLeadsUsed)
                ? m.uniqueLeadsUsed
                : 0,
            freeLeadsRemaining: m.freeLeadsRemaining,
            planLabel: typeof m.planLabel === 'string' ? m.planLabel : 'Free Developer Access',
          });
        } else {
          setDevMonetization(null);
          setDevMonetizationError(res.message || 'Lead quota status is temporarily unavailable.');
        }
      })
      .catch(() => {
        if (cancelled) return;
        setDevMonetization(null);
        setDevMonetizationError('Unable to reach lead quota status right now.');
      })
      .finally(() => {
        if (!cancelled) setDevMonetizationLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeAccount?.role, devPortalReloadTick]);

  const [dryRunLoading, setDryRunLoading] = useState(false);
  const [brokerWelcomeDismissed, setBrokerWelcomeDismissed] = useState(false);
  const [brokerSelfProfile, setBrokerSelfProfile] = useState<BrokerProfile | null>(null);
  const [brokerPendingClaim, setBrokerPendingClaim] = useState<{
    id: string;
    name: string;
    company: string;
    claimStatus: BrokerProfile['claimStatus'];
    verificationStatus: BrokerProfile['verificationStatus'];
    claimRejectionReason?: string;
    claimRequest?: BrokerProfile['claimRequest'];
    verificationEvidence?: BrokerProfile['verificationEvidence'];
  } | null>(null);
  const [brokerMembership, setBrokerMembership] = useState<BrokerMembershipSummary | null>(null);
  const [brokerVerifyOpen, setBrokerVerifyOpen] = useState(false);
  const [brokerVerifyType, setBrokerVerifyType] = useState<BrokerVerificationEvidenceType>('MahaRERA Certificate');
  const [brokerVerifyRef, setBrokerVerifyRef] = useState('');
  const [brokerVerifyGst, setBrokerVerifyGst] = useState('');
  const [brokerVerifyRera, setBrokerVerifyRera] = useState('');
  const [brokerVerifyDocName, setBrokerVerifyDocName] = useState('');
  const [brokerVerifyDocUrl, setBrokerVerifyDocUrl] = useState('');
  const [brokerVerifyNote, setBrokerVerifyNote] = useState('');
  const [brokerVerifyBusy, setBrokerVerifyBusy] = useState(false);
  const [brokerVerifyMessage, setBrokerVerifyMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [brokerPlansOpen, setBrokerPlansOpen] = useState(false);
  const [brokerPlanBusy, setBrokerPlanBusy] = useState(false);
  const [brokerPlanMessage, setBrokerPlanMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [brokerSelfReloadTick, setBrokerSelfReloadTick] = useState(0);

  useEffect(() => {
    if (activeAccount?.role !== UserRole.BROKER || !operationalSessionProvider.getSession()) return;
    let cancelled = false;
    tlcApi
      .getMyBrokerProfile()
      .then((res) => {
        if (cancelled) return;
        if (res.ok && res.data) {
          setBrokerSelfProfile(res.data.profile ?? null);
          setBrokerPendingClaim(res.data.pendingClaim ?? null);
          setBrokerMembership(res.data.membership ?? null);
        }
      })
      .catch(() => {
        // Keep graceful offline fallback
      });
    return () => {
      cancelled = true;
    };
  }, [activeAccount?.role, activeAccount?.id, brokerSelfReloadTick]);
  const [adminSection, setAdminSection] = useState<'overview' | 'actions' | 'review' | 'revenue' | 'analytics' | 'legacy'>('overview');
  const superAdmin = activeAccount.role === UserRole.SUPER_ADMIN && activeAccount.status === 'Active';
  const selectedAdminSection = !superAdmin && ['revenue','analytics','legacy'].includes(adminSection) ? 'overview' : adminSection;
  const [reconfirmBusyId, setReconfirmBusyId] = useState<string | null>(null);
  const [closedStatusByProp, setClosedStatusByProp] = useState<
    Record<string, AvailabilityStatus>
  >({});
  const [editingIncomplete, setEditingIncomplete] = useState<IncompleteInventoryRecord | null>(null);
  const [incompleteSaving, setIncompleteSaving] = useState(false);
  const [showDuplicatesLog, setShowDuplicatesLog] = useState(false);
  const [incompleteForm, setIncompleteForm] = useState({
    propertyCode: '',
    projectName: '',
    location: '',
    carpetAreaSqFt: '',
    builtUpAreaSqFt: '',
    priceOrRent: '',
    furnishing: FurnishingType.WARM_SHELL,
    availabilityStatus: AvailabilityStatus.AVAILABLE,
  });

  const openIncompleteEditor = (rec: IncompleteInventoryRecord) => {
    const c = rec.candidateProperty;
    setEditingIncomplete(rec);
    setIncompleteForm({
      propertyCode: c.propertyCode || rec.propertyCode || '',
      projectName: c.projectName || rec.projectName || '',
      location: c.location || rec.location || '',
      carpetAreaSqFt: c.carpetAreaSqFt > 0 ? String(c.carpetAreaSqFt) : '',
      builtUpAreaSqFt: c.builtUpAreaSqFt && c.builtUpAreaSqFt > 0 ? String(c.builtUpAreaSqFt) : '',
      priceOrRent: c.priceOrRent > 0 ? String(c.priceOrRent) : '',
      furnishing: c.furnishing || FurnishingType.WARM_SHELL,
      availabilityStatus:
        c.availabilityStatus && c.availabilityStatus !== AvailabilityStatus.NOT_CONFIRMED
          ? c.availabilityStatus
          : AvailabilityStatus.AVAILABLE,
    });
  };

  const handleSaveIncomplete = async (mode: 'save_reverification' | 'verify_and_publish') => {
    if (!editingIncomplete) return;
    setIncompleteSaving(true);
    const areaNum = Number(incompleteForm.carpetAreaSqFt) || 0;
    const builtNum = Number(incompleteForm.builtUpAreaSqFt) || 0;
    const priceNum = Number(incompleteForm.priceOrRent) || 0;
    const isRent = isRentalTab(editingIncomplete.candidateProperty.tab);

    const res = await completeIncompleteProperty(
      editingIncomplete.tempId,
      {
        propertyCode: incompleteForm.propertyCode.trim(),
        projectName: incompleteForm.projectName.trim(),
        location: incompleteForm.location.trim(),
        carpetAreaSqFt: areaNum,
        builtUpAreaSqFt: builtNum > 0 ? builtNum : null,
        priceOrRent: priceNum,
        rent: isRent ? priceNum : editingIncomplete.candidateProperty.rent,
        priceSale: !isRent ? priceNum : editingIncomplete.candidateProperty.priceSale,
        furnishing: incompleteForm.furnishing,
        availabilityStatus:
          mode === 'verify_and_publish'
            ? incompleteForm.availabilityStatus
            : AvailabilityStatus.NOT_CONFIRMED,
      },
      mode
    );
    setIncompleteSaving(false);
    if (res.ok) {
      setEditingIncomplete(null);
    }
  };

  const roleCategory = getPrimaryRoleCategory(activeAccount.role);

  const activeInventory = useMemo(
    () => properties.filter((p) => p.archiveStatus === ArchiveStatus.ACTIVE),
    [properties]
  );

  const verifiedInventory = useMemo(
    () => properties.filter(isConfirmedAvailableProperty),
    [properties]
  );

  const reverificationRequiredList = useMemo(
    () => properties.filter(isReverificationRequiredProperty),
    [properties]
  );

  const pendingVerificationList = useMemo(
    () =>
      activeInventory.filter(
        (p) =>
          p.verificationStatus === VerificationStatus.PENDING ||
          p.approvalStatus === 'Pending Review'
      ),
    [activeInventory]
  );

  const myListings = useMemo(
    () => getListingsForAccount(ownListingSummaries, activeAccount.id, activeAccount.name),
    [ownListingSummaries, activeAccount.id, activeAccount.name]
  );

  const myListingIds = useMemo(() => new Set(myListings.map((p) => p.id)), [myListings]);

  const roleEnquiries = useMemo(() => {
    if (roleCategory === 'admin' || roleCategory === 'broker') return enquiries; // existing server-scoped broker feed
    if (roleCategory === 'owner') {
      return enquiries.filter(
        (e) =>
          e.ownerAccountId === activeAccount.id ||
          (e.propertyId && myListingIds.has(e.propertyId))
      );
    }
    return enquiries.filter((e) => e.requesterId === activeAccount.id);
  }, [enquiries, roleCategory, activeAccount.id, myListingIds]);

  const shortlistedProperties = useMemo(
    () =>
      activeInventory.filter(
        (p) => shortlistIds.includes(p.id) || Boolean(p.isFavorite)
      ),
    [activeInventory, shortlistIds]
  );

  const formatPrice = (p: PropertyItem) =>
    formatIndianCurrency(primaryAmountForProperty(p), isRentalTab(p.tab));

  // CLIENT DASHBOARD
  if (roleCategory === 'client') {
    const scheduledVisits = roleEnquiries.filter(e => e.status === 'Site Visit Scheduled');
    const requestedVisits = roleEnquiries.filter(e => e.kind === 'Site Visit' && e.status !== 'Site Visit Scheduled' && e.status !== 'Closed');
    const publicRows = uniqueShortlistInventory(properties).filter(isPublicDiscoveryRow);
    const clientSaved = publicRows.filter(p => p.isFavorite || shortlistIds.includes(p.id));
    const compared = comparisonSelection(properties, compareIds);
    const openEnquiries = roleEnquiries.filter(e=>e.status!=='Closed');

    return (
      <div className="space-y-3 sm:space-y-6">
        <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3 sm:p-5 space-y-3">
          <div>
            <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
              Client Workspace · {activeAccount.company || 'theleasingcompany.in'}
            </div>
            <h2 className="mt-1 text-2xl font-bold tracking-tight text-[#202629] dark:text-[#F5F5F2]">
              Welcome back, {activeAccount.name}
            </h2>
            <p className="mt-1 text-sm text-[#646D72] dark:text-[#9AA3A8]">Find your next commercial space, compare verified options and keep track of your enquiries and visits.</p>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
            <button
              type="button"
              onClick={() => setRoute('enquiries')}
              className="inline-flex min-h-11 items-center justify-center gap-1.5 px-2 sm:px-4 py-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <Calendar className="w-3.5 h-3.5 text-[#E96932]" />
              <span>Request Site Visit</span>
            </button>
            <button
              type="button"
              onClick={() => setRoute('explore')}
              className="inline-flex min-h-11 items-center justify-center gap-1.5 px-2 sm:px-4 py-2 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <Compass className="w-3.5 h-3.5" />
              <span>Explore Properties</span>
            </button>
          </div>
        </div>

        {inventoryLoadError && verifiedInventory.length === 0 && (
          <div className="rounded-xl border border-[#F59E0B]/40 bg-[#FFFBEB] dark:bg-[#2A2112] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-start gap-2.5 text-[#92400E] dark:text-[#FCD34D]">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold">Live inventory database temporarily unavailable</div>
                <p className="mt-0.5 text-[11px] opacity-90">{inventoryLoadError}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void refreshLiveWorkspace(false)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#F59E0B]/50 bg-white dark:bg-[#171C20] text-[#92400E] dark:text-[#FCD34D] font-semibold hover:bg-[#FEF3C7] dark:hover:bg-[#352A17]"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry</span>
            </button>
          </div>
        )}

        <section aria-label="Client quick actions" className="grid grid-cols-2 sm:grid-cols-4 gap-2">{([{label:"My requirements",route:"matcher",Icon:Compass},{label:"Saved properties",route:"saved",Icon:Bookmark},{label:"Compare properties",route:"compare",Icon:Building2},{label:"Enquiries & visits",route:"enquiries",Icon:Calendar}] as const).map(({label,route,Icon})=><button key={route} type="button" onClick={()=>setRoute(route)} className="flex min-h-12 items-center gap-2 rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] px-2.5 py-2 text-left text-xs font-semibold"><Icon aria-hidden="true" className="h-4 w-4 shrink-0 text-[#E96932]"/>{label}</button>)}</section>
        {/* Recorded activity */}
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-2 sm:gap-3">
          {[
            { label: 'Verified Properties', value: inventoryLoadError ? '—' : publicRows.length, action: () => setRoute('explore') },
            { label: 'Saved & Shortlisted', value: inventoryLoadError ? '—' : clientSaved.length, action: () => setRoute('saved') },
            { label: 'Compare Selection', value: inventoryLoadError ? '—' : compared.length, action: () => setRoute('compare') },
            { label: 'Open Enquiries', value: openEnquiries.length, action: () => setRoute('enquiries') },
            { label: 'Visit Requests', value: requestedVisits.length, action: () => setRoute('enquiries') },
            { label: 'Scheduled Visits', value: scheduledVisits.length, action: () => setRoute('enquiries') },
          ].map((stat) => (
            <button
              key={stat.label}
              type="button"
              onClick={stat.action}
              className="text-left rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3 sm:p-4 hover:border-[#E96932]/50 transition-colors"
            >
              <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">{stat.label}</div>
              <div className="mt-1.5 text-2xl font-bold font-mono-num tabular-nums text-[#202629] dark:text-[#F5F5F2]">
                {stat.value}
              </div>
            </button>
          ))}
        </div>

        {/* Two operational panels */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 sm:gap-5">
          {/* Shortlisted Properties */}
          <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20]">
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-3 sm:px-5 sm:py-4 border-b border-[#ECE9E3] dark:border-[#252C32]">
              <div>
                <h3 className="text-sm font-semibold">Saved &amp; Shortlisted Properties</h3>
                <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                  Units saved for review and site visits
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRoute('saved')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#B84514] dark:text-[#F48A5D] hover:underline whitespace-nowrap shrink-0"
              >
                <span>View All</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {clientSaved.length === 0 ? (
              <div className="p-6 text-center space-y-2.5">
                <p className="text-sm text-[#646D72] dark:text-[#9AA3A8]">
                  {inventoryLoadError ? "Saved properties cannot be confirmed right now." : "No saved or shortlisted properties in this session yet."}
                </p>
                <button
                  type="button"
                  onClick={() => setRoute('explore')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#202629] dark:bg-[#F5F5F2] text-white dark:text-[#121619] text-xs font-semibold"
                >
                  <Compass className="w-3.5 h-3.5" />
                  <span>Browse Verified Inventory</span>
                </button>
              </div>
            ) : (
              <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32]">
                {clientSaved.slice(0, 5).map((item) => (
                  <div
                    key={item.id}
                    className="px-3 py-3 sm:px-5 sm:py-3.5 flex items-center justify-between gap-2 hover:bg-[#FAF9F6] dark:hover:bg-[#1B2126]"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenProperty(item)}
                      className="text-left min-w-0 flex-1"
                    >
                      <div className="text-sm font-semibold text-[#202629] dark:text-[#F5F5F2] truncate">
                        {item.projectName}
                      </div>
                      <div className="mt-0.5 text-xs text-[#646D72] dark:text-[#9AA3A8] truncate">
                        {item.location} · {formatNumber(item.carpetAreaSqFt)} sq.ft Carpet · {item.furnishing}
                      </div>
                    </button>
                    <div className="text-right shrink-0">
                      <div className="text-sm font-bold font-mono-num tabular-nums text-[#202629] dark:text-[#F5F5F2]">
                        {formatPrice(item)}
                      </div>
                      <button
                        type="button"
                        onClick={() => { if(shortlistIds.includes(item.id)) toggleShortlist(item.id); if(item.isFavorite) toggleFavorite(item.id); }}
                        aria-label={`Remove saved selection ${item.propertyCode}`} className="min-h-11 text-xs text-[#646D72] hover:text-[#DC2626]"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Enquiries & Site Visits */}
          <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20]">
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-3 sm:px-5 sm:py-4 border-b border-[#ECE9E3] dark:border-[#252C32]">
              <div>
                <h3 className="text-sm font-semibold">My Enquiries &amp; Site Visits</h3>
                <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                  Track enquiry responses and upcoming inspections
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRoute('enquiries')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#B84514] dark:text-[#F48A5D] hover:underline whitespace-nowrap shrink-0"
              >
                <span>Manage All</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {roleEnquiries.length === 0 ? (
              <div className="p-6 text-center space-y-2.5">
                <p className="text-sm text-[#646D72] dark:text-[#9AA3A8]">
                  You have not submitted any enquiries or visit requests yet.
                </p>
                <button
                  type="button"
                  onClick={() => setRoute('enquiries')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#E96932] text-[#121619] text-xs font-semibold"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>Send an Enquiry</span>
                </button>
              </div>
            ) : (
              <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32]">
                {roleEnquiries.slice(0, 5).map((enq) => (
                  <div key={enq.id} className="px-3 py-3 sm:px-5 sm:py-3.5 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[#202629] dark:text-[#F5F5F2] truncate">
                        {enq.projectName}
                      </span>
                      <span className="text-xs font-medium text-[#B84514] dark:text-[#F48A5D] whitespace-nowrap shrink-0">
                        {enq.status}
                      </span>
                    </div>
                    <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                      {enq.kind} · {enq.location}
                      {enq.preferredDate ? ` · ${enq.status === "Site Visit Scheduled" ? "Scheduled" : "Requested"} ${enq.preferredDate}` : ''}
                      {enq.preferredTime ? ` at ${enq.preferredTime}` : ''}
                    </div>
                    <p className="text-xs text-[#444D52] dark:text-[#B4BDC2] line-clamp-2">
                      {enq.message}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    );
  }

  // BROKER DASHBOARD
  if (roleCategory === 'broker') {
    const ownRequirements = brokerRequirements.filter(r => r.postedByAccountId === activeAccount.id && r.segment !== 'Residential' && r.status === 'Active');
    const activeEnquiries = roleEnquiries.filter(e => e.status !== 'Closed');
    const ownListings = myListings;
    const localActiveBrokerSlots = ownListings.filter(
      (p) =>
        p.portfolio === 'Commercial' &&
        p.archiveStatus !== ArchiveStatus.ARCHIVED &&
        p.approvalStatus !== 'Draft' &&
        ![
          AvailabilityStatus.SOLD,
          AvailabilityStatus.LEASED,
          AvailabilityStatus.NOT_AVAILABLE,
          AvailabilityStatus.WITHDRAWN,
        ].includes(p.availabilityStatus),
    ).length;
    const brokerActiveSlots = ownListingQuota ? ownListingQuota.activeCount : localActiveBrokerSlots;
    const brokerFreeLimit = ownListingQuota ? ownListingQuota.freeLimit : 50;
    const brokerRemainingSlots = ownListingQuota
      ? ownListingQuota.remaining
      : Math.max(0, brokerFreeLimit - brokerActiveSlots);
    const hasCompanyOrName = Boolean(activeAccount.name?.trim() && activeAccount.company?.trim());
    const hasMobileAndMarkets = Boolean(activeAccount.phone?.trim());
    const hasSpecialization = !activeAccount.needsOnboarding;
    const hasRera = Boolean(activeAccount.reraNumber?.trim());
    const hasFirstActivity = ownListings.length > 0 || ownRequirements.length > 0;
    const brokerChecklist = [
      { label: 'Name & brokerage firm', done: hasCompanyOrName, action: () => setRoute('settings') },
      { label: 'Mobile number added', done: hasMobileAndMarkets, action: () => setRoute('settings') },
      { label: 'Onboarding completed', done: hasSpecialization, action: () => setRoute('settings') },
      { label: 'Optional MahaRERA details', done: hasRera, action: () => setRoute('settings') },
      { label: 'Post first property or requirement', done: hasFirstActivity, action: () => startUploadProperty(null) },
    ];
    const completedChecklistCount = brokerChecklist.filter((item) => item.done).length;
    const brokerProfileComplete = hasCompanyOrName && hasMobileAndMarkets && hasSpecialization;
    const showBrokerWelcome = !brokerProfileComplete && !brokerWelcomeDismissed;

    return (
      <div className="space-y-3 sm:space-y-6">
        {showBrokerWelcome && (
          <section
            aria-label="TLC Broker Connect Welcome"
            className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 sm:p-5 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF7ED] dark:bg-[#231B14] px-2.5 py-1 text-[11px] font-semibold text-[#B84514] dark:text-[#F48A5D]">
                  <span>TLC Broker Connect</span>
                  <span>·</span>
                  <span>{completedChecklistCount}/{brokerChecklist.length} steps complete</span>
                </div>
                <h2 className="mt-2 text-lg sm:text-xl font-bold text-[#202629] dark:text-[#F5F5F2]">
                  Welcome to TLC Broker Connect
                </h2>
                <p className="mt-1 text-xs sm:text-sm text-[#646D72] dark:text-[#9AA3A8]">
                  Built for Pune commercial brokers: explore verified inventory, post listings, match client requirements, collaborate with channel partners, generate marketing content, and track brokerage settlements.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBrokerWelcomeDismissed(true)}
                aria-label="Dismiss welcome guide"
                className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-lg border border-[#E6E3DD] dark:border-[#272E34] text-[#646D72] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs text-[#444D52] dark:text-[#B4BDC2]">
              {[
                'Access commercial property inventory',
                'Post and manage properties',
                'Discover matching client requirements',
                'Receive property sourcing assistance',
                'Collaborate with other brokers',
                'Generate professional marketing content',
                'Manage clients and transactions',
                'Track brokerage earnings',
              ].map((benefit) => (
                <div key={benefit} className="flex items-center gap-2 rounded-lg bg-[#FAF9F6] dark:bg-[#121619] px-2.5 py-2 border border-[#ECE9E3] dark:border-[#252C32]">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#E96932] shrink-0" />
                  <span>{benefit}</span>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setRoute('explore')}
                className="inline-flex min-h-11 items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold"
              >
                <Compass className="w-4 h-4" />
                <span>Explore Properties</span>
              </button>
              <button
                type="button"
                onClick={() => startUploadProperty(null)}
                className="inline-flex min-h-11 items-center justify-center gap-1.5 px-4 py-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] text-xs font-semibold"
              >
                <Plus className="w-4 h-4 text-[#E96932]" />
                <span>List a Property</span>
              </button>
              <button
                type="button"
                onClick={() => setRoute('settings')}
                className="inline-flex min-h-11 items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#B84514] dark:text-[#F48A5D] hover:underline"
              >
                <span>Complete Broker Profile</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-5 gap-2 pt-2 border-t border-[#ECE9E3] dark:border-[#252C32]">
              {brokerChecklist.map((step) => (
                <button
                  key={step.label}
                  type="button"
                  onClick={step.action}
                  className="flex items-center gap-2 text-left rounded-lg px-2.5 py-2 border border-[#ECE9E3] dark:border-[#252C32] hover:border-[#E96932]/50 text-xs"
                >
                  <CheckCircle2 className={`w-3.5 h-3.5 shrink-0 ${step.done ? 'text-emerald-600' : 'text-[#9AA3A8]'}`} />
                  <span className={step.done ? 'line-through text-[#646D72]' : 'font-medium text-[#202629] dark:text-[#F5F5F2]'}>
                    {step.label}
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}

        <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3 sm:p-5 space-y-3">
          <div>
            <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
              Broker Workspace · {activeAccount.company || 'Channel Partner'}
              {activeAccount.reraNumber ? ` · RERA ${activeAccount.reraNumber}` : ''}
              {activeAccount.status ? ` · ${activeAccount.status}` : ''}
            </div>
            <h2 className="mt-1 text-2xl font-bold tracking-tight text-[#202629] dark:text-[#F5F5F2]">
              Welcome, {activeAccount.name}
            </h2>
            <p className="mt-1 text-sm text-[#646D72] dark:text-[#9AA3A8]">Find commercial spaces, share client-ready listings, post properties and manage your client requirements in one workspace.</p>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
            <button
              type="button"
              onClick={() => setRoute('explore')}
              className="inline-flex min-h-11 items-center justify-center gap-1.5 px-3 sm:px-4 py-2 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <Compass className="w-3.5 h-3.5" />
              <span>Explore Properties</span>
            </button>
            <button
              type="button"
              onClick={() => startUploadProperty(null)}
              className="inline-flex min-h-11 items-center justify-center gap-1.5 px-3 sm:px-4 py-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5 text-[#E96932]" />
              <span>Post Property</span>
            </button>
          </div>
        </div>

        <div aria-label="Broker quick actions" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            { label: 'Explore Inventory', route: 'explore', action: () => setRoute('explore'), Icon: Compass },
            { label: 'Add Listing', route: 'upload', action: () => startUploadProperty(null), Icon: Plus },
            { label: 'Post Requirement', route: 'tlc-connect', action: () => setRoute('tlc-connect'), Icon: Users },
            { label: 'Smart Matches', route: 'matcher', action: () => setRoute('matcher'), Icon: ShieldCheck },
          ].map(({ label, action, Icon }) => (
            <button
              key={label}
              type="button"
              onClick={action}
              className="flex min-h-12 items-center gap-2 rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] px-2.5 py-2 text-left text-xs font-semibold hover:border-[#E96932]/60"
            >
              <Icon className="h-4 w-4 shrink-0 text-[#E96932]" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        <div aria-label="Broker workspace modules" className="flex flex-wrap gap-2">
          {[
            { label: 'My listings', route: 'my-listings' as const },
            { label: 'Lead management', route: 'enquiries' as const },
            { label: `My Requirements (${ownRequirements.length})`, route: 'tlc-connect' as const },
            { label: 'Broker Network', route: 'tlc-connect' as const },
            { label: `Site Visits & Enquiries (${activeEnquiries.length})`, route: 'enquiries' as const },
            { label: 'My Deals & Brokerage', route: 'pipeline' as const },
            { label: 'Market Intelligence & Studio', route: 'pune-intel' as const },
          ].map((mod) => (
            <button
              key={mod.label}
              type="button"
              onClick={() => setRoute(mod.route)}
              className="min-h-11 rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-[#FAF9F6] dark:bg-[#121619] px-3 py-1.5 text-xs font-medium text-[#202629] dark:text-[#F5F5F2] hover:border-[#E96932]/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E96932]"
            >
              {mod.label}
            </button>
          ))}
        </div>
        {ownListingSummaryStatus==='error' && <div role="status" className="rounded-lg border p-3 text-xs">Your posted listings could not be loaded.<button type="button" onClick={()=>void refreshOwnListingSummaries?.()} className="ml-2 min-h-11 px-2 font-semibold text-[#B84514]">Retry</button></div>}
        <div role="status" className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-[#F8F7F4] dark:bg-[#121619] px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2">
          <span>
            <strong>Broker Free Quota:</strong> {brokerActiveSlots} / {brokerFreeLimit} active free listings used
            {brokerRemainingSlots === 0
              ? ' (free limit reached — save new entries as Draft or close older listings)'
              : ` (${brokerRemainingSlots} remaining)`}.
          </span>
          <span className="text-[#646D72] dark:text-[#9AA3A8]">50:50 net joint-deal split · Beta free access</span>
        </div>

        {/* P0-07 Professional Verification & P1-01 Membership / Contact-Credit Ledger */}
        <section
          aria-label="Broker Verification and Membership"
          className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3.5 sm:p-4 space-y-3 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                Verification:
              </span>
              <span
                className={`inline-flex items-center rounded-full px-2.5 py-0.5 font-semibold ${
                  (brokerSelfProfile?.verificationStatus ?? brokerPendingClaim?.verificationStatus) === 'Verified'
                    ? 'bg-[#DCFCE7] text-[#15803D] dark:bg-[#143321] dark:text-[#4ADE80]'
                    : (brokerPendingClaim?.claimStatus ?? brokerSelfProfile?.claimStatus) === 'Pending Review'
                      ? 'bg-[#FFF7ED] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]'
                      : 'bg-[#F4F2EE] text-[#525A5F] dark:bg-[#20272C] dark:text-[#B4BDC2]'
                }`}
              >
                {(brokerSelfProfile?.verificationStatus ?? brokerPendingClaim?.verificationStatus) === 'Verified'
                  ? 'Verified Broker'
                  : (brokerPendingClaim?.claimStatus ?? brokerSelfProfile?.claimStatus) === 'Pending Review'
                    ? 'Pending Admin Verification'
                    : (brokerPendingClaim?.claimStatus ?? brokerSelfProfile?.claimStatus) === 'Rejected'
                      ? 'Verification Rejected'
                      : 'Unverified Profile'}
              </span>
              <span className="text-[#646D72] dark:text-[#9AA3A8]">·</span>
              <span>
                <strong>Plan:</strong> {brokerMembership?.tier ?? 'Free'} (
                {brokerMembership?.activeListingLimit ?? brokerFreeLimit} active listings ·{' '}
                <span className="font-mono-num">{brokerMembership?.contactCreditsBalance ?? 0}</span> contact credits)
              </span>
              {brokerMembership?.pendingRequest && (
                <span className="rounded-full bg-[#FEF3C7] dark:bg-[#352A17] px-2 py-0.5 text-[11px] font-semibold text-[#92400E] dark:text-[#FCD34D]">
                  {brokerMembership.pendingRequest.requestedTier} Pending Admin Approval
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setBrokerVerifyOpen((v) => !v);
                  setBrokerVerifyRera((prev) => prev || activeAccount.reraNumber || '');
                  setBrokerVerifyRef((prev) => prev || activeAccount.reraNumber || '');
                  setBrokerVerifyMessage(null);
                }}
                className="min-h-11 px-3 rounded-lg border border-[#E96932] text-[#B84514] dark:text-[#F48A5D] font-semibold hover:bg-[#FFF1EB] dark:hover:bg-[#2B201B]"
              >
                {(brokerSelfProfile?.verificationStatus ?? brokerPendingClaim?.verificationStatus) === 'Verified'
                  ? 'Update Verification Evidence'
                  : 'Submit Verification Evidence'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setBrokerPlansOpen((v) => !v);
                  setBrokerPlanMessage(null);
                }}
                className="min-h-11 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] font-medium"
              >
                Membership &amp; Credits
              </button>
            </div>
          </div>

          {brokerPendingClaim?.claimRejectionReason && (
            <div className="rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] dark:bg-[#2B1618] dark:border-[#991B1B] px-3 py-2 text-[#B91C1C] dark:text-[#FCA5A5]">
              <strong>Rejection Note:</strong> {brokerPendingClaim.claimRejectionReason}
            </div>
          )}

          {brokerVerifyOpen && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setBrokerVerifyBusy(true);
                setBrokerVerifyMessage(null);
                const cleanRef = brokerVerifyRef.trim() || brokerVerifyRera.trim() || brokerVerifyGst.trim();
                const res = await tlcApi.submitMyBrokerVerification({
                  company: activeAccount.company || undefined,
                  reraNumber: brokerVerifyRera.trim() || undefined,
                  gstNumber: brokerVerifyGst.trim().toUpperCase() || undefined,
                  phone: activeAccount.phone || undefined,
                  verificationEvidence: {
                    evidenceType: brokerVerifyType,
                    evidenceReference: cleanRef,
                    ...(brokerVerifyGst.trim() ? { gstNumber: brokerVerifyGst.trim().toUpperCase() } : {}),
                    ...(brokerVerifyDocName.trim() ? { documentName: brokerVerifyDocName.trim() } : {}),
                    ...(brokerVerifyDocUrl.trim() ? { documentUrl: brokerVerifyDocUrl.trim() } : {}),
                  },
                  note: brokerVerifyNote.trim() || undefined,
                });
                setBrokerVerifyBusy(false);
                if (!res.ok) {
                  setBrokerVerifyMessage({
                    type: 'err',
                    text: res.message || 'Could not submit verification evidence.',
                  });
                  return;
                }
                setBrokerVerifyMessage({
                  type: 'ok',
                  text: 'Verification evidence submitted for TLC Admin review.',
                });
                setBrokerSelfReloadTick((t) => t + 1);
              }}
              className="rounded-lg border border-[#ECE9E3] dark:border-[#252C32] bg-[#FAF9F6] dark:bg-[#121619] p-3 space-y-2.5"
            >
              <div className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                Broker Professional Verification (Rule 11 — RERA / Visiting Card / GST / Empanelment)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block font-medium mb-1">Evidence Type</label>
                  <select
                    value={brokerVerifyType}
                    onChange={(e) => setBrokerVerifyType(e.target.value as BrokerVerificationEvidenceType)}
                    className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-2.5 py-2"
                  >
                    <option value="MahaRERA Certificate">MahaRERA Certificate</option>
                    <option value="Visiting Card">Visiting Card</option>
                    <option value="GST Registration">GST Registration</option>
                    <option value="Developer Empanelment">Developer Empanelment</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">Registration / Evidence Reference *</label>
                  <input
                    type="text"
                    required
                    value={brokerVerifyRef}
                    onChange={(e) => setBrokerVerifyRef(e.target.value)}
                    placeholder="MahaRERA ID, GSTIN, or CP ref"
                    className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-2.5 py-2"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">GSTIN (Optional)</label>
                  <input
                    type="text"
                    value={brokerVerifyGst}
                    onChange={(e) => setBrokerVerifyGst(e.target.value)}
                    placeholder="15-char GSTIN"
                    className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-2.5 py-2 uppercase font-mono-num"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block font-medium mb-1">MahaRERA Number</label>
                  <input
                    type="text"
                    value={brokerVerifyRera}
                    onChange={(e) => setBrokerVerifyRera(e.target.value)}
                    placeholder="e.g. A52100028491"
                    className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-2.5 py-2 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Attach Card / Certificate (max 1 MB)</label>
                  <input
                    type="file"
                    accept=".png,.jpg,.jpeg,.webp,.pdf"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      if (file.size > 1_000_000) {
                        setBrokerVerifyMessage({ type: 'err', text: 'Document must be 1 MB or smaller.' });
                        return;
                      }
                      const reader = new FileReader();
                      reader.onload = () => {
                        if (typeof reader.result === 'string') {
                          setBrokerVerifyDocUrl(reader.result);
                          setBrokerVerifyDocName(file.name);
                          setBrokerVerifyMessage(null);
                        }
                      };
                      reader.readAsDataURL(file);
                    }}
                    className="w-full text-[11px] text-[#646D72] dark:text-[#9AA3A8]"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Note for TLC Admin</label>
                  <input
                    type="text"
                    value={brokerVerifyNote}
                    onChange={(e) => setBrokerVerifyNote(e.target.value)}
                    placeholder="Firm details or active micro-markets"
                    className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-2.5 py-2"
                  />
                </div>
              </div>
              {brokerVerifyDocName && (
                <div className="text-[11px] text-[#15803D] dark:text-[#4ADE80]">
                  Attached file: {brokerVerifyDocName}
                </div>
              )}
              {brokerVerifyMessage && (
                <div
                  className={`rounded-lg px-3 py-2 ${
                    brokerVerifyMessage.type === 'ok'
                      ? 'bg-[#DCFCE7] text-[#15803D] dark:bg-[#143321] dark:text-[#4ADE80]'
                      : 'bg-[#FEF2F2] text-[#B91C1C] dark:bg-[#2B1618] dark:text-[#FCA5A5]'
                  }`}
                >
                  {brokerVerifyMessage.text}
                </div>
              )}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setBrokerVerifyOpen(false)}
                  className="min-h-11 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D]"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={brokerVerifyBusy}
                  className="min-h-11 px-4 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] font-semibold disabled:opacity-50"
                >
                  {brokerVerifyBusy ? 'Submitting...' : 'Submit for TLC Approval'}
                </button>
              </div>
            </form>
          )}

          {brokerPlansOpen && (
            <div className="rounded-lg border border-[#ECE9E3] dark:border-[#252C32] bg-[#FAF9F6] dark:bg-[#121619] p-3 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                  TLC Broker Membership Plans &amp; Approve-Only Contact Credits
                </div>
                <span className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                  Paid upgrades require Super Admin / Finance approval · No online charges during beta
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {(brokerMembership?.plans ?? [
                  { tier: 'Free' as const, label: 'Free', monthlyFeeInr: 0, activeListingLimit: 50, monthlyContactCredits: 0, betaAvailable: true, summary: '50 active commercial listings · Beta free access' },
                  { tier: 'Basic' as const, label: 'Basic', monthlyFeeInr: 999, activeListingLimit: 100, monthlyContactCredits: 20, betaAvailable: false, summary: '₹999/mo · 100 listings · 20 credits' },
                  { tier: 'Pro' as const, label: 'Pro', monthlyFeeInr: 2499, activeListingLimit: 250, monthlyContactCredits: 60, betaAvailable: false, summary: '₹2,499/mo · 250 listings · 60 credits' },
                ]).map((plan) => {
                  const isCurrent = (brokerMembership?.tier ?? 'Free') === plan.tier;
                  return (
                    <div
                      key={plan.tier}
                      className={`rounded-lg border p-3 space-y-1.5 bg-white dark:bg-[#171C20] ${
                        isCurrent ? 'border-[#E96932]' : 'border-[#E6E3DD] dark:border-[#272E34]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-sm">{plan.label}</span>
                        <span className="font-mono-num font-semibold">
                          {plan.monthlyFeeInr === 0 ? '₹0' : `₹${plan.monthlyFeeInr}/mo`}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                        {plan.activeListingLimit} active listings · {plan.monthlyContactCredits} contact credits
                      </div>
                      {isCurrent ? (
                        <div className="text-[11px] font-semibold text-[#15803D] dark:text-[#4ADE80]">
                          Current Active Plan
                        </div>
                      ) : plan.tier !== 'Free' ? (
                        <button
                          type="button"
                          disabled={brokerPlanBusy}
                          onClick={async () => {
                            setBrokerPlanBusy(true);
                            setBrokerPlanMessage(null);
                            const res = await tlcApi.requestBrokerMembershipUpgrade({
                              tier: plan.tier as 'Basic' | 'Pro',
                            });
                            setBrokerPlanBusy(false);
                            if (!res.ok) {
                              setBrokerPlanMessage({
                                type: 'err',
                                text: res.message || 'Unable to request membership upgrade.',
                              });
                              return;
                            }
                            setBrokerPlanMessage({
                              type: 'ok',
                              text: `${plan.tier} plan request submitted for Super Admin / Finance approval.`,
                            });
                            setBrokerSelfReloadTick((t) => t + 1);
                          }}
                          className="mt-1 min-h-11 w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] font-semibold"
                        >
                          Request {plan.tier} Approval
                        </button>
                      ) : null}
                    </div>
                  );
                })}
              </div>
              {brokerPlanMessage && (
                <div
                  className={`rounded-lg px-3 py-2 ${
                    brokerPlanMessage.type === 'ok'
                      ? 'bg-[#DCFCE7] text-[#15803D] dark:bg-[#143321] dark:text-[#4ADE80]'
                      : 'bg-[#FEF2F2] text-[#B91C1C] dark:bg-[#2B1618] dark:text-[#FCA5A5]'
                  }`}
                >
                  {brokerPlanMessage.text}
                </div>
              )}
              {(brokerMembership?.creditLedger?.length ?? 0) > 0 && (
                <div className="space-y-1">
                  <div className="font-semibold text-[11px] text-[#525A5F] dark:text-[#A5AEB4]">
                    Recent Contact-Credit Ledger
                  </div>
                  <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32] rounded-lg border border-[#ECE9E3] dark:border-[#252C32] bg-white dark:bg-[#171C20]">
                    {brokerMembership!.creditLedger.slice(0, 5).map((entry) => (
                      <div key={entry.id} className="px-3 py-2 flex items-center justify-between gap-2 text-[11px]">
                        <span>
                          <strong>{entry.entryType}</strong> · {entry.reason}
                        </span>
                        <span className="font-mono-num font-semibold">
                          {entry.deltaCredits >= 0 ? `+${entry.deltaCredits}` : entry.deltaCredits} (Bal: {entry.balanceAfter})
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
        {/* 4-column KPI strip */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-2 sm:gap-3">
          {[
            { label: 'Confirmed Inventory', value: verifiedInventory.length, action: () => setRoute('explore') },
            {
              label: 'Reverification Required',
              value: reverificationRequiredList.length,
              action: () => setRoute('reverification'),
            },
            { label: 'My Posted Listings', value: ownListingSummaryStatus === 'ready' ? ownListings.length : '—', action: () => setRoute('my-listings') },
            { label: 'My Active Requirements', value: ownRequirements.length, action: () => setRoute('tlc-connect') },
            { label: 'Active Enquiries', value: activeEnquiries.length, action: () => setRoute('enquiries') },
          ].map((stat) => (
            <button
              key={stat.label}
              type="button"
              onClick={stat.action}
              className="text-left rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3 sm:p-4 hover:border-[#E96932]/50 transition-colors"
            >
              <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">{stat.label}</div>
              <div className="mt-1.5 text-2xl font-bold font-mono-num tabular-nums text-[#202629] dark:text-[#F5F5F2]">
                {stat.value}
              </div>
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 sm:gap-5">
          {/* Ready-to-Share Inventory */}
          <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20]">
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-3 sm:px-5 sm:py-4 border-b border-[#ECE9E3] dark:border-[#252C32]">
              <div>
                <h3 className="text-sm font-semibold">Shareable Verified Inventory</h3>
                <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                  Share clean, client-ready specifications via WhatsApp
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRoute('explore')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#B84514] dark:text-[#F48A5D] hover:underline whitespace-nowrap shrink-0"
              >
                <span>All Inventory</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32]">
              {verifiedInventory.slice(0, 5).map((item) => (
                <div
                  key={item.id}
                  className="px-3 py-3 sm:px-5 sm:py-3.5 flex items-center justify-between gap-2 hover:bg-[#FAF9F6] dark:hover:bg-[#1B2126]"
                >
                  <button
                    type="button"
                    onClick={() => onOpenProperty(item)}
                    className="text-left min-w-0 flex-1"
                  >
                    <div className="text-sm font-semibold text-[#202629] dark:text-[#F5F5F2] truncate">
                      {item.projectName}
                    </div>
                    <div className="mt-0.5 text-xs text-[#646D72] dark:text-[#9AA3A8] truncate">
                      {item.propertyCode} · {item.location} · {formatNumber(item.carpetAreaSqFt)} sq.ft · {formatPrice(item)}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onShareProperties([item])}
                    className="inline-flex min-h-11 items-center gap-1 px-3 py-1.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] text-xs font-medium whitespace-nowrap shrink-0"
                  >
                    <Share2 className="w-3.5 h-3.5 text-[#E96932]" />
                    <span>Share</span>
                  </button>
                </div>
              ))}
            </div>
          </section>

          {/* My Enquiries & Posted Properties */}
          <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20]">
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-3 sm:px-5 sm:py-4 border-b border-[#ECE9E3] dark:border-[#252C32]">
              <div>
                <h3 className="text-sm font-semibold">My enquiries &amp; routed leads</h3>
                <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                  Your requests and consented leads received from TLC
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRoute('enquiries')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#B84514] dark:text-[#F48A5D] hover:underline whitespace-nowrap shrink-0"
              >
                <span>Manage Enquiries</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {activeEnquiries.length === 0 ? (
              <div className="p-6 text-center space-y-2.5">
                <p className="text-sm text-[#646D72] dark:text-[#9AA3A8]">
                  No active broker enquiries or routed leads yet.
                </p>
                <button
                  type="button"
                  onClick={() => setRoute('enquiries')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#E96932] text-[#121619] text-xs font-semibold"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>Log Client Enquiry</span>
                </button>
              </div>
            ) : (
              <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32]">
                {activeEnquiries.slice(0, 5).map((enq) => (
                  <div key={enq.id} className="px-3 py-3 sm:px-5 sm:py-3.5 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[#202629] dark:text-[#F5F5F2] truncate">
                        {enq.projectName}
                      </span>
                      <span className="text-xs font-medium text-[#B84514] dark:text-[#F48A5D] whitespace-nowrap shrink-0">
                        {enq.status}
                      </span>
                    </div>
                    <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                      {enq.requesterId === activeAccount.id ? "My request" : "Received lead"} · {enq.kind} · {enq.location}
                    </div>
                    <p className="text-xs text-[#444D52] dark:text-[#B4BDC2] line-clamp-2">{enq.message || "Open enquiries for the authorized contact and next steps."}</p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        <section aria-label="Broker notifications" className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[#202629] dark:text-[#F5F5F2]">Notifications</h3>
            <span className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Live account updates</span>
          </div>
          {(() => {
            const items: Array<{ id: string; text: string; action: () => void }> = [];
            const pendingListings = ownListings.filter((p) => p.approvalStatus === 'Pending Review');
            if (pendingListings.length > 0) {
              items.push({
                id: 'notif-pending-listings',
                text: `${pendingListings.length} posted listing(s) awaiting verification / approval.`,
                action: () => setRoute('my-listings'),
              });
            }
            if (reverificationRequiredList.length > 0) {
              items.push({
                id: 'notif-reverify',
                text: `${reverificationRequiredList.length} listing(s) require 45-day availability reverification.`,
                action: () => setRoute('reverification'),
              });
            }
            const scheduledVisits = activeEnquiries.filter((e) => e.kind === 'Site Visit');
            if (scheduledVisits.length > 0) {
              items.push({
                id: 'notif-visits',
                text: `${scheduledVisits.length} active site visit request(s) in your pipeline.`,
                action: () => setRoute('enquiries'),
              });
            }
            if (ownRequirements.length > 0) {
              items.push({
                id: 'notif-reqs',
                text: `${ownRequirements.length} active client requirement(s) open for matching.`,
                action: () => setRoute('tlc-connect'),
              });
            }
            if (items.length === 0) {
              return (
                <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                  No pending notifications right now. Post a property or requirement to start receiving match updates.
                </p>
              );
            }
            return (
              <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32]">
                {items.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={n.action}
                    className="w-full py-2 text-left text-xs text-[#202629] dark:text-[#F5F5F2] hover:text-[#B84514] flex items-center justify-between gap-2"
                  >
                    <span>{n.text}</span>
                    <ArrowRight className="w-3.5 h-3.5 shrink-0 text-[#E96932]" />
                  </button>
                ))}
              </div>
            );
          })()}
        </section>

        <BetaIntakeAndFeedbackPanel
          activeRole={activeAccount.role}
          activeStatus={activeAccount.status}
          showQuickActions={false}
          onPostProperty={() => startUploadProperty(null)}
          onImportWhatsApp={() => setRoute('upload')}
        />
      </div>
    );
  }

  // OWNER / DEVELOPER DASHBOARD
  if (roleCategory === 'owner') {
    const ownerListings = ownListingSummaries.filter(p=>p.submittedById===activeAccount.id && p.portfolio==='Commercial');
    const liveCount = ownerListings.filter(p=>p.isLive===true).length;
    const pendingCount = ownerListings.filter(p=>p.approvalStatus==='Pending Review' || p.verificationStatus===VerificationStatus.PENDING).length;
    const visits = roleEnquiries.filter(e=>e.kind==='Site Visit').length;
    const figuresReady = ownListingSummaryStatus==='ready';
    const liveKnown = figuresReady && ownerListings.every(p=>p.isLive!==null);

    if (activeAccount.role === UserRole.DEVELOPER) {
      const enquiriesSlotNode =
        roleEnquiries.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[#DCD8D0] dark:border-[#2F373D] p-5 text-center space-y-2">
            <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
              No recorded project or TLC-routed enquiries yet.
            </p>
            <button
              type="button"
              onClick={() => setRoute('enquiries')}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] px-3 text-xs font-semibold hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
            >
              <span>Open Enquiries</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <div className="space-y-2.5">
            <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32] rounded-lg border border-[#E6E3DD] dark:border-[#272E34]">
              {roleEnquiries.slice(0, 5).map((enq) => (
                <div key={enq.id} className="px-3.5 py-2.5 space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#202629] dark:text-[#F5F5F2] truncate">
                      {enq.projectName}
                    </span>
                    <span className="text-[11px] font-semibold text-[#B84514] dark:text-[#F48A5D] whitespace-nowrap shrink-0">
                      {enq.status}
                    </span>
                  </div>
                  <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                    {enq.kind} · {enq.requesterRole}
                    {enq.preferredDate ? ` · ${enq.preferredDate}` : ''}
                  </div>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setRoute('enquiries')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#B84514] dark:text-[#F48A5D] hover:underline"
            >
              <span>View all {roleEnquiries.length} enquiries</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        );

      return (
        <div className="space-y-4 sm:space-y-5">
          {/* Compact Developer Header */}
          <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] px-4 py-3.5 sm:px-5 sm:py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[11px] font-medium uppercase tracking-wide text-[#646D72] dark:text-[#9AA3A8]">
                Developer Workspace{activeAccount.company ? ` · ${activeAccount.company}` : ''}
              </div>
              <h2 className="mt-0.5 text-xl sm:text-2xl font-bold tracking-tight text-[#202629] dark:text-[#F5F5F2] truncate">
                Welcome, {activeAccount.name}
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setRoute('tlc-connect')}
                className="inline-flex min-h-10 items-center justify-center gap-1.5 px-3.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] text-xs font-semibold whitespace-nowrap"
              >
                <Users className="w-3.5 h-3.5 text-[#E96932]" />
                <span>TLC Connect</span>
              </button>
              <button
                type="button"
                onClick={() => setRoute('project-admin')}
                className="inline-flex min-h-10 items-center justify-center gap-1.5 px-3.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] text-xs font-semibold whitespace-nowrap"
              >
                <Building2 className="w-3.5 h-3.5 text-[#E96932]" />
                <span>My Projects</span>
              </button>
              <button
                type="button"
                onClick={() => startUploadProperty(null)}
                className="inline-flex min-h-10 items-center justify-center gap-1.5 px-3.5 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Post Unit Stock</span>
              </button>
            </div>
          </div>

          {activeAccount.status === 'Pending Approval' && (
            <p role="status" className="rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-500/40 dark:bg-[#2A2112] dark:text-[#FCD34D]">
              Your Developer account is pending TLC Admin verification. You can prepare drafts and submit project claims while verification completes.
            </p>
          )}

          {!activeAccount.company && (
            <form
              className="rounded-xl border border-dashed border-[#DCD8D0] dark:border-[#2F373D] bg-[#FAF9F6] dark:bg-[#121619] p-3.5 flex flex-col sm:flex-row sm:items-center gap-2.5 text-xs"
              onSubmit={async (e) => {
                e.preventDefault();
                const cleaned = devCompanyInput.trim();
                if (cleaned.length < 2 || devCompanyBusy) return;
                setDevCompanyBusy(true);
                setDevCompanyFeedback(null);
                const res = await updateOwnProfile({ company: cleaned });
                setDevCompanyBusy(false);
                setDevCompanyFeedback({
                  type: res.ok ? 'ok' : 'err',
                  text: res.ok ? 'Company name saved.' : res.message,
                });
              }}
            >
              <span className="font-semibold text-[#202629] dark:text-[#F5F5F2] whitespace-nowrap">
                Add company name:
              </span>
              <input
                type="text"
                aria-label="Developer company name"
                placeholder="Developer / Company name"
                value={devCompanyInput}
                onChange={(e) => setDevCompanyInput(e.target.value)}
                className="min-h-10 flex-1 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 text-xs text-[#202629] dark:text-[#F5F5F2]"
                required
              />
              <button
                type="submit"
                disabled={devCompanyBusy || devCompanyInput.trim().length < 2}
                className="min-h-10 rounded-lg bg-[#E96932] hover:bg-[#D85A24] px-4 text-xs font-semibold text-[#121619] disabled:opacity-60"
              >
                {devCompanyBusy ? 'Saving...' : 'Save Company'}
              </button>
              {devCompanyFeedback && (
                <span
                  role={devCompanyFeedback.type === 'err' ? 'alert' : 'status'}
                  className={devCompanyFeedback.type === 'err' ? 'text-[#B91C1C] dark:text-[#FCA5A5]' : 'text-[#166534] dark:text-[#86EFAC]'}
                >
                  {devCompanyFeedback.text}
                </span>
              )}
            </form>
          )}

          {/* 4 Focused KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
            {[
              { label: 'My Projects', value: devAssociatedProjects.length, sub: 'Associated buildings', action: () => setRoute('project-admin') },
              { label: 'Unit Stock', value: figuresReady ? ownerListings.length : '—', sub: liveKnown ? `${liveCount} live` : 'Syncing status', action: () => setRoute('my-listings') },
              { label: 'Enquiries', value: roleEnquiries.length, sub: `${visits} site visit(s)`, action: () => setRoute('enquiries') },
              { label: 'Free Lead Quota', value: devMonetizationLoading ? '…' : devMonetization ? devMonetization.freeLeadsRemaining.toLocaleString('en-IN') : '—', sub: devMonetization ? `of ${devMonetization.freeLeadThreshold.toLocaleString('en-IN')} free` : 'Up to 10,000 free', action: () => setRoute('enquiries') },
            ].map((stat) => (
              <button
                key={stat.label}
                type="button"
                onClick={stat.action}
                className="text-left rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3.5 hover:border-[#E96932]/60 transition-colors"
              >
                <div className="text-[11px] font-medium text-[#646D72] dark:text-[#9AA3A8]">{stat.label}</div>
                <div className="mt-1 text-2xl font-bold font-mono-num tabular-nums text-[#202629] dark:text-[#F5F5F2]">
                  {stat.value}
                </div>
                <div className="mt-0.5 text-[11px] text-[#646D72] dark:text-[#9AA3A8] truncate">{stat.sub}</div>
              </button>
            ))}
          </div>

          {(devClaimsError || devMonetizationError) && (
            <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-500/40 dark:bg-[#2A2112] dark:text-[#FCD34D]">
              <span>{devClaimsError || devMonetizationError}</span>
              <button
                type="button"
                onClick={() => setDevPortalReloadTick((t) => t + 1)}
                className="min-h-9 rounded-lg border border-current px-3 font-semibold"
              >
                Retry
              </button>
            </div>
          )}

          {/* Primary Feature: TLC Connect */}
          <DeveloperPartnerPortalPanel
            mode="tlc-connect"
            associatedProjects={devAssociatedProjects}
            selectedProjectId={selectedDevProjectId}
            enquiriesCount={roleEnquiries.length}
            enquiriesSlot={enquiriesSlotNode}
            onOpenEnquiries={() => setRoute('enquiries')}
            onSelectProject={setSelectedDevProjectId}
          />

          {/* Compact Tabbed Project Operations (POC, Claim, Reconfirmation) */}
          <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-[#ECE9E3] dark:border-[#252C32]">
              <h3 className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2]">
                Project Operations
              </h3>
              <div role="tablist" aria-label="Project operations" className="flex gap-1.5 overflow-x-auto">
                {[
                  { id: 'poc' as const, label: 'POC Management' },
                  { id: 'claim' as const, label: 'Project Claim' },
                  { id: 'reconfirm' as const, label: 'Reconfirmation' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    role="tab"
                    type="button"
                    aria-selected={devOpsTab === tab.id}
                    onClick={() => setDevOpsTab(tab.id)}
                    className={`min-h-9 rounded-lg px-3 text-xs font-semibold whitespace-nowrap transition-colors ${
                      devOpsTab === tab.id
                        ? 'bg-[#202629] text-white dark:bg-[#F5F5F2] dark:text-[#121619]'
                        : 'bg-[#F4F2EE] dark:bg-[#20272C] text-[#525A5F] dark:text-[#9AA3A8] hover:text-[#202629] dark:hover:text-[#F5F5F2]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="p-4 space-y-3">
              {devOpsTab === 'poc' && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#202629] dark:text-[#F5F5F2]">
                      Project POCs &amp; Sourcing Managers
                    </span>
                    {devAssociatedProjects.length > 0 && (
                      <select
                        aria-label="Select project for POC management"
                        value={selectedDevProjectId}
                        onChange={(e) => setSelectedDevProjectId(e.target.value)}
                        className="min-h-9 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] px-2.5 text-xs text-[#202629] dark:text-[#F5F5F2] bg-white dark:bg-[#171C20]"
                      >
                        {devAssociatedProjects.map((proj) => (
                          <option key={proj.id} value={proj.id}>
                            {proj.officialName} ({proj.locality})
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  {devAssociatedProjects.length === 0 && (
                    <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                      No verified commercial projects are linked yet. Use the <strong>Project Claim</strong> tab to request association.
                    </p>
                  )}

                  {devPocSoldOut && (
                    <div className="rounded-lg border border-[#F5C2AA] bg-[#FFF1EB] px-3 py-2 text-xs text-[#B84514]">
                      This project is marked <strong>Sold Out</strong>. Leasing and resale enquiries route to TLC; Sourcing manager assignment is disabled.
                    </div>
                  )}
                  {devPocMessage && (
                    <div role="status" className="rounded-lg border border-[#DCD8D0] bg-[#F8F7F4] px-3 py-2 text-xs text-[#202629] dark:border-[#2F373D] dark:bg-[#121619] dark:text-[#F5F5F2]">
                      {devPocMessage}
                    </div>
                  )}

                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!selectedDevProjectId || !pocName.trim() || !pocPhone.trim()) return;
                      if (devPocSoldOut && pocRole === 'Sourcing manager') {
                        setDevPocMessage('Sold-out projects route to TLC. Select Sales or Director.');
                        return;
                      }
                      const nextContacts = [
                        ...devPocs,
                        { id: `poc_${Date.now()}`, name: pocName.trim(), role: pocRole, phone: pocPhone.trim(), email: pocEmail.trim() || undefined },
                      ];
                      setDevPocBusy(true);
                      setDevPocMessage(null);
                      const res = await tlcApi.saveDeveloperProjectContacts(selectedDevProjectId, {
                        expectedRevision: devPocRevision,
                        contacts: nextContacts,
                      });
                      setDevPocBusy(false);
                      if (res.ok && res.data) {
                        setDevPocs(res.data.contacts);
                        setDevPocRevision(res.data.revision);
                        setPocName('');
                        setPocPhone('');
                        setPocEmail('');
                        setDevPocMessage('Project contacts saved.');
                      } else {
                        setDevPocMessage(res.message || 'Could not save project contact.');
                      }
                    }}
                    className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2"
                  >
                    <input
                      type="text"
                      placeholder="Contact Name *"
                      value={pocName}
                      onChange={(e) => setPocName(e.target.value)}
                      className="min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 text-xs text-[#202629] dark:text-[#F5F5F2]"
                    />
                    <select
                      value={pocRole}
                      onChange={(e) => setPocRole(e.target.value as 'Sourcing manager' | 'Sales' | 'Director')}
                      className="min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] px-2.5 text-xs text-[#202629] dark:text-[#F5F5F2] bg-white dark:bg-[#171C20]"
                    >
                      <option value="Sourcing manager" disabled={devPocSoldOut}>Sourcing manager</option>
                      <option value="Sales">Sales</option>
                      <option value="Director">Director</option>
                    </select>
                    <input
                      type="tel"
                      placeholder="10-digit Mobile *"
                      value={pocPhone}
                      onChange={(e) => setPocPhone(e.target.value)}
                      className="min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 text-xs text-[#202629] dark:text-[#F5F5F2]"
                    />
                    <input
                      type="email"
                      placeholder="Email (optional)"
                      value={pocEmail}
                      onChange={(e) => setPocEmail(e.target.value)}
                      className="min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 text-xs text-[#202629] dark:text-[#F5F5F2]"
                    />
                    <button
                      type="submit"
                      disabled={devPocBusy || !selectedDevProjectId}
                      className="min-h-10 rounded-lg bg-[#E96932] hover:bg-[#D85A24] px-3 text-xs font-semibold text-[#121619] disabled:opacity-50"
                    >
                      {devPocBusy ? 'Saving...' : 'Add POC'}
                    </button>
                  </form>

                  {devPocs.length > 0 && (
                    <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32] rounded-lg border border-[#E6E3DD] dark:border-[#272E34]">
                      {devPocs.map((poc) => (
                        <div key={poc.id} className="px-3 py-2 text-xs space-y-2">
                          {editingPocId === poc.id ? (
                            <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                              <input
                                type="text"
                                value={editPocName}
                                onChange={(e) => setEditPocName(e.target.value)}
                                className="min-h-9 rounded border border-[#DCD8D0] px-2 text-xs"
                              />
                              <select
                                value={editPocRole}
                                onChange={(e) => setEditPocRole(e.target.value as 'Sourcing manager' | 'Sales' | 'Director')}
                                className="min-h-9 rounded border border-[#DCD8D0] px-2 text-xs bg-white dark:bg-[#171C20]"
                              >
                                <option value="Sourcing manager" disabled={devPocSoldOut}>Sourcing manager</option>
                                <option value="Sales">Sales</option>
                                <option value="Director">Director</option>
                              </select>
                              <input
                                type="tel"
                                value={editPocPhone}
                                onChange={(e) => setEditPocPhone(e.target.value)}
                                className="min-h-9 rounded border border-[#DCD8D0] px-2 text-xs"
                              />
                              <input
                                type="email"
                                value={editPocEmail}
                                onChange={(e) => setEditPocEmail(e.target.value)}
                                className="min-h-9 rounded border border-[#DCD8D0] px-2 text-xs"
                              />
                              <div className="flex gap-2">
                                <button
                                  type="button"
                                  disabled={devPocBusy}
                                  onClick={async () => {
                                    if (!selectedDevProjectId || !editPocName.trim() || !editPocPhone.trim()) return;
                                    const nextContacts = devPocs.map((p) =>
                                      p.id === poc.id
                                        ? { ...p, name: editPocName.trim(), role: editPocRole, phone: editPocPhone.trim(), email: editPocEmail.trim() || undefined }
                                        : p,
                                    );
                                    setDevPocBusy(true);
                                    const res = await tlcApi.saveDeveloperProjectContacts(selectedDevProjectId, {
                                      expectedRevision: devPocRevision,
                                      contacts: nextContacts,
                                    });
                                    setDevPocBusy(false);
                                    if (res.ok && res.data) {
                                      setDevPocs(res.data.contacts);
                                      setDevPocRevision(res.data.revision);
                                      setEditingPocId(null);
                                      setDevPocMessage('Contact updated.');
                                    } else {
                                      setDevPocMessage(res.message || 'Could not update contact.');
                                    }
                                  }}
                                  className="rounded bg-[#E96932] px-2.5 py-1 text-[#121619] font-semibold"
                                >
                                  Save
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingPocId(null)}
                                  className="rounded border border-[#DCD8D0] px-2.5 py-1 text-[#202629] dark:text-[#F5F5F2]"
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">{poc.name}</span>
                                <span className="text-[#646D72] dark:text-[#9AA3A8]"> · {poc.role} · {poc.phone}{poc.email ? ` · ${poc.email}` : ''}</span>
                              </div>
                              <div className="flex items-center gap-3">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingPocId(poc.id);
                                    setEditPocName(poc.name);
                                    setEditPocRole(poc.role);
                                    setEditPocPhone(poc.phone);
                                    setEditPocEmail(poc.email || '');
                                  }}
                                  className="text-xs font-semibold text-[#202629] dark:text-[#F5F5F2] hover:underline"
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  disabled={devPocBusy}
                                  onClick={async () => {
                                    if (!selectedDevProjectId) return;
                                    const nextContacts = devPocs.filter((p) => p.id !== poc.id);
                                    setDevPocBusy(true);
                                    const res = await tlcApi.saveDeveloperProjectContacts(selectedDevProjectId, {
                                      expectedRevision: devPocRevision,
                                      contacts: nextContacts,
                                    });
                                    setDevPocBusy(false);
                                    if (res.ok && res.data) {
                                      setDevPocs(res.data.contacts);
                                      setDevPocRevision(res.data.revision);
                                      setDevPocMessage('Contact removed.');
                                    } else {
                                      setDevPocMessage(res.message || 'Could not remove contact.');
                                    }
                                  }}
                                  className="text-xs font-semibold text-[#B84514] hover:underline"
                                >
                                  Remove
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {devOpsTab === 'claim' && (
                <div className="space-y-3">
                  <div className="text-xs font-semibold text-[#202629] dark:text-[#F5F5F2]">
                    Project Claim &amp; Correction Requests
                  </div>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const targetProjectId = claimProjectId || sortedClaimProjects[0]?.id;
                      if (!targetProjectId || !claimNote.trim()) {
                        setDevClaimMessage('Select a commercial project and enter a verification note.');
                        return;
                      }
                      const proj = projects.find((p) => p.id === targetProjectId);
                      setClaimBusy(true);
                      setDevClaimMessage(null);
                      try {
                        const docUrl = claimDocUrl.trim();
                        const docLabel = claimDocLabel.trim();
                        const verificationDocuments =
                          docUrl || docLabel
                            ? [{ label: docLabel || 'Verification Document', ...(docUrl ? { url: docUrl } : {}) }]
                            : undefined;
                        const res = await tlcApi.createDeveloperClaim({
                          projectId: targetProjectId,
                          projectName: proj?.officialName,
                          type: claimType,
                          note: claimNote.trim(),
                          ...(verificationDocuments ? { verificationDocuments } : {}),
                        });
                        if (res.ok && res.data?.claim) {
                          setDevClaims((prev) => [res.data!.claim, ...prev]);
                          setClaimNote('');
                          setClaimDocLabel('');
                          setClaimDocUrl('');
                          setDevClaimMessage('Request submitted for Super Admin verification.');
                        } else {
                          setDevClaimMessage(res.message || 'Could not submit project request. Please try again.');
                        }
                      } catch {
                        setDevClaimMessage('Network error while submitting request. Please retry.');
                      } finally {
                        setClaimBusy(false);
                      }
                    }}
                    className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2"
                  >
                    <input
                      type="search"
                      aria-label="Filter projects for claim or correction"
                      placeholder="Filter projects..."
                      value={claimProjectQuery}
                      onChange={(e) => setClaimProjectQuery(e.target.value)}
                      className="min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] px-3 text-xs text-[#202629] dark:text-[#F5F5F2] bg-white dark:bg-[#171C20]"
                    />
                    <select
                      aria-label="Select project for claim or correction"
                      value={claimProjectId || sortedClaimProjects[0]?.id || ''}
                      onChange={(e) => setClaimProjectId(e.target.value)}
                      disabled={projects.length === 0}
                      className="min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-2.5 text-xs text-[#202629] dark:text-[#F5F5F2] disabled:opacity-60"
                    >
                      {projects.length === 0 ? (
                        <option value="">Projects loading…</option>
                      ) : sortedClaimProjects.length === 0 ? (
                        <option value="">No matching commercial projects</option>
                      ) : (
                        sortedClaimProjects.map((proj) => (
                          <option key={proj.id} value={proj.id}>
                            {proj.officialName} ({proj.locality})
                          </option>
                        ))
                      )}
                    </select>
                    <select
                      value={claimType}
                      onChange={(e) => setClaimType(e.target.value as 'Claim' | 'Correction')}
                      className="min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-2.5 text-xs text-[#202629] dark:text-[#F5F5F2]"
                    >
                      <option value="Claim">Claim Project Association</option>
                      <option value="Correction">Request Data Correction</option>
                    </select>
                    <input
                      type="text"
                      placeholder="Verification or correction note *"
                      value={claimNote}
                      onChange={(e) => setClaimNote(e.target.value)}
                      className="min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-3 text-xs text-[#202629] dark:text-[#F5F5F2]"
                    />
                    <button
                      type="submit"
                      disabled={claimBusy || projects.length === 0}
                      className="min-h-10 rounded-lg bg-[#E96932] hover:bg-[#D85A24] px-3 text-xs font-semibold text-[#121619] disabled:opacity-50"
                    >
                      {claimBusy ? 'Submitting...' : 'Submit Request'}
                    </button>
                    <input
                      type="text"
                      aria-label="Verification document title (optional)"
                      placeholder="Document title (optional, e.g. Authorization Letter)"
                      value={claimDocLabel}
                      onChange={(e) => setClaimDocLabel(e.target.value)}
                      className="min-h-10 sm:col-span-1 lg:col-span-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-3 text-xs text-[#202629] dark:text-[#F5F5F2]"
                    />
                    <input
                      type="url"
                      aria-label="Verification document link (optional)"
                      placeholder="Document URL (optional, https://...)"
                      value={claimDocUrl}
                      onChange={(e) => setClaimDocUrl(e.target.value)}
                      className="min-h-10 sm:col-span-1 lg:col-span-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] px-3 text-xs text-[#202629] dark:text-[#F5F5F2]"
                    />
                  </form>
                  {devClaimMessage && (
                    <div role="status" className="rounded-lg border border-[#DCD8D0] bg-[#F8F7F4] px-3 py-2 text-xs text-[#202629] dark:border-[#2F373D] dark:bg-[#121619] dark:text-[#F5F5F2]">
                      {devClaimMessage}
                    </div>
                  )}
                  {devClaimsLoading ? (
                    <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Loading project claims…</p>
                  ) : devClaims.length > 0 ? (
                    <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32] rounded-lg border border-[#E6E3DD] dark:border-[#272E34]">
                      {devClaims.slice(0, 10).map((claim) => {
                        const badgeClass =
                          claim.status === 'Approved'
                            ? 'bg-[#ECFDF5] text-[#065F46] dark:bg-[#0D281E] dark:text-[#6EE7B7]'
                            : claim.status === 'Rejected'
                              ? 'bg-[#FEF2F2] text-[#991B1B] dark:bg-[#2C1414] dark:text-[#FCA5A5]'
                              : claim.status === 'Documents Requested' || claim.status === 'Needs Correction'
                                ? 'bg-[#FEF3C7] text-[#92400E] dark:bg-[#2E2410] dark:text-[#FDE68A]'
                                : 'bg-[#FFF1EB] text-[#B84514] dark:bg-[#3A2116] dark:text-[#F48A5D]';
                        const docCount = Array.isArray(claim.verificationDocuments) ? claim.verificationDocuments.length : 0;
                        return (
                          <div key={claim.id} className="px-3 py-2.5 text-xs space-y-1">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="min-w-0">
                                <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">{claim.projectName}</span>
                                <span className="text-[#646D72] dark:text-[#9AA3A8]"> · {claim.type} · {claim.note}</span>
                                {docCount > 0 && (
                                  <span className="text-[#646D72] dark:text-[#9AA3A8]"> · {docCount} doc{docCount === 1 ? '' : 's'}</span>
                                )}
                              </div>
                              <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold shrink-0 ${badgeClass}`}>
                                {claim.status}
                              </span>
                            </div>
                            {claim.adminNote && (
                              <div className="rounded bg-[#F8F7F4] dark:bg-[#121619] px-2.5 py-1.5 text-[11px] text-[#525A5F] dark:text-[#C5CCD0]">
                                <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">Super Admin Note: </span>
                                <span>{claim.adminNote}</span>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : !devClaimsError ? (
                    <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">No claim or correction requests submitted yet.</p>
                  ) : null}
                </div>
              )}

              {devOpsTab === 'reconfirm' && (
                <DeveloperPartnerPortalPanel
                  mode="reconfirmation"
                  associatedProjects={devAssociatedProjects}
                  selectedProjectId={selectedDevProjectId}
                  onSelectProject={setSelectedDevProjectId}
                />
              )}
            </div>
          </section>
        </div>
      );
    }

    return (
      <div className="space-y-3 sm:space-y-6">
        <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3 sm:p-5 space-y-3">
          <div>
            <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
              Owner Workspace · {activeAccount.company || activeAccount.role}
            </div>
            <h2 className="mt-1 text-2xl font-bold tracking-tight text-[#202629] dark:text-[#F5F5F2]">
              Welcome, {activeAccount.name}
            </h2>
            <p className="mt-1 text-sm text-[#646D72] dark:text-[#9AA3A8]">
              Post your commercial properties, update availability and follow the enquiries on your listings. TLC reviews submissions before publication.
            </p>
            {activeAccount.status === 'Pending Approval' && (
              <p role="status" className="mt-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-500/40 dark:bg-[#2A2112] dark:text-[#FCD34D]">
                Your {activeAccount.role} account is pending TLC Admin verification. You can prepare drafts and submit project claims while verification completes.
              </p>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
            <button
              type="button"
              onClick={() => setRoute('my-listings')}
              className="inline-flex min-h-11 items-center justify-center gap-1.5 px-3 sm:px-4 py-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <Building2 className="w-3.5 h-3.5 text-[#E96932]" />
              <span>Manage Listings</span>
            </button>
            <button
              type="button"
              onClick={() => startUploadProperty(null)}
              className="inline-flex min-h-11 items-center justify-center gap-1.5 px-3 sm:px-4 py-2 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Post Property</span>
            </button>
          </div>
        </div>

        {ownListingSummaryStatus!=="ready" && <div role="status" className="rounded-lg border p-3 text-xs">{ownListingSummaryStatus==="loading"?"Loading your account listings…":"Your account listings could not be loaded."}<button type="button" onClick={()=>void refreshOwnListingSummaries?.()} className="ml-2 min-h-11 px-2 font-semibold text-[#B84514]">Retry</button></div>}
        <h3 className="text-sm font-semibold">Property performance</h3>
        {/* Recorded activity, not estimated reach or conversions. */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-2 sm:gap-3">
          {[
            { label: 'My Posted Listings', value: figuresReady ? ownerListings.length : '—', action: () => setRoute('my-listings') },
            { label: 'Verified & Live', value: liveKnown ? liveCount : '—', action: () => setRoute('my-listings') },
            { label: 'Pending Review', value: figuresReady ? pendingCount : '—', action: () => setRoute('my-listings') },
            { label: 'Enquiries Received', value: roleEnquiries.length, action: () => setRoute('enquiries') },
            { label: 'Site Visit Requests', value: visits, action: () => setRoute('enquiries') },
          ].map((stat) => (
            <button
              key={stat.label}
              type="button"
              onClick={stat.action}
              className="text-left rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3 sm:p-4 hover:border-[#E96932]/50 transition-colors"
            >
              <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">{stat.label}</div>
              <div className="mt-1.5 text-2xl font-bold font-mono-num tabular-nums text-[#202629] dark:text-[#F5F5F2]">
                {stat.value}
              </div>
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 sm:gap-5">
          {/* Owner Listings */}
          <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20]">
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-3 sm:px-5 sm:py-4 border-b border-[#ECE9E3] dark:border-[#252C32]">
              <div>
                <h3 className="text-sm font-semibold">My Property Listings</h3>
                <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                  Track publication and update availability
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRoute('my-listings')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#B84514] dark:text-[#F48A5D] hover:underline whitespace-nowrap shrink-0"
              >
                <span>All Listings</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {ownerListings.length === 0 ? (
              <div className="p-6 text-center space-y-2.5">
                <p className="text-sm text-[#646D72] dark:text-[#9AA3A8]">
                  {figuresReady ? "You have no active listings linked to this account." : "Your listings are not loaded yet."}
                </p>
                <button
                  type="button"
                  onClick={() => startUploadProperty(null)}
                  className="inline-flex min-h-11 items-center justify-center gap-1.5 px-3 sm:px-4 py-2 rounded-lg bg-[#E96932] text-[#121619] text-xs font-semibold"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Post Your First Property</span>
                </button>
              </div>
            ) : (
              <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32]">
                {ownerListings.slice(0, 5).map((item) => (
                  <div
                    key={item.id}
                    className="px-3 py-3 sm:px-5 flex flex-wrap items-center justify-between gap-2"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenProperty(item)}
                      className="text-left min-w-0 flex-1"
                    >
                      <div className="text-sm font-semibold text-[#202629] dark:text-[#F5F5F2] truncate">
                        {item.projectName}
                      </div>
                      <div className="mt-0.5 text-xs text-[#646D72] dark:text-[#9AA3A8] truncate">
                        {item.location} · {formatNumber(item.carpetAreaSqFt)} sq.ft · {formatPrice(item)} ·{' '}
                        {item.verificationStatus} · {item.isLive===true?"Live":item.isLive===null?"Publication unconfirmed":"Not live"}
                      </div>
                    </button>
                    <div className="flex items-center gap-2 shrink-0">
                      <select
                        aria-label={`Availability for ${item.propertyCode}`}
                        value={item.availabilityStatus}
                        onChange={(e) =>
                          updatePropertyAvailability(item.id, e.target.value as AvailabilityStatus)
                        }
                        className="min-h-11 max-w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 text-xs"
                      >
                        {![AvailabilityStatus.AVAILABLE,AvailabilityStatus.ON_HOLD,AvailabilityStatus.LEASED,AvailabilityStatus.SOLD].includes(item.availabilityStatus) && <option value={item.availabilityStatus} disabled>{item.availabilityStatus}</option>}
                        <option value={AvailabilityStatus.AVAILABLE}>Available</option>
                        <option value={AvailabilityStatus.ON_HOLD}>On Hold</option>
                        <option value={AvailabilityStatus.LEASED}>Leased</option>
                        <option value={AvailabilityStatus.SOLD}>Sold</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => setRoute("my-listings")}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] text-xs font-medium"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Manage</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Enquiries Received */}
          <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20]">
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-3 sm:px-5 sm:py-4 border-b border-[#ECE9E3] dark:border-[#252C32]">
              <div>
                <h3 className="text-sm font-semibold">Enquiries Received</h3>
                <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                  Qualified client and broker requests on your properties
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRoute('enquiries')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#B84514] dark:text-[#F48A5D] hover:underline whitespace-nowrap shrink-0"
              >
                <span>View All</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {roleEnquiries.length === 0 ? (
              <div className="p-6 text-center text-sm text-[#646D72] dark:text-[#9AA3A8]">
                No recorded enquiries received yet.
              </div>
            ) : (
              <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32]">
                {roleEnquiries.slice(0, 5).map((enq) => (
                  <div key={enq.id} className="px-3 py-3 sm:px-5 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[#202629] dark:text-[#F5F5F2] truncate">
                        {enq.projectName}
                      </span>
                      <span className="text-xs font-medium text-[#B84514] dark:text-[#F48A5D] whitespace-nowrap shrink-0">
                        {enq.status}
                      </span>
                    </div>
                    <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                      {enq.kind} · From {enq.requesterRole}
                      {enq.preferredDate ? ` · Requested ${enq.preferredDate}` : ''}
                    </div>
                    <p className="text-xs text-[#444D52] dark:text-[#B4BDC2] line-clamp-2">
                      {enq.message}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    );
  }

  const canApprove = canApprovePublish(activeAccount.role);
  const lastSyncMeta = adminSummary?.masterSheetSync;
  const lastSyncSummary = (lastSyncMeta?.lastSyncSummary || null) as Record<string, unknown> | null;
  const handleRunDryRun = async () => {
    setDryRunLoading(true);
    try { await runMasterSheetDryRun(); } finally { setDryRunLoading(false); }
  };

  const handleReconfirmAction = async (
    id: string,
    action: 'publish' | 'reverification' | 'closed' | 'archive',
    availabilityStatus?: AvailabilityStatus
  ) => {
    setReconfirmBusyId(id);
    await reconfirmSourceMissingProperty(id, { action, availabilityStatus });
    setReconfirmBusyId(null);
  };

  // External portals return above. Never render the management dashboard for a guest.
  if (authHydrating && roleCategory === 'guest') {
    return (
      <div role="status" aria-live="polite" className="rounded-xl border border-[#E6E3DD] bg-white p-6 text-sm text-[#646D72] dark:border-[#272E34] dark:bg-[#171C20] dark:text-[#9AA3A8]">
        Verifying your TLC session…
      </div>
    );
  }
  if (roleCategory !== 'admin' || activeAccount.status !== 'Active') return <p role="status" className="p-4 text-sm">An active staff account is required.</p>;
  return (
    <div className="space-y-3 sm:space-y-4">
      <header className="flex items-center justify-between gap-3">
        <div><p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">{activeAccount.role}</p><h1 className="text-xl sm:text-2xl font-bold tracking-tight">Business overview</h1></div>
        {canSubmitUpload(activeAccount.role, activeAccount.status) && <button type="button" onClick={() => setRoute('upload')} className="min-h-11 shrink-0 rounded-lg bg-[#E96932] text-[#121619] px-3 text-xs font-semibold inline-flex items-center gap-1"><Plus size={16}/> Add property</button>}
      </header>
      <nav aria-label="Admin dashboard sections" className="flex flex-wrap gap-1.5 border-b border-[#E6E3DD] dark:border-[#272E34] pb-2">
        {([
          ['overview','Overview'], ['actions','Daily actions'], ['review','Review'],
          ...(superAdmin ? [['revenue','Revenue'],['analytics','Analytics'],['legacy','Legacy archive']] as const : [])
        ] as const).map(([section,label]) => <button key={section} type="button" aria-pressed={selectedAdminSection===section}
          onClick={() => { setEditingIncomplete(null); setAdminSection(section); }} className={'min-h-11 rounded-lg px-3 text-xs font-semibold '+(selectedAdminSection===section?'bg-[#202629] text-white dark:bg-[#F5F5F2] dark:text-[#121619]':'text-[#646D72] dark:text-[#B4BDC2] hover:bg-[#F4F2EE] dark:hover:bg-[#252C32]')}>{label}</button>)}
      </nav>
      {selectedAdminSection === 'overview' && <AdminBusinessOverview summary={adminSummary} inventoryError={inventoryLoadError}
        canPost={canSubmitUpload(activeAccount.role,activeAccount.status)} canApprove={canApprove} canManageUsers={canManageAccounts(activeAccount.role)}
        onRoute={setRoute} onReview={() => setAdminSection('review')} onActions={() => setAdminSection('actions')} onRefresh={refreshAdminSummary} />}
      {selectedAdminSection === 'actions' && <OperationalDashboard sessionProvider={operationalSessionProvider}
        onOpenAction={category => setRoute(category === 'verification' ? 'reverification' : category === 'receivable' ? 'pipeline' : category === 'negotiation' ? 'crm' : 'enquiries')} />}
      {superAdmin && selectedAdminSection === 'revenue' && <AdminRevenuePanel key={activeAccount.id} onOpenLedger={() => setRoute('pipeline')} />}
      {superAdmin && selectedAdminSection === 'legacy' && <>
      <p className="rounded-lg border border-amber-300 bg-amber-50 dark:bg-[#2D2412] p-3 text-xs text-amber-900 dark:text-amber-200">Historical Sheet records and recovery tools. Bulk synchronization writes remain disabled; dry-run review does not publish properties.</p>
      {/* Master Sheet Synchronization & Dry-Run Preview Control */}
      <section id="admin-sync" className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3.5 sm:p-5 scroll-mt-24 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[#ECE9E3] dark:border-[#252C32]">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Database className="w-4 h-4 text-[#E96932]" />
              <h3 className="text-sm font-semibold">
                Authorized TLC Master Sheet Synchronization (HE5-0)
              </h3>
            </div>
            <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
              Last Sync:{' '}
              <strong className="text-[#202629] dark:text-[#F5F5F2]">
                {lastSyncMeta?.lastSyncAt
                  ? new Date(lastSyncMeta.lastSyncAt).toLocaleString('en-IN', {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })
                  : 'Inventory not yet committed'}
              </strong>{' '}
              · Status:{' '}
              <strong className="text-[#202629] dark:text-[#F5F5F2]">
                {lastSyncMeta?.lastSyncStatus || 'Ready for Dry-Run'}
              </strong>
              {lastSyncMeta?.lastSyncActor ? ` · By ${lastSyncMeta.lastSyncActor}` : ''}
            </p>
            {lastSyncSummary && (
              <p className="text-[11px] font-mono-num text-[#646D72] dark:text-[#9AA3A8]">
                Last Import Summary: {String(lastSyncSummary.propertiesUpserted ?? 0)} properties (
                {String(lastSyncSummary.verifiedProperties ?? 0)} verified ·{' '}
                {String(lastSyncSummary.reverificationProperties ?? 0)} reverification) ·{' '}
                {String(lastSyncSummary.approvedWhatsAppPublished ?? 0)} WhatsApp listings published pending confirmation ·{' '}
                {String(lastSyncSummary.pendingPublication ?? 0)} pending publication ·{' '}
                {String(lastSyncSummary.incompleteCount ?? 0)} incomplete ·{' '}
                {String(lastSyncSummary.duplicateCount ?? 0)} duplicates ·{' '}
                {String(lastSyncSummary.projectsUpserted ?? 0)} projects ·{' '}
                {String(lastSyncSummary.brokersUpserted ?? 0)} brokers
              </p>
            )}
          </div>

          {canApprove && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={dryRunLoading}
                onClick={() => void handleRunDryRun()}
                className="inline-flex min-h-11 items-center gap-1.5 px-3.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] hover:bg-[#EFECE6] dark:hover:bg-[#20272C] text-xs font-semibold disabled:opacity-60"
              >
                <Eye className="w-3.5 h-3.5 text-[#E96932]" />
                <span>{dryRunLoading ? 'Scanning Sheet...' : 'Dry-Run Preview'}</span>
              </button>

            </div>
          )}
        </div>

        {dryRunPreview && (
          <div className="space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
              <span>
                Dry-Run Snapshot (No DB changes committed) · Previewed{' '}
                {new Date(dryRunPreview.previewedAt).toLocaleString('en-IN')}
              </span>
              <span className="font-mono-num">
                Projects: {dryRunPreview.projectsSummary.total} (
                {dryRunPreview.projectsSummary.commercial} Commercial ·{' '}
                {dryRunPreview.projectsSummary.residential} Residential) · Brokers:{' '}
                {dryRunPreview.brokersCount}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              {[
                ['Eligible to Import', dryRunPreview.summary.eligibleCount, 'text-[#202629] dark:text-[#F5F5F2]'],
                ['Verified Eligible', dryRunPreview.summary.verifiedEligibleCount, 'text-[#15803D] dark:text-[#4ADE80]'],
                ['Reverification Req.', dryRunPreview.summary.reverificationRequiredCount, 'text-[#B45309] dark:text-[#FBBF24]'],
                ['Duplicates Skipped', dryRunPreview.summary.duplicateCount, 'text-[#646D72] dark:text-[#9AA3A8]'],
                ['Incomplete Flagged', dryRunPreview.summary.incompleteCount, 'text-[#DC2626] dark:text-[#F87171]'],
                ['Closed Excluded', dryRunPreview.summary.closedExcludedCount, 'text-[#646D72] dark:text-[#9AA3A8]'],
              ].map(([label, val, cls]) => (
                <div
                  key={label as string}
                  className="rounded-lg border border-[#ECE9E3] dark:border-[#252C32] bg-[#FAF9F6] dark:bg-[#121619] p-3"
                >
                  <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">{label}</div>
                  <div className={`mt-1 text-lg font-bold font-mono-num ${cls as string}`}>{val}</div>
                </div>
              ))}
            </div>

            {dryRunPreview.tabBreakdown.length > 0 && (
              <ResponsiveDataList
                items={dryRunPreview.tabBreakdown}
                keyExtractor={(t) => t.sheetTitle}
                renderMobileCard={(t) => (
                  <div className="rounded-xl border border-[#ECE9E3] dark:border-[#252C32] bg-[#F8F7F4] dark:bg-[#121619] p-3 space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#202629] dark:text-[#F5F5F2]">{t.sheetTitle}</span>
                      <span className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">{t.portfolio}</span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 pt-1 border-t border-[#ECE9E3] dark:border-[#252C32] font-mono-num text-[11px]">
                      <div>Rows: <span className="font-semibold">{t.totalRows}</span></div>
                      <div>Eligible: <span className="font-semibold">{t.eligible}</span></div>
                      <div className="text-[#15803D] dark:text-[#4ADE80]">Verified: {t.verified}</div>
                      <div className="text-[#B45309] dark:text-[#FBBF24]">Reverify: {t.unverified}</div>
                      <div>Dup: {t.duplicate}</div>
                      <div className="text-[#DC2626] dark:text-[#F87171]">Incomp: {t.incomplete}</div>
                    </div>
                  </div>
                )}
                columns={[
                  { key: 'sheetTitle', header: 'Sheet Tab', render: (t) => <span className="font-medium">{t.sheetTitle}</span> },
                  { key: 'portfolio', header: 'Portfolio', render: (t) => <span>{t.portfolio}</span> },
                  { key: 'totalRows', header: 'Rows', align: 'right', render: (t) => <span className="font-mono-num">{t.totalRows}</span> },
                  { key: 'eligible', header: 'Eligible', align: 'right', render: (t) => <span className="font-mono-num font-semibold">{t.eligible}</span> },
                  { key: 'verified', header: 'Verified', align: 'right', render: (t) => <span className="font-mono-num text-[#15803D] dark:text-[#4ADE80]">{t.verified}</span> },
                  { key: 'unverified', header: 'Reverify', align: 'right', render: (t) => <span className="font-mono-num text-[#B45309] dark:text-[#FBBF24]">{t.unverified}</span> },
                  { key: 'duplicate', header: 'Dup', align: 'right', render: (t) => <span className="font-mono-num">{t.duplicate}</span> },
                  { key: 'incomplete', header: 'Incomp.', align: 'right', render: (t) => <span className="font-mono-num text-[#DC2626] dark:text-[#F87171]">{t.incomplete}</span> },
                  { key: 'closed', header: 'Closed', align: 'right', render: (t) => <span className="font-mono-num">{t.closed}</span> },
                ]}
              />
            )}
          </div>
        )}
      </section>

      {/* Read-Only Inventory Reconciliation Status (Super Admin Only) */}
      <SuperAdminReconciliationCard
        enabled={activeAccount.role === UserRole.SUPER_ADMIN}
        accountKey={`${activeAccount.id}:${activeAccount.role}`}
      />

      {/* Source-Missing Properties Admin Review (Absent from Latest Master Sheet) */}
      {canApprove && (
        <section
          id="source-missing-review"
          className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3.5 sm:p-5 scroll-mt-24 space-y-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[#ECE9E3] dark:border-[#252C32]">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-[#B45309] dark:text-[#FBBF24]" />
                <h3 className="text-sm font-semibold">
                  Absent from Master Sheet — Admin Review ({sourceMissingProperties.length})
                </h3>
              </div>
              <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                Historical listings absent from the latest eligible Master Sheet snapshot are held here off public &amp; broker views without deletion. Reconfirm live availability, return to reverification, or mark sold/leased/withdrawn.
              </p>
            </div>
          </div>

          {sourceMissingProperties.length === 0 ? (
            <div className="py-4 text-center text-xs text-[#15803D] dark:text-[#4ADE80]">
              All historical listings match the latest Master Sheet lifecycle state.
            </div>
          ) : (
            <ResponsiveDataList
              items={sourceMissingProperties}
              keyExtractor={(prop) => prop.id}
              renderMobileCard={(prop) => {
                const isBusy = reconfirmBusyId === prop.id;
                const chosenClosedStatus =
                  closedStatusByProp[prop.id] || AvailabilityStatus.WITHDRAWN;
                return (
                  <div className="rounded-xl border border-[#ECE9E3] dark:border-[#252C32] bg-[#F8F7F4] dark:bg-[#121619] p-3 space-y-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-num font-semibold text-[#202629] dark:text-[#F5F5F2]">
                        {prop.propertyCode}
                      </span>
                      <span className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">{prop.tab}</span>
                    </div>
                    <div>
                      <button
                        type="button"
                        onClick={() => onOpenProperty(prop)}
                        className="font-medium text-left hover:text-[#E96932]"
                      >
                        {prop.projectName}
                      </button>
                      <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                        {prop.location} · {formatNumber(prop.carpetAreaSqFt)} sq.ft ·{' '}
                        {formatIndianCurrency(primaryAmountForProperty(prop))}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                      <span>{prop.availabilityStatus} · {prop.verificationStatus}</span>
                      <span className="font-mono-num">{prop.sourceRef || 'Master Sheet'}</span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 pt-1">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleReconfirmAction(prop.id, 'publish', AvailabilityStatus.AVAILABLE)}
                        className="min-h-11 px-2.5 rounded-lg bg-[#16A34A] text-white text-[11px] font-semibold disabled:opacity-50"
                      >
                        {isBusy ? 'Saving...' : 'Reconfirm & Publish'}
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleReconfirmAction(prop.id, 'reverification', AvailabilityStatus.NOT_CONFIRMED)}
                        className="min-h-11 px-2.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-[11px] font-medium hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] disabled:opacity-50"
                      >
                        Move to Reverification
                      </button>
                      <select
                        aria-label={`Closed status for ${prop.propertyCode}`}
                        value={chosenClosedStatus}
                        disabled={isBusy}
                        onChange={(e) => setClosedStatusByProp((prev) => ({ ...prev, [prop.id]: e.target.value as AvailabilityStatus }))}
                        className="min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-2 text-[11px]"
                      >
                        <option value={AvailabilityStatus.WITHDRAWN}>Withdrawn</option>
                        <option value={AvailabilityStatus.SOLD}>Sold</option>
                        <option value={AvailabilityStatus.LEASED}>Leased</option>
                        <option value={AvailabilityStatus.NOT_AVAILABLE}>Not Available</option>
                      </select>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleReconfirmAction(prop.id, 'closed', chosenClosedStatus)}
                        className="min-h-11 px-2.5 rounded-lg bg-[#202629] dark:bg-[#F5F5F2] text-white dark:text-[#121619] text-[11px] font-semibold disabled:opacity-50"
                      >
                        Mark Closed
                      </button>
                    </div>
                  </div>
                );
              }}
              columns={[
                {
                  key: 'code',
                  header: 'Code & Tab',
                  render: (prop) => (
                    <>
                      <div className="font-mono-num font-semibold text-[#202629] dark:text-[#F5F5F2]">{prop.propertyCode}</div>
                      <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">{prop.tab}</div>
                    </>
                  ),
                },
                {
                  key: 'project',
                  header: 'Project & Location',
                  render: (prop) => (
                    <>
                      <button type="button" onClick={() => onOpenProperty(prop)} className="font-medium text-left hover:text-[#E96932]">
                        {prop.projectName}
                      </button>
                      <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                        {prop.location} · {formatNumber(prop.carpetAreaSqFt)} sq.ft · {formatIndianCurrency(primaryAmountForProperty(prop))}
                      </div>
                    </>
                  ),
                },
                {
                  key: 'source',
                  header: 'Source Ref',
                  render: (prop) => (
                    <div className="font-mono-num text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                      <div>{prop.sourceRef || 'Master Sheet'}</div>
                      {prop.sourceMissingDetectedAt && <div>Detected {prop.sourceMissingDetectedAt.slice(0, 10)}</div>}
                    </div>
                  ),
                },
                {
                  key: 'availability',
                  header: 'Last Availability',
                  render: (prop) => (
                    <>
                      <div className="font-medium">{prop.availabilityStatus}</div>
                      <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">{prop.verificationStatus}</div>
                    </>
                  ),
                },
                {
                  key: 'actions',
                  header: 'Reconfirm Lifecycle',
                  align: 'right',
                  render: (prop) => {
                    const isBusy = reconfirmBusyId === prop.id;
                    const chosenClosedStatus = closedStatusByProp[prop.id] || AvailabilityStatus.WITHDRAWN;
                    return (
                      <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleReconfirmAction(prop.id, 'publish', AvailabilityStatus.AVAILABLE)}
                          className="min-h-11 px-2.5 rounded-lg bg-[#16A34A] text-white text-[11px] font-semibold disabled:opacity-50"
                        >
                          {isBusy ? 'Saving...' : 'Reconfirm & Publish'}
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleReconfirmAction(prop.id, 'reverification', AvailabilityStatus.NOT_CONFIRMED)}
                          className="min-h-11 px-2.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-[11px] font-medium hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] disabled:opacity-50"
                        >
                          Move to Reverification
                        </button>
                        <select
                          aria-label={`Closed status for ${prop.propertyCode}`}
                          value={chosenClosedStatus}
                          disabled={isBusy}
                          onChange={(e) => setClosedStatusByProp((prev) => ({ ...prev, [prop.id]: e.target.value as AvailabilityStatus }))}
                          className="rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2 py-1 text-[11px]"
                        >
                          <option value={AvailabilityStatus.WITHDRAWN}>Withdrawn</option>
                          <option value={AvailabilityStatus.SOLD}>Sold</option>
                          <option value={AvailabilityStatus.LEASED}>Leased</option>
                          <option value={AvailabilityStatus.NOT_AVAILABLE}>Not Available</option>
                        </select>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleReconfirmAction(prop.id, 'closed', chosenClosedStatus)}
                          className="min-h-11 px-2.5 rounded-lg bg-[#202629] dark:bg-[#F5F5F2] text-white dark:text-[#121619] text-[11px] font-semibold disabled:opacity-50"
                        >
                          Mark Closed
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleReconfirmAction(prop.id, 'archive')}
                          className="min-h-11 px-2.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-[11px] text-[#DC2626] hover:bg-[#FEF2F2] dark:hover:bg-[#2B1618] disabled:opacity-50"
                        >
                          Archive
                        </button>
                      </div>
                    );
                  },
                },
              ]}
            />
          )}
        </section>
      )}

      {/* Incomplete Inventory Recovery Queue & Duplicate Exclusion Log (Admin Only) */}
      {canApprove && (
        <section
          id="incomplete-inventory-recovery"
          className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3.5 sm:p-5 scroll-mt-24 space-y-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[#ECE9E3] dark:border-[#252C32]">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <FileWarning className="w-4 h-4 text-[#B45309] dark:text-[#FBBF24]" />
                <h3 className="text-sm font-semibold">
                  Incomplete Inventory Recovery Queue ({incompleteInventory.length})
                </h3>
              </div>
              <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                Master Sheet property rows missing mandatory specifications are held here instead of entering live or reverification inventory. Complete missing fields to revalidate or dismiss.
                {incompleteResolvedCount > 0 ? ` · ${incompleteResolvedCount} resolved.` : ''}
              </p>
            </div>

            {duplicateExclusions.length > 0 && (
              <button
                type="button"
                onClick={() => setShowDuplicatesLog((v) => !v)}
                aria-expanded={showDuplicatesLog}
                className="px-3 py-1.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-medium hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
              >
                {showDuplicatesLog
                  ? 'Hide Duplicate Log'
                  : `View Duplicate Exclusions (${duplicateExclusions.length})`}
              </button>
            )}
          </div>

          {showDuplicatesLog && duplicateExclusions.length > 0 && (
            <div className="rounded-lg border border-[#ECE9E3] dark:border-[#252C32] bg-[#FAF9F6] dark:bg-[#121619] p-3.5 space-y-2 text-xs">
              <div className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                Excluded Duplicate Master Sheet Rows ({duplicateExclusions.length})
              </div>
              <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32]">
                {duplicateExclusions.map((dup) => (
                  <div key={`${dup.sheetTitle}-${dup.rowIndex}`} className="py-2 flex flex-wrap justify-between gap-2">
                    <div>
                      <span className="font-mono-num font-semibold">{dup.propertyCode}</span> ·{' '}
                      <span>{dup.projectName}</span>
                      <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                        {dup.sourceRef} · {dup.details}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {incompleteInventory.length === 0 ? (
            <div className="py-5 text-center text-xs text-[#15803D] dark:text-[#4ADE80]">
              All Master Sheet inventory records meet minimum field completeness requirements.
            </div>
          ) : (
            <ResponsiveDataList
              items={incompleteInventory}
              keyExtractor={(rec) => rec.tempId}
              renderMobileCard={(rec) => (
                <div className="rounded-xl border border-[#ECE9E3] dark:border-[#252C32] bg-[#F8F7F4] dark:bg-[#121619] p-3 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-num font-semibold text-[#202629] dark:text-[#F5F5F2]">
                      {rec.propertyCode}
                    </span>
                    <span className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">{rec.tab}</span>
                  </div>
                  <div>
                    <div className="font-medium">{rec.projectName || '— Missing Project —'}</div>
                    <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                      {rec.location || '— Missing Location —'} · {rec.sheetTitle} ({rec.sourceRef})
                    </div>
                  </div>
                  <div className="text-[11px] text-[#B91C1C] dark:text-[#FCA5A5] font-medium">
                    Missing: {rec.missingFields.join(', ')}
                  </div>
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => openIncompleteEditor(rec)}
                      className="flex-1 min-h-11 px-3 rounded-lg bg-[#202629] dark:bg-[#F5F5F2] text-white dark:text-[#121619] font-semibold"
                    >
                      Complete
                    </button>
                    <button
                      type="button"
                      onClick={() => void dismissIncompleteProperty(rec.tempId)}
                      className="min-h-11 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] hover:bg-[#FEF2F2] hover:text-[#DC2626] dark:hover:bg-[#2B1618]"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              )}
              columns={[
                {
                  key: 'code',
                  header: 'Code & Source',
                  render: (rec) => (
                    <>
                      <div className="font-mono-num font-semibold">{rec.propertyCode}</div>
                      <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">{rec.tab}</div>
                    </>
                  ),
                },
                {
                  key: 'sheet',
                  header: 'Sheet Tab / Row',
                  render: (rec) => (
                    <>
                      <div>{rec.sheetTitle}</div>
                      <div className="text-[11px] font-mono-num text-[#646D72] dark:text-[#9AA3A8]">{rec.sourceRef}</div>
                    </>
                  ),
                },
                {
                  key: 'project',
                  header: 'Project & Location',
                  render: (rec) => (
                    <>
                      <div className="font-medium">{rec.projectName || '— Missing Project —'}</div>
                      <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">{rec.location || '— Missing Location —'}</div>
                    </>
                  ),
                },
                {
                  key: 'missing',
                  header: 'Missing Parameters',
                  render: (rec) => <span className="text-[#B91C1C] dark:text-[#FCA5A5] font-medium">{rec.missingFields.join(', ')}</span>,
                },
                {
                  key: 'action',
                  header: 'Action',
                  align: 'right',
                  render: (rec) => (
                    <div className="inline-flex items-center gap-1.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openIncompleteEditor(rec)}
                        className="min-h-11 px-2.5 rounded-lg bg-[#202629] dark:bg-[#F5F5F2] text-white dark:text-[#121619] font-semibold"
                      >
                        Complete
                      </button>
                      <button
                        type="button"
                        onClick={() => void dismissIncompleteProperty(rec.tempId)}
                        className="min-h-11 px-2.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] hover:bg-[#FEF2F2] hover:text-[#DC2626] dark:hover:bg-[#2B1618]"
                      >
                        Dismiss
                      </button>
                    </div>
                  ),
                },
              ]}
            />
          )}
        </section>
      )}

      {/* Modal: Complete & Revalidate Incomplete Inventory Record */}
      {editingIncomplete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setEditingIncomplete(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-lg rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3.5 sm:p-5 scroll-mt-24 space-y-4">
            <div className="flex items-start justify-between gap-2 pb-3 border-b border-[#ECE9E3] dark:border-[#252C32]">
              <div>
                <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                  {editingIncomplete.sourceRef}
                </div>
                <h3 className="text-base font-bold">
                  Complete Incomplete Record · {editingIncomplete.propertyCode}
                </h3>
                <p className="text-xs text-[#B91C1C] dark:text-[#FCA5A5] mt-0.5">
                  Missing: {editingIncomplete.missingFields.join(', ')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingIncomplete(null)}
                aria-label="Close incomplete editor"
                className="p-1.5 rounded-lg hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">Property Code *</label>
                  <input
                    type="text"
                    value={incompleteForm.propertyCode}
                    onChange={(e) =>
                      setIncompleteForm((f) => ({ ...f, propertyCode: e.target.value }))
                    }
                    className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Project Name *</label>
                  <input
                    type="text"
                    value={incompleteForm.projectName}
                    onChange={(e) =>
                      setIncompleteForm((f) => ({ ...f, projectName: e.target.value }))
                    }
                    className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium mb-1">Pune Location *</label>
                  <input
                    type="text"
                    value={incompleteForm.location}
                    onChange={(e) =>
                      setIncompleteForm((f) => ({ ...f, location: e.target.value }))
                    }
                    className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Carpet Area (Sq.Ft) *</label>
                  <input
                    type="number"
                    min="0"
                    value={incompleteForm.carpetAreaSqFt}
                    onChange={(e) =>
                      setIncompleteForm((f) => ({ ...f, carpetAreaSqFt: e.target.value }))
                    }
                    className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Built-up Area (Sq.Ft)</label>
                  <input
                    type="number"
                    min="0"
                    value={incompleteForm.builtUpAreaSqFt}
                    onChange={(e) =>
                      setIncompleteForm((f) => ({ ...f, builtUpAreaSqFt: e.target.value }))
                    }
                    className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 font-mono-num"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium mb-1">
                    {isRentalTab(editingIncomplete.candidateProperty.tab)
                      ? 'Monthly Rent (₹) *'
                      : 'Asking Price (₹) *'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={incompleteForm.priceOrRent}
                    onChange={(e) =>
                      setIncompleteForm((f) => ({ ...f, priceOrRent: e.target.value }))
                    }
                    className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Furnishing</label>
                  <select
                    value={incompleteForm.furnishing}
                    onChange={(e) =>
                      setIncompleteForm((f) => ({
                        ...f,
                        furnishing: e.target.value as FurnishingType,
                      }))
                    }
                    className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
                  >
                    {Object.values(FurnishingType).map((ft) => (
                      <option key={ft} value={ft}>
                        {ft}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">Availability (for Live Publish)</label>
                  <select
                    value={incompleteForm.availabilityStatus}
                    onChange={(e) =>
                      setIncompleteForm((f) => ({
                        ...f,
                        availabilityStatus: e.target.value as AvailabilityStatus,
                      }))
                    }
                    className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
                  >
                    <option value={AvailabilityStatus.AVAILABLE}>Available</option>
                    <option value={AvailabilityStatus.UNDER_NEGOTIATION}>Under Negotiation</option>
                    <option value={AvailabilityStatus.ON_HOLD}>On Hold</option>
                    <option value={AvailabilityStatus.NOT_CONFIRMED}>Not Confirmed</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[#ECE9E3] dark:border-[#252C32]">
              <button
                type="button"
                disabled={incompleteSaving}
                onClick={() => setEditingIncomplete(null)}
                className="px-3.5 py-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={incompleteSaving}
                onClick={() => void handleSaveIncomplete('save_reverification')}
                className="px-3.5 py-2 rounded-lg bg-[#202629] dark:bg-[#F5F5F2] text-white dark:text-[#121619] text-xs font-semibold disabled:opacity-60"
              >
                Save to Reverification Queue
              </button>
              <button
                type="button"
                disabled={incompleteSaving}
                onClick={() => void handleSaveIncomplete('verify_and_publish')}
                className="px-3.5 py-2 rounded-lg bg-[#16A34A] text-white text-xs font-semibold disabled:opacity-60"
              >
                Verify &amp; Publish Live
              </button>
            </div>
          </div>
        </div>
      )}

      </>}
      {selectedAdminSection === 'review' && <>
      {/* Two Actionable Admin Panels */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 sm:gap-5">
        {/* Verification & Publication Queue */}
        <section id="admin-verification-queue" className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] min-w-0 scroll-mt-24">
          <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 sm:px-5 py-3 border-b border-[#ECE9E3] dark:border-[#252C32]">
            <div>
              <h3 className="text-sm font-semibold">Verification &amp; Publication Queue</h3>
              <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                Listings awaiting review before going live
              </p>
            </div>
            <button
              type="button"
              onClick={() => setRoute('reverification')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#B84514] dark:text-[#F48A5D] hover:underline whitespace-nowrap shrink-0"
            >
              <span>Open Queue</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {properties.length === 0 ? (
            <div className="p-6 text-center space-y-1.5">
              <AlertTriangle className="w-5 h-5 text-[#B45309] dark:text-[#FBBF24] mx-auto" />
              <p className="text-sm font-medium text-[#202629] dark:text-[#F5F5F2]">
                No property inventory imported yet
              </p>
              <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                Add a property or review the restricted recovery tools if you are the Super Admin.
              </p>
            </div>
          ) : pendingVerificationList.length === 0 ? (
            <div className="p-6 text-center space-y-1.5">
              <CheckCircle2 className="w-5 h-5 text-[#16A34A] mx-auto" />
              <p className="text-sm font-medium text-[#202629] dark:text-[#F5F5F2]">
                All {activeInventory.length} active listings are verified
              </p>
              <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                New submissions requiring approval will appear here.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32]">
              {pendingVerificationList.slice(0, 6).map((item) => (
                <div
                  key={item.id}
                  className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3"
                >
                  <button
                    type="button"
                    onClick={() => onOpenProperty(item)}
                    className="text-left min-w-0 flex-1"
                  >
                    <div className="text-sm font-semibold text-[#202629] dark:text-[#F5F5F2] truncate">
                      {item.propertyCode} · {item.projectName}
                    </div>
                    <div className="mt-0.5 text-xs text-[#646D72] dark:text-[#9AA3A8] truncate">
                      {item.location} · {formatNumber(item.carpetAreaSqFt)} sq.ft · {formatPrice(item)}
                    </div>
                  </button>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => startUploadProperty(item)}
                      className="min-h-11 px-2.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-medium hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
                    >
                      Review
                    </button>
                    {canApprove && (
                      <button
                        type="button"
                        onClick={() => reviewPropertySubmission(item.id, 'Approved')}
                        className="min-h-11 px-2.5 rounded-lg bg-[#202629] dark:bg-[#F5F5F2] text-white dark:text-[#121619] text-xs font-semibold hover:opacity-90"
                      >
                        Approve
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Recent Enquiries Across Roles */}
        <section id="admin-recent-enquiries" className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] min-w-0 scroll-mt-24">
          <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 sm:px-5 py-3 border-b border-[#ECE9E3] dark:border-[#252C32]">
            <div>
              <h3 className="text-sm font-semibold">Recent Enquiries</h3>
              <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                Incoming client visits and broker deal requests
              </p>
            </div>
            <button
              type="button"
              onClick={() => setRoute('enquiries')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#B84514] dark:text-[#F48A5D] hover:underline whitespace-nowrap shrink-0"
            >
              <span>All Enquiries</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {enquiries.length === 0 ? (
            <div className="p-6 text-center space-y-1.5">
              <MessageSquare className="w-5 h-5 text-[#646D72] dark:text-[#9AA3A8] mx-auto" />
              <p className="text-sm font-medium text-[#202629] dark:text-[#F5F5F2]">
                No enquiries logged yet
              </p>
              <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                Client site visits and broker co-brokerage enquiries will appear here once submitted.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32]">
              {enquiries.slice(0, 6).map((enq) => (
                <div key={enq.id} className="px-5 py-3.5 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[#202629] dark:text-[#F5F5F2] truncate">
                      {enq.requesterName} · {enq.projectName}
                    </span>
                    <span className="text-xs font-medium text-[#B84514] dark:text-[#F48A5D] whitespace-nowrap shrink-0">
                      {enq.status}
                    </span>
                  </div>
                  <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                    {enq.requesterRole} · {enq.kind} · {enq.location}
                    {enq.preferredDate ? ` · ${enq.preferredDate}` : ''}
                  </div>
                  <p className="text-xs text-[#444D52] dark:text-[#B4BDC2] line-clamp-1">
                    {enq.message}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <BetaIntakeAndFeedbackPanel
        activeRole={activeAccount.role}
        activeStatus={activeAccount.status}
        onPostProperty={() => setRoute('upload')}
        onImportWhatsApp={() => setRoute('upload')}
      />

      </>}
      {superAdmin && selectedAdminSection === 'analytics' && <VisitorAnalytics enquiryChannels={{
        total: enquiries.length,
        publicShare: enquiries.filter(e => e.submissionChannel === 'Public Share Link').length,
        portal: enquiries.filter(e => e.submissionChannel === 'Authenticated Portal').length,
        unknown: enquiries.filter(e => e.submissionChannel !== 'Public Share Link' && e.submissionChannel !== 'Authenticated Portal').length,
        brokerAttributed: enquiries.filter(e => Boolean(e.referringBrokerId)).length,
        serverTotal: adminSummary?.stats.enquiriesTotal,
      }} />}
    </div>
  );
};
