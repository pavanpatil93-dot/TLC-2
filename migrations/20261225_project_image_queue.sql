-- Additive migration for automated Wikimedia Commons project image discovery queue & review assets
CREATE TABLE IF NOT EXISTS public.project_image_queue (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id text NOT NULL UNIQUE,
  project_name text NOT NULL DEFAULT '',
  locality text NOT NULL DEFAULT '',
  priority integer NOT NULL DEFAULT 100,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'processing', 'needs_review', 'approved', 'rejected', 'failed')),
  attempts integer NOT NULL DEFAULT 0,
  retry_after timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_project_image_queue_claim
  ON public.project_image_queue (status, priority, retry_after, updated_at);

CREATE TABLE IF NOT EXISTS public.project_media_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id text NOT NULL,
  source_url text NOT NULL,
  source_provider text NOT NULL DEFAULT 'wikimedia_commons',
  license text NOT NULL DEFAULT '',
  title text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'needs_review'
    CHECK (status IN ('needs_review', 'approved', 'rejected')),
  is_cover boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  reviewed_by text,
  UNIQUE (project_id, source_url)
);

CREATE INDEX IF NOT EXISTS idx_project_media_assets_project_status
  ON public.project_media_assets (project_id, status, created_at DESC);

CREATE OR REPLACE FUNCTION public.claim_image_discovery_batch(p_batch_size int DEFAULT 10)
RETURNS SETOF public.project_image_queue
LANGUAGE plpgsql
AS $$
DECLARE
  v_limit int := LEAST(GREATEST(COALESCE(p_batch_size, 10), 1), 25);
BEGIN
  RETURN QUERY
  WITH picked AS (
    SELECT q.id
    FROM public.project_image_queue q
    WHERE q.status IN ('pending', 'failed')
      AND (q.retry_after IS NULL OR q.retry_after <= now())
    ORDER BY q.priority ASC, q.updated_at ASC
    LIMIT v_limit
    FOR UPDATE SKIP LOCKED
  )
  UPDATE public.project_image_queue q
  SET status = 'processing',
      attempts = q.attempts + 1,
      updated_at = now()
  FROM picked
  WHERE q.id = picked.id
  RETURNING q.*;
END;
$$;
