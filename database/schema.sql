-- ============================================================
-- صف‌یار اندیشا | schema.sql | نسخه ۳
-- این فایل برای دیتابیس تازه است.
-- برای دیتابیس فعلی (با ۱۲ سیاست موجود) از migration_001.sql استفاده کنید.
-- ============================================================

create extension if not exists pgcrypto;
create extension if not exists btree_gist;

-- ---------- کسب‌وکارها ----------
create table if not exists public.businesses (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 80),
  slug text not null unique,
  category text not null check (category in ('beauty','auto','consulting','services')),
  city text check (city is null or char_length(city) <= 60),
  description text check (description is null or char_length(description) <= 180),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- خدمات ----------
create table if not exists public.services (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 80),
  duration_minutes integer not null check (duration_minutes between 5 and 480),
  price_toman bigint not null default 0 check (price_toman >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- ---------- نوبت‌ها ----------
create table if not exists public.bookings (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  service_id uuid not null references public.services(id) on delete restrict,
  customer_id uuid not null references auth.users(id) on delete cascade,
  customer_name text not null check (char_length(btrim(customer_name)) between 2 and 80),
  customer_phone text check (customer_phone is null or char_length(customer_phone) <= 20),
  starts_at timestamptz not null,
  duration_minutes integer not null check (duration_minutes between 5 and 480),
  status text not null default 'waiting'
    check (status in ('waiting','serving','done','cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- ایندکس‌ها ----------
create index if not exists businesses_owner_idx on public.businesses(owner_id);
create index if not exists services_business_idx on public.services(business_id);
create index if not exists bookings_business_start_idx on public.bookings(business_id, starts_at);
create index if not exists bookings_customer_idx on public.bookings(customer_id);

-- ---------- جلوگیری قطعی از تداخل بازه‌ای ----------
-- ایندکس قدیمی فقط زمان شروع دقیقاً یکسان را می‌گرفت.
drop index if exists public.bookings_no_same_start;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'bookings_no_overlap'
      and conrelid = 'public.bookings'::regclass
  ) then
    begin
      alter table public.bookings
        add constraint bookings_no_overlap
        exclude using gist (
          business_id with =,
          tstzrange(
            starts_at,
            starts_at + make_interval(mins => duration_minutes),
            '[)'
          ) with &&
        )
        where (status <> 'cancelled');
    exception
      when exclusion_violation then
        raise notice
          'bookings_no_overlap اضافه نشد: نوبت‌های هم‌پوشان وجود دارند. ابتدا آن‌ها را پاک‌سازی کنید.';
      when others then
        raise;
    end;
  end if;
end $$;

-- ---------- فعال‌سازی RLS ----------
alter table public.businesses enable row level security;
alter table public.services enable row level security;
alter table public.bookings enable row level security;

-- ---------- سیاست‌های کسب‌وکار: فقط مالک ----------
drop policy if exists "businesses_select_active_or_owner" on public.businesses;
drop policy if exists "businesses_select_owner" on public.businesses;
drop policy if exists "businesses_insert_owner" on public.businesses;
drop policy if exists "businesses_update_owner" on public.businesses;
drop policy if exists "businesses_delete_owner" on public.businesses;

create policy "businesses_select_owner"
on public.businesses for select
to authenticated
using (owner_id = auth.uid());

create policy "businesses_insert_owner"
on public.businesses for insert
to authenticated
with check (owner_id = auth.uid());

create policy "businesses_update_owner"
on public.businesses for update
to authenticated
using (owner_id = auth.uid())
with check (owner_id = auth.uid());

create policy "businesses_delete_owner"
on public.businesses for delete
to authenticated
using (owner_id = auth.uid());

-- ---------- سیاست‌های خدمات: فقط مالک کسب‌وکار ----------
drop policy if exists "services_select_active_or_owner" on public.services;
drop policy if exists "services_select_owner" on public.services;
drop policy if exists "services_insert_owner" on public.services;
drop policy if exists "services_update_owner" on public.services;
drop policy if exists "services_delete_owner" on public.services;

create policy "services_select_owner"
on public.services for select
to authenticated
using (
  exists (
    select 1 from public.businesses b
    where b.id = business_id and b.owner_id = auth.uid()
  )
);

create policy "services_insert_owner"
on public.services for insert
to authenticated
with check (
  exists (
    select 1 from public.businesses b
    where b.id = business_id and b.owner_id = auth.uid()
  )
);

create policy "services_update_owner"
on public.services for update
to authenticated
using (
  exists (
    select 1 from public.businesses b
    where b.id = business_id and b.owner_id = auth.uid()
  )
)
with check (
  exists (
    select 1 from public.businesses b
    where b.id = business_id and b.owner_id = auth.uid()
  )
);

create policy "services_delete_owner"
on public.services for delete
to authenticated
using (
  exists (
    select 1 from public.businesses b
    where b.id = business_id and b.owner_id = auth.uid()
  )
);

-- ---------- سیاست‌های نوبت: فقط مالک کسب‌وکار ----------
drop policy if exists "bookings_select_customer_or_owner" on public.bookings;
drop policy if exists "bookings_select_owner" on public.bookings;
drop policy if exists "bookings_insert_customer" on public.bookings;
drop policy if exists "bookings_insert_owner" on public.bookings;
drop policy if exists "bookings_update_owner" on public.bookings;
drop policy if exists "bookings_cancel_customer" on public.bookings;

create policy "bookings_select_owner"
on public.bookings for select
to authenticated
using (
  exists (
    select 1 from public.businesses b
    where b.id = business_id and b.owner_id = auth.uid()
  )
);

create policy "bookings_insert_owner"
on public.bookings for insert
to authenticated
with check (
  customer_id = auth.uid()
  and status = 'waiting'
  and exists (
    select 1
    from public.businesses b
    join public.services s on s.business_id = b.id
    where b.id = business_id
      and b.owner_id = auth.uid()
      and b.is_active = true
      and s.id = service_id
      and s.is_active = true
  )
);

create policy "bookings_update_owner"
on public.bookings for update
to authenticated
using (
  exists (
    select 1 from public.businesses b
    where b.id = business_id and b.owner_id = auth.uid()
  )
)
with check (
  exists (
    select 1 from public.businesses b
    where b.id = business_id and b.owner_id = auth.uid()
  )
);

-- ---------- توابع و تریگرها ----------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists businesses_updated_at on public.businesses;
create trigger businesses_updated_at
before update on public.businesses
for each row execute function public.set_updated_at();

drop trigger if exists bookings_updated_at on public.bookings;
create trigger bookings_updated_at
before update on public.bookings
for each row execute function public.set_updated_at();

create or replace function public.enforce_booking_status_transition()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if new.status is not distinct from old.status then
    return new;
  end if;

  if old.status = 'waiting' and new.status in ('serving','cancelled') then
    return new;
  end if;

  if old.status = 'serving' and new.status in ('done','cancelled') then
    return new;
  end if;

  raise exception 'تغییر وضعیت از % به % مجاز نیست.', old.status, new.status
    using errcode = 'check_violation';
end;
$$;

drop trigger if exists bookings_status_transition on public.bookings;
create trigger bookings_status_transition
before update of status on public.bookings
for each row execute function public.enforce_booking_status_transition();

create or replace function public.prevent_booking_reassignment()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if new.business_id <> old.business_id then
    raise exception 'کسب‌وکار نوبت قابل تغییر نیست.'
      using errcode = 'check_violation';
  end if;

  if new.service_id <> old.service_id then
    raise exception 'خدمت نوبت قابل تغییر نیست.'
      using errcode = 'check_violation';
  end if;

  if new.customer_id <> old.customer_id then
    raise exception 'مشتری نوبت قابل تغییر نیست.'
      using errcode = 'check_violation';
  end if;

  return new;
end;
$$;

drop trigger if exists bookings_prevent_reassignment on public.bookings;
create trigger bookings_prevent_reassignment
before update of business_id, service_id, customer_id on public.bookings
for each row execute function public.prevent_booking_reassignment();

-- ---------- دسترسی‌ها ----------
revoke all on public.businesses from public;
revoke all on public.businesses from anon;
grant select, insert, update, delete on public.businesses to authenticated;

revoke all on public.services from public;
revoke all on public.services from anon;
grant select, insert, update, delete on public.services to authenticated;

revoke all on public.bookings from public;
revoke all on public.bookings from anon;
grant select, insert, update on public.bookings to authenticated;

grant usage on schema public to authenticated;
