import type { Pool } from 'pg';
import type {
  DeveloperPortalStore,
  DeveloperProjectClaim,
  DeveloperProjectContact,
  DeveloperProjectContactsRecord,
} from './developerPortalRoute.js';

export const DEVELOPER_PORTAL_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS tlc_developer_project_contacts (
  project_id TEXT PRIMARY KEY,
  revision INTEGER NOT NULL DEFAULT 1,
  contacts JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_by TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS tlc_developer_project_claims (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  project_name TEXT NOT NULL,
  developer_id TEXT NOT NULL,
  claim_type TEXT NOT NULL CHECK (claim_type IN ('Claim', 'Correction')),
  status TEXT NOT NULL CHECK (status IN ('Submitted', 'Under Review', 'Approved', 'Needs Correction')),
  note TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tlc_dev_claims_developer
  ON tlc_developer_project_claims (developer_id, created_at DESC);
`;

export async function ensureDeveloperPortalSchema(pool: Pool): Promise<void> {
  await pool.query(DEVELOPER_PORTAL_SCHEMA_SQL);
}

export function createPostgresDeveloperPortalStore(pool: Pool): DeveloperPortalStore {
  return {
    async getProjectContacts(projectId: string, soldOutTlcRouting: boolean): Promise<DeveloperProjectContactsRecord> {
      const res = await pool.query(
        'SELECT project_id, revision, contacts, updated_by, updated_at FROM tlc_developer_project_contacts WHERE project_id = $1',
        [projectId],
      );
      if (res.rows.length === 0) {
        return {
          projectId,
          revision: 0,
          contacts: [],
          soldOutTlcRouting,
          updatedBy: 'system',
          updatedAt: new Date(0).toISOString(),
        };
      }
      const row = res.rows[0];
      return {
        projectId: String(row.project_id),
        revision: Number(row.revision ?? 0),
        contacts: Array.isArray(row.contacts) ? (row.contacts as DeveloperProjectContact[]) : [],
        soldOutTlcRouting,
        updatedBy: String(row.updated_by ?? 'system'),
        updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at),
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
      const now = new Date().toISOString();
      const payload = JSON.stringify(contacts);

      if (expectedRevision === 0) {
        const ins = await pool.query(
          `INSERT INTO tlc_developer_project_contacts (project_id, revision, contacts, updated_by, updated_at)
           VALUES ($1, 1, $2::jsonb, $3, $4)
           ON CONFLICT (project_id) DO NOTHING
           RETURNING project_id, revision, contacts, updated_by, updated_at`,
          [projectId, payload, actorId, now],
        );
        if (ins.rows.length === 0) {
          return {
            ok: false,
            code: 'CONFLICT',
            message: 'Project contacts were created elsewhere. Reload before saving.',
          };
        }
        const row = ins.rows[0];
        return {
          ok: true,
          record: {
            projectId: String(row.project_id),
            revision: Number(row.revision),
            contacts: structuredClone(contacts),
            soldOutTlcRouting,
            updatedBy: String(row.updated_by),
            updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at),
          },
        };
      }

      const upd = await pool.query(
        `UPDATE tlc_developer_project_contacts
         SET revision = revision + 1,
             contacts = $2::jsonb,
             updated_by = $3,
             updated_at = $4
         WHERE project_id = $1 AND revision = $5
         RETURNING project_id, revision, contacts, updated_by, updated_at`,
        [projectId, payload, actorId, now, expectedRevision],
      );
      if (upd.rows.length === 0) {
        return {
          ok: false,
          code: 'CONFLICT',
          message: 'Project contacts were updated elsewhere. Reload before saving.',
        };
      }
      const row = upd.rows[0];
      return {
        ok: true,
        record: {
          projectId: String(row.project_id),
          revision: Number(row.revision),
          contacts: structuredClone(contacts),
          soldOutTlcRouting,
          updatedBy: String(row.updated_by),
          updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at),
        },
      };
    },

    async listClaims(developerId: string): Promise<DeveloperProjectClaim[]> {
      const res = await pool.query(
        `SELECT id, project_id, project_name, developer_id, claim_type, status, note, created_at, updated_at
         FROM tlc_developer_project_claims
         WHERE developer_id = $1
         ORDER BY created_at DESC`,
        [developerId],
      );
      return res.rows.map((r) => ({
        id: String(r.id),
        projectId: String(r.project_id),
        projectName: String(r.project_name),
        developerId: String(r.developer_id),
        type: (r.claim_type === 'Correction' ? 'Correction' : 'Claim') as DeveloperProjectClaim['type'],
        status: String(r.status) as DeveloperProjectClaim['status'],
        note: String(r.note),
        createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
        updatedAt: r.updated_at instanceof Date ? r.updated_at.toISOString() : String(r.updated_at),
      }));
    },

    async createClaim(claim: DeveloperProjectClaim): Promise<DeveloperProjectClaim> {
      await pool.query(
        `INSERT INTO tlc_developer_project_claims
          (id, project_id, project_name, developer_id, claim_type, status, note, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          claim.id,
          claim.projectId,
          claim.projectName,
          claim.developerId,
          claim.type,
          claim.status,
          claim.note,
          claim.createdAt,
          claim.updatedAt,
        ],
      );
      return structuredClone(claim);
    },
  };
}
