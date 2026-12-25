import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  ClipboardList,
  Edit3,
  FileSpreadsheet,
  GitMerge,
  Handshake,
  Lock,
  Phone,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  ArchiveStatus,
  AvailabilityStatus,
  VerificationStatus,
  StandardTransactionType,
  BrokerAccessStatus,
  BrokerDirectorySheet,
  BrokerProfile,
  BrokerRequirement,
  BrokerSegment,
  BrokerVerificationStatus,
  InventoryTab,
  PropertyItem,
  UserRole,
} from '../types/tlc';
import { useTlcStore } from '../store/useTlcStore';
import {
  canAccessTlcConnect,
  canManageBrokerNetwork,
} from '../utils/permissions';
import {
  canBrokerContactDirectly,
  detectDuplicateBrokerPairs,
  getBrokerDirectCallUrl,
  getBrokerDirectWhatsAppUrl,
  getTlcDeskIntroWhatsAppUrl,
  normalizeIndianPhone,
  parseBrokerDirectoryCsv,
  SUPPORTED_BROKER_SEGMENTS,
} from '../utils/brokerNetwork';
import {
  AUTHORIZED_MASTER_SHEET_ID,
  isConfirmedAvailableProperty,
  TLC_WHATSAPP_NUMBER,
} from '../utils/masterSheetSync';
import {
  formatIndianCurrency,
  formatNumber,
  formatRateValue,
  isClosedOrArchived,
  isRentalTab,
  primaryAmountForProperty,
  resolveStandardTransactionType,
} from '../utils/calculations';
import { WhatsAppIcon } from '../components/WhatsAppIcon';
import {
  BrokerProfileFormModal,
  ClaimBrokerProfileModal,
  PostRequirementModal,
  ShareRequirementWhatsAppModal,
} from '../components/BrokerNetworkModals';
import { BrokerCollaborationHub } from '../components/BrokerCollaborationHub';
import { BrokerDeveloperHubTab } from '../components/BrokerDeveloperHubTab';
import { DeveloperPartnerPortalPanel } from '../components/DeveloperPartnerPortalPanel';
import { tlcApi } from '../lib/apiClient';
import type { DirectoryProject } from '../types/tlc';

interface TlcConnectScreenProps {
  onOpenProperty: (property: PropertyItem) => void;
  onShareProperties: (list: PropertyItem[]) => void;
}

type ConnectTab = 'directory' | 'properties' | 'requirements' | 'collaborations' | 'developers' | 'admin';

const normalizeMatchText = (value: string) => value.trim().toLowerCase().replace(/\s+/g, ' ');

function isMatchInventory(property: PropertyItem): boolean {
  return property.portfolio === 'Commercial' && property.archiveStatus === ArchiveStatus.ACTIVE &&
    property.verificationStatus === VerificationStatus.VERIFIED && property.approvalStatus === 'Approved' &&
    property.availabilityStatus === AvailabilityStatus.AVAILABLE && !property.sourceMissingFromMasterSheet;
}

function fitsRecordedRange(value: number, min: number | null, max: number | null): boolean {
  if (!Number.isFinite(value) || value <= 0) return false;
  if ((min !== null && (!Number.isFinite(min) || min < 0)) || (max !== null && (!Number.isFinite(max) || max <= 0))) return false;
  return (min === null || value >= min) && (max === null || value <= max);
}

function matchesRequirement(property: PropertyItem, req: BrokerRequirement): boolean {
  if (!isMatchInventory(property) || req.status !== 'Active' || req.segment === 'Residential') return false;
  const tx = resolveStandardTransactionType(property.transactionType, property.tab);
  const expectedTx = req.transactionType === 'Pre-Leased' ? StandardTransactionType.PRE_LEASED_SALE : req.transactionType === 'Lease' ? StandardTransactionType.LEASE : StandardTransactionType.SALE;
  if (tx !== expectedTx) return false;
  const type = normalizeMatchText(req.propertyType);
  if (!type || ![property.propertyType, property.subType].some(value => normalizeMatchText(value || '') === type)) return false;
  if (!req.locations.length || !req.locations.some(location => normalizeMatchText(location) === normalizeMatchText(property.location))) return false;
  return fitsRecordedRange(property.carpetAreaSqFt, req.minAreaSqFt, req.maxAreaSqFt) &&
    fitsRecordedRange(primaryAmountForProperty(property), req.budgetMin, req.budgetMax);
}

export const TlcConnectScreen: React.FC<TlcConnectScreenProps> = (props) => {
  const { activeAccount, enquiries, setRoute } = useTlcStore();

  if (activeAccount.role === UserRole.DEVELOPER) {
    if (activeAccount.status === 'Suspended') {
      return (
        <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-8 text-center space-y-3">
          <AlertTriangle className="w-6 h-6 text-[#D97706] mx-auto" />
          <h2 className="text-base font-bold">TLC CONNECT — Account Suspended</h2>
          <p className="text-xs text-[#646D72] dark:text-[#9AA3A8] max-w-md mx-auto">
            Your Developer account access is currently suspended. Contact TLC Admin for assistance.
          </p>
        </div>
      );
    }
    return (
      <DeveloperTlcConnectView
        activeAccountId={activeAccount.id}
        accountStatus={activeAccount.status}
        enquiriesCount={enquiries.length}
        onOpenEnquiries={() => setRoute('enquiries')}
        onOpenMyProjects={() => setRoute('projects')}
      />
    );
  }

  return <BrokerAdminTlcConnectScreen {...props} />;
};

const BrokerAdminTlcConnectScreen: React.FC<TlcConnectScreenProps> = ({
  onOpenProperty,
  onShareProperties,
}) => {
  const {
    activeAccount,
    brokerProfiles,
    brokerRequirements,
    enquiries,
    properties,
    reviewBrokerClaim,
    updateBrokerGovernance,
    bulkImportBrokerProfiles,
    mergeDuplicateBrokers,
    deleteBrokerProfile,
    updateBrokerRequirementStatus,
    startUploadProperty,
    setRoute,
    notify,
    refreshLiveWorkspace,
  } = useTlcStore();

  const isAdmin = canManageBrokerNetwork(activeAccount.role);
  const canAccess = canAccessTlcConnect(activeAccount.role, activeAccount.status);

  const [activeTab, setActiveTab] = useState<ConnectTab>('properties');

  // Broker Directory filters & pagination
  const [brokerQuery, setBrokerQuery] = useState('');
  const [segmentFilter, setSegmentFilter] = useState<'All' | BrokerSegment>('All');
  const [directoryFilter, setDirectoryFilter] = useState<'All' | BrokerDirectorySheet>('All');
  const [locationFilter, setLocationFilter] = useState('All');
  const [projectFilter, setProjectFilter] = useState('All');
  const [specFilter, setSpecFilter] = useState('All');
  const [betaTierFilter, setBetaTierFilter] = useState<'All' | NonNullable<BrokerProfile['betaPriorityTier']>>('All');
  const [directoryPage, setDirectoryPage] = useState(1);
  const [adminPage, setAdminPage] = useState(1);
  const PAGE_SIZE = 50;

  // Available Properties filters
  const [propQuery, setPropQuery] = useState('');
  const [propReview, setPropReview] = useState<'Available' | 'Other'>('Available');
  const [propTx, setPropTx] = useState<'All' | 'Lease' | 'Sale' | 'Pre-Leased'>('All');
  const [propLocation, setPropLocation] = useState('All');

  // Active Requirements filters
  const [reqQuery, setReqQuery] = useState('');
  const [reqSegment, setReqSegment] = useState<'All' | BrokerSegment>('All');
  const [reqTx, setReqTx] = useState<'All' | 'Lease' | 'Sale' | 'Pre-Leased'>('All');
  const [reqLocation, setReqLocation] = useState('All');
  const [showClosedReqs, setShowClosedReqs] = useState(false);
  const [myRequirementsOnly, setMyRequirementsOnly] = useState(false);
  const [expandedRequirementId, setExpandedRequirementId] = useState<string | null>(null);

  // Modals & Admin Governance inputs
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [editingBroker, setEditingBroker] = useState<BrokerProfile | null>(null);
  const [claimingBroker, setClaimingBroker] = useState<BrokerProfile | null>(null);
  const [postReqModalOpen, setPostReqModalOpen] = useState(false);
  const [sharingRequirement, setSharingRequirement] = useState<BrokerRequirement | null>(null);
  const [rejectionReasons, setRejectionReasons] = useState<Record<string, string>>({});
  const [membershipModalBroker, setMembershipModalBroker] = useState<BrokerProfile | null>(null);
  const [membershipTierInput, setMembershipTierInput] = useState<'Free' | 'Basic' | 'Pro'>('Free');
  const [membershipDeltaInput, setMembershipDeltaInput] = useState('0');
  const [membershipReasonInput, setMembershipReasonInput] = useState('');
  const [membershipBusy, setMembershipBusy] = useState(false);
  const [membershipError, setMembershipError] = useState('');

  // Admin CSV Import file input refs
  const csvInputRef = useRef<HTMLInputElement | null>(null);
  const [csvImportSheet, setCsvImportSheet] = useState<BrokerDirectorySheet>('Commercial Brokers');

  if (!canAccess) {
    return (
      <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-8 text-center space-y-3">
        <AlertTriangle className="w-6 h-6 text-[#D97706] mx-auto" />
        <h2 className="text-base font-bold">TLC CONNECT — Registered Brokers, Developers &amp; Admins Only</h2>
        <p className="text-xs text-[#646D72] dark:text-[#9AA3A8] max-w-md mx-auto">
          {activeAccount.status === 'Suspended'
            ? 'Your account access is currently suspended. Contact TLC Admin for assistance.'
            : 'Sign in with an active Broker, Developer, or TLC Admin account to access TLC Connect.'}
        </p>
        <button
          type="button"
          onClick={() => setRoute('explore')}
          className="px-4 py-2 rounded-lg bg-[#E96932] text-[#121619] text-xs font-semibold"
        >
          Browse Verified Inventory
        </button>
      </div>
    );
  }

  // Own claimed broker profile (if any)
  const myBrokerProfile = useMemo(
    () => brokerProfiles.find((b) => b.claimedByAccountId === activeAccount.id) ?? null,
    [brokerProfiles, activeAccount.id]
  );

  // Directory visibility: admin records or the broker's own claimed profile.
  const visibleBrokers = useMemo(
    () =>
      isAdmin
        ? brokerProfiles
        : brokerProfiles.filter(
            (b) => b.claimedByAccountId === activeAccount.id
          ),
    [brokerProfiles, isAdmin, activeAccount.id]
  );

  // Segment counts for segment selector strip
  const segmentCounts = useMemo(() => {
    const counts: Record<string, number> = { All: visibleBrokers.length };
    for (const seg of SUPPORTED_BROKER_SEGMENTS) {
      counts[seg] = visibleBrokers.filter((b) => b.segments.includes(seg)).length;
    }
    return counts;
  }, [visibleBrokers]);

  const commercialDirectoryCount = useMemo(
    () => visibleBrokers.filter((b) => b.directorySheet === 'Commercial Brokers').length,
    [visibleBrokers]
  );
  const residentialDirectoryCount = useMemo(
    () => visibleBrokers.filter((b) => b.directorySheet === 'Residential Brokers').length,
    [visibleBrokers]
  );

  // Dynamic dropdown options derived strictly from actual broker records
  const brokerLocationOptions = useMemo(() => {
    const set = new Set<string>();
    for (const b of visibleBrokers) {
      for (const loc of b.workingLocations) set.add(loc);
    }
    return Array.from(set).sort();
  }, [visibleBrokers]);

  const brokerProjectOptions = useMemo(() => {
    const set = new Set<string>();
    for (const b of visibleBrokers) {
      for (const proj of b.associatedProjects) set.add(proj);
    }
    return Array.from(set).sort();
  }, [visibleBrokers]);

  const brokerSpecOptions = useMemo(() => {
    const set = new Set<string>();
    for (const b of visibleBrokers) {
      for (const sp of b.specializations) set.add(sp);
    }
    return Array.from(set).sort();
  }, [visibleBrokers]);

  const filteredBrokers = useMemo(() => {
    const q = brokerQuery.trim().toLowerCase();
    return visibleBrokers.filter((b) => {
      if (segmentFilter !== 'All' && !b.segments.includes(segmentFilter)) return false;
      if (directoryFilter !== 'All' && b.directorySheet !== directoryFilter) return false;
      if (betaTierFilter !== 'All' && b.betaPriorityTier !== betaTierFilter) return false;
      if (
        locationFilter !== 'All' &&
        !b.workingLocations.some((l) => l.toLowerCase() === locationFilter.toLowerCase())
      ) {
        return false;
      }
      if (
        projectFilter !== 'All' &&
        !b.associatedProjects.some((p) => p.toLowerCase() === projectFilter.toLowerCase())
      ) {
        return false;
      }
      if (
        specFilter !== 'All' &&
        !b.specializations.some((s) => s.toLowerCase() === specFilter.toLowerCase())
      ) {
        return false;
      }
      if (q) {
        const hay = [
          b.name,
          b.company,
          b.directorySheet,
          b.reraNumber || '',
          ...b.segments,
          ...b.workingLocations,
          ...b.specializations,
          ...b.associatedProjects,
          b.bio || '',
          ...(isAdmin ? [b.phone || ''] : []),
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    visibleBrokers,
    isAdmin,
    brokerQuery,
    segmentFilter,
    directoryFilter,
    locationFilter,
    projectFilter,
    specFilter,
    betaTierFilter,
  ]);

  // Available Properties section: confirmed available + broker-posted active available listings (never sold/leased/withdrawn)
  const availableConnectProperties = useMemo(
    () =>
      properties.filter((p) => {
        if (p.portfolio !== 'Commercial' || p.sourceMissingFromMasterSheet || p.archiveStatus === ArchiveStatus.ARCHIVED || isClosedOrArchived(p)) return false;
        if (isConfirmedAvailableProperty(p)) return true;
        // Also surface active broker-submitted listings (clearly marked Pending Review until Admin approves)
        if (
          p.submittedByRole === UserRole.BROKER &&
          (isAdmin || p.submittedById === activeAccount.id) &&
          p.approvalStatus !== 'Rejected' &&
          p.approvalStatus !== 'Returned for Correction'
        ) {
          return true;
        }
        return false;
      }),
    [properties, isAdmin, activeAccount.id]
  );
  const matchInventory = useMemo(() => availableConnectProperties.filter(isMatchInventory), [availableConnectProperties]);
  const otherInventory = availableConnectProperties.length - matchInventory.length;
  const commercialRequirements = useMemo(() => brokerRequirements.filter(r => r.segment !== 'Residential'), [brokerRequirements]);
  const ownReferralCount = myBrokerProfile ? new Set(enquiries.filter(e => e.referringBrokerId === myBrokerProfile.id).map(e => e.id)).size : null;

  const propLocationOptions = useMemo(() => {
    const set = new Set<string>();
    for (const p of availableConnectProperties) {
      if (p.location?.trim()) set.add(p.location.trim());
    }
    return Array.from(set).sort();
  }, [availableConnectProperties]);

  const filteredConnectProperties = useMemo(() => {
    const q = propQuery.trim().toLowerCase();
    return availableConnectProperties.filter((p) => {
      if (propReview === 'Available' ? !isMatchInventory(p) : isMatchInventory(p)) return false;
      if (propLocation !== 'All' && p.location !== propLocation) return false;
      if (propTx === 'Lease' && !isRentalTab(p.tab)) return false;
      if (propTx === 'Sale' && (isRentalTab(p.tab) || p.tab === InventoryTab.PRE_LEASED)) {
        return false;
      }
      if (propTx === 'Pre-Leased' && p.tab !== InventoryTab.PRE_LEASED) return false;
      if (q) {
        const hay = `${p.propertyCode} ${p.projectName} ${p.location} ${p.propertyType} ${p.furnishing}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [availableConnectProperties, propQuery, propReview, propTx, propLocation]);

  // Active Requirements section
  const activeReqCount = useMemo(
    () => commercialRequirements.filter((r) => r.status === 'Active').length,
    [commercialRequirements]
  );

  const reqLocationOptions = useMemo(() => {
    const set = new Set<string>();
    for (const r of commercialRequirements) {
      for (const loc of r.locations) set.add(loc);
    }
    return Array.from(set).sort();
  }, [commercialRequirements]);

  const filteredRequirements = useMemo(() => {
    const q = reqQuery.trim().toLowerCase();
    return commercialRequirements.filter((r) => {
      if (myRequirementsOnly && r.postedByAccountId !== activeAccount.id) return false;
      if (!showClosedReqs && r.status !== 'Active') return false;
      if (reqSegment !== 'All' && r.segment !== reqSegment) return false;
      if (reqTx !== 'All' && r.transactionType !== reqTx) return false;
      if (
        reqLocation !== 'All' &&
        !r.locations.some((l) => l.toLowerCase() === reqLocation.toLowerCase())
      ) {
        return false;
      }
      if (q) {
        const hay = [
          r.requirementCode,
          r.title,
          r.segment,
          r.propertyType,
          ...r.locations,
          ...r.preferredProjects,
          r.publicBrief,
          r.postedByName,
          r.postedByCompany || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [commercialRequirements, showClosedReqs, reqSegment, reqTx, reqLocation, reqQuery, myRequirementsOnly, activeAccount.id]);
  const matchingOptions = useMemo(() => {
    const requirement = commercialRequirements.find(r => r.id === expandedRequirementId);
    return requirement ? matchInventory.filter(p => matchesRequirement(p, requirement)) : [];
  }, [expandedRequirementId, commercialRequirements, matchInventory]);

  // Admin Governance queues
  const pendingReviewBrokers = useMemo(
    () =>
      brokerProfiles.filter(
        (b) =>
          b.claimStatus === 'Pending Review' || b.verificationStatus === 'Pending Verification'
      ),
    [brokerProfiles]
  );

  const duplicatePairs = useMemo(
    () => detectDuplicateBrokerPairs(brokerProfiles),
    [brokerProfiles]
  );

  const verifiedBrokerCount = useMemo(
    () =>
      brokerProfiles.filter(
        (b) => b.verificationStatus === 'Verified' && b.accessStatus === 'Active'
      ).length,
    [brokerProfiles]
  );

  const importedLiveCount = useMemo(
    () => brokerProfiles.filter((b) => b.dataSource === 'Master Sheet CSV Import').length,
    [brokerProfiles]
  );

  const totalDirectoryPages = Math.max(1, Math.ceil(filteredBrokers.length / PAGE_SIZE));
  const safeDirectoryPage = Math.min(directoryPage, totalDirectoryPages);
  const pagedBrokers = useMemo(
    () =>
      filteredBrokers.slice(
        (safeDirectoryPage - 1) * PAGE_SIZE,
        safeDirectoryPage * PAGE_SIZE
      ),
    [filteredBrokers, safeDirectoryPage]
  );

  const totalAdminPages = Math.max(1, Math.ceil(brokerProfiles.length / PAGE_SIZE));
  const safeAdminPage = Math.min(adminPage, totalAdminPages);
  const pagedAdminBrokers = useMemo(
    () =>
      brokerProfiles.slice(
        (safeAdminPage - 1) * PAGE_SIZE,
        safeAdminPage * PAGE_SIZE
      ),
    [brokerProfiles, safeAdminPage]
  );

  const resetBrokerFilters = () => {
    setBrokerQuery('');
    setSegmentFilter('All');
    setDirectoryFilter('All');
    setLocationFilter('All');
    setProjectFilter('All');
    setSpecFilter('All');
    setDirectoryPage(1);
  };

  const triggerCsvImport = (sheet: BrokerDirectorySheet) => {
    setCsvImportSheet(sheet);
    csvInputRef.current?.click();
  };

  const handleBrokerCsvFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const parsed = parseBrokerDirectoryCsv(text, csvImportSheet);
    if (parsed.length === 0) {
      notify(
        `No valid broker rows detected in ${file.name}. Ensure a Name column header is present.`,
        'warning'
      );
    } else {
      bulkImportBrokerProfiles(parsed, csvImportSheet);
    }
    e.target.value = '';
  };

  const buildRequirementPitchDeskUrl = (req: BrokerRequirement, property?: PropertyItem) => {
    const text = [
      `TLC CONNECT — Matching Option for ${req.requirementCode}`,
      `Requirement: ${req.title}`,
      `Locations: ${req.locations.join(', ')}`,
      ...(property ? [`Proposed option: ${property.propertyCode} · ${property.projectName} · ${property.location}`] : []),
      `Shared By: ${activeAccount.name}${activeAccount.company ? ` (${activeAccount.company})` : ''}`,
      '',
      'I have a matching property option to discuss confidentially via TLC Desk.',
    ].join('\n');
    return `https://wa.me/${TLC_WHATSAPP_NUMBER}?text=${encodeURIComponent(text)}`;
  };

  return (
    <div className="space-y-5">
      {/* Hidden CSV Input for Admin Master Sheet Broker Imports */}
      {isAdmin && (
        <input
          ref={csvInputRef}
          type="file"
          accept=".csv,text/csv"
          onChange={handleBrokerCsvFile}
          className="hidden"
        />
      )}

      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 pb-4 border-b border-[#E6E3DD] dark:border-[#272E34]">
        <div>
          <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
            TLC CONNECT · Commercial Broker Network
            {isAdmin ? ` · Master Sheet Directory (${AUTHORIZED_MASTER_SHEET_ID.slice(0, 8)}…)` : ''}
            {isAdmin && importedLiveCount > 0 ? ` + ${importedLiveCount} Imported CSV Record(s)` : ''}
          </div>
          <h2 className="mt-1 text-xl font-bold tracking-tight text-[#202629] dark:text-[#F5F5F2]">
            TLC CONNECT — Broker Network
          </h2>
          <p className="mt-0.5 text-xs text-[#646D72] dark:text-[#9AA3A8]">
            Explore inventory and requirements. TLC coordinates confidential broker introductions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isAdmin && (
            <button
              type="button"
              onClick={() => {
                setEditingBroker(myBrokerProfile);
                setProfileModalOpen(true);
              }}
              className="inline-flex min-h-11 items-center gap-1.5 px-3.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] text-xs font-semibold whitespace-nowrap shrink-0"
            >
              {myBrokerProfile ? (
                <>
                  <Edit3 className="w-3.5 h-3.5 text-[#E96932]" />
                  <span>My Broker Profile</span>
                </>
              ) : (
                <>
                  <UserPlus className="w-3.5 h-3.5 text-[#E96932]" />
                  <span>Create Broker Profile</span>
                </>
              )}
            </button>
          )}

          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                setEditingBroker(null);
                setProfileModalOpen(true);
              }}
              className="inline-flex min-h-11 items-center gap-1.5 px-3.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <UserPlus className="w-3.5 h-3.5 text-[#E96932]" />
              <span>Add Broker</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setPostReqModalOpen(true)}
            className="inline-flex min-h-11 items-center gap-1.5 px-3.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <ClipboardList className="w-3.5 h-3.5 text-[#E96932]" />
            <span>Post Requirement</span>
          </button>

          <button
            type="button"
            onClick={() => startUploadProperty(null)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Post Property</span>
          </button>
        </div>
      </div>

      {/* 4-Column Metric Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {isAdmin && (<button
          type="button"
          onClick={() => setActiveTab('directory')}
          className={`text-left rounded-xl border p-4 transition-colors ${
            activeTab === 'directory'
              ? 'border-[#E96932] bg-[#FFF1EB] dark:bg-[#2B201B]'
              : 'border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] hover:border-[#E96932]/50'
          }`}
        >
          <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Actual Broker Directory</div>
          <div className="mt-1 text-2xl font-bold font-mono-num tabular-nums text-[#202629] dark:text-[#F5F5F2]">
            {visibleBrokers.length}
          </div>
          <div className="mt-0.5 text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
            Commercial: {commercialDirectoryCount} · Residential: {residentialDirectoryCount}
          </div>
        </button>)}

        <button
          type="button"
          onClick={() => setActiveTab('properties')}
          className={`text-left rounded-xl border p-4 transition-colors ${
            activeTab === 'properties'
              ? 'border-[#E96932] bg-[#FFF1EB] dark:bg-[#2B201B]'
              : 'border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] hover:border-[#E96932]/50'
          }`}
        >
          <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Available Properties</div>
          <div className="mt-1 text-2xl font-bold font-mono-num tabular-nums text-[#15803D] dark:text-[#4ADE80]">
            {matchInventory.length}
          </div>
          <div className="mt-0.5 text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
            Approved & verified · {otherInventory} other status record(s)
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('requirements')}
          className={`text-left rounded-xl border p-4 transition-colors ${
            activeTab === 'requirements'
              ? 'border-[#E96932] bg-[#FFF1EB] dark:bg-[#2B201B]'
              : 'border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] hover:border-[#E96932]/50'
          }`}
        >
          <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Active Requirements</div>
          <div className="mt-1 text-2xl font-bold font-mono-num tabular-nums text-[#202629] dark:text-[#F5F5F2]">
            {activeReqCount}
          </div>
          <div className="mt-0.5 text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
            Client identity protected · WhatsApp shareable
          </div>
        </button>

        {isAdmin ? (
          <button
            type="button"
            onClick={() => setActiveTab('admin')}
            className={`text-left rounded-xl border p-4 transition-colors ${
              activeTab === 'admin'
                ? 'border-[#E96932] bg-[#FFF1EB] dark:bg-[#2B201B]'
                : 'border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] hover:border-[#E96932]/50'
            }`}
          >
            <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Verification &amp; Duplicates</div>
            <div className="mt-1 text-2xl font-bold font-mono-num tabular-nums text-[#B45309] dark:text-[#FBBF24]">
              {pendingReviewBrokers.length + duplicatePairs.length}
            </div>
            <div className="mt-0.5 text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
              {pendingReviewBrokers.length} pending · {duplicatePairs.length} duplicate pair(s)
            </div>
          </button>
        ) : (
          <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4">
            <div className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Verified Brokers</div>
            <div className="mt-1 text-2xl font-bold font-mono-num tabular-nums text-[#202629] dark:text-[#F5F5F2]">
              {verifiedBrokerCount}
            </div>
            <div className="mt-0.5 text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
              {myBrokerProfile
                ? `Your profile: ${myBrokerProfile.verificationStatus}`
                : 'Claim or create your profile'}
            </div>
          </div>
        )}
      </div>

      {!isAdmin && <div className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] p-3 text-xs"><strong>My recorded referred enquiries: {ownReferralCount === null ? 'Profile not linked' : ownReferralCount}</strong><p className="mt-1 text-[#646D72] dark:text-[#9AA3A8]">Only currently loaded enquiries with your linked broker ID are counted. No commission or permanent attribution guarantee is inferred.</p></div>}
      {/* Section Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#EFECE6] dark:bg-[#171C20] border border-[#E6E3DD] dark:border-[#272E34] overflow-x-auto">
        {isAdmin && (<button
          type="button"
          onClick={() => setActiveTab('directory')}
          aria-pressed={activeTab === 'directory'}
          className={`inline-flex min-h-11 items-center gap-1.5 px-3.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
            activeTab === 'directory'
              ? 'bg-white dark:bg-[#232A30] text-[#202629] dark:text-[#F5F5F2] shadow-xs'
              : 'text-[#646D72] dark:text-[#9AA3A8] hover:text-[#202629] dark:hover:text-[#F5F5F2]'
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          <span>Broker Directory ({visibleBrokers.length})</span>
        </button>)}

        <button
          type="button"
          onClick={() => setActiveTab('properties')}
          aria-pressed={activeTab === 'properties'}
          className={`inline-flex min-h-11 items-center gap-1.5 px-3.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
            activeTab === 'properties'
              ? 'bg-white dark:bg-[#232A30] text-[#202629] dark:text-[#F5F5F2] shadow-xs'
              : 'text-[#646D72] dark:text-[#9AA3A8] hover:text-[#202629] dark:hover:text-[#F5F5F2]'
          }`}
        >
          <Building2 className="w-3.5 h-3.5" />
          <span>Commercial Properties ({matchInventory.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('requirements')}
          aria-pressed={activeTab === 'requirements'}
          className={`inline-flex min-h-11 items-center gap-1.5 px-3.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
            activeTab === 'requirements'
              ? 'bg-white dark:bg-[#232A30] text-[#202629] dark:text-[#F5F5F2] shadow-xs'
              : 'text-[#646D72] dark:text-[#9AA3A8] hover:text-[#202629] dark:hover:text-[#F5F5F2]'
          }`}
        >
          <ClipboardList className="w-3.5 h-3.5" />
          <span>Active Requirements ({activeReqCount})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('collaborations')}
          aria-pressed={activeTab === 'collaborations'}
          className={`inline-flex min-h-11 items-center gap-1.5 px-3.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
            activeTab === 'collaborations'
              ? 'bg-white dark:bg-[#232A30] text-[#202629] dark:text-[#F5F5F2] shadow-xs'
              : 'text-[#646D72] dark:text-[#9AA3A8] hover:text-[#202629] dark:hover:text-[#F5F5F2]'
          }`}
        >
          <Handshake className="w-3.5 h-3.5" />
          <span>Collaborations & Disputes</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('developers')}
          aria-pressed={activeTab === 'developers'}
          className={`inline-flex min-h-11 items-center gap-1.5 px-3.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
            activeTab === 'developers'
              ? 'bg-white dark:bg-[#232A30] text-[#202629] dark:text-[#F5F5F2] shadow-xs'
              : 'text-[#646D72] dark:text-[#9AA3A8] hover:text-[#202629] dark:hover:text-[#F5F5F2]'
          }`}
        >
          <Building2 className="w-3.5 h-3.5" />
          <span>CP Offers & Developers</span>
        </button>

        {isAdmin && (
          <button
            type="button"
            onClick={() => setActiveTab('admin')}
            className={`inline-flex min-h-11 items-center gap-1.5 px-3.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              activeTab === 'admin'
                ? 'bg-white dark:bg-[#232A30] text-[#202629] dark:text-[#F5F5F2] shadow-xs'
                : 'text-[#646D72] dark:text-[#9AA3A8] hover:text-[#202629] dark:hover:text-[#F5F5F2]'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>
              Admin Governance
              {pendingReviewBrokers.length + duplicatePairs.length > 0
                ? ` (${pendingReviewBrokers.length + duplicatePairs.length})`
                : ''}
            </span>
          </button>
        )}
      </div>

      {/* ===================================================================== */}
      {/* TAB 1: BROKER DIRECTORY                                               */}
      {/* ===================================================================== */}
      {isAdmin && activeTab === 'directory' && (
        <div className="space-y-4">
          {/* Segment Categorization Bar */}
          <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {(['All', ...SUPPORTED_BROKER_SEGMENTS] as const).map((seg) => (
                  <button
                    key={seg}
                    type="button"
                    onClick={() => { setSegmentFilter(seg); setDirectoryPage(1); }}
                    aria-pressed={segmentFilter === seg}
                    className={`min-h-11 px-3 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                      segmentFilter === seg
                        ? 'bg-[#202629] text-white dark:bg-[#F5F5F2] dark:text-[#121619]'
                        : 'bg-[#F4F2EE] dark:bg-[#121619] text-[#525A5F] dark:text-[#9AA3A8] hover:text-[#202629] dark:hover:text-[#F5F5F2]'
                    }`}
                  >
                    {seg} ({segmentCounts[seg] ?? 0})
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={resetBrokerFilters}
                className="inline-flex min-h-11 items-center gap-1 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-medium text-[#646D72] hover:text-[#202629] dark:hover:text-[#F5F5F2] whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            </div>

            {/* Search & Filters: Name/Company, Directory Sheet, Location, Project, Specialization */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-2">
              <div className="relative lg:col-span-1">
                <Search className="w-4 h-4 text-[#737C82] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={brokerQuery}
                  onChange={(e) => { setBrokerQuery(e.target.value); setDirectoryPage(1); }}
                  aria-label="Search broker directory"
                  placeholder="Name, company, phone or project"
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 pl-9 pr-3 py-2 text-base sm:text-sm"
                />
              </div>

              <select
                aria-label="Filter by Master Sheet directory"
                value={directoryFilter}
                onChange={(e) => { setDirectoryFilter(e.target.value as 'All' | BrokerDirectorySheet); setDirectoryPage(1); }}
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-2.5 py-2 text-sm font-medium"
              >
                <option value="All">All Directories ({visibleBrokers.length})</option>
                <option value="Commercial Brokers">
                  Commercial Brokers ({commercialDirectoryCount})
                </option>
                <option value="Residential Brokers">
                  Residential Brokers ({residentialDirectoryCount})
                </option>
                <option value="Land & Multi-Segment">Land &amp; Multi-Segment</option>
              </select>

              <select
                aria-label="Filter by working location"
                value={locationFilter}
                onChange={(e) => { setLocationFilter(e.target.value); setDirectoryPage(1); }}
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-2.5 py-2 text-sm font-medium"
              >
                <option value="All">All Locations ({brokerLocationOptions.length})</option>
                {brokerLocationOptions.map((loc) => (
                  <option key={loc} value={loc}>
                    {loc}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by associated project"
                value={projectFilter}
                onChange={(e) => { setProjectFilter(e.target.value); setDirectoryPage(1); }}
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-2.5 py-2 text-sm font-medium"
              >
                <option value="All">All Projects ({brokerProjectOptions.length})</option>
                {brokerProjectOptions.map((proj) => (
                  <option key={proj} value={proj}>
                    {proj}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by property specialization"
                value={specFilter}
                onChange={(e) => { setSpecFilter(e.target.value); setDirectoryPage(1); }}
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-2.5 py-2 text-sm font-medium"
              >
                <option value="All">All Specializations ({brokerSpecOptions.length})</option>
                {brokerSpecOptions.map((sp) => (
                  <option key={sp} value={sp}>
                    {sp}
                  </option>
                ))}
              </select>

              {isAdmin && (
                <select
                  aria-label="Filter by beta onboarding priority tier"
                  value={betaTierFilter}
                  onChange={(e) => { setBetaTierFilter(e.target.value as 'All' | NonNullable<BrokerProfile['betaPriorityTier']>); setDirectoryPage(1); }}
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-2.5 py-2 text-sm font-medium"
                >
                  <option value="All">All Beta Tiers</option>
                  <option value="P1 - Commercial & Hybrid">P1 — Commercial &amp; Hybrid (Beta Priority)</option>
                  <option value="P2 - Residential">P2 — Residential</option>
                  <option value="P3 - Enrichment Queue">P3 — Enrichment Queue</option>
                </select>
              )}
            </div>
          </div>

          <div role="status" aria-live="polite" className="text-xs text-[#646D72] dark:text-[#9AA3A8]">{filteredBrokers.length} matching records of {visibleBrokers.length}</div>
          {/* Broker List */}
          <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] overflow-hidden">
            {filteredBrokers.length === 0 ? (
              <div className="p-8 text-center space-y-2.5">
                <p className="text-sm font-semibold text-[#202629] dark:text-[#F5F5F2]">
                  {segmentFilter === 'Residential' || directoryFilter === 'Residential Brokers'
                    ? '0 Residential Brokers in current directory'
                    : 'No matching actual broker records found'}
                </p>
                <p className="text-xs text-[#646D72] dark:text-[#9AA3A8] max-w-lg mx-auto">
                  {segmentFilter === 'Residential' || directoryFilter === 'Residential Brokers'
                    ? 'TLC CONNECT displays actual broker records only (no dummy profiles). Admins can import the Residential Brokers tab CSV from the authorized Master Sheet, or residential brokers can create their verified profile.'
                    : 'Broaden your search or reset segment, location, project, and specialization filters.'}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={resetBrokerFilters}
                    className="px-3.5 py-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-medium"
                  >
                    Clear Filters
                  </button>
                  {isAdmin ? (
                    <button
                      type="button"
                      onClick={() => triggerCsvImport('Residential Brokers')}
                      className="inline-flex min-h-11 items-center gap-1.5 px-3.5 rounded-lg bg-[#E96932] text-[#121619] text-xs font-semibold"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      <span>Import Residential Brokers CSV</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingBroker(null);
                        setProfileModalOpen(true);
                      }}
                      className="inline-flex min-h-11 items-center gap-1.5 px-3.5 rounded-lg bg-[#E96932] text-[#121619] text-xs font-semibold"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>Create Broker Profile</span>
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32]">
                {pagedBrokers.map((broker) => {
                  const directAllowed = canBrokerContactDirectly(broker);
                  const callUrl = getBrokerDirectCallUrl(broker);
                  const waUrl = getBrokerDirectWhatsAppUrl(broker, {
                    name: activeAccount.name,
                    company: activeAccount.company,
                  });
                  const deskUrl = getTlcDeskIntroWhatsAppUrl(broker, {
                    name: activeAccount.name,
                    company: activeAccount.company,
                  });
                  const isOwnProfile = broker.claimedByAccountId === activeAccount.id;
                  const canClaim =
                    !isAdmin &&
                    !broker.claimedByAccountId &&
                    broker.claimStatus !== 'Pending Review' &&
                    broker.verificationStatus === 'Unclaimed';

                  return (
                    <div
                      key={broker.id}
                      className="p-3 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 hover:bg-[#FAF9F6] dark:hover:bg-[#1B2126]"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        {/* Unboxed metadata line */}
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                          <span className="font-medium text-[#525A5F] dark:text-[#A5AEB4]">
                            {broker.directorySheet}
                          </span>
                          <span aria-hidden="true" className="text-[#C8C2B8]">·</span>
                          <span className="text-[#646D72] dark:text-[#9AA3A8]">
                            {broker.segments.join(' / ')}
                          </span>
                          <span aria-hidden="true" className="text-[#C8C2B8]">·</span>
                          <span
                            className={`font-semibold ${
                              broker.verificationStatus === 'Verified'
                                ? 'text-[#15803D] dark:text-[#4ADE80]'
                                : broker.verificationStatus === 'Suspended'
                                  ? 'text-[#DC2626] dark:text-[#F87171]'
                                  : 'text-[#B45309] dark:text-[#FBBF24]'
                            }`}
                          >
                            {broker.verificationStatus}
                          </span>
                          {broker.claimStatus === 'Pending Review' && (
                            <>
                              <span aria-hidden="true" className="text-[#C8C2B8]">·</span>
                              <span className="font-semibold text-[#E96932]">
                                Claim Pending Admin Verification
                              </span>
                            </>
                          )}
                          {broker.reraNumber && (
                            <>
                              <span aria-hidden="true" className="text-[#C8C2B8]">·</span>
                              <span className="font-mono-num text-[#646D72] dark:text-[#9AA3A8]">
                                RERA {broker.reraNumber}
                              </span>
                            </>
                          )}
                        </div>

                        {/* Broker Name & Company */}
                        <div className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2]">
                          {broker.name}
                          {broker.company ? (
                            <span className="font-medium text-[#525A5F] dark:text-[#B4BDC2]">
                              {' '}
                              · {broker.company}
                            </span>
                          ) : (
                            <span className="font-normal text-xs text-[#737C82] ml-1.5">
                              (Independent / Firm Not Listed)
                            </span>
                          )}
                        </div>

                        {/* Locations, Specializations & Associated Projects */}
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#646D72] dark:text-[#9AA3A8]">
                          <span>
                            <strong className="text-[#3C4449] dark:text-[#D1D7DB]">Locations:</strong>{' '}
                            {broker.workingLocations.length > 0
                              ? broker.workingLocations.join(', ')
                              : 'Not provided'}
                          </span>
                          {broker.specializations.length > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>
                                <strong className="text-[#3C4449] dark:text-[#D1D7DB]">
                                  Specialization:
                                </strong>{' '}
                                {broker.specializations.join(', ')}
                              </span>
                            </>
                          )}
                          {broker.associatedProjects.length > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>
                                <strong className="text-[#3C4449] dark:text-[#D1D7DB]">
                                  Projects:
                                </strong>{' '}
                                {broker.associatedProjects.join(', ')}
                              </span>
                            </>
                          )}
                        </div>

                        {broker.bio && (
                          <p className="text-xs text-[#525A5F] dark:text-[#A5AEB4]">
                            {broker.bio}
                          </p>
                        )}

                        <div className="text-[11px] text-[#737C82] dark:text-[#8E989E]">
                          Source: {broker.dataSource}
                          {!directAllowed && ' · Direct contact protected (TLC Desk intro only)'}
                        </div>
                      </div>

                      {/* Broker Communication & Claim/Edit Actions */}
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        {directAllowed && callUrl && waUrl ? (
                          <>
                            <a
                              href={callUrl}
                              className="inline-flex min-h-11 items-center gap-1.5 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] text-xs font-semibold whitespace-nowrap shrink-0"
                            >
                              <Phone className="w-3.5 h-3.5 text-[#E96932]" />
                              <span>Call</span>
                            </a>
                            <a
                              href={waUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`WhatsApp ${broker.name}`}
                              className="inline-flex min-h-11 items-center gap-1.5 px-3 rounded-lg bg-[#157A3D] hover:bg-[#116631] text-white text-xs font-semibold whitespace-nowrap shrink-0"
                            >
                              <WhatsAppIcon className="w-3.5 h-3.5" />
                              <span>WhatsApp</span>
                            </a>
                          </>
                        ) : (
                          <a
                            href={deskUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-11 items-center gap-1.5 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] text-xs font-medium whitespace-nowrap shrink-0"
                          >
                            <Lock className="w-3.5 h-3.5 text-[#737C82]" />
                            <span>Connect via TLC Desk</span>
                          </a>
                        )}

                        {canClaim && (
                          <button
                            type="button"
                            onClick={() => setClaimingBroker(broker)}
                            className="inline-flex min-h-11 items-center gap-1 px-3 rounded-lg border border-[#E96932] text-[#B84514] dark:text-[#F48A5D] hover:bg-[#FFF1EB] dark:hover:bg-[#2B201B] text-xs font-semibold whitespace-nowrap shrink-0"
                          >
                            <UserCheck className="w-3.5 h-3.5" />
                            <span>Claim Profile</span>
                          </button>
                        )}

                        {(isOwnProfile || isAdmin) && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingBroker(broker);
                              setProfileModalOpen(true);
                            }}
                            className="inline-flex min-h-11 items-center gap-1 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] text-xs font-medium whitespace-nowrap shrink-0"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>Edit</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {filteredBrokers.length > PAGE_SIZE && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 border-t border-[#ECE9E3] dark:border-[#252C32] bg-[#FAF9F6] dark:bg-[#121619] text-xs">
                <span className="text-[#646D72] dark:text-[#9AA3A8] font-mono-num">
                  Showing {(safeDirectoryPage - 1) * PAGE_SIZE + 1}–
                  {Math.min(safeDirectoryPage * PAGE_SIZE, filteredBrokers.length)} of{' '}
                  {filteredBrokers.length} broker(s)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={safeDirectoryPage <= 1}
                    onClick={() => setDirectoryPage((p) => Math.max(1, p - 1))}
                    className="min-h-11 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] disabled:opacity-50 font-medium"
                  >
                    Previous
                  </button>
                  <span className="font-mono-num text-[#646D72] dark:text-[#9AA3A8]">
                    Page {safeDirectoryPage} / {totalDirectoryPages}
                  </span>
                  <button
                    type="button"
                    disabled={safeDirectoryPage >= totalDirectoryPages}
                    onClick={() =>
                      setDirectoryPage((p) => Math.min(totalDirectoryPages, p + 1))
                    }
                    className="min-h-11 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] disabled:opacity-50 font-medium"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: AVAILABLE PROPERTIES (SEPARATE SECTION)                        */}
      {/* ===================================================================== */}
      {activeTab === 'properties' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold">Available Properties for Co-Brokerage</h3>
                <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                  Approved, verified available inventory is separate from other recorded statuses. Contact permissions remain unchanged.
                </p>
              </div>
              <button
                type="button"
                onClick={() => startUploadProperty(null)}
                className="inline-flex min-h-11 items-center gap-1.5 px-3.5 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Post Available Property</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
              <div className="relative">
                <Search className="w-4 h-4 text-[#737C82] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={propQuery}
                  onChange={(e) => setPropQuery(e.target.value)}
                  placeholder="Code, project, location..."
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 pl-9 pr-3 py-2 text-base sm:text-sm"
                />
              </div>

              <select
                aria-label="Filter commercial properties by review status"
                value={propReview}
                onChange={(e) => setPropReview(e.target.value as typeof propReview)}
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-2.5 py-2 text-sm font-medium"
              >
                <option value="Available">Approved &amp; available ({matchInventory.length})</option>
                <option value="Other">Other statuses ({otherInventory})</option>
              </select>

              <select
                aria-label="Filter available properties by transaction"
                value={propTx}
                onChange={(e) =>
                  setPropTx(e.target.value as 'All' | 'Lease' | 'Sale' | 'Pre-Leased')
                }
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-2.5 py-2 text-sm font-medium"
              >
                <option value="All">All Transactions</option>
                <option value="Lease">Lease / Rent</option>
                <option value="Sale">Buy / Outright</option>
                <option value="Pre-Leased">Pre-Leased</option>
              </select>

              <select
                aria-label="Filter available properties by location"
                value={propLocation}
                onChange={(e) => setPropLocation(e.target.value)}
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-2.5 py-2 text-sm font-medium"
              >
                <option value="All">All Locations ({propLocationOptions.length})</option>
                {propLocationOptions.map((loc) => (
                  <option key={loc} value={loc}>
                    {loc}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] overflow-hidden">
            {filteredConnectProperties.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#646D72] dark:text-[#9AA3A8]">
                No available properties match the current filters.
              </div>
            ) : (
              <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32]">
                {filteredConnectProperties.map((item) => {
                  const isRental = isRentalTab(item.tab);
                  const amount = primaryAmountForProperty(item);
                  const ratePsf =
                    amount > 0 && item.builtUpAreaSqFt != null && Number.isFinite(item.builtUpAreaSqFt) && item.builtUpAreaSqFt > 0 ? amount / item.builtUpAreaSqFt : null;

                  return (
                    <div
                      key={item.id}
                      className="p-4 sm:px-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 hover:bg-[#FAF9F6] dark:hover:bg-[#1B2126]"
                    >
                      <button
                        type="button"
                        onClick={() => onOpenProperty(item)}
                        className="text-left min-w-0 flex-1 space-y-1"
                      >
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                          <span className="font-mono-num font-bold text-[#202629] dark:text-[#F5F5F2]">
                            {item.propertyCode}
                          </span>
                          <span aria-hidden="true" className="text-[#C8C2B8]">·</span>
                          <span className="text-[#525A5F] dark:text-[#A5AEB4]">
                            {item.portfolio} · {item.propertyType || item.tab}
                          </span>
                          <span aria-hidden="true" className="text-[#C8C2B8]">·</span>
                          <span className="font-semibold text-[#15803D] dark:text-[#4ADE80]">
                            {isMatchInventory(item) ? 'Approved & available' : `${item.approvalStatus || 'Approval not recorded'} · ${item.availabilityStatus}`}
                          </span>
                        </div>
                        <div className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2]">
                          {item.projectName}
                          <span className="ml-2 text-xs font-normal text-[#646D72] dark:text-[#9AA3A8]">
                            {item.location}, Pune
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#646D72] dark:text-[#9AA3A8] font-mono-num tabular-nums">
                          <span>Carpet: {item.carpetAreaSqFt > 0 ? `${formatNumber(item.carpetAreaSqFt)} sq.ft` : 'Not provided'}</span>
                          {item.builtUpAreaSqFt ? (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>Built-up: {formatNumber(item.builtUpAreaSqFt)} sq.ft</span>
                            </>
                          ) : null}
                          <span aria-hidden="true">·</span>
                          <span>{item.furnishing}</span>
                        </div>
                      </button>

                      <div className="flex flex-wrap items-center justify-between lg:justify-end gap-3 shrink-0">
                        <div className="text-left lg:text-right">
                          <div className="text-sm font-bold font-mono-num tabular-nums text-[#202629] dark:text-[#F5F5F2]">
                            {amount > 0 ? formatIndianCurrency(amount, isRental) : 'Price on Request'}
                          </div>
                          <div className="text-[11px] font-mono-num tabular-nums text-[#646D72] dark:text-[#9AA3A8]">
                            {ratePsf ? `${formatRateValue(ratePsf)} / sq.ft${isRental ? '/mo' : ''} Built-up` : 'Rate N/A'}
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onOpenProperty(item)}
                            className="min-h-11 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] text-xs font-medium whitespace-nowrap"
                          >
                            Details
                          </button>
                          <button
                            type="button"
                            disabled={!isMatchInventory(item)}
                            onClick={() => onShareProperties([item])}
                            aria-label={`Share ${item.propertyCode} on WhatsApp`}
                            className="inline-flex min-h-11 items-center gap-1.5 px-3 rounded-lg bg-[#157A3D] hover:bg-[#116631] text-white text-xs font-semibold whitespace-nowrap shrink-0"
                          >
                            <WhatsAppIcon className="w-3.5 h-3.5" />
                            <span>Share property</span>
                          </button>
                          <a href={`https://wa.me/${TLC_WHATSAPP_NUMBER}?text=${encodeURIComponent(`Hello TLC, I am interested in collaborating on ${item.projectName} (${item.propertyCode}), ${item.location}. Please coordinate availability and next steps. Broker: ${activeAccount.name}${activeAccount.company ? ` (${activeAccount.company})` : ''}`)}`} target="_blank" rel="noopener noreferrer" className="min-h-11 px-3 rounded-lg border text-xs font-semibold">Connect with TLC</a>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 3: ACTIVE REQUIREMENTS (SEPARATE SECTION)                         */}
      {/* ===================================================================== */}
      {activeTab === 'requirements' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold">Active Client Requirements</h3>
                <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                  Share live buyer and tenant mandates with fellow Pune brokers · Client names and phone numbers are never disclosed
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPostReqModalOpen(true)}
                className="inline-flex min-h-11 items-center gap-1.5 px-3.5 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Post Active Requirement</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
              <div className="relative">
                <Search className="w-4 h-4 text-[#737C82] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={reqQuery}
                  onChange={(e) => setReqQuery(e.target.value)}
                  placeholder="Search requirement, project..."
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 pl-9 pr-3 py-2 text-base sm:text-sm"
                />
              </div>

              <select
                aria-label="Filter requirements by segment"
                value={reqSegment}
                onChange={(e) => setReqSegment(e.target.value as 'All' | BrokerSegment)}
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-2.5 py-2 text-sm font-medium"
              >
                <option value="All">All Segments</option>
                {SUPPORTED_BROKER_SEGMENTS.filter(s => s !== 'Residential').map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter requirements by transaction"
                value={reqTx}
                onChange={(e) =>
                  setReqTx(e.target.value as 'All' | 'Lease' | 'Sale' | 'Pre-Leased')
                }
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-2.5 py-2 text-sm font-medium"
              >
                <option value="All">All Transactions</option>
                <option value="Lease">Lease / Rent</option>
                <option value="Sale">Buy / Outright</option>
                <option value="Pre-Leased">Pre-Leased</option>
              </select>

              <select
                aria-label="Filter requirements by location"
                value={reqLocation}
                onChange={(e) => setReqLocation(e.target.value)}
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-2.5 py-2 text-sm font-medium"
              >
                <option value="All">All Locations ({reqLocationOptions.length})</option>
                {reqLocationOptions.map((loc) => (
                  <option key={loc} value={loc}>
                    {loc}
                  </option>
                ))}
              </select>

              <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={showClosedReqs}
                  onChange={(e) => setShowClosedReqs(e.target.checked)}
                />
                <span>Include fulfilled / closed</span>
              </label>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2"><label className="inline-flex min-h-11 items-center gap-2 text-xs"><input type="checkbox" checked={myRequirementsOnly} onChange={e => setMyRequirementsOnly(e.target.checked)} /> My requirements only</label><span role="status" className="text-xs">{filteredRequirements.length} recorded requirements</span><button type="button" onClick={() => { setReqQuery(''); setReqSegment('All'); setReqTx('All'); setReqLocation('All'); setMyRequirementsOnly(false); setShowClosedReqs(false); }} className="min-h-11 px-3 text-xs font-semibold text-[#B84514] dark:text-[#F48A5D]">Reset filters</button></div>
          </div>

          <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] overflow-hidden">
            {filteredRequirements.length === 0 ? (
              <div className="p-8 text-center space-y-2.5">
                <p className="text-sm font-semibold text-[#202629] dark:text-[#F5F5F2]">
                  No active requirements match these filters
                </p>
                <button
                  type="button"
                  onClick={() => setPostReqModalOpen(true)}
                  className="px-4 py-2 rounded-lg bg-[#E96932] text-[#121619] text-xs font-semibold"
                >
                  Post First Requirement
                </button>
              </div>
            ) : (
              <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32]">
                {filteredRequirements.map((req) => {
                  const isRental = req.transactionType === 'Lease';
                  const directPhone =
                    isAdmin && req.contactSharingAllowed && req.contactPhone
                      ? normalizeIndianPhone(req.contactPhone)
                      : '';
                  const canManageReq =
                    isAdmin || req.postedByAccountId === activeAccount.id;

                  return (
                    <div
                      key={req.id}
                      className="p-3 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 hover:bg-[#FAF9F6] dark:hover:bg-[#1B2126]"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                          <span className="font-mono-num font-bold text-[#202629] dark:text-[#F5F5F2]">
                            {req.requirementCode}
                          </span>
                          <span aria-hidden="true" className="text-[#C8C2B8]">·</span>
                          <span className="text-[#525A5F] dark:text-[#A5AEB4]">
                            {req.segment} · {req.transactionType} · {req.propertyType}
                          </span>
                          <span aria-hidden="true" className="text-[#C8C2B8]">·</span>
                          <span
                            className={`font-semibold ${
                              req.status === 'Active'
                                ? 'text-[#15803D] dark:text-[#4ADE80]'
                                : 'text-[#646D72] dark:text-[#9AA3A8]'
                            }`}
                          >
                            {req.status}
                          </span>
                        </div>

                        <div className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2]">
                          {req.title}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#646D72] dark:text-[#9AA3A8] font-mono-num tabular-nums">
                          <span>Locations: {req.locations.join(', ')}</span>
                          {req.preferredProjects.length > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>Projects: {req.preferredProjects.join(', ')}</span>
                            </>
                          )}
                          {(req.minAreaSqFt || req.maxAreaSqFt) && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>
                                Area:{' '}
                                {req.minAreaSqFt ? formatNumber(req.minAreaSqFt) : '0'}–
                                {req.maxAreaSqFt ? formatNumber(req.maxAreaSqFt) : 'Any'} sq.ft carpet
                              </span>
                            </>
                          )}
                          {(req.budgetMin || req.budgetMax) && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-[#202629] dark:text-[#F5F5F2] font-semibold">
                                Budget:{' '}
                                {req.budgetMin
                                  ? formatIndianCurrency(req.budgetMin, isRental)
                                  : 'Open'}
                                {req.budgetMax
                                  ? ` – ${formatIndianCurrency(req.budgetMax, isRental)}`
                                  : '+'}
                              </span>
                            </>
                          )}
                        </div>

                        {req.publicBrief && (
                          <p className="text-xs text-[#444D52] dark:text-[#B4BDC2]">
                            {req.publicBrief}
                          </p>
                        )}

                        {req.status === 'Active' && <div className="pt-2 space-y-2"><button type="button" aria-expanded={expandedRequirementId === req.id} onClick={() => setExpandedRequirementId(expandedRequirementId === req.id ? null : req.id)} className="min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] px-3 text-xs font-semibold">{expandedRequirementId === req.id ? 'Hide candidate properties' : 'Find candidate properties'}</button>{expandedRequirementId === req.id && <div className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] p-3 space-y-2"><p role="status" className="text-xs font-medium">{matchingOptions.length} candidate(s) from loaded approved, verified, available inventory</p><p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">Exact recorded type, location, transaction, carpet and budget checks. Preferred projects, furnishing, possession and current availability need manual confirmation. No automatic lead assignment.</p>{matchingOptions.slice(0, 10).map(p => <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E6E3DD] dark:border-[#272E34] pt-2"><button type="button" onClick={() => onOpenProperty(p)} className="min-h-11 text-left text-xs font-semibold">{p.propertyCode} · {p.projectName} · {formatNumber(p.carpetAreaSqFt)} sq.ft carpet · {formatIndianCurrency(primaryAmountForProperty(p), req.transactionType === 'Lease')}</button><a href={buildRequirementPitchDeskUrl(req, p)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center rounded-lg border px-3 text-xs font-semibold">Propose via TLC Desk</a></div>)}{matchingOptions.length > 10 && <p className="text-xs">Showing first 10 of {matchingOptions.length}; refine with TLC Desk.</p>}{matchingOptions.length === 0 && <p className="text-xs">No candidates meeting all recorded checks. No estimated matches added.</p>}</div>}</div>}
                        <div className="text-[11px] text-[#737C82] dark:text-[#8E989E]">
                          Posted by {req.postedByName}
                          {req.postedByCompany ? ` (${req.postedByCompany})` : ''} · {req.createdAt} · {req.dataSource}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <button
                          type="button"
                          onClick={() => setSharingRequirement(req)}
                          className="inline-flex min-h-11 items-center gap-1.5 px-3 rounded-lg bg-[#157A3D] hover:bg-[#116631] text-white text-xs font-semibold whitespace-nowrap shrink-0"
                        >
                          <WhatsAppIcon className="w-3.5 h-3.5" />
                          <span>Share</span>
                        </button>

                        {directPhone ? (
                          <a
                            href={`tel:+91${directPhone}`}
                            className="inline-flex min-h-11 items-center gap-1.5 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] text-xs font-semibold whitespace-nowrap shrink-0"
                          >
                            <Phone className="w-3.5 h-3.5 text-[#E96932]" />
                            <span>Call Broker</span>
                          </a>
                        ) : (
                          <a
                            href={buildRequirementPitchDeskUrl(req)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-11 items-center gap-1.5 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] text-xs font-medium whitespace-nowrap shrink-0"
                          >
                            <Lock className="w-3.5 h-3.5 text-[#737C82]" />
                            <span>Connect with TLC</span>
                          </a>
                        )}

                        {canManageReq && req.status === 'Active' && (
                          <button
                            type="button"
                            onClick={() => updateBrokerRequirementStatus(req.id, 'Fulfilled')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] text-xs font-medium whitespace-nowrap"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5 text-[#16A34A]" />
                            <span>Mark Fulfilled</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'collaborations' && (
        <BrokerCollaborationHub
          activeAccountId={activeAccount.id}
          isAdmin={isAdmin}
          brokerOptions={brokerProfiles.map((b) => ({
            id: b.claimedByAccountId || b.id,
            name: b.name || b.company || b.id,
            company: b.company,
          }))}
        />
      )}

      {activeTab === 'developers' && <BrokerDeveloperHubTab />}

      {/* ===================================================================== */}
      {/* TAB 4: ADMIN GOVERNANCE (IMPORT, CLAIMS, DUPLICATES, PERMISSIONS)     */}
      {/* ===================================================================== */}
      {activeTab === 'admin' && isAdmin && (
        <div className="space-y-5">
          {/* Master Sheet Broker Directory CSV Import */}
          <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-5 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold">
                  Import Authorized TLC Master Sheet Broker Directories
                </h3>
                <p className="text-xs text-[#646D72] dark:text-[#9AA3A8] mt-0.5">
                  Import exported CSV files from Sheet ID{' '}
                  <span className="font-mono-num">{AUTHORIZED_MASTER_SHEET_ID}</span> (Commercial Brokers &amp; Residential Brokers tabs). Duplicate brokers are automatically blocked and contact-sharing defaults to protected until explicitly permitted.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => triggerCsvImport('Commercial Brokers')}
                className="inline-flex min-h-11 items-center gap-1.5 px-3.5 rounded-lg bg-[#202629] dark:bg-[#F5F5F2] text-white dark:text-[#121619] text-xs font-semibold whitespace-nowrap"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Import Commercial Brokers CSV</span>
              </button>
              <button
                type="button"
                onClick={() => triggerCsvImport('Residential Brokers')}
                className="inline-flex min-h-11 items-center gap-1.5 px-3.5 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold whitespace-nowrap"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Import Residential Brokers CSV</span>
              </button>
              <button
                type="button"
                onClick={() => triggerCsvImport('Land & Multi-Segment')}
                className="inline-flex min-h-11 items-center gap-1.5 px-3.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-semibold whitespace-nowrap hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Import Land / Other CSV</span>
              </button>
            </div>
          </section>

          {/* Pending Profile Claims & New Registrations Verification Queue */}
          <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#ECE9E3] dark:border-[#252C32] flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold">Pending Claims &amp; Verification Queue</h3>
                <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                  Verify mobile-confirmed broker claims and self-registered profiles before granting Verified status
                </p>
              </div>
              <span className="text-xs font-mono-num font-semibold text-[#B45309] dark:text-[#FBBF24]">
                {pendingReviewBrokers.length} pending
              </span>
            </div>

            {pendingReviewBrokers.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#646D72] dark:text-[#9AA3A8]">
                No pending broker profile claims or new broker verifications right now.
              </div>
            ) : (
              <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32]">
                {pendingReviewBrokers.map((b) => (
                  <div
                    key={b.id}
                    className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                        {b.name} {b.company ? `· ${b.company}` : ''} ({b.directorySheet})
                      </div>
                      {b.claimRequest ? (
                        <div className="space-y-0.5 text-[#646D72] dark:text-[#9AA3A8]">
                          <div>
                            Claimed by {b.claimRequest.requesterName} · Mobile: +91{' '}
                            {b.claimRequest.requesterPhone} · OTP Verified:{' '}
                            {b.claimRequest.otpVerified ? 'Yes' : 'No'}
                            {b.claimRequest.reraNumber ? ` · RERA: ${b.claimRequest.reraNumber}` : ''}
                            {b.claimRequest.gstNumber ? ` · GST: ${b.claimRequest.gstNumber}` : ''}
                            {b.claimRequest.note ? ` · "${b.claimRequest.note}"` : ''}
                          </div>
                          {b.claimRequest.verificationEvidence && (
                            <div className="text-[#202629] dark:text-[#D1D7DB]">
                              Evidence: <strong>{b.claimRequest.verificationEvidence.evidenceType}</strong> ·{' '}
                              {b.claimRequest.verificationEvidence.evidenceReference}
                              {b.claimRequest.verificationEvidence.documentName
                                ? ` · File: ${b.claimRequest.verificationEvidence.documentName}`
                                : ''}
                              {b.claimRequest.verificationEvidence.documentUrl &&
                                /^https:\/\//i.test(b.claimRequest.verificationEvidence.documentUrl) && (
                                  <>
                                    {' · '}
                                    <a
                                      href={b.claimRequest.verificationEvidence.documentUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="text-[#B84514] dark:text-[#F48A5D] underline"
                                    >
                                      View Document
                                    </a>
                                  </>
                                )}
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="text-[#646D72] dark:text-[#9AA3A8]">
                          New self-registered profile · Locations:{' '}
                          {b.workingLocations.join(', ') || 'Pune'} · Segments:{' '}
                          {b.segments.join(', ')}
                        </div>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        aria-label={`Rejection reason for ${b.name}`}
                        value={rejectionReasons[b.id] ?? ''}
                        onChange={(e) =>
                          setRejectionReasons((prev) => ({ ...prev, [b.id]: e.target.value }))
                        }
                        placeholder="Optional rejection reason"
                        className="min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          reviewBrokerClaim(b.id, 'Rejected', rejectionReasons[b.id]?.trim() || undefined)
                        }
                        className="min-h-11 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] font-medium"
                      >
                        Reject
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await tlcApi.reviewBrokerClaim(
                            b.id,
                            'Documents Requested',
                            rejectionReasons[b.id]?.trim() || 'Please upload MahaRERA certificate, GST registration, or firm visiting card.',
                          );
                          if (res.ok) notify(`Requested verification documents from ${b.name}.`, 'success');
                          else notify(res.message || 'Could not request documents.', 'warning');
                        }}
                        className="min-h-11 px-3 rounded-lg border border-amber-400 text-amber-800 dark:text-amber-300 font-medium"
                      >
                        Request Documents
                      </button>
                      <button
                        type="button"
                        onClick={() => reviewBrokerClaim(b.id, 'Approved')}
                        className="inline-flex min-h-11 items-center gap-1 px-3 rounded-lg bg-[#16A34A] hover:bg-[#15803D] text-white font-semibold"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>Approve &amp; Verify</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Duplicate Broker Detection & Merge */}
          <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#ECE9E3] dark:border-[#252C32] flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold">Duplicate Broker Detection &amp; Merge</h3>
                <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
                  Automatically flags duplicate phone numbers or matching broker names across directories
                </p>
              </div>
              <span className="text-xs font-mono-num font-semibold text-[#202629] dark:text-[#F5F5F2]">
                {duplicatePairs.length} flagged
              </span>
            </div>

            {duplicatePairs.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#15803D] dark:text-[#4ADE80]">
                Clean directory — 0 duplicate broker records detected.
              </div>
            ) : (
              <div className="divide-y divide-[#ECE9E3] dark:divide-[#252C32]">
                {duplicatePairs.map((pair) => (
                  <div
                    key={`${pair.primary.id}-${pair.duplicate.id}`}
                    className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                        {pair.primary.name} ({pair.primary.company || 'No firm'}) ↔{' '}
                        {pair.duplicate.name} ({pair.duplicate.company || 'No firm'})
                      </div>
                      <div className="text-[#B45309] dark:text-[#FBBF24]">{pair.reason}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => mergeDuplicateBrokers(pair.primary.id, pair.duplicate.id)}
                      className="inline-flex min-h-11 items-center gap-1.5 px-3 rounded-lg bg-[#202629] dark:bg-[#F5F5F2] text-white dark:text-[#121619] font-semibold"
                    >
                      <GitMerge className="w-3.5 h-3.5" />
                      <span>Merge into Primary</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* All Broker Governance & Access Permissions Table */}
          <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#ECE9E3] dark:border-[#252C32]">
              <h3 className="text-sm font-semibold">
                Manage Broker Profiles, Verification &amp; Access Permissions ({brokerProfiles.length})
              </h3>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8F7F4] dark:bg-[#121619] border-b border-[#ECE9E3] dark:border-[#252C32] text-[#646D72] dark:text-[#9AA3A8]">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Broker &amp; Firm</th>
                    <th className="px-4 py-2.5 font-semibold">Directory / Source</th>
                    <th className="px-4 py-2.5 font-semibold">Verification</th>
                    <th className="px-4 py-2.5 font-semibold">Access</th>
                    <th className="px-4 py-2.5 font-semibold">Contact Sharing</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECE9E3] dark:divide-[#252C32]">
                  {pagedAdminBrokers.map((b) => (
                    <tr key={b.id} className="hover:bg-[#FAF9F6] dark:hover:bg-[#1B2126]">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                          {b.name}
                        </div>
                        <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                          {b.company || 'Independent'} · {b.workingLocations.join(', ') || 'Pune'}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-[#646D72] dark:text-[#9AA3A8]">
                        <div>{b.directorySheet}</div>
                        <div className="text-[11px]">{b.dataSource}</div>
                      </td>
                      <td className="px-4 py-3">
                        <select
                          aria-label={`Verification status for ${b.name}`}
                          value={b.verificationStatus}
                          onChange={(e) =>
                            updateBrokerGovernance(b.id, {
                              verificationStatus: e.target.value as BrokerVerificationStatus,
                            })
                          }
                          className="rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2 py-1 text-xs"
                        >
                          <option value="Verified">Verified</option>
                          <option value="Pending Verification">Pending Verification</option>
                          <option value="Unclaimed">Unclaimed</option>
                          <option value="Suspended">Suspended</option>
                        </select>
                      </td>
                      <td className="px-4 py-3">
                        <select
                          aria-label={`Access status for ${b.name}`}
                          value={b.accessStatus}
                          onChange={(e) =>
                            updateBrokerGovernance(b.id, {
                              accessStatus: e.target.value as BrokerAccessStatus,
                            })
                          }
                          className="rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2 py-1 text-xs"
                        >
                          <option value="Active">Active</option>
                          <option value="Restricted">Restricted</option>
                          <option value="Suspended">Suspended</option>
                        </select>
                      </td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() =>
                            updateBrokerGovernance(b.id, {
                              contactSharingEnabled: !b.contactSharingEnabled,
                            })
                          }
                          className={`px-2.5 py-1 rounded-lg border text-xs font-medium whitespace-nowrap ${
                            b.contactSharingEnabled
                              ? 'border-[#16A34A] text-[#15803D] dark:text-[#4ADE80]'
                              : 'border-[#DCD8D0] dark:border-[#2F373D] text-[#646D72] dark:text-[#9AA3A8]'
                          }`}
                        >
                          {b.contactSharingEnabled ? 'Allowed' : 'Protected'}
                        </button>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setMembershipModalBroker(b);
                              setMembershipTierInput(b.membershipTier ?? 'Free');
                              setMembershipDeltaInput('0');
                              setMembershipReasonInput('');
                              setMembershipError('');
                            }}
                            className="px-2.5 py-1 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] text-[11px] font-medium whitespace-nowrap"
                            aria-label={`Membership and credits for ${b.name}`}
                          >
                            {b.membershipTier ?? 'Free'} · {b.contactCreditsBalance ?? 0} cr
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingBroker(b);
                              setProfileModalOpen(true);
                            }}
                            className="p-1.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
                            aria-label={`Edit ${b.name}`}
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteBrokerProfile(b.id)}
                            className="p-1.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] hover:bg-[#FEF2F2] hover:text-[#DC2626] dark:hover:bg-[#2B1618]"
                            aria-label={`Remove ${b.name}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {brokerProfiles.length > PAGE_SIZE && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 border-t border-[#ECE9E3] dark:border-[#252C32] bg-[#FAF9F6] dark:bg-[#121619] text-xs">
                <span className="text-[#646D72] dark:text-[#9AA3A8] font-mono-num">
                  Showing {(safeAdminPage - 1) * PAGE_SIZE + 1}–
                  {Math.min(safeAdminPage * PAGE_SIZE, brokerProfiles.length)} of{' '}
                  {brokerProfiles.length} broker profile(s)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={safeAdminPage <= 1}
                    onClick={() => setAdminPage((p) => Math.max(1, p - 1))}
                    className="min-h-11 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] disabled:opacity-50 font-medium"
                  >
                    Previous
                  </button>
                  <span className="font-mono-num text-[#646D72] dark:text-[#9AA3A8]">
                    Page {safeAdminPage} / {totalAdminPages}
                  </span>
                  <button
                    type="button"
                    disabled={safeAdminPage >= totalAdminPages}
                    onClick={() => setAdminPage((p) => Math.min(totalAdminPages, p + 1))}
                    className="min-h-11 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] disabled:opacity-50 font-medium"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {/* Modals */}
      <BrokerProfileFormModal
        open={profileModalOpen}
        editing={editingBroker}
        isAdmin={isAdmin}
        onClose={() => {
          setProfileModalOpen(false);
          setEditingBroker(null);
        }}
      />

      <ClaimBrokerProfileModal
        profile={claimingBroker}
        onClose={() => setClaimingBroker(null)}
      />

      <PostRequirementModal
        open={postReqModalOpen}
        onClose={() => setPostReqModalOpen(false)}
      />

      <ShareRequirementWhatsAppModal
        requirement={sharingRequirement}
        onClose={() => setSharingRequirement(null)}
      />

      {membershipModalBroker && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setMembershipModalBroker(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-md rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-5 space-y-3 text-xs">
            <div className="flex items-start justify-between gap-2 pb-2 border-b border-[#ECE9E3] dark:border-[#252C32]">
              <div>
                <h3 className="text-sm font-bold">
                  Membership &amp; Contact Credits · {membershipModalBroker.name}
                </h3>
                <p className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                  Current Balance: {membershipModalBroker.contactCreditsBalance ?? 0} credits
                  {membershipModalBroker.membershipRequest?.status === 'Pending Admin Approval'
                    ? ` · Requested: ${membershipModalBroker.membershipRequest.requestedTier}`
                    : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMembershipModalBroker(null)}
                className="px-2 py-1 rounded border border-[#DCD8D0] dark:border-[#2F373D]"
              >
                Close
              </button>
            </div>
            <div className="space-y-2.5">
              <div>
                <label className="block font-medium mb-1">Approved Membership Tier</label>
                <select
                  value={membershipTierInput}
                  onChange={(e) => setMembershipTierInput(e.target.value as 'Free' | 'Basic' | 'Pro')}
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 py-2"
                >
                  <option value="Free">Free (₹0 · 50 active listings)</option>
                  <option value="Basic">Basic (₹999/mo · 100 listings · 20 credits)</option>
                  <option value="Pro">Pro (₹2,499/mo · 250 listings · 60 credits)</option>
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">Credit Adjustment (+/- integer)</label>
                <input
                  type="number"
                  value={membershipDeltaInput}
                  onChange={(e) => setMembershipDeltaInput(e.target.value)}
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 py-2 font-mono-num"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Audit Reason *</label>
                <input
                  type="text"
                  value={membershipReasonInput}
                  onChange={(e) => setMembershipReasonInput(e.target.value)}
                  placeholder="e.g. Approved Basic plan after verification"
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2.5 py-2"
                />
              </div>
              {membershipError && (
                <div className="rounded-lg bg-[#FEF2F2] text-[#B91C1C] px-3 py-2">{membershipError}</div>
              )}
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={membershipBusy}
                  onClick={async () => {
                    if (!membershipReasonInput.trim()) {
                      setMembershipError('Audit reason is required.');
                      return;
                    }
                    setMembershipBusy(true);
                    setMembershipError('');
                    const { tlcApi } = await import('../lib/apiClient');
                    const delta = Number(membershipDeltaInput);
                    const res = await tlcApi.adminUpdateBrokerMembership(membershipModalBroker.id, {
                      decision: 'Approved',
                      tier: membershipTierInput,
                      deltaCredits: Number.isFinite(delta) ? Math.trunc(delta) : 0,
                      reason: membershipReasonInput.trim(),
                    });
                    setMembershipBusy(false);
                    if (!res.ok) {
                      setMembershipError(res.message || 'Failed to update broker membership.');
                      return;
                    }
                    notify(`Updated membership & credits for ${membershipModalBroker.name}`, 'success');
                    setMembershipModalBroker(null);
                    void refreshLiveWorkspace(false);
                  }}
                  className="min-h-11 px-4 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] font-semibold disabled:opacity-50"
                >
                  {membershipBusy ? 'Saving...' : 'Save Membership & Credits'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

interface DeveloperTlcConnectViewProps {
  activeAccountId: string;
  accountStatus: string;
  enquiriesCount: number;
  onOpenEnquiries: () => void;
  onOpenMyProjects: () => void;
}

const DeveloperTlcConnectView: React.FC<DeveloperTlcConnectViewProps> = ({
  activeAccountId,
  accountStatus,
  enquiriesCount,
  onOpenEnquiries,
  onOpenMyProjects,
}) => {
  const { projects, setRoute, startUploadProperty } = useTlcStore();
  const [assignedProjects, setAssignedProjects] = useState<DirectoryProject[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(accountStatus === 'Active');
  const [selectedProjectId, setSelectedProjectId] = useState('');

  React.useEffect(() => {
    if (accountStatus !== 'Active') {
      setLoadingProjects(false);
      return;
    }
    let cancelled = false;
    setLoadingProjects(true);
    void tlcApi
      .getAssignedProjects()
      .then((res) => {
        if (cancelled) return;
        if (res.ok && Array.isArray(res.data?.projects)) {
          setAssignedProjects(res.data.projects);
          if (res.data.projects.length > 0) {
            setSelectedProjectId((prev) =>
              prev && res.data!.projects.some((p) => p.id === prev) ? prev : res.data!.projects[0].id
            );
          }
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingProjects(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeAccountId, accountStatus]);

  const associatedProjects = useMemo(() => {
    const byId = new Map<string, DirectoryProject>();
    for (const p of assignedProjects) byId.set(p.id, p);
    for (const p of projects) {
      const candidate = p as DirectoryProject & { submittedById?: string; developerId?: string };
      if (
        (Array.isArray(candidate.authorizedAccountIds) &&
          candidate.authorizedAccountIds.includes(activeAccountId)) ||
        candidate.submittedById === activeAccountId ||
        candidate.developerId === activeAccountId
      ) {
        if (!byId.has(p.id)) byId.set(p.id, p);
      }
    }
    return Array.from(byId.values());
  }, [assignedProjects, projects, activeAccountId]);

  const activeDevProject =
    associatedProjects.find((p) => p.id === selectedProjectId) || associatedProjects[0] || null;

  const handleAddUnitForAssignedProject = (projectId: string) => {
    try {
      window.sessionStorage.setItem('tlc_prefill_project_id', projectId);
    } catch {
      /* ignore */
    }
    startUploadProperty(null);
  };

  if (accountStatus === 'Pending Approval') {
    return (
      <div className="rounded-xl border border-amber-300 bg-amber-50 dark:border-amber-500/40 dark:bg-[#2A2112] p-5 space-y-3">
        <div className="flex items-start gap-2.5">
          <AlertTriangle className="w-5 h-5 text-amber-700 dark:text-[#FCD34D] shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h2 className="text-base font-bold text-amber-950 dark:text-[#FDE68A]">
              TLC Connect — Pending Super Admin Approval
            </h2>
            <p className="text-xs text-amber-900 dark:text-[#FCD34D]">
              Your Developer account is awaiting TLC Super Admin verification. Once approved, full TLC Connect CP empanelment, brokerage offers, and client registration terms will activate immediately.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onOpenMyProjects}
            className="min-h-10 rounded-lg bg-[#E96932] hover:bg-[#D85A24] px-4 text-xs font-semibold text-[#121619]"
          >
            Open My Projects
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Developer Rep Quick Ecosystem Bar */}
      <div
        data-developer-ecosystem-bar="true"
        className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-3.5 flex flex-wrap items-center justify-between gap-2.5 text-xs"
      >
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span className="font-bold text-[#202629] dark:text-[#F5F5F2]">
            Developer Ecosystem
          </span>
          {activeDevProject && (
            <button
              type="button"
              onClick={() => handleAddUnitForAssignedProject(activeDevProject.id)}
              className="h-9 px-3 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-white font-bold inline-flex items-center gap-1 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>+ Add Unit ({activeDevProject.officialName})</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenMyProjects}
            className="h-9 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-semibold text-[#202629] dark:text-[#F5F5F2] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] whitespace-nowrap"
          >
            Compare Projects
          </button>
          <button
            type="button"
            onClick={() => setRoute('shorts')}
            className="h-9 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-semibold text-[#202629] dark:text-[#F5F5F2] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] whitespace-nowrap"
          >
            TLC Shorts
          </button>
          <button
            type="button"
            onClick={() => setRoute('pune-intel')}
            className="h-9 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-semibold text-[#202629] dark:text-[#F5F5F2] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] whitespace-nowrap"
          >
            Market Intelligence
          </button>
        </div>
      </div>

      {!loadingProjects && associatedProjects.length === 0 && (
        <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="text-sm font-semibold text-[#202629] dark:text-[#F5F5F2]">
              No approved commercial projects linked yet
            </div>
            <p className="text-xs text-[#646D72] dark:text-[#9AA3A8]">
              Claim an existing Pune commercial building or add your project under My Projects to publish CP offers and manage empanelment requests.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenMyProjects}
            className="min-h-10 rounded-lg bg-[#E96932] hover:bg-[#D85A24] px-4 text-xs font-semibold text-[#121619] whitespace-nowrap"
          >
            Go to My Projects
          </button>
        </div>
      )}

      <DeveloperPartnerPortalPanel
        mode="tlc-connect"
        associatedProjects={associatedProjects}
        selectedProjectId={selectedProjectId || associatedProjects[0]?.id || ''}
        enquiriesCount={enquiriesCount}
        onOpenEnquiries={onOpenEnquiries}
        onSelectProject={setSelectedProjectId}
      />
    </div>
  );
};
