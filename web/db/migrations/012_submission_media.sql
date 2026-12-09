INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'tlc-submission-media', 'tlc-submission-media', false, 52428800,
  ARRAY['image/jpeg','image/png','image/webp','image/heic','video/mp4','video/quicktime','application/pdf']
)
ON CONFLICT (id) DO UPDATE
SET public = false, file_size_limit = EXCLUDED.file_size_limit, allowed_mime_types = EXCLUDED.allowed_mime_types;
