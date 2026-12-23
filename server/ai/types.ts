import type {
  FurnishingType,
  InventoryTab,
  MediaCategory,
  MediaScope,
} from '../../src/types/tlc.js';

export type SupportedLanguage = 'en' | 'hi' | 'mr' | 'hinglish' | 'mixed' | 'unknown';

export const COMMERCIAL_ASSET_CLASSES = [
  'Office',
  'Shop',
  'Showroom',
  'Coworking',
  'Warehouse',
  'Industrial',
  'Commercial Land',
  'Hospitality',
  'Food & Beverage',
  'Healthcare / Wellness',
  'Education / Institutional',
  'Specialized Commercial',
  'Commercial Building',
  'Pre-Leased',
] as const;

export type CommercialAssetClass = (typeof COMMERCIAL_ASSET_CLASSES)[number];

export type ConfidenceLevel = 'high' | 'medium' | 'low';

export interface FieldConflict {
  field: string;
  values: Array<string | number>;
  resolution: 'held_null' | 'flagged_for_review';
  note: string;
}

export interface SecurityAuditMetadata {
  piiRedactedForModel: boolean;
  redactedItemsCount: number;
  injectionSignalsDetected: string[];
  untrustedInputIsolated: true;
}

export interface PsfSummary {
  pricePerSqFtBuiltUp: number | null;
  pricePerSqFtCarpet: number | null;
  basisUsed: 'Built-up' | 'Carpet' | 'Unavailable';
  loadingPercent: number | null;
}

export interface DuplicateCandidate {
  propertyId?: string;
  propertyCode?: string;
  projectName: string;
  location: string;
  unitNumber?: string;
  carpetAreaSqFt?: number;
  reason: string;
  score: number;
}

export interface ExistingInventorySummary {
  id: string;
  propertyCode: string;
  projectName: string;
  location: string;
  unitNumber?: string;
  carpetAreaSqFt?: number;
  tab?: InventoryTab | string;
}

export interface ExtractedPropertyData {
  tab: InventoryTab | null;
  portfolio: 'Commercial';
  transactionType: 'Lease' | 'Sale' | 'Pre-Leased Sale' | null;
  assetClass: CommercialAssetClass | null;
  propertyType: string | null;
  subType: string | null;
  projectName: string | null;
  towerName: string | null;
  location: string | null;
  unitNumber: string | null;
  floor: string | null;
  carpetAreaSqFt: number | null;
  builtUpAreaSqFt: number | null;
  saleableAreaSqFt: number | null;
  priceMode: 'public' | 'on-request';
  priceOrRent: number | null;
  priceSale: number | null;
  rent: number | null;
  deposit: number | null;
  depositText: string | null;
  roiPercent: number | null;
  possession: string | null;
  furnishing: FurnishingType | null;
  buildingGrade: 'Grade A+' | 'Grade A' | 'Grade B' | 'Boutique' | null;
  parking: string | null;
  workstations: number | null;
  cabins: number | null;
  conferenceRooms: number | null;
  frontageFt: number | null;
  roadWidthFt: number | null;
  powerLoadKw: number | null;
  ceilingHeightFt: number | null;
  leaseTenureMonths: number | null;
  lockInMonths: number | null;
  rentFreeDays: number | null;
  escalationText: string | null;
  maintenanceText: string | null;
  tenantName: string | null;
  zoningType: string | null;
  fsiPotential: string | null;
  landAreaAcres: number | null;
  landAreaGuntha: number | null;
  notesSummary: string | null;
}

export interface PropertyExtractionResult {
  extracted: ExtractedPropertyData;
  psf: PsfSummary;
  detectedLanguage: SupportedLanguage;
  confidence: number;
  confidenceLevel: ConfidenceLevel;
  fieldConfidences: Record<string, ConfidenceLevel>;
  conflicts: FieldConflict[];
  missingFields: string[];
  duplicateCandidates: DuplicateCandidate[];
  requiresHumanReview: true;
  approvalStatus: 'Pending Review';
  usedFallback: boolean;
  fallbackReason?: string;
  modelUsed: string | null;
  security: SecurityAuditMetadata;
}

export interface MultiListingExtractionResult {
  items: PropertyExtractionResult[];
  totalDetected: number;
  usedFallback: boolean;
  modelUsed: string | null;
  security: SecurityAuditMetadata;
}

export interface ExtractedBrochureProjectData {
  officialName: string | null;
  developerName: string | null;
  locality: string | null;
  zone: string | null;
  reraNumber: string | null;
  constructionStatus: 'Completed' | 'Ready to Move' | 'Under Construction' | 'New Launch' | null;
  expectedPossession: string | null;
  totalFloors: number | null;
  totalUnits: number | null;
  areaRange: string | null;
  priceRange: string | null;
  configurationsSummary: string | null;
  floorPlateDetails: string | null;
  parkingRatioDetails: string | null;
  visitorParkingDetails: string | null;
  powerBackupDetails: string | null;
  waterStpDetails: string | null;
  liftDetails: string | null;
  hvacDetails: string | null;
  developerStockStatus: 'Available' | 'Sold Out' | 'Unknown' | null;
  towers: string[];
  amenities: string[];
}

export interface BrochureExtractionResult {
  projectDraft: ExtractedBrochureProjectData;
  pagesProcessed: number;
  sourcePagesByField: Record<string, number[]>;
  detectedLanguage: SupportedLanguage;
  confidence: number;
  confidenceLevel: ConfidenceLevel;
  conflicts: FieldConflict[];
  missingFields: string[];
  duplicateProjectMatched: { id?: string; officialName: string; locality: string; reraNumber?: string } | null;
  requiresHumanReview: true;
  approvalStatus: 'Pending Review';
  usedFallback: boolean;
  fallbackReason?: string;
  modelUsed: string | null;
  security: SecurityAuditMetadata;
}

export interface PhotoClassificationResult {
  scope: MediaScope;
  category: MediaCategory;
  altCaption: string;
  isFloorPlan: boolean;
  confidence: number;
  confidenceLevel: ConfidenceLevel;
  approvedForPublic: false;
  approvalStatus: 'Pending Review';
  watermarked: false;
  warnings: string[];
  usedFallback: boolean;
  fallbackReason?: string;
  modelUsed: string | null;
}

export interface DescriptionGenerationInput {
  assetClass?: CommercialAssetClass | string | null;
  propertyType?: string | null;
  transactionType: 'Lease' | 'Sale' | 'Pre-Leased Sale' | string;
  projectName?: string | null;
  towerName?: string | null;
  location: string;
  carpetAreaSqFt?: number | null;
  builtUpAreaSqFt?: number | null;
  priceMode?: 'public' | 'on-request';
  priceOrRent?: number | null;
  depositText?: string | null;
  roiPercent?: number | null;
  tenantName?: string | null;
  furnishing?: FurnishingType | string | null;
  possession?: string | null;
  floor?: string | null;
  buildingGrade?: string | null;
  workstations?: number | null;
  cabins?: number | null;
  conferenceRooms?: number | null;
  parking?: string | null;
  frontageFt?: number | null;
  ceilingHeightFt?: number | null;
  powerLoadKw?: number | null;
  targetLanguage?: 'en' | 'hi' | 'mr';
  tone?: 'executive' | 'whatsapp' | 'seo';
}

export interface DescriptionGenerationResult {
  headline: string;
  summary: string;
  highlights: string[];
  whatsappMessage: string;
  seoMetaDescription: string;
  language: 'en' | 'hi' | 'mr';
  groundedAttributesUsed: string[];
  suppressedPriceDueToPrivacy: boolean;
  psfUsed: PsfSummary;
  requiresHumanReview: true;
  usedFallback: boolean;
  fallbackReason?: string;
  modelUsed: string | null;
}

export interface ExtractedLeadBrief {
  clientNameHint: string | null;
  clientTypeHint: 'Direct Client' | 'Broker / CP' | 'Owner' | null;
  segment: 'Commercial';
  assetClass: CommercialAssetClass | null;
  propertyType: string | null;
  transaction: 'Lease' | 'Sale' | 'Pre-Leased' | null;
  locations: string[];
  preferredProjects: string[];
  minAreaSqFt: number | null;
  maxAreaSqFt: number | null;
  targetAreaSqFt: number | null;
  budgetMaxInr: number | null;
  budgetDisplay: string | null;
  furnishingPreference: FurnishingType | null;
  urgency: 'Immediate' | 'Within 30 Days' | 'Within 90 Days' | 'Flexible' | null;
  timelineText: string | null;
  workstationsNeeded: number | null;
  requirementSummary: string;
}

export interface LeadExtractionResult {
  leadBrief: ExtractedLeadBrief;
  detectedLanguage: SupportedLanguage;
  confidence: number;
  confidenceLevel: ConfidenceLevel;
  conflicts: FieldConflict[];
  missingFields: string[];
  requiresHumanReview: true;
  usedFallback: boolean;
  fallbackReason?: string;
  modelUsed: string | null;
  security: SecurityAuditMetadata;
}

export interface RequirementMatchCandidateResult {
  propertyId: string;
  propertyCode: string;
  projectName: string;
  location: string;
  propertyType: string;
  transactionType: string;
  carpetAreaSqFt: number;
  builtUpAreaSqFt: number | null;
  priceMode: 'public' | 'on-request';
  primaryAmountInr: number | null;
  psf: PsfSummary;
  score: number;
  locationMatch: 'EXACT' | 'NEARBY' | 'OTHER' | 'MISSING';
  reasons: string[];
  mismatchNotes: string[];
}

export interface RequirementMatchResult {
  parsedRequirement: ExtractedLeadBrief;
  detectedLanguage: SupportedLanguage;
  matches: RequirementMatchCandidateResult[];
  totalEvaluated: number;
  usedFallback: boolean;
  fallbackReason?: string;
  modelUsed: string | null;
  requiresHumanReview: true;
  security: SecurityAuditMetadata;
}

export type AiErrorCode =
  | 'API_KEY_MISSING'
  | 'SDK_NOT_INSTALLED'
  | 'INVALID_MODEL'
  | 'BILLING_OR_CREDITS_DEPLETED'
  | 'RATE_LIMITED'
  | 'TIMEOUT'
  | 'MODEL_OUTPUT_INVALID'
  | 'INVALID_INPUT'
  | 'PAYLOAD_TOO_LARGE'
  | 'UPSTREAM_ERROR';

export class AiModuleError extends Error {
  public readonly code: AiErrorCode;
  public readonly statusCode: number;
  public readonly retryable: boolean;

  constructor(code: AiErrorCode, message: string, statusCode = 500, retryable = false) {
    super(message);
    this.name = 'AiModuleError';
    this.code = code;
    this.statusCode = statusCode;
    this.retryable = retryable;
  }
}
