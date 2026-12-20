import { Router, type Request } from 'express';
import crypto from 'node:crypto';
import { UserRole } from '../src/types/tlc.js';
import { createAuditTimelineEvent, type AuditTimelineEvent } from '../src/utils/attributionTimeline.js';

export type IntakeType = 'Commercial Project' | 'Commercial Property' | 'Land';
export type IntakeScope = 'All' | IntakeType;
export type IntakeSubmissionStatus = 'Submitted' | 'Needs Revision' | 'Approved' | 'Rejected';

export interface IntakeInvitationRecord {
  id: string;
  tokenHash: string;
  intakeScope: IntakeScope;
  createdBy: string;
  createdByRole: string;
  label: string;
  expiresAt: string;
  revokedAt?: string;
  createdAt: string;
}

export interface IntakeSubmissionRecord {
  id: string;
  intakeType: IntakeType;
  referenceCode: string;
  submittedById: string;
  submittedByRole: string;
  invitationId?: string;
  canonicalProjectId?: string;
  title: string;
  locality: string;
  payload: Record<string, unknown>;
  status: IntakeSubmissionStatus;
  reviewReason?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  auditTimeline: AuditTimelineEvent[];
  createdAt: string;
  updatedAt: string;
}

export interface SourcingIntakePrincipal {
  userId: string;
  role: UserRole;
  status: string;
  tokenVerified: boolean;
}

export interface SourcingIntakeStore {
  createInvitation(inv: IntakeInvitationRecord): Promise<IntakeInvitationRecord>;
  findInvitationByHash(tokenHash: string): Promise<IntakeInvitationRecord | null>;
  listInvitations(actorId: string, isAdmin: boolean): Promise<IntakeInvitationRecord[]>;
  revokeInvitation(id: string, actorId: string, isAdmin: boolean): Promise<IntakeInvitationRecord | null>;
  createSubmission(sub: IntakeSubmissionRecord): Promise<IntakeSubmissionRecord>;
  getSubmission(id: string): Promise<IntakeSubmissionRecord | null>;
  listSubmissions(actorId: string, isAdmin: boolean): Promise<IntakeSubmissionRecord[]>;
  reviewSubmission(args: {
    id: string;
    status: 'Approved' | 'Needs Revision' | 'Rejected';
    reason: string;
    reviewerId: string;
    canonicalProjectId?: string;
    event: AuditTimelineEvent;
  }): Promise<IntakeSubmissionRecord | null>;
}

export function hashIntakeToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function createInMemorySourcingIntakeStore(): SourcingIntakeStore {
  const invitations: IntakeInvitationRecord[] = [];
  const submissions: IntakeSubmissionRecord[] = [];

  return {
    async createInvitation(inv) {
      const copy = structuredClone(inv);
      invitations.unshift(copy);
      return structuredClone(copy);
    },
    async findInvitationByHash(tokenHash) {
      const found = invitations.find((i) => i.tokenHash === tokenHash);
      return found ? structuredClone(found) : null;
    },
    async listInvitations(actorId, isAdmin) {
      return structuredClone(isAdmin ? invitations : invitations.filter((i) => i.createdBy === actorId));
    },
    async revokeInvitation(id, actorId, isAdmin) {
      const found = invitations.find((i) => i.id === id);
      if (!found) return null;
      if (!isAdmin && found.createdBy !== actorId) return null;
      found.revokedAt = new Date().toISOString();
      return structuredClone(found);
    },
    async createSubmission(sub) {
      const copy = structuredClone(sub);
      submissions.unshift(copy);
      return structuredClone(copy);
    },
    async getSubmission(id) {
      const found = submissions.find((s) => s.id === id);
      return found ? structuredClone(found) : null;
    },
    async listSubmissions(actorId, isAdmin) {
      return structuredClone(isAdmin ? submissions : submissions.filter((s) => s.submittedById === actorId));
    },
    async reviewSubmission({ id, status, reason, reviewerId, canonicalProjectId, event }) {
      const found = submissions.find((s) => s.id === id);
      if (!found) return null;
      const now = new Date().toISOString();
      found.status = status;
      found.reviewReason = reason;
      found.reviewedBy = reviewerId;
      found.reviewedAt = now;
      if (canonicalProjectId) found.canonicalProjectId = canonicalProjectId;
      found.auditTimeline = [...found.auditTimeline, event];
      found.updatedAt = now;
      return structuredClone(found);
    },
  };
}

const VALID_TYPES = new Set<IntakeType>(['Commercial Project', 'Commercial Property', 'Land']);
const VALID_SCOPES = new Set<IntakeScope>(['All', 'Commercial Project', 'Commercial Property', 'Land']);

export function createSourcingIntakeRouter(deps: {
  store: SourcingIntakeStore;
  getPrincipal: (req: Request) => SourcingIntakePrincipal | null;
}) {
  const router = Router();
  const isAdminRole = (role: UserRole) =>
    role === UserRole.SUPER_ADMIN || role === UserRole.ADMIN || role === UserRole.COMMERCIAL_MANAGER;

  router.post('/invitations', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const p = deps.getPrincipal(req);
    if (!p || !p.tokenVerified) {
      res.status(401).json({ ok: false, message: 'Authentication required.' });
      return;
    }
    if (p.status !== 'Active') {
      res.status(403).json({ ok: false, message: 'Active account required to create intake invitations.' });
      return;
    }
    const allowedRoles = [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.COMMERCIAL_MANAGER, UserRole.BROKER, UserRole.DEVELOPER];
    if (!allowedRoles.includes(p.role)) {
      res.status(403).json({ ok: false, message: 'Insufficient role permissions for intake invitations.' });
      return;
    }

    const body = (req.body ?? {}) as { intakeScope?: unknown; label?: unknown; expiresInHours?: unknown };
    const intakeScope = (VALID_SCOPES.has(body.intakeScope as IntakeScope) ? body.intakeScope : 'All') as IntakeScope;
    const label = typeof body.label === 'string' ? body.label.trim().slice(0, 120) : '';
    const hours = typeof body.expiresInHours === 'number' && body.expiresInHours >= 1 && body.expiresInHours <= 720
      ? body.expiresInHours
      : 72;

    const rawToken = `tlc_inv_${crypto.randomBytes(24).toString('hex')}`;
    const tokenHash = hashIntakeToken(rawToken);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + hours * 3_600_000).toISOString();

    const record: IntakeInvitationRecord = {
      id: `inv_${crypto.randomUUID()}`,
      tokenHash,
      intakeScope,
      createdBy: p.userId,
      createdByRole: p.role,
      label,
      expiresAt,
      createdAt: now.toISOString(),
    };

    try {
      const saved = await deps.store.createInvitation(record);
      res.status(201).json({
        ok: true,
        data: {
          invitation: {
            id: saved.id,
            intakeScope: saved.intakeScope,
            label: saved.label,
            expiresAt: saved.expiresAt,
            createdAt: saved.createdAt,
          },
          inviteToken: rawToken,
        },
      });
    } catch {
      res.status(503).json({ ok: false, message: 'Sourcing intake storage unavailable.' });
    }
  });

  router.get('/invitations', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const p = deps.getPrincipal(req);
    if (!p || !p.tokenVerified) {
      res.status(401).json({ ok: false, message: 'Authentication required.' });
      return;
    }
    if (p.status !== 'Active' || !p.userId?.trim()) {
      res.status(403).json({ ok: false, message: 'Active account required.' });
      return;
    }
    try {
      const list = await deps.store.listInvitations(p.userId, isAdminRole(p.role));
      res.json({
        ok: true,
        data: {
          items: list.map(({ tokenHash: _omit, ...rest }) => rest),
        },
      });
    } catch {
      res.status(503).json({ ok: false, message: 'Sourcing intake storage unavailable.' });
    }
  });

  router.post('/invitations/:id/revoke', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const p = deps.getPrincipal(req);
    if (!p || !p.tokenVerified) {
      res.status(401).json({ ok: false, message: 'Authentication required.' });
      return;
    }
    if (p.status !== 'Active' || !p.userId?.trim()) {
      res.status(403).json({ ok: false, message: 'Active account required.' });
      return;
    }
    try {
      const updated = await deps.store.revokeInvitation(
        String(req.params.id),
        p.userId,
        isAdminRole(p.role),
      );
      if (!updated) {
        res.status(404).json({ ok: false, message: 'Invitation not found or not authorized.' });
        return;
      }
      res.json({ ok: true, data: { id: updated.id, revokedAt: updated.revokedAt } });
    } catch {
      res.status(503).json({ ok: false, message: 'Sourcing intake storage unavailable.' });
    }
  });

  router.get('/validate', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const rawToken = typeof req.query.token === 'string' ? req.query.token.trim() : '';
    if (!rawToken) {
      res.status(400).json({ ok: false, message: 'Invitation token is required.' });
      return;
    }
    try {
      const inv = await deps.store.findInvitationByHash(hashIntakeToken(rawToken));
      if (!inv) {
        res.status(401).json({ ok: false, code: 'INVALID_TOKEN', message: 'Invalid intake invitation token.' });
        return;
      }
      if (inv.revokedAt || Date.parse(inv.expiresAt) <= Date.now()) {
        res.status(410).json({ ok: false, code: 'EXPIRED_OR_REVOKED', message: 'This intake invitation has expired or been revoked.' });
        return;
      }
      res.json({
        ok: true,
        data: {
          intakeScope: inv.intakeScope,
          label: inv.label,
          expiresAt: inv.expiresAt,
        },
      });
    } catch {
      res.status(503).json({ ok: false, message: 'Sourcing intake storage unavailable.' });
    }
  });

  router.post('/submissions', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const p = deps.getPrincipal(req);
    const body = (req.body ?? {}) as {
      inviteToken?: unknown;
      intakeType?: unknown;
      canonicalProjectId?: unknown;
      title?: unknown;
      locality?: unknown;
      payload?: unknown;
    };
    const headerToken = typeof req.headers['x-tlc-intake-token'] === 'string' ? req.headers['x-tlc-intake-token'].trim() : '';
    const rawToken = headerToken || (typeof body.inviteToken === 'string' ? body.inviteToken.trim() : '');

    let actorId = '';
    let actorRole = '';
    let invitationId: string | undefined;

    try {
      if (p && p.tokenVerified && p.status === 'Active' && p.userId?.trim()) {
        actorId = p.userId;
        actorRole = p.role;
      } else if (rawToken) {
        const inv = await deps.store.findInvitationByHash(hashIntakeToken(rawToken));
        if (!inv) {
          res.status(401).json({ ok: false, code: 'INVALID_TOKEN', message: 'Invalid intake invitation token.' });
          return;
        }
        if (inv.revokedAt || Date.parse(inv.expiresAt) <= Date.now()) {
          res.status(410).json({ ok: false, code: 'EXPIRED_OR_REVOKED', message: 'Intake invitation expired or revoked.' });
          return;
        }
        if (inv.intakeScope !== 'All' && inv.intakeScope !== body.intakeType) {
          res.status(403).json({ ok: false, message: `Invitation is scoped to ${inv.intakeScope} only.` });
          return;
        }
        actorId = `invite:${inv.id}`;
        actorRole = 'External Intake Invitee';
        invitationId = inv.id;
      } else {
        res.status(401).json({ ok: false, message: 'Authentication or valid intake invitation token is required.' });
        return;
      }

      const intakeType = body.intakeType as IntakeType;
      const title = typeof body.title === 'string' ? body.title.trim() : '';
      const locality = typeof body.locality === 'string' ? body.locality.trim() : '';
      const payload = (body.payload && typeof body.payload === 'object' && !Array.isArray(body.payload))
        ? (body.payload as Record<string, unknown>)
        : {};

      if (!VALID_TYPES.has(intakeType) || !title || !locality) {
        res.status(400).json({ ok: false, message: 'intakeType, title, and locality are required.' });
        return;
      }

      // Per-type domain validations
      if (intakeType === 'Commercial Project') {
        const isSoldOut = payload.saleOrLeaseStatus === 'Sold Out';
        const pocs = Array.isArray(payload.pocs) ? (payload.pocs as Array<{ role?: string }>) : [];
        if (isSoldOut && pocs.some((c) => c?.role === 'Sourcing manager')) {
          res.status(409).json({
            ok: false,
            message: 'Sold-out projects route leasing/resale enquiries to TLC and cannot assign a Sourcing manager.',
          });
          return;
        }
      } else if (intakeType === 'Land') {
        if (!payload.areaValue || !payload.areaUnit) {
          res.status(400).json({ ok: false, message: 'Land submissions require areaValue and areaUnit.' });
          return;
        }
      }

      const now = new Date().toISOString();
      const refCode = `TLC-INT-${Date.now().toString().slice(-6)}`;
      const submission: IntakeSubmissionRecord = {
        id: `int_${crypto.randomUUID()}`,
        intakeType,
        referenceCode: refCode,
        submittedById: actorId,
        submittedByRole: actorRole,
        ...(invitationId ? { invitationId } : {}),
        ...(typeof body.canonicalProjectId === 'string' && body.canonicalProjectId.trim()
          ? { canonicalProjectId: body.canonicalProjectId.trim() }
          : {}),
        title,
        locality,
        payload,
        status: 'Submitted',
        auditTimeline: [
          createAuditTimelineEvent({
            action: 'Created',
            actorId,
            actorRole,
            status: 'Draft',
            timestampUtc: now,
          }),
          createAuditTimelineEvent({
            action: 'Submitted',
            actorId,
            actorRole,
            status: 'Submitted',
            timestampUtc: now,
          }),
        ],
        createdAt: now,
        updatedAt: now,
      };

      const saved = await deps.store.createSubmission(submission);
      res.status(201).json({ ok: true, data: { submission: saved } });
    } catch {
      res.status(503).json({ ok: false, message: 'Sourcing intake storage unavailable.' });
    }
  });

  router.get('/submissions', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const p = deps.getPrincipal(req);
    if (!p || !p.tokenVerified) {
      res.status(401).json({ ok: false, message: 'Authentication required.' });
      return;
    }
    if (p.status !== 'Active' || !p.userId?.trim()) {
      res.status(403).json({ ok: false, message: 'Active account required.' });
      return;
    }
    try {
      const items = await deps.store.listSubmissions(p.userId, isAdminRole(p.role));
      res.json({ ok: true, data: { items } });
    } catch {
      res.status(503).json({ ok: false, message: 'Sourcing intake storage unavailable.' });
    }
  });

  router.patch('/submissions/:id/review', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const p = deps.getPrincipal(req);
    if (!p || !p.tokenVerified) {
      res.status(401).json({ ok: false, message: 'Authentication required.' });
      return;
    }
    if (!isAdminRole(p.role) || p.status !== 'Active' || !p.userId?.trim()) {
      res.status(403).json({ ok: false, message: 'Only active TLC admins/managers can review intake submissions.' });
      return;
    }

    const body = (req.body ?? {}) as { status?: unknown; reason?: unknown; canonicalProjectId?: unknown };
    const status = body.status as 'Approved' | 'Needs Revision' | 'Rejected';
    const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
    if (!['Approved', 'Needs Revision', 'Rejected'].includes(status) || reason.length < 3) {
      res.status(400).json({ ok: false, message: 'Valid review status and reason (min 3 characters) are required.' });
      return;
    }

    const event = createAuditTimelineEvent({
      action: 'Reviewed',
      actorId: p.userId,
      actorRole: p.role,
      status,
      reason,
    });
    try {
      const updated = await deps.store.reviewSubmission({
        id: String(req.params.id),
        status,
        reason,
        reviewerId: p.userId,
        canonicalProjectId: typeof body.canonicalProjectId === 'string' ? body.canonicalProjectId.trim() || undefined : undefined,
        event,
      });
      if (!updated) {
        res.status(404).json({ ok: false, message: 'Intake submission not found.' });
        return;
      }
      res.json({ ok: true, data: { submission: updated } });
    } catch {
      res.status(503).json({ ok: false, message: 'Sourcing intake storage unavailable.' });
    }
  });

  return router;
}
