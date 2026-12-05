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
