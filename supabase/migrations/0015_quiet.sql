-- 「家人改了行程」晚上不吵的時間，每支手機自己設定：{平日幾點開始, 平日幾點結束, 假日幾點開始, 假日幾點結束}，空的是整晚都通知。
-- 開始是晚上 6 點到隔天凌晨 3 點，結束是凌晨 4 點到中午 12 點
create function private.quiet_ok(p_quiet integer[]) returns boolean
language sql immutable set search_path = '' as $$
  select p_quiet = '{}' or (array_ndims(p_quiet) = 1 and array_length(p_quiet, 1) = 4 and array_position(p_quiet, null) is null
    and (p_quiet[1] between 18 and 23 or p_quiet[1] between 0 and 3) and p_quiet[2] between 4 and 12
    and (p_quiet[3] between 18 and 23 or p_quiet[3] between 0 and 3) and p_quiet[4] between 4 and 12)
$$;
alter table private.push_subs add column quiet integer[] not null default '{22,7,22,7}' check (private.quiet_ok(quiet));

-- 開始看那天晚上是平日還假日，結束看隔天早上：星期五晚上照平日開始，星期六早上照假日結束
create function private.is_quiet(p_local timestamp, p_quiet integer[]) returns boolean
language sql immutable set search_path = '' as $$
  select p_quiet <> '{}' and exists (
    select 1 from (values (p_local::date - 1), (p_local::date)) n(night),
      lateral (select p_quiet[case when extract(isodow from night) >= 6 then 3 else 1 end] as h0, p_quiet[case when extract(isodow from night + 1) >= 6 then 4 else 2 end] as h1) q
    where p_local >= night + make_interval(hours => h0 + case when h0 < 12 then 24 else 0 end) and p_local < night + make_interval(hours => 24 + h1)
  )
$$;
revoke execute on function private.quiet_ok(integer[]), private.is_quiet(timestamp, integer[]) from public, anon, authenticated;

-- 和 0012 一樣，最後多一欄
create or replace view private.push_people as
  select w.user_id, m.id as member_id, t.id as trip_id, t.name as trip_name, t.start_date, t.end_date, t.tz, t.rev, w.tomorrow, w.soon, w.edits_at, w.quiet
  from (
    select s.*, m.id as member_id from private.push_subs s
    join public.family_sessions f on f.user_id = s.user_id and f.seen_at > '-infinity'
    join public.members m on m.person_id = f.person_id
    union
    select s.*, g.member_id from private.push_subs s join public.member_sessions g on g.user_id = s.user_id
  ) w
  join public.members m on m.id = w.member_id and m.going and not m.removed
  join public.trips t on t.id = m.trip_id and t.deleted_at is null;

create or replace function public.get_push(p_endpoint text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('tomorrow', coalesce(bool_or(tomorrow), false), 'soon', coalesce(bool_or(soon), false), 'edits', coalesce(bool_or(edits_at is not null), false),
    'quiet', coalesce(to_jsonb(max(quiet)), '[22, 7, 22, 7]'))
  from private.push_subs where user_id = (select auth.uid()) and endpoint = p_endpoint
$$;

-- 舊版的 APP 不會給時間：null 就照原本設的
drop function public.set_push(text, text, text, boolean, boolean, boolean);
create function public.set_push(p_endpoint text, p_p256dh text, p_auth text, p_tomorrow boolean, p_soon boolean, p_edits boolean, p_quiet integer[] default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := auth.uid();
begin
  -- 只能連到蘋果、Google、Mozilla、微軟的推播服務
  if v_me is null or p_tomorrow is null or p_soon is null or p_edits is null or length(p_endpoint) > 1000
    or p_endpoint !~ '^https://([a-z0-9-]+\.)*(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)/[!-~]+$'
    or p_p256dh !~ '^B[A-Za-z0-9_-]{86}$' or p_auth !~ '^[A-Za-z0-9_-]{22}$'
    or p_endpoint is null or p_p256dh is null or p_auth is null
    or not private.quiet_ok(p_quiet)
  then raise exception 'invalid_input'; end if;

  delete from private.push_subs where endpoint = p_endpoint and user_id <> v_me;
  if not (p_tomorrow or p_soon or p_edits) then
    delete from private.push_subs where user_id = v_me;
    return;
  end if;
  insert into private.push_subs as s (user_id, endpoint, p256dh, auth, tomorrow, soon, edits_at, quiet)
  values (v_me, p_endpoint, p_p256dh, p_auth, p_tomorrow, p_soon, case when p_edits then now() end, coalesce(p_quiet, '{22,7,22,7}'))
  on conflict (user_id) do update set endpoint = excluded.endpoint, p256dh = excluded.p256dh, auth = excluded.auth,
    tomorrow = excluded.tomorrow, soon = excluded.soon, edits_at = case when p_edits then coalesce(s.edits_at, now()) end,
    quiet = coalesce(p_quiet, s.quiet);
end $$;
revoke execute on function public.set_push(text, text, text, boolean, boolean, boolean, integer[]) from public, anon, authenticated;
grant execute on function public.set_push(text, text, text, boolean, boolean, boolean, integer[]) to authenticated;

-- 只換這兩個地方，找不到就停下來
do $$
declare
  v text := pg_catalog.pg_get_functiondef('private.push_edits(timestamptz)'::regprocedure);
  c_hour constant text := 'v_hour := extract(hour from p_now at time zone case when (p_now at time zone r.tz)::date between r.start_date and r.end_date then r.tz else ''Asia/Taipei'' end);';
  c_skip constant text := 'if v_hour < 7 or v_hour >= 22 then continue; end if;';
begin
  if length(replace(replace(v, c_hour, ''), c_skip, '')) <> length(v) - length(c_hour) - length(c_skip) then raise exception 'cannot patch push_edits'; end if;
  v := replace(v, c_hour, 'v_local := p_now at time zone case when (p_now at time zone r.tz)::date between r.start_date and r.end_date then r.tz else ''Asia/Taipei'' end;');
  v := replace(v, c_skip, 'if private.is_quiet(v_local, r.quiet) then continue; end if;');
  execute replace(v, 'v_hour integer;', 'v_local timestamp;');
end $$;
