import type { DirectoryProject, PropertyEnquiry, PropertyItem } from '../src/types/tlc.js';
import type { AuthenticatedPrincipal } from './roles.js';
import type { QualifiedDeveloperLead } from './developerSalesPolicy.js';

// Internal server-only contracts. Evidence must be independently reconciled from
// persisted records, not assembled from request bodies, UI fields or name matches.
type EnquiryLink = Pick<PropertyEnquiry, 'id' | 'kind' | 'projectId' | 'propertyId' | 'contactConsent' | 'contactConsentAt' | 'contactConsentVersion'>;
type ProjectLink = Pick<DirectoryProject, 'id' | 'developerId' | 'division' | 'verificationStatus'>;
type PropertyLink = Pick<PropertyItem, 'id' | 'projectId' | 'portfolio'>;

export interface VerifiedProjectLink {
  project: ProjectLink;
  // Independent approval evidence, not merely the directory verification label.
  approved: boolean;
  developerAssociationVerified: boolean;
  property?: PropertyLink;
}
export type LeadDecision =
  | { enquiryId: string; scopeId: string; disposition: 'exclude' }
  | { enquiryId: string; scopeId: string; disposition: 'qualify';
      canonicalLeadKey: string; genuineVerified: boolean; tlcAttributionVerified: boolean;
      link: VerifiedProjectLink };
export interface ReconciliationRow {
  enquiry: EnquiryLink;
  decision: LeadDecision | null;
}

const valid = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && value === value.trim();
const instant = (value: unknown): number =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(value)
    ? Date.parse(value) : NaN;

function verifiedLink(enquiry: EnquiryLink, link: VerifiedProjectLink): boolean {
  const project = link.project;
  if (!valid(enquiry.projectId) || project.id !== enquiry.projectId ||
      !valid(project.developerId) || project.division !== 'Commercial' ||
      project.verificationStatus !== 'Developer Verified' ||
      link.approved !== true || link.developerAssociationVerified !== true) return false;
  if (enquiry.propertyId !== undefined) {
    return valid(enquiry.propertyId) && link.property?.id === enquiry.propertyId &&
      link.property.projectId === project.id && link.property.portfolio === 'Commercial';
  }
  return link.property === undefined;
}
function hasRecordedConsent(enquiry: EnquiryLink): boolean {
  return enquiry.contactConsent === true &&
    Number.isFinite(instant(enquiry.contactConsentAt)) &&
    enquiry.contactConsentVersion === 'tlc-enquiry-contact-v1';
}

/**
 * The approved scope and canonical keys come from a trusted reconciliation process.
 * A key may represent a person, project, developer or period only as that approved
 * scope specifies. Enquiry IDs, phone numbers, requester IDs and broker tokens are
 * never treated as unique lead identities. Missing/conflicting evidence fails closed.
 */
export function reconcileDeveloperLeads(input: {
  approvedScopeId: string | null;
  populationComplete: boolean;
  rows: readonly ReconciliationRow[];
}): { leads: QualifiedDeveloperLead[]; leadPopulationComplete: boolean; unresolvedEnquiries: number } {
  const scope = input.approvedScopeId;
  if (!valid(scope)) return { leads: [], leadPopulationComplete: false, unresolvedEnquiries: input.rows.length };
  const byId = new Map<string, Set<string>>();
  let invalidIds = 0;
  for (const { enquiry, decision } of input.rows) {
    if (!valid(enquiry.id)) { invalidIds++; continue; }
    let outcome = 'unresolved';
    if (decision?.enquiryId === enquiry.id && decision.scopeId === scope) {
      if (decision.disposition === 'exclude') outcome = 'excluded';
      else if (decision.disposition === 'qualify' && valid(decision.canonicalLeadKey) &&
        decision.genuineVerified === true && decision.tlcAttributionVerified === true &&
        hasRecordedConsent(enquiry) && verifiedLink(enquiry, decision.link)) {
        // Include entity linkage to detect conflicting copies of the same enquiry.
        outcome = JSON.stringify([decision.canonicalLeadKey, enquiry.projectId,
          enquiry.propertyId ?? null, decision.link.project.developerId]);
      }
    }
    const outcomes = byId.get(enquiry.id) ?? new Set<string>();
    outcomes.add(outcome);
    byId.set(enquiry.id, outcomes);
  }
  const leads = new Map<string, QualifiedDeveloperLead>();
  let unresolvedEnquiries = invalidIds;
  for (const outcomes of byId.values()) {
    const outcome = outcomes.values().next().value;
    if (outcomes.size !== 1 || !outcome || outcome === 'unresolved') {
      unresolvedEnquiries++; continue;
    }
    if (outcome === 'excluded') continue;
    const [key] = JSON.parse(outcome) as [string, string, string | null, string];
    leads.set(key, { canonicalLeadKey: key, scopeId: scope, genuineVerified: true,
      commercialProjectVerified: true, tlcAttributionVerified: true });
  }
  return { leads: [...leads.values()].sort((a,b) => a.canonicalLeadKey < b.canonicalLeadKey ? -1 : a.canonicalLeadKey > b.canonicalLeadKey ? 1 : 0),
    leadPopulationComplete: input.populationComplete === true && unresolvedEnquiries === 0,
    unresolvedEnquiries };
}

export interface VerifiedDeveloperMembership {
  accountId: string;
  developerId: string;
  projectId: string;
  verified: boolean;
  active: boolean;
}
export interface RegisteredDeveloperVisit {
  id: string;
  enquiryId: string;
  projectId: string;
  developerId: string;
  registeredAt: string;
  registrationVerified: boolean;
  tlcAttributionVerified: boolean;
  attendanceVerified: boolean;
  attendedAt: string;
}

/**
 * Pure authorization gate for a future transactional acknowledgement endpoint.
 * Principal, membership, registration and attendance must be loaded server-side.
 * Success permits acknowledgement only, never contact transfer or brokerage.
 * Persistence must use a unique visit ID and atomic authorization/idempotency checks.
 */
export function evaluateDeveloperVisitAcknowledgement(input: {
  principal: Pick<AuthenticatedPrincipal, 'id' | 'role' | 'status' | 'tokenVerified'>;
  membership: VerifiedDeveloperMembership;
  enquiry: EnquiryLink;
  link: VerifiedProjectLink;
  visit: RegisteredDeveloperVisit;
  now: string;
}): { allowed: boolean; acknowledgementKey: string | null; brokerageEligibility: 'Not determined' } {
  const { principal, membership, enquiry, link, visit } = input;
  const registered = instant(visit.registeredAt);
  const attended = instant(visit.attendedAt);
  const now = instant(input.now);
  const consent = instant(enquiry.contactConsentAt);
  const allowed = principal.tokenVerified === true && principal.role === 'Developer' &&
    principal.status === 'Active' && valid(principal.id) &&
    membership.verified === true && membership.active === true &&
    membership.accountId === principal.id && membership.developerId === link.project.developerId &&
    membership.projectId === link.project.id &&
    valid(visit.id) && valid(enquiry.id) && enquiry.kind === 'Site Visit' &&
    visit.enquiryId === enquiry.id && visit.projectId === link.project.id &&
    visit.developerId === link.project.developerId &&
    visit.registrationVerified === true && visit.tlcAttributionVerified === true &&
    visit.attendanceVerified === true && hasRecordedConsent(enquiry) && verifiedLink(enquiry, link) &&
    [consent, registered, attended, now].every(Number.isFinite) &&
    consent <= registered && registered <= attended && attended <= now;
  return { allowed, acknowledgementKey: allowed ? visit.id : null, brokerageEligibility: 'Not determined' };
}
