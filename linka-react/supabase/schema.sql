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
