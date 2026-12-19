ALTER TABLE public.payments
  ADD COLUMN calendar_event_id text,
  ADD COLUMN booking_date date;

COMMENT ON COLUMN public.payments.calendar_event_id IS 'Google Calendar event created for this booking payment';
COMMENT ON COLUMN public.payments.booking_date IS 'Booked service or rental date, used for automatic history entries';

CREATE INDEX payments_calendar_event_id_idx ON public.payments (calendar_event_id) WHERE calendar_event_id IS NOT NULL;

ALTER TABLE public.service_records
  ADD COLUMN payment_id uuid REFERENCES public.payments(id) ON DELETE SET NULL;

COMMENT ON COLUMN public.service_records.payment_id IS 'Online payment that automatically created this service-history entry';

CREATE UNIQUE INDEX service_records_payment_id_unique_idx ON public.service_records (payment_id) WHERE payment_id IS NOT NULL;