-- =====================================================================
-- LINKA — PUSH NOTIFICATIONS (messages, calls and activity on the phone)
--
-- Run this ONCE in the Supabase SQL editor, after schema.sql and calls.sql.
-- It is safe to re-run. If you ever re-run schema.sql, run this file again afterwards.
--
-- What it does
--   * push_subscriptions : one row per phone / browser that turned notifications on (managed by the app through two
--                          functions below; nobody can read the table directly)
--   * three triggers     : a new message, a new call and a new notification each tell the web function /api/push
--                          (api/push.js on Vercel), which sends the push to the other person's devices
--   * push_config        : where that web function lives and its shared secret (step 2 below)
--
-- Nothing here can block a message or a call: if the web function is not set up yet, or is down, the trigger just does nothing.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 0. The extension that lets the database call a web address
-- ---------------------------------------------------------------------
create extension if not exists pg_net with schema extensions;
create schema if not exists private;

-- ---------------------------------------------------------------------
-- 1. Devices that asked for notifications
-- ---------------------------------------------------------------------
create table if not exists public.push_subscriptions (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.profiles(id) on delete cascade,
  endpoint     text not null unique,
  p256dh       text not null,
  auth_key     text not null,
  user_agent   text,
  created_at   timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);

-- Locked: the app only uses the two functions below, the server (service role) reads it to send.
alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;

-- Turn notifications on for THIS device (a device that was used by someone else before now belongs to you).
create or replace function public.save_push_subscription(_endpoint text, _p256dh text, _auth text, _ua text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'sign in first' using errcode = '42501'; end if;
  if coalesce(length(_endpoint), 0) < 10 or length(_endpoint) > 2000
     or coalesce(length(_p256dh), 0) < 10 or length(_p256dh) > 300
     or coalesce(length(_auth), 0) < 4 or length(_auth) > 100 then
    raise exception 'invalid push subscription' using errcode = '22023';
  end if;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth_key, user_agent)
  values (auth.uid(), _endpoint, _p256dh, _auth, left(_ua, 300))
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth_key = excluded.auth_key,
        user_agent = excluded.user_agent, last_seen_at = now();
end $$;

-- Turn them off for this device (used when you switch it off in Settings and when you sign out).
create or replace function public.remove_push_subscription(_endpoint text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.push_subscriptions where endpoint = _endpoint and user_id = auth.uid();
end $$;

revoke all on function public.save_push_subscription(text, text, text, text) from public, anon;
revoke all on function public.remove_push_subscription(text) from public, anon;
grant execute on function public.save_push_subscription(text, text, text, text) to authenticated;
grant execute on function public.remove_push_subscription(text) to authenticated;

-- The web function (api/push.js) reads with the server key (service_role). Some Supabase projects do not give that role
-- access to your tables by default ("permission denied for table messages"), so say it here. Safe to re-run.
grant usage on schema public to service_role;
grant select on public.messages, public.conversations, public.profiles, public.blocks, public.calls, public.notifications to service_role;
grant select, delete on public.push_subscriptions to service_role;

-- ---------------------------------------------------------------------
-- 2. Where the web function lives (filled in once, see the bottom of this file)
-- ---------------------------------------------------------------------
create table if not exists private.push_config (
  key   text primary key,
  value text not null
);
-- RLS on with no policies: nobody but the database's own functions (which run as the table's owner) can read it
alter table private.push_config enable row level security;
revoke all on private.push_config from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 3. The triggers: something happened -> tell /api/push (it works out who to notify and what to say)
-- ---------------------------------------------------------------------
create or replace function private.push_ping(_type text, _id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  _url text;
  _secret text;
begin
  select value into _url from private.push_config where key = 'url';
  select value into _secret from private.push_config where key = 'secret';
  if _url is null or _secret is null then return; end if;   -- not set up yet: stay quiet
  perform net.http_post(
    url     := _url,
    body    := jsonb_build_object('type', _type, 'id', _id),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', _secret),
    timeout_milliseconds := 5000
  );
exception when others then
  null;   -- a notification problem must never stop a message or a call
end $$;

create or replace function private.push_on_message() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.push_ping('message', new.id);
  return null;
end $$;
drop trigger if exists push_messages on public.messages;
create trigger push_messages after insert on public.messages
  for each row execute function private.push_on_message();

create or replace function private.push_on_call() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.push_ping('call', new.id);
  return null;
end $$;
drop trigger if exists push_calls on public.calls;
create trigger push_calls after insert on public.calls
  for each row execute function private.push_on_call();

create or replace function private.push_on_notification() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.push_ping('notification', new.id);
  return null;
end $$;
drop trigger if exists push_notifications on public.notifications;
create trigger push_notifications after insert on public.notifications
  for each row execute function private.push_on_notification();

-- ---------------------------------------------------------------------
-- 4. ONE-TIME SETUP: tell the database where /api/push is and the shared secret.
--    Replace the two values, then run just this statement (the secret must be the same text as PUSH_SECRET on Vercel;
--    `npm run push:keys` prints one).
-- ---------------------------------------------------------------------
-- insert into private.push_config (key, value) values
--   ('url',    'https://YOUR-SITE.vercel.app/api/push'),
--   ('secret', 'PASTE-THE-SAME-VALUE-AS-PUSH_SECRET')
-- on conflict (key) do update set value = excluded.value;
