DROP POLICY IF EXISTS "Public can read settings" ON public.site_settings;
CREATE POLICY "Public can read settings"
  ON public.site_settings
  FOR SELECT
  TO anon, authenticated
  USING (id = 1);

DROP POLICY IF EXISTS "Public can view unit photos" ON storage.objects;
CREATE POLICY "Admins can read unit photos"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'unit-photos'
    AND (SELECT public.has_role((SELECT auth.uid()), 'admin'::app_role))
  );