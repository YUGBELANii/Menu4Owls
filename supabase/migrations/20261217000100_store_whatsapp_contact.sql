-- Centralize the public business WhatsApp number in the existing store settings row.
-- The current production number is preserved as the initial value.
alter table public.store_settings
  add column if not exists whatsapp_number text not null default '918087693869';

alter table public.store_settings
  drop constraint if exists store_settings_whatsapp_number_format;

alter table public.store_settings
  add constraint store_settings_whatsapp_number_format
  check (whatsapp_number ~ '^[0-9]{10,15}$');

update public.store_settings
set whatsapp_number = '918087693869'
where id = 1 and (whatsapp_number is null or whatsapp_number = '');

-- Contact-only edits must not be blocked by a stale temporary schedule override.
-- Any change to schedule fields still receives the existing validation below.
CREATE OR REPLACE FUNCTION public.validate_store_settings()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'pg_catalog'
AS $function$
BEGIN
  IF TG_OP = 'UPDATE'
     AND NEW.operating_mode IS NOT DISTINCT FROM OLD.operating_mode
     AND NEW.opening_time IS NOT DISTINCT FROM OLD.opening_time
     AND NEW.closing_time IS NOT DISTINCT FROM OLD.closing_time
     AND NEW.override_mode IS NOT DISTINCT FROM OLD.override_mode
     AND NEW.override_start IS NOT DISTINCT FROM OLD.override_start
     AND NEW.override_end IS NOT DISTINCT FROM OLD.override_end
     AND NEW.expires_at IS NOT DISTINCT FROM OLD.expires_at
  THEN
    RETURN NEW;
  END IF;

  IF NEW.opening_time = NEW.closing_time THEN
    RAISE EXCEPTION 'Opening and closing times must be different';
  END IF;

  IF NEW.operating_mode = 'override' THEN
    IF NEW.expires_at IS NULL OR NEW.expires_at <= now() THEN
      RAISE EXCEPTION 'Temporary overrides require a future expiry time';
    END IF;
    IF NEW.expires_at > now() + interval '30 days' THEN
      RAISE EXCEPTION 'Temporary overrides can be set for at most 30 days';
    END IF;
    IF NEW.override_start IS NOT NULL AND NEW.override_start >= NEW.expires_at THEN
      RAISE EXCEPTION 'Override start must be before expiry';
    END IF;
    IF NEW.override_end IS NOT NULL AND NEW.override_end > NEW.expires_at THEN
      RAISE EXCEPTION 'Override end must be at or before expiry';
    END IF;
    IF NEW.override_start IS NOT NULL AND NEW.override_end IS NOT NULL AND NEW.override_end <= NEW.override_start THEN
      RAISE EXCEPTION 'Override end must be after its start';
    END IF;
    IF NEW.override_mode = 'late' AND (NEW.override_start IS NULL OR NEW.override_end IS NULL) THEN
      RAISE EXCEPTION 'Late opening requires a start and delayed-opening end time';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

notify pgrst, 'reload schema';
