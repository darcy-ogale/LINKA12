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
