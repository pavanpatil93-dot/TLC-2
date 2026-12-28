-- Additive Migration #21: Unit-Wise Project Master (public.tlc_project_unit_master)
-- Enables structured unit/floor availability inside each Pune commercial project
-- while keeping unit_number, owner_name, and owner_phone strictly vault-private.

CREATE TABLE IF NOT EXISTS public.tlc_project_unit_master (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id TEXT NOT NULL REFERENCES public.tlc_projects(id) ON DELETE CASCADE,
  wing TEXT,
  floor_label TEXT,
  unit_number TEXT,
  asset_type TEXT NOT NULL CHECK (asset_type IN ('office', 'retail', 'showroom', 'warehouse')),
  transaction_type TEXT NOT NULL CHECK (transaction_type IN ('lease', 'sale', 'pre_leased')),
  carpet_area_sqft NUMERIC,
  built_up_area_sqft NUMERIC,
  asking_rent_psf NUMERIC,
  asking_sale_psf NUMERIC,
  furnishing TEXT,
  availability_status TEXT NOT NULL DEFAULT 'available' CHECK (
    availability_status IN ('available', 'under_offer', 'leased', 'sold', 'archived')
  ),
  owner_name TEXT,
  owner_phone TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tlc_project_unit_master_proj_status
  ON public.tlc_project_unit_master (project_id, availability_status);

ALTER TABLE public.tlc_project_unit_master ENABLE ROW LEVEL SECURITY;

-- Restrict direct table access from anon/authenticated; public reads go exclusively
-- through the vault-sanitized Express API (/api/projects/:projectId/units).
REVOKE ALL ON TABLE public.tlc_project_unit_master FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'tlc_project_unit_master'
      AND policyname = 'tlc_project_unit_master_service_role_all'
  ) THEN
    CREATE POLICY tlc_project_unit_master_service_role_all
      ON public.tlc_project_unit_master
      FOR ALL
      TO service_role
      USING (true)
      WITH CHECK (true);
  END IF;
END $$;
