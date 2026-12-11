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

const STORAGE_KEY = 'tlc_web_workspace_v2';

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
  const initialProperties = buildSeedInventory();
  return {
    theme: 'light',
    properties: initialProperties,
    centralMediaLibrary: buildInitialCentralMediaLibrary(),
    leads: SEED_CRM_LEADS,
    deals: SEED_DEALS,
    calls: SEED_CALLS,
    projects: SEED_PROJECTS,
    tenants: SEED_TENANTS,
    tenantIssues: SEED_TENANT_ISSUES,
    brokersVendors: SEED_BROKERS_VENDORS,
    brokerProfiles: buildActualSeedBrokerProfiles(SEED_BROKERS_VENDORS, initialProperties),
    brokerRequirements: SEED_BROKER_REQUIREMENTS,
    dailyReports: SEED_DAILY_REPORTS,
    enquiries: SEED_ENQUIRIES,
    reverificationRequests: [],
    employees: SEED_EMPLOYEES,
    currentEmployeeId: SEED_EMPLOYEES[0]?.id ?? 'GUEST',
    accounts: SEED_USER_ACCOUNTS,
    activeAccountId: 'GUEST',
    compareIds: ['prop-oo-1050', 'prop-lo-028'],
    shortlistIds: ['prop-oo-1050', 'prop-pl-1017'],
    settings: {
      companyNameCommercial: 'The Leasing Company — Commercial',
      companyNameResidential: 'The Leasing Company — Residential',
      verificationValidityDays: 60,
      revealConfidentialPhones: false,
    },
  };
}

function loadState(): PersistedWorkspace {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialState();
    const parsed = JSON.parse(raw) as Partial<PersistedWorkspace>;
    const base = createInitialState();
    return {
      ...base,
      ...parsed,
      centralMediaLibrary:
        Array.isArray(parsed.centralMediaLibrary) && parsed.centralMediaLibrary.length > 0
          ? parsed.centralMediaLibrary
          : base.centralMediaLibrary,
      brokerProfiles:
        Array.isArray(parsed.brokerProfiles) && parsed.brokerProfiles.length > 0
          ? parsed.brokerProfiles
          : base.brokerProfiles,
      brokerRequirements:
        Array.isArray(parsed.brokerRequirements) && parsed.brokerRequirements.length > 0
          ? parsed.brokerRequirements
          : base.brokerRequirements,
      enquiries:
        Array.isArray(parsed.enquiries) && parsed.enquiries.length > 0
          ? parsed.enquiries
          : base.enquiries,
      reverificationRequests: Array.isArray(parsed.reverificationRequests)
        ? parsed.reverificationRequests
        : [],
      accounts:
        Array.isArray(parsed.accounts) && parsed.accounts.length > 0
          ? parsed.accounts
          : base.accounts,
      activeAccountId: parsed.activeAccountId || base.activeAccountId,
      settings: { ...base.settings, ...(parsed.settings ?? {}) },
    };
  } catch {
    return createInitialState();
  }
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
  requestPropertyReverification: (property: PropertyItem, note?: string) => { ok: boolean; request?: ReverificationRequest };
  approveReverificationAndPublish: (id: string, availability?: AvailabilityStatus) => { ok: boolean; missing?: string[] };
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
  signInWithEmail: (email: string, passwordOrPin: string, requireStaff?: boolean) => { ok: boolean; message: string };
  sendMobileOtp: (phone: string) => { ok: boolean; demoCode?: string; message: string };
  verifyMobileOtp: (phone: string, otp: string) => { ok: boolean; message: string };
  signInWithGoogleDemo: (email?: string, name?: string) => void;
  registerAccount: (payload: {
    name: string;
    email: string;
    phone: string;
    role: UserRole;
    company?: string;
    reraNumber?: string;
    passwordOrPin: string;
  }) => { ok: boolean; message: string };
  resetPassword: (identifier: string, newPassword: string) => { ok: boolean; message: string };
  switchAccount: (accountId: string) => void;
  updateAccountStatus: (accountId: string, status: AccountStatus) => void;
  updateAccountRole: (accountId: string, role: UserRole) => void;
  signOut: () => void;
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
  const [pendingOtp, setPendingOtp] = useState<{ phone: string; code: string; expiresAt: number } | null>(null);
  const [editingUploadProperty, setEditingUploadProperty] = useState<PropertyItem | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore storage quota errors
    }
  }, [state]);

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

  const signInWithEmail = (email: string, passwordOrPin: string, requireStaff = false) => {
    const cleanEmail = email.trim().toLowerCase();
    const acc = state.accounts.find((a) => a.email.trim().toLowerCase() === cleanEmail);
    if (!acc) {
      return { ok: false, message: 'No account found for that email address.' };
    }
    if (requireStaff && !isInternalStaffRole(acc.role)) {
      return { ok: false, message: 'This portal is restricted to authorized TLC team & admins.' };
    }
    if (acc.status === 'Suspended') {
      return { ok: false, message: 'This account is suspended. Contact TLC Admin.' };
    }
    if (!acc.passwordOrPin || !passwordOrPin.trim() || acc.passwordOrPin !== passwordOrPin.trim()) {
      return { ok: false, message: requireStaff ? 'Incorrect team PIN or password.' : 'Incorrect password.' };
    }
    const nowIso = new Date().toISOString().slice(0, 10);
    setState((s) => ({
      ...s,
      activeAccountId: acc.id,
      currentEmployeeId: isInternalStaffRole(acc.role) ? acc.id : s.currentEmployeeId,
      accounts: s.accounts.map((a) => (a.id === acc.id ? { ...a, lastLoginAt: nowIso } : a)),
    }));
    setPortalViewRaw(isInternalStaffRole(acc.role) ? 'admin' : 'public');
    setRouteRaw(getDefaultRouteForRole(acc.role));
    setAuthModalOpen(false);
    notify(`Signed in as ${acc.name} (${acc.role})`, 'success');
    return { ok: true, message: 'Signed in successfully.' };
  };

  const sendMobileOtp = (phone: string) => {
    const digits = phone.replace(/\D/g, '').slice(-10);
    if (digits.length !== 10) {
      return { ok: false, message: 'Enter a valid 10-digit Indian mobile number.' };
    }
    if (!import.meta.env.DEV) {
      return {
        ok: false,
        message: 'Simulated client-side OTP is disabled in production. Use verified server authentication.',
      };
    }
    const code = String(Math.floor(100000 + Math.random() * 900000));
    setPendingOtp({ phone: digits, code, expiresAt: Date.now() + 5 * 60 * 1000 });
    notify(`OTP issued for +91 ${digits} (Dev Mode)`, 'info');
    return { ok: true, demoCode: code, message: `OTP sent to +91 ${digits}` };
  };

  const verifyMobileOtp = (phone: string, otp: string) => {
    if (!import.meta.env.DEV) {
      return {
        ok: false,
        message: 'Simulated client-side OTP verification is disabled in production.',
      };
    }
    const digits = phone.replace(/\D/g, '').slice(-10);
    if (!pendingOtp || pendingOtp.phone !== digits) {
      return { ok: false, message: 'Please request an OTP for this mobile number first.' };
    }
    if (Date.now() > pendingOtp.expiresAt) {
      return { ok: false, message: 'OTP expired. Request a fresh OTP.' };
    }
    if (pendingOtp.code !== otp.trim()) {
      return { ok: false, message: 'Invalid 6-digit OTP code.' };
    }
    const today = new Date().toISOString().slice(0, 10);
    const existing = state.accounts.find((a) => a.phone.replace(/\D/g, '').slice(-10) === digits);
    if (existing) {
      if (existing.status === 'Suspended') {
        return { ok: false, message: 'This account is suspended. Contact TLC Admin.' };
      }
      setState((s) => ({
        ...s,
        activeAccountId: existing.id,
        currentEmployeeId: isInternalStaffRole(existing.role) ? existing.id : s.currentEmployeeId,
        accounts: s.accounts.map((a) => (a.id === existing.id ? { ...a, lastLoginAt: today } : a)),
      }));
      setPortalViewRaw(isInternalStaffRole(existing.role) ? 'admin' : 'public');
      setRouteRaw(getDefaultRouteForRole(existing.role));
      setPendingOtp(null);
      setAuthModalOpen(false);
      notify(`Signed in via OTP as ${existing.name}`, 'success');
      return { ok: true, message: 'Signed in via OTP.' };
    }

    const newAcc: UserAccount = {
      id: `USR-${Date.now().toString().slice(-6)}`,
      name: `Client ${digits.slice(-4)}`,
      email: `user.${digits.slice(-4)}@theleasingcompany.in`,
      phone: digits,
      role: UserRole.CLIENT,
      division: 'External Portal',
      passwordOrPin: otp.trim(),
      status: 'Active',
      authProvider: 'otp',
      createdAt: today,
      lastLoginAt: today,
    };
    setState((s) => ({
      ...s,
      accounts: [newAcc, ...s.accounts],
      activeAccountId: newAcc.id,
    }));
    setPortalViewRaw('public');
    setRouteRaw('role-dashboard');
    setPendingOtp(null);
    setAuthModalOpen(false);
    notify(`Verified +91 ${digits} & signed in`, 'success');
    return { ok: true, message: 'Account verified and signed in.' };
  };

  const signInWithGoogleDemo = (email = 'ananya.mehta@fintech.in', name = 'Ananya Mehta') => {
    if (!import.meta.env.DEV) {
      notify('Simulated Google login is disabled in production. Use verified OAuth or Email credentials.', 'warning');
      return;
    }
    const cleanEmail = email.trim().toLowerCase();
    const today = new Date().toISOString().slice(0, 10);
    const matched = state.accounts.find((a) => a.email.toLowerCase() === cleanEmail);

    if (matched) {
      setState((s) => ({
        ...s,
        activeAccountId: matched.id,
        currentEmployeeId: isInternalStaffRole(matched.role) ? matched.id : s.currentEmployeeId,
        accounts: s.accounts.map((a) => (a.id === matched.id ? { ...a, lastLoginAt: today } : a)),
      }));
      setPortalViewRaw(isInternalStaffRole(matched.role) ? 'admin' : 'public');
      setRouteRaw(getDefaultRouteForRole(matched.role));
      setAuthModalOpen(false);
      notify(`Signed in with Google as ${matched.name}`, 'success');
      return;
    }

    const created: UserAccount = {
      id: `USR-G-${Date.now().toString().slice(-5)}`,
      name: name.trim() || 'Google User',
      email: cleanEmail,
      phone: '',
      role: UserRole.CLIENT,
      division: 'External Portal',
      passwordOrPin: '',
      status: 'Active',
      authProvider: 'google',
      createdAt: today,
      lastLoginAt: today,
    };
    setState((s) => ({
      ...s,
      accounts: [created, ...s.accounts],
      activeAccountId: created.id,
    }));
    setPortalViewRaw('public');
    setRouteRaw('role-dashboard');
    setAuthModalOpen(false);
    notify(`Signed in with Google as ${created.name}`, 'success');
  };

  const registerAccount: TlcContextValue['registerAccount'] = (payload) => {
    const cleanEmail = payload.email.trim().toLowerCase();
    const cleanPhone = payload.phone.replace(/\D/g, '').slice(-10);
    if (!payload.name.trim() || !cleanEmail || cleanPhone.length !== 10 || !payload.passwordOrPin.trim()) {
      return { ok: false, message: 'Name, valid email, 10-digit mobile, and password are required.' };
    }
    if (state.accounts.some((a) => a.email.toLowerCase() === cleanEmail)) {
      return { ok: false, message: 'An account with this email already exists. Try signing in.' };
    }
    const today = new Date().toISOString().slice(0, 10);
    const needsApproval =
      payload.role === UserRole.BROKER ||
      payload.role === UserRole.OWNER ||
      payload.role === UserRole.DEVELOPER;
    const newAccount: UserAccount = {
      id: `USR-${Date.now().toString().slice(-6)}`,
      name: payload.name.trim(),
      email: cleanEmail,
      phone: cleanPhone,
      role: payload.role,
      division: isInternalStaffRole(payload.role) ? 'All Businesses' : 'External Portal',
      company: payload.company?.trim() || undefined,
      reraNumber: payload.reraNumber?.trim() || undefined,
      passwordOrPin: payload.passwordOrPin.trim(),
      status: needsApproval ? 'Pending Approval' : 'Active',
      authProvider: 'email',
      createdAt: today,
      lastLoginAt: today,
    };
    setState((s) => ({
      ...s,
      accounts: [newAccount, ...s.accounts],
      activeAccountId: newAccount.id,
    }));
    setPortalViewRaw(isInternalStaffRole(newAccount.role) ? 'admin' : 'public');
    setRouteRaw(getDefaultRouteForRole(newAccount.role));
    setAuthModalOpen(false);
    notify(
      needsApproval
        ? `Registered as ${payload.role} (Pending Admin Approval — submissions enter Review Queue)`
        : `Welcome ${newAccount.name}! Account created.`,
      'success'
    );
    return { ok: true, message: 'Account created.' };
  };

  const resetPassword = (identifier: string, newPassword: string) => {
    if (!import.meta.env.DEV) {
      return {
        ok: false,
        message: 'Unverified password reset is disabled in production. Use server-verified reset link.',
      };
    }
    const q = identifier.trim().toLowerCase();
    const digits = identifier.replace(/\D/g, '').slice(-10);
    const target = state.accounts.find(
      (a) =>
        a.email.toLowerCase() === q ||
        (digits.length === 10 && a.phone.replace(/\D/g, '').slice(-10) === digits)
    );
    if (!target) {
      return { ok: false, message: 'No matching account found for that email or mobile.' };
    }
    if (newPassword.trim().length < 4) {
      return { ok: false, message: 'New password or PIN must be at least 4 characters.' };
    }
    setState((s) => ({
      ...s,
      accounts: s.accounts.map((a) =>
        a.id === target.id ? { ...a, passwordOrPin: newPassword.trim() } : a
      ),
    }));
    notify(`Password updated for ${target.email}`, 'success');
    return { ok: true, message: 'Password updated. You can now sign in.' };
  };

  const switchAccount = (accountId: string) => {
    if (accountId === 'GUEST') {
      signOut();
      return;
    }
    if (!import.meta.env.DEV) {
      notify('Quick account switching is disabled in production. Please sign in with credentials.', 'warning');
      return;
    }
    const target = state.accounts.find((a) => a.id === accountId);
    if (!target) return;
    setState((s) => ({
      ...s,
      activeAccountId: target.id,
      currentEmployeeId: isInternalStaffRole(target.role) ? target.id : s.currentEmployeeId,
    }));
    setPortalViewRaw(isInternalStaffRole(target.role) ? 'admin' : 'public');
    setRouteRaw(getDefaultRouteForRole(target.role));
    notify(`Switched session to ${target.name} (${target.role})`, 'info');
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

  const signOut = () => {
    setState((s) => ({ ...s, activeAccountId: 'GUEST' }));
    setPortalViewRaw('public');
    setRouteRaw('dashboard');
    notify('Signed out', 'info');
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

  const requestPropertyReverification: TlcContextValue['requestPropertyReverification'] = (
    property,
    note
  ) => {
    if (!canAccessReverificationInventory(activeAccount.role)) {
      notify('Only registered Brokers and Admins can request property reverification.', 'warning');
      return { ok: false };
    }
    const nowIso = new Date().toISOString().slice(0, 10);
    const req: ReverificationRequest = {
      id: `REV-${Date.now().toString().slice(-6)}`,
      propertyId: property.id,
      propertyCode: property.propertyCode,
      projectName: property.projectName,
      location: property.location,
      requestedById: activeAccount.id,
      requestedByName: activeAccount.name,
      requestedByRole: activeAccount.role,
      requestedByCompany: activeAccount.company,
      note: note?.trim() || undefined,
      status: 'Requested',
      requestedAt: nowIso,
    };
    setState((s) => ({
      ...s,
      reverificationRequests: [req, ...s.reverificationRequests],
    }));
    notify(`Reverification requested for ${property.propertyCode} — TLC notified`, 'success');
    return { ok: true, request: req };
  };

  const approveReverificationAndPublish = (
    id: string,
    availability: AvailabilityStatus = AvailabilityStatus.AVAILABLE
  ) => {
    if (!canApprovePublish(activeAccount.role)) {
      notify('Only authorized TLC Admins or Managers can verify and publish properties.', 'warning');
      return { ok: false };
    }
    const target = state.properties.find((p) => p.id === id);
    if (!target) return { ok: false };

    const today = new Date().toISOString().slice(0, 10);
    setState((s) => ({
      ...s,
      properties: s.properties.map((p) =>
        p.id === id
          ? {
              ...p,
              availabilityStatus: availability,
              verificationStatus: VerificationStatus.VERIFIED,
              approvalStatus: 'Approved',
              lastVerifiedDate: today,
              verifiedBy: activeAccount.name,
              lastUpdated: today,
            }
          : p
      ),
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
      `${target.propertyCode} verified, approved & moved to Confirmed Inventory`,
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
        signInWithGoogleDemo,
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
