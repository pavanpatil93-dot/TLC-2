-- DEV 1: validate in disposable PostgreSQL before applying to the authorized database.
-- No existing inventory or CRM rows are modified; no browser role receives access.
BEGIN;
CREATE TABLE IF NOT EXISTS public.tlc_crm_site_visits (
  id text PRIMARY KEY,
  created_by text NOT NULL CHECK (length(trim(created_by)) > 0),
  visit jsonb NOT NULL CHECK (jsonb_typeof(visit) = 'object' AND visit ? 'id' AND visit ? 'createdBy' AND visit->>'id' = id AND visit->>'createdBy' = created_by),
  updated_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS tlc_crm_site_visits_owner_updated_idx ON public.tlc_crm_site_visits(created_by, updated_at DESC);
ALTER TABLE public.tlc_crm_site_visits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tlc_crm_site_visits FROM PUBLIC, anon, authenticated;
COMMIT;
