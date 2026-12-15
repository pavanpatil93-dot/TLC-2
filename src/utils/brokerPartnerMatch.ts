import type { BrokerProfile, PropertyItem } from '../types/tlc';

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
  const expectedPath = '/properties/' + encodeURIComponent(property.propertyCode.toLowerCase());
  if (url.origin !== 'https://www.theleasingcompany.in' || url.pathname !== expectedPath ||
      url.username || url.password) return null;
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
