-- Additive idempotent migration for Developer Portal POCs/Claims and Site Visits atomic version column
-- Preserves all existing 947 projects, 322 archived properties, users, photographs, and CRM records.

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

ALTER TABLE IF EXISTS tlc_crm_site_visits
  ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1;
