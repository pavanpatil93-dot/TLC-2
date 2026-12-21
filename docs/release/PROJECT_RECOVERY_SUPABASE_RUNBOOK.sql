-- TLC Project Directory Recovery (TLC-PROJECT-RECOVERY-P001)
-- Safe Pre-Migration Backup & Post-Migration Verification Runbook for Supabase / PostgreSQL
--
-- IMPORTANT:
-- 1. Execute STEP 1 (Backup) BEFORE applying migrations.
-- 2. Apply migrations in exact chronological order:
--      a) supabase/migrations/20261221094500_project_directory_v1_foundation.sql
--      b) supabase/migrations/20261221113000_project_directory_v2_management.sql
--      c) supabase/migrations/20261221140000_project_directory_v3_developers_and_recovery.sql
-- 3. Execute STEP 3 (Post-Migration Verification) and confirm row counts match pre-backup counts.
-- ZERO destructive DELETE / TRUNCATE / DROP statements against production tables.

-- ============================================================================
-- STEP 1: NON-DESTRUCTIVE PRIVATE SNAPSHOT BACKUP (Run BEFORE migrations)
-- ============================================================================
CREATE SCHEMA IF NOT EXISTS tlc_recovery_backup;
REVOKE ALL ON SCHEMA tlc_recovery_backup FROM PUBLIC, anon, authenticated;

DO $$
DECLARE
  stamp TEXT := to_char(NOW() AT TIME ZONE 'UTC', 'YYYYMMDD_HH24MISS');
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'tlc_projects') THEN
    EXECUTE format('CREATE TABLE tlc_recovery_backup.tlc_projects_%s AS SELECT * FROM public.tlc_projects', stamp);
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'tlc_properties') THEN
    EXECUTE format('CREATE TABLE tlc_recovery_backup.tlc_properties_%s AS SELECT * FROM public.tlc_properties', stamp);
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'project_field_audit') THEN
    EXECUTE format('CREATE TABLE tlc_recovery_backup.project_field_audit_%s AS SELECT * FROM public.project_field_audit', stamp);
  END IF;
END $$;

-- Record Pre-Migration Row Counts
SELECT 'pre_tlc_projects' AS metric, COUNT(*) AS row_count FROM public.tlc_projects
UNION ALL
SELECT 'pre_tlc_properties' AS metric, COUNT(*) AS row_count FROM public.tlc_properties;

-- ============================================================================
-- STEP 2: APPLY MIGRATIONS (Run via supabase db push or psql -f in order)
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/migrations/20261221094500_project_directory_v1_foundation.sql
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/migrations/20261221113000_project_directory_v2_management.sql
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/migrations/20261221140000_project_directory_v3_developers_and_recovery.sql
-- ============================================================================

-- ============================================================================
-- STEP 3: POST-MIGRATION VERIFICATION CHECKS (Run AFTER migrations)
-- ============================================================================

-- 3A. Confirm zero data loss on projects & properties
SELECT 'post_tlc_projects' AS metric, COUNT(*) AS row_count FROM public.tlc_projects
UNION ALL
SELECT 'post_tlc_properties' AS metric, COUNT(*) AS row_count FROM public.tlc_properties
UNION ALL
SELECT 'post_tlc_developers' AS metric, COUNT(*) AS row_count FROM public.tlc_developers;

-- 3B. Verify required V1/V2/V3 columns exist on public.tlc_projects
SELECT column_name, data_type
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'tlc_projects'
  AND column_name IN (
    'canonical_slug',
    'publication_state',
    'completeness_score',
    'overview_description',
    'complete_address',
    'pincode',
    'latitude',
    'longitude',
    'land_area_sq_ft',
    'total_development_sq_ft',
    'number_of_buildings',
    'building_grade',
    'green_certification',
    'maharera_applicable',
    'oc_status',
    'cc_status',
    'fire_noc_status',
    'indicative_lease_rate',
    'indicative_sale_rate',
    'cam_charges',
    'pricing_source'
  )
ORDER BY column_name;

-- 3C. Confirm RLS is enabled on public.tlc_developers and public/anon privileges revoked
SELECT schemaname, tablename, rowsecurity
FROM pg_tables
WHERE schemaname = 'public'
  AND tablename IN ('tlc_developers', 'tlc_projects', 'project_field_audit')
ORDER BY tablename;

-- 3D. Confirm indexes exist
SELECT indexname, tablename
FROM pg_indexes
WHERE schemaname = 'public'
  AND tablename IN ('tlc_developers', 'tlc_projects')
  AND indexname IN (
    'idx_tlc_developers_canonical_slug_unique',
    'idx_tlc_developers_archive_status',
    'idx_tlc_projects_pincode',
    'idx_tlc_projects_developer_name'
  )
ORDER BY tablename, indexname;
