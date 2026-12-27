-- =====================================================================
-- LINKA — Admin control panel  (the separate page at  /admin)
--
-- Run this whole file in  Supabase → SQL Editor → New query,  after schema.sql and the other add-on
-- files. Safe to run again. Run it AGAIN after any re-run of schema.sql (that file drops every policy in
-- the public schema and resets the grants). When it has run, Results shows "Done: the admin panel is ready."
-- (or a warning to act on).
--
-- What it adds. Everything admin-only lives in the `private` schema, which the Data API does not expose;
-- the panel reaches it only through the public.admin_*() functions, and each one refuses anybody who is
-- not an admin.
--   * private.admins         who may use the control panel
--   * private.deactivated    deactivated accounts: the app signs them out and tells them why, they cannot
--                            read or change anything, and their posts, comments and My Day are hidden from
--                            everyone else until an admin reactivates them
--   * private.violations     violations an admin recorded against a user (category, severity, note, resolved)
--   * private.activity_log   what every user does: sign-ins, posts, edits, deletes, comments, likes, shares,
--                            My Day, messages sent (who to, never the text), unsends, connections, blocks,
--                            profile changes, communities, calls
--   * private.admin_log      everything an admin does in the panel, including every time someone's chat is
--                            opened, with the reason the admin typed
--   * public.my_account_status()   lets the app sign a deactivated person out and show them the reason
--   * badges: Verified, Founder, Co-Founder, Alpha Tester. Founder and Co-Founder are for one person each:
--                            the database refuses to give either to a second person. Alpha Tester is for
--                            5 people at most: the database refuses a 6th
--   * usernames are fixed: people choose theirs when they create their account and can't change it afterwards;
--                            only an admin can (control panel → Users → open them → Change)
--
-- Make an account an admin (use a separate account, not your personal one):
--   1. Supabase → Authentication → Users → Add user → Create new user
--      (an email and a password, and tick "Auto Confirm User")
--   2. Here in the SQL editor:     select private.make_admin('admin@example.com');
--      (it also hides that account from LINKA's search and "People you may know", and the panel leaves admin
--      accounts out of its people counts, the Users list and Activity: find them under Users → Admins)
--   3. Open  https://<your site>/admin  and sign in with that email and password.
-- Take admin access away:          select private.remove_admin('admin@example.com');
--
-- Optional, keep the activity log to the last 180 days (needs the pg_cron extension):
--   select cron.schedule('linka-trim-activity', '15 3 * * *', $$select private.trim_activity_log(180)$$);
-- =====================================================================

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

-- ---------------------------------------------------------------------
-- 1. ADMINS
-- ---------------------------------------------------------------------
create table if not exists private.admins (
  user_id  uuid primary key references auth.users(id) on delete cascade,
  added_at timestamptz not null default now()
);
alter table private.admins enable row level security; -- no policies: only these functions read it

create or replace function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.admins where user_id = (select auth.uid()));
$$;

-- The panel asks this right after signing in.
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_admin();
$$;

-- Every admin function starts with this; it returns the admin's id.
create or replace function private.require_admin() returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'Only admins can do this' using errcode = '42501';
  end if;
  return (select auth.uid());
end $$;

create or replace function private.make_admin(_email text) returns text
language plpgsql security definer set search_path = '' as $$
declare uid uuid;
begin
  select id into uid from auth.users where lower(email) = lower(btrim(_email));
  if uid is null then
    return 'No account uses ' || _email || '. Create it first in Authentication → Users → Add user.';
  end if;
  insert into private.admins (user_id) values (uid) on conflict do nothing;
  update public.profiles set searchable = false where id = uid; -- keep the admin account out of search and suggestions
  return 'Done: ' || _email || ' can now sign in at /admin';
end $$;

create or replace function private.remove_admin(_email text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  delete from private.admins where user_id in (select id from auth.users where lower(email) = lower(btrim(_email)));
  return case when found then 'Done: ' || _email || ' is no longer an admin' else _email || ' was not an admin' end;
end $$;

-- ---------------------------------------------------------------------
-- 2. USERNAMES ARE FIXED
-- People choose their username when they create their account and can't change it afterwards. They no longer
-- have the permission to change it, and this trigger refuses the change even if that permission comes back (an
-- older schema.sql gave it). The panel's admin_set_username() and the SQL editor can still change one.
-- ---------------------------------------------------------------------
revoke update (username) on public.profiles from authenticated, anon;

create or replace function private.keep_username() returns trigger
language plpgsql set search_path = '' as $$
begin
  -- Requests from the app run as the signed-in role (authenticated / anon). The panel's functions run as the
  -- database owner, and so does the SQL editor: those may change it.
  if new.username is distinct from old.username and current_user in ('authenticated', 'anon') then
    raise exception 'Usernames can''t be changed. Ask an admin if yours needs fixing.' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists profiles_keep_username on public.profiles;
create trigger profiles_keep_username before update of username on public.profiles
  for each row execute function private.keep_username();

-- ---------------------------------------------------------------------
-- 3. DEACTIVATED ACCOUNTS
-- ---------------------------------------------------------------------
create table if not exists private.deactivated (
  user_id        uuid primary key references public.profiles(id) on delete cascade,
  reason         text check (char_length(reason) <= 500),
  by_admin       uuid,
  deactivated_at timestamptz not null default now()
);
alter table private.deactivated enable row level security;

create or replace function private.me_deactivated() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.deactivated where user_id = (select auth.uid()));
$$;

create or replace function private.deactivated_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(user_id), '{}') from private.deactivated;
$$;

-- What the app asks after signing in (and when you come back to it): am I deactivated, and why?
create or replace function public.my_account_status() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select jsonb_build_object('deactivated', true, 'reason', d.reason, 'at', d.deactivated_at)
       from private.deactivated d where d.user_id = (select auth.uid())),
    jsonb_build_object('deactivated', false));
$$;

-- A deactivated account can't read or change anything (these policies are "restrictive": they are added on top
-- of every table's own rules, so the existing policies don't change).
do $$
declare t text;
begin
  foreach t in array array['profiles','connections','blocks','community_members','posts','post_likes','comments',
                           'saved_posts','stories','story_views','story_reactions','conversations','messages',
                           'notifications','comment_reactions','message_reactions','message_hides','calls',
                           'profile_photos','last_active','my_day_seen','push_subscriptions']
  loop
    if to_regclass('public.' || t) is not null then
      execute format('drop policy if exists zz_not_deactivated on public.%I', t);
      execute format('create policy zz_not_deactivated on public.%I as restrictive for all to authenticated '
                     'using (not (select private.me_deactivated())) with check (not (select private.me_deactivated()))', t);
    end if;
  end loop;
end $$;

-- ... and nobody else sees their posts, comments or My Day while it is deactivated.
do $$
declare r record;
begin
  for r in select * from (values ('posts', 'author_id'), ('comments', 'author_id'), ('stories', 'author_id')) v(t, c) loop
    if to_regclass('public.' || r.t) is not null then
      execute format('drop policy if exists zz_hide_deactivated on public.%I', r.t);
      execute format('create policy zz_hide_deactivated on public.%I as restrictive for select to authenticated '
                     'using (not (%I = any ((select private.deactivated_ids())::uuid[])))', r.t, r.c);
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 4. VIOLATIONS
-- ---------------------------------------------------------------------
create table if not exists private.violations (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  category    text not null check (category in ('spam','harassment','hate','nudity','violence','scam','impersonation','other')),
  severity    text not null default 'medium' check (severity in ('low','medium','high')),
  note        text check (char_length(note) <= 1000),
  created_by  uuid,
  created_at  timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid,
  resolution  text check (char_length(resolution) <= 500)
);
create index if not exists violations_user_idx on private.violations (user_id, created_at desc);
create index if not exists violations_open_idx on private.violations (created_at desc) where resolved_at is null;
alter table private.violations enable row level security;

-- ---------------------------------------------------------------------
-- 5. ACTIVITY LOG  (written only by the triggers below)
-- No foreign keys on purpose: the history stays even if the account is deleted later.
-- ---------------------------------------------------------------------
create table if not exists private.activity_log (
  id          bigint generated always as identity primary key,
  user_id     uuid not null,
  action      text not null,
  target_id   uuid,
  target_user uuid,
  detail      text,
  created_at  timestamptz not null default now()
);
create index if not exists activity_user_idx on private.activity_log (user_id, id desc);
create index if not exists activity_time_idx on private.activity_log (created_at);
alter table private.activity_log enable row level security;

create or replace function private.log_act(_user uuid, _action text, _target uuid default null,
                                           _target_user uuid default null, _detail text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if _user is null then return; end if;
  insert into private.activity_log (user_id, action, target_id, target_user, detail)
  values (_user, _action, _target, _target_user, left(nullif(btrim(_detail), ''), 200));
end $$;

create or replace function private.trim_activity_log(keep_days int default 180) returns void
language sql security definer set search_path = '' as $$
  delete from private.activity_log where created_at < now() - make_interval(days => greatest(keep_days, 7));
$$;

-- Each trigger catches its own errors: writing the log must never stop the action itself.

create or replace function private.act_posts() returns trigger
language plpgsql security definer set search_path = '' as $$
declare j jsonb; orig uuid;
begin
  if tg_op = 'INSERT' then
    j := to_jsonb(new);
    if coalesce((j->>'is_share')::boolean, false) then
      select author_id into orig from public.posts where id = (j->>'shared_post_id')::uuid;
      perform private.log_act(new.author_id, 'post_shared', new.id, orig, new.body);
    else
      perform private.log_act(new.author_id, 'post_created', new.id, null,
        coalesce(nullif(btrim(new.body), ''), case when cardinality(new.images) > 0 then '[photo]' end));
    end if;
  elsif tg_op = 'UPDATE' then
    if new.body is distinct from old.body or new.images is distinct from old.images or new.audience is distinct from old.audience then
      perform private.log_act(new.author_id, 'post_edited', new.id, null, new.body);
    end if;
  elsif (select auth.uid()) = old.author_id then
    perform private.log_act(old.author_id, 'post_deleted', old.id, null, coalesce(old.body, '[photo]'));
  end if;
  return null;
exception when others then return null;
end $$;

create or replace function private.act_comments() returns trigger
language plpgsql security definer set search_path = '' as $$
declare owner uuid;
begin
  if tg_op = 'INSERT' then
    select author_id into owner from public.posts where id = new.post_id;
    perform private.log_act(new.author_id, 'commented', new.post_id, owner, new.body);
  elsif (select auth.uid()) = old.author_id then
    perform private.log_act(old.author_id, 'comment_deleted', old.post_id, null, old.body);
  end if;
  return null;
exception when others then return null;
end $$;

create or replace function private.act_likes() returns trigger
language plpgsql security definer set search_path = '' as $$
declare owner uuid;
begin
  select author_id into owner from public.posts where id = new.post_id;
  perform private.log_act(new.user_id, 'liked_post', new.post_id, owner, null);
  return null;
exception when others then return null;
end $$;

create or replace function private.act_stories() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.log_act(new.author_id, 'my_day_added', new.id, null,
    coalesce(nullif(btrim(new.text_content), ''), nullif(btrim(new.caption), ''), '[' || new.kind || ']'));
  return null;
exception when others then return null;
end $$;

create or replace function private.act_story_reactions() returns trigger
language plpgsql security definer set search_path = '' as $$
declare owner uuid;
begin
  select author_id into owner from public.stories where id = new.story_id;
  perform private.log_act(new.user_id, 'my_day_reacted', new.story_id, owner, new.reaction);
  return null;
exception when others then return null;
end $$;

create or replace function private.act_messages() returns trigger
language plpgsql security definer set search_path = '' as $$
declare other uuid; j jsonb := to_jsonb(new);
begin
  select case when c.user_a = new.sender_id then c.user_b else c.user_a end into other
    from public.conversations c where c.id = new.conversation_id;
  if tg_op = 'INSERT' then
    -- never the text of the message: only that one was sent, to whom, and whether it was a photo / forwarded
    perform private.log_act(new.sender_id, 'message_sent', new.conversation_id, other,
      concat_ws(', ', case when new.image_url is not null then 'photo' end,
                      case when coalesce((j->>'forwarded')::boolean, false) then 'forwarded' end));
  elsif (j->>'unsent_at') is not null and (to_jsonb(old)->>'unsent_at') is null then
    perform private.log_act(new.sender_id, 'message_unsent', new.conversation_id, other, null);
  end if;
  return null;
exception when others then return null;
end $$;

create or replace function private.act_connections() returns trigger
language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid());
begin
  if tg_op = 'INSERT' then
    perform private.log_act(new.requester_id, 'connection_requested', new.id, new.addressee_id, null);
  elsif tg_op = 'UPDATE' then
    if new.status = 'accepted' and old.status is distinct from 'accepted' then
      perform private.log_act(new.addressee_id, 'connection_accepted', new.id, new.requester_id, null);
    end if;
  elsif me in (old.requester_id, old.addressee_id) then
    perform private.log_act(me,
      case when old.status = 'accepted' then 'connection_removed'
           when me = old.requester_id then 'request_canceled' else 'request_declined' end,
      old.id, case when me = old.requester_id then old.addressee_id else old.requester_id end, null);
  end if;
  return null;
exception when others then return null;
end $$;

create or replace function private.act_blocks() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform private.log_act(new.blocker_id, 'blocked_user', null, new.blocked_id, null);
  elsif (select auth.uid()) = old.blocker_id then
    perform private.log_act(old.blocker_id, 'unblocked_user', null, old.blocked_id, null);
  end if;
  return null;
exception when others then return null;
end $$;

create or replace function private.act_communities() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform private.log_act(new.user_id, 'joined_community', null, null, new.community);
  elsif (select auth.uid()) = old.user_id then
    perform private.log_act(old.user_id, 'left_community', null, null, old.community);
  end if;
  return null;
exception when others then return null;
end $$;

create or replace function private.act_profiles() returns trigger
language plpgsql security definer set search_path = '' as $$
declare ch text[];
begin
  if tg_op = 'INSERT' then
    perform private.log_act(new.id, 'joined', null, null, '@' || new.username);
  elsif (select auth.uid()) = new.id then -- only changes people make themselves (not an admin's badge change)
    ch := array_remove(array[
      case when new.full_name  is distinct from old.full_name  then 'name' end,
      case when new.username   is distinct from old.username   then 'username' end,
      case when new.bio        is distinct from old.bio        then 'bio' end,
      case when new.avatar_url is distinct from old.avatar_url then 'profile photo' end,
      case when new.cover_url  is distinct from old.cover_url  then 'cover photo' end,
      case when (new.location, new.occupation, new.website, new.relationship_status) is distinct from (old.location, old.occupation, old.website, old.relationship_status) then 'details' end
    ], null);
    if cardinality(ch) > 0 then
      perform private.log_act(new.id, 'profile_updated', null, null, array_to_string(ch, ', '));
    end if;
  end if;
  return null;
exception when others then return null;
end $$;

create or replace function private.act_calls() returns trigger
language plpgsql security definer set search_path = '' as $$
declare j jsonb := to_jsonb(new);
begin
  perform private.log_act((j->>'caller_id')::uuid, 'call_started', (j->>'conversation_id')::uuid,
                          (j->>'callee_id')::uuid, j->>'kind');
  return null;
exception when others then return null;
end $$;

create or replace function private.act_sign_in() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.last_sign_in_at is not null and new.last_sign_in_at is distinct from old.last_sign_in_at then
    perform private.log_act(new.id, 'signed_in', null, null, null);
  end if;
  return null;
exception when others then return null;
end $$;

-- the triggers (only on tables that exist: some come from the optional add-on files)
do $$
declare r record;
begin
  for r in select * from (values
      ('posts',             'after insert or update or delete', 'act_posts'),
      ('comments',          'after insert or delete',           'act_comments'),
      ('post_likes',        'after insert',                     'act_likes'),
      ('stories',           'after insert',                     'act_stories'),
      ('story_reactions',   'after insert',                     'act_story_reactions'),
      ('messages',          'after insert',                     'act_messages'),
      ('connections',       'after insert or update or delete', 'act_connections'),
      ('blocks',            'after insert or delete',           'act_blocks'),
      ('community_members', 'after insert or delete',           'act_communities'),
      ('profiles',          'after insert or update',           'act_profiles'),
      ('calls',             'after insert',                     'act_calls')) v(t, ev, fn)
  loop
    if to_regclass('public.' || r.t) is not null then
      execute format('drop trigger if exists linka_activity on public.%I', r.t);
      execute format('create trigger linka_activity %s on public.%I for each row execute function private.%I()', r.ev, r.t, r.fn);
    end if;
  end loop;
  -- "Delete for everyone" (message-actions.sql) sets messages.unsent_at
  execute 'drop trigger if exists linka_activity_unsend on public.messages';
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'messages' and column_name = 'unsent_at') then
    execute 'create trigger linka_activity_unsend after update of unsent_at on public.messages '
            'for each row execute function private.act_messages()';
  end if;
end $$;

drop trigger if exists linka_activity_sign_in on auth.users;
create trigger linka_activity_sign_in after update of last_sign_in_at on auth.users
  for each row execute function private.act_sign_in();

-- ---------------------------------------------------------------------
-- 6. ADMIN LOG  (what admins do in the panel)
-- ---------------------------------------------------------------------
create table if not exists private.admin_log (
  id          bigint generated always as identity primary key,
  admin_id    uuid not null,
  action      text not null,
  target_user uuid,
  target_id   uuid,
  detail      text,
  created_at  timestamptz not null default now()
);
create index if not exists admin_log_target_idx on private.admin_log (target_user, id desc);
alter table private.admin_log enable row level security;

create or replace function private.admin_note(_admin uuid, _action text, _user uuid, _target uuid, _detail text) returns void
language sql security definer set search_path = '' as $$
  insert into private.admin_log (admin_id, action, target_user, target_id, detail)
  values (_admin, _action, _user, _target, left(_detail, 600));
$$;

-- a display name for an admin (their profile name, else their email)
create or replace function private.admin_name(_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((select full_name from public.profiles where id = _id), (select email::text from auth.users where id = _id), 'Admin');
$$;

-- ---------------------------------------------------------------------
-- 7. WHAT THE PANEL CALLS
-- ---------------------------------------------------------------------

-- Dashboard numbers
create or replace function public.admin_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return jsonb_build_object(
    -- admin accounts are not LINKA users: they are not counted
    'users',           (select count(*) from public.profiles p
                         where not exists (select 1 from private.admins ad where ad.user_id = p.id)),
    'new_7d',          (select count(*) from public.profiles p where p.created_at > now() - interval '7 days'
                           and not exists (select 1 from private.admins ad where ad.user_id = p.id)),
    'active_24h',      (select count(distinct a.user_id) from private.activity_log a where a.created_at > now() - interval '24 hours'
                           and not exists (select 1 from private.admins ad where ad.user_id = a.user_id)),
    'posts_24h',       (select count(*) from public.posts where created_at > now() - interval '24 hours'),
    'messages_24h',    (select count(*) from public.messages where created_at > now() - interval '24 hours'),
    'open_violations', (select count(*) from private.violations where resolved_at is null),
    'flagged_users',   (select count(distinct user_id) from private.violations where resolved_at is null),
    'deactivated',     (select count(*) from private.deactivated));
end $$;

-- When someone last had LINKA open (the app records it every minute while it is on screen: active-status.sql).
-- null if that file was never run, so the panel still works without it.
create or replace function private.last_active_at(_id uuid) returns timestamptz
language plpgsql stable security definer set search_path = '' as $$
declare t timestamptz;
begin
  if to_regclass('public.last_active') is null then return null; end if;
  execute 'select at from public.last_active where user_id = $1' into t using _id;
  return t;
end $$;

-- People: search by name, @username or email; filter all / new / violations / deactivated / badges / admins
drop function if exists public.admin_users(text, text, int, int); -- its columns changed (last_active_at)
create or replace function public.admin_users(_q text default '', _filter text default 'all', _limit int default 50, _offset int default 0)
returns table (id uuid, username text, full_name text, avatar_url text, badges text[], email text, joined_at timestamptz,
               last_sign_in_at timestamptz, last_action_at timestamptz, deactivated_at timestamptz,
               open_violations int, total_violations int, is_admin boolean, last_active_at timestamptz, total bigint)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  q text := nullif(btrim(coalesce(_q, '')), '');
  pat text;
begin
  perform private.require_admin();
  pat := '%' || replace(replace(replace(coalesce(q, ''), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  return query
  with base as (
    select p.id, p.username, p.full_name, p.avatar_url, p.badges, u.email::text as email, p.created_at as joined_at,
           u.last_sign_in_at,
           (select a.created_at from private.activity_log a where a.user_id = p.id order by a.id desc limit 1) as last_action_at,
           d.deactivated_at,
           (select count(*)::int from private.violations v where v.user_id = p.id and v.resolved_at is null) as open_violations,
           (select count(*)::int from private.violations v where v.user_id = p.id) as total_violations,
           exists (select 1 from private.admins ad where ad.user_id = p.id) as is_admin,
           private.last_active_at(p.id) as last_active_at
      from public.profiles p
      left join auth.users u on u.id = p.id
      left join private.deactivated d on d.user_id = p.id
     where q is null or p.username ilike pat or p.full_name ilike pat or u.email ilike pat
  )
  select b.id, b.username, b.full_name, b.avatar_url, b.badges, b.email, b.joined_at, b.last_sign_in_at, b.last_action_at,
         b.deactivated_at, b.open_violations, b.total_violations, b.is_admin, b.last_active_at, count(*) over () as total
    from base b
   where case coalesce(_filter, 'all')
           when 'admins'      then b.is_admin
           -- every other list (Everyone too) is LINKA's users: admin accounts are left out
           when 'deactivated' then not b.is_admin and b.deactivated_at is not null
           when 'violations'  then not b.is_admin and b.open_violations > 0
           when 'badged'      then not b.is_admin and cardinality(b.badges) > 0
           when 'new'         then not b.is_admin and b.joined_at > now() - interval '7 days'
           else not b.is_admin end
   order by case when _filter = 'violations' then b.open_violations end desc nulls last, b.joined_at desc
   limit greatest(1, least(coalesce(_limit, 50), 200)) offset greatest(0, coalesce(_offset, 0));
end $$;

-- One person: profile, account details and numbers
create or replace function public.admin_user(_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r jsonb;
begin
  perform private.require_admin();
  select jsonb_build_object(
    'profile',            to_jsonb(p),
    'email',              u.email,
    'phone',              nullif(u.phone, ''),
    'signed_up_at',       coalesce(u.created_at, p.created_at),
    'last_sign_in_at',    u.last_sign_in_at,
    'email_confirmed_at', u.email_confirmed_at,
    'providers',          coalesce(u.raw_app_meta_data->'providers', '[]'::jsonb),
    'birth_date',         u.raw_user_meta_data->>'birth_date',
    'is_admin',           exists (select 1 from private.admins ad where ad.user_id = p.id),
    -- who has the one-person badges now, so the panel can say "Already on ..."
    'badge_holders',      (select coalesce(jsonb_object_agg(v.badge, jsonb_build_object('id', h.id, 'username', h.username, 'full_name', h.full_name)), '{}'::jsonb)
                             from (values ('founder'), ('co_founder')) v(badge)
                             cross join lateral (select x.id, x.username, x.full_name from public.profiles x
                                                  where x.badges @> array[v.badge] order by x.created_at limit 1) h),
    -- Alpha Tester: everyone who has it, and how many people may
    'alpha_testers',      (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'username', x.username, 'full_name', x.full_name)
                                                     order by x.created_at, x.username), '[]'::jsonb)
                             from public.profiles x where x.badges @> '{alpha_tester}'),
    'alpha_tester_max',   private.alpha_tester_max(),
    'deactivated',      (select jsonb_build_object('reason', d.reason, 'at', d.deactivated_at, 'by', private.admin_name(d.by_admin))
                             from private.deactivated d where d.user_id = p.id),
    'last_action_at',     (select a.created_at from private.activity_log a where a.user_id = p.id order by a.id desc limit 1),
    'last_active_at',     private.last_active_at(p.id),
    'counts', jsonb_build_object(
      'posts',           (select count(*) from public.posts x where x.author_id = p.id),
      'comments',        (select count(*) from public.comments x where x.author_id = p.id),
      'likes',           (select count(*) from public.post_likes x where x.user_id = p.id),
      'messages',        (select count(*) from public.messages x where x.sender_id = p.id),
      'chats',           (select count(*) from public.conversations x where p.id in (x.user_a, x.user_b)),
      'connections',     (select count(*) from public.connections x where x.status = 'accepted' and p.id in (x.requester_id, x.addressee_id)),
      'blocked',         (select count(*) from public.blocks x where x.blocker_id = p.id),
      'violations',      (select count(*) from private.violations x where x.user_id = p.id),
      'open_violations', (select count(*) from private.violations x where x.user_id = p.id and x.resolved_at is null)))
    into r
    from public.profiles p
    left join auth.users u on u.id = p.id
   where p.id = _id;
  if r is null then raise exception 'User not found' using errcode = 'P0002'; end if;
  return r;
end $$;

-- Founder and Co-Founder are for one person each. These indexes make the database itself refuse a second one,
-- however it is given (the panel or the SQL editor). If several people already have one, the index can't be made
-- yet: the result at the end of this file says who, and the panel still refuses to give it to anyone new.
do $$
declare r record; n int; who text;
begin
  for r in select * from (values ('founder', 'profiles_one_founder'), ('co_founder', 'profiles_one_co_founder')) v(badge, idx) loop
    select count(*), string_agg('@' || username, ', ' order by username) into n, who
      from public.profiles where badges @> array[r.badge];
    if n <= 1 then
      execute format('create unique index if not exists %I on public.profiles ((true)) where badges @> array[%L]::text[]', r.idx, r.badge);
    else
      raise warning '% is on % accounts (%): keep it on one person, then run this file again', r.badge, n, who;
    end if;
  end loop;
end $$;

-- Alpha Tester is for 5 people at most. The database itself refuses a 6th, however it is given (the panel or
-- the SQL editor), and says who has it. Taking it off someone frees a place.
create or replace function private.alpha_tester_max() returns int
language sql immutable set search_path = '' as $$ select 5 $$;

create or replace function private.alpha_tester_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  most int := private.alpha_tester_max();
  n int;
  who text;
begin
  if new.badges @> '{alpha_tester}' and (tg_op = 'INSERT' or not coalesce(old.badges, '{}') @> '{alpha_tester}') then
    -- one at a time, so two admins can't each give away the last place at the same moment
    perform pg_advisory_xact_lock(hashtext('linka_alpha_tester'));
    select count(*), string_agg(coalesce(nullif(btrim(x.full_name), ''), '@' || x.username), ', ' order by x.created_at, x.username)
      into n, who
      from public.profiles x where x.id <> new.id and x.badges @> '{alpha_tester}';
    if n >= most then
      raise exception 'Alpha Tester is already on % people (%). Only % people can have it: take it off one of them first.',
        n, who, most using errcode = '23514';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists profiles_alpha_tester_max on public.profiles;
create trigger profiles_alpha_tester_max before insert or update of badges on public.profiles
  for each row execute function private.alpha_tester_limit();

-- Badges (the ones the app has pictures for)
create or replace function public.admin_set_badges(_id uuid, _badges text[]) returns text[]
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_admin();
  clean text[];
  before text[];
  one text;
  holder text;
begin
  select coalesce(array_agg(distinct b order by b), '{}') into clean
    from unnest(coalesce(_badges, '{}')) b where b in ('verified', 'founder', 'co_founder', 'alpha_tester');
  select badges into before from public.profiles where id = _id for update;
  if not found then raise exception 'User not found' using errcode = 'P0002'; end if;
  -- a one-person badge they don't have yet: refuse if somebody else has it, and say who
  foreach one in array array['founder', 'co_founder'] loop
    holder := null;
    if one = any (clean) and not (one = any (coalesce(before, '{}'))) then
      select coalesce(nullif(btrim(x.full_name), ''), '@' || x.username) into holder
        from public.profiles x where x.id <> _id and x.badges @> array[one] limit 1;
      if holder is not null then
        raise exception '% is already on %. Only one person can have it: take it off them first.',
          case one when 'founder' then 'Founder' else 'Co-Founder' end, holder using errcode = '23505';
      end if;
    end if;
  end loop;
  if before is distinct from clean then
    begin
      update public.profiles set badges = clean where id = _id;
    exception when unique_violation then -- another admin gave it to someone else at the same moment
      raise exception 'Someone else got that badge just now. Reload the page to see who.' using errcode = '23505';
    end;
    perform private.admin_note(me, 'badges_changed', _id, null,
      coalesce(nullif(array_to_string(clean, ', '), ''), 'none') || ' (was ' || coalesce(nullif(array_to_string(before, ', '), ''), 'none') || ')');
  end if;
  return clean;
end $$;

-- Change someone's username (people can't change their own). Recorded in the admin log with the old one.
create or replace function public.admin_set_username(_id uuid, _username text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_admin();
  u text := ltrim(lower(btrim(coalesce(_username, ''))), '@');
  before text;
begin
  if u !~ '^[a-z0-9_]{3,30}$' then
    raise exception 'A username is 3–30 characters: letters, numbers and underscores.' using errcode = '22023';
  end if;
  select username into before from public.profiles where id = _id for update;
  if not found then raise exception 'User not found' using errcode = 'P0002'; end if;
  if before = u then return u; end if;
  if exists (select 1 from public.profiles where username = u) then
    raise exception '@% is taken by someone else.', u using errcode = '23505';
  end if;
  begin
    update public.profiles set username = u where id = _id;
  exception when unique_violation then -- someone took it at the same moment
    raise exception '@% is taken by someone else.', u using errcode = '23505';
  end;
  perform private.admin_note(me, 'username_changed', _id, null, '@' || u || ' (was @' || before || ')');
  return u;
end $$;

-- Deactivate / reactivate
create or replace function public.admin_deactivate(_id uuid, _reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_admin();
  r text := nullif(btrim(coalesce(_reason, '')), '');
begin
  if r is null then raise exception 'Write the reason for deactivating this account' using errcode = '22023'; end if;
  if _id = me then raise exception 'You cannot deactivate your own account' using errcode = '22023'; end if;
  if exists (select 1 from private.admins where user_id = _id) then
    raise exception 'This account is an admin. Remove their admin access first.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.profiles where id = _id) then raise exception 'User not found' using errcode = 'P0002'; end if;
  insert into private.deactivated (user_id, reason, by_admin) values (_id, left(r, 500), me)
  on conflict (user_id) do update set reason = excluded.reason, by_admin = excluded.by_admin, deactivated_at = now();
  -- sign them out on every device (if this project lets the database do that; the policies above already block them)
  begin
    delete from auth.sessions where user_id = _id;
  exception when others then null;
  end;
  perform private.admin_note(me, 'deactivated', _id, null, r);
end $$;

create or replace function public.admin_reactivate(_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_admin();
begin
  delete from private.deactivated where user_id = _id;
  if found then perform private.admin_note(me, 'reactivated', _id, null, null); end if;
end $$;

-- Violations
create or replace function public.admin_add_violation(_id uuid, _category text, _severity text, _note text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_admin();
  vid uuid;
begin
  if not exists (select 1 from public.profiles where id = _id) then raise exception 'User not found' using errcode = 'P0002'; end if;
  insert into private.violations (user_id, category, severity, note, created_by)
  values (_id, _category, coalesce(_severity, 'medium'), left(nullif(btrim(coalesce(_note, '')), ''), 1000), me)
  returning id into vid;
  perform private.admin_note(me, 'violation_added', _id, vid,
    _category || ' (' || coalesce(_severity, 'medium') || ')' || coalesce(': ' || nullif(btrim(coalesce(_note, '')), ''), ''));
  return vid;
end $$;

create or replace function public.admin_resolve_violation(_vid uuid, _resolution text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_admin();
  who uuid;
begin
  update private.violations
     set resolved_at = now(), resolved_by = me, resolution = left(nullif(btrim(coalesce(_resolution, '')), ''), 500)
   where id = _vid and resolved_at is null
  returning user_id into who;
  if who is null then raise exception 'That violation is already resolved or does not exist' using errcode = 'P0002'; end if;
  perform private.admin_note(me, 'violation_resolved', who, _vid, nullif(btrim(coalesce(_resolution, '')), ''));
end $$;

create or replace function public.admin_violations(_status text default 'open', _user uuid default null,
                                                   _limit int default 50, _offset int default 0)
returns table (id uuid, user_id uuid, username text, full_name text, avatar_url text, category text, severity text,
               note text, created_at timestamptz, created_by_name text, resolved_at timestamptz, resolved_by_name text,
               resolution text, total bigint)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.require_admin();
  return query
  select v.id, v.user_id, p.username, p.full_name, p.avatar_url, v.category, v.severity, v.note, v.created_at,
         private.admin_name(v.created_by), v.resolved_at, case when v.resolved_by is not null then private.admin_name(v.resolved_by) end,
         v.resolution, count(*) over ()
    from private.violations v
    join public.profiles p on p.id = v.user_id
   where (_user is null or v.user_id = _user)
     and case coalesce(_status, 'open') when 'open' then v.resolved_at is null
                                        when 'resolved' then v.resolved_at is not null else true end
   order by v.created_at desc
   limit greatest(1, least(coalesce(_limit, 50), 200)) offset greatest(0, coalesce(_offset, 0));
end $$;

-- Activity: everyone, or one person; optionally only some kinds of action. Pages go backwards by id.
create or replace function public.admin_activity(_user uuid default null, _actions text[] default null,
                                                 _before bigint default null, _limit int default 50)
returns table (id bigint, user_id uuid, username text, full_name text, avatar_url text, action text, target_id uuid,
               target_user uuid, target_username text, target_name text, detail text, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.require_admin();
  return query
  select a.id, a.user_id, p.username, p.full_name, p.avatar_url, a.action, a.target_id, a.target_user,
         t.username, t.full_name, a.detail, a.created_at
    from private.activity_log a
    left join public.profiles p on p.id = a.user_id
    left join public.profiles t on t.id = a.target_user
   where (_user is null or a.user_id = _user)
     and (_user is not null or not exists (select 1 from private.admins ad where ad.user_id = a.user_id))
     and (_actions is null or cardinality(_actions) = 0 or a.action = any (_actions))
     and (_before is null or a.id < _before)
   order by a.id desc
   limit greatest(1, least(coalesce(_limit, 50), 200));
end $$;

-- Someone's chats (the list of people they talk to). Opening this is recorded in the admin log.
create or replace function public.admin_conversations(_id uuid)
returns table (conversation_id uuid, other_id uuid, other_username text, other_name text, other_avatar text,
               messages bigint, last_message_at timestamptz)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare me uuid := private.require_admin();
begin
  perform private.admin_note(me, 'viewed_chats', _id, null, null);
  return query
  select c.id, o.id, o.username, o.full_name, o.avatar_url,
         (select count(*) from public.messages m where m.conversation_id = c.id), c.last_message_at
    from public.conversations c
    join public.profiles o on o.id = case when c.user_a = _id then c.user_b else c.user_a end
   where _id in (c.user_a, c.user_b)
   order by c.last_message_at desc nulls last, c.created_at desc;
end $$;

-- The messages of one chat. A reason is required, and every call is recorded in the admin log with it.
create or replace function public.admin_messages(_conversation uuid, _reason text, _before timestamptz default null,
                                                 _limit int default 200)
returns table (id uuid, sender_id uuid, body text, image_url text, created_at timestamptz, read_at timestamptz,
               unsent_at timestamptz, forwarded boolean, reply_to uuid)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  me uuid := private.require_admin();
  r text := nullif(btrim(coalesce(_reason, '')), '');
  a uuid; b uuid;
begin
  if r is null or char_length(r) < 3 then
    raise exception 'Write the reason for opening this chat' using errcode = '22023';
  end if;
  select c.user_a, c.user_b into a, b from public.conversations c where c.id = _conversation;
  if a is null then raise exception 'Chat not found' using errcode = 'P0002'; end if;
  perform private.admin_note(me, 'read_messages', a, _conversation,
    '@' || coalesce((select username from public.profiles where id = a), '?') || ' and @' ||
    coalesce((select username from public.profiles where id = b), '?') || ' — ' || r);
  return query
  select x.id, x.sender_id, x.body, x.image_url, x.created_at, x.read_at,
         (x.j->>'unsent_at')::timestamptz, coalesce((x.j->>'forwarded')::boolean, false), (x.j->>'reply_to')::uuid
    from (select m.*, to_jsonb(m) as j from public.messages m
           where m.conversation_id = _conversation and (_before is null or m.created_at < _before)
           order by m.created_at desc
           limit greatest(1, least(coalesce(_limit, 200), 500))) x
   order by x.created_at;
end $$;

-- Someone's posts (every audience, including "Only me")
create or replace function public.admin_posts(_id uuid, _before timestamptz default null, _limit int default 30)
returns table (id uuid, body text, images text[], audience text, community text, created_at timestamptz,
               edited_at timestamptz, likes bigint, comments bigint, is_share boolean)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.require_admin();
  return query
  select x.id, x.body, x.images, x.audience, x.community, x.created_at, x.edited_at,
         (select count(*) from public.post_likes l where l.post_id = x.id),
         (select count(*) from public.comments c where c.post_id = x.id),
         coalesce((to_jsonb(x)->>'is_share')::boolean, false)
    from public.posts x
   where x.author_id = _id and (_before is null or x.created_at < _before)
   order by x.created_at desc
   limit greatest(1, least(coalesce(_limit, 30), 100));
end $$;

-- Remove a post that breaks the rules (recorded with the reason and the start of the post)
create or replace function public.admin_delete_post(_post uuid, _reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_admin();
  r text := nullif(btrim(coalesce(_reason, '')), '');
  who uuid; txt text;
begin
  if r is null then raise exception 'Write the reason for removing this post' using errcode = '22023'; end if;
  delete from public.posts where id = _post returning author_id, body into who, txt;
  if who is null then raise exception 'Post not found' using errcode = 'P0002'; end if;
  perform private.admin_note(me, 'post_removed', who, _post, r || coalesce(' — "' || left(txt, 140) || '"', ''));
end $$;

-- The admin log
create or replace function public.admin_actions(_user uuid default null, _before bigint default null, _limit int default 50)
returns table (id bigint, admin_id uuid, admin_name text, action text, target_user uuid, target_username text,
               target_name text, target_id uuid, detail text, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.require_admin();
  return query
  select l.id, l.admin_id, private.admin_name(l.admin_id), l.action, l.target_user, t.username, t.full_name,
         l.target_id, l.detail, l.created_at
    from private.admin_log l
    left join public.profiles t on t.id = l.target_user
   where (_user is null or l.target_user = _user)
     and (_before is null or l.id < _before)
   order by l.id desc
   limit greatest(1, least(coalesce(_limit, 50), 200));
end $$;

-- ---------------------------------------------------------------------
-- 8. WHO MAY CALL WHAT
-- ---------------------------------------------------------------------
do $$
declare f regprocedure;
begin
  -- the panel's functions and the two the app uses: signed-in people only (each admin_* checks for an admin itself)
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and (p.proname like 'admin\_%' or p.proname in ('is_admin', 'my_account_status'))
  loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  -- the private helpers: nobody calls these directly (make_admin / remove_admin only from the SQL editor)
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'private'
              and p.proname in ('is_admin', 'require_admin', 'make_admin', 'remove_admin', 'me_deactivated', 'deactivated_ids',
                                'log_act', 'trim_activity_log', 'admin_note', 'admin_name', 'act_posts', 'act_comments',
                                'act_likes', 'act_stories', 'act_story_reactions', 'act_messages', 'act_connections',
                                'act_blocks', 'act_communities', 'act_profiles', 'act_calls', 'act_sign_in',
                                'keep_username', 'last_active_at', 'alpha_tester_max', 'alpha_tester_limit')
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
end $$;
-- the "deactivated" policies run as the signed-in person, so they need these two
grant execute on function private.me_deactivated(), private.deactivated_ids() to authenticated;
revoke all on private.admins, private.deactivated, private.violations, private.activity_log, private.admin_log
  from public, anon, authenticated;

-- "Is this add-on installed but without its permissions?" (used by the line below; never called from the app)
create or replace function private.addon_lost(_tbl text) returns boolean
language sql stable set search_path = '' as $$
  select to_regclass(_tbl) is not null
     and (not has_table_privilege('authenticated', to_regclass(_tbl), 'select')
          or not exists (select 1 from pg_policies p
                          where p.schemaname = 'public' and p.tablename = split_part(_tbl, '.', 2)));
$$;
revoke execute on function private.addon_lost(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 9. DONE  (this is the line the SQL editor shows under Results)
-- ---------------------------------------------------------------------
select concat_ws(E'\n',
  coalesce(
  (select string_agg(w.line, E'\n') from (
     select format('Warning: %s is on %s accounts (%s). Only one person may have it: take it off the others '
                   '(control panel → Users → open them → Badges), then run this file again.', d.label, d.n, d.who) as line
       from (select v.label, count(*) as n, string_agg('@' || p.username, ', ' order by p.username) as who
               from (values ('founder', 'Founder'), ('co_founder', 'Co-Founder')) v(badge, label)
               join public.profiles p on p.badges @> array[v.badge]
              group by v.label
             having count(*) > 1) d
     union all
     select format('Warning: Alpha Tester is on %s accounts (%s). Only %s people may have it: take it off %s of them '
                   '(control panel → Users → open them → Badges).', a.n, a.who, private.alpha_tester_max(), a.n - private.alpha_tester_max())
       from (select count(*) as n, string_agg('@' || p.username, ', ' order by p.username) as who
               from public.profiles p where p.badges @> '{alpha_tester}') a
      where a.n > private.alpha_tester_max()) w),
  'Done: the admin panel is ready.'),
  -- "Active 20m ago" in chats comes from active-status.sql: say so if it is missing, or if a re-run of schema.sql
  -- took its permissions away (chats would then say "Offline" for everyone, and nothing else would tell you)
  case
    when to_regclass('public.last_active') is null then
      'Note: "Active 20m ago" in chats is not set up yet (chats say "Offline"). Run supabase/active-status.sql.'
    when not has_table_privilege('authenticated', 'public.last_active', 'select')
      or not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'last_active'
                                                 and policyname = 'last_active_select') then
      'Warning: "Active 20m ago" in chats can''t be read right now, so chats say "Offline" (re-running schema.sql removes its permissions). Run supabase/active-status.sql again.'
  end,
  -- the same for the other add-on features: running schema.sql on its own takes away their permissions and their policies,
  -- and then calls, reactions, "delete for me" and profile pictures fail with "You are not allowed to do that" until
  -- the file that belongs to each one is run again. all.sql does all of them in one go.
  (select 'Warning: ' || string_agg(f.label, ', ' order by f.label) || ' lost their permissions (running schema.sql on its own removes them). '
          || 'Run supabase/all.sql (the whole file) in the SQL Editor to give them back.'
     from (values
       ('voice and video calls',       private.addon_lost('public.calls')),
       ('reactions on comments',       private.addon_lost('public.comment_reactions')),
       ('reactions in chats',          private.addon_lost('public.message_reactions')),
       ('delete for me in chats',      private.addon_lost('public.message_hides')),
       ('profile picture history',     private.addon_lost('public.profile_photos'))
     ) f(label, lost)
    where f.lost)) as result;
