-- 「去哪裡」可以自己填：旅程多記一個 place（家人寫的字），tz 仍然決定當地時間。
-- place 是 null 的是 0013 之前建立的旅程，畫面改用時區的名稱
alter table public.trips add column place text check (char_length(place) <= 40);

-- 下面四個函式只各多一小段，其他照原樣，所以直接在原本的內容上換字；找不到要換的地方就停下來
create function private.patch_function(p_name regprocedure, p_from text, p_to text) returns void
language plpgsql set search_path = '' as $$
declare v text := pg_catalog.pg_get_functiondef(p_name);
begin
  if (length(v) - length(replace(v, p_from, ''))) / length(p_from) <> 1 then raise exception 'cannot patch %', p_name; end if;
  execute replace(v, p_from, p_to);
end $$;

select private.patch_function('public.get_trip(uuid)', $$'tz', t.tz,$$, $$'tz', t.tz, 'place', coalesce(t.place, ''),$$);
select private.patch_function('private.restore_backup(date,uuid)', 'tz = excluded.tz,', 'tz = excluded.tz, place = excluded.place,');

select private.patch_function('private.edit_trip(uuid,jsonb)', $$'endDate', 'tz']$$, $$'endDate', 'tz', 'place']$$);
select private.patch_function('private.edit_trip(uuid,jsonb)', $$'tz', v.tz);
  before :=$$, $$'tz', v.tz, 'place', coalesce(v.place, ''));
  before :=$$);
select private.patch_function('private.edit_trip(uuid,jsonb)', $$'tz', v.tz), v_patch);$$, $$'tz', v.tz, 'place', v.place), v_patch);$$);
select private.patch_function('private.edit_trip(uuid,jsonb)', $$  if v_patch ? 'tz' then$$,
  $$  if v_patch ? 'place' then v.place := private.clean(v_patch ->> 'place', 1, 40); end if;
  if v_patch ? 'tz' then$$);
select private.patch_function('private.edit_trip(uuid,jsonb)', 'tz = v.tz where', 'tz = v.tz, place = v.place where');

drop function private.patch_function(regprocedure, text, text);

-- 照 0006 原樣，只加上 p_place。舊版的 APP 沒有給，就是 null
drop function public.create_trip(text, date, date, text, uuid[]);
create function public.create_trip(p_name text, p_start date, p_end date, p_tz text, p_going uuid[], p_place text default null) returns uuid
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

  insert into public.trips (family_id, name, start_date, end_date, tz, place)
  values (v_family, private.clean(p_name, 1, 40), p_start, p_end, p_tz, case when p_place is not null then private.clean(p_place, 1, 40) end)
  returning id into v_trip;
  insert into public.days (trip_id, date) select v_trip, p_start + i from generate_series(0, p_end - p_start) i;
  -- 沒去的家人也有一筆，才能一起編輯
  insert into public.members (trip_id, person_id, going)
  select v_trip, id, id = any (p_going) from public.people where family_id = v_family order by seq;
  return v_trip;
end $$;
revoke execute on function public.create_trip(text, date, date, text, uuid[], text) from public, anon;
grant execute on function public.create_trip(text, date, date, text, uuid[], text) to authenticated;
