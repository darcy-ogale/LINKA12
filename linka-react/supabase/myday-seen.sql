-- =====================================================================
-- LINKA — My Day "something new to look at" ring, the same on all your devices
-- Run this ONCE in the Supabase SQL editor, after schema.sql. Safe to run again.
--
-- What it adds
--   * my_day_seen                       up to when you last opened your own My Day (one row per person)
--   * public.my_day_has_new_views()     true when, after that, you added a My Day story or somebody viewed one of them
--   * public.mark_my_day_seen()         the app calls this when you open your own My Day: everything so far
--                                        counts as seen, so the ring around your My Day goes away
--
-- The ring lights up when you post a new My Day (until you open it yourself) and when somebody views it after you last
-- opened it, on any device: open your My Day on your phone and the ring is gone on your computer too.
--
-- Nobody can read or change this table directly, not even you: only the two functions above use it,
-- and they only ever look at YOUR row and YOUR stories.
--
-- Until this has been run the app keeps working: each device remembers on its own, like before.
--
-- NOTE: schema.sql ends by revoking and re-granting privileges, so run this file again after re-running schema.sql.
-- =====================================================================

create table if not exists public.my_day_seen (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  seen_at timestamptz not null
);

-- RLS on and no policies: the table is only reached through the two functions below.
alter table public.my_day_seen enable row level security;
revoke all on public.my_day_seen from anon, authenticated;

-- Since I last opened my My Day: I added a story that is still active, or somebody else viewed one of them.
-- stories_author_idx finds my stories, the story_views primary key (story_id, viewer_id) their views.
create or replace function public.my_day_has_new_views()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  with mark as (
    select coalesce((select m.seen_at from public.my_day_seen m where m.user_id = (select auth.uid())), '-infinity'::timestamptz) as at
  )
  select exists (
    select 1 from public.stories s, mark
    where s.author_id = (select auth.uid()) and s.expires_at > now() and s.created_at > mark.at
  ) or exists (
    select 1
    from public.stories s
    join public.story_views v on v.story_id = s.id, mark
    where s.author_id = (select auth.uid())
      and s.expires_at > now()
      and v.viewer_id <> s.author_id
      and v.viewed_at > mark.at
  );
$$;

-- I opened my own My Day: my stories and every view of them so far count as seen.
-- Uses the newest story's or view's own time (not the clock), and never moves the mark backwards.
create or replace function public.mark_my_day_seen()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  newest timestamptz;
begin
  if me is null then
    return;
  end if;

  select greatest(
           (select max(s.created_at) from public.stories s where s.author_id = me and s.expires_at > now()),
           (select max(v.viewed_at)
              from public.stories s
              join public.story_views v on v.story_id = s.id
             where s.author_id = me and s.expires_at > now() and v.viewer_id <> me))
    into newest;

  if newest is null then
    return; -- no active story: nothing to mark
  end if;

  insert into public.my_day_seen as m (user_id, seen_at)
  values (me, newest)
  on conflict (user_id) do update set seen_at = greatest(m.seen_at, excluded.seen_at);
end;
$$;

revoke all on function public.my_day_has_new_views() from public, anon;
revoke all on function public.mark_my_day_seen() from public, anon;
grant execute on function public.my_day_has_new_views() to authenticated;
grant execute on function public.mark_my_day_seen() to authenticated;
