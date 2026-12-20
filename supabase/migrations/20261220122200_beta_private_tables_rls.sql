-- These six entities are accessed by Express through the PostgreSQL pool, not the Supabase Data API.
-- Keep owner/server access and existing rows; deny direct anon/authenticated access.
-- No FORCE RLS: the existing table owner can continue serving authorized requests.
ALTER TABLE public.tlc_beta_feedback ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public.tlc_beta_feedback FROM PUBLIC, anon, authenticated;

ALTER TABLE public.tlc_intake_invitations ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public.tlc_intake_invitations FROM PUBLIC, anon, authenticated;

ALTER TABLE public.tlc_sourcing_intake_submissions ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public.tlc_sourcing_intake_submissions FROM PUBLIC, anon, authenticated;

ALTER TABLE public.tlc_developer_project_contacts ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public.tlc_developer_project_contacts FROM PUBLIC, anon, authenticated;

ALTER TABLE public.tlc_developer_project_claims ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public.tlc_developer_project_claims FROM PUBLIC, anon, authenticated;

ALTER TABLE public.tlc_crm_communications ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public.tlc_crm_communications FROM PUBLIC, anon, authenticated;
