CREATE OR REPLACE FUNCTION public.garage_dashboard() RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE today date := (now() AT TIME ZONE 'Europe/Lisbon')::date; result jsonb;
BEGIN
IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admin access required' USING ERRCODE='42501'; END IF;
SELECT jsonb_build_object(
'completed', (SELECT count(*) FROM service_records WHERE work_status='completed' AND service_date BETWEEN today-29 AND today),
'previous_completed', (SELECT count(*) FROM service_records WHERE work_status='completed' AND service_date BETWEEN today-59 AND today-30),
'new_clients', (SELECT count(*) FROM profiles WHERE created_at >= ((today-29)::timestamp AT TIME ZONE 'Europe/Lisbon')),
'previous_clients', (SELECT count(*) FROM profiles WHERE created_at >= ((today-59)::timestamp AT TIME ZONE 'Europe/Lisbon') AND created_at < ((today-29)::timestamp AT TIME ZONE 'Europe/Lisbon')),
'total_clients', (SELECT count(*) FROM profiles),
'pending', (SELECT count(*) FROM service_records WHERE work_status='pending'),
'overdue', (SELECT count(*) FROM service_records WHERE work_status='pending' AND service_date < today),
'paid_cents', (SELECT coalesce(sum(amount_cents),0) FROM payments WHERE status='paid' AND environment='production' AND paid_at >= ((today-29)::timestamp AT TIME ZONE 'Europe/Lisbon')),
'unpaid_invoices', (SELECT count(*) FROM payments WHERE kind='invoice' AND status NOT IN ('paid','failed') AND environment IS DISTINCT FROM 'sandbox'),
'unpaid_cents', (SELECT coalesce(sum(amount_cents),0) FROM payments WHERE kind='invoice' AND status NOT IN ('paid','failed') AND environment IS DISTINCT FROM 'sandbox'),
'undelivered', (SELECT count(*) FROM payments WHERE kind='invoice' AND delivered_via IS NULL AND environment IS DISTINCT FROM 'sandbox'),
'top_services', (SELECT coalesce(jsonb_agg(t),'[]') FROM (SELECT service,count(*) AS count FROM service_records WHERE work_status='completed' AND service_date BETWEEN today-29 AND today GROUP BY service ORDER BY count(*) DESC, service LIMIT 5) t),
'months', (SELECT jsonb_agg(t ORDER BY t.month) FROM (SELECT to_char(m,'YYYY-MM') AS month, (SELECT count(*) FROM service_records WHERE work_status='completed' AND service_date >= m::date AND service_date < (m+interval '1 month')::date AND service_date <= today) AS completed, (SELECT count(*) FROM profiles WHERE created_at >= (m AT TIME ZONE 'Europe/Lisbon') AND created_at < ((m+interval '1 month') AT TIME ZONE 'Europe/Lisbon')) AS clients FROM generate_series(date_trunc('month', today::timestamp)-interval '5 months', date_trunc('month', today::timestamp), interval '1 month') m) t),
'pending_work', (SELECT coalesce(jsonb_agg(t),'[]') FROM (SELECT r.id,r.customer_id,r.service,r.car,r.plate,r.service_date,coalesce(p.full_name,p.email,'Cliente') AS customer FROM service_records r JOIN profiles p ON p.id=r.customer_id WHERE r.work_status='pending' ORDER BY r.service_date,r.id LIMIT 5) t)
) INTO result; RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.garage_dashboard() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.garage_dashboard() TO authenticated;
CREATE INDEX IF NOT EXISTS service_records_work_date_idx ON public.service_records(work_status, service_date);
CREATE INDEX IF NOT EXISTS profiles_created_idx ON public.profiles(created_at);
CREATE INDEX IF NOT EXISTS payments_paid_environment_idx ON public.payments(environment,status,paid_at);