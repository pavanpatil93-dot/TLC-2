-- Idempotent migration for project brochure WebP preview pages and private PDF path
CREATE TABLE IF NOT EXISTS public.project_brochure_pages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id text NOT NULL,
  page_number integer NOT NULL CHECK (page_number >= 1 AND page_number <= 15),
  image_url text NOT NULL,
  private_pdf_path text NOT NULL DEFAULT '',
  page_count integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (project_id, page_number)
);

CREATE INDEX IF NOT EXISTS idx_project_brochure_pages_project
  ON public.project_brochure_pages (project_id, page_number ASC);
