-- Restore the legacy contact-message inbox without exposing customer details
-- through the public Supabase client. The Next.js API writes with service_role.
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  phone text,
  message text not null check (char_length(btrim(message)) between 1 and 2000),
  created_at timestamptz not null default now()
);

create index if not exists messages_created_at_desc_idx
  on public.messages (created_at desc);

alter table public.messages enable row level security;
revoke all on table public.messages from public, anon, authenticated;
grant all on table public.messages to service_role;
