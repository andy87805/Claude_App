-- 手機通知。設計見 docs/superpowers/specs/2026-12-28-money-offline-push-design.md
-- 每 5 分鐘算一次該送什麼，放進 push_outbox，再叫醒 Edge Function push 去送（supabase/functions/push）

create extension if not exists pg_net;

-- 一支手機一列。三個都關就刪掉
create table private.push_subs (
  user_id uuid primary key references auth.users on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  tomorrow boolean not null,
  soon boolean not null,
  -- 打開「家人改了行程」的時間，之前的修改不送。空的是關著
  edits_at timestamptz,
  check (tomorrow or soon or edits_at is not null)
);

-- 送過的不再送
create table private.push_sent (
  user_id uuid not null references private.push_subs on delete cascade,
  key text not null,
  at timestamptz not null,
  primary key (user_id, key)
);

-- 「家人改了行程」送到哪一次修改了
create table private.push_seen (
  user_id uuid not null references private.push_subs on delete cascade,
  trip_id uuid not null references public.trips on delete cascade,
  rev bigint not null,
  primary key (user_id, trip_id)
);

create table private.push_outbox (
  id bigint generated always as identity primary key,
  user_id uuid not null references private.push_subs on delete cascade,
  at timestamptz not null default now(),
  -- 手機沒開機時，推播服務最多幫忙留幾秒
  ttl integer not null,
  message jsonb not null
);

-- 簽章金鑰，由 Function 第一次執行時產生
create table private.push_keys (one boolean primary key default true check (one), keys jsonb not null);
-- Function 的網址，只有正式的資料庫會填。沒填就不送
create table private.push_hook (one boolean primary key default true check (one), url text not null);

create function public.push_public_key() returns text
language sql stable security definer set search_path = '' as $$
  select keys ->> 'public' from private.push_keys
$$;

create function public.get_push(p_endpoint text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('tomorrow', coalesce(bool_or(tomorrow), false), 'soon', coalesce(bool_or(soon), false), 'edits', coalesce(bool_or(edits_at is not null), false))
  from private.push_subs where user_id = (select auth.uid()) and endpoint = p_endpoint
$$;

create function public.set_push(p_endpoint text, p_p256dh text, p_auth text, p_tomorrow boolean, p_soon boolean, p_edits boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := auth.uid();
begin
  -- 只能連到蘋果、Google、Mozilla、微軟的推播服務
  if v_me is null or p_tomorrow is null or p_soon is null or p_edits is null or length(p_endpoint) > 1000
    or p_endpoint !~ '^https://([a-z0-9-]+\.)*(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)/[!-~]+$'
    or p_p256dh !~ '^B[A-Za-z0-9_-]{86}$' or p_auth !~ '^[A-Za-z0-9_-]{22}$'
    or p_endpoint is null or p_p256dh is null or p_auth is null
  then raise exception 'invalid_input'; end if;

  delete from private.push_subs where endpoint = p_endpoint and user_id <> v_me;
  if not (p_tomorrow or p_soon or p_edits) then
    delete from private.push_subs where user_id = v_me;
    return;
  end if;
  insert into private.push_subs as s (user_id, endpoint, p256dh, auth, tomorrow, soon, edits_at)
  values (v_me, p_endpoint, p_p256dh, p_auth, p_tomorrow, p_soon, case when p_edits then now() end)
  on conflict (user_id) do update set endpoint = excluded.endpoint, p256dh = excluded.p256dh, auth = excluded.auth,
    tomorrow = excluded.tomorrow, soon = excluded.soon, edits_at = case when p_edits then coalesce(s.edits_at, now()) end;
end $$;

-- 這三個只有 Function 能用
create function public.push_keys(p_new jsonb default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if p_new is not null then insert into private.push_keys (keys) values (p_new) on conflict do nothing; end if;
  return (select keys from private.push_keys);
end $$;

create function public.take_push() returns jsonb
language sql security definer set search_path = '' as $$
  with taken as (
    delete from private.push_outbox where id in (select id from private.push_outbox order by id limit 50 for update skip locked) returning *
  )
  select coalesce(jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth, 'ttl', t.ttl, 'message', t.message) order by t.id), '[]')
  from taken t join private.push_subs s using (user_id)
$$;

create function public.drop_push(p_endpoint text) returns void
language sql security definer set search_path = '' as $$
  delete from private.push_subs where endpoint = p_endpoint
$$;

-- 誰的手機要收哪趟旅程的通知：有去的人。超過一個月沒打開也照送，只有被登出（-infinity）才停
create view private.push_people as
  select w.user_id, m.id as member_id, t.id as trip_id, t.name as trip_name, t.start_date, t.end_date, t.tz, t.rev, w.tomorrow, w.soon, w.edits_at
  from (
    select s.*, m.id as member_id from private.push_subs s
    join public.family_sessions f on f.user_id = s.user_id and f.seen_at > '-infinity'
    join public.members m on m.person_id = f.person_id
    union
    select s.*, g.member_id from private.push_subs s join public.member_sessions g on g.user_id = s.user_id
  ) w
  join public.members m on m.id = w.member_id and m.going and not m.removed
  join public.trips t on t.id = m.trip_id and t.deleted_at is null;

create function private.clock_text(p_min integer) returns text
language sql immutable set search_path = '' as $$
  select lpad((p_min / 60)::text, 2, '0') || ':' || lpad((p_min % 60)::text, 2, '0')
$$;

create function private.rides(p_flight jsonb, p_member uuid) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(jsonb_array_length(p_flight -> 'who'), 0) = 0 or p_flight -> 'who' ? p_member::text
$$;

-- 從台灣起飛的航班。松山在日本也有，只有出發那天才當作台北
create function private.from_taiwan(p_flight jsonb, p_first_day boolean) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(p_flight ->> 'from', '') ~* '(台灣|臺灣|台北|臺北|桃園|高雄|小港|台中|臺中|清泉崗|台南|臺南|TPE|TSA|KHH|RMQ|TNN)'
    or (p_first_day and coalesce(p_flight ->> 'from', '') ~ '^\s*$|松山')
$$;

create function private.push_say(p_user uuid, p_key text, p_now timestamptz, p_ttl integer, p_trip uuid, p_title text, p_body text) returns void
language plpgsql set search_path = '' as $$
begin
  insert into private.push_sent (user_id, key, at) values (p_user, p_key, p_now) on conflict do nothing;
  if not found then return; end if;
  insert into private.push_outbox (user_id, ttl, message)
  values (p_user, p_ttl, jsonb_build_object('title', p_title, 'body', p_body, 'tag', split_part(p_key, '@', 1), 'url', '/trip?id=' || p_trip));
end $$;

-- 前一晚 8 點。出發前一晚用台灣時間，之後用當地時間
create function private.push_tomorrow(p_now timestamptz) returns void
language plpgsql set search_path = '' as $$
declare
  r record;
  v_first public.stops;
  v_names text[];
  v_stays text[];
begin
  for r in
    select p.*, d.id as day_id, d.start_min, d.date - p.start_date + 1 as no, d.date
    from private.push_people p join public.days d on d.trip_id = p.trip_id
    where p.tomorrow and (p_now at time zone case when d.date = p.start_date then 'Asia/Taipei' else p.tz end) >= d.date - interval '4 hours'
      and (p_now at time zone case when d.date = p.start_date then 'Asia/Taipei' else p.tz end) < d.date - interval '3 hours'
  loop
    select array_agg(s.name order by s.rank, s.id) into v_names from public.stops s
    where s.day_id = r.day_id and not s.deleted and s.kind not in ('stay', 'memo', 'todo') and private.rides(s.flight, r.member_id);
    select array_agg(s.name order by s.rank, s.id) into v_stays from public.stops s
    where s.day_id = r.day_id and not s.deleted and s.kind = 'stay';
    if v_names is null and v_stays is null then continue; end if;

    select * into v_first from public.stops s
    where s.day_id = r.day_id and not s.deleted and s.kind not in ('stay', 'memo', 'todo') and private.rides(s.flight, r.member_id)
    order by s.rank, s.id limit 1;
    perform private.push_say(r.user_id, 'tomorrow:' || r.trip_id || '@' || r.date, p_now, 4 * 3600, r.trip_id,
      case when v_names is null then '明天入住' || v_stays[1]
        when v_first.kind = 'flight' then coalesce('明天 ' || private.clock_text(v_first.fixed_min) || ' 起飛', '明天要搭飛機')
        else '明天 ' || private.clock_text(coalesce(v_first.fixed_min, r.start_min)) || ' 出發' end,
      '第 ' || r.no || ' 天' || coalesce('：' || array_to_string(v_names[1:4], '、'), '')
        || case when cardinality(v_names) > 4 then '，還有 ' || cardinality(v_names) - 4 || ' 個' else '' end
        || case when v_names is not null and v_stays is not null then '，入住' || v_stays[1] else '' end);
  end loop;
end $$;

-- 有固定時間的行程前 30 分鐘，航班前 3 小時
create function private.push_soon(p_now timestamptz) returns void
language plpgsql set search_path = '' as $$
declare r record;
begin
  for r in
    select x.* from (
      select p.user_id, p.trip_id, s.id, s.name, s.kind, s.flight, s.fixed_min,
        (d.date + s.fixed_min * interval '1 minute') at time zone case
          when s.kind = 'flight' and private.from_taiwan(s.flight, d.date = p.start_date) then 'Asia/Taipei'
          -- 出發那天，上飛機前的行程還在台灣
          when d.date = p.start_date and exists (select 1 from public.stops f where f.day_id = d.id and not f.deleted and f.kind = 'flight'
            and f.rank > s.rank and private.from_taiwan(f.flight, true) and private.rides(f.flight, p.member_id)) then 'Asia/Taipei'
          else p.tz end as moment
      from private.push_people p
      join public.days d on d.trip_id = p.trip_id and d.date between (p_now at time zone 'UTC')::date - 1 and (p_now at time zone 'UTC')::date + 1
      join public.stops s on s.day_id = d.id
      where p.soon and s.fixed_min is not null and not s.deleted and not s.stamped and s.kind <> 'stay' and private.rides(s.flight, p.member_id)
    ) x
    where p_now < x.moment and p_now >= x.moment - case when x.kind = 'flight' then interval '3 hours' else interval '30 minutes' end
    order by x.moment
  loop
    perform private.push_say(r.user_id, 'soon:' || r.id || '@' || r.moment, p_now, 1800, r.trip_id,
      private.clock_text(r.fixed_min) || case when r.kind = 'flight' then ' 起飛：' else ' ' end || r.name,
      case when r.kind = 'flight' then coalesce(nullif(concat_ws(' ', nullif(r.flight ->> 'no', ''),
        case when r.flight ->> 'from' <> '' and r.flight ->> 'to' <> '' then (r.flight ->> 'from') || '到' || (r.flight ->> 'to') end), ''), '快到時間了')
      else '快到時間了' end);
  end loop;
end $$;

-- 別人改的，第一個改動起 10 分鐘後合成一則。晚上 10 點到早上 7 點不送
create function private.push_edits(p_now timestamptz) returns void
language plpgsql set search_path = '' as $$
declare
  r record;
  v_hour integer;
  v_first timestamptz;
  v_who text[];
  v_what text[];
begin
  for r in
    select p.*, s.rev as seen from private.push_people p
    left join private.push_seen s on s.user_id = p.user_id and s.trip_id = p.trip_id
    where p.edits_at is not null and p.rev > coalesce(s.rev, 0)
  loop
    v_hour := extract(hour from p_now at time zone case when (p_now at time zone r.tz)::date between r.start_date and r.end_date then r.tz else 'Asia/Taipei' end);
    if v_hour < 7 or v_hour >= 22 then continue; end if;

    with c as (
      select c.*, coalesce(c.op ->> 'id', c.op -> 'stop' ->> 'id') as target from public.changes c
      where c.trip_id = r.trip_id and c.rev > coalesce(r.seen, 0) and c.rev <= r.rev and c.at > r.edits_at and c.at <= p_now and c.member_id <> r.member_id
        and not c.merged and not c.undone and c.undo_of is null
        and c.op ->> 't' in ('stop.add', 'stop.update', 'stop.move', 'stop.remove', 'stop.restore', 'day.update', 'trip.update')
        -- 蓋章、換照片、換貼紙不算改行程
        and not (c.op ->> 't' = 'stop.update' and (c.op -> 'patch') - array['stamped', 'photo', 'sticker'] = '{}')
    ), item as (
      select min(c.rev) as rev, min(c.at) as at, array_agg(c.member_id order by c.rev) as who, split_part(min(c.op ->> 't'), '.', 1) as sort,
        bool_or(c.op ->> 't' = 'stop.add') as added, bool_or(c.op ->> 't' = 'stop.move') as moved,
        bool_or(s.deleted) as deleted, coalesce(max(s.name), (array_agg(c.label order by c.rev desc))[1]) as name,
        max(d.date) - r.start_date + 1 as no
      from c
      left join public.stops s on s.id::text = c.target
      left join public.days d on d.id = s.day_id or d.id::text = c.target
      group by c.target
    ), line as (
      select rev, at, who, case
        when sort = 'trip' then '改了旅程的名稱或日期'
        when sort = 'day' then coalesce('改了第 ' || no || ' 天', '改了日期')
        when deleted then '刪除了「' || name || '」'
        when added then '第 ' || no || ' 天加了「' || name || '」'
        when moved then '「' || name || '」移到第 ' || no || ' 天'
        else '改了第 ' || no || ' 天的「' || name || '」' end as text
      from item where not (coalesce(deleted, false) and added)
    )
    select min(at), array_agg(text order by rev),
      (select array_agg(n.name order by n.first) from (
        select coalesce(q.name, m.name) as name, min(l.rev) as first from line l cross join unnest(l.who) w(id)
        join public.members m on m.id = w.id left join public.people q on q.id = m.person_id group by 1) n)
    into v_first, v_what, v_who from line;

    if v_first > p_now - interval '10 minutes' then continue; end if;
    insert into private.push_seen (user_id, trip_id, rev) values (r.user_id, r.trip_id, r.rev)
    on conflict (user_id, trip_id) do update set rev = excluded.rev;
    if v_what is null then continue; end if;
    perform private.push_say(r.user_id, 'edits:' || r.trip_id || '@' || r.rev, p_now, 12 * 3600, r.trip_id,
      case when cardinality(v_who) > 2 then cardinality(v_who) || ' 個人' else array_to_string(v_who, '、') end || '改了「' || r.trip_name || '」',
      array_to_string(v_what[1:3], '、') || case when cardinality(v_what) > 3 then '，還有 ' || cardinality(v_what) - 3 || ' 項' else '' end);
  end loop;
end $$;

create function private.push_tick(p_now timestamptz default now()) returns void
language plpgsql set search_path = '' as $$
declare v_url text;
begin
  delete from private.push_sent where at < p_now - interval '2 days';
  delete from private.push_outbox where at < now() - interval '1 hour';
  perform private.push_tomorrow(p_now);
  perform private.push_soon(p_now);
  perform private.push_edits(p_now);
  select url into v_url from private.push_hook;
  if v_url is not null and exists (select 1 from private.push_outbox) then perform net.http_post(url := v_url, body := '{}'::jsonb); end if;
end $$;

-- 一個一個列：private.in_topic 是給登入的人用的，不能一起收回
revoke all on private.push_subs, private.push_sent, private.push_seen, private.push_outbox, private.push_keys, private.push_hook, private.push_people from public, anon, authenticated;
revoke execute on function private.clock_text(integer), private.rides(jsonb, uuid), private.from_taiwan(jsonb, boolean),
  private.push_say(uuid, text, timestamptz, integer, uuid, text, text), private.push_tomorrow(timestamptz), private.push_soon(timestamptz),
  private.push_edits(timestamptz), private.push_tick(timestamptz) from public, anon, authenticated;
revoke execute on function public.push_public_key(), public.get_push(text), public.set_push(text, text, text, boolean, boolean, boolean),
  public.push_keys(jsonb), public.take_push(), public.drop_push(text) from public, anon, authenticated;
grant execute on function public.push_public_key(), public.get_push(text), public.set_push(text, text, text, boolean, boolean, boolean) to authenticated;
grant execute on function public.push_keys(jsonb), public.take_push(), public.drop_push(text) to service_role;

select cron.schedule('family-trip-push', '*/5 * * * *', 'select private.push_tick()');
