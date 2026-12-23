import { Router, type Request, type Response } from 'express';
import crypto from 'node:crypto';
import { UserRole } from '../src/types/tlc.js';

export type CollaborationKind = 'Property Sourcing' | 'Client Requirement' | 'Co-Brokerage';
export type CollaborationStatus = 'Pending' | 'Accepted' | 'Declined' | 'Withdrawn' | 'Reported' | 'Blocked';
export type DisputeStatus =
  | 'Open'
  | 'Under Review'
  | 'Resolved - Claimant'
  | 'Resolved - Respondent'
  | 'Dismissed';

export interface BrokerCollaborationRecord {
  id: string;
  requesterId: string;
  requesterName: string;
  requesterCompany?: string;
  targetBrokerId: string;
  targetBrokerName: string;
  kind: CollaborationKind;
  referenceCode?: string;
  title: string;
  notes: string;
  proposedSplit?: string;
  status: CollaborationStatus;
  contactShared: boolean;
  reportReason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ReferralDisputeRecord {
  id: string;
  claimantId: string;
  claimantName: string;
  respondentId?: string;
  leadOrPropertyRef: string;
  referralToken?: string;
  reason: string;
  evidenceNotes: string;
  status: DisputeStatus;
  resolutionNotes?: string;
  resolvedBy?: string;
  resolvedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CollaborationPrincipal {
  userId: string;
  name: string;
  company?: string;
  role: UserRole;
  status: string;
  tokenVerified: boolean;
}

export interface BrokerCollaborationStore {
  listCollaborations(actorId: string, isStaff: boolean): Promise<BrokerCollaborationRecord[]>;
  getCollaboration(id: string): Promise<BrokerCollaborationRecord | null>;
  createCollaboration(record: BrokerCollaborationRecord): Promise<BrokerCollaborationRecord>;
  updateCollaboration(
    id: string,
    patch: Partial<Pick<BrokerCollaborationRecord, 'status' | 'contactShared' | 'reportReason' | 'updatedAt'>>,
  ): Promise<BrokerCollaborationRecord | null>;
  listDisputes(actorId: string, isStaff: boolean): Promise<ReferralDisputeRecord[]>;
  getDispute(id: string): Promise<ReferralDisputeRecord | null>;
  createDispute(record: ReferralDisputeRecord): Promise<ReferralDisputeRecord>;
  updateDispute(
    id: string,
    patch: Partial<Pick<ReferralDisputeRecord, 'status' | 'resolutionNotes' | 'resolvedBy' | 'resolvedAt' | 'updatedAt'>>,
  ): Promise<ReferralDisputeRecord | null>;
}

const VALID_KINDS = new Set<CollaborationKind>(['Property Sourcing', 'Client Requirement', 'Co-Brokerage']);
const VALID_DISPUTE_REVIEW_STATUSES = new Set<DisputeStatus>([
  'Under Review',
  'Resolved - Claimant',
  'Resolved - Respondent',
  'Dismissed',
]);

function isActiveStaff(p: CollaborationPrincipal): boolean {
  if (!p.tokenVerified || p.status !== 'Active') return false;
  return (
    p.role === UserRole.SUPER_ADMIN ||
    p.role === UserRole.ADMIN ||
    p.role === UserRole.COMMERCIAL_MANAGER ||
    p.role === UserRole.SALES_EXECUTIVE ||
    p.role === UserRole.INVENTORY_MANAGER
  );
}

function canUseBrokerCollab(p: CollaborationPrincipal): boolean {
  if (!p.tokenVerified) return false;
  if (isActiveStaff(p)) return true;
  return p.role === UserRole.BROKER && (p.status === 'Active' || p.status === 'Pending');
}

export function createInMemoryBrokerCollaborationStore(): BrokerCollaborationStore {
  const collaborations: BrokerCollaborationRecord[] = [];
  const disputes: ReferralDisputeRecord[] = [];

  return {
    async listCollaborations(actorId, isStaff) {
      return collaborations
        .filter((c) => isStaff || c.requesterId === actorId || c.targetBrokerId === actorId)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    },
    async getCollaboration(id) {
      return collaborations.find((c) => c.id === id) ?? null;
    },
    async createCollaboration(record) {
      collaborations.unshift(record);
      return record;
    },
    async updateCollaboration(id, patch) {
      const idx = collaborations.findIndex((c) => c.id === id);
      if (idx === -1) return null;
      collaborations[idx] = { ...collaborations[idx], ...patch };
      return collaborations[idx];
    },
    async listDisputes(actorId, isStaff) {
      return disputes
        .filter((d) => isStaff || d.claimantId === actorId || d.respondentId === actorId)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    },
    async getDispute(id) {
      return disputes.find((d) => d.id === id) ?? null;
    },
    async createDispute(record) {
      disputes.unshift(record);
      return record;
    },
    async updateDispute(id, patch) {
      const idx = disputes.findIndex((d) => d.id === id);
      if (idx === -1) return null;
      disputes[idx] = { ...disputes[idx], ...patch };
      return disputes[idx];
    },
  };
}

export function createBrokerCollaborationRouter(deps: {
  store: BrokerCollaborationStore;
  getPrincipal: (req: Request) => CollaborationPrincipal | null;
}): Router {
  const router = Router();

  const requireVerified = (req: Request, res: Response): CollaborationPrincipal | null => {
    const p = deps.getPrincipal(req);
    if (!p || !p.tokenVerified) {
      res.status(401).json({ ok: false, message: 'Authentication required.' });
      return null;
    }
    if (!canUseBrokerCollab(p)) {
      res.status(403).json({ ok: false, message: 'Restricted to Brokers and authorized TLC staff.' });
      return null;
    }
    return p;
  };

  router.get('/collaborations', async (req, res) => {
    const p = requireVerified(req, res);
    if (!p) return;
    const items = await deps.store.listCollaborations(p.userId, isActiveStaff(p));
    res.json({ ok: true, count: items.length, items });
  });

  router.post('/collaborations', async (req, res) => {
    const p = requireVerified(req, res);
    if (!p) return;
    const body = (req.body ?? {}) as Partial<BrokerCollaborationRecord>;
    const targetBrokerId = String(body.targetBrokerId || '').trim();
    const targetBrokerName = String(body.targetBrokerName || '').trim();
    const title = String(body.title || '').trim();
    const kind = body.kind && VALID_KINDS.has(body.kind) ? body.kind : 'Co-Brokerage';
    const referenceCode = body.referenceCode ? String(body.referenceCode).trim() : undefined;

    if (!targetBrokerId || !targetBrokerName || !title) {
      res.status(400).json({ ok: false, message: 'Target broker and collaboration title are required.' });
      return;
    }
    if (targetBrokerId === p.userId) {
      res.status(400).json({ ok: false, message: 'Cannot initiate a collaboration request with yourself.' });
      return;
    }

    const existing = await deps.store.listCollaborations(p.userId, false);
    const duplicate = existing.find(
      (c) =>
        c.status === 'Pending' &&
        c.requesterId === p.userId &&
        c.targetBrokerId === targetBrokerId &&
        (c.referenceCode || '') === (referenceCode || ''),
    );
    if (duplicate) {
      res.status(409).json({
        ok: false,
        message: 'An active collaboration request already exists for this partner and reference.',
      });
      return;
    }

    const now = new Date().toISOString();
    const record: BrokerCollaborationRecord = {
      id: `collab-${crypto.randomUUID().slice(0, 10)}`,
      requesterId: p.userId,
      requesterName: p.name,
      requesterCompany: p.company,
      targetBrokerId,
      targetBrokerName,
      kind,
      referenceCode,
      title,
      notes: String(body.notes || '').trim(),
      proposedSplit: body.proposedSplit ? String(body.proposedSplit).trim() : undefined,
      status: 'Pending',
      contactShared: false,
      createdAt: now,
      updatedAt: now,
    };

    const created = await deps.store.createCollaboration(record);
    res.status(201).json({ ok: true, collaboration: created });
  });

  router.patch('/collaborations/:id', async (req, res) => {
    const p = requireVerified(req, res);
    if (!p) return;
    const existing = await deps.store.getCollaboration(req.params.id);
    if (!existing) {
      res.status(404).json({ ok: false, message: 'Collaboration request not found.' });
      return;
    }
    const staff = isActiveStaff(p);
    const isRequester = existing.requesterId === p.userId;
    const isTarget = existing.targetBrokerId === p.userId;
    if (!staff && !isRequester && !isTarget) {
      res.status(403).json({ ok: false, message: 'You do not have permission to update this collaboration.' });
      return;
    }

    const action = String(req.body?.action || '').trim();
    const reportReason = req.body?.reportReason ? String(req.body.reportReason).trim() : undefined;
    const now = new Date().toISOString();

    if (action === 'Accept' || action === 'Decline') {
      if (!isTarget && !staff) {
        res.status(403).json({ ok: false, message: 'Only the receiving broker can accept or decline.' });
        return;
      }
      if (existing.status !== 'Pending') {
        res.status(400).json({ ok: false, message: `Cannot ${action.toLowerCase()} a ${existing.status} request.` });
        return;
      }
      const updated = await deps.store.updateCollaboration(existing.id, {
        status: action === 'Accept' ? 'Accepted' : 'Declined',
        contactShared: action === 'Accept',
        updatedAt: now,
      });
      res.json({ ok: true, collaboration: updated });
      return;
    }

    if (action === 'Withdraw') {
      if (!isRequester && !staff) {
        res.status(403).json({ ok: false, message: 'Only the requesting broker can withdraw.' });
        return;
      }
      if (existing.status !== 'Pending') {
        res.status(400).json({ ok: false, message: 'Only pending requests can be withdrawn.' });
        return;
      }
      const updated = await deps.store.updateCollaboration(existing.id, {
        status: 'Withdrawn',
        contactShared: false,
        updatedAt: now,
      });
      res.json({ ok: true, collaboration: updated });
      return;
    }

    if (action === 'Report' || action === 'Block') {
      if (action === 'Report' && !reportReason) {
        res.status(400).json({ ok: false, message: 'A reason is required when reporting a broker.' });
        return;
      }
      const updated = await deps.store.updateCollaboration(existing.id, {
        status: action === 'Report' ? 'Reported' : 'Blocked',
        contactShared: false,
        reportReason: reportReason || (action === 'Block' ? 'Blocked by participant' : undefined),
        updatedAt: now,
      });
      res.json({ ok: true, collaboration: updated });
      return;
    }

    res.status(400).json({ ok: false, message: 'Unsupported collaboration action.' });
  });

  router.get('/disputes', async (req, res) => {
    const p = requireVerified(req, res);
    if (!p) return;
    const items = await deps.store.listDisputes(p.userId, isActiveStaff(p));
    res.json({ ok: true, count: items.length, items });
  });

  router.post('/disputes', async (req, res) => {
    const p = requireVerified(req, res);
    if (!p) return;
    const body = (req.body ?? {}) as Partial<ReferralDisputeRecord>;
    const leadOrPropertyRef = String(body.leadOrPropertyRef || '').trim();
    const reason = String(body.reason || '').trim();
    if (!leadOrPropertyRef || !reason) {
      res.status(400).json({ ok: false, message: 'Lead/property reference and dispute reason are required.' });
      return;
    }
    const now = new Date().toISOString();
    const record: ReferralDisputeRecord = {
      id: `disp-${crypto.randomUUID().slice(0, 10)}`,
      claimantId: p.userId,
      claimantName: p.name,
      respondentId: body.respondentId ? String(body.respondentId).trim() : undefined,
      leadOrPropertyRef,
      referralToken: body.referralToken ? String(body.referralToken).trim() : undefined,
      reason,
      evidenceNotes: String(body.evidenceNotes || '').trim(),
      status: 'Open',
      createdAt: now,
      updatedAt: now,
    };
    const created = await deps.store.createDispute(record);
    res.status(201).json({ ok: true, dispute: created });
  });

  router.patch('/disputes/:id/review', async (req, res) => {
    const p = requireVerified(req, res);
    if (!p) return;
    if (!isActiveStaff(p)) {
      res.status(403).json({ ok: false, message: 'Only authorized TLC staff can review referral disputes.' });
      return;
    }
    const existing = await deps.store.getDispute(req.params.id);
    if (!existing) {
      res.status(404).json({ ok: false, message: 'Referral dispute not found.' });
      return;
    }
    const status = req.body?.status as DisputeStatus;
    if (!status || !VALID_DISPUTE_REVIEW_STATUSES.has(status)) {
      res.status(400).json({ ok: false, message: 'Valid dispute review status is required.' });
      return;
    }
    const resolutionNotes = String(req.body?.resolutionNotes || '').trim();
    const now = new Date().toISOString();
    const updated = await deps.store.updateDispute(existing.id, {
      status,
      resolutionNotes: resolutionNotes || undefined,
      resolvedBy: p.userId,
      resolvedAt: now,
      updatedAt: now,
    });
    res.json({ ok: true, dispute: updated });
  });

  return router;
}
