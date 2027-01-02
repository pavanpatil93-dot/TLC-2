import {
  AccountStatus,
  AvailabilityStatus,
  BrokerCreditLedgerEntry,
  BrokerMembershipRequest,
  BrokerMembershipTier,
  BrokerProfile,
  BrokerRequirement,
  BrokerVerificationEvidence,
  ClientRegistrationPhoneMode,
  CpCommissionType,
  CpEmpanelmentStatus,
  CpOfferStatus,
  DeveloperBrokerExportPackage,
  DeveloperBrokerExportPackageCode,
  DeveloperBrokerExportRequest,
  DeveloperClientRegistrationTerms,
  DeveloperCpBrokerageOffer,
  DeveloperCpEmpanelment,
  DeveloperProfile,
  DeveloperReadinessSummary,
  DirectoryProject,
  EnquiryStatus,
  PropertyEnquiry,
  PropertyItem,
  PropertyMediaItem,
  ReverificationRequest,
  SourcingManagerDiscoveryItem,
  UserRole,
} from '../types/tlc';
import type { BrokerMembershipSummary } from '../utils/brokerMembership';

export type DeveloperClaimStatus =
  | 'Submitted'
  | 'Under Review'
  | 'Documents Requested'
  | 'Needs Correction'
  | 'Approved'
  | 'Rejected';

export interface DeveloperClaimVerificationDocument {
  label: string;
  url?: string;
  ref?: string;
  type?: string;
  uploadedAt?: string;
}

export interface DeveloperClaimAuditEntry {
  id: string;
  action: 'submitted' | 'under_review' | 'documents_requested' | 'approved' | 'project_associated' | 'rejected';
  actorId: string;
  actorName?: string;
  actorRole: string;
  fromStatus?: DeveloperClaimStatus;
  toStatus: DeveloperClaimStatus;
  note?: string;
  at: string;
}

export interface DeveloperSalesApprovalAccountRecord {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  status: AccountStatus;
  approvalState: 'Pending Approval' | 'Documents Requested' | 'Approved' | 'Rejected';
  company: string;
  reraNumber: string;
  adminNote?: string;
  reviewedAt?: string;
  reviewedByEmail?: string;
}

export interface DeveloperSourcingApprovalRecord {
  projectId: string;
  projectName: string;
  locality: string;
  accountId: string;
  accountEmail: string;
  accountName: string;
  accountCompany: string;
  accountPhone: string;
  accountRole: UserRole;
  affiliation: string;
  state: 'Pending' | 'Approved' | 'Declined' | 'Revoked';
  approvalState: 'Pending' | 'Documents Requested' | 'Approved' | 'Declined' | 'Revoked';
  proposal: string;
  revision: number;
  updatedAt: string;
  adminNote?: string;
}

export interface ProjectSalesTeamContactRecord {
  id: string;
  projectId: string;
  projectName: string;
  locality: string;
  name: string;
  role: string;
  phone: string;
  email: string;
  updatedAt: string;
}

export interface AdminDeveloperSalesApprovalsPayload {
  developerRegistrations: DeveloperSalesApprovalAccountRecord[];
  projectClaims: DeveloperProjectClaimRecord[];
  sourcingRequests: DeveloperSourcingApprovalRecord[];
  projectSalesTeamContacts: ProjectSalesTeamContactRecord[];
  counts: {
    pendingDeveloperRegistrations: number;
    pendingProjectClaims: number;
    docsRequestedProjectClaims: number;
    pendingSourcingRequests: number;
    totalPending: number;
  };
}

export interface DeveloperProjectClaimRecord {
  id: string;
  projectId: string;
  projectName: string;
  developerId: string;
  developerName?: string;
  developerCompany?: string;
  developerEmail?: string;
  developerPhone?: string;
  developerRera?: string;
  type: 'Claim' | 'Correction';
  status: DeveloperClaimStatus;
  note: string;
  verificationDocuments?: DeveloperClaimVerificationDocument[];
  adminNote?: string;
  reviewedBy?: string;
  reviewedByName?: string;
  reviewedAt?: string;
  auditHistory?: DeveloperClaimAuditEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface ServerPrincipal {
  id: string;
  email: string;
  name: string;
  phone: string;
  role: UserRole;
  status: AccountStatus;
  company?: string;
  reraNumber?: string;
  division: 'All Businesses' | 'Commercial' | 'Residential' | 'External Portal';
  authProvider: 'email' | 'otp' | 'google' | 'staff';
  needsOnboarding?: boolean;
  tokenVerified: true;
}

export interface ConfidentialVaultPayload {
  adminFollowUpAt?: string;
  propertyId: string;
  propertyCode: string;
  projectName: string;
  location: string;
  towerName?: string;
  unitNumber: string;
  ownerName: string;
  ownerPhone: string;
  brokerName?: string;
  brokerPhone?: string;
  source: string;
  remarks: string;
  accessedBy: string;
  accessedAt: string;
}

export interface MasterSheetDryRunTabBreakdown {
  sheetTitle: string;
  portfolio: 'Commercial' | 'Residential';
  defaultTab: string;
  totalRows: number;
  eligible: number;
  duplicate: number;
  incomplete: number;
  verified: number;
  unverified: number;
  closed: number;
  detectedHeaders: string[];
}

export interface IncompleteInventoryRecord {
  tempId: string;
  sheetTitle: string;
  rowIndex: number;
  sourceRef: string;
  propertyCode: string;
  projectName: string;
  location: string;
  portfolio: 'Commercial' | 'Residential';
  tab: string;
  missingFields: string[];
  candidateProperty: PropertyItem;
}

export interface DuplicateLogRecord {
  sheetTitle: string;
  rowIndex: number;
  sourceRef: string;
  propertyCode: string;
  projectName: string;
  reason: 'Duplicate';
  details: string;
}

export interface BrokerTabBreakdown {
  sheetTitle: string;
  directorySheet: string;
  detectedHeaders: string[];
  totalRows: number;
  uniqueInTab: number;
  duplicateInTab: number;
  withPhoneCount: number;
}

export interface MasterSheetDryRunPreview {
  sheetIdSuffix: string;
  previewedAt: string;
  tabsScanned: string[];
  projectsSummary: {
    total: number;
    commercial: number;
    residential: number;
  };
  brokersCount: number;
  brokersRawCount?: number;
  brokersDeduplicatedCount?: number;
  brokerTabBreakdown?: BrokerTabBreakdown[];
  summary: {
    totalScannedRows: number;
    eligibleCount: number;
    newEligibleCount?: number;
    matchedExistingCount?: number;
    duplicateCount: number;
    intraSheetDuplicateCount: number;
    alreadyInDbDuplicateCount: number;
    incompleteCount: number;
    verifiedEligibleCount: number;
    reverificationRequiredCount: number;
    closedExcludedCount: number;
  };
  tabBreakdown: MasterSheetDryRunTabBreakdown[];
  sampleIssues: Array<{
    sheetTitle: string;
    propertyCode: string;
    projectName: string;
    reason: 'Duplicate' | 'Incomplete' | 'Closed';
    details: string;
  }>;
}

export interface AdminDashboardSummaryPayload {
  stats: {
    propertiesTotal: number;
    propertiesPublished: number | null;
    propertiesVerifiedUnpublished: number;
    propertiesConfirmedAvailable: number;
    propertiesReverification: number;
    propertiesSourceMissing?: number;
    propertiesClosedOrArchived: number;
    incompleteInventoryCount: number;
    projectsTotal: number;
    projectsCommercial: number;
    projectsResidential: number;
    brokersDirectoryTotal: number;
    registeredBrokersCount: number;
    registeredOwnersCount: number;
    registeredClientsCount: number;
    accountsTotal: number;
    accountsActive: number;
    accountsPendingApproval: number;
    accountsSuspended: number;
    enquiriesTotal: number;
    enquiriesOpen: number;
    reverificationRequestsOpen: number;
    pendingBrokerVerifications?: number;
    pendingDeveloperClaims?: number;
    pendingDeveloperProposals?: number;
    pendingNewProjectRequests?: number;
    pendingPropertyApprovals?: number;
    pendingMediaApprovals?: number;
    pendingWhatsappIntake?: number;
    totalPendingApprovals?: number;
  };
  projectsSource: 'hostinger-postgres' | 'tlc-master-sheet-live';
  masterSheetSync: {
    lastSyncAt: string | null;
    lastSyncStatus: string;
    lastSyncActor: string | null;
    lastSyncSummary: Record<string, unknown> | null;
    lastDryRunAt: string | null;
    lastDryRunSummary: Record<string, unknown> | null;
  };
}

export interface VerifiedReferralAttribution {
  valid: true;
  refToken: string;
  brokerId: string;
  name: string;
  company: string;
  reraNumber?: string;
  roleLabel: string;
  phone?: string;
  contactSharingEnabled: boolean;
}

export interface EnquiryCoordinationPayload {
  enquiryId: string;
  kind: string;
  status: string;
  propertySummary: string;
  unitNumber: string;
  sourceRef: string;
  ownerContact: {
    name: string;
    phone: string;
    whatsappUrl: string | null;
    messagePreview: string;
  } | null;
  sourceBrokerContact: {
    name: string;
    phone: string;
    whatsappUrl: string | null;
    messagePreview: string;
  } | null;
  referringBroker: {
    id?: string;
    name: string;
    company?: string;
    reraNumber?: string;
  } | null;
  clientContact: {
    name: string;
    phone: string;
    email: string;
    preferredDate?: string;
    preferredTime?: string;
    whatsappUrl: string | null;
    messagePreview: string;
  };
}

export interface AdminManagedUserRecord {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  status: AccountStatus;
  company?: string;
  reraNumber?: string;
  division: 'All Businesses' | 'Commercial' | 'Residential' | 'External Portal';
}

export interface ApiResponse<T = Record<string, unknown>> {
  ok: boolean;
  status: number;
  message?: string;
  code?: string;
  data?: T;
}

// Access tokens are kept strictly in JavaScript memory (never localStorage or sessionStorage).
let inMemoryAccessToken: string | null = null;
let renewal: Promise<ApiResponse<{ data?: { accessToken: string; principal: ServerPrincipal } }>> | null = null;
let signingOut = false;
let sessionGeneration = 0;
let sessionPrincipal: Pick<ServerPrincipal, 'id' | 'role' | 'status' | 'division' | 'tokenVerified'> | null = null;
let operationalGeneration=0;
let operationalAcceptedAuthGeneration=-1;
const operationalListeners=new Set<()=>void>();
function notifyOperationalSession(){
  operationalGeneration++;
  for(const listener of operationalListeners) listener();
}
// Never expose a token or derive authority from the local UI account.
export const operationalSessionProvider = {
  getSession(){
    if(operationalAcceptedAuthGeneration!==sessionGeneration || !sessionPrincipal || !inMemoryAccessToken || signingOut || authTransition || sessionPrincipal.tokenVerified!==true) return null;
    return {accountId:sessionPrincipal.id,generation:operationalGeneration,role:sessionPrincipal.role,
      status:sessionPrincipal.status,division:sessionPrincipal.division,tokenVerified:true as const};
  },
  subscribe(listener:()=>void){
    operationalListeners.add(listener);
    return ()=>{operationalListeners.delete(listener);};
  }
};
export const SESSION_INVALIDATED_EVENT = 'tlc:session-invalidated';

function invalidateLocalSession() {
  sessionGeneration += 1;
  setInMemoryAccessToken(null);
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(SESSION_INVALIDATED_EVENT));
}

function acceptSession(accessToken: string, principal: ServerPrincipal) {
  setInMemoryAccessToken(accessToken);
  sessionPrincipal = { id: principal.id, role: principal.role, status: principal.status,
    division:principal.division,tokenVerified:principal.tokenVerified };
  operationalAcceptedAuthGeneration=sessionGeneration;
  notifyOperationalSession();
}

let authTransition: Promise<unknown> | null = null;
export function getSessionGeneration(): number { return sessionGeneration; }

/** Account selection transport capture; endpoint remains unmounted pending server approval. */
export function captureAccountSelectionSession(): import('../utils/accountSelectionTransport').CapturedSelectionSession|null {
  const principal=sessionPrincipal,token=inMemoryAccessToken,epoch=sessionGeneration;
  if(!principal||principal.status!=='Active'||!token||authTransition||signingOut)return null;
  const owner=principal.id;
  const isCurrent=()=>!authTransition&&!signingOut&&sessionGeneration===epoch&&sessionPrincipal?.id===owner&&sessionPrincipal.role===principal.role&&sessionPrincipal.status==='Active'&&inMemoryAccessToken===token;
  return {accountId:owner,isCurrent,async request(method,body){
    if(!isCurrent())throw Error('Selection session changed');
    const response=await fetch('/api/account/selections',{method,credentials:'omit',cache:'no-store',redirect:'error',headers:{Accept:'application/json',Authorization:'Bearer '+token,'X-Requested-With':'TLC-Session',...(body===undefined?{}:{'Content-Type':'application/json'})},...(body===undefined?{}:{body})});
    if(!isCurrent())throw Error('Selection session changed');
    return response;
  }};
}

// A client-side completion fence only. Authentication and permissions remain server-owned.
export function isSessionContextCurrent(
  generation: number,
  principal: Pick<ServerPrincipal, 'id' | 'role' | 'status'> | null
): boolean {
  return generation === sessionGeneration && !authTransition && !signingOut &&
    (principal === null ? sessionPrincipal === null :
      sessionPrincipal !== null && principal.id === sessionPrincipal.id &&
      principal.role === sessionPrincipal.role && principal.status === sessionPrincipal.status);
}

// Serialize explicit account changes with refresh-cookie rotation.
function runAuthTransition<T>(operation: (isCurrent: () => boolean) => Promise<ApiResponse<T>>): Promise<ApiResponse<T>> {
  const generation = ++sessionGeneration;
  const previous = authTransition;
  const pendingRefresh = renewal;
  const next = (async () => {
    if (previous) await previous.catch(() => {});
    if (pendingRefresh) await pendingRefresh;
    const result = await operation(() => generation === sessionGeneration);
    return generation === sessionGeneration ? result : { ok: false, status: 0, code: 'AUTH_TRANSITION' };
  })();
  authTransition = next;
  notifyOperationalSession();
  void next.finally(() => {
    if (authTransition === next) { authTransition = null; notifyOperationalSession(); }
  }).catch(() => {});
  return next;
}

export function restoreSession(): Promise<ApiResponse<{ data?: { accessToken: string; principal: ServerPrincipal } }>> {
  if (signingOut || authTransition) return Promise.resolve({ ok: false, status: 0, code: 'AUTH_TRANSITION' });
  if (renewal) return renewal;
  const generation = sessionGeneration;
  renewal = apiRequest<{ data?: { accessToken: string; principal: ServerPrincipal } }>('/api/auth/refresh', { method: 'POST', headers: { 'X-Requested-With': 'TLC-Session' } }, false)
    .then(result => {
      if (signingOut || generation !== sessionGeneration) return { ok: false, status: 0, code: 'AUTH_TRANSITION' };
      const restored = result.data?.data;
      if (result.ok && restored?.accessToken && restored.principal) {
        if (sessionPrincipal && (sessionPrincipal.id !== restored.principal.id || sessionPrincipal.role !== restored.principal.role || sessionPrincipal.status !== restored.principal.status || sessionPrincipal.division !== restored.principal.division)) {
          invalidateLocalSession();
          return { ok: false, status: 401, code: 'SESSION_IDENTITY_CHANGED', message: 'Account or permissions changed. Please sign in again.' };
        }
        acceptSession(restored.accessToken, restored.principal);
      } else if (sessionPrincipal && (result.status === 401 || result.status === 403)) {
        invalidateLocalSession();
      } else if (result.ok) {
        return { ok: false, status: 503, code: 'INVALID_SESSION_RESPONSE' };
      }
      return result;
    }).finally(() => { renewal = null; });
  return renewal;
}

export function setInMemoryAccessToken(token: string | null): void {
  const nextToken = token && token.trim() ? token.trim() : null;
  if(nextToken!==inMemoryAccessToken || !nextToken){
    inMemoryAccessToken=nextToken;
    sessionPrincipal=null;
    operationalAcceptedAuthGeneration=-1;
    notifyOperationalSession();
  }
}

export function getInMemoryAccessToken(): string | null {
  return inMemoryAccessToken;
}

export async function apiRequest<T>(
  url: string,
  options: RequestInit = {},
  allowRenewal = true
): Promise<ApiResponse<T>> {
  // Never send ordinary API requests with a token while an explicit account change is queued.
  if ((authTransition || signingOut) && !url.startsWith('/api/auth/')) {
    return { ok: false, status: 0, code: 'AUTH_TRANSITION' };
  }
  const headers = new Headers(options.headers || {});
  headers.set('Accept', 'application/json');
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const requestToken = inMemoryAccessToken;
  const generation = sessionGeneration;
  const requestPrincipal = sessionPrincipal;
  const isAuthEndpoint = url.startsWith('/api/auth/');
  const completionIsCurrent = () => isAuthEndpoint || isSessionContextCurrent(generation, requestPrincipal);
  if (requestToken) {
    headers.set('Authorization', `Bearer ${requestToken}`);
  }

  try {
    const response = await fetch(url, {
      ...options,
      headers,
      credentials: 'same-origin',
    });

    if (response.status === 401 && allowRenewal && requestToken && inMemoryAccessToken && !signingOut && !authTransition && generation === sessionGeneration && !url.startsWith('/api/auth/')) {
      // A different request may already have renewed this same session.
      if (requestToken !== inMemoryAccessToken) return apiRequest<T>(url, options, false);
      const restored = await restoreSession();
      if (restored.ok && restored.data?.data?.accessToken && !signingOut && !authTransition && generation === sessionGeneration) return apiRequest<T>(url, options, false);
    }
    const json = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    if (!completionIsCurrent()) {
      return { ok: false, status: 0, code: 'AUTH_TRANSITION' };
    }
    return {
      ok: response.ok && json.ok !== false,
      status: response.status,
      message: response.status === 413 ? 'Upload too large. Remove some photos and save in smaller batches.' : typeof json.message === 'string' ? json.message : undefined,
      code: typeof json.code === 'string' ? json.code : undefined,
      data: json as unknown as T,
    };
  } catch (err) {
    if (!completionIsCurrent()) return { ok: false, status: 0, code: 'AUTH_TRANSITION' };
    return {
      ok: false,
      status: 0,
      code: 'NETWORK_ERROR',
      message:
        err instanceof Error
          ? err.message
          : 'Unable to reach TLC backend server. Check your connection.',
    };
  }
}

/**
 * Unwraps Express routers that respond with `{ ok: true, data: <payload> }`.
 * Fails closed when `data` is missing or not an object so envelope objects
 * can never be mistaken for domain records in React state.
 */
async function apiDataRequest<T>(
  url: string,
  options: RequestInit = {},
  allowRenewal = true
): Promise<ApiResponse<T>> {
  const res = await apiRequest<{ ok?: boolean; data?: T }>(url, options, allowRenewal);
  if (!res.ok) return res as ApiResponse<T>;
  const payload = res.data?.data;
  if (payload === undefined || payload === null || typeof payload !== 'object') {
    return {
      ok: false,
      status: res.status,
      code: 'INVALID_API_ENVELOPE',
      message: 'Received an unexpected response format from the server.',
    };
  }
  return { ...res, data: payload };
}

export const tlcApi = {
  async login(email: string, password: string, requireStaff = false) {
    return runAuthTransition(async (isCurrent) => {
      const res = await apiRequest<{
        ok: boolean;
        message: string;
        data?: { accessToken: string; principal: ServerPrincipal };
      }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password, requireStaff }),
      });
      const token = res.data?.data?.accessToken;
      const principal = res.data?.data?.principal;
      if (res.ok && token && principal) {
        // A later account transition owns the result. Keep a token from this completed
        // operation only for serialized logout/revocation, never ordinary API calls.
        if (isCurrent()) acceptSession(token, principal);
        else {
          setInMemoryAccessToken(null);
          // Prevent a failed queued sign-in from restoring the superseded cookie.
          await apiRequest('/api/auth/logout', { method: 'POST', headers: { 'X-Requested-With': 'TLC-Session', Authorization: `Bearer ${token}` } }, false);
          if (typeof window !== 'undefined') window.dispatchEvent(new Event(SESSION_INVALIDATED_EVENT));
        }
      }
      return res;
    });
  },

  async register(payload: {
    name?: string;
    email: string;
    phone?: string;
    role?: UserRole;
    password: string;
    company?: string;
    reraNumber?: string;
    deferredOnboarding?: boolean;
  }) {
    return runAuthTransition(async (isCurrent) => {
      const res = await apiRequest<{
        ok: boolean;
        message: string;
        data?: { accessToken?: string; principal?: ServerPrincipal };
      }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      const token = res.data?.data?.accessToken;
      const principal = res.data?.data?.principal;
      if (res.ok && token && principal) {
        // A later account transition owns the result. Keep a token from this completed
        // operation only for serialized logout/revocation, never ordinary API calls.
        if (isCurrent()) acceptSession(token, principal);
        else {
          setInMemoryAccessToken(null);
          // Prevent a failed queued sign-in from restoring the superseded cookie.
          await apiRequest('/api/auth/logout', { method: 'POST', headers: { 'X-Requested-With': 'TLC-Session', Authorization: `Bearer ${token}` } }, false);
          if (typeof window !== 'undefined') window.dispatchEvent(new Event(SESSION_INVALIDATED_EVENT));
        }
      }
      return res;
    });
  },

  async resendVerification(email: string) {
    return apiRequest<{
      ok: boolean;
      code?: string;
      retryAfterSeconds?: number;
      message: string;
    }>('/api/auth/resend-verification', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  },

  async completeOnboarding(payload: {
    role: UserRole;
    name: string;
    phone: string;
    company?: string;
    reraNumber?: string;
  }) {
    return apiRequest<{
      ok: boolean;
      code?: string;
      message: string;
      data?: { principal: ServerPrincipal };
    }>('/api/auth/onboarding', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async sendPhoneOtp(phone: string) {
    return apiRequest<{ ok: boolean; message: string }>('/api/auth/otp/send', {
      method: 'POST',
      body: JSON.stringify({ phone }),
    });
  },

  async verifyPhoneOtp(phone: string, otp: string) {
    return runAuthTransition(async (isCurrent) => {
      const res = await apiRequest<{
        ok: boolean;
        message: string;
        data?: { accessToken: string; principal: ServerPrincipal };
      }>('/api/auth/otp/verify', {
        method: 'POST',
        body: JSON.stringify({ phone, otp }),
      });
      const token = res.data?.data?.accessToken;
      const principal = res.data?.data?.principal;
      if (res.ok && token && principal) {
        // A later account transition owns the result. Keep a token from this completed
        // operation only for serialized logout/revocation, never ordinary API calls.
        if (isCurrent()) acceptSession(token, principal);
        else {
          setInMemoryAccessToken(null);
          // Prevent a failed queued sign-in from restoring the superseded cookie.
          await apiRequest('/api/auth/logout', { method: 'POST', headers: { 'X-Requested-With': 'TLC-Session', Authorization: `Bearer ${token}` } }, false);
          if (typeof window !== 'undefined') window.dispatchEvent(new Event(SESSION_INVALIDATED_EVENT));
        }
      }
      return res;
    });
  },

  async requestPasswordReset(email: string) {
    return apiRequest<{ ok: boolean; code?: string; message: string }>('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  },

  async confirmPasswordReset(payload: {
    accessToken?: string;
    refreshToken?: string;
    tokenHash?: string;
    type?: string;
    newPassword: string;
  }) {
    return apiRequest<{ ok: boolean; message: string; data?: { email?: string } }>(
      '/api/auth/reset-password/confirm',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  async logout() {
    return runAuthTransition(async () => {
      signingOut = true;
      try {
        return await apiRequest('/api/auth/logout', { method: 'POST', headers: { 'X-Requested-With': 'TLC-Session' } }, false);
      } finally {
        setInMemoryAccessToken(null);
        signingOut = false;
      }
    });
  },

  async getPublicProperties() {
    type Inventory = { ok: boolean; items: PropertyItem[]; count: number };
    const generation = getSessionGeneration();
    const read = async (): Promise<ApiResponse<Inventory>> => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 18000);
      try {
        const result = await apiRequest<Inventory>('/api/properties/public', {
          signal: controller.signal, cache: 'no-store',
        });
        if (result.ok && !Array.isArray(result.data?.items)) {
          return { ok: false, status: result.status, code: 'INVALID_INVENTORY_RESPONSE' };
        }
        return result;
      } finally {
        clearTimeout(timer);
      }
    };
    const first = await read();
    if (first.ok || generation !== getSessionGeneration() ||
        !(first.code === 'NETWORK_ERROR' || [408, 502, 503, 504].includes(first.status))) return first;
    await new Promise(resolve => setTimeout(resolve, 700 + Math.random() * 500));
    if (generation !== getSessionGeneration()) {
      return { ok: false, status: 0, code: 'AUTH_TRANSITION' } as ApiResponse<Inventory>;
    }
    return read();
  },

  async getMyPropertySummaries(includeArchived = false) {
    const qs = includeArchived ? '?includeArchived=1' : '';
    return apiRequest<{
      ok: boolean;
      items: Array<PropertyItem & { isLive: boolean | null }>;
      quota?: {
        activeCount: number;
        freeLimit: number;
        remaining: number;
        allowed: boolean;
        paidSlotsEnabled: boolean;
      };
    }>(`/api/properties/mine${qs}`);
  },

  async exportMyPropertiesCsv() {
    return apiRequest<{
      ok: boolean;
      filename: string;
      count: number;
      csv: string;
    }>('/api/properties/mine/export?format=json', { cache: 'no-store' });
  },

  async getReverificationProperties() {
    return apiRequest<{
      ok: boolean;
      items: Array<PropertyItem & { availabilityRequiresReconfirmation: true }>;
      count: number;
    }>('/api/properties/reverification');
  },

  async getAdminCard(id: string) {
    return apiRequest<{ ok: boolean; vault: ConfidentialVaultPayload }>(
      `/api/admin/cards/${encodeURIComponent(id)}`
    );
  },

  async saveAdminCard(id: string, patch: Partial<PropertyItem>) {
    return apiRequest<{ ok: boolean; item: PropertyItem }>(
      `/api/admin/cards/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(patch) }
    );
  },

  async getConfidentialVault(idOrCode: string) {
    return apiRequest<{ ok: boolean; vault: ConfidentialVaultPayload }>(
      `/api/properties/${encodeURIComponent(idOrCode)}/confidential`
    );
  },

  async getListingEditor(id: string) {
    return apiRequest<{item: PropertyItem}>(`/api/admin/listing-editor/${encodeURIComponent(id)}`);
  },

  async getMyPropertyEditor(id: string) {
    return apiRequest<{ ok: boolean; item: PropertyItem }>(`/api/properties/${encodeURIComponent(id)}/editor`);
  },

  async archiveProperty(id: string, archive = true) {
    return apiRequest<{ ok: boolean; item: PropertyItem }>(`/api/properties/${encodeURIComponent(id)}/archive`, {
      method: 'POST',
      body: JSON.stringify({ archive }),
    });
  },

  async createProperty(
    payload: Partial<PropertyItem>,
    publish = false,
    options?: {
      confirmDistinctUnit?: boolean;
      enforceDuplicateCheck?: boolean;
      enforceCompleteness?: boolean;
      silentDuplicateReview?: boolean;
    }
  ) {
    const headers: Record<string, string> = {};
    if (publish) headers['X-TLC-Publish'] = '1';
    if (!options?.silentDuplicateReview && options?.enforceDuplicateCheck !== false) {
      headers['X-TLC-Enforce-Duplicate-Check'] = '1';
    }
    if (options?.confirmDistinctUnit) headers['X-TLC-Confirm-Distinct-Unit'] = '1';
    if (options?.enforceCompleteness) headers['X-TLC-Enforce-Completeness'] = '1';
    const bodyPayload = options?.silentDuplicateReview
      ? { ...payload, silentDuplicateReview: true }
      : payload;
    return apiRequest<{ ok: boolean; item: PropertyItem; companion?:PropertyItem }>('/api/properties', {
      headers,
      method: 'POST',
      body: JSON.stringify(bodyPayload),
    });
  },

  async updateProperty(
    id: string,
    patch: Partial<PropertyItem>,
    publish = false,
    options?: {
      confirmDistinctUnit?: boolean;
      enforceDuplicateCheck?: boolean;
      enforceCompleteness?: boolean;
    }
  ) {
    const headers: Record<string, string> = {};
    if (publish) headers['X-TLC-Publish'] = '1';
    if (options?.enforceDuplicateCheck) headers['X-TLC-Enforce-Duplicate-Check'] = '1';
    if (options?.confirmDistinctUnit) headers['X-TLC-Confirm-Distinct-Unit'] = '1';
    if (options?.enforceCompleteness) headers['X-TLC-Enforce-Completeness'] = '1';
    return apiRequest<{ ok: boolean; item: PropertyItem }>(
      `/api/properties/${encodeURIComponent(id)}`,
      {
        headers,
        method: 'PATCH',
        body: JSON.stringify(patch),
      }
    );
  },

  async checkPropertyDuplicates(candidate: {
    id?: string;
    propertyCode?: string;
    projectId?: string;
    projectName?: string;
    location?: string;
    towerName?: string;
    unitNumber?: string;
    floor?: string;
    carpetAreaSqFt?: number;
    tab?: string;
  }) {
    return apiRequest<{
      ok: boolean;
      hasBlocking: boolean;
      matches: Array<{
        matchedPropertyId: string;
        matchedPropertyCode: string;
        projectName: string;
        location: string;
        tab: string;
        reason: string;
        severity: 'blocking' | 'warning';
      }>;
    }>('/api/properties/check-duplicates', {
      method: 'POST',
      body: JSON.stringify(candidate),
    });
  },

  async getReverificationRequests() {
    return apiRequest<{ ok: boolean; items: ReverificationRequest[] }>(
      '/api/reverification-requests'
    );
  },

  async createReverificationRequest(propertyId: string, note?: string) {
    return apiRequest<{
      ok: boolean;
      request: ReverificationRequest;
      whatsappUrl: string;
    }>('/api/reverification-requests', {
      method: 'POST',
      body: JSON.stringify({ propertyId, note }),
    });
  },

  async approveReverification(
    propertyId: string,
    availabilityStatus: AvailabilityStatus = AvailabilityStatus.AVAILABLE
  ) {
    return apiRequest<{
      ok: boolean;
      item: PropertyItem;
      masterSheetWriteBack?: { ok: boolean; written: boolean; message: string };
    }>(`/api/admin/reverification/${encodeURIComponent(propertyId)}/approve`, {
      method: 'PATCH',
      body: JSON.stringify({ availabilityStatus }),
    });
  },

  async getProjects(forceRefresh = false) {
    const query = forceRefresh ? '?refresh=true' : '';
    return apiRequest<{
      ok: boolean;
      source?: string;
      count?: number;
      commercialCount?: number;
      residentialCount?: number;
      fetchedAt?: string;
      projects: DirectoryProject[];
      centralMediaLibrary: PropertyMediaItem[];
    }>(`/api/projects${query}`);
  },

  async getBrokers() {
    return apiRequest<{ ok: boolean; items: BrokerProfile[]; count: number }>('/api/brokers');
  },

  async createBroker(payload: Partial<BrokerProfile>) {
    return apiRequest<{ ok: boolean; profile: BrokerProfile }>('/api/brokers', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async getMyBrokerProfile() {
    return apiRequest<{
      ok: boolean;
      profile: BrokerProfile | null;
      pendingClaim: {
        id: string;
        name: string;
        company: string;
        claimStatus: BrokerProfile['claimStatus'];
        verificationStatus: BrokerProfile['verificationStatus'];
        claimRejectionReason?: string;
        claimRequest?: BrokerProfile['claimRequest'];
        verificationEvidence?: BrokerVerificationEvidence;
      } | null;
      membership: BrokerMembershipSummary;
    }>('/api/brokers/me');
  },

  async submitMyBrokerVerification(payload: {
    company?: string;
    reraNumber?: string;
    gstNumber?: string;
    email?: string;
    phone?: string;
    contactSharingEnabled?: boolean;
    note?: string;
    verificationEvidence: Omit<BrokerVerificationEvidence, 'submittedAt'>;
  }) {
    return apiRequest<{
      ok: boolean;
      profile: {
        id: string;
        claimStatus: string;
        verificationStatus: string;
        verificationEvidence?: BrokerVerificationEvidence;
      };
    }>('/api/brokers/me/verification', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async getMyBrokerMembership() {
    return apiRequest<{
      ok: boolean;
      profileId: string | null;
      membership: BrokerMembershipSummary;
    }>('/api/brokers/membership/me');
  },

  async requestBrokerMembershipUpgrade(payload: {
    tier: Exclude<BrokerMembershipTier, 'Free'>;
    note?: string;
  }) {
    return apiRequest<{
      ok: boolean;
      profileId: string;
      membershipRequest: BrokerMembershipRequest;
      paidActivationEnabled: false;
    }>('/api/brokers/membership/request', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async adminUpdateBrokerMembership(
    id: string,
    payload: {
      decision?: 'Approved' | 'Rejected';
      tier?: BrokerMembershipTier;
      deltaCredits?: number;
      entryType?: BrokerCreditLedgerEntry['entryType'];
      reason: string;
    }
  ) {
    return apiRequest<{
      ok: boolean;
      profile: BrokerProfile;
      entry: BrokerCreditLedgerEntry | null;
    }>(`/api/admin/brokers/${encodeURIComponent(id)}/membership`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async claimSelfBroker(payload: {
    phone?: string;
    company?: string;
    reraNumber?: string;
    gstNumber?: string;
    email?: string;
    contactSharingEnabled?: boolean;
    note?: string;
    verificationEvidence?: Omit<BrokerVerificationEvidence, 'submittedAt'>;
  }) {
    return apiRequest<{
      ok: boolean;
      profile: { id: string; claimStatus: string; verificationStatus: string };
    }>('/api/brokers/claim-self', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async claimBroker(
    id: string,
    payload: {
      company?: string;
      phone?: string;
      reraNumber?: string;
      gstNumber?: string;
      email?: string;
      contactSharingEnabled?: boolean;
      note?: string;
      verificationEvidence?: Omit<BrokerVerificationEvidence, 'submittedAt'>;
    }
  ) {
    return apiRequest<{ ok: boolean; profile: BrokerProfile }>(
      `/api/brokers/${encodeURIComponent(id)}/claim`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  async updateBroker(id: string, patch: Partial<BrokerProfile>) {
    return apiRequest<{ ok: boolean; profile: BrokerProfile }>(
      `/api/brokers/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
      }
    );
  },

  async reviewBrokerClaim(
    id: string,
    decision: 'Approved' | 'Rejected' | 'Documents Requested',
    reason?: string,
    requestedDocuments?: string[],
  ) {
    return apiRequest<{ ok: boolean; profile: BrokerProfile }>(
      `/api/admin/brokers/${encodeURIComponent(id)}/claim`,
      {
        method: 'PATCH',
        body: JSON.stringify({ decision, reason, requestedDocuments }),
      }
    );
  },

  async listPartnerBrokers(q?: string) {
    const qs = q?.trim() ? `?q=${encodeURIComponent(q.trim())}` : '';
    return apiRequest<{
      ok: boolean;
      partners: Array<{
        id: string;
        brokerProfileId: string;
        name: string;
        company: string;
        locality: string;
        workingLocations: string[];
        specializations: string[];
        reraNumber?: string;
        verified: boolean;
      }>;
    }>(`/api/brokers/partners${qs}`);
  },

  async updateBrokerGovernance(
    id: string,
    patch: {
      verificationStatus?: BrokerProfile['verificationStatus'];
      accessStatus?: BrokerProfile['accessStatus'];
      contactSharingEnabled?: boolean;
    }
  ) {
    return apiRequest<{ ok: boolean; profile: BrokerProfile }>(
      `/api/admin/brokers/${encodeURIComponent(id)}/governance`,
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
      }
    );
  },

  async mergeBrokers(primaryId: string, duplicateId: string) {
    return apiRequest<{ ok: boolean; profile: BrokerProfile; removedId: string }>(
      '/api/admin/brokers/merge',
      {
        method: 'POST',
        body: JSON.stringify({ primaryId, duplicateId }),
      }
    );
  },

  async deleteBroker(id: string) {
    return apiRequest<{ ok: boolean; deletedId: string }>(
      `/api/admin/brokers/${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    );
  },

  async getBrokerRequirements() {
    return apiRequest<{ ok: boolean; items: BrokerRequirement[]; count: number }>(
      '/api/broker-requirements'
    );
  },

  async createBrokerRequirement(payload: Partial<BrokerRequirement>) {
    return apiRequest<{ ok: boolean; requirement: BrokerRequirement }>(
      '/api/broker-requirements',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  async updateBrokerRequirementStatus(
    id: string,
    status: BrokerRequirement['status']
  ) {
    return apiRequest<{ ok: boolean; requirement: BrokerRequirement }>(
      `/api/broker-requirements/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }
    );
  },

  async getEnquiries() {
    return apiRequest<{ ok: boolean; items: PropertyEnquiry[] }>('/api/enquiries');
  },

  async getEnquiryRecipient(propertyId: string) {
    return apiRequest<{ok: boolean; offer: import('../utils/enquiryAttempt').PartnerOffer | null}>(`/api/enquiries/recipient?propertyId=${encodeURIComponent(propertyId)}`);
  },
  async createEnquiry(payload: Partial<PropertyEnquiry> & {partnerConsent?: import('../utils/enquiryAttempt').PartnerConsent}, retryKey?: string) {
    return apiRequest<{ ok: boolean; enquiry: PropertyEnquiry }>('/api/enquiries', {
      method: 'POST',
      headers: retryKey ? {'Idempotency-Key': retryKey} : undefined,
      body: JSON.stringify(payload),
    });
  },

  async updateEnquiryStatus(id: string, status: EnquiryStatus) {
    return apiRequest<{ ok: boolean; enquiry: PropertyEnquiry }>(
      `/api/enquiries/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }
    );
  },

  async getAdminDashboardSummary() {
    return apiRequest<{ ok: boolean } & AdminDashboardSummaryPayload>(
      '/api/admin/dashboard-summary'
    );
  },

  async getAdminUsers() {
    return apiRequest<{ ok: boolean; count: number; users: AdminManagedUserRecord[] }>(
      '/api/admin/users'
    );
  },

  async updateAdminUser(
    userId: string,
    patch: {
      role?: UserRole;
      status?: AccountStatus;
      decision?: 'Approved' | 'Rejected' | 'Documents Requested';
      reason?: string;
      requestedDocuments?: string[];
    }
  ) {
    return apiRequest<{ ok: boolean; user: AdminManagedUserRecord }>(
      `/api/admin/users/${encodeURIComponent(userId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
      }
    );
  },

  async getIncompleteInventory() {
    return apiRequest<{
      ok: boolean;
      syncedAt: string | null;
      resolvedCount: number;
      incompleteCount: number;
      duplicateCount: number;
      incompleteRecords: IncompleteInventoryRecord[];
      duplicateRecords: DuplicateLogRecord[];
    }>('/api/admin/incomplete-inventory');
  },

  async completeIncompleteProperty(
    tempId: string,
    property: Partial<PropertyItem>,
    mode: 'save_reverification' | 'verify_and_publish' = 'save_reverification'
  ) {
    return apiRequest<{ ok: boolean; item: PropertyItem; resolvedTempId: string }>(
      `/api/admin/incomplete-inventory/${encodeURIComponent(tempId)}/complete`,
      {
        method: 'POST',
        body: JSON.stringify({ property, mode }),
      }
    );
  },

  async dismissIncompleteProperty(tempId: string, reason?: string) {
    return apiRequest<{ ok: boolean; dismissedTempId: string }>(
      `/api/admin/incomplete-inventory/${encodeURIComponent(tempId)}/dismiss`,
      {
        method: 'POST',
        body: JSON.stringify({ reason }),
      }
    );
  },

  async dryRunMasterSheetSync() {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 45_000);
    try {
      return await apiRequest<{
        ok: boolean;
        dryRun: true;
        preview: MasterSheetDryRunPreview;
      }>('/api/admin/sync/master-sheet/dry-run', {
        method: 'POST',
        signal: controller.signal,
      });
    } finally {
      window.clearTimeout(timer);
    }
  },

  async syncMasterSheet() {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 45_000);
    try {
      return await apiRequest<{
        ok: boolean;
        syncedAt: string;
        tabsScanned: string[];
        reconciliation?: {
          closedUpdatedCount: number;
          sourceMissingMovedCount: number;
          reconfirmedCount: number;
          movedItems: Array<{
            id: string;
            propertyCode: string;
            projectName: string;
            previousStatus: string;
            sourceRef?: string;
          }>;
        };
      stats: {
        totalScannedRows: number;
        totalProperties: number;
        eligibleCount: number;
        createdCount?: number;
        updatedCount?: number;
        duplicateCount: number;
        incompleteCount: number;
        verifiedProperties: number;
        reverificationProperties: number;
        excludedClosedProperties: number;
        closedUpdatedCount?: number;
        sourceMissingMovedCount?: number;
        reconfirmedCount?: number;
        projectsCount: number;
        commercialProjectsCount: number;
        residentialProjectsCount: number;
        brokersCount: number;
        brokersRawCount?: number;
        brokersDeduplicatedCount?: number;
        propertiesUpserted?: number;
        projectsUpserted?: number;
        brokersUpserted?: number;
      };
    }>('/api/admin/sync/master-sheet', {
      method: 'POST',
      signal: controller.signal,
    });
    } finally {
      window.clearTimeout(timer);
    }
  },

  async getSourceMissingProperties() {
    return apiRequest<{ ok: boolean; count: number; items: PropertyItem[] }>(
      '/api/admin/properties/source-missing'
    );
  },

  async reconfirmSourceMissingProperty(
    id: string,
    payload: {
      action: 'publish' | 'reverification' | 'closed' | 'archive';
      availabilityStatus?: AvailabilityStatus;
      priceOrRent?: number;
      remarks?: string;
    }
  ) {
    return apiRequest<{ ok: boolean; item: PropertyItem }>(
      `/api/admin/properties/${encodeURIComponent(id)}/reconfirm`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  async getAdminCentralMedia() {
    return apiRequest<{ ok: boolean; count: number; items: PropertyMediaItem[] }>(
      '/api/admin/central-media'
    );
  },

  async upsertCentralMedia(media: Partial<PropertyMediaItem>) {
    return apiRequest<{ ok: boolean; item: PropertyMediaItem }>('/api/admin/central-media', {
      method: 'POST',
      body: JSON.stringify(media),
    });
  },

  async patchCentralMedia(
    id: string,
    patch: Partial<PropertyMediaItem> & {
      decision?: 'Approved' | 'Rejected' | 'Documents Requested';
      reason?: string;
      requestedDocuments?: string[];
    }
  ) {
    return apiRequest<{ ok: boolean; item: PropertyMediaItem }>(
      `/api/admin/central-media/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
      }
    );
  },

  async reorderCentralMedia(orderedIds: string[]) {
    return apiRequest<{ ok: boolean; updatedCount: number }>('/api/admin/central-media/reorder', {
      method: 'POST',
      body: JSON.stringify({ orderedIds }),
    });
  },

  async deleteCentralMedia(id: string) {
    return apiRequest<{ ok: boolean; deletedId: string }>(
      `/api/admin/central-media/${encodeURIComponent(id)}`,
      {
        method: 'DELETE',
      }
    );
  },

  async getPublicPropertyDetail(codeOrId: string) {
    return apiRequest<{
      ok: boolean;
      property: PropertyItem;
      project: DirectoryProject | null;
      centralMediaLibrary: PropertyMediaItem[];
    }>(`/api/public/properties/${encodeURIComponent(codeOrId)}`);
  },

  async getPublicProjectDetail(idOrSlug: string) {
    return apiRequest<{
      ok: boolean;
      project: DirectoryProject & {
        publicRouting?: {
          mode?: 'tlc-sold-out' | 'tlc-sourcing-assigned' | 'tlc-desk-fallback';
          deskName?: string;
          coordinatorLabel?: string;
        };
      };
      centralMedia: PropertyMediaItem[];
      properties: PropertyItem[];
    }>(`/api/public/projects/${encodeURIComponent(idOrSlug)}`);
  },

  async capturePublicLead(payload: {
    requirementType: 'Lease' | 'Buy' | 'Pre-Leased';
    carpetAreaBand: string;
    fitOut: 'Bare Shell' | 'Warm Shell' | 'Furnished';
    name: string;
    phone: string;
    projectId?: string | null;
    projectName?: string;
    microMarket?: string;
    pageUrl?: string;
    intent?: 'whatsapp_enquiry' | 'site_visit' | 'requirement_match' | 'owner_listing' | 'lease_checker_report' | 'vastu_layout_review';
    sourceType?: string;
    listingRole?: string;
    isProjectInquiry?: boolean;
    listingBrokerPhone?: string;
    listingBrokerName?: string;
    ownerListingMeta?: Record<string, unknown>;
  }) {
    return apiRequest<{
      ok: boolean;
      lead: {
        id: string;
        tlcTag: string;
        projectId: string | null;
        projectName: string;
        microMarket: string;
        requirementType: 'Lease' | 'Buy' | 'Pre-Leased';
        carpetAreaBand: string;
        fitOut: 'Bare Shell' | 'Warm Shell' | 'Furnished';
        intent: 'whatsapp_enquiry' | 'site_visit' | 'requirement_match' | 'owner_listing' | 'lease_checker_report' | 'vastu_layout_review';
        status: string;
        createdAt: string;
      };
      routing?: {
        lane: 'broker_with_admin_copy' | 'tlc_admin_only';
        sourceKind: 'broker' | 'owner' | 'developer_project' | 'unknown';
        primaryRecipient: 'listing_broker' | 'tlc_admin' | 'developer_salesperson';
        whatsappDigits: string;
        recipientLabel: string;
        adminCopyLogged: true;
        exposeOwnerDetails: false;
        bypassDeveloperBlocked: boolean;
      };
    }>('/api/leads/capture', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async listCapturedLeads() {
    return apiRequest<{
      ok: boolean;
      leads: Array<{
        id: string;
        tlcTag: string;
        projectId: string | null;
        projectName: string;
        microMarket: string;
        requirementType: 'Lease' | 'Buy' | 'Pre-Leased';
        carpetAreaBand: string;
        fitOut: 'Bare Shell' | 'Warm Shell' | 'Furnished';
        intent: 'whatsapp_enquiry' | 'site_visit';
        status: 'New' | 'Options Sent' | 'Visit Done' | 'Closed' | 'Dropped';
        createdAt: string;
        clientName?: string;
        phone?: string;
        requirementSummary: string;
      }>;
    }>('/api/leads');
  },

  async updateCapturedLeadStatus(
    id: string,
    status: 'New' | 'Options Sent' | 'Visit Done' | 'Closed' | 'Dropped'
  ) {
    return apiRequest<{ ok: boolean; id: string; status: string }>(
      `/api/admin/leads/${encodeURIComponent(id)}/status`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }
    );
  },

  async getMyReferralToken() {
    return apiRequest<{
      ok: boolean;
      refToken: string;
      attribution: VerifiedReferralAttribution;
    }>('/api/referrals/my-token');
  },

  async resolveReferral(ref: string) {
    return apiRequest<{
      ok: boolean;
      valid: boolean;
      attribution: VerifiedReferralAttribution | null;
    }>(`/api/referrals/resolve?ref=${encodeURIComponent(ref)}`);
  },

  async submitPublicEnquiry(payload: {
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
    refToken?: string;
    partnerConsent?: import('../utils/enquiryAttempt').PartnerConsent;
  }, retryKey?: string) {
    return apiRequest<{
      ok: boolean;
      enquiryId: string;
      status: EnquiryStatus;
      referringBroker: {
        name: string;
        company: string;
        reraNumber?: string;
      } | null;
    }>('/api/enquiries/public', {
      method: 'POST',
      headers: retryKey ? {'Idempotency-Key': retryKey} : undefined,
      body: JSON.stringify(payload),
    });
  },

  async getEnquiryCoordination(id: string) {
    return apiRequest<{ ok: boolean; coordination: EnquiryCoordinationPayload }>(
      `/api/admin/enquiries/${encodeURIComponent(id)}/coordination`
    );
  },

  async listCrmDeals() {
    return apiRequest<{
      deals: import('../types/tlc').CrmDealItem[];
      summary: { totalDue: number; received: number; outstanding: number; unreconciledDeals: number };
    }>('/api/crm/deals');
  },

  async listMyBrokerDeals() {
    return apiDataRequest<{
      deals: import('../types/tlc').CrmDealItem[];
      summary: { totalDue: number; received: number; outstanding: number; unreconciledDeals: number };
    }>('/api/crm/deals/mine');
  },

  async createCrmDeal(payload: Record<string, unknown>) {
    return apiRequest<{ deal: import('../types/tlc').CrmDealItem }>('/api/crm/deals', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async updateCrmDealStage(dealId: string, stage: string) {
    return apiRequest<{ deal: import('../types/tlc').CrmDealItem }>(
      `/api/crm/deals/${encodeURIComponent(dealId)}/stage`,
      { method: 'PATCH', body: JSON.stringify({ stage }) },
    );
  },

  async recordCrmDealReceipt(dealId: string, receipt: { amount: number; receivedAt: string; reference: string; side?: 'Owner' | 'Client' }) {
    return apiRequest<{
      deal: import('../types/tlc').CrmDealItem;
      payment: import('../types/tlc').CrmBrokeragePayment;
      summary: { totalDue: number; received: number; outstanding: number; unreconciledDeals: number };
    }>(`/api/crm/deals/${encodeURIComponent(dealId)}/receipts`, {
      method: 'POST',
      body: JSON.stringify(receipt),
    });
  },

  async updateCrmDealConnectorCollection(
    dealId: string,
    payload: { listingBrokerCollected?: boolean; cooperatingBrokerCollected?: boolean },
  ) {
    return apiRequest<{ deal: import('../types/tlc').CrmDealItem }>(
      `/api/crm/deals/${encodeURIComponent(dealId)}/connector-collection`,
      { method: 'PATCH', body: JSON.stringify(payload) },
    );
  },

  async reconcileCrmDeal(dealId: string, note?: string) {
    return apiRequest<{
      deal: import('../types/tlc').CrmDealItem;
      summary: { totalDue: number; received: number; outstanding: number; unreconciledDeals: number };
    }>(`/api/crm/deals/${encodeURIComponent(dealId)}/reconcile`, {
      method: 'POST',
      body: JSON.stringify({ note }),
    });
  },

  async listSiteVisits() {
    return apiRequest<{ visits: Array<Record<string, unknown>> }>('/api/crm/site-visits');
  },

  async createSiteVisit(payload: {
    leadId?: string;
    clientName: string;
    assignedTo?: string;
    propertyOrProject: string;
    visitDateIst: string;
    visitTimeIst: string;
    meetingLocation: string;
    contactPerson: string;
    instructions?: string;
  }) {
    return apiRequest<{ visit: Record<string, unknown> }>('/api/crm/site-visits', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async updateSiteVisit(id: string, patch: { status?: string; visitDateIst?: string; visitTimeIst?: string; meetingLocation?: string; instructions?: string; expectedVersion?: number }) {
    return apiRequest<{ visit: Record<string, unknown> }>(`/api/crm/site-visits/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },

  async getDeveloperAssignedProjects() {
    return apiRequest<{ ok: boolean; projectIds: string[] }>('/api/developer/assigned-projects', {
      cache: 'no-store',
    });
  },

  async getDeveloperProjectContacts(projectId: string) {
    return apiDataRequest<{
      projectId: string;
      revision: number;
      contacts: Array<{ id: string; name: string; role: 'Sourcing manager' | 'Sales' | 'Director'; phone: string; email?: string }>;
      soldOutTlcRouting: boolean;
      updatedBy: string;
      updatedAt: string;
    }>(`/api/developer/projects/${encodeURIComponent(projectId)}/contacts`);
  },

  async saveDeveloperProjectContacts(
    projectId: string,
    payload: {
      expectedRevision: number;
      contacts: Array<{ id: string; name: string; role: 'Sourcing manager' | 'Sales' | 'Director'; phone: string; email?: string }>;
    },
  ) {
    return apiDataRequest<{
      projectId: string;
      revision: number;
      contacts: Array<{ id: string; name: string; role: 'Sourcing manager' | 'Sales' | 'Director'; phone: string; email?: string }>;
      soldOutTlcRouting: boolean;
      updatedBy: string;
      updatedAt: string;
    }>(`/api/developer/projects/${encodeURIComponent(projectId)}/contacts`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  async listDeveloperClaims() {
    return apiDataRequest<{
      claims: Array<DeveloperProjectClaimRecord & {
        reviewDecision?: 'Approved' | 'Rejected' | 'Documents Requested';
        reviewReason?: string;
        requestedDocuments?: string[];
        developerAccountStatus?: string;
      }>;
    }>('/api/developer/claims');
  },

  async listAdminDeveloperClaims() {
    return apiDataRequest<{
      claims: Array<DeveloperProjectClaimRecord & {
        reviewDecision?: 'Approved' | 'Rejected' | 'Documents Requested';
        reviewReason?: string;
        requestedDocuments?: string[];
        developerAccountStatus?: string;
      }>;
      pendingCount?: number;
      counts?: { all: number; pending: number; documentsRequested: number; approved: number; rejected: number };
    }>('/api/developer/admin/claims');
  },

  async reviewAdminDeveloperClaim(
    id: string,
    payload: {
      decision: 'Approved' | 'Rejected' | 'Documents Requested';
      reason?: string;
      requestedDocuments?: string[];
    },
  ) {
    return apiDataRequest<{
      claim: Record<string, unknown>;
      associatedProject: boolean;
    }>(`/api/developer/admin/claims/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  async listDeveloperVerifiedBrokers() {
    return apiDataRequest<{
      brokers: Array<{
        id: string;
        userId?: string;
        name: string;
        company: string;
        locality: string;
        specializations: string[];
        segments?: string[];
        zones?: string[];
        reraNumber?: string;
        verified: boolean;
        activeListingsCount?: number;
      }>;
    }>('/api/developer/verified-brokers');
  },

  async listDeveloperCpPerformance() {
    return apiDataRequest<{
      performance: Array<{
        brokerUserId: string;
        brokerProfileId?: string;
        brokerName: string;
        brokerCompany: string;
        brokerRera?: string;
        empanelmentStatus: string;
        projectsEmpaneled: string[];
        enquiriesCount: number;
        siteVisitsCount: number;
        dealsCount: number;
        lastActivityAt?: string;
      }>;
    }>('/api/developer/cp-performance');
  },

  async listBrokerHubVerifiedProjects() {
    return apiDataRequest<{
      projects: Array<{
        id: string;
        officialName: string;
        locality: string;
        developerName: string;
        category: string;
        reraNumber: string;
        areaRange: string;
        priceRange: string;
        developerStockStatus: string;
        soldOutTlcRouting: boolean;
        activeOffer: DeveloperCpBrokerageOffer | null;
        myEmpanelment: DeveloperCpEmpanelment | null;
        registrationTerms: DeveloperClientRegistrationTerms | null;
      }>;
    }>('/api/developer/broker-hub/projects');
  },

  async listNotifications() {
    return apiRequest<{
      ok: boolean;
      notifications: Array<{
        id: string;
        category: string;
        title: string;
        message: string;
        status?: string;
        actionRoute?: string;
        entityType?: string;
        entityId?: string;
        read: boolean;
        createdAt: string;
      }>;
      unreadCount: number;
    }>('/api/notifications', {}, false);
  },

  async markNotificationRead(id: string) {
    return apiRequest<{ ok: boolean }>(`/api/notifications/${encodeURIComponent(id)}/read`, {
      method: 'POST',
    }, false);
  },

  async listNewProjectRequests() {
    return apiRequest<{
      ok: boolean;
      requests: Array<{
        id: string;
        officialName: string;
        locality: string;
        developerName: string;
        reraNumber?: string;
        category: string;
        subcategory?: string;
        areaRange?: string;
        priceRange?: string;
        configurationsSummary?: string;
        note?: string;
        submittedById: string;
        submittedByName: string;
        submittedByEmail?: string;
        submittedByRole: string;
        status: 'Pending Review' | 'Approved' | 'Rejected' | 'Documents Requested';
        reviewReason?: string;
        requestedDocuments?: string[];
        reviewedByName?: string;
        reviewedAt?: string;
        createdProjectId?: string;
        createdAt: string;
        updatedAt: string;
      }>;
    }>('/api/projects/requests');
  },

  async submitNewProjectRequest(payload: {
    officialName: string;
    locality: string;
    developerName?: string;
    reraNumber?: string;
    category?: string;
    subcategory?: string;
    areaRange?: string;
    priceRange?: string;
    configurationsSummary?: string;
    note?: string;
  }) {
    return apiRequest<{ ok: boolean; request: Record<string, unknown> }>('/api/projects/requests', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async reviewAdminNewProjectRequest(
    id: string,
    payload: {
      decision: 'Approved' | 'Rejected' | 'Documents Requested';
      reason?: string;
      requestedDocuments?: string[];
    },
  ) {
    return apiRequest<{ ok: boolean; request: Record<string, unknown>; createdProjectId?: string }>(
      `/api/admin/projects/requests/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      },
    );
  },

  async listEnquiryFollowUps(enquiryId: string) {
    return apiRequest<{
      ok: boolean;
      followUps: Array<{
        id: string;
        enquiryId: string;
        note: string;
        nextFollowUpDate?: string;
        outcome?: string;
        createdById: string;
        createdByName: string;
        createdByRole: string;
        createdAt: string;
      }>;
    }>(`/api/enquiries/${encodeURIComponent(enquiryId)}/follow-ups`);
  },

  async addEnquiryFollowUp(
    enquiryId: string,
    payload: { note: string; nextFollowUpDate?: string; outcome?: string },
  ) {
    return apiRequest<{ ok: boolean; followUp: Record<string, unknown> }>(
      `/api/enquiries/${encodeURIComponent(enquiryId)}/follow-ups`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
  },

  async createDeveloperClaim(payload: {
    projectId: string;
    projectName?: string;
    type: 'Claim' | 'Correction';
    note: string;
    verificationDocuments?: Array<{
      label: string;
      url?: string;
      ref?: string;
      type?: string;
    }>;
  }) {
    return apiDataRequest<{
      claim: DeveloperProjectClaimRecord;
    }>('/api/developer/claims', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async createDeveloperProject(payload: {
    officialName: string;
    locality: string;
    zone?: string;
    developerName?: string;
    constructionStatus: string;
    category?: string;
    subcategory?: string;
    reraNumber?: string;
    areaRange?: string;
    priceRange?: string;
    expectedPossession?: string;
    note?: string;
    verificationDocuments?: Array<{ label: string; url?: string; ref?: string; type?: string }>;
  }) {
    return apiDataRequest<{
      project: DirectoryProject;
      claim?: DeveloperProjectClaimRecord;
    }>('/api/developer/projects', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async getAdminDeveloperSalesApprovals() {
    return apiDataRequest<AdminDeveloperSalesApprovalsPayload>('/api/admin/developer-sales-approvals', {
      cache: 'no-store',
    });
  },

  async reviewAdminDeveloperAccount(
    userId: string,
    payload: { action: 'approve' | 'reject' | 'request_documents'; note?: string; projectId?: string },
  ) {
    return apiDataRequest<{
      account: DeveloperSalesApprovalAccountRecord;
      associatedProjectId?: string;
    }>(`/api/admin/developer-sales-approvals/account/${encodeURIComponent(userId)}/review`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async reviewAdminSourcingRequest(
    projectId: string,
    accountId: string,
    payload: { action: 'approve' | 'reject' | 'request_documents'; revision: number; note?: string },
  ) {
    return apiDataRequest<{
      projectId: string;
      accountId: string;
      state: string;
      adminNote?: string;
      authorizedAccountIds?: string[];
    }>(
      `/api/admin/developer-sales-approvals/sourcing/${encodeURIComponent(projectId)}/${encodeURIComponent(accountId)}/review`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
  },

  async listAdminProjectClaims() {
    return apiDataRequest<{
      claims: Array<DeveloperProjectClaimRecord>;
      pendingCount: number;
      counts: {
        all: number;
        pending: number;
        documentsRequested: number;
        approved: number;
        rejected: number;
      };
    }>('/api/developer/admin/claims');
  },

  async reviewAdminProjectClaim(
    claimId: string,
    payload: {
      action: 'approve' | 'reject' | 'request_documents';
      note?: string;
    },
  ) {
    return apiDataRequest<{
      claim: DeveloperProjectClaimRecord;
      associatedProjectId?: string;
      authorizedAccountIds?: string[];
    }>(`/api/developer/admin/claims/${encodeURIComponent(claimId)}/review`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async getDeveloperMonetizationStatus() {
    return apiDataRequest<{
      freeLeadThreshold: number;
      uniqueLeadsUsed: number;
      freeLeadsRemaining: number;
      billingActive: boolean;
      planLabel: string;
    }>('/api/developer/monetization-status');
  },

  async getDeveloperReadiness() {
    return apiDataRequest<{ readiness: DeveloperReadinessSummary }>('/api/developer/readiness');
  },

  async reconfirmDeveloperProjectInventory(
    projectId: string,
    payload: { stockStatus: 'Active' | 'Limited' | 'Sold Out'; availableUnitsCount?: number; note?: string },
  ) {
    return apiDataRequest<{ reconfirmation: Record<string, unknown> }>(
      `/api/developer/projects/${encodeURIComponent(projectId)}/reconfirm`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
  },

  async listDeveloperCpOffers() {
    return apiDataRequest<{ offers: DeveloperCpBrokerageOffer[] }>('/api/developer/cp-offers');
  },

  async saveDeveloperCpOffer(payload: {
    id?: string;
    projectId: string;
    commissionType: CpCommissionType;
    commissionValue: number;
    paymentTerms: string;
    notes?: string;
    status?: CpOfferStatus;
  }) {
    return apiDataRequest<{ offer: DeveloperCpBrokerageOffer }>('/api/developer/cp-offers', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async getDeveloperRegistrationTerms(projectId: string) {
    return apiDataRequest<{ terms: DeveloperClientRegistrationTerms | null }>(
      `/api/developer/projects/${encodeURIComponent(projectId)}/registration-terms`,
    );
  },

  async saveDeveloperRegistrationTerms(
    projectId: string,
    payload: {
      protectionWindowDays: number;
      registrationLeadNoticeHours: number;
      requireJointSiteVisit: boolean;
      clientPhoneMode: ClientRegistrationPhoneMode;
      termsSummary: string;
    },
  ) {
    return apiDataRequest<{ terms: DeveloperClientRegistrationTerms }>(
      `/api/developer/projects/${encodeURIComponent(projectId)}/registration-terms`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      },
    );
  },

  async listDeveloperEmpanelments() {
    return apiDataRequest<{ empanelments: DeveloperCpEmpanelment[] }>('/api/developer/empanelments');
  },

  async reviewDeveloperEmpanelment(
    empanelmentId: string,
    payload: { status: Extract<CpEmpanelmentStatus, 'Approved' | 'Rejected' | 'Suspended'>; decisionReason?: string },
  ) {
    return apiDataRequest<{ empanelment: DeveloperCpEmpanelment }>(
      `/api/developer/empanelments/${encodeURIComponent(empanelmentId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      },
    );
  },

  async listBrokerHubCpOffers() {
    return apiDataRequest<{ offers: DeveloperCpBrokerageOffer[] }>('/api/developer/broker-hub/offers');
  },

  async listBrokerHubEmpanelments() {
    return apiDataRequest<{ empanelments: DeveloperCpEmpanelment[] }>('/api/developer/broker-hub/empanelments');
  },

  async applyDeveloperCpEmpanelment(projectId: string, payload: { note?: string; proposedTeamSize?: number }) {
    return apiDataRequest<{ empanelment: DeveloperCpEmpanelment }>(
      `/api/developer/projects/${encodeURIComponent(projectId)}/empanelment`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
  },

  async listBrokerHubSourcingManagers() {
    return apiDataRequest<{ projects: SourcingManagerDiscoveryItem[] }>('/api/developer/broker-hub/sourcing-managers');
  },

  async getDeveloperBrokerExportStatus() {
    return apiDataRequest<{
      paidServicesEnabled: false;
      paidExportEnabled: false;
      requiresSuperAdminApproval: true;
      eligibility: {
        eligible: boolean;
        overallCompletenessPct: number;
        thresholdPct: number;
        contactAccessTier: 'UNLIMITED_ELIGIBLE' | 'PROGRESSIVE_GATED';
      };
      packages: DeveloperBrokerExportPackage[];
      requests: DeveloperBrokerExportRequest[];
    }>('/api/developer/broker-export/status');
  },

  async requestDeveloperBrokerExport(payload: {
    packageCode: DeveloperBrokerExportPackageCode;
    targetLocalities: string[];
    segments: string[];
    businessPurpose: string;
  }) {
    return apiDataRequest<{
      request: DeveloperBrokerExportRequest;
      paidExportEnabled: false;
      message: string;
    }>('/api/developer/broker-export/requests', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async updateMyProfile(patch: { name?: string; phone?: string; company?: string; reraNumber?: string }) {
    return apiRequest<{ ok: boolean; profile: Record<string, unknown> }>('/api/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },

  async requestAccountDeletion(reason?: string) {
    return apiDataRequest<{
      requestId: string;
      status: 'Pending Admin Review';
      requestedAt: string;
      message: string;
    }>('/api/auth/deletion-request', {
      method: 'POST',
      body: JSON.stringify({ reason: reason ?? '' }),
    });
  },

  async logWhatsAppCommunication(payload: {
    leadId?: string;
    targetType: 'Property' | 'Project' | 'Shortlist' | 'Site Visit' | 'Follow-Up';
    targetId?: string;
    summary: string;
    templateKey?: string;
  }) {
    return apiDataRequest<{ event: Record<string, unknown> }>('/api/crm/communications', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async listWhatsAppCommunications(leadId?: string) {
    const qs = leadId ? `?leadId=${encodeURIComponent(leadId)}` : '';
    return apiDataRequest<{ items: Array<Record<string, unknown>> }>(`/api/crm/communications${qs}`);
  },

  async submitBetaFeedback(payload: {
    category: 'Bug' | 'UX / Mobile' | 'Data / Attribution' | 'Intake Flow' | 'Feature Request';
    screen: string;
    description: string;
    consentedContact?: string;
  }) {
    return apiDataRequest<{ feedback: Record<string, unknown>; acknowledgment: string }>('/api/beta/feedback', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async listBetaFeedback() {
    return apiDataRequest<{ items: Array<Record<string, unknown>> }>('/api/beta/feedback');
  },

  async acknowledgeBetaFeedback(id: string, status: 'Acknowledged' | 'Resolved', adminNote?: string) {
    return apiDataRequest<{ feedback: Record<string, unknown> }>(`/api/beta/feedback/${encodeURIComponent(id)}/ack`, {
      method: 'PATCH',
      body: JSON.stringify({ status, adminNote }),
    });
  },

  async createIntakeInvitation(payload: { intakeScope: 'All' | 'Commercial Project' | 'Commercial Property' | 'Land'; label?: string; expiresInHours?: number }) {
    return apiDataRequest<{ invitation: Record<string, unknown>; inviteToken: string }>('/api/intake/invitations', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async listIntakeInvitations() {
    return apiDataRequest<{ items: Array<Record<string, unknown>> }>('/api/intake/invitations');
  },

  async revokeIntakeInvitation(id: string) {
    return apiDataRequest<{ id: string; revokedAt: string }>(`/api/intake/invitations/${encodeURIComponent(id)}/revoke`, {
      method: 'POST',
    });
  },

  async validateIntakeToken(token: string) {
    return apiDataRequest<{ intakeScope: string; label: string; expiresAt: string }>(
      `/api/intake/validate?token=${encodeURIComponent(token)}`,
    );
  },

  async submitSourcingIntake(payload: {
    inviteToken?: string;
    intakeType: 'Commercial Project' | 'Commercial Property' | 'Land';
    canonicalProjectId?: string;
    title: string;
    locality: string;
    payload: Record<string, unknown>;
  }) {
    return apiDataRequest<{ submission: Record<string, unknown> }>('/api/intake/submissions', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async listSourcingIntake() {
    return apiDataRequest<{ items: Array<Record<string, unknown>> }>('/api/intake/submissions');
  },

  async reviewSourcingIntake(id: string, payload: { status: 'Approved' | 'Needs Revision' | 'Rejected'; reason: string; canonicalProjectId?: string }) {
    return apiDataRequest<{ submission: Record<string, unknown> }>(`/api/intake/submissions/${encodeURIComponent(id)}/review`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  async searchProjectsAdmin(params: Record<string, string | number | boolean | undefined>) {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== '') qs.set(k, String(v));
    }
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiRequest<{
      ok: boolean;
      items: DirectoryProject[];
      total: number;
      offset: number;
      limit: number;
    }>(`/api/projects/search${suffix}`);
  },

  async getAdminProjectDetail(idOrSlug: string) {
    return apiRequest<{
      ok: boolean;
      project: DirectoryProject;
      completeness: Record<string, unknown>;
      publicationEligibility: { eligible: boolean; blockers: string[]; duplicateConflict: boolean; completeness: Record<string, unknown> };
      deletionEligibility: {
        eligible: boolean;
        blockers: string[];
        linkedPropertyCount: number;
        linkedMediaCount: number;
        linkedContactCount: number;
        linkedEnquiryCount: number;
        publicationState: string;
        provenance: string;
      };
      identityLock: { locked: boolean; reasons: string[] };
      duplicateCandidates: Array<{
        projectId: string;
        officialName: string;
        locality: string;
        reraNumber: string;
        publicationState: string;
        confidence: 'high' | 'medium';
        score: number;
        reasons: string[];
      }>;
      relationships: Record<string, unknown>;
      auditHistory?: Array<Record<string, unknown>>;
    }>(`/api/admin/projects/${encodeURIComponent(idOrSlug)}`);
  },

  async createAdminProjectDraft(payload: Record<string, unknown>) {
    return apiRequest<{ ok: boolean; project: DirectoryProject }>('/api/admin/projects', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async updateAdminProject(id: string, payload: Record<string, unknown>) {
    return apiRequest<{ ok: boolean; project: DirectoryProject }>(
      `/api/admin/projects/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    );
  },

  async transitionProjectPublication(
    id: string,
    action: 'submit' | 'approve' | 'publish' | 'return-for-correction' | 'unpublish' | 'withdraw',
    reason: string
  ) {
    return apiRequest<{ ok: boolean; state: string; projectId?: string }>(
      `/api/admin/projects/${encodeURIComponent(id)}/${action}`,
      {
        method: 'POST',
        body: JSON.stringify({ reason }),
      }
    );
  },

  async publishAdminProjectDraft(
    id: string,
    sourceUrl = 'https://www.theleasingcompany.in/projects'
  ): Promise<ApiResponse<{ ok: boolean; state: string }>> {
    const steps: Array<{ action: 'submit' | 'approve' | 'publish'; reason: string }> = [
      { action: 'submit', reason: 'Admin unified intake submission' },
      { action: 'approve', reason: sourceUrl },
      { action: 'publish', reason: 'Published by TLC Admin' },
    ];
    for (const step of steps) {
      const res = await apiRequest<{ ok: boolean; state: string }>(
        `/api/admin/projects/${encodeURIComponent(id)}/publication`,
        {
          method: 'POST',
          body: JSON.stringify(step),
        }
      );
      if (!res.ok) return res;
    }
    return { ok: true, status: 200, data: { ok: true, state: 'Published' } };
  },

  async archiveAdminProject(id: string, reason?: string) {
    return apiRequest<{ ok: boolean; project: DirectoryProject }>(
      `/api/admin/projects/${encodeURIComponent(id)}/archive`,
      {
        method: 'POST',
        body: JSON.stringify({ reason }),
      }
    );
  },

  async restoreAdminProject(id: string, reason?: string) {
    return apiRequest<{ ok: boolean; project: DirectoryProject }>(
      `/api/admin/projects/${encodeURIComponent(id)}/restore`,
      {
        method: 'POST',
        body: JSON.stringify({ reason }),
      }
    );
  },

  async markProjectIncorrect(
    id: string,
    payload: { flagged: boolean; issueType?: string; note?: string }
  ) {
    return apiRequest<{ ok: boolean; project: DirectoryProject }>(
      `/api/admin/projects/${encodeURIComponent(id)}/mark-incorrect`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  async getProjectDuplicates(id: string) {
    return apiRequest<{
      ok: boolean;
      projectId: string;
      count: number;
      candidates: Array<{
        projectId: string;
        officialName: string;
        locality: string;
        reraNumber: string;
        publicationState: string;
        confidence: 'high' | 'medium';
        score: number;
        reasons: string[];
      }>;
    }>(`/api/admin/projects/${encodeURIComponent(id)}/duplicates`);
  },

  async compareProjectDuplicates(primaryId: string, candidateId: string) {
    return apiRequest<{
      ok: boolean;
      comparison: {
        primary: Record<string, unknown>;
        candidate: Record<string, unknown>;
        recommendedCanonicalId: string;
        recommendationReasons: string[];
        fields: Array<{
          field: string;
          label: string;
          primaryValue: string | number | null;
          candidateValue: string | number | null;
          differs: boolean;
        }>;
      };
    }>('/api/admin/projects/duplicates/compare', {
      method: 'POST',
      body: JSON.stringify({ primaryId, candidateId }),
    });
  },

  async prepareProjectMerge(sourceProjectId: string, targetProjectId: string, reason: string) {
    return apiRequest<{ ok: boolean; plan: Record<string, unknown> }>(
      '/api/admin/projects/merge-prepare',
      {
        method: 'POST',
        body: JSON.stringify({ sourceProjectId, targetProjectId, reason }),
      }
    );
  },

  async getProjectDeletionEligibility(id: string) {
    return apiRequest<{
      ok: boolean;
      projectId: string;
      eligibility: {
        eligible: boolean;
        blockers: string[];
        linkedPropertyCount: number;
        linkedMediaCount: number;
        linkedContactCount: number;
        linkedEnquiryCount: number;
        publicationState: string;
        provenance: string;
      };
    }>(`/api/admin/projects/${encodeURIComponent(id)}/deletion-eligibility`);
  },

  async deleteEmptyProjectDraft(id: string) {
    return apiRequest<{ ok: boolean; deletedId: string }>(
      `/api/admin/projects/${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    );
  },

  async getProjectFieldAudit(id: string, limit = 50) {
    return apiRequest<{
      ok: boolean;
      projectId: string;
      count: number;
      items: Array<Record<string, unknown>>;
      governanceAudit: Array<Record<string, unknown>>;
    }>(`/api/admin/projects/${encodeURIComponent(id)}/audit?limit=${limit}`);
  },

  async moderateProjectMedia(
    projectId: string,
    mediaId: string,
    decision: 'Approved' | 'Rejected' | 'Pending Review',
    options?: { isProjectCover?: boolean; reason?: string }
  ) {
    return apiRequest<{ ok: boolean; media: PropertyMediaItem }>(
      `/api/admin/projects/${encodeURIComponent(projectId)}/media/${encodeURIComponent(mediaId)}/approval`,
      {
        method: 'POST',
        body: JSON.stringify({ decision, ...options }),
      }
    );
  },

  async getAssignedProjects() {
    return apiRequest<{ ok: boolean; count: number; projects: DirectoryProject[] }>(
      '/api/admin/projects/assigned'
    );
  },

  async submitDeveloperProjectProposal(
    id: string,
    proposedChanges: Record<string, unknown>,
    note: string
  ) {
    return apiRequest<{ ok: boolean; proposal: Record<string, unknown>; project: DirectoryProject }>(
      `/api/admin/projects/${encodeURIComponent(id)}/developer-proposal`,
      {
        method: 'POST',
        body: JSON.stringify({ proposedChanges, note }),
      }
    );
  },

  async decideDeveloperProjectProposal(
    id: string,
    decision: 'apply' | 'dismiss' | 'request_documents',
    note?: string,
    requestedDocuments?: string[],
  ) {
    return apiRequest<{ ok: boolean; decision: string; project: DirectoryProject }>(
      `/api/admin/projects/${encodeURIComponent(id)}/developer-proposal/decision`,
      {
        method: 'POST',
        body: JSON.stringify({ decision, note, requestedDocuments }),
      }
    );
  },

  async getAdminProjectContacts(projectId: string) {
    return apiRequest<{
      ok: boolean;
      contacts: Array<{ name: string; phone: string; role: string }>;
      revision: number;
    }>(`/api/admin/projects/${encodeURIComponent(projectId)}/contacts`, {
      cache: 'no-store',
    });
  },

  async saveAdminProjectContacts(
    projectId: string,
    revision: number | null,
    contacts: Array<{ name: string; phone: string; role: string }>
  ) {
    return apiRequest<{
      ok: boolean;
      contacts: Array<{ name: string; phone: string; role: string }>;
      revision: number;
    }>(`/api/admin/projects/${encodeURIComponent(projectId)}/contacts`, {
      method: 'POST',
      body: JSON.stringify({ revision, contacts }),
    });
  },

  async getProjectClassification(label?: string) {
    const suffix = label ? `?label=${encodeURIComponent(label)}` : '';
    return apiRequest<{
      ok: boolean;
      nonDestructive: boolean;
      summary: {
        totalCommercial: number;
        counts: Record<string, number>;
        publicEligibleCount: number;
        availableProjectsCount: number;
        allCommercialBuildingsCount: number;
        suppressedCount: number;
      };
      count: number;
      records: Array<{
        projectId: string;
        canonicalSlug: string;
        officialName: string;
        locality: string;
        primaryLabel: string;
        labels: string[];
        reasons: string[];
        linkedPropertyCount: number;
        approvedMediaCount: number;
        publicEligible: boolean;
        availableProjectsEligible: boolean;
        allCommercialBuildingsEligible: boolean;
        suppressionReasons: string[];
      }>;
    }>(`/api/admin/projects/classification${suffix}`, {
      cache: 'no-store',
    });
  },

  async bulkProjectLifecycle(
    projectIds: string[],
    action: 'submit' | 'withdraw' | 'approve' | 'publish' | 'unpublish' | 'archive' | 'restore',
    reason: string
  ) {
    return apiRequest<{
      ok: boolean;
      action: string;
      succeeded: string[];
      skipped: Array<{ id: string; reason: string }>;
    }>('/api/admin/projects/bulk-lifecycle', {
      method: 'POST',
      body: JSON.stringify({ projectIds, action, reason }),
    });
  },

  async getPublicDevelopers() {
    return apiRequest<{ ok: boolean; developers: DeveloperProfile[] }>(
      '/api/developers',
      { cache: 'no-store' },
      false
    );
  },

  async getAdminDevelopers() {
    return apiRequest<{
      ok: boolean;
      developers: Array<{
        developer: DeveloperProfile;
        associatedProjectCount: number;
        activeProjectCount: number;
        duplicateCandidates: Array<{
          developerId: string;
          name: string;
          hqCity: string;
          verificationStatus: string;
          score: number;
          reasons: string[];
        }>;
      }>;
      counts: {
        total: number;
        verified: number;
        needsReview: number;
        archived: number;
        duplicates: number;
      };
    }>('/api/admin/developers', {
      cache: 'no-store',
    });
  },

  async createDeveloper(payload: Partial<DeveloperProfile> & { confirmDuplicate?: boolean }) {
    return apiRequest<{
      ok: boolean;
      developer: DeveloperProfile;
      duplicates?: Array<{ developerId: string; name: string; score: number; reasons: string[] }>;
    }>('/api/admin/developers', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async updateDeveloper(id: string, payload: Partial<DeveloperProfile>) {
    return apiRequest<{ ok: boolean; developer: DeveloperProfile }>(
      `/api/admin/developers/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    );
  },

  async archiveDeveloper(id: string, reason?: string, mergedIntoDeveloperId?: string) {
    return apiRequest<{ ok: boolean; developer: DeveloperProfile }>(
      `/api/admin/developers/${encodeURIComponent(id)}/archive`,
      {
        method: 'POST',
        body: JSON.stringify({ reason, mergedIntoDeveloperId }),
      }
    );
  },

  async restoreDeveloper(id: string) {
    return apiRequest<{ ok: boolean; developer: DeveloperProfile }>(
      `/api/admin/developers/${encodeURIComponent(id)}/restore`,
      {
        method: 'POST',
        body: JSON.stringify({}),
      }
    );
  },

  async compareDuplicateDevelopers(primaryId: string, candidateId: string) {
    return apiRequest<{
      ok: boolean;
      primary: { developer: DeveloperProfile; associatedProjectCount: number; activeProjectCount: number };
      candidate: { developer: DeveloperProfile; associatedProjectCount: number; activeProjectCount: number };
      nonDestructiveNote: string;
    }>('/api/admin/developers/duplicates/review', {
      method: 'POST',
      body: JSON.stringify({ primaryId, candidateId }),
    });
  },

  async listBrokerCollaborations() {
    return apiRequest<{
      ok: boolean;
      count: number;
      items: Array<{
        id: string;
        requesterId: string;
        requesterName: string;
        requesterCompany?: string;
        targetBrokerId: string;
        targetBrokerName: string;
        kind: 'Property Sourcing' | 'Client Requirement' | 'Co-Brokerage';
        referenceCode?: string;
        title: string;
        notes: string;
        proposedSplit?: string;
        status: 'Pending' | 'Accepted' | 'Declined' | 'Withdrawn' | 'Reported' | 'Blocked';
        contactShared: boolean;
        reportReason?: string;
        createdAt: string;
        updatedAt: string;
      }>;
    }>('/api/broker-network/collaborations');
  },

  async createBrokerCollaboration(payload: {
    targetBrokerId: string;
    targetBrokerName: string;
    kind: 'Property Sourcing' | 'Client Requirement' | 'Co-Brokerage';
    referenceCode?: string;
    title: string;
    notes?: string;
    proposedSplit?: string;
  }) {
    return apiRequest<{ ok: boolean; collaboration: Record<string, unknown> }>(
      '/api/broker-network/collaborations',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
  },

  async updateBrokerCollaboration(
    id: string,
    action: 'Accept' | 'Decline' | 'Withdraw' | 'Report' | 'Block',
    reportReason?: string,
  ) {
    return apiRequest<{ ok: boolean; collaboration: Record<string, unknown> }>(
      `/api/broker-network/collaborations/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ action, reportReason }),
      },
    );
  },

  async listReferralDisputes() {
    return apiRequest<{
      ok: boolean;
      count: number;
      items: Array<{
        id: string;
        claimantId: string;
        claimantName: string;
        respondentId?: string;
        leadOrPropertyRef: string;
        referralToken?: string;
        reason: string;
        evidenceNotes: string;
        status: 'Open' | 'Under Review' | 'Resolved - Claimant' | 'Resolved - Respondent' | 'Dismissed';
        resolutionNotes?: string;
        resolvedBy?: string;
        resolvedAt?: string;
        createdAt: string;
        updatedAt: string;
      }>;
    }>('/api/broker-network/disputes');
  },

  async createReferralDispute(payload: {
    respondentId?: string;
    leadOrPropertyRef: string;
    referralToken?: string;
    reason: string;
    evidenceNotes?: string;
  }) {
    return apiRequest<{ ok: boolean; dispute: Record<string, unknown> }>(
      '/api/broker-network/disputes',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
  },

  async reviewReferralDispute(
    id: string,
    status: 'Under Review' | 'Resolved - Claimant' | 'Resolved - Respondent' | 'Dismissed',
    resolutionNotes?: string,
  ) {
    return apiRequest<{ ok: boolean; dispute: Record<string, unknown> }>(
      `/api/broker-network/disputes/${encodeURIComponent(id)}/review`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status, resolutionNotes }),
      },
    );
  },

  async searchDeveloperRepDirectory(params: {
    q?: string;
    projectId?: string;
    developerName?: string;
    limit?: number;
  }) {
    const qs = new URLSearchParams();
    if (params.q?.trim()) qs.set('q', params.q.trim());
    if (params.projectId?.trim()) qs.set('projectId', params.projectId.trim());
    if (params.developerName?.trim()) qs.set('developerName', params.developerName.trim());
    if (params.limit) qs.set('limit', String(params.limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiRequest<{
      ok: boolean;
      count: number;
      totalDirectoryCount: number;
      items: Array<{
        id: string;
        userId?: string;
        name: string;
        mobile: string;
        designation: string;
        developerName?: string;
        projectId?: string;
        projectName?: string;
        matchedProjectDeveloper: boolean;
      }>;
    }>(`/api/admin/developer-reps/directory${suffix}`, { cache: 'no-store' });
  },

  async createProjectDeveloperRepInvite(
    projectId: string,
    payload: {
      designation: string;
      repName?: string;
      repPhone?: string;
      origin?: string;
    },
  ) {
    return apiRequest<{
      ok: boolean;
      invite: {
        id: string;
        projectId: string;
        projectName: string;
        designation: string;
        repName?: string;
        repPhone?: string;
        expiresAt: string;
        invitePath: string;
        inviteUrl: string;
        whatsappUrl: string;
      };
    }>(`/api/admin/projects/${encodeURIComponent(projectId)}/developer-invites`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async listProjectDeveloperReps(projectId: string) {
    return apiRequest<{
      ok: boolean;
      projectId: string;
      projectName: string;
      count: number;
      reps: Array<{
        userId: string;
        name: string;
        mobile: string;
        designation: string;
        status: string;
        assignedAt?: string;
      }>;
    }>(`/api/admin/projects/${encodeURIComponent(projectId)}/developer-reps`, {
      cache: 'no-store',
    });
  },

  async revokeProjectDeveloperRep(projectId: string, userId: string) {
    return apiRequest<{
      ok: boolean;
      projectId: string;
      revokedUserId: string;
      remainingCount: number;
    }>(
      `/api/admin/projects/${encodeURIComponent(projectId)}/developer-reps/${encodeURIComponent(userId)}`,
      {
        method: 'DELETE',
      },
    );
  },

  async getPublicDeveloperRepInvite(token: string) {
    return apiRequest<{
      ok: boolean;
      invite: {
        projectId: string;
        projectName: string;
        locality: string;
        developerName?: string;
        designation: string;
        prefillName: string;
        prefillMobile: string;
        expiresAt: string;
      };
    }>(`/api/public/developer-invites/${encodeURIComponent(token)}`, { cache: 'no-store' });
  },

  async activateDeveloperRepInvite(
    token: string,
    payload: { name: string; mobile: string },
  ) {
    return runAuthTransition(async (isCurrent) => {
      const res = await apiRequest<{
        ok: boolean;
        message: string;
        data?: {
          accessToken: string;
          expiresAt: string;
          principal: ServerPrincipal;
          projectId: string;
          projectSlug: string;
          projectName: string;
          designation: string;
        };
      }>(`/api/public/developer-invites/${encodeURIComponent(token)}/activate`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      const accessToken = res.data?.data?.accessToken;
      const principal = res.data?.data?.principal;
      if (res.ok && accessToken && principal && isCurrent()) {
        acceptSession(accessToken, principal);
      }
      return res;
    });
  },

  async tagEnquiryDeveloperRep(
    enquiryId: string,
    payload: {
      projectId?: string;
      developerRepUserId?: string;
      repName?: string;
      repPhone: string;
      designation?: string;
      requirementSummary?: string;
    },
  ) {
    return apiRequest<{
      ok: boolean;
      tag: NonNullable<PropertyEnquiry['developerLeadTag']>;
      message: string;
      whatsappUrl: string;
    }>(`/api/admin/enquiries/${encodeURIComponent(enquiryId)}/tag-developer`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async extractShareIntake(payload: {
    title?: string;
    text?: string;
    url?: string;
    instruction?: string;
    pdf?: { data: string; mimeType?: string; fileName?: string };
    images?: Array<{ data: string; mimeType?: string; fileName?: string }>;
  }) {
    return apiRequest<{
      ok: boolean;
      result: {
        extracted: {
          projectName: string | null;
          developerName: string | null;
          mahareraNumber: string | null;
          microMarket: string | null;
          address: string | null;
          totalTowers: number | null;
          totalFloors: number | null;
          totalUnits: number | null;
          possessionStatus: string | null;
          possessionDate: string | null;
          unitSizes: string | null;
          typicalFloorPlate: string | null;
          carpetAreaSqft: number | null;
          loadingPercent: number | null;
          parkingRatio: string | null;
          powerBackup: string | null;
          floorHeight: string | null;
          askingPsf: number | null;
          askingRent: number | null;
          amenities: string[];
          highlights: string[];
          description: string | null;
        };
        missingForProject: Array<{ field: string; label: string; requiredFor: 'project' | 'unit' | 'both' }>;
        missingForUnit: Array<{ field: string; label: string; requiredFor: 'project' | 'unit' | 'both' }>;
        parsed?: import('../utils/aiPropertyParser').AiPropertyParsePayload;
        usedAi: boolean;
        warnings: string[];
      };
    }>('/api/ai/assistant/extract-share-intake', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async listWhatsappIntakeQueue(limit = 50) {
    return apiRequest<{
      ok: boolean;
      items: Array<{
        id: string;
        wa_message_id: string;
        sender_phone: string | null;
        message_type: 'text' | 'image' | 'document' | 'unsupported';
        raw_text: string | null;
        media_id: string | null;
        media_mime: string | null;
        media_sha256: string | null;
        storage_path: string | null;
        status: 'queued' | 'processing' | 'published' | 'needs_review' | 'failed';
        linked_project_id: string | null;
        linked_unit_id: string | null;
        missing_fields: string[];
        discrepancy_notes: string[];
        contacts_vault: Array<Record<string, unknown>>;
        parsed_payload: Record<string, unknown> | null;
        error_reason: string | null;
        created_at: string;
        updated_at: string;
      }>;
      migrationPending?: boolean;
    }>(`/api/admin/whatsapp-intake/queue?limit=${encodeURIComponent(String(limit))}`, {
      cache: 'no-store',
    });
  },

  async deleteWhatsappIntakeQueueItem(id: string) {
    return apiRequest<{ ok: boolean; deleted: boolean }>(
      `/api/admin/whatsapp-intake/queue/${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    );
  },

  async markWhatsappIntakePublished(
    id: string,
    payload: {
      title?: string | null;
      liveUrl: string;
      linkedProjectId?: string | null;
      linkedUnitId?: string | null;
    }
  ) {
    return apiRequest<{
      ok: boolean;
      notificationSent: boolean;
      alreadyNotified: boolean;
    }>(`/api/admin/whatsapp-intake/queue/${encodeURIComponent(id)}/mark-published`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async getDuplicateProjectsAudit() {
    return apiRequest<{
      ok: boolean;
      report: import('../utils/projectDuplicateAudit').DuplicateProjectAuditReport;
    }>('/api/admin/projects/duplicates-audit', { cache: 'no-store' });
  },

  async executeProjectMerge(payload: {
    duplicateId: string;
    masterId: string;
    reason?: string;
  }) {
    return apiRequest<{
      ok: boolean;
      duplicateId: string;
      masterId: string;
      propertiesRepointed: number;
      mediaRepointed: number;
    }>('/api/admin/projects/merge-execute', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async getPublicProjectBrochurePages(slugOrId: string) {
    return apiRequest<{
      ok: boolean;
      pages: Array<{ pageNumber: number; imageUrl: string }>;
      pageCount: number;
      hasPrivatePdf: boolean;
    }>(`/api/public/projects/${encodeURIComponent(slugOrId)}/brochure-pages`);
  },

  async uploadAdminProjectBrochure(
    projectId: string,
    payload: {
      pdfDataUrl?: string;
      pages?: Array<{ pageNumber: number; dataUrl: string }>;
    }
  ) {
    return apiRequest<{
      ok: boolean;
      projectId: string;
      pages: Array<{ pageNumber: number; imageUrl: string }>;
      pageCount: number;
      hasPrivatePdf: boolean;
      conversionWarning?: string;
    }>(`/api/admin/projects/${encodeURIComponent(projectId)}/brochure`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async requestGatedBrochureDownload(
    slugOrId: string,
    payload?: {
      name?: string;
      phone?: string;
      company?: string;
      tlcTag?: string;
    }
  ) {
    return apiRequest<{
      ok: boolean;
      signedUrl: string;
      downloadUrl?: string;
      fileName?: string;
      inquiryId?: string;
      deduplicated?: boolean;
      expiresInSeconds: number;
      tlcTag?: string;
    }>(`/api/projects/${encodeURIComponent(slugOrId)}/brochure-download`, {
      method: 'POST',
      body: JSON.stringify(payload ?? {}),
    });
  },
};

