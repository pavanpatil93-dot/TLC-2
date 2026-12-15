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
