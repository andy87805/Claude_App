-- 加地點時就選好位置：stop.add 可以帶 at（lat、lon、pinned），和地點一起存，不會先被自動查到的佔走

create or replace function private.run_op(p_trip uuid, p_op jsonb, out label text, out before jsonb, out after jsonb)
language plpgsql security definer set search_path = '' as $$
declare v_at jsonb := p_op -> 'at';
begin
  if p_op ->> 't' = 'trip.update' then
    select * into label, before, after from private.edit_trip(p_trip, p_op);
    return;
  end if;
  select * into label, before, after from private.run_item_op(p_trip, p_op);
  if p_op ->> 't' = 'stop.add' and v_at is not null then
    perform private.require_keys(v_at, array['lat', 'lon', 'pinned']);
    if jsonb_typeof(v_at -> 'lat') is distinct from 'number' or jsonb_typeof(v_at -> 'lon') is distinct from 'number'
      or jsonb_typeof(v_at -> 'pinned') is distinct from 'boolean'
      or not ((v_at ->> 'lat')::numeric between -90 and 90) or not ((v_at ->> 'lon')::numeric between -180 and 180) then
      raise exception 'invalid_input';
    end if;
    update public.stops set lat = (v_at ->> 'lat')::double precision, lon = (v_at ->> 'lon')::double precision, pinned = (v_at ->> 'pinned')::boolean
    where id = (p_op #>> '{stop,id}')::uuid and trip_id = p_trip;
  end if;
end $$;

-- 多一個 p_replace：從搜尋結果重新挑一個，要蓋掉舊的，但不算自己標的座標。舊版的 app 不會傳，照原本的規則
drop function public.place_stop(uuid, uuid, text, double precision, double precision, boolean);
create function public.place_stop(p_trip uuid, p_stop uuid, p_name text, p_lat double precision, p_lon double precision, p_pinned boolean, p_replace boolean default false) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_member(p_trip);
  if p_lat is null or p_lon is null or p_pinned is null or not (p_lat between -90 and 90) or not (p_lon between -180 and 180) then
    raise exception 'invalid_input';
  end if;
  -- 先鎖住旅程再改，順序和其他修改一樣
  perform 1 from public.trips where id = p_trip for update;
  update public.stops set lat = p_lat, lon = p_lon, pinned = p_pinned
  where id = p_stop and trip_id = p_trip and not deleted and name = p_name and (p_pinned or coalesce(p_replace, false) or lat is null);
  if not found then return false; end if;
  perform private.bump(p_trip);
  return true;
end $$;
revoke execute on function public.place_stop(uuid, uuid, text, double precision, double precision, boolean, boolean), private.run_op(uuid, jsonb) from public, anon;
revoke execute on function private.run_op(uuid, jsonb) from authenticated;
grant execute on function public.place_stop(uuid, uuid, text, double precision, double precision, boolean, boolean) to authenticated;
