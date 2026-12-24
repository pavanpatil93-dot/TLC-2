import type { BrokerProfile, BrokerRequirement, PropertyItem } from '../types/tlc';
import { buildPropertySeoPath } from './seoUrls.ts';

export const PARTNER_MARKETS = [
  'Kharadi', 'Viman Nagar', 'Mundhwa', 'Wagholi', 'Hadapsar', 'Magarpatta',
  'Keshav Nagar', 'Kalyani Nagar', 'Vadgaon Sheri', 'Koregaon Park', 'Yerawada',
  'Baner', 'Balewadi', 'Aundh', 'Hinjawadi', 'Nigdi', 'Ravet', 'Tathawade',
  'Shivajinagar', 'Camp', 'NIBM', 'Undri',
] as const;

export const PARTNER_SPECIALISATIONS = [
  'Office Leasing', 'Office Sale', 'Retail Leasing', 'Retail Sale',
  'Pre-Leased Investment', 'Warehouse Leasing', 'Warehouse Sale',
  'Commercial Land Sale', 'Commercial Land Leasing',
] as const;

const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const aliases: Record<string, string> = {
  'keshavnagar': 'keshav nagar', 'yerwada': 'yerawada', 'hinjewadi': 'hinjawadi',
  'wadgaon sheri': 'vadgaon sheri', 'viman nagar pune': 'viman nagar',
};
export const normalizePartnerMarket = (value: string) => {
  const key = normalize(value);
  return aliases[key] || key;
};
export const normalizePartnerSpecialisation = (value: string) => {
  const key = normalize(value);
  const map: Record<string, string> = {
    'office lease': 'office leasing', 'office rental': 'office leasing', 'office resale': 'office sale',
    'retail lease': 'retail leasing', 'shop leasing': 'retail leasing', 'showroom leasing': 'retail leasing',
    'shop sale': 'retail sale', 'showroom sale': 'retail sale', 'retail resale': 'retail sale',
    'pre leased': 'pre leased investment', 'pre leased properties': 'pre leased investment',
    'warehouse lease': 'warehouse leasing', 'industrial leasing': 'warehouse leasing',
    'industrial sale': 'warehouse sale', 'commercial land lease': 'commercial land leasing',
  };
  return map[key] || key;
};

export function partnerPropertySpecialisation(p: PropertyItem): string | null {
  if (p.portfolio !== 'Commercial') return null;
  const type = normalize(p.propertyType);
  const tx = normalize(p.transactionType);
  if (p.tab === 'Pre - Leased' || tx === 'pre leased sale' || tx === 'pre leased') {
    if (['lease', 'rent', 'rental', 'leasing'].includes(tx) || ['Off Lease', 'Shop Lease'].includes(p.tab)) return null;
    return 'pre leased investment';
  }
  const explicitAction = ['lease', 'rent', 'rental', 'leasing'].includes(tx) ? 'leasing'
    : ['sale', 'resale', 'outright', 'buy'].includes(tx) ? 'sale' : null;
  const tabAction = ['Off Lease', 'Shop Lease'].includes(p.tab) ? 'leasing'
    : ['Off Out', 'Shop Out'].includes(p.tab) ? 'sale' : null;
  if (explicitAction && tabAction && explicitAction !== tabAction) return null;
  const action = explicitAction || tabAction;
  if (!action) return null;
  const category = ['office', 'office space'].includes(type) ? 'office'
    : ['shop', 'showroom', 'retail', 'retail space'].includes(type) ? 'retail'
    : ['warehouse', 'industrial', 'industrial warehouse'].includes(type) ? 'warehouse'
    : ['commercial land', 'land', 'plot'].includes(type) ? 'commercial land' : null;
  return category ? category + ' ' + action : null;
}

export function matchPartnerProperties(
  broker: Pick<BrokerProfile, 'workingLocations' | 'specializations' | 'accessStatus'>,
  properties: readonly PropertyItem[],
): PropertyItem[] {
  if (broker.accessStatus !== 'Active') return [];
  const markets = new Set(broker.workingLocations.map(normalizePartnerMarket).filter(Boolean));
  const specs = new Set(broker.specializations.map(normalizePartnerSpecialisation).filter(Boolean));
  return properties.filter(p => {
    if (p.portfolio !== 'Commercial' || p.archiveStatus !== 'Active' ||
        p.availabilityStatus !== 'Available' || p.verificationStatus !== 'Verified' ||
        p.approvalStatus !== 'Approved' || p.sourceMissingFromMasterSheet ||
        !p.propertyCode.trim()) return false;
    const specialisation = partnerPropertySpecialisation(p);
    return !!specialisation && markets.has(normalizePartnerMarket(p.location)) && specs.has(specialisation);
  });
}

/** Admin UI only; callers must use the existing server-scoped broker directory. */
export function matchPropertyPartners(property: PropertyItem, brokers: readonly BrokerProfile[]): BrokerProfile[] {
  const seen = new Set<string>();
  return brokers.filter(broker => {
    if (!broker.id || seen.has(broker.id) || broker.directorySheet === 'Residential Brokers') return false;
    if (!matchPartnerProperties(broker, [property]).length) return false;
    seen.add(broker.id);
    return true;
  }).sort((a, b) => Number(b.verificationStatus === 'Verified') - Number(a.verificationStatus === 'Verified')
    || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

/** Only public canonical links; attribution identifies the channel, never a broker or account. */
export function buildPartnerOpportunityMessage(property: PropertyItem, broker: BrokerProfile, canonicalUrl: string): string | null {
  if (!matchPropertyPartners(property, [broker]).length) return null;
  const market = PARTNER_MARKETS.find(tag => normalizePartnerMarket(tag) === normalizePartnerMarket(property.location));
  const speciality = PARTNER_SPECIALISATIONS.find(tag => normalizePartnerSpecialisation(tag) === partnerPropertySpecialisation(property));
  if (!speciality) return null;
  let url: URL;
  try { url = new URL(canonicalUrl); } catch { return null; }
  const canonicalPath = buildPropertySeoPath(property);
  const legacyPath = '/properties/' + encodeURIComponent(property.propertyCode.toLowerCase());
  if (url.origin !== 'https://www.theleasingcompany.in' ||
      (url.pathname !== canonicalPath && url.pathname !== legacyPath) ||
      url.username || url.password) return null;
  url.pathname = canonicalPath;
  url.search = '';
  url.hash = '';
  url.searchParams.set('utm_source', 'whatsapp');
  url.searchParams.set('utm_medium', 'broker_partner');
  url.searchParams.set('utm_campaign', 'tlc_connect');
  return [
    'TLC CONNECT — Broker Partner Opportunity',
    '',
    'We have a verified commercial opportunity matching your ' + speciality.toLowerCase() + ' specialisation' + (market ? ' in ' + market : '') + '.',
    'View property: ' + url.toString(),
    '',
    'Have a property to offer? Open the listing and choose Post Your Property for Free.',
    'For profile assistance or brokerage collaboration, contact TLC Desk.',
    'The Leasing Company',
  ].join('\n');
}

/** Readiness is a data-quality checklist, never proof of identity or outreach consent. */
export function getBrokerOnboardingReadiness(broker: BrokerProfile) {
  const text = (value: unknown) => typeof value === 'string' ? value.trim() : '';
  const validMobile = (value: unknown) => /^(?:\+91[\s-]?|91[\s-]?)?[6-9]\d{9}$/.test(text(value).replace(/[\s()-]/g, ''));
  const markets = new Set(PARTNER_MARKETS.map(normalizePartnerMarket));
  const specs = new Set(PARTNER_SPECIALISATIONS.map(normalizePartnerSpecialisation));
  const checks = [
    { label: 'Broker name recorded', complete: !!text(broker.name) },
    { label: 'Business mobile recorded (not verified)', complete: validMobile(broker.phone) || validMobile(broker.whatsappPhone) },
    { label: 'Recognised Pune micro-market', complete: (broker.workingLocations || []).some(v => typeof v === 'string' && markets.has(normalizePartnerMarket(v))) },
    { label: 'Recognised commercial specialisation', complete: (broker.specializations || []).some(v => typeof v === 'string' && specs.has(normalizePartnerSpecialisation(v))) },
  ];
  const complete = checks.filter(check => check.complete).length;
  const restricted = broker.accessStatus !== 'Active' || broker.verificationStatus === 'Suspended';
  const commercial = broker.directorySheet === 'Commercial Brokers' || broker.directorySheet === 'Land & Multi-Segment';
  const linked = !!text(broker.claimedByAccountId);
  const stage = restricted ? 'Restricted access'
    : !commercial ? 'Outside commercial onboarding'
    : broker.claimStatus === 'Pending Review' ? 'Claim awaiting TLC review'
    : linked && broker.claimStatus === 'Approved' && broker.verificationStatus === 'Verified' ? 'Claimed and verified'
    : linked ? 'Linked — review required'
    : broker.claimStatus === 'Approved' ? 'Approval without linked account — review required'
    : broker.claimStatus === 'Rejected' ? 'Rejected claim — TLC review required'
    : broker.claimStatus !== 'None' ? 'Unknown claim state — review required'
    : broker.verificationStatus === 'Pending Verification' ? 'Verification awaiting TLC review'
    : complete === checks.length ? 'Ready for assisted invitation' : 'Profile details incomplete';
  return { checks, complete, total: checks.length, stage, canPrepareInvitation: stage === 'Ready for assisted invitation' };
}

export const BROKER_CLAIM_DESK_MESSAGE = [
  'Hi TLC Desk, I would like help claiming my existing commercial broker profile.',
  'Please guide me through your confidential identity verification and profile review process.',
  'I understand this message is a request for assistance, not an approved claim.',
].join('\n');

/** Generic public invitation; no profile identifier, personal data or authentication token. */
export function buildBrokerOnboardingInvitation(broker: BrokerProfile): string | null {
  if (!getBrokerOnboardingReadiness(broker).canPrepareInvitation) return null;
  return [
    'Join TLC CONNECT — Commercial Broker Partner Network',
    '',
    'Discover relevant commercial property opportunities and post your properties for free.',
    'Explore: https://www.theleasingcompany.in/?utm_source=whatsapp&utm_medium=broker_partner&utm_campaign=tlc_onboarding',
    '',
    'Already listed in our broker directory? Contact TLC Desk privately for help claiming your existing profile: https://wa.me/919766880099',
    'Your profile will be linked only after TLC verifies your identity. Never share OTPs or passwords.',
    'The Leasing Company',
  ].join('\n');
}

export const BROKER_ONBOARDING_QUEUES = [
  'details', 'ready', 'review', 'claimed', 'restricted',
] as const;
export type BrokerOnboardingQueue = typeof BROKER_ONBOARDING_QUEUES[number];

/** Current recorded profile states, not historical funnel events or unique people. */
export function summarizeBrokerOnboarding(profiles: readonly BrokerProfile[]) {
  const ids = new Map<string, BrokerProfile[]>();
  let missingId = 0;
  for (const profile of profiles) {
    if (typeof profile.id !== 'string' || !profile.id.trim()) { missingId++; continue; }
    const key = profile.id.trim();
    const rows = ids.get(key) || [];
    rows.push(profile);
    ids.set(key, rows);
  }
  const queues: Record<BrokerOnboardingQueue, BrokerProfile[]> = {
    details: [], ready: [], review: [], claimed: [], restricted: [],
  };
  let excluded = 0, duplicateGroups = 0, missingMarket = 0, missingSpecialisation = 0, missingMobile = 0;
  for (const rows of ids.values()) {
    const commercial = rows.filter(p => p.directorySheet === 'Commercial Brokers' || p.directorySheet === 'Land & Multi-Segment');
    if (!commercial.length) { excluded++; continue; }
    if (rows.length > 1) { duplicateGroups++; continue; }
    const p = commercial[0];
    const readiness = getBrokerOnboardingReadiness(p);
    if (readiness.stage === 'Restricted access') { queues.restricted.push(p); continue; }
    if (!readiness.checks[1].complete) missingMobile++;
    if (!readiness.checks[2].complete) missingMarket++;
    if (!readiness.checks[3].complete) missingSpecialisation++;
    if (readiness.stage === 'Claimed and verified') queues.claimed.push(p);
    else if (p.verificationStatus === 'Pending Verification' || !['Ready for assisted invitation', 'Profile details incomplete'].includes(readiness.stage)) queues.review.push(p);
    else if (readiness.canPrepareInvitation) queues.ready.push(p);
    else queues.details.push(p);
  }
  const total = ids.size - excluded;
  return { total, excluded, missingId, duplicateGroups, queues, missingMarket, missingSpecialisation, missingMobile,
    activeClassifiable: total - duplicateGroups - queues.restricted.length };
}

/** Only an explicit, complete successful directory response is usable for counts. */
export function readBrokerDirectorySnapshot(payload: unknown): BrokerProfile[] | null {
  if (!payload || typeof payload !== 'object') return null;
  const data = payload as { ok?: unknown; count?: unknown; items?: unknown };
  if (data.ok !== true || !Array.isArray(data.items) || data.count !== data.items.length) return null;
  const requiredStrings = ['id', 'name', 'company', 'directorySheet', 'verificationStatus', 'accessStatus', 'claimStatus', 'dataSource', 'createdAt', 'updatedAt'];
  const optionalStrings = ['phone', 'whatsappPhone', 'email', 'reraNumber', 'bio', 'claimedByAccountId'];
  const stringArrays = ['segments', 'workingLocations', 'specializations', 'associatedProjects'];
  for (const item of data.items) {
    if (!item || typeof item !== 'object') return null;
    const record = item as Record<string, unknown>;
    if (!requiredStrings.every(key => typeof record[key] === 'string') ||
        !optionalStrings.every(key => record[key] == null || typeof record[key] === 'string') ||
        !stringArrays.every(key => Array.isArray(record[key]) && (record[key] as unknown[]).every(v => typeof v === 'string')) ||
        typeof record.contactSharingEnabled !== 'boolean') return null;
  }
  return data.items as BrokerProfile[];
}

export function filterBrokerOnboardingQueue(profiles: readonly BrokerProfile[], query: string): BrokerProfile[] {
  const needle = query.trim().toLowerCase();
  return profiles.filter(profile => !needle || [profile.name, profile.company, ...profile.workingLocations, ...profile.specializations]
    .some(value => value.toLowerCase().includes(needle)))
    .slice().sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

export type BrokerAuditEvidence = 'Repeated profile ID' | 'Shared linked account' | 'Shared mobile' | 'Shared email' | 'Same name and company';
export type BrokerAuditProfile = { id: string; name: string; company: string };
export type BrokerDuplicateCandidate = { evidence: BrokerAuditEvidence; profiles: BrokerAuditProfile[]; distinctLinkedAccounts: boolean };
export type BrokerClassificationIssue = { profile: BrokerAuditProfile; field: 'Micro-market' | 'Specialisation'; missing: boolean; unrecognised: number; repeated: number; canonicalSuggestions: string[] };
export type BrokerQualityIssue = { profile: BrokerAuditProfile; issues: string[] };

/** Review candidates only: no transitive merging, no contact values in results, no mutation. */
export function auditBrokerDirectory(profiles: readonly BrokerProfile[]) {
  const scoped = profiles.filter(p => p.directorySheet === 'Commercial Brokers' || p.directorySheet === 'Land & Multi-Segment');
  const safe = (p: BrokerProfile): BrokerAuditProfile => ({ id: p.id, name: p.name, company: p.company });
  const trimmed = (value: unknown) => typeof value === 'string' ? value.trim() : '';
  const normalizedText = (value: unknown) => trimmed(value).normalize('NFKC').toLowerCase().replace(/\s+/g, ' ');
  const phone = (value: unknown) => {
    const clean = trimmed(value).replace(/[\s()-]/g, '');
    return /^(?:\+91|91)?[6-9]\d{9}$/.test(clean) ? clean.slice(-10) : '';
  };
  const email = (value: unknown) => {
    const clean = trimmed(value).toLowerCase();
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean) ? clean : '';
  };
  const buckets = new Map<BrokerAuditEvidence, Map<string, Set<number>>>();
  function index(evidence: BrokerAuditEvidence, key: string, row: number) {
    if (!key) return;
    let keys = buckets.get(evidence);
    if (!keys) { keys = new Map(); buckets.set(evidence, keys); }
    let rows = keys.get(key);
    if (!rows) { rows = new Set(); keys.set(key, rows); }
    rows.add(row);
  }
  const classification: BrokerClassificationIssue[] = [];
  const quality: BrokerQualityIssue[] = [];
  const recognizedMarkets = new Map(PARTNER_MARKETS.map(tag => [normalizePartnerMarket(tag), tag]));
  const recognizedSpecs = new Map(PARTNER_SPECIALISATIONS.map(tag => [normalizePartnerSpecialisation(tag), tag]));
  scoped.forEach((p, row) => {
    index('Repeated profile ID', trimmed(p.id), row);
    index('Shared linked account', trimmed(p.claimedByAccountId), row);
    for (const v of new Set([phone(p.phone), phone(p.whatsappPhone)])) index('Shared mobile', v, row);
    index('Shared email', email(p.email), row);
    const name = normalizedText(p.name), company = normalizedText(p.company);
    if (name && company) index('Same name and company', JSON.stringify([name, company]), row);
    const issues: string[] = [];
    if (!trimmed(p.id)) issues.push('Missing profile ID');
    if (!name) issues.push('Missing broker name');
    if (!phone(p.phone) && !phone(p.whatsappPhone)) issues.push('No valid-format mobile');
    if ((trimmed(p.phone) && !phone(p.phone)) || (trimmed(p.whatsappPhone) && !phone(p.whatsappPhone))) issues.push('Invalid recorded mobile format');
    if (trimmed(p.email) && !email(p.email)) issues.push('Invalid email format');
    if (!company) issues.push('Company not recorded');
    if (!['Active','Restricted','Suspended'].includes(p.accessStatus) || !['Verified','Pending Verification','Unclaimed','Suspended'].includes(p.verificationStatus) || !['None','Pending Review','Approved','Rejected'].includes(p.claimStatus)) issues.push('Unknown governance state');
    const linked = !!trimmed(p.claimedByAccountId);
    if (p.claimStatus === 'Approved' && !linked) issues.push('Approved claim without linked account');
    if (linked && p.claimStatus !== 'Approved') issues.push('Linked account without approved claim');
    if (p.claimStatus === 'Approved' && p.verificationStatus !== 'Verified') issues.push('Approved claim not verified');
    if (p.accessStatus === 'Active' && p.verificationStatus === 'Suspended') issues.push('Active access with suspended verification');
    if (p.directorySheet === 'Commercial Brokers' && p.segments.length > 0 && p.segments.every(v => v === 'Residential')) issues.push('Commercial directory with residential-only segment');
    if (issues.length) quality.push({ profile: safe(p), issues });
    function inspect(field: BrokerClassificationIssue['field'], tags: readonly string[], normalizeTag: (s: string) => string, canonical: ReadonlyMap<string,string>) {
      const seen = new Set<string>(), suggestions = new Set<string>();
      let unrecognised = 0, repeated = 0, recognized = 0;
      for (const tag of tags) {
        const key = normalizeTag(tag);
        if (!key || !canonical.has(key)) { unrecognised++; continue; }
        recognized++;
        if (seen.has(key)) repeated++;
        seen.add(key);
        const standard = canonical.get(key)!;
        if (tag !== standard) suggestions.add(standard);
      }
      if (!recognized || unrecognised || repeated || suggestions.size) classification.push({ profile: safe(p), field, missing: !recognized, unrecognised, repeated, canonicalSuggestions: [...suggestions].sort() });
    }
    inspect('Micro-market', p.workingLocations, normalizePartnerMarket, recognizedMarkets);
    inspect('Specialisation', p.specializations, normalizePartnerSpecialisation, recognizedSpecs);
  });
  const duplicates: BrokerDuplicateCandidate[] = [];
  for (const [evidence, keys] of buckets) {
    for (const rows of keys.values()) {
      if (rows.size < 2) continue;
      const members = [...rows].map(i => scoped[i]);
      duplicates.push({ evidence, profiles: members.map(safe), distinctLinkedAccounts: new Set(members.map(p => trimmed(p.claimedByAccountId)).filter(Boolean)).size > 1 });
    }
  }
  return { scopedRows: scoped.length, excludedRows: profiles.length - scoped.length, duplicates, quality, classification };
}

export const BROKER_DIRECTORY_ACTION_TTL_MS = 120_000;
export type BrokerReconciliationReason = 'Snapshot unavailable or expired' | 'Missing or ambiguous profile ID' | 'Workspace profile missing or duplicated' | 'Profile changed since workspace load' | 'Duplicate evidence requires review' | 'Conflicting linked accounts require review' | 'Governance inconsistency requires review';
export type BrokerReconciliationDecision = { reason: BrokerReconciliationReason | null; canEdit: boolean; canInvite: boolean };

/** Exact comparison of editable and identity-relevant fields, not timestamp-only.
 * Never expose the comparison value or persist it. Date-only timestamps can collide.
 */
function brokerSnapshotContent(profile: BrokerProfile): string {
  const claim = profile.claimRequest;
  return JSON.stringify([
    profile.id, profile.updatedAt, profile.createdAt, profile.name, profile.company,
    profile.phone ?? '', profile.whatsappPhone ?? '', profile.email ?? '', profile.reraNumber ?? '',
    profile.directorySheet, profile.segments, profile.workingLocations, profile.specializations,
    profile.associatedProjects, profile.bio ?? '', profile.contactSharingEnabled,
    profile.verificationStatus, profile.accessStatus, profile.claimStatus, profile.claimedByAccountId ?? '',
    profile.dataSource, profile.sourceRef ?? '', profile.verifiedAt ?? '', profile.verifiedBy ?? '',
    claim ? [claim.accountId, claim.requesterName, claim.requesterPhone, claim.requesterEmail ?? '',
      claim.company ?? '', claim.reraNumber ?? '', claim.note ?? '', claim.otpVerified, claim.requestedAt] : null,
  ]);
}

export function brokerDirectorySnapshotFresh(receivedAt: number, now: number): boolean {
  return Number.isFinite(receivedAt) && Number.isFinite(now) && receivedAt > 0 &&
    now >= receivedAt && now - receivedAt < BROKER_DIRECTORY_ACTION_TTL_MS;
}

/** Compare separate server and workspace snapshots without combining duplicate buckets.
 * A candidate is a review hold, never proof of common identity. No records are changed.
 */
export function reconcileBrokerDirectory(server: readonly BrokerProfile[], workspace: readonly BrokerProfile[], receivedAt: number, now: number) {
  const byId = (rows: readonly BrokerProfile[]) => {
    const index = new Map<string, BrokerProfile[]>();
    for (const row of rows) {
      const id = row.id.trim();
      if (!id) continue;
      const existing = index.get(id) || [];
      existing.push(row);
      index.set(id, existing);
    }
    return index;
  };
  const serverIds = byId(server), workspaceIds = byId(workspace);
  const duplicateIds = new Set<string>(), conflictingIds = new Set<string>();
  for (const snapshot of [server, workspace]) {
    const audit = auditBrokerDirectory(snapshot);
    for (const group of audit.duplicates) {
      for (const p of group.profiles) {
        duplicateIds.add(p.id.trim());
        if (group.distinctLinkedAccounts) conflictingIds.add(p.id.trim());
      }
    }
  }
  const governanceIssues = new Set<string>();
  for (const row of auditBrokerDirectory(server).quality) {
    if (row.issues.some(issue => ['Unknown governance state', 'Approved claim without linked account',
      'Linked account without approved claim', 'Approved claim not verified', 'Active access with suspended verification',
      'Commercial directory with residential-only segment'].includes(issue))) governanceIssues.add(row.profile.id.trim());
  }
  const fresh = brokerDirectorySnapshotFresh(receivedAt, now);
  const decisions = new Map<string, BrokerReconciliationDecision>();
  for (const row of server) {
    const key = row.id.trim();
    if (row.directorySheet !== 'Commercial Brokers' && row.directorySheet !== 'Land & Multi-Segment') continue;
    const local = workspaceIds.get(key) || [];
    let reason: BrokerReconciliationReason | null = null;
    if (!fresh) reason = 'Snapshot unavailable or expired';
    else if (!key || row.id !== key || serverIds.get(key)?.length !== 1) reason = 'Missing or ambiguous profile ID';
    else if (local.length !== 1 || local[0].id !== key) reason = 'Workspace profile missing or duplicated';
    else if (!row.updatedAt.trim() || brokerSnapshotContent(row) !== brokerSnapshotContent(local[0])) reason = 'Profile changed since workspace load';
    else if (conflictingIds.has(key)) reason = 'Conflicting linked accounts require review';
    else if (duplicateIds.has(key)) reason = 'Duplicate evidence requires review';
    else if (governanceIssues.has(key)) reason = 'Governance inconsistency requires review';
    decisions.set(key, { reason, canEdit: reason === null, canInvite: reason === null && getBrokerOnboardingReadiness(row).canPrepareInvitation });
  }
  const base = summarizeBrokerOnboarding(server);
  const queues = { ...base.queues, ready: [], details: [], claimed: [], review: [...base.queues.review] } as typeof base.queues;
  for (const key of ['ready', 'details', 'claimed'] as const) {
    for (const row of base.queues[key]) {
      if (decisions.get(row.id.trim())?.reason) queues.review.push(row);
      else queues[key].push(row);
    }
  }
  return { ...base, queues, decisions, fresh,
    workspaceOnlyIds: [...workspaceIds].filter(([id, rows]) => !serverIds.has(id) && rows.some(p => p.directorySheet === 'Commercial Brokers' || p.directorySheet === 'Land & Multi-Segment')).length };
}

export type BrokerRequirementQueue = 'review' | 'candidates' | 'noCandidates';
export type BrokerRequirementCandidate = { propertyCode: string; projectName: string; location: string; carpetSqFt: number; amountInr: number };
export type BrokerRequirementAuditRow = { requirementCode: string; transactionType: string; propertyType: string; issues: string[]; manualChecks: string[]; candidates: BrokerRequirementCandidate[]; queue: BrokerRequirementQueue };
const REQUIREMENT_SEGMENTS = new Set(['Commercial','Land','Pre-Leased / Investment','Industrial / Warehouse']);
const canonicalKey = (s: string) => s.trim().toLowerCase();
const validCode = (s: string) => !!s && s === s.trim() && /^[a-z0-9][a-z0-9_-]*$/i.test(s);
const positive = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;
const optionalBound = (v: unknown) => v == null || v === 0 || positive(v);
const distinctStrings = (values: readonly string[]) => new Set(values.map(canonicalKey).filter(Boolean));

function requirementCategory(type: string): string | null {
  const key = normalize(type);
  if (['office','office space'].includes(key)) return 'office';
  if (key === 'shop' || key === 'showroom') return key;
  if (['retail','retail space'].includes(key)) return 'retail';
  if (['warehouse','industrial','industrial warehouse'].includes(key)) return 'warehouse';
  if (['commercial land','land','plot'].includes(key)) return 'land';
  return null;
}
function requirementCategoryMatches(wanted: string, actual: string | null) {
  return wanted === actual || (wanted === 'retail' && (actual === 'shop' || actual === 'showroom'));
}
function propertyIdentityCounts<T>(rows: readonly T[], pick: (row: T) => string) {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const key = canonicalKey(pick(row));
    if (key) counts.set(key, (counts.get(key) || 0) + 1);
  }
  return counts;
}

/** Mirrors the existing legacy sale-amount convention (0.25–500 means crore).
 * Conflicting recorded amounts are never silently selected. */
function requirementPropertyAmount(p: PropertyItem, lease: boolean): number | null {
  const convert = (n: number) => !lease && n >= 0.25 && n <= 500 ? n * 10_000_000 : n;
  const explicit = lease ? p.rent : p.priceSale;
  const fallback = p.priceOrRent;
  if (explicit != null && explicit !== 0 && !positive(explicit)) return null;
  if (fallback != null && fallback !== 0 && !positive(fallback)) return null;
  if (positive(explicit) && positive(fallback) && Math.abs(convert(explicit) - convert(fallback)) > 0.01) return null;
  const raw = positive(explicit) ? explicit : positive(fallback) ? fallback : null;
  return raw === null ? null : convert(raw);
}

/** Validate the exact server response envelope; retain incomplete business fields for review. */
export function readRequirementAuditSnapshot(payload: unknown): BrokerRequirement[] | null {
  if (!payload || typeof payload !== 'object') return null;
  const d = payload as {ok?: unknown; count?: unknown; items?: unknown};
  if (d.ok !== true || !Array.isArray(d.items) || d.count !== d.items.length) return null;
  for (const r of d.items) {
    if (!r || typeof r !== 'object' ||
      !['id','requirementCode','segment','transactionType','propertyType','status'].every(k => typeof r[k] === 'string') ||
      !['locations','preferredProjects'].every(k => Array.isArray(r[k]) && r[k].every((v: unknown) => typeof v === 'string')) ||
      !['minAreaSqFt','maxAreaSqFt','budgetMin','budgetMax'].every(k => r[k] == null || typeof r[k] === 'number') ||
      !['furnishingPreference','possessionTimeline'].every(k => r[k] == null || typeof r[k] === 'string')) return null;
  }
  return d.items as BrokerRequirement[];
}

export function readRequirementInventorySnapshot(payload: unknown): PropertyItem[] | null {
  if (!payload || typeof payload !== 'object') return null;
  const d = payload as {ok?: unknown; count?: unknown; items?: unknown};
  if (d.ok !== true || !Array.isArray(d.items) || d.count !== d.items.length) return null;
  for (const p of d.items) {
    if (!p || typeof p !== 'object' ||
      !['id','propertyCode','portfolio','transactionType','tab','propertyType','projectName','location','availabilityStatus','verificationStatus','archiveStatus'].every(k => typeof p[k] === 'string') ||
      !['carpetAreaSqFt','priceOrRent','rent','priceSale'].every(k => p[k] == null || typeof p[k] === 'number') ||
      (p.approvalStatus != null && typeof p.approvalStatus !== 'string') ||
      (p.sourceMissingFromMasterSheet != null && typeof p.sourceMissingFromMasterSheet !== 'boolean')) return null;
  }
  return d.items as PropertyItem[];
}

/** Read-only requirement readiness and preliminary matches against a confirmed scoped inventory response.
 * Ambiguous IDs/codes are quarantined before any availability filtering. Never infer identity from contacts. */
export function auditBrokerRequirements(requirements: readonly BrokerRequirement[], inventory: readonly PropertyItem[]) {
  const reqIds = propertyIdentityCounts(requirements, r => r.id);
  const reqCodes = propertyIdentityCounts(requirements, r => r.requirementCode);
  const propIds = propertyIdentityCounts(inventory, p => p.id);
  const propCodes = propertyIdentityCounts(inventory, p => p.propertyCode);
  const ambiguousProperties = inventory.filter(p => (propIds.get(canonicalKey(p.id)) || 0) > 1 || (propCodes.get(canonicalKey(p.propertyCode)) || 0) > 1).length;
  const marketTags = new Set(PARTNER_MARKETS.map(normalizePartnerMarket));
  const eligible: { p: PropertyItem; category: string; tx: 'Lease'|'Sale'|'Pre-Leased'; amount: number }[] = [];
  for (const p of inventory) {
    if (!validCode(p.propertyCode) || !p.id.trim() || p.id !== p.id.trim() ||
      propIds.get(canonicalKey(p.id)) !== 1 || propCodes.get(canonicalKey(p.propertyCode)) !== 1 ||
      p.portfolio !== 'Commercial' || ['Resi Rent','Resi Resale','Und Const'].includes(p.tab) ||
      p.archiveStatus !== 'Active' || p.availabilityStatus !== 'Available' ||
      p.verificationStatus !== 'Verified' || p.approvalStatus !== 'Approved' || p.sourceMissingFromMasterSheet ||
      !positive(p.carpetAreaSqFt) || !p.projectName.trim() || !marketTags.has(normalizePartnerMarket(p.location))) continue;
    const category = requirementCategory(p.propertyType);
    const spec = partnerPropertySpecialisation(p);
    const rawTx = normalize(p.transactionType);
    const tx = spec === 'pre leased investment' && p.tab === 'Pre - Leased' && ['sale','resale','outright','pre leased','pre leased sale'].includes(rawTx) ? 'Pre-Leased'
      : spec?.endsWith(' leasing') && ['lease','rent','rental','leasing'].includes(rawTx) ? 'Lease'
      : spec?.endsWith(' sale') && ['sale','resale','outright','buy'].includes(rawTx) ? 'Sale' : null;
    if (!category || !tx) continue;
    const amount = requirementPropertyAmount(p, tx === 'Lease');
    if (amount === null || !positive(amount)) continue;
    eligible.push({p,category,tx,amount});
  }
  const queues: Record<BrokerRequirementQueue, BrokerRequirementAuditRow[]> = {review:[],candidates:[],noCandidates:[]};
  let excluded = 0, inactive = 0;
  for (const r of requirements) {
    if (!REQUIREMENT_SEGMENTS.has(r.segment)) { excluded++; continue; }
    if (r.status === 'Closed' || r.status === 'Fulfilled') { inactive++; continue; }
    const issues: string[] = [], manualChecks = ['Confirm current availability and client requirements before proposing.'];
    if (r.status !== 'Active') issues.push('Unknown requirement status');
    if (!r.id.trim() || r.id !== r.id.trim() || !validCode(r.requirementCode)) issues.push('Missing or invalid requirement identity');
    if ((reqIds.get(canonicalKey(r.id)) || 0) > 1 || (reqCodes.get(canonicalKey(r.requirementCode)) || 0) > 1) issues.push('Duplicate requirement ID or code — review separately');
    if (!['Lease','Sale','Pre-Leased'].includes(r.transactionType)) issues.push('Unknown transaction');
    const category = requirementCategory(r.propertyType);
    if (!category) issues.push('Unrecognised property type');
    if ((r.segment === 'Land' && category !== 'land') ||
      (r.segment === 'Industrial / Warehouse' && category !== 'warehouse') ||
      (r.segment === 'Pre-Leased / Investment' && r.transactionType !== 'Pre-Leased')) issues.push('Segment and transaction/type conflict');
    const markets = new Set(r.locations.map(normalizePartnerMarket));
    if (!markets.size || [...markets].some(m => !marketTags.has(m))) issues.push('Confirm recognised target micro-markets');
    for (const [lo, hi, label] of [[r.minAreaSqFt,r.maxAreaSqFt,'Carpet area'],[r.budgetMin,r.budgetMax,'Budget']] as const) {
      if (!optionalBound(lo) || !optionalBound(hi)) issues.push(label + ' bounds invalid');
      else if (positive(lo) && positive(hi) && lo > hi) issues.push(label + ' bounds reversed');
      else if (!positive(lo) && !positive(hi)) issues.push(label + ' range not recorded');
    }
    const projects = distinctStrings(r.preferredProjects);
    if (r.preferredProjects.some(p => !p.trim())) issues.push('Blank preferred project — clarify');
    if (r.furnishingPreference?.trim()) manualChecks.push('Confirm furnishing preference manually.');
    if (r.possessionTimeline?.trim()) manualChecks.push('Confirm possession timeline manually.');
    const candidates = issues.length || !category ? [] : eligible.filter(({p,category: actual,tx,amount}) =>
      tx === r.transactionType && requirementCategoryMatches(category,actual) &&
      markets.has(normalizePartnerMarket(p.location)) && (!projects.size || projects.has(canonicalKey(p.projectName))) &&
      (!positive(r.minAreaSqFt) || p.carpetAreaSqFt >= r.minAreaSqFt) &&
      (!positive(r.maxAreaSqFt) || p.carpetAreaSqFt <= r.maxAreaSqFt) &&
      (!positive(r.budgetMin) || amount >= r.budgetMin) &&
      (!positive(r.budgetMax) || amount <= r.budgetMax)
    ).map(({p,amount}) => ({propertyCode:p.propertyCode,projectName:p.projectName,location:p.location,carpetSqFt:p.carpetAreaSqFt,amountInr:amount}))
      .sort((a,b) => a.amountInr - b.amountInr || a.propertyCode.localeCompare(b.propertyCode));
    const queue: BrokerRequirementQueue = issues.length ? 'review' : candidates.length ? 'candidates' : 'noCandidates';
    queues[queue].push({requirementCode:validCode(r.requirementCode) ? r.requirementCode : 'Unresolved reference',transactionType:r.transactionType,propertyType:category || 'Unrecognised',issues,manualChecks,candidates,queue});
  }
  return { queues, excluded, inactive, scopedInventory: inventory.length, eligibleInventory: eligible.length, ambiguousProperties };
}

/** In-memory read evidence. This is not an atomic server snapshot or a database lock. */
export type BrokerProposalSnapshot = {
  requirements: readonly BrokerRequirement[];
  inventory: readonly PropertyItem[];
  startedAt: number;
  receivedAt: number;
};
export type BrokerProposalSelection = { requirementCode: string; propertyCode: string };
export type BrokerProposalReceipt = { pairKey: string; referenceKey: string };
export type BrokerProposalDraft = {
  requirementCode: string;
  propertyCode: string;
  text: string;
  preparedAt: number;
  expiresAt: number;
};
export type BrokerProposalDecision =
  | { ok: false; reason: 'Snapshot unavailable or expired' | 'Independent recheck required' | 'Candidate missing or ambiguous' | 'Recorded requirement or property changed' | 'Version or ownership evidence missing' | 'Duplicate proposal preparation'; }
  | { ok: true; draft: BrokerProposalDraft; receipts: readonly BrokerProposalReceipt[] };

export function brokerProposalSnapshotFresh(snapshot: BrokerProposalSnapshot, now: number): boolean {
  return brokerDirectorySnapshotFresh(snapshot.startedAt, now) &&
    Number.isFinite(snapshot.receivedAt) && snapshot.receivedAt >= snapshot.startedAt && snapshot.receivedAt <= now;
}
export function readBrokerProposalSnapshot(requirementPayload: unknown, inventoryPayload: unknown, startedAt: number, receivedAt: number): BrokerProposalSnapshot | null {
  const requirements = readRequirementAuditSnapshot(requirementPayload);
  const inventory = readRequirementInventorySnapshot(inventoryPayload);
  if (!requirements || !inventory || !brokerDirectorySnapshotFresh(startedAt, receivedAt)) return null;
  return { requirements, inventory, startedAt, receivedAt };
}

function requirementProposalContent(r: BrokerRequirement): string {
  return JSON.stringify([r.id,r.requirementCode,r.updatedAt,r.createdAt,r.postedByAccountId,r.postedByBrokerId ?? '',
    r.title ?? '',r.segment,r.transactionType,r.propertyType,r.locations,r.preferredProjects,r.minAreaSqFt ?? null,
    r.maxAreaSqFt ?? null,r.budgetMin ?? null,r.budgetMax ?? null,r.furnishingPreference ?? '',
    r.possessionTimeline ?? '',r.publicBrief ?? '',r.status,r.contactSharingAllowed,r.dataSource ?? '']);
}
function propertyProposalContent(p: PropertyItem): string {
  return JSON.stringify([p.id,p.propertyCode,p.lastUpdated,p.lastVerifiedDate ?? '',p.projectId ?? '',p.projectName,p.towerName ?? '',
    p.portfolio,p.tab,p.transactionType,p.propertyType,p.subType ?? '',p.location,p.carpetAreaSqFt,
    p.builtUpAreaSqFt ?? null,p.saleableAreaSqFt ?? null,p.rent ?? null,p.priceSale ?? null,p.priceOrRent,
    p.deposit ?? null,p.maintenanceText ?? '',p.furnishing ?? '',p.possession ?? '',p.availabilityStatus,p.verificationStatus,
    p.approvalStatus,p.archiveStatus,p.sourceMissingFromMasterSheet ?? false]);
}
function resolveProposalCandidate(snapshot: BrokerProposalSnapshot, selection: BrokerProposalSelection) {
  const reqs = snapshot.requirements.filter(r => canonicalKey(r.requirementCode) === canonicalKey(selection.requirementCode));
  const props = snapshot.inventory.filter(p => canonicalKey(p.propertyCode) === canonicalKey(selection.propertyCode));
  if (reqs.length !== 1 || props.length !== 1) return null;
  const r = reqs[0], p = props[0];
  const audit = auditBrokerRequirements(snapshot.requirements, snapshot.inventory);
  const row = audit.queues.candidates.find(x => x.requirementCode === r.requirementCode);
  const candidate = row?.candidates.find(x => x.propertyCode === p.propertyCode);
  return candidate ? { r, p, candidate } : null;
}
const hasEvidence = (v: unknown): v is string => typeof v === 'string' && !!v.trim();

/** Call only from existing authorized admin scope. Pure, immutable preparation contract.
 * Receipts prevent repeat preparation for the same canonical pair within the caller's ledger;
 * a durable repository must enforce uniqueness transactionally before any real proposal submission.
 */
export function prepareBrokerCandidateProposal(displayed: BrokerProposalSnapshot, rechecked: BrokerProposalSnapshot, selection: BrokerProposalSelection, receipts: readonly BrokerProposalReceipt[], now: number): BrokerProposalDecision {
  if (!brokerProposalSnapshotFresh(displayed, now) || !brokerProposalSnapshotFresh(rechecked, now)) return { ok:false, reason:'Snapshot unavailable or expired' };
  if (rechecked === displayed || rechecked.startedAt < displayed.receivedAt) return { ok:false, reason:'Independent recheck required' };
  if (!validCode(selection.requirementCode) || !validCode(selection.propertyCode)) return { ok:false, reason:'Candidate missing or ambiguous' };
  const old = resolveProposalCandidate(displayed, selection), latest = resolveProposalCandidate(rechecked, selection);
  if (!old || !latest) return { ok:false, reason:'Candidate missing or ambiguous' };
  if (![old.r.updatedAt,latest.r.updatedAt,old.r.postedByAccountId,latest.r.postedByAccountId,old.p.lastUpdated,latest.p.lastUpdated].every(hasEvidence))
    return { ok:false, reason:'Version or ownership evidence missing' };
  if (requirementProposalContent(old.r) !== requirementProposalContent(latest.r) || propertyProposalContent(old.p) !== propertyProposalContent(latest.p))
    return { ok:false, reason:'Recorded requirement or property changed' };
  const pairKey = JSON.stringify([canonicalKey(latest.r.id),canonicalKey(latest.p.id)]);
  const referenceKey = JSON.stringify([canonicalKey(latest.r.requirementCode),canonicalKey(latest.p.propertyCode)]);
  if (receipts.some(receipt => receipt.pairKey === pairKey || receipt.referenceKey === referenceKey))
    return { ok:false, reason:'Duplicate proposal preparation' };
  const c = latest.candidate;
  // Only the already public property reference and numeric asking terms belong in the draft.
  // Do not embed requester/owner details, account identifiers, unit numbers or private notes.
  const draft: BrokerProposalDraft = {
    requirementCode: latest.r.requirementCode, propertyCode: c.propertyCode, preparedAt: now,
    expiresAt: Math.min(displayed.startedAt,rechecked.startedAt) + BROKER_DIRECTORY_ACTION_TTL_MS,
    text: ['TLC — Preliminary commercial property recommendation',
      'Property reference: ' + c.propertyCode,
      'Carpet area: ' + c.carpetSqFt.toLocaleString('en-IN') + ' sq.ft',
      (latest.r.transactionType === 'Lease' ? 'Asking monthly rent: ' : 'Total asking price: ') + '₹' + c.amountInr.toLocaleString('en-IN'),
      'View listing: https://www.theleasingcompany.in' + buildPropertySeoPath(latest.p),
      'Subject to TLC confirmation of current availability, furnishing, possession, applicable charges and final terms.'].join('\n'),
  };
  return { ok:true,draft,receipts:[...receipts,{pairKey,referenceKey}] };
}
