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
