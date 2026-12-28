-- Stateful session table for the interactive WhatsApp property intake chatbot (+91 9766080099).
-- Strictly server/service-role only (no anon/public reads or writes).

CREATE TABLE IF NOT EXISTS public.tlc_whatsapp_intake_sessions (
  sender_phone TEXT PRIMARY KEY,
  state TEXT NOT NULL DEFAULT 'IDLE' CHECK (
    state IN ('IDLE', 'AWAITING_MATERIAL', 'AWAITING_SLOT', 'AWAITING_CONFIRM', 'CANCELLED', 'COMPLETED')
  ),
  current_slot TEXT,
  push_name TEXT,
  is_staff BOOLEAN NOT NULL DEFAULT FALSE,
  buffer_messages JSONB NOT NULL DEFAULT '[]'::jsonb,
  extracted_payload JSONB,
  media_paths JSONB NOT NULL DEFAULT '[]'::jsonb,
  matched_project_id TEXT,
  candidate_project_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  selected_unit_index INTEGER NOT NULL DEFAULT 0,
  contact_phone TEXT,
  contact_name TEXT,
  source_role TEXT,
  duplicate_warnings JSONB NOT NULL DEFAULT '[]'::jsonb,
  processed_message_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  last_activity_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tlc_wa_intake_sessions_active
  ON public.tlc_whatsapp_intake_sessions (state, last_activity_at DESC);

ALTER TABLE public.tlc_whatsapp_intake_sessions ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.tlc_whatsapp_intake_sessions FROM anon, authenticated;
