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
