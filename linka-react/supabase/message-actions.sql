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
