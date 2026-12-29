alter table public.banners
  add column if not exists is_featured boolean not null default false;

create index if not exists banners_featured_created_idx
  on public.banners (is_featured desc, created_at desc)
  where visible = true;
