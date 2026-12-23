import { buildCleanupReview } from './projectCleanupReview.js';
import type { Pool } from 'pg';
import type { DirectoryProject, PropertyItem } from '../src/types/tlc.js';
import type { TlcDataRepository } from './db.js';
import type { MasterSheetService } from './masterSheet.js';
import {
  ProjectCleanupAuditEntry,
  ProjectCleanupRecord,
  ProjectGovernanceUnavailableError,
} from './projectCleanup.js';
import { buildCleanupReview, type CleanupReviewRow } from './projectCleanupReview.js';
import type { ProjectCleanupRepository } from './projectCleanupRoute.js';

export function normalizeGovernanceProjectKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export interface PostgresProjectCleanupDeps {
  pool: Pool | null;
  db: Pick<TlcDataRepository, 'isConfigured' | 'listProperties'> & Partial<Pick<TlcDataRepository, 'listProjects'>>;
  masterSheet?: Pick<MasterSheetService, 'isConfigured' | 'isAuthorizedSheet' | 'fetchActiveProjects'>;
}

function classifyGovernancePgError(err: unknown): never {
  const pgErr = err as { code?: string; message?: string };
  if (pgErr?.code === '42P01' || pgErr?.code === '42703') {
    throw new ProjectGovernanceUnavailableError(
      'Project governance migration (20261218220500_project_governance_audit.sql) is required before mutating project governance.',
      'GOVERNANCE_MIGRATION_REQUIRED'
    );
  }
  if (
    pgErr?.code === 'ECONNREFUSED' ||
    pgErr?.code === 'ENETUNREACH' ||
    pgErr?.code === 'EHOSTUNREACH' ||
    pgErr?.code === 'ETIMEDOUT' ||
    pgErr?.code === '28P01'
  ) {
    throw new ProjectGovernanceUnavailableError(
      'Project governance PostgreSQL connection is temporarily unavailable.',
      'GOVERNANCE_DB_UNAVAILABLE'
    );
  }
  throw err;
}

export function createPostgresProjectCleanupRepository(
  deps: PostgresProjectCleanupDeps
): ProjectCleanupRepository {
  function requirePool(): Pool {
    if (!deps.pool || !deps.db.isConfigured()) {
      throw new ProjectGovernanceUnavailableError(
        'Project governance PostgreSQL persistence is not configured on this server.',
        'GOVERNANCE_DB_NOT_CONFIGURED'
      );
    }
    return deps.pool;
  }

  async function resolveStoredOrSheetProject(projectId: string): Promise<{
    baseProject: DirectoryProject;
    publicationState: string;
    archiveReason?: string;
    provenance: string;
  } | null> {
    const pool = requirePool();
    try {
      const res = await pool.query<{
        payload: DirectoryProject;
        row_json: Record<string, unknown>;
      }>(
        `SELECT payload, to_jsonb(t) AS row_json
         FROM public.tlc_projects t
         WHERE id = $1
         LIMIT 1`,
        [projectId]
      );
      if (res.rows[0]) {
        const { payload, row_json } = res.rows[0];
        const colState =
          typeof row_json.publication_state === 'string' && row_json.publication_state.trim()
            ? row_json.publication_state.trim()
            : undefined;
        const payloadState =
          typeof (payload as unknown as Record<string, unknown>).publicationState === 'string'
            ? String((payload as unknown as Record<string, unknown>).publicationState)
            : undefined;
        const colReason =
          typeof row_json.archive_reason === 'string' && row_json.archive_reason.trim()
            ? row_json.archive_reason.trim()
            : undefined;
        const payloadReason =
          typeof (payload as unknown as Record<string, unknown>).archiveReason === 'string'
            ? String((payload as unknown as Record<string, unknown>).archiveReason)
            : undefined;
        const colProv =
          typeof row_json.provenance === 'string' && row_json.provenance.trim()
            ? row_json.provenance.trim()
            : undefined;
        const payloadProv =
          typeof (payload as unknown as Record<string, unknown>).provenance === 'string'
            ? String((payload as unknown as Record<string, unknown>).provenance)
            : undefined;

        return {
          baseProject: payload,
          publicationState: colState || payloadState || 'Published',
          archiveReason: colReason ?? payloadReason,
          provenance:
            (colProv && colProv !== 'master-sheet' ? colProv : undefined) ||
            payloadProv ||
            colProv ||
            (projectId.startsWith('prj-') ? 'master-sheet' : 'directory'),
        };
      }
    } catch (err) {
      classifyGovernancePgError(err);
    }

    if (
      projectId.startsWith('prj-') &&
      deps.masterSheet?.isConfigured() &&
      deps.masterSheet.isAuthorizedSheet()
    ) {
      const live = await deps.masterSheet.fetchActiveProjects(false);
      const sheetProject = live.projects.find((p) => p.id === projectId);
      if (sheetProject) {
        return {
          baseProject: sheetProject,
          publicationState: 'Published',
          archiveReason: undefined,
          provenance: 'master-sheet',
        };
      }
    }

    return null;
  }

  return {
    async listReview() {
      if (!deps.db.listProjects) throw new ProjectGovernanceUnavailableError('Project directory review unavailable.');
      const [projects,properties]=await Promise.all([deps.db.listProjects(),deps.db.listProperties()]);
      return buildCleanupReview(projects,properties);
    },
    async getProjectForCleanup(projectId: string): Promise<ProjectCleanupRecord | null> {
      const resolved = await resolveStoredOrSheetProject(projectId);
      if (!resolved) return null;

      let properties: PropertyItem[] = [];
      try {
        properties = await deps.db.listProperties();
      } catch (err) {
        classifyGovernancePgError(err);
      }

      const targetKey = normalizeGovernanceProjectKey(resolved.baseProject.officialName || '');
      const linkedPropertyCount = properties.filter(
        (prop) =>
          prop.projectId === resolved.baseProject.id ||
          (targetKey.length > 0 &&
            normalizeGovernanceProjectKey(prop.projectName || '') === targetKey)
      ).length;

      return {
        id: resolved.baseProject.id,
        officialName: resolved.baseProject.officialName,
        division: resolved.baseProject.division,
        publicationState: resolved.publicationState,
        provenance: resolved.provenance,
        archiveReason: resolved.archiveReason,
        linkedPropertyCount,
      };
    },

    async saveProjectGovernance(
      project: ProjectCleanupRecord,
      audit: ProjectCleanupAuditEntry
    ): Promise<void> {
      const pool = requirePool();
      const resolved = await resolveStoredOrSheetProject(project.id);
      if (!resolved) {
        throw new Error('Project not found for governance persistence.');
      }

      const client = await pool.connect();
      try {
        await client.query('BEGIN');

        const locked = await client.query<{ payload: DirectoryProject }>(
          'SELECT payload FROM public.tlc_projects WHERE id = $1 FOR UPDATE',
          [project.id]
        );
        const currentPayload: Record<string, unknown> = {
          ...(locked.rows[0]?.payload ?? resolved.baseProject),
        };
        const nextState = String(project.publicationState || 'Published');
        const nextProv = String(
          project.provenance ||
            resolved.provenance ||
            (project.id.startsWith('prj-') ? 'master-sheet' : 'directory')
        );
        const nextReason =
          typeof project.archiveReason === 'string' && project.archiveReason.trim()
            ? project.archiveReason.trim()
            : null;

        currentPayload.publicationState = nextState;
        currentPayload.provenance = nextProv;
        if (nextReason) {
          currentPayload.archiveReason = nextReason;
        } else {
          delete currentPayload.archiveReason;
        }

        const officialName =
          String(currentPayload.officialName || project.officialName || '').trim() ||
          project.officialName;
        const locality = String(currentPayload.locality || 'Pune').trim() || 'Pune';

        const upsertRes = await client.query(
          `INSERT INTO public.tlc_projects (
             id, official_name, location, payload,
             publication_state, archive_reason, provenance, updated_at
           )
           VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7, NOW())
           ON CONFLICT (id) DO UPDATE SET
             publication_state = EXCLUDED.publication_state,
             archive_reason = EXCLUDED.archive_reason,
             provenance = EXCLUDED.provenance,
             payload = EXCLUDED.payload,
             updated_at = NOW()
           RETURNING id, publication_state`,
          [
            project.id,
            officialName,
            locality,
            JSON.stringify(currentPayload),
            nextState,
            nextReason,
            nextProv,
          ]
        );
        if (upsertRes.rowCount !== 1) {
          throw new Error('Project governance update was not confirmed.');
        }

        const auditRes = await client.query<{ id: string }>(
          `INSERT INTO public.project_governance_audit (
             project_id, action, actor_id, reason, created_at
           )
           VALUES ($1, $2, $3, $4, $5::timestamptz)
           RETURNING id`,
          [
            audit.projectId,
            audit.action,
            audit.actorId,
            audit.reason ?? null,
            audit.timestamp,
          ]
        );
        if (auditRes.rowCount !== 1) {
          throw new Error('Project governance audit insert was not confirmed.');
        }
        audit.id = Number(auditRes.rows[0].id);

        await client.query('SAVEPOINT sp_tlc_audit');
        try {
          await client.query(
            `INSERT INTO public.tlc_audit_logs (
               actor_id, actor_email, actor_role, action,
               resource_type, resource_id, metadata, created_at
             )
             VALUES ($1, $2, $3, $4, 'project', $5, $6::jsonb, NOW())`,
            [
              audit.actorId,
              '',
              'Super Administrator',
              `PROJECT_GOVERNANCE_${audit.action.toUpperCase()}`,
              project.id,
              JSON.stringify({
                officialName,
                publicationState: nextState,
                reason: nextReason,
                provenance: nextProv,
                governanceAuditId: audit.id,
              }),
            ]
          );
          await client.query('RELEASE SAVEPOINT sp_tlc_audit');
        } catch {
          await client.query('ROLLBACK TO SAVEPOINT sp_tlc_audit');
        }

        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        classifyGovernancePgError(err);
      } finally {
        client.release();
      }
    },

    async listReview(): Promise<CleanupReviewRow[]> {
      const pool = requirePool();
      try {
        const [projRes, properties] = await Promise.all([
          pool.query<{
            payload: DirectoryProject;
            row_json: Record<string, unknown>;
          }>(`SELECT payload, to_jsonb(t) AS row_json FROM public.tlc_projects t ORDER BY official_name ASC`),
          deps.db.listProperties(),
        ]);
        const projects = projRes.rows.map((r) => {
          const merged: Record<string, unknown> = { ...(r.payload as unknown as Record<string, unknown>) };
          if (typeof r.row_json?.publication_state === 'string' && r.row_json.publication_state.trim()) {
            merged.publicationState = r.row_json.publication_state.trim();
          }
          if (typeof r.row_json?.archive_reason === 'string' && r.row_json.archive_reason.trim()) {
            merged.archiveReason = r.row_json.archive_reason.trim();
          }
          if (typeof r.row_json?.provenance === 'string' && r.row_json.provenance.trim()) {
            merged.provenance = r.row_json.provenance.trim();
          }
          return merged as unknown as DirectoryProject & { publicationState?: string; provenance?: string };
        });
        return buildCleanupReview(projects, properties);
      } catch (err) {
        classifyGovernancePgError(err);
      }
    },

    async listProjectGovernanceAudit(
      projectId?: string,
      limit = 50
    ): Promise<ProjectCleanupAuditEntry[]> {
      const pool = requirePool();
      const boundedLimit = Math.min(100, Math.max(1, Math.trunc(Number(limit) || 50)));
      const cleanProjectId = projectId?.trim() ? projectId.trim() : null;
      try {
        const res = await pool.query<{
          id: string;
          project_id: string;
          action: 'archive' | 'restore' | 'verify' | 'publish';
          actor_id: string;
          reason: string | null;
          created_at: Date | string;
        }>(
          `SELECT id, project_id, action, actor_id, reason, created_at
           FROM public.project_governance_audit
           WHERE ($1::text IS NULL OR project_id = $1)
           ORDER BY created_at DESC, id DESC
           LIMIT $2`,
          [cleanProjectId, boundedLimit]
        );
        return res.rows.map((row) => ({
          id: Number(row.id),
          projectId: row.project_id,
          action: row.action,
          actorId: row.actor_id,
          ...(row.reason ? { reason: row.reason } : {}),
          timestamp:
            row.created_at instanceof Date
              ? row.created_at.toISOString()
              : new Date(row.created_at).toISOString(),
        }));
      } catch (err) {
        classifyGovernancePgError(err);
      }
    },
  };
}
