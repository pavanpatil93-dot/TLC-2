-- Optional additive migration for automatic corporate lead capture (TLC-TAG-XXXX)
CREATE TABLE IF NOT EXISTS public.tlc_leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tlc_tag text NOT NULL UNIQUE,
  project_id text,
  project_name text NOT NULL DEFAULT '',
  micro_market text NOT NULL DEFAULT '',
  page_url text NOT NULL DEFAULT '',
  requirement_type text NOT NULL CHECK (requirement_type IN ('Lease', 'Buy', 'Pre-Leased')),
  carpet_area_band text NOT NULL,
  fit_out text NOT NULL CHECK (fit_out IN ('Bare Shell', 'Warm Shell', 'Furnished')),
  client_name text NOT NULL,
  phone text NOT NULL,
  intent text NOT NULL DEFAULT 'whatsapp_enquiry',
  status text NOT NULL DEFAULT 'New'
    CHECK (status IN ('New', 'Options Sent', 'Visit Done', 'Closed', 'Dropped')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tlc_leads_created
  ON public.tlc_leads (created_at DESC);
