-- Additive: allow the 'vyapione' banner theme used by the Next.js admin/storefront.
-- The original constraint (20261119000100_banner_scheduling_and_order_status.sql)
-- allowed only ('gold','blood','dark'). This migration is safe to run once and
-- does not modify existing banner rows.

do $$
begin
  if exists (
    select 1 from pg_constraint
    where conrelid = 'public.banners'::regclass
      and conname = 'banners_theme_allowed'
  ) then
    alter table public.banners drop constraint banners_theme_allowed;
  end if;

  alter table public.banners
    add constraint banners_theme_allowed
    check (theme in ('gold', 'blood', 'dark', 'vyapione'));
end $$;

notify pgrst, 'reload schema';
