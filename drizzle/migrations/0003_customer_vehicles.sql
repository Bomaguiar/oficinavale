CREATE TABLE public.customer_vehicles (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 customer_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 name text NOT NULL,
 plate text NOT NULL DEFAULT '',
 vehicle_key text GENERATED ALWAYS AS (CASE WHEN plate <> '' THEN 'plate:' || upper(regexp_replace(plate, '[^a-zA-Z0-9]', '', 'g')) ELSE 'name:' || lower(btrim(name)) END) STORED,
 created_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT customer_vehicles_name_valid CHECK (char_length(btrim(name)) BETWEEN 1 AND 120),
 CONSTRAINT customer_vehicles_plate_valid CHECK (char_length(plate) <= 30),
 CONSTRAINT customer_vehicles_unique UNIQUE(customer_id, vehicle_key)
);
CREATE INDEX customer_vehicles_customer_created_idx ON public.customer_vehicles(customer_id, created_at DESC, id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.customer_vehicles TO authenticated;
GRANT ALL ON public.customer_vehicles TO service_role;
ALTER TABLE public.customer_vehicles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "View customer vehicles" ON public.customer_vehicles FOR SELECT TO authenticated USING (customer_id = (SELECT auth.uid()) OR (SELECT public.has_role((SELECT auth.uid()), 'admin')));
CREATE POLICY "Add customer vehicles" ON public.customer_vehicles FOR INSERT TO authenticated WITH CHECK (customer_id = (SELECT auth.uid()) OR (SELECT public.has_role((SELECT auth.uid()), 'admin')));
CREATE POLICY "Edit customer vehicles" ON public.customer_vehicles FOR UPDATE TO authenticated USING (customer_id = (SELECT auth.uid()) OR (SELECT public.has_role((SELECT auth.uid()), 'admin'))) WITH CHECK (customer_id = (SELECT auth.uid()) OR (SELECT public.has_role((SELECT auth.uid()), 'admin')));
CREATE POLICY "Delete customer vehicles" ON public.customer_vehicles FOR DELETE TO authenticated USING (customer_id = (SELECT auth.uid()) OR (SELECT public.has_role((SELECT auth.uid()), 'admin')));