-- Additive idempotent migration for project-wise Residential Rental & Resale Exchange Aggregates
-- Strictly aggregated (zero individual public residential listings) with deny-by-default RLS.

CREATE TABLE IF NOT EXISTS public.tlc_residential_exchange_aggregates (
  id TEXT PRIMARY KEY,
  exchange_segment TEXT NOT NULL CHECK (
    exchange_segment IN ('Residential Rental Exchange', 'Residential Resale Exchange')
  ),
  project_id TEXT NOT NULL DEFAULT '',
  project_name TEXT NOT NULL,
  location TEXT NOT NULL DEFAULT 'Pune',
  configuration TEXT NOT NULL DEFAULT 'Unspecified',
  furnishing TEXT NOT NULL DEFAULT 'Unspecified',
  observation_count INTEGER NOT NULL DEFAULT 0,
  active_broker_count INTEGER NOT NULL DEFAULT 0,
  avg_area_sqft NUMERIC(12, 2),
  min_asking_inr NUMERIC(14, 2),
  median_asking_inr NUMERIC(14, 2),
  max_asking_inr NUMERIC(14, 2),
  last_observed_date TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Historical Asking Aggregate (Unverified - No Individual Listing)',
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tlc_resi_exchange_seg_loc
  ON public.tlc_residential_exchange_aggregates (exchange_segment, location, project_name);

ALTER TABLE public.tlc_residential_exchange_aggregates ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.tlc_residential_exchange_aggregates FROM PUBLIC, anon, authenticated;
