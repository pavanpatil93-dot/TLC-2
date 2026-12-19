-- Additive idempotent migration for WhatsApp & Communication Hub persistent activity log
-- Preserves all existing projects, archived properties, users, media, and CRM records.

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
