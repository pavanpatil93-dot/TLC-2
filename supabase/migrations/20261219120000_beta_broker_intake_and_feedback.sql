-- Additive idempotent schema for Broker Beta Feedback and Shareable Sourcing Intake
-- Preserves all existing 947 project records and 322 archived property records.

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

CREATE TABLE IF NOT EXISTS tlc_intake_invitations (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  intake_scope TEXT NOT NULL CHECK (intake_scope IN ('All', 'Commercial Project', 'Commercial Property', 'Land')),
  created_by TEXT NOT NULL,
  created_by_role TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT '',
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tlc_intake_invitations_hash
  ON tlc_intake_invitations (token_hash);

CREATE TABLE IF NOT EXISTS tlc_sourcing_intake_submissions (
  id TEXT PRIMARY KEY,
  intake_type TEXT NOT NULL CHECK (intake_type IN ('Commercial Project', 'Commercial Property', 'Land')),
  reference_code TEXT NOT NULL UNIQUE,
  submitted_by_id TEXT NOT NULL,
  submitted_by_role TEXT NOT NULL,
  invitation_id TEXT,
  canonical_project_id TEXT,
  title TEXT NOT NULL,
  locality TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'Submitted' CHECK (status IN ('Submitted', 'Needs Revision', 'Approved', 'Rejected')),
  review_reason TEXT,
  reviewed_by TEXT,
  reviewed_at TIMESTAMPTZ,
  audit_timeline JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tlc_sourcing_intake_status
  ON tlc_sourcing_intake_submissions (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_tlc_sourcing_intake_submitter
  ON tlc_sourcing_intake_submissions (submitted_by_id, created_at DESC);
