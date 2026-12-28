export enum InventoryTab {
  OFFICE_LEASE = 'Off Lease',
  OFFICE_OUTRIGHT = 'Off Out',
  SHOP_LEASE = 'Shop Lease',
  SHOP_OUTRIGHT = 'Shop Out',
  PRE_LEASED = 'Pre - Leased',
  RESIDENTIAL_RENT = 'Resi Rent',
  RESIDENTIAL_RESALE = 'Resi Resale',
  UNDER_CONSTRUCTION = 'Und Const',
}

export enum AvailabilityStatus {
  AVAILABLE = 'Available',
  NOT_CONFIRMED = 'Not Confirmed',
  ON_HOLD = 'On Hold',
  UNDER_NEGOTIATION = 'Under Negotiation',
  TOKEN_RECEIVED = 'Token Received',
  SOLD = 'Sold',
  LEASED = 'Leased',
  WITHDRAWN = 'Withdrawn',
  NOT_AVAILABLE = 'Not Available',
  VERIFICATION_PENDING = 'Verification Pending',
}

export enum VerificationStatus {
  VERIFIED = 'Verified',
  PENDING = 'Pending',
}

export enum ArchiveStatus {
  ACTIVE = 'Active',
  ARCHIVED = 'Archived',
}

export enum VerificationAgeState {
  CURRENT = 'Current',
  DUE = '60d Recheck Due',
  PENDING = 'Pending Verification',
}

export enum FurnishingType {
  BARE_SHELL = 'Bare Shell',
  WARM_SHELL = 'Warm Shell',
  SEMI_FURNISHED = 'Semi-Furnished',
  FURNISHED = 'Furnished',
  UNFURNISHED = 'Unfurnished',
  PLUG_AND_PLAY = 'Plug & Play',
}

export enum AreaRateBasis {
  CARPET = 'Carpet',
  BUILT_UP = 'Built-up',
}

export enum StandardTransactionType {
  LEASE = 'Lease',
  SALE = 'Sale',
  PRE_LEASED_SALE = 'Pre-Leased Sale',
}

export enum UserRole {
  GUEST = 'Guest Visitor',
  CLIENT = 'Registered Client',
  OWNER = 'Property Owner',
  BROKER = 'Broker',
  DEVELOPER = 'Developer',
  SALES_EXECUTIVE = 'Sales Executive',
  INVENTORY_MANAGER = 'Inventory Manager',
  COMMERCIAL_MANAGER = 'Commercial Manager',
  RESIDENTIAL_MANAGER = 'Residential Manager',
  ADMIN = 'Admin',
  SUPER_ADMIN = 'Super Administrator',
  READ_ONLY = 'Read-Only',
}

export type AccountStatus = 'Active' | 'Pending Approval' | 'Suspended';

export type ApprovalStatus =
  | 'Draft'
  | 'Pending Review'
  | 'Approved'
  | 'Returned for Correction'
  | 'Rejected';

export type MediaScope = 'PROJECT' | 'TOWER' | 'UNIT';

export type ProjectMediaCategory =
  | 'Building Elevation'
  | 'Building Exterior'
  | 'Elevation'
  | 'Common Entrance'
  | 'Entrance Lobby'
  | 'Reception Lobby'
  | 'Lifts'
  | 'Common Areas'
  | 'Common Campus Areas'
  | 'Common Amenities'
  | 'Parking';

export type TowerMediaCategory =
  | 'Tower Exterior'
  | 'Tower Entrance'
  | 'Tower Lobby'
  | 'Common Floor Lobby'
  | 'Tower-Specific Amenities';

export type UnitMediaCategory =
  | 'Actual Office Interiors'
  | 'Office Floor'
  | 'Workstations'
  | 'Cabin'
  | "Director's Cabin"
  | 'Conference Room'
  | 'Pantry'
  | 'Washroom'
  | 'Private Washroom'
  | 'Frontage'
  | 'Actual Unit Floor Plan'
  | 'Balcony'
  | 'Private Balcony or View';

export type LegacyMediaCategory =
  | 'Cover'
  | 'Interior'
  | 'Exterior'
  | 'Building'
  | 'Amenities'
  | 'Floor Plan';

export type MediaCategory =
  | ProjectMediaCategory
  | TowerMediaCategory
  | UnitMediaCategory
  | LegacyMediaCategory;

export type MediaApprovalStatus = 'Pending Review' | 'Approved' | 'Rejected';

export type MediaUsageRights =
  | 'TLC Field Team Verified'
  | 'Owner Authorized'
  | 'Developer Official Asset'
  | 'Broker Submitted (Restricted)';

export interface PropertyMediaItem {
  id: string;
  url: string;
  category: MediaCategory;
  caption?: string;
  displayOrder?: number;
  scope?: MediaScope;
  projectId?: string;
  projectName?: string;
  towerName?: string;
  propertyId?: string;
  propertyCode?: string;
  isCover?: boolean;
  isProjectCover?: boolean;
  approvedForPublic: boolean;
  approvalStatus?: MediaApprovalStatus;
  watermarked: boolean;
  fileName?: string;
  sizeBytes?: number;
  checksum?: string;
  uploadedBy?: string;
  uploadedByRole?: UserRole;
  sourceAttribution?: string;
  usageRights?: MediaUsageRights;
  addedAt: string;
  approvedAt?: string;
  approvedBy?: string;
}

export interface UserAccount {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  division: 'Commercial' | 'Residential' | 'All Businesses' | 'External Portal';
  company?: string;
  reraNumber?: string;
  passwordOrPin: string;
  status: AccountStatus;
  authProvider: 'email' | 'otp' | 'google' | 'staff';
  needsOnboarding?: boolean;
  createdAt: string;
  lastLoginAt?: string;
}

export type CommercialSaleSourceType =
  | 'Direct Owner'
  | 'Channel Partner / Broker'
  | 'Developer / Builder'
  | 'Corporate / Institutional'
  | 'To Confirm';

export type CommercialSaleInventoryType =
  | 'Resale'
  | 'Developer Stock'
  | 'To Confirm';

export type PropertyConstructionStatus =
  | 'Pre-Launch'
  | 'New Launch'
  | 'Under Construction'
  | 'Ready for Possession'
  | 'Completed / OC Received'
  | 'To Confirm';

export type PropertyOccupancyStatus =
  | 'Vacant'
  | 'Owner Occupied'
  | 'Tenant Occupied'
  | 'Not Applicable'
  | 'To Confirm';

export interface PropertyItem {
  id: string;
  propertyCode: string;
  dateAdded: string;
  tab: InventoryTab;
  portfolio: 'Commercial' | 'Residential';
  transactionType: string;
  projectName: string;
  location: string;
  unitNumber: string;
  floor: string;
  propertyType: string;
  subType: string;
  carpetAreaSqFt: number;
  builtUpAreaSqFt: number | null;
  /** Persisted publication policy. Missing on legacy listings with public amounts. */
  priceMode?: 'public' | 'on-request';
  priceOrRent: number;
  /** Explicit source unit for the primary asking amount; absent on legacy records. */
  askingPriceUnit?: 'INR';
  priceSale: number | null;
  rent: number | null;
  deposit: number | null;
  depositText?: string;
  roiPercent: number | null;
  possession: string;
  furnishing: FurnishingType;
  availabilityStatus: AvailabilityStatus;
  verificationStatus: VerificationStatus;
  archiveStatus: ArchiveStatus;
  lastVerifiedDate: string;
  verifiedBy: string;
  /** Server-owned explicit database publication approval; never accepted from client input. */
  databasePublicationApprovedAt?: string;
  ownerName: string;
  ownerPhone: string;
  source: string;
  brokerName?: string;
  brokerPhone?: string;
  remarks: string;
  bhk?: string;
  parking?: string;
  carParkingCount?: number | null;
  twoWheelerParkingCount?: number | null;
  parkingCharges?: 'Included' | 'Chargeable' | 'Not available' | null;
  workstations?: number | null;
  cabins?: number | null;
  conferenceRooms?: number | null;
  tenantName?: string;
  lockInMonths?: number;
  escalationText?: string;
  maintenanceText?: string;
  maintenanceBasis?: 'Included' | 'Excluded' | 'Per sq.ft.' | 'Fixed monthly amount' | null;
  maintenanceAmount?: number | null;
  googleMapsUrl?: string;
  images: string[];
  coverImageUrl?: string;
  coverImageIsProjectFallback?: boolean;
  mediaItems?: PropertyMediaItem[];
  brochureName?: string;
  videoUrl?: string;
  adminFollowUpAt?: string;
  projectId?: string;
  unlistedProjectName?: string;
  isStandaloneProperty?: boolean;
  towerName?: string;
  developerName?: string;
  buildingGrade?: 'Grade A+' | 'Grade A' | 'Grade B' | 'Boutique';
  saleableAreaSqFt?: number | null;
  frontageFt?: number | null;
  roadWidthFt?: number | null;
  powerLoadKw?: number | null;
  ceilingHeightFt?: number | null;
  leaseTenureMonths?: number | null;
  pantryStatus?: string;
  powerBackupStatus?: string;
  waterSupplyStatus?: string;
  fireNocStatus?: string;
  occupancyCertificateStatus?: string;
  societyNocStatus?: string;
  noticePeriodMonths?: number | null;
  rentFreeDays?: number | null;
  agreementValue?: number | null;
  stampDutyPercent?: number | null;
  gstApplicable?: boolean;
  /** When GST applies, whether asking rent/price includes GST (true) or is plus GST (false). Undefined when unconfirmed or N/A. */
  gstIncluded?: boolean;
  bathrooms?: number | null;
  balconies?: number | null;
  facing?: string;
  petFriendly?: boolean;
  familyOrBachelor?: string;
  landAreaGuntha?: number | null;
  landAreaAcres?: number | null;
  fsiPotential?: string;
  zoningType?: string;
  approvalStatus?: ApprovalStatus;
  approvalNote?: string;
  sourceRef?: string;
  sourceMissingFromMasterSheet?: boolean;
  sourceMissingDetectedAt?: string;
  submittedById?: string;
  submittedByName?: string;
  submittedByRole?: UserRole;
  lastUpdated: string;
  isFavorite?: boolean;
  isBuilderStock?: boolean;
  saleSourceType?: CommercialSaleSourceType;
  saleInventoryType?: CommercialSaleInventoryType;
  constructionStatus?: PropertyConstructionStatus;
  occupancyStatus?: PropertyOccupancyStatus;
  reraRegistrationNo?: string;
  reraPossessionDate?: string;
  constructionMilestone?: string;
  paymentPlan?: string;
  requiresSuperAdminReview?: boolean;
  superAdminReviewReason?: string;
}

export type CrmClientType = 'Direct Client' | 'Broker / CP' | 'Owner';

export type CrmStage =
  | 'New'
  | 'Contacted'
  | 'Exploring Market'
  | 'Details Shared'
  | 'Site Visit Pending'
  | 'Site Visit Done'
  | 'Negotiation'
  | 'Closed Won'
  | 'Closed Lost';

export interface CrmActivity {
  id: string;
  timestamp: string;
  type: 'Call' | 'WhatsApp' | 'Site Visit' | 'Note' | 'Stage Change' | 'Shortlist Shared';
  summary: string;
  actor: string;
}

export interface CrmLead {
  id: string;
  name: string;
  phone: string;
  clientType: CrmClientType;
  segment: 'Commercial' | 'Residential';
  requirement: string;
  propertyType: string;
  transaction: 'Lease' | 'Sale' | 'Pre-Leased';
  location: string;
  budget: string;
  budgetNumeric?: number;
  carpetSqFt?: number;
  status: CrmStage;
  nextFollowUp: string;
  notes: string;
  assignedTo: string;
  source: string;
  priority: 'High' | 'Medium' | 'Low';
  verificationNote?: string;
  createdAt: string;
  shortlistedPropertyIds: string[];
  activities: CrmActivity[];
}

export type CrmDealStage =
  | 'LOI / Token'
  | 'Draft Agreement'
  | 'Registration'
  | 'Brokerage Billed'
  | 'Commission Collected'
  | 'Closed Won'
  | 'Closed Lost';

export interface CrmBrokeragePayment {
  id: string;
  receivedAt: string; // ISO calendar date, based on recorded receipt
  amount: number; // INR, inclusive of applicable recorded tax when applicable
  reference: string;
  recordedBy: string;
  side?: 'Owner' | 'Client';
}

export type BrokerageCommissionModel = 'STANDARD' | 'JOINT_50_50' | 'CONNECTOR_FLEX';

export interface ConnectorCommissionTerms {
  agreedTlcPercent: number;
  collectionMode: 'INDIVIDUAL_BROKER' | 'TLC_CENTRALIZED';
  listingBrokerBrokerageInr: number;
  cooperatingBrokerBrokerageInr: number;
  listingBrokerCollected?: boolean;
  cooperatingBrokerCollected?: boolean;
}

export interface ConnectorCommissionSummary extends ConnectorCommissionTerms {
  listingBrokerReceivableInr: number;
  cooperatingBrokerReceivableInr: number;
  totalTlcReceivableInr: number;
  settlementWindowWorkingDays: number;
  listingBrokerDue: boolean;
  cooperatingBrokerDue: boolean;
}

export interface CrmDealItem {
  id: string;
  leadId?: string;
  clientName: string;
  propertyId?: string;
  propertyCode: string;
  projectName: string;
  location: string;
  transaction: 'Lease' | 'Sale';
  dealValue: number; // monthly rent or outright sale price
  brokerageAmount: number;
  gstIncluded: boolean;
  commissionModel?: BrokerageCommissionModel;
  connectorTerms?: ConnectorCommissionTerms;
  connectorSplit?: ConnectorCommissionSummary;
  /** Reconciled receipts only: stage changes never imply money received. */
  payments?: CrmBrokeragePayment[];
  stage: CrmDealStage;
  expectedCloseDate: string;
  ownerName: string;
  assignedTo: string;
  notes: string;
  updatedAt: string;
}

export interface CrmCallRecord {
  id: string;
  callerName: string;
  phone: string;
  direction: 'Incoming' | 'Outgoing' | 'Missed';
  timestamp: string;
  durationSec: number;
  status: 'Unlogged' | 'Logged' | 'Ignored';
  linkedType?: 'Client Lead' | 'Property Owner' | 'Broker' | 'Tenant' | 'Developer POC' | 'Ops / Vendor';
  linkedId?: string;
  linkedLabel?: string;
  notes: string;
  followUpDate?: string;
}

export interface DirectoryProject {
  id: string;
  officialName: string;
  alternateName?: string;
  developerId: string;
  developerName: string;
  division: 'Commercial' | 'Residential';
  category: string;
  subcategory: string;
  zone: string;
  locality: string;
  sublocality?: string;
  reraNumber: string;
  verificationStatus: 'Developer Verified' | 'Portal Listed' | 'Needs Review';
  constructionStatus: 'Completed' | 'Ready to Move' | 'Under Construction' | 'New Launch';
  expectedPossession: string;
  totalFloors?: number;
  totalUnits?: number;
  areaRange: string;
  priceRange: string;
  configurationsSummary: string;
  officialUrl?: string;
  floorPlateDetails?: string;
  parkingRatioDetails?: string;
  visitorParkingDetails?: string;
  powerBackupDetails?: string;
  waterStpDetails?: string;
  liftDetails?: string;
  hvacDetails?: string;
  developerStockStatus?: string;
  builderPocName?: string;
  builderPocPhone?: string;
  towers?: string[];
  coverImageUrl?: string;
  canonicalSlug?: string;
  publicationState?: string;
  archiveReason?: string;
  returnReason?: string;
  provenance?: string;
  identityLocked?: boolean;
  completenessScore?: number;
  completenessTier?: 'Incomplete' | 'Basic' | 'Complete' | 'Rich';
  mergedIntoProjectId?: string;
  amenities?: string[];
  dataQualityFlagged?: boolean;
  dataQualityIssueType?: string;
  dataQualityNote?: string;
  dataQualityFlaggedBy?: string;
  dataQualityFlaggedAt?: string;
  updatedAt?: string;
  submittedById?: string;
  authorizedAccountIds?: string[];
  overviewDescription?: string;
  city?: string;
  completeAddress?: string;
  pincode?: string;
  latitude?: number;
  longitude?: number;
  launchDate?: string;
  landAreaSqFt?: string;
  totalDevelopmentSqFt?: string;
  numberOfBuildings?: number;
  loadingPercent?: string;
  floorToFloorHeight?: string;
  fireSafetyDetails?: string;
  buildingGrade?: string;
  greenCertification?: string;
  mahareraApplicable?: 'Yes' | 'No' | 'Exempt' | '';
  mahareraValidityDate?: string;
  ocStatus?: string;
  ccStatus?: string;
  fireNocStatus?: string;
  complianceDocs?: Array<{ label: string; url: string }>;
  indicativeLeaseRate?: string;
  indicativeSaleRate?: string;
  maintenanceCharges?: string;
  camCharges?: string;
  pricingSource?: string;
  lastPricingVerifiedAt?: string;
  pendingDeveloperProposal?: {
    id: string;
    submittedById: string;
    submittedByName: string;
    submittedByEmail?: string;
    submittedAt: string;
    note: string;
    proposedChanges: Record<string, unknown>;
    status: 'Pending' | 'Applied' | 'Dismissed';
  } | null;
}

export interface DeveloperRepresentative {
  name: string;
  role: string;
  phone?: string;
  email?: string;
  publicDisplay?: boolean;
}

export interface DeveloperProfile {
  id: string;
  name: string;
  canonicalSlug?: string;
  group: string;
  specialization: string;
  hqCity: string;
  address: string;
  websiteUrl: string;
  logoUrl?: string;
  description?: string;
  verificationStatus: string;
  archiveStatus?: 'Active' | 'Archived';
  mergedIntoDeveloperId?: string;
  authorizedReps?: DeveloperRepresentative[];
  createdAt?: string;
  updatedAt?: string;
}

export interface PuneMicroMarket {
  id: string;
  name: string;
  region: 'East' | 'West' | 'North' | 'South' | 'Central';
  avgCommercialRentPsf: number;
  avgCommercialSalePsf: number;
  avgResidentialRentPsf: number;
  avgResidentialSalePsf: number;
  yieldRange: string;
  keyHubs: string[];
  growthDriver: string;
}

export interface MetroStation {
  id: string;
  name: string;
  line: 'Line 1 (Purple)' | 'Line 2 (Aqua)' | 'Interchange (Line 1 & 2)';
  status: 'Operational' | 'Under Construction';
}

export interface MoveInChecklist {
  agreementSigned: boolean;
  depositReceived: boolean;
  policeVerification: boolean;
  keysHandedOver: boolean;
  electricityMeterNoted: boolean;
}

export interface TenantRecord {
  id: string;
  tenantName: string;
  tenantPhone: string;
  companyName?: string;
  propertyCode: string;
  projectName: string;
  unitNumber: string;
  location: string;
  ownerName: string;
  ownerPhone: string;
  monthlyRent: number;
  securityDeposit: number;
  leaseStartDate: string;
  leaseEndDate: string;
  nextEscalationDate: string;
  escalationPercent: number;
  lockInEndDate: string;
  checklist: MoveInChecklist;
}

export interface TenantIssueRecord {
  id: string;
  tenantId: string;
  tenantName: string;
  propertyCode: string;
  projectName: string;
  category: 'Agreement' | 'Maintenance' | 'Parking' | 'Electricity' | 'Owner Message';
  priority: 'High' | 'Medium' | 'Low';
  status: 'Open' | 'Waiting on Owner' | 'Resolved';
  description: string;
  createdAt: string;
}

export interface BrokerVendorRecord {
  id: string;
  name: string;
  phone: string;
  type: 'Channel Partner' | 'Maintenance Vendor' | 'Legal / Registration';
  focusAreas: string[];
  company: string;
  notes: string;
  dealsClosed: number;
}

export interface DailyReportRecord {
  id: string;
  date: string; // YYYY-MM-DD
  type: 'POA' | 'EOD';
  employeeId: string;
  employeeName: string;
  role: UserRole;
  submittedAtIst: string;
  callsCount: number;
  leadsContacted: number;
  siteVisitsPlannedOrDone: number;
  propertiesAddedOrVerified: number;
  planOrSummary: string;
  blockers?: string;
  phoneLeakFlagged: boolean;
}

export interface EmployeeProfile {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  division: 'Commercial' | 'Residential' | 'All Businesses';
  pin: string;
  active: boolean;
}

export interface SmartFilterCriteria {
  query: string;
  portfolio: 'All' | 'Commercial' | 'Residential';
  verificationFilter: 'All Active' | 'Verified' | 'Pending' | 'Archive';
  tab: InventoryTab | 'All';
  locations: string[];
  includeNearby: boolean;
  minAreaSqFt: number | null;
  maxAreaSqFt: number | null;
  minBudget: number | null;
  maxBudget: number | null;
  tolerancePercent: number; // 0, 5, 10, 15, 25, 50, 100
  furnishing: FurnishingType | 'All';
  availability: AvailabilityStatus | 'All';
  areaBasis: AreaRateBasis;
  sortBy: 'Newest' | 'PriceLowHigh' | 'PriceHighLow' | 'AreaHighLow' | 'Completeness';
}

export type PrimaryRoleCategory = 'guest' | 'client' | 'broker' | 'owner' | 'admin';

export type EnquiryKind = 'Property Enquiry' | 'Site Visit' | 'Co-Brokerage';

export type EnquiryStatus = 'New' | 'Site Visit Scheduled' | 'In Progress' | 'Closed';

export const TLC_ENQUIRY_CONTACT_CONSENT_TEXT = 'I agree that TLC may use my contact details to respond to this enquiry or arrange my requested visit. This does not authorize unrelated marketing or sharing with developers.';
export const TLC_ENQUIRY_CONTACT_CONSENT_VERSION = 'tlc-enquiry-contact-v1';

export interface PropertyEnquiry {
  /** Server-only routing receipt; do not expose on client projections. */
  leadDelivery?: { version: 1; mode: 'TLC_FIRST' | 'FREE_PARTNER' | 'EXCLUSIVE_PARTNER'; recipient?: { accountId: string; role: 'Broker' | 'Developer' }; consentVersion?: 'tlc-enquiry-partner-v1'; consentAt?: string };
  retryFingerprint?: string;
  /** Optional on historical records; new submissions require affirmative consent. */
  contactConsent?: boolean;
  contactConsentAt?: string;
  contactConsentVersion?: string;
  id: string;
  kind: EnquiryKind;
  propertyId?: string;
  propertyCode?: string;
  projectId?: string;
  projectName: string;
  location: string;
  requesterId: string;
  requesterName: string;
  requesterPhone?: string;
  requesterEmail?: string;
  requesterRole: UserRole;
  requesterCompany?: string;
  ownerAccountId?: string;
  referringBrokerId?: string;
  referringBrokerName?: string;
  referringBrokerCompany?: string;
  referringBrokerRera?: string;
  submissionChannel?: 'Public Share Link' | 'Authenticated Portal';
  preferredDate?: string;
  preferredTime?: string;
  message: string;
  status: EnquiryStatus;
  createdAt: string;
  updatedAt: string;
  developerLeadTag?: {
    tagId: string;
    projectId: string;
    projectName: string;
    developerRepUserId?: string;
    repName: string;
    designation?: string;
    requirementSummary: string;
    taggedBy: string;
    taggedAt: string;
  };
}

export interface ReverificationRequest {
  id: string;
  propertyId: string;
  propertyCode: string;
  projectName: string;
  location: string;
  requestedById: string;
  requestedByName: string;
  requestedByRole: UserRole;
  requestedByCompany?: string;
  note?: string;
  status: 'Requested' | 'Completed';
  requestedAt: string;
  completedAt?: string;
  completedBy?: string;
}

export type BrokerSegment =
  | 'Commercial'
  | 'Residential'
  | 'Land'
  | 'Pre-Leased / Investment'
  | 'Industrial / Warehouse';

export type BrokerVerificationStatus =
  | 'Verified'
  | 'Pending Verification'
  | 'Unclaimed'
  | 'Suspended';

export type BrokerAccessStatus = 'Active' | 'Restricted' | 'Suspended';

export type BrokerDirectorySheet =
  | 'Commercial Brokers'
  | 'Residential Brokers'
  | 'Land & Multi-Segment';

export type BrokerDataSource =
  | 'Master Sheet Snapshot'
  | 'Master Sheet CSV Import'
  | 'Broker Registration'
  | 'Admin Added';

export type BrokerVerificationEvidenceType =
  | 'MahaRERA Certificate'
  | 'Visiting Card'
  | 'GST Registration'
  | 'Developer Empanelment';

export interface BrokerVerificationEvidence {
  evidenceType: BrokerVerificationEvidenceType;
  evidenceReference: string;
  gstNumber?: string;
  documentName?: string;
  documentUrl?: string;
  submittedAt: string;
}

export type BrokerMembershipTier = 'Free' | 'Basic' | 'Pro';

export interface BrokerCreditLedgerEntry {
  id: string;
  entryType: 'Grant' | 'Tier Allocation' | 'Adjustment' | 'Debit';
  deltaCredits: number;
  balanceAfter: number;
  reason: string;
  actorId: string;
  actorName: string;
  actorRole: UserRole;
  createdAt: string;
}

export interface BrokerMembershipRequest {
  requestedTier: Exclude<BrokerMembershipTier, 'Free'>;
  requestedByAccountId: string;
  requestedByName: string;
  note?: string;
  status: 'Pending Admin Approval' | 'Approved' | 'Rejected';
  requestedAt: string;
  reviewedAt?: string;
  reviewedBy?: string;
  reviewNote?: string;
}

export interface BrokerClaimRequest {
  accountId: string;
  requesterName: string;
  requesterPhone: string;
  requesterEmail?: string;
  company?: string;
  reraNumber?: string;
  gstNumber?: string;
  contactSharingEnabled?: boolean;
  note?: string;
  verificationEvidence?: BrokerVerificationEvidence;
  otpVerified: boolean;
  requestedAt: string;
}

export interface BrokerProfile {
  id: string;
  name: string;
  company: string;
  phone?: string;
  whatsappPhone?: string;
  email?: string;
  reraNumber?: string;
  gstNumber?: string;
  segments: BrokerSegment[];
  directorySheet: BrokerDirectorySheet;
  workingLocations: string[];
  specializations: string[];
  associatedProjects: string[];
  bio?: string;
  contactSharingEnabled: boolean;
  verificationStatus: BrokerVerificationStatus;
  accessStatus: BrokerAccessStatus;
  claimedByAccountId?: string;
  claimStatus: 'None' | 'Pending Review' | 'Approved' | 'Rejected';
  claimRequest?: BrokerClaimRequest;
  claimRejectionReason?: string;
  verificationEvidence?: BrokerVerificationEvidence;
  membershipTier?: BrokerMembershipTier;
  contactCreditsBalance?: number;
  membershipRequest?: BrokerMembershipRequest;
  creditLedger?: BrokerCreditLedgerEntry[];
  dataSource: BrokerDataSource;
  sourceRef?: string;
  betaPriorityTier?: 'P1 - Commercial & Hybrid' | 'P2 - Residential' | 'P3 - Enrichment Queue';
  createdAt: string;
  updatedAt: string;
  verifiedAt?: string;
  verifiedBy?: string;
}

export interface BrokerRequirement {
  id: string;
  requirementCode: string;
  title: string;
  segment: BrokerSegment;
  transactionType: 'Lease' | 'Sale' | 'Pre-Leased';
  propertyType: string;
  locations: string[];
  preferredProjects: string[];
  minAreaSqFt: number | null;
  maxAreaSqFt: number | null;
  budgetMin: number | null;
  budgetMax: number | null;
  furnishingPreference?: string;
  possessionTimeline?: string;
  publicBrief: string;
  postedByBrokerId?: string;
  postedByAccountId: string;
  postedByName: string;
  postedByCompany?: string;
  contactSharingAllowed: boolean;
  contactPhone?: string;
  status: 'Active' | 'Fulfilled' | 'Closed';
  dataSource: 'Broker Posted' | 'Master Sheet Snapshot';
  createdAt: string;
  updatedAt: string;
}

export type AppRoute =
  | 'role-dashboard'
  | 'dashboard'
  | 'explore'
  | 'property-detail'
  | 'project-detail'
  | 'reverification'
  | 'upload'
  | 'my-listings'
  | 'tlc-connect'
  | 'enquiries'
  | 'projects'
  | 'project-admin'
  | 'calls'
  | 'crm'
  | 'pipeline'
  | 'matcher'
  | 'shorts'
  | 'flex'
  | 'services'
  | 'compare'
  | 'saved'
  | 'tenants'
  | 'pune-intel'
  | 'brokerage-calc'
  | 'daily-ops'
  | 'share-intake'
  | 'settings';

export type CpCommissionType = 'SALE_PERCENT' | 'LEASE_MONTHS' | 'HYBRID';
export type CpOfferStatus = 'Active' | 'Paused' | 'Archived';
export type CpEmpanelmentStatus = 'Pending' | 'Approved' | 'Rejected' | 'Suspended';
export type ClientRegistrationPhoneMode = 'MASKED_LAST4' | 'FULL_ON_VISIT_CONFIRM';

export interface DeveloperReadinessSummary {
  profileCompletenessPct: number;
  projectCompletenessPct: number;
  overallCompletenessPct: number;
  thresholdPct: number;
  unlimitedEligibleDiscovery: boolean;
  contactAccessTier: 'UNLIMITED_ELIGIBLE' | 'PROGRESSIVE_GATED';
  paidServicesEnabled: false;
  missingProfileFields: string[];
  projectChecks: Array<{
    projectId: string;
    projectName: string;
    completenessPct: number;
    missingFields: string[];
    hasPoc: boolean;
  }>;
  reconfirmations: Array<{
    projectId: string;
    projectName: string;
    stockStatus: string;
    lastReconfirmedAt: string | null;
    nextDueAt: string | null;
    daysSinceReconfirmation: number | null;
    reconfirmationDue: boolean;
  }>;
  reconfirmationCycleDays: number;
  dueReconfirmationCount: number;
}

export interface DeveloperClientRegistrationTerms {
  projectId: string;
  projectName: string;
  revision: number;
  protectionWindowDays: number;
  registrationLeadNoticeHours: number;
  requireJointSiteVisit: boolean;
  clientPhoneMode: ClientRegistrationPhoneMode;
  termsSummary: string;
  updatedBy: string;
  updatedAt: string;
}

export interface DeveloperCpBrokerageOffer {
  id: string;
  projectId: string;
  projectName: string;
  developerId: string;
  commissionType: CpCommissionType;
  commissionValue: number;
  paymentTerms: string;
  notes: string;
  status: CpOfferStatus;
  createdAt: string;
  updatedAt: string;
  registrationTerms?: DeveloperClientRegistrationTerms | null;
}

export interface DeveloperCpEmpanelment {
  id: string;
  projectId: string;
  projectName: string;
  brokerUserId: string;
  brokerProfileId?: string;
  brokerName: string;
  brokerCompany: string;
  brokerRera: string;
  proposedTeamSize?: number;
  note: string;
  status: CpEmpanelmentStatus;
  decisionReason?: string;
  decidedBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SourcingManagerDiscoveryItem {
  projectId: string;
  projectName: string;
  locality: string;
  soldOutTlcRouting: boolean;
  routedTo: string | null;
  sourcingManagers: Array<{ id: string; name: string; role: string; phone: string; email?: string }>;
}

export type DeveloperBrokerExportPackageCode =
  | 'VERIFIED_CP_ROSTER_EXPORT'
  | 'LOCALITY_CP_SHORTLIST_EXPORT';

export type DeveloperBrokerExportStatus =
  | 'Pending Super Admin Approval'
  | 'Approved (Awaiting Paid Activation)'
  | 'Rejected';

export interface DeveloperBrokerExportPackage {
  code: DeveloperBrokerExportPackageCode;
  label: string;
  description: string;
  priceInr: null;
  pricingStatus: string;
  paidExportEnabled: false;
  requiresSuperAdminApproval: true;
}

export interface DeveloperBrokerExportRequest {
  id: string;
  developerUserId: string;
  developerName: string;
  developerCompany: string;
  packageCode: DeveloperBrokerExportPackageCode;
  targetLocalities: string[];
  segments: string[];
  businessPurpose: string;
  readinessPctAtRequest: number;
  status: DeveloperBrokerExportStatus;
  paidExportEnabled: false;
  decisionReason?: string;
  decidedBy?: string;
  createdAt: string;
  updatedAt: string;
}
