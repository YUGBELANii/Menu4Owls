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

notify pgrst, 'reload schema';
