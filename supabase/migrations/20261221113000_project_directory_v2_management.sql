-- TLC Project Directory & Management V1 — Cycle 2 Additive Admin Management & Editor Columns
-- Strictly additive migration: preserves all existing rows, IDs, media, inventory links, and audit trails.
-- Zero DELETE, TRUNCATE, or destructive rewrite of existing production data.
--
-- Rollback (only if Cycle 2 columns are unused):
--   ALTER TABLE IF EXISTS public.tlc_projects
--     DROP COLUMN IF EXISTS pending_developer_proposal,
--     DROP COLUMN IF EXISTS authorized_account_ids,
--     DROP COLUMN IF EXISTS submitted_by_id,
--     DROP COLUMN IF EXISTS data_quality_flagged_at,
--     DROP COLUMN IF EXISTS data_quality_flagged_by,
--     DROP COLUMN IF EXISTS data_quality_note,
--     DROP COLUMN IF EXISTS data_quality_issue_type,
--     DROP COLUMN IF EXISTS data_quality_flagged,
--     DROP COLUMN IF EXISTS amenities;

BEGIN;

ALTER TABLE IF EXISTS public.tlc_projects
  ADD COLUMN IF NOT EXISTS amenities JSONB NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(amenities) = 'array'),
  ADD COLUMN IF NOT EXISTS data_quality_flagged BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS data_quality_issue_type TEXT,
  ADD COLUMN IF NOT EXISTS data_quality_note TEXT,
  ADD COLUMN IF NOT EXISTS data_quality_flagged_by TEXT,
  ADD COLUMN IF NOT EXISTS data_quality_flagged_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS submitted_by_id TEXT,
  ADD COLUMN IF NOT EXISTS authorized_account_ids JSONB NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(authorized_account_ids) = 'array'),
  ADD COLUMN IF NOT EXISTS pending_developer_proposal JSONB;

CREATE INDEX IF NOT EXISTS idx_tlc_projects_data_quality_flagged
  ON public.tlc_projects (data_quality_flagged)
  WHERE data_quality_flagged = TRUE;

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
        'delete_draft',
        'delete_blocked'
      ));
  END IF;
END $$;

COMMIT;
