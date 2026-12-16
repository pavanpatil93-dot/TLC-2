-- DEV08: reviewed but NOT applied by Cycle 01.
-- Apply only in isolated disposable DB first; no public/anon access.
BEGIN;
CREATE TABLE IF NOT EXISTS tlc_project_brochures (
  project_id text PRIMARY KEY,
  object_key text NOT NULL,
  sha256 text NOT NULL CHECK (sha256 ~ '^[a-f0-9]{64}$'),
  enabled boolean NOT NULL DEFAULT false,
  reviewed_by text NOT NULL,
  reviewed_at timestamptz NOT NULL DEFAULT now(),
  CHECK (object_key = project_id || '/' || sha256 || '.pdf')
);
CREATE TABLE IF NOT EXISTS tlc_brochure_enquiry_receipts (
  enquiry_id text PRIMARY KEY REFERENCES tlc_enquiries(id),
  project_id text NOT NULL,
  requester_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tlc_brochure_receipts_lookup ON tlc_brochure_enquiry_receipts(project_id,requester_id,created_at DESC);
CREATE TABLE IF NOT EXISTS tlc_brochure_download_events (
  event_id uuid PRIMARY KEY,
  enquiry_id text NOT NULL REFERENCES tlc_brochure_enquiry_receipts(enquiry_id),
  project_id text NOT NULL,
  requester_id text NOT NULL,
  sha256 text NOT NULL,
  authorized_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS tlc_brochure_outbox (
  enquiry_id text NOT NULL REFERENCES tlc_brochure_enquiry_receipts(enquiry_id),
  destination text NOT NULL CHECK(destination IN ('commercial_crm_sheet','admin_email','admin_whatsapp')),
  state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','delivered')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(enquiry_id,destination)
);
-- Also upgrades an existing Cycle 01 disposable schema.
ALTER TABLE tlc_brochure_outbox ADD COLUMN IF NOT EXISTS attempted_at timestamptz;
ALTER TABLE tlc_brochure_outbox ADD COLUMN IF NOT EXISTS delivered_at timestamptz;
ALTER TABLE tlc_brochure_outbox ADD COLUMN IF NOT EXISTS last_result text;
ALTER TABLE tlc_project_brochures ENABLE ROW LEVEL SECURITY;
ALTER TABLE tlc_brochure_enquiry_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE tlc_brochure_download_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE tlc_brochure_outbox ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON tlc_project_brochures,tlc_brochure_enquiry_receipts,tlc_brochure_download_events,tlc_brochure_outbox FROM anon,authenticated;
COMMIT;
