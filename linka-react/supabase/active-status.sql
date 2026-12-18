-- =====================================================================
-- LINKA — "Active 20m ago" in chats, like Messenger
-- Run this ONCE in the Supabase SQL editor, after schema.sql. Safe to run again.
--
-- What it adds
--   * last_active                      when each person last had LINKA open (one row per person)
--   * public.touch_last_active()       the app calls this about once a minute while you have LINKA open;
--                                      it can only ever set YOUR time, and always to the server's clock
--   * public.last_active_of(person)    how the app reads someone's time. It follows the rule below, and keeps
--                                      working after a re-run of schema.sql (which takes away the permissions on
--                                      the last_active table, but not on functions)
--
-- Who can see it: you, and the people you have a chat with (unless one of you blocked the other).
-- Nobody else can read when you were last active.
--
-- Until this has been run the app keeps working: a chat simply says "Offline" instead of "Active 20m ago".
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

-- You see your own time, and the time of anyone you have a conversation with, unless either of you blocked the other.
-- conversations stores each pair once with user_a < user_b, so least/greatest finds it with one index lookup.
drop policy if exists last_active_select on public.last_active;
create policy last_active_select on public.last_active for select to authenticated using (
  user_id = (select auth.uid())
  or (
    exists (
      select 1 from public.conversations c
      where c.user_a = least((select auth.uid()), last_active.user_id)
        and c.user_b = greatest((select auth.uid()), last_active.user_id)
    )
    and not private.is_blocked_either((select auth.uid()), last_active.user_id)
  )
);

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
-- but it leaves the permissions on functions alone. The rule is the same as the policy above: your own time, or
-- the time of a person you have a chat with, unless either of you blocked the other. An account an admin has
-- deactivated (admin.sql) reads nothing, like everywhere else.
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
   where la.user_id = _user
     and (_user = me
          or (exists (select 1 from public.conversations c
                       where c.user_a = least(me, _user) and c.user_b = greatest(me, _user))
              and not private.is_blocked_either(me, _user)));
  return t;
end $$;
revoke all on function public.last_active_of(uuid) from public, anon;
grant execute on function public.last_active_of(uuid) to authenticated;
