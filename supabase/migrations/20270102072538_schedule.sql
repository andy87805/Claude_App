-- 每週行程：一個人用。資料表都放在不對外開放的 private，
-- 網站伺服器只能呼叫下面 public 裡的函式，每個函式都會檢查憑證。

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table private.setup (code_hash text primary key);

create table private.account (
  only_one boolean primary key default true check (only_one),
  password_hash text not null,
  fails int not null default 0,
  locked_until timestamptz
);

-- session：登入的裝置（全部權限）、widget：桌面小工具（只能讀）、siri：捷徑（只能新增）
create table private.tokens (
  hash text primary key,
  kind text not null check (kind in ('session', 'widget', 'siri')),
  created_at timestamptz not null default now(),
  used_at timestamptz
);
create unique index one_key_per_kind on private.tokens (kind) where kind <> 'session';

create table private.events (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) between 1 and 100),
  start_date date not null,
  end_date date not null check (end_date >= start_date and end_date < start_date + 367),
  start_time time,
  end_time time,
  category text not null check (category in ('work', 'life', 'sport', 'other')),
  note text not null default '' check (length(note) <= 2000),
  repeat text check (repeat in ('day', 'week', 'month', 'year')),
  repeat_until date,
  skips date[] not null default '{}',
  check (end_time is null or start_time is not null),
  check (end_time is null or end_date > start_date or end_time >= start_time)
);

create function private.hash(secret text) returns text language sql immutable set search_path = '' as $$
  select encode(extensions.digest(secret, 'sha256'), 'hex')
$$;

create function private.issue(kind text) returns text language plpgsql set search_path = '' as $$
declare secret text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  insert into private.tokens (hash, kind) values (private.hash(secret), issue.kind);
  return secret;
end $$;

-- 憑證不對，或這種憑證不能做這件事，就回 401
create function private.need(token text, variadic allowed text[]) returns void language plpgsql set search_path = '' as $$
begin
  update private.tokens t set used_at = now()
    where t.hash = private.hash(need.token) and t.kind = any (allowed)
      and coalesce(t.used_at, t.created_at) > now() - interval '400 days';
  if not found then raise sqlstate 'PT401' using message = 'not allowed'; end if;
end $$;

create function private.show(e private.events) returns json language sql stable set search_path = '' as $$
  select json_build_object(
    'id', e.id, 'title', e.title, 'start_date', e.start_date, 'end_date', e.end_date,
    'start_time', to_char(e.start_time, 'HH24:MI'), 'end_time', to_char(e.end_time, 'HH24:MI'),
    'category', e.category, 'note', e.note, 'repeat', e.repeat, 'repeat_until', e.repeat_until, 'skips', e.skips)
$$;

create function private.add(event jsonb) returns private.events language sql set search_path = '' as $$
  insert into private.events (title, start_date, end_date, start_time, end_time, category, note, repeat, repeat_until)
  select btrim(x.title), x.start_date, x.end_date, x.start_time, x.end_time, x.category, coalesce(x.note, ''), x.repeat, x.repeat_until
  from jsonb_populate_record(null::private.events, event) x
  returning *
$$;

-- 免費專案一週沒有人用會被暫停，每天的排程會呼叫這個
create function public.awake() returns boolean language sql security definer set search_path = '' as $$
  select exists (select 1 from private.account)
$$;

create function public.needs_setup() returns boolean language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from private.account)
$$;

create function public.set_up(code text, password text) returns json language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from private.setup s where s.code_hash = private.hash(set_up.code)) then return json_build_object('error', 'code'); end if;
  if length(set_up.password) < 8 then return json_build_object('error', 'short'); end if;
  insert into private.account (password_hash) values (extensions.crypt(set_up.password, extensions.gen_salt('bf', 10)))
    on conflict (only_one) do update set password_hash = excluded.password_hash, fails = 0, locked_until = null;
  delete from private.setup s where s.code_hash = private.hash(set_up.code);
  return json_build_object('token', private.issue('session'));
end $$;

-- 猜錯要記下來，所以用回傳的，不能用 raise（會把紀錄一起取消）
create function private.check_password(password text) returns text language plpgsql set search_path = '' as $$
declare a private.account;
begin
  select * into a from private.account for update;
  if a.locked_until > now() then return 'locked'; end if;
  if a.password_hash = extensions.crypt(check_password.password, a.password_hash) then
    update private.account set fails = 0, locked_until = null;
    return null;
  end if;
  update private.account set
    fails = case when a.fails + 1 >= 10 then 0 else a.fails + 1 end,
    locked_until = case when a.fails + 1 >= 10 then now() + interval '15 minutes' end;
  return 'wrong';
end $$;

create function public.sign_in(password text) returns json language plpgsql security definer set search_path = '' as $$
declare problem text := private.check_password(sign_in.password);
begin
  if problem is not null then return json_build_object('error', problem); end if;
  return json_build_object('token', private.issue('session'));
end $$;

create function public.sign_out(token text) returns void language sql security definer set search_path = '' as $$
  delete from private.tokens t where t.hash = private.hash(sign_out.token) and t.kind = 'session'
$$;

create function public.change_password(token text, old_password text, new_password text) returns json language plpgsql security definer set search_path = '' as $$
declare problem text;
begin
  perform private.need(change_password.token, 'session');
  if length(new_password) < 8 then return json_build_object('error', 'short'); end if;
  problem := private.check_password(old_password);
  if problem is not null then return json_build_object('error', problem); end if;
  update private.account set password_hash = extensions.crypt(new_password, extensions.gen_salt('bf', 10));
  delete from private.tokens t where t.kind = 'session' and t.hash <> private.hash(change_password.token);
  return json_build_object('ok', true);
end $$;

create function public.list_events(token text) returns json language plpgsql security definer set search_path = '' as $$
begin
  perform private.need(list_events.token, 'session', 'widget');
  return (select coalesce(json_agg(private.show(e) order by e.start_date, e.start_time nulls first, e.id), '[]') from private.events e);
end $$;

-- event_id 是 null 就新增，否則修改那一筆
create function public.save_event(token text, event jsonb, event_id uuid default null) returns json language plpgsql security definer set search_path = '' as $$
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
    -- 整個系列移動幾天，刪掉的那幾次也跟著移動
    skips = case when x.repeat is null then '{}' else array(select d + (x.start_date - t.start_date) from unnest(t.skips) d) end
  from jsonb_populate_record(null::private.events, event) x
  where t.id = event_id returning t.* into e;
  if not found then raise sqlstate 'PT404' using message = 'event not found'; end if;
  return private.show(e);
end $$;

create function public.delete_event(token text, event_id uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.need(delete_event.token, 'session');
  delete from private.events e where e.id = event_id;
end $$;

-- 重複的行程只拿掉某一次。有 replacement 就換成那一筆（只改這一次）
create function public.skip_event(token text, event_id uuid, on_date date, replacement jsonb default null) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.need(skip_event.token, 'session');
  update private.events e set skips = case when on_date = any (e.skips) then e.skips else e.skips || on_date end where e.id = event_id;
  if not found then raise sqlstate 'PT404' using message = 'event not found'; end if;
  if jsonb_typeof(replacement) = 'object' then perform private.add(replacement || '{"repeat": null, "repeat_until": null}'); end if;
end $$;

-- 每種金鑰同時只有一把，產生新的舊的就失效。原文只在這裡出現一次
create function public.new_key(token text, kind text) returns json language plpgsql security definer set search_path = '' as $$
begin
  perform private.need(new_key.token, 'session');
  if new_key.kind is null or new_key.kind not in ('widget', 'siri') then raise sqlstate 'PT400' using message = 'unknown kind'; end if;
  delete from private.tokens t where t.kind = new_key.kind;
  return json_build_object('key', private.issue(new_key.kind));
end $$;

create function public.list_keys(token text) returns json language plpgsql security definer set search_path = '' as $$
begin
  perform private.need(list_keys.token, 'session');
  return (select coalesce(json_agg(json_build_object('kind', t.kind, 'created_at', t.created_at, 'used_at', t.used_at) order by t.kind), '[]')
    from private.tokens t where t.kind <> 'session');
end $$;

create function public.revoke_key(token text, kind text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.need(revoke_key.token, 'session');
  delete from private.tokens t where t.kind = revoke_key.kind and t.kind <> 'session';
end $$;

revoke all on all tables in schema private from public, anon, authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;
revoke execute on all functions in schema public from public, authenticated;
grant execute on function
  public.awake(), public.needs_setup(), public.set_up(text, text), public.sign_in(text), public.sign_out(text),
  public.change_password(text, text, text), public.list_events(text), public.save_event(text, jsonb, uuid),
  public.delete_event(text, uuid), public.skip_event(text, uuid, date, jsonb),
  public.new_key(text, text), public.list_keys(text), public.revoke_key(text, text)
to anon;
