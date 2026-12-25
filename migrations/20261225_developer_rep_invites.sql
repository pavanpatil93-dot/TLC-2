-- TLC-DEV-REP-INVITE-01: Additive tables for 1-click Developer Rep Invites,
-- Scoped Project Assignments, and Official TLC Lead Tagging.

CREATE TABLE IF NOT EXISTS public.developer_project_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token text NOT NULL UNIQUE,
  project_id text NOT NULL,
  role_label text NOT NULL DEFAULT 'Sourcing Manager',
  expires_at timestamptz NOT NULL DEFAULT (NOW() + INTERVAL '7 days'),
  used_at timestamptz NULL,
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_developer_project_invites_project
  ON public.developer_project_invites (project_id);

CREATE TABLE IF NOT EXISTS public.developer_project_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  project_id text NOT NULL,
  designation text NOT NULL DEFAULT 'Sourcing Manager',
  mobile text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT NOW(),
  revoked_at timestamptz NULL,
  UNIQUE (user_id, project_id)
);

CREATE INDEX IF NOT EXISTS idx_developer_project_assignments_project_active
  ON public.developer_project_assignments (project_id, active);

CREATE TABLE IF NOT EXISTS public.developer_lead_tags (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tag_id text NOT NULL UNIQUE,
  enquiry_id text NOT NULL,
  project_id text NOT NULL,
  developer_rep_user_id text NULL,
  client_name text NOT NULL,
  requirement_summary text NOT NULL,
  forwarded_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_developer_lead_tags_project
  ON public.developer_lead_tags (project_id);
