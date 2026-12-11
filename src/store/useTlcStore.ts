import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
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
import { minimumRequiredMissingFields } from '../utils/calculations';
import {
  deduplicateIncomingProperties,
  findDuplicateProperty,
} from '../utils/masterSheetSync';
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
  ConfidentialVaultPayload,
  ServerPrincipal,
  tlcApi,
} from '../lib/apiClient';

const UI_PREFS_STORAGE_KEY = 'tlc_ui_prefs_v2';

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
    projects: SEED_PROJECTS,
    tenants: SEED_TENANTS,
    tenantIssues: SEED_TENANT_ISSUES,
    brokersVendors: SEED_BROKERS_VENDORS,
    brokerProfiles: [],
    brokerRequirements: SEED_BROKER_REQUIREMENTS,
    dailyReports: SEED_DAILY_REPORTS,
    enquiries: SEED_ENQUIRIES,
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
    const prefs = JSON.parse(raw) as Partial<Pick<PersistedWorkspace, 'theme' | 'compareIds' | 'shortlistIds'>>;
    return {
      ...base,
      theme: prefs.theme === 'dark' ? 'dark' : 'light',
      compareIds: Array.isArray(prefs.compareIds) ? prefs.compareIds : [],
      shortlistIds: Array.isArray(prefs.shortlistIds) ? prefs.shortlistIds : [],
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
    createdAt: today,
    lastLoginAt: today,
  };
}

interface TlcContextValue {
  route: AppRoute;
  setRoute: (route: AppRoute) => void;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  filter: SmartFilterCriteria;
  setFilter: React.Dispatch<React.SetStateAction<SmartFilterCriteria>>;
  resetFilter: () => void;
  properties: PropertyItem[];
  centralMediaLibrary: PropertyMediaItem[];
  upsertCentralMedia: (item: PropertyMediaItem) => void;
  deleteCentralMedia: (mediaId: string) => void;
  reorderCentralMedia: (draggedId: string, targetId: string) => void;
  approveOrRejectMedia: (mediaId: string, decision: 'Approved' | 'Rejected') => void;
  reclassifyCentralMedia: (mediaId: string, patch: Partial<PropertyMediaItem>) => void;
  setProjectCoverMedia: (mediaId: string, projectNameOrId: string) => void;
  recoverUnitExteriorToCentralLibrary: (
    mediaItem: PropertyMediaItem,
    sourceProperty: PropertyItem,
    targetScope: 'PROJECT' | 'TOWER',
    targetCategory: MediaCategory,
    towerName?: string
  ) => void;
  leads: CrmLead[];
  deals: CrmDealItem[];
  calls: CrmCallRecord[];
  projects: DirectoryProject[];
  developers: DeveloperProfile[];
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
  ) => { ok: boolean; message: string; profile?: BrokerProfile };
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
  ) => { ok: boolean; message: string };
  submitBrokerClaimRequest: (
    brokerId: string,
    claim: Omit<BrokerClaimRequest, 'accountId' | 'requestedAt'>
  ) => { ok: boolean; message: string };
  reviewBrokerClaim: (
    brokerId: string,
    decision: 'Approved' | 'Rejected'
  ) => { ok: boolean; message: string };
  updateBrokerGovernance: (
    brokerId: string,
    patch: {
      verificationStatus?: BrokerVerificationStatus;
      accessStatus?: BrokerAccessStatus;
      contactSharingEnabled?: boolean;
    }
  ) => { ok: boolean; message: string };
  bulkImportBrokerProfiles: (
    incoming: BrokerProfile[],
    directorySheet: BrokerDirectorySheet
  ) => { imported: number; duplicates: number };
  mergeDuplicateBrokers: (primaryId: string, duplicateId: string) => { ok: boolean; message: string };
  deleteBrokerProfile: (brokerId: string) => { ok: boolean; message: string };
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
  ) => { ok: boolean; message: string; requirement?: BrokerRequirement };
  updateBrokerRequirementStatus: (
    requirementId: string,
    status: BrokerRequirement['status']
  ) => void;
  dailyReports: DailyReportRecord[];
  enquiries: PropertyEnquiry[];
  addEnquiry: (payload: Omit<PropertyEnquiry, 'id' | 'createdAt' | 'updatedAt' | 'status'> & { status?: EnquiryStatus }) => void;
  updateEnquiryStatus: (id: string, status: EnquiryStatus) => void;
  reverificationRequests: ReverificationRequest[];
  requestPropertyReverification: (
    property: PropertyItem,
    note?: string
  ) => Promise<{ ok: boolean; request?: ReverificationRequest; whatsappUrl?: string; message?: string }>;
  approveReverificationAndPublish: (
    id: string,
    availability?: AvailabilityStatus
  ) => Promise<{ ok: boolean; missing?: string[]; message?: string }>;
  refreshLiveWorkspace: () => Promise<void>;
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
  authModalTab: 'signin' | 'register' | 'otp' | 'reset' | 'team';
  openAuthModal: (tab?: 'signin' | 'register' | 'otp' | 'reset' | 'team') => void;
  closeAuthModal: () => void;
  signInWithEmail: (
    email: string,
    passwordOrPin: string,
    requireStaff?: boolean
  ) => Promise<{ ok: boolean; message: string }>;
  sendMobileOtp: (phone: string) => Promise<{ ok: boolean; message: string }>;
  verifyMobileOtp: (phone: string, otp: string) => Promise<{ ok: boolean; message: string }>;
  registerAccount: (payload: {
    name: string;
    email: string;
    phone: string;
    role: UserRole;
    company?: string;
    reraNumber?: string;
    passwordOrPin: string;
  }) => Promise<{ ok: boolean; message: string }>;
  resetPassword: (identifier: string, newPassword?: string) => Promise<{ ok: boolean; message: string }>;
  switchAccount: (accountId: string) => void;
  updateAccountStatus: (accountId: string, status: AccountStatus) => void;
  updateAccountRole: (accountId: string, role: UserRole) => void;
  signOut: () => Promise<void>;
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
  upsertProperty: (item: PropertyItem) => void;
  bulkUpsertProperties: (items: PropertyItem[]) => void;
  verifyProperty: (id: string) => { ok: boolean; missing: string[] };
  reviewPropertySubmission: (
    id: string,
    decision: Extract<ApprovalStatus, 'Approved' | 'Returned for Correction' | 'Rejected'>,
    note?: string
  ) => { ok: boolean; missing?: string[] };
  updatePropertyAvailability: (id: string, status: AvailabilityStatus) => void;
  archiveProperty: (id: string) => void;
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
  const [state, setState] = useState<PersistedWorkspace>(() => loadState());
  const [route, setRouteRaw] = useState<AppRoute>('dashboard');
  const [filter, setFilter] = useState<SmartFilterCriteria>(DEFAULT_FILTER);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [portalView, setPortalViewRaw] = useState<'public' | 'admin'>('public');
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalTab, setAuthModalTab] = useState<'signin' | 'register' | 'otp' | 'reset' | 'team'>('signin');
  const [editingUploadProperty, setEditingUploadProperty] = useState<PropertyItem | null>(null);

  // Persist strictly non-sensitive UI preferences (never auth tokens, accounts, or confidential records)
  useEffect(() => {
    try {
      localStorage.setItem(
        UI_PREFS_STORAGE_KEY,
        JSON.stringify({
          theme: state.theme,
          compareIds: state.compareIds,
          shortlistIds: state.shortlistIds,
        })
      );
    } catch {
      // ignore storage quota errors
    }
  }, [state.theme, state.compareIds, state.shortlistIds]);

  useEffect(() => {
    const root = document.documentElement;
    if (state.theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
  }, [state.theme]);

  const notify = (title: string, tone: ToastMessage['tone'] = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, title, tone }]);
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

  const setPortalView = (view: 'public' | 'admin') => {
    if (view === 'admin' && !isStaffSession) {
      openAuthModal('team');
      return;
    }
    setPortalViewRaw(view);
    if (view === 'public') {
      setRouteRaw('dashboard');
    } else {
      setRouteRaw('role-dashboard');
    }
  };

  const setRoute = (nextRoute: AppRoute) => {
    if (!canAccessRoute(activeAccount.role, nextRoute)) {
      notify('Please sign in with an authorized role to access this section.', 'warning');
      setAuthModalTab(
        nextRoute === 'upload' || nextRoute === 'my-listings'
          ? 'register'
          : nextRoute === 'settings'
            ? 'team'
            : 'signin'
      );
      setAuthModalOpen(true);
      return;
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

  const openAuthModal = (tab: 'signin' | 'register' | 'otp' | 'reset' | 'team' = 'signin') => {
    setAuthModalTab(tab);
    setAuthModalOpen(true);
  };

  const closeAuthModal = () => setAuthModalOpen(false);

  const hydrateAuthenticatedData = async (principal: ServerPrincipal) => {
    const canSeeBrokerData =
      canAccessReverificationInventory(principal.role) ||
      canAccessTlcConnect(principal.role, principal.status);

    const [pubRes, projRes, enqRes, revPropRes, revReqRes, brkRes, reqRes] = await Promise.all([
      tlcApi.getPublicProperties(),
      tlcApi.getProjects(),
      tlcApi.getEnquiries(),
      canSeeBrokerData ? tlcApi.getReverificationProperties() : Promise.resolve(null),
      canSeeBrokerData ? tlcApi.getReverificationRequests() : Promise.resolve(null),
      canSeeBrokerData ? tlcApi.getBrokers() : Promise.resolve(null),
      canSeeBrokerData ? tlcApi.getBrokerRequirements() : Promise.resolve(null),
    ]);

    setState((s) => {
      const mergedPropsMap = new Map<string, PropertyItem>();
      if (pubRes.ok && Array.isArray(pubRes.data?.items)) {
        for (const p of pubRes.data.items) mergedPropsMap.set(p.id, p);
      }
      if (revPropRes?.ok && Array.isArray(revPropRes.data?.items)) {
        for (const p of revPropRes.data.items) mergedPropsMap.set(p.id, p);
      }
      return {
        ...s,
        properties: mergedPropsMap.size > 0 || pubRes.ok ? Array.from(mergedPropsMap.values()) : s.properties,
        projects: projRes.ok && Array.isArray(projRes.data?.projects) ? projRes.data.projects : s.projects,
        centralMediaLibrary:
          projRes.ok && Array.isArray(projRes.data?.centralMediaLibrary)
            ? projRes.data.centralMediaLibrary
            : s.centralMediaLibrary,
        enquiries: enqRes.ok && Array.isArray(enqRes.data?.items) ? enqRes.data.items : s.enquiries,
        reverificationRequests:
          revReqRes?.ok && Array.isArray(revReqRes.data?.items)
            ? revReqRes.data.items
            : s.reverificationRequests,
        brokerProfiles:
          brkRes?.ok && Array.isArray(brkRes.data?.items) ? brkRes.data.items : s.brokerProfiles,
        brokerRequirements:
          reqRes?.ok && Array.isArray(reqRes.data?.items)
            ? reqRes.data.items
            : s.brokerRequirements,
      };
    });
  };

  const refreshLiveWorkspace = async () => {
    const [pubRes, projRes] = await Promise.all([
      tlcApi.getPublicProperties(),
      tlcApi.getProjects(),
    ]);
    setState((s) => ({
      ...s,
      properties:
        pubRes.ok && Array.isArray(pubRes.data?.items) ? pubRes.data.items : s.properties,
      projects:
        projRes.ok && Array.isArray(projRes.data?.projects) ? projRes.data.projects : s.projects,
      centralMediaLibrary:
        projRes.ok && Array.isArray(projRes.data?.centralMediaLibrary)
          ? projRes.data.centralMediaLibrary
          : s.centralMediaLibrary,
    }));
  };

  useEffect(() => {
    void refreshLiveWorkspace();
  }, []);

  const applyAuthenticatedPrincipal = async (principal: ServerPrincipal) => {
    const acc = principalToUserAccount(principal);
    setState((s) => ({
      ...s,
      activeAccountId: acc.id,
      currentEmployeeId: isInternalStaffRole(acc.role) ? acc.id : s.currentEmployeeId,
      accounts: [acc, ...s.accounts.filter((a) => a.id !== acc.id)],
    }));
    setPortalViewRaw(isInternalStaffRole(acc.role) ? 'admin' : 'public');
    setRouteRaw(getDefaultRouteForRole(acc.role));
    setAuthModalOpen(false);
    await hydrateAuthenticatedData(principal);
  };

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
    await applyAuthenticatedPrincipal(principal);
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
    await applyAuthenticatedPrincipal(principal);
    notify(`Signed in via SMS OTP as ${principal.name}`, 'success');
    return { ok: true, message: res.message || 'Signed in via OTP.' };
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
    });
    if (!res.ok) {
      return { ok: false, message: res.message || 'Unable to create account.' };
    }
    const principal = res.data?.data?.principal;
    if (principal && res.data?.data?.accessToken) {
      await applyAuthenticatedPrincipal(principal);
    }
    notify(res.message || 'Account registered.', 'success');
    return { ok: true, message: res.message || 'Account registered.' };
  };

  const resetPassword = async (identifier: string): Promise<{ ok: boolean; message: string }> => {
    const res = await tlcApi.requestPasswordReset(identifier);
    if (!res.ok) {
      return { ok: false, message: res.message || 'Unable to dispatch password reset email.' };
    }
    notify(res.message || 'Password reset email sent.', 'success');
    return { ok: true, message: res.message || 'Password reset email sent.' };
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

  const updateAccountStatus = (accountId: string, status: AccountStatus) => {
    setState((s) => ({
      ...s,
      accounts: s.accounts.map((a) => (a.id === accountId ? { ...a, status } : a)),
    }));
    notify(`Account status set to ${status}`, 'success');
  };

  const updateAccountRole = (accountId: string, role: UserRole) => {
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
    notify(`Account role updated to ${role}`, 'success');
  };

  const signOut = async () => {
    await tlcApi.logout();
    setState((s) => ({
      ...s,
      activeAccountId: 'GUEST',
      currentEmployeeId: 'GUEST',
      accounts: [],
      brokerProfiles: [],
      brokerRequirements: [],
      reverificationRequests: [],
      enquiries: [],
    }));
    setPortalViewRaw('public');
    setRouteRaw('dashboard');
    notify('Signed out', 'info');
    void refreshLiveWorkspace();
  };

  const syncMasterSheetFromServer = async (): Promise<{ ok: boolean; message: string }> => {
    const res = await tlcApi.syncMasterSheet();
    if (!res.ok) {
      const msg = res.message || 'Master Sheet synchronization failed.';
      notify(msg, 'warning');
      return { ok: false, message: msg };
    }
    const stats = res.data?.stats;
    const msg = stats
      ? `Synced Master Sheet: ${stats.verifiedProperties} confirmed, ${stats.reverificationProperties} reverification, ${stats.brokersCount} brokers.`
      : 'Master Sheet synchronized successfully.';
    notify(msg, 'success');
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
      await refreshLiveWorkspace();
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
      notify('Please sign in or register as an Owner, Broker, Developer, or Staff to upload.', 'warning');
      openAuthModal('register');
      return;
    }
    setEditingUploadProperty(prefill);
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
      if (s.compareIds.length >= 4) {
        notify('Comparison supports up to 4 properties at once.', 'warning');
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

  const upsertProperty = (item: PropertyItem) => {
    const nowDate = new Date().toISOString().slice(0, 10);
    const exists = state.properties.some((p) => p.id === item.id);
    if (!exists) {
      const dup = findDuplicateProperty(item, state.properties);
      if (dup) {
        notify(
          `Duplicate blocked: ${item.propertyCode} matches existing listing ${dup.propertyCode} (${dup.projectName}).`,
          'warning'
        );
        return;
      }
    }
    setState((s) => {
      const hasExisting = s.properties.some((p) => p.id === item.id);
      const nextList = hasExisting
        ? s.properties.map((p) => (p.id === item.id ? { ...item, lastUpdated: nowDate } : p))
        : [{ ...item, dateAdded: item.dateAdded || nowDate, lastUpdated: nowDate }, ...s.properties];

      // Sync any PROJECT or TOWER scoped media items from this property into centralMediaLibrary
      const sharedFromProp = (item.mediaItems || []).filter((m) => {
        const sc = m.scope || suggestScopeForCategory(m.category);
        return sc === 'PROJECT' || sc === 'TOWER';
      });

      let nextCentral = [...s.centralMediaLibrary];
      const matchedProj = matchProjectForProperty(item, s.projects);

      for (const sm of sharedFromProp) {
        const enriched: PropertyMediaItem = {
          ...sm,
          scope: sm.scope || suggestScopeForCategory(sm.category),
          projectId: sm.projectId || matchedProj?.id || item.projectId,
          projectName: sm.projectName || matchedProj?.officialName || item.projectName,
          towerName: sm.towerName || item.towerName,
          propertyId: item.id,
          propertyCode: item.propertyCode,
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

      return { ...s, properties: nextList, centralMediaLibrary: nextCentral };
    });
    notify(`Saved ${item.propertyCode} (${item.projectName})`, 'success');
  };

  const upsertCentralMedia = (media: PropertyMediaItem) => {
    setState((s) => {
      const exists = s.centralMediaLibrary.some(
        (m) =>
          m.id === media.id ||
          m.url === media.url ||
          (media.checksum && m.checksum && m.checksum === media.checksum)
      );
      const next = exists
        ? s.centralMediaLibrary.map((m) =>
            m.id === media.id ||
            m.url === media.url ||
            (media.checksum && m.checksum && m.checksum === media.checksum)
              ? { ...m, ...media }
              : m
          )
        : [{ ...media, displayOrder: media.displayOrder ?? 0 }, ...s.centralMediaLibrary];
      return { ...s, centralMediaLibrary: next };
    });
    notify(`Media saved to Centralized Project Library (${media.scope || 'PROJECT'})`, 'success');
  };

  const deleteCentralMedia = (mediaId: string) => {
    if (!canApprovePublish(activeAccount.role)) {
      notify('Only Managers or Admins can delete centralized project media.', 'warning');
      return;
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

  const reorderCentralMedia = (draggedId: string, targetId: string) => {
    if (!draggedId || !targetId || draggedId === targetId) return;
    setState((s) => {
      const list = [...s.centralMediaLibrary];
      const fromIdx = list.findIndex((m) => m.id === draggedId);
      const toIdx = list.findIndex((m) => m.id === targetId);
      if (fromIdx < 0 || toIdx < 0) return s;
      const [moved] = list.splice(fromIdx, 1);
      list.splice(toIdx, 0, moved);
      const normalized = list.map((item, idx) => ({ ...item, displayOrder: idx }));
      return { ...s, centralMediaLibrary: normalized };
    });
    notify('Reordered project gallery — updated order synced across all linked listings', 'success');
  };

  const approveOrRejectMedia = (mediaId: string, decision: 'Approved' | 'Rejected') => {
    if (!canApprovePublish(activeAccount.role)) {
      notify('Only Managers or Admins can approve/reject media.', 'warning');
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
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
    notify('Media scope & category updated', 'success');
  };

  const setProjectCoverMedia = (mediaId: string, projectNameOrId: string) => {
    const targetKey = normalizeProjectKey(projectNameOrId);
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
        };
      }),
    }));
    notify('Updated canonical Project Cover Photograph', 'success');
  };

  const recoverUnitExteriorToCentralLibrary = (
    mediaItem: PropertyMediaItem,
    sourceProperty: PropertyItem,
    targetScope: 'PROJECT' | 'TOWER',
    targetCategory: MediaCategory,
    towerName?: string
  ) => {
    const today = new Date().toISOString().slice(0, 10);
    setState((s) => {
      const matchedProj = matchProjectForProperty(sourceProperty, s.projects);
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

  const bulkUpsertProperties = (items: PropertyItem[]) => {
    if (items.length === 0) return;
    const nowDate = new Date().toISOString().slice(0, 10);
    const { uniqueItems, duplicateCodes, closedExcludedCount } = deduplicateIncomingProperties(
      items,
      state.properties
    );
    if (uniqueItems.length === 0) {
      notify(
        `Import skipped: ${duplicateCodes.length} duplicate(s) and ${closedExcludedCount} closed/unavailable unit(s) filtered out.`,
        'warning'
      );
      return;
    }
    setState((s) => ({
      ...s,
      properties: [
        ...uniqueItems.map((item) => ({
          ...item,
          dateAdded: item.dateAdded || nowDate,
          lastUpdated: nowDate,
        })),
        ...s.properties,
      ],
    }));
    const skippedInfo =
      duplicateCodes.length > 0 || closedExcludedCount > 0
        ? ` (${duplicateCodes.length} duplicates, ${closedExcludedCount} closed excluded)`
        : '';
    notify(`Imported ${uniqueItems.length} listings into Reverification Required${skippedInfo}`, 'success');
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

  const verifyProperty = (id: string) => {
    const target = state.properties.find((p) => p.id === id);
    if (!target) return { ok: false, missing: ['Property not found'] };
    const missing = minimumRequiredMissingFields(target);
    if (missing.length > 0) {
      notify(`Cannot verify ${target.propertyCode}: ${missing.length} required fields missing.`, 'warning');
      return { ok: false, missing };
    }
    const today = new Date().toISOString().slice(0, 10);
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
    notify(`${target.propertyCode} marked Verified & Live`, 'success');
    return { ok: true, missing: [] };
  };

  const reviewPropertySubmission = (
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
    setState((s) => ({
      ...s,
      properties: s.properties.map((p) =>
        p.id === id
          ? {
              ...p,
              approvalStatus: decision,
              approvalNote: note?.trim() || undefined,
              verificationStatus:
                decision === 'Approved'
                  ? VerificationStatus.VERIFIED
                  : VerificationStatus.PENDING,
              lastVerifiedDate: decision === 'Approved' ? today : p.lastVerifiedDate,
              verifiedBy: decision === 'Approved' ? activeAccount.name : p.verifiedBy,
              lastUpdated: today,
            }
          : p
      ),
    }));
    notify(
      `${target.propertyCode} ${decision === 'Approved' ? 'approved & published live' : decision.toLowerCase()}`,
      decision === 'Approved' ? 'success' : 'info'
    );
    return { ok: true };
  };

  const updatePropertyAvailability = (id: string, status: AvailabilityStatus) => {
    const today = new Date().toISOString().slice(0, 10);
    setState((s) => ({
      ...s,
      properties: s.properties.map((p) =>
        p.id === id ? { ...p, availabilityStatus: status, lastUpdated: today } : p
      ),
    }));
    notify(`Availability updated to ${status}`, 'success');
  };

  const archiveProperty = (id: string) => {
    setState((s) => ({
      ...s,
      properties: s.properties.map((p) =>
        p.id === id
          ? {
              ...p,
              archiveStatus:
                p.archiveStatus === ArchiveStatus.ARCHIVED
                  ? ArchiveStatus.ACTIVE
                  : ArchiveStatus.ARCHIVED,
            }
          : p
      ),
    }));
    notify('Property archive status updated', 'info');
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

  const createBrokerProfile: TlcContextValue['createBrokerProfile'] = (payload) => {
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

    const today = new Date().toISOString().slice(0, 10);
    const cleanPhone = normalizeIndianPhone(payload.phone);
    const cleanWa = normalizeIndianPhone(payload.whatsappPhone || payload.phone);
    const profile: BrokerProfile = {
      ...payload,
      id: `BRK-${Date.now().toString().slice(-6)}`,
      name: cleanName,
      company: payload.company.trim(),
      phone: cleanPhone || undefined,
      whatsappPhone: cleanWa || undefined,
      verificationStatus: isAdminActor ? 'Verified' : 'Pending Verification',
      accessStatus: 'Active',
      claimedByAccountId: isAdminActor ? payload.claimedByAccountId : activeAccount.id,
      claimStatus: isAdminActor ? 'Approved' : 'Pending Review',
      dataSource: isAdminActor ? 'Admin Added' : 'Broker Registration',
      sourceRef: isAdminActor
        ? `Admin Directory Entry by ${activeAccount.name}`
        : `Self-Registered Broker (${activeAccount.name})`,
      createdAt: today,
      updatedAt: today,
      verifiedAt: isAdminActor ? today : undefined,
      verifiedBy: isAdminActor ? activeAccount.name : undefined,
    };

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
    return { ok: true, message: 'Broker profile saved.', profile };
  };

  const updateBrokerProfile: TlcContextValue['updateBrokerProfile'] = (brokerId, patch) => {
    const target = state.brokerProfiles.find((b) => b.id === brokerId);
    if (!target) return { ok: false, message: 'Broker profile not found.' };
    const isAdminActor = canManageBrokerNetwork(activeAccount.role);
    const isOwner = target.claimedByAccountId === activeAccount.id;
    if (!isAdminActor && !isOwner) {
      notify('You can only update your own verified/claimed broker profile.', 'warning');
      return { ok: false, message: 'Unauthorized profile edit.' };
    }
    const today = new Date().toISOString().slice(0, 10);
    setState((s) => ({
      ...s,
      brokerProfiles: s.brokerProfiles.map((b) =>
        b.id === brokerId
          ? {
              ...b,
              ...patch,
              phone:
                patch.phone !== undefined
                  ? normalizeIndianPhone(patch.phone) || undefined
                  : b.phone,
              whatsappPhone:
                patch.whatsappPhone !== undefined
                  ? normalizeIndianPhone(patch.whatsappPhone) || undefined
                  : b.whatsappPhone,
              updatedAt: today,
            }
          : b
      ),
    }));
    notify(`Updated broker profile for ${patch.name?.trim() || target.name}`, 'success');
    return { ok: true, message: 'Profile updated.' };
  };

  const submitBrokerClaimRequest: TlcContextValue['submitBrokerClaimRequest'] = (brokerId, claim) => {
    if (!canAccessTlcConnect(activeAccount.role, activeAccount.status)) {
      return { ok: false, message: 'Only registered brokers can claim profiles.' };
    }
    const target = state.brokerProfiles.find((b) => b.id === brokerId);
    if (!target) return { ok: false, message: 'Broker profile not found.' };
    if (target.claimedByAccountId && target.claimedByAccountId !== activeAccount.id) {
      return { ok: false, message: 'This profile is already claimed by another verified broker.' };
    }
    if (!claim.otpVerified) {
      return { ok: false, message: 'Complete mobile OTP verification before submitting claim.' };
    }
    const today = new Date().toISOString().slice(0, 10);
    setState((s) => ({
      ...s,
      brokerProfiles: s.brokerProfiles.map((b) =>
        b.id === brokerId
          ? {
              ...b,
              claimStatus: 'Pending Review',
              claimRequest: {
                ...claim,
                accountId: activeAccount.id,
                requestedAt: today,
              },
              updatedAt: today,
            }
          : b
      ),
    }));
    notify(`Claim submitted for ${target.name} — awaiting TLC Admin verification`, 'success');
    return { ok: true, message: 'Claim request submitted for TLC verification.' };
  };

  const reviewBrokerClaim: TlcContextValue['reviewBrokerClaim'] = (brokerId, decision) => {
    if (!canManageBrokerNetwork(activeAccount.role)) {
      notify('Only authorized TLC Admins can review broker claims.', 'warning');
      return { ok: false, message: 'Admin permission required.' };
    }
    const target = state.brokerProfiles.find((b) => b.id === brokerId);
    if (!target) return { ok: false, message: 'Broker profile not found.' };
    const today = new Date().toISOString().slice(0, 10);
    setState((s) => ({
      ...s,
      brokerProfiles: s.brokerProfiles.map((b) => {
        if (b.id !== brokerId) return b;
        if (decision === 'Approved') {
          const req = b.claimRequest;
          const nextPhone = normalizeIndianPhone(req?.requesterPhone) || b.phone;
          return {
            ...b,
            company: req?.company?.trim() || b.company,
            reraNumber: req?.reraNumber?.trim() || b.reraNumber,
            phone: nextPhone || undefined,
            whatsappPhone: nextPhone || b.whatsappPhone,
            email: req?.requesterEmail?.trim() || b.email,
            claimedByAccountId: req?.accountId || b.claimedByAccountId,
            claimStatus: 'Approved',
            verificationStatus: 'Verified',
            accessStatus: 'Active',
            verifiedAt: today,
            verifiedBy: activeAccount.name,
            updatedAt: today,
          };
        }
        return {
          ...b,
          claimStatus: 'Rejected',
          claimRequest: undefined,
          verificationStatus: b.claimedByAccountId ? b.verificationStatus : 'Unclaimed',
          updatedAt: today,
        };
      }),
    }));
    notify(
      decision === 'Approved'
        ? `Verified & approved broker profile for ${target.name}`
        : `Rejected claim for ${target.name}`,
      decision === 'Approved' ? 'success' : 'info'
    );
    return { ok: true, message: `Claim ${decision.toLowerCase()}.` };
  };

  const updateBrokerGovernance: TlcContextValue['updateBrokerGovernance'] = (brokerId, patch) => {
    if (!canManageBrokerNetwork(activeAccount.role)) {
      notify('Only authorized TLC Admins can update broker governance controls.', 'warning');
      return { ok: false, message: 'Admin permission required.' };
    }
    const today = new Date().toISOString().slice(0, 10);
    setState((s) => ({
      ...s,
      brokerProfiles: s.brokerProfiles.map((b) =>
        b.id === brokerId
          ? {
              ...b,
              ...patch,
              verifiedAt: patch.verificationStatus === 'Verified' ? today : b.verifiedAt,
              verifiedBy:
                patch.verificationStatus === 'Verified' ? activeAccount.name : b.verifiedBy,
              updatedAt: today,
            }
          : b
      ),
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

  const mergeDuplicateBrokers: TlcContextValue['mergeDuplicateBrokers'] = (
    primaryId,
    duplicateId
  ) => {
    if (!canManageBrokerNetwork(activeAccount.role)) {
      return { ok: false, message: 'Admin permission required.' };
    }
    const primary = state.brokerProfiles.find((b) => b.id === primaryId);
    const dup = state.brokerProfiles.find((b) => b.id === duplicateId);
    if (!primary || !dup || primary.id === dup.id) {
      return { ok: false, message: 'Invalid broker merge pair.' };
    }
    const merged = mergeBrokerProfiles(primary, dup);
    setState((s) => ({
      ...s,
      brokerProfiles: s.brokerProfiles
        .filter((b) => b.id !== duplicateId)
        .map((b) => (b.id === primaryId ? merged : b)),
    }));
    notify(`Merged duplicate record into ${merged.name}`, 'success');
    return { ok: true, message: 'Duplicate records merged.' };
  };

  const deleteBrokerProfile: TlcContextValue['deleteBrokerProfile'] = (brokerId) => {
    if (!canManageBrokerNetwork(activeAccount.role)) {
      return { ok: false, message: 'Admin permission required.' };
    }
    setState((s) => ({
      ...s,
      brokerProfiles: s.brokerProfiles.filter((b) => b.id !== brokerId),
    }));
    notify('Broker profile removed from directory', 'info');
    return { ok: true, message: 'Deleted.' };
  };

  const addBrokerRequirement: TlcContextValue['addBrokerRequirement'] = (payload) => {
    if (!canAccessTlcConnect(activeAccount.role, activeAccount.status)) {
      notify('Only active registered Brokers or Admins can post active requirements.', 'warning');
      return { ok: false, message: 'Unauthorized.' };
    }
    if (!payload.title.trim()) {
      return { ok: false, message: 'Requirement headline is required.' };
    }
    const today = new Date().toISOString().slice(0, 10);
    const linkedProfile = state.brokerProfiles.find(
      (b) => b.claimedByAccountId === activeAccount.id
    );
    const nextCode = `REQ-${101 + state.brokerRequirements.length}`;
    const safeBrief = sanitizePublicRequirementBrief(payload.publicBrief || '');
    const req: BrokerRequirement = {
      ...payload,
      id: `REQ-${Date.now().toString().slice(-6)}`,
      requirementCode: nextCode,
      title: payload.title.trim(),
      publicBrief: safeBrief,
      postedByBrokerId: linkedProfile?.id,
      postedByAccountId: activeAccount.id,
      postedByName: linkedProfile?.name || activeAccount.name,
      postedByCompany: linkedProfile?.company || activeAccount.company,
      contactSharingAllowed: Boolean(
        payload.contactSharingAllowed &&
          (linkedProfile ? linkedProfile.contactSharingEnabled : true)
      ),
      contactPhone:
        payload.contactSharingAllowed && (linkedProfile?.phone || activeAccount.phone)
          ? normalizeIndianPhone(linkedProfile?.phone || activeAccount.phone) || undefined
          : undefined,
      status: 'Active',
      dataSource: 'Broker Posted',
      createdAt: today,
      updatedAt: today,
    };
    setState((s) => ({
      ...s,
      brokerRequirements: [req, ...s.brokerRequirements],
    }));
    notify(`Published active requirement ${req.requirementCode}`, 'success');
    return { ok: true, message: 'Requirement published.', requirement: req };
  };

  const updateBrokerRequirementStatus: TlcContextValue['updateBrokerRequirementStatus'] = (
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
    const today = new Date().toISOString().slice(0, 10);
    setState((s) => ({
      ...s,
      brokerRequirements: s.brokerRequirements.map((r) =>
        r.id === requirementId ? { ...r, status, updatedAt: today } : r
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

  const addEnquiry: TlcContextValue['addEnquiry'] = (payload) => {
    const today = new Date().toISOString().slice(0, 10);
    const next: PropertyEnquiry = {
      ...payload,
      id: `ENQ-${Date.now().toString().slice(-5)}`,
      status:
        payload.status ??
        (payload.kind === 'Site Visit' ? 'Site Visit Scheduled' : 'New'),
      createdAt: today,
      updatedAt: today,
    };
    setState((s) => ({
      ...s,
      enquiries: [next, ...s.enquiries],
    }));
    notify(
      payload.kind === 'Site Visit'
        ? `Site visit request submitted for ${payload.projectName}`
        : `Enquiry submitted for ${payload.projectName}`,
      'success'
    );
  };

  const updateEnquiryStatus = (id: string, status: EnquiryStatus) => {
    const today = new Date().toISOString().slice(0, 10);
    setState((s) => ({
      ...s,
      enquiries: s.enquiries.map((e) =>
        e.id === id ? { ...e, status, updatedAt: today } : e
      ),
    }));
    notify(`Enquiry status updated to ${status}`, 'success');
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

  return React.createElement(
    TlcContext.Provider,
    {
      value: {
        route,
        setRoute,
        theme: state.theme,
        toggleTheme,
        filter,
        setFilter,
        resetFilter,
        properties: state.properties,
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
        projects: state.projects,
        developers: SEED_DEVELOPERS,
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
        updateEnquiryStatus,
        reverificationRequests: state.reverificationRequests,
        requestPropertyReverification,
        approveReverificationAndPublish,
        refreshLiveWorkspace,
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
        openAuthModal,
        closeAuthModal,
        signInWithEmail,
        sendMobileOtp,
        verifyMobileOtp,
        registerAccount,
        resetPassword,
        switchAccount,
        updateAccountStatus,
        updateAccountRole,
        signOut,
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
