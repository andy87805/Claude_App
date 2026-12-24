-- 套用一個操作、留下紀錄，以及復原。操作的格式見 src/lib/types.ts 的 Op

create function private.stop_json(s public.stops) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object('id', s.id, 'dayId', s.day_id, 'rank', s.rank, 'name', s.name,
    'placeId', s.place_id, 'stayMin', s.stay_min, 'fixedMin', s.fixed_min, 'sticker', s.sticker,
    'note', s.note, 'deleted', s.deleted)
$$;

create function private.day_json(d public.days) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object('title', d.title, 'city', d.city, 'startMin', d.start_min, 'mode', d.mode)
$$;

-- 只留下 p_keys 有的欄位
create function private.pick(p jsonb, p_keys jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select coalesce(jsonb_object_agg(key, value), '{}') from jsonb_each(p) where p_keys ? key
$$;

create function private.require_keys(p jsonb, p_allowed text[]) returns void
language plpgsql immutable set search_path = '' as $$
begin
  if jsonb_typeof(p) is distinct from 'object' or p = '{}' or p - p_allowed <> '{}' then
    raise exception 'invalid_input';
  end if;
end $$;

-- 檢查整個地點的內容並寫入；新增和修改共用
create function private.write_stop(p_trip uuid, p jsonb) returns public.stops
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

  insert into public.stops (id, trip_id, day_id, rank, name, place_id, stay_min, fixed_min, sticker, note, deleted)
  values ((p ->> 'id')::uuid, p_trip, (p ->> 'dayId')::uuid, p ->> 'rank', private.clean(p ->> 'name', 1, 40),
    p ->> 'placeId', (p ->> 'stayMin')::integer, (p ->> 'fixedMin')::integer, p ->> 'sticker', p ->> 'note',
    coalesce((p ->> 'deleted')::boolean, false))
  on conflict (id) do update set
    day_id = excluded.day_id, rank = excluded.rank, name = excluded.name, place_id = excluded.place_id,
    stay_min = excluded.stay_min, fixed_min = excluded.fixed_min, sticker = excluded.sticker,
    note = excluded.note, deleted = excluded.deleted
  where public.stops.trip_id = p_trip
  returning * into v;
  if v.id is null then raise exception 'invalid_input'; end if;
  return v;
end $$;

-- 執行操作。before、after 只含被改到的欄位；label 是當時的名稱
create function private.run_op(p_trip uuid, p_op jsonb, out label text, out before jsonb, out after jsonb)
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
      perform private.require_keys(v_patch, array['name', 'placeId', 'stayMin', 'fixedMin', 'sticker', 'note']);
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

  else
    raise exception 'invalid_input';
  end if;

exception
  -- 格式錯誤的內容（不是數字、不是編號、超出範圍、缺欄位）一律回同一個代碼
  when data_exception or integrity_constraint_violation then raise exception 'invalid_input';
end $$;

-- 鎖住旅程、執行、寫紀錄。同一個 p_id 再送一次，直接回傳第一次的版本號
create function private.commit_op(p_trip uuid, p_id uuid, p_op jsonb, p_undo_of uuid) returns bigint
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

  insert into public.changes (id, trip_id, rev, member_id, op, label, before, after, undo_of)
  values (p_id, p_trip, v_rev, v_me, p_op, v.label, v.before, v.after, p_undo_of);
  return v_rev;
end $$;

create function public.apply_op(p_trip uuid, p_id uuid, p_op jsonb) returns bigint
language sql security definer set search_path = '' as $$
  select private.commit_op(p_trip, p_id, p_op, null)
$$;

create function public.undo_change(p_trip uuid, p_change uuid, p_id uuid, p_force boolean) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v public.changes;
  v_op jsonb;
  v_now jsonb;
  v_rev bigint;
begin
  perform private.require_member(p_trip);
  perform 1 from public.trips where id = p_trip for update;
  select rev into v_rev from public.changes where id = p_id and trip_id = p_trip;
  if found then return v_rev; end if;

  select * into v from public.changes where id = p_change and trip_id = p_trip;
  if not found then raise exception 'invalid_input'; end if;
  if v.undone then raise exception 'gone'; end if;

  -- 反向操作，以及目前的值
  if v.op ->> 't' = 'leg.set' then
    -- 原本沒有設定過的路段，改回當天預設的交通方式、沒有時間
    v_op := v.op || coalesce(v.before, (
      select jsonb_build_object('mode', d.mode, 'minutes', null)
      from public.stops s join public.days d on d.id = s.day_id where s.id = (v.op ->> 'toStop')::uuid));
    select jsonb_build_object('mode', mode, 'minutes', minutes) into v_now from public.legs
    where from_stop = (v.op ->> 'fromStop')::uuid and to_stop = (v.op ->> 'toStop')::uuid;
  elsif v.op ->> 't' = 'day.update' then
    v_op := jsonb_build_object('t', 'day.update', 'id', v.op -> 'id', 'patch', v.before);
    select private.day_json(d) into v_now from public.days d where d.id = (v.op ->> 'id')::uuid;
  else
    v_op := case v.op ->> 't'
      when 'stop.add' then jsonb_build_object('t', 'stop.remove', 'id', v.op #> '{stop,id}')
      when 'stop.update' then jsonb_build_object('t', 'stop.update', 'id', v.op -> 'id', 'patch', v.before)
      when 'stop.move' then jsonb_build_object('t', 'stop.move', 'id', v.op -> 'id') || v.before
      when 'stop.remove' then jsonb_build_object('t', 'stop.restore', 'id', v.op -> 'id')
      when 'stop.restore' then jsonb_build_object('t', 'stop.remove', 'id', v.op -> 'id')
    end;
    select private.stop_json(s) into v_now from public.stops s where s.id = (v_op ->> 'id')::uuid;
    if (v_now ->> 'deleted')::boolean and v_op ->> 't' <> 'stop.restore' then raise exception 'gone'; end if;
  end if;

  if not coalesce(p_force, false) and not v_now @> v.after then raise exception 'undo_conflict'; end if;

  v_rev := private.commit_op(p_trip, p_id, v_op, v.id);
  update public.changes set undone = true where id = v.id;
  -- 復原「復原」，等於原本那筆又生效了
  update public.changes set undone = false where id = v.undo_of;
  return v_rev;
end $$;

revoke execute on all functions in schema public, private from public, anon;
grant execute on function
  public.apply_op(uuid, uuid, jsonb),
  public.undo_change(uuid, uuid, uuid, boolean)
to authenticated;
