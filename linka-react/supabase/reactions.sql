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
