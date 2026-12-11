ALTER TABLE public.service_packages ADD COLUMN sku text;
UPDATE public.service_packages p SET sku = 'SRV-' || lpad(r.n::text, 3, '0')
FROM (SELECT id, row_number() OVER (ORDER BY sort_order, created_at) AS n FROM public.service_packages) r WHERE r.id = p.id;
CREATE UNIQUE INDEX service_packages_sku_key ON public.service_packages (upper(sku));
ALTER TABLE public.service_records ADD COLUMN sku text;