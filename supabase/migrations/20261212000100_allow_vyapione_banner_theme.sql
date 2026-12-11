alter table public.banners
  drop constraint if exists banners_theme_allowed;

alter table public.banners
  add constraint banners_theme_allowed
  check (theme = any (array['gold'::text, 'blood'::text, 'dark'::text, 'vyapione'::text]));
