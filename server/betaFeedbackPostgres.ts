import type { Pool } from 'pg';
import type { BetaFeedbackCategory, BetaFeedbackRecord, BetaFeedbackStatus, BetaFeedbackStore } from './betaFeedbackRoute.js';

export const BETA_FEEDBACK_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS tlc_beta_feedback (
  id TEXT PRIMARY KEY,
  actor_id TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('Bug', 'UX / Mobile', 'Data / Attribution', 'Intake Flow', 'Feature Request')),
  screen TEXT NOT NULL,
  description TEXT NOT NULL,
  consented_contact TEXT,
  status TEXT NOT NULL DEFAULT 'Submitted' CHECK (status IN ('Submitted', 'Acknowledged', 'Resolved')),
  admin_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tlc_beta_feedback_actor
  ON tlc_beta_feedback (actor_id, created_at DESC);
`;

function mapRow(row: Record<string, unknown>): BetaFeedbackRecord {
  return {
    id: String(row.id),
    actorId: String(row.actor_id),
    actorRole: String(row.actor_role),
    category: String(row.category) as BetaFeedbackCategory,
    screen: String(row.screen),
    description: String(row.description),
    consentedContact: row.consented_contact ? String(row.consented_contact) : undefined,
    status: String(row.status) as BetaFeedbackStatus,
    adminNote: row.admin_note ? String(row.admin_note) : undefined,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
    updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at),
  };
}

export function createPostgresBetaFeedbackStore(pool: Pool): BetaFeedbackStore {
  return {
    async create(record: BetaFeedbackRecord): Promise<BetaFeedbackRecord> {
      await pool.query(
        `INSERT INTO tlc_beta_feedback
          (id, actor_id, actor_role, category, screen, description, consented_contact, status, admin_note, created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [
          record.id,
          record.actorId,
          record.actorRole,
          record.category,
          record.screen,
          record.description,
          record.consentedContact ?? null,
          record.status,
          record.adminNote ?? null,
          record.createdAt,
          record.updatedAt,
        ],
      );
      return structuredClone(record);
    },
    async listAll(): Promise<BetaFeedbackRecord[]> {
      const res = await pool.query('SELECT * FROM tlc_beta_feedback ORDER BY created_at DESC LIMIT 200');
      return res.rows.map(mapRow);
    },
    async listByActor(actorId: string): Promise<BetaFeedbackRecord[]> {
      const res = await pool.query('SELECT * FROM tlc_beta_feedback WHERE actor_id = $1 ORDER BY created_at DESC LIMIT 100', [actorId]);
      return res.rows.map(mapRow);
    },
    async acknowledge(id: string, status: BetaFeedbackStatus, adminNote?: string): Promise<BetaFeedbackRecord | null> {
      const res = await pool.query(
        `UPDATE tlc_beta_feedback
         SET status = $2, admin_note = COALESCE($3, admin_note), updated_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [id, status, adminNote ?? null],
      );
      return res.rows.length > 0 ? mapRow(res.rows[0]) : null;
    },
  };
}
