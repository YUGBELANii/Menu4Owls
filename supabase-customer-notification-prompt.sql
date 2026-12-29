-- Editable customer notification opt-in copy (heading + description only).
alter table public.notification_settings
  add column if not exists customer_prompt_title text not null default 'Get order updates?',
  add column if not exists customer_prompt_message text not null default 'Allow notifications for order updates and relevant offers. You can continue checkout either way.';

insert into public.notification_settings (id)
values (1)
on conflict (id) do nothing;

notify pgrst, 'reload schema';
