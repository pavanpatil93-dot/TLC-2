import { Router, type Request } from 'express';
import { UserRole } from '../src/types/tlc.js';

export type DeveloperPocRole = 'Sourcing manager' | 'Sales' | 'Director';

export interface DeveloperProjectContact {
  id: string;
  name: string;
  role: DeveloperPocRole;
  phone: string;
  email?: string;
}

export interface DeveloperProjectContactsRecord {
  projectId: string;
  revision: number;
  contacts: DeveloperProjectContact[];
  soldOutTlcRouting: boolean;
  updatedBy: string;
  updatedAt: string;
}

export type DeveloperClaimType = 'Claim' | 'Correction';
export type DeveloperClaimStatus = 'Submitted' | 'Under Review' | 'Approved' | 'Needs Correction';

export interface DeveloperProjectClaim {
  id: string;
  projectId: string;
  projectName: string;
  developerId: string;
  type: DeveloperClaimType;
  status: DeveloperClaimStatus;
  note: string;
  createdAt: string;
  updatedAt: string;
}

export interface DeveloperPortalPrincipal {
  userId: string;
  developerId?: string;
  role: UserRole;
  status: string;
  tokenVerified: boolean;
}

export interface DeveloperProjectSummary {
  id: string;
  officialName: string;
  division?: string;
  developerStockStatus?: string;
  developerId?: string;
  publicationState?: string;
  submittedById?: string;
  authorizedAccountIds?: string[];
}

export interface DeveloperPortalStore {
  getProjectContacts(projectId: string, soldOutTlcRouting: boolean): Promise<DeveloperProjectContactsRecord>;
  saveProjectContacts(args: {
    projectId: string;
    actorId: string;
    expectedRevision: number;
    contacts: DeveloperProjectContact[];
    soldOutTlcRouting: boolean;
  }): Promise<
    | { ok: true; record: DeveloperProjectContactsRecord }
    | { ok: false; code: 'CONFLICT' | 'SOLD_OUT_TLC_ROUTING'; message: string }
  >;
  listClaims(developerId: string): Promise<DeveloperProjectClaim[]>;
  createClaim(claim: DeveloperProjectClaim): Promise<DeveloperProjectClaim>;
}

const VALID_POC_ROLES: DeveloperPocRole[] = ['Sourcing manager', 'Sales', 'Director'];

export function isDeveloperAssociatedWithProject(
  project: DeveloperProjectSummary,
  principal: DeveloperPortalPrincipal,
): boolean {
  if (principal.role === UserRole.SUPER_ADMIN) return true;
  const userId = principal.userId?.trim();
  if (!userId) return false;
  if (project.submittedById && project.submittedById === userId) return true;
  if (project.developerId && project.developerId === userId) return true;
  const orgId = principal.developerId?.trim();
  if (orgId && project.developerId && project.developerId === orgId) return true;
  if (Array.isArray(project.authorizedAccountIds) && project.authorizedAccountIds.includes(userId)) {
    return true;
  }
  return false;
}

export function normalizeIndianPhone(phone: string): string | null {
  const digits = String(phone || '').replace(/\D/g, '');
  const ten = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits.length === 11 && digits.startsWith('0') ? digits.slice(1) : digits;
  return /^[6-9]\d{9}$/.test(ten) ? ten : null;
}

export function createInMemoryDeveloperPortalStore(): DeveloperPortalStore {
  const contactsMap = new Map<string, DeveloperProjectContactsRecord>();
  const claimsList: DeveloperProjectClaim[] = [];

  return {
    async getProjectContacts(projectId: string, soldOutTlcRouting: boolean): Promise<DeveloperProjectContactsRecord> {
      const existing = contactsMap.get(projectId);
      if (existing) {
        return structuredClone({ ...existing, soldOutTlcRouting });
      }
      return {
        projectId,
        revision: 0,
        contacts: [],
        soldOutTlcRouting,
        updatedBy: 'system',
        updatedAt: new Date(0).toISOString(),
      };
    },

    async saveProjectContacts({ projectId, actorId, expectedRevision, contacts, soldOutTlcRouting }) {
      if (soldOutTlcRouting && contacts.some((c) => c.role === 'Sourcing manager')) {
        return {
          ok: false,
          code: 'SOLD_OUT_TLC_ROUTING',
          message: 'Sold-out projects route leasing and resale enquiries to TLC. Remove Sourcing manager before saving.',
        };
      }
      const current = contactsMap.get(projectId);
      const currentRevision = current ? current.revision : 0;
      if (expectedRevision !== currentRevision) {
        return {
          ok: false,
          code: 'CONFLICT',
          message: 'Project contacts were updated elsewhere. Reload before saving.',
        };
      }
      const next: DeveloperProjectContactsRecord = {
        projectId,
        revision: currentRevision + 1,
        contacts: structuredClone(contacts),
        soldOutTlcRouting,
        updatedBy: actorId,
        updatedAt: new Date().toISOString(),
      };
      contactsMap.set(projectId, next);
      return { ok: true, record: structuredClone(next) };
    },

    async listClaims(developerId: string): Promise<DeveloperProjectClaim[]> {
      return structuredClone(claimsList.filter((c) => c.developerId === developerId));
    },

    async createClaim(claim: DeveloperProjectClaim): Promise<DeveloperProjectClaim> {
      const copy = structuredClone(claim);
      claimsList.unshift(copy);
      return structuredClone(copy);
    },
  };
}

export function createDeveloperPortalRouter(deps: {
  store: DeveloperPortalStore;
  getPrincipal: (req: Request) => DeveloperPortalPrincipal | null;
  getProjectById: (projectId: string) => Promise<DeveloperProjectSummary | null>;
}) {
  const router = Router();

  function requireDeveloper(req: Request): DeveloperPortalPrincipal | { errorStatus: number; message: string } {
    const p = deps.getPrincipal(req);
    if (!p || !p.tokenVerified) {
      return { errorStatus: 401, message: 'Authentication required.' };
    }
    if (p.status !== 'Active' || !p.userId?.trim()) {
      return { errorStatus: 403, message: 'Active account required.' };
    }
    if (p.role !== UserRole.DEVELOPER && p.role !== UserRole.SUPER_ADMIN) {
      return { errorStatus: 403, message: 'Developer account required.' };
    }
    return p;
  }

  router.get('/projects/:id/contacts', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const auth = requireDeveloper(req);
    if ('errorStatus' in auth) {
      res.status(auth.errorStatus).json({ ok: false, message: auth.message });
      return;
    }
    try {
      const projectId = String(req.params.id || '').trim();
      const project = await deps.getProjectById(projectId);
      if (!project || (project.division && project.division !== 'Commercial')) {
        res.status(404).json({ ok: false, message: 'Commercial project not found.' });
        return;
      }
      if (!isDeveloperAssociatedWithProject(project, auth)) {
        res.status(403).json({ ok: false, message: 'You are not authorized to access contacts for this project.' });
        return;
      }
      if (project.publicationState === 'Archived' && auth.role !== UserRole.SUPER_ADMIN) {
        res.status(403).json({ ok: false, message: 'Archived projects cannot be accessed via the developer portal.' });
        return;
      }
      const soldOutTlcRouting = project.developerStockStatus === 'Sold Out';
      const record = await deps.store.getProjectContacts(projectId, soldOutTlcRouting);
      res.json({ ok: true, data: record });
    } catch {
      res.status(503).json({ ok: false, message: 'Developer project contacts unavailable.' });
    }
  });

  router.put('/projects/:id/contacts', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const auth = requireDeveloper(req);
    if ('errorStatus' in auth) {
      res.status(auth.errorStatus).json({ ok: false, message: auth.message });
      return;
    }
    try {
      const projectId = String(req.params.id || '').trim();
      const project = await deps.getProjectById(projectId);
      if (!project || (project.division && project.division !== 'Commercial')) {
        res.status(404).json({ ok: false, message: 'Commercial project not found.' });
        return;
      }
      if (!isDeveloperAssociatedWithProject(project, auth)) {
        res.status(403).json({ ok: false, message: 'Cross-developer project modification is forbidden.' });
        return;
      }
      if (project.publicationState === 'Archived' && auth.role !== UserRole.SUPER_ADMIN) {
        res.status(403).json({ ok: false, message: 'Archived projects cannot be modified via the developer portal.' });
        return;
      }

      const body = (req.body ?? {}) as { expectedRevision?: unknown; contacts?: unknown };
      const expectedRevision = typeof body.expectedRevision === 'number' && Number.isInteger(body.expectedRevision) && body.expectedRevision >= 0
        ? body.expectedRevision
        : null;
      if (expectedRevision === null || !Array.isArray(body.contacts)) {
        res.status(400).json({ ok: false, message: 'expectedRevision and contacts array are required.' });
        return;
      }

      const seenPhones = new Set<string>();
      const cleaned: DeveloperProjectContact[] = [];
      for (let i = 0; i < body.contacts.length; i += 1) {
        const raw = body.contacts[i] as Record<string, unknown>;
        const name = typeof raw?.name === 'string' ? raw.name.trim() : '';
        const role = raw?.role as DeveloperPocRole;
        const normalizedPhone = normalizeIndianPhone(typeof raw?.phone === 'string' ? raw.phone : '');
        const email = typeof raw?.email === 'string' ? raw.email.trim() : '';
        if (!name || !VALID_POC_ROLES.includes(role) || !normalizedPhone) {
          res.status(400).json({ ok: false, message: 'Each contact requires a name, valid role, and 10-digit Indian mobile number.' });
          return;
        }
        if (seenPhones.has(normalizedPhone)) {
          res.status(400).json({ ok: false, message: 'Duplicate contact mobile numbers are not allowed on the same project.' });
          return;
        }
        seenPhones.add(normalizedPhone);
        cleaned.push({
          id: typeof raw?.id === 'string' && raw.id.trim() ? raw.id.trim() : `poc_${Date.now()}_${i}`,
          name,
          role,
          phone: normalizedPhone,
          ...(email ? { email } : {}),
        });
      }

      const soldOutTlcRouting = project.developerStockStatus === 'Sold Out';
      const saved = await deps.store.saveProjectContacts({
        projectId,
        actorId: auth.userId,
        expectedRevision,
        contacts: cleaned,
        soldOutTlcRouting,
      });

      if (!saved.ok) {
        res.status(409).json({ ok: false, code: saved.code, message: saved.message });
        return;
      }

      res.json({ ok: true, data: saved.record });
    } catch {
      res.status(503).json({ ok: false, message: 'Could not save developer project contacts.' });
    }
  });

  router.get('/claims', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const auth = requireDeveloper(req);
    if ('errorStatus' in auth) {
      res.status(auth.errorStatus).json({ ok: false, message: auth.message });
      return;
    }
    try {
      const claims = await deps.store.listClaims(auth.userId);
      res.json({ ok: true, data: { claims } });
    } catch {
      res.status(503).json({ ok: false, message: 'Developer claims unavailable.' });
    }
  });

  router.post('/claims', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const auth = requireDeveloper(req);
    if ('errorStatus' in auth) {
      res.status(auth.errorStatus).json({ ok: false, message: auth.message });
      return;
    }
    try {
      const body = (req.body ?? {}) as { projectId?: unknown; projectName?: unknown; type?: unknown; note?: unknown };
      const projectId = typeof body.projectId === 'string' ? body.projectId.trim() : '';
      const projectName = typeof body.projectName === 'string' ? body.projectName.trim() : '';
      const type = body.type === 'Correction' ? 'Correction' : 'Claim';
      const note = typeof body.note === 'string' ? body.note.trim() : '';

      if (!projectId || !note) {
        res.status(400).json({ ok: false, message: 'Project ID and claim/correction details are required.' });
        return;
      }
      const project = await deps.getProjectById(projectId);
      if (!project || (project.division && project.division !== 'Commercial')) {
        res.status(404).json({ ok: false, message: 'Commercial project not found.' });
        return;
      }
      if (project.publicationState === 'Archived' && auth.role !== UserRole.SUPER_ADMIN) {
        res.status(403).json({ ok: false, message: 'Archived projects cannot accept developer requests.' });
        return;
      }
      if (type === 'Correction' && !isDeveloperAssociatedWithProject(project, auth)) {
        res.status(403).json({
          ok: false,
          message: 'You can only request data corrections for projects linked to your developer account. Submit a Claim first.',
        });
        return;
      }
      const now = new Date().toISOString();
      const created = await deps.store.createClaim({
        id: `claim_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        projectId,
        projectName: projectName || project.officialName,
        developerId: auth.userId,
        type,
        status: 'Submitted',
        note,
        createdAt: now,
        updatedAt: now,
      });
      res.status(201).json({ ok: true, data: { claim: created } });
    } catch {
      res.status(503).json({ ok: false, message: 'Could not submit developer claim.' });
    }
  });

  router.get('/monetization-status', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const auth = requireDeveloper(req);
    if ('errorStatus' in auth) {
      res.status(auth.errorStatus).json({ ok: false, message: auth.message });
      return;
    }
    res.json({
      ok: true,
      data: {
        freeLeadThreshold: 10000,
        uniqueLeadsUsed: 0,
        freeLeadsRemaining: 10000,
        billingActive: false,
        planLabel: 'Free Developer Access (First 10,000 Unique Leads)',
      },
    });
  });

  return router;
}
