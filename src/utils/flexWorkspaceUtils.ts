import type { PropertyItem } from '../types/tlc';
import {
  FLEX_WORKSPACE_OFFERING_TYPES,
  type FlexPricingUnit,
  type FlexWorkspace,
  type FlexWorkspaceOfferingType,
} from '../types/dev05';
import { isPublicDiscoveryRow } from './publicPropertySearch';

export const PRICING_UNIT_LABELS: Readonly<Record<FlexPricingUnit, string>> = Object.freeze({
  per_seat_month: '/ seat / mo',
  per_cabin_month: '/ cabin / mo',
  per_workspace_month: '/ workspace / mo',
  per_hour: '/ hour',
  per_day: '/ day',
  on_request: 'Quote on request',
});

export function formatFlexWorkspacePrice(
  minPrice: number | null | undefined,
  maxPrice: number | null | undefined,
  pricingUnit: FlexPricingUnit
): string {
  if (pricingUnit === 'on_request') return 'Quote on request';
  const minOk = typeof minPrice === 'number' && Number.isFinite(minPrice) && minPrice > 0;
  const maxOk = typeof maxPrice === 'number' && Number.isFinite(maxPrice) && maxPrice > 0;
  if (!minOk && !maxOk) return 'Quote on request';
  const suffix = PRICING_UNIT_LABELS[pricingUnit] || '/ mo';
  if (minOk && maxOk && maxPrice! > minPrice!) {
    return `₹${Math.round(minPrice!).toLocaleString('en-IN')} – ₹${Math.round(maxPrice!).toLocaleString('en-IN')} ${suffix}`;
  }
  const single = minOk ? minPrice! : maxPrice!;
  return `₹${Math.round(single).toLocaleString('en-IN')} ${suffix}`;
}

export function deriveFlexWorkspaceFromProperty(
  p: PropertyItem,
  isStaff = false
): FlexWorkspace | null {
  if (!isStaff && !isPublicDiscoveryRow(p)) return null;
  if (
    p.verificationStatus !== 'Verified' ||
    p.availabilityStatus === 'Leased' ||
    p.availabilityStatus === 'Sold' ||
    p.availabilityStatus === 'Withdrawn' ||
    p.availabilityStatus === 'Not Available' ||
    p.archiveStatus === 'Archived'
  ) {
    return null;
  }
  const haystack =
    `${p.propertyType} ${p.subType || ''} ${p.furnishing || ''} ${p.projectName || ''} ${p.location || ''}`.toLowerCase();
  const isFlexLike =
    haystack.includes('cowork') ||
    haystack.includes('co-work') ||
    haystack.includes('managed') ||
    haystack.includes('flex');
  if (!isFlexLike) return null;

  const types = new Set<FlexWorkspaceOfferingType>();
  if (p.workstations != null && p.workstations > 0) types.add('Dedicated Desk');
  if (p.cabins != null && p.cabins > 0) types.add('Private Cabin');
  if (p.conferenceRooms != null && p.conferenceRooms > 0) types.add('Meeting Room');
  if (
    /managed\s*(?:office|workspace)|plug\s*(?:&|and)\s*play|fully\s*furnished/.test(haystack) ||
    (p.furnishing || '').toLowerCase() === 'furnished'
  ) {
    types.add('Managed Office');
  }
  if ((p.workstations ?? 0) >= 50 || (p.builtUpAreaSqFt ?? 0) >= 5000) {
    types.add('Enterprise Office');
  }
  for (const candidate of FLEX_WORKSPACE_OFFERING_TYPES) {
    if (haystack.includes(candidate.toLowerCase())) types.add(candidate);
  }
  if (types.size === 0) types.add('Managed Office');

  const publicPrice =
    p.priceOrRent && p.priceMode !== 'on-request' && p.priceOrRent > 0 ? p.priceOrRent : null;
  const approvedImages = (p.images ?? [])
    .filter((u): u is string => typeof u === 'string' && u.trim().length > 0)
    .map((url, idx) => ({
      id: `${p.id}-img-${idx + 1}`,
      url,
      kind: 'image' as const,
      approvalStatus: 'Approved' as const,
      approvedForPublic: true,
    }));

  return {
    id: `prop-flex-${p.id}`,
    workspaceCode: p.propertyCode,
    name: p.projectName || p.propertyCode,
    operatorId: null,
    operatorName: p.developerName || 'TLC Verified Workspace',
    brandName: p.developerName || '',
    projectId: p.projectId || null,
    projectName: p.projectName || p.propertyCode,
    linkedPropertyId: p.id,
    linkedPropertyCode: p.propertyCode,
    city: 'Pune',
    locality: p.location || 'Pune',
    workspaceTypes: Array.from(types),
    offerings: [],
    totalSeatCapacity: p.workstations && p.workstations > 0 ? p.workstations : 0,
    availableSeats: p.workstations && p.workstations > 0 ? p.workstations : 0,
    minPrice: publicPrice,
    maxPrice: publicPrice,
    pricingUnit: publicPrice ? 'per_workspace_month' : 'on_request',
    areaSqFt: p.builtUpAreaSqFt || p.carpetAreaSqFt || null,
    cabinsCount: p.cabins ?? null,
    meetingRoomsCount: p.conferenceRooms ?? null,
    amenities: p.furnishing ? [p.furnishing] : [],
    operatingHours: 'Contact TLC Flex Desk for building hours',
    images: approvedImages,
    floorPlans: [],
    availabilityStatus: 'Available',
    verificationStatus: 'Verified',
    archiveStatus: 'Active',
    version: 1,
    sourceKind: 'derived_property',
    createdAt: p.dateAdded || new Date().toISOString(),
    updatedAt: p.lastUpdated || new Date().toISOString(),
  };
}

export interface FlexWorkspaceFilterCriteria {
  typeFilter: 'All' | FlexWorkspaceOfferingType;
  locationFilter: string;
  cityFilter?: 'All' | 'Pune' | 'Mumbai';
  searchQuery: string;
  seatsNeeded: number;
  maxBudget: number | null;
  includeArchived?: boolean;
  includeUnverified?: boolean;
}

export function filterFlexWorkspaces(
  workspaces: readonly FlexWorkspace[],
  criteria: FlexWorkspaceFilterCriteria
): FlexWorkspace[] {
  const q = criteria.searchQuery.trim().toLowerCase();
  return workspaces.filter((ws) => {
    if (!criteria.includeArchived && ws.archiveStatus !== 'Active') return false;
    if (!criteria.includeUnverified && ws.verificationStatus !== 'Verified') return false;
    if (
      !criteria.includeUnverified &&
      ws.availabilityStatus === 'Full / Leased'
    ) {
      return false;
    }
    if (criteria.cityFilter && criteria.cityFilter !== 'All' && ws.city !== criteria.cityFilter) {
      return false;
    }
    if (criteria.locationFilter !== 'All' && ws.locality.trim() !== criteria.locationFilter) {
      return false;
    }
    if (criteria.typeFilter !== 'All') {
      const hasType =
        ws.workspaceTypes.includes(criteria.typeFilter) ||
        ws.offerings.some((o) => o.type === criteria.typeFilter);
      if (!hasType) return false;
    }
    if (criteria.seatsNeeded > 1) {
      const effectiveSeats = ws.availableSeats > 0 ? ws.availableSeats : ws.totalSeatCapacity;
      if (effectiveSeats > 0 && effectiveSeats < criteria.seatsNeeded) return false;
    }
    if (criteria.maxBudget !== null && criteria.maxBudget > 0) {
      if (ws.pricingUnit === 'on_request' || (ws.minPrice == null && ws.maxPrice == null)) {
        return false;
      }
      const floorPrice = ws.minPrice ?? ws.maxPrice ?? 0;
      if (floorPrice > criteria.maxBudget) return false;
    }
    if (!q) return true;
    const haystack = [
      ws.name,
      ws.workspaceCode,
      ws.operatorName,
      ws.brandName,
      ws.projectName,
      ws.locality,
      ws.city,
      ...ws.workspaceTypes,
      ...ws.amenities,
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });
}
