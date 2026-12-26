-- Additive idempotent migration for WhatsApp Business Cloud API background intake queue.
-- Preserves all existing projects, properties, users, media, and CRM records.
-- Internal-only queue: RLS enabled with no anon/authenticated policies (service role only).

CREATE TABLE IF NOT EXISTS public.whatsapp_intake_queue (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wa_message_id TEXT UNIQUE NOT NULL,
  sender_phone TEXT,
  message_type TEXT NOT NULL CHECK (message_type IN ('text', 'image', 'document', 'unsupported')),
  raw_text TEXT,
  media_id TEXT,
  media_mime TEXT,
  media_sha256 TEXT,
  storage_path TEXT,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'processing', 'published', 'needs_review', 'failed')),
  linked_project_id TEXT,
  linked_unit_id TEXT,
  missing_fields JSONB NOT NULL DEFAULT '[]'::jsonb,
  discrepancy_notes JSONB NOT NULL DEFAULT '[]'::jsonb,
  contacts_vault JSONB NOT NULL DEFAULT '[]'::jsonb,
  parsed_payload JSONB,
  error_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_whatsapp_intake_queue_status_created
  ON public.whatsapp_intake_queue (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_whatsapp_intake_queue_media_sha256
  ON public.whatsapp_intake_queue (media_sha256)
  WHERE media_sha256 IS NOT NULL;

ALTER TABLE public.whatsapp_intake_queue ENABLE ROW LEVEL SECURITY;
