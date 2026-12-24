-- 家庭密碼、固定的家人、單趟旅程的客人連結。取代「邀請連結選名字」「建立者」「救援碼」。
-- 每支手機仍是匿名登入：輸入家庭密碼後，把這個身分記成家人。

create table public.families (
  id uuid primary key default gen_random_uuid(),
  password_hash text not null unique
);

create table public.people (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families on delete cascade,
  seq bigint generated always as identity,
  name text not null,
  avatar text,
  avatar_rev bigint not null default 0
);
create index on public.people (family_id);

create table public.family_sessions (
  user_id uuid primary key references auth.users on delete cascade,
  family_id uuid not null references public.families on delete cascade,
  person_id uuid references public.people on delete set null,
  seen_at timestamptz not null default now()
);
create index on public.family_sessions (family_id);
create index on public.family_sessions (person_id);

-- 用同一個 salt，登入時才能直接找到是哪個家庭，不必逐一比對
create table private.login_salt (salt text not null);
insert into private.login_salt values (extensions.gen_salt('bf', 8));

create table private.login_misses (user_id uuid not null, at timestamptz not null default now());

do $$
declare t text;
begin
  foreach t in array array['public.families', 'public.people', 'public.family_sessions', 'private.login_salt', 'private.login_misses'] loop
    execute format('alter table %s enable row level security', t);
    execute format('revoke all on %s from anon, authenticated', t);
  end loop;
end $$;

alter table public.trips add family_id uuid not null references public.families on delete cascade;
create index on public.trips (family_id);

-- 家人的名字和大頭貼在 people；只有客人的名字存在這裡
alter table public.members
  drop column is_owner,
  add person_id uuid references public.people on delete cascade,
  add going boolean not null default true,
  alter name drop not null,
  add check ((person_id is null) <> (name is null)),
  add unique (trip_id, person_id);
create index on public.members (person_id);

-- 每趟一條連結，家人之後要看得到，所以存原本的代碼
drop table public.trip_recovery, public.invites;
create table public.invites (
  trip_id uuid primary key references public.trips on delete cascade,
  code text not null unique
);
alter table public.invites enable row level security;
revoke all on public.invites from anon, authenticated;

drop function public.create_trip(text, date, date, text, text, text[]);
drop function public.join_trip(text, uuid, text, text);
drop function public.new_recovery(uuid);
drop function public.get_avatars(uuid, uuid[]);
drop function private.require_owner(uuid);
drop function private.add_member(uuid, text);

-- 目前登入的人屬於哪個家庭；超過 30 天沒打開就要再輸入密碼
create function private.my_family() returns uuid
language sql stable security definer set search_path = '' as $$
  select family_id from public.family_sessions
  where user_id = (select auth.uid()) and seen_at > now() - interval '30 days'
$$;

create function private.is_family(p_trip uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.trips where id = p_trip and family_id = private.my_family())
$$;

-- 目前登入的人在這趟旅程是哪位成員：先看家人，再看客人；都不是則為 null
create or replace function public.my_member(p_trip uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select m.id from public.family_sessions f join public.members m on m.person_id = f.person_id
     where f.user_id = (select auth.uid()) and f.seen_at > now() - interval '30 days' and m.trip_id = p_trip),
    (select s.member_id from public.member_sessions s
     where s.user_id = (select auth.uid()) and s.trip_id = p_trip)
  )
$$;

create function private.require_family(p_trip uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_member(p_trip);
  if not private.is_family(p_trip) then raise exception 'not_family'; end if;
end $$;

create or replace function private.in_topic(p_topic text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case when p_topic ~ '^trip:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
    then public.my_member(substr(p_topic, 6)::uuid) is not null else false end
$$;

create function private.clean_avatar(p text) returns text
language plpgsql immutable set search_path = '' as $$
begin
  if length(p) > 120000 or p !~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$' then raise exception 'invalid_input'; end if;
  return p;
end $$;

-- 密碼 ------------------------------------------------------------------

-- 不分大小寫，忽略空白和連字號，全形當成半形
create function private.plain_password(p text) returns text
language sql immutable set search_path = '' as $$
  select lower(regexp_replace(normalize(coalesce(p, ''), NFKC), '[\s-]', '', 'g'))
$$;

create function private.password_hash(p text) returns text
language sql stable security definer set search_path = '' as $$
  select extensions.crypt(private.hash(private.plain_password(p)), (select salt from private.login_salt))
$$;

create function private.new_password_hash(p text) returns text
language plpgsql stable security definer set search_path = '' as $$
begin
  if char_length(private.plain_password(p)) not between 8 and 60 then raise exception 'invalid_input'; end if;
  return private.password_hash(p);
end $$;

-- 沒有畫面會呼叫；由管理資料庫的人建立
create function private.create_family(p_password text, p_names text[]) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  insert into public.families (password_hash) values (private.new_password_hash(p_password)) returning id into v;
  insert into public.people (family_id, name)
  select v, private.clean(x.name, 1, 40) from unnest(p_names) with ordinality x (name, n) order by x.n;
  return v;
end $$;

-- 回傳 ok、wrong、locked。密碼錯時不能丟出例外，否則錯誤次數會跟著被取消
create function public.enter_family(p_password text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_family uuid;
begin
  if v_user is null then raise exception 'not_member'; end if;
  perform pg_advisory_xact_lock(hashtext('enter_family')); -- 同時送出也要一個一個算
  delete from private.login_misses where at < now() - interval '1 hour';
  if (select count(*) from private.login_misses where user_id = v_user and at > now() - interval '15 minutes') >= 5
    or (select count(*) from private.login_misses) >= 100 then
    return 'locked';
  end if;

  select id into v_family from public.families where password_hash = private.password_hash(p_password);
  if v_family is null then
    insert into private.login_misses (user_id) values (v_user);
    return 'wrong';
  end if;

  delete from private.login_misses where user_id = v_user;
  insert into public.family_sessions as s (user_id, family_id) values (v_user, v_family)
  on conflict (user_id) do update set seen_at = now(), family_id = excluded.family_id,
    person_id = case when s.family_id = excluded.family_id then s.person_id end;
  return 'ok';
end $$;

-- 每次打開都呼叫，順便重新計算 30 天。不是家人時為 null
create function public.family_home() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  update public.family_sessions set seen_at = now()
  where user_id = auth.uid() and seen_at between now() - interval '30 days' and now() - interval '1 hour';
  return (
    select jsonb_build_object('me', s.person_id, 'people', (
      select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'avatarRev', p.avatar_rev) order by p.seq), '[]')
      from public.people p where p.family_id = s.family_id))
    from public.family_sessions s
    where s.user_id = auth.uid() and s.family_id = private.my_family()
  );
end $$;

create function public.choose_person(p_person uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.people where id = p_person and family_id = private.my_family()) then
    raise exception 'not_family';
  end if;
  update public.family_sessions set person_id = p_person where user_id = auth.uid();
end $$;

-- 名字和大頭貼只存一份；全家的旅程都通知一次。null 表示不變
create function public.save_person(p_person uuid, p_name text, p_avatar text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_family uuid := private.my_family();
begin
  if not exists (select 1 from public.people where id = p_person and family_id = v_family) then
    raise exception 'not_family';
  end if;
  perform 1 from public.trips where family_id = v_family order by id for update;
  update public.people set
    name = case when p_name is null then name else private.clean(p_name, 1, 40) end,
    avatar = case when p_avatar is null then avatar else private.clean_avatar(p_avatar) end,
    avatar_rev = avatar_rev + case when p_avatar is null then 0 else 1 end
  where id = p_person;
  update public.trips set rev = rev + 1 where family_id = v_family;
end $$;

create function public.set_password(p_new text, p_sign_out boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v_family uuid := private.my_family();
begin
  if v_family is null then raise exception 'not_family'; end if;
  update public.families set password_hash = private.new_password_hash(p_new) where id = v_family;
  -- 資料列留著，重新登入時才記得是誰
  if p_sign_out then
    update public.family_sessions set seen_at = '-infinity' where family_id = v_family and user_id <> auth.uid();
  end if;
exception when unique_violation then raise exception 'invalid_input';
end $$;

-- 看得到的人的大頭貼：自己的家人、同一趟旅程的家人和客人
create function public.get_faces(p_ids uuid[]) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(x.id, jsonb_build_object('rev', x.rev, 'data', x.data)), '{}')
  from (
    select p.id, p.avatar_rev as rev, p.avatar as data from public.people p
    where p.id = any (p_ids) and p.avatar is not null and (p.family_id = private.my_family()
      or exists (select 1 from public.members m where m.person_id = p.id and public.my_member(m.trip_id) is not null))
    union all
    select a.member_id, a.rev, a.data from public.member_avatars a
    where a.member_id = any (p_ids) and public.my_member(a.trip_id) is not null
  ) x
$$;

-- 旅程 ------------------------------------------------------------------

create function public.create_trip(p_name text, p_start date, p_end date, p_tz text, p_going uuid[]) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_family uuid := private.my_family();
  v_trip uuid;
begin
  if v_family is null then raise exception 'not_family'; end if;
  if p_start is null or p_end is null or p_end < p_start or p_end - p_start > 29
    or p_tz is null or not exists (select 1 from pg_catalog.pg_timezone_names where name = p_tz)
    or not exists (select 1 from public.people where family_id = v_family and id = any (p_going)) then
    raise exception 'invalid_input';
  end if;

  insert into public.trips (family_id, name, start_date, end_date, tz)
  values (v_family, private.clean(p_name, 1, 40), p_start, p_end, p_tz)
  returning id into v_trip;
  insert into public.days (trip_id, date) select v_trip, p_start + i from generate_series(0, p_end - p_start) i;
  -- 沒去的家人也有一筆，才能一起編輯
  insert into public.members (trip_id, person_id, going)
  select v_trip, id, id = any (p_going) from public.people where family_id = v_family order by seq;
  return v_trip;
end $$;

create or replace function public.my_trips() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', t.id, 'name', t.name, 'startDate', t.start_date, 'endDate', t.end_date
  ) order by t.start_date, t.created_at), '[]')
  from public.trips t
  where t.family_id = private.my_family()
    or exists (select 1 from public.member_sessions s where s.trip_id = t.id and s.user_id = (select auth.uid()))
$$;

create or replace function public.delete_trip(p_trip uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_family(p_trip);
  perform private.bump(p_trip);
  delete from public.trips where id = p_trip;
end $$;

create function private.check_room(p_trip uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if (select count(*) from public.members where trip_id = p_trip and going and not removed) >= 20 then
    raise exception 'trip_full';
  end if;
end $$;

-- 這趟有沒有去；至少留一位家人
create function public.set_going(p_trip uuid, p_member uuid, p_going boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_family(p_trip);
  perform private.bump(p_trip);
  if not exists (select 1 from public.members where id = p_member and trip_id = p_trip and person_id is not null and going <> p_going) then
    return; -- 別人剛好先改了
  end if;
  if p_going then perform private.check_room(p_trip); end if;
  update public.members set going = p_going where id = p_member;
  if not exists (select 1 from public.members where trip_id = p_trip and person_id is not null and going) then
    raise exception 'invalid_input';
  end if;
end $$;

create function private.trip_members(p_trip uuid, p_going boolean) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'name', coalesce(p.name, m.name), 'guest', m.person_id is null,
    'face', coalesce(m.person_id, m.id), 'seq', coalesce(p.seq, m.seq), 'avatarRev', coalesce(p.avatar_rev, a.rev, 0))
    order by m.person_id is null, p.seq, m.seq), '[]')
  from public.members m
  left join public.people p on p.id = m.person_id
  left join public.member_avatars a on a.member_id = m.id
  where m.trip_id = p_trip and m.going = p_going and not m.removed
$$;

create or replace function public.get_trip(p_trip uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_me uuid := private.require_member(p_trip);
  v_family boolean := private.is_family(p_trip);
begin
  return (
    select jsonb_build_object(
      'trip', jsonb_build_object('id', t.id, 'name', t.name, 'startDate', t.start_date,
        'endDate', t.end_date, 'tz', t.tz, 'rev', t.rev),
      'me', v_me,
      'days', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'date', d.date, 'title', d.title,
          'city', d.city, 'startMin', d.start_min, 'mode', d.mode) order by d.date), '[]')
        from public.days d where d.trip_id = t.id),
      'stops', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'dayId', s.day_id, 'rank', s.rank,
          'name', s.name, 'placeId', s.place_id, 'stayMin', s.stay_min, 'fixedMin', s.fixed_min,
          'sticker', s.sticker, 'note', s.note, 'stamped', s.stamped, 'deleted', s.deleted) order by s.rank, s.id), '[]')
        from public.stops s where s.trip_id = t.id),
      'legs', (select coalesce(jsonb_agg(jsonb_build_object('fromStop', l.from_stop, 'toStop', l.to_stop,
          'mode', l.mode, 'minutes', l.minutes) order by l.from_stop, l.to_stop), '[]')
        from public.legs l where l.trip_id = t.id),
      'family', v_family,
      'members', private.trip_members(t.id, true),
      'away', case when v_family then private.trip_members(t.id, false) else '[]' end,
      'packs', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'memberId', p.member_id,
          'name', p.name, 'done', p.done) order by p.seq), '[]')
        from public.pack_items p
        join public.members m on m.id = p.member_id
        where p.trip_id = t.id and m.going and not m.removed),
      'changes', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'rev', c.rev,
          'memberId', c.member_id, 'memberName', c.name, 'at', c.at, 'op', c.op, 'label', c.label,
          'sameDay', coalesce(c.before -> 'dayId' = c.after -> 'dayId', false), 'undone', c.undone, 'undoOf', c.undo_of) order by c.rev desc), '[]')
        from (
          select ch.*, coalesce(q.name, m.name) as name
          from public.changes ch
          join public.members m on m.id = ch.member_id
          left join public.people q on q.id = m.person_id
          where ch.trip_id = t.id and not ch.merged
          order by ch.rev desc limit 50
        ) c)
    )
    from public.trips t where t.id = p_trip
  );
end $$;

-- 客人 ------------------------------------------------------------------

create or replace function private.trip_of_invite(p_code text) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare v uuid;
begin
  select trip_id into v from public.invites where code = p_code;
  if v is null then raise exception 'invite_invalid'; end if;
  return v;
end $$;

create or replace function private.replace_invite(p_trip uuid) returns text
language sql volatile security definer set search_path = '' as $$
  insert into public.invites (trip_id, code) values (p_trip, substr(private.new_code(), 1, 32))
  on conflict (trip_id) do update set code = excluded.code
  returning code
$$;

create function public.get_invite(p_trip uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_family(p_trip);
  return (select code from public.invites where trip_id = p_trip);
end $$;

create or replace function public.rotate_invite(p_trip uuid) returns text
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_family(p_trip);
  return private.replace_invite(p_trip);
end $$;

create or replace function public.peek_invite(p_code text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_trip uuid := private.trip_of_invite(p_code);
begin
  return (
    select jsonb_build_object('tripId', t.id, 'tripName', t.name, 'alreadyMember', public.my_member(t.id) is not null,
      'guests', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'avatar', a.data) order by m.seq), '[]')
        from public.members m left join public.member_avatars a on a.member_id = m.id
        where m.trip_id = t.id and m.person_id is null and not m.removed))
    from public.trips t where t.id = v_trip
  );
end $$;

create function private.save_guest_avatar(p_trip uuid, p_member uuid, p_avatar text) returns void
language sql volatile security definer set search_path = '' as $$
  insert into public.member_avatars (member_id, trip_id, data) values (p_member, p_trip, private.clean_avatar(p_avatar))
  on conflict (member_id) do update set data = excluded.data, rev = public.member_avatars.rev + 1
$$;

-- p_member 是以前加入過的自己；第一次來則給名字和大頭貼
create function public.join_trip(p_code text, p_member uuid, p_name text, p_avatar text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_trip uuid := private.trip_of_invite(p_code);
  v_member uuid;
begin
  if auth.uid() is null then raise exception 'not_member'; end if;
  -- 先鎖住再檢查，連按兩次才不會變成兩個人
  perform 1 from public.trips where id = v_trip for update;
  v_member := public.my_member(v_trip);
  if v_member is not null then return v_member; end if;
  perform private.bump(v_trip);

  if p_member is not null then
    select id into v_member from public.members
    where id = p_member and trip_id = v_trip and person_id is null and not removed;
    if v_member is null then raise exception 'invalid_input'; end if;
  else
    perform private.check_room(v_trip);
    insert into public.members (trip_id, name) values (v_trip, private.clean(p_name, 1, 40)) returning id into v_member;
    if p_avatar is not null then perform private.save_guest_avatar(v_trip, v_member, p_avatar); end if;
  end if;

  insert into public.member_sessions (user_id, trip_id, member_id) values (auth.uid(), v_trip, v_member);
  return v_member;
end $$;

-- 客人改自己的名字和大頭貼，家人也能幫忙改。null 表示不變
drop function public.save_member(uuid, uuid, text, text);
create function public.save_member(p_trip uuid, p_member uuid, p_name text, p_avatar text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_member is distinct from private.require_member(p_trip) then perform private.require_family(p_trip); end if;
  perform private.bump(p_trip);
  update public.members set name = case when p_name is null then name else private.clean(p_name, 1, 40) end
  where id = p_member and trip_id = p_trip and person_id is null and not removed;
  if not found then raise exception 'invalid_input'; end if;
  if p_avatar is not null then perform private.save_guest_avatar(p_trip, p_member, p_avatar); end if;
end $$;

-- 連結在同一個交易裡換新，被移除的人才不能用舊連結再進來；回傳新的邀請碼
create or replace function public.remove_member(p_trip uuid, p_member uuid) returns text
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_family(p_trip);
  perform private.bump(p_trip);
  update public.members set removed = true
  where id = p_member and trip_id = p_trip and person_id is null and not removed;
  if not found then raise exception 'invalid_input'; end if;
  delete from public.member_sessions where member_id = p_member;
  delete from public.member_avatars where member_id = p_member;
  return private.replace_invite(p_trip);
end $$;

revoke execute on all functions in schema public, private from public, anon;
grant execute on function
  public.enter_family(text),
  public.family_home(),
  public.choose_person(uuid),
  public.save_person(uuid, text, text),
  public.set_password(text, boolean),
  public.get_faces(uuid[]),
  public.create_trip(text, date, date, text, uuid[]),
  public.set_going(uuid, uuid, boolean),
  public.get_invite(uuid),
  public.join_trip(text, uuid, text, text),
  public.save_member(uuid, uuid, text, text)
to authenticated;
grant execute on function public.awake() to anon;
