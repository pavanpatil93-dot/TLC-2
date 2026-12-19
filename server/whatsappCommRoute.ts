import { Router, type Request } from 'express';
import crypto from 'node:crypto';
import { UserRole } from '../src/types/tlc.js';

export type WhatsAppCommTargetType = 'Property' | 'Project' | 'Shortlist' | 'Site Visit' | 'Follow-Up';

export interface WhatsAppCommRecord {
  id: string;
  actorId: string;
  actorRole: string;
  leadId?: string;
  targetType: WhatsAppCommTargetType;
  targetId?: string;
  templateKey?: string;
  deliveryState: 'Share Initiated';
  summary: string;
  createdAt: string;
}

export interface WhatsAppCommPrincipal {
  userId: string;
  role: UserRole;
  status: string;
  tokenVerified: boolean;
}

export interface WhatsAppCommStore {
  create(record: WhatsAppCommRecord): Promise<WhatsAppCommRecord>;
  list(args: { actorId?: string; leadId?: string }): Promise<WhatsAppCommRecord[]>;
}

const VALID_TARGETS = new Set<WhatsAppCommTargetType>([
  'Property',
  'Project',
  'Shortlist',
  'Site Visit',
  'Follow-Up',
]);

export function createInMemoryWhatsAppCommStore(): WhatsAppCommStore {
  const items: WhatsAppCommRecord[] = [];
  return {
    async create(record) {
      const copy = structuredClone(record);
      items.unshift(copy);
      return structuredClone(copy);
    },
    async list({ actorId, leadId }) {
      return structuredClone(
        items.filter((i) => (!actorId || i.actorId === actorId) && (!leadId || i.leadId === leadId)),
      );
    },
  };
}

export function createWhatsAppCommRouter(deps: {
  store: WhatsAppCommStore;
  getPrincipal: (req: Request) => WhatsAppCommPrincipal | null;
}) {
  const router = Router();
  const isStaff = (role: UserRole) =>
    [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.COMMERCIAL_MANAGER, UserRole.SALES_EXECUTIVE].includes(role);

  const requireActor = (req: Request) => {
    const p = deps.getPrincipal(req);
    if (!p || !p.tokenVerified) return { errorStatus: 401, message: 'Authentication required.' } as const;
    if (p.status !== 'Active') return { errorStatus: 403, message: 'Active account required.' } as const;
    if (!isStaff(p.role) && p.role !== UserRole.BROKER) {
      return { errorStatus: 403, message: 'Insufficient role permissions for CRM communications.' } as const;
    }
    return p;
  };

  router.post('/', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const auth = requireActor(req);
    if ('errorStatus' in auth) {
      res.status(auth.errorStatus).json({ ok: false, message: auth.message });
      return;
    }

    const body = (req.body ?? {}) as {
      leadId?: unknown;
      targetType?: unknown;
      targetId?: unknown;
      templateKey?: unknown;
      summary?: unknown;
    };
    const targetType = body.targetType as WhatsAppCommTargetType;
    const summary = typeof body.summary === 'string' ? body.summary.trim().slice(0, 500) : '';
    if (!VALID_TARGETS.has(targetType) || !summary) {
      res.status(400).json({ ok: false, message: 'Valid targetType and summary are required.' });
      return;
    }

    const record: WhatsAppCommRecord = {
      id: `wac_${crypto.randomUUID()}`,
      actorId: auth.userId,
      actorRole: auth.role,
      ...(typeof body.leadId === 'string' && body.leadId.trim() ? { leadId: body.leadId.trim() } : {}),
      targetType,
      ...(typeof body.targetId === 'string' && body.targetId.trim() ? { targetId: body.targetId.trim() } : {}),
      ...(typeof body.templateKey === 'string' && body.templateKey.trim() ? { templateKey: body.templateKey.trim() } : {}),
      deliveryState: 'Share Initiated',
      summary,
      createdAt: new Date().toISOString(),
    };

    const saved = await deps.store.create(record);
    res.status(201).json({ ok: true, data: { event: saved } });
  });

  router.get('/', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const auth = requireActor(req);
    if ('errorStatus' in auth) {
      res.status(auth.errorStatus).json({ ok: false, message: auth.message });
      return;
    }
    const leadId = typeof req.query.leadId === 'string' ? req.query.leadId.trim() || undefined : undefined;
    const items = await deps.store.list({
      actorId: isStaff(auth.role) ? undefined : auth.userId,
      leadId,
    });
    res.json({ ok: true, data: { items } });
  });

  return router;
}
