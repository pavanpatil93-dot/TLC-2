import express from 'express';
import {
  UserRole,
  type DirectoryProject,
  type PropertyItem,
  type PropertyMediaItem,
} from '../src/types/tlc.js';
import type { TlcDataRepository } from './db.js';
import type { MasterSheetService } from './masterSheet.js';
import type { ProjectCleanupRepository } from './projectCleanupRoute.js';
import {
  ProjectGovernanceUnavailableError,
  transitionProjectGovernanceState,
} from './projectCleanup.js';
import { approvedRecord, projectDraftDuplicate, validSource } from './projectDraft.js';
import {
  projectPublicationTransition,
  type ProjectPublicationAction,
  type ProjectPublicationState,
} from './projectPublication.js';
import { directoryProjects, overlayStoredProjectGovernance } from './publicDirectory.js';
import {
  classifyDirectoryProjects,
  PROJECT_CLASSIFICATION_LABELS,
  type ProjectClassificationLabel,
} from '../src/utils/projectDirectoryClassifier.js';
import {
  buildDuplicateProjectAudit,
  type ProjectLinkCounts,
} from '../src/utils/projectDuplicateAudit.js';
import { isVerifiedPublicAvailable, projectPublicProperty } from './projections.js';
import {
  buildCanonicalProjectSlug,
  compareProjectDuplicates,
  computeProjectFieldDiff,
  countLinkedPropertiesForProject,
  evaluateProjectCompleteness,
  evaluateProjectDeletionEligibility,
  evaluateProjectPublicationEligibility,
  filterAndSearchProjects,
  findProjectDuplicateCandidates,
  getProjectMediaBreakdown,
  isProjectIdentityLocked,
  prepareProjectMerge,
  resolveProjectPublicationState,
  type ProjectFieldAuditEntry,
  type ProjectMergePreparationPlan,
} from './projectDirectoryV1.js';

export interface ProjectManagementRouterDeps {
  db: TlcDataRepository;
  masterSheet: MasterSheetService;
  projectCleanupRepo?: ProjectCleanupRepository;
  databaseProjectAuthority: boolean;
  isStaffRole: (role: UserRole) => boolean;
  isApprovalRole: (role: UserRole) => boolean;
  onDeveloperProposalDecision?: (args: {
    project: DirectoryProject;
    proposal: NonNullable<DirectoryProject['pendingDeveloperProposal']>;
    decision: 'apply' | 'dismiss' | 'request_documents';
    note: string;
    requestedDocuments?: string[];
    actor: { id: string; email: string; name: string; role: UserRole };
  }) => Promise<void>;
}

function getActivePrincipal(req: express.Request) {
  const principal = req.principal;
  if (!principal || principal.tokenVerified !== true) return null;
  if (principal.status !== 'Active') return null;
  return principal;
}

function requireVerifiedSuperAdmin(req: express.Request, res: express.Response) {
  const principal = req.principal;
  if (!principal || principal.tokenVerified !== true) {
    res.status(401).json({ ok: false, code: 'AUTH_REQUIRED', message: 'Authentication required.' });
    return null;
  }
  if (principal.role !== UserRole.SUPER_ADMIN || principal.status !== 'Active') {
    res.status(403).json({ ok: false, code: 'FORBIDDEN', message: 'Active Super Admin required.' });
    return null;
  }
  return principal;
}

function requireActiveStaff(
  req: express.Request,
  res: express.Response,
  isStaffRole: (role: UserRole) => boolean
) {
  const principal = req.principal;
  if (!principal || principal.tokenVerified !== true) {
    res.status(401).json({ ok: false, code: 'AUTH_REQUIRED', message: 'Authentication required.' });
    return null;
  }
  if (principal.status !== 'Active' || !isStaffRole(principal.role)) {
    res.status(403).json({ ok: false, code: 'FORBIDDEN', message: 'Authorized TLC staff required.' });
    return null;
  }
  return principal;
}

function requireActiveWritableStaff(
  req: express.Request,
  res: express.Response,
  isStaffRole: (role: UserRole) => boolean
) {
  const principal = requireActiveStaff(req, res, isStaffRole);
  if (!principal) return null;
  if (principal.role === UserRole.READ_ONLY) {
    res.status(403).json({ ok: false, code: 'FORBIDDEN', message: 'Read-only accounts cannot modify projects.' });
    return null;
  }
  return principal;
}

function requireApprovalStaff(
  req: express.Request,
  res: express.Response,
  isApprovalRole: (role: UserRole) => boolean
) {
  const principal = req.principal;
  if (!principal || principal.tokenVerified !== true) {
    res.status(401).json({ ok: false, code: 'AUTH_REQUIRED', message: 'Authentication required.' });
    return null;
  }
  if (principal.status !== 'Active' || !isApprovalRole(principal.role)) {
    res.status(403).json({ ok: false, code: 'FORBIDDEN', message: 'Active TLC approval role required.' });
    return null;
  }
  return principal;
}

export function createProjectManagementRouter(deps: ProjectManagementRouterDeps): {
  publicRouter: express.Router;
  adminRouter: express.Router;
} {
  const publicRouter = express.Router();
  const adminRouter = express.Router();
  adminRouter.use(express.json({ limit: '64kb' }));

  const fallbackFieldAudit: ProjectFieldAuditEntry[] = [];
  const fallbackMergePlans: ProjectMergePreparationPlan[] = [];

  async function recordAudit(entry: ProjectFieldAuditEntry): Promise<ProjectFieldAuditEntry> {
    if (deps.db.recordProjectFieldAudit) {
      const saved = await deps.db.recordProjectFieldAudit(entry);
      if (saved) return saved;
    }
    const stored = { ...entry, id: fallbackFieldAudit.length + 1 };
    fallbackFieldAudit.unshift(stored);
    return stored;
  }

  async function loadEffectiveProjects(): Promise<DirectoryProject[]> {
    const dbStored = deps.db.isConfigured() ? await deps.db.listProjects() : [];
    let combined: DirectoryProject[] = dbStored;
    if (
      !deps.databaseProjectAuthority &&
      deps.masterSheet.isConfigured() &&
      deps.masterSheet.isAuthorizedSheet()
    ) {
      try {
        const live = await deps.masterSheet.fetchActiveProjects(false);
        const dbById = new Map(dbStored.map((p) => [p.id, p]));
        const mergedLive = live.projects.map((lp) =>
          overlayStoredProjectGovernance(lp, dbById.get(lp.id))
        );
        combined = [...mergedLive, ...dbStored.filter((p) => !p.id.startsWith('prj-'))];
      } catch {
        // Fall back to stored projects on transient Master Sheet failure
      }
    }
    const commercial = combined.filter((p) => p.division === 'Commercial');
    if (typeof deps.db.applyProjectEdits === 'function') {
      return await deps.db.applyProjectEdits(commercial).catch(() => commercial);
    }
    return commercial;
  }

  async function loadInventoryContext(options?: { approvedMediaOnly?: boolean }): Promise<{
    projects: DirectoryProject[];
    properties: PropertyItem[];
    centralMedia: PropertyMediaItem[];
  }> {
    const loadMedia = () => {
      if (!deps.db.isConfigured()) return Promise.resolve([] as PropertyMediaItem[]);
      if (options?.approvedMediaOnly && typeof deps.db.listApprovedCentralMedia === 'function') {
        return deps.db.listApprovedCentralMedia().catch(() => [] as PropertyMediaItem[]);
      }
      return deps.db.listCentralMedia().catch(() => [] as PropertyMediaItem[]);
    };
    const [projects, properties, centralMedia] = await Promise.all([
      loadEffectiveProjects(),
      deps.db.isConfigured() ? deps.db.listProperties().catch(() => [] as PropertyItem[]) : Promise.resolve([] as PropertyItem[]),
      loadMedia(),
    ]);
    return { projects, properties, centralMedia };
  }

  async function loadContactCounts(projectIds: readonly string[]): Promise<Map<string, number>> {
    const counts = new Map<string, number>();
    if (!deps.db.listPrivateProjectContactRows || projectIds.length === 0) return counts;
    try {
      const rows = await deps.db.listPrivateProjectContactRows(projectIds);
      for (const row of rows) {
        const len = Array.isArray(row.contacts) ? row.contacts.length : 0;
        counts.set(row.project_id, len);
      }
    } catch {
      // Fail safely when contact table is unavailable
    }
    return counts;
  }

  function findProjectByIdentifier(projects: readonly DirectoryProject[], idOrSlug: string): DirectoryProject | null {
    const clean = decodeURIComponent(String(idOrSlug || '')).trim().toLowerCase();
    if (!clean) return null;
    return (
      projects.find((p) => p.id.toLowerCase() === clean) ||
      projects.find((p) => buildCanonicalProjectSlug(p).toLowerCase() === clean) ||
      null
    );
  }

  async function executePublicationAction(
    req: express.Request,
    res: express.Response,
    action: ProjectPublicationAction
  ) {
    res.set('Cache-Control', 'private, no-store');
    const principal =
      action === 'submit' || action === 'reopen'
        ? requireActiveWritableStaff(req, res, deps.isStaffRole)
        : requireApprovalStaff(req, res, deps.isApprovalRole);
    if (!principal) return;

    const id = String(req.params.id || '').trim();
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
    if (!id || !reason || reason.length > 500) {
      res.status(400).json({
        ok: false,
        code: 'INVALID_REASON',
        message: 'Provide a clear reason or verification source (1-500 characters).',
      });
      return;
    }

    try {
      const { projects } = await loadInventoryContext();
      const project = projects.find((p) => p.id === id && p.division === 'Commercial');
      if (!project) {
        res.status(404).json({ ok: false, code: 'NOT_FOUND', message: 'Commercial project not found.' });
        return;
      }
      if (project.mergedIntoProjectId?.trim()) {
        res.status(409).json({
          ok: false,
          code: 'PROJECT_MERGED_LOCKED',
          message: 'Merged duplicate projects cannot change publication state.',
        });
        return;
      }

      const currentState = resolveProjectPublicationState(project) as ProjectPublicationState;
      const releasing = action === 'approve' || action === 'publish';
      let duplicate = false;
      if (releasing) {
        if (
          !project.developerName?.trim() ||
          (action === 'approve'
            ? !validSource(reason)
            : project.id.startsWith('TLC-PRJ-DRAFT-') && !approvedRecord(project as any, false))
        ) {
          res.status(400).json({
            ok: false,
            code: 'VERIFICATION_EVIDENCE_REQUIRED',
            message:
              'A developer name and recorded direct HTTPS verification source (without query parameters) are required.',
          });
          return;
        }
        const others = projects.filter((p) => p.id !== id);
        duplicate = projectDraftDuplicate(project, others);
        if (duplicate) {
          res.status(409).json({
            ok: false,
            code: 'PROJECT_DUPLICATE_CONFLICT',
            message: 'Matching project name and locality or MahaRERA registration already exists.',
          });
          return;
        }
      }

      const event = projectPublicationTransition({
        state: currentState,
        action,
        actorId: principal.id,
        role: principal.role,
        active: true,
        commercial: true,
        duplicate,
        evidenceConfirmed: releasing,
        reason,
        at: new Date().toISOString(),
      });
      if (!event) {
        res.status(409).json({
          ok: false,
          code: 'INVALID_STATE_TRANSITION',
          message: `Cannot perform '${action}' from state '${currentState}'.`,
        });
        return;
      }

      const persisted = deps.db.transitionProjectPublicationState
        ? await deps.db.transitionProjectPublicationState(id, currentState, event)
        : deps.db.transitionProjectDraft && id.startsWith('TLC-PRJ-DRAFT-')
          ? await deps.db.transitionProjectDraft(id, currentState, event)
          : false;

      if (!persisted) {
        res.status(409).json({
          ok: false,
          code: 'TRANSITION_CONFLICT',
          message: 'Project state changed concurrently or persistence is unavailable for this record.',
        });
        return;
      }

      const auditActionMap: Record<ProjectPublicationAction, ProjectFieldAuditEntry['action']> = {
        submit: 'submit_review',
        approve: 'approve',
        publish: 'publish',
        return_for_correction: 'return_for_correction',
        unpublish: 'unpublish',
        withdraw: 'withdraw',
        reopen: 'reopen',
      };

      const audit = await recordAudit({
        projectId: id,
        action: auditActionMap[action],
        actorId: principal.id,
        actorRole: principal.role,
        reason,
        previousState: event.from,
        nextState: event.to,
        changedFields: [
          { field: 'publicationState', before: event.from, after: event.to },
          ...(action === 'publish' ? [{ field: 'identityLocked', before: Boolean(project.identityLocked), after: true }] : []),
          ...(action === 'return_for_correction' ? [{ field: 'returnReason', before: project.returnReason ?? null, after: reason }] : []),
        ],
        createdAt: event.at,
      });

      res.json({
        ok: true,
        projectId: id,
        previousState: event.from,
        state: event.to,
        event,
        audit,
      });
    } catch (err: any) {
      res.status(503).json({
        ok: false,
        code: 'PUBLICATION_UNAVAILABLE',
        message: err?.message || 'Unable to transition project publication state.',
      });
    }
  }

  const publicProjectSearchCache = new Map<
    string,
    { epochKey: string; expiresAt: number; payload: Record<string, unknown> }
  >();
  const PUBLIC_PROJECT_SEARCH_CACHE_MAX = 100;

  // =========================================================================
  // 1. PUBLIC / STAFF PROJECT SEARCH & FILTERS: GET /api/projects/search
  // =========================================================================
  publicRouter.get('/search', async (req, res) => {
    try {
      const principal = getActivePrincipal(req);
      const staffViewer = Boolean(principal && deps.isStaffRole(principal.role));
      res.set(
        'Cache-Control',
        staffViewer ? 'private, no-store' : 'public, max-age=60, stale-while-revalidate=300'
      );

      const offset = req.query.offset !== undefined ? Number(req.query.offset) : 0;
      const limit = req.query.limit !== undefined ? Number(req.query.limit) : 50;
      const minCompleteness =
        req.query.minCompleteness !== undefined ? Number(req.query.minCompleteness) : undefined;
      const sortRaw = String(req.query.sort || 'name').trim().toLowerCase();

      if (
        !Number.isSafeInteger(offset) ||
        offset < 0 ||
        !Number.isSafeInteger(limit) ||
        limit < 1 ||
        limit > 100 ||
        (minCompleteness !== undefined && (!Number.isFinite(minCompleteness) || minCompleteness < 0 || minCompleteness > 100)) ||
        !['name', 'completeness', 'units'].includes(sortRaw)
      ) {
        res.set('Cache-Control', 'no-store');
        res.status(400).json({ ok: false, code: 'INVALID_SEARCH_PARAMS', message: 'Invalid search pagination or filter parameters.' });
        return;
      }

      const strParam = (name: string) => {
        const val = req.query[name];
        return typeof val === 'string' ? val.trim().slice(0, 120) : undefined;
      };
      const hasApprovedMedia =
        req.query.hasApprovedMedia === 'true'
          ? true
          : req.query.hasApprovedMedia === 'false'
            ? false
            : undefined;

      const canCache = !staffViewer && typeof deps.db.getEgressCacheEpoch === 'function';
      const readSearchEpoch = () =>
        `${deps.db.getEgressCacheEpoch!('projects')}:${deps.db.getEgressCacheEpoch!('properties')}:${deps.db.getEgressCacheEpoch!('central_media')}`;
      const cacheKey = canCache
        ? JSON.stringify([
            strParam('q') || '',
            strParam('locality') || '',
            strParam('zone') || '',
            strParam('developer') || '',
            strParam('constructionStatus') || '',
            strParam('verificationStatus') || '',
            strParam('developerStockStatus') || '',
            hasApprovedMedia ?? '',
            minCompleteness ?? '',
            sortRaw,
            offset,
            limit,
          ])
        : '';
      const startEpoch = canCache ? readSearchEpoch() : '';
      if (canCache) {
        const cached = publicProjectSearchCache.get(cacheKey);
        if (cached && cached.epochKey === startEpoch && Date.now() < cached.expiresAt) {
          publicProjectSearchCache.delete(cacheKey);
          publicProjectSearchCache.set(cacheKey, cached);
          res.json(cached.payload);
          return;
        }
      }

      const { projects, properties, centralMedia } = await loadInventoryContext({
        approvedMediaOnly: !staffViewer,
      });
      const visibleProperties = staffViewer
        ? properties
        : properties.filter((prop) => isVerifiedPublicAvailable(prop));
      const result = filterAndSearchProjects(
        projects,
        {
          q: strParam('q'),
          locality: strParam('locality'),
          zone: strParam('zone'),
          developer: strParam('developer'),
          constructionStatus: strParam('constructionStatus'),
          verificationStatus: strParam('verificationStatus'),
          publicationState: staffViewer ? strParam('publicationState') : 'published',
          developerStockStatus: strParam('developerStockStatus'),
          hasApprovedMedia,
          minCompleteness,
          sort: sortRaw as 'name' | 'completeness' | 'units',
          offset,
          limit,
          staffViewer,
        },
        { properties: visibleProperties, centralMedia }
      );

      const safeItems = result.items.map((item) => {
        if (staffViewer) return item;
        const projected = directoryProjects([item], false)[0] ?? {};
        return {
          ...projected,
          canonicalSlug: item.canonicalSlug,
          completeness: {
            score: item.completeness.score,
            tier: item.completeness.tier,
          },
          linkedPropertyCount: item.linkedPropertyCount,
          approvedMediaCount: item.approvedMediaCount,
        };
      });

      const payload = {
        ok: true,
        items: safeItems,
        total: result.total,
        offset: result.offset,
        limit: result.limit,
      };
      if (canCache && readSearchEpoch() === startEpoch) {
        if (publicProjectSearchCache.size >= PUBLIC_PROJECT_SEARCH_CACHE_MAX) {
          const oldest = publicProjectSearchCache.keys().next().value;
          if (oldest !== undefined) publicProjectSearchCache.delete(oldest);
        }
        publicProjectSearchCache.set(cacheKey, {
          epochKey: startEpoch,
          expiresAt: Date.now() + 120_000,
          payload,
        });
      }

      res.json(payload);
    } catch {
      res.set('Cache-Control', 'no-store');
      res.status(503).json({
        ok: false,
        code: 'PROJECT_SEARCH_UNAVAILABLE',
        message: 'Project directory search is temporarily unavailable.',
      });
    }
  });

  // =========================================================================
  // 2. DUPLICATE COMPARISON & CONTROLLED MERGE PREPARATION
  // =========================================================================
  adminRouter.get('/duplicates-audit', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    if (!requireApprovalStaff(req, res, deps.isApprovalRole)) return;
    try {
      const { projects, properties, centralMedia } = await loadInventoryContext();
      const linkCounts: Record<string, Partial<ProjectLinkCounts>> = {};
      for (const prop of properties) {
        const pid = (prop as { projectId?: string }).projectId;
        if (!pid) continue;
        if (!linkCounts[pid]) linkCounts[pid] = {};
        linkCounts[pid].properties = (linkCounts[pid].properties || 0) + 1;
      }
      for (const m of centralMedia) {
        const pid = m.projectId;
        if (!pid) continue;
        if (!linkCounts[pid]) linkCounts[pid] = {};
        linkCounts[pid].media = (linkCounts[pid].media || 0) + 1;
      }
      const report = buildDuplicateProjectAudit(projects, linkCounts);
      res.json({ ok: true, report });
    } catch {
      res.status(503).json({
        ok: false,
        code: 'DUPLICATES_AUDIT_UNAVAILABLE',
        message: 'Could not run duplicate project audit right now.',
      });
    }
  });

  adminRouter.post('/merge-execute', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const principal = requireVerifiedSuperAdmin(req, res);
    if (!principal) return;
    const duplicateId = typeof req.body?.duplicateId === 'string' ? req.body.duplicateId.trim() : '';
    const masterId = typeof req.body?.masterId === 'string' ? req.body.masterId.trim() : '';
    const reason =
      typeof req.body?.reason === 'string' && req.body.reason.trim()
        ? req.body.reason.trim()
        : `Admin merged duplicate ${duplicateId} into ${masterId}`;
    if (!duplicateId || !masterId || duplicateId === masterId) {
      res.status(400).json({
        ok: false,
        code: 'INVALID_MERGE_EXECUTE',
        message: 'Distinct duplicateId and masterId are required.',
      });
      return;
    }
    try {
      const { projects, properties, centralMedia } = await loadInventoryContext();
      const source = findProjectByIdentifier(projects, duplicateId);
      const target = findProjectByIdentifier(projects, masterId);
      if (!source || !target) {
        res.status(404).json({ ok: false, code: 'NOT_FOUND', message: 'Duplicate or master project not found.' });
        return;
      }
      const now = new Date().toISOString();
      const sourceAliases = Array.isArray((source as { aliases?: unknown }).aliases)
        ? ((source as { aliases?: string[] }).aliases ?? [])
        : [];
      const targetAliases = Array.isArray((target as { aliases?: unknown }).aliases)
        ? ((target as { aliases?: string[] }).aliases ?? [])
        : [];
      const mergedAliases = Array.from(
        new Set(
          [...targetAliases, ...sourceAliases, source.officialName, source.alternateName]
            .filter((v): v is string => typeof v === 'string' && v.trim().length > 0 && v.trim() !== target.officialName.trim())
        )
      );

      const updatedMaster = {
        ...target,
        aliases: mergedAliases,
        reraNumber: target.reraNumber?.trim() || source.reraNumber || '',
        developerName: target.developerName?.trim() || source.developerName || '',
        locality: target.locality?.trim() || source.locality || '',
        lastUpdated: now,
      } as DirectoryProject;

      const archivedDup = {
        ...source,
        publicationState: 'Archived' as const,
        mergedIntoProjectId: target.id,
        archiveReason: reason.slice(0, 240),
        archivedAt: now,
        archivedBy: principal.id,
        lastUpdated: now,
      } as DirectoryProject;

      await deps.db.bulkUpsertProjects([updatedMaster, archivedDup]);

      // Re-point linked properties matching duplicate projectId or exact name
      let propertiesRepointed = 0;
      const srcNormName = source.officialName.trim().toLowerCase();
      for (const prop of properties) {
        const pProjectId = (prop as { projectId?: string }).projectId;
        const pName = (prop.projectName || '').trim().toLowerCase();
        if (pProjectId === source.id || (!pProjectId && srcNormName && pName === srcNormName)) {
          await deps.db.upsertProperty({
            ...prop,
            projectId: target.id,
            projectName: target.officialName,
            lastUpdated: now,
          } as PropertyItem);
          propertiesRepointed += 1;
        }
      }

      // Re-point linked central media items
      let mediaRepointed = 0;
      for (const media of centralMedia) {
        if (media.projectId === source.id) {
          await deps.db.upsertCentralMedia({
            ...media,
            projectId: target.id,
          } as PropertyMediaItem);
          mediaRepointed += 1;
        }
      }

      // Invalidate in-memory egress caches so /projects and ShareIntakeScreen update immediately
      deps.db.invalidateEgressCache?.('all');

      await recordAudit({
        projectId: source.id,
        action: 'archive',
        actorId: principal.id,
        actorRole: principal.role,
        reason,
        previousState: resolveProjectPublicationState(source),
        nextState: 'Archived',
        changedFields: [
          { field: 'mergedIntoProjectId', before: null, after: target.id },
          { field: 'propertiesRepointed', before: 0, after: propertiesRepointed },
          { field: 'mediaRepointed', before: 0, after: mediaRepointed },
        ],
        createdAt: now,
      });

      res.json({
        ok: true,
        duplicateId: source.id,
        masterId: target.id,
        propertiesRepointed,
        mediaRepointed,
      });
    } catch {
      res.status(503).json({
        ok: false,
        code: 'MERGE_EXECUTE_UNAVAILABLE',
        message: 'Could not complete merge right now.',
      });
    }
  });

  adminRouter.get('/merge-preparations', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    if (!requireVerifiedSuperAdmin(req, res)) return;
    const rawLimit = req.query.limit !== undefined ? Number(req.query.limit) : 50;
    if (!Number.isSafeInteger(rawLimit) || rawLimit < 1 || rawLimit > 100) {
      res.status(400).json({ ok: false, code: 'INVALID_LIMIT', message: 'limit must be between 1 and 100.' });
      return;
    }
    try {
      const items = deps.db.listProjectMergePreparations
        ? await deps.db.listProjectMergePreparations(rawLimit)
        : fallbackMergePlans.slice(0, rawLimit);
      res.json({ ok: true, count: items.length, items });
    } catch {
      res.status(503).json({ ok: false, code: 'MERGE_PREPARATIONS_UNAVAILABLE' });
    }
  });

  adminRouter.post('/duplicates/compare', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    if (!requireActiveStaff(req, res, deps.isStaffRole)) return;
    const primaryId = typeof req.body?.primaryId === 'string' ? req.body.primaryId.trim() : '';
    const candidateId = typeof req.body?.candidateId === 'string' ? req.body.candidateId.trim() : '';
    if (!primaryId || !candidateId || primaryId === candidateId) {
      res.status(400).json({
        ok: false,
        code: 'INVALID_COMPARISON_REQUEST',
        message: 'Distinct primaryId and candidateId are required.',
      });
      return;
    }
    try {
      const { projects, properties, centralMedia } = await loadInventoryContext();
      const primary = findProjectByIdentifier(projects, primaryId);
      const candidate = findProjectByIdentifier(projects, candidateId);
      if (!primary || !candidate) {
        res.status(404).json({ ok: false, code: 'NOT_FOUND', message: 'One or both commercial projects were not found.' });
        return;
      }
      const contactCounts = await loadContactCounts([primary.id, candidate.id]);
      const comparison = compareProjectDuplicates(primary, candidate, {
        allProjects: projects,
        properties,
        centralMedia,
        contactCountByProjectId: contactCounts,
      });
      res.json({ ok: true, comparison });
    } catch {
      res.status(503).json({ ok: false, code: 'DUPLICATE_COMPARE_UNAVAILABLE' });
    }
  });

  adminRouter.get('/assigned', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const principal = req.principal;
    if (!principal || principal.tokenVerified !== true) {
      res.status(401).json({ ok: false, code: 'AUTH_REQUIRED', message: 'Authentication required.' });
      return;
    }
    if (principal.status !== 'Active' || (!deps.isStaffRole(principal.role) && principal.role !== UserRole.DEVELOPER)) {
      res.status(403).json({ ok: false, code: 'FORBIDDEN', message: 'Authorized developer or TLC staff required.' });
      return;
    }
    try {
      const { projects, properties, centralMedia } = await loadInventoryContext();
      const principalId = principal.id?.trim();
      const visible = deps.isStaffRole(principal.role)
        ? projects
        : !principalId
          ? []
          : projects.filter((p) => {
              const state = resolveProjectPublicationState(p);
              if (state === 'Archived') return false;
              return (
                p.submittedById === principalId ||
                (Array.isArray(p.authorizedAccountIds) && p.authorizedAccountIds.includes(principalId)) ||
                (Boolean(p.developerId) && p.developerId === principalId)
              );
            });
      const enriched = visible.map((proj) => {
        const linked = countLinkedPropertiesForProject(proj, properties, projects);
        const media = getProjectMediaBreakdown(proj, centralMedia);
        const completeness = evaluateProjectCompleteness(proj, {
          approvedMediaCount: media.approved.length,
          linkedPropertyCount: linked.length,
        });
        const copy: Record<string, unknown> = {
          ...proj,
          canonicalSlug: buildCanonicalProjectSlug(proj),
          publicationState: resolveProjectPublicationState(proj),
          completeness,
          linkedPropertyCount: linked.length,
          approvedMediaCount: media.approved.length,
        };
        if (principal.role !== UserRole.SUPER_ADMIN) {
          delete copy.builderPocPhone;
          delete copy.builderPocName;
        }
        return copy;
      });
      res.json({ ok: true, count: enriched.length, projects: enriched });
    } catch {
      res.status(503).json({ ok: false, code: 'ASSIGNED_PROJECTS_UNAVAILABLE' });
    }
  });

  // =========================================================================
  // 2B. NON-DESTRUCTIVE DIRECTORY CLASSIFICATION SUMMARY
  // =========================================================================
  adminRouter.get('/classification', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    if (!requireActiveStaff(req, res, deps.isStaffRole)) return;
    const labelFilter = typeof req.query.label === 'string' ? req.query.label.trim() : '';
    const validLabelSet = new Set<string>(PROJECT_CLASSIFICATION_LABELS.map((l) => l.id));
    if (labelFilter && !validLabelSet.has(labelFilter)) {
      res.status(400).json({
        ok: false,
        code: 'INVALID_CLASSIFICATION_LABEL',
        message: 'Unsupported classification label filter.',
      });
      return;
    }

    try {
      const { projects, properties, centralMedia } = await loadInventoryContext();
      const summary = classifyDirectoryProjects(projects, {
        properties,
        centralMediaLibrary: centralMedia,
      });
      const records = labelFilter
        ? summary.records.filter((r) => r.labels.includes(labelFilter as ProjectClassificationLabel))
        : summary.records;

      res.json({
        ok: true,
        nonDestructive: true,
        labelDefinitions: PROJECT_CLASSIFICATION_LABELS,
        summary: {
          totalCommercial: summary.totalCommercial,
          counts: summary.counts,
          publicEligibleCount: summary.publicEligibleCount,
          availableProjectsCount: summary.availableProjectsCount,
          allCommercialBuildingsCount: summary.allCommercialBuildingsCount,
          suppressedCount: summary.suppressedCount,
        },
        count: records.length,
        records,
      });
    } catch {
      res.status(503).json({ ok: false, code: 'CLASSIFICATION_UNAVAILABLE' });
    }
  });

  adminRouter.post('/merge-prepare', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const principal = requireApprovalStaff(req, res, deps.isApprovalRole);
    if (!principal) return;
    const sourceProjectId = typeof req.body?.sourceProjectId === 'string' ? req.body.sourceProjectId.trim() : '';
    const targetProjectId = typeof req.body?.targetProjectId === 'string' ? req.body.targetProjectId.trim() : '';
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';

    if (!sourceProjectId || !targetProjectId || !reason) {
      res.status(400).json({
        ok: false,
        code: 'INVALID_MERGE_REQUEST',
        message: 'sourceProjectId, targetProjectId, and reason are required.',
      });
      return;
    }
    try {
      const { projects, properties, centralMedia } = await loadInventoryContext();
      const source = findProjectByIdentifier(projects, sourceProjectId);
      const target = findProjectByIdentifier(projects, targetProjectId);
      if (!source || !target) {
        res.status(404).json({ ok: false, code: 'NOT_FOUND', message: 'Source or target commercial project not found.' });
        return;
      }
      const contactCounts = await loadContactCounts([source.id, target.id]);
      const prepared = prepareProjectMerge(source, target, {
        actorId: principal.id,
        reason,
        allProjects: projects,
        properties,
        centralMedia,
        contactCountByProjectId: contactCounts,
      });
      if (!prepared.ok) {
        res.status(409).json({ ok: false, code: prepared.code, message: prepared.message });
        return;
      }

      let persistedPlan = prepared.plan;
      if (deps.db.saveProjectMergePreparation) {
        try {
          persistedPlan = await deps.db.saveProjectMergePreparation(prepared.plan);
        } catch (err: any) {
          if (err?.code === '42P01') {
            fallbackMergePlans.unshift(prepared.plan);
          } else {
            throw err;
          }
        }
      } else {
        fallbackMergePlans.unshift(prepared.plan);
      }

      const audit = await recordAudit({
        projectId: source.id,
        action: 'merge_prepare',
        actorId: principal.id,
        actorRole: principal.role,
        reason,
        previousState: resolveProjectPublicationState(source),
        nextState: resolveProjectPublicationState(source),
        changedFields: [
          { field: 'mergeTargetProjectId', before: null, after: target.id },
          { field: 'mergePlanId', before: null, after: persistedPlan.id },
        ],
        createdAt: persistedPlan.createdAt,
      });

      res.status(201).json({ ok: true, plan: persistedPlan, audit });
    } catch {
      res.status(503).json({ ok: false, code: 'MERGE_PREPARE_UNAVAILABLE' });
    }
  });

  // =========================================================================
  // 3. PROJECT DETAIL, ELIGIBILITY, DUPLICATES, DELETION SAFETY, AUDIT
  // =========================================================================
  adminRouter.get('/:id/eligibility', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    if (!requireActiveStaff(req, res, deps.isStaffRole)) return;
    try {
      const { projects, properties, centralMedia } = await loadInventoryContext();
      const project = findProjectByIdentifier(projects, String(req.params.id || ''));
      if (!project) {
        res.status(404).json({ ok: false, code: 'NOT_FOUND', message: 'Commercial project not found.' });
        return;
      }
      const linkedProps = countLinkedPropertiesForProject(project, properties, projects);
      const media = getProjectMediaBreakdown(project, centralMedia);
      const contactCounts = await loadContactCounts([project.id]);
      const publicationEligibility = evaluateProjectPublicationEligibility(project, {
        allProjects: projects,
        approvedMediaCount: media.approved.length,
        linkedPropertyCount: linkedProps.length,
      });
      const deletionEligibility = evaluateProjectDeletionEligibility(project, {
        linkedPropertyCount: linkedProps.length,
        linkedMediaCount: media.total,
        linkedContactCount: contactCounts.get(project.id) ?? 0,
      });
      const identityLock = isProjectIdentityLocked(project, linkedProps.length);
      res.json({
        ok: true,
        projectId: project.id,
        canonicalSlug: buildCanonicalProjectSlug(project),
        completeness: publicationEligibility.completeness,
        publicationEligibility,
        deletionEligibility,
        identityLock,
      });
    } catch {
      res.status(503).json({ ok: false, code: 'ELIGIBILITY_UNAVAILABLE' });
    }
  });

  adminRouter.get('/:id/duplicates', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    if (!requireActiveStaff(req, res, deps.isStaffRole)) return;
    try {
      const { projects } = await loadInventoryContext();
      const project = findProjectByIdentifier(projects, String(req.params.id || ''));
      if (!project) {
        res.status(404).json({ ok: false, code: 'NOT_FOUND', message: 'Commercial project not found.' });
        return;
      }
      const candidates = findProjectDuplicateCandidates(project, projects);
      res.json({ ok: true, projectId: project.id, count: candidates.length, candidates });
    } catch {
      res.status(503).json({ ok: false, code: 'DUPLICATES_UNAVAILABLE' });
    }
  });

  adminRouter.get('/:id/deletion-eligibility', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    if (!requireVerifiedSuperAdmin(req, res)) return;
    try {
      const { projects, properties, centralMedia } = await loadInventoryContext();
      const project = findProjectByIdentifier(projects, String(req.params.id || ''));
      if (!project) {
        res.status(404).json({ ok: false, code: 'NOT_FOUND', message: 'Commercial project not found.' });
        return;
      }
      const linkedProps = countLinkedPropertiesForProject(project, properties, projects);
      const media = getProjectMediaBreakdown(project, centralMedia);
      const contactCounts = await loadContactCounts([project.id]);
      const enquiries =
        typeof deps.db.listEnquiries === 'function'
          ? await deps.db.listEnquiries().catch(() => [])
          : [];
      const linkedEnquiryCount = enquiries.filter(
        (e: any) => e.projectId === project.id || e.propertyId && linkedProps.some((p) => p.id === e.propertyId)
      ).length;
      const eligibility = evaluateProjectDeletionEligibility(project, {
        linkedPropertyCount: linkedProps.length,
        linkedMediaCount: media.total,
        linkedContactCount: contactCounts.get(project.id) ?? 0,
        linkedEnquiryCount,
      });
      res.json({ ok: true, projectId: project.id, eligibility });
    } catch {
      res.status(503).json({ ok: false, code: 'DELETION_ELIGIBILITY_UNAVAILABLE' });
    }
  });

  adminRouter.get('/:id/audit', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    if (!requireVerifiedSuperAdmin(req, res)) return;
    const rawLimit = req.query.limit !== undefined ? Number(req.query.limit) : 50;
    if (!Number.isSafeInteger(rawLimit) || rawLimit < 1 || rawLimit > 100) {
      res.status(400).json({ ok: false, code: 'INVALID_LIMIT', message: 'limit must be between 1 and 100.' });
      return;
    }
    const projectId = String(req.params.id || '').trim();
    try {
      const fieldHistory = deps.db.listProjectFieldAudit
        ? await deps.db.listProjectFieldAudit(projectId, rawLimit)
        : fallbackFieldAudit.filter((a) => a.projectId === projectId).slice(0, rawLimit);
      const governanceHistory = deps.projectCleanupRepo?.listProjectGovernanceAudit
        ? await deps.projectCleanupRepo.listProjectGovernanceAudit(projectId, rawLimit).catch(() => [])
        : [];
      res.json({
        ok: true,
        projectId,
        count: fieldHistory.length,
        items: fieldHistory,
        governanceAudit: governanceHistory,
      });
    } catch {
      res.status(503).json({ ok: false, code: 'PROJECT_AUDIT_UNAVAILABLE' });
    }
  });

  // =========================================================================
  // 4. DEDICATED LIFECYCLE ACTION ROUTES (SUBMIT, APPROVE, PUBLISH, RETURN, UNPUBLISH, ARCHIVE, RESTORE)
  // =========================================================================
  adminRouter.post('/:id/submit', (req, res) => void executePublicationAction(req, res, 'submit'));
  adminRouter.post('/:id/approve', (req, res) => void executePublicationAction(req, res, 'approve'));
  adminRouter.post('/:id/publish', (req, res) => void executePublicationAction(req, res, 'publish'));
  adminRouter.post('/:id/return-for-correction', (req, res) => void executePublicationAction(req, res, 'return_for_correction'));
  adminRouter.post('/:id/unpublish', (req, res) => void executePublicationAction(req, res, 'unpublish'));
  adminRouter.post('/:id/withdraw', (req, res) => void executePublicationAction(req, res, 'withdraw'));

  const handleArchiveOrRestore = (action: 'archive' | 'restore') => async (req: express.Request, res: express.Response) => {
    res.set('Cache-Control', 'private, no-store');
    const principal = requireApprovalStaff(req, res, deps.isApprovalRole);
    if (!principal) return;
    if (!deps.projectCleanupRepo || deps.projectCleanupRepo.mutationsEnabled === false) {
      res.status(503).json({
        ok: false,
        code: 'GOVERNANCE_UNAVAILABLE',
        message: 'Archive and restore are unavailable until governance persistence and provenance verification are enabled.',
      });
      return;
    }
    const projectId = String(req.params.id || '').trim();
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : undefined;
    try {
      const existing = await deps.projectCleanupRepo.getProjectForCleanup(projectId);
      if (!existing) {
        res.status(404).json({ ok: false, code: 'NOT_FOUND', message: 'Project not found.' });
        return;
      }
      const { project, audit: govAudit } = transitionProjectGovernanceState(
        existing,
        action,
        principal.id,
        reason
      );
      await deps.projectCleanupRepo.saveProjectGovernance(project, govAudit);
      const fieldAudit = await recordAudit({
        projectId,
        action,
        actorId: principal.id,
        actorRole: principal.role,
        reason,
        previousState: String(existing.publicationState || 'Published'),
        nextState: String(project.publicationState || 'Published'),
        changedFields: [
          {
            field: 'publicationState',
            before: existing.publicationState ?? 'Published',
            after: project.publicationState ?? 'Published',
          },
          ...(action === 'archive'
            ? [{ field: 'archiveReason', before: existing.archiveReason ?? null, after: project.archiveReason ?? null }]
            : [{ field: 'archiveReason', before: existing.archiveReason ?? null, after: null }]),
        ],
        createdAt: govAudit.timestamp,
      });
      res.json({ ok: true, project, audit: govAudit, fieldAudit });
    } catch (err: any) {
      if (err instanceof ProjectGovernanceUnavailableError || err?.statusCode === 503) {
        res.status(503).json({ ok: false, code: err?.code || 'GOVERNANCE_UNAVAILABLE', message: err?.message });
        return;
      }
      res.status(409).json({
        ok: false,
        code: 'GOVERNANCE_CONFLICT',
        message: err?.message || `Unable to ${action} project.`,
      });
    }
  };

  adminRouter.post('/:id/archive', handleArchiveOrRestore('archive'));
  adminRouter.post('/:id/restore', handleArchiveOrRestore('restore'));

  // =========================================================================
  // 4b. DATA QUALITY ISSUE FLAGGING & DEVELOPER PROPOSAL WORKFLOW
  // =========================================================================
  adminRouter.post('/:id/mark-incorrect', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const principal = requireActiveWritableStaff(req, res, deps.isStaffRole);
    if (!principal) return;
    const projectId = String(req.params.id || '').trim();
    const flagged = req.body?.flagged !== false;
    const issueType = typeof req.body?.issueType === 'string' ? req.body.issueType.trim().slice(0, 80) : '';
    const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 500) : '';
    if (flagged && (!note || note.length < 3)) {
      res.status(400).json({ ok: false, code: 'INVALID_ISSUE_NOTE', message: 'Provide a clear data-quality issue note (min 3 chars).' });
      return;
    }
    try {
      const { projects } = await loadInventoryContext();
      const project = findProjectByIdentifier(projects, projectId);
      if (!project) {
        res.status(404).json({ ok: false, code: 'NOT_FOUND', message: 'Commercial project not found.' });
        return;
      }
      const nowIso = new Date().toISOString();
      const patch = flagged
        ? {
            dataQualityFlagged: true,
            dataQualityIssueType: issueType || 'Incorrect Data',
            dataQualityNote: note,
            dataQualityFlaggedBy: principal.name || principal.id,
            dataQualityFlaggedAt: nowIso,
          }
        : {
            dataQualityFlagged: false,
            dataQualityIssueType: '',
            dataQualityNote: '',
            dataQualityFlaggedBy: '',
            dataQualityFlaggedAt: '',
          };

      if (typeof deps.db.saveProjectGovernanceFields === 'function') {
        await deps.db.saveProjectGovernanceFields(project, patch);
      } else {
        await deps.db.saveProjectEdit(project, patch as Partial<DirectoryProject>);
      }

      const audit = await recordAudit({
        projectId: project.id,
        action: flagged ? 'mark_incorrect' : 'clear_incorrect',
        actorId: principal.id,
        actorRole: principal.role,
        reason: note || (flagged ? issueType : 'Cleared data quality issue flag'),
        previousState: resolveProjectPublicationState(project),
        nextState: resolveProjectPublicationState(project),
        changedFields: [
          { field: 'dataQualityFlagged', before: Boolean(project.dataQualityFlagged), after: flagged },
          { field: 'dataQualityNote', before: project.dataQualityNote ?? '', after: patch.dataQualityNote },
        ],
        createdAt: nowIso,
      });

      res.json({ ok: true, project: { ...project, ...patch }, audit });
    } catch {
      res.status(503).json({ ok: false, code: 'MARK_INCORRECT_UNAVAILABLE' });
    }
  });

  adminRouter.post('/:id/developer-proposal', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const principal = req.principal;
    if (!principal || principal.tokenVerified !== true) {
      res.status(401).json({ ok: false, code: 'AUTH_REQUIRED', message: 'Authentication required.' });
      return;
    }
    if (principal.status !== 'Active' || principal.role !== UserRole.DEVELOPER) {
      res.status(403).json({ ok: false, code: 'FORBIDDEN', message: 'Active Developer account required.' });
      return;
    }
    const projectId = String(req.params.id || '').trim();
    const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 500) : '';
    const rawChanges = req.body?.proposedChanges;
    if (!note || !rawChanges || typeof rawChanges !== 'object' || Array.isArray(rawChanges)) {
      res.status(400).json({ ok: false, code: 'INVALID_PROPOSAL', message: 'Provide proposedChanges object and a summary note.' });
      return;
    }

    const allowedDeveloperFields = new Set([
      'constructionStatus',
      'expectedPossession',
      'areaRange',
      'priceRange',
      'configurationsSummary',
      'developerStockStatus',
      'floorPlateDetails',
      'parkingRatioDetails',
      'visitorParkingDetails',
      'powerBackupDetails',
      'waterStpDetails',
      'liftDetails',
      'hvacDetails',
      'amenities',
      'officialUrl',
      'towers',
      'totalFloors',
      'totalUnits',
      'overviewDescription',
      'buildingGrade',
      'greenCertification',
      'ocStatus',
      'ccStatus',
      'fireNocStatus',
      'indicativeLeaseRate',
      'indicativeSaleRate',
      'maintenanceCharges',
      'camCharges',
      'brochureUrl',
      'reraNumber',
      'alternateName',
    ]);
    const numericDeveloperFields = new Set(['totalFloors', 'totalUnits']);
    const sanitizedChanges: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(rawChanges as Record<string, unknown>)) {
      if (!allowedDeveloperFields.has(k)) continue;
      if (k === 'amenities') {
        if (!Array.isArray(v) || v.some((x) => typeof x !== 'string' || x.trim().length > 60)) continue;
        sanitizedChanges.amenities = v.map((x) => x.trim()).filter(Boolean).slice(0, 40);
      } else if (k === 'towers') {
        if (!Array.isArray(v)) continue;
        sanitizedChanges.towers = v.slice(0, 20);
      } else if (numericDeveloperFields.has(k)) {
        const num = Number(v);
        if (Number.isFinite(num) && num >= 0 && num <= 100000) {
          sanitizedChanges[k] = num;
        }
      } else if (typeof v === 'string') {
        sanitizedChanges[k] = v.trim().slice(0, k === 'overviewDescription' ? 2000 : 300);
      }
    }
    if (Object.keys(sanitizedChanges).length === 0) {
      res.status(400).json({ ok: false, code: 'EMPTY_PROPOSAL', message: 'At least one permitted specification or stock change is required.' });
      return;
    }

    try {
      const { projects } = await loadInventoryContext();
      const project = findProjectByIdentifier(projects, projectId);
      if (!project) {
        res.status(404).json({ ok: false, code: 'NOT_FOUND', message: 'Commercial project not found.' });
        return;
      }
      const principalId = principal.id?.trim();
      const isAssigned =
        Boolean(principalId) &&
        (project.submittedById === principalId ||
          (Array.isArray(project.authorizedAccountIds) && project.authorizedAccountIds.includes(principalId)) ||
          (Boolean(project.developerId) && project.developerId === principalId));
      if (!isAssigned) {
        res.status(403).json({ ok: false, code: 'PROJECT_NOT_ASSIGNED', message: 'You can only propose edits for assigned projects.' });
        return;
      }
      if (resolveProjectPublicationState(project) === 'Archived') {
        res.status(403).json({ ok: false, code: 'PROJECT_ARCHIVED', message: 'Archived projects cannot receive developer proposals.' });
        return;
      }

      const nowIso = new Date().toISOString();
      const proposal = {
        id: `dev-prop-${Date.now()}`,
        submittedById: principal.id,
        submittedByName: principal.name,
        submittedByEmail: principal.email,
        submittedAt: nowIso,
        note,
        proposedChanges: sanitizedChanges,
        status: 'Pending' as const,
      };
      if (typeof deps.db.saveProjectGovernanceFields === 'function') {
        await deps.db.saveProjectGovernanceFields(project, { pendingDeveloperProposal: proposal });
      } else {
        await deps.db.saveProjectEdit(project, { pendingDeveloperProposal: proposal } as Partial<DirectoryProject>);
      }
      const audit = await recordAudit({
        projectId: project.id,
        action: 'developer_proposal',
        actorId: principal.id,
        actorRole: principal.role,
        reason: note,
        previousState: resolveProjectPublicationState(project),
        nextState: resolveProjectPublicationState(project),
        changedFields: Object.entries(sanitizedChanges).map(([field, after]) => ({
          field: `proposal:${field}`,
          before: (project as unknown as Record<string, unknown>)[field] ?? null,
          after,
        })),
        createdAt: nowIso,
      });

      res.status(202).json({
        ok: true,
        proposal,
        project: { ...project, pendingDeveloperProposal: proposal },
        audit,
      });
    } catch {
      res.status(503).json({ ok: false, code: 'DEVELOPER_PROPOSAL_UNAVAILABLE' });
    }
  });

  adminRouter.post('/:id/developer-proposal/decision', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const principal = requireApprovalStaff(req, res, deps.isApprovalRole);
    if (!principal) return;
    const projectId = String(req.params.id || '').trim();
    const decision = String(req.body?.decision || '').trim();
    const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 400) : '';
    const requestedDocuments = Array.isArray(req.body?.requestedDocuments)
      ? (req.body.requestedDocuments as unknown[])
          .filter((d): d is string => typeof d === 'string' && d.trim().length > 0)
          .map((d) => d.trim().slice(0, 120))
          .slice(0, 10)
      : undefined;
    if (!['apply', 'dismiss', 'request_documents'].includes(decision)) {
      res.status(400).json({ ok: false, code: 'INVALID_DECISION', message: 'decision must be apply, dismiss, or request_documents.' });
      return;
    }
    try {
      const { projects } = await loadInventoryContext();
      const project = findProjectByIdentifier(projects, projectId);
      if (!project || !project.pendingDeveloperProposal) {
        res.status(404).json({ ok: false, code: 'PROPOSAL_NOT_FOUND', message: 'No pending developer proposal found for this project.' });
        return;
      }
      const existingProposal = project.pendingDeveloperProposal;
      const nowIso = new Date().toISOString();
      let updatedProject = { ...project, pendingDeveloperProposal: null } as DirectoryProject;

      if (decision === 'apply') {
        const appliedPatch = {
          ...existingProposal.proposedChanges,
          pendingDeveloperProposal: null,
        } as Partial<DirectoryProject>;
        if (typeof deps.db.saveProjectGovernanceFields === 'function') {
          await deps.db.saveProjectGovernanceFields(project, appliedPatch as Record<string, unknown>);
        } else {
          await deps.db.saveProjectEdit(project, appliedPatch);
        }
        updatedProject = { ...project, ...appliedPatch };
      } else if (decision === 'request_documents') {
        const updatedProposal = {
          ...existingProposal,
          status: 'Documents Requested' as unknown as 'Pending',
          reviewNote: note || 'Additional supporting documents requested by TLC Super Admin.',
          requestedDocuments,
          reviewedAt: nowIso,
          reviewedBy: principal.id,
        };
        if (typeof deps.db.saveProjectGovernanceFields === 'function') {
          await deps.db.saveProjectGovernanceFields(project, { pendingDeveloperProposal: updatedProposal });
        } else {
          await deps.db.saveProjectEdit(project, { pendingDeveloperProposal: updatedProposal } as Partial<DirectoryProject>);
        }
        updatedProject = { ...project, pendingDeveloperProposal: updatedProposal as DirectoryProject['pendingDeveloperProposal'] };
      } else {
        if (typeof deps.db.saveProjectGovernanceFields === 'function') {
          await deps.db.saveProjectGovernanceFields(project, { pendingDeveloperProposal: null });
        } else {
          await deps.db.saveProjectEdit(project, { pendingDeveloperProposal: null } as Partial<DirectoryProject>);
        }
      }

      if (typeof deps.onDeveloperProposalDecision === 'function') {
        await deps.onDeveloperProposalDecision({
          project: updatedProject,
          proposal: existingProposal,
          decision: decision as 'apply' | 'dismiss' | 'request_documents',
          note,
          requestedDocuments,
          actor: principal,
        }).catch(() => undefined);
      }

      const audit = await recordAudit({
        projectId: project.id,
        action: 'developer_proposal_decision',
        actorId: principal.id,
        actorRole: principal.role,
        reason: `${decision}: ${note || existingProposal.note}`.slice(0, 500),
        previousState: resolveProjectPublicationState(project),
        nextState: resolveProjectPublicationState(updatedProject),
        changedFields: decision === 'apply'
          ? computeProjectFieldDiff(project, updatedProject, Object.keys(existingProposal.proposedChanges))
          : [{ field: 'pendingDeveloperProposal', before: existingProposal.id, after: null }],
        createdAt: nowIso,
      });

      res.json({ ok: true, decision, project: updatedProject, audit });
    } catch {
      res.status(503).json({ ok: false, code: 'PROPOSAL_DECISION_UNAVAILABLE' });
    }
  });

  // =========================================================================
  // 5. PROJECT-SCOPED MEDIA APPROVAL ROUTE
  // =========================================================================
  adminRouter.post('/:id/media/:mediaId/approval', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const principal = requireApprovalStaff(req, res, deps.isApprovalRole);
    if (!principal) return;

    const projectId = String(req.params.id || '').trim();
    const mediaId = String(req.params.mediaId || '').trim();
    const decision = String(req.body?.decision || '').trim();
    const setAsCover = Boolean(req.body?.isProjectCover);
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 300) : undefined;

    if (!['Approved', 'Rejected', 'Pending Review'].includes(decision)) {
      res.status(400).json({ ok: false, code: 'INVALID_DECISION', message: 'decision must be Approved, Rejected, or Pending Review.' });
      return;
    }

    try {
      const { projects, centralMedia } = await loadInventoryContext();
      const project = findProjectByIdentifier(projects, projectId);
      if (!project) {
        res.status(404).json({ ok: false, code: 'NOT_FOUND', message: 'Commercial project not found.' });
        return;
      }
      if (decision === 'Approved' && project.id.startsWith('TLC-PRJ-DRAFT-') && resolveProjectPublicationState(project) !== 'Published') {
        res.status(409).json({
          ok: false,
          code: 'DRAFT_PROJECT_MEDIA_LOCKED',
          message: 'Media cannot be approved for public display while linked to an unpublished private project draft.',
        });
        return;
      }
      if (
        decision === 'Approved' &&
        (resolveProjectPublicationState(project) === 'Archived' ||
          (typeof project.mergedIntoProjectId === 'string' && project.mergedIntoProjectId.trim().length > 0))
      ) {
        res.status(409).json({
          ok: false,
          code: 'PROJECT_MEDIA_LOCKED',
          message: 'Media cannot be approved for public display for an archived or merged project.',
        });
        return;
      }
      const norm = (value: unknown) => (typeof value === 'string' ? value.trim().toLowerCase() : '');
      const mediaItem = centralMedia.find((m) => m.id === mediaId);
      const belongsToProject =
        Boolean(mediaItem) &&
        !mediaItem!.propertyId &&
        !mediaItem!.propertyCode &&
        (mediaItem!.projectId
          ? mediaItem!.projectId === project.id
          : Boolean(norm(mediaItem!.projectName)) &&
            (norm(mediaItem!.projectName) === norm(project.officialName) ||
              (Boolean(norm(project.alternateName)) && norm(mediaItem!.projectName) === norm(project.alternateName))));
      if (!mediaItem || !belongsToProject) {
        res.status(404).json({ ok: false, code: 'MEDIA_NOT_FOUND', message: 'Project-scoped media item not found for this project.' });
        return;
      }

      const today = new Date().toISOString().slice(0, 10);
      const approvedForPublic = decision === 'Approved';
      const updatedMedia: PropertyMediaItem = {
        ...mediaItem,
        projectId: project.id,
        projectName: project.officialName,
        approvalStatus: decision as PropertyMediaItem['approvalStatus'],
        approvedForPublic,
        isProjectCover: approvedForPublic ? setAsCover || Boolean(mediaItem.isProjectCover) : false,
        approvedAt: approvedForPublic ? today : undefined,
        approvedBy: approvedForPublic ? principal.name : undefined,
      };
      const saved = await deps.db.upsertCentralMedia(updatedMedia);
      if (approvedForPublic && setAsCover && typeof deps.db.setProjectCoverMedia === 'function') {
        await deps.db.setProjectCoverMedia(saved.id, project.id, project.officialName).catch(() => null);
      }

      const audit = await recordAudit({
        projectId: project.id,
        action: 'media_approval',
        actorId: principal.id,
        actorRole: principal.role,
        reason,
        changedFields: [
          { field: `media:${mediaId}:approvalStatus`, before: mediaItem.approvalStatus ?? 'Pending Review', after: decision },
          { field: `media:${mediaId}:approvedForPublic`, before: Boolean(mediaItem.approvedForPublic), after: approvedForPublic },
        ],
        createdAt: new Date().toISOString(),
      });
      res.json({ ok: true, media: saved, audit });
    } catch {
      res.status(503).json({ ok: false, code: 'MEDIA_APPROVAL_UNAVAILABLE' });
    }
  });

  // =========================================================================
  // 5B. CONTROLLED BULK LIFECYCLE TRANSITIONS (ZERO BULK DELETE)
  // =========================================================================
  adminRouter.post('/bulk-lifecycle', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const body = req.body as {
      projectIds?: unknown;
      action?: unknown;
      reason?: unknown;
    } | null;

    const action = typeof body?.action === 'string' ? body.action.trim() : '';
    const reason = typeof body?.reason === 'string' ? body.reason.trim() : '';
    const allowedActions = new Set([
      'submit',
      'withdraw',
      'approve',
      'publish',
      'unpublish',
      'archive',
      'restore',
    ]);
    if (!allowedActions.has(action)) {
      res.status(400).json({ ok: false, code: 'INVALID_BULK_ACTION', message: 'Select a supported lifecycle bulk action.' });
      return;
    }

    const principal =
      action === 'submit'
        ? requireActiveWritableStaff(req, res, deps.isStaffRole)
        : requireApprovalStaff(req, res, deps.isApprovalRole);
    if (!principal) return;

    if (!reason || reason.length < 3 || reason.length > 500) {
      res.status(400).json({ ok: false, code: 'INVALID_REASON', message: 'Provide an audit reason (3-500 characters).' });
      return;
    }

    if (
      !Array.isArray(body?.projectIds) ||
      body.projectIds.length === 0 ||
      body.projectIds.length > 50 ||
      body.projectIds.some((id) => typeof id !== 'string' || !id.trim())
    ) {
      res.status(400).json({ ok: false, code: 'INVALID_PROJECT_IDS', message: 'Select between 1 and 50 projects.' });
      return;
    }

    const uniqueIds = Array.from(new Set(body.projectIds.map((id) => String(id).trim())));
    try {
      const { projects } = await loadInventoryContext();
      const succeeded: string[] = [];
      const skipped: Array<{ id: string; reason: string }> = [];

      for (const id of uniqueIds) {
        const project = projects.find((p) => p.id === id && p.division === 'Commercial');
        if (!project) {
          skipped.push({ id, reason: 'Commercial project not found' });
          continue;
        }
        if (project.mergedIntoProjectId?.trim()) {
          skipped.push({ id, reason: 'Merged duplicate projects cannot change lifecycle state' });
          continue;
        }

        const currentStateStr = String(resolveProjectPublicationState(project));

        if (action === 'archive' || action === 'restore') {
          if (action === 'archive' && currentStateStr === 'Archived') {
            skipped.push({ id, reason: 'Already Archived' });
            continue;
          }
          if (action === 'restore' && currentStateStr !== 'Archived') {
            skipped.push({ id, reason: 'Only Archived projects can be restored' });
            continue;
          }
          if (!deps.projectCleanupRepo || deps.projectCleanupRepo.mutationsEnabled === false) {
            skipped.push({ id, reason: 'Archive/restore governance persistence is unavailable' });
            continue;
          }
          try {
            const existingCleanup = await deps.projectCleanupRepo.getProjectForCleanup(id);
            if (!existingCleanup) {
              skipped.push({ id, reason: 'Project not found in governance store' });
              continue;
            }
            const { project: updatedGov, audit: govAudit } = transitionProjectGovernanceState(
              existingCleanup,
              action,
              principal.id,
              reason
            );
            await deps.projectCleanupRepo.saveProjectGovernance(updatedGov, govAudit);
            await recordAudit({
              projectId: id,
              action: 'bulk_lifecycle',
              actorId: principal.id,
              actorRole: principal.role,
              reason: `${action}: ${reason}`,
              previousState: currentStateStr,
              nextState: String(updatedGov.publicationState || (action === 'archive' ? 'Archived' : 'Published')),
              changedFields: [
                {
                  field: 'publicationState',
                  before: currentStateStr,
                  after: String(updatedGov.publicationState || (action === 'archive' ? 'Archived' : 'Published')),
                },
              ],
              createdAt: govAudit.timestamp,
            });
            succeeded.push(id);
          } catch (err: any) {
            skipped.push({ id, reason: err?.message || 'Transition failed' });
          }
          continue;
        }

        const currentState = currentStateStr as ProjectPublicationState;
        const releasing = action === 'approve' || action === 'publish';
        if (releasing && (!project.developerName?.trim() || (action === 'approve' && !validSource(reason)))) {
          skipped.push({ id, reason: 'Developer attribution and verified HTTPS source required to approve' });
          continue;
        }
        const event = projectPublicationTransition({
          state: currentState,
          action: action as ProjectPublicationAction,
          actorId: principal.id,
          role: principal.role,
          active: true,
          commercial: true,
          duplicate: false,
          evidenceConfirmed: releasing,
          reason,
          at: new Date().toISOString(),
        });
        if (!event) {
          skipped.push({ id, reason: `Cannot apply ${action} from ${currentState}` });
          continue;
        }
        const persisted =
          id.startsWith('TLC-PRJ-DRAFT-') && deps.db.transitionProjectDraft
            ? await deps.db.transitionProjectDraft(id, currentState, event)
            : deps.db.transitionProjectPublicationState
              ? await deps.db.transitionProjectPublicationState(id, currentState, event)
              : false;
        if (!persisted) {
          skipped.push({ id, reason: 'Persistence rejected conflicting state transition' });
          continue;
        }
        await recordAudit({
          projectId: id,
          action: 'bulk_lifecycle',
          actorId: principal.id,
          actorRole: principal.role,
          reason: `${action}: ${reason}`,
          previousState: event.from,
          nextState: event.to,
          changedFields: [{ field: 'publicationState', before: event.from, after: event.to }],
          createdAt: event.at,
        });
        succeeded.push(id);
      }

      res.json({ ok: true, action, succeeded, skipped });
    } catch {
      res.status(503).json({ ok: false, code: 'BULK_LIFECYCLE_UNAVAILABLE' });
    }
  });

  // =========================================================================
  // 6. SAFE DELETION GUARD (ALWAYS REFUSES UNSAFE DELETION WITH 409 + AUDIT)
  // =========================================================================
  adminRouter.delete('/:id', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const principal = requireVerifiedSuperAdmin(req, res);
    if (!principal) return;

    const projectId = String(req.params.id || '').trim();
    try {
      const { projects, properties, centralMedia } = await loadInventoryContext();
      const project = findProjectByIdentifier(projects, projectId);
      if (!project) {
        res.status(404).json({ ok: false, code: 'NOT_FOUND', message: 'Commercial project not found.' });
        return;
      }

      const linkedProps = countLinkedPropertiesForProject(project, properties, projects);
      const media = getProjectMediaBreakdown(project, centralMedia);
      const contactCounts = await loadContactCounts([project.id]);
      const enquiries =
        typeof deps.db.listEnquiries === 'function'
          ? await deps.db.listEnquiries().catch(() => [])
          : [];
      const linkedEnquiryCount = enquiries.filter(
        (e: any) => e.projectId === project.id || (e.propertyId && linkedProps.some((p) => p.id === e.propertyId))
      ).length;

      const eligibility = evaluateProjectDeletionEligibility(project, {
        linkedPropertyCount: linkedProps.length,
        linkedMediaCount: media.total,
        linkedContactCount: contactCounts.get(project.id) ?? 0,
        linkedEnquiryCount,
      });

      if (!eligibility.eligible) {
        await recordAudit({
          projectId: project.id,
          action: 'delete_blocked',
          actorId: principal.id,
          actorRole: principal.role,
          reason: eligibility.blockers.join(' | ').slice(0, 500),
          previousState: eligibility.publicationState,
          nextState: eligibility.publicationState,
          changedFields: [],
          createdAt: new Date().toISOString(),
        });
        res.status(409).json({
          ok: false,
          code: 'UNSAFE_PROJECT_DELETION',
          message: 'Project cannot be deleted because active dependencies or governance protections exist.',
          eligibility,
        });
        return;
      }

      if (project.id.startsWith('TLC-PRJ-DRAFT-') && typeof deps.db.deleteEmptyProjectDraft === 'function') {
        const deleted = await deps.db.deleteEmptyProjectDraft(project.id);
        if (deleted) {
          const audit = await recordAudit({
            projectId: project.id,
            action: 'delete_draft',
            actorId: principal.id,
            actorRole: principal.role,
            reason: `Deleted empty draft (${project.officialName}) after eligibility verification`,
            previousState: eligibility.publicationState,
            nextState: 'Deleted',
            changedFields: [],
            createdAt: new Date().toISOString(),
          });
          res.json({ ok: true, deletedId: project.id, eligibility, audit });
          return;
        }
      }

      // Non-draft records preserve archive-only lifecycle to retain immutable URLs & audit trails
      res.status(409).json({
        ok: false,
        code: 'ARCHIVE_PREFERRED_OVER_HARD_DELETE',
        message: 'Non-draft directory projects cannot be hard-deleted to preserve immutable URLs and audit history. Keep the project archived.',
        eligibility,
      });
    } catch {
      res.status(503).json({ ok: false, code: 'DELETE_CHECK_UNAVAILABLE' });
    }
  });

  // =========================================================================
  // 7. AUTHENTICATED STAFF PROJECT DETAIL: GET /api/admin/projects/:id
  //    (Registered AFTER static paths like /merge-preparations, /cleanup-review, /governance/audit)
  // =========================================================================
  adminRouter.get('/:id', async (req, res, next) => {
    const param = String(req.params.id || '').trim();
    // Yield cleanly to existing static routes mounted on /api/admin/projects
    if (param === 'cleanup-review' || param === 'governance') {
      next();
      return;
    }
    res.set('Cache-Control', 'private, no-store');
    const principal = requireActiveStaff(req, res, deps.isStaffRole);
    if (!principal) return;

    try {
      const { projects, properties, centralMedia } = await loadInventoryContext();
      const project = findProjectByIdentifier(projects, param);
      if (!project) {
        res.status(404).json({ ok: false, code: 'NOT_FOUND', message: 'Commercial project not found.' });
        return;
      }

      const linkedProps = countLinkedPropertiesForProject(project, properties, projects);
      const media = getProjectMediaBreakdown(project, centralMedia);
      const contactCounts = await loadContactCounts([project.id]);
      const isVerifiedSuperAdmin =
        principal.role === UserRole.SUPER_ADMIN && principal.tokenVerified === true;

      let privateContacts: unknown[] | undefined;
      if (isVerifiedSuperAdmin && deps.db.privateContacts) {
        const contactRes = await deps.db.privateContacts(project).catch(() => null);
        if (contactRes) privateContacts = contactRes.contacts;
      }

      const publicationEligibility = evaluateProjectPublicationEligibility(project, {
        allProjects: projects,
        approvedMediaCount: media.approved.length,
        linkedPropertyCount: linkedProps.length,
      });
      const deletionEligibility = evaluateProjectDeletionEligibility(project, {
        linkedPropertyCount: linkedProps.length,
        linkedMediaCount: media.total,
        linkedContactCount: contactCounts.get(project.id) ?? 0,
      });
      const identityLock = isProjectIdentityLocked(project, linkedProps.length);
      const duplicateCandidates = findProjectDuplicateCandidates(project, projects);

      const recentAudit = isVerifiedSuperAdmin
        ? deps.db.listProjectFieldAudit
          ? await deps.db.listProjectFieldAudit(project.id, 20).catch(() => [])
          : fallbackFieldAudit.filter((a) => a.projectId === project.id).slice(0, 20)
        : undefined;

      const sanitizedProject: Record<string, unknown> = {
        ...project,
        canonicalSlug: buildCanonicalProjectSlug(project),
        publicationState: resolveProjectPublicationState(project),
      };
      if (!isVerifiedSuperAdmin) {
        delete sanitizedProject.builderPocPhone;
        delete sanitizedProject.builderPocName;
      }

      res.json({
        ok: true,
        project: sanitizedProject,
        completeness: publicationEligibility.completeness,
        publicationEligibility,
        deletionEligibility,
        identityLock,
        duplicateCandidates,
        relationships: {
          developer: {
            developerId: project.developerId || null,
            developerName: project.developerName || null,
            developerStockStatus: project.developerStockStatus || null,
          },
          linkedProperties: {
            total: linkedProps.length,
            items: linkedProps.slice(0, 50).map((p) => ({
              id: p.id,
              propertyCode: p.propertyCode,
              tab: p.tab,
              towerName: p.towerName ?? null,
              floor: p.floor || null,
              carpetAreaSqFt: p.carpetAreaSqFt,
              availabilityStatus: p.availabilityStatus,
              verificationStatus: p.verificationStatus,
              archiveStatus: p.archiveStatus,
              publicSummary: projectPublicProperty(p),
            })),
          },
          media: {
            total: media.total,
            approvedCount: media.approved.length,
            pendingCount: media.pending.length,
            rejectedCount: media.rejected.length,
            coverMediaId: media.coverMedia?.id ?? null,
            items: [...media.approved, ...media.pending, ...media.rejected],
          },
          contacts: isVerifiedSuperAdmin
            ? {
                count: privateContacts?.length ?? contactCounts.get(project.id) ?? 0,
                items: privateContacts ?? [],
              }
            : {
                count: contactCounts.get(project.id) ?? 0,
                restricted: true,
              },
        },
        ...(recentAudit ? { auditHistory: recentAudit } : {}),
      });
    } catch {
      res.status(503).json({ ok: false, code: 'PROJECT_DETAIL_UNAVAILABLE' });
    }
  });

  return { publicRouter, adminRouter };
}
