-- Additive Migration #22: Shareable Client Shortlist Links (Executive Comparison Pitch Pages)
CREATE TABLE IF NOT EXISTS public.client_shortlists (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  client_name TEXT NOT NULL,
  company_name TEXT,
  property_ids TEXT[] NOT NULL DEFAULT '{}',
  advisor_note TEXT,
  advisor_contact TEXT NOT NULL DEFAULT 'The Leasing Company, Pune',
  selected_property_ids TEXT[] NOT NULL DEFAULT '{}',
  created_by TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  view_count INTEGER NOT NULL DEFAULT 0,
  last_viewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_client_shortlists_slug
  ON public.client_shortlists (slug);

CREATE INDEX IF NOT EXISTS idx_client_shortlists_expires_at
  ON public.client_shortlists (expires_at);

ALTER TABLE public.client_shortlists ENABLE ROW LEVEL SECURITY;
