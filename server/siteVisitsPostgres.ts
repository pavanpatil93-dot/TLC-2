import type { Pool } from 'pg';
import { SiteVisitConflictError, type SiteVisitRecord, type SiteVisitStatus, type SiteVisitStore } from './siteVisitsRoute.js';

export const SITE_VISITS_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS tlc_crm_site_visits (
  id TEXT PRIMARY KEY,
  lead_id TEXT,
  client_name TEXT NOT NULL,
  assigned_to TEXT NOT NULL,
  property_or_project TEXT NOT NULL,
  visit_date_ist TEXT NOT NULL,
  visit_time_ist TEXT NOT NULL,
  meeting_location TEXT NOT NULL,
  contact_person TEXT NOT NULL,
  instructions TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('Scheduled', 'Confirmed', 'Rescheduled', 'Completed', 'Cancelled', 'No Show')),
  version INTEGER NOT NULL DEFAULT 1,
  created_by TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE tlc_crm_site_visits
  ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1;

CREATE INDEX IF NOT EXISTS idx_tlc_crm_site_visits_date_status
  ON tlc_crm_site_visits (visit_date_ist, status);
`;

function mapSiteVisitRow(row: Record<string, unknown>): SiteVisitRecord {
  return {
    id: String(row.id),
    leadId: row.lead_id ? String(row.lead_id) : undefined,
    clientName: String(row.client_name),
    assignedTo: String(row.assigned_to),
    propertyOrProject: String(row.property_or_project),
    visitDateIst: String(row.visit_date_ist),
    visitTimeIst: String(row.visit_time_ist),
    meetingLocation: String(row.meeting_location),
    contactPerson: String(row.contact_person),
    instructions: String(row.instructions ?? ''),
    status: String(row.status) as SiteVisitStatus,
    version: Number(row.version ?? 1),
    createdBy: String(row.created_by),
    updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at),
  };
}

export async function ensureSiteVisitsSchema(pool: Pool): Promise<void> {
  await pool.query(SITE_VISITS_SCHEMA_SQL);
}

export function createPostgresSiteVisitStore(pool: Pool): SiteVisitStore {
  return {
    async list(ownerId?: string): Promise<SiteVisitRecord[]> {
      const res = ownerId
        ? await pool.query('SELECT * FROM tlc_crm_site_visits WHERE created_by = $1 ORDER BY visit_date_ist ASC, updated_at DESC', [ownerId])
        : await pool.query('SELECT * FROM tlc_crm_site_visits ORDER BY visit_date_ist ASC, updated_at DESC');
      return res.rows.map(mapSiteVisitRow);
    },

    async get(id: string, ownerId?: string): Promise<SiteVisitRecord | null> {
      const res = ownerId
        ? await pool.query('SELECT * FROM tlc_crm_site_visits WHERE id = $1 AND created_by = $2', [id, ownerId])
        : await pool.query('SELECT * FROM tlc_crm_site_visits WHERE id = $1', [id]);
      return res.rows.length > 0 ? mapSiteVisitRow(res.rows[0]) : null;
    },

    async save(visit: SiteVisitRecord, expectedVersion?: number): Promise<SiteVisitRecord> {
      if (typeof expectedVersion === 'number') {
        const res = await pool.query(
          `UPDATE tlc_crm_site_visits
           SET visit_date_ist = $2,
               visit_time_ist = $3,
               meeting_location = $4,
               instructions = $5,
               status = $6,
               version = version + 1,
               updated_at = $7
           WHERE id = $1 AND version = $8
           RETURNING *`,
          [
            visit.id,
            visit.visitDateIst,
            visit.visitTimeIst,
            visit.meetingLocation,
            visit.instructions,
            visit.status,
            visit.updatedAt,
            expectedVersion,
          ],
        );
        if (res.rows.length === 0) {
          throw new SiteVisitConflictError();
        }
        return mapSiteVisitRow(res.rows[0]);
      }

      const nextVersion = visit.version ?? 1;
      await pool.query(
        `INSERT INTO tlc_crm_site_visits (
          id, lead_id, client_name, assigned_to, property_or_project,
          visit_date_ist, visit_time_ist, meeting_location, contact_person,
          instructions, status, version, created_by, updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
        ON CONFLICT (id) DO UPDATE SET
          visit_date_ist = EXCLUDED.visit_date_ist,
          visit_time_ist = EXCLUDED.visit_time_ist,
          meeting_location = EXCLUDED.meeting_location,
          instructions = EXCLUDED.instructions,
          status = EXCLUDED.status,
          version = tlc_crm_site_visits.version + 1,
          updated_at = EXCLUDED.updated_at`,
        [
          visit.id,
          visit.leadId ?? null,
          visit.clientName,
          visit.assignedTo,
          visit.propertyOrProject,
          visit.visitDateIst,
          visit.visitTimeIst,
          visit.meetingLocation,
          visit.contactPerson,
          visit.instructions,
          visit.status,
          nextVersion,
          visit.createdBy,
          visit.updatedAt,
        ],
      );
      return structuredClone({ ...visit, version: nextVersion });
    },
  };
}
