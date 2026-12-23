export type ServiceCategory =
  | 'Fit-Out & Interiors'
  | 'Architecture & Turnkey Design'
  | 'Legal & Due Diligence'
  | 'Facility Management'
  | 'IT & Networking'
  | 'MEP & HVAC'
  | 'Security & Surveillance'
  | 'Relocation & Movers'
  | 'Furniture & Office Equipment'
  | 'Signage & Branding'
  | 'Commercial Property Maintenance';

export interface ServiceTrack {
  readonly id: string;
  readonly category: ServiceCategory;
  readonly title: string;
  readonly description: string;
  readonly deliverables: readonly string[];
}

export const SERVICE_TRACKS: readonly ServiceTrack[] = Object.freeze([
  {
    id: 'track-fitout',
    category: 'Fit-Out & Interiors',
    title: 'Turnkey Commercial Fit-Out & Interiors',
    description: 'Warm-shell to plug-and-play office interiors, acoustic cabins, and ergonomic workstations.',
    deliverables: ['3D Space Planning', 'Modular Workstations', 'Acoustic Pods', 'Fire & Safety NOC'],
  },
  {
    id: 'track-architecture',
    category: 'Architecture & Turnkey Design',
    title: 'Commercial Architecture & Workplace Design',
    description: 'Test-fit layouts, seating optimization, facade design, and statutory floor plan coordination.',
    deliverables: ['Test-Fit Floor Plans', 'BOQ Estimation', 'Material Moodboards', 'Approval Drawings'],
  },
  {
    id: 'track-legal',
    category: 'Legal & Due Diligence',
    title: 'Commercial Lease Legal & Due Diligence',
    description: 'Leave & License drafting, title due diligence, RERA checks, and stamp duty registration.',
    deliverables: ['Title Search Report', 'Lease Redlining', 'Stamp Duty & Registration', 'Lock-in Audit'],
  },
  {
    id: 'track-fm',
    category: 'Facility Management',
    title: 'Integrated Facility Management',
    description: 'Daily housekeeping, security staffing, pantry management, and preventive building maintenance.',
    deliverables: ['Trained Housekeeping', '24/7 Security', 'Pantry & Consumables', 'Vendor AMC Tracking'],
  },
  {
    id: 'track-it',
    category: 'IT & Networking',
    title: 'Enterprise IT, Fiber & Access Control',
    description: 'Structured Cat6A cabling, dual-ISP failover, enterprise Wi-Fi, biometric access, and CCTV.',
    deliverables: ['Server Rack Setup', 'Dual-ISP Failover', 'Biometric Access', 'CCTV & NVR'],
  },
  {
    id: 'track-mep',
    category: 'MEP & HVAC',
    title: 'MEP, HVAC & Electrical Load Enhancement',
    description: 'VRV/VRF air conditioning, electrical paneling, DG backup integration, and energy audits.',
    deliverables: ['VRV/VRF Installation', 'Electrical Paneling', 'UPS & DG Sync', 'IAQ Filtration'],
  },
  {
    id: 'track-security',
    category: 'Security & Surveillance',
    title: 'Commercial Security & Access Systems',
    description: 'Turnstiles, visitor management, IP surveillance, boom barriers, and night-shift guarding.',
    deliverables: ['Access Turnstiles', 'Visitor Desk Setup', 'CCTV Coverage Plan', 'Guarding Deployment'],
  },
  {
    id: 'track-move',
    category: 'Relocation & Movers',
    title: 'Zero-Downtime Corporate Relocation',
    description: 'Weekend office shifting with IT asset crating, insured transit, and desk re-assembly.',
    deliverables: ['IT Asset Crating', 'Transit Insurance', 'Weekend Execution', 'Furniture Re-assembly'],
  },
  {
    id: 'track-furniture',
    category: 'Furniture & Office Equipment',
    title: 'Commercial Furniture & Office Equipment',
    description: 'Request proposals for office furniture, storage, and workplace equipment.',
    deliverables: ['Workstation Requirements', 'Seating Options', 'Storage Planning', 'Equipment Quotation'],
  },
  {
    id: 'track-signage',
    category: 'Signage & Branding',
    title: 'Retail & Office Signage & Wayfinding',
    description: 'Illuminated fascia boards, lobby branding, directional signage, and society-compliant mounts.',
    deliverables: ['Facade Mockups', 'Wayfinding System', 'LED Fabrication', 'Site Installation'],
  },
  {
    id: 'track-maintenance',
    category: 'Commercial Property Maintenance',
    title: 'Commercial Property Maintenance',
    description: 'Request scoped proposals for preventive and corrective maintenance of commercial premises.',
    deliverables: ['Site Assessment', 'Preventive Maintenance', 'Repair Scope', 'AMC Quotation'],
  },
]);

export const SERVICE_CATEGORIES: readonly ('All' | ServiceCategory)[] = Object.freeze([
  'All',
  'Fit-Out & Interiors',
  'Architecture & Turnkey Design',
  'Legal & Due Diligence',
  'Facility Management',
  'IT & Networking',
  'MEP & HVAC',
  'Security & Surveillance',
  'Relocation & Movers',
  'Furniture & Office Equipment',
  'Signage & Branding',
  'Commercial Property Maintenance',
]);

export const FLEX_DESK_TARGET_ID = 'flex-desk-request';
export const FLEX_DESK_CODE = 'TLC-FLEX';
export const SERVICE_DESK_CODE = 'TLC-SERVICE';

const SERVICE_BY_ID = new Map(SERVICE_TRACKS.map((track) => [track.id, track]));
const ALLOWED_DESK_LOCATIONS = new Set(['Pune', 'Mumbai', 'Pune / Mumbai']);

export interface ResolvedDeskEnquiryTarget {
  propertyId: string;
  propertyCode: string;
  projectName: string;
  location: string;
}

/**
 * Server-authoritative allowlist for TLC Flex Desk and Commercial Services enquiries.
 * Rejects arbitrary IDs and prevents client-supplied target names from entering CRM records.
 */
export function resolveDeskEnquiryTarget(
  propertyId: unknown,
  propertyCode: unknown,
  location: unknown
): ResolvedDeskEnquiryTarget | null {
  const id = typeof propertyId === 'string' ? propertyId.trim() : '';
  const code = typeof propertyCode === 'string' ? propertyCode.trim().toUpperCase() : '';
  const cleanLocation =
    typeof location === 'string' && ALLOWED_DESK_LOCATIONS.has(location.trim())
      ? location.trim()
      : 'Pune / Mumbai';

  if (id === FLEX_DESK_TARGET_ID && (!code || code === FLEX_DESK_CODE)) {
    return {
      propertyId: FLEX_DESK_TARGET_ID,
      propertyCode: FLEX_DESK_CODE,
      projectName: 'TLC Flex & Managed Office Desk',
      location: cleanLocation,
    };
  }

  const track = SERVICE_BY_ID.get(id);
  if (track && (!code || code === SERVICE_DESK_CODE)) {
    return {
      propertyId: track.id,
      propertyCode: SERVICE_DESK_CODE,
      projectName: `Service Quote: ${track.title}`,
      location: cleanLocation,
    };
  }

  return null;
}
