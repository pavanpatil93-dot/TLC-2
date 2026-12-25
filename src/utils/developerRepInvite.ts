export const DEVELOPER_REP_ROLE = 'developer_rep' as const;

export const DEVELOPER_REP_DESIGNATIONS = [
  'Sourcing Manager',
  'Leasing Manager',
  'Sales Person',
] as const;

export type DeveloperRepDesignation = (typeof DEVELOPER_REP_DESIGNATIONS)[number];

export interface DeveloperProjectInvite {
  id: string;
  token: string;
  projectId: string;
  roleLabel: DeveloperRepDesignation | string;
  expiresAt: string;
  usedAt?: string | null;
  createdBy: string;
}

export interface DeveloperRepContact {
  name: string;
  designation: string;
  mobile: string;
}

export function buildDeveloperRepInvitePath(token: string): string {
  return `/invite/developer/${encodeURIComponent(token.trim())}`;
}

export function parseDeveloperRepInvitePath(pathname: string): { token: string } | null {
  const m = (pathname || '').trim().match(/^\/invite\/developer\/([^/?#]+)\/?$/i);
  if (!m || !m[1]) return null;
  try {
    const token = decodeURIComponent(m[1]).trim();
    return token ? { token } : null;
  } catch {
    return null;
  }
}

export function buildDeveloperRepInviteWhatsAppMessage(params: {
  projectName: string;
  inviteUrl: string;
  designation?: string;
  repName?: string;
  locality?: string;
}): string {
  const greeting = params.repName?.trim() ? `Hi ${params.repName.trim()},` : 'Hi,';
  const locText = params.locality?.trim() ? ` (${params.locality.trim()})` : '';
  const roleText = params.designation?.trim() ? ` as ${params.designation.trim()}` : '';
  return [
    `${greeting} welcome to *The Leasing Company (TLC)* — Pune's free-for-everyone, commercial-only real estate ecosystem.`,
    `You're invited to manage *${params.projectName}*${locText}${roleText} directly on our portal using your personal 7-day link:`,
    params.inviteUrl,
    [
      'What your team unlocks on TLC:',
      '• Live Leasing & Sales Inventory for verified CPs',
      '• *TLC Connect* — segment-sorted commercial Channel Partners',
      '• *TLC Shorts* — vertical video showcase for your project',
      '• *Market Intelligence & Project Compare* across Pune',
      '• Curated Direct Clients routed via TLC',
    ].join('\n'),
    'No listing fees — built exclusively for Pune commercial real estate. Looking forward to partnering with you!\n— Pawan S. Thorat Patil',
  ].join('\n\n');
}

export function buildDeveloperRepInviteWhatsAppUrl(params: {
  projectName: string;
  inviteUrl: string;
  designation?: string;
  repName?: string;
  locality?: string;
  phone?: string;
}): string {
  const text = buildDeveloperRepInviteWhatsAppMessage({
    projectName: params.projectName,
    inviteUrl: params.inviteUrl,
    designation: params.designation,
    repName: params.repName,
    locality: params.locality,
  });
  const digits = (params.phone || '').replace(/\D/g, '');
  const base = digits ? `https://wa.me/${digits}` : 'https://wa.me/';
  return `${base}?text=${encodeURIComponent(text)}`;
}

/**
 * Single-use 7-day invite token validation.
 * Returns true ONLY if unused and not expired.
 */
export function isDeveloperInviteValid(
  invite: Pick<DeveloperProjectInvite, 'usedAt' | 'expiresAt'> | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!invite) return false;
  if (invite.usedAt) return false;
  const expiresMs = Date.parse(invite.expiresAt);
  if (!Number.isFinite(expiresMs)) return false;
  return expiresMs > nowMs;
}

/**
 * Scoped project edit permission for developer_rep:
 * - Can ONLY edit assigned project(s) and add/edit properties inside them.
 * - Cannot edit unassigned projects.
 */
export function canDeveloperRepEditProject(
  role: string | null | undefined,
  assignedProjectIds: readonly string[],
  targetProjectId: string
): boolean {
  if (role !== DEVELOPER_REP_ROLE) return false;
  if (!targetProjectId) return false;
  return assignedProjectIds.includes(targetProjectId);
}

/**
 * developer_rep is strictly blocked from deleting projects, changing canonical
 * SEO slugs, or viewing other brokers'/owners' private contacts or WA-dump source CP data.
 */
export const DEVELOPER_REP_RESTRICTIONS = {
  canDeleteProject: false,
  canChangeCanonicalSeoSlug: false,
  canViewOtherBrokersOrOwnersPii: false,
  canViewWaDumpSourceCp: false,
  instantPublishBadge: 'Developer Direct',
} as const;

/**
 * Role-based contact visibility:
 * - Public / Client / anonymous: NEVER expose developer rep phone/contact (returns null).
 * - Registered Broker / Admin / Super Admin: can see name, designation, and direct mobile.
 */
export function getDeveloperContactForViewer(
  viewerRole: string | null | undefined,
  rep: DeveloperRepContact | null | undefined
): DeveloperRepContact | null {
  if (!rep) return null;
  const role = (viewerRole || '').trim().toLowerCase();
  const allowed =
    role === 'broker' ||
    role === 'registered_broker' ||
    role === 'admin' ||
    role === 'super_admin' ||
    role === 'superadmin' ||
    role === 'staff';
  if (!allowed) return null;
  return {
    name: rep.name,
    designation: rep.designation,
    mobile: rep.mobile,
  };
}

export function generateLeadTagId(seed?: number): string {
  const num =
    seed != null && Number.isFinite(seed)
      ? Math.abs(Math.floor(seed)) % 10000
      : Math.floor(1000 + Math.random() * 9000);
  return `TLC-TAG-${String(num).padStart(4, '0')}`;
}

export function formatIstTimestamp(date: Date = new Date()): string {
  return date.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export function buildLeadTagWhatsAppMessage(params: {
  tagId: string;
  projectName: string;
  clientName: string;
  requirementSummary: string;
  istTimestamp: string;
}): string {
  return `[TLC OFFICIAL LEAD TAG] | Tag ID: ${params.tagId} | Project: ${params.projectName} | Client: ${params.clientName} | Req: ${params.requirementSummary} | Channel Partner: The Leasing Company (RERA Registered) | Date/Time: ${params.istTimestamp} — Please confirm lead registration.`;
}

export function buildLeadTagWhatsAppUrl(params: {
  phone: string;
  tagId: string;
  projectName: string;
  clientName: string;
  requirementSummary: string;
  istTimestamp?: string;
}): string {
  const digits = params.phone.replace(/\D/g, '');
  const message = buildLeadTagWhatsAppMessage({
    tagId: params.tagId,
    projectName: params.projectName,
    clientName: params.clientName,
    requirementSummary: params.requirementSummary,
    istTimestamp: params.istTimestamp || formatIstTimestamp(),
  });
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

// ============================================================================
// 4-TAB PROJECT EDIT DRAWER & + ADD UNIT INHERITANCE HELPERS
// ============================================================================

export const PUNE_ZONES = [
  'East Pune',
  'West Pune',
  'North Pune',
  'South Pune',
  'Central Pune',
  'PCMC',
] as const;

export type PuneZone = (typeof PUNE_ZONES)[number];

export function inferPuneZoneFromLocality(locality?: string | null): PuneZone | '' {
  const low = (locality || '').trim().toLowerCase();
  if (!low) return '';
  if (
    /wakad|hinjawadi|hinjewadi|pimpri|chinchwad|bhosari|ravet|pimple|tathawade|punawale|chakan|talawade|nigdi|akurdi|kalewadi/.test(
      low
    )
  ) {
    return 'PCMC';
  }
  if (
    /kharadi|viman\s*nagar|mundhwa|hadapsar|koregaon\s*park|kalyani\s*nagar|magarpatta|wagholi|yerwada|nagar\s*road|wadgaon\s*sheri|keshav\s*nagar|fursungi/.test(
      low
    )
  ) {
    return 'East Pune';
  }
  if (
    /baner|balewadi|aundh|bavdhan|pashan|kothrud|karve\s*nagar|sus|warje|pirangut|mahalunge|erandwane/.test(
      low
    )
  ) {
    return 'West Pune';
  }
  if (
    /shivajinagar|shivaji\s*nagar|deccan|camp|bund\s*garden|boat\s*club|senapati\s*bapat|sb\s*road|model\s*colony|fc\s*road|jm\s*road|sadashiv|swargate|mg\s*road|pune\s*station/.test(
      low
    )
  ) {
    return 'Central Pune';
  }
  if (
    /kondhwa|nibm|wanowrie|bibwewadi|katraj|sinhagad|dhankawadi|undri|pisoli|salisbury|market\s*yard|ambegaon|narhe/.test(
      low
    )
  ) {
    return 'South Pune';
  }
  if (/moshi|alandi|dighi|vishrantwadi|lohegaon|dhanori|charholi|tingre\s*nagar|bopodi|khirkee/.test(low)) {
    return 'North Pune';
  }
  return '';
}

export const PROJECT_ASSET_MIX_CORE = [
  'Office',
  'Retail / Shop',
  'Showroom',
  'Rooftop / F&B',
  'Studio / SOHO',
  'Co-working',
] as const;

export const PROJECT_ASSET_MIX_MORE = [
  'Food Court',
  'Clinic / Diagnostics',
  'Warehouse',
] as const;

export const ALL_PROJECT_ASSET_MIX = [
  ...PROJECT_ASSET_MIX_CORE,
  ...PROJECT_ASSET_MIX_MORE,
] as const;

export function parseAssetMixChips(
  subcategory?: string | null,
  configurationsSummary?: string | null
): string[] {
  const combined = `${subcategory || ''} | ${configurationsSummary || ''}`;
  const found: string[] = [];
  for (const label of ALL_PROJECT_ASSET_MIX) {
    const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`\\b${escaped}\\b`, 'i').test(combined)) {
      found.push(label);
    }
  }
  if (found.length === 0) {
    const low = combined.toLowerCase();
    if (/\boffice|it\s*park|business\s*park\b/.test(low)) found.push('Office');
    if (/\bretail|shop\b/.test(low) && !found.includes('Retail / Shop')) found.push('Retail / Shop');
    if (/\bshowroom\b/.test(low) && !found.includes('Showroom')) found.push('Showroom');
    if (/\bf&b|restaurant|rooftop\b/.test(low) && !found.includes('Rooftop / F&B')) {
      found.push('Rooftop / F&B');
    }
    if (/\bcoworking|co-working|flex\b/.test(low) && !found.includes('Co-working')) {
      found.push('Co-working');
    }
    if (/\bwarehouse|godown|logistics\b/.test(low) && !found.includes('Warehouse')) {
      found.push('Warehouse');
    }
  }
  return found.length > 0 ? found : ['Office'];
}

export function serializeAssetMixSubcategory(chips: readonly string[]): string {
  const clean = Array.from(new Set(chips.map((c) => c.trim()).filter(Boolean)));
  return (clean.length > 0 ? clean.join(', ') : 'Office').slice(0, 240);
}

export interface AssetSizeBand {
  min: string;
  max: string;
}

export type AssetSizeRangeMap = Record<string, AssetSizeBand>;

export function parseAssetSizeRanges(
  configurationsSummary?: string | null,
  areaRange?: string | null,
  activeMix: readonly string[] = ['Office']
): Record<string, AssetSizeBand> {
  const out: Record<string, AssetSizeBand> = {};
  const summary = (configurationsSummary || '').trim();
  if (summary) {
    const parts = summary.split(/\s*\|\s*|\s*;\s*|\n+/);
    for (const part of parts) {
      const m = part.match(/^([^:]+):\s*([\d,]+)(?:\s*(?:-|–|to)\s*([\d,]+))?/i);
      if (!m) continue;
      const rawKey = m[1].trim().toLowerCase();
      const matchedChip =
        ALL_PROJECT_ASSET_MIX.find((c) => c.toLowerCase() === rawKey) ||
        activeMix.find((c) => c.toLowerCase() === rawKey);
      if (matchedChip) {
        out[matchedChip] = {
          min: (m[2] || '').replace(/,/g, ''),
          max: (m[3] || m[2] || '').replace(/,/g, ''),
        };
      }
    }
  }
  if (Object.keys(out).length === 0 && areaRange) {
    const nums = (areaRange.replace(/,/g, '').match(/\d+/g) || []).map(Number).filter((n) => n > 0);
    if (nums.length >= 1) {
      const primary = activeMix[0] || 'Office';
      out[primary] = {
        min: String(nums[0]),
        max: String(nums[1] ?? nums[0]),
      };
    }
  }
  return out;
}

export function serializeAssetSizeRanges(
  activeMix: readonly string[],
  ranges: Record<string, AssetSizeBand>
): { configurationsSummary: string; areaRange: string } {
  const segments: string[] = [];
  const allNums: number[] = [];

  for (const asset of activeMix) {
    const band = ranges[asset];
    if (!band) continue;
    const minN = Number(String(band.min || '').replace(/[^\d.]/g, '')) || 0;
    const maxN = Number(String(band.max || '').replace(/[^\d.]/g, '')) || 0;
    if (minN <= 0 && maxN <= 0) continue;
    const lo = minN > 0 && maxN > 0 ? Math.min(minN, maxN) : minN || maxN;
    const hi = minN > 0 && maxN > 0 ? Math.max(minN, maxN) : maxN || minN;
    allNums.push(lo, hi);
    const rangeText =
      lo === hi
        ? `${Math.round(lo).toLocaleString('en-IN')} sq.ft.`
        : `${Math.round(lo).toLocaleString('en-IN')} - ${Math.round(hi).toLocaleString('en-IN')} sq.ft.`;
    segments.push(`${asset}: ${rangeText}`);
  }

  if (allNums.length === 0) {
    return { configurationsSummary: '', areaRange: '' };
  }
  const globalMin = Math.round(Math.min(...allNums));
  const globalMax = Math.round(Math.max(...allNums));
  const areaRange =
    globalMin === globalMax
      ? `${globalMin.toLocaleString('en-IN')} sq.ft.`
      : `${globalMin.toLocaleString('en-IN')} - ${globalMax.toLocaleString('en-IN')} sq.ft.`;

  return {
    configurationsSummary: segments.join(' | ').slice(0, 1200),
    areaRange: areaRange.slice(0, 240),
  };
}

export function parseRateBandPair(raw?: string | null): { min: string; max: string } {
  const text = (raw || '').trim();
  if (!text || /on\s*request/i.test(text)) return { min: '', max: '' };
  const nums = (text.replace(/,/g, '').match(/\d+(?:\.\d+)?/g) || []).filter(
    (n) => Number(n) > 0
  );
  if (nums.length === 0) return { min: '', max: '' };
  return { min: nums[0], max: nums[1] ?? '' };
}

export function serializeIndicativeRateBands(params: {
  leaseMin: string;
  leaseMax: string;
  saleMin: string;
  saleMax: string;
  priceOnRequest: boolean;
}): { indicativeLeaseRate: string; indicativeSaleRate: string; priceRange: string } {
  if (params.priceOnRequest) {
    return {
      indicativeLeaseRate: 'Price on Request',
      indicativeSaleRate: 'Price on Request',
      priceRange: 'Price on Request',
    };
  }
  const fmtBand = (minRaw: string, maxRaw: string, suffix: string) => {
    const a = Number(String(minRaw || '').replace(/[^\d.]/g, '')) || 0;
    const b = Number(String(maxRaw || '').replace(/[^\d.]/g, '')) || 0;
    if (a <= 0 && b <= 0) return '';
    if (a > 0 && b > 0 && a !== b) {
      const lo = Math.min(a, b);
      const hi = Math.max(a, b);
      return `₹${lo.toLocaleString('en-IN')} - ₹${hi.toLocaleString('en-IN')} ${suffix}`;
    }
    const single = a || b;
    return `₹${single.toLocaleString('en-IN')} ${suffix}`;
  };

  const leaseText = fmtBand(params.leaseMin, params.leaseMax, '/ sq.ft. / mo');
  const saleText = fmtBand(params.saleMin, params.saleMax, '/ sq.ft.');
  const summaryParts = [
    leaseText ? `Lease ${leaseText}` : '',
    saleText ? `Sale ${saleText}` : '',
  ].filter(Boolean);

  return {
    indicativeLeaseRate: leaseText.slice(0, 240),
    indicativeSaleRate: saleText.slice(0, 240),
    priceRange: summaryParts.join(' · ').slice(0, 240),
  };
}

export interface ProjectUnitPrefillValues {
  projectId: string;
  projectName: string;
  developerName: string;
  location: string;
  googleMapsUrl: string;
  reraNumber: string;
  buildingGrade: 'Grade A+' | 'Grade A' | 'Grade B' | 'Boutique';
  loadingPreset: number | null;
  ocStatus: string;
  fireNocStatus: string;
  powerBackupStatus: string;
}

export function buildProjectUnitPrefill(project: {
  id: string;
  officialName: string;
  developerName?: string;
  locality?: string;
  officialUrl?: string;
  latitude?: number;
  longitude?: number;
  reraNumber?: string;
  buildingGrade?: string;
  loadingPercent?: string;
  ocStatus?: string;
  fireNocStatus?: string;
  powerBackupDetails?: string;
}): ProjectUnitPrefillValues {
  const rawUrl = (project.officialUrl || '').trim();
  const googleMapsUrl =
    rawUrl && /maps\.google\.[a-z.]+|google\.[a-z.]+\/maps|maps\.app\.goo\.gl|goo\.gl\/maps/i.test(rawUrl)
      ? rawUrl
      : typeof project.latitude === 'number' &&
          typeof project.longitude === 'number' &&
          Number.isFinite(project.latitude) &&
          Number.isFinite(project.longitude)
        ? `https://www.google.com/maps?q=${project.latitude},${project.longitude}`
        : '';

  const rawRera = (project.reraNumber || '').trim();
  const reraNumber = rawRera && rawRera !== '-' && !/not\s*applicable|exempt/i.test(rawRera) ? rawRera : '';

  const rawGrade = (project.buildingGrade || '').trim();
  const buildingGrade: ProjectUnitPrefillValues['buildingGrade'] =
    /a\+/i.test(rawGrade)
      ? 'Grade A+'
      : /\bb\b/i.test(rawGrade)
        ? 'Grade B'
        : /boutique/i.test(rawGrade)
          ? 'Boutique'
          : 'Grade A';

  const loadingNum = Number(String(project.loadingPercent || '').replace(/[^\d.]/g, ''));
  const loadingPreset =
    Number.isFinite(loadingNum) && loadingNum >= 20 && loadingNum <= 60
      ? Math.round(loadingNum)
      : null;

  const ocLow = (project.ocStatus || '').trim().toLowerCase();
  const ocStatus = /received|verified|available|yes/.test(ocLow)
    ? 'Document received'
    : /applied|pending/.test(ocLow)
      ? 'Not confirmed'
      : '';

  const fireLow = (project.fireNocStatus || '').trim().toLowerCase();
  const fireNocStatus = /yes|received|verified|available/.test(fireLow)
    ? 'Document received'
    : /pending|applied/.test(fireLow)
      ? 'Not confirmed'
      : '';

  const dgLow = (project.powerBackupDetails || '').trim().toLowerCase();
  const powerBackupStatus =
    /100%|full|partial|available|dg|yes/.test(dgLow) && !/^none|no\b/.test(dgLow)
      ? 'Available'
      : /^none$/.test(dgLow)
        ? 'Not available'
        : '';

  return {
    projectId: project.id,
    projectName: project.officialName,
    developerName: (project.developerName || '').trim(),
    location: (project.locality || '').trim(),
    googleMapsUrl,
    reraNumber,
    buildingGrade,
    loadingPreset,
    ocStatus,
    fireNocStatus,
    powerBackupStatus,
  };
}

// ============================================================================
// TLC CONNECT — SEGMENT-SORTED COMMERCIAL CHANNEL PARTNER HELPERS
// ============================================================================

export const TLC_CONNECT_CP_SEGMENTS = [
  'Office Leasing',
  'Retail & Showroom',
  'Pre-Leased / Investment',
  'Warehousing / Industrial',
] as const;

export type TlcConnectCpSegment = (typeof TLC_CONNECT_CP_SEGMENTS)[number];

export function classifyBrokerConnectSegments(
  specializations: readonly string[] = [],
  legacySegments: readonly string[] = []
): TlcConnectCpSegment[] {
  const hay = [...specializations, ...legacySegments].join(' | ').toLowerCase();
  const matched: TlcConnectCpSegment[] = [];
  if (/office|it\s*park|business\s*park|corporate|co-?working|flex|commercial\s*leas/.test(hay)) {
    matched.push('Office Leasing');
  }
  if (/retail|shop|showroom|high\s*street|f&b|restaurant|mall/.test(hay)) {
    matched.push('Retail & Showroom');
  }
  if (/pre[\s-]*leased|investment|yield|roi|outright|sale/.test(hay)) {
    matched.push('Pre-Leased / Investment');
  }
  if (/warehouse|warehousing|industrial|logistics|godown|factory|land/.test(hay)) {
    matched.push('Warehousing / Industrial');
  }
  return matched.length > 0 ? matched : ['Office Leasing'];
}


