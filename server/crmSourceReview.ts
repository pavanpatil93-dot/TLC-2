import { InventoryTab, TLC_ENQUIRY_CONTACT_CONSENT_VERSION, UserRole } from '../src/types/tlc.js';
import type { PropertyEnquiry } from '../src/types/tlc.js';
import type { AuthenticatedPrincipal } from './roles.js';
import type { TlcDataRepository } from './db.js';
import { findCrmDuplicateCandidates, type CrmDuplicateInput } from './crmDuplicateCandidates.js';

/** Read-only capability; never expose this port or principal construction to a browser. */
export type CrmSourceReader = Pick<TlcDataRepository,
  'getEnquiryById' | 'getPropertyByIdOrCode' | 'listProjects' | 'getUserProfileById'>;

const REVIEW_ROLES = new Set([UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.COMMERCIAL_MANAGER]);
const COMMERCIAL_TABS = new Set([InventoryTab.OFFICE_LEASE, InventoryTab.OFFICE_OUTRIGHT,
  InventoryTab.SHOP_LEASE, InventoryTab.SHOP_OUTRIGHT, InventoryTab.PRE_LEASED]);
const ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
const RESERVED_ACCOUNT = /^(?:PUBLIC[-_ ]WEB|PUBLIC|GUEST|ANONYMOUS|UNKNOWN|REF(?:[:_-].*)?)$/i;

export function canReviewCrmSources(principal: AuthenticatedPrincipal | null | undefined): boolean {
  return Boolean(principal && principal.tokenVerified === true && principal.status === 'Active'
    && ID.test(principal.id) && REVIEW_ROLES.has(principal.role)
    && (principal.division === 'Commercial' || principal.division === 'All Businesses'));
}

export class CrmSourceReviewError extends Error {
  constructor(readonly code: 'FORBIDDEN' | 'INVALID_BATCH', readonly statusCode: 403 | 400) {
    super(code === 'FORBIDDEN' ? 'CRM source review is not permitted.' : 'Invalid CRM source review batch.');
  }
}

function hasConsent(source: PropertyEnquiry): boolean {
  return source.contactConsent === true
    && source.contactConsentVersion === TLC_ENQUIRY_CONTACT_CONSENT_VERSION
    && typeof source.contactConsentAt === 'string'
    && /^\d{4}-\d{2}-\d{2}T/.test(source.contactConsentAt)
    && Number.isFinite(Date.parse(source.contactConsentAt));
}

/**
 * Only a persisted authenticated client source plus an exact active client
 * profile may supply account evidence. Historical sources lacking the explicit
 * channel remain unconfirmed. Public/referral identifiers never qualify.
 */
async function resolveAccount(reader: CrmSourceReader, source: PropertyEnquiry): Promise<string | undefined> {
  const id = source.requesterId;
  if (source.submissionChannel !== 'Authenticated Portal' || source.requesterRole !== UserRole.CLIENT
      || source.referringBrokerId || !ID.test(id) || RESERVED_ACCOUNT.test(id)) return undefined;
  const profile = await reader.getUserProfileById(id);
  return profile?.userId === id && profile.status === 'Active' && profile.role === UserRole.CLIENT
    ? id : undefined;
}

export type SourceExclusion = 'missing-or-mismatched-source' | 'unresolved-commercial-scope' | 'consent-review-required';

/**
 * Bounded, non-mutating review of exact persisted enquiry IDs. IDs select
 * records only; all evidence comes from the trusted reader. Existing closed
 * commercial properties may establish historical scope, not availability.
 * No new source records or identities are created. No contact values, account
 * IDs, free text or referral identities are returned.
 */
export async function reviewCrmSources(
  reader: CrmSourceReader,
  principal: AuthenticatedPrincipal | null | undefined,
  sourceIds: readonly string[],
) {
  if (!canReviewCrmSources(principal)) throw new CrmSourceReviewError('FORBIDDEN', 403);
  if (!Array.isArray(sourceIds) || sourceIds.length < 1 || sourceIds.length > 100
      || sourceIds.some(id => typeof id !== 'string' || !ID.test(id))) {
    throw new CrmSourceReviewError('INVALID_BATCH', 400);
  }
  const ids = [...new Set(sourceIds)].sort();
  const inputs: CrmDuplicateInput[] = [];
  const sources: { sourceId: string; identity: 'account-linked' | 'unconfirmed'; scope: 'property' | 'project' }[] = [];
  const excluded: { sourceId: string; reason: SourceExclusion }[] = [];
  let projects: Awaited<ReturnType<CrmSourceReader['listProjects']>> | undefined;
  for (const id of ids) {
    const source = await reader.getEnquiryById(id);
    if (!source || source.id !== id) {
      excluded.push({ sourceId: id, reason: 'missing-or-mismatched-source' });
      continue;
    }
    let scope: 'property' | 'project' | undefined;
    if (source.propertyId) {
      const property = await reader.getPropertyByIdOrCode(source.propertyId);
      if (property?.id === source.propertyId && property.portfolio === 'Commercial'
          && COMMERCIAL_TABS.has(property.tab)
          && (!source.propertyCode || source.propertyCode === property.propertyCode)
          && (!source.projectId || source.projectId === property.projectId)) {
        scope = 'property';
      }
    } else if (!source.propertyCode && source.projectId) {
      projects ??= await reader.listProjects();
      const matches = projects.filter(project => project.id === source.projectId);
      if (matches.length === 1 && matches[0].division === 'Commercial') scope = 'project';
    }
    if (!scope) {
      excluded.push({ sourceId: id, reason: 'unresolved-commercial-scope' });
      continue;
    }
    if (!hasConsent(source)) {
      excluded.push({ sourceId: id, reason: 'consent-review-required' });
      continue;
    }
    const account = await resolveAccount(reader, source);
    inputs.push({ recordKey: 'enquiry:' + id, segment: 'Commercial', sourceEnquiryId: id,
      trustedAccountId: account, phone: source.requesterPhone, email: source.requesterEmail });
    sources.push({ sourceId: id, scope, identity: account ? 'account-linked' : 'unconfirmed' });
  }
  return { sources, excluded, candidates: findCrmDuplicateCandidates(inputs) };
}
