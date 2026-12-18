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
  createdBy: string;
  updatedAt: string;
}

export interface SiteVisitStore {
  list(): Promise<SiteVisitRecord[]>;
  get(id: string): Promise<SiteVisitRecord | null>;
  save(visit: SiteVisitRecord): Promise<SiteVisitRecord>;
}

export function createInMemorySiteVisitStore(initial: SiteVisitRecord[] = []): SiteVisitStore {
  const map = new Map<string, SiteVisitRecord>();
  for (const v of initial) map.set(v.id, structuredClone(v));
  return {
    async list() {
      return Array.from(map.values()).map((v) => structuredClone(v));
    },
    async get(id: string) {
      const found = map.get(id);
      return found ? structuredClone(found) : null;
    },
    async save(visit: SiteVisitRecord) {
      const copy = structuredClone(visit);
      map.set(copy.id, copy);
      return structuredClone(copy);
    },
  };
}

export function createSiteVisitsRouter(deps: {
  store: SiteVisitStore;
  getPrincipal: (req: Request) => BrokerageLedgerPrincipal | null;
}): Router {
  const router = Router();

  const requireAccess = (req: Request, res: Response): BrokerageLedgerPrincipal | null => {
    const principal = deps.getPrincipal(req);
    if (!principal) {
      res.status(401).json({ error: 'Authentication required.' });
      return null;
    }
    const isBroker = principal.role === UserRole.BROKER && principal.status === 'Active' && principal.tokenVerified !== false;
    if (!canManageBrokerageLedger(principal) && !isBroker) {
      res.status(403).json({ error: 'Insufficient permissions for site visits.' });
      return null;
    }
    return principal;
  };

  router.get('/', async (req: Request, res: Response) => {
    if (!requireAccess(req, res)) return;
    const visits = await deps.store.list();
    res.json({ visits });
  });

  router.post('/', async (req: Request, res: Response) => {
    const principal = requireAccess(req, res);
    if (!principal) return;

    const body = (req.body ?? {}) as Record<string, unknown>;
    const clientName = typeof body.clientName === 'string' ? body.clientName.trim() : '';
    const propertyOrProject = typeof body.propertyOrProject === 'string' ? body.propertyOrProject.trim() : '';
    const visitDateIst = typeof body.visitDateIst === 'string' ? body.visitDateIst.trim() : '';
    const visitTimeIst = typeof body.visitTimeIst === 'string' ? body.visitTimeIst.trim() : '';
    const meetingLocation = typeof body.meetingLocation === 'string' ? body.meetingLocation.trim() : '';
    const contactPerson = typeof body.contactPerson === 'string' ? body.contactPerson.trim() : '';

    if (!clientName || !propertyOrProject || !/^\d{4}-\d{2}-\d{2}$/.test(visitDateIst) || !visitTimeIst || !meetingLocation || !contactPerson) {
      res.status(400).json({ error: 'clientName, propertyOrProject, visitDateIst (YYYY-MM-DD), visitTimeIst, meetingLocation, and contactPerson are required.' });
      return;
    }

    const visit: SiteVisitRecord = {
      id: `visit_${crypto.randomUUID()}`,
      leadId: typeof body.leadId === 'string' ? body.leadId.trim() || undefined : undefined,
      clientName,
      assignedTo: typeof body.assignedTo === 'string' && body.assignedTo.trim() ? body.assignedTo.trim() : (principal.userId ?? 'TLC'),
      propertyOrProject,
      visitDateIst,
      visitTimeIst,
      meetingLocation,
      contactPerson,
      instructions: typeof body.instructions === 'string' ? body.instructions.trim() : '',
      status: 'Scheduled',
      createdBy: principal.userId ?? principal.role,
      updatedAt: new Date().toISOString(),
    };

    const saved = await deps.store.save(visit);
    res.status(201).json({ visit: saved });
  });

  router.patch('/:id', async (req: Request, res: Response) => {
    const principal = requireAccess(req, res);
    if (!principal) return;

    const visit = await deps.store.get(String(req.params.id));
    if (!visit) {
      res.status(404).json({ error: 'Site visit not found.' });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    if (body.status !== undefined) {
      if (typeof body.status !== 'string' || !VALID_STATUSES.has(body.status as SiteVisitStatus)) {
        res.status(400).json({ error: 'Invalid site visit status.' });
        return;
      }
      visit.status = body.status as SiteVisitStatus;
    }
    if (typeof body.visitDateIst === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.visitDateIst.trim())) {
      visit.visitDateIst = body.visitDateIst.trim();
    }
    if (typeof body.visitTimeIst === 'string' && body.visitTimeIst.trim()) {
      visit.visitTimeIst = body.visitTimeIst.trim();
    }
    if (typeof body.meetingLocation === 'string' && body.meetingLocation.trim()) {
      visit.meetingLocation = body.meetingLocation.trim();
    }
    if (typeof body.instructions === 'string') {
      visit.instructions = body.instructions.trim();
    }
    visit.updatedAt = new Date().toISOString();

    const saved = await deps.store.save(visit);
    res.json({ visit: saved });
  });

  return router;
}
