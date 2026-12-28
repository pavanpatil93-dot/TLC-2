-- Additive Migration #20: Pune & Maharashtra Real Estate + Infrastructure News Articles
-- Public SELECT restricted to status = 'published'; all writes restricted to server/service role.

CREATE TABLE IF NOT EXISTS public.tlc_news_articles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  summary_hook TEXT NOT NULL,
  key_points JSONB NOT NULL DEFAULT '[]'::jsonb,
  real_estate_impact JSONB NOT NULL DEFAULT '[]'::jsonb,
  micro_markets TEXT[] NOT NULL DEFAULT '{}'::text[],
  category TEXT NOT NULL CHECK (category IN ('Infrastructure', 'Commercial', 'Policy & RERA', 'Market Pulse')),
  cover_image_url TEXT,
  source_name TEXT NOT NULL,
  source_url TEXT UNIQUE NOT NULL,
  published_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('draft', 'published', 'archived')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tlc_news_articles_status_published
  ON public.tlc_news_articles (status, published_at DESC);

CREATE INDEX IF NOT EXISTS idx_tlc_news_articles_source_url
  ON public.tlc_news_articles (source_url);

ALTER TABLE public.tlc_news_articles ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.tlc_news_articles FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.tlc_news_articles TO anon, authenticated;

DROP POLICY IF EXISTS tlc_news_articles_public_read ON public.tlc_news_articles;
CREATE POLICY tlc_news_articles_public_read
  ON public.tlc_news_articles
  FOR SELECT
  USING (status = 'published');
