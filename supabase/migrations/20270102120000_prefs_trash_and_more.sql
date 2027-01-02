-- 自訂分類和共用設定、最近刪除、歲數和週年、給內建行事曆訂閱的網址、Claude 可以新增、離線補傳
alter table private.events
  add column mark text check (mark in ('age', 'years')),
  add column since smallint check (since between 1800 and 2200),
  add column deleted_at timestamptz,
  add constraint events_mark_since check ((mark is null) = (since is null)),
  add constraint events_mark_yearly check (mark is null or repeat is not distinct from 'year');
-- 分類可以自己加，所以這裡只管格式
alter table private.events drop constraint events_category_check;
alter table private.events add constraint events_category_check check (category ~ '^[a-z0-9]{1,16}$');

-- feed：內建行事曆訂閱用的網址，只能讀
alter table private.tokens drop constraint tokens_kind_check;
alter table private.tokens add constraint tokens_kind_check check (kind in ('session', 'widget', 'siri', 'claude', 'cron', 'feed'));

-- 每台裝置共用的設定。內容的格式在 src/lib/prefs.ts
create table private.prefs (
  only_one boolean primary key default true check (only_one),
  data jsonb not null check (jsonb_typeof(data) = 'object' and jsonb_typeof(data -> 'categories') = 'array' and jsonb_array_length(data -> 'categories') between 1 and 12 and length(data::text) < 4000)
);

create or replace function private.show(e private.events) returns json language sql stable set search_path = '' as $$
  select json_build_object(
    'id', e.id, 'title', e.title, 'start_date', e.start_date, 'end_date', e.end_date,
    'start_time', to_char(e.start_time, 'HH24:MI'), 'end_time', to_char(e.end_time, 'HH24:MI'),
    'category', e.category, 'note', e.note, 'repeat', e.repeat, 'repeat_every', e.repeat_every, 'repeat_days', e.repeat_days,
    'repeat_until', e.repeat_until, 'remind', e.remind, 'mark', e.mark, 'since', e.since, 'skips', e.skips)
$$;

-- 沒有送提醒的（舊版網頁、Claude），用設定裡的預設
create function private.default_remind(timed boolean) returns smallint language sql stable set search_path = '' as $$
  select case when exists (select 1 from private.prefs)
    then (select (p.data ->> case when timed then 'remind' else 'remind_all_day' end)::smallint from private.prefs p)
    when timed then 30 end
$$;

-- 手機自己編好 id。離線時存的重送一次，也不會變成兩筆
create or replace function private.add(event jsonb) returns private.events language plpgsql set search_path = '' as $$
declare e private.events;
begin
  select * into e from private.events t where t.id = (event ->> 'id')::uuid;
  if found then return e; end if;
  insert into private.events (id, title, start_date, end_date, start_time, end_time, category, note, repeat, repeat_every, repeat_days, repeat_until, remind, mark, since)
  select coalesce(x.id, gen_random_uuid()), btrim(x.title), x.start_date, x.end_date, x.start_time, x.end_time, x.category, coalesce(x.note, ''),
    x.repeat, coalesce(x.repeat_every, 1), x.repeat_days, x.repeat_until,
    case when event ? 'remind' then x.remind else private.default_remind(x.start_time is not null) end, x.mark, x.since
  from jsonb_populate_record(null::private.events, event) x
  returning * into e;
  return e;
end $$;

create or replace function public.save_event(token text, event jsonb, event_id uuid default null) returns json language plpgsql security definer set search_path = '' as $$
declare e private.events;
begin
  if event_id is null then
    perform private.need(save_event.token, 'session', 'siri', 'claude');
    return private.show(private.add(event));
  end if;
  perform private.need(save_event.token, 'session');
  update private.events t set
    title = btrim(x.title), start_date = x.start_date, end_date = x.end_date, start_time = x.start_time, end_time = x.end_time,
    category = x.category, note = coalesce(x.note, ''), repeat = x.repeat, repeat_until = x.repeat_until,
    repeat_every = case when event ? 'repeat_every' then x.repeat_every when x.repeat = 'week' then t.repeat_every else 1 end,
    repeat_days = case when event ? 'repeat_days' then x.repeat_days when x.repeat = 'week' then t.repeat_days end,
    remind = case when event ? 'remind' then x.remind else t.remind end,
    mark = case when event ? 'mark' then x.mark when x.repeat = 'year' then t.mark end,
    since = case when event ? 'mark' then x.since when x.repeat = 'year' then t.since end,
    -- 網頁會算好哪幾次跟著移動；沒有送來就把刪掉的那幾次一起移動
    skips = case when x.repeat is null then '{}' when event ? 'skips' then coalesce(x.skips, '{}')
      else array(select d + (x.start_date - t.start_date) from unnest(t.skips) d) end
  from jsonb_populate_record(null::private.events, event) x
  where t.id = event_id and t.deleted_at is null returning t.* into e;
  if not found then raise sqlstate 'PT404' using message = 'event not found'; end if;
  return private.show(e);
end $$;

create or replace function public.skip_event(token text, event_id uuid, on_date date, replacement jsonb default null) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.need(skip_event.token, 'session');
  update private.events e set skips = case when on_date = any (e.skips) then e.skips else e.skips || on_date end where e.id = event_id and e.deleted_at is null;
  if not found then raise sqlstate 'PT404' using message = 'event not found'; end if;
  if jsonb_typeof(replacement) = 'object' then
    perform private.add(replacement || '{"repeat": null, "repeat_every": 1, "repeat_days": null, "repeat_until": null, "mark": null, "since": null}');
  end if;
end $$;

-- 刪掉的先留 30 天
create or replace function public.delete_event(token text, event_id uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.need(delete_event.token, 'session');
  update private.events e set deleted_at = now() where e.id = event_id and e.deleted_at is null;
end $$;

-- 救回刪掉的行程；有 on_date 是救回重複行程裡刪掉的那一次
create function public.restore_event(token text, event_id uuid, on_date date default null) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.need(restore_event.token, 'session');
  update private.events e set
    deleted_at = case when on_date is null then null else e.deleted_at end,
    skips = case when on_date is null then e.skips else array_remove(e.skips, on_date) end
    where e.id = event_id;
  if not found then raise sqlstate 'PT404' using message = 'event not found'; end if;
end $$;

create function public.list_deleted(token text) returns json language plpgsql security definer set search_path = '' as $$
begin
  perform private.need(list_deleted.token, 'session');
  return (select coalesce(json_agg(private.show(e) order by e.deleted_at desc), '[]') from private.events e where e.deleted_at > now() - interval '30 days');
end $$;

create or replace function public.list_events(token text) returns json language plpgsql security definer set search_path = '' as $$
begin
  perform private.need(list_events.token, 'session', 'widget', 'claude', 'feed');
  return (select coalesce(json_agg(private.show(e) order by e.start_date, e.start_time nulls first, e.id), '[]') from private.events e where e.deleted_at is null);
end $$;

-- 設定裡沒有行程內容，所以 Siri 的金鑰也可以讀，才知道有哪些分類
create function public.get_prefs(token text) returns json language plpgsql security definer set search_path = '' as $$
begin
  perform private.need(get_prefs.token, 'session', 'widget', 'siri', 'claude', 'feed');
  return (select p.data from private.prefs p);
end $$;

-- 分類被刪掉時，那一類的行程改成「其他」；沒有「其他」就改成最後一類
create function public.save_prefs(token text, prefs jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare ids text[];
begin
  perform private.need(save_prefs.token, 'session');
  insert into private.prefs (data) values (save_prefs.prefs) on conflict (only_one) do update set data = excluded.data;
  ids := array(select c ->> 'id' from jsonb_array_elements(save_prefs.prefs -> 'categories') c);
  update private.events e set category = case when 'other' = any (ids) then 'other' else ids[cardinality(ids)] end where e.category <> all (ids);
end $$;

create or replace function public.new_key(token text, kind text) returns json language plpgsql security definer set search_path = '' as $$
begin
  perform private.need(new_key.token, 'session');
  if new_key.kind is null or new_key.kind not in ('widget', 'siri', 'claude', 'feed') then raise sqlstate 'PT400' using message = 'unknown kind'; end if;
  delete from private.tokens t where t.kind = new_key.kind;
  return json_build_object('key', private.issue(new_key.kind));
end $$;

create or replace function public.reminder_data(token text) returns json language plpgsql security definer set search_path = '' as $$
begin
  perform private.need(reminder_data.token, 'session', 'cron');
  return (select json_build_object('site', p.site, 'public_key', p.public_key, 'private_key', p.private_key,
      'devices', (select coalesce(json_agg(json_build_object('endpoint', d.endpoint, 'keys', json_build_object('p256dh', d.p256dh, 'auth', d.auth))), '[]') from private.devices d),
      'events', (select coalesce(json_agg(private.show(e)), '[]') from private.events e where e.remind is not null and e.deleted_at is null))
    from private.push p);
end $$;

create or replace function private.ping() returns void language plpgsql set search_path = '' as $$
begin
  perform net.http_post(url := p.site || '/api/remind', headers := jsonb_build_object('authorization', 'Bearer ' || p.secret, 'content-type', 'application/json'), timeout_milliseconds := 20000)
    from private.push p
    where p.site is not null and exists (select 1 from private.devices) and exists (select 1 from private.events e where e.remind is not null and e.deleted_at is null);
end $$;

revoke all on all tables in schema private from public, anon, authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;
revoke execute on all functions in schema public from public, authenticated;
grant execute on function public.restore_event(text, uuid, date), public.list_deleted(text), public.get_prefs(text), public.save_prefs(text, jsonb) to anon;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('trash', '27 19 * * *', 'delete from private.events where deleted_at < now() - interval ''30 days''');
  end if;
end $$;
