-- Configurable delivery fee with a scheduled temporary override.
-- The default remains ₹20; expiry is evaluated at request time so no cron is needed.
alter table public.store_settings
  add column if not exists delivery_fee_default numeric(10,2) not null default 20,
  add column if not exists delivery_fee_temporary numeric(10,2),
  add column if not exists delivery_fee_temporary_enabled boolean not null default false,
  add column if not exists delivery_fee_starts_at timestamptz,
  add column if not exists delivery_fee_expires_at timestamptz;

alter table public.store_settings
  drop constraint if exists store_settings_delivery_fee_nonnegative;
alter table public.store_settings
  add constraint store_settings_delivery_fee_nonnegative
  check (
    delivery_fee_default >= 0
    and (delivery_fee_temporary is null or delivery_fee_temporary >= 0)
  );

notify pgrst, 'reload schema';
