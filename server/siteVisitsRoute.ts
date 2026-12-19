import { Router, type Request, type Response } from 'express';
import crypto from 'node:crypto';
import { UserRole } from '../src/types/tlc.js';
import { canManageBrokerageLedger, type BrokerageLedgerPrincipal } from './brokerageLedgerRoute.js';

export type SiteVisitStatus =
  | 'Scheduled'
  | 'Confirmed'
  | 'Rescheduled'
  | 'Completed'
  | 'Cancelled'
  | 'No Show';

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(value + 'T00:00:00Z');
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

function validTime(value: string): boolean {
  return /^(?:[01]\d|2[0-3]):[0-5]\d(?: IST)?$/.test(value) ||
    /^(?:0?[1-9]|1[0-2]):[0-5]\d (?:AM|PM)(?: IST)?$/i.test(value);
}

const VALID_STATUSES = new Set<SiteVisitStatus>([
  'Scheduled',
  'Confirmed',
  'Rescheduled',
  'Completed',
  'Cancelled',
  'No Show',
]);

export interface SiteVisitRecord {
  id: string;
  leadId?: string;
  clientName: string;
  assignedTo: string;
  propertyOrProject: string;
  visitDateIst: string;
  visitTimeIst: string;
  meetingLocation: string;
  contactPerson: string;
  instructions: string;
  status: SiteVisitStatus;
  version?: number;
  createdBy: string;
  updatedAt: string;
}

export class SiteVisitConflictError extends Error {
  constructor(message = 'Site visit was modified concurrently. Refresh and retry.') {
    super(message);
    this.name = 'SiteVisitConflictError';
  }
}

export interface SiteVisitStore {
  list(ownerId?: string): Promise<SiteVisitRecord[]>;
  get(id: string, ownerId?: string): Promise<SiteVisitRecord | null>;
  save(visit: SiteVisitRecord, expectedVersion?: number): Promise<SiteVisitRecord>;
}

export function createInMemorySiteVisitStore(initial: SiteVisitRecord[] = []): SiteVisitStore {
  const map = new Map<string, SiteVisitRecord>();
  for (const v of initial) map.set(v.id, structuredClone(v));
  return {
    async list(ownerId) {
      return Array.from(map.values()).filter(v => !ownerId || v.createdBy === ownerId).map(v => structuredClone(v));
    },
    async get(id: string, ownerId) {
      const found = map.get(id);
      return found && (!ownerId || found.createdBy === ownerId) ? structuredClone(found) : null;
    },
    async save(visit: SiteVisitRecord, expectedVersion?: number) {
      const existing = map.get(visit.id);
      if (existing && typeof expectedVersion === 'number' && (existing.version ?? 1) !== expectedVersion) {
        throw new SiteVisitConflictError();
      }
      const copy = structuredClone(visit);
      map.set(copy.id, copy);
      return structuredClone(copy);
    },
  };
}

export function createSiteVisitsRouter(deps: {
  store: SiteVisitStore | null;
  getPrincipal: (req: Request) => BrokerageLedgerPrincipal | null;
}): Router {
  const router = Router();
  router.use((_req, res, next) => { res.set('Cache-Control', 'private, no-store'); next(); });

  const requireAccess = (req: Request, res: Response): BrokerageLedgerPrincipal | null => {
    const principal = deps.getPrincipal(req);
    if (!principal) {
      res.status(401).json({ error: 'Authentication required.' });
      return null;
    }
    if (principal.tokenVerified !== true || principal.status !== 'Active' || !principal.userId?.trim()) {
      res.status(403).json({ error: 'Verified active account required.' });
      return null;
    }
    const isBroker = principal.role === UserRole.BROKER;
    if (!canManageBrokerageLedger(principal) && !isBroker) {
      res.status(403).json({ error: 'Insufficient permissions for site visits.' });
      return null;
    }
    if (!deps.store) {
      res.status(503).json({ error: 'Persistent site visit storage is unavailable.' });
      return null;
    }
    return principal;
  };

  const brokerScope = (p: BrokerageLedgerPrincipal) => p.role === UserRole.BROKER ? p.userId! : undefined;
  const safe = (fn: (req: Request, res: Response) => Promise<void>) => async (req: Request, res: Response) => {
    try { await fn(req, res); } catch {
      if (!res.headersSent) res.status(503).json({ error: 'Site visit storage is unavailable. No success was confirmed.' });
    }
  };

  router.get('/', safe(async (req, res) => {
    const principal = requireAccess(req, res);
    if (!principal) return;
    const owner = brokerScope(principal);
    const visits = (await deps.store!.list(owner)).filter(v => !owner || v.createdBy === owner);
    res.json({ visits });
  }));

  router.post('/', safe(async (req, res) => {
    const principal = requireAccess(req, res);
    if (!principal) return;

    const body = (req.body ?? {}) as Record<string, unknown>;
    const clientName = typeof body.clientName === 'string' ? body.clientName.trim() : '';
    const propertyOrProject = typeof body.propertyOrProject === 'string' ? body.propertyOrProject.trim() : '';
    const visitDateIst = typeof body.visitDateIst === 'string' ? body.visitDateIst.trim() : '';
    const visitTimeIst = typeof body.visitTimeIst === 'string' ? body.visitTimeIst.trim() : '';
    const meetingLocation = typeof body.meetingLocation === 'string' ? body.meetingLocation.trim() : '';
    const contactPerson = typeof body.contactPerson === 'string' ? body.contactPerson.trim() : '';

    if (!clientName || !propertyOrProject || !validDate(visitDateIst) || !validTime(visitTimeIst) || !meetingLocation || !contactPerson) {
      res.status(400).json({ error: 'clientName, propertyOrProject, visitDateIst (YYYY-MM-DD), visitTimeIst, meetingLocation, and contactPerson are required.' });
      return;
    }

    const owner = brokerScope(principal);
    if (owner && body.assignedTo !== undefined && body.assignedTo !== owner) {
      res.status(403).json({ error: 'Brokers may assign visits only to their own account.' });
      return;
    }
    const visit: SiteVisitRecord = {
      id: `visit_${crypto.randomUUID()}`,
      leadId: typeof body.leadId === 'string' ? body.leadId.trim() || undefined : undefined,
      clientName,
      assignedTo: owner ?? (typeof body.assignedTo === 'string' && body.assignedTo.trim() ? body.assignedTo.trim() : principal.userId!),
      propertyOrProject,
      visitDateIst,
      visitTimeIst,
      meetingLocation,
      contactPerson,
      instructions: typeof body.instructions === 'string' ? body.instructions.trim() : '',
      status: 'Scheduled',
      createdBy: principal.userId!,
      updatedAt: new Date().toISOString(),
    };

    const saved = await deps.store!.save(visit);
    res.status(201).json({ visit: saved });
  }));

  router.patch('/:id', safe(async (req, res) => {
    const principal = requireAccess(req, res);
    if (!principal) return;

    const owner = brokerScope(principal);
    const visit = await deps.store!.get(String(req.params.id), owner);
    if (!visit || (owner && visit.createdBy !== owner)) {
      res.status(404).json({ error: 'Site visit not found.' });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const expectedVersion = typeof body.expectedVersion === 'number' ? body.expectedVersion : undefined;
    if (expectedVersion !== undefined && (visit.version ?? 1) !== expectedVersion) {
      res.status(409).json({ error: 'Site visit was modified concurrently. Refresh and retry.' });
      return;
    }

    if (body.status !== undefined) {
      if (typeof body.status !== 'string' || !VALID_STATUSES.has(body.status as SiteVisitStatus)) {
        res.status(400).json({ error: 'Invalid site visit status.' });
        return;
      }
      visit.status = body.status as SiteVisitStatus;
    }
    if (body.visitDateIst !== undefined) {
      if (typeof body.visitDateIst !== 'string' || !validDate(body.visitDateIst.trim())) {
        res.status(400).json({ error: 'Invalid visit date.' }); return;
      }
      visit.visitDateIst = body.visitDateIst.trim();
    }
    if (body.visitTimeIst !== undefined) {
      if (typeof body.visitTimeIst !== 'string' || !validTime(body.visitTimeIst.trim())) {
        res.status(400).json({ error: 'Invalid visit time.' }); return;
      }
      visit.visitTimeIst = body.visitTimeIst.trim();
    }
    if (typeof body.meetingLocation === 'string' && body.meetingLocation.trim()) {
      visit.meetingLocation = body.meetingLocation.trim();
    }
    if (typeof body.instructions === 'string') {
      visit.instructions = body.instructions.trim();
    }
    visit.version = (visit.version ?? 1) + 1;
    visit.updatedAt = new Date().toISOString();

    try {
      const saved = await deps.store!.save(visit, expectedVersion);
      res.json({ visit: saved });
    } catch (err) {
      if (err instanceof SiteVisitConflictError) {
        res.status(409).json({ error: err.message });
        return;
      }
      throw err;
    }
  }));

  return router;
}
