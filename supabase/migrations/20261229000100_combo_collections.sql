create table if not exists public.combo_collections (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  description text not null default '',
  display_order integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.combos (
  id uuid primary key default gen_random_uuid(),
  collection_id uuid not null references public.combo_collections(id) on delete cascade,
  product_id uuid not null unique references public.products(id) on delete cascade,
  compare_at_price numeric(10,2) check (compare_at_price is null or compare_at_price >= 0),
  display_order integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists public.combo_items (
  combo_id uuid not null references public.combos(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  quantity integer not null default 1 check (quantity between 1 and 99),
  primary key (combo_id, product_id)
);
create index if not exists combo_collections_active_order_idx on public.combo_collections(active, display_order);
create index if not exists combos_collection_active_order_idx on public.combos(collection_id, active, display_order);
alter table public.combo_collections enable row level security;
alter table public.combos enable row level security;
alter table public.combo_items enable row level security;
revoke all on public.combo_collections, public.combos, public.combo_items from public, anon, authenticated;
grant select on public.combo_collections, public.combos, public.combo_items to anon, authenticated;
grant all on public.combo_collections, public.combos, public.combo_items to service_role;
drop policy if exists combo_collections_public_read on public.combo_collections;
create policy combo_collections_public_read on public.combo_collections for select to anon, authenticated using (active);
drop policy if exists combos_public_read on public.combos;
create policy combos_public_read on public.combos for select to anon, authenticated using (active);
drop policy if exists combo_items_public_read on public.combo_items;
create policy combo_items_public_read on public.combo_items for select to anon, authenticated using (
  exists (select 1 from public.combos c join public.combo_collections cc on cc.id=c.collection_id where c.id=combo_items.combo_id and c.active and cc.active)
);
insert into public.combo_collections(name,description,display_order,active)
select 'Collection 1','',0,true where not exists (select 1 from public.combo_collections);
insert into public.combo_collections(name,description,display_order,active)
select 'Collection 2','',1,true where (select count(*) from public.combo_collections)=1;
