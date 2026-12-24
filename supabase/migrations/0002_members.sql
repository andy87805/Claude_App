-- 邀請連結、加入、救援碼、成員管理，以及「行程有更新」的廣播

create function private.require_owner(p_trip uuid) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare v uuid := private.require_member(p_trip);
begin
  if not exists (select 1 from public.members where id = v and is_owner) then raise exception 'not_owner'; end if;
  return v;
end $$;

-- 版本號加 1。同時鎖住這趟旅程，讓同一趟的修改一個一個來
create function private.bump(p_trip uuid) returns bigint
language sql volatile security definer set search_path = '' as $$
  update public.trips set rev = rev + 1 where id = p_trip returning rev
$$;

create function private.trip_of_invite(p_code text) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare v uuid;
begin
  select trip_id into v from public.invites where code_hash = private.hash(coalesce(p_code, '')) and active;
  if v is null then raise exception 'invite_invalid'; end if;
  return v;
end $$;

create function private.add_member(p_trip uuid, p_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  if (select count(*) from public.members where trip_id = p_trip and not removed) >= 10 then
    raise exception 'trip_full';
  end if;
  insert into public.members (trip_id, name) values (p_trip, private.clean(p_name, 1, 40)) returning id into v;
  return v;
end $$;

create function public.peek_invite(p_code text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_trip uuid := private.trip_of_invite(p_code);
begin
  return (
    select jsonb_build_object(
      'tripId', t.id,
      'tripName', t.name,
      'alreadyMember', public.my_member(t.id) is not null,
      'members', (select jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'isOwner', m.is_owner,
          'avatar', a.data) order by m.seq)
        from public.members m
        left join public.member_avatars a on a.member_id = m.id
        where m.trip_id = t.id and not m.removed)
    )
    from public.trips t where t.id = v_trip
  );
end $$;

create function public.join_trip(p_code text, p_member uuid, p_new_name text, p_recovery text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_trip uuid := private.trip_of_invite(p_code);
  v_member uuid := public.my_member(v_trip);
  v_is_owner boolean;
begin
  if auth.uid() is null then raise exception 'not_member'; end if;
  if v_member is not null then return v_member; end if;

  -- 先鎖住再檢查，連按兩次才不會變成兩個人
  perform private.bump(v_trip);
  v_member := public.my_member(v_trip);
  if v_member is not null then return v_member; end if;

  if p_member is not null then
    select id, is_owner into v_member, v_is_owner
    from public.members where id = p_member and trip_id = v_trip and not removed;
    if v_member is null then raise exception 'invalid_input'; end if;
    if v_is_owner then
      if coalesce(p_recovery, '') = '' then raise exception 'recovery_required'; end if;
      if not exists (
        select 1 from public.trip_recovery
        where trip_id = v_trip
          and code_hash = private.hash(upper(regexp_replace(p_recovery, '[^0-9A-Za-z]', '', 'g')))
      ) then raise exception 'recovery_invalid'; end if;
    end if;
  else
    v_member := private.add_member(v_trip, p_new_name);
  end if;

  insert into public.member_sessions (user_id, trip_id, member_id) values (auth.uid(), v_trip, v_member);
  return v_member;
end $$;

-- 舊連結立刻失效，回傳新的邀請碼
create function private.replace_invite(p_trip uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare v_code text := substr(private.new_code(), 1, 32);
begin
  update public.invites set active = false where trip_id = p_trip;
  insert into public.invites (trip_id, code_hash) values (p_trip, private.hash(v_code));
  return v_code;
end $$;

create function public.rotate_invite(p_trip uuid) returns text
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_owner(p_trip);
  return private.replace_invite(p_trip);
end $$;

-- 救援碼弄丟時換一組，舊的失效
create function public.new_recovery(p_trip uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare v_code text := upper(substr(private.new_code(), 1, 16));
begin
  perform private.require_owner(p_trip);
  update public.trip_recovery set code_hash = private.hash(v_code) where trip_id = p_trip;
  return regexp_replace(v_code, '(.{4})(.{4})(.{4})(.{4})', '\1-\2-\3-\4');
end $$;

-- 保留成員資料列，修改紀錄才能繼續顯示名字。
-- 邀請連結在同一個交易裡換新，被移除的人才不能用舊連結再進來；回傳新的邀請碼
create function public.remove_member(p_trip uuid, p_member uuid) returns text
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_owner(p_trip);
  perform private.bump(p_trip);
  update public.members set removed = true
  where id = p_member and trip_id = p_trip and not is_owner and not removed;
  if not found then raise exception 'invalid_input'; end if;
  delete from public.member_sessions where member_id = p_member;
  delete from public.member_avatars where member_id = p_member;
  return private.replace_invite(p_trip);
end $$;

create function public.delete_trip(p_trip uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_owner(p_trip);
  perform private.bump(p_trip);
  delete from public.trips where id = p_trip;
end $$;

-- p_member 為 null 時新增一位；p_name 或 p_avatar 為 null 表示不變
create function public.save_member(p_trip uuid, p_member uuid, p_name text, p_avatar text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := private.require_member(p_trip);
  v_member uuid := p_member;
begin
  if p_member is distinct from v_me then perform private.require_owner(p_trip); end if;
  perform private.bump(p_trip);

  if v_member is null then
    v_member := private.add_member(p_trip, p_name);
  else
    update public.members
    set name = case when p_name is null then name else private.clean(p_name, 1, 40) end
    where id = v_member and trip_id = p_trip and not removed;
    if not found then raise exception 'invalid_input'; end if;
  end if;

  if p_avatar is not null then
    if length(p_avatar) > 120000 or p_avatar !~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$' then
      raise exception 'invalid_input';
    end if;
    insert into public.member_avatars (member_id, trip_id, data) values (v_member, p_trip, p_avatar)
    on conflict (member_id) do update set data = excluded.data, rev = public.member_avatars.rev + 1;
  end if;
  return v_member;
end $$;

-- p_members 為 null 時回傳全部
create function public.get_avatars(p_trip uuid, p_members uuid[] default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_member(p_trip);
  return (
    select coalesce(jsonb_object_agg(member_id, jsonb_build_object('rev', rev, 'data', data)), '{}')
    from public.member_avatars
    where trip_id = p_trip and (p_members is null or member_id = any (p_members))
  );
end $$;

-- 只廣播版本號，不送內容；收到的人再用自己的權限重新讀取
create function private.announce() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform realtime.send(jsonb_build_object('rev', new.rev), 'change', 'trip:' || new.id, true);
  return null;
end $$;

create trigger announce after update of rev on public.trips
for each row when (old.rev is distinct from new.rev) execute function private.announce();

create function private.in_topic(p_topic text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.member_sessions
    where user_id = (select auth.uid()) and p_topic = 'trip:' || trip_id
  )
$$;

create policy "成員可加入旅程頻道" on realtime.messages for select to authenticated
using (extension in ('broadcast', 'presence') and private.in_topic((select realtime.topic())));

create policy "成員可顯示在線" on realtime.messages for insert to authenticated
with check (extension = 'presence' and private.in_topic((select realtime.topic())));

revoke execute on all functions in schema public, private from public, anon;
grant usage on schema private to authenticated;
grant execute on function private.in_topic(text) to authenticated;
grant execute on function
  public.peek_invite(text),
  public.join_trip(text, uuid, text, text),
  public.rotate_invite(uuid),
  public.new_recovery(uuid),
  public.remove_member(uuid, uuid),
  public.delete_trip(uuid),
  public.save_member(uuid, uuid, text, text),
  public.get_avatars(uuid, uuid[])
to authenticated;
