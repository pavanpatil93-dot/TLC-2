import type { ServiceCategory } from '../utils/deskEnquiryTargets';

export const FLEX_WORKSPACE_OFFERING_TYPES = [
  'Dedicated Desk',
  'Hot Desk',
  'Private Cabin',
  'Managed Office',
  'Meeting Room',
  'Enterprise Office',
  'Day Pass',
] as const;

export type FlexWorkspaceOfferingType = (typeof FLEX_WORKSPACE_OFFERING_TYPES)[number];

export type FlexPricingUnit =
  | 'per_seat_month'
  | 'per_cabin_month'
  | 'per_workspace_month'
  | 'per_hour'
  | 'per_day'
  | 'on_request';

export type FlexAvailabilityStatus =
  | 'Available'
  | 'Limited Seats'
  | 'Waitlist'
  | 'Full / Leased';

export type Dev05VerificationStatus = 'Verified' | 'Pending' | 'Needs Review';
export type Dev05ArchiveStatus = 'Active' | 'Archived';

export interface FlexMediaAsset {
  id: string;
  url: string;
  caption?: string;
  kind: 'image' | 'floor_plan';
  approvalStatus: 'Approved' | 'Pending Review' | 'Rejected';
  approvedForPublic: boolean;
}

export interface FlexWorkspaceOffering {
  type: FlexWorkspaceOfferingType;
  totalSeatsOrUnits: number;
  availableSeatsOrUnits: number;
  minPrice: number | null;
  maxPrice: number | null;
  pricingUnit: FlexPricingUnit;
  notes?: string;
}

export interface FlexOperator {
  id: string;
  name: string;
  brandName: string;
  canonicalSlug: string;
  hqCity: string;
  operatingLocalities: string[];
  websiteUrl?: string;
  description?: string;
  contactName?: string;
  contactPhone?: string;
  contactEmail?: string;
  verificationStatus: Dev05VerificationStatus;
  archiveStatus: Dev05ArchiveStatus;
  createdAt: string;
  updatedAt: string;
}

export interface FlexWorkspace {
  id: string;
  workspaceCode: string;
  name: string;
  operatorId?: string | null;
  operatorName: string;
  brandName: string;
  projectId?: string | null;
  projectName: string;
  linkedPropertyId?: string | null;
  linkedPropertyCode?: string | null;
  city: 'Pune' | 'Mumbai';
  locality: string;
  workspaceTypes: FlexWorkspaceOfferingType[];
  offerings: FlexWorkspaceOffering[];
  totalSeatCapacity: number;
  availableSeats: number;
  minPrice: number | null;
  maxPrice: number | null;
  pricingUnit: FlexPricingUnit;
  areaSqFt?: number | null;
  cabinsCount?: number | null;
  meetingRoomsCount?: number | null;
  amenities: string[];
  operatingHours: string;
  images: FlexMediaAsset[];
  floorPlans: FlexMediaAsset[];
  description?: string;
  contactName?: string;
  contactPhone?: string;
  availabilityStatus: FlexAvailabilityStatus;
  verificationStatus: Dev05VerificationStatus;
  archiveStatus: Dev05ArchiveStatus;
  archiveReason?: string;
  version: number;
  sourceKind: 'flex_workspace' | 'derived_property';
  createdAt: string;
  updatedAt: string;
}

export const SHORTS_REEL_CATEGORIES = [
  'property-tour',
  'project-tour',
  'coworking-tour',
  'broker-showcase',
  'developer-launch',
  'market-update',
  'investment-opportunity',
] as const;

export type ShortsReelCategory = (typeof SHORTS_REEL_CATEGORIES)[number];

export type ShortsReelSourceKind =
  | 'tlc_direct_video'
  | 'uploaded_video'
  | 'external_reference';

export type ShortsReelProvider = 'tlc' | 'youtube' | 'instagram' | 'facebook';

export type ShortsReelReviewStatus = 'Pending Review' | 'Approved' | 'Rejected';
export type ShortsReelPublicationStatus = 'Draft' | 'Published' | 'Archived' | 'Removed';

export interface ShortsPlayableReel {
  id: string;
  title: string;
  caption?: string;
  sourceKind: ShortsReelSourceKind;
  provider: ShortsReelProvider;
  videoUrl: string;
  thumbnailUrl: string;
  durationSeconds?: number | null;
  category: ShortsReelCategory;
  propertyId?: string | null;
  propertyCode?: string | null;
  projectId?: string | null;
  projectName: string;
  locality: string;
  rightsBasis: string;
  reviewStatus: ShortsReelReviewStatus;
  publicationStatus: ShortsReelPublicationStatus;
  playableInFeed: boolean;
  version: number;
  submitterId?: string;
  reviewerId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CommercialServiceVendor {
  id: string;
  vendorCode: string;
  companyName: string;
  brandName: string;
  categories: ServiceCategory[];
  serviceAreas: string[];
  cities: Array<'Pune' | 'Mumbai'>;
  description: string;
  deliverables: string[];
  minProjectSqFt?: number | null;
  indicativeRateLabel?: string;
  slaSummary?: string;
  completedProjectsCount?: number | null;
  contactName?: string;
  contactPhone?: string;
  contactEmail?: string;
  verificationStatus: Dev05VerificationStatus;
  archiveStatus: Dev05ArchiveStatus;
  archiveReason?: string;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface Dev05OperationalSummary {
  counts: {
    operatorsTotal: number;
    operatorsVerifiedActive: number;
    workspacesTotal: number;
    workspacesPublicLive: number;
    workspacesArchived: number;
    reelsTotal: number;
    reelsPublishedPlayable: number;
    reelsPendingModeration: number;
    vendorsTotal: number;
    vendorsVerifiedActive: number;
    vendorsArchived: number;
  };
  generatedAt: string;
}
