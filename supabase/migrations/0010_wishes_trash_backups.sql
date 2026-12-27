-- 想去清單、刪除的旅程留 30 天、每日備份。設計見 docs/superpowers/specs/2026-12-27-wishes-overview-trash-design.md

-- 想去清單 --------------------------------------------------------------

create table public.wishes (
  id uuid primary key,
  trip_id uuid not null references public.trips on delete cascade,
  seq bigint generated always as identity,
  member_id uuid not null references public.members on delete cascade,
  name text not null,
  lat double precision check (lat between -90 and 90),
  lon double precision check (lon between -180 and 180),
  pinned boolean not null default false,
  -- 排進行程後是哪個地點。那個地點被刪掉，就又回到清單
  stop_id uuid references public.stops on delete set null,
  check ((lat is null) = (lon is null))
);
create index on public.wishes (trip_id);
create index on public.wishes (member_id);
create index on public.wishes (stop_id);

create table public.wish_likes (
  wish_id uuid not null references public.wishes on delete cascade,
  member_id uuid not null references public.members on delete cascade,
  at timestamptz not null default clock_timestamp(),
  primary key (wish_id, member_id)
);
create index on public.wish_likes (member_id);

-- 只經由 get_trip 讀、apply_op 改
alter table public.wishes enable row level security;
alter table public.wish_likes enable row level security;
revoke all on public.wishes, public.wish_likes from anon, authenticated;

create function private.good_at(p jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(jsonb_typeof(p) = 'object' and p - array['lat', 'lon', 'pinned'] = '{}'
    and jsonb_typeof(p -> 'lat') = 'number' and jsonb_typeof(p -> 'lon') = 'number' and jsonb_typeof(p -> 'pinned') = 'boolean'
    and (p ->> 'lat')::numeric between -90 and 90 and (p ->> 'lon')::numeric between -180 and 180, false)
$$;

create function private.run_wish_op(p_trip uuid, p_op jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_type text := p_op ->> 't';
  v_id uuid;
  v_me uuid := public.my_member(p_trip);
  v_at jsonb := p_op -> 'at';
  v public.wishes;
begin
  v_id := (p_op ->> 'id')::uuid;
  if v_id is null or octet_length(p_op::text) > 2000 then raise exception 'invalid_input'; end if;
  if v_type = 'wish.add' then
    if exists (select 1 from public.wishes where id = v_id)
      or (v_at is not null and not private.good_at(v_at))
      or (select count(*) >= 100 from public.wishes where trip_id = p_trip) then raise exception 'invalid_input'; end if;
    insert into public.wishes (id, trip_id, member_id, name, lat, lon, pinned)
    values (v_id, p_trip, v_me, private.clean(p_op ->> 'name', 1, 40), (v_at ->> 'lat')::double precision, (v_at ->> 'lon')::double precision,
      coalesce((v_at ->> 'pinned')::boolean, false))
    returning * into v;
    insert into public.wish_likes (wish_id, member_id) values (v_id, v_me);
    return v.name;
  end if;

  if v_type not in ('wish.like', 'wish.remove') then raise exception 'invalid_input'; end if;
  select * into v from public.wishes where id = v_id and trip_id = p_trip;
  if not found then raise exception 'gone'; end if;
  if v_type = 'wish.remove' then
    if v.member_id <> v_me and not private.is_family(p_trip) then raise exception 'not_yours'; end if;
    delete from public.wishes where id = v_id;
  elsif jsonb_typeof(p_op -> 'on') is distinct from 'boolean' then
    raise exception 'invalid_input';
  elsif (p_op ->> 'on')::boolean then
    insert into public.wish_likes (wish_id, member_id) values (v_id, v_me) on conflict do nothing;
  else
    delete from public.wish_likes where wish_id = v_id and member_id = v_me;
  end if;
  return v.name;
exception
  when data_exception or integrity_constraint_violation then raise exception 'invalid_input';
end $$;

-- stop.add 可以帶 wish：把想去清單的一個排進行程
create or replace function private.run_op(p_trip uuid, p_op jsonb, out label text, out before jsonb, out after jsonb)
language plpgsql security definer set search_path = '' as $$
declare
  v_at jsonb := p_op -> 'at';
  v_stop uuid;
begin
  if p_op ->> 't' = 'trip.update' then
    select * into label, before, after from private.edit_trip(p_trip, p_op);
    return;
  elsif p_op ->> 't' like 'wish.%' then
    label := private.run_wish_op(p_trip, p_op);
    return;
  end if;
  select * into label, before, after from private.run_item_op(p_trip, p_op);
  if p_op ->> 't' = 'stop.add' then
    v_stop := (p_op #>> '{stop,id}')::uuid;
    if v_at is not null then
      if not private.good_at(v_at) then raise exception 'invalid_input'; end if;
      update public.stops set lat = (v_at ->> 'lat')::double precision, lon = (v_at ->> 'lon')::double precision, pinned = (v_at ->> 'pinned')::boolean
      where id = v_stop and trip_id = p_trip;
    end if;
    if p_op ? 'wish' then
      -- 兩個人同時排同一個，只有第一個成功
      update public.wishes w set stop_id = v_stop
      where w.id::text = p_op ->> 'wish' and w.trip_id = p_trip
        and not exists (select 1 from public.stops s where s.id = w.stop_id and not s.deleted);
      if not found then raise exception 'gone'; end if;
    end if;
  end if;
end $$;

-- 照 0004 原樣，只有最後一行多了想去清單
create or replace function private.commit_op(p_trip uuid, p_id uuid, p_op jsonb, p_undo_of uuid) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := private.require_member(p_trip);
  v_rev bigint;
  v record;
  v_last public.changes;
begin
  if p_id is null or jsonb_typeof(p_op) is distinct from 'object' then raise exception 'invalid_input'; end if;
  perform 1 from public.trips where id = p_trip for update;
  select rev into v_rev from public.changes where id = p_id and trip_id = p_trip;
  if found then return v_rev; end if;
  if exists (select 1 from public.changes where id = p_id) then raise exception 'invalid_input'; end if;

  v := private.run_op(p_trip, p_op);
  v_rev := private.bump(p_trip);

  -- 打字會自動存很多次。同一個人 5 分鐘內接著改同一格文字，就合併成一筆，復原時回到打字前
  if p_undo_of is null and p_op ->> 't' in ('stop.update', 'day.update')
    and (select count(*) = 1 and bool_and(k in ('name', 'note', 'title', 'city')) from jsonb_object_keys(p_op -> 'patch') k)
  then
    select * into v_last from public.changes
    where trip_id = p_trip and not merged and op ->> 't' = p_op ->> 't' and op -> 'id' = p_op -> 'id'
      and after ?| array(select jsonb_object_keys(p_op -> 'patch'))
    order by rev desc limit 1;
    if v_last.member_id = v_me and not v_last.undone and v_last.undo_of is null
      and v_last.at > now() - interval '5 minutes' and v_last.after = v.before
    then
      update public.changes set merged = true where id = v_last.id;
      v.before := v_last.before;
      v.label := v_last.label;
    end if;
  end if;

  insert into public.changes (id, trip_id, rev, member_id, op, label, before, after, undo_of, merged)
  values (p_id, p_trip, v_rev, v_me, p_op, v.label, v.before, v.after, p_undo_of,
    -- 打包和想去清單不列在「最近修改」，只留著認出重送
    p_op ->> 't' like 'pack.%' or p_op ->> 't' like 'wish.%');
  return v_rev;
end $$;

-- 照 0009 原樣，只加上 wishes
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
          'sticker', s.sticker, 'note', s.note, 'stamped', s.stamped, 'kind', s.kind, 'stay', s.stay, 'flight', s.flight, 'photo', s.photo, 'deleted', s.deleted,
          'lat', s.lat, 'lon', s.lon, 'pinned', s.pinned) order by s.rank, s.id), '[]')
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
      'wishes', (select coalesce(jsonb_agg(jsonb_build_object('id', w.id, 'name', w.name, 'memberId', w.member_id,
          'lat', w.lat, 'lon', w.lon, 'pinned', w.pinned, 'stopId', w.stop_id,
          'likes', (select coalesce(jsonb_agg(k.member_id order by k.at, k.member_id), '[]')
            from public.wish_likes k join public.members m on m.id = k.member_id
            where k.wish_id = w.id and not m.removed)) order by w.seq), '[]')
        from public.wishes w where w.trip_id = t.id),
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

-- 刪除的旅程留 30 天 ----------------------------------------------------

alter table public.trips add column deleted_at timestamptz;

-- 以下五個照原樣，只多了「還沒刪除」。已刪除的旅程，讀取、修改、即時頻道、連結都當作不存在
create or replace function public.my_member(p_trip uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select m.id from public.family_sessions f join public.members m on m.person_id = f.person_id
     where f.user_id = (select auth.uid()) and f.seen_at > now() - interval '30 days' and m.trip_id = p_trip),
    (select s.member_id from public.member_sessions s
     where s.user_id = (select auth.uid()) and s.trip_id = p_trip)
  )
  where exists (select 1 from public.trips where id = p_trip and deleted_at is null)
$$;

create or replace function private.is_family(p_trip uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.trips where id = p_trip and family_id = private.my_family() and deleted_at is null)
$$;

create or replace function public.my_trips() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', t.id, 'name', t.name, 'startDate', t.start_date, 'endDate', t.end_date
  ) order by t.start_date, t.created_at), '[]')
  from public.trips t
  where t.deleted_at is null and (t.family_id = private.my_family()
    or exists (select 1 from public.member_sessions s where s.trip_id = t.id and s.user_id = (select auth.uid())))
$$;

create or replace function private.trip_of_invite(p_code text) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare v uuid;
begin
  select i.trip_id into v from public.invites i join public.trips t on t.id = i.trip_id
  where i.code = p_code and t.deleted_at is null;
  if v is null then raise exception 'invite_invalid'; end if;
  return v;
end $$;

create or replace function public.delete_trip(p_trip uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_family(p_trip);
  perform private.bump(p_trip);
  update public.trips set deleted_at = now() where id = p_trip;
end $$;

-- 這個家庭最近刪除、還救得回來的旅程
create function public.trashed_trips() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'startDate', t.start_date, 'endDate', t.end_date,
    'daysLeft', ceil(extract(epoch from t.deleted_at + interval '30 days' - now()) / 86400)::integer) order by t.deleted_at desc), '[]')
  from public.trips t
  where t.family_id = private.my_family() and t.deleted_at > now() - interval '30 days'
$$;

create function public.restore_trip(p_trip uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.trips;
begin
  select * into v from public.trips where id = p_trip and family_id = private.my_family() for update;
  if not found then raise exception 'not_family'; end if;
  if v.deleted_at is null then return; end if; -- 家人剛好先救回了
  if v.deleted_at <= now() - interval '30 days' then raise exception 'gone'; end if;
  update public.trips set deleted_at = null where id = p_trip;
  perform private.bump(p_trip);
end $$;

-- 每日備份 --------------------------------------------------------------

-- 沒有連到 trips、families，刪掉了備份還在
create table private.backups (
  day date not null,
  kind text not null check (kind in ('trip', 'family')),
  id uuid not null,
  data jsonb not null,
  primary key (day, kind, id)
);
revoke all on private.backups from public, anon, authenticated;

create function private.save_backups() returns void
language sql volatile set search_path = '' as $$
  insert into private.backups (day, kind, id, data)
  select (now() at time zone 'Asia/Taipei')::date, 'trip', t.id, jsonb_build_object(
    'trip', to_jsonb(t),
    'members', (select coalesce(jsonb_agg(x), '[]') from public.members x where x.trip_id = t.id),
    'faces', (select coalesce(jsonb_agg(x), '[]') from public.member_avatars x where x.trip_id = t.id),
    'invites', (select coalesce(jsonb_agg(x), '[]') from public.invites x where x.trip_id = t.id),
    'days', (select coalesce(jsonb_agg(x), '[]') from public.days x where x.trip_id = t.id),
    'stops', (select coalesce(jsonb_agg(x), '[]') from public.stops x where x.trip_id = t.id),
    'legs', (select coalesce(jsonb_agg(x), '[]') from public.legs x where x.trip_id = t.id),
    'packs', (select coalesce(jsonb_agg(x), '[]') from public.pack_items x where x.trip_id = t.id),
    'wishes', (select coalesce(jsonb_agg(x), '[]') from public.wishes x where x.trip_id = t.id),
    'likes', (select coalesce(jsonb_agg(x), '[]') from public.wish_likes x join public.wishes w on w.id = x.wish_id where w.trip_id = t.id))
  from public.trips t
  union all
  -- 家人的名字和大頭貼。密碼不備份
  select (now() at time zone 'Asia/Taipei')::date, 'family', p.family_id, jsonb_build_object('people', jsonb_agg(to_jsonb(p) order by p.seq))
  from public.people p group by p.family_id
  on conflict (day, kind, id) do update set data = excluded.data
$$;

-- 每天執行一次：存備份、清掉 14 天前的備份、真的刪除滿 30 天的旅程
create function private.daily() returns void
language plpgsql set search_path = '' as $$
begin
  perform private.save_backups();
  delete from private.backups where day <= (now() at time zone 'Asia/Taipei')::date - 14;
  delete from public.trips where deleted_at <= now() - interval '30 days';
end $$;

-- 把一趟旅程放回那天的樣子（管理員用）。之後才加入的人留著。整趟都不見了也能放回來，客人要重新點一次連結
create function private.restore_backup(p_day date, p_trip uuid) returns void
language plpgsql set search_path = '' as $$
declare v jsonb;
begin
  select data into v from private.backups where day = p_day and kind = 'trip' and id = p_trip;
  if not found then raise exception 'no_backup'; end if;

  insert into public.trips select * from jsonb_populate_record(null::public.trips, v -> 'trip')
  on conflict (id) do update set name = excluded.name, start_date = excluded.start_date, end_date = excluded.end_date, tz = excluded.tz, deleted_at = excluded.deleted_at;
  insert into public.members overriding system value select * from jsonb_populate_recordset(null::public.members, v -> 'members')
  on conflict (id) do update set name = excluded.name, removed = excluded.removed, going = excluded.going;
  insert into public.member_avatars select * from jsonb_populate_recordset(null::public.member_avatars, v -> 'faces') on conflict do nothing;
  insert into public.invites select * from jsonb_populate_recordset(null::public.invites, v -> 'invites') on conflict do nothing;

  delete from public.wishes where trip_id = p_trip;
  delete from public.pack_items p using jsonb_array_elements(v -> 'members') m where p.trip_id = p_trip and p.member_id::text = m ->> 'id';
  delete from public.days where trip_id = p_trip; -- 地點和路段會一起刪除
  insert into public.days overriding system value select * from jsonb_populate_recordset(null::public.days, v -> 'days');
  insert into public.stops overriding system value select * from jsonb_populate_recordset(null::public.stops, v -> 'stops');
  insert into public.legs overriding system value select * from jsonb_populate_recordset(null::public.legs, v -> 'legs');
  insert into public.pack_items overriding system value select * from jsonb_populate_recordset(null::public.pack_items, v -> 'packs');
  insert into public.wishes overriding system value select * from jsonb_populate_recordset(null::public.wishes, v -> 'wishes');
  insert into public.wish_likes select * from jsonb_populate_recordset(null::public.wish_likes, v -> 'likes');
  perform private.bump(p_trip);
end $$;

revoke execute on function private.good_at(jsonb), private.run_wish_op(uuid, jsonb), private.save_backups(), private.daily(), private.restore_backup(date, uuid),
  public.trashed_trips(), public.restore_trip(uuid) from public, anon, authenticated;
grant execute on function public.trashed_trips(), public.restore_trip(uuid) to authenticated;

create extension if not exists pg_cron with schema pg_catalog;
-- 每天 19:17（UTC），台灣凌晨 3:17
select cron.schedule('family-trip-daily', '17 19 * * *', 'select private.daily()');
-- 現在就有第一份
select private.daily();
