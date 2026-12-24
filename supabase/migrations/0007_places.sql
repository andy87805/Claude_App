-- 地點在地圖上的位置。自動查到的和自己標的都存在這裡，全家只要查一次

alter table public.stops
  add lat double precision check (lat between -90 and 90),
  add lon double precision check (lon between -180 and 180),
  -- 自己標的，不會被自動查到的蓋掉
  add pinned boolean not null default false,
  add check ((lat is null) = (lon is null));

-- 改了名字就是別的地方，位置要重新找
create function private.forget_place() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.lat := null;
  new.lon := null;
  new.pinned := false;
  return new;
end $$;
create trigger forget_place before update of name on public.stops
  for each row when (new.name is distinct from old.name) execute function private.forget_place();

-- 回傳有沒有存。p_name 是查的時候的名稱，家人剛改過就不存；p_pinned 是自己標的
create function public.place_stop(p_trip uuid, p_stop uuid, p_name text, p_lat double precision, p_lon double precision, p_pinned boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_member(p_trip);
  if p_lat is null or p_lon is null or p_pinned is null or not (p_lat between -90 and 90) or not (p_lon between -180 and 180) then
    raise exception 'invalid_input';
  end if;
  -- 先鎖住旅程再改，順序和其他修改一樣
  perform 1 from public.trips where id = p_trip for update;
  update public.stops set lat = p_lat, lon = p_lon, pinned = p_pinned
  where id = p_stop and trip_id = p_trip and not deleted and name = p_name and (p_pinned or lat is null);
  if not found then return false; end if;
  perform private.bump(p_trip);
  return true;
end $$;
revoke execute on function public.place_stop(uuid, uuid, text, double precision, double precision, boolean), private.forget_place() from public, anon;
grant execute on function public.place_stop(uuid, uuid, text, double precision, double precision, boolean) to authenticated;

-- 照 0006 原樣，只在 stops 加上位置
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
          'sticker', s.sticker, 'note', s.note, 'stamped', s.stamped, 'deleted', s.deleted,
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
