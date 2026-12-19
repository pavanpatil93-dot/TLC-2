import { Router, type Request } from 'express';
import crypto from 'node:crypto';
import { UserRole } from '../src/types/tlc.js';

export type BetaFeedbackCategory =
  | 'Bug'
  | 'UX / Mobile'
  | 'Data / Attribution'
  | 'Intake Flow'
  | 'Feature Request';

export type BetaFeedbackStatus = 'Submitted' | 'Acknowledged' | 'Resolved';

export interface BetaFeedbackRecord {
  id: string;
  actorId: string;
  actorRole: string;
  category: BetaFeedbackCategory;
  screen: string;
  description: string;
  consentedContact?: string;
  status: BetaFeedbackStatus;
  adminNote?: string;
  createdAt: string;
  updatedAt: string;
}

export interface BetaFeedbackPrincipal {
  userId: string;
  role: UserRole;
  status: string;
  tokenVerified: boolean;
}

export interface BetaFeedbackStore {
  create(record: BetaFeedbackRecord): Promise<BetaFeedbackRecord>;
  listAll(): Promise<BetaFeedbackRecord[]>;
  listByActor(actorId: string): Promise<BetaFeedbackRecord[]>;
  acknowledge(id: string, status: BetaFeedbackStatus, adminNote?: string): Promise<BetaFeedbackRecord | null>;
}

const VALID_CATEGORIES = new Set<BetaFeedbackCategory>([
  'Bug',
  'UX / Mobile',
  'Data / Attribution',
  'Intake Flow',
  'Feature Request',
]);

export function createInMemoryBetaFeedbackStore(): BetaFeedbackStore {
  const items: BetaFeedbackRecord[] = [];
  return {
    async create(record) {
      const copy = structuredClone(record);
      items.unshift(copy);
      return structuredClone(copy);
    },
    async listAll() {
      return structuredClone(items);
    },
    async listByActor(actorId) {
      return structuredClone(items.filter((i) => i.actorId === actorId));
    },
    async acknowledge(id, status, adminNote) {
      const found = items.find((i) => i.id === id);
      if (!found) return null;
      found.status = status;
      if (adminNote !== undefined) found.adminNote = adminNote;
      found.updatedAt = new Date().toISOString();
      return structuredClone(found);
    },
  };
}

export function createBetaFeedbackRouter(deps: {
  store: BetaFeedbackStore;
  getPrincipal: (req: Request) => BetaFeedbackPrincipal | null;
}) {
  const router = Router();
  const isAdminRole = (role: UserRole) =>
    role === UserRole.SUPER_ADMIN || role === UserRole.ADMIN || role === UserRole.COMMERCIAL_MANAGER;

  router.post('/', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const p = deps.getPrincipal(req);
    if (!p || !p.tokenVerified) {
      res.status(401).json({ ok: false, message: 'Authentication required to submit beta feedback.' });
      return;
    }

    const body = (req.body ?? {}) as {
      category?: unknown;
      screen?: unknown;
      description?: unknown;
      consentedContact?: unknown;
    };
    const category = body.category as BetaFeedbackCategory;
    const screen = typeof body.screen === 'string' ? body.screen.trim().slice(0, 80) : '';
    const description = typeof body.description === 'string' ? body.description.trim().slice(0, 1500) : '';
    const consentedContact =
      typeof body.consentedContact === 'string' && body.consentedContact.trim()
        ? body.consentedContact.trim().slice(0, 120)
        : undefined;

    if (!VALID_CATEGORIES.has(category) || !screen || description.length < 5) {
      res.status(400).json({
        ok: false,
        message: 'Valid category, screen name, and description (min 5 characters) are required.',
      });
      return;
    }

    const now = new Date().toISOString();
    const record: BetaFeedbackRecord = {
      id: `fb_${crypto.randomUUID()}`,
      actorId: p.userId,
      actorRole: p.role,
      category,
      screen,
      description,
      ...(consentedContact ? { consentedContact } : {}),
      status: 'Submitted',
      createdAt: now,
      updatedAt: now,
    };

    const saved = await deps.store.create(record);
    res.status(201).json({
      ok: true,
      data: {
        feedback: saved,
        acknowledgment: 'Feedback recorded in TLC Beta queue. Thank you for helping improve Broker Beta.',
      },
    });
  });

  router.get('/', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const p = deps.getPrincipal(req);
    if (!p || !p.tokenVerified) {
      res.status(401).json({ ok: false, message: 'Authentication required.' });
      return;
    }
    const items = isAdminRole(p.role) && p.status === 'Active'
      ? await deps.store.listAll()
      : await deps.store.listByActor(p.userId);
    res.json({ ok: true, data: { items } });
  });

  router.patch('/:id/ack', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const p = deps.getPrincipal(req);
    if (!p || !p.tokenVerified) {
      res.status(401).json({ ok: false, message: 'Authentication required.' });
      return;
    }
    if (!isAdminRole(p.role) || p.status !== 'Active') {
      res.status(403).json({ ok: false, message: 'Only active TLC admins/managers can acknowledge feedback.' });
      return;
    }
    const body = (req.body ?? {}) as { status?: unknown; adminNote?: unknown };
    const status = body.status === 'Resolved' ? 'Resolved' : 'Acknowledged';
    const adminNote = typeof body.adminNote === 'string' ? body.adminNote.trim().slice(0, 500) : undefined;
    const updated = await deps.store.acknowledge(String(req.params.id), status, adminNote);
    if (!updated) {
      res.status(404).json({ ok: false, message: 'Feedback record not found.' });
      return;
    }
    res.json({ ok: true, data: { feedback: updated } });
  });

  return router;
}
