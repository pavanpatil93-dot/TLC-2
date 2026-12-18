CREATE TABLE tlc_metrics.project_contacts (
  project_id text PRIMARY KEY,
  source_name text NOT NULL,
  source_locality text NOT NULL,
  contacts jsonb NOT NULL CHECK (jsonb_typeof(contacts)='array' AND jsonb_array_length(contacts)<=20),
  revision integer NOT NULL DEFAULT 1 CHECK (revision>0),
  updated_by text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE tlc_metrics.project_contacts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON tlc_metrics.project_contacts FROM PUBLIC, anon, authenticated, service_role;