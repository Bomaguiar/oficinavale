create type public.app_role as enum ('admin', 'user');

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade not null,
  role public.app_role not null,
  unique (user_id, role)
);
grant select on public.user_roles to authenticated;
grant all on public.user_roles to service_role;
alter table public.user_roles enable row level security;

create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean language sql stable security definer set search_path = public
as $$ select exists (select 1 from public.user_roles where user_id = _user_id and role = _role) $$;
revoke execute on function public.has_role(uuid, public.app_role) from public, anon;
grant execute on function public.has_role(uuid, public.app_role) to authenticated, service_role;

create policy "Read own roles" on public.user_roles for select to authenticated
using (user_id = (select auth.uid()) or (select public.has_role((select auth.uid()), 'admin')));

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  phone text,
  email text,
  created_at timestamptz not null default now()
);
grant select, update on public.profiles to authenticated;
grant all on public.profiles to service_role;
alter table public.profiles enable row level security;
create policy "View profiles" on public.profiles for select to authenticated
using (id = (select auth.uid()) or (select public.has_role((select auth.uid()), 'admin')));
create policy "Update profiles" on public.profiles for update to authenticated
using (id = (select auth.uid()) or (select public.has_role((select auth.uid()), 'admin')));

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, phone, email)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name'), new.raw_user_meta_data->>'phone', new.email);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

create table public.service_packages (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  price_label text not null default '',
  note text,
  sort_order int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
grant select on public.service_packages to anon, authenticated;
grant insert, update, delete on public.service_packages to authenticated;
grant all on public.service_packages to service_role;
alter table public.service_packages enable row level security;
create policy "Public read packages" on public.service_packages for select to anon using (active);
create policy "Auth read packages" on public.service_packages for select to authenticated
using (active or (select public.has_role((select auth.uid()), 'admin')));
create policy "Admin insert packages" on public.service_packages for insert to authenticated
with check ((select public.has_role((select auth.uid()), 'admin')));
create policy "Admin update packages" on public.service_packages for update to authenticated
using ((select public.has_role((select auth.uid()), 'admin')));
create policy "Admin delete packages" on public.service_packages for delete to authenticated
using ((select public.has_role((select auth.uid()), 'admin')));

insert into public.service_packages (name, price_label, note, sort_order) values
('Manutenção e Revisões','desde 189,90 €','Óleo motor, filtro de óleo, filtro de ar + check-up oferta',1),
('Travões','desde 99,90 €','Troca de pastilhas de travão',2),
('Distribuição','desde 349,90 €',null,3),
('Embreagem','desde 349,90 €',null,4),
('Diagnóstico Eletrónico','49,20 €','Gratuito se outra reparação for efetuada',5),
('Restauro de Faróis','61,50 €','Preço por par',6),
('Serviço Inspeção','123,00 €',null,7),
('Outro','',null,8);

create table public.van_rates (
  tier text primary key,
  rate_weekday numeric not null,
  rate_weekend numeric not null,
  deposit numeric not null,
  updated_at timestamptz not null default now()
);
grant select on public.van_rates to anon, authenticated;
grant update on public.van_rates to authenticated;
grant all on public.van_rates to service_role;
alter table public.van_rates enable row level security;
create policy "Read van rates" on public.van_rates for select to anon, authenticated using (true);
create policy "Admin update van rates" on public.van_rates for update to authenticated
using ((select public.has_role((select auth.uid()), 'admin')));
insert into public.van_rates values ('premium',15,15,300,now()),('economica',10,12.5,200,now());

create table public.service_records (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.profiles(id) on delete cascade,
  car text not null,
  plate text,
  service text not null,
  service_date date not null default current_date,
  price numeric,
  notes text,
  created_at timestamptz not null default now()
);
create index service_records_customer_idx on public.service_records (customer_id, service_date desc);
grant select, insert, update, delete on public.service_records to authenticated;
grant all on public.service_records to service_role;
alter table public.service_records enable row level security;
create policy "View records" on public.service_records for select to authenticated
using (customer_id = (select auth.uid()) or (select public.has_role((select auth.uid()), 'admin')));
create policy "Admin insert records" on public.service_records for insert to authenticated
with check ((select public.has_role((select auth.uid()), 'admin')));
create policy "Admin update records" on public.service_records for update to authenticated
using ((select public.has_role((select auth.uid()), 'admin')));
create policy "Admin delete records" on public.service_records for delete to authenticated
using ((select public.has_role((select auth.uid()), 'admin')));