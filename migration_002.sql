
-- =====================================================
-- صف‌یار اندیشا | migration_002.sql
-- ساعت کاری و آماده‌سازی رزرو عمومی
-- طراحی و توسعه: زهرا صفری‌پور
-- zahra.safaripour
-- =====================================================

BEGIN;

-- تنظیمات ساعت کاری کسب‌وکار
ALTER TABLE public.businesses
ADD COLUMN IF NOT EXISTS working_hours jsonb
NOT NULL DEFAULT '{
  "1": {"enabled": true, "open": "09:00", "close": "18:00", "breaks": []},
  "2": {"enabled": true, "open": "09:00", "close": "18:00", "breaks": []},
  "3": {"enabled": true, "open": "09:00", "close": "18:00", "breaks": []},
  "4": {"enabled": true, "open": "09:00", "close": "18:00", "breaks": []},
  "5": {"enabled": true, "open": "09:00", "close": "18:00", "breaks": []},
  "6": {"enabled": true, "open": "09:00", "close": "14:00", "breaks": []},
  "7": {"enabled": false, "open": "09:00", "close": "18:00", "breaks": []}
}'::jsonb;

-- منطقه زمانی پیش‌فرض کسب‌وکارها
ALTER TABLE public.businesses
ADD COLUMN IF NOT EXISTS timezone text
NOT NULL DEFAULT 'Asia/Tehran';

-- مشتری عمومی ممکن است حساب کاربری نداشته باشد.
-- ثبت عمومی فقط از طریق Edge Function امن انجام خواهد شد.
ALTER TABLE public.bookings
ALTER COLUMN customer_id DROP NOT NULL;

COMMIT;

-- گزارش بررسی تغییرات
SELECT
  column_name,
  data_type,
  is_nullable,
  column_default
FROM information_schema.columns
WHERE table_schema = 'public'
  AND (
    (table_name = 'businesses'
      AND column_name IN ('working_hours', 'timezone'))
    OR
    (table_name = 'bookings'
      AND column_name = 'customer_id')
  )
ORDER BY table_name, column_name;
