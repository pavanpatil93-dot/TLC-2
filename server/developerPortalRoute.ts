import { Router, type Request } from 'express';
import { UserRole } from '../src/types/tlc.js';
import { isStaffRole } from './roles.js';
import {
  DEVELOPER_BROKER_EXPORT_PACKAGES,
  computeNextReconfirmationDueAt,
  evaluateDeveloperReadiness,
  projectSourcingManagerDiscovery,
  validateClientRegistrationTermsInput,
  validateCpBrokerageOfferInput,
  validateDeveloperBrokerExportInput,
  type CpEmpanelmentStatus,
  type DeveloperBrokerExportRequest,
  type DeveloperClientRegistrationTerms,
  type DeveloperCpBrokerageOffer,
  type DeveloperCpEmpanelment,
  type DeveloperProjectReconfirmation,
  type DeveloperProjectSummary,
  type DeveloperStockReconfirmStatus,
} from './developerPartnerHub.js';

export type { DeveloperProjectSummary };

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
export type DeveloperClaimStatus =
  | 'Submitted'
  | 'Under Review'
  | 'Documents Requested'
  | 'Needs Correction'
  | 'Approved'
  | 'Rejected';

export interface DeveloperClaimVerificationDocument {
  label: string;
  url?: string;
  ref?: string;
  type?: string;
  uploadedAt?: string;
}

export type DeveloperClaimAuditAction =
  | 'submitted'
  | 'under_review'
  | 'documents_requested'
  | 'approved'
  | 'project_associated'
  | 'rejected';

export interface DeveloperClaimAuditEntry {
  id: string;
  action: DeveloperClaimAuditAction;
  actorId: string;
  actorName?: string;
  actorRole: string;
  fromStatus?: DeveloperClaimStatus;
  toStatus: DeveloperClaimStatus;
  note?: string;
  at: string;
}

export interface DeveloperProjectClaim {
  id: string;
  projectId: string;
  projectName: string;
  developerId: string;
  developerName?: string;
  developerCompany?: string;
  developerEmail?: string;
  developerPhone?: string;
  developerRera?: string;
  type: DeveloperClaimType;
  status: DeveloperClaimStatus;
  note: string;
  verificationDocuments?: DeveloperClaimVerificationDocument[];
  adminNote?: string;
  reviewedBy?: string;
  reviewedByName?: string;
  reviewedAt?: string;
  auditHistory?: DeveloperClaimAuditEntry[];
  createdAt: string;
  updatedAt: string;
  reviewDecision?: 'Approved' | 'Rejected' | 'Documents Requested';
  reviewReason?: string;
  requestedDocuments?: string[];
  developerAccountStatus?: string;
}

export interface DeveloperPortalPrincipal {
  userId: string;
  developerId?: string;
  name?: string;
  company?: string;
  phone?: string;
  email?: string;
  reraNumber?: string;
  role: UserRole;
  status: string;
  tokenVerified: boolean;
}

export interface DeveloperPortalStore {
  getProjectContacts(projectId: string, soldOutTlcRouting: boolean): Promise<DeveloperProjectContactsRecord>;
  listAllProjectContacts?: () => Promise<DeveloperProjectContactsRecord[]>;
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
  listAllClaims?: () => Promise<DeveloperProjectClaim[]>;
  getClaimById?: (claimId: string) => Promise<DeveloperProjectClaim | null>;
  updateClaimStatus?: (id: string, status: DeveloperClaimStatus) => Promise<DeveloperProjectClaim | null>;
  createClaim(claim: DeveloperProjectClaim): Promise<DeveloperProjectClaim>;
  updateClaim?: (claim: DeveloperProjectClaim) => Promise<DeveloperProjectClaim>;
  listReconfirmations?: () => Promise<DeveloperProjectReconfirmation[]>;
  saveReconfirmation?: (record: DeveloperProjectReconfirmation) => Promise<DeveloperProjectReconfirmation>;
  listCpOffers?: () => Promise<DeveloperCpBrokerageOffer[]>;
  saveCpOffer?: (offer: DeveloperCpBrokerageOffer) => Promise<DeveloperCpBrokerageOffer>;
  listEmpanelments?: () => Promise<DeveloperCpEmpanelment[]>;
  saveEmpanelment?: (record: DeveloperCpEmpanelment) => Promise<DeveloperCpEmpanelment>;
  getRegistrationTerms?: (projectId: string) => Promise<DeveloperClientRegistrationTerms | null>;
  listRegistrationTerms?: () => Promise<DeveloperClientRegistrationTerms[]>;
  saveRegistrationTerms?: (terms: DeveloperClientRegistrationTerms) => Promise<DeveloperClientRegistrationTerms>;
  listBrokerExportRequests?: () => Promise<DeveloperBrokerExportRequest[]>;
  saveBrokerExportRequest?: (request: DeveloperBrokerExportRequest) => Promise<DeveloperBrokerExportRequest>;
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
  const reconfirmMap = new Map<string, DeveloperProjectReconfirmation>();
  const cpOffersMap = new Map<string, DeveloperCpBrokerageOffer>();
  const empanelmentsMap = new Map<string, DeveloperCpEmpanelment>();
  const registrationTermsMap = new Map<string, DeveloperClientRegistrationTerms>();
  const brokerExportRequestsMap = new Map<string, DeveloperBrokerExportRequest>();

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

    async listAllProjectContacts(): Promise<DeveloperProjectContactsRecord[]> {
      return structuredClone(Array.from(contactsMap.values()));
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

    async listAllClaims(): Promise<DeveloperProjectClaim[]> {
      return structuredClone([...claimsList].sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
    },

    async getClaimById(claimId: string): Promise<DeveloperProjectClaim | null> {
      const found = claimsList.find((c) => c.id === claimId);
      return found ? structuredClone(found) : null;
    },

    async updateClaimStatus(id: string, status: DeveloperClaimStatus): Promise<DeveloperProjectClaim | null> {
      const idx = claimsList.findIndex((c) => c.id === id);
      if (idx === -1) return null;
      claimsList[idx] = { ...claimsList[idx], status, updatedAt: new Date().toISOString() };
      return structuredClone(claimsList[idx]);
    },
    async createClaim(claim: DeveloperProjectClaim): Promise<DeveloperProjectClaim> {
      const copy = structuredClone(claim);
      claimsList.unshift(copy);
      return structuredClone(copy);
    },

    async updateClaim(claim: DeveloperProjectClaim): Promise<DeveloperProjectClaim> {
      const idx = claimsList.findIndex((c) => c.id === claim.id);
      const copy = structuredClone(claim);
      if (idx >= 0) {
        claimsList[idx] = copy;
      } else {
        claimsList.unshift(copy);
      }
      return structuredClone(copy);
    },

    async listReconfirmations(): Promise<DeveloperProjectReconfirmation[]> {
      return structuredClone(Array.from(reconfirmMap.values()));
    },

    async saveReconfirmation(record: DeveloperProjectReconfirmation): Promise<DeveloperProjectReconfirmation> {
      const copy = structuredClone(record);
      reconfirmMap.set(copy.projectId, copy);
      return structuredClone(copy);
    },

    async listCpOffers(): Promise<DeveloperCpBrokerageOffer[]> {
      return structuredClone(
        Array.from(cpOffersMap.values()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
      );
    },

    async saveCpOffer(offer: DeveloperCpBrokerageOffer): Promise<DeveloperCpBrokerageOffer> {
      const copy = structuredClone(offer);
      cpOffersMap.set(copy.id, copy);
      return structuredClone(copy);
    },

    async listEmpanelments(): Promise<DeveloperCpEmpanelment[]> {
      return structuredClone(
        Array.from(empanelmentsMap.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      );
    },

    async saveEmpanelment(record: DeveloperCpEmpanelment): Promise<DeveloperCpEmpanelment> {
      const copy = structuredClone(record);
      empanelmentsMap.set(copy.id, copy);
      return structuredClone(copy);
    },

    async getRegistrationTerms(projectId: string): Promise<DeveloperClientRegistrationTerms | null> {
      const existing = registrationTermsMap.get(projectId);
      return existing ? structuredClone(existing) : null;
    },

    async listRegistrationTerms(): Promise<DeveloperClientRegistrationTerms[]> {
      return structuredClone(Array.from(registrationTermsMap.values()));
    },

    async saveRegistrationTerms(terms: DeveloperClientRegistrationTerms): Promise<DeveloperClientRegistrationTerms> {
      const copy = structuredClone(terms);
      registrationTermsMap.set(copy.projectId, copy);
      return structuredClone(copy);
    },

    async listBrokerExportRequests(): Promise<DeveloperBrokerExportRequest[]> {
      return structuredClone(
        Array.from(brokerExportRequestsMap.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      );
    },

    async saveBrokerExportRequest(request: DeveloperBrokerExportRequest): Promise<DeveloperBrokerExportRequest> {
      const copy = structuredClone(request);
      brokerExportRequestsMap.set(copy.id, copy);
      return structuredClone(copy);
    },
  };
}

export interface VerifiedBrokerContext {
  verified: boolean;
  brokerProfileId?: string;
  name?: string;
  company?: string;
  reraNumber?: string;
}

export interface VerifiedBrokerDirectoryItem {
  id: string;
  userId?: string;
  name: string;
  company: string;
  locality: string;
  specializations: string[];
  segments?: string[];
  zones?: string[];
  reraNumber?: string;
  verified: boolean;
  activeListingsCount?: number;
}

export interface CpPerformanceRow {
  brokerUserId: string;
  brokerProfileId?: string;
  brokerName: string;
  brokerCompany: string;
  brokerRera?: string;
  empanelmentStatus: string;
  projectsEmpaneled: string[];
  enquiriesCount: number;
  siteVisitsCount: number;
  dealsCount: number;
  lastActivityAt?: string;
}

function sanitizeVerificationDocuments(raw: unknown): DeveloperClaimVerificationDocument[] {
  if (!Array.isArray(raw)) return [];
  const result: DeveloperClaimVerificationDocument[] = [];
  for (let i = 0; i < Math.min(raw.length, 10); i += 1) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const label = typeof rec.label === 'string' ? rec.label.trim().slice(0, 140) : '';
    const ref = typeof rec.ref === 'string' ? rec.ref.trim().slice(0, 180) : '';
    const type = typeof rec.type === 'string' ? rec.type.trim().slice(0, 80) : '';
    const rawUrl = typeof rec.url === 'string' ? rec.url.trim().slice(0, 500) : '';
    const safeUrl =
      rawUrl && (rawUrl.startsWith('https://') || rawUrl.startsWith('http://') || rawUrl.startsWith('/'))
        ? rawUrl
        : undefined;
    if (!label && !safeUrl && !ref) continue;
    result.push({
      label: label || ref || 'Verification Document',
      ...(safeUrl ? { url: safeUrl } : {}),
      ...(ref ? { ref } : {}),
      ...(type ? { type } : {}),
      uploadedAt: typeof rec.uploadedAt === 'string' ? rec.uploadedAt : new Date().toISOString(),
    });
  }
  return result;
}

export function isPendingClaimStatus(status: DeveloperClaimStatus): boolean {
  return status === 'Submitted' || status === 'Under Review';
}

export function createDeveloperPortalRouter(deps: {
  store: DeveloperPortalStore;
  getPrincipal: (req: Request) => DeveloperPortalPrincipal | null;
  getProjectById: (projectId: string) => Promise<DeveloperProjectSummary | null>;
  listProjects?: () => Promise<DeveloperProjectSummary[]>;
  isVerifiedBroker?: (userId: string) => Promise<VerifiedBrokerContext>;
  getDeveloperProfileSnapshot?: (
    userId: string,
  ) => Promise<{ name?: string; company?: string; phone?: string; email?: string; reraNumber?: string } | null>;
  onProjectReconfirmed?: (
    project: DeveloperProjectSummary,
    record: DeveloperProjectReconfirmation,
  ) => Promise<void>;
  countDeveloperUniqueLeads?: (
    principal: DeveloperPortalPrincipal,
    associatedProjectIds: string[],
  ) => Promise<number>;
  listVerifiedBrokers?: () => Promise<VerifiedBrokerDirectoryItem[]>;
  computeCpPerformance?: (
    principal: DeveloperPortalPrincipal,
    associatedProjectIds: string[],
    empanelments: DeveloperCpEmpanelment[],
  ) => Promise<CpPerformanceRow[]>;
  enrichClaimsForAdmin?: (claims: DeveloperProjectClaim[]) => Promise<DeveloperProjectClaim[]>;
  onClaimReviewed?: (args: {
    claim: DeveloperProjectClaim;
    decision: 'Approved' | 'Rejected' | 'Documents Requested';
    reason: string;
    requestedDocuments?: string[];
    actor: DeveloperPortalPrincipal;
  }) => Promise<{ associatedProject?: boolean }>;
  onEmpanelmentUpdated?: (args: {
    empanelment: DeveloperCpEmpanelment;
    actor: DeveloperPortalPrincipal;
  }) => Promise<void>;
  associateProjectWithDeveloper?: (args: {
    projectId: string;
    developerAccountId: string;
    claimId: string;
    actor: DeveloperPortalPrincipal;
    note?: string;
  }) => Promise<{ ok: true; authorizedAccountIds?: string[]; developerId?: string } | { ok: false; status: number; message: string }>;
  createDeveloperProjectDraft?: (args: {
    actor: DeveloperPortalPrincipal;
    body: Record<string, unknown>;
  }) => Promise<{ ok: true; project: Record<string, unknown> } | { ok: false; status: number; message: string }>;
  recordAuditLog?: (entry: {
    actorId: string;
    actorEmail: string;
    actorRole: string;
    action: string;
    resourceType: string;
    resourceId: string;
    metadata?: Record<string, unknown>;
  }) => Promise<void>;
}) {
  const router = Router();

  function requireSuperAdmin(req: Request): DeveloperPortalPrincipal | { errorStatus: number; message: string } {
    const p = deps.getPrincipal(req);
    if (!p || !p.tokenVerified) {
      return { errorStatus: 401, message: 'Authentication required.' };
    }
    if (p.status !== 'Active' || !p.userId?.trim()) {
      return { errorStatus: 403, message: 'Active account required.' };
    }
    if (p.role !== UserRole.SUPER_ADMIN) {
      return { errorStatus: 403, message: 'Only active Super Administrators can review project claim requests.' };
    }
    return p;
  }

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

  function requireDeveloperOrPendingForClaims(
    req: Request,
  ): DeveloperPortalPrincipal | { errorStatus: number; message: string } {
    const p = deps.getPrincipal(req);
    if (!p || !p.tokenVerified) {
      return { errorStatus: 401, message: 'Authentication required.' };
    }
    if (!p.userId?.trim() || p.status === 'Suspended') {
      return { errorStatus: 403, message: 'Active or pending developer account required.' };
    }
    if (p.role !== UserRole.DEVELOPER && p.role !== UserRole.SUPER_ADMIN) {
      return { errorStatus: 403, message: 'Developer account required.' };
    }
    return p;
  }

  function requireAdminReviewer(
    req: Request,
  ): DeveloperPortalPrincipal | { errorStatus: number; message: string } {
    const p = deps.getPrincipal(req);
    if (!p || !p.tokenVerified) {
      return { errorStatus: 401, message: 'Authentication required.' };
    }
    if (p.status !== 'Active' || !p.userId?.trim()) {
      return { errorStatus: 403, message: 'Active staff account required.' };
    }
    if (
      p.role !== UserRole.SUPER_ADMIN &&
      p.role !== UserRole.ADMIN &&
      p.role !== UserRole.COMMERCIAL_MANAGER
    ) {
      return { errorStatus: 403, message: 'TLC approval staff role required.' };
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

  // Developer: Add a new commercial project draft (assigned to developer, requires Super Admin approval to publish)
  router.post('/projects', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const auth = requireDeveloper(req);
    if ('errorStatus' in auth) {
      res.status(auth.errorStatus).json({ ok: false, message: auth.message });
      return;
    }
    if (!deps.createDeveloperProjectDraft) {
      res.status(503).json({ ok: false, message: 'Project creation is not configured right now.' });
      return;
    }
    try {
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
      const result = await deps.createDeveloperProjectDraft({ actor: auth, body });
      if (!result.ok) {
        res.status(result.status).json({ ok: false, message: result.message });
        return;
      }
      const createdProject = result.project;
      const projectId = String(createdProject.id || '').trim();
      const projectName = String(createdProject.officialName || projectId).trim();
      const now = new Date().toISOString();
      const snapshot = deps.getDeveloperProfileSnapshot
        ? await deps.getDeveloperProfileSnapshot(auth.userId).catch(() => null)
        : null;
      const developerName = snapshot?.name || auth.name;
      const developerCompany = snapshot?.company || auth.company;
      const developerEmail = snapshot?.email || auth.email;
      const developerPhone = snapshot?.phone || auth.phone;
      const developerRera = snapshot?.reraNumber || auth.reraNumber;
      const claimId = `claim_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const claimNote =
        typeof body.note === 'string' && body.note.trim()
          ? body.note.trim().slice(0, 500)
          : `New commercial project draft submitted by ${developerName || auth.userId} for Super Admin verification and association.`;
      const claim = await deps.store
        .createClaim({
          id: claimId,
          projectId,
          projectName,
          developerId: auth.userId,
          ...(developerName ? { developerName } : {}),
          ...(developerCompany ? { developerCompany } : {}),
          ...(developerEmail ? { developerEmail } : {}),
          ...(developerPhone ? { developerPhone } : {}),
          ...(developerRera ? { developerRera } : {}),
          type: 'Claim',
          status: 'Submitted',
          note: claimNote,
          verificationDocuments: sanitizeVerificationDocuments(body.verificationDocuments),
          auditHistory: [
            {
              id: `audit_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              action: 'submitted',
              actorId: auth.userId,
              ...(developerName ? { actorName: developerName } : {}),
              actorRole: auth.role,
              toStatus: 'Submitted',
              note: claimNote,
              at: now,
            },
          ],
          createdAt: now,
          updatedAt: now,
        })
        .catch(() => null);

      await deps.recordAuditLog?.({
        actorId: auth.userId,
        actorEmail: developerEmail || '',
        actorRole: auth.role,
        action: 'DEVELOPER_PROJECT_DRAFT_CREATED',
        resourceType: 'project',
        resourceId: projectId,
        metadata: { projectName, claimId: claim?.id },
      }).catch(() => {});

      res.status(201).json({
        ok: true,
        data: {
          project: createdProject,
          ...(claim ? { claim } : {}),
        },
      });
    } catch {
      res.status(503).json({ ok: false, message: 'Could not submit new project draft.' });
    }
  });

  router.get('/claims', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const auth = requireDeveloperOrPendingForClaims(req);
    if ('errorStatus' in auth) {
      res.status(auth.errorStatus).json({ ok: false, message: auth.message });
      return;
    }
    try {
      const rawClaims = await deps.store.listClaims(auth.userId);
      const claims = deps.enrichClaimsForAdmin ? await deps.enrichClaimsForAdmin(rawClaims) : rawClaims;
      res.json({ ok: true, data: { claims } });
    } catch {
      res.status(503).json({ ok: false, message: 'Developer claims unavailable.' });
    }
  });

  router.post('/claims', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const auth = requireDeveloperOrPendingForClaims(req);
    if ('errorStatus' in auth) {
      res.status(auth.errorStatus).json({ ok: false, message: auth.message });
      return;
    }
    try {
      const body = (req.body ?? {}) as {
        projectId?: unknown;
        projectName?: unknown;
        type?: unknown;
        note?: unknown;
        verificationDocuments?: unknown;
      };
      const projectId = typeof body.projectId === 'string' ? body.projectId.trim() : '';
      const projectName = typeof body.projectName === 'string' ? body.projectName.trim() : '';
      const type = body.type === 'Correction' ? 'Correction' : 'Claim';
      const note = typeof body.note === 'string' ? body.note.trim() : '';
      const verificationDocuments = sanitizeVerificationDocuments(body.verificationDocuments);

      if (type === 'Correction' && auth.status !== 'Active') {
        res.status(403).json({ ok: false, message: 'Active developer account required for project correction requests.' });
        return;
      }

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
      if (project.mergedIntoProjectId?.trim()) {
        res.status(409).json({
          ok: false,
          code: 'PROJECT_MERGED_LOCKED',
          message: 'This duplicate project has been merged. Submit requests on the canonical target project.',
        });
        return;
      }
      if (type === 'Correction' && !isDeveloperAssociatedWithProject(project, auth)) {
        res.status(403).json({
          ok: false,
          message: 'You can only request data corrections for projects linked to your developer account. Submit a Claim first.',
        });
        return;
      }
      const snapshot = deps.getDeveloperProfileSnapshot
        ? await deps.getDeveloperProfileSnapshot(auth.userId).catch(() => null)
        : null;
      const now = new Date().toISOString();
      const claimId = `claim_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const developerName = snapshot?.name || auth.name;
      const developerCompany = snapshot?.company || auth.company;
      const developerEmail = snapshot?.email || auth.email;
      const developerPhone = snapshot?.phone || auth.phone;
      const developerRera = snapshot?.reraNumber || auth.reraNumber;
      const created = await deps.store.createClaim({
        id: claimId,
        projectId,
        projectName: projectName || project.officialName,
        developerId: auth.userId,
        ...(developerName ? { developerName } : {}),
        ...(developerCompany ? { developerCompany } : {}),
        ...(developerEmail ? { developerEmail } : {}),
        ...(developerPhone ? { developerPhone } : {}),
        ...(developerRera ? { developerRera } : {}),
        type,
        status: 'Submitted',
        note,
        verificationDocuments,
        auditHistory: [
          {
            id: `audit_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            action: 'submitted',
            actorId: auth.userId,
            ...(developerName ? { actorName: developerName } : {}),
            actorRole: auth.role,
            toStatus: 'Submitted',
            note,
            at: now,
          },
        ],
        createdAt: now,
        updatedAt: now,
      });
      await deps.recordAuditLog?.({
        actorId: auth.userId,
        actorEmail: developerEmail || '',
        actorRole: auth.role,
        action: 'DEVELOPER_PROJECT_CLAIM_SUBMITTED',
        resourceType: 'developer_project_claim',
        resourceId: claimId,
        metadata: {
          projectId,
          projectName: created.projectName,
          claimType: type,
          documentCount: verificationDocuments.length,
        },
      }).catch(() => {});
      res.status(201).json({ ok: true, data: { claim: created } });
    } catch {
      res.status(503).json({ ok: false, message: 'Could not submit developer claim.' });
    }
  });

  // Super Admin: List all developer project claim requests with pending count and enriched developer details
  router.get('/admin/claims', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const auth = requireSuperAdmin(req);
    if ('errorStatus' in auth) {
      res.status(auth.errorStatus).json({ ok: false, message: auth.message });
      return;
    }
    try {
      const rawClaims = deps.store.listAllClaims ? await deps.store.listAllClaims() : [];
      const snapshotCache = new Map<string, { name?: string; company?: string; phone?: string; email?: string; reraNumber?: string } | null>();
      const baseClaims = await Promise.all(
        rawClaims.map(async (claim) => {
          let snapshot: { name?: string; company?: string; phone?: string; email?: string; reraNumber?: string } | null = null;
          if (
            (!claim.developerName || !claim.developerEmail || !claim.developerPhone || !claim.developerCompany) &&
            deps.getDeveloperProfileSnapshot
          ) {
            if (!snapshotCache.has(claim.developerId)) {
              snapshotCache.set(
                claim.developerId,
                await deps.getDeveloperProfileSnapshot(claim.developerId).catch(() => null),
              );
            }
            snapshot = snapshotCache.get(claim.developerId) ?? null;
          }
          const project = !claim.projectName ? await deps.getProjectById(claim.projectId).catch(() => null) : null;
          return {
            ...claim,
            projectName: claim.projectName || project?.officialName || claim.projectId,
            developerName: claim.developerName || snapshot?.name,
            developerCompany: claim.developerCompany || snapshot?.company,
            developerEmail: claim.developerEmail || snapshot?.email,
            developerPhone: claim.developerPhone || snapshot?.phone,
            developerRera: claim.developerRera || snapshot?.reraNumber,
            verificationDocuments: Array.isArray(claim.verificationDocuments) ? claim.verificationDocuments : [],
            auditHistory: Array.isArray(claim.auditHistory) && claim.auditHistory.length > 0
              ? claim.auditHistory
              : [
                  {
                    id: `audit_initial_${claim.id}`,
                    action: 'submitted' as const,
                    actorId: claim.developerId,
                    actorName: claim.developerName || snapshot?.name,
                    actorRole: UserRole.DEVELOPER,
                    toStatus: 'Submitted' as const,
                    note: claim.note,
                    at: claim.createdAt,
                  },
                ],
          };
        }),
      );
      const claims = deps.enrichClaimsForAdmin ? await deps.enrichClaimsForAdmin(baseClaims) : baseClaims;

      const pendingCount = claims.filter((c) => isPendingClaimStatus(c.status)).length;
      const documentsRequestedCount = claims.filter(
        (c) => c.status === 'Documents Requested' || c.status === 'Needs Correction',
      ).length;
      const approvedCount = claims.filter((c) => c.status === 'Approved').length;
      const rejectedCount = claims.filter((c) => c.status === 'Rejected').length;

      res.json({
        ok: true,
        data: {
          claims,
          pendingCount,
          counts: {
            all: claims.length,
            pending: pendingCount,
            documentsRequested: documentsRequestedCount,
            approved: approvedCount,
            rejected: rejectedCount,
          },
        },
      });
    } catch {
      res.status(503).json({ ok: false, message: 'Project claim requests unavailable.' });
    }
  });

  // Super Admin: PATCH review endpoint (supports Approved / Rejected / Documents Requested + user notification)
  router.patch('/admin/claims/:id', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const auth = requireAdminReviewer(req);
    if ('errorStatus' in auth) {
      res.status(auth.errorStatus).json({ ok: false, message: auth.message });
      return;
    }
    try {
      const claimId = String(req.params.id || '').trim();
      const existing = deps.store.getClaimById
        ? await deps.store.getClaimById(claimId)
        : (deps.store.listAllClaims ? (await deps.store.listAllClaims()).find((c) => c.id === claimId) ?? null : null);
      if (!existing) {
        res.status(404).json({ ok: false, message: 'Developer claim not found.' });
        return;
      }
      const body = (req.body ?? {}) as {
        decision?: unknown;
        reason?: unknown;
        requestedDocuments?: unknown;
      };
      const decision = String(body.decision || '').trim();
      if (decision !== 'Approved' && decision !== 'Rejected' && decision !== 'Documents Requested') {
        res.status(400).json({ ok: false, message: 'decision must be Approved, Rejected, or Documents Requested.' });
        return;
      }
      const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 500) : '';
      if ((decision === 'Rejected' || decision === 'Documents Requested') && !reason) {
        res.status(400).json({ ok: false, message: 'A review reason or document list note is required.' });
        return;
      }
      const requestedDocuments = Array.isArray(body.requestedDocuments)
        ? body.requestedDocuments
            .filter((d): d is string => typeof d === 'string' && d.trim().length > 0)
            .map((d) => d.trim().slice(0, 120))
            .slice(0, 10)
        : undefined;

      const nextBaseStatus: DeveloperClaimStatus =
        decision === 'Approved' ? 'Approved' : 'Needs Correction';
      const updated = deps.store.updateClaimStatus
        ? await deps.store.updateClaimStatus(claimId, nextBaseStatus)
        : { ...existing, status: nextBaseStatus, updatedAt: new Date().toISOString() };
      if (!updated) {
        res.status(404).json({ ok: false, message: 'Developer claim could not be updated.' });
        return;
      }

      const hookResult = deps.onClaimReviewed
        ? await deps.onClaimReviewed({
            claim: updated,
            decision,
            reason,
            requestedDocuments,
            actor: auth,
          })
        : {};

      const enriched: DeveloperProjectClaim = {
        ...updated,
        reviewDecision: decision,
        reviewReason: reason || undefined,
        requestedDocuments,
        reviewedBy: auth.userId,
        reviewedByName: auth.name || 'TLC Super Admin',
        reviewedAt: new Date().toISOString(),
      };
      res.json({
        ok: true,
        data: {
          claim: enriched,
          associatedProject: Boolean(hookResult?.associatedProject),
        },
      });
    } catch {
      res.status(503).json({ ok: false, message: 'Could not review developer claim.' });
    }
  });

  // Super Admin: POST review endpoint (PR #310 workflow)
  router.post('/admin/claims/:id/review', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const auth = requireSuperAdmin(req);
    if ('errorStatus' in auth) {
      res.status(auth.errorStatus).json({ ok: false, message: auth.message });
      return;
    }
    try {
      const claimId = String(req.params.id || '').trim();
      const body = (req.body ?? {}) as { action?: unknown; note?: unknown };
      const action = typeof body.action === 'string' ? body.action.trim() : '';
      const note = typeof body.note === 'string' ? body.note.trim().slice(0, 1000) : '';

      if (!['approve', 'reject', 'request_documents'].includes(action)) {
        res.status(400).json({ ok: false, message: 'Invalid action. Use approve, reject, or request_documents.' });
        return;
      }
      if ((action === 'reject' || action === 'request_documents') && note.length < 3) {
        res.status(400).json({
          ok: false,
          message:
            action === 'reject'
              ? 'Please provide a rejection reason (at least 3 characters).'
              : 'Please specify which verification documents are required (at least 3 characters).',
        });
        return;
      }

      if (!deps.store.getClaimById || !deps.store.updateClaim) {
        res.status(503).json({ ok: false, message: 'Claim review store is not configured.' });
        return;
      }

      const existing = await deps.store.getClaimById(claimId);
      if (!existing) {
        res.status(404).json({ ok: false, message: 'Project claim request not found.' });
        return;
      }
      if (existing.status === 'Approved' || existing.status === 'Rejected') {
        res.status(409).json({
          ok: false,
          code: 'CLAIM_ALREADY_DECIDED',
          message: `This claim has already been ${existing.status.toLowerCase()}.`,
        });
        return;
      }

      const now = new Date().toISOString();
      const baseHistory: DeveloperClaimAuditEntry[] =
        Array.isArray(existing.auditHistory) && existing.auditHistory.length > 0
          ? [...existing.auditHistory]
          : [
              {
                id: `audit_initial_${existing.id}`,
                action: 'submitted',
                actorId: existing.developerId,
                ...(existing.developerName ? { actorName: existing.developerName } : {}),
                actorRole: UserRole.DEVELOPER,
                toStatus: 'Submitted',
                note: existing.note,
                at: existing.createdAt,
              },
            ];

      let nextStatus: DeveloperClaimStatus;
      let associatedAccountIds: string[] | undefined;
      let auditActionName: string;

      if (action === 'approve') {
        if (deps.associateProjectWithDeveloper) {
          const assoc = await deps.associateProjectWithDeveloper({
            projectId: existing.projectId,
            developerAccountId: existing.developerId,
            claimId: existing.id,
            actor: auth,
            note,
          });
          if (!assoc.ok) {
            res.status(assoc.status).json({ ok: false, message: assoc.message });
            return;
          }
          associatedAccountIds = assoc.authorizedAccountIds;
        }
        nextStatus = 'Approved';
        auditActionName = 'DEVELOPER_PROJECT_CLAIM_APPROVED';
        baseHistory.push({
          id: `audit_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          action: 'approved',
          actorId: auth.userId,
          ...(auth.name ? { actorName: auth.name } : {}),
          actorRole: auth.role,
          fromStatus: existing.status,
          toStatus: 'Approved',
          ...(note ? { note } : {}),
          at: now,
        });
        baseHistory.push({
          id: `audit_${Date.now()}_assoc_${Math.random().toString(36).slice(2, 5)}`,
          action: 'project_associated',
          actorId: auth.userId,
          ...(auth.name ? { actorName: auth.name } : {}),
          actorRole: auth.role,
          fromStatus: 'Approved',
          toStatus: 'Approved',
          note: `Associated project ${existing.projectName} with developer account ${existing.developerId}.`,
          at: now,
        });
      } else if (action === 'reject') {
        nextStatus = 'Rejected';
        auditActionName = 'DEVELOPER_PROJECT_CLAIM_REJECTED';
        baseHistory.push({
          id: `audit_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          action: 'rejected',
          actorId: auth.userId,
          ...(auth.name ? { actorName: auth.name } : {}),
          actorRole: auth.role,
          fromStatus: existing.status,
          toStatus: 'Rejected',
          note,
          at: now,
        });
      } else {
        nextStatus = 'Documents Requested';
        auditActionName = 'DEVELOPER_PROJECT_CLAIM_DOCUMENTS_REQUESTED';
        baseHistory.push({
          id: `audit_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          action: 'documents_requested',
          actorId: auth.userId,
          ...(auth.name ? { actorName: auth.name } : {}),
          actorRole: auth.role,
          fromStatus: existing.status,
          toStatus: 'Documents Requested',
          note,
          at: now,
        });
      }

      const updated = await deps.store.updateClaim({
        ...existing,
        status: nextStatus,
        ...(note ? { adminNote: note } : {}),
        reviewedBy: auth.userId,
        ...(auth.name ? { reviewedByName: auth.name } : {}),
        reviewedAt: now,
        auditHistory: baseHistory,
        updatedAt: now,
      });

      await deps.recordAuditLog?.({
        actorId: auth.userId,
        actorEmail: auth.email || '',
        actorRole: auth.role,
        action: auditActionName,
        resourceType: 'developer_project_claim',
        resourceId: existing.id,
        metadata: {
          projectId: existing.projectId,
          projectName: existing.projectName,
          developerAccountId: existing.developerId,
          fromStatus: existing.status,
          toStatus: nextStatus,
          ...(note ? { note } : {}),
          ...(associatedAccountIds ? { authorizedAccountIds: associatedAccountIds } : {}),
        },
      }).catch(() => {});

      res.json({
        ok: true,
        data: {
          claim: updated,
          ...(action === 'approve' ? { associatedProjectId: existing.projectId, authorizedAccountIds: associatedAccountIds } : {}),
        },
      });
    } catch {
      res.status(503).json({ ok: false, message: 'Could not update project claim request.' });
    }
  });

  router.get('/monetization-status', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const auth = requireDeveloper(req);
    if ('errorStatus' in auth) {
      res.status(auth.errorStatus).json({ ok: false, message: auth.message });
      return;
    }
    try {
      const freeLeadThreshold = 10000;
      let uniqueLeadsUsed = 0;
      if (deps.countDeveloperUniqueLeads) {
        const allProjects = deps.listProjects ? await deps.listProjects() : [];
        const associatedIds = allProjects
          .filter(
            (proj) =>
              (!proj.division || proj.division === 'Commercial') &&
              proj.publicationState !== 'Archived' &&
              isDeveloperAssociatedWithProject(proj, auth),
          )
          .map((p) => p.id);
        uniqueLeadsUsed = Math.max(0, await deps.countDeveloperUniqueLeads(auth, associatedIds));
      }
      const freeLeadsRemaining = Math.max(0, freeLeadThreshold - uniqueLeadsUsed);
      res.json({
        ok: true,
        data: {
          freeLeadThreshold,
          uniqueLeadsUsed,
          freeLeadsRemaining,
          billingActive: false,
          planLabel: 'Free Developer Access (First 10,000 Unique Leads)',
        },
      });
    } catch {
      res.status(503).json({ ok: false, message: 'Developer monetization status unavailable.' });
    }
  });

  // Verified Broker Network for Developers (privacy-safe directory of TLC-verified active commercial CPs)
  router.get('/verified-brokers', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const auth = requireDeveloper(req);
    if ('errorStatus' in auth) {
      res.status(auth.errorStatus).json({ ok: false, message: auth.message });
      return;
    }
    try {
      const brokers = deps.listVerifiedBrokers ? await deps.listVerifiedBrokers() : [];
      res.json({ ok: true, data: { brokers } });
    } catch {
      res.status(503).json({ ok: false, message: 'Verified broker network unavailable.' });
    }
  });

  // Developer CP Performance Metrics across associated projects
  router.get('/cp-performance', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const auth = requireDeveloper(req);
    if ('errorStatus' in auth) {
      res.status(auth.errorStatus).json({ ok: false, message: auth.message });
      return;
    }
    try {
      const [allProjects, allEmpanelments] = await Promise.all([
        deps.listProjects ? deps.listProjects() : Promise.resolve([]),
        deps.store.listEmpanelments ? deps.store.listEmpanelments() : Promise.resolve([]),
      ]);
      const associatedIds = allProjects
        .filter(
          (proj) =>
            (!proj.division || proj.division === 'Commercial') &&
            proj.publicationState !== 'Archived' &&
            isDeveloperAssociatedWithProject(proj, auth),
        )
        .map((p) => p.id);
      const idSet = new Set(associatedIds);
      const scopedEmpanelments =
        auth.role === UserRole.SUPER_ADMIN
          ? allEmpanelments
          : allEmpanelments.filter((e) => idSet.has(e.projectId));
      const rows = deps.computeCpPerformance
        ? await deps.computeCpPerformance(auth, associatedIds, scopedEmpanelments)
        : [];
      res.json({ ok: true, data: { performance: rows } });
    } catch {
      res.status(503).json({ ok: false, message: 'CP performance metrics unavailable.' });
    }
  });

  async function requireVerifiedBrokerOrStaff(
    req: Request,
  ): Promise<
    | { principal: DeveloperPortalPrincipal; brokerCtx: VerifiedBrokerContext | null }
    | { errorStatus: number; code: string; message: string }
  > {
    const p = deps.getPrincipal(req);
    if (!p || !p.tokenVerified) {
      return { errorStatus: 401, code: 'AUTH_REQUIRED', message: 'Authentication required.' };
    }
    if (p.status !== 'Active' || !p.userId?.trim()) {
      return { errorStatus: 403, code: 'ACCOUNT_INACTIVE', message: 'Active account required.' };
    }
    if (isStaffRole(p.role)) {
      return { principal: p, brokerCtx: null };
    }
    if (p.role === UserRole.BROKER) {
      const ctx = deps.isVerifiedBroker ? await deps.isVerifiedBroker(p.userId) : { verified: false };
      if (!ctx.verified) {
        return {
          errorStatus: 403,
          code: 'VERIFIED_BROKER_REQUIRED',
          message: 'Only TLC-verified Channel Partners (Brokers) can access developer CP offers and sourcing contacts.',
        };
      }
      return { principal: p, brokerCtx: ctx };
    }
    return {
      errorStatus: 403,
      code: 'VERIFIED_BROKER_REQUIRED',
      message: 'Only TLC-verified Brokers or authorized staff can access this resource.',
    };
  }

  // P1-03: Developer progressive contact-access engine (>90% completeness) & 30-day inventory reconfirmation
  router.get('/readiness', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const auth = requireDeveloper(req);
    if ('errorStatus' in auth) {
      res.status(auth.errorStatus).json({ ok: false, message: auth.message });
      return;
    }
    try {
      const allProjects = deps.listProjects ? await deps.listProjects() : [];
      const associated = allProjects.filter(
        (proj) =>
          (!proj.division || proj.division === 'Commercial') &&
          proj.publicationState !== 'Archived' &&
          isDeveloperAssociatedWithProject(proj, auth),
      );
      const reconfirmList = deps.store.listReconfirmations ? await deps.store.listReconfirmations() : [];
      const reconfirmById = Object.fromEntries(reconfirmList.map((r) => [r.projectId, r]));

      const pocCountByProjectId: Record<string, number> = {};
      await Promise.all(
        associated.map(async (proj) => {
          const rec = await deps.store.getProjectContacts(proj.id, proj.developerStockStatus === 'Sold Out');
          pocCountByProjectId[proj.id] = rec.contacts.length;
        }),
      );

      const snapshot = deps.getDeveloperProfileSnapshot
        ? await deps.getDeveloperProfileSnapshot(auth.userId)
        : null;
      const profile = {
        name: snapshot?.name ?? auth.name,
        company: snapshot?.company ?? auth.company,
        phone: snapshot?.phone ?? auth.phone,
        email: snapshot?.email ?? auth.email,
        reraNumber: snapshot?.reraNumber ?? auth.reraNumber,
      };

      const readiness = evaluateDeveloperReadiness({
        profile,
        projects: associated,
        pocCountByProjectId,
        reconfirmationsByProjectId: reconfirmById,
      });

      res.json({ ok: true, data: { readiness } });
    } catch {
      res.status(503).json({ ok: false, message: 'Developer readiness check unavailable.' });
    }
  });

  router.post('/projects/:id/reconfirm', async (req, res) => {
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
        res.status(403).json({ ok: false, message: 'Cross-developer project reconfirmation is forbidden.' });
        return;
      }
      if (project.publicationState === 'Archived' && auth.role !== UserRole.SUPER_ADMIN) {
        res.status(403).json({ ok: false, message: 'Archived projects cannot be reconfirmed.' });
        return;
      }

      const body = (req.body ?? {}) as { stockStatus?: unknown; availableUnitsCount?: unknown; note?: unknown };
      const stockStatus = body.stockStatus as DeveloperStockReconfirmStatus;
      if (!['Active', 'Limited', 'Sold Out'].includes(stockStatus)) {
        res.status(400).json({ ok: false, message: 'stockStatus must be Active, Limited, or Sold Out.' });
        return;
      }
      let availableUnitsCount: number | undefined;
      if (body.availableUnitsCount !== undefined && body.availableUnitsCount !== null && body.availableUnitsCount !== '') {
        const parsed = Number(body.availableUnitsCount);
        if (!Number.isInteger(parsed) || parsed < 0 || parsed > 10000) {
          res.status(400).json({ ok: false, message: 'availableUnitsCount must be a non-negative integer.' });
          return;
        }
        availableUnitsCount = parsed;
      }
      const note = typeof body.note === 'string' ? body.note.trim().slice(0, 300) : '';
      const reconfirmedAt = new Date().toISOString();
      const record: DeveloperProjectReconfirmation = {
        projectId,
        stockStatus,
        ...(availableUnitsCount !== undefined ? { availableUnitsCount } : {}),
        note,
        reconfirmedBy: auth.userId,
        reconfirmedAt,
        nextDueAt: computeNextReconfirmationDueAt(reconfirmedAt),
      };
      const saved = deps.store.saveReconfirmation
        ? await deps.store.saveReconfirmation(record)
        : record;
      if (deps.onProjectReconfirmed) {
        await deps.onProjectReconfirmed(project, saved).catch(() => undefined);
      }
      res.json({ ok: true, data: { reconfirmation: saved } });
    } catch {
      res.status(503).json({ ok: false, message: 'Could not record 30-day inventory reconfirmation.' });
    }
  });

  // P1-04: Developer CP brokerage offers (developer-managed, visible to Verified Brokers only)
  router.get('/cp-offers', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const auth = requireDeveloper(req);
    if ('errorStatus' in auth) {
      res.status(auth.errorStatus).json({ ok: false, message: auth.message });
      return;
    }
    try {
      const offers = deps.store.listCpOffers ? await deps.store.listCpOffers() : [];
      if (auth.role === UserRole.SUPER_ADMIN) {
        res.json({ ok: true, data: { offers } });
        return;
      }
      const allProjects = deps.listProjects ? await deps.listProjects() : [];
      const projMap = new Map(allProjects.map((p) => [p.id, p]));
      const scoped: DeveloperCpBrokerageOffer[] = [];
      for (const offer of offers) {
        const proj = projMap.get(offer.projectId) ?? (await deps.getProjectById(offer.projectId));
        if (proj && isDeveloperAssociatedWithProject(proj, auth)) {
          scoped.push(offer);
        }
      }
      res.json({ ok: true, data: { offers: scoped } });
    } catch {
      res.status(503).json({ ok: false, message: 'CP brokerage offers unavailable.' });
    }
  });

  router.post('/cp-offers', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const auth = requireDeveloper(req);
    if ('errorStatus' in auth) {
      res.status(auth.errorStatus).json({ ok: false, message: auth.message });
      return;
    }
    try {
      const parsed = validateCpBrokerageOfferInput((req.body ?? {}) as Record<string, unknown>);
      if (!parsed.ok) {
        res.status(400).json({ ok: false, message: parsed.message });
        return;
      }
      const project = await deps.getProjectById(parsed.value.projectId);
      if (!project || (project.division && project.division !== 'Commercial')) {
        res.status(404).json({ ok: false, message: 'Commercial project not found.' });
        return;
      }
      if (!isDeveloperAssociatedWithProject(project, auth)) {
        res.status(403).json({ ok: false, message: 'Cross-developer CP brokerage offer modification is forbidden.' });
        return;
      }
      if (project.publicationState === 'Archived' && auth.role !== UserRole.SUPER_ADMIN) {
        res.status(403).json({ ok: false, message: 'Archived projects cannot publish CP brokerage offers.' });
        return;
      }
      if (project.developerStockStatus === 'Sold Out') {
        res.status(400).json({
          ok: false,
          code: 'SOLD_OUT_TLC_ROUTING',
          message: 'Sold-out developer stock routes exclusively through TLC Concierge (+91 9766880099).',
        });
        return;
      }
      const existing = parsed.value.id && deps.store.listCpOffers
        ? (await deps.store.listCpOffers()).find((o) => o.id === parsed.value.id)
        : undefined;
      if (existing && existing.projectId !== project.id) {
        res.status(403).json({ ok: false, message: 'Offer project mismatch.' });
        return;
      }
      const now = new Date().toISOString();
      const offer: DeveloperCpBrokerageOffer = {
        id: existing?.id ?? `cp_offer_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        projectId: project.id,
        projectName: project.officialName,
        developerId: auth.userId,
        commissionType: parsed.value.commissionType,
        commissionValue: parsed.value.commissionValue,
        paymentTerms: parsed.value.paymentTerms,
        notes: parsed.value.notes,
        status: parsed.value.status,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      };
      const saved = deps.store.saveCpOffer ? await deps.store.saveCpOffer(offer) : offer;
      res.status(existing ? 200 : 201).json({ ok: true, data: { offer: saved } });
    } catch {
      res.status(503).json({ ok: false, message: 'Could not save CP brokerage offer.' });
    }
  });

  // P1-04: Project-specific Client Registration Terms (Rule 29)
  router.get('/projects/:id/registration-terms', async (req, res) => {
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
      const projectId = String(req.params.id || '').trim();
      const project = await deps.getProjectById(projectId);
      if (!project || (project.division && project.division !== 'Commercial')) {
        res.status(404).json({ ok: false, message: 'Commercial project not found.' });
        return;
      }
      if (project.publicationState === 'Archived' && p.role !== UserRole.SUPER_ADMIN) {
        res.status(403).json({ ok: false, message: 'Archived projects cannot be accessed.' });
        return;
      }
      const isDevOwner = p.role === UserRole.DEVELOPER && isDeveloperAssociatedWithProject(project, p);
      if (!isDevOwner) {
        const brokerCheck = await requireVerifiedBrokerOrStaff(req);
        if ('errorStatus' in brokerCheck) {
          res.status(brokerCheck.errorStatus).json({ ok: false, code: brokerCheck.code, message: brokerCheck.message });
          return;
        }
      }
      const terms = deps.store.getRegistrationTerms ? await deps.store.getRegistrationTerms(projectId) : null;
      res.json({ ok: true, data: { terms } });
    } catch {
      res.status(503).json({ ok: false, message: 'Registration terms unavailable.' });
    }
  });

  router.put('/projects/:id/registration-terms', async (req, res) => {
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
        res.status(403).json({ ok: false, message: 'Cross-developer registration terms modification is forbidden.' });
        return;
      }
      if (project.publicationState === 'Archived' && auth.role !== UserRole.SUPER_ADMIN) {
        res.status(403).json({ ok: false, message: 'Archived projects cannot modify registration terms.' });
        return;
      }
      const parsed = validateClientRegistrationTermsInput((req.body ?? {}) as Record<string, unknown>);
      if (!parsed.ok) {
        res.status(400).json({ ok: false, message: parsed.message });
        return;
      }
      const existing = deps.store.getRegistrationTerms ? await deps.store.getRegistrationTerms(projectId) : null;
      const terms: DeveloperClientRegistrationTerms = {
        projectId: project.id,
        projectName: project.officialName,
        revision: (existing?.revision ?? 0) + 1,
        protectionWindowDays: parsed.value.protectionWindowDays,
        registrationLeadNoticeHours: parsed.value.registrationLeadNoticeHours,
        requireJointSiteVisit: parsed.value.requireJointSiteVisit,
        clientPhoneMode: parsed.value.clientPhoneMode,
        termsSummary: parsed.value.termsSummary,
        updatedBy: auth.userId,
        updatedAt: new Date().toISOString(),
      };
      const saved = deps.store.saveRegistrationTerms ? await deps.store.saveRegistrationTerms(terms) : terms;
      res.json({ ok: true, data: { terms: saved } });
    } catch {
      res.status(503).json({ ok: false, message: 'Could not save client registration terms.' });
    }
  });

  // P1-04: CP Empanelment (Developer review + Verified Broker applications)
  router.get('/empanelments', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const auth = requireDeveloper(req);
    if ('errorStatus' in auth) {
      res.status(auth.errorStatus).json({ ok: false, message: auth.message });
      return;
    }
    try {
      const all = deps.store.listEmpanelments ? await deps.store.listEmpanelments() : [];
      if (auth.role === UserRole.SUPER_ADMIN) {
        res.json({ ok: true, data: { empanelments: all } });
        return;
      }
      const allProjects = deps.listProjects ? await deps.listProjects() : [];
      const projMap = new Map(allProjects.map((p) => [p.id, p]));
      const scoped: DeveloperCpEmpanelment[] = [];
      for (const item of all) {
        const proj = projMap.get(item.projectId) ?? (await deps.getProjectById(item.projectId));
        if (proj && isDeveloperAssociatedWithProject(proj, auth)) {
          scoped.push(item);
        }
      }
      res.json({ ok: true, data: { empanelments: scoped } });
    } catch {
      res.status(503).json({ ok: false, message: 'Empanelment requests unavailable.' });
    }
  });

  router.patch('/empanelments/:id', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const auth = requireDeveloper(req);
    if ('errorStatus' in auth) {
      res.status(auth.errorStatus).json({ ok: false, message: auth.message });
      return;
    }
    try {
      const empanelmentId = String(req.params.id || '').trim();
      const all = deps.store.listEmpanelments ? await deps.store.listEmpanelments() : [];
      const existing = all.find((e) => e.id === empanelmentId);
      if (!existing) {
        res.status(404).json({ ok: false, message: 'Empanelment request not found.' });
        return;
      }
      const project = await deps.getProjectById(existing.projectId);
      if (!project || !isDeveloperAssociatedWithProject(project, auth)) {
        res.status(403).json({ ok: false, message: 'Cross-developer empanelment review is forbidden.' });
        return;
      }
      if (project.publicationState === 'Archived' && auth.role !== UserRole.SUPER_ADMIN) {
        res.status(403).json({ ok: false, message: 'Archived projects cannot modify empanelments.' });
        return;
      }
      const body = (req.body ?? {}) as { status?: unknown; decisionReason?: unknown };
      const status = body.status as CpEmpanelmentStatus;
      if (!['Approved', 'Rejected', 'Suspended'].includes(status)) {
        res.status(400).json({ ok: false, message: 'Decision status must be Approved, Rejected, or Suspended.' });
        return;
      }
      const decisionReason = typeof body.decisionReason === 'string' ? body.decisionReason.trim().slice(0, 300) : '';
      const updated: DeveloperCpEmpanelment = {
        ...existing,
        status,
        ...(decisionReason ? { decisionReason } : {}),
        decidedBy: auth.userId,
        updatedAt: new Date().toISOString(),
      };
      const saved = deps.store.saveEmpanelment ? await deps.store.saveEmpanelment(updated) : updated;
      if (deps.onEmpanelmentUpdated) {
        await deps.onEmpanelmentUpdated({ empanelment: saved, actor: auth }).catch(() => undefined);
      }
      res.json({ ok: true, data: { empanelment: saved } });
    } catch {
      res.status(503).json({ ok: false, message: 'Could not update empanelment status.' });
    }
  });

  // Verified Broker Hub: CP Brokerage Offers (Rule 24), Empanelment (Rule 25), Sourcing Manager Discovery (Rule 31)
  router.get('/broker-hub/offers', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const auth = await requireVerifiedBrokerOrStaff(req);
    if ('errorStatus' in auth) {
      res.status(auth.errorStatus).json({ ok: false, code: auth.code, message: auth.message });
      return;
    }
    try {
      const [offers, termsList, allProjects] = await Promise.all([
        deps.store.listCpOffers ? deps.store.listCpOffers() : Promise.resolve([]),
        deps.store.listRegistrationTerms ? deps.store.listRegistrationTerms() : Promise.resolve([]),
        deps.listProjects ? deps.listProjects() : Promise.resolve([]),
      ]);
      const projMap = new Map(allProjects.map((p) => [p.id, p]));
      const termsByProj = new Map(termsList.map((t) => [t.projectId, t]));
      const visible: Array<DeveloperCpBrokerageOffer & { registrationTerms: DeveloperClientRegistrationTerms | null }> = [];
      for (const offer of offers) {
        if (offer.status !== 'Active') continue;
        const proj = projMap.get(offer.projectId) ?? (await deps.getProjectById(offer.projectId));
        if (!proj || proj.publicationState === 'Archived' || proj.developerStockStatus === 'Sold Out') continue;
        visible.push({
          ...offer,
          registrationTerms: termsByProj.get(offer.projectId) ?? null,
        });
      }
      res.json({ ok: true, data: { offers: visible } });
    } catch {
      res.status(503).json({ ok: false, message: 'Developer CP offers unavailable.' });
    }
  });

  router.get('/broker-hub/empanelments', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const auth = await requireVerifiedBrokerOrStaff(req);
    if ('errorStatus' in auth) {
      res.status(auth.errorStatus).json({ ok: false, code: auth.code, message: auth.message });
      return;
    }
    try {
      const all = deps.store.listEmpanelments ? await deps.store.listEmpanelments() : [];
      const mine =
        auth.principal.role === UserRole.SUPER_ADMIN
          ? all
          : all.filter((e) => e.brokerUserId === auth.principal.userId);
      res.json({ ok: true, data: { empanelments: mine } });
    } catch {
      res.status(503).json({ ok: false, message: 'Broker empanelment list unavailable.' });
    }
  });

  router.post('/projects/:id/empanelment', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const auth = await requireVerifiedBrokerOrStaff(req);
    if ('errorStatus' in auth) {
      res.status(auth.errorStatus).json({ ok: false, code: auth.code, message: auth.message });
      return;
    }
    if (auth.principal.role !== UserRole.BROKER && auth.principal.role !== UserRole.SUPER_ADMIN) {
      res.status(403).json({ ok: false, message: 'Only verified Brokers can apply for project CP empanelment.' });
      return;
    }
    try {
      const projectId = String(req.params.id || '').trim();
      const project = await deps.getProjectById(projectId);
      if (!project || (project.division && project.division !== 'Commercial')) {
        res.status(404).json({ ok: false, message: 'Commercial project not found.' });
        return;
      }
      if (project.publicationState === 'Archived') {
        res.status(403).json({ ok: false, message: 'Archived projects do not accept CP empanelment.' });
        return;
      }
      if (project.developerStockStatus === 'Sold Out') {
        res.status(400).json({
          ok: false,
          code: 'SOLD_OUT_TLC_ROUTING',
          message: 'Sold-out projects route through TLC Concierge (+91 9766880099).',
        });
        return;
      }
      const existingAll = deps.store.listEmpanelments ? await deps.store.listEmpanelments() : [];
      const duplicate = existingAll.find(
        (e) =>
          e.projectId === projectId &&
          e.brokerUserId === auth.principal.userId &&
          (e.status === 'Pending' || e.status === 'Approved'),
      );
      if (duplicate) {
        res.status(409).json({
          ok: false,
          code: 'EMPANELMENT_EXISTS',
          message: `You already have an ${duplicate.status} CP empanelment request for this project.`,
        });
        return;
      }
      const body = (req.body ?? {}) as { note?: unknown; proposedTeamSize?: unknown };
      const note = typeof body.note === 'string' ? body.note.trim().slice(0, 400) : '';
      let proposedTeamSize: number | undefined;
      if (body.proposedTeamSize !== undefined && body.proposedTeamSize !== null && body.proposedTeamSize !== '') {
        const parsedSize = Number(body.proposedTeamSize);
        if (!Number.isInteger(parsedSize) || parsedSize < 1 || parsedSize > 500) {
          res.status(400).json({ ok: false, message: 'proposedTeamSize must be an integer between 1 and 500.' });
          return;
        }
        proposedTeamSize = parsedSize;
      }
      const now = new Date().toISOString();
      const record: DeveloperCpEmpanelment = {
        id: `emp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        projectId: project.id,
        projectName: project.officialName,
        brokerUserId: auth.principal.userId,
        brokerProfileId: auth.brokerCtx?.brokerProfileId,
        brokerName: auth.brokerCtx?.name || auth.principal.name || 'Verified Broker',
        brokerCompany: auth.brokerCtx?.company || auth.principal.company || '',
        brokerRera: auth.brokerCtx?.reraNumber || auth.principal.reraNumber || '',
        ...(proposedTeamSize !== undefined ? { proposedTeamSize } : {}),
        note,
        status: 'Pending',
        createdAt: now,
        updatedAt: now,
      };
      const saved = deps.store.saveEmpanelment ? await deps.store.saveEmpanelment(record) : record;
      res.status(201).json({ ok: true, data: { empanelment: saved } });
    } catch {
      res.status(503).json({ ok: false, message: 'Could not submit CP empanelment application.' });
    }
  });

  // Verified Broker Hub: Verified Developer Projects with Active Stock + CP Offers + Empanelment
  router.get('/broker-hub/projects', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const auth = await requireVerifiedBrokerOrStaff(req);
    if ('errorStatus' in auth) {
      res.status(auth.errorStatus).json({ ok: false, code: auth.code, message: auth.message });
      return;
    }
    try {
      const [allProjects, offers, empanelments, termsList] = await Promise.all([
        deps.listProjects ? deps.listProjects() : Promise.resolve([]),
        deps.store.listCpOffers ? deps.store.listCpOffers() : Promise.resolve([]),
        deps.store.listEmpanelments ? deps.store.listEmpanelments() : Promise.resolve([]),
        deps.store.listRegistrationTerms ? deps.store.listRegistrationTerms() : Promise.resolve([]),
      ]);
      const activeOfferByProj = new Map<string, DeveloperCpBrokerageOffer>();
      for (const offer of offers) {
        if (offer.status === 'Active' && !activeOfferByProj.has(offer.projectId)) {
          activeOfferByProj.set(offer.projectId, offer);
        }
      }
      const myEmpByProj = new Map<string, DeveloperCpEmpanelment>();
      for (const emp of empanelments) {
        if (emp.brokerUserId === auth.principal.userId && !myEmpByProj.has(emp.projectId)) {
          myEmpByProj.set(emp.projectId, emp);
        }
      }
      const termsByProj = new Map(termsList.map((t) => [t.projectId, t]));
      const verifiedProjects = allProjects
        .filter(
          (p) =>
            (!p.division || p.division === 'Commercial') &&
            p.publicationState !== 'Archived' &&
            p.publicationState !== 'Draft' &&
            p.publicationState !== 'Withdrawn' &&
            (Boolean(p.developerId) ||
              Boolean(p.submittedById) ||
              (Array.isArray(p.authorizedAccountIds) && p.authorizedAccountIds.length > 0) ||
              activeOfferByProj.has(p.id)),
        )
        .map((p) => ({
          id: p.id,
          officialName: p.officialName,
          locality: p.locality || '',
          developerName: p.developerName || '',
          category: p.category || '',
          reraNumber: p.reraNumber || '',
          areaRange: p.areaRange || '',
          priceRange: p.priceRange || '',
          developerStockStatus: p.developerStockStatus || 'Available',
          soldOutTlcRouting: p.developerStockStatus === 'Sold Out',
          activeOffer: p.developerStockStatus === 'Sold Out' ? null : (activeOfferByProj.get(p.id) ?? null),
          myEmpanelment: myEmpByProj.get(p.id) ?? null,
          registrationTerms: termsByProj.get(p.id) ?? null,
        }));
      res.json({ ok: true, data: { projects: verifiedProjects } });
    } catch {
      res.status(503).json({ ok: false, message: 'Verified developer projects unavailable.' });
    }
  });

  router.get('/broker-hub/sourcing-managers', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const auth = await requireVerifiedBrokerOrStaff(req);
    if ('errorStatus' in auth) {
      res.status(auth.errorStatus).json({ ok: false, code: auth.code, message: auth.message });
      return;
    }
    try {
      const [allProjects, allContacts] = await Promise.all([
        deps.listProjects ? deps.listProjects() : Promise.resolve([]),
        deps.store.listAllProjectContacts ? deps.store.listAllProjectContacts() : Promise.resolve([]),
      ]);
      const contactsByProject = new Map(allContacts.map((c) => [c.projectId, c.contacts]));
      const items = allProjects
        .filter((p) => (!p.division || p.division === 'Commercial') && p.publicationState !== 'Archived')
        .map((proj) => projectSourcingManagerDiscovery(proj, contactsByProject.get(proj.id) ?? []))
        .filter((item) => item.soldOutTlcRouting || item.sourcingManagers.length > 0);
      res.json({ ok: true, data: { projects: items } });
    } catch {
      res.status(503).json({ ok: false, message: 'Sourcing manager directory unavailable.' });
    }
  });

  // P1-05 (Rule 28): Paid Authorized Developer Broker-Database Export Infrastructure
  // Pricing and direct export downloads remain strictly disabled during beta until Super Admin/Finance approval.
  async function computeDeveloperEligibilitySnapshot(auth: DeveloperPortalPrincipal) {
    const allProjects = deps.listProjects ? await deps.listProjects() : [];
    const associated = allProjects.filter(
      (proj) =>
        (!proj.division || proj.division === 'Commercial') &&
        proj.publicationState !== 'Archived' &&
        isDeveloperAssociatedWithProject(proj, auth),
    );
    const reconfirmList = deps.store.listReconfirmations ? await deps.store.listReconfirmations() : [];
    const reconfirmById = Object.fromEntries(reconfirmList.map((r) => [r.projectId, r]));
    const pocCountByProjectId: Record<string, number> = {};
    await Promise.all(
      associated.map(async (proj) => {
        const rec = await deps.store.getProjectContacts(proj.id, proj.developerStockStatus === 'Sold Out');
        pocCountByProjectId[proj.id] = rec.contacts.length;
      }),
    );
    const snapshot = deps.getDeveloperProfileSnapshot
      ? await deps.getDeveloperProfileSnapshot(auth.userId)
      : null;
    return evaluateDeveloperReadiness({
      profile: {
        name: snapshot?.name ?? auth.name,
        company: snapshot?.company ?? auth.company,
        phone: snapshot?.phone ?? auth.phone,
        email: snapshot?.email ?? auth.email,
        reraNumber: snapshot?.reraNumber ?? auth.reraNumber,
      },
      projects: associated,
      pocCountByProjectId,
      reconfirmationsByProjectId: reconfirmById,
    });
  }

  router.get('/broker-export/status', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const auth = requireDeveloper(req);
    if ('errorStatus' in auth) {
      res.status(auth.errorStatus).json({ ok: false, message: auth.message });
      return;
    }
    try {
      const [readiness, allRequests] = await Promise.all([
        computeDeveloperEligibilitySnapshot(auth),
        deps.store.listBrokerExportRequests ? deps.store.listBrokerExportRequests() : Promise.resolve([]),
      ]);
      const scopedRequests =
        auth.role === UserRole.SUPER_ADMIN
          ? allRequests
          : allRequests.filter((r) => r.developerUserId === auth.userId);
      res.json({
        ok: true,
        data: {
          paidServicesEnabled: false,
          paidExportEnabled: false,
          requiresSuperAdminApproval: true,
          eligibility: {
            eligible: readiness.unlimitedEligibleDiscovery,
            overallCompletenessPct: readiness.overallCompletenessPct,
            thresholdPct: readiness.thresholdPct,
            contactAccessTier: readiness.contactAccessTier,
          },
          packages: DEVELOPER_BROKER_EXPORT_PACKAGES,
          requests: scopedRequests,
        },
      });
    } catch {
      res.status(503).json({ ok: false, message: 'Broker-database export status unavailable.' });
    }
  });

  router.post('/broker-export/requests', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const auth = requireDeveloper(req);
    if ('errorStatus' in auth) {
      res.status(auth.errorStatus).json({ ok: false, message: auth.message });
      return;
    }
    try {
      const readiness = await computeDeveloperEligibilitySnapshot(auth);
      if (auth.role !== UserRole.SUPER_ADMIN && !readiness.unlimitedEligibleDiscovery) {
        res.status(403).json({
          ok: false,
          code: 'COMPLETENESS_BELOW_THRESHOLD',
          message: `Complete >${readiness.thresholdPct}% developer profile & active commercial project readiness before requesting authorized broker-database export (${readiness.overallCompletenessPct}% recorded).`,
        });
        return;
      }
      const parsed = validateDeveloperBrokerExportInput((req.body ?? {}) as Record<string, unknown>);
      if (!parsed.ok) {
        res.status(400).json({ ok: false, message: parsed.message });
        return;
      }
      const now = new Date().toISOString();
      const record: DeveloperBrokerExportRequest = {
        id: `dev_exp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        developerUserId: auth.userId,
        developerName: auth.name || 'Developer Account',
        developerCompany: auth.company || '',
        packageCode: parsed.value.packageCode,
        targetLocalities: parsed.value.targetLocalities,
        segments: parsed.value.segments,
        businessPurpose: parsed.value.businessPurpose,
        readinessPctAtRequest: readiness.overallCompletenessPct,
        status: 'Pending Super Admin Approval',
        paidExportEnabled: false,
        createdAt: now,
        updatedAt: now,
      };
      const saved = deps.store.saveBrokerExportRequest
        ? await deps.store.saveBrokerExportRequest(record)
        : record;
      res.status(201).json({
        ok: true,
        data: {
          request: saved,
          paidExportEnabled: false,
          message: 'Export authorization request recorded. Paid broker-database export remains disabled until Super Admin and Finance activation.',
        },
      });
    } catch {
      res.status(503).json({ ok: false, message: 'Could not submit broker-database export request.' });
    }
  });

  router.post('/broker-export/download', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const auth = requireDeveloper(req);
    if ('errorStatus' in auth) {
      res.status(auth.errorStatus).json({ ok: false, message: auth.message });
      return;
    }
    res.status(403).json({
      ok: false,
      code: 'PAID_EXPORT_DISABLED',
      paidExportEnabled: false,
      message: 'Paid authorized developer broker-database downloads are disabled during beta pending Finance & Super Admin pricing activation.',
    });
  });

  router.patch('/broker-export/requests/:id', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const p = deps.getPrincipal(req);
    if (!p || !p.tokenVerified) {
      res.status(401).json({ ok: false, message: 'Authentication required.' });
      return;
    }
    if (p.status !== 'Active' || (p.role !== UserRole.SUPER_ADMIN && p.role !== UserRole.ADMIN)) {
      res.status(403).json({ ok: false, message: 'Only active Super Admin or Admin can review developer broker-database export requests.' });
      return;
    }
    try {
      const requestId = String(req.params.id || '').trim();
      const all = deps.store.listBrokerExportRequests ? await deps.store.listBrokerExportRequests() : [];
      const existing = all.find((r) => r.id === requestId);
      if (!existing) {
        res.status(404).json({ ok: false, message: 'Broker-database export request not found.' });
        return;
      }
      const body = (req.body ?? {}) as { decision?: unknown; reason?: unknown };
      const decision =
        body.decision === 'Approved'
          ? 'Approved (Awaiting Paid Activation)'
          : body.decision === 'Rejected'
            ? 'Rejected'
            : null;
      const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 300) : '';
      if (!decision || !reason) {
        res.status(400).json({ ok: false, message: 'Provide decision (Approved or Rejected) and an audit reason.' });
        return;
      }
      const updated: DeveloperBrokerExportRequest = {
        ...existing,
        status: decision,
        decisionReason: reason,
        decidedBy: p.userId,
        paidExportEnabled: false,
        updatedAt: new Date().toISOString(),
      };
      const saved = deps.store.saveBrokerExportRequest
        ? await deps.store.saveBrokerExportRequest(updated)
        : updated;
      res.json({ ok: true, data: { request: saved } });
    } catch {
      res.status(503).json({ ok: false, message: 'Could not review broker-database export request.' });
    }
  });

  return router;
}
