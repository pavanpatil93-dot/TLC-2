-- TLC-SHORTS-001 Durable PostgreSQL Persistence Schema (Supabase Project: cphnghmxnylcmpusmnvl)
-- Additive migration only. Zero existing inventory/CRM tables modified.
-- All tables enable Row-Level Security and revoke direct PostgREST browser roles (PUBLIC, anon, authenticated).
--
-- Rollback:
--   DROP TABLE IF EXISTS public.tlc_shorts_p5_library;
--   DROP TABLE IF EXISTS public.tlc_shorts_p3_visit_audit;
--   DROP TABLE IF EXISTS public.tlc_shorts_p3_visit;
--   DROP TABLE IF EXISTS public.tlc_shorts_p1_audit;
--   DROP TABLE IF EXISTS public.tlc_shorts_p1_evidence;
--   DROP TABLE IF EXISTS public.tlc_shorts_p1_video;

BEGIN;

CREATE TABLE IF NOT EXISTS public.tlc_shorts_p1_video (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL CHECK (provider IN ('youtube', 'instagram', 'facebook')),
  content_id TEXT NOT NULL,
  version INTEGER NOT NULL CHECK (version > 0),
  record JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT tlc_shorts_p1_identity_unique UNIQUE (provider, content_id),
  CHECK (
    (
      record->>'id' = id
      AND record->>'provider' = provider
      AND record->>'contentId' = content_id
      AND (record->>'version')::integer = version
    ) IS TRUE
  )
);

CREATE INDEX IF NOT EXISTS idx_tlc_shorts_p1_video_published
  ON public.tlc_shorts_p1_video ((id COLLATE "C"))
  WHERE record->>'reviewStatus' = 'Approved'
    AND record->>'publicationStatus' = 'Published';

CREATE TABLE IF NOT EXISTS public.tlc_shorts_p1_evidence (
  kind TEXT NOT NULL CHECK (kind IN ('principal', 'entity', 'rights')),
  evidence_key TEXT NOT NULL,
  version INTEGER NOT NULL CHECK (version > 0),
  payload JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (kind, evidence_key)
);

CREATE TABLE IF NOT EXISTS public.tlc_shorts_p1_audit (
  video_id TEXT NOT NULL REFERENCES public.tlc_shorts_p1_video(id),
  version INTEGER NOT NULL CHECK (version > 0),
  actor_id TEXT NOT NULL,
  action TEXT NOT NULL,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (video_id, version)
);

CREATE TABLE IF NOT EXISTS public.tlc_shorts_p3_visit (
  requester_id TEXT NOT NULL,
  request_key TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  receipt_id TEXT NOT NULL UNIQUE,
  plan JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (requester_id, request_key),
  UNIQUE (receipt_id, requester_id),
  CHECK (
    (
      plan->>'requestKey' = request_key
      AND plan->>'source' = 'TLC_SHORTS'
      AND plan->>'contactConsent' = 'true'
    ) IS TRUE
  )
);

CREATE TABLE IF NOT EXISTS public.tlc_shorts_p3_visit_audit (
  receipt_id TEXT PRIMARY KEY,
  requester_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action = 'site-visit-accepted'),
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (receipt_id, requester_id) REFERENCES public.tlc_shorts_p3_visit(receipt_id, requester_id)
);

CREATE TABLE IF NOT EXISTS public.tlc_shorts_p5_library (
  account_id TEXT PRIMARY KEY CHECK (account_id ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$'),
  revision BIGINT NOT NULL CHECK (revision > 0 AND revision < 9007199254740991),
  state JSONB NOT NULL,
  CHECK (
    (
      jsonb_typeof(state) = 'object'
      AND (state->>'revision')::bigint = revision
      AND jsonb_typeof(state->'savedIds') = 'array'
      AND jsonb_array_length(state->'savedIds') <= 100
      AND jsonb_typeof(state->'preferences') = 'object'
      AND jsonb_typeof(state->'preferences'->'enabled') = 'boolean'
      AND jsonb_typeof(state->'preferences'->'categories') = 'array'
      AND jsonb_array_length(state->'preferences'->'categories') <= 6
      AND (
        (state->'preferences'->>'enabled') = 'true'
        OR (
          state->'preferences'->'categories' = '[]'::jsonb
          AND state->'preferences'->'consentRevision' = 'null'::jsonb
        )
      )
    ) IS TRUE
  )
);

ALTER TABLE public.tlc_shorts_p1_video ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tlc_shorts_p1_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tlc_shorts_p1_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tlc_shorts_p3_visit ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tlc_shorts_p3_visit_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tlc_shorts_p5_library ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.tlc_shorts_p1_video FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.tlc_shorts_p1_evidence FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.tlc_shorts_p1_audit FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.tlc_shorts_p3_visit FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.tlc_shorts_p3_visit_audit FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.tlc_shorts_p5_library FROM PUBLIC, anon, authenticated;

COMMIT;
