-- TLC Project Directory & Management V1 — Cycle 1 Additive Backend Foundation
-- Strictly additive migration: preserves all existing rows, IDs, media, inventory links, and public URLs.
-- Zero DELETE, TRUNCATE, or bulk rewrite of existing production data.
--
-- Rollback (only if no Cycle 1 audit/merge rows must be retained):
--   DROP TABLE IF EXISTS public.project_merge_preparations;
--   DROP TABLE IF EXISTS public.project_field_audit;
--   ALTER TABLE IF EXISTS public.tlc_projects
--     DROP COLUMN IF EXISTS merged_into_project_id,
--     DROP COLUMN IF EXISTS archived_by,
--     DROP COLUMN IF EXISTS archived_at,
--     DROP COLUMN IF EXISTS return_reason,
--     DROP COLUMN IF EXISTS identity_locked_by,
--     DROP COLUMN IF EXISTS identity_locked_at,
--     DROP COLUMN IF EXISTS identity_locked,
--     DROP COLUMN IF EXISTS completeness_tier,
--     DROP COLUMN IF EXISTS completeness_score,
--     DROP COLUMN IF EXISTS canonical_slug;

BEGIN;

-- 1. Additive governance, canonical slug, completeness, and identity-lock columns on public.tlc_projects
ALTER TABLE IF EXISTS public.tlc_projects
  ADD COLUMN IF NOT EXISTS canonical_slug TEXT,
  ADD COLUMN IF NOT EXISTS completeness_score INTEGER
    CHECK (completeness_score IS NULL OR (completeness_score >= 0 AND completeness_score <= 100)),
  ADD COLUMN IF NOT EXISTS completeness_tier TEXT
    CHECK (completeness_tier IS NULL OR completeness_tier IN ('Incomplete', 'Basic', 'Complete', 'Rich')),
  ADD COLUMN IF NOT EXISTS identity_locked BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS identity_locked_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS identity_locked_by TEXT,
  ADD COLUMN IF NOT EXISTS return_reason TEXT,
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS archived_by TEXT,
  ADD COLUMN IF NOT EXISTS merged_into_project_id TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_tlc_projects_canonical_slug_unique
  ON public.tlc_projects (LOWER(canonical_slug))
  WHERE canonical_slug IS NOT NULL AND BTRIM(canonical_slug) <> '';

CREATE INDEX IF NOT EXISTS idx_tlc_projects_publication_state
  ON public.tlc_projects (publication_state);

CREATE INDEX IF NOT EXISTS idx_tlc_projects_merged_into
  ON public.tlc_projects (merged_into_project_id)
  WHERE merged_into_project_id IS NOT NULL;

-- 2. Immutable field-level audit history for every project lifecycle and attribute change
CREATE TABLE IF NOT EXISTS public.project_field_audit (
  id BIGSERIAL PRIMARY KEY,
  project_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN (
    'create_draft',
    'update_draft',
    'update_project',
    'submit_review',
    'approve',
    'publish',
    'return_for_correction',
    'unpublish',
    'withdraw',
    'reopen',
    'archive',
    'restore',
    'identity_lock',
    'identity_override',
    'media_approval',
    'merge_prepare',
    'delete_blocked'
  )),
  actor_id TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  reason TEXT,
  previous_state TEXT,
  next_state TEXT,
  changed_fields JSONB NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(changed_fields) = 'array'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_project_field_audit_project_created
  ON public.project_field_audit (project_id, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_project_field_audit_created
  ON public.project_field_audit (created_at DESC, id DESC);

ALTER TABLE public.project_field_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.project_field_audit FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE public.project_field_audit_id_seq FROM PUBLIC, anon, authenticated;

-- 3. Non-destructive controlled merge preparation plans (never auto-deletes or rewrites live records)
CREATE TABLE IF NOT EXISTS public.project_merge_preparations (
  id TEXT PRIMARY KEY,
  source_project_id TEXT NOT NULL,
  target_project_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Prepared'
    CHECK (status IN ('Prepared', 'Reviewed', 'Cancelled', 'Executed')),
  prepared_by TEXT NOT NULL,
  reason TEXT NOT NULL,
  plan_snapshot JSONB NOT NULL CHECK (jsonb_typeof(plan_snapshot) = 'object'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (source_project_id <> target_project_id)
);

CREATE INDEX IF NOT EXISTS idx_project_merge_preparations_source_target
  ON public.project_merge_preparations (source_project_id, target_project_id, created_at DESC);

ALTER TABLE public.project_merge_preparations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.project_merge_preparations FROM PUBLIC, anon, authenticated;

-- 4. Non-destructively widen project_governance_audit action check if table exists
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'project_governance_audit'
  ) THEN
    ALTER TABLE public.project_governance_audit
      DROP CONSTRAINT IF EXISTS project_governance_audit_action_check;
    ALTER TABLE public.project_governance_audit
      ADD CONSTRAINT project_governance_audit_action_check
      CHECK (action IN (
        'archive',
        'restore',
        'verify',
        'publish',
        'submit',
        'approve',
        'return_for_correction',
        'unpublish',
        'withdraw',
        'reopen'
      ));
  END IF;
END $$;

COMMIT;
