-- =====================================================================
-- LINKA — voice & video CALLS
--
-- Run this ONCE in the Supabase SQL editor, after schema.sql.
-- It is safe to re-run. If you ever re-run schema.sql, run this file again
-- afterwards (schema.sql resets the table grants and policies).
--
-- The audio and video never pass through the database: the two browsers
-- connect directly (WebRTC). This table only carries the "ring" and the
-- connection offer / answer, and the trigger below writes a "Missed call" /
-- "Voice call · 2:31" line into the conversation.
-- =====================================================================

create table if not exists public.calls (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  caller_id       uuid not null references public.profiles(id) on delete cascade,
  callee_id       uuid not null references public.profiles(id) on delete cascade,
  kind            text not null check (kind in ('voice', 'video')),
  status          text not null default 'ringing'
                  check (status in ('ringing', 'accepted', 'declined', 'busy', 'missed', 'canceled', 'ended')),
  offer           jsonb,
  answer          jsonb,
  created_at      timestamptz not null default now(),
  answered_at     timestamptz,
  ended_at        timestamptz,
  check (caller_id <> callee_id)
);
create index if not exists calls_callee_idx on public.calls (callee_id, created_at desc);
create index if not exists calls_caller_idx on public.calls (caller_id, created_at desc);
-- one ringing call per pair of people at a time
create unique index if not exists calls_one_ringing_idx on public.calls (caller_id, callee_id) where status = 'ringing';

-- send the whole row (including the unchanged offer) with every realtime update
alter table public.calls replica identity full;

alter table public.calls enable row level security;

drop policy if exists calls_select on public.calls;
drop policy if exists calls_insert on public.calls;
drop policy if exists calls_update on public.calls;

-- only the two people on the call can see it
create policy calls_select on public.calls for select to authenticated
  using ((select auth.uid()) in (caller_id, callee_id));

-- you can only start a call as yourself, to the other person in one of your
-- conversations, and not if either of you has blocked the other
create policy calls_insert on public.calls for insert to authenticated
  with check (
    caller_id = (select auth.uid())
    and status = 'ringing'
    and offer is not null
    and exists (select 1 from public.conversations c
                 where c.id = conversation_id
                   and ((c.user_a = caller_id and c.user_b = callee_id) or (c.user_b = caller_id and c.user_a = callee_id))
                   and not private.is_blocked_either(c.user_a, c.user_b)));

create policy calls_update on public.calls for update to authenticated
  using ((select auth.uid()) in (caller_id, callee_id))
  with check ((select auth.uid()) in (caller_id, callee_id));

revoke all on public.calls from anon, authenticated;
grant select on public.calls to authenticated;
grant insert (conversation_id, caller_id, callee_id, kind, offer) on public.calls to authenticated;
grant update (status, answer) on public.calls to authenticated;

-- ---------------------------------------------------------------------
-- Before a new call: forget calls that were left ringing (e.g. the caller closed the tab)
-- ---------------------------------------------------------------------
create or replace function private.calls_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.calls set status = 'missed'
   where caller_id = new.caller_id and callee_id = new.callee_id
     and status = 'ringing' and created_at < now() - interval '1 minute';
  return new;
end $$;
drop trigger if exists calls_before_insert on public.calls;
create trigger calls_before_insert before insert on public.calls
  for each row execute function private.calls_before_insert();

-- ---------------------------------------------------------------------
-- Rules for changing a call: who can answer, decline, cancel or end it
-- ---------------------------------------------------------------------
create or replace function private.calls_before_update() returns trigger
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  -- a finished call never changes again (both people hanging up at once is fine)
  if old.status not in ('ringing', 'accepted') then return null; end if;
  if new.status = old.status then return null; end if;

  -- "nobody answered" must never end a call that was answered a moment ago
  if old.status = 'accepted' and new.status = 'missed' then return null; end if;
  -- hanging up has a different meaning depending on how far the call got
  if old.status = 'accepted' and new.status in ('canceled', 'declined', 'busy') then new.status := 'ended'; end if;
  if old.status = 'ringing' and new.status = 'ended' then
    new.status := case when me = old.caller_id then 'canceled' else 'declined' end;
  end if;

  if new.status = 'accepted' then
    if old.status <> 'ringing' or me is distinct from old.callee_id then raise exception 'only the person being called can answer'; end if;
    if new.answer is null then raise exception 'an answer is required'; end if;
    new.answered_at := now();
  else
    new.answer := old.answer;
    if new.status in ('declined', 'busy') then
      if me is distinct from old.callee_id then raise exception 'only the person being called can decline'; end if;
    elsif new.status in ('canceled', 'missed') then
      if me is distinct from old.caller_id then raise exception 'only the caller can cancel'; end if;
    end if;
    new.ended_at := now();
  end if;
  return new;
end $$;
drop trigger if exists calls_before_update on public.calls;
create trigger calls_before_update before update on public.calls
  for each row execute function private.calls_before_update();

-- ---------------------------------------------------------------------
-- When a call finishes, leave a line in the conversation
--   missed / canceled / busy -> "Missed voice call"   (unread for the person who was called)
--   declined                 -> "Voice call declined"
--   ended                    -> "Voice call · 2:31"
-- ---------------------------------------------------------------------
create or replace function private.calls_log() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  icon text := case new.kind when 'video' then '📹' else '📞' end;
  noun text := case new.kind when 'video' then 'video call' else 'voice call' end;
  title text := case new.kind when 'video' then 'Video call' else 'Voice call' end;
  secs int;
  line text;
  seen boolean := false;
begin
  if new.status in ('missed', 'canceled', 'busy') then
    -- two people calling each other at the same moment: one call is dropped on purpose and the other goes on, so no "Missed call"
    if exists (select 1 from public.calls o
                where o.caller_id = new.callee_id and o.callee_id = new.caller_id
                  and abs(extract(epoch from (o.created_at - new.created_at))) < 5
                  and o.status in ('ringing', 'accepted', 'ended')) then
      return null;
    end if;
    line := icon || ' Missed ' || noun;
  elsif new.status = 'declined' then
    line := icon || ' ' || title || ' declined';
    seen := true;
  elsif new.status = 'ended' then
    secs := greatest(1, round(extract(epoch from (new.ended_at - coalesce(new.answered_at, new.created_at))))::int);
    line := icon || ' ' || title || ' · ' || (secs / 60) || ':' || lpad((secs % 60)::text, 2, '0');
    seen := true;
  else
    return null;
  end if;
  insert into public.messages (conversation_id, sender_id, body, read_at)
  values (new.conversation_id, new.caller_id, line, case when seen then now() end);
  return null;
end $$;
drop trigger if exists calls_log on public.calls;
create trigger calls_log after update on public.calls
  for each row when (old.status is distinct from new.status)
  execute function private.calls_log();

-- ---------------------------------------------------------------------
-- Realtime: the other person's phone rings the moment the row is inserted
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin alter publication supabase_realtime add table public.calls; exception when duplicate_object then null; end;
  end if;
end $$;
