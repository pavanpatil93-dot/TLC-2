export type OwnerListingRole = 'owner' | 'developer' | 'authorized_rep';
export type OwnerListingTransaction = 'lease' | 'sale' | 'pre_leased';
export type OwnerListingAssetType = 'office' | 'retail' | 'showroom' | 'warehouse' | 'coworking';

export interface OwnerListingSubmissionInput {
  ownerRole: OwnerListingRole;
  transactionType: OwnerListingTransaction;
  assetType: OwnerListingAssetType;
  locality: string;
  projectOrBuildingName: string;
  carpetAreaSqft: number | string;
  expectedPriceOrRentInr: number | string;
  furnishing: string;
  contactName: string;
  contactPhone: string;
}

export interface ValidatedOwnerListingSubmission {
  ownerRole: OwnerListingRole;
  transactionType: OwnerListingTransaction;
  assetType: OwnerListingAssetType;
  locality: string;
  projectOrBuildingName: string;
  carpetAreaSqft: number;
  expectedPriceOrRentInr: number;
  effectivePsf: number;
  furnishing: string;
  contactName: string;
  contactPhone: string;
}

export const OWNER_LISTING_LOCALITY_OPTIONS = [
  'Kharadi',
  'Baner',
  'Balewadi',
  'Viman Nagar',
  'Hinjewadi',
  'Magarpatta',
  'Kalyani Nagar',
  'Koregaon Park',
  'Wakad',
  'Yerwada',
  'Hadapsar',
  'Shivajinagar',
  'Aundh',
  'Mundhwa',
  'Pimpri',
  'Chinchwad',
  'Wagholi',
  'Chakan',
] as const;

const LOCALITY_ALIAS_MAP: Record<string, string> = {
  hinjawadi: 'Hinjewadi',
  'hinjewadi phase 1': 'Hinjewadi',
  'hinjewadi phase 2': 'Hinjewadi',
  'hinjewadi phase 3': 'Hinjewadi',
  'hinjawadi phase 1': 'Hinjewadi',
  'viman-nagar': 'Viman Nagar',
  vimannagar: 'Viman Nagar',
  'koregaon-park': 'Koregaon Park',
  kp: 'Koregaon Park',
  'kalyani-nagar': 'Kalyani Nagar',
  kn: 'Kalyani Nagar',
  'sb road': 'Senapati Bapat Road',
  'senapati bapat rd': 'Senapati Bapat Road',
  'magarpatta city': 'Magarpatta',
  'eon kharadi': 'Kharadi',
  'balewadi high street': 'Balewadi',
  bhs: 'Balewadi',
  pcmc: 'Pimpri',
};

const VALID_ROLES: OwnerListingRole[] = ['owner', 'developer', 'authorized_rep'];
const VALID_TRANSACTIONS: OwnerListingTransaction[] = ['lease', 'sale', 'pre_leased'];
const VALID_ASSETS: OwnerListingAssetType[] = ['office', 'retail', 'showroom', 'warehouse', 'coworking'];

export function normalizeOwnerListingLocality(raw: string): string {
  const cleaned = String(raw || '').trim().replace(/\s+/g, ' ');
  if (!cleaned) return '';
  const lower = cleaned.toLowerCase();
  if (LOCALITY_ALIAS_MAP[lower]) {
    return LOCALITY_ALIAS_MAP[lower];
  }
  const exactHub = OWNER_LISTING_LOCALITY_OPTIONS.find((loc) => loc.toLowerCase() === lower);
  if (exactHub) return exactHub;
  return cleaned
    .split(' ')
    .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : ''))
    .join(' ');
}

export function normalizeOwnerIndianMobile(raw: unknown): string {
  const digits = String(raw || '').replace(/\D/g, '');
  const ten = digits.length >= 10 ? digits.slice(-10) : digits;
  return /^[6-9]\d{9}$/.test(ten) ? ten : '';
}

export function mapCarpetAreaToBand(areaSqft: number): string {
  if (areaSqft < 500) return '< 500';
  if (areaSqft <= 1500) return '500–1,500';
  if (areaSqft <= 5000) return '1,500–5,000';
  return '5,000+ sq.ft';
}

export function mapFurnishingToLeadFitOut(furnishing: string): 'Bare Shell' | 'Warm Shell' | 'Furnished' {
  const lower = String(furnishing || '').toLowerCase();
  if (lower.includes('furnish') || lower.includes('plug')) return 'Furnished';
  if (lower.includes('bare')) return 'Bare Shell';
  return 'Warm Shell';
}

export function mapTransactionToRequirementType(tx: OwnerListingTransaction): 'Lease' | 'Buy' | 'Pre-Leased' {
  if (tx === 'sale') return 'Buy';
  if (tx === 'pre_leased') return 'Pre-Leased';
  return 'Lease';
}

export function validateOwnerListingSubmission(
  payload: Partial<OwnerListingSubmissionInput>
): { ok: true; data: ValidatedOwnerListingSubmission } | { ok: false; message: string } {
  const ownerRole = payload.ownerRole as OwnerListingRole;
  if (!VALID_ROLES.includes(ownerRole)) {
    return { ok: false, message: 'Select whether you are the Property Owner, Developer, or Authorized Rep.' };
  }

  const transactionType = payload.transactionType as OwnerListingTransaction;
  if (!VALID_TRANSACTIONS.includes(transactionType)) {
    return { ok: false, message: 'Select a valid transaction type (Lease, Sell, or Pre-Leased).' };
  }

  const assetType = payload.assetType as OwnerListingAssetType;
  if (!VALID_ASSETS.includes(assetType)) {
    return { ok: false, message: 'Select a valid commercial asset type.' };
  }

  const locality = normalizeOwnerListingLocality(String(payload.locality || ''));
  if (locality.length < 2) {
    return { ok: false, message: 'Enter or select a Pune commercial locality.' };
  }

  const projectOrBuildingName = String(payload.projectOrBuildingName || '').trim().slice(0, 120);
  if (projectOrBuildingName.length < 2) {
    return { ok: false, message: 'Enter the building or project name.' };
  }

  const carpetAreaSqft = Number(payload.carpetAreaSqft);
  if (!Number.isFinite(carpetAreaSqft) || carpetAreaSqft <= 0) {
    return { ok: false, message: 'Enter a valid positive carpet area in sq.ft.' };
  }

  const expectedPriceOrRentInr = Number(payload.expectedPriceOrRentInr);
  if (!Number.isFinite(expectedPriceOrRentInr) || expectedPriceOrRentInr <= 0) {
    return { ok: false, message: 'Enter a valid positive expected rent or sale price.' };
  }

  const furnishing = String(payload.furnishing || 'Warm Shell').trim().slice(0, 60) || 'Warm Shell';
  const contactName = String(payload.contactName || '').trim().slice(0, 80);
  if (contactName.length < 2) {
    return { ok: false, message: 'Enter your full name (at least 2 characters).' };
  }

  const contactPhone = normalizeOwnerIndianMobile(payload.contactPhone);
  if (!contactPhone) {
    return { ok: false, message: 'Enter a valid 10-digit Indian mobile number.' };
  }

  const effectivePsf = Math.round(expectedPriceOrRentInr / carpetAreaSqft);

  return {
    ok: true,
    data: {
      ownerRole,
      transactionType,
      assetType,
      locality,
      projectOrBuildingName,
      carpetAreaSqft: Math.round(carpetAreaSqft),
      expectedPriceOrRentInr: Math.round(expectedPriceOrRentInr),
      effectivePsf,
      furnishing,
      contactName,
      contactPhone,
    },
  };
}

const ROLE_LABELS: Record<OwnerListingRole, string> = {
  owner: 'Property Owner',
  developer: 'Developer',
  authorized_rep: 'Authorized Rep',
};

const TX_LABELS: Record<OwnerListingTransaction, string> = {
  lease: 'For Lease',
  sale: 'For Sale',
  pre_leased: 'Pre-Leased Investment',
};

const ASSET_LABELS: Record<OwnerListingAssetType, string> = {
  office: 'Commercial Office',
  retail: 'Retail / Shop',
  showroom: 'Showroom',
  warehouse: 'Warehouse / Industrial',
  coworking: 'Coworking / Managed',
};

function formatInrCompact(amount: number): string {
  if (amount >= 10000000) return `₹${(amount / 10000000).toFixed(2)} Cr`;
  if (amount >= 100000) return `₹${(amount / 100000).toFixed(2)} L`;
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}

export function buildOwnerListingWhatsAppHandoff(
  payload: ValidatedOwnerListingSubmission,
  options?: { tlcTag?: string; whatsappNumber?: string }
): string {
  const digits = (options?.whatsappNumber || '919766080099').replace(/\D/g, '') || '919766080099';
  const rateSuffix = payload.transactionType === 'lease' ? '/mo' : '';
  const psfSuffix = payload.transactionType === 'lease' ? '/sq.ft/mo' : '/sq.ft';
  const lines = [
    `Hi TLC Team, I have submitted my commercial property${options?.tlcTag ? ` (${options.tlcTag})` : ''}. Sharing photos / brochure here:`,
    ``,
    `Role: ${ROLE_LABELS[payload.ownerRole]}`,
    `Listing: ${ASSET_LABELS[payload.assetType]} · ${TX_LABELS[payload.transactionType]}`,
    `Building: ${payload.projectOrBuildingName}, ${payload.locality}, Pune`,
    `Carpet Area: ${payload.carpetAreaSqft.toLocaleString('en-IN')} sq.ft`,
    `Expected: ${formatInrCompact(payload.expectedPriceOrRentInr)}${rateSuffix} (~₹${payload.effectivePsf.toLocaleString('en-IN')}${psfSuffix})`,
    `Condition: ${payload.furnishing}`,
    `Contact: ${payload.contactName}`,
    ``,
    `Please keep my contact details & exact unit number strictly inside the TLC Vault.`,
  ];
  return `https://wa.me/${digits}?text=${encodeURIComponent(lines.join('\n'))}`;
}
