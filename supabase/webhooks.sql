-- Notification webhooks: after a new study event or message is saved, call
-- the "notify" edge function with the new row's id. Run once in the SQL Editor
-- (after schema.sql). Replace the project address if you use another project.
create extension if not exists pg_net;

create or replace function public.notify_hook() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform net.http_post(
    url := 'https://yrueqnncnikcdowfmjfb.supabase.co/functions/v1/notify',
    body := jsonb_build_object('type', TG_OP, 'table', TG_TABLE_NAME, 'record', jsonb_build_object('id', NEW.id)),
    headers := '{"Content-Type": "application/json", "apikey": "sb_publishable__SbolUru1a04XboB6MAHww_KVZxfi57"}'::jsonb
  );
  return NEW;
end $$;

drop trigger if exists notify_events on public.events;
create trigger notify_events after insert on public.events
  for each row execute function public.notify_hook();

drop trigger if exists notify_messages on public.messages;
create trigger notify_messages after insert on public.messages
  for each row execute function public.notify_hook();
