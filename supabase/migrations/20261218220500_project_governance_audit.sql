-- Project cleanup governance columns on tlc_projects and immutable audit trail
-- Rollback:
--   DROP TABLE IF EXISTS public.project_governance_audit;
--   ALTER TABLE IF EXISTS public.tlc_projects
--     DROP COLUMN IF EXISTS provenance,
--     DROP COLUMN IF EXISTS archive_reason,
--     DROP COLUMN IF EXISTS publication_state;

BEGIN;

ALTER TABLE IF EXISTS public.tlc_projects
  ADD COLUMN IF NOT EXISTS publication_state TEXT NOT NULL DEFAULT 'Published',
  ADD COLUMN IF NOT EXISTS archive_reason TEXT,
  ADD COLUMN IF NOT EXISTS provenance TEXT NOT NULL DEFAULT 'directory';

CREATE TABLE IF NOT EXISTS public.project_governance_audit (
  id BIGSERIAL PRIMARY KEY,
  project_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('archive', 'restore', 'verify', 'publish')),
  actor_id TEXT NOT NULL,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_project_governance_audit_project_id
  ON public.project_governance_audit (project_id, created_at DESC);

ALTER TABLE public.project_governance_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.project_governance_audit FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE public.project_governance_audit_id_seq FROM PUBLIC, anon, authenticated;

COMMIT;
