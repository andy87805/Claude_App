-- 每兩週、每週好幾天、提醒
alter table private.events
  add column repeat_every smallint not null default 1 check (repeat_every between 1 and 4),
  add column repeat_days smallint[] check (repeat_days is null or (repeat = 'week' and cardinality(repeat_days) between 1 and 7 and repeat_days <@ '{0,1,2,3,4,5,6}'::smallint[])),
  add column remind smallint check (remind between -1439 and 20160);
-- 已經有的行程也照預設提醒。沒有裝置開啟通知就不會送出
update private.events set remind = 30 where start_time is not null;

-- cron：資料庫的排程用來叫網站送提醒，不會出現在設定裡
alter table private.tokens drop constraint tokens_kind_check;
alter table private.tokens add constraint tokens_kind_check check (kind in ('session', 'widget', 'siri', 'claude', 'cron'));

-- 推播用的金鑰由網站產生、存在這裡；secret 是 cron 憑證的原文，排程要用它呼叫網站
create table private.push (
  only_one boolean primary key default true check (only_one),
  public_key text not null,
  private_key text not null,
  secret text not null,
  site text
);
-- 開啟通知的裝置。登出或換密碼時，憑證被刪掉，裝置也跟著刪掉
create table private.devices (
  endpoint text primary key check (endpoint ~ '^https://' and length(endpoint) <= 2000),
  p256dh text not null,
  auth text not null,
  token_hash text not null references private.tokens (hash) on delete cascade
);
create index devices_token on private.devices (token_hash);
-- 送過的提醒，同一個只送一次
create table private.reminded (
  event_id uuid not null,
  moment text not null,
  at timestamptz not null default now(),
  primary key (event_id, moment)
);

create or replace function private.show(e private.events) returns json language sql stable set search_path = '' as $$
  select json_build_object(
    'id', e.id, 'title', e.title, 'start_date', e.start_date, 'end_date', e.end_date,
    'start_time', to_char(e.start_time, 'HH24:MI'), 'end_time', to_char(e.end_time, 'HH24:MI'),
    'category', e.category, 'note', e.note, 'repeat', e.repeat, 'repeat_every', e.repeat_every, 'repeat_days', e.repeat_days,
    'repeat_until', e.repeat_until, 'remind', e.remind, 'skips', e.skips)
$$;

-- 手機裡還是舊版網頁時，不會送出新的欄位：新增用預設值，修改就保留原本的
create or replace function private.add(event jsonb) returns private.events language sql set search_path = '' as $$
  insert into private.events (title, start_date, end_date, start_time, end_time, category, note, repeat, repeat_every, repeat_days, repeat_until, remind)
  select btrim(x.title), x.start_date, x.end_date, x.start_time, x.end_time, x.category, coalesce(x.note, ''),
    x.repeat, coalesce(x.repeat_every, 1), x.repeat_days, x.repeat_until,
    case when event ? 'remind' then x.remind when x.start_time is not null then 30 end
  from jsonb_populate_record(null::private.events, event) x
  returning *
$$;

create or replace function public.save_event(token text, event jsonb, event_id uuid default null) returns json language plpgsql security definer set search_path = '' as $$
declare e private.events;
begin
  if event_id is null then
    perform private.need(save_event.token, 'session', 'siri');
    return private.show(private.add(event));
  end if;
  perform private.need(save_event.token, 'session');
  update private.events t set
    title = btrim(x.title), start_date = x.start_date, end_date = x.end_date, start_time = x.start_time, end_time = x.end_time,
    category = x.category, note = coalesce(x.note, ''), repeat = x.repeat, repeat_until = x.repeat_until,
    repeat_every = case when event ? 'repeat_every' then x.repeat_every when x.repeat = 'week' then t.repeat_every else 1 end,
    repeat_days = case when event ? 'repeat_days' then x.repeat_days when x.repeat = 'week' then t.repeat_days end,
    remind = case when event ? 'remind' then x.remind else t.remind end,
    -- 網頁會算好哪幾次跟著移動；沒有送來就把刪掉的那幾次一起移動
    skips = case when x.repeat is null then '{}' when event ? 'skips' then coalesce(x.skips, '{}')
      else array(select d + (x.start_date - t.start_date) from unnest(t.skips) d) end
  from jsonb_populate_record(null::private.events, event) x
  where t.id = event_id returning t.* into e;
  if not found then raise sqlstate 'PT404' using message = 'event not found'; end if;
  return private.show(e);
end $$;

create or replace function public.skip_event(token text, event_id uuid, on_date date, replacement jsonb default null) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.need(skip_event.token, 'session');
  update private.events e set skips = case when on_date = any (e.skips) then e.skips else e.skips || on_date end where e.id = event_id;
  if not found then raise sqlstate 'PT404' using message = 'event not found'; end if;
  if jsonb_typeof(replacement) = 'object' then
    perform private.add(replacement || '{"repeat": null, "repeat_every": 1, "repeat_days": null, "repeat_until": null}');
  end if;
end $$;

create or replace function public.list_keys(token text) returns json language plpgsql security definer set search_path = '' as $$
begin
  perform private.need(list_keys.token, 'session');
  return (select coalesce(json_agg(json_build_object('kind', t.kind, 'created_at', t.created_at, 'used_at', t.used_at) order by t.kind), '[]')
    from private.tokens t where t.kind not in ('session', 'cron'));
end $$;

-- 手機開啟通知前要先拿到公開的那一半。第一次呼叫時，把網站剛產生的金鑰存起來
create function public.push_key(token text, public_key text, private_key text) returns text language plpgsql security definer set search_path = '' as $$
begin
  perform private.need(push_key.token, 'session');
  if not exists (select 1 from private.push) then
    delete from private.tokens t where t.kind = 'cron';
    insert into private.push (public_key, private_key, secret) values (push_key.public_key, push_key.private_key, private.issue('cron'));
  end if;
  return (select p.public_key from private.push p);
end $$;

create function public.save_device(token text, endpoint text, p256dh text, auth text, site text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.need(save_device.token, 'session');
  update private.push p set site = save_device.site where p.only_one;
  insert into private.devices values (save_device.endpoint, save_device.p256dh, save_device.auth, private.hash(save_device.token))
    on conflict on constraint devices_pkey do update set p256dh = excluded.p256dh, auth = excluded.auth, token_hash = excluded.token_hash;
end $$;

create function public.drop_device(token text, endpoint text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.need(drop_device.token, 'session', 'cron');
  delete from private.devices d where d.endpoint = drop_device.endpoint;
end $$;

-- 網站送提醒需要的東西。哪些行程該提醒由網站算，規則跟月曆同一套
create function public.reminder_data(token text) returns json language plpgsql security definer set search_path = '' as $$
begin
  perform private.need(reminder_data.token, 'session', 'cron');
  return (select json_build_object('site', p.site, 'public_key', p.public_key, 'private_key', p.private_key,
      'devices', (select coalesce(json_agg(json_build_object('endpoint', d.endpoint, 'keys', json_build_object('p256dh', d.p256dh, 'auth', d.auth))), '[]') from private.devices d),
      'events', (select coalesce(json_agg(private.show(e)), '[]') from private.events e where e.remind is not null))
    from private.push p);
end $$;

-- 送出前先登記。已經登記過就回 false，同一個提醒不會送兩次
create function public.claim_reminder(token text, event_id uuid, moment text) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  perform private.need(claim_reminder.token, 'cron');
  delete from private.reminded r where r.at < now() - interval '3 days';
  insert into private.reminded (event_id, moment) values (claim_reminder.event_id, claim_reminder.moment) on conflict do nothing;
  return found;
end $$;

-- 每分鐘叫網站檢查一次。沒有裝置開啟通知就什麼都不做
create function private.ping() returns void language plpgsql set search_path = '' as $$
begin
  perform net.http_post(url := p.site || '/api/remind', headers := jsonb_build_object('authorization', 'Bearer ' || p.secret, 'content-type', 'application/json'), timeout_milliseconds := 20000)
    from private.push p
    where p.site is not null and exists (select 1 from private.devices) and exists (select 1 from private.events e where e.remind is not null);
end $$;

revoke all on all tables in schema private from public, anon, authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;
revoke execute on all functions in schema public from public, authenticated;
grant execute on function public.push_key(text, text, text), public.save_device(text, text, text, text, text), public.drop_device(text, text),
  public.reminder_data(text), public.claim_reminder(text, uuid, text) to anon;

-- 測試用的資料庫沒有這兩個擴充功能，所以先看有沒有
do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') and exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_cron;
    create extension if not exists pg_net;
    perform cron.schedule('remind', '* * * * *', 'select private.ping()');
    perform cron.schedule('tidy', '17 19 * * *', 'delete from cron.job_run_details where end_time < now() - interval ''2 days''');
  end if;
end $$;
