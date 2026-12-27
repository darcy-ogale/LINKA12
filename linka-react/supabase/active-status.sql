-- =====================================================================
-- LINKA — "Active now" / "Active 20m ago", like Messenger and Facebook
-- Run this ONCE in the Supabase SQL editor, after schema.sql. Safe to run again.
--
-- What it adds
--   * last_active                      when each person last had LINKA open (one row per person)
--   * public.touch_last_active()       the app calls this about once a minute while you have LINKA open;
--                                      it can only ever set YOUR time, and always to the server's clock
--   * public.last_active_of(person)    how the app reads someone's time. It follows the rule below, and keeps
--                                      working after a re-run of schema.sql (which takes away the permissions on
--                                      the last_active table, but not on functions)
--   * public.active_of(people)         the same for a whole list at once (the green dot on posts, comments and
--                                      connections is one call, not one per person)
--   * profiles.show_active             Settings > Privacy > "Show when I'm active". Off = nobody sees your green dot or
--                                      your time, and the app stops telling others you are online.
--
-- Who can see it: you, the people you are connected with, and the people you have a chat with (unless one of you
-- blocked the other, or the person turned "Show when I'm active" off). Nobody else can read when you were last active.
--
-- Until this has been run the app keeps working: a chat simply says "Offline" instead of "Active 20m ago", and there is
-- no green dot outside chats.
--
-- NOTE: schema.sql ends by revoking and re-granting table privileges, so run this
-- file again after re-running schema.sql (the app reads times through last_active_of() so it keeps working
-- meanwhile, but run it again anyway to put the table's permissions back).
-- =====================================================================

create table if not exists public.last_active (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  at      timestamptz not null default now()
);

alter table public.last_active enable row level security;

-- "Show when I'm active" (Settings > Privacy). On by default, like Facebook's active status.
alter table public.profiles add column if not exists show_active boolean not null default true;
grant update (show_active) on public.profiles to authenticated;

-- The one rule for who may see when someone is active: yourself, or a person who has not turned it off, who you are
-- connected with or have a chat with, and who you have not blocked (either way).
-- conversations stores each pair once with user_a < user_b, so least/greatest finds it with one index lookup.
create or replace function private.can_see_active(_viewer uuid, _target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select _viewer is not null and _target is not null and (
    _viewer = _target
    or (
      coalesce((select p.show_active from public.profiles p where p.id = _target), true)
      and not private.is_blocked_either(_viewer, _target)
      and (
        private.is_connected(_viewer, _target)
        or exists (select 1 from public.conversations c where c.user_a = least(_viewer, _target) and c.user_b = greatest(_viewer, _target))
      )
    )
  );
$$;
revoke all on function private.can_see_active(uuid, uuid) from public, anon;
grant execute on function private.can_see_active(uuid, uuid) to authenticated;

drop policy if exists last_active_select on public.last_active;
create policy last_active_select on public.last_active for select to authenticated
  using (private.can_see_active((select auth.uid()), user_id));

-- No insert / update / delete for users: the time is only ever written by touch_last_active() below.
revoke all on public.last_active from anon, authenticated;
grant select on public.last_active to authenticated;

-- "I am here now": sets the caller's own time to the server's now(). Security definer, so it can write the
-- row that users cannot write directly; it only ever touches auth.uid()'s row.
create or replace function public.touch_last_active() returns void
language sql volatile security definer set search_path = '' as $$
  insert into public.last_active (user_id, at)
  select (select auth.uid()), now()
  where (select auth.uid()) is not null
  on conflict (user_id) do update set at = excluded.at;
$$;
revoke all on function public.touch_last_active() from public, anon;
grant execute on function public.touch_last_active() to authenticated;

-- Reading someone's time goes through this function, not straight through the table: a re-run of schema.sql
-- takes the table's permissions away (a table read then says "permission denied" and every chat says "Offline"),
-- but it leaves the permissions on functions alone. The rule is the same as the policy above (private.can_see_active).
-- An account an admin has deactivated (admin.sql) reads nothing, like everywhere else.
create or replace function public.last_active_of(_user uuid) returns timestamptz
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  gone boolean := false;
  t timestamptz;
begin
  if me is null or _user is null then return null; end if;
  if to_regprocedure('private.me_deactivated()') is not null then -- only exists once admin.sql has been run
    execute 'select private.me_deactivated()' into gone;
  end if;
  if gone then return null; end if;
  select la.at into t from public.last_active la
   where la.user_id = _user and private.can_see_active(me, _user);
  return t;
end $$;
revoke all on function public.last_active_of(uuid) from public, anon;
grant execute on function public.last_active_of(uuid) to authenticated;

-- The same for a list of people (at most 200 at a time): one row per person you may see who has been active at all.
-- A person missing from the answer is simply not shown (not connected / not chatting / hidden / blocked / never here).
create or replace function public.active_of(_users uuid[]) returns table (user_id uuid, at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  gone boolean := false;
begin
  if me is null or _users is null then return; end if;
  if to_regprocedure('private.me_deactivated()') is not null then
    execute 'select private.me_deactivated()' into gone;
  end if;
  if gone then return; end if;
  return query
    select la.user_id, la.at from public.last_active la
     where la.user_id = any (_users[1:200]) and la.user_id <> me and private.can_see_active(me, la.user_id);
end $$;
revoke all on function public.active_of(uuid[]) from public, anon;
grant execute on function public.active_of(uuid[]) to authenticated;
