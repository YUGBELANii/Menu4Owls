-- Persistent manual closure for Owl'z Corner.
-- Applying this migration closes online ordering immediately and keeps it closed
-- until the designated owner explicitly removes the manual closure.

alter table public.store_settings
  add column if not exists manual_closed boolean not null default false;

update public.store_settings
set manual_closed = true,
    updated_at = now()
where id = 1;

create or replace function public.get_store_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  s public.store_settings%rowtype;
  local_now timestamp := timezone('Asia/Kolkata', now());
  local_time time;
  is_open boolean := false;
  late boolean := false;
  override_active boolean := false;
  schedule_open boolean := false;
begin
  select * into s from public.store_settings where id = 1;
  if not found then
    raise exception 'Store settings are not configured';
  end if;

  local_time := local_now::time;
  schedule_open :=
    (s.opening_time < s.closing_time and local_time >= s.opening_time and local_time < s.closing_time)
    or
    (s.opening_time > s.closing_time and (local_time >= s.opening_time or local_time < s.closing_time));

  override_active :=
    s.operating_mode = 'override'
    and s.expires_at > now()
    and (s.override_start is null or s.override_start <= now())
    and (s.override_end is null or s.override_end > now());

  if s.manual_closed then
    is_open := false;
    late := false;
  elsif override_active then
    if s.override_mode = 'open' then
      is_open := true;
    elsif s.override_mode = 'late' then
      is_open := false;
      late := true;
    else
      is_open := false;
    end if;
  else
    is_open := schedule_open;
  end if;

  return jsonb_build_object(
    'is_open', is_open,
    'is_late', late,
    'manual_closed', s.manual_closed,
    'message',
      case
        when is_open then s.open_message
        when late then s.late_message
        when s.manual_closed then '🔴 CLOSED — Temporarily unavailable'
        else s.closed_message
      end
  );
end;
$$;

revoke all on function public.get_store_status() from public;
grant execute on function public.get_store_status() to anon, authenticated, service_role;

notify pgrst, 'reload schema';
