import type { Pool } from 'pg';
import type { WhatsAppCommRecord, WhatsAppCommStore, WhatsAppCommTargetType } from './whatsappCommRoute.js';

export const WHATSAPP_COMM_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS tlc_crm_communications (
  id TEXT PRIMARY KEY,
  actor_id TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  lead_id TEXT,
  target_type TEXT NOT NULL CHECK (target_type IN ('Property', 'Project', 'Shortlist', 'Site Visit', 'Follow-Up')),
  target_id TEXT,
  template_key TEXT,
  delivery_state TEXT NOT NULL DEFAULT 'Share Initiated' CHECK (delivery_state = 'Share Initiated'),
  summary TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tlc_crm_comm_actor_lead
  ON tlc_crm_communications (actor_id, lead_id, created_at DESC);
`;

function mapRow(row: Record<string, unknown>): WhatsAppCommRecord {
  return {
    id: String(row.id),
    actorId: String(row.actor_id),
    actorRole: String(row.actor_role),
    leadId: row.lead_id ? String(row.lead_id) : undefined,
    targetType: String(row.target_type) as WhatsAppCommTargetType,
    targetId: row.target_id ? String(row.target_id) : undefined,
    templateKey: row.template_key ? String(row.template_key) : undefined,
    deliveryState: 'Share Initiated',
    summary: String(row.summary),
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
  };
}

export function createPostgresWhatsAppCommStore(pool: Pool): WhatsAppCommStore {
  return {
    async create(record) {
      await pool.query(
        `INSERT INTO tlc_crm_communications
          (id, actor_id, actor_role, lead_id, target_type, target_id, template_key, delivery_state, summary, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [
          record.id,
          record.actorId,
          record.actorRole,
          record.leadId ?? null,
          record.targetType,
          record.targetId ?? null,
          record.templateKey ?? null,
          record.deliveryState,
          record.summary,
          record.createdAt,
        ],
      );
      return structuredClone(record);
    },
    async list({ actorId, leadId }) {
      if (actorId && leadId) {
        const res = await pool.query(
          'SELECT * FROM tlc_crm_communications WHERE actor_id = $1 AND lead_id = $2 ORDER BY created_at DESC LIMIT 100',
          [actorId, leadId],
        );
        return res.rows.map(mapRow);
      }
      if (actorId) {
        const res = await pool.query(
          'SELECT * FROM tlc_crm_communications WHERE actor_id = $1 ORDER BY created_at DESC LIMIT 100',
          [actorId],
        );
        return res.rows.map(mapRow);
      }
      if (leadId) {
        const res = await pool.query(
          'SELECT * FROM tlc_crm_communications WHERE lead_id = $1 ORDER BY created_at DESC LIMIT 100',
          [leadId],
        );
        return res.rows.map(mapRow);
      }
      const res = await pool.query('SELECT * FROM tlc_crm_communications ORDER BY created_at DESC LIMIT 200');
      return res.rows.map(mapRow);
    },
  };
}
