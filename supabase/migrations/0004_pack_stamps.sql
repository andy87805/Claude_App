-- 蓋章（地點的一個欄位）和每個人自己的打包清單

alter table public.stops add column stamped boolean not null default false;

create table public.pack_items (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips on delete cascade,
  member_id uuid not null references public.members on delete cascade,
  seq bigint generated always as identity,
  name text not null,
  done boolean not null default false
);
create index on public.pack_items (trip_id);
create index on public.pack_items (member_id);

alter table public.pack_items enable row level security;
revoke all on public.pack_items from anon, authenticated;
grant select on public.pack_items to authenticated;
create policy "成員可讀" on public.pack_items for select to authenticated
  using (public.my_member(trip_id) is not null);

-- 新成員的清單先放三樣，之後可以刪
create function private.first_pack() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.pack_items (trip_id, member_id, name)
  select new.trip_id, new.id, name from unnest(array['證件', '充電器', '換洗衣物']) name;
  return null;
end $$;
create trigger first_pack after insert on public.members for each row execute function private.first_pack();

insert into public.pack_items (trip_id, member_id, name)
select m.trip_id, m.id, x.name
from public.members m cross join unnest(array['證件', '充電器', '換洗衣物']) with ordinality x (name, n)
where not m.removed
order by m.seq, x.n;

-- 以下五個函式照 0001、0003 原樣，只加上 stamped 和打包

create or replace function private.stop_json(s public.stops) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object('id', s.id, 'dayId', s.day_id, 'rank', s.rank, 'name', s.name,
    'placeId', s.place_id, 'stayMin', s.stay_min, 'fixedMin', s.fixed_min, 'sticker', s.sticker,
    'note', s.note, 'stamped', s.stamped, 'deleted', s.deleted)
$$;

create or replace function private.write_stop(p_trip uuid, p jsonb) returns public.stops
language plpgsql security definer set search_path = '' as $$
declare v public.stops;
begin
  if p ->> 'rank' !~ '^[A-Za-z][0-9A-Za-z]*$'
    or char_length(p ->> 'rank') > 300
    or p ->> 'sticker' !~ '^[a-z]{1,20}$'
    or char_length(p ->> 'note') > 500
    or char_length(p ->> 'placeId') > 300
    or not exists (select 1 from public.days where id = (p ->> 'dayId')::uuid and trip_id = p_trip)
  then raise exception 'invalid_input'; end if;

  insert into public.stops (id, trip_id, day_id, rank, name, place_id, stay_min, fixed_min, sticker, note, stamped, deleted)
  values ((p ->> 'id')::uuid, p_trip, (p ->> 'dayId')::uuid, p ->> 'rank', private.clean(p ->> 'name', 1, 40),
    p ->> 'placeId', (p ->> 'stayMin')::integer, (p ->> 'fixedMin')::integer, p ->> 'sticker', p ->> 'note',
    coalesce((p ->> 'stamped')::boolean, false), coalesce((p ->> 'deleted')::boolean, false))
  on conflict (id) do update set
    day_id = excluded.day_id, rank = excluded.rank, name = excluded.name, place_id = excluded.place_id,
    stay_min = excluded.stay_min, fixed_min = excluded.fixed_min, sticker = excluded.sticker,
    note = excluded.note, stamped = excluded.stamped, deleted = excluded.deleted
  where public.stops.trip_id = p_trip
  returning * into v;
  if v.id is null then raise exception 'invalid_input'; end if;
  return v;
end $$;

-- 執行操作。before、after 只含被改到的欄位；label 是當時的名稱
create or replace function private.run_op(p_trip uuid, p_op jsonb, out label text, out before jsonb, out after jsonb)
language plpgsql security definer set search_path = '' as $$
declare
  v_type text := p_op ->> 't';
  v_id uuid;
  v_stop public.stops;
  v_to public.stops;
  v_day public.days;
  v_leg public.legs;
  v_patch jsonb;
  v_now jsonb;
  v_item public.pack_items;
begin
  if octet_length(p_op::text) > 8000 then raise exception 'invalid_input'; end if;

  if v_type = 'stop.add' then
    v_patch := p_op -> 'stop';
    perform private.require_keys(v_patch,
      array['id', 'dayId', 'rank', 'name', 'placeId', 'stayMin', 'fixedMin', 'sticker', 'note']);
    if exists (select 1 from public.stops where id = (v_patch ->> 'id')::uuid) then
      raise exception 'invalid_input';
    end if;
    v_stop := private.write_stop(p_trip, v_patch);
    label := v_stop.name;
    after := private.stop_json(v_stop);

  elsif v_type in ('stop.update', 'stop.move', 'stop.remove', 'stop.restore') then
    v_id := (p_op ->> 'id')::uuid;
    select * into v_stop from public.stops where id = v_id and trip_id = p_trip;
    if not found then raise exception 'invalid_input'; end if;
    if v_stop.deleted and v_type <> 'stop.restore' then raise exception 'gone'; end if;

    if v_type = 'stop.update' then
      v_patch := p_op -> 'patch';
      perform private.require_keys(v_patch, array['name', 'placeId', 'stayMin', 'fixedMin', 'sticker', 'note', 'stamped']);
    elsif v_type = 'stop.move' then
      v_patch := jsonb_build_object('dayId', p_op -> 'dayId', 'rank', p_op -> 'rank');
    else
      v_patch := jsonb_build_object('deleted', v_type = 'stop.remove');
    end if;

    label := v_stop.name;
    v_now := private.stop_json(v_stop);
    before := private.pick(v_now, v_patch);
    v_stop := private.write_stop(p_trip, v_now || v_patch);
    after := private.pick(private.stop_json(v_stop), v_patch);

  elsif v_type = 'day.update' then
    select * into v_day from public.days where id = (p_op ->> 'id')::uuid and trip_id = p_trip;
    if not found then raise exception 'invalid_input'; end if;
    v_patch := p_op -> 'patch';
    perform private.require_keys(v_patch, array['title', 'city', 'startMin', 'mode']);
    label := v_day.date::text;
    v_now := private.day_json(v_day);
    before := private.pick(v_now, v_patch);
    v_now := v_now || v_patch;
    update public.days set
      title = private.clean(v_now ->> 'title', 0, 40),
      city = private.clean(v_now ->> 'city', 0, 40),
      start_min = (v_now ->> 'startMin')::integer,
      mode = v_now ->> 'mode'
    where id = v_day.id
    returning * into v_day;
    after := private.pick(private.day_json(v_day), v_patch);

  elsif v_type = 'leg.set' then
    select * into v_stop from public.stops where id = (p_op ->> 'fromStop')::uuid and trip_id = p_trip;
    select * into v_to from public.stops where id = (p_op ->> 'toStop')::uuid and trip_id = p_trip;
    if v_stop.id is null or v_to.id is null or v_stop.id = v_to.id then raise exception 'invalid_input'; end if;
    if v_stop.deleted or v_to.deleted then raise exception 'gone'; end if;
    label := v_stop.name || ' → ' || v_to.name;
    select * into v_leg from public.legs where from_stop = v_stop.id and to_stop = v_to.id;
    if found then before := jsonb_build_object('mode', v_leg.mode, 'minutes', v_leg.minutes); end if;
    insert into public.legs (from_stop, to_stop, trip_id, mode, minutes)
    values (v_stop.id, v_to.id, p_trip, p_op ->> 'mode', (p_op ->> 'minutes')::integer)
    on conflict (from_stop, to_stop) do update set mode = excluded.mode, minutes = excluded.minutes
    returning * into v_leg;
    after := jsonb_build_object('mode', v_leg.mode, 'minutes', v_leg.minutes);

  elsif v_type like 'pack.%' then
    -- 只能動自己的清單
    v_id := (p_op ->> 'id')::uuid;
    if v_type = 'pack.add' then
      if v_id is null or exists (select 1 from public.pack_items where id = v_id) then raise exception 'invalid_input'; end if;
      -- 同一個人用兩支手機同時加同一樣時，留先加的那個
      select * into v_item from public.pack_items
      where member_id = public.my_member(p_trip) and name = private.clean(p_op ->> 'name', 1, 40);
      if not found then
        if (select count(*) >= 100 from public.pack_items where member_id = public.my_member(p_trip)) then raise exception 'invalid_input'; end if;
        insert into public.pack_items (id, trip_id, member_id, name)
        values (v_id, p_trip, public.my_member(p_trip), private.clean(p_op ->> 'name', 1, 40))
        returning * into v_item;
      end if;
    else
      select * into v_item from public.pack_items where id = v_id and trip_id = p_trip;
      if not found then raise exception 'gone'; end if;
      if v_item.member_id <> public.my_member(p_trip) then raise exception 'not_yours'; end if;
      if v_type = 'pack.set' then
        update public.pack_items set done = (p_op ->> 'done')::boolean where id = v_id;
      elsif v_type = 'pack.remove' then
        delete from public.pack_items where id = v_id;
      else
        raise exception 'invalid_input';
      end if;
    end if;
    label := v_item.name;

  else
    raise exception 'invalid_input';
  end if;

exception
  -- 格式錯誤的內容（不是數字、不是編號、超出範圍、缺欄位）一律回同一個代碼
  when data_exception or integrity_constraint_violation then raise exception 'invalid_input';
end $$;

-- 鎖住旅程、執行、寫紀錄。同一個 p_id 再送一次，直接回傳第一次的版本號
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
    -- 打包不列在「最近修改」，只留著認出重送
    p_op ->> 't' like 'pack.%');
  return v_rev;
end $$;

create or replace function public.get_trip(p_trip uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_me uuid := private.require_member(p_trip);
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
      'members', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name,
          'isOwner', m.is_owner,
          'joined', exists (select 1 from public.member_sessions x where x.member_id = m.id),
          'avatarRev', coalesce(a.rev, 0)) order by m.seq), '[]')
        from public.members m
        left join public.member_avatars a on a.member_id = m.id
        where m.trip_id = t.id and not m.removed),
      'packs', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'memberId', p.member_id,
          'name', p.name, 'done', p.done) order by p.seq), '[]')
        from public.pack_items p
        join public.members m on m.id = p.member_id
        where p.trip_id = t.id and not m.removed),
      'changes', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'rev', c.rev,
          'memberId', c.member_id, 'memberName', c.name, 'at', c.at, 'op', c.op, 'label', c.label,
          'sameDay', coalesce(c.before -> 'dayId' = c.after -> 'dayId', false), 'undone', c.undone, 'undoOf', c.undo_of) order by c.rev desc), '[]')
        from (
          select ch.*, m.name
          from public.changes ch
          join public.members m on m.id = ch.member_id
          where ch.trip_id = t.id and not ch.merged
          order by ch.rev desc limit 50
        ) c)
    )
    from public.trips t where t.id = p_trip
  );
end $$;

-- 每天由排程呼叫，讓免費的資料庫不會因為沒人用而被暫停
create function public.awake() returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.trips limit 1;
end $$;

revoke execute on function private.first_pack(), public.awake() from public, anon, authenticated;
grant execute on function public.awake() to anon;
