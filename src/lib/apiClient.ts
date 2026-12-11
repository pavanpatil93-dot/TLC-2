import {
  AccountStatus,
  AvailabilityStatus,
  BrokerProfile,
  BrokerRequirement,
  DirectoryProject,
  EnquiryStatus,
  PropertyEnquiry,
  PropertyItem,
  PropertyMediaItem,
  ReverificationRequest,
  UserRole,
} from '../types/tlc';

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
  tokenVerified: true;
}

export interface ConfidentialVaultPayload {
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

export interface ApiResponse<T = Record<string, unknown>> {
  ok: boolean;
  status: number;
  message?: string;
  code?: string;
  data?: T;
}

// Access tokens are kept strictly in JavaScript memory (never localStorage or sessionStorage).
let inMemoryAccessToken: string | null = null;

export function setInMemoryAccessToken(token: string | null): void {
  inMemoryAccessToken = token && token.trim() ? token.trim() : null;
}

export function getInMemoryAccessToken(): string | null {
  return inMemoryAccessToken;
}

async function apiRequest<T>(
  url: string,
  options: RequestInit = {}
): Promise<ApiResponse<T>> {
  const headers = new Headers(options.headers || {});
  headers.set('Accept', 'application/json');
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (inMemoryAccessToken) {
    headers.set('Authorization', `Bearer ${inMemoryAccessToken}`);
  }

  try {
    const response = await fetch(url, {
      ...options,
      headers,
      credentials: 'same-origin',
    });

    const json = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    return {
      ok: response.ok && json.ok !== false,
      status: response.status,
      message: typeof json.message === 'string' ? json.message : undefined,
      code: typeof json.code === 'string' ? json.code : undefined,
      data: json as unknown as T,
    };
  } catch (err) {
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

export const tlcApi = {
  async login(email: string, password: string, requireStaff = false) {
    const res = await apiRequest<{
      ok: boolean;
      message: string;
      data?: { accessToken: string; principal: ServerPrincipal };
    }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password, requireStaff }),
    });
    const token = res.data?.data?.accessToken;
    if (res.ok && token) {
      setInMemoryAccessToken(token);
    }
    return res;
  },

  async register(payload: {
    name: string;
    email: string;
    phone: string;
    role: UserRole;
    password: string;
    company?: string;
    reraNumber?: string;
  }) {
    const res = await apiRequest<{
      ok: boolean;
      message: string;
      data?: { accessToken?: string; principal?: ServerPrincipal };
    }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    const token = res.data?.data?.accessToken;
    if (res.ok && token) {
      setInMemoryAccessToken(token);
    }
    return res;
  },

  async sendPhoneOtp(phone: string) {
    return apiRequest<{ ok: boolean; message: string }>('/api/auth/otp/send', {
      method: 'POST',
      body: JSON.stringify({ phone }),
    });
  },

  async verifyPhoneOtp(phone: string, otp: string) {
    const res = await apiRequest<{
      ok: boolean;
      message: string;
      data?: { accessToken: string; principal: ServerPrincipal };
    }>('/api/auth/otp/verify', {
      method: 'POST',
      body: JSON.stringify({ phone, otp }),
    });
    const token = res.data?.data?.accessToken;
    if (res.ok && token) {
      setInMemoryAccessToken(token);
    }
    return res;
  },

  async requestPasswordReset(email: string) {
    return apiRequest<{ ok: boolean; message: string }>('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  },

  async logout() {
    await apiRequest('/api/auth/logout', { method: 'POST' });
    setInMemoryAccessToken(null);
  },

  async getPublicProperties() {
    return apiRequest<{ ok: boolean; items: PropertyItem[]; count: number }>(
      '/api/properties/public'
    );
  },

  async getReverificationProperties() {
    return apiRequest<{
      ok: boolean;
      items: Array<PropertyItem & { availabilityRequiresReconfirmation: true }>;
      count: number;
    }>('/api/properties/reverification');
  },

  async getConfidentialVault(idOrCode: string) {
    return apiRequest<{ ok: boolean; vault: ConfidentialVaultPayload }>(
      `/api/properties/${encodeURIComponent(idOrCode)}/confidential`
    );
  },

  async createProperty(payload: Partial<PropertyItem>) {
    return apiRequest<{ ok: boolean; item: PropertyItem }>('/api/properties', {
      method: 'POST',
      body: JSON.stringify(payload),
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

  async getProjects() {
    return apiRequest<{
      ok: boolean;
      projects: DirectoryProject[];
      centralMediaLibrary: PropertyMediaItem[];
    }>('/api/projects');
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

  async getEnquiries() {
    return apiRequest<{ ok: boolean; items: PropertyEnquiry[] }>('/api/enquiries');
  },

  async createEnquiry(payload: Partial<PropertyEnquiry>) {
    return apiRequest<{ ok: boolean; enquiry: PropertyEnquiry }>('/api/enquiries', {
      method: 'POST',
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

  async syncMasterSheet() {
    return apiRequest<{
      ok: boolean;
      syncedAt: string;
      tabsScanned: string[];
      stats: {
        totalProperties: number;
        verifiedProperties: number;
        reverificationProperties: number;
        excludedClosedProperties: number;
        projectsCount: number;
        brokersCount: number;
      };
    }>('/api/admin/sync/master-sheet', {
      method: 'POST',
    });
  },
};
