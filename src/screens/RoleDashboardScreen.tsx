import { VisitorAnalytics } from '../components/VisitorAnalytics';
import { ResponsiveDataList } from '../components/ResponsiveDataList';
import { SuperAdminReconciliationCard } from '../components/SuperAdminReconciliationCard';
import { OperationalDashboard } from '../components/OperationalDashboard';
import { BetaIntakeAndFeedbackPanel } from '../components/BetaIntakeAndFeedbackPanel';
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
  FurnishingType,
  PropertyItem,
  UserRole,
  VerificationStatus,
} from '../types/tlc';
import { IncompleteInventoryRecord } from '../lib/apiClient';
import { useTlcStore } from '../store/useTlcStore';
import { isPublicDiscoveryRow } from '../utils/publicPropertySearch';
import { uniqueShortlistInventory } from '../utils/publicShortlist';
import { comparisonSelection } from '../utils/propertyComparison';
import {
  canApprovePublish,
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
    sourceMissingProperties,
    reconfirmSourceMissingProperty,
    incompleteInventory,
    duplicateExclusions,
    incompleteResolvedCount,
    completeIncompleteProperty,
    dismissIncompleteProperty,
    dryRunPreview,
    runMasterSheetDryRun,
    syncMasterSheetFromServer,
    setRoute,
    startUploadProperty,
    reviewPropertySubmission,
    updatePropertyAvailability,
    toggleShortlist,
    inventoryLoadError,
    refreshLiveWorkspace,
  } = useTlcStore();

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
  const [devClaims, setDevClaims] = useState<Array<{ id: string; projectId: string; projectName: string; type: 'Claim' | 'Correction'; status: string; note: string; createdAt: string }>>([]);
  const [claimProjectId, setClaimProjectId] = useState('');
  const [claimType, setClaimType] = useState<'Claim' | 'Correction'>('Claim');
  const [claimNote, setClaimNote] = useState('');
  const [claimBusy, setClaimBusy] = useState(false);
  const [devMonetization, setDevMonetization] = useState<{ freeLeadThreshold: number; uniqueLeadsUsed: number; freeLeadsRemaining: number; planLabel: string } | null>(null);

  const devAssociatedProjects = useMemo(() => {
    if (!activeAccount || activeAccount.role !== UserRole.DEVELOPER) return [];
    return projects.filter((proj) => {
      const p = proj as { submittedById?: string; authorizedAccountIds?: string[] };
      return p.submittedById === activeAccount.id || (Array.isArray(p.authorizedAccountIds) && p.authorizedAccountIds.includes(activeAccount.id));
    });
  }, [projects, activeAccount]);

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
    tlcApi.getDeveloperProjectContacts(selectedDevProjectId).then((res) => {
      if (cancelled) return;
      if (res.ok && res.data) {
        setDevPocs(res.data.contacts);
        setDevPocRevision(res.data.revision);
        setDevPocSoldOut(res.data.soldOutTlcRouting);
      } else if (res.message) {
        setDevPocMessage(res.message);
      }
      setDevPocBusy(false);
    });
    return () => {
      cancelled = true;
    };
  }, [activeAccount?.role, selectedDevProjectId]);

  useEffect(() => {
    if (activeAccount?.role !== UserRole.DEVELOPER) return;
    let cancelled = false;
    tlcApi.listDeveloperClaims().then((res) => {
      if (!cancelled && res.ok && res.data) {
        setDevClaims(res.data.claims);
      }
    });
    tlcApi.getDeveloperMonetizationStatus().then((res) => {
      if (!cancelled && res.ok && res.data) {
        setDevMonetization(res.data);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activeAccount?.role]);

  const [profileName, setProfileName] = useState(activeAccount?.name || '');
  const [profilePhone, setProfilePhone] = useState(activeAccount?.phone || '');
  const [profileCompany, setProfileCompany] = useState(activeAccount?.company || '');
  const [profileRera, setProfileRera] = useState(activeAccount?.reraNumber || '');
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileMsg, setProfileMsg] = useState<string | null>(null);
  const [brokerProfileId, setBrokerProfileId] = useState<string | null>(null);
  const [brokerVerificationStatus, setBrokerVerificationStatus] = useState<string>('Pending Verification');
  const [brokerLocations, setBrokerLocations] = useState('');

  useEffect(() => {
    if (!activeAccount) return;
    setProfileName(activeAccount.name || '');
    setProfilePhone(activeAccount.phone || '');
    setProfileCompany(activeAccount.company || '');
    setProfileRera(activeAccount.reraNumber || '');
  }, [activeAccount]);

  useEffect(() => {
    if (activeAccount?.role !== UserRole.BROKER) return;
    let cancelled = false;
    tlcApi.getBrokers().then((res) => {
      if (cancelled || !res.ok || !res.data?.items?.length) return;
      const own = res.data.items.find((b) => b.claimedByAccountId === activeAccount.id) ?? res.data.items[0];
      if (own) {
        setBrokerProfileId(own.id);
        setBrokerVerificationStatus(own.verificationStatus || 'Pending Verification');
        setBrokerLocations((own.workingLocations || []).join(', '));
        if (own.reraNumber) setProfileRera(own.reraNumber);
        if (own.company) setProfileCompany(own.company);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activeAccount?.role, activeAccount?.id]);

  const [dryRunLoading, setDryRunLoading] = useState(false);
  const [syncLoading, setSyncLoading] = useState(false);
  const [confirmCommitOpen, setConfirmCommitOpen] = useState(false);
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
    return (
      <div className="space-y-3 sm:space-y-6">
        <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3 sm:p-5 space-y-3">
          <div>
            <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
              Broker Workspace · {activeAccount.company || 'Channel Partner'}
              {activeAccount.reraNumber ? ` · RERA ${activeAccount.reraNumber}` : ''}
            </div>
            <h2 className="mt-1 text-2xl font-bold tracking-tight text-[#202629] dark:text-[#F5F5F2]">
              Welcome, {activeAccount.name}
            </h2>
            <p className="mt-1 text-sm text-[#646D72] dark:text-[#9AA3A8]">Find commercial spaces, share client-ready listings, post properties and manage your client requirements in one workspace.</p>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
            <button
              type="button"
              onClick={() => setRoute('tlc-connect')}
              className="inline-flex min-h-11 items-center justify-center gap-1.5 px-3 sm:px-4 py-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <Users className="w-3.5 h-3.5 text-[#E96932]" />
              <span>TLC Connect</span>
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

        <div aria-label="Broker quick actions" className="grid grid-cols-2 gap-2 sm:grid-cols-4">{[{label:"Explore inventory",route:"explore",Icon:Compass},{label:"Client requirements",route:"tlc-connect",Icon:Users},{label:"My listings",route:"my-listings",Icon:Building2},{label:"Lead management",route:"enquiries",Icon:MessageSquare}].map(({label,route,Icon})=><button key={label} type="button" onClick={()=>setRoute(route as Parameters<typeof setRoute>[0])} className="flex min-h-12 items-center gap-2 rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] px-2.5 py-2 text-left text-xs font-semibold"><Icon className="h-4 w-4 shrink-0 text-[#E96932]"/>{label}</button>)}</div>
        {ownListingSummaryStatus==='error' && <div role="status" className="rounded-lg border p-3 text-xs">Your posted listings could not be loaded.<button type="button" onClick={()=>void refreshOwnListingSummaries?.()} className="ml-2 min-h-11 px-2 font-semibold text-[#B84514]">Retry</button></div>}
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
            <p className="mt-1 text-sm text-[#646D72] dark:text-[#9AA3A8]">Post your commercial properties, update availability and follow the enquiries on your listings. TLC reviews submissions before publication.</p>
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

  // ADMIN DASHBOARD — 13 Live Operational Metrics
  const openEnquiriesCount =
    adminSummary?.stats.enquiriesOpen ?? enquiries.filter((e) => e.status !== 'Closed').length;
  const totalInventoryCount = adminSummary?.stats.propertiesTotal ?? properties.length;
  const publishedPropertiesCount =
    adminSummary?.stats.propertiesPublished ?? verifiedInventory.length;
  const verifiedUnpublishedCount =
    adminSummary?.stats.propertiesVerifiedUnpublished ?? 0;
  const reverificationCount =
    adminSummary?.stats.propertiesReverification ?? reverificationRequiredList.length;
  const incompleteInventoryCount =
    adminSummary?.stats.incompleteInventoryCount ?? incompleteInventory.length;
  const commercialProjectsCount =
    adminSummary?.stats.projectsCommercial ??
    (projectStats.commercial || projects.filter((p) => p.division === 'Commercial').length);
  const totalProjectsCount = commercialProjectsCount;
  const brokerDirectoryRecordsCount =
    adminSummary?.stats.brokersDirectoryTotal ?? brokerProfiles.length;
  const registeredBrokersCount =
    adminSummary?.stats.registeredBrokersCount ??
    accounts.filter((a) => a.role === UserRole.BROKER).length;
  const registeredOwnersCount =
    adminSummary?.stats.registeredOwnersCount ??
    accounts.filter((a) => a.role === UserRole.OWNER || a.role === UserRole.DEVELOPER).length;
  const registeredClientsCount =
    adminSummary?.stats.registeredClientsCount ??
    accounts.filter((a) => a.role === UserRole.CLIENT).length;

  const canApprove = canApprovePublish(activeAccount.role);
  const lastSyncMeta = adminSummary?.masterSheetSync;
  const lastSyncSummary = (lastSyncMeta?.lastSyncSummary || null) as Record<string, unknown> | null;
  const lastSuccessfulSyncDisplay = lastSyncMeta?.lastSyncAt
    ? new Date(lastSyncMeta.lastSyncAt).toLocaleString('en-IN', {
        dateStyle: 'medium',
        timeStyle: 'short',
      })
    : 'Not Yet Synced';

  const handleRunDryRun = async () => {
    setDryRunLoading(true);
    setConfirmCommitOpen(false);
    await runMasterSheetDryRun();
    setDryRunLoading(false);
  };

  const sourceMissingCount =
    adminSummary?.stats.propertiesSourceMissing ?? sourceMissingProperties.length;

  const handleCommitSync = async () => {
    setSyncLoading(true);
    setConfirmCommitOpen(false);
    await syncMasterSheetFromServer();
    setSyncLoading(false);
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

  return (
    <div className="space-y-3 sm:space-y-5">
      {(activeAccount.role === UserRole.OWNER ||
        activeAccount.role === UserRole.BROKER ||
        activeAccount.role === UserRole.DEVELOPER) && (
        <div className="rounded-xl border border-[#F5C2AA] bg-[#FFF8F4] px-4 py-3 text-xs text-[#202629] flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="font-bold text-[#B84514]">
              Welcome to TLC {activeAccount.role} Portal
            </span>
            <span className="text-[#444D52]">
              {' '}
              · Account Status: <strong>{activeAccount.status}</strong>
              {activeAccount.status !== 'Active'
                ? ' (Pending admin verification — you can prepare your profile and drafts now)'
                : activeAccount.role === UserRole.BROKER
                  ? ' (Verified direct publication enabled · Free until 100 verified brokers)'
                  : activeAccount.role === UserRole.DEVELOPER
                    ? ' (Free until 10,000 unique leads · Claim projects & manage POCs below)'
                    : ' (List commercial properties free · TLC manages enquiries)'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setRoute('settings')}
            className="text-xs font-semibold text-[#B84514] hover:underline"
          >
            Account &amp; Security →
          </button>
        </div>
      )}
      <div className="flex flex-wrap items-end justify-between gap-4 pb-4 border-b border-[#E6E3DD] dark:border-[#272E34]">
        <div>
          <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
            Admin Console · {activeAccount.role}
          </div>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-[#202629] dark:text-[#F5F5F2]">
            Operations Overview
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setRoute('settings')}
            className="inline-flex min-h-11 items-center gap-1.5 px-4 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <Users className="w-3.5 h-3.5 text-[#E96932]" />
            <span>Manage Users</span>
          </button>
          <button
            type="button"
            onClick={() => setRoute('upload')}
            className="inline-flex min-h-11 items-center gap-1.5 px-4 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Verification &amp; Publish</span>
          </button>
        </div>
      </div>

      {/* Direct Admin Module Shortcuts */}
      <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3.5 sm:p-5">
        <h3 className="text-sm font-semibold mb-3">Quick management actions</h3>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          {(
            [
              ['explore', 'Inventory', Compass],
              ['projects', 'Projects & Media', Building2],
              ['upload', 'Verify & Publish', ShieldCheck],
              ['enquiries', 'Enquiries', MessageSquare],
              ['settings', 'Users & Roles', Users],
              ['saved', 'Shortlists', Bookmark],
            ] as const
          ).map(([targetRoute, label, Icon]) => (
            <button
              key={targetRoute}
              type="button"
              onClick={() => setRoute(targetRoute)}
              className="flex min-h-11 items-center gap-2 px-3 py-2 rounded-lg border border-[#E6E3DD] dark:border-[#272E34] hover:bg-[#F8F7F4] dark:hover:bg-[#20272C] text-xs font-medium text-left"
            >
              <Icon className="w-4 h-4 text-[#E96932] shrink-0" />
              <span className="min-w-0 break-words">{label}</span>
            </button>
          ))}
        </div>
      </section>
      <nav aria-label="Operations sections" className="flex flex-wrap gap-2">
        {[
          ['admin-sync', 'Master Sheet sync'],
          ...(canApprove ? [['source-missing-review', 'Missing listings'], ['incomplete-inventory-recovery', 'Incomplete inventory']] : []),
          ['admin-verification-queue', 'Verification queue'],
          ['admin-recent-enquiries', 'Recent enquiries'],
        ].map(([id, label]) => (
          <button key={id} type="button" onClick={() => document.getElementById(id)?.scrollIntoView({block:'start'})}
            className="min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 text-xs font-semibold hover:border-[#E96932] focus-visible:outline-2 focus-visible:outline-[#E96932]">{label}</button>
        ))}
      </nav>
      {inventoryLoadError && <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 dark:bg-[#2D2412] px-3 py-2 text-xs text-[#92400E] dark:text-[#FCD34D]">
        <span>Inventory refresh failed. Displayed figures may be out of date.</span>
        <button type="button" onClick={() => void refreshLiveWorkspace()} className="min-h-11 rounded-lg border border-current px-3 font-semibold">Retry refresh</button>
      </div>}
      {/* Operational KPI Grid (Inventory, Projects, Directory, Accounts, Sync) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2 sm:gap-3">
        {[
          {
            label: 'Total Inventory',
            value: totalInventoryCount,
            sub: `${totalProjectsCount} total projects`,
            action: () => setRoute('explore'),
          },
          {
            label: 'Published Properties',
            value: publishedPropertiesCount,
            sub: 'Confirmed & publicly live',
            action: () => setRoute('explore'),
          },
          {
            label: 'Verified Unpublished',
            value: verifiedUnpublishedCount,
            sub: 'Verified · hold / not public',
            action: () => setRoute('upload'),
          },
          {
            label: 'Reverification Required',
            value: reverificationCount,
            sub:
              sourceMissingCount > 0
                ? `${sourceMissingCount} absent from sheet review`
                : 'Hidden until reconfirmed',
            action: () => setRoute('reverification'),
          },
          {
            label: 'Incomplete Inventory',
            value: incompleteInventoryCount,
            sub: `${duplicateExclusions.length} duplicate(s) logged`,
            action: () => {
              const el = document.getElementById('incomplete-inventory-recovery');
              el?.scrollIntoView({ behavior: 'smooth' });
            },
          },
          {
            label: 'Commercial Projects',
            value: commercialProjectsCount,
            sub: 'Authorized Master Sheet',
            action: () => setRoute('projects'),
          },
          {
            label: 'Broker Directory Records',
            value: brokerDirectoryRecordsCount,
            sub: 'TLC CONNECT master directory',
            action: () => setRoute('tlc-connect'),
          },
          {
            label: 'Registered Brokers',
            value: registeredBrokersCount,
            sub: 'Website broker accounts',
            action: () => setRoute('settings'),
          },
          {
            label: 'Registered Owners',
            value: registeredOwnersCount,
            sub: 'Owners & Developers',
            action: () => setRoute('settings'),
          },
          {
            label: 'Registered Clients',
            value: registeredClientsCount,
            sub: 'Website client accounts',
            action: () => setRoute('settings'),
          },
          {
            label: 'Open Enquiries',
            value: openEnquiriesCount,
            sub: `${adminSummary?.stats.enquiriesTotal ?? enquiries.length} total recorded`,
            action: () => setRoute('enquiries'),
          },
        ].map((stat) => (
          <button
            key={stat.label}
            type="button"
            onClick={stat.action}
            className="min-w-0 text-left rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3 sm:p-4 hover:border-[#E96932]/50 transition-colors focus-visible:outline-2 focus-visible:outline-[#E96932]"
          >
            <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">{stat.label}</div>
            <div className="mt-1.5 text-2xl font-bold font-mono-num tabular-nums text-[#202629] dark:text-[#F5F5F2]">
              {stat.value}
            </div>
            <div className="mt-1 text-[11px] text-[#646D72] dark:text-[#9AA3A8] break-words">
              {stat.sub}
            </div>
          </button>
        ))}

        {/* Card 13: Last Successful Sync */}
        <div className="text-left rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3 sm:p-4 col-span-2 sm:col-span-3 lg:col-span-3 flex flex-col justify-between">
          <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Last Successful Sync</div>
          <div className="mt-1.5 text-sm sm:text-base font-bold text-[#202629] dark:text-[#F5F5F2] truncate">
            {lastSuccessfulSyncDisplay}
          </div>
          <div className="mt-1 text-[11px] text-[#646D72] dark:text-[#9AA3A8] truncate">
            {lastSyncMeta?.lastSyncStatus || 'Ready'}
            {lastSyncMeta?.lastSyncActor ? ` · ${lastSyncMeta.lastSyncActor}` : ''}
          </div>
        </div>
      </div>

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
                disabled={dryRunLoading || syncLoading}
                onClick={() => void handleRunDryRun()}
                className="inline-flex min-h-11 items-center gap-1.5 px-3.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] hover:bg-[#EFECE6] dark:hover:bg-[#20272C] text-xs font-semibold disabled:opacity-60"
              >
                <Eye className="w-3.5 h-3.5 text-[#E96932]" />
                <span>{dryRunLoading ? 'Scanning Sheet...' : 'Dry-Run Preview'}</span>
              </button>

              {!confirmCommitOpen ? (
                <button
                  type="button"
                  disabled={dryRunLoading || syncLoading}
                  onClick={() => setConfirmCommitOpen(true)}
                  className="inline-flex min-h-11 items-center gap-1.5 px-4 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncLoading ? 'animate-spin' : ''}`} />
                  <span>{syncLoading ? 'Syncing...' : 'Sync & Publish Approved'}</span>
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={syncLoading}
                    onClick={() => void handleCommitSync()}
                    className="px-3.5 py-2 rounded-lg bg-[#16A34A] text-white text-xs font-semibold hover:opacity-95"
                  >
                    Confirm Sync & Publish
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmCommitOpen(false)}
                    className="px-3 py-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs"
                  >
                    Cancel
                  </button>
                </div>
              )}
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
                Run Dry-Run Preview above to review Master Sheet inventory before importing records.
              </p>
            </div>
          ) : pendingVerificationList.length === 0 ? (
            <div className="p-6 text-center space-y-1.5">
              <CheckCircle2 className="w-5 h-5 text-[#16A34A] mx-auto" />
              <p className="text-sm font-medium text-[#202629] dark:text-[#F5F5F2]">
                All {activeInventory.length} active listings are verified
              </p>
              <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                New broker, owner, or unverified Master Sheet listings will appear here for approval.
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

      {activeAccount.role === UserRole.DEVELOPER && (
        <section className="rounded-xl border border-[#E6E3DD] bg-white p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#202629]">Developer Portal — My Projects & Enquiries</h2>
              <p className="text-xs text-[#646D72]">
                Manage verified commercial projects, multiple POCs, sourcing managers, and TLC-routed enquiries. Sold-out project leasing/resale enquiries route to TLC.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setRoute('projects')}
                className="min-h-10 rounded-lg bg-[#E8622A] px-3.5 text-xs font-semibold text-white hover:bg-[#D45520]"
              >
                My Projects
              </button>
              <button
                type="button"
                onClick={() => setRoute('enquiries')}
                className="min-h-10 rounded-lg border border-[#DCD8D0] px-3.5 text-xs font-semibold text-[#202629] hover:bg-[#F8F7F4]"
              >
                Project Enquiries ({enquiries.length})
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-lg border border-[#ECE9E3] bg-[#FBF9F5] p-3">
              <div className="text-[11px] text-[#646D72]">Associated Projects</div>
              <div className="text-lg font-bold text-[#202629]">{devAssociatedProjects.length}</div>
            </div>
            <div className="rounded-lg border border-[#ECE9E3] bg-[#FBF9F5] p-3">
              <div className="text-[11px] text-[#646D72]">Active Enquiries</div>
              <div className="text-lg font-bold text-[#202629]">{enquiries.length}</div>
            </div>
            <div className="rounded-lg border border-[#ECE9E3] bg-[#FBF9F5] p-3">
              <div className="text-[11px] text-[#646D72]">Claim &amp; Correction Requests</div>
              <div className="text-lg font-bold text-[#202629]">{devClaims.length}</div>
            </div>
            <div className="rounded-lg border border-[#ECE9E3] bg-[#FBF9F5] p-3">
              <div className="text-[11px] text-[#646D72]">Free Lead Quota</div>
              <div className="text-sm font-bold text-[#15803D]">
                {devMonetization ? `${devMonetization.freeLeadsRemaining.toLocaleString()} / ${devMonetization.freeLeadThreshold.toLocaleString()}` : '10,000 / 10,000'}
              </div>
              <div className="text-[10px] text-[#646D72]">Free until 10,000 unique leads</div>
            </div>
          </div>

          {devAssociatedProjects.length > 0 ? (
            <div className="divide-y divide-[#ECE9E3] rounded-lg border border-[#E6E3DD]">
              {devAssociatedProjects.slice(0, 6).map((proj) => (
                <div key={proj.id} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs">
                  <div>
                    <span className="font-semibold text-[#202629]">{proj.officialName}</span>
                    <span className="text-[#646D72]"> · {proj.locality}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${proj.developerStockStatus === 'Sold Out' ? 'bg-[#FFF1EB] text-[#B84514]' : 'bg-[#F0FDF4] text-[#15803D]'}`}>
                      {proj.developerStockStatus === 'Sold Out' ? 'Sold Out · TLC Routing' : proj.developerStockStatus || 'Active'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedDevProjectId(proj.id)}
                      className={`font-semibold hover:underline ${selectedDevProjectId === proj.id ? 'text-[#202629]' : 'text-[#B84514]'}`}
                    >
                      {selectedDevProjectId === proj.id ? 'Selected' : 'Manage POCs'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setRoute('projects')}
                      className="font-semibold text-[#646D72] hover:underline"
                    >
                      Directory →
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-[#646D72]">No verified developer-associated projects linked to this account yet. Submit a Project Claim below to associate your commercial projects.</p>
          )}

          <div className="border-t border-[#ECE9E3] pt-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wide text-[#202629]">Project POCs &amp; Sourcing Managers</h3>
              {devAssociatedProjects.length > 0 && (
                <select
                  aria-label="Select project for POC management"
                  value={selectedDevProjectId}
                  onChange={(e) => setSelectedDevProjectId(e.target.value)}
                  className="min-h-9 rounded-lg border border-[#DCD8D0] px-2.5 text-xs text-[#202629] bg-white"
                >
                  {devAssociatedProjects.map((proj) => (
                    <option key={proj.id} value={proj.id}>
                      {proj.officialName} ({proj.locality})
                    </option>
                  ))}
                </select>
              )}
            </div>

            {devPocSoldOut && (
              <div className="rounded-lg border border-[#F5C2AA] bg-[#FFF1EB] px-3 py-2 text-xs text-[#B84514]">
                This project is marked <strong>Sold Out</strong>. Leasing and resale enquiries route to TLC; Sourcing manager assignment is disabled.
              </div>
            )}
            {devPocMessage && (
              <div className="rounded-lg border border-[#DCD8D0] bg-[#F8F7F4] px-3 py-2 text-xs text-[#202629]">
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
              className="grid grid-cols-1 sm:grid-cols-5 gap-2"
            >
              <input
                type="text"
                placeholder="Contact Name *"
                value={pocName}
                onChange={(e) => setPocName(e.target.value)}
                className="min-h-10 rounded-lg border border-[#DCD8D0] px-3 text-xs text-[#202629]"
              />
              <select
                value={pocRole}
                onChange={(e) => setPocRole(e.target.value as 'Sourcing manager' | 'Sales' | 'Director')}
                className="min-h-10 rounded-lg border border-[#DCD8D0] px-2.5 text-xs text-[#202629] bg-white"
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
                className="min-h-10 rounded-lg border border-[#DCD8D0] px-3 text-xs text-[#202629]"
              />
              <input
                type="email"
                placeholder="Email (optional)"
                value={pocEmail}
                onChange={(e) => setPocEmail(e.target.value)}
                className="min-h-10 rounded-lg border border-[#DCD8D0] px-3 text-xs text-[#202629]"
              />
              <button
                type="submit"
                disabled={devPocBusy || !selectedDevProjectId}
                className="min-h-10 rounded-lg bg-[#E8622A] px-3 text-xs font-semibold text-white hover:bg-[#D45520] disabled:opacity-50"
              >
                {devPocBusy ? 'Saving...' : 'Add & Save POC'}
              </button>
            </form>

            {devPocs.length > 0 && (
              <div className="divide-y divide-[#ECE9E3] rounded-lg border border-[#E6E3DD]">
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
                          className="min-h-9 rounded border border-[#DCD8D0] px-2 text-xs bg-white"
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
                            className="rounded bg-[#E8622A] px-2.5 py-1 text-white font-semibold"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingPocId(null)}
                            className="rounded border border-[#DCD8D0] px-2.5 py-1 text-[#202629]"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-semibold text-[#202629]">{poc.name}</span>
                          <span className="text-[#646D72]"> · {poc.role} · {poc.phone}{poc.email ? ` · ${poc.email}` : ''}</span>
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
                            className="text-xs font-semibold text-[#202629] hover:underline"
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

          <div className="border-t border-[#ECE9E3] pt-4 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wide text-[#202629]">Project Claim &amp; Correction Requests</h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const targetProjectId = claimProjectId || projects[0]?.id;
                if (!targetProjectId || !claimNote.trim()) return;
                const proj = projects.find((p) => p.id === targetProjectId);
                setClaimBusy(true);
                const res = await tlcApi.createDeveloperClaim({
                  projectId: targetProjectId,
                  projectName: proj?.officialName,
                  type: claimType,
                  note: claimNote.trim(),
                });
                setClaimBusy(false);
                if (res.ok && res.data?.claim) {
                  setDevClaims((prev) => [res.data!.claim, ...prev]);
                  setClaimNote('');
                }
              }}
              className="grid grid-cols-1 sm:grid-cols-4 gap-2"
            >
              <select
                value={claimProjectId || projects[0]?.id || ''}
                onChange={(e) => setClaimProjectId(e.target.value)}
                className="min-h-10 rounded-lg border border-[#DCD8D0] px-2.5 text-xs text-[#202629] bg-white"
              >
                {projects.slice(0, 50).map((proj) => (
                  <option key={proj.id} value={proj.id}>
                    {proj.officialName} ({proj.locality})
                  </option>
                ))}
              </select>
              <select
                value={claimType}
                onChange={(e) => setClaimType(e.target.value as 'Claim' | 'Correction')}
                className="min-h-10 rounded-lg border border-[#DCD8D0] px-2.5 text-xs text-[#202629] bg-white"
              >
                <option value="Claim">Claim Project Association</option>
                <option value="Correction">Request Data Correction</option>
              </select>
              <input
                type="text"
                placeholder="Verification or correction note *"
                value={claimNote}
                onChange={(e) => setClaimNote(e.target.value)}
                className="min-h-10 rounded-lg border border-[#DCD8D0] px-3 text-xs text-[#202629]"
              />
              <button
                type="submit"
                disabled={claimBusy}
                className="min-h-10 rounded-lg bg-[#E8622A] px-3 text-xs font-semibold text-white hover:bg-[#D45520] disabled:opacity-50"
              >
                {claimBusy ? 'Submitting...' : 'Submit Request'}
              </button>
            </form>
            {devClaims.length > 0 && (
              <div className="divide-y divide-[#ECE9E3] rounded-lg border border-[#E6E3DD]">
                {devClaims.slice(0, 5).map((claim) => (
                  <div key={claim.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs">
                    <div>
                      <span className="font-semibold text-[#202629]">{claim.projectName}</span>
                      <span className="text-[#646D72]"> · {claim.type} · {claim.note}</span>
                    </div>
                    <span className="rounded-full bg-[#FFF1EB] px-2 py-0.5 text-[11px] font-semibold text-[#B84514]">
                      {claim.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {activeAccount.role === UserRole.OWNER && (() => {
        const ownerProps = properties.filter((p) => p.submittedById === activeAccount.id);
        const ownerLive = ownerProps.filter((p) => p.approvalStatus === 'Approved' && p.verificationStatus === 'Verified').length;
        const ownerReturned = ownerProps.filter((p) => p.approvalStatus === 'Returned for Correction' || p.approvalStatus === 'Rejected').length;
        const ownerVisits = enquiries.filter((e) => e.kind === 'Site Visit').length;
        return (
          <section className="rounded-xl border border-[#E6E3DD] bg-white p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[#202629]">Owner Portal — My Properties & Availability</h2>
                <p className="text-xs text-[#646D72]">
                  Post commercial properties free, manage availability, photos &amp; approval status, track enquiries, and share on WhatsApp. Enquiries are managed centrally by TLC.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setRoute('upload')}
                  className="min-h-10 rounded-lg bg-[#E8622A] px-3.5 text-xs font-semibold text-white hover:bg-[#D45520]"
                >
                  List Property Free
                </button>
                <button
                  type="button"
                  onClick={() => setRoute('my-listings')}
                  className="min-h-10 rounded-lg border border-[#DCD8D0] px-3.5 text-xs font-semibold text-[#202629] hover:bg-[#F8F7F4]"
                >
                  My Properties ({ownerProps.length})
                </button>
                <button
                  type="button"
                  onClick={() => setRoute('enquiries')}
                  className="min-h-10 rounded-lg border border-[#DCD8D0] px-3.5 text-xs font-semibold text-[#202629] hover:bg-[#F8F7F4]"
                >
                  Enquiry &amp; Visit History ({enquiries.length})
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-lg border border-[#ECE9E3] bg-[#FBF9F5] p-3">
                <div className="text-[11px] text-[#646D72]">My Properties</div>
                <div className="text-lg font-bold text-[#202629]">{ownerProps.length}</div>
              </div>
              <div className="rounded-lg border border-[#ECE9E3] bg-[#FBF9F5] p-3">
                <div className="text-[11px] text-[#646D72]">Approved &amp; Live</div>
                <div className="text-lg font-bold text-[#15803D]">{ownerLive}</div>
              </div>
              <div className="rounded-lg border border-[#ECE9E3] bg-[#FBF9F5] p-3">
                <div className="text-[11px] text-[#646D72]">TLC Enquiries</div>
                <div className="text-lg font-bold text-[#202629]">{enquiries.length}</div>
              </div>
              <div className="rounded-lg border border-[#ECE9E3] bg-[#FBF9F5] p-3">
                <div className="text-[11px] text-[#646D72]">Site Visits Requested</div>
                <div className="text-lg font-bold text-[#202629]">{ownerVisits}</div>
              </div>
            </div>

            {ownerReturned > 0 && (
              <div className="rounded-lg border border-[#F5C2AA] bg-[#FFF1EB] px-3 py-2 text-xs text-[#B84514]">
                Notification: {ownerReturned} listing{ownerReturned === 1 ? '' : 's'} returned for correction. Open My Properties to review and resubmit.
              </div>
            )}

            {ownerProps.length > 0 && (
              <div className="divide-y divide-[#ECE9E3] rounded-lg border border-[#E6E3DD]">
                {ownerProps.slice(0, 5).map((item) => (
                  <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs">
                    <div>
                      <span className="font-semibold text-[#202629]">{item.projectName}</span>
                      <span className="text-[#646D72]"> · {item.location} · {item.approvalStatus} · {item.availabilityStatus}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => startUploadProperty(item)}
                        className="font-semibold text-[#B84514] hover:underline"
                      >
                        Edit &amp; Photos →
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setProfileBusy(true);
                setProfileMsg(null);
                const res = await tlcApi.updateMyProfile({
                  name: profileName,
                  phone: profilePhone,
                  company: profileCompany,
                });
                setProfileBusy(false);
                setProfileMsg(res.ok ? 'Owner profile saved.' : (res.message || 'Could not save profile.'));
              }}
              className="border-t border-[#ECE9E3] pt-4 space-y-2"
            >
              <h3 className="text-xs font-bold uppercase tracking-wide text-[#202629]">Owner Profile</h3>
              {profileMsg && <p className="text-xs text-[#15803D]">{profileMsg}</p>}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                <input
                  type="text"
                  placeholder="Full Name *"
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  className="min-h-10 rounded-lg border border-[#DCD8D0] px-3 text-xs text-[#202629]"
                />
                <input
                  type="tel"
                  placeholder="10-digit Mobile"
                  value={profilePhone}
                  onChange={(e) => setProfilePhone(e.target.value)}
                  className="min-h-10 rounded-lg border border-[#DCD8D0] px-3 text-xs text-[#202629]"
                />
                <input
                  type="text"
                  placeholder="Entity / Company (optional)"
                  value={profileCompany}
                  onChange={(e) => setProfileCompany(e.target.value)}
                  className="min-h-10 rounded-lg border border-[#DCD8D0] px-3 text-xs text-[#202629]"
                />
                <button
                  type="submit"
                  disabled={profileBusy}
                  className="min-h-10 rounded-lg bg-[#E8622A] px-3 text-xs font-semibold text-white hover:bg-[#D45520] disabled:opacity-50"
                >
                  {profileBusy ? 'Saving...' : 'Save Owner Profile'}
                </button>
              </div>
            </form>
          </section>
        );
      })()}

      {activeAccount.role === UserRole.BROKER && (() => {
        const brokerProps = ownListingSummaries.length > 0
          ? getListingsForAccount(ownListingSummaries, activeAccount.id, activeAccount.name)
          : properties.filter((p) => p.submittedById === activeAccount.id);
        const brokerLive = brokerProps.filter((p) => p.approvalStatus === 'Approved' && p.verificationStatus === 'Verified').length;
        const brokerActiveSlots = brokerProps.filter(
          (p) =>
            p.portfolio === 'Commercial' &&
            p.archiveStatus !== ArchiveStatus.ARCHIVED &&
            p.approvalStatus !== 'Draft' &&
            !['Sold', 'Leased', 'Not Available', 'Withdrawn'].includes(String(p.availabilityStatus)),
        ).length;
        const freeLimit = 10;
        const freeRemaining = Math.max(0, freeLimit - brokerActiveSlots);
        return (
          <section className="rounded-xl border border-[#E6E3DD] bg-white p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[#202629]">
                  Broker Network — {activeAccount.status === 'Active' ? 'Verified Direct Publication' : 'Pending Admin Approval'}
                </h2>
                <p className="text-xs text-[#646D72]">
                  Manage commercial inventory ({brokerActiveSlots}/{freeLimit} active free listings used), client requirements, verified matching, and WhatsApp sharing.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setRoute('upload')}
                  className="min-h-10 rounded-lg bg-[#E8622A] px-3.5 text-xs font-semibold text-white hover:bg-[#D45520]"
                >
                  {freeRemaining > 0 ? 'List Property Free' : 'Save Property Draft (10/10 Used)'}
                </button>
                <button
                  type="button"
                  onClick={() => setRoute('my-listings')}
                  className="min-h-10 rounded-lg border border-[#DCD8D0] px-3.5 text-xs font-semibold text-[#202629] hover:bg-[#F8F7F4]"
                >
                  My Inventory ({brokerProps.length})
                </button>
                <button
                  type="button"
                  onClick={() => setRoute('crm')}
                  className="min-h-10 rounded-lg border border-[#DCD8D0] px-3.5 text-xs font-semibold text-[#202629] hover:bg-[#F8F7F4]"
                >
                  My Clients &amp; Matching
                </button>
                <button
                  type="button"
                  onClick={() => setRoute('enquiries')}
                  className="min-h-10 rounded-lg border border-[#DCD8D0] px-3.5 text-xs font-semibold text-[#202629] hover:bg-[#F8F7F4]"
                >
                  My Enquiries ({enquiries.length})
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-lg border border-[#ECE9E3] bg-[#FBF9F5] p-3">
                <div className="text-[11px] text-[#646D72]">Free Active Quota</div>
                <div className="text-lg font-bold text-[#202629]">{brokerActiveSlots} / {freeLimit}</div>
                <div className="text-[10px] text-[#646D72]">{freeRemaining} free slots remaining</div>
              </div>
              <div className="rounded-lg border border-[#ECE9E3] bg-[#FBF9F5] p-3">
                <div className="text-[11px] text-[#646D72]">Published Direct</div>
                <div className="text-lg font-bold text-[#15803D]">{brokerLive}</div>
              </div>
              <div className="rounded-lg border border-[#ECE9E3] bg-[#FBF9F5] p-3">
                <div className="text-[11px] text-[#646D72]">Broker Enquiries</div>
                <div className="text-lg font-bold text-[#202629]">{enquiries.length}</div>
              </div>
              <div className="rounded-lg border border-[#ECE9E3] bg-[#FBF9F5] p-3">
                <div className="text-[11px] text-[#646D72]">Verification Status</div>
                <div className="text-xs font-bold text-[#B84514]">{brokerVerificationStatus}</div>
                <div className="text-[10px] text-[#646D72]">Joint deals 50:50 net split</div>
              </div>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setProfileBusy(true);
                setProfileMsg(null);
                const locations = brokerLocations
                  .split(',')
                  .map((s) => s.trim())
                  .filter(Boolean);
                const payload = {
                  name: profileName.trim() || activeAccount.name,
                  phone: profilePhone.trim() || undefined,
                  company: profileCompany.trim() || undefined,
                  reraNumber: profileRera.trim() || undefined,
                  workingLocations: locations,
                };
                const res = brokerProfileId
                  ? await tlcApi.updateBroker(brokerProfileId, payload)
                  : await tlcApi.createBroker(payload);
                await tlcApi.updateMyProfile({
                  name: payload.name,
                  phone: payload.phone,
                  company: payload.company,
                  reraNumber: payload.reraNumber,
                });
                setProfileBusy(false);
                if (res.ok && res.data?.profile) {
                  setBrokerProfileId(res.data.profile.id);
                  setBrokerVerificationStatus(res.data.profile.verificationStatus || 'Pending Verification');
                  setProfileMsg('Broker profile saved.');
                } else {
                  setProfileMsg(res.message || 'Could not save broker profile.');
                }
              }}
              className="border-t border-[#ECE9E3] pt-4 space-y-2"
            >
              <h3 className="text-xs font-bold uppercase tracking-wide text-[#202629]">Broker Profile &amp; RERA Details</h3>
              {profileMsg && <p className="text-xs text-[#15803D]">{profileMsg}</p>}
              <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                <input
                  type="text"
                  placeholder="Broker Name *"
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  className="min-h-10 rounded-lg border border-[#DCD8D0] px-3 text-xs text-[#202629]"
                />
                <input
                  type="text"
                  placeholder="Firm / Company"
                  value={profileCompany}
                  onChange={(e) => setProfileCompany(e.target.value)}
                  className="min-h-10 rounded-lg border border-[#DCD8D0] px-3 text-xs text-[#202629]"
                />
                <input
                  type="text"
                  placeholder="MahaRERA Number"
                  value={profileRera}
                  onChange={(e) => setProfileRera(e.target.value)}
                  className="min-h-10 rounded-lg border border-[#DCD8D0] px-3 text-xs text-[#202629]"
                />
                <input
                  type="text"
                  placeholder="Working Locations (comma-separated)"
                  value={brokerLocations}
                  onChange={(e) => setBrokerLocations(e.target.value)}
                  className="min-h-10 rounded-lg border border-[#DCD8D0] px-3 text-xs text-[#202629]"
                />
                <button
                  type="submit"
                  disabled={profileBusy}
                  className="min-h-10 rounded-lg bg-[#E8622A] px-3 text-xs font-semibold text-white hover:bg-[#D45520] disabled:opacity-50"
                >
                  {profileBusy ? 'Saving...' : 'Save Broker Profile'}
                </button>
              </div>
            </form>
          </section>
        );
      })()}

      <BetaIntakeAndFeedbackPanel
        activeRole={activeAccount.role}
        activeStatus={activeAccount.status}
        onPostProperty={() => setRoute('upload')}
        onImportWhatsApp={() => setRoute('upload')}
      />

      <OperationalDashboard sessionProvider={operationalSessionProvider} />
      {activeAccount.role===UserRole.SUPER_ADMIN && <VisitorAnalytics enquiryChannels={{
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
