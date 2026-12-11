-- Public listing photos are served from Supabase Storage. Uploads remain
-- authenticated by the application and use a server-only service key.
INSERT INTO storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
VALUES (
  'kosalisa-uploads',
  'kosalisa-uploads',
  true,
  3500000,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;
