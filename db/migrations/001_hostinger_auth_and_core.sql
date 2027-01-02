-- 001_hostinger_auth_and_core.sql
-- Idempotent PostgreSQL migration for Hostinger VPS (TLC-2).
-- Creates local auth tables (users & sessions) and confirms core table compatibility.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Local Authentication Users
CREATE TABLE IF NOT EXISTS public.tlc_local_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL DEFAULT '',
  phone TEXT,
  company TEXT,
  rera_number TEXT,
  role TEXT NOT NULL DEFAULT 'Registered Client',
  status TEXT NOT NULL DEFAULT 'Active',
  email_verified BOOLEAN NOT NULL DEFAULT TRUE,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Ensure last_login_at exists on upgrades from earlier schema revisions
ALTER TABLE public.tlc_local_users
  ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_tlc_local_users_email_lower
  ON public.tlc_local_users (LOWER(email));

-- 2. Local Authentication Sessions
CREATE TABLE IF NOT EXISTS public.tlc_local_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.tlc_local_users(id) ON DELETE CASCADE,
  refresh_token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tlc_local_sessions_user
  ON public.tlc_local_sessions(user_id);

CREATE INDEX IF NOT EXISTS idx_tlc_local_sessions_active
  ON public.tlc_local_sessions(expires_at)
  WHERE revoked_at IS NULL;

-- 3. Core Tables Compatibility (safe no-ops if already imported from backup)
CREATE TABLE IF NOT EXISTS public.tlc_projects (
  id TEXT PRIMARY KEY,
  official_name TEXT NOT NULL,
  location TEXT,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.tlc_properties (
  id TEXT PRIMARY KEY,
  property_code TEXT,
  verification_status TEXT,
  availability_status TEXT,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.tlc_central_media (
  id TEXT PRIMARY KEY,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
