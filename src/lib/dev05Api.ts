import { apiRequest } from './apiClient';
import type { PropertyEnquiry } from '../types/tlc';
import type {
  CommercialServiceVendor,
  Dev05OperationalSummary,
  FlexOperator,
  FlexWorkspace,
  ShortsPlayableReel,
  ShortsReelCategory,
  ShortsReelSourceKind,
} from '../types/dev05';
import type { ServiceCategory } from '../utils/deskEnquiryTargets';

export async function fetchPublicFlexWorkspaces(params?: {
  city?: string;
  locality?: string;
  type?: string;
  minSeats?: number;
  maxBudget?: number | null;
  q?: string;
}) {
  const qs = new URLSearchParams();
  if (params?.city && params.city !== 'All') qs.set('city', params.city);
  if (params?.locality && params.locality !== 'All') qs.set('locality', params.locality);
  if (params?.type && params.type !== 'All') qs.set('type', params.type);
  if (params?.minSeats && params.minSeats > 1) qs.set('minSeats', String(params.minSeats));
  if (params?.maxBudget && params.maxBudget > 0) qs.set('maxBudget', String(params.maxBudget));
  if (params?.q?.trim()) qs.set('q', params.q.trim());
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return apiRequest<{ ok: boolean; count: number; items: FlexWorkspace[] }>(
    `/api/flex/workspaces${suffix}`
  );
}

export async function fetchPublicFlexOperators() {
  return apiRequest<{ ok: boolean; count: number; items: FlexOperator[] }>('/api/flex/operators');
}

export async function submitFlexWorkspaceEnquiry(
  workspaceId: string,
  payload: {
    requesterName: string;
    requesterPhone: string;
    seatsNeeded?: number;
    workspaceType?: string;
    preferredDate?: string;
    kind?: 'Site Visit' | 'Property Enquiry';
    message?: string;
    contactConsent: boolean;
  }
) {
  return apiRequest<{ ok: boolean; item: PropertyEnquiry }>(
    `/api/flex/workspaces/${encodeURIComponent(workspaceId)}/enquiries`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export async function fetchPublicShortsReels(params?: {
  limit?: number;
  cursor?: string | null;
  category?: ShortsReelCategory | null;
}) {
  const qs = new URLSearchParams();
  qs.set('limit', String(params?.limit ?? 12));
  if (params?.cursor) qs.set('cursor', params.cursor);
  if (params?.category) qs.set('category', params.category);
  return apiRequest<{
    ok: boolean;
    items: ShortsPlayableReel[];
    nextCursor: string | null;
    totalPublishedCount: number;
  }>(`/api/public/shorts/reels?${qs.toString()}`);
}

export async function submitPlayableReel(payload: {
  title: string;
  caption?: string;
  sourceKind: ShortsReelSourceKind;
  videoUrl: string;
  thumbnailUrl?: string;
  durationSeconds?: number | null;
  category?: ShortsReelCategory;
  propertyCode?: string;
  projectId?: string;
  rightsBasis?: string;
  publishImmediately?: boolean;
}) {
  return apiRequest<{ ok: boolean; item: ShortsPlayableReel }>('/api/shorts/reels/submissions', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function submitReelEnquiry(
  reelId: string,
  payload: {
    requesterName: string;
    requesterPhone: string;
    preferredDate?: string;
    message?: string;
    contactConsent: boolean;
  }
) {
  return apiRequest<{ ok: boolean; item: PropertyEnquiry }>(
    `/api/shorts/reels/${encodeURIComponent(reelId)}/enquiries`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export async function fetchPublicServiceVendors(params?: {
  category?: ServiceCategory | 'All';
  city?: 'Pune' | 'Mumbai' | 'All';
  q?: string;
}) {
  const qs = new URLSearchParams();
  if (params?.category && params.category !== 'All') qs.set('category', params.category);
  if (params?.city && params.city !== 'All') qs.set('city', params.city);
  if (params?.q?.trim()) qs.set('q', params.q.trim());
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return apiRequest<{ ok: boolean; count: number; items: CommercialServiceVendor[] }>(
    `/api/services/vendors${suffix}`
  );
}

export async function submitServiceRfq(payload: {
  vendorId?: string;
  trackId?: string;
  category?: string;
  companyName: string;
  contactPhone: string;
  city?: 'Pune' | 'Mumbai' | 'All';
  areaSqft?: number;
  associatedPropertyId?: string;
  scopeNotes?: string;
  contactConsent: boolean;
}) {
  return apiRequest<{ ok: boolean; item: PropertyEnquiry }>('/api/services/rfq', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

// Operational Staff / Admin endpoints
export async function fetchAdminDev05Summary() {
  return apiRequest<{
    ok: boolean;
    summary: Dev05OperationalSummary;
    recentAudits: Array<{
      id: string;
      actorId: string;
      actorRole: string;
      action: string;
      resourceType: string;
      resourceId: string;
      createdAt: string;
    }>;
  }>('/api/admin/dev05/summary');
}

export async function fetchAdminFlexOperators() {
  return apiRequest<{ ok: boolean; items: FlexOperator[] }>('/api/admin/flex/operators');
}

export async function createAdminFlexOperator(payload: Record<string, unknown>) {
  return apiRequest<{ ok: boolean; item: FlexOperator }>('/api/admin/flex/operators', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateAdminFlexOperator(id: string, payload: Record<string, unknown>) {
  return apiRequest<{ ok: boolean; item: FlexOperator }>(
    `/api/admin/flex/operators/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }
  );
}

export async function fetchAdminFlexWorkspaces() {
  return apiRequest<{ ok: boolean; items: FlexWorkspace[] }>('/api/admin/flex/workspaces');
}

export async function createAdminFlexWorkspace(payload: Record<string, unknown>) {
  return apiRequest<{ ok: boolean; item: FlexWorkspace }>('/api/admin/flex/workspaces', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateAdminFlexWorkspace(id: string, payload: Record<string, unknown>) {
  return apiRequest<{ ok: boolean; item: FlexWorkspace }>(
    `/api/admin/flex/workspaces/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }
  );
}

export async function archiveAdminFlexWorkspace(id: string, reason?: string) {
  return apiRequest<{ ok: boolean; item: FlexWorkspace }>(
    `/api/admin/flex/workspaces/${encodeURIComponent(id)}/archive`,
    {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }
  );
}

export async function restoreAdminFlexWorkspace(id: string) {
  return apiRequest<{ ok: boolean; item: FlexWorkspace }>(
    `/api/admin/flex/workspaces/${encodeURIComponent(id)}/restore`,
    { method: 'POST' }
  );
}

export async function fetchAdminShortsReels() {
  return apiRequest<{ ok: boolean; items: ShortsPlayableReel[] }>('/api/admin/shorts/reels');
}

export async function moderateAdminShortsReel(payload: {
  id: string;
  action: 'approve' | 'reject' | 'publish' | 'archive' | 'restore' | 'remove';
  rightsBasis?: string;
  category?: ShortsReelCategory;
  expectedVersion?: number;
}) {
  return apiRequest<{ ok: boolean; item: ShortsPlayableReel }>('/api/admin/shorts/reels/moderate', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fetchAdminServiceVendors() {
  return apiRequest<{ ok: boolean; items: CommercialServiceVendor[] }>(
    '/api/admin/services/vendors'
  );
}

export async function createAdminServiceVendor(payload: Record<string, unknown>) {
  return apiRequest<{ ok: boolean; item: CommercialServiceVendor }>('/api/admin/services/vendors', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateAdminServiceVendor(id: string, payload: Record<string, unknown>) {
  return apiRequest<{ ok: boolean; item: CommercialServiceVendor }>(
    `/api/admin/services/vendors/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }
  );
}

export async function archiveAdminServiceVendor(id: string, reason?: string) {
  return apiRequest<{ ok: boolean; item: CommercialServiceVendor }>(
    `/api/admin/services/vendors/${encodeURIComponent(id)}/archive`,
    {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }
  );
}

export async function restoreAdminServiceVendor(id: string) {
  return apiRequest<{ ok: boolean; item: CommercialServiceVendor }>(
    `/api/admin/services/vendors/${encodeURIComponent(id)}/restore`,
    { method: 'POST' }
  );
}
