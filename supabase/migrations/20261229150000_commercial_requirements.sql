-- Additive Migration #23: Anonymous Reverse Requirement Live Board (Commercial Requirement Exchange)
CREATE TABLE IF NOT EXISTS public.commercial_requirements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  req_code TEXT NOT NULL UNIQUE,
  transaction_type TEXT NOT NULL CHECK (transaction_type IN ('Lease', 'Sale', 'Pre-Leased')),
  property_type TEXT NOT NULL CHECK (property_type IN ('Office', 'Shop', 'Showroom', 'Warehouse', 'Industrial')),
  micro_markets TEXT[] NOT NULL DEFAULT '{}',
  carpet_area_band TEXT NOT NULL,
  furnishing TEXT,
  workstations_cabins TEXT,
  budget_range_inr TEXT NOT NULL,
  move_in_timeline TEXT NOT NULL,
  public_notes TEXT,
  status TEXT NOT NULL DEFAULT 'pending_review' CHECK (status IN ('pending_review', 'active', 'closed')),
  -- Vault-private corporate client details (NEVER exposed on public API/SSR)
  client_name TEXT,
  company_name TEXT,
  client_phone TEXT,
  client_email TEXT,
  created_by TEXT,
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.requirement_pitches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  requirement_id UUID NOT NULL REFERENCES public.commercial_requirements(id) ON DELETE CASCADE,
  req_code TEXT NOT NULL,
  submitter_name TEXT NOT NULL,
  submitter_phone TEXT NOT NULL,
  submitter_role TEXT NOT NULL CHECK (submitter_role IN ('Owner', 'Authorized Broker', 'Developer Rep')),
  project_name TEXT NOT NULL,
  micro_market TEXT NOT NULL,
  carpet_area_sqft TEXT,
  asking_price_or_rent TEXT,
  existing_listing_id TEXT,
  availability_note TEXT,
  submitted_by_user_id TEXT,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'reviewed', 'shortlisted', 'dismissed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_commercial_requirements_status
  ON public.commercial_requirements (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_requirement_pitches_requirement_id
  ON public.requirement_pitches (requirement_id, created_at DESC);

ALTER TABLE public.commercial_requirements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.requirement_pitches ENABLE ROW LEVEL SECURITY;
