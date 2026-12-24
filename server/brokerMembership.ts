import crypto from 'node:crypto';
import {
  type AccountStatus,
  UserRole,
  type BrokerCreditLedgerEntry,
  type BrokerMembershipTier,
  type BrokerProfile,
  type BrokerVerificationEvidence,
  type BrokerVerificationEvidenceType,
} from '../src/types/tlc.js';
import { BROKER_MEMBERSHIP_PLANS, normalizeBrokerMembershipTier } from '../src/utils/brokerMembership.js';

const VALID_EVIDENCE_TYPES = new Set<BrokerVerificationEvidenceType>([
  'MahaRERA Certificate',
  'Visiting Card',
  'GST Registration',
  'Developer Empanelment',
]);

const VALID_LEDGER_ENTRY_TYPES = new Set<BrokerCreditLedgerEntry['entryType']>([
  'Grant',
  'Tier Allocation',
  'Adjustment',
  'Debit',
]);

const SAFE_DATA_DOC_RE = /^data:(image\/(png|jpeg|jpg|webp)|application\/pdf);base64,[A-Za-z0-9+/=]+$/i;
const MAX_DOCUMENT_DATA_CHARS = 1_500_000;
const MAX_LEDGER_HISTORY = 100;

export function validateVerificationEvidence(
  raw: unknown,
  nowIso = new Date().toISOString(),
): { ok: true; evidence: BrokerVerificationEvidence } | { ok: false; message: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, message: 'Verification evidence payload is required.' };
  }
  const input = raw as Record<string, unknown>;
  const evidenceType = String(input.evidenceType || '').trim() as BrokerVerificationEvidenceType;
  if (!VALID_EVIDENCE_TYPES.has(evidenceType)) {
    return {
      ok: false,
      message:
        'Select a valid evidence type (MahaRERA Certificate, Visiting Card, GST Registration, or Developer Empanelment).',
    };
  }
  const evidenceReference = String(input.evidenceReference || '').trim();
  if (evidenceReference.length < 2 || evidenceReference.length > 160) {
    return {
      ok: false,
      message: 'Provide a clear reference or registration detail (2 to 160 characters).',
    };
  }

  let gstNumber: string | undefined;
  if (typeof input.gstNumber === 'string' && input.gstNumber.trim()) {
    const cleanGst = input.gstNumber.trim().toUpperCase();
    if (!/^[0-9A-Z]{10,20}$/.test(cleanGst)) {
      return { ok: false, message: 'GST number must contain 10 to 20 alphanumeric characters.' };
    }
    gstNumber = cleanGst;
  }

  let documentName: string | undefined;
  if (typeof input.documentName === 'string' && input.documentName.trim()) {
    documentName = input.documentName.trim().slice(0, 120);
  }

  let documentUrl: string | undefined;
  if (typeof input.documentUrl === 'string' && input.documentUrl.trim()) {
    const rawUrl = input.documentUrl.trim();
    if (/^https:\/\//i.test(rawUrl)) {
      if (rawUrl.length > 512) {
        return { ok: false, message: 'Document URL must be 512 characters or fewer.' };
      }
      documentUrl = rawUrl;
    } else if (SAFE_DATA_DOC_RE.test(rawUrl)) {
      if (rawUrl.length > MAX_DOCUMENT_DATA_CHARS) {
        return {
          ok: false,
          message: 'Uploaded verification document exceeds the 1 MB attachment limit.',
        };
      }
      documentUrl = rawUrl;
    } else {
      return {
        ok: false,
        message: 'Document must be a PNG, JPEG, WEBP, PDF upload or an https:// link.',
      };
    }
  }

  return {
    ok: true,
    evidence: {
      evidenceType,
      evidenceReference,
      ...(gstNumber ? { gstNumber } : {}),
      ...(documentName ? { documentName } : {}),
      ...(documentUrl ? { documentUrl } : {}),
      submittedAt: nowIso,
    },
  };
}

export function canApproveBrokerMembership(role: UserRole, status: AccountStatus): boolean {
  if (status !== 'Active') return false;
  return role === UserRole.SUPER_ADMIN || role === UserRole.ADMIN;
}

export function requestBrokerMembershipUpgrade(
  profile: BrokerProfile,
  actor: { id: string; name: string },
  input: { tier?: unknown; note?: unknown },
  nowIso = new Date().toISOString(),
):
  | { ok: true; profile: BrokerProfile }
  | { ok: false; statusCode: number; code: string; message: string } {
  if (profile.verificationStatus !== 'Verified' || profile.accessStatus !== 'Active') {
    return {
      ok: false,
      statusCode: 400,
      code: 'VERIFICATION_REQUIRED',
      message: 'Complete TLC broker verification before requesting a membership upgrade.',
    };
  }
  if (input.tier !== 'Basic' && input.tier !== 'Pro') {
    return {
      ok: false,
      statusCode: 400,
      code: 'INVALID_MEMBERSHIP_TIER',
      message: 'Requested membership tier must be Basic or Pro.',
    };
  }
  const requestedTier = input.tier;
  const note = typeof input.note === 'string' && input.note.trim() ? input.note.trim().slice(0, 280) : undefined;
  return {
    ok: true,
    profile: {
      ...profile,
      membershipRequest: {
        requestedTier,
        requestedByAccountId: actor.id,
        requestedByName: actor.name,
        ...(note ? { note } : {}),
        status: 'Pending Admin Approval',
        requestedAt: nowIso,
      },
      updatedAt: nowIso.slice(0, 10),
    },
  };
}

export interface AdminMembershipMutationInput {
  decision?: 'Approved' | 'Rejected';
  tier?: BrokerMembershipTier;
  deltaCredits?: number;
  entryType?: BrokerCreditLedgerEntry['entryType'];
  reason?: string;
}

export function applyBrokerMembershipDecision(
  profile: BrokerProfile,
  actor: { id: string; name: string; role: UserRole },
  input: AdminMembershipMutationInput,
  nowIso = new Date().toISOString(),
):
  | { ok: true; profile: BrokerProfile; entry: BrokerCreditLedgerEntry | null }
  | { ok: false; statusCode: number; code: string; message: string } {
  const reason = typeof input.reason === 'string' ? input.reason.trim() : '';
  if (!reason) {
    return {
      ok: false,
      statusCode: 400,
      code: 'REASON_REQUIRED',
      message: 'Provide an audit reason for membership or contact-credit updates.',
    };
  }

  const currentBalance = Math.max(0, Math.floor(Number(profile.contactCreditsBalance) || 0));
  const currentTier = normalizeBrokerMembershipTier(profile.membershipTier);
  const existingLedger = Array.isArray(profile.creditLedger) ? profile.creditLedger : [];
  const today = nowIso.slice(0, 10);

  if (input.decision === 'Rejected') {
    if (!profile.membershipRequest) {
      return {
        ok: false,
        statusCode: 400,
        code: 'NO_PENDING_REQUEST',
        message: 'No pending membership request to reject.',
      };
    }
    return {
      ok: true,
      entry: null,
      profile: {
        ...profile,
        membershipRequest: {
          ...profile.membershipRequest,
          status: 'Rejected',
          reviewedAt: nowIso,
          reviewedBy: actor.name,
          reviewNote: reason,
        },
        updatedAt: today,
      },
    };
  }

  const nextTier =
    input.tier !== undefined
      ? normalizeBrokerMembershipTier(input.tier)
      : input.decision === 'Approved' && profile.membershipRequest
        ? profile.membershipRequest.requestedTier
        : currentTier;

  const explicitDelta =
    input.deltaCredits !== undefined ? Math.trunc(Number(input.deltaCredits)) : undefined;
  if (explicitDelta !== undefined && !Number.isFinite(explicitDelta)) {
    return {
      ok: false,
      statusCode: 400,
      code: 'INVALID_CREDITS_DELTA',
      message: 'deltaCredits must be a finite integer.',
    };
  }

  const tierChanged = nextTier !== currentTier;
  const allocatedDelta =
    explicitDelta !== undefined
      ? explicitDelta
      : tierChanged
        ? BROKER_MEMBERSHIP_PLANS[nextTier].monthlyContactCredits
        : 0;

  const nextBalance = currentBalance + allocatedDelta;
  if (nextBalance < 0) {
    return {
      ok: false,
      statusCode: 400,
      code: 'INSUFFICIENT_CONTACT_CREDITS',
      message: 'Contact credit balance cannot become negative.',
    };
  }

  const entryType: BrokerCreditLedgerEntry['entryType'] =
    input.entryType && VALID_LEDGER_ENTRY_TYPES.has(input.entryType)
      ? input.entryType
      : allocatedDelta < 0
        ? 'Debit'
        : tierChanged && explicitDelta === undefined
          ? 'Tier Allocation'
          : 'Grant';

  let entry: BrokerCreditLedgerEntry | null = null;
  let nextLedger = existingLedger;
  if (allocatedDelta !== 0 || tierChanged) {
    entry = {
      id: `BCR-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      entryType,
      deltaCredits: allocatedDelta,
      balanceAfter: nextBalance,
      reason,
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.role,
      createdAt: nowIso,
    };
    nextLedger = [entry, ...existingLedger].slice(0, MAX_LEDGER_HISTORY);
  }

  const nextRequest =
    input.decision === 'Approved' && profile.membershipRequest
      ? {
          ...profile.membershipRequest,
          status: 'Approved' as const,
          reviewedAt: nowIso,
          reviewedBy: actor.name,
          reviewNote: reason,
        }
      : profile.membershipRequest;

  return {
    ok: true,
    entry,
    profile: {
      ...profile,
      membershipTier: nextTier,
      contactCreditsBalance: nextBalance,
      ...(nextRequest ? { membershipRequest: nextRequest } : {}),
      creditLedger: nextLedger,
      updatedAt: today,
    },
  };
}
