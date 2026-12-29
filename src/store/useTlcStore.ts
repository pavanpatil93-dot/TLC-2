import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccountStatus,
  AppRoute,
  ApprovalStatus,
  ArchiveStatus,
  AreaRateBasis,
  AvailabilityStatus,
  BrokerAccessStatus,
  BrokerClaimRequest,
  BrokerDirectorySheet,
  BrokerProfile,
  BrokerRequirement,
  BrokerVendorRecord,
  BrokerVerificationStatus,
  CrmActivity,
  CrmCallRecord,
  CrmDealItem,
  CrmDealStage,
  CrmLead,
  CrmStage,
  DailyReportRecord,
  DeveloperProfile,
  DirectoryProject,
  EmployeeProfile,
  EnquiryStatus,
  MediaCategory,
  PropertyEnquiry,
  PropertyItem,
  PropertyMediaItem,
  ReverificationRequest,
  SmartFilterCriteria,
  TenantIssueRecord,
  TenantRecord,
  UserAccount,
  UserRole,
  VerificationStatus,
} from '../types/tlc';
import { buildSeedInventory } from '../data/seedInventory';
import { COMPARISON_LIMIT } from '../utils/propertyComparison';
import {
  buildInitialCentralMediaLibrary,
  matchProjectForProperty,
  normalizeProjectKey,
  suggestScopeForCategory,
} from '../utils/projectMedia';
import { SEED_CALLS, SEED_CRM_LEADS, SEED_DEALS } from '../data/seedCrm';
import {
  SEED_DEVELOPERS,
  SEED_METRO_STATIONS,
  SEED_MICRO_MARKETS,
  SEED_PROJECTS,
} from '../data/seedPuneIntelligence';
import {
  GUEST_ACCOUNT,
  SEED_BROKERS_VENDORS,
  SEED_DAILY_REPORTS,
  SEED_EMPLOYEES,
  SEED_ENQUIRIES,
  SEED_TENANTS,
  SEED_TENANT_ISSUES,
  SEED_USER_ACCOUNTS,
} from '../data/seedWorkspace';
import { isClosedOrArchived, minimumRequiredMissingFields } from '../utils/calculations';
import {
  deduplicateIncomingProperties,
} from '../utils/masterSheetSync';
import { findPotentialDuplicates } from '../utils/propertyIntake';
import {
  buildActualSeedBrokerProfiles,
  deduplicateIncomingBrokers,
  findDuplicateBroker,
  mergeBrokerProfiles,
  normalizeIndianPhone,
  sanitizePublicRequirementBrief,
  SEED_BROKER_REQUIREMENTS,
} from '../utils/brokerNetwork';
import {
  canAccessReverificationInventory,
  canAccessRoute,
  canAccessTlcConnect,
  canApprovePublish,
  canManageBrokerNetwork,
  canRevealConfidentialPhones,
  getDefaultRouteForRole,
  isInternalStaffRole,
} from '../utils/permissions';
import {
  AdminDashboardSummaryPayload,
  AdminManagedUserRecord,
  ConfidentialVaultPayload,
  DuplicateLogRecord,
  IncompleteInventoryRecord,
  MasterSheetDryRunPreview,
  ServerPrincipal,
  VerifiedReferralAttribution,
  tlcApi,
  restoreSession,
  getSessionGeneration,
  isSessionContextCurrent,
  SESSION_INVALIDATED_EVENT,
} from '../lib/apiClient';

import { parseAuthCallback } from '../lib/authCallback';
import {
  buildDirectorySeoPath,
  buildPropertySeoSlug,
  buildSingleProjectSeoSlug,
  findPropertyInListBySlugOrCode,
  parseDirectorySeoPath,
  slugifySeoToken,
  type DirectoryCategorySlug,
  type ParsedDirectorySeoPath,
} from '../utils/seoUrls';

const UI_PREFS_STORAGE_KEY = 'tlc_ui_prefs_v2';
const ACTIVE_REFERRAL_STORAGE_KEY = 'tlc_active_referral_v1';

export interface PasswordRecoverySession {
  accessToken?: string;
  refreshToken?: string;
  tokenHash?: string;
  type?: string;
  errorDescription?: string;
}

export type AuthModalTab = 'signin' | 'register' | 'verify' | 'onboarding' | 'reset' | 'reset-confirm' | 'team';

function extractPasswordRecoveryFromWindow(): PasswordRecoverySession | null {
  if (typeof window === 'undefined') return null;
  const callback = parseAuthCallback(window.location.pathname, window.location.search, window.location.hash);
  if (!callback || callback.kind !== 'recovery') return null;
  const { kind: _kind, ...recovery } = callback;
  return recovery;
}

function parseBrowserLocationState(): {
  route: AppRoute;
  propertySlug: string | null;
  projectSlug: string | null;
  directoryRoute: ParsedDirectorySeoPath | null;
  urlRef: string | null;
} {
  if (typeof window === 'undefined') {
    return { route: 'dashboard', propertySlug: null, projectSlug: null, directoryRoute: null, urlRef: null };
  }
  const pathname = window.location.pathname || '/';
  const params = new URLSearchParams(window.location.search || '');
  const urlRef = params.get('ref')?.trim() || null;

  const propMatch = pathname.match(/^\/propert(?:y|ies)\/([^/?#]+)/i);
  if (propMatch?.[1]) {
    return {
      route: 'property-detail',
      propertySlug: decodeURIComponent(propMatch[1]).trim(),
      projectSlug: null,
      directoryRoute: null,
      urlRef,
    };
  }

  const projMatch = pathname.match(/^\/projects\/([^/?#]+)/i);
  if (projMatch?.[1]) {
    return {
      route: 'project-detail',
      propertySlug: null,
      projectSlug: decodeURIComponent(projMatch[1]).trim(),
      directoryRoute: null,
      urlRef,
    };
  }

  const directoryRoute = parseDirectorySeoPath(pathname);
  if (directoryRoute) {
    return {
      route: 'explore',
      propertySlug: null,
      projectSlug: null,
      directoryRoute,
      urlRef,
    };
  }

  const page = pathname.replace(/\/$/, '').toLowerCase();
  const route =
    page === '/share-intake' ||
    page === '/add' ||
    page === '/intake' ||
    page === '/intake/share' ||
    page.startsWith('/intake/share/') ||
    page === '/add-listing' ||
    page === '/add-property' ||
    page === '/project-intake' ||
    page === '/post-property' ||
    page === '/upload'
      ? 'share-intake'
      : page === '/properties' || page === '/property' || page.startsWith('/commercial/')
        ? 'explore'
        : page === '/projects' || page === '/developers'
          ? 'projects'
          : page === '/project-admin'
            ? 'project-admin'
            : page === '/tlc-connect'
              ? 'tlc-connect'
              : page === '/shorts'
                ? 'shorts'
                : page === '/flex'
                  ? 'flex'
                  : page === '/services'
                    ? 'services'
                    : page === '/compare'
                      ? 'compare'
                      : page === '/saved'
                        ? 'saved'
                        : page === '/calculators'
                          ? 'brokerage-calc'
                          : page === '/intelligence'
                            ? 'pune-intel'
                            : 'dashboard';
  return { route, propertySlug: null, projectSlug: null, directoryRoute: null, urlRef };
}

export interface ProjectDirectoryStats {
  total: number;
  commercial: number;
  residential: number;
  source: string;
  fetchedAt: string | null;
}

export interface TlcWorkspaceSettings {
  companyNameCommercial: string;
  companyNameResidential: string;
  verificationValidityDays: number;
  revealConfidentialPhones: boolean;
}

export interface ToastMessage {
  id: string;
  title: string;
  tone: 'info' | 'success' | 'warning';
}

interface PersistedWorkspace {
  theme: 'light' | 'dark';
  properties: PropertyItem[];
  centralMediaLibrary: PropertyMediaItem[];
  leads: CrmLead[];
  deals: CrmDealItem[];
  calls: CrmCallRecord[];
  projects: DirectoryProject[];
  tenants: TenantRecord[];
  tenantIssues: TenantIssueRecord[];
  brokersVendors: BrokerVendorRecord[];
  brokerProfiles: BrokerProfile[];
  brokerRequirements: BrokerRequirement[];
  dailyReports: DailyReportRecord[];
  enquiries: PropertyEnquiry[];
  reverificationRequests: ReverificationRequest[];
  employees: EmployeeProfile[];
  currentEmployeeId: string;
  accounts: UserAccount[];
  activeAccountId: string;
  compareIds: string[];
  shortlistIds: string[];
  settings: TlcWorkspaceSettings;
}

const DEFAULT_FILTER: SmartFilterCriteria = {
  query: '',
  portfolio: 'All',
  verificationFilter: 'All Active',
  tab: 'All',
  locations: [],
  includeNearby: true,
  minAreaSqFt: null,
  maxAreaSqFt: null,
  minBudget: null,
  maxBudget: null,
  tolerancePercent: 15,
  furnishing: 'All',
  availability: 'All',
  areaBasis: AreaRateBasis.CARPET,
  sortBy: 'Newest',
};

function createInitialState(): PersistedWorkspace {
  return {
    theme: 'light',
    properties: [],
    centralMediaLibrary: [],
    leads: SEED_CRM_LEADS,
    deals: SEED_DEALS,
    calls: SEED_CALLS,
    projects: [],
    tenants: SEED_TENANTS,
    tenantIssues: SEED_TENANT_ISSUES,
    brokersVendors: SEED_BROKERS_VENDORS,
    brokerProfiles: [],
    brokerRequirements: [],
    dailyReports: SEED_DAILY_REPORTS,
    enquiries: [],
    reverificationRequests: [],
    employees: SEED_EMPLOYEES,
    currentEmployeeId: 'GUEST',
    accounts: SEED_USER_ACCOUNTS,
    activeAccountId: 'GUEST',
    compareIds: [],
    shortlistIds: [],
    settings: {
      companyNameCommercial: 'The Leasing Company — Commercial',
      companyNameResidential: 'The Leasing Company — Residential',
      verificationValidityDays: 60,
      revealConfidentialPhones: false,
    },
  };
}

function loadState(): PersistedWorkspace {
  const base = createInitialState();
  try {
    const raw = localStorage.getItem(UI_PREFS_STORAGE_KEY);
    if (!raw) return base;
    const prefs = JSON.parse(raw) as Partial<Pick<PersistedWorkspace, 'theme'>>;
    return {
      ...base,
      theme: prefs.theme === 'dark' ? 'dark' : 'light',
      compareIds: [],
      shortlistIds: [],
    };
  } catch {
    return base;
  }
}

function principalToUserAccount(p: ServerPrincipal): UserAccount {
  const today = new Date().toISOString().slice(0, 10);
  return {
    id: p.id,
    name: p.name,
    email: p.email,
    phone: p.phone,
    role: p.role,
    division: p.division,
    company: p.company,
    reraNumber: p.reraNumber,
    passwordOrPin: '',
    status: p.status,
    authProvider: p.authProvider,
    ...(p.needsOnboarding ? { needsOnboarding: true } : {}),
    createdAt: today,
    lastLoginAt: today,
  };
}

interface TlcContextValue {
  route: AppRoute;
  setRoute: (route: AppRoute) => void;
  selectedPropertySlug: string | null;
  selectedProjectSlug: string | null;
  openPropertyPage: (propertyOrCode: PropertyItem | string) => void;
  openProjectPage: (projectOrId: DirectoryProject | string) => void;
  openDirectoryPage: (categorySlug: DirectoryCategorySlug, locationSlug?: string) => void;
  activeReferral: VerifiedReferralAttribution | null;
  myReferralToken: string | null;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  filter: SmartFilterCriteria;
  setFilter: React.Dispatch<React.SetStateAction<SmartFilterCriteria>>;
  resetFilter: () => void;
  properties: PropertyItem[];
  ownListingSummaries?: Array<PropertyItem & {isLive:boolean|null}>;
  ownListingQuota?: {
    activeCount: number;
    freeLimit: number;
    remaining: number;
    allowed: boolean;
    paidSlotsEnabled: boolean;
  } | null;
  ownListingSummaryStatus?: 'loading'|'ready'|'error';
  refreshOwnListingSummaries?: () => Promise<void>;
  submitOwnListingEdit?: (id:string, patch:Partial<Pick<PropertyItem,'priceOrRent'|'carpetAreaSqFt'|'builtUpAreaSqFt'|'furnishing'|'bathrooms'|'ceilingHeightFt'|'powerLoadKw'>>) => Promise<boolean>;
  centralMediaLibrary: PropertyMediaItem[];
  upsertCentralMedia: (item: PropertyMediaItem) => Promise<boolean>;
  deleteCentralMedia: (mediaId: string) => Promise<void>;
  reorderCentralMedia: (draggedId: string, targetId: string) => Promise<void>;
  approveOrRejectMedia: (mediaId: string, decision: 'Approved' | 'Rejected') => Promise<void>;
  reclassifyCentralMedia: (mediaId: string, patch: Partial<PropertyMediaItem>) => void;
  setProjectCoverMedia: (mediaId: string, projectNameOrId: string) => Promise<void>;
  recoverUnitExteriorToCentralLibrary: (
    mediaItem: PropertyMediaItem,
    sourceProperty: PropertyItem,
    targetScope: 'PROJECT' | 'TOWER',
    targetCategory: MediaCategory,
    towerName?: string
  ) => Promise<void>;
  leads: CrmLead[];
  deals: CrmDealItem[];
  calls: CrmCallRecord[];
  projects: DirectoryProject[];
  projectStats: ProjectDirectoryStats;
  developers: DeveloperProfile[];
  upsertDeveloper: (developer: DeveloperProfile) => void;
  refreshDevelopers: () => Promise<void>;
  microMarkets: typeof SEED_MICRO_MARKETS;
  metroStations: typeof SEED_METRO_STATIONS;
  tenants: TenantRecord[];
  tenantIssues: TenantIssueRecord[];
  brokersVendors: BrokerVendorRecord[];
  brokerProfiles: BrokerProfile[];
  brokerRequirements: BrokerRequirement[];
  createBrokerProfile: (
    payload: Omit<
      BrokerProfile,
      | 'id'
      | 'verificationStatus'
      | 'accessStatus'
      | 'claimStatus'
      | 'dataSource'
      | 'createdAt'
      | 'updatedAt'
    >
  ) => Promise<{ ok: boolean; message: string; profile?: BrokerProfile }>;
  updateBrokerProfile: (
    brokerId: string,
    patch: Partial<
      Pick<
        BrokerProfile,
        | 'name'
        | 'company'
        | 'phone'
        | 'whatsappPhone'
        | 'email'
        | 'reraNumber'
        | 'segments'
        | 'directorySheet'
        | 'workingLocations'
        | 'specializations'
        | 'associatedProjects'
        | 'bio'
        | 'contactSharingEnabled'
      >
    >
  ) => Promise<{ ok: boolean; message: string }>;
  submitBrokerClaimRequest: (
    brokerId: string,
    claim: Omit<BrokerClaimRequest, 'accountId' | 'requestedAt'>
  ) => Promise<{ ok: boolean; message: string }>;
  reviewBrokerClaim: (
    brokerId: string,
    decision: 'Approved' | 'Rejected',
    reason?: string
  ) => Promise<{ ok: boolean; message: string }>;
  updateBrokerGovernance: (
    brokerId: string,
    patch: {
      verificationStatus?: BrokerVerificationStatus;
      accessStatus?: BrokerAccessStatus;
      contactSharingEnabled?: boolean;
    }
  ) => Promise<{ ok: boolean; message: string }>;
  bulkImportBrokerProfiles: (
    incoming: BrokerProfile[],
    directorySheet: BrokerDirectorySheet
  ) => { imported: number; duplicates: number };
  mergeDuplicateBrokers: (
    primaryId: string,
    duplicateId: string
  ) => Promise<{ ok: boolean; message: string }>;
  deleteBrokerProfile: (brokerId: string) => Promise<{ ok: boolean; message: string }>;
  addBrokerRequirement: (
    payload: Omit<
      BrokerRequirement,
      | 'id'
      | 'requirementCode'
      | 'postedByAccountId'
      | 'postedByName'
      | 'postedByCompany'
      | 'status'
      | 'dataSource'
      | 'createdAt'
      | 'updatedAt'
    >
  ) => Promise<{ ok: boolean; message: string; requirement?: BrokerRequirement }>;
  updateBrokerRequirementStatus: (
    requirementId: string,
    status: BrokerRequirement['status']
  ) => Promise<void>;
  dailyReports: DailyReportRecord[];
  enquiries: PropertyEnquiry[];
  addEnquiry: (payload: Omit<PropertyEnquiry, 'id' | 'createdAt' | 'updatedAt' | 'status'> & { status?: EnquiryStatus; partnerConsent?: import('../utils/enquiryAttempt').PartnerConsent }, retryKey?: string) => Promise<{ ok: boolean; enquiryId?: string }>;
  submitPublicEnquiry: (payload: {
    projectShortlistIds?: string[];
    giaShortlistIds?: string[];
    contactConsent: boolean;
    kind: 'Site Visit' | 'Property Enquiry';
    propertyId?: string;
    propertyCode?: string;
    projectId?: string;
    projectName?: string;
    location?: string;
    requesterName: string;
    requesterPhone: string;
    requesterEmail?: string;
    preferredDate?: string;
    preferredTime?: string;
    message?: string;
    partnerConsent?: import('../utils/enquiryAttempt').PartnerConsent;
  }, retryKey?: string) => Promise<{ ok: boolean; message: string; enquiryId?: string }>;
  updateEnquiryStatus: (id: string, status: EnquiryStatus) => Promise<void>;
  reverificationRequests: ReverificationRequest[];
  requestPropertyReverification: (
    property: PropertyItem,
    note?: string
  ) => Promise<{ ok: boolean; request?: ReverificationRequest; whatsappUrl?: string; message?: string }>;
  approveReverificationAndPublish: (
    id: string,
    availability?: AvailabilityStatus
  ) => Promise<{ ok: boolean; missing?: string[]; message?: string }>;
  refreshLiveWorkspace: (forceRefreshProjects?: boolean) => Promise<void>;
  adminSummary: AdminDashboardSummaryPayload | null;
  refreshAdminSummary: () => Promise<boolean>;
  sourceMissingProperties: PropertyItem[];
  loadSourceMissingProperties: () => Promise<void>;
  reconfirmSourceMissingProperty: (
    id: string,
    payload: {
      action: 'publish' | 'reverification' | 'closed' | 'archive';
      availabilityStatus?: AvailabilityStatus;
      priceOrRent?: number;
      remarks?: string;
    }
  ) => Promise<{ ok: boolean; message: string }>;
  incompleteInventory: IncompleteInventoryRecord[];
  duplicateExclusions: DuplicateLogRecord[];
  incompleteResolvedCount: number;
  incompleteSyncedAt: string | null;
  loadIncompleteInventory: () => Promise<void>;
  completeIncompleteProperty: (
    tempId: string,
    propertyPatch: Partial<PropertyItem>,
    mode?: 'save_reverification' | 'verify_and_publish'
  ) => Promise<{ ok: boolean; message: string }>;
  dismissIncompleteProperty: (
    tempId: string,
    reason?: string
  ) => Promise<{ ok: boolean; message: string }>;
  dryRunPreview: MasterSheetDryRunPreview | null;
  runMasterSheetDryRun: () => Promise<{
    ok: boolean;
    preview?: MasterSheetDryRunPreview;
    message?: string;
  }>;
  syncMasterSheetFromServer: () => Promise<{ ok: boolean; message: string }>;
  fetchConfidentialVault: (
    idOrCode: string
  ) => Promise<{ ok: boolean; vault?: ConfidentialVaultPayload; message?: string }>;
  employees: EmployeeProfile[];
  currentEmployee: EmployeeProfile;
  setCurrentEmployeeId: (id: string) => void;
  accounts: UserAccount[];
  activeAccount: UserAccount;
  isAuthenticated: boolean;
  isStaffSession: boolean;
  portalView: 'public' | 'admin';
  setPortalView: (view: 'public' | 'admin') => void;
  authModalOpen: boolean;
  authModalTab: AuthModalTab;
  authModalNotice?: string | null;
  openAuthModal: (tab?: AuthModalTab, notice?: string) => void;
  closeAuthModal: () => void;
  passwordRecoverySession: PasswordRecoverySession | null;
  clearPasswordRecoverySession: () => void;
  inventoryLoading?: boolean;
  inventoryLoadError: string | null;
  authHydrating?: boolean;
  signInWithEmail: (
    email: string,
    passwordOrPin: string,
    requireStaff?: boolean
  ) => Promise<{ ok: boolean; message: string }>;
  sendMobileOtp: (phone: string) => Promise<{ ok: boolean; message: string }>;
  verifyMobileOtp: (phone: string, otp: string) => Promise<{ ok: boolean; message: string }>;
  registerAccount: (payload: {
    name?: string;
    email: string;
    phone?: string;
    role?: UserRole;
    company?: string;
    reraNumber?: string;
    passwordOrPin: string;
    deferredOnboarding?: boolean;
  }) => Promise<{ ok: boolean; message: string; needsEmailVerification?: boolean }>;
  resendVerificationEmail: (
    email: string
  ) => Promise<{ ok: boolean; message: string; retryAfterSeconds?: number }>;
  completeOnboarding: (payload: {
    role: UserRole;
    name: string;
    phone: string;
    company?: string;
    reraNumber?: string;
  }) => Promise<{ ok: boolean; message: string }>;
  updateOwnProfile: (patch: {
    name?: string;
    phone?: string;
    company?: string;
    reraNumber?: string;
  }) => Promise<{ ok: boolean; message: string }>;
  resetPassword: (identifier: string, newPassword?: string) => Promise<{ ok: boolean; message: string }>;
  confirmPasswordReset: (newPassword: string) => Promise<{ ok: boolean; message: string }>;
  switchAccount: (accountId: string) => void;
  updateAccountStatus: (accountId: string, status: AccountStatus) => void;
  updateAccountRole: (accountId: string, role: UserRole) => void;
  signOut: () => Promise<void>;
  claimDeveloperRepInvite: (
    token: string,
    name: string,
    mobile: string
  ) => Promise<{ ok: boolean; message: string; projectId?: string; projectSlug?: string }>;
  editingUploadProperty: PropertyItem | null;
  startUploadProperty: (prefill?: PropertyItem | null) => void;
  clearEditingUploadProperty: () => void;
  compareIds: string[];
  toggleCompare: (id: string) => void;
  clearCompare: () => void;
  shortlistIds: string[];
  toggleShortlist: (id: string) => void;
  clearShortlist: () => void;
  toggleFavorite: (id: string) => void;
  upsertProperty: (
    item: PropertyItem,
    editing?: boolean,
    options?: { confirmDistinctUnit?: boolean }
  ) => Promise<PropertyItem | null>;
  bulkUpsertProperties: (items: PropertyItem[], control?:{signal:AbortSignal;progress:(processed:number)=>void}) => Promise<{ results: { code: string; status: 'saved' | 'skipped' | 'failed'; message: string }[] }>;
  verifyProperty: (id: string) => Promise<{ ok: boolean; missing: string[] }>;
  reviewPropertySubmission: (
    id: string,
    decision: Extract<ApprovalStatus, 'Approved' | 'Returned for Correction' | 'Rejected'>,
    note?: string
  ) => Promise<{ ok: boolean; missing?: string[] }>;
  updatePropertyAvailability: (id: string, status: AvailabilityStatus) => Promise<void>;
  archiveProperty: (id: string) => Promise<void>;
  upsertLead: (lead: CrmLead) => void;
  updateLeadStage: (id: string, stage: CrmStage) => void;
  addLeadActivity: (leadId: string, activity: Omit<CrmActivity, 'id' | 'timestamp'>) => void;
  upsertDeal: (deal: CrmDealItem) => void;
  updateDealStage: (id: string, stage: CrmDealStage) => void;
  triageCall: (
    callId: string,
    payload: {
      status: 'Logged' | 'Ignored';
      linkedType?: CrmCallRecord['linkedType'];
      linkedId?: string;
      linkedLabel?: string;
      notes?: string;
      followUpDate?: string;
    }
  ) => void;
  addCallRecord: (call: Omit<CrmCallRecord, 'id'>) => void;
  upsertTenant: (tenant: TenantRecord) => void;
  updateTenantChecklist: (tenantId: string, key: keyof TenantRecord['checklist']) => void;
  upsertTenantIssue: (issue: TenantIssueRecord) => void;
  updateTenantIssueStatus: (issueId: string, status: TenantIssueRecord['status']) => void;
  upsertBrokerVendor: (bv: BrokerVendorRecord) => void;
  submitDailyReport: (report: Omit<DailyReportRecord, 'id' | 'submittedAtIst'>) => void;
  upsertProject: (project: DirectoryProject) => void;
  removeProject: (projectId: string) => void;
  settings: TlcWorkspaceSettings;
  updateSettings: (patch: Partial<TlcWorkspaceSettings>) => void;
  exportInventoryCsv: () => void;
  exportWorkspaceJson: () => void;
  importWorkspaceJson: (jsonText: string) => boolean;
  resetToStarterData: () => void;
  toasts: ToastMessage[];
  notify: (title: string, tone?: ToastMessage['tone']) => void;
  dismissToast: (id: string) => void;
  canRevealPhones: boolean;
}

const TlcContext = createContext<TlcContextValue | null>(null);

export const TlcProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const initialLocation = useMemo(() => parseBrowserLocationState(), []);
  const [state, setState] = useState<PersistedWorkspace>(() => loadState());
  const [ownListingData,setOwnListingData] = useState<{
    accountId:string;
    items:Array<PropertyItem & {isLive:boolean|null}>;
    quota?: {
      activeCount: number;
      freeLimit: number;
      remaining: number;
      allowed: boolean;
      paidSlotsEnabled: boolean;
    } | null;
    status:'loading'|'ready'|'error';
  }|null>(null);
  const ownListingRequest = useRef(0);
  const [route, setRouteRaw] = useState<AppRoute>(initialLocation.route);
  const [selectedPropertySlug, setSelectedPropertySlug] = useState<string | null>(
    initialLocation.propertySlug
  );
  const [selectedProjectSlug, setSelectedProjectSlug] = useState<string | null>(
    initialLocation.projectSlug
  );
  const [activeReferral, setActiveReferral] = useState<VerifiedReferralAttribution | null>(null);
  const [myReferralToken, setMyReferralToken] = useState<string | null>(null);
  const [filter, setFilter] = useState<SmartFilterCriteria>(() => {
    if (!initialLocation.directoryRoute) return DEFAULT_FILTER;
    const dir = initialLocation.directoryRoute;
    return {
      ...DEFAULT_FILTER,
      portfolio: 'Commercial',
      tab: dir.tabFilter,
      areaBasis: AreaRateBasis.BUILT_UP,
      locations: dir.locationSlug === 'pune' ? [] : [dir.locationLabel],
    };
  });
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [portalView, setPortalViewRaw] = useState<'public' | 'admin'>('public');
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalTab, setAuthModalTab] = useState<AuthModalTab>('signin');
  const [authModalNotice, setAuthModalNotice] = useState<string | null>(null);
  const pendingRouteRef = useRef<AppRoute | null>(null);
  const [passwordRecoverySession, setPasswordRecoverySession] =
    useState<PasswordRecoverySession | null>(null);
  const [inventoryLoading,setInventoryLoading] = useState(true);
  const [authHydrating, setAuthHydrating] = useState(true);
  const workspaceRequest = useRef(0);
  const adminSummaryRequest = useRef(0);
  const loadedAdminGroups = useRef<Set<string>>(new Set());
  const [inventoryLoadError, setInventoryLoadError] = useState<string | null>(null);
  const [editingUploadProperty, setEditingUploadProperty] = useState<PropertyItem | null>(null);
  const [projectStats, setProjectStats] = useState<ProjectDirectoryStats>({
    total: 0,
    commercial: 0,
    residential: 0,
    source: 'pending',
    fetchedAt: null,
  });
  const [adminSummary, setAdminSummary] = useState<AdminDashboardSummaryPayload | null>(null);
  const [sourceMissingProperties, setSourceMissingProperties] = useState<PropertyItem[]>([]);
  const [dryRunPreview, setDryRunPreview] = useState<MasterSheetDryRunPreview | null>(null);
  const [incompleteInventory, setIncompleteInventory] = useState<IncompleteInventoryRecord[]>([]);
  const [duplicateExclusions, setDuplicateExclusions] = useState<DuplicateLogRecord[]>([]);
  const [incompleteResolvedCount, setIncompleteResolvedCount] = useState<number>(0);
  const [incompleteSyncedAt, setIncompleteSyncedAt] = useState<string | null>(null);
  const [developersState, setDevelopersState] = useState<DeveloperProfile[]>(SEED_DEVELOPERS);

  // Detect Supabase password recovery callback (/auth/reset-callback or recovery hash/token_hash)
  // Keep tokens strictly in memory and immediately scrub them from the browser URL bar.
  useEffect(() => {
    const recovery = extractPasswordRecoveryFromWindow();
    if (!recovery) return;
    setPasswordRecoverySession(recovery);
    setAuthModalTab('reset-confirm');
    setAuthModalOpen(true);
    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', '/auth/reset-callback');
    }
  }, []);

  // Sync browser back/forward navigation for shareable property/project/directory URLs
  useEffect(() => {
    const handlePopState = () => {
      const parsed = parseBrowserLocationState();
      setRouteRaw(parsed.route);
      setSelectedPropertySlug(parsed.propertySlug);
      setSelectedProjectSlug(parsed.projectSlug);
      if (parsed.directoryRoute) {
        const dir = parsed.directoryRoute;
        setFilter({
          ...DEFAULT_FILTER,
          portfolio: 'Commercial',
          tab: dir.tabFilter,
          areaBasis: AreaRateBasis.BUILT_UP,
          locations: dir.locationSlug === 'pune' ? [] : [dir.locationLabel],
        });
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Verify any ?ref= referral token strictly on the server (never trust raw client IDs)
  useEffect(() => {
    let active = true;
    const verifyRef = async () => {
      const parsed = parseBrowserLocationState();
      let candidateToken = parsed.urlRef;
      if (!candidateToken) {
        try {
          const cached = sessionStorage.getItem(ACTIVE_REFERRAL_STORAGE_KEY);
          if (cached) {
            const obj = JSON.parse(cached) as { refToken?: string };
            if (obj?.refToken) candidateToken = obj.refToken;
          }
        } catch {
          // ignore invalid session cache
        }
      }
      if (!candidateToken) return;
      const res = await tlcApi.resolveReferral(candidateToken);
      if (!active) return;
      if (res.ok && res.data?.valid && res.data.attribution) {
        setActiveReferral(res.data.attribution);
        try {
          sessionStorage.setItem(
            ACTIVE_REFERRAL_STORAGE_KEY,
            JSON.stringify(res.data.attribution)
          );
        } catch {
          // ignore storage quota
        }
      } else {
        setActiveReferral(null);
        try {
          sessionStorage.removeItem(ACTIVE_REFERRAL_STORAGE_KEY);
        } catch {
          // ignore storage errors
        }
      }
    };
    void verifyRef();
    return () => {
      active = false;
    };
  }, []);

  // Persist strictly non-sensitive UI preferences (never auth tokens, accounts, or confidential records)
  useEffect(() => {
    try {
      localStorage.setItem(
        UI_PREFS_STORAGE_KEY,
        JSON.stringify({
          theme: state.theme,
        })
      );
    } catch {
      // ignore storage quota errors
    }
  }, [state.theme]);

  useEffect(() => {
    const root = document.documentElement;
    if (state.theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
  }, [state.theme]);

  const notify = (title: string, tone: ToastMessage['tone'] = 'info', current?: () => boolean) => {
    if (current && !current()) return;
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => current && !current() ? prev : [...prev.slice(-3), { id, title, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3500);
  };

  const dismissToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  const activeAccount = useMemo(() => {
    if (state.activeAccountId === 'GUEST') return GUEST_ACCOUNT;
    return (
      state.accounts.find((a) => a.id === state.activeAccountId) ??
      state.accounts[0] ??
      GUEST_ACCOUNT
    );
  }, [state.accounts, state.activeAccountId]);

  const isAuthenticated = activeAccount.role !== UserRole.GUEST;
  const isStaffSession = isInternalStaffRole(activeAccount.role);
  // Bind enquiry callbacks to the rendered account as well as its session epoch.
  // A retained callback cannot dispatch using a later account's credentials.
  const enquiryGeneration = getSessionGeneration();
  const enquiryPrincipal = isAuthenticated
    ? { id: activeAccount.id, role: activeAccount.role, status: activeAccount.status }
    : null;
  const enquiryCurrent = () => isSessionContextCurrent(enquiryGeneration, enquiryPrincipal);

  const resetRootBrowserPathIfDetail = () => {
    if (typeof window === 'undefined') return;
    if (
      /^\/(property|properties|projects|project-admin|tlc-connect|shorts|flex|services|compare|saved|calculators|intelligence|share-intake|intake|add|add-listing|add-property|project-intake|post-property)(?:\/|$)/i.test(window.location.pathname) ||
      parseDirectorySeoPath(window.location.pathname) !== null
    ) {
      const suffix = activeReferral?.refToken
        ? `/?ref=${encodeURIComponent(activeReferral.refToken)}`
        : '/';
      window.history.pushState(null, '', suffix);
    }
  };

  const openPropertyPage = (propertyOrCode: PropertyItem | string) => {
    const matched =
      typeof propertyOrCode === 'string'
        ? findPropertyInListBySlugOrCode(state.properties, propertyOrCode)
        : propertyOrCode;
    const rawKey =
      typeof propertyOrCode === 'string'
        ? propertyOrCode.trim()
        : (propertyOrCode.propertyCode || propertyOrCode.id).trim();
    if (!rawKey) return;
    const seoSlug = matched
      ? buildPropertySeoSlug(matched)
      : slugifySeoToken(rawKey, 180) || rawKey.toLowerCase();
    const lookupKey = matched
      ? (matched.propertyCode || matched.id).trim()
      : rawKey;
    setSelectedPropertySlug(lookupKey);
    setSelectedProjectSlug(null);
    setRouteRaw('property-detail');
    if (typeof window !== 'undefined') {
      const refQuery = activeReferral?.refToken
        ? `?ref=${encodeURIComponent(activeReferral.refToken)}`
        : '';
      window.history.pushState(
        null,
        '',
        `/property/${encodeURIComponent(seoSlug)}${refQuery}`
      );
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const openProjectPage = (projectOrId: DirectoryProject | string) => {
    const matched =
      typeof projectOrId === 'string'
        ? state.projects.find(
            (p) =>
              p.id.trim().toLowerCase() === projectOrId.trim().toLowerCase() ||
              buildSingleProjectSeoSlug(p) === slugifySeoToken(projectOrId, 96)
          ) ?? null
        : projectOrId;
    const rawKey =
      typeof projectOrId === 'string' ? projectOrId.trim() : projectOrId.id.trim();
    if (!rawKey) return;
    const seoSlug = matched
      ? buildSingleProjectSeoSlug(matched)
      : slugifySeoToken(rawKey, 96) || rawKey.toLowerCase();
    setSelectedProjectSlug(matched ? matched.id : rawKey);
    setSelectedPropertySlug(null);
    setRouteRaw('project-detail');
    if (typeof window !== 'undefined') {
      const refQuery = activeReferral?.refToken
        ? `?ref=${encodeURIComponent(activeReferral.refToken)}`
        : '';
      window.history.pushState(
        null,
        '',
        `/projects/${encodeURIComponent(seoSlug)}${refQuery}`
      );
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const openDirectoryPage = (categorySlug: DirectoryCategorySlug, locationSlug = 'pune') => {
    const path = buildDirectorySeoPath(categorySlug, locationSlug);
    const parsed = parseDirectorySeoPath(path);
    setSelectedPropertySlug(null);
    setSelectedProjectSlug(null);
    if (parsed) {
      setFilter({
        ...DEFAULT_FILTER,
        portfolio: 'Commercial',
        tab: parsed.tabFilter,
        areaBasis: AreaRateBasis.BUILT_UP,
        locations: parsed.locationSlug === 'pune' ? [] : [parsed.locationLabel],
      });
    }
    setRouteRaw('explore');
    if (typeof window !== 'undefined') {
      const refQuery = activeReferral?.refToken
        ? `?ref=${encodeURIComponent(activeReferral.refToken)}`
        : '';
      window.history.pushState(null, '', `${path}${refQuery}`);
      window.dispatchEvent(new PopStateEvent('popstate'));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const setPortalView = (view: 'public' | 'admin') => {
    if (view === 'admin' && !isStaffSession) {
      openAuthModal('team');
      return;
    }
    setPortalViewRaw(view);
    resetRootBrowserPathIfDetail();
    if (view === 'public') {
      setRouteRaw('dashboard');
    } else {
      setRouteRaw('role-dashboard');
    }
  };

  const setRoute = (nextRoute: AppRoute) => {
    if (!canAccessRoute(activeAccount.role, nextRoute)) {
      if (isAuthenticated) {
        notify('Your current account role does not have access to this section.', 'warning');
        return;
      }
      if (nextRoute !== 'dashboard') pendingRouteRef.current = nextRoute;
      notify('Please sign in with an authorized role to access this section.', 'warning');
      setAuthModalTab(
        nextRoute === 'upload' || nextRoute === 'my-listings'
          ? 'register'
          : 'signin'
      );
      setAuthModalOpen(true);
      return;
    }
    if (nextRoute !== 'property-detail' && nextRoute !== 'project-detail') {
      if (
        nextRoute === 'explore' ||
        nextRoute === 'projects' ||
        nextRoute === 'project-admin' ||
        nextRoute === 'tlc-connect' ||
        nextRoute === 'shorts' ||
        nextRoute === 'flex' ||
        nextRoute === 'services' ||
        nextRoute === 'compare' ||
        nextRoute === 'saved' ||
        nextRoute === 'brokerage-calc' ||
        nextRoute === 'pune-intel' ||
        nextRoute === 'share-intake'
      ) {
        const path =
          nextRoute === 'explore'
            ? '/properties'
            : nextRoute === 'shorts'
              ? '/shorts'
              : nextRoute === 'flex'
                ? '/flex'
                : nextRoute === 'services'
                  ? '/services'
                  : nextRoute === 'compare'
                    ? '/compare'
                    : nextRoute === 'saved'
                      ? '/saved'
                      : nextRoute === 'brokerage-calc'
                        ? '/calculators'
                        : nextRoute === 'pune-intel'
                          ? '/intelligence'
                          : nextRoute === 'project-admin'
                            ? '/project-admin'
                            : nextRoute === 'tlc-connect'
                              ? '/tlc-connect'
                              : nextRoute === 'share-intake'
                                ? '/share-intake'
                                : '/projects';
        const ref = activeReferral?.refToken;
        if (nextRoute === 'share-intake' && /^\/(share-intake|intake\/share|intake|add)(?:\/|$)/i.test(window.location.pathname)) {
          // Keep current intake pathname and query params (?reviewId=... / ?receiving=1) intact
        } else if (window.location.pathname !== path) {
          window.history.pushState(null, '', path + (ref ? '?ref=' + encodeURIComponent(ref) : ''));
        }
      } else {
        resetRootBrowserPathIfDetail();
      }
    }
    setRouteRaw(nextRoute);
  };

  const currentEmployee = useMemo<EmployeeProfile>(() => {
    const matched = state.employees.find((e) => e.id === state.currentEmployeeId);
    if (isInternalStaffRole(activeAccount.role)) {
      return {
        id: activeAccount.id,
        name: activeAccount.name,
        email: activeAccount.email,
        phone: activeAccount.phone,
        role: activeAccount.role,
        division:
          activeAccount.division === 'External Portal'
            ? 'All Businesses'
            : activeAccount.division,
        pin: activeAccount.passwordOrPin,
        active: activeAccount.status === 'Active',
      };
    }
    if (activeAccount.role === UserRole.GUEST) {
      return {
        id: 'GUEST',
        name: 'Guest Visitor',
        email: 'guest@theleasingcompany.in',
        phone: '',
        role: UserRole.GUEST,
        division: 'All Businesses',
        pin: '',
        active: true,
      };
    }
    return matched ?? {
      id: activeAccount.id,
      name: activeAccount.name,
      email: activeAccount.email,
      phone: activeAccount.phone,
      role: activeAccount.role,
      division: 'All Businesses',
      pin: activeAccount.passwordOrPin,
      active: activeAccount.status === 'Active',
    };
  }, [activeAccount, state.employees, state.currentEmployeeId]);

  const canRevealPhones = useMemo(
    () =>
      portalView === 'admin' &&
      canRevealConfidentialPhones(activeAccount.role, state.settings.revealConfidentialPhones),
    [portalView, activeAccount.role, state.settings.revealConfidentialPhones]
  );

  const openAuthModal = (tab: AuthModalTab = 'signin', notice?: string) => {
    setAuthModalTab(tab);
    setAuthModalNotice(notice ? notice.trim() : null);
    setAuthModalOpen(true);
  };

  const clearPasswordRecoverySession = () => {
    setPasswordRecoverySession(null);
    if (
      typeof window !== 'undefined' &&
      window.location.pathname.replace(/\/+$/, '').toLowerCase() === '/auth/reset-callback'
    ) {
      window.history.replaceState(null, '', '/');
    }
  };

  const closeAuthModal = () => {
    setAuthModalOpen(false);
    setAuthModalNotice(null);
  };

  const applyProjectsResponse = (
    projData: {
      source?: string;
      count?: number;
      commercialCount?: number;
      residentialCount?: number;
      fetchedAt?: string;
      projects: DirectoryProject[];
      centralMediaLibrary: PropertyMediaItem[];
    } | undefined
  ) => {
    if (!projData || !Array.isArray(projData.projects)) return;
    const list = projData.projects;
    const commercial =
      typeof projData.commercialCount === 'number'
        ? projData.commercialCount
        : list.filter((p) => p.division === 'Commercial').length;
    const residential =
      typeof projData.residentialCount === 'number'
        ? projData.residentialCount
        : list.filter((p) => p.division === 'Residential').length;
    setProjectStats({
      total: typeof projData.count === 'number' ? projData.count : list.length,
      commercial,
      residential,
      source: projData.source || 'supabase-postgres',
      fetchedAt: projData.fetchedAt || null,
    });
  };

  const managedUserToAccount = (u: AdminManagedUserRecord): UserAccount => {
    const today = new Date().toISOString().slice(0, 10);
    return {
      id: u.id,
      name: u.name,
      email: u.email,
      phone: u.phone,
      role: u.role,
      division: u.division,
      company: u.company,
      reraNumber: u.reraNumber,
      passwordOrPin: '',
      status: u.status,
      authProvider: isInternalStaffRole(u.role) ? 'staff' : 'email',
      createdAt: today,
    };
  };

  const summaryCacheKey = (accountId: string, role: UserRole) =>
    `tlc_admin_summary_swr:${accountId}:${role}`;

  const readCachedAdminSummary = (accountId: string, role: UserRole): AdminDashboardSummaryPayload | null => {
    if (typeof window === 'undefined') return null;
    try {
      const raw = window.sessionStorage.getItem(summaryCacheKey(accountId, role));
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { savedAt?: number; summary?: AdminDashboardSummaryPayload };
      if (!parsed?.summary || typeof parsed.savedAt !== 'number') return null;
      if (Date.now() - parsed.savedAt > 5 * 60_000) return null;
      return parsed.summary;
    } catch {
      return null;
    }
  };

  const requestAdminSummary = async (
    current: () => boolean,
    staff: boolean,
    cacheAccount?: { id: string; role: UserRole }
  ): Promise<boolean> => {
    if (!staff || !current()) return false;
    const request = ++adminSummaryRequest.current;
    const valid = () => current() && request === adminSummaryRequest.current;
    const summaryRes = await tlcApi.getAdminDashboardSummary();
    if (!valid() || !summaryRes.ok || !summaryRes.data) return false;
    const summary: AdminDashboardSummaryPayload = {
      stats: summaryRes.data.stats,
      projectsSource: summaryRes.data.projectsSource,
      masterSheetSync: summaryRes.data.masterSheetSync,
    };
    setAdminSummary(previous => valid() ? summary : previous);
    const keyAccount = cacheAccount ?? (activeAccount?.id && isInternalStaffRole(activeAccount.role) ? { id: activeAccount.id, role: activeAccount.role } : null);
    if (typeof window !== 'undefined' && keyAccount) {
      try {
        window.sessionStorage.setItem(
          summaryCacheKey(keyAccount.id, keyAccount.role),
          JSON.stringify({ savedAt: Date.now(), summary })
        );
      } catch {
        // Ignore storage quota errors
      }
    }
    return true;
  };

  const refreshAdminSummary = (current = enquiryCurrent) =>
    requestAdminSummary(current, isInternalStaffRole(activeAccount.role));

  const loadIncompleteInventory = async () => {
    if (!canApprovePublish(activeAccount.role)) return;
    const res = await tlcApi.getIncompleteInventory();
    if (res.ok && res.data) {
      setIncompleteInventory(res.data.incompleteRecords || []);
      setDuplicateExclusions(res.data.duplicateRecords || []);
      setIncompleteResolvedCount(res.data.resolvedCount || 0);
      setIncompleteSyncedAt(res.data.syncedAt || null);
    }
  };

  const completeIncompleteProperty: TlcContextValue['completeIncompleteProperty'] = async (
    tempId,
    propertyPatch,
    mode = 'save_reverification'
  ) => {
    const res = await tlcApi.completeIncompleteProperty(tempId, propertyPatch, mode);
    if (!res.ok || !res.data?.item) {
      const msg = res.message || 'Unable to save completed property.';
      notify(msg, 'warning');
      return { ok: false, message: msg };
    }
    const saved = res.data.item;
    setIncompleteInventory((prev) => prev.filter((r) => r.tempId !== tempId));
    setIncompleteResolvedCount((c) => c + 1);
    setState((s) => ({
      ...s,
      properties: [saved, ...s.properties.filter((p) => p.id !== saved.id)],
    }));
    notify(
      mode === 'verify_and_publish'
        ? `${saved.propertyCode} verified and published live.`
        : `${saved.propertyCode} saved to Reverification Required.`,
      'success'
    );
    void refreshAdminSummary();
    return { ok: true, message: 'Completed successfully.' };
  };

  const dismissIncompleteProperty: TlcContextValue['dismissIncompleteProperty'] = async (
    tempId,
    reason
  ) => {
    const res = await tlcApi.dismissIncompleteProperty(tempId, reason);
    if (!res.ok) {
      const msg = res.message || 'Unable to dismiss record.';
      notify(msg, 'warning');
      return { ok: false, message: msg };
    }
    setIncompleteInventory((prev) => prev.filter((r) => r.tempId !== tempId));
    setIncompleteResolvedCount((c) => c + 1);
    notify('Incomplete record dismissed from recovery queue.', 'info');
    void refreshAdminSummary();
    return { ok: true, message: 'Dismissed.' };
  };

  const loadSourceMissingProperties = async () => {
    if (!isInternalStaffRole(activeAccount.role)) return;
    const res = await tlcApi.getSourceMissingProperties();
    if (res.ok && res.data?.items) {
      setSourceMissingProperties(res.data.items);
    }
  };

  const reconfirmSourceMissingProperty: TlcContextValue['reconfirmSourceMissingProperty'] = async (
    id,
    payload
  ) => {
    if (!canApprovePublish(activeAccount.role)) {
      notify('Only authorized TLC Admins or Managers can reconfirm source-missing properties.', 'warning');
      return { ok: false, message: 'Unauthorized role.' };
    }
    const res = await tlcApi.reconfirmSourceMissingProperty(id, payload);
    if (!res.ok || !res.data?.item) {
      const msg = res.message || 'Unable to reconfirm property status.';
      notify(msg, 'warning');
      return { ok: false, message: msg };
    }
    const saved = res.data.item;
    setSourceMissingProperties((prev) => prev.filter((p) => p.id !== saved.id));
    setState((s) => ({
      ...s,
      properties: s.properties.some((p) => p.id === saved.id)
        ? s.properties.map((p) => (p.id === saved.id ? saved : p))
        : [saved, ...s.properties],
    }));
    notify(
      payload.action === 'publish'
        ? `${saved.propertyCode} reconfirmed and published live.`
        : payload.action === 'reverification'
          ? `${saved.propertyCode} moved to Reverification Required.`
          : `${saved.propertyCode} updated (${saved.availabilityStatus}).`,
      'success'
    );
    void refreshAdminSummary();
    return { ok: true, message: 'Updated.' };
  };

  const loadOwnListingSummaries = async (accountId:string, role:UserRole, status:string) => {
    if (!([UserRole.OWNER,UserRole.BROKER,UserRole.DEVELOPER] as UserRole[]).includes(role) || status !== 'Active') return;
    const generation = getSessionGeneration();
    const request = ++ownListingRequest.current;
    setOwnListingData({accountId,items:[],status:'loading'});
    const result = await tlcApi.getMyPropertySummaries().catch(()=>null);
    if (request !== ownListingRequest.current || generation !== getSessionGeneration()) return;
    if (result?.ok && Array.isArray(result.data?.items)) {
      setOwnListingData({
        accountId,
        status:'ready',
        items:result.data.items.filter(p=>p.submittedById===accountId && p.portfolio==='Commercial'),
        quota: result.data.quota ?? null,
      });
    } else setOwnListingData({accountId,items:[],quota:null,status:'error'});
  };
  const refreshOwnListingSummaries = async () => {
    if (!enquiryCurrent()) return;
    await loadOwnListingSummaries(activeAccount.id,activeAccount.role,activeAccount.status);
  };

  // A redacted account summary must never be resubmitted as an entire listing.
  // Send only explicit changed fields; server ownership, validation and review remain authoritative.
  const submitOwnListingEdit: NonNullable<TlcContextValue['submitOwnListingEdit']> = async (id, patch) => {
    if (!isAuthenticated || !enquiryCurrent() || ownListingData?.accountId!==activeAccount.id ||
        ownListingData.status!=='ready' || !ownListingData.items.some(p=>p.id===id&&p.submittedById===activeAccount.id)) return false;
    const allowed = new Set(['priceOrRent','carpetAreaSqFt','builtUpAreaSqFt','furnishing','bathrooms','ceilingHeightFt','powerLoadKw']);
    if (!Object.keys(patch).length || Object.keys(patch).some(key=>!allowed.has(key))) return false;
    const result = await tlcApi.updateProperty(id,patch,false);
    if (!enquiryCurrent()) return false;
    if (!result.ok || result.data?.item?.id!==id || result.data.item.approvalStatus!=='Pending Review' ||
        result.data.item.verificationStatus!==VerificationStatus.PENDING) {
      notify(result.message || 'Edit was not confirmed. Refresh and check your listing before retrying.','warning');
      return false;
    }
    // Remove the now-pending row from cached public discovery immediately.
    setState(s=>({...s,properties:s.properties.filter(p=>p.id!==id)}));
    notify('Changes submitted for TLC review.','success');
    await Promise.all([refreshOwnListingSummaries(),refreshLiveWorkspace()]);
    return true;
  };

  const hydrateAuthenticatedData = async (principal: ServerPrincipal) => {
    const sessionGeneration = getSessionGeneration();
    const canSeeBrokerData = canAccessReverificationInventory(principal.role);
    const isStaff = isInternalStaffRole(principal.role);
    const canSignReferral = principal.role === UserRole.BROKER || isStaff;
    const eagerBrokerData = canSeeBrokerData && !isStaff;
    void loadOwnListingSummaries(principal.id, principal.role, principal.status);

    const [
      pubRes,
      projRes,
      enqRes,
      revPropRes,
      revReqRes,
      , // Brokers lazy-loaded when opening TLC Connect / CRM / Review
      reqRes,
      , // Summary applies independently of the slower workspace requests.
      , // Admin users lazy-loaded inside Settings -> Access & Users / Review -> KYC
      , // Incomplete inventory lazy-loaded inside Legacy archive / Settings -> Data Sync
      , // Central media lazy-loaded inside Upload / Review -> Properties & Media
      , // Source-missing properties lazy-loaded inside Legacy archive / Settings -> Data Sync
      refTokenRes,
      devRes,
    ] = await Promise.all([
      tlcApi.getPublicProperties(),
      tlcApi.getProjects(),
      tlcApi.getEnquiries(),
      eagerBrokerData ? tlcApi.getReverificationProperties() : Promise.resolve(null),
      eagerBrokerData ? tlcApi.getReverificationRequests() : Promise.resolve(null),
      Promise.resolve(null),
      eagerBrokerData ? tlcApi.getBrokerRequirements() : Promise.resolve(null),
      requestAdminSummary(() => sessionGeneration === getSessionGeneration(), isStaff, { id: principal.id, role: principal.role }),
      Promise.resolve(null),
      Promise.resolve(null),
      Promise.resolve(null),
      Promise.resolve(null),
      canSignReferral ? tlcApi.getMyReferralToken() : Promise.resolve(null),
      !isStaff ? tlcApi.getPublicDevelopers().catch(() => null) : Promise.resolve(null),
    ]);

    // Discard private workspace responses from an account that has since changed.
    if (sessionGeneration !== getSessionGeneration()) return;

    const usersRes = null as { ok: boolean; data?: { users: AdminManagedUserRecord[] } } | null;
    const incRes = null as { ok: boolean; data?: { incompleteRecords: IncompleteInventoryRecord[]; duplicateRecords: DuplicateLogRecord[]; resolvedCount: number; syncedAt: string | null } } | null;
    const adminMediaRes = null as { ok: boolean; data?: { items: PropertyMediaItem[] } } | null;
    const sourceMissingRes = null as { ok: boolean; data?: { items: PropertyItem[] } } | null;
    const brkRes = null as { ok: boolean; data?: { items: BrokerProfile[] } } | null;

    if (devRes?.ok && Array.isArray(devRes.data?.developers) && devRes.data.developers.length > 0) {
      setDevelopersState(devRes.data.developers);
    }

    setInventoryLoading(false);
    if (pubRes.ok) {
      setInventoryLoadError(null);
    } else {
      setInventoryLoadError(
        pubRes.message ||
          'Unable to load live verified inventory from the TLC2-Staging database right now.'
      );
    }

    if (projRes.ok) {
      applyProjectsResponse(projRes.data);
    }
    if (incRes?.ok && incRes.data) {
      setIncompleteInventory(incRes.data.incompleteRecords || []);
      setDuplicateExclusions(incRes.data.duplicateRecords || []);
      setIncompleteResolvedCount(incRes.data.resolvedCount || 0);
      setIncompleteSyncedAt(incRes.data.syncedAt || null);
    }
    if (sourceMissingRes?.ok && Array.isArray(sourceMissingRes.data?.items)) {
      setSourceMissingProperties(sourceMissingRes.data.items);
    }
    if (refTokenRes?.ok && refTokenRes.data?.refToken) {
      setMyReferralToken(refTokenRes.data.refToken);
    } else {
      setMyReferralToken(null);
    }

    setState((s) => {
      const mergedPropsMap = new Map<string, PropertyItem>();
      if (pubRes.ok && Array.isArray(pubRes.data?.items)) {
        for (const p of pubRes.data.items) mergedPropsMap.set(p.id, p);
      }
      if (revPropRes?.ok && Array.isArray(revPropRes.data?.items)) {
        for (const p of revPropRes.data.items) mergedPropsMap.set(p.id, p);
      }
      const nextAccounts =
        usersRes?.ok && Array.isArray(usersRes.data?.users)
          ? usersRes.data.users.map(managedUserToAccount)
          : s.accounts;
      const nextCentralMedia =
        adminMediaRes?.ok && Array.isArray(adminMediaRes.data?.items)
          ? adminMediaRes.data.items
          : projRes.ok && Array.isArray(projRes.data?.centralMediaLibrary)
            ? projRes.data.centralMediaLibrary
            : s.centralMediaLibrary;

      return {
        ...s,
        accounts: nextAccounts,
        properties: mergedPropsMap.size > 0 || pubRes.ok ? Array.from(mergedPropsMap.values()) : s.properties,
        projects: projRes.ok && Array.isArray(projRes.data?.projects) ? projRes.data.projects : s.projects,
        centralMediaLibrary: nextCentralMedia,
        enquiries: enqRes.ok && Array.isArray(enqRes.data?.items) ? enqRes.data.items : s.enquiries,
        reverificationRequests:
          revReqRes?.ok && Array.isArray(revReqRes.data?.items)
            ? revReqRes.data.items
            : s.reverificationRequests,
        brokerProfiles:
          brkRes?.ok && Array.isArray(brkRes.data?.items) ? brkRes.data.items : [],
        brokerRequirements:
          reqRes?.ok && Array.isArray(reqRes.data?.items)
            ? reqRes.data.items
            : [],
      };
    });
  };

  const refreshLiveWorkspace = async (forceRefreshProjects = false) => {
    const sessionGeneration = getSessionGeneration();
    const request = ++workspaceRequest.current;
    const current = () => request === workspaceRequest.current && sessionGeneration === getSessionGeneration();
    const inventory = tlcApi.getPublicProperties().then(pubRes => {
      if (!current()) return;
      setInventoryLoading(false);
      if (!pubRes.ok || !Array.isArray(pubRes.data?.items)) {
        setInventoryLoadError(pubRes.message || 'Unable to confirm available inventory.');
        return;
      }
      const properties = pubRes.data.items;
      setInventoryLoadError(null);
      setState(s => current() ? {...s, properties} : s);
    });
    const directory = tlcApi.getProjects(forceRefreshProjects).then(projRes => {
      if (!current() || !projRes.ok) return;
      applyProjectsResponse(projRes.data);
      setState(s => current() ? {
        ...s,
        projects: Array.isArray(projRes.data?.projects) ? projRes.data.projects : s.projects,
        centralMediaLibrary: Array.isArray(projRes.data?.centralMediaLibrary)
          ? projRes.data.centralMediaLibrary : s.centralMediaLibrary,
      } : s);
    });
    await Promise.all([inventory, directory]);
  };

  const applyAuthenticatedPrincipal = async (principal: ServerPrincipal, preservePublicRoute = false) => {
    const acc = principalToUserAccount(principal);
    ownListingRequest.current++;
    loadedAdminGroups.current.clear();
    setOwnListingData(null);
    const cachedSummary = isInternalStaffRole(acc.role) ? readCachedAdminSummary(acc.id, acc.role) : null;
    setAdminSummary(cachedSummary);
    setSourceMissingProperties([]);
    setIncompleteInventory([]);
    setDuplicateExclusions([]);
    setIncompleteResolvedCount(0);
    setIncompleteSyncedAt(null);
    setMyReferralToken(null);
    setDryRunPreview(null);
    setEditingUploadProperty(null);
    setState((s) => ({
      ...s,
      activeAccountId: acc.id,
      compareIds: [],
      shortlistIds: [],
      properties: [],
      centralMediaLibrary: [],
      enquiries: [],
      reverificationRequests: [],
      brokerProfiles: [],
      brokerRequirements: [],
      currentEmployeeId: isInternalStaffRole(acc.role) ? acc.id : 'GUEST',
      accounts: [acc],
    }));
    if (principal.needsOnboarding) {
      setPortalViewRaw('public');
      setAuthModalTab('onboarding');
      setAuthModalOpen(true);
      await hydrateAuthenticatedData(principal);
      return;
    }
    const pendingTarget = pendingRouteRef.current;
    pendingRouteRef.current = null;
    const canUsePending = Boolean(pendingTarget && canAccessRoute(acc.role, pendingTarget));
    const keepRoute =
      preservePublicRoute &&
      (route === 'property-detail' || route === 'project-detail' || route === 'share-intake');
    const targetRoute = canUsePending && pendingTarget
      ? pendingTarget
      : keepRoute
        ? route
        : getDefaultRouteForRole(acc.role);
    const useAdminPortal =
      isInternalStaffRole(acc.role) &&
      targetRoute !== 'property-detail' &&
      targetRoute !== 'project-detail';
    setPortalViewRaw(useAdminPortal ? 'admin' : 'public');
    if (targetRoute !== route) setRouteRaw(targetRoute);
    setAuthModalOpen(false);
    await hydrateAuthenticatedData(principal);
  };

  // Lazy-load secondary admin datasets only when their respective route is opened
  useEffect(() => {
    if (!isAuthenticated || !isInternalStaffRole(activeAccount.role)) return;
    const generation = getSessionGeneration();
    const canAdmin = canApprovePublish(activeAccount.role);
    const key = (group: string) => `${generation}:${group}`;

    if (
      (route === 'reverification' || route === 'explore') &&
      !loadedAdminGroups.current.has(key('reverification'))
    ) {
      loadedAdminGroups.current.add(key('reverification'));
      void Promise.all([
        tlcApi.getReverificationProperties().catch(() => null),
        route === 'reverification' ? tlcApi.getReverificationRequests().catch(() => null) : Promise.resolve(null),
      ]).then(([revPropRes, revReqRes]) => {
        if (generation !== getSessionGeneration()) return;
        setState((s) => {
          const map = new Map<string, PropertyItem>(s.properties.map((p) => [p.id, p]));
          if (revPropRes?.ok && Array.isArray(revPropRes.data?.items)) {
            for (const p of revPropRes.data.items) map.set(p.id, p);
          }
          return {
            ...s,
            properties: Array.from(map.values()),
            reverificationRequests:
              revReqRes?.ok && Array.isArray(revReqRes.data?.items)
                ? revReqRes.data.items
                : s.reverificationRequests,
          };
        });
      });
    }

    if (
      canAdmin &&
      (route === 'tlc-connect' || route === 'crm' || route === 'enquiries') &&
      !loadedAdminGroups.current.has(key('brokers'))
    ) {
      loadedAdminGroups.current.add(key('brokers'));
      void tlcApi.getBrokers().catch(() => null).then((brkRes) => {
        if (generation !== getSessionGeneration() || !brkRes?.ok || !Array.isArray(brkRes.data?.items)) return;
        setState((s) => ({ ...s, brokerProfiles: brkRes.data!.items }));
      });
    }

    if (
      (route === 'matcher' || route === 'tlc-connect' || route === 'reverification') &&
      !loadedAdminGroups.current.has(key('requirements'))
    ) {
      loadedAdminGroups.current.add(key('requirements'));
      void tlcApi.getBrokerRequirements().catch(() => null).then((reqRes) => {
        if (generation !== getSessionGeneration() || !reqRes?.ok || !Array.isArray(reqRes.data?.items)) return;
        setState((s) => ({ ...s, brokerRequirements: reqRes.data!.items }));
      });
    }

    if (
      canAdmin &&
      (route === 'upload' || route === 'share-intake') &&
      !loadedAdminGroups.current.has(key('central-media'))
    ) {
      loadedAdminGroups.current.add(key('central-media'));
      void tlcApi.getAdminCentralMedia().catch(() => null).then((mediaRes) => {
        if (generation !== getSessionGeneration() || !mediaRes?.ok || !Array.isArray(mediaRes.data?.items)) return;
        setState((s) => ({ ...s, centralMediaLibrary: mediaRes.data!.items }));
      });
    }

    if (
      (route === 'projects' || route === 'project-detail') &&
      !loadedAdminGroups.current.has(key('developers'))
    ) {
      loadedAdminGroups.current.add(key('developers'));
      void tlcApi.getPublicDevelopers().catch(() => null).then((devRes) => {
        if (generation !== getSessionGeneration() || !devRes?.ok || !Array.isArray(devRes.data?.developers) || devRes.data.developers.length === 0) return;
        setDevelopersState(devRes.data.developers);
      });
    }
  }, [route, isAuthenticated, activeAccount.id, activeAccount.role]);

  useEffect(() => {
    let active = true;
    const bootstrap = async () => {
      try {
        if (extractPasswordRecoveryFromWindow()) {
          await refreshLiveWorkspace(false);
          return;
        }
        const sessionGeneration = getSessionGeneration();
        const restored = await restoreSession();
        if (!active || sessionGeneration !== getSessionGeneration()) return;
        const principal = restored.data?.data?.principal;
        if (restored.ok && principal) await applyAuthenticatedPrincipal(principal, true);
        else await refreshLiveWorkspace(false);
      } catch {
        if (active) setInventoryLoading(false);
      } finally {
        if (active) setAuthHydrating(false);
      }
    };
    void bootstrap();
    return () => { active = false; };
  }, []);

  const signInWithEmail = async (
    email: string,
    passwordOrPin: string,
    requireStaff = false
  ): Promise<{ ok: boolean; message: string }> => {
    const res = await tlcApi.login(email, passwordOrPin, requireStaff);
    const principal = res.data?.data?.principal;
    if (!res.ok || !principal) {
      return { ok: false, message: res.message || 'Sign-in failed. Verify your credentials.' };
    }
    await applyAuthenticatedPrincipal(principal, !requireStaff);
    notify(`Signed in as ${principal.name} (${principal.role})`, 'success');
    return { ok: true, message: res.message || 'Signed in successfully.' };
  };

  const sendMobileOtp = async (phone: string): Promise<{ ok: boolean; message: string }> => {
    const res = await tlcApi.sendPhoneOtp(phone);
    if (!res.ok) {
      return { ok: false, message: res.message || 'Unable to send SMS OTP.' };
    }
    notify(res.message || 'Verification OTP sent via SMS.', 'info');
    return { ok: true, message: res.message || 'Verification OTP sent via SMS.' };
  };

  const verifyMobileOtp = async (
    phone: string,
    otp: string
  ): Promise<{ ok: boolean; message: string }> => {
    const res = await tlcApi.verifyPhoneOtp(phone, otp);
    const principal = res.data?.data?.principal;
    if (!res.ok || !principal) {
      return { ok: false, message: res.message || 'Invalid or expired OTP.' };
    }
    await applyAuthenticatedPrincipal(principal, true);
    notify(`Signed in via SMS OTP as ${principal.name}`, 'success');
    return { ok: true, message: res.message || 'Signed in via OTP.' };
  };

  const claimDeveloperRepInvite: TlcContextValue['claimDeveloperRepInvite'] = async (
    token,
    name,
    mobile
  ) => {
    const res = await tlcApi.activateDeveloperRepInvite(token, { name, mobile });
    const data = res.data?.data;
    if (!res.ok || !data?.principal) {
      return {
        ok: false,
        message: res.message || 'This invite link is invalid, expired, or has already been claimed.',
      };
    }
    await applyAuthenticatedPrincipal(data.principal, true);
    if (data.projectSlug || data.projectId) {
      openProjectPage(data.projectSlug || data.projectId);
    }
    notify(`Project access activated for ${data.projectName} (${data.designation})`, 'success');
    return {
      ok: true,
      message: res.message || 'Access activated.',
      projectId: data.projectId,
      projectSlug: data.projectSlug,
    };
  };

  const registerAccount: TlcContextValue['registerAccount'] = async (payload) => {
    const res = await tlcApi.register({
      name: payload.name,
      email: payload.email,
      phone: payload.phone,
      role: payload.role,
      password: payload.passwordOrPin,
      company: payload.company,
      reraNumber: payload.reraNumber,
      deferredOnboarding: payload.deferredOnboarding,
    });
    if (!res.ok) {
      return { ok: false, message: res.message || 'Unable to create account.' };
    }
    const principal = res.data?.data?.principal;
    const hasSession = Boolean(principal && res.data?.data?.accessToken);
    if (hasSession && principal) {
      await applyAuthenticatedPrincipal(principal, true);
    }
    notify(res.message || 'Account registered.', 'success');
    return {
      ok: true,
      message: res.message || 'Account registered.',
      needsEmailVerification: !hasSession,
    };
  };

  const resendVerificationEmail: TlcContextValue['resendVerificationEmail'] = async (email) => {
    const res = await tlcApi.resendVerification(email);
    if (!res.ok) {
      return {
        ok: false,
        message: res.message || 'Could not resend verification email.',
        retryAfterSeconds: res.data?.retryAfterSeconds,
      };
    }
    return {
      ok: true,
      message: res.message || 'If an unverified account exists for that email, a verification link has been sent.',
    };
  };

  const completeOnboarding: TlcContextValue['completeOnboarding'] = async (payload) => {
    const res = await tlcApi.completeOnboarding(payload);
    const updated = res.data?.data?.principal;
    if (!res.ok || !updated) {
      return { ok: false, message: res.message || 'Could not save your profile.' };
    }
    const nextAcc = principalToUserAccount({ ...updated, needsOnboarding: false });
    setState((s) => ({
      ...s,
      activeAccountId: nextAcc.id,
      accounts: [nextAcc],
    }));
    const pendingTarget = pendingRouteRef.current;
    pendingRouteRef.current = null;
    const inviteRedirectExplore =
      typeof window !== 'undefined' &&
      nextAcc.role === UserRole.BROKER &&
      (() => {
        const sp = new URLSearchParams(window.location.search);
        return sp.get('redirect') === 'explore' || sp.get('inviteRole') === 'broker';
      })();
    const targetRoute =
      pendingTarget && canAccessRoute(nextAcc.role, pendingTarget)
        ? pendingTarget
        : inviteRedirectExplore
          ? 'explore'
          : getDefaultRouteForRole(nextAcc.role);
    setPortalViewRaw(isInternalStaffRole(nextAcc.role) ? 'admin' : 'public');
    setRouteRaw(targetRoute);
    setAuthModalOpen(false);
    notify(res.message || 'Profile setup complete.', 'success');
    await hydrateAuthenticatedData({ ...updated, needsOnboarding: false });
    return { ok: true, message: res.message || 'Profile setup complete.' };
  };

  const updateOwnProfile: TlcContextValue['updateOwnProfile'] = async (patch) => {
    const res = await tlcApi.updateMyProfile(patch);
    if (!res.ok) {
      return { ok: false, message: res.message || 'Could not update profile.' };
    }
    const profile = (res.data?.profile || {}) as {
      name?: string;
      phone?: string;
      company?: string;
      reraNumber?: string;
    };
    setState((s) => ({
      ...s,
      accounts: s.accounts.map((a) =>
        a.id === s.activeAccountId
          ? {
              ...a,
              name: typeof profile.name === 'string' && profile.name ? profile.name : a.name,
              phone: typeof profile.phone === 'string' ? profile.phone : a.phone,
              company:
                typeof profile.company === 'string'
                  ? profile.company || undefined
                  : patch.company !== undefined
                    ? patch.company.trim() || undefined
                    : a.company,
              reraNumber:
                typeof profile.reraNumber === 'string'
                  ? profile.reraNumber || undefined
                  : a.reraNumber,
            }
          : a
      ),
    }));
    notify('Profile updated.', 'success');
    return { ok: true, message: 'Profile updated.' };
  };

  const resetPassword = async (identifier: string): Promise<{ ok: boolean; message: string }> => {
    const res = await tlcApi.requestPasswordReset(identifier);
    if (!res.ok) {
      return { ok: false, message: res.message || 'Unable to dispatch password reset email.' };
    }
    notify(res.message || 'Password reset email sent.', 'success');
    return { ok: true, message: res.message || 'Password reset email sent.' };
  };

  const confirmPasswordReset = async (
    newPassword: string
  ): Promise<{ ok: boolean; message: string }> => {
    if (!passwordRecoverySession || (!passwordRecoverySession.accessToken && !passwordRecoverySession.tokenHash)) {
      return {
        ok: false,
        message: 'Recovery link is missing or expired. Request a new password reset email.',
      };
    }
    const res = await tlcApi.confirmPasswordReset({
      accessToken: passwordRecoverySession.accessToken,
      refreshToken: passwordRecoverySession.refreshToken,
      tokenHash: passwordRecoverySession.tokenHash,
      type: passwordRecoverySession.type,
      newPassword,
    });
    if (!res.ok) {
      return {
        ok: false,
        message: res.message || 'Unable to update password. Please request a fresh reset link.',
      };
    }
    clearPasswordRecoverySession();
    notify(res.message || 'Password updated successfully.', 'success');
    return { ok: true, message: res.message || 'Password updated successfully.' };
  };

  const switchAccount = (accountId: string) => {
    if (accountId === 'GUEST') {
      void signOut();
      return;
    }
    notify(
      'Direct account switching is disabled. Sign in with verified Supabase credentials.',
      'warning'
    );
  };

  const updateAccountStatus = async (accountId: string, status: AccountStatus) => {
    const previous = state.accounts;
    setState((s) => ({
      ...s,
      accounts: s.accounts.map((a) => (a.id === accountId ? { ...a, status } : a)),
    }));
    const res = await tlcApi.updateAdminUser(accountId, { status });
    if (!res.ok) {
      setState((s) => ({ ...s, accounts: previous }));
      notify(res.message || 'Unable to update account status in database.', 'warning');
      return;
    }
    notify(`Account status set to ${status}`, 'success');
    const summaryRes = await tlcApi.getAdminDashboardSummary();
    if (summaryRes.ok && summaryRes.data) {
      setAdminSummary({
        stats: summaryRes.data.stats,
        projectsSource: summaryRes.data.projectsSource,
        masterSheetSync: summaryRes.data.masterSheetSync,
      });
    }
  };

  const updateAccountRole = async (accountId: string, role: UserRole) => {
    const previous = state.accounts;
    setState((s) => ({
      ...s,
      accounts: s.accounts.map((a) =>
        a.id === accountId
          ? {
              ...a,
              role,
              division: isInternalStaffRole(role) ? 'All Businesses' : 'External Portal',
            }
          : a
      ),
    }));
    const res = await tlcApi.updateAdminUser(accountId, { role });
    if (!res.ok) {
      setState((s) => ({ ...s, accounts: previous }));
      notify(res.message || 'Unable to update user role in database.', 'warning');
      return;
    }
    notify(`Account role updated to ${role}`, 'success');
  };

  const clearAuthenticatedWorkspace = () => {
    ownListingRequest.current++;
    loadedAdminGroups.current.clear();
    if (typeof window !== 'undefined') {
      try {
        for (let i = window.sessionStorage.length - 1; i >= 0; i--) {
          const k = window.sessionStorage.key(i);
          if (k && k.startsWith('tlc_admin_summary_swr:')) {
            window.sessionStorage.removeItem(k);
          }
        }
      } catch {
        // Ignore storage errors
      }
    }
    setOwnListingData(null);
    setAdminSummary(null);
    setEditingUploadProperty(null);
    setSourceMissingProperties([]);
    setMyReferralToken(null);
    setDryRunPreview(null);
    setIncompleteInventory([]);
    setDuplicateExclusions([]);
    setIncompleteResolvedCount(0);
    setIncompleteSyncedAt(null);
    pendingRouteRef.current = null;
    setState((s) => ({
      ...s,
      activeAccountId: 'GUEST',
      compareIds: [],
      shortlistIds: [],
      currentEmployeeId: 'GUEST',
      accounts: [],
      properties: [],
      centralMediaLibrary: [],
      brokerProfiles: [],
      brokerRequirements: [],
      reverificationRequests: [],
      enquiries: [],
    }));
    setPortalViewRaw('public');
    resetRootBrowserPathIfDetail();
    setRouteRaw('dashboard');
  };

  useEffect(() => {
    const onInvalidated = () => {
      clearAuthenticatedWorkspace();
      openAuthModal('signin');
      notify('Session or account permissions changed. Please sign in again.', 'warning');
      void refreshLiveWorkspace(false);
    };
    window.addEventListener(SESSION_INVALIDATED_EVENT, onInvalidated);
    return () => window.removeEventListener(SESSION_INVALIDATED_EVENT, onInvalidated);
  }, []);

  const signOut = async () => {
    const logoutResult = await tlcApi.logout();
    clearAuthenticatedWorkspace();
    if (logoutResult.ok) notify('Signed out', 'info');
    else notify('Local session cleared, but server sign-out was not confirmed. Reconnect and sign out before leaving this device.', 'warning');
    void refreshLiveWorkspace(false);
  };

  const runMasterSheetDryRun = async (): Promise<{
    ok: boolean;
    preview?: MasterSheetDryRunPreview;
    message?: string;
  }> => {
    const res = await tlcApi.dryRunMasterSheetSync();
    if (!res.ok || !res.data?.preview) {
      const msg = res.message || 'Master Sheet dry-run preview failed.';
      notify(msg, 'warning');
      return { ok: false, message: msg };
    }
    setDryRunPreview(res.data.preview);
    notify(
      `Dry-run complete: ${res.data.preview.summary.eligibleCount} eligible (${res.data.preview.summary.reverificationRequiredCount} reverification, ${res.data.preview.summary.duplicateCount} duplicates, ${res.data.preview.summary.incompleteCount} incomplete)`,
      'info'
    );
    const summaryRes = await tlcApi.getAdminDashboardSummary();
    if (summaryRes.ok && summaryRes.data) {
      setAdminSummary({
        stats: summaryRes.data.stats,
        projectsSource: summaryRes.data.projectsSource,
        masterSheetSync: summaryRes.data.masterSheetSync,
      });
    }
    return { ok: true, preview: res.data.preview };
  };

  const syncMasterSheetFromServer = async (): Promise<{ ok: boolean; message: string }> => {
    const res = await tlcApi.syncMasterSheet();
    if (!res.ok) {
      const msg = res.message || 'Master Sheet synchronization failed.';
      notify(msg, 'warning');
      return { ok: false, message: msg };
    }
    const stats = res.data?.stats;
    const missingNote =
      stats?.sourceMissingMovedCount && stats.sourceMissingMovedCount > 0
        ? ` · ${stats.sourceMissingMovedCount} absent from sheet moved to Admin Review`
        : '';
    const msg = stats
      ? `Synced Master Sheet: ${stats.verifiedProperties} confirmed, ${stats.reverificationProperties} reverification, ${stats.projectsCount} projects, ${stats.brokersCount} brokers${missingNote}.`
      : 'Master Sheet synchronized successfully.';
    notify(msg, 'success');
    setDryRunPreview(null);
    if (activeAccount.role !== UserRole.GUEST) {
      await hydrateAuthenticatedData({
        id: activeAccount.id,
        email: activeAccount.email,
        name: activeAccount.name,
        phone: activeAccount.phone,
        role: activeAccount.role,
        status: activeAccount.status,
        company: activeAccount.company,
        reraNumber: activeAccount.reraNumber,
        division: activeAccount.division,
        authProvider: activeAccount.authProvider,
        tokenVerified: true,
      });
    } else {
      await refreshLiveWorkspace(true);
    }
    return { ok: true, message: msg };
  };

  const fetchConfidentialVault = async (idOrCode: string) => {
    const res = await tlcApi.getConfidentialVault(idOrCode);
    if (!res.ok || !res.data?.vault) {
      return { ok: false, message: res.message || 'Unable to load confidential property vault.' };
    }
    return { ok: true, vault: res.data.vault };
  };

  const startUploadProperty = (prefill: PropertyItem | null = null) => {
    if (!canAccessRoute(activeAccount.role, 'upload')) {
      pendingRouteRef.current = 'share-intake';
      notify('Please sign in or register as an Owner, Broker, Developer, or Staff to upload.', 'warning');
      openAuthModal('register');
      return;
    }
    setEditingUploadProperty(prefill);
    if (!prefill && canAccessRoute(activeAccount.role, 'share-intake')) {
      setRoute('share-intake');
      return;
    }
    setRouteRaw('upload');
  };

  const clearEditingUploadProperty = () => setEditingUploadProperty(null);

  const toggleTheme = () => {
    setState((s) => ({ ...s, theme: s.theme === 'light' ? 'dark' : 'light' }));
  };

  const resetFilter = () => setFilter(DEFAULT_FILTER);

  const toggleFavorite = (id: string) => {
    setState((s) => ({
      ...s,
      properties: s.properties.map((p) =>
        p.id === id ? { ...p, isFavorite: !p.isFavorite } : p
      ),
    }));
  };

  const toggleCompare = (id: string) => {
    setState((s) => {
      if (s.compareIds.includes(id)) {
        return { ...s, compareIds: s.compareIds.filter((x) => x !== id) };
      }
      if (s.compareIds.length >= COMPARISON_LIMIT) {
        notify(`Comparison supports up to ${COMPARISON_LIMIT} properties at once.`, 'warning');
        return s;
      }
      return { ...s, compareIds: [...s.compareIds, id] };
    });
  };

  const clearCompare = () => setState((s) => ({ ...s, compareIds: [] }));

  const toggleShortlist = (id: string) => {
    setState((s) => ({
      ...s,
      shortlistIds: s.shortlistIds.includes(id)
        ? s.shortlistIds.filter((x) => x !== id)
        : [...s.shortlistIds, id],
    }));
  };

  const clearShortlist = () => setState((s) => ({ ...s, shortlistIds: [] }));

  const upsertProperty = async (
    item: PropertyItem,
    editing = false,
    options?: { confirmDistinctUnit?: boolean }
  ) => {
    const nowDate = new Date().toISOString().slice(0, 10);
    if (!isAuthenticated) {
      notify('Sign in again to save. Your form is still open.', 'warning');
      return null;
    }
    // An editor retained across an account switch must not submit as the next user.
    const listingSessionCurrent = () => isSessionContextCurrent(enquiryGeneration, enquiryPrincipal);
    if (!listingSessionCurrent()) return null;
    const exists = editing || state.properties.some(p => p.id === item.id);
    const adminConfirmedDistinct = Boolean(options?.confirmDistinctUnit && canApprovePublish(activeAccount.role));
    if (!exists && item.approvalStatus !== 'Draft') {
      const localDuplicates = findPotentialDuplicates(item, state.properties);
      const exactCode = localDuplicates.find((d) => d.reason === 'Exact Property Code');
      if (exactCode) {
        notify(`Duplicate property code blocked: ${exactCode.property.propertyCode} (${exactCode.property.projectName}).`, 'warning');
        return null;
      }
      const blockingUnit = localDuplicates.find((d) => d.reason === 'Same Project, Unit & Category');
      if (blockingUnit && !adminConfirmedDistinct) {
        notify(`Duplicate unit blocked: ${blockingUnit.property.propertyCode} (${blockingUnit.property.projectName}).`, 'warning');
        return null;
      }
    }
    const publish = item.approvalStatus === 'Approved' && item.verificationStatus === VerificationStatus.VERIFIED;
    const enforceNonDraftGates = item.approvalStatus !== 'Draft' && !isClosedOrArchived(item);
    const res = exists
      ? await tlcApi.updateProperty(item.id, item, publish, {
          confirmDistinctUnit: adminConfirmedDistinct,
          enforceDuplicateCheck: enforceNonDraftGates,
          enforceCompleteness: enforceNonDraftGates,
        })
      : await tlcApi.createProperty(item, publish, {
          confirmDistinctUnit: adminConfirmedDistinct,
          enforceDuplicateCheck: enforceNonDraftGates,
          enforceCompleteness: enforceNonDraftGates,
        });
    if (!listingSessionCurrent()) return null;
    const persisted = res.data?.item;
    const companion = !exists && 'secondListing' in item ? (res.data as {companion?:PropertyItem}|undefined)?.companion : undefined;
    if ('secondListing' in item && (!companion?.id || companion.id===persisted?.id)) {
      notify('Both listings could not be confirmed. Check My Listings before retrying.','warning');
      return null;
    }
    if (!res.ok || !persisted || (exists && persisted.id !== item.id) ||
        (publish && (persisted.approvalStatus !== 'Approved' || persisted.verificationStatus !== VerificationStatus.VERIFIED))) {
      notify(res.message || 'Save was not confirmed. Check the listing before retrying.', 'warning');
      return null;
    }

    setState((s) => {
      if (s.activeAccountId !== activeAccount.id) return s;
      const hasExisting = s.properties.some((p) => p.id === persisted.id);
      const nextList = hasExisting
        ? s.properties.map((p) => (p.id === persisted.id ? { ...persisted, lastUpdated: nowDate } : p))
        : [{ ...persisted, dateAdded: persisted.dateAdded || nowDate, lastUpdated: nowDate }, ...s.properties];

      // Sync any PROJECT or TOWER scoped media items from this property into centralMediaLibrary
      const sharedFromProp = (persisted.mediaItems || []).filter((m) => {
        const sc = m.scope || suggestScopeForCategory(m.category);
        return sc === 'PROJECT' || sc === 'TOWER';
      });

      let nextCentral = [...s.centralMediaLibrary];
      const matchedProj = matchProjectForProperty(persisted, s.projects);

      for (const sm of sharedFromProp) {
        const enriched: PropertyMediaItem = {
          ...sm,
          scope: sm.scope || suggestScopeForCategory(sm.category),
          projectId: sm.projectId || matchedProj?.id || persisted.projectId,
          projectName: sm.projectName || matchedProj?.officialName || persisted.projectName,
          towerName: sm.towerName || persisted.towerName,
          propertyId: persisted.id,
          propertyCode: persisted.propertyCode,
          uploadedBy: sm.uploadedBy || activeAccount.name,
          uploadedByRole: sm.uploadedByRole || activeAccount.role,
        };
        const idx = nextCentral.findIndex((c) => c.id === enriched.id || c.url === enriched.url);
        if (idx >= 0) {
          nextCentral[idx] = { ...nextCentral[idx], ...enriched };
        } else {
          nextCentral = [enriched, ...nextCentral];
        }
      }

      return { ...s, properties: companion ? [companion,...nextList.filter(p=>p.id!==companion.id)] : nextList, centralMediaLibrary: nextCentral };
    });
    void refreshAdminSummary();
    void refreshOwnListingSummaries();
    return persisted;
  };

  const upsertCentralMedia = async (media: PropertyMediaItem) => {
    let persisted = media;
    if (isAuthenticated) {
      const res = await tlcApi.upsertCentralMedia(media);
      if (!res.ok || !res.data?.item) {
        notify(res.message || 'Unable to save photograph to centralized media storage.', 'warning');
        return false;
      }
      persisted = res.data.item;
    }

    setState((s) => {
      const exists = s.centralMediaLibrary.some(
        (m) =>
          m.id === persisted.id ||
          m.url === persisted.url ||
          (persisted.checksum && m.checksum && m.checksum === persisted.checksum)
      );
      const next = exists
        ? s.centralMediaLibrary.map((m) =>
            m.id === persisted.id ||
            m.url === persisted.url ||
            (persisted.checksum && m.checksum && m.checksum === persisted.checksum)
              ? { ...m, ...persisted }
              : m
          )
        : [{ ...persisted, displayOrder: persisted.displayOrder ?? 0 }, ...s.centralMediaLibrary];
      return { ...s, centralMediaLibrary: next };
    });
    notify(`Media saved to Centralized Project Library (${persisted.scope || 'PROJECT'})`, 'success');
    return true;
  };

  const deleteCentralMedia = async (mediaId: string) => {
    if (!canApprovePublish(activeAccount.role)) {
      notify('Only Managers or Admins can delete centralized project media.', 'warning');
      return;
    }
    if (isAuthenticated) {
      const res = await tlcApi.deleteCentralMedia(mediaId);
      if (!res.ok) {
        notify(res.message || 'Unable to delete centralized photograph.', 'warning');
        return;
      }
    }
    setState((s) => ({
      ...s,
      centralMediaLibrary: s.centralMediaLibrary.filter((m) => m.id !== mediaId),
      properties: s.properties.map((p) =>
        p.mediaItems
          ? {
              ...p,
              mediaItems: p.mediaItems.filter((m) => m.id !== mediaId),
            }
          : p
      ),
    }));
    notify('Removed photograph from Centralized Library & synced all linked listings', 'info');
  };

  const reorderCentralMedia = async (draggedId: string, targetId: string) => {
    if (!draggedId || !targetId || draggedId === targetId) return;
    let nextIds: string[] = [];
    setState((s) => {
      const list = [...s.centralMediaLibrary];
      const fromIdx = list.findIndex((m) => m.id === draggedId);
      const toIdx = list.findIndex((m) => m.id === targetId);
      if (fromIdx < 0 || toIdx < 0) return s;
      const [moved] = list.splice(fromIdx, 1);
      list.splice(toIdx, 0, moved);
      const normalized = list.map((item, idx) => ({ ...item, displayOrder: idx }));
      nextIds = normalized.map((item) => item.id);
      return { ...s, centralMediaLibrary: normalized };
    });
    if (isAuthenticated && nextIds.length > 0 && canApprovePublish(activeAccount.role)) {
      await tlcApi.reorderCentralMedia(nextIds);
    }
    notify('Reordered project gallery — updated order synced across all linked listings', 'success');
  };

  const approveOrRejectMedia = async (mediaId: string, decision: 'Approved' | 'Rejected') => {
    if (!canApprovePublish(activeAccount.role)) {
      notify('Only Managers or Admins can approve/reject media.', 'warning');
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    const isCentral = state.centralMediaLibrary.some((m) => m.id === mediaId);

    if (isAuthenticated && isCentral) {
      const res = await tlcApi.patchCentralMedia(mediaId, {
        approvalStatus: decision,
        approvedForPublic: decision === 'Approved',
        approvedAt: decision === 'Approved' ? today : undefined,
        approvedBy: decision === 'Approved' ? activeAccount.name : undefined,
      });
      if (!res.ok) {
        notify(res.message || 'Unable to update photograph approval status.', 'warning');
        return;
      }
    }

    if (isAuthenticated) {
      const owningProp = state.properties.find((p) =>
        (p.mediaItems || []).some((m) => m.id === mediaId)
      );
      if (owningProp) {
        const updatedUnitItems = (owningProp.mediaItems || []).map((m) =>
          m.id === mediaId
            ? {
                ...m,
                approvalStatus: decision,
                approvedForPublic: decision === 'Approved',
                approvedAt: decision === 'Approved' ? today : undefined,
                approvedBy: decision === 'Approved' ? activeAccount.name : undefined,
              }
            : m
        );
        await tlcApi.updateProperty(owningProp.id, { mediaItems: updatedUnitItems });
      }
    }

    setState((s) => ({
      ...s,
      centralMediaLibrary: s.centralMediaLibrary.map((m) =>
        m.id === mediaId
          ? {
              ...m,
              approvalStatus: decision,
              approvedForPublic: decision === 'Approved',
              approvedAt: decision === 'Approved' ? today : undefined,
              approvedBy: decision === 'Approved' ? activeAccount.name : undefined,
            }
          : m
      ),
      properties: s.properties.map((p) =>
        p.mediaItems
          ? {
              ...p,
              mediaItems: p.mediaItems.map((m) =>
                m.id === mediaId
                  ? {
                      ...m,
                      approvalStatus: decision,
                      approvedForPublic: decision === 'Approved',
                      approvedAt: decision === 'Approved' ? today : undefined,
                      approvedBy: decision === 'Approved' ? activeAccount.name : undefined,
                    }
                  : m
              ),
            }
          : p
      ),
    }));
    notify(
      decision === 'Approved'
        ? 'Photograph approved — now live across eligible listings & project gallery'
        : 'Photograph rejected and hidden from public views',
      decision === 'Approved' ? 'success' : 'info'
    );
  };

  const reclassifyTimersRef = React.useRef<Record<string, number>>({});

  const reclassifyCentralMedia = (mediaId: string, patch: Partial<PropertyMediaItem>) => {
    setState((s) => ({
      ...s,
      centralMediaLibrary: s.centralMediaLibrary.map((m) =>
        m.id === mediaId ? { ...m, ...patch } : m
      ),
      properties: s.properties.map((p) =>
        p.mediaItems
          ? {
              ...p,
              mediaItems: p.mediaItems.map((m) =>
                m.id === mediaId ? { ...m, ...patch } : m
              ),
            }
          : p
      ),
    }));

    if (isAuthenticated && canApprovePublish(activeAccount.role)) {
      const isCentral = state.centralMediaLibrary.some((m) => m.id === mediaId);
      if (isCentral) {
        const keys = Object.keys(patch);
        const isTypingOnly = keys.length === 1 && keys[0] === 'caption';
        if (reclassifyTimersRef.current[mediaId]) {
          window.clearTimeout(reclassifyTimersRef.current[mediaId]);
        }
        reclassifyTimersRef.current[mediaId] = window.setTimeout(() => {
          void tlcApi.patchCentralMedia(mediaId, patch);
        }, isTypingOnly ? 550 : 80);
      }
    }
    if (!('caption' in patch) || Object.keys(patch).length > 1) {
      notify('Media scope & category updated', 'success');
    }
  };

  const setProjectCoverMedia = async (mediaId: string, projectNameOrId: string) => {
    const targetKey = normalizeProjectKey(projectNameOrId);
    if (isAuthenticated && canApprovePublish(activeAccount.role)) {
      const res = await tlcApi.patchCentralMedia(mediaId, {
        isProjectCover: true,
        approvalStatus: 'Approved',
        approvedForPublic: true,
      });
      if (!res.ok) {
        notify(res.message || 'Unable to set canonical project cover.', 'warning');
        return;
      }
    }
    setState((s) => ({
      ...s,
      centralMediaLibrary: s.centralMediaLibrary.map((m) => {
        const sameProject =
          m.projectId === projectNameOrId ||
          normalizeProjectKey(m.projectName) === targetKey;
        if (!sameProject) return m;
        return {
          ...m,
          isProjectCover: m.id === mediaId,
          approvalStatus: m.id === mediaId ? 'Approved' : m.approvalStatus,
          approvedForPublic: m.id === mediaId ? true : m.approvedForPublic,
        };
      }),
    }));
    notify('Updated canonical Project Cover Photograph', 'success');
  };

  const recoverUnitExteriorToCentralLibrary = async (
    mediaItem: PropertyMediaItem,
    sourceProperty: PropertyItem,
    targetScope: 'PROJECT' | 'TOWER',
    targetCategory: MediaCategory,
    towerName?: string
  ) => {
    const today = new Date().toISOString().slice(0, 10);
    const matchedProj = matchProjectForProperty(sourceProperty, state.projects);
    const recovered: PropertyMediaItem = {
      ...mediaItem,
      id: `RECOVERED-${mediaItem.id}`,
      scope: targetScope,
      category: targetCategory,
      projectId: matchedProj?.id || sourceProperty.projectId,
      projectName: matchedProj?.officialName || sourceProperty.projectName,
      towerName: targetScope === 'TOWER' ? towerName || mediaItem.towerName || 'Tower 2' : undefined,
      propertyId: sourceProperty.id,
      propertyCode: sourceProperty.propertyCode,
      approvedForPublic: true,
      approvalStatus: 'Approved',
      approvedAt: today,
      approvedBy: activeAccount.name,
      sourceAttribution: `Recovered from ${sourceProperty.propertyCode} (${sourceProperty.projectName})`,
    };

    if (isAuthenticated) {
      const centralRes = await tlcApi.upsertCentralMedia(recovered);
      if (!centralRes.ok) {
        notify(centralRes.message || 'Unable to save recovered exterior photograph.', 'warning');
        return;
      }
      if (sourceProperty.mediaItems) {
        const nextUnitMedia = sourceProperty.mediaItems.map((m) =>
          m.id === mediaItem.id
            ? {
                ...m,
                scope: targetScope,
                category: targetCategory,
                projectId: recovered.projectId,
                projectName: recovered.projectName,
                towerName: recovered.towerName,
              }
            : m
        );
        await tlcApi.updateProperty(sourceProperty.id, { mediaItems: nextUnitMedia });
      }
    }

    setState((s) => {
      const exists = s.centralMediaLibrary.some((c) => c.url === recovered.url);
      const nextCentral = exists
        ? s.centralMediaLibrary.map((c) => (c.url === recovered.url ? recovered : c))
        : [recovered, ...s.centralMediaLibrary];

      const nextProperties = s.properties.map((p) =>
        p.id === sourceProperty.id && p.mediaItems
          ? {
              ...p,
              mediaItems: p.mediaItems.map((m) =>
                m.id === mediaItem.id
                  ? {
                      ...m,
                      scope: targetScope,
                      category: targetCategory,
                      projectId: recovered.projectId,
                      projectName: recovered.projectName,
                      towerName: recovered.towerName,
                    }
                  : m
              ),
            }
          : p
      );

      return {
        ...s,
        centralMediaLibrary: nextCentral,
        properties: nextProperties,
      };
    });
    notify(
      `Recovered ${targetCategory} from ${sourceProperty.propertyCode} into ${sourceProperty.projectName} ${targetScope} Library!`,
      'success'
    );
  };

  const bulkImportLock = React.useRef(false);
  const bulkUpsertProperties: TlcContextValue['bulkUpsertProperties'] = async (items,control) => {
    const results: { code: string; status: 'saved' | 'skipped' | 'failed'; message: string }[] = [];
    if (!isAuthenticated || bulkImportLock.current) {
      return { results: items.map(item => ({ code: item.propertyCode, status: 'failed' as const, message: 'Sign in or wait for the active import.' })) };
    }
    const session=getSessionGeneration();
    bulkImportLock.current = true;
    const pool = [...state.properties];
    try {
      for (const item of items) {
        if(session!==getSessionGeneration()||control?.signal.aborted)break;
        control?.progress(results.length);
        const code = item.propertyCode;
        if (item.portfolio !== 'Commercial') { results.push({ code, status: 'skipped', message: 'Commercial inventory only.' }); continue; }
        const check = deduplicateIncomingProperties([item], pool);
        if (!check.uniqueItems.length || pool.some(p => p.id === item.id)) {
          results.push({ code, status: 'skipped', message: 'Duplicate or closed inventory; existing record unchanged.' });
          continue;
        }
        const candidate: PropertyItem = { ...item, approvalStatus: 'Pending Review', verificationStatus: VerificationStatus.PENDING, lastVerifiedDate: '', verifiedBy: '' };
        try {
          const res = await tlcApi.createProperty(candidate, false);
          if(session!==getSessionGeneration())break;
          const saved = res.data?.item;
          if (!res.ok || !saved || saved.verificationStatus !== VerificationStatus.PENDING || saved.approvalStatus === 'Approved') {
            results.push({ code, status: 'failed', message: res.message || 'Server did not confirm pending-review storage. Check inventory before retry.' });
            continue;
          }
          pool.push(saved);
          setState(s => session===getSessionGeneration()?({ ...s, properties: [saved, ...s.properties.filter(p => p.id !== saved.id)] }):s);
          results.push({ code, status: 'saved', message: 'Saved on server for verification.' });
        } catch {
          results.push({ code, status: 'failed', message: 'Server request failed. Check inventory before retry.' });
        }
      }
      if(session===getSessionGeneration()){
        control?.progress(results.length);
        if(results.some(r=>r.status==='saved'))void refreshAdminSummary();
      }
      return { results };
    } finally {
      bulkImportLock.current = false;
    }
  };

  const requestPropertyReverification: TlcContextValue['requestPropertyReverification'] = async (
    property,
    note
  ) => {
    if (!canAccessReverificationInventory(activeAccount.role)) {
      notify('Only registered Brokers and Admins can request property reverification.', 'warning');
      return { ok: false, message: 'Unauthorized role.' };
    }
    const res = await tlcApi.createReverificationRequest(property.id, note);
    if (!res.ok || !res.data?.request) {
      const msg = res.message || 'Unable to submit reverification request to server.';
      notify(msg, 'warning');
      return { ok: false, message: msg };
    }
    const req = res.data.request;
    setState((s) => ({
      ...s,
      reverificationRequests: [req, ...s.reverificationRequests],
    }));
    notify(`Reverification requested for ${property.propertyCode} — TLC notified`, 'success');
    return { ok: true, request: req, whatsappUrl: res.data.whatsappUrl };
  };

  const approveReverificationAndPublish = async (
    id: string,
    availability: AvailabilityStatus = AvailabilityStatus.AVAILABLE
  ): Promise<{ ok: boolean; missing?: string[]; message?: string }> => {
    if (!canApprovePublish(activeAccount.role)) {
      notify('Only authorized TLC Admins or Managers can verify and publish properties.', 'warning');
      return { ok: false, message: 'Unauthorized role.' };
    }
    const res = await tlcApi.approveReverification(id, availability);
    if (!res.ok || !res.data?.item) {
      const msg = res.message || 'Unable to approve property on server.';
      notify(msg, 'warning');
      return { ok: false, message: msg };
    }
    const updatedItem = res.data.item;
    const today = new Date().toISOString().slice(0, 10);
    setState((s) => ({
      ...s,
      properties: s.properties.map((p) => (p.id === id ? updatedItem : p)),
      reverificationRequests: s.reverificationRequests.map((r) =>
        r.propertyId === id && r.status === 'Requested'
          ? {
              ...r,
              status: 'Completed',
              completedAt: today,
              completedBy: activeAccount.name,
            }
          : r
      ),
    }));
    notify(
      `${updatedItem.propertyCode} verified, approved & moved to Confirmed Inventory`,
      'success'
    );
    return { ok: true };
  };

  const verifyProperty = async (id: string) => {
    const target = state.properties.find((p) => p.id === id);
    if (!target) return { ok: false, missing: ['Property not found'] };
    const missing = minimumRequiredMissingFields(target);
    if (missing.length > 0) {
      notify(`Cannot verify ${target.propertyCode}: ${missing.length} required fields missing.`, 'warning');
      return { ok: false, missing };
    }
    const today = new Date().toISOString().slice(0, 10);
    if (isAuthenticated) {
      const res = await tlcApi.updateProperty(id, {
        verificationStatus: VerificationStatus.VERIFIED,
        approvalStatus: 'Approved',
        lastVerifiedDate: today,
        verifiedBy: activeAccount.name,
      });
      if (!res.ok || !res.data?.item) {
        notify(res.message || `Failed to verify ${target.propertyCode} in database.`, 'warning');
        return { ok: false, missing: [] };
      }
      const saved = res.data.item;
      setState((s) => ({
        ...s,
        properties: s.properties.map((p) => (p.id === id ? saved : p)),
      }));
    } else {
      setState((s) => ({
        ...s,
        properties: s.properties.map((p) =>
          p.id === id
            ? {
                ...p,
                verificationStatus: VerificationStatus.VERIFIED,
                approvalStatus: 'Approved',
                lastVerifiedDate: today,
                verifiedBy: activeAccount.name,
                lastUpdated: today,
              }
            : p
        ),
      }));
    }
    notify(`${target.propertyCode} marked Verified & Live`, 'success');
    void refreshAdminSummary();
    return { ok: true, missing: [] };
  };

  const reviewPropertySubmission = async (
    id: string,
    decision: Extract<ApprovalStatus, 'Approved' | 'Returned for Correction' | 'Rejected'>,
    note?: string
  ) => {
    if (!canApprovePublish(activeAccount.role)) {
      notify('Only Managers or Admins can approve/reject submissions.', 'warning');
      return { ok: false };
    }
    const target = state.properties.find((p) => p.id === id);
    if (!target) return { ok: false };

    if (decision === 'Approved') {
      const missing = minimumRequiredMissingFields(target);
      if (missing.length > 0) {
        notify(
          `Cannot approve ${target.propertyCode}: missing ${missing.slice(0, 3).join(', ')}`,
          'warning'
        );
        return { ok: false, missing };
      }
    }

    const today = new Date().toISOString().slice(0, 10);
    const patch: Partial<PropertyItem> = {
      approvalStatus: decision,
      approvalNote: note?.trim() || undefined,
      verificationStatus:
        decision === 'Approved'
          ? VerificationStatus.VERIFIED
          : VerificationStatus.PENDING,
      lastVerifiedDate: decision === 'Approved' ? today : target.lastVerifiedDate,
      verifiedBy: decision === 'Approved' ? activeAccount.name : target.verifiedBy,
    };

    if (isAuthenticated) {
      const res = await tlcApi.updateProperty(id, patch, decision === 'Approved');
      if (!res.ok || !res.data?.item) {
        notify(res.message || `Failed to update ${target.propertyCode}.`, 'warning');
        return { ok: false };
      }
      const saved = res.data.item;
      setState((s) => ({
        ...s,
        properties: s.properties.map((p) => (p.id === id ? saved : p)),
      }));
    } else {
      setState((s) => ({
        ...s,
        properties: s.properties.map((p) =>
          p.id === id ? { ...p, ...patch, lastUpdated: today } : p
        ),
      }));
    }
    notify(
      `${target.propertyCode} ${decision === 'Approved' ? 'approved & published live' : decision.toLowerCase()}`,
      decision === 'Approved' ? 'success' : 'info'
    );
    void refreshAdminSummary();
    return { ok: true };
  };

  const updatePropertyAvailability = async (id: string, status: AvailabilityStatus) => {
    const today = new Date().toISOString().slice(0, 10);
    if (isAuthenticated) {
      if (!enquiryCurrent()) return;
      const res = await tlcApi.updateProperty(id, { availabilityStatus: status });
      if (!enquiryCurrent()) return;
      if (!res.ok || !res.data?.item) {
        notify(res.message || 'Unable to update property availability.', 'warning');
        return;
      }
      const saved = res.data.item;
      setState((s) => ({
        ...s,
        properties: s.properties.map((p) => (p.id === id ? saved : p)),
      }));
    } else {
      setState((s) => ({
        ...s,
        properties: s.properties.map((p) =>
          p.id === id ? { ...p, availabilityStatus: status, lastUpdated: today } : p
        ),
      }));
    }
    notify(`Availability updated to ${status}`, 'success');
    void refreshAdminSummary();
    void refreshOwnListingSummaries();
  };

  const archiveProperty = async (id: string) => {
    const target = state.properties.find((p) => p.id === id);
    if (!target) return;
    const nextArchive =
      target.archiveStatus === ArchiveStatus.ARCHIVED
        ? ArchiveStatus.ACTIVE
        : ArchiveStatus.ARCHIVED;

    if (isAuthenticated) {
      const res = await tlcApi.updateProperty(id, { archiveStatus: nextArchive });
      if (!res.ok || !res.data?.item) {
        notify(res.message || 'Unable to update archive status.', 'warning');
        return;
      }
      const saved = res.data.item;
      setState((s) => ({
        ...s,
        properties: s.properties.map((p) => (p.id === id ? saved : p)),
      }));
    } else {
      setState((s) => ({
        ...s,
        properties: s.properties.map((p) =>
          p.id === id ? { ...p, archiveStatus: nextArchive } : p
        ),
      }));
    }
    notify('Property archive status updated', 'info');
    void refreshAdminSummary();
  };

  const upsertLead = (lead: CrmLead) => {
    setState((s) => {
      const exists = s.leads.some((l) => l.id === lead.id);
      return {
        ...s,
        leads: exists ? s.leads.map((l) => (l.id === lead.id ? lead : l)) : [lead, ...s.leads],
      };
    });
    notify(`Lead ${lead.name} saved`, 'success');
  };

  const updateLeadStage = (id: string, stage: CrmStage) => {
    const timestamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
    setState((s) => ({
      ...s,
      leads: s.leads.map((l) =>
        l.id === id
          ? {
              ...l,
              status: stage,
              activities: [
                {
                  id: `act-${Date.now()}`,
                  timestamp,
                  type: 'Stage Change',
                  summary: `Moved to ${stage}`,
                  actor: currentEmployee.name,
                },
                ...l.activities,
              ],
            }
          : l
      ),
    }));
    notify(`Lead stage updated to ${stage}`, 'success');
  };

  const addLeadActivity = (leadId: string, activity: Omit<CrmActivity, 'id' | 'timestamp'>) => {
    const timestamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
    setState((s) => ({
      ...s,
      leads: s.leads.map((l) =>
        l.id === leadId
          ? {
              ...l,
              activities: [
                { ...activity, id: `act-${Date.now()}`, timestamp },
                ...l.activities,
              ],
            }
          : l
      ),
    }));
    notify('Activity logged', 'success');
  };

  const upsertDeal = (deal: CrmDealItem) => {
    setState((s) => {
      const exists = s.deals.some((d) => d.id === deal.id);
      return {
        ...s,
        deals: exists ? s.deals.map((d) => (d.id === deal.id ? deal : d)) : [deal, ...s.deals],
      };
    });
    notify(`Deal for ${deal.clientName} saved`, 'success');
  };

  const updateDealStage = (id: string, stage: CrmDealStage) => {
    const today = new Date().toISOString().slice(0, 10);
    setState((s) => ({
      ...s,
      deals: s.deals.map((d) => (d.id === id ? { ...d, stage, updatedAt: today } : d)),
    }));
    notify(`Deal moved to ${stage}`, 'success');
  };

  const triageCall = (
    callId: string,
    payload: {
      status: 'Logged' | 'Ignored';
      linkedType?: CrmCallRecord['linkedType'];
      linkedId?: string;
      linkedLabel?: string;
      notes?: string;
      followUpDate?: string;
    }
  ) => {
    setState((s) => ({
      ...s,
      calls: s.calls.map((c) =>
        c.id === callId
          ? {
              ...c,
              status: payload.status,
              linkedType: payload.linkedType ?? c.linkedType,
              linkedId: payload.linkedId ?? c.linkedId,
              linkedLabel: payload.linkedLabel ?? c.linkedLabel,
              notes: payload.notes ?? c.notes,
              followUpDate: payload.followUpDate ?? c.followUpDate,
            }
          : c
      ),
    }));
    notify(payload.status === 'Ignored' ? 'Call marked ignored' : 'Call logged & linked', 'success');
  };

  const addCallRecord = (call: Omit<CrmCallRecord, 'id'>) => {
    setState((s) => ({
      ...s,
      calls: [{ ...call, id: `CALL-${Date.now().toString().slice(-5)}` }, ...s.calls],
    }));
    notify('Call entry added', 'success');
  };

  const upsertTenant = (tenant: TenantRecord) => {
    setState((s) => {
      const exists = s.tenants.some((t) => t.id === tenant.id);
      return {
        ...s,
        tenants: exists
          ? s.tenants.map((t) => (t.id === tenant.id ? tenant : t))
          : [tenant, ...s.tenants],
      };
    });
    notify(`Tenant ${tenant.tenantName} saved`, 'success');
  };

  const updateTenantChecklist = (tenantId: string, key: keyof TenantRecord['checklist']) => {
    setState((s) => ({
      ...s,
      tenants: s.tenants.map((t) =>
        t.id === tenantId
          ? { ...t, checklist: { ...t.checklist, [key]: !t.checklist[key] } }
          : t
      ),
    }));
  };

  const upsertTenantIssue = (issue: TenantIssueRecord) => {
    setState((s) => {
      const exists = s.tenantIssues.some((i) => i.id === issue.id);
      return {
        ...s,
        tenantIssues: exists
          ? s.tenantIssues.map((i) => (i.id === issue.id ? issue : i))
          : [issue, ...s.tenantIssues],
      };
    });
    notify('Tenant issue saved', 'success');
  };

  const updateTenantIssueStatus = (issueId: string, status: TenantIssueRecord['status']) => {
    setState((s) => ({
      ...s,
      tenantIssues: s.tenantIssues.map((i) => (i.id === issueId ? { ...i, status } : i)),
    }));
    notify(`Issue marked ${status}`, 'success');
  };

  const upsertBrokerVendor = (bv: BrokerVendorRecord) => {
    setState((s) => {
      const exists = s.brokersVendors.some((b) => b.id === bv.id);
      return {
        ...s,
        brokersVendors: exists
          ? s.brokersVendors.map((b) => (b.id === bv.id ? bv : b))
          : [bv, ...s.brokersVendors],
      };
    });
    notify(`${bv.name} saved`, 'success');
  };

  const createBrokerProfile: TlcContextValue['createBrokerProfile'] = async (payload) => {
    if (!canAccessTlcConnect(activeAccount.role, activeAccount.status)) {
      notify('Only active registered Brokers or TLC Admins can create a broker profile.', 'warning');
      return { ok: false, message: 'Unauthorized role.' };
    }
    const isAdminActor = canManageBrokerNetwork(activeAccount.role);
    const cleanName = payload.name.trim();
    if (!cleanName) {
      return { ok: false, message: 'Broker full name is required.' };
    }

    const dup = findDuplicateBroker(
      {
        id: '__new__',
        name: cleanName,
        company: payload.company,
        phone: payload.phone,
        workingLocations: payload.workingLocations,
      },
      state.brokerProfiles
    );
    if (dup) {
      const msg = `Duplicate profile detected: ${dup.name}${dup.company ? ` (${dup.company})` : ''} already exists in TLC CONNECT. Claim that profile instead.`;
      notify(msg, 'warning');
      return { ok: false, message: msg };
    }

    const cleanPhone = normalizeIndianPhone(payload.phone);
    const cleanWa = normalizeIndianPhone(payload.whatsappPhone || payload.phone);
    const res = await tlcApi.createBroker({
      ...payload,
      name: cleanName,
      company: payload.company.trim(),
      phone: cleanPhone || undefined,
      whatsappPhone: cleanWa || undefined,
    });
    if (!res.ok || !res.data?.profile) {
      const msg = res.message || 'Unable to save broker profile.';
      notify(msg, 'warning');
      return { ok: false, message: msg };
    }
    const profile = res.data.profile;
    setState((s) => ({
      ...s,
      brokerProfiles: [profile, ...s.brokerProfiles],
    }));
    notify(
      isAdminActor
        ? `Added & verified broker profile: ${profile.name}`
        : `Profile submitted for TLC verification (${profile.name})`,
      'success'
    );
    void refreshAdminSummary();
    return { ok: true, message: 'Broker profile saved.', profile };
  };

  const updateBrokerProfile: TlcContextValue['updateBrokerProfile'] = async (brokerId, patch) => {
    const target = state.brokerProfiles.find((b) => b.id === brokerId);
    if (!target) return { ok: false, message: 'Broker profile not found.' };
    const isAdminActor = canManageBrokerNetwork(activeAccount.role);
    const isOwner = target.claimedByAccountId === activeAccount.id;
    if (!isAdminActor && !isOwner) {
      notify('You can only update your own verified/claimed broker profile.', 'warning');
      return { ok: false, message: 'Unauthorized profile edit.' };
    }
    const res = await tlcApi.updateBroker(brokerId, patch);
    if (!res.ok || !res.data?.profile) {
      const msg = res.message || 'Unable to update broker profile.';
      notify(msg, 'warning');
      return { ok: false, message: msg };
    }
    const saved = res.data.profile;
    setState((s) => ({
      ...s,
      brokerProfiles: s.brokerProfiles.map((b) => (b.id === brokerId ? saved : b)),
    }));
    notify(`Updated broker profile for ${saved.name}`, 'success');
    return { ok: true, message: 'Profile updated.' };
  };

  const submitBrokerClaimRequest: TlcContextValue['submitBrokerClaimRequest'] = async (brokerId, claim) => {
    if (!canAccessTlcConnect(activeAccount.role, activeAccount.status)) {
      return { ok: false, message: 'Only registered brokers can claim profiles.' };
    }
    const target = state.brokerProfiles.find((b) => b.id === brokerId);
    if (!target) return { ok: false, message: 'Broker profile not found.' };
    if (target.claimedByAccountId && target.claimedByAccountId !== activeAccount.id) {
      return { ok: false, message: 'This profile is already claimed by another verified broker.' };
    }
    const isAdminActor = canManageBrokerNetwork(activeAccount.role);
    if (isAdminActor) {
      const res = await tlcApi.claimBroker(brokerId, {
        company: claim.company,
        phone: claim.requesterPhone,
        reraNumber: claim.reraNumber,
        gstNumber: claim.gstNumber,
        email: claim.requesterEmail,
        contactSharingEnabled: claim.contactSharingEnabled,
        note: claim.note,
        verificationEvidence: claim.verificationEvidence,
      });
      if (!res.ok || !res.data?.profile) {
        const msg = res.message || 'Unable to submit broker claim.';
        notify(msg, 'warning');
        return { ok: false, message: msg };
      }
      const saved = res.data.profile;
      setState((s) => ({
        ...s,
        brokerProfiles: s.brokerProfiles.map((b) => (b.id === brokerId ? saved : b)),
      }));
      notify(`Claim submitted for ${target.name} — awaiting TLC Admin verification`, 'success');
      return { ok: true, message: 'Claim request submitted for TLC verification.' };
    }

    const res = await tlcApi.claimSelfBroker({
      phone: claim.requesterPhone,
      company: claim.company,
      reraNumber: claim.reraNumber,
      gstNumber: claim.gstNumber,
      email: claim.requesterEmail,
      contactSharingEnabled: claim.contactSharingEnabled,
      note: claim.note,
      verificationEvidence: claim.verificationEvidence,
    });
    if (!res.ok || !res.data?.profile) {
      const msg = res.message || 'Unable to submit broker self-claim.';
      notify(msg, 'warning');
      return { ok: false, message: msg };
    }
    const claimedStatus = res.data.profile;
    setState((s) => ({
      ...s,
      brokerProfiles: s.brokerProfiles.map((b) =>
        b.id === claimedStatus.id
          ? {
              ...b,
              claimStatus: claimedStatus.claimStatus as BrokerProfile['claimStatus'],
              verificationStatus: claimedStatus.verificationStatus as BrokerProfile['verificationStatus'],
            }
          : b
      ),
    }));
    notify(`Claim submitted for ${target.name} — awaiting TLC Admin verification`, 'success');
    return { ok: true, message: 'Claim request submitted for TLC verification.' };
  };

  const reviewBrokerClaim: TlcContextValue['reviewBrokerClaim'] = async (
    brokerId,
    decision,
    reason,
  ) => {
    if (!canManageBrokerNetwork(activeAccount.role)) {
      notify('Only authorized TLC Admins can review broker claims.', 'warning');
      return { ok: false, message: 'Admin permission required.' };
    }
    const target = state.brokerProfiles.find((b) => b.id === brokerId);
    if (!target) return { ok: false, message: 'Broker profile not found.' };
    const res = await tlcApi.reviewBrokerClaim(brokerId, decision, reason);
    if (!res.ok || !res.data?.profile) {
      const msg = res.message || 'Unable to update broker claim review.';
      notify(msg, 'warning');
      return { ok: false, message: msg };
    }
    const saved = res.data.profile;
    setState((s) => ({
      ...s,
      brokerProfiles: s.brokerProfiles.map((b) => (b.id === brokerId ? saved : b)),
    }));
    notify(
      decision === 'Approved'
        ? `Verified & approved broker profile for ${target.name}`
        : `Rejected claim for ${target.name}`,
      decision === 'Approved' ? 'success' : 'info'
    );
    void refreshAdminSummary();
    return { ok: true, message: `Claim ${decision.toLowerCase()}.` };
  };

  const updateBrokerGovernance: TlcContextValue['updateBrokerGovernance'] = async (brokerId, patch) => {
    if (!canManageBrokerNetwork(activeAccount.role)) {
      notify('Only authorized TLC Admins can update broker governance controls.', 'warning');
      return { ok: false, message: 'Admin permission required.' };
    }
    const res = await tlcApi.updateBrokerGovernance(brokerId, patch);
    if (!res.ok || !res.data?.profile) {
      const msg = res.message || 'Unable to update broker governance.';
      notify(msg, 'warning');
      return { ok: false, message: msg };
    }
    const saved = res.data.profile;
    setState((s) => ({
      ...s,
      brokerProfiles: s.brokerProfiles.map((b) => (b.id === brokerId ? saved : b)),
    }));
    notify('Broker verification & access permissions updated', 'success');
    return { ok: true, message: 'Updated.' };
  };

  const bulkImportBrokerProfiles: TlcContextValue['bulkImportBrokerProfiles'] = (
    incoming,
    directorySheet
  ) => {
    if (!canManageBrokerNetwork(activeAccount.role)) {
      notify('Only TLC Admins can import Master Sheet broker directories.', 'warning');
      return { imported: 0, duplicates: 0 };
    }
    const { uniqueBrokers, duplicateNames } = deduplicateIncomingBrokers(
      incoming,
      state.brokerProfiles
    );
    if (uniqueBrokers.length === 0) {
      notify(
        `No new brokers imported from ${directorySheet} (${duplicateNames.length} duplicate(s) skipped).`,
        'warning'
      );
      return { imported: 0, duplicates: duplicateNames.length };
    }
    setState((s) => ({
      ...s,
      brokerProfiles: [...uniqueBrokers, ...s.brokerProfiles],
    }));
    notify(
      `Imported ${uniqueBrokers.length} broker(s) from ${directorySheet}${
        duplicateNames.length > 0 ? ` (${duplicateNames.length} duplicate(s) skipped)` : ''
      }`,
      'success'
    );
    return { imported: uniqueBrokers.length, duplicates: duplicateNames.length };
  };

  const mergeDuplicateBrokers: TlcContextValue['mergeDuplicateBrokers'] = async (
    primaryId,
    duplicateId
  ) => {
    if (!canManageBrokerNetwork(activeAccount.role)) {
      return { ok: false, message: 'Admin permission required.' };
    }
    const res = await tlcApi.mergeBrokers(primaryId, duplicateId);
    if (!res.ok || !res.data?.profile) {
      const msg = res.message || 'Unable to merge duplicate broker records.';
      notify(msg, 'warning');
      return { ok: false, message: msg };
    }
    const merged = res.data.profile;
    setState((s) => ({
      ...s,
      brokerProfiles: s.brokerProfiles
        .filter((b) => b.id !== duplicateId)
        .map((b) => (b.id === primaryId ? merged : b)),
    }));
    notify(`Merged duplicate record into ${merged.name}`, 'success');
    void refreshAdminSummary();
    return { ok: true, message: 'Duplicate records merged.' };
  };

  const deleteBrokerProfile: TlcContextValue['deleteBrokerProfile'] = async (brokerId) => {
    if (!canManageBrokerNetwork(activeAccount.role)) {
      return { ok: false, message: 'Admin permission required.' };
    }
    const res = await tlcApi.deleteBroker(brokerId);
    if (!res.ok) {
      const msg = res.message || 'Unable to remove broker record.';
      notify(msg, 'warning');
      return { ok: false, message: msg };
    }
    setState((s) => ({
      ...s,
      brokerProfiles: s.brokerProfiles.filter((b) => b.id !== brokerId),
    }));
    notify('Broker profile removed from directory', 'info');
    void refreshAdminSummary();
    return { ok: true, message: 'Deleted.' };
  };

  const addBrokerRequirement: TlcContextValue['addBrokerRequirement'] = async (payload) => {
    if (!canAccessTlcConnect(activeAccount.role, activeAccount.status)) {
      notify('Only active registered Brokers or Admins can post active requirements.', 'warning');
      return { ok: false, message: 'Unauthorized.' };
    }
    if (!payload.title.trim()) {
      return { ok: false, message: 'Requirement headline is required.' };
    }
    const safeBrief = sanitizePublicRequirementBrief(payload.publicBrief || '');
    const res = await tlcApi.createBrokerRequirement({
      ...payload,
      title: payload.title.trim(),
      publicBrief: safeBrief,
    });
    if (!res.ok || !res.data?.requirement) {
      const msg = res.message || 'Unable to publish client requirement.';
      notify(msg, 'warning');
      return { ok: false, message: msg };
    }
    const req = res.data.requirement;
    setState((s) => ({
      ...s,
      brokerRequirements: [req, ...s.brokerRequirements],
    }));
    notify(`Published active requirement ${req.requirementCode}`, 'success');
    return { ok: true, message: 'Requirement published.', requirement: req };
  };

  const updateBrokerRequirementStatus: TlcContextValue['updateBrokerRequirementStatus'] = async (
    requirementId,
    status
  ) => {
    const target = state.brokerRequirements.find((r) => r.id === requirementId);
    if (!target) return;
    const isAdminActor = canManageBrokerNetwork(activeAccount.role);
    if (!isAdminActor && target.postedByAccountId !== activeAccount.id) {
      notify('Only the posting broker or TLC Admin can update requirement status.', 'warning');
      return;
    }
    const res = await tlcApi.updateBrokerRequirementStatus(requirementId, status);
    if (!res.ok || !res.data?.requirement) {
      notify(res.message || 'Unable to update requirement status.', 'warning');
      return;
    }
    const updated = res.data.requirement;
    setState((s) => ({
      ...s,
      brokerRequirements: s.brokerRequirements.map((r) =>
        r.id === requirementId ? updated : r
      ),
    }));
    notify(`Requirement ${target.requirementCode} marked ${status}`, 'success');
  };

  const submitDailyReport = (report: Omit<DailyReportRecord, 'id' | 'submittedAtIst'>) => {
    const istTime = new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date());

    setState((s) => ({
      ...s,
      dailyReports: [
        {
          ...report,
          id: `REP-${Date.now().toString().slice(-5)}`,
          submittedAtIst: `${istTime} IST`,
        },
        ...s.dailyReports,
      ],
    }));
    notify(`${report.type} daily report submitted`, 'success');
  };

  const addEnquiry: TlcContextValue['addEnquiry'] = async (payload, retryKey) => {
    const current = enquiryCurrent;
    if (!current() || !isAuthenticated || activeAccount.status !== 'Active' || activeAccount.role === UserRole.READ_ONLY) return { ok: false };
    const res = await tlcApi.createEnquiry({ ...payload, status: payload.status ?? 'New' }, retryKey);
    if (!current()) return { ok: false };
    if (!res.ok || !res.data?.enquiry?.id) {
      notify(res.message || 'Unable to save enquiry.', 'warning', current);
      return { ok: false };
    }
    const saved = res.data.enquiry;
    setState((s) => current() ? ({
      ...s,
      enquiries: [saved, ...s.enquiries.filter(item => item.id !== saved.id)],
    }) : s);
    notify(
      payload.kind === 'Site Visit'
        ? `Site visit request submitted for ${payload.projectName}`
        : `Enquiry submitted for ${payload.projectName}`,
      'success', current
    );
    void refreshAdminSummary(current);
    return { ok: true, enquiryId: saved.id };
  };

  const submitPublicEnquiry: TlcContextValue['submitPublicEnquiry'] = async (payload, retryKey) => {
    const current = enquiryCurrent;
    if (!current() || !isAuthenticated || activeAccount.status !== 'Active' || activeAccount.role === UserRole.READ_ONLY) return { ok: false, message: 'An active authenticated account is required.' };
    const res = await tlcApi.submitPublicEnquiry({
      ...payload,
      refToken: activeReferral?.refToken,
    }, retryKey);
    if (!current()) return { ok: false, message: 'Session changed. Review your request before retrying.' };
    if (!res.ok || !res.data?.ok || !res.data.enquiryId) {
      const msg = res.message || 'Unable to submit enquiry. Please try again.';
      notify(msg, 'warning', current);
      return { ok: false, message: msg };
    }
    notify(
      payload.kind === 'Site Visit'
        ? 'Site visit request submitted — TLC Advisory Desk will coordinate shortly.'
        : 'Enquiry submitted — TLC Advisory Desk will respond shortly.',
      'success', current
    );
    if (current() && isInternalStaffRole(activeAccount.role)) {
      void refreshAdminSummary(current);
      void tlcApi.getEnquiries().then((enqRes) => {
        if (current() && enqRes.ok && enqRes.data?.items) {
          const items = enqRes.data.items;
          setState((s) => current() ? ({ ...s, enquiries: items }) : s);
        }
      });
    }
    return {
      ok: true,
      message: 'Enquiry logged successfully.',
      enquiryId: res.data.enquiryId,
    };
  };

  const updateEnquiryStatus = async (id: string, status: EnquiryStatus) => {
    const current = enquiryCurrent;
    if (!current()) return;
    const today = new Date().toISOString().slice(0, 10);
    if (isAuthenticated) {
      const res = await tlcApi.updateEnquiryStatus(id, status);
      if (!current()) return;
      if (!res.ok || !res.data?.enquiry) {
        notify(res.message || 'Unable to update enquiry status.', 'warning', current);
        return;
      }
      const saved = res.data.enquiry;
      setState((s) => current() ? ({
        ...s,
        enquiries: s.enquiries.map((e) => (e.id === id ? saved : e)),
      }) : s);
    } else {
      setState((s) => current() ? ({
        ...s,
        enquiries: s.enquiries.map((e) =>
          e.id === id ? { ...e, status, updatedAt: today } : e
        ),
      }) : s);
    }
    notify(`Enquiry status updated to ${status}`, 'success', current);
    void refreshAdminSummary(current);
  };

  const upsertProject = (project: DirectoryProject) => {
    setState((s) => {
      const exists = s.projects.some((p) => p.id === project.id);
      return {
        ...s,
        projects: exists
          ? s.projects.map((p) => (p.id === project.id ? project : p))
          : [project, ...s.projects],
      };
    });
    notify(`Project ${project.officialName} saved`, 'success');
  };

  const removeProject = (projectId: string) => {
    setState((s) => ({
      ...s,
      projects: s.projects.filter((p) => p.id !== projectId),
    }));
  };

  const upsertDeveloper = (developer: DeveloperProfile) => {
    setDevelopersState((prev) => {
      const exists = prev.some((d) => d.id === developer.id);
      const next = exists
        ? prev.map((d) => (d.id === developer.id ? developer : d))
        : [developer, ...prev];
      return next.sort((a, b) => a.name.localeCompare(b.name));
    });
  };

  const refreshDevelopers = async () => {
    const res = await tlcApi.getPublicDevelopers().catch(() => null);
    if (res?.ok && Array.isArray(res.data?.developers) && res.data.developers.length > 0) {
      setDevelopersState(res.data.developers);
    }
  };

  const updateSettings = (patch: Partial<TlcWorkspaceSettings>) => {
    setState((s) => ({ ...s, settings: { ...s.settings, ...patch } }));
    notify('Workspace settings updated', 'success');
  };

  const exportInventoryCsv = () => {
    const headers = [
      'Property Code',
      'Portfolio',
      'Category',
      'Project / Building',
      'Location',
      'Unit No',
      'Carpet Area (Sq.Ft)',
      'Built-up Area (Sq.Ft)',
      'Monthly Rent',
      'Sale Price',
      'Furnishing',
      'Availability',
      'Verification',
      'Last Verified',
      'Archive Status',
    ];
    const esc = (v: string | number | null | undefined) =>
      `"${String(v ?? '').replace(/"/g, '""')}"`;

    const lines = [
      headers.map(esc).join(','),
      ...state.properties.map((p) =>
        [
          p.propertyCode,
          p.portfolio,
          p.tab,
          p.projectName,
          p.location,
          p.unitNumber,
          p.carpetAreaSqFt,
          p.builtUpAreaSqFt ?? '',
          p.rent ?? '',
          p.priceSale ?? '',
          p.furnishing,
          p.availabilityStatus,
          p.verificationStatus,
          p.lastVerifiedDate,
          p.archiveStatus,
        ]
          .map(esc)
          .join(',')
      ),
    ];

    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tlc-inventory-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    notify(`Exported ${state.properties.length} properties to CSV`, 'success');
  };

  const exportWorkspaceJson = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tlc-workspace-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify('Workspace JSON backup downloaded', 'success');
  };

  const importWorkspaceJson = (jsonText: string) => {
    try {
      const parsed = JSON.parse(jsonText) as Partial<PersistedWorkspace>;
      if (!Array.isArray(parsed.properties)) {
        notify('Invalid backup file: missing properties array.', 'warning');
        return false;
      }
      const base = createInitialState();
      setState({ ...base, ...parsed, settings: { ...base.settings, ...(parsed.settings ?? {}) } });
      notify('Workspace restored from backup', 'success');
      return true;
    } catch {
      notify('Failed to parse JSON backup file.', 'warning');
      return false;
    }
  };

  const resetToStarterData = () => {
    setState(createInitialState());
    setFilter(DEFAULT_FILTER);
    notify('Workspace reset to starter dataset', 'info');
  };

  const commercialProperties = useMemo(() => state.properties.filter(p => p.portfolio === 'Commercial'), [state.properties]);
  const commercialProjects = useMemo(() => state.projects.filter(p => p.division === 'Commercial'), [state.projects]);

  return React.createElement(
    TlcContext.Provider,
    {
      value: {
        route,
        setRoute,
        selectedPropertySlug,
        selectedProjectSlug,
        openPropertyPage,
        openProjectPage,
        openDirectoryPage,
        activeReferral,
        myReferralToken,
        theme: state.theme,
        toggleTheme,
        filter,
        setFilter,
        resetFilter,
        properties: commercialProperties,
        ownListingSummaries: ownListingData?.accountId===activeAccount.id && isAuthenticated ? ownListingData.items : [],
        ownListingQuota: ownListingData?.accountId===activeAccount.id && isAuthenticated ? (ownListingData.quota ?? null) : null,
        ownListingSummaryStatus: ownListingData?.accountId===activeAccount.id ? ownListingData.status : 'loading',
        refreshOwnListingSummaries,
        submitOwnListingEdit,
        centralMediaLibrary: state.centralMediaLibrary,
        upsertCentralMedia,
        deleteCentralMedia,
        reorderCentralMedia,
        approveOrRejectMedia,
        reclassifyCentralMedia,
        setProjectCoverMedia,
        recoverUnitExteriorToCentralLibrary,
        leads: state.leads,
        deals: state.deals,
        calls: state.calls,
        projects: commercialProjects,
        projectStats,
        developers: developersState,
        upsertDeveloper,
        refreshDevelopers,
        microMarkets: SEED_MICRO_MARKETS,
        metroStations: SEED_METRO_STATIONS,
        tenants: state.tenants,
        tenantIssues: state.tenantIssues,
        brokersVendors: state.brokersVendors,
        brokerProfiles: state.brokerProfiles,
        brokerRequirements: state.brokerRequirements,
        createBrokerProfile,
        updateBrokerProfile,
        submitBrokerClaimRequest,
        reviewBrokerClaim,
        updateBrokerGovernance,
        bulkImportBrokerProfiles,
        mergeDuplicateBrokers,
        deleteBrokerProfile,
        addBrokerRequirement,
        updateBrokerRequirementStatus,
        dailyReports: state.dailyReports,
        enquiries: state.enquiries,
        addEnquiry,
        submitPublicEnquiry,
        updateEnquiryStatus,
        reverificationRequests: state.reverificationRequests,
        requestPropertyReverification,
        approveReverificationAndPublish,
        refreshLiveWorkspace,
        adminSummary,
        refreshAdminSummary,
        sourceMissingProperties,
        loadSourceMissingProperties,
        reconfirmSourceMissingProperty,
        incompleteInventory,
        duplicateExclusions,
        incompleteResolvedCount,
        incompleteSyncedAt,
        loadIncompleteInventory,
        completeIncompleteProperty,
        dismissIncompleteProperty,
        dryRunPreview,
        runMasterSheetDryRun,
        syncMasterSheetFromServer,
        fetchConfidentialVault,
        employees: state.employees,
        currentEmployee,
        setCurrentEmployeeId: (id) => switchAccount(id),
        accounts: state.accounts,
        activeAccount,
        isAuthenticated,
        isStaffSession,
        portalView,
        setPortalView,
        authModalOpen,
        authModalTab,
        authModalNotice,
        openAuthModal,
        closeAuthModal,
        passwordRecoverySession,
        clearPasswordRecoverySession,
        inventoryLoading,
        inventoryLoadError,
        authHydrating,
        signInWithEmail,
        sendMobileOtp,
        verifyMobileOtp,
        registerAccount,
        resendVerificationEmail,
        completeOnboarding,
        updateOwnProfile,
        resetPassword,
        confirmPasswordReset,
        switchAccount,
        updateAccountStatus,
        updateAccountRole,
        signOut,
        claimDeveloperRepInvite,
        editingUploadProperty,
        startUploadProperty,
        clearEditingUploadProperty,
        compareIds: state.compareIds,
        toggleCompare,
        clearCompare,
        shortlistIds: state.shortlistIds,
        toggleShortlist,
        clearShortlist,
        toggleFavorite,
        upsertProperty,
        bulkUpsertProperties,
        verifyProperty,
        reviewPropertySubmission,
        updatePropertyAvailability,
        archiveProperty,
        upsertLead,
        updateLeadStage,
        addLeadActivity,
        upsertDeal,
        updateDealStage,
        triageCall,
        addCallRecord,
        upsertTenant,
        updateTenantChecklist,
        upsertTenantIssue,
        updateTenantIssueStatus,
        upsertBrokerVendor,
        submitDailyReport,
        upsertProject,
        removeProject,
        settings: state.settings,
        updateSettings,
        exportInventoryCsv,
        exportWorkspaceJson,
        importWorkspaceJson,
        resetToStarterData,
        toasts,
        notify,
        dismissToast,
        canRevealPhones,
      },
    },
    children
  );
};

export function useTlcStore(): TlcContextValue {
  const ctx = useContext(TlcContext);
  if (!ctx) throw new Error('useTlcStore must be used inside TlcProvider');
  return ctx;
}
