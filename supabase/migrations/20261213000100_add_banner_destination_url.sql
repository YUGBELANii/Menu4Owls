alter table public.banners add column if not exists destination_url text;

create index if not exists banners_visible_display_order_idx
  on public.banners (visible, display_order, created_at);
