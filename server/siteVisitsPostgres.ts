import type { Pool } from 'pg';
import { SiteVisitConflictError, type SiteVisitRecord, type SiteVisitStore } from './siteVisitsRoute.js';

export const SITE_VISITS_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS public.tlc_crm_site_visits (
  id text PRIMARY KEY,
  created_by text NOT NULL CHECK (length(trim(created_by)) > 0),
  visit jsonb NOT NULL CHECK (jsonb_typeof(visit) = 'object' AND visit ? 'id' AND visit ? 'createdBy' AND visit->>'id' = id AND visit->>'createdBy' = created_by),
  updated_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS tlc_crm_site_visits_owner_updated_idx ON public.tlc_crm_site_visits(created_by, updated_at DESC);
`;

export async function ensureSiteVisitsSchema(pool: Pool): Promise<void> {
  await pool.query(SITE_VISITS_SCHEMA_SQL);
}

// The migration is applied explicitly by DEV 1; never create tables or use a volatile fallback here.
export function createPostgresSiteVisitStore(pool: Pool): SiteVisitStore {
  return {
    async list(ownerId) {
      const result = ownerId
        ? await pool.query('SELECT visit FROM public.tlc_crm_site_visits WHERE created_by = $1 ORDER BY updated_at DESC', [ownerId])
        : await pool.query('SELECT visit FROM public.tlc_crm_site_visits ORDER BY updated_at DESC');
      return result.rows.map((row) => row.visit as SiteVisitRecord);
    },
    async get(id, ownerId) {
      const result = ownerId
        ? await pool.query('SELECT visit FROM public.tlc_crm_site_visits WHERE id = $1 AND created_by = $2', [id, ownerId])
        : await pool.query('SELECT visit FROM public.tlc_crm_site_visits WHERE id = $1', [id]);
      return (result.rows[0]?.visit as SiteVisitRecord | undefined) ?? null;
    },
    async save(visit, expectedVersion) {
      if (typeof expectedVersion === 'number') {
        const result = await pool.query(
          `UPDATE public.tlc_crm_site_visits
           SET visit = $3::jsonb, updated_at = $4::timestamptz
           WHERE id = $1
             AND created_by = $2
             AND COALESCE((visit->>'version')::int, 1) = $5
           RETURNING visit`,
          [visit.id, visit.createdBy, JSON.stringify(visit), visit.updatedAt, expectedVersion],
        );
        if (result.rowCount !== 1) {
          throw new SiteVisitConflictError();
        }
        return result.rows[0].visit as SiteVisitRecord;
      }

      const result = await pool.query(
        `INSERT INTO public.tlc_crm_site_visits (id, created_by, visit, updated_at)
         VALUES ($1, $2, $3::jsonb, $4::timestamptz)
         ON CONFLICT (id) DO UPDATE SET visit = EXCLUDED.visit, updated_at = EXCLUDED.updated_at
         WHERE tlc_crm_site_visits.created_by = EXCLUDED.created_by
         RETURNING visit`,
        [visit.id, visit.createdBy, JSON.stringify(visit), visit.updatedAt],
      );
      if (result.rowCount !== 1) throw new Error('Site visit write not confirmed');
      return result.rows[0].visit as SiteVisitRecord;
    },
  };
}
