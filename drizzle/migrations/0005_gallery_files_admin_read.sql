DROP POLICY IF EXISTS "Read gallery files" ON storage.objects;
CREATE POLICY "Admin read gallery files" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'gallery' AND (SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)));