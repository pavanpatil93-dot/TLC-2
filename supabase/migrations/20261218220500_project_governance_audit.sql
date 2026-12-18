-- Project cleanup governance columns on tlc_projects and immutable audit trail
ALTER TABLE IF EXISTS tlc_projects
  ADD COLUMN IF NOT EXISTS publication_state TEXT NOT NULL DEFAULT 'Published',
  ADD COLUMN IF NOT EXISTS archive_reason TEXT,
  ADD COLUMN IF NOT EXISTS provenance TEXT NOT NULL DEFAULT 'directory';

CREATE TABLE IF NOT EXISTS project_governance_audit (
  id BIGSERIAL PRIMARY KEY,
  project_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('archive', 'restore', 'verify', 'publish')),
  actor_id TEXT NOT NULL,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_project_governance_audit_project_id
  ON project_governance_audit (project_id, created_at DESC);
