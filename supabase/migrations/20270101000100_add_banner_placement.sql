alter table public.banners
  add column if not exists placement text not null default 'slider';

alter table public.banners
  drop constraint if exists banners_placement_check;

alter table public.banners
  add constraint banners_placement_check
  check (placement in ('hero', 'slider'));

create index if not exists banners_placement_visible_order_idx
  on public.banners (placement, visible, display_order, created_at desc);
