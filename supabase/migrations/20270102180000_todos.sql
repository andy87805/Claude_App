-- 提醒事項。編號和時間由手機產生，同一筆重送幾次結果都一樣
create table private.todos (
  id uuid primary key,
  title text not null check (length(btrim(title)) between 1 and 200),
  due_date date,
  due_time time check (due_time is null or due_date is not null),
  repeat text check (repeat is null or (repeat in ('day', 'week', 'month', 'year') and due_date is not null)),
  created_at timestamptz not null default now(),
  -- 一次的：什麼時候做完。重複的：上一次什麼時候做完，due_date 是下一次
  done_at timestamptz
);

create function private.show(t private.todos) returns json language sql stable set search_path = '' as $$
  select json_build_object('id', t.id, 'title', t.title, 'due_date', t.due_date, 'due_time', to_char(t.due_time, 'HH24:MI'), 'repeat', t.repeat, 'created_at', t.created_at, 'done_at', t.done_at)
$$;

create function public.list_todos(token text) returns json language plpgsql security definer set search_path = '' as $$
begin
  perform private.need(list_todos.token, 'session', 'claude');
  return (select coalesce(json_agg(private.show(t) order by t.created_at, t.id), '[]') from private.todos t
    where t.repeat is not null or t.done_at is null or t.done_at > now() - interval '30 days');
end $$;

-- 新增、修改、打勾、刪掉後復原都是這個
create function public.save_todo(token text, todo jsonb) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.need(save_todo.token, 'session');
  insert into private.todos (id, title, due_date, due_time, repeat, created_at, done_at)
    select x.id, btrim(x.title), x.due_date, x.due_time, x.repeat, coalesce(x.created_at, now()), x.done_at from jsonb_populate_record(null::private.todos, save_todo.todo) x
    on conflict (id) do update set title = excluded.title, due_date = excluded.due_date, due_time = excluded.due_time, repeat = excluded.repeat, done_at = excluded.done_at;
end $$;

-- 給 Claude 小工具：只能打勾和取消，重複的才會換日期
create function public.tick_todo(token text, todo_id uuid, due_date date, done_at timestamptz) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.need(tick_todo.token, 'claude');
  update private.todos t set done_at = tick_todo.done_at, due_date = case when t.repeat is null then t.due_date else coalesce(tick_todo.due_date, t.due_date) end where t.id = tick_todo.todo_id;
  if not found then raise sqlstate 'PT404' using message = 'todo not found'; end if;
end $$;

create function public.delete_todo(token text, todo_id uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.need(delete_todo.token, 'session');
  delete from private.todos t where t.id = delete_todo.todo_id;
end $$;

-- 有日期的也會提醒
create or replace function public.reminder_data(token text) returns json language plpgsql security definer set search_path = '' as $$
begin
  perform private.need(reminder_data.token, 'session', 'cron');
  return (select json_build_object('site', p.site, 'public_key', p.public_key, 'private_key', p.private_key,
      'devices', (select coalesce(json_agg(json_build_object('endpoint', d.endpoint, 'keys', json_build_object('p256dh', d.p256dh, 'auth', d.auth))), '[]') from private.devices d),
      'events', (select coalesce(json_agg(private.show(e)), '[]') from private.events e where e.remind is not null and e.deleted_at is null),
      'todos', (select coalesce(json_agg(private.show(t)), '[]') from private.todos t where t.due_date is not null and (t.repeat is not null or t.done_at is null)))
    from private.push p);
end $$;

create or replace function private.ping() returns void language plpgsql set search_path = '' as $$
begin
  perform net.http_post(url := p.site || '/api/remind', headers := jsonb_build_object('authorization', 'Bearer ' || p.secret, 'content-type', 'application/json'), timeout_milliseconds := 20000)
    from private.push p
    where p.site is not null and exists (select 1 from private.devices) and (
      exists (select 1 from private.events e where e.remind is not null and e.deleted_at is null)
      or exists (select 1 from private.todos t where t.due_date is not null and (t.repeat is not null or t.done_at is null)));
end $$;

revoke all on all tables in schema private from public, anon, authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;
revoke execute on function public.list_todos(text), public.save_todo(text, jsonb), public.tick_todo(text, uuid, date, timestamptz), public.delete_todo(text, uuid) from public, authenticated;
grant execute on function public.list_todos(text), public.save_todo(text, jsonb), public.tick_todo(text, uuid, date, timestamptz), public.delete_todo(text, uuid) to anon;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('todos', '37 19 * * *', 'delete from private.todos where repeat is null and done_at < now() - interval ''30 days''');
  end if;
end $$;
