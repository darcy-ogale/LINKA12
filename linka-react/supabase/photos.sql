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
