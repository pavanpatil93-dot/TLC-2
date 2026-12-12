-- =============================================================================
-- TLC V2.0 — SUPABASE / POSTGRESQL SCHEMA REFERENCE (PROJECT: cphnghmxnylcmpusmnvl)
-- =============================================================================
-- IMPORTANT:
-- 1. This SQL file is a REFERENCE schema for operator review and explicit
--    approval before execution against Supabase project cphnghmxnylcmpusmnvl.
-- 2. The application server NEVER runs automatic DDL or unapproved migrations.
-- 3. Every table and column below matches server/db.ts 1:1.
-- 4. All confidential owner/broker/client tables are protected by Row-Level
--    Security (RLS) with deny-by-default policies for anon/public roles.
--    Server-side APIs (Express / Vercel Serverless /api/index.ts) access
--    PostgreSQL over TLC_DATABASE_URL using parameterized queries and enforce
--    strict role-based DTO projections. No TLC_SUPABASE_SERVICE_ROLE_KEY is required.
-- =============================================================================

-- 1. Authoritative User Profiles (linked to Supabase Auth auth.users)
CREATE TABLE IF NOT EXISTS public.tlc_user_profiles (
  user_id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL CHECK (
    role IN (
      'Super Administrator',
      'Admin',
      'Commercial Manager',
      'Residential Manager',
      'Inventory Manager',
      'Sales Executive',
      'Broker',
      'Property Owner',
      'Developer',
      'Registered Client',
      'Read-Only'
    )
  ),
  status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Pending Approval', 'Suspended')),
  company TEXT,
  rera_number TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Property Inventory (Confirmed + Reverification Required + Confidential Vault inside payload)
CREATE TABLE IF NOT EXISTS public.tlc_properties (
  id TEXT PRIMARY KEY,
  property_code TEXT NOT NULL UNIQUE,
  verification_status TEXT NOT NULL DEFAULT 'Pending',
  availability_status TEXT NOT NULL DEFAULT 'Not Confirmed',
  payload JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tlc_properties_status
  ON public.tlc_properties (verification_status, availability_status, updated_at DESC);

-- 3. Projects Directory
CREATE TABLE IF NOT EXISTS public.tlc_projects (
  id TEXT PRIMARY KEY,
  official_name TEXT NOT NULL,
  location TEXT NOT NULL DEFAULT 'Pune',
  payload JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Centralized Project & Tower Media Library
CREATE TABLE IF NOT EXISTS public.tlc_central_media (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL DEFAULT '',
  scope TEXT NOT NULL DEFAULT 'PROJECT',
  approval_status TEXT NOT NULL DEFAULT 'Pending Review',
  payload JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tlc_central_media_project
  ON public.tlc_central_media (project_id, scope);

-- 5. TLC CONNECT Broker Network Profiles
CREATE TABLE IF NOT EXISTS public.tlc_broker_profiles (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  directory_sheet TEXT NOT NULL DEFAULT 'Commercial Brokers',
  verification_status TEXT NOT NULL DEFAULT 'Pending Verification',
  payload JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. TLC CONNECT Active Broker Requirements
CREATE TABLE IF NOT EXISTS public.tlc_broker_requirements (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'Active',
  payload JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Reverification Requests Log
CREATE TABLE IF NOT EXISTS public.tlc_reverification_requests (
  id TEXT PRIMARY KEY,
  property_id TEXT NOT NULL REFERENCES public.tlc_properties(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'Requested' CHECK (status IN ('Requested', 'Completed')),
  payload JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tlc_reverification_property
  ON public.tlc_reverification_requests (property_id, status);

-- 8. Client / Broker / Owner Enquiries
CREATE TABLE IF NOT EXISTS public.tlc_enquiries (
  id TEXT PRIMARY KEY,
  property_id TEXT,
  requester_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'New',
  payload JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tlc_enquiries_requester
  ON public.tlc_enquiries (requester_id, created_at DESC);

-- 9. Immutable Security & Compliance Audit Log
CREATE TABLE IF NOT EXISTS public.tlc_audit_logs (
  id BIGSERIAL PRIMARY KEY,
  actor_id TEXT NOT NULL,
  actor_email TEXT NOT NULL DEFAULT '',
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tlc_audit_logs_actor
  ON public.tlc_audit_logs (actor_id, created_at DESC);

-- =============================================================================
-- ROW-LEVEL SECURITY (DENY-BY-DEFAULT FOR PUBLIC/ANON ROLES)
-- =============================================================================
ALTER TABLE public.tlc_user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tlc_properties ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tlc_projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tlc_central_media ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tlc_broker_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tlc_broker_requirements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tlc_reverification_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tlc_enquiries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tlc_audit_logs ENABLE ROW LEVEL SECURITY;

-- Users may read only their own profile row via PostgREST if ever queried directly.
-- All inventory, confidential vault, reverification, and broker directory access
-- is mediated exclusively by the authenticated TLC server API over TLC_DATABASE_URL.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'tlc_user_profiles'
      AND policyname = 'tlc_user_profiles_self_select'
  ) THEN
    CREATE POLICY tlc_user_profiles_self_select
      ON public.tlc_user_profiles
      FOR SELECT
      TO authenticated
      USING (auth.uid()::text = user_id);
  END IF;
END $$;

-- 10. Project image discovery (operator-reviewed additive DDL; paused by default).
CREATE TABLE IF NOT EXISTS public.tlc_project_image_discovery_state (
  project_id TEXT PRIMARY KEY REFERENCES public.tlc_projects(id),
  status TEXT NOT NULL DEFAULT 'Never Searched',
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  last_searched_at TIMESTAMPTZ,
  next_retry_at TIMESTAMPTZ,
  last_error TEXT,
  cover_locked BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_tlc_discovery_retry
  ON public.tlc_project_image_discovery_state (next_retry_at);
CREATE TABLE IF NOT EXISTS public.tlc_image_discovery_runs (
  id UUID PRIMARY KEY,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'Running',
  counters JSONB NOT NULL DEFAULT '{}'::jsonb,
  error TEXT
);
CREATE TABLE IF NOT EXISTS public.tlc_image_discovery_control (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  paused BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
INSERT INTO public.tlc_image_discovery_control (id) VALUES (1)
  ON CONFLICT (id) DO NOTHING;
ALTER TABLE public.tlc_project_image_discovery_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tlc_image_discovery_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tlc_image_discovery_control ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tlc_project_image_discovery_state,
  public.tlc_image_discovery_runs, public.tlc_image_discovery_control
  FROM PUBLIC, anon, authenticated;
-- Execution lock contract: hold pg_try_advisory_lock(741920, 1) on one
-- dedicated PostgreSQL session throughout a run; release in finally.
-- Requires direct or session-mode connection, NOT transaction-mode pooling.
-- All entry points must share the lock and check paused after acquiring it.
