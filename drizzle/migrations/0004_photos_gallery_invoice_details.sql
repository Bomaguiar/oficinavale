ALTER TABLE public.service_records ADD COLUMN photos text[] NOT NULL DEFAULT '{}';

CREATE SEQUENCE public.payments_invoice_number_seq;
GRANT USAGE ON SEQUENCE public.payments_invoice_number_seq TO authenticated, service_role;
ALTER TABLE public.payments
  ADD COLUMN invoice_number bigint DEFAULT nextval('public.payments_invoice_number_seq'),
  ADD COLUMN car text,
  ADD COLUMN plate text,
  ADD COLUMN delivered_via text CHECK (delivered_via IN ('mao','digital')),
  ADD COLUMN delivered_at timestamptz;
ALTER SEQUENCE public.payments_invoice_number_seq OWNED BY public.payments.invoice_number;
CREATE UNIQUE INDEX payments_invoice_number_idx ON public.payments (invoice_number);

CREATE TABLE public.gallery_photos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  path text NOT NULL,
  link text,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.gallery_photos TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.gallery_photos TO authenticated;
GRANT ALL ON public.gallery_photos TO service_role;
ALTER TABLE public.gallery_photos ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Read gallery" ON public.gallery_photos FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Admin insert gallery" ON public.gallery_photos FOR INSERT TO authenticated WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)));
CREATE POLICY "Admin update gallery" ON public.gallery_photos FOR UPDATE TO authenticated USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)));
CREATE POLICY "Admin delete gallery" ON public.gallery_photos FOR DELETE TO authenticated USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)));

CREATE POLICY "Read gallery files" ON storage.objects FOR SELECT TO anon, authenticated USING (bucket_id = 'gallery');
CREATE POLICY "Admin upload gallery files" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'gallery' AND (SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)));
CREATE POLICY "Admin delete gallery files" ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'gallery' AND (SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)));

CREATE POLICY "Read service photos" ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'service-photos' AND ((storage.foldername(name))[1] = (SELECT auth.uid())::text OR (SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role))));
CREATE POLICY "Admin upload service photos" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'service-photos' AND (SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)));
CREATE POLICY "Admin delete service photos" ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'service-photos' AND (SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)));