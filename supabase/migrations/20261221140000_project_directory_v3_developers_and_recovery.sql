-- TLC Project Directory Recovery V3 — Additive Developer Registry, Structured Project Specs & Audit Constraints
-- Strictly additive & idempotent: preserves all existing rows, project IDs, property links, media, and audit trails.
-- Zero DELETE, TRUNCATE, or destructive ALTER of existing production data.
--
-- Rollback (only if V3 developer rows/columns are unused):
--   DROP TABLE IF EXISTS public.tlc_developers;
--   ALTER TABLE IF EXISTS public.tlc_projects
--     DROP COLUMN IF EXISTS last_pricing_verified_at,
--     DROP COLUMN IF EXISTS pricing_source,
--     DROP COLUMN IF EXISTS cam_charges,
--     DROP COLUMN IF EXISTS maintenance_charges,
--     DROP COLUMN IF EXISTS indicative_sale_rate,
--     DROP COLUMN IF EXISTS indicative_lease_rate,
--     DROP COLUMN IF EXISTS compliance_docs,
--     DROP COLUMN IF EXISTS fire_noc_status,
--     DROP COLUMN IF EXISTS cc_status,
--     DROP COLUMN IF EXISTS oc_status,
--     DROP COLUMN IF EXISTS maharera_validity_date,
--     DROP COLUMN IF EXISTS maharera_applicable,
--     DROP COLUMN IF EXISTS green_certification,
--     DROP COLUMN IF EXISTS building_grade,
--     DROP COLUMN IF EXISTS fire_safety_details,
--     DROP COLUMN IF EXISTS floor_to_floor_height,
--     DROP COLUMN IF EXISTS loading_percent,
--     DROP COLUMN IF EXISTS number_of_buildings,
--     DROP COLUMN IF EXISTS total_development_sq_ft,
--     DROP COLUMN IF EXISTS land_area_sq_ft,
--     DROP COLUMN IF EXISTS launch_date,
--     DROP COLUMN IF EXISTS longitude,
--     DROP COLUMN IF EXISTS latitude,
--     DROP COLUMN IF EXISTS pincode,
--     DROP COLUMN IF EXISTS complete_address,
--     DROP COLUMN IF EXISTS city,
--     DROP COLUMN IF EXISTS overview_description;

BEGIN;

-- 1. Persistent Developer Registry table (add/edit/verify/archive/duplicate review)
CREATE TABLE IF NOT EXISTS public.tlc_developers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  canonical_slug TEXT,
  developer_group TEXT NOT NULL DEFAULT '',
  specialization TEXT NOT NULL DEFAULT '',
  hq_city TEXT NOT NULL DEFAULT 'Pune',
  address TEXT NOT NULL DEFAULT '',
  website_url TEXT NOT NULL DEFAULT '',
  logo_url TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  verification_status TEXT NOT NULL DEFAULT 'Needs Review'
    CHECK (verification_status IN ('Developer Verified', 'Portal Listed', 'Needs Review')),
  archive_status TEXT NOT NULL DEFAULT 'Active'
    CHECK (archive_status IN ('Active', 'Archived')),
  authorized_reps JSONB NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(authorized_reps) = 'array'),
  merged_into_developer_id TEXT,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(payload) = 'object'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_tlc_developers_canonical_slug_unique
  ON public.tlc_developers (LOWER(canonical_slug))
  WHERE canonical_slug IS NOT NULL AND BTRIM(canonical_slug) <> '';

CREATE INDEX IF NOT EXISTS idx_tlc_developers_archive_status
  ON public.tlc_developers (archive_status, name);

ALTER TABLE public.tlc_developers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.tlc_developers FROM PUBLIC, anon, authenticated;

-- 2. Additive Structured Specifications, Location, Compliance & Commercial Columns on public.tlc_projects
ALTER TABLE IF EXISTS public.tlc_projects
  ADD COLUMN IF NOT EXISTS overview_description TEXT,
  ADD COLUMN IF NOT EXISTS city TEXT,
  ADD COLUMN IF NOT EXISTS complete_address TEXT,
  ADD COLUMN IF NOT EXISTS pincode TEXT,
  ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS launch_date TEXT,
  ADD COLUMN IF NOT EXISTS land_area_sq_ft TEXT,
  ADD COLUMN IF NOT EXISTS total_development_sq_ft TEXT,
  ADD COLUMN IF NOT EXISTS number_of_buildings INTEGER,
  ADD COLUMN IF NOT EXISTS loading_percent TEXT,
  ADD COLUMN IF NOT EXISTS floor_to_floor_height TEXT,
  ADD COLUMN IF NOT EXISTS fire_safety_details TEXT,
  ADD COLUMN IF NOT EXISTS building_grade TEXT,
  ADD COLUMN IF NOT EXISTS green_certification TEXT,
  ADD COLUMN IF NOT EXISTS maharera_applicable BOOLEAN,
  ADD COLUMN IF NOT EXISTS maharera_validity_date TEXT,
  ADD COLUMN IF NOT EXISTS oc_status TEXT,
  ADD COLUMN IF NOT EXISTS cc_status TEXT,
  ADD COLUMN IF NOT EXISTS fire_noc_status TEXT,
  ADD COLUMN IF NOT EXISTS compliance_docs JSONB NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(compliance_docs) = 'array'),
  ADD COLUMN IF NOT EXISTS indicative_lease_rate TEXT,
  ADD COLUMN IF NOT EXISTS indicative_sale_rate TEXT,
  ADD COLUMN IF NOT EXISTS maintenance_charges TEXT,
  ADD COLUMN IF NOT EXISTS cam_charges TEXT,
  ADD COLUMN IF NOT EXISTS pricing_source TEXT,
  ADD COLUMN IF NOT EXISTS last_pricing_verified_at TEXT;

CREATE INDEX IF NOT EXISTS idx_tlc_projects_pincode
  ON public.tlc_projects (pincode)
  WHERE pincode IS NOT NULL AND BTRIM(pincode) <> '';

CREATE INDEX IF NOT EXISTS idx_tlc_projects_developer_name
  ON public.tlc_projects ((LOWER(COALESCE(payload->>'developerName', ''))));

-- 3. Allow bulk_lifecycle audit event on project_field_audit cleanly
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'project_field_audit'
  ) THEN
    ALTER TABLE public.project_field_audit
      DROP CONSTRAINT IF EXISTS project_field_audit_action_check;
    ALTER TABLE public.project_field_audit
      ADD CONSTRAINT project_field_audit_action_check
      CHECK (action IN (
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
        'mark_incorrect',
        'clear_incorrect',
        'developer_proposal',
        'developer_proposal_decision',
        'bulk_lifecycle',
        'delete_draft',
        'delete_blocked'
      ));
  END IF;
END $$;

COMMIT;
