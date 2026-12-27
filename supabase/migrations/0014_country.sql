-- 旅程名稱前面的國旗：記是哪一國（ISO 兩碼，最多三國，用空格隔開）。
-- 不能只看時區：德國和法國用同一組時區。null 是 0014 之前建立的，或分不出來，由前端從 place、tz 推
alter table public.trips add column country text check (country ~ '^[A-Z]{2}( [A-Z]{2}){0,2}$');

-- 和 0013 一樣，在原本的內容上換字；找不到要換的地方就停下來
create function private.patch_function(p_name regprocedure, p_from text, p_to text) returns void
language plpgsql set search_path = '' as $$
declare v text := pg_catalog.pg_get_functiondef(p_name);
begin
  if (length(v) - length(replace(v, p_from, ''))) / length(p_from) <> 1 then raise exception 'cannot patch %', p_name; end if;
  execute replace(v, p_from, p_to);
end $$;

select private.patch_function('public.get_trip(uuid)', $$'place', coalesce(t.place, ''),$$, $$'place', coalesce(t.place, ''), 'country', coalesce(t.country, ''),$$);
select private.patch_function('public.my_trips()', $$'endDate', t.end_date$$, $$'endDate', t.end_date, 'tz', t.tz, 'place', coalesce(t.place, ''), 'country', coalesce(t.country, '')$$);
select private.patch_function('public.trashed_trips()', $$'endDate', t.end_date$$, $$'endDate', t.end_date, 'tz', t.tz, 'place', coalesce(t.place, ''), 'country', coalesce(t.country, '')$$);
select private.patch_function('private.restore_backup(date,uuid)', 'place = excluded.place,', 'place = excluded.place, country = excluded.country,');

select private.patch_function('private.edit_trip(uuid,jsonb)', $$'tz', 'place']$$, $$'tz', 'place', 'country']$$);
select private.patch_function('private.edit_trip(uuid,jsonb)', $$'place', coalesce(v.place, ''));$$, $$'place', coalesce(v.place, ''), 'country', coalesce(v.country, ''));$$);
select private.patch_function('private.edit_trip(uuid,jsonb)', $$'place', v.place), v_patch);$$, $$'place', v.place, 'country', coalesce(v.country, '')), v_patch);$$);
-- 舊版的 APP 改了地方卻沒給國家：清掉，不要留著舊的國旗
select private.patch_function('private.edit_trip(uuid,jsonb)', $$  if v_patch ? 'tz' then$$,
  $$  if v_patch ? 'country' then v.country := nullif(v_patch ->> 'country', '');
  elsif v_patch ? 'place' or v_patch ? 'tz' then v.country := null; end if;
  if v_patch ? 'tz' then$$);
select private.patch_function('private.edit_trip(uuid,jsonb)', 'place = v.place where', 'place = v.place, country = v.country where');

drop function private.patch_function(regprocedure, text, text);

-- 照 0013 原樣，只加上 p_country
drop function public.create_trip(text, date, date, text, uuid[], text);
create function public.create_trip(p_name text, p_start date, p_end date, p_tz text, p_going uuid[], p_place text default null, p_country text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_family uuid := private.my_family();
  v_trip uuid;
begin
  if v_family is null then raise exception 'not_family'; end if;
  if p_start is null or p_end is null or p_end < p_start or p_end - p_start > 29
    or p_tz is null or not exists (select 1 from pg_catalog.pg_timezone_names where name = p_tz)
    or p_country !~ '^([A-Z]{2}( [A-Z]{2}){0,2})?$'
    or not exists (select 1 from public.people where family_id = v_family and id = any (p_going)) then
    raise exception 'invalid_input';
  end if;

  insert into public.trips (family_id, name, start_date, end_date, tz, place, country)
  values (v_family, private.clean(p_name, 1, 40), p_start, p_end, p_tz, case when p_place is not null then private.clean(p_place, 1, 40) end, nullif(p_country, ''))
  returning id into v_trip;
  insert into public.days (trip_id, date) select v_trip, p_start + i from generate_series(0, p_end - p_start) i;
  -- 沒去的家人也有一筆，才能一起編輯
  insert into public.members (trip_id, person_id, going)
  select v_trip, id, id = any (p_going) from public.people where family_id = v_family order by seq;
  return v_trip;
end $$;
revoke execute on function public.create_trip(text, date, date, text, uuid[], text, text) from public, anon;
grant execute on function public.create_trip(text, date, date, text, uuid[], text, text) to authenticated;
