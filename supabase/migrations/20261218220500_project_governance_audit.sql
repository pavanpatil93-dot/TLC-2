-- Add nullable metadata only. Legacy sheet rows have no proven provenance.
-- A separate stable-identity and transactional write gate is required before use.
ALTER TABLE public.tlc_projects
  ADD COLUMN IF NOT EXISTS publication_state TEXT,
  ADD COLUMN IF NOT EXISTS archive_reason TEXT,
  ADD COLUMN IF NOT EXISTS provenance TEXT;

CREATE TABLE IF NOT EXISTS public.project_governance_audit (
  id BIGSERIAL PRIMARY KEY,
  project_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('archive', 'restore', 'verify', 'publish')),
  actor_id TEXT NOT NULL,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.project_governance_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.project_governance_audit FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE public.project_governance_audit_id_seq FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS idx_project_governance_audit_project_id
  ON public.project_governance_audit (project_id, created_at DESC);
