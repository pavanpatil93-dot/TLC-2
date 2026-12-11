import {
  BrokerDirectorySheet,
  BrokerProfile,
  BrokerRequirement,
  BrokerSegment,
  BrokerVendorRecord,
  PropertyItem,
} from '../types/tlc';
import { AUTHORIZED_MASTER_SHEET_ID, TLC_WHATSAPP_NUMBER } from './masterSheetSync';
import { formatIndianCurrency, formatNumber } from './calculations';
import { ShareSenderIdentity } from './whatsapp';

export const SUPPORTED_BROKER_SEGMENTS: BrokerSegment[] = [
  'Commercial',
  'Residential',
  'Land',
  'Pre-Leased / Investment',
  'Industrial / Warehouse',
];

function normText(value: string | undefined | null): string {
  return (value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function normalizeIndianPhone(phone: string | undefined | null): string {
  const digits = (phone ?? '').replace(/\D/g, '');
  if (digits.length >= 10) return digits.slice(-10);
  return '';
}

function uniqueCleanList(values: (string | undefined | null)[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of values) {
    const cleaned = (raw ?? '').trim();
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
  }
  return out;
}

function splitListField(raw: string): string[] {
  return uniqueCleanList(raw.split(/[,;/|]+/g));
}

/**
 * Strips any 10+ digit phone numbers or explicit email strings from public requirement briefs
 * so confidential client details cannot accidentally leak on TLC CONNECT.
 */
export function sanitizePublicRequirementBrief(text: string): string {
  return text
    .replace(/(?:\+?91[\s-]?)?[6-9]\d{9}/g, '[contact protected]')
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[email protected]')
    .trim();
}

export function canBrokerContactDirectly(profile: BrokerProfile): boolean {
  if (profile.accessStatus !== 'Active') return false;
  if (profile.verificationStatus !== 'Verified') return false;
  if (!profile.contactSharingEnabled) return false;
  const phone = normalizeIndianPhone(profile.whatsappPhone || profile.phone);
  return phone.length === 10;
}

export function getBrokerDirectCallUrl(profile: BrokerProfile): string | null {
  if (!canBrokerContactDirectly(profile)) return null;
  const digits = normalizeIndianPhone(profile.phone || profile.whatsappPhone);
  return digits.length === 10 ? `tel:+91${digits}` : null;
}

export function getBrokerDirectWhatsAppUrl(
  profile: BrokerProfile,
  sender: { name: string; company?: string },
  customNote?: string
): string | null {
  if (!canBrokerContactDirectly(profile)) return null;
  const digits = normalizeIndianPhone(profile.whatsappPhone || profile.phone);
  if (digits.length !== 10) return null;
  const text = [
    `Hello ${profile.name},`,
    `Connecting via *TLC CONNECT* (theleasingcompany.in/tlc-connect).`,
    customNote?.trim() || 'Would like to discuss a Pune co-brokerage requirement / listing.',
    '',
    `Regards, ${sender.name}${sender.company ? ` (${sender.company})` : ''}`,
  ].join('\n');
  return `https://wa.me/91${digits}?text=${encodeURIComponent(text)}`;
}

export function getTlcDeskIntroWhatsAppUrl(
  profile: BrokerProfile,
  sender: { name: string; company?: string }
): string {
  const text = [
    'TLC CONNECT — Broker Introduction Request',
    `Target Broker: ${profile.name}${profile.company ? ` (${profile.company})` : ''}`,
    `Locations: ${profile.workingLocations.join(', ') || 'Pune'}`,
    `Requested By: ${sender.name}${sender.company ? ` (${sender.company})` : ''}`,
    '',
    'Direct contact sharing is not enabled on this broker profile. Please coordinate a confidential co-brokerage introduction via TLC Desk.',
  ].join('\n');
  return `https://wa.me/${TLC_WHATSAPP_NUMBER}?text=${encodeURIComponent(text)}`;
}

export function getCanonicalRequirementUrl(
  req: BrokerRequirement,
  refAccountId?: string
): string {
  const slug = encodeURIComponent(req.requirementCode.toLowerCase());
  const base = `https://theleasingcompany.in/tlc-connect/requirements/${slug}`;
  if (refAccountId && refAccountId !== 'GUEST') {
    return `${base}?ref=${encodeURIComponent(refAccountId)}`;
  }
  return base;
}

export function formatRequirementForWhatsApp(
  req: BrokerRequirement,
  sender?: ShareSenderIdentity
): string {
  const isRental = req.transactionType === 'Lease';
  const areaText =
    req.minAreaSqFt && req.maxAreaSqFt
      ? `${formatNumber(req.minAreaSqFt)} – ${formatNumber(req.maxAreaSqFt)} sq.ft.`
      : req.minAreaSqFt
        ? `${formatNumber(req.minAreaSqFt)}+ sq.ft.`
        : req.maxAreaSqFt
          ? `Up to ${formatNumber(req.maxAreaSqFt)} sq.ft.`
          : 'Flexible';

  const budgetText =
    req.budgetMin && req.budgetMax
      ? `${formatIndianCurrency(req.budgetMin, isRental)} – ${formatIndianCurrency(req.budgetMax, isRental)}`
      : req.budgetMax
        ? `Up to ${formatIndianCurrency(req.budgetMax, isRental)}`
        : req.budgetMin
          ? `From ${formatIndianCurrency(req.budgetMin, isRental)}`
          : 'Market / On Discussion';

  const lines: string[] = [
    `*Active ${req.segment} Requirement — ${req.transactionType}*`,
    `*Req Code:* ${req.requirementCode}`,
    `*Requirement:* ${req.title}`,
    `*Property Type:* ${req.propertyType}`,
    `*Target Locations:* ${req.locations.join(', ') || 'Pune'}`,
  ];

  if (req.preferredProjects.length > 0) {
    lines.push(`*Preferred Projects:* ${req.preferredProjects.join(', ')}`);
  }

  lines.push(`*Carpet Area:* ${areaText}`);
  lines.push(`*Budget:* ${budgetText}`);

  if (req.furnishingPreference) {
    lines.push(`*Furnishing:* ${req.furnishingPreference}`);
  }
  if (req.possessionTimeline) {
    lines.push(`*Timeline:* ${req.possessionTimeline}`);
  }
  if (req.publicBrief) {
    lines.push(`*Brief:* ${sanitizePublicRequirementBrief(req.publicBrief)}`);
  }

  lines.push(`*TLC Link:* ${getCanonicalRequirementUrl(req, sender?.accountId)}`);

  if (sender && sender.accountId && sender.accountId !== 'GUEST' && sender.name) {
    lines.push('');
    const org = sender.company ? ` (${sender.company})` : '';
    const rera = sender.reraNumber ? ` · RERA: ${sender.reraNumber}` : '';
    lines.push(`*Shared by:* ${sender.name}${org}${rera}`);
    if (req.contactSharingAllowed && sender.phone) {
      const digits = normalizeIndianPhone(sender.phone);
      if (digits.length === 10) {
        lines.push(`*Broker Contact:* +91 ${digits}`);
      }
    }
  }

  lines.push('');
  lines.push('_Shared via TLC CONNECT — The Leasing Company (theleasingcompany.in)_');
  return lines.join('\n');
}

/**
 * Extracts ONLY actual broker / channel partner profiles from the bundled TLC Master Sheet snapshot
 * (`SEED_BROKERS_VENDORS` channel partners + actual CP/Broker attributions in `seedInventory.ts`).
 * Strictly excludes confidential owner phone numbers and never generates dummy broker profiles.
 */
export function buildActualSeedBrokerProfiles(
  brokersVendors: BrokerVendorRecord[],
  properties: PropertyItem[]
): BrokerProfile[] {
  const byKey = new Map<string, BrokerProfile>();
  const today = '2026-12-10';
  const sourceLabel = `Master Sheet Snapshot (${AUTHORIZED_MASTER_SHEET_ID.slice(0, 8)}…) · Commercial Brokers`;

  const upsertIntoMap = (entry: {
    id: string;
    name: string;
    company?: string;
    phone?: string;
    segments: BrokerSegment[];
    directorySheet: BrokerDirectorySheet;
    workingLocations: string[];
    specializations: string[];
    associatedProjects: string[];
    bio?: string;
    claimedByAccountId?: string;
    verificationStatus: BrokerProfile['verificationStatus'];
    contactSharingEnabled: boolean;
  }) => {
    const cleanName = entry.name.replace(/^cp\s+/i, '').trim();
    if (!cleanName || /^channel partner$/i.test(cleanName)) return;

    const phoneNorm = normalizeIndianPhone(entry.phone);
    const nameKey = normText(cleanName);
    const existing =
      Array.from(byKey.values()).find(
        (b) =>
          (phoneNorm && normalizeIndianPhone(b.phone) === phoneNorm) ||
          normText(b.name) === nameKey
      ) ?? null;

    if (existing) {
      existing.company = existing.company || entry.company || '';
      existing.phone = existing.phone || (phoneNorm || undefined);
      existing.whatsappPhone = existing.whatsappPhone || (phoneNorm || undefined);
      existing.segments = Array.from(new Set([...existing.segments, ...entry.segments]));
      existing.workingLocations = uniqueCleanList([
        ...existing.workingLocations,
        ...entry.workingLocations,
      ]);
      existing.specializations = uniqueCleanList([
        ...existing.specializations,
        ...entry.specializations,
      ]);
      existing.associatedProjects = uniqueCleanList([
        ...existing.associatedProjects,
        ...entry.associatedProjects,
      ]);
      if (!existing.bio && entry.bio) existing.bio = entry.bio;
      return;
    }

    const profile: BrokerProfile = {
      id: entry.id,
      name: cleanName,
      company: entry.company || '',
      phone: phoneNorm || undefined,
      whatsappPhone: phoneNorm || undefined,
      segments: entry.segments,
      directorySheet: entry.directorySheet,
      workingLocations: uniqueCleanList(entry.workingLocations),
      specializations: uniqueCleanList(entry.specializations),
      associatedProjects: uniqueCleanList(entry.associatedProjects),
      bio: entry.bio,
      contactSharingEnabled: entry.contactSharingEnabled,
      verificationStatus: entry.verificationStatus,
      accessStatus: 'Active',
      claimedByAccountId: entry.claimedByAccountId,
      claimStatus: entry.claimedByAccountId ? 'Approved' : 'None',
      dataSource: 'Master Sheet Snapshot',
      sourceRef: sourceLabel,
      createdAt: '2026-11-15',
      updatedAt: today,
      verifiedAt: entry.verificationStatus === 'Verified' ? '2026-12-01' : undefined,
      verifiedBy: entry.verificationStatus === 'Verified' ? 'Pavan Patil' : undefined,
    };
    byKey.set(profile.id, profile);
  };

  // 1. Registered Channel Partners from workspace seed (excludes legal/maintenance vendors)
  for (const bv of brokersVendors) {
    if (bv.type !== 'Channel Partner') continue;
    const isAlpesh = normText(bv.name) === 'alpesh shah';
    const isSunil = normText(bv.name) === 'sunil mishra';
    upsertIntoMap({
      id: `BRK-${bv.id}`,
      name: bv.name,
      company: bv.company,
      phone: bv.phone,
      segments: isAlpesh ? ['Commercial', 'Pre-Leased / Investment'] : ['Commercial'],
      directorySheet: 'Commercial Brokers',
      workingLocations: bv.focusAreas.filter((a) => !['WTC', 'EON'].includes(a.toUpperCase())),
      specializations: isAlpesh
        ? ['Pre-Leased Retail', 'Grade-A Showrooms']
        : isSunil
          ? ['Office Leasing', 'IT Park Mandates']
          : ['Commercial Advisory'],
      associatedProjects: isSunil ? ['World Trade Centre', 'EON Free Zone'] : [],
      bio: bv.notes,
      claimedByAccountId: isAlpesh ? 'USR-BRK-01' : undefined,
      verificationStatus: 'Verified',
      contactSharingEnabled: true,
    });
  }

  // 2. Actual Channel Partners recorded in Master Sheet Inventory rows (strictly without leaking owner phones!)
  let seq = 10;
  for (const prop of properties) {
    const rawSource = (prop.source ?? '').trim();
    const explicitBroker = (prop.brokerName ?? '').trim();
    const cpFromSource = /^cp\s+(.+)/i.exec(rawSource)?.[1]?.trim() ?? '';
    const isCpRow =
      Boolean(explicitBroker) ||
      Boolean(cpFromSource) ||
      rawSource.toLowerCase() === 'channel partner';

    if (!isCpRow) continue;

    // For LO-039 where source is 'Channel Partner' and ownerName actually held the CP name in raw sheet:
    const resolvedName =
      explicitBroker ||
      cpFromSource ||
      (rawSource.toLowerCase() === 'channel partner' &&
      prop.ownerName &&
      prop.ownerName !== 'TLC Owner Desk'
        ? prop.ownerName
        : '');

    if (!resolvedName) continue;

    // ONLY use explicit brokerPhone (NEVER attach ownerPhone to a broker profile!)
    const safeBrokerPhone = explicitBroker ? prop.brokerPhone : undefined;
    const seg: BrokerSegment =
      prop.portfolio === 'Residential'
        ? 'Residential'
        : prop.transactionType.toLowerCase().includes('pre-leased')
          ? 'Pre-Leased / Investment'
          : 'Commercial';

    const spec =
      prop.portfolio === 'Residential'
        ? 'Residential Brokerage'
        : prop.propertyType
          ? `${prop.propertyType} ${prop.transactionType || 'Lease'}`
          : 'Commercial Brokerage';

    seq += 1;
    upsertIntoMap({
      id: `BRK-MS-${seq}`,
      name: resolvedName,
      company: '',
      phone: safeBrokerPhone,
      segments: seg === 'Pre-Leased / Investment' ? ['Commercial', 'Pre-Leased / Investment'] : [seg],
      directorySheet:
        prop.portfolio === 'Residential' ? 'Residential Brokers' : 'Commercial Brokers',
      workingLocations: prop.location ? [prop.location] : [],
      specializations: [spec],
      associatedProjects: prop.projectName ? [prop.projectName] : [],
      verificationStatus: 'Unclaimed',
      contactSharingEnabled: false,
    });
  }

  return Array.from(byKey.values());
}

/**
 * Actual initial requirement derived strictly from the existing broker co-brokerage enquiry (`ENQ-103`)
 * with zero client personal data exposed.
 */
const DEV_BROKER_REQUIREMENTS: BrokerRequirement[] = [
  {
    id: 'REQ-101',
    requirementCode: 'REQ-101',
    title: 'Pre-Leased Retail Showroom — Viman Nagar',
    segment: 'Pre-Leased / Investment',
    transactionType: 'Pre-Leased',
    propertyType: 'Showroom / Retail Shop',
    locations: ['Viman Nagar', 'Kalyani Nagar'],
    preferredProjects: ['Poloroche'],
    minAreaSqFt: 1500,
    maxAreaSqFt: 3500,
    budgetMin: 50_000_000,
    budgetMax: 95_000_000,
    furnishingPreference: 'Warm Shell / Fitted Retail',
    possessionTimeline: 'Immediate',
    publicBrief:
      'Active institutional/HNI investor mandate seeking pre-leased retail with 6%+ gross yield and strong brand covenant.',
    postedByBrokerId: 'BRK-BV-01',
    postedByAccountId: 'USR-BRK-01',
    postedByName: 'Alpesh Shah',
    postedByCompany: 'Shah Commercial Advisory',
    contactSharingAllowed: false,
    status: 'Active',
    dataSource: 'Master Sheet Snapshot',
    createdAt: '2026-12-09',
    updatedAt: '2026-12-10',
  },
];

export const SEED_BROKER_REQUIREMENTS: BrokerRequirement[] = import.meta.env.DEV
  ? DEV_BROKER_REQUIREMENTS
  : [];

// --- Duplicate Detection for Broker Directory & Admin Governance ---

export interface BrokerDuplicatePair {
  primary: BrokerProfile;
  duplicate: BrokerProfile;
  reason: string;
}

export function findDuplicateBroker(
  candidate: Pick<BrokerProfile, 'id' | 'name' | 'company' | 'phone' | 'workingLocations'>,
  existing: BrokerProfile[]
): BrokerProfile | null {
  const candPhone = normalizeIndianPhone(candidate.phone);
  const candName = normText(candidate.name);
  const candCompany = normText(candidate.company);

  for (const item of existing) {
    if (item.id === candidate.id) continue;
    const itemPhone = normalizeIndianPhone(item.phone || item.whatsappPhone);
    if (candPhone && itemPhone && candPhone === itemPhone) {
      return item;
    }
    const itemName = normText(item.name);
    const itemCompany = normText(item.company);
    if (candName && itemName && candName === itemName) {
      if (!candCompany || !itemCompany || candCompany === itemCompany) {
        return item;
      }
    }
  }
  return null;
}

export function detectDuplicateBrokerPairs(brokers: BrokerProfile[]): BrokerDuplicatePair[] {
  const pairs: BrokerDuplicatePair[] = [];
  const seenPairKey = new Set<string>();

  for (let i = 0; i < brokers.length; i += 1) {
    for (let j = i + 1; j < brokers.length; j += 1) {
      const a = brokers[i];
      const b = brokers[j];
      const phoneA = normalizeIndianPhone(a.phone || a.whatsappPhone);
      const phoneB = normalizeIndianPhone(b.phone || b.whatsappPhone);
      const nameA = normText(a.name);
      const nameB = normText(b.name);

      let reason = '';
      if (phoneA && phoneB && phoneA === phoneB) {
        reason = `Matching mobile number (******${phoneA.slice(-4)})`;
      } else if (nameA && nameB && nameA === nameB) {
        reason = 'Matching broker name';
      }

      if (reason) {
        const key = [a.id, b.id].sort().join('|');
        if (!seenPairKey.has(key)) {
          seenPairKey.add(key);
          pairs.push({ primary: a, duplicate: b, reason });
        }
      }
    }
  }
  return pairs;
}

export function mergeBrokerProfiles(
  primary: BrokerProfile,
  duplicate: BrokerProfile
): BrokerProfile {
  const today = new Date().toISOString().slice(0, 10);
  return {
    ...primary,
    company: primary.company || duplicate.company,
    phone: primary.phone || duplicate.phone,
    whatsappPhone: primary.whatsappPhone || duplicate.whatsappPhone,
    email: primary.email || duplicate.email,
    reraNumber: primary.reraNumber || duplicate.reraNumber,
    segments: Array.from(new Set([...primary.segments, ...duplicate.segments])),
    workingLocations: uniqueCleanList([
      ...primary.workingLocations,
      ...duplicate.workingLocations,
    ]),
    specializations: uniqueCleanList([
      ...primary.specializations,
      ...duplicate.specializations,
    ]),
    associatedProjects: uniqueCleanList([
      ...primary.associatedProjects,
      ...duplicate.associatedProjects,
    ]),
    bio: primary.bio || duplicate.bio,
    claimedByAccountId: primary.claimedByAccountId || duplicate.claimedByAccountId,
    contactSharingEnabled: primary.contactSharingEnabled || duplicate.contactSharingEnabled,
    verificationStatus:
      primary.verificationStatus === 'Verified' || duplicate.verificationStatus === 'Verified'
        ? 'Verified'
        : primary.verificationStatus,
    updatedAt: today,
  };
}

// --- Master Sheet CSV Parser for Commercial Brokers & Residential Brokers Directories ---

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function inferSegmentsFromText(
  rawSegment: string,
  rawSpec: string,
  defaultDirectory: BrokerDirectorySheet
): BrokerSegment[] {
  const hay = `${rawSegment} ${rawSpec}`.toLowerCase();
  const segs: BrokerSegment[] = [];
  if (hay.includes('commercial') || hay.includes('office') || hay.includes('shop') || hay.includes('retail')) {
    segs.push('Commercial');
  }
  if (hay.includes('residential') || hay.includes('bhk') || hay.includes('flat') || hay.includes('villa') || hay.includes('apartment')) {
    segs.push('Residential');
  }
  if (hay.includes('land') || hay.includes('plot') || hay.includes('acre') || hay.includes('na plot')) {
    segs.push('Land');
  }
  if (hay.includes('pre-leased') || hay.includes('pre leased') || hay.includes('investment') || hay.includes('roi')) {
    segs.push('Pre-Leased / Investment');
  }
  if (hay.includes('industrial') || hay.includes('warehouse') || hay.includes('midc') || hay.includes('shed')) {
    segs.push('Industrial / Warehouse');
  }
  if (segs.length === 0) {
    if (defaultDirectory === 'Residential Brokers') segs.push('Residential');
    else if (defaultDirectory === 'Land & Multi-Segment') segs.push('Land');
    else segs.push('Commercial');
  }
  return segs;
}

export function parseBrokerDirectoryCsv(
  csvText: string,
  directorySheet: BrokerDirectorySheet
): BrokerProfile[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const headers = splitCsvLine(lines[0]).map((h) => h.toLowerCase());
  const findCol = (...needles: string[]) =>
    headers.findIndex((h) => needles.some((n) => h.includes(n)));

  const idxName = findCol('broker name', 'partner name', 'name', 'cp name');
  const idxCompany = findCol('company', 'firm', 'agency', 'organization');
  const idxPhone = findCol('mobile', 'phone', 'contact', 'number');
  const idxWhatsapp = findCol('whatsapp');
  const idxEmail = findCol('email');
  const idxRera = findCol('rera');
  const idxLocations = findCol('location', 'area', 'micro-market', 'zone', 'locality');
  const idxSegment = findCol('segment', 'category', 'vertical');
  const idxSpec = findCol('speciali', 'property type', 'focus', 'expertise');
  const idxProjects = findCol('project', 'building', 'society');
  const idxConsent = findCol('contact sharing', 'share contact', 'consent', 'permission');
  const idxNotes = findCol('note', 'bio', 'remark');

  const today = new Date().toISOString().slice(0, 10);
  const parsed: BrokerProfile[] = [];

  for (let i = 1; i < lines.length; i += 1) {
    const cols = splitCsvLine(lines[i]);
    const get = (idx: number) => (idx >= 0 && idx < cols.length ? cols[idx] : '');

    const rawName = get(idxName).replace(/^cp\s+/i, '').trim();
    if (!rawName) continue;

    const phone = normalizeIndianPhone(get(idxPhone));
    const whatsapp = normalizeIndianPhone(get(idxWhatsapp)) || phone;
    const rawLocations = get(idxLocations);
    const rawSpec = get(idxSpec);
    const rawSegment = get(idxSegment);
    const rawProjects = get(idxProjects);
    const rawConsent = get(idxConsent).toLowerCase();

    // Contact sharing defaults to FALSE unless explicitly permitted ("yes", "true", "allowed", "opted in")
    const contactSharingEnabled =
      rawConsent === 'yes' ||
      rawConsent === 'true' ||
      rawConsent === 'allowed' ||
      rawConsent.includes('opt');

    parsed.push({
      id: `BRK-IMP-${Date.now().toString().slice(-5)}-${i}`,
      name: rawName,
      company: get(idxCompany) || '',
      phone: phone || undefined,
      whatsappPhone: whatsapp || undefined,
      email: get(idxEmail) || undefined,
      reraNumber: get(idxRera) || undefined,
      segments: inferSegmentsFromText(rawSegment, rawSpec, directorySheet),
      directorySheet,
      workingLocations: splitListField(rawLocations),
      specializations: splitListField(rawSpec),
      associatedProjects: splitListField(rawProjects),
      bio: get(idxNotes) || undefined,
      contactSharingEnabled,
      verificationStatus: 'Unclaimed',
      accessStatus: 'Active',
      claimStatus: 'None',
      dataSource: 'Master Sheet CSV Import',
      sourceRef: `Master Sheet CSV (${AUTHORIZED_MASTER_SHEET_ID.slice(0, 8)}…) · ${directorySheet}`,
      createdAt: today,
      updatedAt: today,
    });
  }

  return parsed;
}

export function deduplicateIncomingBrokers(
  incoming: BrokerProfile[],
  existing: BrokerProfile[]
): { uniqueBrokers: BrokerProfile[]; duplicateNames: string[] } {
  const acc: BrokerProfile[] = [...existing];
  const uniqueBrokers: BrokerProfile[] = [];
  const duplicateNames: string[] = [];

  for (const cand of incoming) {
    const dup = findDuplicateBroker(cand, acc);
    if (dup) {
      duplicateNames.push(cand.name);
      continue;
    }
    acc.push(cand);
    uniqueBrokers.push(cand);
  }

  return { uniqueBrokers, duplicateNames };
}
