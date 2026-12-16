-- صف‌یار اندیشا | پایگاه داده نسخه ۱
-- این اسکریپت را در Supabase > SQL Editor اجرا کنید.
-- از کلید service_role در مرورگر استفاده نکنید.

create extension if not exists pgcrypto;

create table if not exists public.businesses (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 2 and 80),
  slug text not null unique,
  category text not null check (category in ('beauty','auto','consulting','services')),
  city text,
  description text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.services (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null check (char_length(name) between 2 and 80),
  duration_minutes integer not null check (duration_minutes between 5 and 480),
  price_toman bigint not null default 0 check (price_toman >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.bookings (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  service_id uuid not null references public.services(id) on delete restrict,
  customer_id uuid not null references auth.users(id) on delete cascade,
  customer_name text not null check (char_length(customer_name) between 2 and 80),
  customer_phone text,
  starts_at timestamptz not null,
  duration_minutes integer not null check (duration_minutes between 5 and 480),
  status text not null default 'waiting' check (status in ('waiting','serving','done','cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint booking_service_matches_business check (service_id is not null)
);

create index if not exists businesses_owner_idx on public.businesses(owner_id);
create index if not exists services_business_idx on public.services(business_id);
create index if not exists bookings_business_start_idx on public.bookings(business_id, starts_at);
create index if not exists bookings_customer_idx on public.bookings(customer_id);

-- جلوگیری از ثبت دو نوبت با زمان شروع دقیقاً یکسان برای یک کسب‌وکار.
create unique index if not exists bookings_no_same_start
on public.bookings(business_id, starts_at)
where status <> 'cancelled';

alter table public.businesses enable row level security;
alter table public.services enable row level security;
alter table public.bookings enable row level security;

-- کسب‌وکار فعال برای کاربران واردشده قابل مشاهده است؛ فقط مالک می‌تواند تغییر دهد.
drop policy if exists "businesses_select_active_or_owner" on public.businesses;
create policy "businesses_select_active_or_owner" on public.businesses
for select to authenticated
using (is_active = true or owner_id = auth.uid());

drop policy if exists "businesses_insert_owner" on public.businesses;
create policy "businesses_insert_owner" on public.businesses
for insert to authenticated
with check (owner_id = auth.uid());

drop policy if exists "businesses_update_owner" on public.businesses;
create policy "businesses_update_owner" on public.businesses
for update to authenticated
using (owner_id = auth.uid())
with check (owner_id = auth.uid());

drop policy if exists "businesses_delete_owner" on public.businesses;
create policy "businesses_delete_owner" on public.businesses
for delete to authenticated
using (owner_id = auth.uid());

-- خدمات فعال قابل مشاهده‌اند؛ نوشتن فقط برای مالک کسب‌وکار است.
drop policy if exists "services_select_active_or_owner" on public.services;
create policy "services_select_active_or_owner" on public.services
for select to authenticated
using (
  is_active = true or exists (
    select 1 from public.businesses b
    where b.id = business_id and b.owner_id = auth.uid()
  )
);

drop policy if exists "services_insert_owner" on public.services;
create policy "services_insert_owner" on public.services
for insert to authenticated
with check (exists (
  select 1 from public.businesses b
  where b.id = business_id and b.owner_id = auth.uid()
));

drop policy if exists "services_update_owner" on public.services;
create policy "services_update_owner" on public.services
for update to authenticated
using (exists (
  select 1 from public.businesses b
  where b.id = business_id and b.owner_id = auth.uid()
))
with check (exists (
  select 1 from public.businesses b
  where b.id = business_id and b.owner_id = auth.uid()
));

drop policy if exists "services_delete_owner" on public.services;
create policy "services_delete_owner" on public.services
for delete to authenticated
using (exists (
  select 1 from public.businesses b
  where b.id = business_id and b.owner_id = auth.uid()
));

-- هر کاربر فقط نوبت‌های خودش را می‌بیند؛ مالک کسب‌وکار همه نوبت‌های همان کسب‌وکار را مدیریت می‌کند.
drop policy if exists "bookings_select_customer_or_owner" on public.bookings;
create policy "bookings_select_customer_or_owner" on public.bookings
for select to authenticated
using (
  customer_id = auth.uid()
  or exists (select 1 from public.businesses b where b.id = business_id and b.owner_id = auth.uid())
);

drop policy if exists "bookings_insert_customer" on public.bookings;
create policy "bookings_insert_customer" on public.bookings
for insert to authenticated
with check (
  customer_id = auth.uid()
  and exists (
    select 1 from public.businesses b
    join public.services s on s.business_id = b.id
    where b.id = business_id and b.is_active = true
      and s.id = service_id and s.is_active = true
  )
);

drop policy if exists "bookings_update_owner" on public.bookings;
create policy "bookings_update_owner" on public.bookings
for update to authenticated
using (exists (
  select 1 from public.businesses b
  where b.id = business_id and b.owner_id = auth.uid()
))
with check (exists (
  select 1 from public.businesses b
  where b.id = business_id and b.owner_id = auth.uid()
));

drop policy if exists "bookings_cancel_customer" on public.bookings;
create policy "bookings_cancel_customer" on public.bookings
for update to authenticated
using (customer_id = auth.uid() and status in ('waiting'))
with check (customer_id = auth.uid() and status = 'cancelled');

-- به‌روزرسانی خودکار updated_at
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists businesses_updated_at on public.businesses;
create trigger businesses_updated_at before update on public.businesses
for each row execute function public.set_updated_at();

drop trigger if exists bookings_updated_at on public.bookings;
create trigger bookings_updated_at before update on public.bookings
for each row execute function public.set_updated_at();
