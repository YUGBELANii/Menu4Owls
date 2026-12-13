-- Run AFTER applying 20261213000100_owlz_active_schema_privilege_hardening.sql.
-- Read-only checks. Expected results are described beside each query.

-- 1) Direct Data API table access: server-only tables should be false for anon/authenticated.
select
  table_name,
  has_table_privilege('anon', format('public.%I', table_name), 'select') as anon_select,
  has_table_privilege('authenticated', format('public.%I', table_name), 'select') as authenticated_select,
  has_table_privilege('service_role', format('public.%I', table_name), 'select') as service_role_select
from (values
  ('store_settings'),
  ('order_token_reservations'),
  ('admin_push_subscriptions'),
  ('push_subscriptions'),
  ('customer_notification_preferences'),
  ('notification_campaigns'),
  ('notification_logs'),
  ('notification_settings'),
  ('notification_templates'),
  ('offers'),
  ('offer_rewards'),
  ('daily_product_scores'),
  ('order_score_entries')
) as expected(table_name)
order by table_name;

-- 2) Public storefront access: anon/authenticated SELECT should remain true.
select
  table_name,
  has_table_privilege('anon', format('public.%I', table_name), 'select') as anon_select,
  has_table_privilege('authenticated', format('public.%I', table_name), 'select') as authenticated_select
from (values ('products'), ('banners'), ('reviews')) as expected(table_name)
order by table_name;

-- 3) Sensitive order table: anon should have no access; authenticated admins
-- rely on RLS for SELECT/UPDATE and should have only those table privileges.
select
  has_table_privilege('anon', 'public.orders', 'select') as anon_select,
  has_table_privilege('authenticated', 'public.orders', 'select') as authenticated_select,
  has_table_privilege('authenticated', 'public.orders', 'update') as authenticated_update,
  has_table_privilege('authenticated', 'public.orders', 'insert') as authenticated_insert,
  has_table_privilege('authenticated', 'public.orders', 'delete') as authenticated_delete;

-- 4) RLS must remain enabled on every application table.
select relname as table_name, relrowsecurity as rls_enabled
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind in ('r','p')
order by relname;

-- 5) Function execution allowlist.
select
  p.proname,
  has_function_privilege('anon', p.oid, 'execute') as anon_execute,
  has_function_privilege('authenticated', p.oid, 'execute') as authenticated_execute,
  has_function_privilege('service_role', p.oid, 'execute') as service_role_execute
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in (
    'get_store_status',
    'get_weekly_product_leaderboard',
    'create_manual_order_with_token',
    'create_manual_order_with_token_v2',
    'create_order_with_token',
    'generate_order_token',
    'claim_automatic_notification',
    'score_completed_order'
  )
order by p.proname;

-- 6) Active FK index should exist.
select indexname, indexdef
from pg_indexes
where schemaname = 'public'
  and tablename = 'customer_notification_preferences'
  and indexname = 'customer_notification_preferences_customer_id_idx';
