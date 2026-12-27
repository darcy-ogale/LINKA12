-- =====================================================================
-- LINKA: EVERYTHING IN ONE FILE (generated, do not edit)
--
-- Run this one file in the Supabase SQL Editor to set up the whole database, or to put it right again:
--   * It is safe to run as often as you like. Nothing you posted, sent or saved is touched.
--   * Run it whenever calls, reactions, "Delete for me" and similar start saying "not allowed" or "run supabase/....sql":
--     running schema.sql on its own removes their permissions, and this file gives them back.
--   * The last result it shows is the control panel's check: "Done: the admin panel is ready." is what you want to see.
--
-- It is the files below, one after the other, in this order:
--   schema.sql
--   calls.sql
--   photos.sql
--   shares.sql
--   reactions.sql
--   story-reactions.sql
--   message-actions.sql
--   push.sql
--   active-status.sql
--   myday-seen.sql
--   relationship.sql
--   comment-edit.sql
--   admin.sql
-- Edit those files, then run  npm run sql:build  to make this one again.
-- =====================================================================


-- =====================================================================
-- >>> schema.sql
-- =====================================================================

-- =====================================================================
-- LINKA — Supabase / PostgreSQL schema
--
-- Run this whole file once in:  Supabase Dashboard → SQL Editor → New query
-- (or `supabase db push` / `psql` against your project database).
-- It is idempotent for tables/policies you have not changed.
--
-- What it creates
--   * profiles            (one row per auth user, created by a trigger)
--   * posts, post_likes, comments, saved_posts
--   * stories (My Day), story_views, story_reactions
--   * connections, blocks
--   * conversations, messages
--   * notifications       (written ONLY by triggers on real activity)
--   * communities, community_members
--   * Storage buckets + policies (avatars, covers, post-images, story-media, chat-media)
--   * Row Level Security on every table
--
-- It inserts NO demo users, posts, stories, messages or notifications.
-- The only seed rows are the three community definitions (Creative Hub,
-- Gaming, Music Lovers) that the original LINKA pages already had.
-- =====================================================================

create extension if not exists pgcrypto;

-- Helper functions that must bypass RLS live in a schema that is NOT
-- exposed through the Data API.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

-- ---------------------------------------------------------------------
-- PROFILES
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  id               uuid primary key references auth.users(id) on delete cascade,
  username         text not null unique check (username ~ '^[a-z0-9_]{3,30}$'),
  full_name        text not null check (char_length(btrim(full_name)) between 1 and 80),
  bio              text check (char_length(bio) <= 300),
  location         text check (char_length(location) <= 80),
  occupation       text check (char_length(occupation) <= 80),
  website          text check (char_length(website) <= 120),
  avatar_url       text,
  cover_url        text,
  searchable       boolean not null default true,
  default_audience text not null default 'public' check (default_audience in ('public','connections','me')),
  dark_mode        boolean not null default false,
  notify_activity  boolean not null default true,
  notify_messages  boolean not null default true,
  -- Badges (verified / founder / ...) can only be granted by an admin
  -- (service role / SQL editor). Users cannot edit this column.
  badges           text[] not null default '{}',
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create or replace function private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;

drop trigger if exists profiles_touch on public.profiles;
create trigger profiles_touch before update on public.profiles
  for each row execute function private.touch_updated_at();

-- Relationship status (like Facebook's): optional, shown in the About card on a profile.
-- "add column if not exists": running this file again on a database that already has it changes nothing.
alter table public.profiles add column if not exists relationship_status text
  check (relationship_status in ('single', 'in_relationship', 'engaged', 'married', 'civil_union', 'domestic_partnership',
                                 'open_relationship', 'complicated', 'separated', 'divorced', 'widowed'));

-- Create the profile when someone registers (Supabase Auth → auth.users).
create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  base  text;
  uname text;
  fname text;
begin
  base := lower(regexp_replace(coalesce(new.raw_user_meta_data->>'username', split_part(new.email, '@', 1), 'user'), '[^a-zA-Z0-9_]', '', 'g'));
  if char_length(base) < 3 then base := base || 'user'; end if;
  base  := left(base, 24);
  uname := base;
  while exists (select 1 from public.profiles where username = uname) loop
    uname := base || floor(random() * 9000 + 1000)::int::text;
  end loop;
  fname := nullif(btrim(coalesce(new.raw_user_meta_data->>'full_name', '')), '');
  if fname is null then fname := split_part(coalesce(new.email, 'LINKA user'), '@', 1); end if;
  insert into public.profiles (id, username, full_name) values (new.id, uname, left(fname, 80));
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

-- Public pre-check used by the registration form (anon can call it).
create or replace function public.username_available(u text) returns boolean
language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.profiles where username = lower(btrim(u)));
$$;
grant execute on function public.username_available(text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- CONNECTIONS + BLOCKS
-- ---------------------------------------------------------------------
create table if not exists public.connections (
  id            uuid primary key default gen_random_uuid(),
  requester_id  uuid not null references public.profiles(id) on delete cascade,
  addressee_id  uuid not null references public.profiles(id) on delete cascade,
  status        text not null default 'pending' check (status in ('pending','accepted')),
  created_at    timestamptz not null default now(),
  responded_at  timestamptz,
  check (requester_id <> addressee_id)
);
create unique index if not exists connections_pair_uniq
  on public.connections (least(requester_id, addressee_id), greatest(requester_id, addressee_id));
create index if not exists connections_addressee_idx on public.connections (addressee_id, status);
create index if not exists connections_requester_idx on public.connections (requester_id, status);

create table if not exists public.blocks (
  blocker_id uuid not null references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

create or replace function private.is_connected(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.connections c
    where c.status = 'accepted'
      and ((c.requester_id = a and c.addressee_id = b) or (c.requester_id = b and c.addressee_id = a)));
$$;

create or replace function private.is_blocked_either(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.blocks k
    where (k.blocker_id = a and k.blocked_id = b) or (k.blocker_id = b and k.blocked_id = a));
$$;
grant execute on function private.is_connected(uuid, uuid), private.is_blocked_either(uuid, uuid) to authenticated;

-- Blocking someone ends any connection or request between you, here in the database, so it can never be left behind.
create or replace function private.blocks_drop_connection() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.connections
   where (requester_id = new.blocker_id and addressee_id = new.blocked_id)
      or (requester_id = new.blocked_id and addressee_id = new.blocker_id);
  return null;
end $$;
drop trigger if exists blocks_drop_connection on public.blocks;
create trigger blocks_drop_connection after insert on public.blocks
  for each row execute function private.blocks_drop_connection();

-- Who blocked whom between ME and one other person: 'by_me', 'by_them' or null.
-- The app uses it to say so in the chat and on the profile (and to switch off Message / Call), for both people.
-- It only ever answers about the two of you: nobody's list of blocked people can be read through it.
create or replace function public.block_state(_other uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when exists (select 1 from public.blocks k where k.blocker_id = (select auth.uid()) and k.blocked_id = _other) then 'by_me'
    when exists (select 1 from public.blocks k where k.blocker_id = _other and k.blocked_id = (select auth.uid())) then 'by_them'
  end;
$$;
revoke all on function public.block_state(uuid) from public, anon;
grant execute on function public.block_state(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- COMMUNITIES (the three spaces from the original LINKA sidebar)
-- ---------------------------------------------------------------------
create table if not exists public.communities (
  slug        text primary key,
  name        text not null,
  description text not null
);
insert into public.communities (slug, name, description) values
  ('creative-hub', 'Creative Hub',  'Featured creators and latest creations'),
  ('gaming',       'Gaming',        'Gaming feed, events and gamers'),
  ('music',        'Music Lovers',  'Recommendations, playlists and artists')
on conflict (slug) do nothing;

create table if not exists public.community_members (
  community text not null references public.communities(slug) on delete cascade,
  user_id   uuid not null references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (community, user_id)
);

-- ---------------------------------------------------------------------
-- POSTS, LIKES, COMMENTS, SAVED
-- ---------------------------------------------------------------------
create table if not exists public.posts (
  id         uuid primary key default gen_random_uuid(),
  author_id  uuid not null references public.profiles(id) on delete cascade,
  body       text check (char_length(body) <= 5000),
  images     text[] not null default '{}' check (cardinality(images) <= 10),
  audience   text not null default 'public' check (audience in ('public','connections','me')),
  community  text references public.communities(slug) on delete cascade,
  feeling    text check (char_length(feeling) <= 40),
  place      text check (char_length(place) <= 80),
  edited_at  timestamptz,
  created_at timestamptz not null default now(),
  check (coalesce(char_length(btrim(body)), 0) > 0 or cardinality(images) > 0),
  check (community is null or audience = 'public')
);
create index if not exists posts_created_idx on public.posts (created_at desc);
create index if not exists posts_author_idx on public.posts (author_id, created_at desc);
create index if not exists posts_community_idx on public.posts (community, created_at desc);

create or replace function private.posts_mark_edited() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.body is distinct from old.body or new.images is distinct from old.images then
    new.edited_at = now();
  end if;
  return new;
end $$;
drop trigger if exists posts_edited on public.posts;
create trigger posts_edited before update on public.posts
  for each row execute function private.posts_mark_edited();

create table if not exists public.post_likes (
  post_id    uuid not null references public.posts(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
create index if not exists post_likes_user_idx on public.post_likes (user_id, created_at desc);

create table if not exists public.comments (
  id         uuid primary key default gen_random_uuid(),
  post_id    uuid not null references public.posts(id) on delete cascade,
  author_id  uuid not null references public.profiles(id) on delete cascade,
  body       text not null check (char_length(btrim(body)) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index if not exists comments_post_idx on public.comments (post_id, created_at);

create table if not exists public.saved_posts (
  user_id    uuid not null references public.profiles(id) on delete cascade,
  post_id    uuid not null references public.posts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, post_id)
);

-- ---------------------------------------------------------------------
-- MY DAY STORIES (expire after 24 hours)
-- ---------------------------------------------------------------------
create table if not exists public.stories (
  id           uuid primary key default gen_random_uuid(),
  author_id    uuid not null references public.profiles(id) on delete cascade,
  kind         text not null check (kind in ('photo','video','text')),
  media_url    text,
  text_content text check (char_length(text_content) <= 200),
  caption      text check (char_length(caption) <= 120),
  bg_from      text check (bg_from ~ '^#[0-9a-fA-F]{6}$'),
  bg_to        text check (bg_to   ~ '^#[0-9a-fA-F]{6}$'),
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null default (now() + interval '24 hours'),
  check (expires_at <= created_at + interval '24 hours'),
  check ((kind = 'text' and text_content is not null) or (kind <> 'text' and media_url is not null))
);
-- Optional story options (Alternative text, AI label). Safe to run on an existing database;
-- until they exist the app still shares stories, it just can't save these two options.
alter table public.stories add column if not exists alt_text text check (char_length(alt_text) <= 200);
alter table public.stories add column if not exists ai_label boolean not null default false;
create index if not exists stories_author_idx on public.stories (author_id, created_at desc);
create index if not exists stories_expires_idx on public.stories (expires_at);

create table if not exists public.story_views (
  story_id  uuid not null references public.stories(id) on delete cascade,
  viewer_id uuid not null references public.profiles(id) on delete cascade,
  viewed_at timestamptz not null default now(),
  primary key (story_id, viewer_id)
);

create table if not exists public.story_reactions (
  story_id uuid not null references public.stories(id) on delete cascade,
  user_id  uuid not null references public.profiles(id) on delete cascade,
  reaction text not null check (reaction in ('like','heart','care','haha','wow','sad','mad')),
  created_at timestamptz not null default now(),
  primary key (story_id, user_id)
);

-- ---------------------------------------------------------------------
-- MESSAGING
-- ---------------------------------------------------------------------
create table if not exists public.conversations (
  id              uuid primary key default gen_random_uuid(),
  user_a          uuid not null references public.profiles(id) on delete cascade,
  user_b          uuid not null references public.profiles(id) on delete cascade,
  last_message_at timestamptz,
  created_at      timestamptz not null default now(),
  check (user_a < user_b),
  unique (user_a, user_b)
);

create table if not exists public.messages (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id       uuid not null references public.profiles(id) on delete cascade,
  body            text check (char_length(body) <= 4000),
  image_url       text,
  created_at      timestamptz not null default now(),
  read_at         timestamptz,
  check (coalesce(char_length(btrim(body)), 0) > 0 or image_url is not null)
);
create index if not exists messages_conv_idx on public.messages (conversation_id, created_at);
create index if not exists messages_unread_idx on public.messages (conversation_id) where read_at is null;

create or replace function private.bump_conversation() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.conversations set last_message_at = new.created_at where id = new.conversation_id;
  return new;
end $$;
drop trigger if exists messages_bump on public.messages;
create trigger messages_bump after insert on public.messages
  for each row execute function private.bump_conversation();

-- ---------------------------------------------------------------------
-- NOTIFICATIONS  (rows are created only by the triggers below)
-- ---------------------------------------------------------------------
create table if not exists public.notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles(id) on delete cascade,
  actor_id   uuid references public.profiles(id) on delete cascade,
  type       text not null check (type in ('like','comment','mention','connection_request','connection_accepted','story_reaction','system','relationship_request','relationship_accepted')),
  post_id    uuid references public.posts(id) on delete cascade,
  story_id   uuid references public.stories(id) on delete cascade,
  snippet    text,
  read_at    timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc);
create index if not exists notifications_unread_idx on public.notifications (user_id) where read_at is null;

-- Insert helper: skips self-notifications, blocked users, and recipients who turned alerts off.
create or replace function private.notify(
  _user uuid, _actor uuid, _type text, _post uuid, _story uuid, _snippet text
) returns void language plpgsql security definer set search_path = '' as $$
begin
  if _user is null or _user = _actor then return; end if;
  if _actor is not null and exists (
       select 1 from public.blocks k
       where (k.blocker_id = _user and k.blocked_id = _actor) or (k.blocker_id = _actor and k.blocked_id = _user)
     ) then return; end if;
  if not coalesce((select notify_activity from public.profiles where id = _user), true) then return; end if;
  insert into public.notifications (user_id, actor_id, type, post_id, story_id, snippet)
  values (_user, _actor, _type, _post, _story, left(_snippet, 140));
end $$;

-- @mentions in posts and comments
create or replace function private.notify_mentions(_text text, _actor uuid, _post uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare m text[]; target uuid;
begin
  if _text is null then return; end if;
  for m in select regexp_matches(lower(_text), '@([a-z0-9_]{3,30})', 'g') loop
    select id into target from public.profiles where username = m[1];
    if target is not null and target <> _actor then
      perform private.notify(target, _actor, 'mention', _post, null, _text);
    end if;
  end loop;
end $$;

create or replace function private.on_post_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.audience <> 'me' then perform private.notify_mentions(new.body, new.author_id, new.id); end if;
  return new;
end $$;
drop trigger if exists posts_notify on public.posts;
create trigger posts_notify after insert on public.posts
  for each row execute function private.on_post_insert();

create or replace function private.on_like_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
declare p record;
begin
  select author_id, body into p from public.posts where id = new.post_id;
  perform private.notify(p.author_id, new.user_id, 'like', new.post_id, null, p.body);
  return new;
end $$;
drop trigger if exists likes_notify on public.post_likes;
create trigger likes_notify after insert on public.post_likes
  for each row execute function private.on_like_insert();

create or replace function private.on_like_delete() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.notifications
   where type = 'like' and post_id = old.post_id and actor_id = old.user_id;
  return old;
end $$;
drop trigger if exists likes_unnotify on public.post_likes;
create trigger likes_unnotify after delete on public.post_likes
  for each row execute function private.on_like_delete();

create or replace function private.on_comment_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
declare owner uuid;
begin
  select author_id into owner from public.posts where id = new.post_id;
  perform private.notify(owner, new.author_id, 'comment', new.post_id, null, new.body);
  perform private.notify_mentions(new.body, new.author_id, new.post_id);
  return new;
end $$;
drop trigger if exists comments_notify on public.comments;
create trigger comments_notify after insert on public.comments
  for each row execute function private.on_comment_insert();

create or replace function private.on_connection_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform private.notify(new.addressee_id, new.requester_id, 'connection_request', null, null, null);
  elsif tg_op = 'UPDATE' and new.status = 'accepted' and old.status = 'pending' then
    delete from public.notifications
     where type = 'connection_request' and user_id = new.addressee_id and actor_id = new.requester_id;
    perform private.notify(new.requester_id, new.addressee_id, 'connection_accepted', null, null, null);
  elsif tg_op = 'DELETE' and old.status = 'pending' then
    delete from public.notifications
     where type = 'connection_request' and user_id = old.addressee_id and actor_id = old.requester_id;
  end if;
  return coalesce(new, old);
end $$;
drop trigger if exists connections_notify on public.connections;
create trigger connections_notify after insert or update or delete on public.connections
  for each row execute function private.on_connection_change();

create or replace function private.on_story_reaction() returns trigger
language plpgsql security definer set search_path = '' as $$
declare owner uuid;
begin
  select author_id into owner from public.stories where id = new.story_id;
  perform private.notify(owner, new.user_id, 'story_reaction', null, new.story_id, new.reaction);
  return new;
end $$;
drop trigger if exists story_reactions_notify on public.story_reactions;
create trigger story_reactions_notify after insert on public.story_reactions
  for each row execute function private.on_story_reaction();

-- ---------------------------------------------------------------------
-- RPC helpers (read-only, security invoker unless stated)
-- ---------------------------------------------------------------------

-- Hashtags used in posts you can see during the last 7 days.
create or replace function public.trending_hashtags(limit_n int default 5)
returns table (tag text, post_count bigint)
language sql stable security invoker set search_path = '' as $$
  select lower(m[1]) as tag, count(distinct p.id) as post_count
  from public.posts p,
       lateral regexp_matches(coalesce(p.body, ''), '#([A-Za-z0-9_]{2,50})', 'g') as m
  where p.created_at > now() - interval '7 days'
  group by 1
  order by 2 desc, 1
  limit greatest(1, least(limit_n, 20));
$$;

-- Real registered users you are not yet connected with, ranked by mutual connections.
create or replace function public.suggested_people(limit_n int default 12)
returns table (id uuid, username text, full_name text, avatar_url text, mutual bigint)
language sql stable security definer set search_path = '' as $$
  with me as (select auth.uid() as uid),
  my_conn as (
    select case when c.requester_id = me.uid then c.addressee_id else c.requester_id end as other
    from public.connections c, me
    where c.status = 'accepted' and me.uid in (c.requester_id, c.addressee_id)
  )
  select p.id, p.username, p.full_name, p.avatar_url,
         (select count(*) from public.connections c2
           where c2.status = 'accepted'
             and ((c2.requester_id = p.id and c2.addressee_id in (select other from my_conn))
               or (c2.addressee_id = p.id and c2.requester_id in (select other from my_conn)))) as mutual
  from public.profiles p, me
  where me.uid is not null
    and p.id <> me.uid
    and p.searchable
    and not exists (select 1 from public.connections c
                     where (c.requester_id = me.uid and c.addressee_id = p.id)
                        or (c.addressee_id = me.uid and c.requester_id = p.id))
    and not exists (select 1 from public.blocks k
                     where (k.blocker_id = me.uid and k.blocked_id = p.id)
                        or (k.blocker_id = p.id and k.blocked_id = me.uid))
  order by mutual desc, p.created_at desc
  limit greatest(1, least(limit_n, 50));
$$;

-- Number of mutual connections between you and each of the given users.
create or replace function public.mutual_counts(ids uuid[])
returns table (user_id uuid, mutual bigint)
language sql stable security definer set search_path = '' as $$
  with me as (select auth.uid() as uid),
  my_conn as (
    select case when c.requester_id = me.uid then c.addressee_id else c.requester_id end as other
    from public.connections c, me
    where c.status = 'accepted' and me.uid in (c.requester_id, c.addressee_id)
  )
  select t as user_id,
         (select count(*) from public.connections c2
           where c2.status = 'accepted'
             and ((c2.requester_id = t and c2.addressee_id in (select other from my_conn))
               or (c2.addressee_id = t and c2.requester_id in (select other from my_conn)))) as mutual
  from unnest(ids) as t, me
  where me.uid is not null;
$$;

-- Connection count of any profile (the connection list itself stays private).
create or replace function public.connection_count(uid uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select count(*) from public.connections
  where status = 'accepted' and (requester_id = uid or addressee_id = uid)
    and auth.uid() is not null;
$$;

-- Removes expired stories. Schedule with pg_cron (see README) or call manually.
create or replace function public.delete_expired_stories() returns void
language sql security definer set search_path = '' as $$
  delete from public.stories where expires_at <= now();
$$;
revoke execute on function public.delete_expired_stories() from public, anon, authenticated;

-- Keep API roles away from helpers that are not meant to be called directly.
revoke execute on all functions in schema private from public, anon;
revoke execute on function public.suggested_people(int), public.mutual_counts(uuid[]), public.connection_count(uuid),
                           public.trending_hashtags(int) from public, anon;
grant execute on function public.suggested_people(int), public.mutual_counts(uuid[]), public.connection_count(uuid),
                          public.trending_hashtags(int) to authenticated;
grant execute on function private.is_connected(uuid, uuid), private.is_blocked_either(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------
-- ROW LEVEL SECURITY
-- ---------------------------------------------------------------------
alter table public.profiles          enable row level security;
alter table public.connections       enable row level security;
alter table public.blocks            enable row level security;
alter table public.communities       enable row level security;
alter table public.community_members enable row level security;
alter table public.posts             enable row level security;
alter table public.post_likes        enable row level security;
alter table public.comments          enable row level security;
alter table public.saved_posts       enable row level security;
alter table public.stories           enable row level security;
alter table public.story_views       enable row level security;
alter table public.story_reactions   enable row level security;
alter table public.conversations     enable row level security;
alter table public.messages          enable row level security;
alter table public.notifications     enable row level security;

-- Drop old versions so the file can be re-run.
do $$
declare r record;
begin
  for r in select schemaname, tablename, policyname from pg_policies where schemaname = 'public' loop
    execute format('drop policy if exists %I on %I.%I', r.policyname, r.schemaname, r.tablename);
  end loop;
end $$;

-- profiles: any signed-in user can read; you can only edit your own row
create policy profiles_select on public.profiles for select to authenticated using (true);
create policy profiles_update on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- connections
create policy connections_select on public.connections for select to authenticated
  using ((select auth.uid()) in (requester_id, addressee_id));
create policy connections_insert on public.connections for insert to authenticated
  with check (requester_id = (select auth.uid()) and status = 'pending'
              and not private.is_blocked_either(requester_id, addressee_id));
create policy connections_accept on public.connections for update to authenticated
  using (addressee_id = (select auth.uid()) and status = 'pending')
  with check (addressee_id = (select auth.uid()) and status = 'accepted');
create policy connections_delete on public.connections for delete to authenticated
  using ((select auth.uid()) in (requester_id, addressee_id));

-- blocks
create policy blocks_select on public.blocks for select to authenticated using (blocker_id = (select auth.uid()));
create policy blocks_insert on public.blocks for insert to authenticated with check (blocker_id = (select auth.uid()));
create policy blocks_delete on public.blocks for delete to authenticated using (blocker_id = (select auth.uid()));

-- communities
create policy communities_select on public.communities for select to authenticated using (true);
create policy cmembers_select on public.community_members for select to authenticated using (true);
create policy cmembers_insert on public.community_members for insert to authenticated with check (user_id = (select auth.uid()));
create policy cmembers_delete on public.community_members for delete to authenticated using (user_id = (select auth.uid()));

-- posts
create policy posts_select on public.posts for select to authenticated using (
  author_id = (select auth.uid())
  or (not private.is_blocked_either((select auth.uid()), author_id)
      and (audience = 'public'
           or (audience = 'connections' and private.is_connected((select auth.uid()), author_id))))
);
create policy posts_insert on public.posts for insert to authenticated with check (author_id = (select auth.uid()));
create policy posts_update on public.posts for update to authenticated
  using (author_id = (select auth.uid())) with check (author_id = (select auth.uid()));
create policy posts_delete on public.posts for delete to authenticated using (author_id = (select auth.uid()));

-- likes (visible when the post is visible)
create policy likes_select on public.post_likes for select to authenticated
  using (exists (select 1 from public.posts p where p.id = post_id));
create policy likes_insert on public.post_likes for insert to authenticated
  with check (user_id = (select auth.uid()) and exists (select 1 from public.posts p where p.id = post_id));
create policy likes_delete on public.post_likes for delete to authenticated using (user_id = (select auth.uid()));

-- comments
create policy comments_select on public.comments for select to authenticated
  using (exists (select 1 from public.posts p where p.id = post_id));
create policy comments_insert on public.comments for insert to authenticated
  with check (author_id = (select auth.uid()) and exists (select 1 from public.posts p where p.id = post_id));
create policy comments_delete on public.comments for delete to authenticated
  using (author_id = (select auth.uid())
         or exists (select 1 from public.posts p where p.id = post_id and p.author_id = (select auth.uid())));

-- saved posts (private to you)
create policy saved_select on public.saved_posts for select to authenticated using (user_id = (select auth.uid()));
create policy saved_insert on public.saved_posts for insert to authenticated
  with check (user_id = (select auth.uid()) and exists (select 1 from public.posts p where p.id = post_id));
create policy saved_delete on public.saved_posts for delete to authenticated using (user_id = (select auth.uid()));

-- stories: yours + accepted connections, only while not expired
create policy stories_select on public.stories for select to authenticated using (
  expires_at > now()
  and (author_id = (select auth.uid())
       or (not private.is_blocked_either((select auth.uid()), author_id)
           and private.is_connected((select auth.uid()), author_id)))
);
create policy stories_insert on public.stories for insert to authenticated with check (author_id = (select auth.uid()));
create policy stories_delete on public.stories for delete to authenticated using (author_id = (select auth.uid()));

create policy sviews_select on public.story_views for select to authenticated
  using (viewer_id = (select auth.uid())
         or exists (select 1 from public.stories s where s.id = story_id and s.author_id = (select auth.uid())));
create policy sviews_insert on public.story_views for insert to authenticated
  with check (viewer_id = (select auth.uid()) and exists (select 1 from public.stories s where s.id = story_id));

create policy sreact_select on public.story_reactions for select to authenticated
  using (user_id = (select auth.uid())
         or exists (select 1 from public.stories s where s.id = story_id and s.author_id = (select auth.uid())));
create policy sreact_insert on public.story_reactions for insert to authenticated
  with check (user_id = (select auth.uid()) and exists (select 1 from public.stories s where s.id = story_id));
create policy sreact_update on public.story_reactions for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy sreact_delete on public.story_reactions for delete to authenticated using (user_id = (select auth.uid()));

-- conversations / messages: only the two participants
create policy conv_select on public.conversations for select to authenticated
  using ((select auth.uid()) in (user_a, user_b));
create policy conv_insert on public.conversations for insert to authenticated
  with check ((select auth.uid()) in (user_a, user_b) and not private.is_blocked_either(user_a, user_b));

create policy msg_select on public.messages for select to authenticated using (
  exists (select 1 from public.conversations c
           where c.id = conversation_id and (select auth.uid()) in (c.user_a, c.user_b)));
create policy msg_insert on public.messages for insert to authenticated with check (
  sender_id = (select auth.uid())
  and exists (select 1 from public.conversations c
               where c.id = conversation_id and (select auth.uid()) in (c.user_a, c.user_b)
                 and not private.is_blocked_either(c.user_a, c.user_b)));
create policy msg_mark_read on public.messages for update to authenticated
  using (sender_id <> (select auth.uid())
         and exists (select 1 from public.conversations c
                      where c.id = conversation_id and (select auth.uid()) in (c.user_a, c.user_b)))
  with check (sender_id <> (select auth.uid()));
create policy msg_delete on public.messages for delete to authenticated using (sender_id = (select auth.uid()));

-- notifications: you can read, mark read and delete your own; nobody inserts directly
create policy notif_select on public.notifications for select to authenticated using (user_id = (select auth.uid()));
create policy notif_update on public.notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy notif_delete on public.notifications for delete to authenticated using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------
-- TABLE / COLUMN PRIVILEGES (Data API)
-- ---------------------------------------------------------------------
revoke all on all tables in schema public from anon, authenticated;

grant select on public.profiles, public.communities, public.community_members, public.posts, public.post_likes,
                public.comments, public.saved_posts, public.stories, public.story_views, public.story_reactions,
                public.connections, public.blocks, public.conversations, public.messages, public.notifications
  to authenticated;

-- not username: it is chosen when the account is created and can't be changed afterwards (admin.sql: only an admin can)
grant update (full_name, bio, location, occupation, website, relationship_status, avatar_url, cover_url,
              searchable, default_audience, dark_mode, notify_activity, notify_messages)
  on public.profiles to authenticated;
grant insert (author_id, body, images, audience, community, feeling, place) on public.posts to authenticated;
grant update (body, images, audience, feeling, place) on public.posts to authenticated;
grant delete on public.posts to authenticated;
grant insert, delete on public.post_likes, public.saved_posts, public.community_members, public.blocks to authenticated;
grant insert (post_id, author_id, body), delete on public.comments to authenticated;
grant insert (author_id, kind, media_url, text_content, caption, bg_from, bg_to), delete on public.stories to authenticated;
grant insert on public.story_views to authenticated;
grant insert, update, delete on public.story_reactions to authenticated;
grant insert (requester_id, addressee_id), delete on public.connections to authenticated;
grant update (status, responded_at) on public.connections to authenticated;
grant insert (user_a, user_b) on public.conversations to authenticated;
grant insert (conversation_id, sender_id, body, image_url), delete on public.messages to authenticated;
grant update (read_at) on public.messages to authenticated;
grant update (read_at), delete on public.notifications to authenticated;

-- ---------------------------------------------------------------------
-- STORAGE BUCKETS + POLICIES
-- Files live under  <bucket>/<user id>/<random name>; users can only
-- write inside their own folder.  Buckets are public-read so <img> works;
-- file names are random UUIDs and are never listed.
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('avatars',     'avatars',     true,  5242880,  array['image/jpeg','image/png','image/webp','image/gif']),
  ('covers',      'covers',      true,  8388608,  array['image/jpeg','image/png','image/webp']),
  ('post-images', 'post-images', true,  10485760, array['image/jpeg','image/png','image/webp','image/gif']),
  ('story-media', 'story-media', true,  52428800, array['image/jpeg','image/png','image/webp','video/mp4','video/webm','video/quicktime']),
  ('chat-media',  'chat-media',  true,  10485760, array['image/jpeg','image/png','image/webp','image/gif'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists linka_storage_insert on storage.objects;
drop policy if exists linka_storage_select on storage.objects;
drop policy if exists linka_storage_update on storage.objects;
drop policy if exists linka_storage_delete on storage.objects;

create policy linka_storage_insert on storage.objects for insert to authenticated
  with check (bucket_id in ('avatars','covers','post-images','story-media','chat-media')
              and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy linka_storage_select on storage.objects for select to authenticated
  using (bucket_id in ('avatars','covers','post-images','story-media','chat-media')
         and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy linka_storage_update on storage.objects for update to authenticated
  using (bucket_id in ('avatars','covers','post-images','story-media','chat-media')
         and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check ((storage.foldername(name))[1] = (select auth.uid())::text);
create policy linka_storage_delete on storage.objects for delete to authenticated
  using (bucket_id in ('avatars','covers','post-images','story-media','chat-media')
         and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ---------------------------------------------------------------------
-- REALTIME (live messages / notifications / requests)
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin alter publication supabase_realtime add table public.messages;      exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table public.notifications; exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table public.connections;   exception when duplicate_object then null; end;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- OPTIONAL: hourly cleanup of expired stories (needs the pg_cron extension)
-- Enable "pg_cron" in Dashboard → Database → Extensions, then run:
--   select cron.schedule('linka-expire-stories', '0 * * * *', $$select public.delete_expired_stories()$$);
-- Expired stories are already hidden from everyone by the RLS policy.
-- ---------------------------------------------------------------------

-- ---------------------------------------------------------------------
-- VOICE / VIDEO CALLS: run supabase/calls.sql after this file (and again after
-- any re-run of this file, because the grants and policies above are reset).
-- ---------------------------------------------------------------------

-- What the SQL editor shows under Results when only this file was run.
select 'Done. This file resets the permissions of everything added after it (calls, reactions, delete for me, profile pictures ...). '
    || 'If you use any of them, run supabase/all.sql instead: it contains this file and gives them back.' as result;


-- =====================================================================
-- >>> calls.sql
-- =====================================================================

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


-- =====================================================================
-- >>> photos.sql
-- =====================================================================

-- =====================================================================
-- LINKA — profile picture & cover photo history (the "Profile pictures"
-- and "Cover photos" albums on the Photos tab)
--
-- Run this ONCE in the Supabase SQL editor, after schema.sql.
-- It is safe to re-run. If you ever re-run schema.sql, run this file again
-- afterwards (schema.sql resets the table grants and policies).
--
-- Without it the app still works: the Photos tab shows post photos and your
-- current profile picture and cover, but old pictures are not kept.
-- =====================================================================

create table if not exists public.profile_photos (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles(id) on delete cascade,
  kind       text not null check (kind in ('avatar', 'cover')),
  url        text not null check (char_length(url) <= 1000),
  created_at timestamptz not null default now(),
  unique (user_id, url)
);
create index if not exists profile_photos_user_idx on public.profile_photos (user_id, kind, created_at desc);

alter table public.profile_photos enable row level security;

drop policy if exists profile_photos_select on public.profile_photos;
drop policy if exists profile_photos_insert on public.profile_photos;
drop policy if exists profile_photos_delete on public.profile_photos;

-- profiles are visible to every member, so their old profile pictures are too (unless one of you blocked the other)
create policy profile_photos_select on public.profile_photos for select to authenticated
  using (user_id = (select auth.uid()) or not private.is_blocked_either((select auth.uid()), user_id));

-- you can only add your own photos, and only files that are really in your own
-- folder of the avatars / covers storage bucket
create policy profile_photos_insert on public.profile_photos for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and url ~ ('^https?://[^/?#]+/storage/v1/object/public/' || (case kind when 'avatar' then 'avatars' else 'covers' end)
               || '/' || (select auth.uid())::text || '/[^?#]+$'));

create policy profile_photos_delete on public.profile_photos for delete to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.profile_photos from anon, authenticated;
grant select on public.profile_photos to authenticated;
grant insert (user_id, kind, url) on public.profile_photos to authenticated;
grant delete on public.profile_photos to authenticated;


-- =====================================================================
-- >>> shares.sql
-- =====================================================================

-- =====================================================================
-- LINKA — shared posts (the Facebook-style "Share" sheet: Share now)
--
-- Run this ONCE in the Supabase SQL editor, after schema.sql.
-- It is safe to re-run. If you ever re-run schema.sql, run this file again
-- afterwards (schema.sql resets the table grants).
--
-- Without it the app still works: Share only offers "Copy link", "Send in a
-- message" and the device's share sheet, not "Share now" to your profile.
--
-- What it adds
--   posts.shared_post_id  the post that was shared (set to null if that post is deleted)
--   posts.is_share        true for a shared post, even after the original is gone
--   rules                 only PUBLIC posts you can see can be shared, a share of a share
--                         points at the original, a share has no photos of its own
--   notifications         "<name> shared your post"
-- =====================================================================

alter table public.posts add column if not exists is_share boolean not null default false;
alter table public.posts add column if not exists shared_post_id uuid references public.posts(id) on delete set null;
create index if not exists posts_shared_idx on public.posts (shared_post_id) where shared_post_id is not null;

-- A share has no text of its own unless the sharer wrote a caption, so the
-- "needs text or a photo" rule must let shares through.
do $$
declare c record;
begin
  for c in select conname from pg_constraint
            where conrelid = 'public.posts'::regclass and contype = 'c'
              and pg_get_constraintdef(oid) like '%btrim(body)%'
  loop
    execute format('alter table public.posts drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.posts add constraint posts_content_check
  check (coalesce(char_length(btrim(body)), 0) > 0 or cardinality(images) > 0 or is_share);

alter table public.posts drop constraint if exists posts_share_check;
alter table public.posts add constraint posts_share_check check (
  (shared_post_id is null or is_share)
  and (not is_share or (cardinality(images) = 0 and community is null))
);

-- Runs as the person sharing, so row-level security decides what they may see:
-- you can only share a post you are allowed to read.
create or replace function private.posts_check_share() returns trigger
language plpgsql set search_path = '' as $$
declare t record;
begin
  if new.shared_post_id is null then
    if new.is_share then raise exception 'Pick a post to share.' using errcode = '23514'; end if;
    return new;
  end if;
  select p.audience, p.is_share into t from public.posts p where p.id = new.shared_post_id;
  if not found then raise exception 'That post is not available to share.' using errcode = '42501'; end if;
  if t.audience <> 'public' then raise exception 'Only public posts can be shared.' using errcode = '42501'; end if;
  if t.is_share then raise exception 'Share the original post instead.' using errcode = '23514'; end if;
  new.is_share := true;
  return new;
end $$;
drop trigger if exists posts_share_check on public.posts;
create trigger posts_share_check before insert on public.posts
  for each row execute function private.posts_check_share();

-- notifications: allow the new type (the list also keeps 'comment_reaction' from reactions.sql, so the run order does not matter)
do $$
declare c record;
begin
  for c in select conname from pg_constraint
            where conrelid = 'public.notifications'::regclass and contype = 'c'
              and pg_get_constraintdef(oid) like '%connection_request%'
  loop
    execute format('alter table public.notifications drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.notifications add constraint notifications_type_check
  check (type in ('like','comment','mention','connection_request','connection_accepted','story_reaction','system','share','comment_reaction','relationship_request','relationship_accepted'));

-- Tell the author of the original post (only if they can actually open the share).
create or replace function private.on_share_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
declare o uuid;
begin
  if new.shared_post_id is null then return new; end if;
  select author_id into o from public.posts where id = new.shared_post_id;
  if o is not null and (new.audience = 'public'
       or (new.audience = 'connections' and private.is_connected(o, new.author_id))) then
    perform private.notify(o, new.author_id, 'share', new.id, null, new.body);
  end if;
  return new;
end $$;
drop trigger if exists posts_share_notify on public.posts;
create trigger posts_share_notify after insert on public.posts
  for each row execute function private.on_share_insert();

-- the client may name the post to share; is_share is set by the trigger above
grant insert (shared_post_id) on public.posts to authenticated;


-- =====================================================================
-- >>> reactions.sql
-- =====================================================================

-- =====================================================================
-- LINKA — reactions on comments and on chat messages
--
-- Run this ONCE in the Supabase SQL editor, after schema.sql.
-- It is safe to re-run. If you ever re-run schema.sql, run this file again
-- afterwards (schema.sql resets the table grants and policies).
--
-- Same seven reactions as stories: like, heart (love), care, haha, wow, sad, mad (angry).
-- One reaction per person per comment / message; tapping it again removes it.
--
--   comment_reactions   visible to everyone who can see the comment (= who can see the post)
--   message_reactions   visible only to the two people in the conversation
--   notifications       "<name> reacted to your comment"  (chat reactions never notify)
--
-- Without it the app still works: comments and chats just have no react button.
-- =====================================================================

create table if not exists public.comment_reactions (
  comment_id uuid not null references public.comments(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  reaction   text not null check (reaction in ('like','heart','care','haha','wow','sad','mad')),
  created_at timestamptz not null default now(),
  primary key (comment_id, user_id)
);
create index if not exists comment_reactions_user_idx on public.comment_reactions (user_id);

create table if not exists public.message_reactions (
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  reaction   text not null check (reaction in ('like','heart','care','haha','wow','sad','mad')),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id)
);
create index if not exists message_reactions_user_idx on public.message_reactions (user_id);

alter table public.comment_reactions enable row level security;
alter table public.message_reactions enable row level security;

drop policy if exists creact_select on public.comment_reactions;
drop policy if exists creact_insert on public.comment_reactions;
drop policy if exists creact_update on public.comment_reactions;
drop policy if exists creact_delete on public.comment_reactions;
drop policy if exists mreact_select on public.message_reactions;
drop policy if exists mreact_insert on public.message_reactions;
drop policy if exists mreact_update on public.message_reactions;
drop policy if exists mreact_delete on public.message_reactions;

-- comments: the comment must be visible to you (its own policy checks the post), and a person who blocked you,
-- or whom you blocked, does not show up in the reactions
create policy creact_select on public.comment_reactions for select to authenticated
  using (exists (select 1 from public.comments c where c.id = comment_id)
         and (user_id = (select auth.uid()) or not private.is_blocked_either((select auth.uid()), user_id)));
create policy creact_insert on public.comment_reactions for insert to authenticated
  with check (user_id = (select auth.uid()) and exists (select 1 from public.comments c where c.id = comment_id));
create policy creact_update on public.comment_reactions for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and exists (select 1 from public.comments c where c.id = comment_id));
create policy creact_delete on public.comment_reactions for delete to authenticated
  using (user_id = (select auth.uid()));

-- messages: only the two people in the conversation (the messages policy does that check), and not once either blocked the other
create policy mreact_select on public.message_reactions for select to authenticated
  using (exists (select 1 from public.messages m where m.id = message_id));
create policy mreact_insert on public.message_reactions for insert to authenticated
  with check (user_id = (select auth.uid())
              and exists (select 1 from public.messages m join public.conversations c on c.id = m.conversation_id
                           where m.id = message_id and not private.is_blocked_either(c.user_a, c.user_b)));
create policy mreact_update on public.message_reactions for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid())
              and exists (select 1 from public.messages m join public.conversations c on c.id = m.conversation_id
                           where m.id = message_id and not private.is_blocked_either(c.user_a, c.user_b)));
create policy mreact_delete on public.message_reactions for delete to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.comment_reactions, public.message_reactions from anon, authenticated;
grant select on public.comment_reactions, public.message_reactions to authenticated;
grant insert (comment_id, user_id, reaction) on public.comment_reactions to authenticated;
grant insert (message_id, user_id, reaction) on public.message_reactions to authenticated;
grant update (reaction) on public.comment_reactions, public.message_reactions to authenticated;
grant delete on public.comment_reactions, public.message_reactions to authenticated;

-- notifications: allow the new type (the list also keeps 'share' from shares.sql, so the run order does not matter)
do $$
declare c record;
begin
  for c in select conname from pg_constraint
            where conrelid = 'public.notifications'::regclass and contype = 'c'
              and pg_get_constraintdef(oid) like '%connection_request%'
  loop
    execute format('alter table public.notifications drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.notifications add constraint notifications_type_check
  check (type in ('like','comment','mention','connection_request','connection_accepted','story_reaction','system','share','comment_reaction','relationship_request','relationship_accepted'));

-- Tell the comment's author. The snippet is "<reaction>|<start of the comment>"; changing or removing
-- your reaction replaces / removes that notification, so there is never more than one per comment and person.
create or replace function private.on_comment_reaction() returns trigger
language plpgsql security definer set search_path = '' as $$
declare c record;
begin
  select author_id, post_id, body into c from public.comments where id = coalesce(new.comment_id, old.comment_id);
  if c.author_id is null then return coalesce(new, old); end if; -- the comment itself is being deleted
  if tg_op in ('UPDATE', 'DELETE') then
    delete from public.notifications
     where type = 'comment_reaction' and user_id = c.author_id and actor_id = old.user_id and post_id = c.post_id
       and substr(snippet, position('|' in snippet) + 1) = left(c.body, 100);
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    perform private.notify(c.author_id, new.user_id, 'comment_reaction', c.post_id, null, new.reaction || '|' || left(c.body, 100));
  end if;
  return coalesce(new, old);
end $$;
drop trigger if exists comment_reactions_notify on public.comment_reactions;
create trigger comment_reactions_notify after insert or update or delete on public.comment_reactions
  for each row execute function private.on_comment_reaction();

-- live updates in the chat
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin alter publication supabase_realtime add table public.message_reactions; exception when duplicate_object then null; end;
  end if;
end $$;


-- =====================================================================
-- >>> story-reactions.sql
-- =====================================================================

-- =====================================================================
-- LINKA — My Day reactions you can tap again and again (like Facebook)
--
-- Run this ONCE in the Supabase SQL editor, after schema.sql.
-- It is safe to re-run (run it again to get the 5-in-total rule if you ran an earlier version).
-- If you ever re-run schema.sql, run this file again afterwards (schema.sql puts the old
-- one-reaction rules and the old notification trigger back).
--
--   story_reactions   one row per person, story and reaction type, with how many times they sent it.
--                     A person can send 5 reactions to a story IN TOTAL, mixed however they like
--                     (3 Haha + 2 Love, ...). At 5, sending a different kind swaps it for the kind they
--                     sent longest ago, so the total stays 5. The story's owner sees one icon per reaction.
--   notifications     ONE "reacted to your story" per person per story, however many reactions they send.
--                     Taking all of your reactions back (Undo) removes it.
--
-- Without it the app still works: a story keeps taking one reaction per person, as before.
-- =====================================================================

-- how many times a reaction was sent (existing rows count as once)
alter table public.story_reactions add column if not exists amount smallint not null default 1;
alter table public.story_reactions drop constraint if exists story_reactions_amount_check;
alter table public.story_reactions add constraint story_reactions_amount_check check (amount between 1 and 5);

-- when each kind was last sent: at 5 in total, the kind with the oldest time is the one that gives way
alter table public.story_reactions add column if not exists tapped_at timestamptz;
update public.story_reactions set tapped_at = created_at where tapped_at is null;
alter table public.story_reactions alter column tapped_at set default now();
alter table public.story_reactions alter column tapped_at set not null;

-- a person can now have several reaction types on one story: the key becomes (story, person, reaction)
do $$
declare cols int;
begin
  select cardinality(conkey) into cols from pg_constraint
   where conrelid = 'public.story_reactions'::regclass and contype = 'p';
  if cols = 2 then
    alter table public.story_reactions drop constraint story_reactions_pkey;
    alter table public.story_reactions add primary key (story_id, user_id, reaction);
  end if;
end $$;

-- Reactions sent before the 5-in-total rule existed: keep each person's newest ones that fit in 5.
-- (The limit trigger is dropped first and put back below, so this tidy-up is never refused.)
drop trigger if exists story_reactions_cap on public.story_reactions;
do $$
declare r record;
begin
  for r in
    select story_id, user_id, reaction, amount,
           coalesce(sum(amount) over (partition by story_id, user_id order by tapped_at desc, reaction
                                      rows between unbounded preceding and 1 preceding), 0) as before
      from public.story_reactions
  loop
    if r.before >= 5 then
      delete from public.story_reactions
       where story_id = r.story_id and user_id = r.user_id and reaction = r.reaction;
    elsif r.before + r.amount > 5 then
      update public.story_reactions set amount = (5 - r.before)::smallint
       where story_id = r.story_id and user_id = r.user_id and reaction = r.reaction;
    end if;
  end loop;
end $$;

-- changing a row may not move it to a story you cannot see
drop policy if exists sreact_update on public.story_reactions;
create policy sreact_update on public.story_reactions for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and exists (select 1 from public.stories s where s.id = story_id));

grant select on public.story_reactions to authenticated;
grant insert, update, delete on public.story_reactions to authenticated;

-- 5 reactions in total per person per story, whatever the kinds
create or replace function private.cap_story_reactions() returns trigger
language plpgsql security definer set search_path = '' as $$
declare others int;
begin
  -- two requests from the same person must not both squeeze in under the limit
  perform pg_advisory_xact_lock(hashtextextended(new.story_id::text || new.user_id::text, 0));
  select coalesce(sum(r.amount), 0) into others from public.story_reactions r
   where r.story_id = new.story_id and r.user_id = new.user_id and r.reaction <> new.reaction;
  if others + new.amount > 5 then
    raise exception 'You can send at most 5 reactions to one story.' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger story_reactions_cap before insert or update on public.story_reactions
  for each row execute function private.cap_story_reactions();

-- One notification per person per story. Sending more reactions (or another kind) does not notify again;
-- taking every reaction back removes the notification.
create or replace function private.on_story_reaction() returns trigger
language plpgsql security definer set search_path = '' as $$
declare owner uuid; who uuid; what uuid;
begin
  who := coalesce(new.user_id, old.user_id);
  what := coalesce(new.story_id, old.story_id);
  -- two taps of different kinds arriving together must still produce one notification
  perform pg_advisory_xact_lock(hashtextextended(what::text || who::text, 0));
  if tg_op = 'INSERT' then
    select author_id into owner from public.stories where id = what;
    if owner is not null and not exists (
         select 1 from public.notifications n
          where n.type = 'story_reaction' and n.user_id = owner and n.actor_id = who and n.story_id = what) then
      perform private.notify(owner, who, 'story_reaction', null, what, new.reaction);
    end if;
  elsif not exists (select 1 from public.story_reactions r where r.story_id = what and r.user_id = who) then
    delete from public.notifications where type = 'story_reaction' and actor_id = who and story_id = what;
  end if;
  return coalesce(new, old);
end $$;
drop trigger if exists story_reactions_notify on public.story_reactions;
create trigger story_reactions_notify after insert or delete on public.story_reactions
  for each row execute function private.on_story_reaction();

-- clean up the duplicates the old behaviour left behind: keep the newest per person and story
delete from public.notifications n
 using public.notifications m
 where n.type = 'story_reaction' and m.type = 'story_reaction'
   and n.user_id = m.user_id and n.actor_id = m.actor_id and n.story_id = m.story_id
   and (n.created_at, n.id) < (m.created_at, m.id);


-- =====================================================================
-- >>> message-actions.sql
-- =====================================================================

-- =====================================================================
-- LINKA — chat message actions: Delete for everyone (unsend), Reply, Forward, Delete for me
-- Run this ONCE in the Supabase SQL editor, after schema.sql (and after
-- reactions.sql / calls.sql if you use them). Safe to run again.
--
-- What it adds
--   * messages.unsent_at   "Delete for everyone": the text / photo is wiped for both people and
--                          the chat shows "You unsent a message" in its place
--   * messages.reply_to    the message this one replies to (same conversation only)
--   * messages.forwarded   shows the little "Forwarded" label
--   * message_hides        "delete for me": a message you hid only for yourself
--   * public.unsend_message(msg uuid)   what "Delete for everyone" calls (you can only do it to your own)
--   * chat_clears          "Delete chat" in the Messages list, like Messenger: the chat disappears from
--                          YOUR list and starts empty again; the other person keeps everything
--   * public.delete_chat(conv uuid) / public.my_chat_clears()   what the app calls for that
--
-- Nothing here changes or removes existing messages.
--
-- NOTE: schema.sql ends by revoking and re-granting table privileges, so run this
-- file again after re-running schema.sql.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. columns
-- ---------------------------------------------------------------------
alter table public.messages add column if not exists unsent_at timestamptz;
alter table public.messages add column if not exists reply_to  uuid references public.messages(id) on delete set null;
alter table public.messages add column if not exists forwarded boolean not null default false;

-- An unsent message keeps its row (that is what lets the chat say "unsent a message") but has no
-- content, so the "needs text or a photo" rule has to let it through.
do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
     where conrelid = 'public.messages'::regclass and contype = 'c'
       and conname <> 'messages_content_check'
       and pg_get_constraintdef(oid) like '%image_url%'
  loop
    execute format('alter table public.messages drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.messages drop constraint if exists messages_content_check;
alter table public.messages add constraint messages_content_check
  check (unsent_at is not null or coalesce(char_length(btrim(body)), 0) > 0 or image_url is not null);

-- ---------------------------------------------------------------------
-- 2. a reply must point at a message of the same conversation
-- ---------------------------------------------------------------------
create or replace function private.check_message_reply() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.reply_to is not null and not exists (
       select 1 from public.messages m where m.id = new.reply_to and m.conversation_id = new.conversation_id) then
    raise exception 'You can only reply to a message from the same conversation' using errcode = '23514';
  end if;
  return new;
end $$;

drop trigger if exists messages_reply_check on public.messages;
create trigger messages_reply_check before insert on public.messages
  for each row execute function private.check_message_reply();

-- ---------------------------------------------------------------------
-- 3. unsend  (returns the photo's address so the app can remove the file too)
-- ---------------------------------------------------------------------
create or replace function public.unsend_message(msg uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me  uuid := (select auth.uid());
  img text;
  gone boolean;
begin
  if me is null then raise exception 'Not signed in' using errcode = '28000'; end if;

  select image_url, true into img, gone
    from public.messages
   where id = msg and sender_id = me and unsent_at is null
     and coalesce(body, '') !~ '^(📞|📹)'            -- call history lines are not messages you can unsend
   for update;
  if gone is null then raise exception 'That message can not be unsent' using errcode = '42501'; end if;

  update public.messages
     set body = null, image_url = null, reply_to = null, forwarded = false, unsent_at = now()
   where id = msg;

  -- reactions on something that no longer exists
  if to_regclass('public.message_reactions') is not null then
    execute 'delete from public.message_reactions where message_id = $1' using msg;
  end if;
  return img;
end $$;

revoke all on function public.unsend_message(uuid) from public, anon;
grant execute on function public.unsend_message(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 4. delete for me
-- ---------------------------------------------------------------------
create table if not exists public.message_hides (
  user_id         uuid not null references public.profiles(id) on delete cascade,
  message_id      uuid not null references public.messages(id) on delete cascade,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  created_at      timestamptz not null default now(),
  primary key (user_id, message_id)
);
create index if not exists message_hides_conv_idx on public.message_hides (user_id, conversation_id);

alter table public.message_hides enable row level security;
drop policy if exists mhide_select on public.message_hides;
drop policy if exists mhide_insert on public.message_hides;

-- you only ever see (and add) your own, and only for a conversation you are in
create policy mhide_select on public.message_hides for select to authenticated
  using (user_id = (select auth.uid()));
create policy mhide_insert on public.message_hides for insert to authenticated
  with check (user_id = (select auth.uid())
              and exists (select 1 from public.messages m
                           join public.conversations c on c.id = m.conversation_id
                          where m.id = message_hides.message_id
                            and m.conversation_id = message_hides.conversation_id
                            and (select auth.uid()) in (c.user_a, c.user_b)));

-- ---------------------------------------------------------------------
-- 5. privileges
-- ---------------------------------------------------------------------
revoke all on public.message_hides from anon, authenticated;
grant select on public.message_hides to authenticated;
grant insert (user_id, message_id, conversation_id) on public.message_hides to authenticated;

-- (adds to the columns schema.sql already allows: conversation_id, sender_id, body, image_url)
grant insert (reply_to, forwarded) on public.messages to authenticated;

-- ---------------------------------------------------------------------
-- 6. delete a whole chat (for me), like Messenger's "Delete chat"
--    Only YOUR side changes: the other person keeps the chat and every message in it. What you
--    deleted never comes back; if either of you writes again the chat returns to your list
--    showing only the new messages.
--    It is one small note per person and chat ("hide everything up to this moment"), not a copy of
--    every message, so it is instant and it stays tiny however long the chat was.
--    The table is closed to the app: it can only go through the two functions below, so a later
--    schema.sql run (which resets table permissions) cannot make a deleted chat reappear.
-- ---------------------------------------------------------------------
create table if not exists public.chat_clears (
  user_id         uuid not null references public.profiles(id) on delete cascade,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  cleared_at      timestamptz not null default now(),
  primary key (user_id, conversation_id)
);

alter table public.chat_clears enable row level security;   -- no policies on purpose: nobody reads it directly
revoke all on public.chat_clears from anon, authenticated;

-- Delete this chat for me. Returns the moment it was cleared. Only a person in the chat can do it.
create or replace function public.delete_chat(_conv uuid) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  at timestamptz := clock_timestamp();
begin
  if me is null then raise exception 'Not signed in' using errcode = '28000'; end if;

  insert into public.chat_clears (user_id, conversation_id, cleared_at)
  select me, c.id, at from public.conversations c
   where c.id = _conv and me in (c.user_a, c.user_b)
  on conflict (user_id, conversation_id) do update set cleared_at = excluded.cleared_at;
  if not found then raise exception 'That chat was not found' using errcode = '42501'; end if;
  return at;
end $$;

-- The chats I deleted and when (only my own).
create or replace function public.my_chat_clears() returns table (conversation_id uuid, cleared_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select k.conversation_id, k.cleared_at from public.chat_clears k where k.user_id = (select auth.uid());
$$;

revoke all on function public.delete_chat(uuid)  from public, anon;
revoke all on function public.my_chat_clears()   from public, anon;
grant execute on function public.delete_chat(uuid)  to authenticated;
grant execute on function public.my_chat_clears()   to authenticated;


-- =====================================================================
-- >>> push.sql
-- =====================================================================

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


-- =====================================================================
-- >>> active-status.sql
-- =====================================================================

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


-- =====================================================================
-- >>> myday-seen.sql
-- =====================================================================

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


-- =====================================================================
-- >>> relationship.sql
-- =====================================================================

-- =====================================================================
-- LINKA: partner invitations ("In a relationship with ..."), like Facebook
--
-- Run supabase/all.sql (it includes this file). It is safe to run as often as you like.
--
-- How it works
--   * profiles.relationship_partner is who you are listed with. People can NOT write it: the database sets it when the
--     other person CONFIRMS an invitation, and clears it for both people when either of them changes their relationship
--     status, removes the partner, or blocks the other.
--   * An invitation is one row in relationship_requests until it is confirmed, declined or cancelled (then the row is gone).
--     Only the two people involved can see it.
--   * Everything goes through the functions below; the table cannot be changed directly.
--   * The other person gets a "relationship_request" notification (with Confirm / Not now), and you get a
--     "relationship_accepted" notification when they confirm. (The two notification types are in the lists in
--     schema.sql, shares.sql and reactions.sql.)
-- Needs schema.sql first (profiles, connections, blocks, notifications).
-- =====================================================================

alter table public.profiles add column if not exists relationship_partner uuid references public.profiles(id) on delete set null;

-- the two new notification types (shares.sql and reactions.sql list them too, so running those never drops them)
do $$
declare c record;
begin
  for c in select conname from pg_constraint
            where conrelid = 'public.notifications'::regclass and contype = 'c'
              and pg_get_constraintdef(oid) like '%connection_request%'
  loop
    execute format('alter table public.notifications drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.notifications add constraint notifications_type_check
  check (type in ('like','comment','mention','connection_request','connection_accepted','story_reaction','system','share','comment_reaction','relationship_request','relationship_accepted'));

-- the statuses that can have a partner (the others, like Single or Divorced, cannot)
create or replace function private.relationship_kind_ok(_kind text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(_kind in ('in_relationship', 'engaged', 'married', 'civil_union', 'domestic_partnership', 'open_relationship', 'complicated'), false);
$$;

create table if not exists public.relationship_requests (
  id           uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.profiles(id) on delete cascade,
  addressee_id uuid not null references public.profiles(id) on delete cascade,
  kind         text not null check (kind in ('in_relationship', 'engaged', 'married', 'civil_union', 'domestic_partnership', 'open_relationship', 'complicated')),
  created_at   timestamptz not null default now(),
  check (requester_id <> addressee_id)
);
-- you can have one invitation out at a time, and there is never more than one between the same two people
create unique index if not exists relationship_requests_one_out on public.relationship_requests (requester_id);
create unique index if not exists relationship_requests_pair on public.relationship_requests (least(requester_id, addressee_id), greatest(requester_id, addressee_id));
create index if not exists relationship_requests_to on public.relationship_requests (addressee_id);

alter table public.relationship_requests enable row level security;
drop policy if exists relationship_requests_select on public.relationship_requests;
create policy relationship_requests_select on public.relationship_requests for select to authenticated
  using ((select auth.uid()) in (requester_id, addressee_id));
grant select on public.relationship_requests to authenticated;

-- Ends the partnership of _a and of the person _a is listed with. Both keep their status as it is.
create or replace function private.relationship_unlink_user(_a uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare other uuid;
begin
  select relationship_partner into other from public.profiles where id = _a;
  update public.profiles set relationship_partner = null where id = _a and relationship_partner is not null;
  if other is not null then
    update public.profiles set relationship_partner = null where id = other and relationship_partner = _a;
  end if;
end $$;

-- Changing your own status ends the partnership (the other person never ends up listed with a status you changed without them)
-- and withdraws an invitation you sent for the old status.
create or replace function private.relationship_status_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.relationship_status is distinct from old.relationship_status then
    -- an invitation I sent says "In a relationship" (or whatever): if my status moves away from it, it is withdrawn
    delete from public.notifications n using public.relationship_requests q
     where q.requester_id = old.id and q.kind is distinct from new.relationship_status
       and n.type = 'relationship_request' and n.actor_id = old.id and n.user_id = q.addressee_id;
    delete from public.relationship_requests where requester_id = old.id and kind is distinct from new.relationship_status;
    if old.relationship_partner is not null and new.relationship_partner is not distinct from old.relationship_partner then
      new.relationship_partner := null;
      update public.profiles set relationship_partner = null where id = old.relationship_partner and relationship_partner = old.id;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists profiles_relationship_status on public.profiles;
create trigger profiles_relationship_status before update of relationship_status on public.profiles
  for each row execute function private.relationship_status_changed();

-- Blocking someone ends any partnership and drops any invitation between you.
create or replace function private.blocks_drop_relationship() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.relationship_requests
   where (requester_id = new.blocker_id and addressee_id = new.blocked_id)
      or (requester_id = new.blocked_id and addressee_id = new.blocker_id);
  delete from public.notifications
   where type = 'relationship_request'
     and ((user_id = new.blocker_id and actor_id = new.blocked_id) or (user_id = new.blocked_id and actor_id = new.blocker_id));
  if (select relationship_partner from public.profiles where id = new.blocker_id) = new.blocked_id then
    perform private.relationship_unlink_user(new.blocker_id);
  end if;
  return new;
end $$;
drop trigger if exists blocks_drop_relationship on public.blocks;
create trigger blocks_drop_relationship after insert on public.blocks
  for each row execute function private.blocks_drop_relationship();

-- Invite someone you are connected with. Your own status becomes _kind straight away; the partner only shows
-- once they confirm. (Inviting again replaces your earlier invitation.)
create or replace function public.relationship_invite(_partner uuid, _kind text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid());
begin
  if me is null then raise exception 'Not signed in.'; end if;
  if _partner is null or _partner = me then raise exception 'Choose someone else.'; end if;
  if not private.relationship_kind_ok(_kind) then raise exception 'That relationship status cannot have a partner.'; end if;
  if not exists (select 1 from public.profiles where id = _partner) then raise exception 'That person was not found.'; end if;
  if private.is_blocked_either(me, _partner) then raise exception 'You cannot invite this person.'; end if;
  if not private.is_connected(me, _partner) then raise exception 'You can only invite someone you are connected with.'; end if;
  if exists (select 1 from public.profiles where id = me and relationship_partner is not null) then
    raise exception 'You are already listed with someone. Remove them first.';
  end if;
  if exists (select 1 from public.profiles where id = _partner and relationship_partner is not null) then
    raise exception 'That person is already listed with someone.';
  end if;
  if exists (select 1 from public.relationship_requests where requester_id = _partner and addressee_id = me) then
    raise exception 'That person already invited you. Open Notifications to confirm.';
  end if;

  delete from public.notifications where type = 'relationship_request' and actor_id = me;
  delete from public.relationship_requests where requester_id = me;
  update public.profiles set relationship_status = _kind where id = me;
  insert into public.relationship_requests (requester_id, addressee_id, kind) values (me, _partner, _kind);
  perform private.notify(_partner, me, 'relationship_request', null, null, _kind);
end $$;

-- Answer an invitation somebody sent me. Confirming lists the two of you together, with the status they chose.
create or replace function public.relationship_respond(_requester uuid, _accept boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  r  public.relationship_requests;
begin
  if me is null then raise exception 'Not signed in.'; end if;
  select * into r from public.relationship_requests where requester_id = _requester and addressee_id = me;
  if not found then raise exception 'That invitation is no longer available.'; end if;

  if not _accept then
    delete from public.relationship_requests where id = r.id;
    delete from public.notifications where type = 'relationship_request' and user_id = me and actor_id = _requester;
    return;
  end if;

  if private.is_blocked_either(me, _requester) then raise exception 'You cannot confirm this invitation.'; end if;
  if exists (select 1 from public.profiles where id in (me, _requester) and relationship_partner is not null) then
    raise exception 'One of you is already listed with someone else.';
  end if;

  update public.profiles set relationship_status = r.kind, relationship_partner = me         where id = _requester;
  update public.profiles set relationship_status = r.kind, relationship_partner = _requester where id = me;

  -- every other open invitation of either of you is moot now
  delete from public.relationship_requests
   where requester_id in (me, _requester) or addressee_id in (me, _requester);
  delete from public.notifications
   where type = 'relationship_request' and (user_id in (me, _requester) or actor_id in (me, _requester));
  perform private.notify(_requester, me, 'relationship_accepted', null, null, r.kind);
end $$;

-- Take back the invitation I sent.
create or replace function public.relationship_cancel() returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid());
begin
  if me is null then raise exception 'Not signed in.'; end if;
  delete from public.notifications where type = 'relationship_request' and actor_id = me;
  delete from public.relationship_requests where requester_id = me;
end $$;

-- Remove my partner (both of us stay with our status; only the link goes).
create or replace function public.relationship_unlink() returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid());
begin
  if me is null then raise exception 'Not signed in.'; end if;
  perform private.relationship_unlink_user(me);
end $$;

revoke execute on function public.relationship_invite(uuid, text), public.relationship_respond(uuid, boolean),
                           public.relationship_cancel(), public.relationship_unlink() from public, anon;
grant execute on function public.relationship_invite(uuid, text), public.relationship_respond(uuid, boolean),
                          public.relationship_cancel(), public.relationship_unlink() to authenticated;


-- =====================================================================
-- >>> comment-edit.sql
-- =====================================================================

-- =====================================================================
-- LINKA: edit a comment (the "..." next to a comment: Edit / Delete)
--
-- Run once (or just run all.sql). Safe to re-run. Run it again after re-running schema.sql.
--   * Comments get an "edited" time, shown as "Edited" next to the time.
--   * You can change the words of your own comment, and nothing else. Nobody can change anybody else's comment.
--   * Deleting stays as it was: you can delete your own comments, and the owner of a post can delete comments on it.
-- Without this file the "..." menu still deletes, but saving an edit says it needs a one-time database update.
-- =====================================================================

alter table public.comments add column if not exists edited_at timestamptz;

-- the author can edit, as long as they can still see the post (a block or a deactivated post stops it, like adding a comment)
drop policy if exists comments_update on public.comments;
create policy comments_update on public.comments for update to authenticated
  using (author_id = (select auth.uid()) and exists (select 1 from public.posts p where p.id = post_id))
  with check (author_id = (select auth.uid()) and exists (select 1 from public.posts p where p.id = post_id));

-- only the words: not the author, the post or the times
grant update (body) on public.comments to authenticated;

-- the "edited" time is set by the database, never by the app
create or replace function private.comments_mark_edited() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.body is distinct from old.body then
    new.edited_at = now();
  end if;
  return new;
end $$;
drop trigger if exists comments_edited on public.comments;
create trigger comments_edited before update on public.comments
  for each row execute function private.comments_mark_edited();


-- =====================================================================
-- >>> admin.sql
-- =====================================================================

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
