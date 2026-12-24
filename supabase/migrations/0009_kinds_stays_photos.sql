-- 行程分種類、住宿和航班有自己的資料、地點和住宿有照片。格式見 src/lib/types.ts 的 Kind、Stay、Flight、Photo

alter table public.stops
  add column kind text not null default 'place' check (kind in ('place', 'flight', 'ride', 'ticket', 'todo', 'memo', 'stay')),
  -- 住宿才有：住幾晚、退房時間、含餐、付款、在哪裡訂、誰訂的、當地名稱。day_id 是入住日，fixed_min 是入住時間
  add column stay jsonb,
  -- 航班才有：編號、從哪裡到哪裡、訂位代號、誰搭。fixed_min 是起飛，加上 stay_min 是抵達，都用當地時間
  add column flight jsonb,
  -- 只存圖片網址和出處，不存圖檔
  add column photo jsonb,
  add constraint stay_kind check ((kind = 'stay') = (stay is not null)),
  add constraint flight_kind check (kind = 'flight' or flight is null);

create function private.good_stay(p jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(p = 'null', true) or coalesce(
    jsonb_typeof(p) = 'object' and p ?& array['nights', 'outMin', 'meals', 'paid', 'site', 'booker', 'alt']
    and p - array['nights', 'outMin', 'meals', 'paid', 'site', 'booker', 'alt'] = '{}'
    and p ->> 'nights' ~ '^([1-9]|[12][0-9]|30)$' and jsonb_typeof(p -> 'nights') = 'number'
    and (p -> 'outMin' = 'null' or (jsonb_typeof(p -> 'outMin') = 'number' and p ->> 'outMin' ~ '^[0-9]{1,4}$' and lpad(p ->> 'outMin', 4, '0') < '1440'))
    -- 含餐、付款是 null 表示還沒確認
    and (p -> 'meals' = 'null' or p ->> 'meals' in ('none', 'breakfast', 'dinner', 'both')) and jsonb_typeof(p -> 'paid') in ('boolean', 'null')
    and jsonb_typeof(p -> 'alt') = 'string' and char_length(p ->> 'alt') <= 60
    and jsonb_typeof(p -> 'site') = 'string' and char_length(p ->> 'site') <= 40
    and (p -> 'booker' = 'null' or p ->> 'booker' ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'), false)
$$;

create function private.good_flight(p jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(p = 'null', true) or coalesce(
    jsonb_typeof(p) = 'object' and p ?& array['no', 'from', 'to', 'code', 'who'] and p - array['no', 'from', 'to', 'code', 'who'] = '{}'
    and jsonb_typeof(p -> 'no') = 'string' and char_length(p ->> 'no') <= 12 and jsonb_typeof(p -> 'code') = 'string' and char_length(p ->> 'code') <= 12
    and jsonb_typeof(p -> 'from') = 'string' and char_length(p ->> 'from') <= 12 and jsonb_typeof(p -> 'to') = 'string' and char_length(p ->> 'to') <= 12
    and jsonb_typeof(p -> 'who') = 'array' and jsonb_array_length(p -> 'who') <= 20
    and (p -> 'who')::text ~ '^\[("[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}"(, )?)*\]$', false)
$$;

create function private.good_photo(p jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(p = 'null', true) or coalesce(
    jsonb_typeof(p) = 'object' and p ?& array['src', 'page', 'by'] and p - array['src', 'page', 'by'] = '{}'
    and jsonb_typeof(p -> 'src') = 'string' and jsonb_typeof(p -> 'page') = 'string' and jsonb_typeof(p -> 'by') = 'string'
    and p ->> 'src' ~ '^https://[^[:space:]"<>]+$' and char_length(p ->> 'src') <= 1000
    and p ->> 'page' ~ '^https?://[^[:space:]"<>]+$' and char_length(p ->> 'page') <= 1000
    and char_length(p ->> 'by') between 1 and 120, false)
$$;
revoke execute on function private.good_photo(jsonb), private.good_stay(jsonb), private.good_flight(jsonb) from public, anon, authenticated;

-- 以下四個函式照 0004、0007 原樣，只加上 kind、stay、flight、photo

create or replace function private.stop_json(s public.stops) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object('id', s.id, 'dayId', s.day_id, 'rank', s.rank, 'name', s.name,
    'placeId', s.place_id, 'stayMin', s.stay_min, 'fixedMin', s.fixed_min, 'sticker', s.sticker,
    'note', s.note, 'stamped', s.stamped, 'kind', s.kind, 'stay', s.stay, 'flight', s.flight, 'photo', s.photo, 'deleted', s.deleted)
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
    or not private.good_photo(p -> 'photo') or not private.good_stay(p -> 'stay') or not private.good_flight(p -> 'flight')
    or not exists (select 1 from public.days where id = (p ->> 'dayId')::uuid and trip_id = p_trip)
  then raise exception 'invalid_input'; end if;

  insert into public.stops (id, trip_id, day_id, rank, name, place_id, stay_min, fixed_min, sticker, note, stamped, kind, stay, flight, photo, deleted)
  values ((p ->> 'id')::uuid, p_trip, (p ->> 'dayId')::uuid, p ->> 'rank', private.clean(p ->> 'name', 1, 40),
    p ->> 'placeId', (p ->> 'stayMin')::integer, (p ->> 'fixedMin')::integer, p ->> 'sticker', p ->> 'note',
    coalesce((p ->> 'stamped')::boolean, false), coalesce(p ->> 'kind', 'place'), nullif(p -> 'stay', 'null'), nullif(p -> 'flight', 'null'),
    nullif(p -> 'photo', 'null'), coalesce((p ->> 'deleted')::boolean, false))
  on conflict (id) do update set
    day_id = excluded.day_id, rank = excluded.rank, name = excluded.name, place_id = excluded.place_id,
    stay_min = excluded.stay_min, fixed_min = excluded.fixed_min, sticker = excluded.sticker,
    note = excluded.note, stamped = excluded.stamped, stay = excluded.stay, flight = excluded.flight, photo = excluded.photo, deleted = excluded.deleted
  where public.stops.trip_id = p_trip
  returning * into v;
  if v.id is null then raise exception 'invalid_input'; end if;
  return v;
end $$;

create or replace function private.run_item_op(p_trip uuid, p_op jsonb, out label text, out before jsonb, out after jsonb)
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
      array['id', 'dayId', 'rank', 'name', 'placeId', 'stayMin', 'fixedMin', 'sticker', 'note', 'kind', 'stay', 'flight']);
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
      perform private.require_keys(v_patch, array['name', 'placeId', 'stayMin', 'fixedMin', 'sticker', 'note', 'stamped', 'stay', 'flight', 'photo']);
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

-- 加進行程後自動找到的照片。已經有照片，或家人剛改過名稱，就不存。不列在「最近修改」
create function public.photo_stop(p_trip uuid, p_stop uuid, p_name text, p_photo jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_member(p_trip);
  if p_photo is null or p_photo = 'null' or not private.good_photo(p_photo) then raise exception 'invalid_input'; end if;
  -- 先鎖住旅程再改，順序和其他修改一樣
  perform 1 from public.trips where id = p_trip for update;
  update public.stops set photo = p_photo
  where id = p_stop and trip_id = p_trip and not deleted and name = p_name and photo is null;
  if not found then return false; end if;
  perform private.bump(p_trip);
  return true;
end $$;
revoke execute on function public.photo_stop(uuid, uuid, text, jsonb) from public, anon;
grant execute on function public.photo_stop(uuid, uuid, text, jsonb) to authenticated;
