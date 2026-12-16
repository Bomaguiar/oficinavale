create table public.payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete set null,
  kind text not null check (kind in ('van_deposit','van_rental','service','invoice')),
  description text not null,
  amount_cents integer not null check (amount_cents >= 50),
  status text not null default 'pending' check (status in ('pending','paid','failed')),
  customer_name text,
  customer_email text,
  customer_phone text,
  stripe_session_id text,
  environment text,
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
create index payments_user_idx on public.payments (user_id, created_at desc);
create index payments_session_idx on public.payments (stripe_session_id);

grant select, insert, delete on public.payments to authenticated;
grant all on public.payments to service_role;

alter table public.payments enable row level security;

create policy "View payments" on public.payments for select to authenticated
  using (user_id = (select auth.uid()) or (select public.has_role((select auth.uid()), 'admin'::public.app_role)));
create policy "Admin insert invoices" on public.payments for insert to authenticated
  with check (kind = 'invoice' and status = 'pending' and stripe_session_id is null and paid_at is null
    and (select public.has_role((select auth.uid()), 'admin'::public.app_role)));
create policy "Admin delete payments" on public.payments for delete to authenticated
  using ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));