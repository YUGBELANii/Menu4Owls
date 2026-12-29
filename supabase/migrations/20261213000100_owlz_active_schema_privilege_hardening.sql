-- Owl'z Corner: least-privilege grants for active and legacy tables.
-- Prepared after read-only staging audit. This migration is intentionally additive:
-- it does not delete legacy data, alter RLS policies, or change application rows.
--
-- Active tables accessed only by trusted Next.js server routes / service-role client.
-- RLS remains enabled; API roles lose direct table privileges as well.
revoke all privileges on table
  public.store_settings,
  public.order_token_reservations,
  public.admin_push_subscriptions,
  public.push_subscriptions,
  public.customer_notification_preferences,
  public.notification_campaigns,
  public.notification_logs,
  public.notification_settings,
  public.notification_templates
from public, anon, authenticated;

grant all privileges on table
  public.store_settings,
  public.order_token_reservations,
  public.admin_push_subscriptions,
  public.push_subscriptions,
  public.customer_notification_preferences,
  public.notification_campaigns,
  public.notification_logs,
  public.notification_settings,
  public.notification_templates
to service_role;

-- Retired rewards / scoring feature: keep data for now, but remove Data API access.
revoke all privileges on table
  public.offers,
  public.offer_rewards,
  public.daily_product_scores,
  public.order_score_entries
from public, anon, authenticated;

grant all privileges on table
  public.offers,
  public.offer_rewards,
  public.daily_product_scores,
  public.order_score_entries
to service_role;

-- Public storefront reads remain available. Authenticated admins retain the
-- mutations already constrained by the existing RLS policies.
revoke all privileges on table public.products from public, anon, authenticated;
grant select on table public.products to anon, authenticated;
grant insert, update, delete on table public.products to authenticated;
grant all privileges on table public.products to service_role;

-- Orders are read/updated by authenticated admins under existing RLS policies.
-- Creation continues through the protected SECURITY DEFINER RPC / server path.
revoke all privileges on table public.orders from public, anon, authenticated;
grant select, update on table public.orders to authenticated;
grant all privileges on table public.orders to service_role;

-- Visible banners and approved reviews remain publicly readable.
revoke all privileges on table public.banners from public, anon, authenticated;
grant select on table public.banners to anon, authenticated;
grant all privileges on table public.banners to service_role;

revoke all privileges on table public.reviews from public, anon, authenticated;
grant select, insert on table public.reviews to anon, authenticated;
grant all privileges on table public.reviews to service_role;

-- Index the active customer preference foreign key (advisor finding).
create index if not exists customer_notification_preferences_customer_id_idx
  on public.customer_notification_preferences (customer_id);

-- No client-side operation uses these sequences. Order token generation runs
-- inside a protected database function; notification logging uses service_role.
revoke all privileges on sequence
  public.notification_logs_id_seq,
  public.order_token_seq
from public, anon, authenticated;
grant all privileges on sequence
  public.notification_logs_id_seq,
  public.order_token_seq
to service_role;

-- Explicit function allowlist. PostgreSQL grants EXECUTE to PUBLIC by default,
-- so remove inherited exposure before granting the intended callers.
revoke all on function public.get_weekly_product_leaderboard() from public, anon, authenticated;
grant execute on function public.get_weekly_product_leaderboard() to service_role;

revoke all on function public.get_store_status() from public;
grant execute on function public.get_store_status() to anon, authenticated, service_role;

revoke all on function public.create_manual_order_with_token(uuid,text,text,text,jsonb,boolean) from public, anon;
grant execute on function public.create_manual_order_with_token(uuid,text,text,text,jsonb,boolean) to authenticated, service_role;

revoke all on function public.create_manual_order_with_token_v2(uuid,text,text,text,jsonb,boolean,text) from public, anon;
grant execute on function public.create_manual_order_with_token_v2(uuid,text,text,text,jsonb,boolean,text) to authenticated, service_role;

revoke all on function public.create_order_with_token(uuid,jsonb,boolean) from public, anon, authenticated;
grant execute on function public.create_order_with_token(uuid,jsonb,boolean) to service_role;

revoke all on function public.generate_order_token(uuid,jsonb) from public, anon, authenticated;
grant execute on function public.generate_order_token(uuid,jsonb) to service_role;

revoke all on function public.claim_automatic_notification(text) from public, anon, authenticated;
grant execute on function public.claim_automatic_notification(text) to service_role;

revoke all on function public.score_completed_order() from public, anon, authenticated;
grant execute on function public.score_completed_order() to service_role;

revoke all on function public.touch_store_content_updated_at() from public, anon, authenticated;
grant execute on function public.touch_store_content_updated_at() to service_role;

revoke all on function public.validate_store_settings() from public, anon, authenticated;
grant execute on function public.validate_store_settings() to service_role;

notify pgrst, 'reload schema';
