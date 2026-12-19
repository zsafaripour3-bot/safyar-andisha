
/* ============================================================
   صف‌یار اندیشا | migration_001.sql
   مهاجرت امن دیتابیس فعلی
   طراحی و توسعه: زهرا صفری‌پور
   zahra.safaripour

   هدف:
   ۱۱ سیاست RLS مالک‌محور
   فعال‌سازی RLS در سه جدول
   جلوگیری از هم‌پوشانی نوبت‌ها
   دقیقاً چهار تریگر مورد انتظار

   توجه: این مهاجرت دسترسی مشتریان به کسب‌وکارها و خدمات
   فعال را حذف می‌کند و دسترسی را به مالک محدود می‌کند.
============================================================ */

BEGIN;

/* ------------------------------------------------------------
   ۱. افزودن ستون‌های تکمیلی در صورت نبودن
------------------------------------------------------------ */

ALTER TABLE public.businesses
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true;

ALTER TABLE public.businesses
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE public.services
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true;

ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();


/* ------------------------------------------------------------
   ۲. بررسی ساختار ضروری دیتابیس
------------------------------------------------------------ */

DO $$
DECLARE
  missing_columns text;
BEGIN
  SELECT string_agg(required.table_name || '.' || required.column_name, ', ')
  INTO missing_columns
  FROM (
    VALUES
      ('businesses', 'id'),
      ('businesses', 'owner_id'),
      ('services', 'id'),
      ('services', 'business_id'),
      ('bookings', 'id'),
      ('bookings', 'business_id'),
      ('bookings', 'service_id'),
      ('bookings', 'customer_id'),
      ('bookings', 'starts_at'),
      ('bookings', 'duration_minutes'),
      ('bookings', 'status')
  ) AS required(table_name, column_name)
  WHERE NOT EXISTS (
    SELECT 1
    FROM information_schema.columns c
    WHERE c.table_schema = 'public'
      AND c.table_name = required.table_name
      AND c.column_name = required.column_name
  );

  IF missing_columns IS NOT NULL THEN
    RAISE EXCEPTION
      'ستون‌های ضروری در دیتابیس وجود ندارند: %',
      missing_columns;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'bookings'
      AND column_name = 'starts_at'
      AND data_type = 'timestamp with time zone'
  ) THEN
    RAISE EXCEPTION
      'نوع ستون bookings.starts_at باید timestamptz باشد.';
  END IF;
END $$;


/* ------------------------------------------------------------
   ۳. بررسی داده‌های نامعتبر و هم‌پوشانی نوبت‌ها
   زمان‌ها به UTC تبدیل می‌شوند تا محاسبه بازه مستقل از
   منطقه زمانی نشست دیتابیس باشد.
------------------------------------------------------------ */

DO $$
DECLARE
  invalid_count bigint;
  overlap_count bigint;
BEGIN
  SELECT count(*)
  INTO invalid_count
  FROM public.bookings
  WHERE starts_at IS NULL
     OR duration_minutes IS NULL
     OR duration_minutes <= 0
     OR status IS NULL;

  IF invalid_count > 0 THEN
    RAISE EXCEPTION
      'مهاجرت متوقف شد: % نوبت دارای زمان، مدت یا وضعیت نامعتبر است.',
      invalid_count;
  END IF;

  SELECT count(*)
  INTO overlap_count
  FROM public.bookings a
  JOIN public.bookings b
    ON a.business_id = b.business_id
   AND a.id::text < b.id::text
   AND a.status <> 'cancelled'
   AND b.status <> 'cancelled'
   AND tsrange(
         a.starts_at AT TIME ZONE 'UTC',
         (a.starts_at AT TIME ZONE 'UTC')
           + make_interval(mins => a.duration_minutes),
         '[)'
       )
       &&
       tsrange(
         b.starts_at AT TIME ZONE 'UTC',
         (b.starts_at AT TIME ZONE 'UTC')
           + make_interval(mins => b.duration_minutes),
         '[)'
       );

  IF overlap_count > 0 THEN
    RAISE EXCEPTION
      'مهاجرت متوقف شد: % جفت نوبت هم‌پوشان وجود دارد. ابتدا تداخل‌ها را بررسی و اصلاح کنید.',
      overlap_count;
  END IF;
END $$;


/* ------------------------------------------------------------
   ۴. ایندکس‌های کمکی
------------------------------------------------------------ */

CREATE INDEX IF NOT EXISTS businesses_owner_id_idx
  ON public.businesses(owner_id);

CREATE INDEX IF NOT EXISTS services_business_id_idx
  ON public.services(business_id);

CREATE INDEX IF NOT EXISTS bookings_business_id_idx
  ON public.bookings(business_id);

CREATE INDEX IF NOT EXISTS bookings_starts_at_idx
  ON public.bookings(starts_at);

CREATE INDEX IF NOT EXISTS bookings_customer_id_idx
  ON public.bookings(customer_id);


/* ------------------------------------------------------------
   ۵. قید جلوگیری از هم‌پوشانی نوبت‌ها
------------------------------------------------------------ */

CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE public.bookings
  DROP CONSTRAINT IF EXISTS bookings_no_overlap;

ALTER TABLE public.bookings
  ADD CONSTRAINT bookings_no_overlap
  EXCLUDE USING gist (
    business_id WITH =,
    tsrange(
      starts_at AT TIME ZONE 'UTC',
      (starts_at AT TIME ZONE 'UTC')
        + make_interval(mins => duration_minutes),
      '[)'
    ) WITH &&
  )
  WHERE (status <> 'cancelled');

/* ایندکس قدیمی فقط پس از ساخت موفق قید جدید حذف می‌شود. */
DROP INDEX IF EXISTS public.bookings_no_same_start;


/* ------------------------------------------------------------
   ۶. توابع تریگرها
------------------------------------------------------------ */

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;


CREATE OR REPLACE FUNCTION public.enforce_booking_status_transition()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NEW;
  END IF;

  IF OLD.status = 'waiting'
     AND NEW.status IN ('serving', 'cancelled') THEN
    RETURN NEW;
  END IF;

  IF OLD.status = 'serving'
     AND NEW.status IN ('done', 'cancelled') THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION
    'تغییر وضعیت نوبت از % به % مجاز نیست.',
    OLD.status,
    NEW.status;
END;
$$;


CREATE OR REPLACE FUNCTION public.prevent_booking_reassignment()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.business_id IS DISTINCT FROM OLD.business_id
     OR NEW.service_id IS DISTINCT FROM OLD.service_id
     OR NEW.customer_id IS DISTINCT FROM OLD.customer_id THEN
    RAISE EXCEPTION
      'تغییر مالکیت، کسب‌وکار، خدمت یا مشتری نوبت مجاز نیست.';
  END IF;

  RETURN NEW;
END;
$$;


/* ------------------------------------------------------------
   ۷. بازسازی چهار تریگر مورد انتظار
------------------------------------------------------------ */

DROP TRIGGER IF EXISTS businesses_updated_at
  ON public.businesses;

CREATE TRIGGER businesses_updated_at
BEFORE UPDATE ON public.businesses
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS bookings_updated_at
  ON public.bookings;

CREATE TRIGGER bookings_updated_at
BEFORE UPDATE ON public.bookings
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


DROP TRIGGER IF EXISTS bookings_status_transition
  ON public.bookings;

CREATE TRIGGER bookings_status_transition
BEFORE UPDATE OF status ON public.bookings
FOR EACH ROW
EXECUTE FUNCTION public.enforce_booking_status_transition();


DROP TRIGGER IF EXISTS bookings_prevent_reassignment
  ON public.bookings;

CREATE TRIGGER bookings_prevent_reassignment
BEFORE UPDATE OF business_id, service_id, customer_id
ON public.bookings
FOR EACH ROW
EXECUTE FUNCTION public.prevent_booking_reassignment();


/* ------------------------------------------------------------
   ۸. حذف سیاست‌های قبلی سه جدول
------------------------------------------------------------ */

DO $$
DECLARE
  p record;
BEGIN
  FOR p IN
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN ('businesses', 'services', 'bookings')
  LOOP
    EXECUTE format(
      'DROP POLICY %I ON %I.%I',
      p.policyname,
      p.schemaname,
      p.tablename
    );
  END LOOP;
END $$;


/* ------------------------------------------------------------
   ۹. ایجاد دقیقاً ۱۱ سیاست مالک‌محور
------------------------------------------------------------ */

/* businesses: چهار سیاست */

CREATE POLICY businesses_select_owner
ON public.businesses
FOR SELECT
TO authenticated
USING (owner_id = auth.uid());


CREATE POLICY businesses_insert_owner
ON public.businesses
FOR INSERT
TO authenticated
WITH CHECK (owner_id = auth.uid());


CREATE POLICY businesses_update_owner
ON public.businesses
FOR UPDATE
TO authenticated
USING (owner_id = auth.uid())
WITH CHECK (owner_id = auth.uid());


CREATE POLICY businesses_delete_owner
ON public.businesses
FOR DELETE
TO authenticated
USING (owner_id = auth.uid());


/* services: چهار سیاست */

CREATE POLICY services_select_owner
ON public.services
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.businesses b
    WHERE b.id = services.business_id
      AND b.owner_id = auth.uid()
  )
);


CREATE POLICY services_insert_owner
ON public.services
FOR INSERT
TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.businesses b
    WHERE b.id = services.business_id
      AND b.owner_id = auth.uid()
  )
);


CREATE POLICY services_update_owner
ON public.services
FOR UPDATE
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.businesses b
    WHERE b.id = services.business_id
      AND b.owner_id = auth.uid()
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.businesses b
    WHERE b.id = services.business_id
      AND b.owner_id = auth.uid()
  )
);


CREATE POLICY services_delete_owner
ON public.services
FOR DELETE
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.businesses b
    WHERE b.id = services.business_id
      AND b.owner_id = auth.uid()
  )
);


/* bookings: سه سیاست */

CREATE POLICY bookings_select_owner
ON public.bookings
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.businesses b
    WHERE b.id = bookings.business_id
      AND b.owner_id = auth.uid()
  )
);


CREATE POLICY bookings_insert_owner
ON public.bookings
FOR INSERT
TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.businesses b
    WHERE b.id = bookings.business_id
      AND b.owner_id = auth.uid()
  )
);


CREATE POLICY bookings_update_owner
ON public.bookings
FOR UPDATE
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.businesses b
    WHERE b.id = bookings.business_id
      AND b.owner_id = auth.uid()
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.businesses b
    WHERE b.id = bookings.business_id
      AND b.owner_id = auth.uid()
  )
);


/* ------------------------------------------------------------
   ۱۰. فعال‌سازی RLS
------------------------------------------------------------ */

ALTER TABLE public.businesses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;


/* ------------------------------------------------------------
   ۱۱. مجوزهای دسترسی
------------------------------------------------------------ */

REVOKE ALL ON TABLE
  public.businesses,
  public.services,
  public.bookings
FROM PUBLIC, anon;

GRANT USAGE ON SCHEMA public TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE
ON TABLE
  public.businesses,
  public.services,
  public.bookings
TO authenticated;


/* ------------------------------------------------------------
   ۱۲. گزارش نهایی
------------------------------------------------------------ */

SELECT
  'POLICY' AS report,
  tablename,
  policyname,
  cmd,
  roles
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename IN ('businesses', 'services', 'bookings')
ORDER BY tablename, policyname;


SELECT
  'RLS' AS report,
  c.relname AS table_name,
  c.relrowsecurity AS rls_enabled
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relname IN ('businesses', 'services', 'bookings')
ORDER BY c.relname;


SELECT
  'CONSTRAINT' AS report,
  conname,
  pg_get_constraintdef(oid) AS definition
FROM pg_constraint
WHERE conrelid = 'public.bookings'::regclass
  AND conname = 'bookings_no_overlap';


SELECT
  'TRIGGER' AS report,
  tgname AS trigger_name,
  tgrelid::regclass AS table_name,
  pg_get_triggerdef(oid) AS definition
FROM pg_trigger
WHERE tgrelid IN (
  'public.businesses'::regclass,
  'public.bookings'::regclass
)
AND NOT tgisinternal
AND tgname IN (
  'businesses_updated_at',
  'bookings_updated_at',
  'bookings_status_transition',
  'bookings_prevent_reassignment'
)
ORDER BY tgname;


COMMIT;
