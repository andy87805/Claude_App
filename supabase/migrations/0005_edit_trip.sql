-- 建立後可以改旅程的名稱、日期、時區。操作格式見 src/lib/types.ts 的 trip.update

-- 整趟平移時，前一天會先移到後一天的日期。改成整句執行完再檢查，才不會撞到
alter table public.days drop constraint days_trip_id_date_key;
alter table public.days add constraint days_trip_id_date_key unique (trip_id, date) deferrable initially immediate;

create function private.edit_trip(p_trip uuid, p_op jsonb, out label text, out before jsonb, out after jsonb)
language plpgsql security definer set search_path = '' as $$
declare
  v_patch jsonb := p_op -> 'patch';
  v_keep text := p_op ->> 'keep';
  v public.trips;
  v_shift integer; -- 原本的每一天要往後移幾天
  v_first date;    -- 移動之後，留下來的第一天和最後一天
  v_last date;
begin
  perform private.require_keys(v_patch, array['name', 'startDate', 'endDate', 'tz']);
  select * into v from public.trips where id = p_trip;
  label := v.name;
  after := jsonb_build_object('name', v.name, 'startDate', v.start_date, 'endDate', v.end_date, 'tz', v.tz);
  before := private.pick(after, v_patch);

  if v_patch ? 'name' then v.name := private.clean(v_patch ->> 'name', 1, 40); end if;
  if v_patch ? 'tz' then
    v.tz := v_patch ->> 'tz';
    if v.tz is null or not exists (select 1 from pg_catalog.pg_timezone_names where name = v.tz) then
      raise exception 'invalid_input';
    end if;
  end if;

  if v_patch ? 'startDate' or v_patch ? 'endDate' then
    if v_keep is null or v_keep not in ('order', 'dates')
      or v_patch ->> 'startDate' is null or v_patch ->> 'endDate' is null
      or p_op #>> '{was,startDate}' is null or p_op #>> '{was,endDate}' is null
    then raise exception 'invalid_input'; end if;
    -- 送出的人看到的是舊的日期，算出來的結果就不是他要的
    if (p_op #>> '{was,startDate}')::date <> v.start_date or (p_op #>> '{was,endDate}')::date <> v.end_date then
      raise exception 'trip_changed';
    end if;

    v_shift := case v_keep when 'order' then (v_patch ->> 'startDate')::date - v.start_date else 0 end;
    v_first := greatest(v.start_date + v_shift, (v_patch ->> 'startDate')::date);
    v_last := least(v.end_date + v_shift, (v_patch ->> 'endDate')::date);
    v.start_date := (v_patch ->> 'startDate')::date;
    v.end_date := (v_patch ->> 'endDate')::date;
    if v.end_date < v.start_date or v.end_date - v.start_date > 29 or v_first > v_last then
      raise exception 'invalid_input';
    end if;

    -- 被拿掉的那幾天，地點（含刪除過的）移到留下來最近的一天。
    -- 收到地點的那天依原本的先後重新編順序：c000、c001…（進位用 0-9A-Za-z，見 src/lib/rank.ts）
    with moved as (
      select s.id, k.id as day_id, bool_or(k.id <> d.id) over (partition by k.id) as mixed,
        (row_number() over (partition by k.id order by d.date, s.rank, s.id) - 1)::integer as n
      from public.stops s
      join public.days d on d.id = s.day_id
      join public.days k on k.trip_id = p_trip and k.date + v_shift = least(greatest(d.date + v_shift, v_first), v_last)
      where s.trip_id = p_trip
    ), digits as (select '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'::text as d)
    update public.stops s
    set day_id = m.day_id,
      rank = 'c' || substr(d, m.n / 3844 % 62 + 1, 1) || substr(d, m.n / 62 % 62 + 1, 1) || substr(d, m.n % 62 + 1, 1)
    from moved m, digits
    where s.id = m.id and m.mixed;

    delete from public.days where trip_id = p_trip and date + v_shift not between v_first and v_last;
    update public.days set date = date + v_shift where trip_id = p_trip and v_shift <> 0;
    insert into public.days (trip_id, date)
    select p_trip, v.start_date + i from generate_series(0, v.end_date - v.start_date) i
    where v.start_date + i not between v_first and v_last;
  end if;

  update public.trips set name = v.name, start_date = v.start_date, end_date = v.end_date, tz = v.tz where id = p_trip;
  after := private.pick(jsonb_build_object('name', v.name, 'startDate', v.start_date, 'endDate', v.end_date, 'tz', v.tz), v_patch);
exception
  when data_exception or integrity_constraint_violation then raise exception 'invalid_input';
end $$;

-- 原本的 run_op 改名，只管地點、每天、路段和打包；旅程本身交給 edit_trip
alter function private.run_op(uuid, jsonb) rename to run_item_op;

create function private.run_op(p_trip uuid, p_op jsonb, out label text, out before jsonb, out after jsonb)
language plpgsql security definer set search_path = '' as $$
begin
  if p_op ->> 't' = 'trip.update' then
    select * into label, before, after from private.edit_trip(p_trip, p_op);
  else
    select * into label, before, after from private.run_item_op(p_trip, p_op);
  end if;
end $$;

revoke execute on function private.edit_trip(uuid, jsonb), private.run_op(uuid, jsonb) from public, anon, authenticated;
