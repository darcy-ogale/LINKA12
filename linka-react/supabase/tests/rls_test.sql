-- RLS / trigger test for LINKA. Run against a scratch database that already has
-- schema.sql applied (and a Supabase-like auth/storage schema).  Prints PASS/FAIL.
\set ON_ERROR_STOP off
create temp table results(name text, ok boolean, detail text);
grant all on results to authenticated, anon;

create or replace function pg_temp.as_user(u uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(u::text,''), false);
  execute 'set role authenticated';
end $$;
create or replace function pg_temp.as_admin() returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('request.jwt.claim.sub','',false); end $$;

select pg_temp.as_admin();
-- three registered users (profiles are created by the trigger)
insert into auth.users(id,email,raw_user_meta_data) values
 ('aaaaaaaa-0000-0000-0000-000000000001','ann@example.com','{"full_name":"Ann Lee","username":"ann"}'),
 ('bbbbbbbb-0000-0000-0000-000000000002','bob@example.com','{"full_name":"Bob Ray","username":"bob_r"}'),
 ('cccccccc-0000-0000-0000-000000000003','cat@example.com','{"full_name":"Cat"}');

do $$
declare A uuid:='aaaaaaaa-0000-0000-0000-000000000001'; B uuid:='bbbbbbbb-0000-0000-0000-000000000002'; C uuid:='cccccccc-0000-0000-0000-000000000003';
        n int; pid uuid; pid2 uuid; pid3 uuid; cid uuid; conv uuid; sid uuid; ok boolean; msg text;
begin
  -- Fresh DB has no content
  perform pg_temp.as_admin();
  insert into pg_temp.results select 'no demo content', (select count(*) from public.posts)=0 and (select count(*) from public.notifications)=0 and (select count(*) from public.stories)=0 and (select count(*) from public.messages)=0, '';
  insert into pg_temp.results select 'profile auto-created w/ username', (select username from public.profiles where id=A)='ann' and (select username from public.profiles where id=C)='cat', '';

  -- posts audience
  perform pg_temp.as_user(A);
  insert into public.posts(author_id,body,audience) values (A,'hello @bob_r #linka','public') returning id into pid;
  insert into public.posts(author_id,body,audience) values (A,'connections only','connections') returning id into pid2;
  insert into public.posts(author_id,body,audience) values (A,'private','me') returning id into pid3;
  perform pg_temp.as_user(B);
  select count(*) into n from public.posts;
  insert into pg_temp.results values ('stranger sees only public post', n=1, n::text);
  -- impersonation blocked
  begin insert into public.posts(author_id,body) values (A,'fake'); ok:=false; exception when others then ok:=true; end;
  insert into pg_temp.results values ('cannot post as someone else', ok, '');
  -- mention notification
  perform pg_temp.as_admin();
  insert into pg_temp.results select 'mention notification created', exists(select 1 from public.notifications where user_id=B and type='mention' and post_id=pid), '';
  insert into pg_temp.results select 'no self notification', not exists(select 1 from public.notifications where user_id=A), '';

  -- connection flow
  perform pg_temp.as_user(B);
  insert into public.connections(requester_id,addressee_id) values (B,A);
  perform pg_temp.as_admin();
  insert into pg_temp.results select 'connection request notifies addressee', exists(select 1 from public.notifications where user_id=A and type='connection_request' and actor_id=B), '';
  perform pg_temp.as_user(B);
  update public.connections set status='accepted' where requester_id=B and addressee_id=A;
  get diagnostics n = row_count;
  insert into pg_temp.results values ('requester cannot accept own request', n=0, n::text);
  perform pg_temp.as_user(C);
  select count(*) into n from public.connections;
  insert into pg_temp.results values ('third party sees no connections', n=0, n::text);
  update public.connections set status='accepted';
  get diagnostics n = row_count;
  insert into pg_temp.results values ('third party cannot accept', n=0, n::text);
  perform pg_temp.as_user(A);
  update public.connections set status='accepted', responded_at=now() where addressee_id=A;
  get diagnostics n = row_count;
  insert into pg_temp.results values ('addressee accepts', n=1, n::text);
  perform pg_temp.as_admin();
  insert into pg_temp.results select 'accept: request notif replaced by accepted notif', not exists(select 1 from public.notifications where type='connection_request') and exists(select 1 from public.notifications where user_id=B and type='connection_accepted'), '';
  perform pg_temp.as_user(B);
  select count(*) into n from public.posts;
  insert into pg_temp.results values ('connection sees public+connections posts, not private', n=2, n::text);
  perform pg_temp.as_user(C);
  select count(*) into n from public.posts;
  insert into pg_temp.results values ('non-connection still sees 1', n=1, n::text);

  -- edit / delete permissions
  perform pg_temp.as_user(B);
  update public.posts set body='hacked' where id=pid; get diagnostics n=row_count;
  insert into pg_temp.results values ('cannot edit others post', n=0, n::text);
  delete from public.posts where id=pid; get diagnostics n=row_count;
  insert into pg_temp.results values ('cannot delete others post', n=0, n::text);
  perform pg_temp.as_user(A);
  update public.posts set body='hello again' where id=pid; get diagnostics n=row_count;
  insert into pg_temp.results values ('author edits post', n=1 and (select edited_at is not null from public.posts where id=pid), '');

  -- likes + notifications
  perform pg_temp.as_user(B);
  insert into public.post_likes values (pid,B);
  begin insert into public.post_likes values (pid,B); ok:=false; exception when unique_violation then ok:=true; end;
  insert into pg_temp.results values ('duplicate like rejected', ok, '');
  perform pg_temp.as_admin();
  insert into pg_temp.results select 'like notifies author', exists(select 1 from public.notifications where user_id=A and type='like' and actor_id=B and post_id=pid), '';
  perform pg_temp.as_user(B);
  delete from public.post_likes where post_id=pid and user_id=B;
  perform pg_temp.as_admin();
  insert into pg_temp.results select 'unlike removes notification', not exists(select 1 from public.notifications where type='like'), '';
  perform pg_temp.as_user(B);
  begin insert into public.post_likes values (pid3,B); ok:=false; exception when others then ok:=true; end;
  insert into pg_temp.results values ('cannot like invisible post', ok, '');

  -- comments
  perform pg_temp.as_user(B);
  insert into public.comments(post_id,author_id,body) values (pid,B,'nice') returning id into cid;
  perform pg_temp.as_user(C);
  delete from public.comments where id=cid; get diagnostics n=row_count;
  insert into pg_temp.results values ('stranger cannot delete comment', n=0, '');
  perform pg_temp.as_admin();
  insert into pg_temp.results select 'comment notifies post author', exists(select 1 from public.notifications where user_id=A and type='comment'), '';
  perform pg_temp.as_user(B);
  delete from public.comments where id=cid; get diagnostics n=row_count;
  insert into pg_temp.results values ('author deletes own comment', n=1, '');

  -- direct notification tampering
  perform pg_temp.as_user(B);
  begin insert into public.notifications(user_id,type) values (A,'system'); ok:=false; exception when others then ok:=true; end;
  insert into pg_temp.results values ('cannot insert notifications directly', ok, '');
  perform pg_temp.as_user(A);
  update public.notifications set read_at=now() where user_id=A; get diagnostics n=row_count;
  insert into pg_temp.results values ('mark own notifications read', n>=1, n::text);
  perform pg_temp.as_user(B);
  update public.notifications set read_at=now() where user_id=A; get diagnostics n=row_count;
  insert into pg_temp.results values ('cannot touch others notifications', n=0, '');

  -- profile hardening
  begin update public.profiles set badges='{verified}' where id=B; ok:=false; exception when others then ok:=true; end;
  insert into pg_temp.results values ('cannot self-grant badges', ok, '');
  update public.profiles set full_name='Bobby' where id=A; get diagnostics n=row_count;
  insert into pg_temp.results values ('cannot edit another profile', n=0, '');
  update public.profiles set bio='hi' where id=B; get diagnostics n=row_count;
  insert into pg_temp.results values ('edit own profile', n=1, '');
  begin update public.profiles set username='ann' where id=B; ok:=false; exception when unique_violation then ok:=true; end;
  insert into pg_temp.results values ('duplicate username rejected', ok, '');

  -- messaging
  perform pg_temp.as_user(A);
  insert into public.conversations(user_a,user_b) values (least(A,B),greatest(A,B)) returning id into conv;
  insert into public.messages(conversation_id,sender_id,body) values (conv,A,'hi bob');
  perform pg_temp.as_user(C);
  select count(*) into n from public.messages; insert into pg_temp.results values ('outsider cannot read messages', n=0, '');
  select count(*) into n from public.conversations; insert into pg_temp.results values ('outsider cannot read conversations', n=0, '');
  begin insert into public.messages(conversation_id,sender_id,body) values (conv,C,'intrude'); ok:=false; exception when others then ok:=true; end;
  insert into pg_temp.results values ('outsider cannot post into conversation', ok, '');
  perform pg_temp.as_user(B);
  select count(*) into n from public.messages; insert into pg_temp.results values ('recipient reads message', n=1, '');
  update public.messages set read_at=now() where conversation_id=conv; get diagnostics n=row_count;
  insert into pg_temp.results values ('recipient marks read', n=1, '');
  delete from public.messages where conversation_id=conv; get diagnostics n=row_count;
  insert into pg_temp.results values ('recipient cannot delete sender message', n=0, '');
  perform pg_temp.as_user(A);
  update public.messages set read_at=null where conversation_id=conv; get diagnostics n=row_count;
  insert into pg_temp.results values ('sender cannot flip read state', n=0, '');
  delete from public.messages where conversation_id=conv; get diagnostics n=row_count;
  insert into pg_temp.results values ('sender deletes own message', n=1, '');

  -- stories
  perform pg_temp.as_user(A);
  insert into public.stories(author_id,kind,text_content,bg_from,bg_to) values (A,'text','my day','#1264e8','#6aa9ff') returning id into sid;
  begin insert into public.stories(author_id,kind,text_content,expires_at) values (A,'text','too long', now()+interval '3 days'); ok:=false; exception when others then ok:=true; end;
  insert into pg_temp.results values ('story cannot outlive 24h', ok, '');
  perform pg_temp.as_user(B);
  select count(*) into n from public.stories; insert into pg_temp.results values ('connection sees story', n=1, '');
  perform pg_temp.as_user(C);
  select count(*) into n from public.stories; insert into pg_temp.results values ('non-connection does not see story', n=0, '');
  perform pg_temp.as_admin();
  update public.stories set created_at=now()-interval '25 hours', expires_at=now()-interval '1 hour' where id=sid;
  perform pg_temp.as_user(A);
  select count(*) into n from public.stories; insert into pg_temp.results values ('expired story hidden even from author', n=0, '');
  perform pg_temp.as_admin(); update public.stories set created_at=now(), expires_at=now()+interval '24 hours' where id=sid;
  perform pg_temp.as_user(B);
  insert into public.story_reactions values (sid,B,'heart');
  perform pg_temp.as_admin();
  insert into pg_temp.results select 'story reaction notifies author', exists(select 1 from public.notifications where user_id=A and type='story_reaction'), '';

  -- blocking
  perform pg_temp.as_user(A);
  insert into public.blocks values (A,B);
  perform pg_temp.as_user(B);
  select count(*) into n from public.posts where author_id=A; insert into pg_temp.results values ('blocked user no longer sees blocker posts', n=0, n::text);
  begin insert into public.messages(conversation_id,sender_id,body) values (conv,B,'still there?'); ok:=false; exception when others then ok:=true; end;
  insert into pg_temp.results values ('blocked user cannot message', ok, '');
  perform pg_temp.as_user(A);
  select count(*) into n from public.suggested_people(); insert into pg_temp.results values ('suggestions exclude blocked/connected', n=1, n::text);  -- only Cat

  -- suggestions & hashtags
  perform pg_temp.as_user(C);
  insert into public.posts(author_id,body) values (C,'Loving #LINKA and #linka again');
  select count(*) into n from public.trending_hashtags(5) where tag='linka' and post_count=1; insert into pg_temp.results values ('trending hashtag from real post', n=1, '');
  -- anon cannot read anything
  perform pg_temp.as_admin(); execute 'set role anon';
  begin perform count(*) from public.posts; ok:=false; exception when others then ok:=true; end;
  insert into pg_temp.results values ('anon cannot read posts', ok, '');
  perform pg_temp.as_admin();
end $$;

select case when ok then 'PASS' else 'FAIL' end as r, name, detail from results order by ok, name;
select count(*) filter (where ok) as passed, count(*) filter (where not ok) as failed from results;
