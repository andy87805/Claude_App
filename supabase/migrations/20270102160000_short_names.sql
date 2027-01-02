-- AI 取的短名稱，用行程名稱當鍵：改了名稱就不會用到舊的，同名的也只問一次
-- names 由長到短；空的是問過但回答不能用，不再問，照固定規則縮短
create table private.names (
  title text primary key,
  names text[] not null check (cardinality(names) <= 3 and length(array_to_string(names, '', '')) <= 40)
);

create function public.get_names(token text) returns json language plpgsql security definer set search_path = '' as $$
begin
  perform private.need(get_names.token, 'session', 'widget', 'claude');
  return (select coalesce(json_object_agg(n.title, n.names), '{}') from private.names n
    where exists (select 1 from private.events e where e.title = n.title and e.deleted_at is null));
end $$;

-- 只收真的有的行程，已經有的不蓋掉
create function public.save_names(token text, names jsonb) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.need(save_names.token, 'session', 'siri', 'claude');
  if jsonb_typeof(save_names.names) is distinct from 'object' or exists (
    select 1 from jsonb_each(save_names.names) n where jsonb_typeof(n.value) <> 'array' or jsonb_path_exists(n.value, '$[*] ? (@.type() != "string")')
  ) then raise sqlstate 'PT400' using message = 'bad names'; end if;
  insert into private.names (title, names)
    select n.key, array(select jsonb_array_elements_text(n.value)) from jsonb_each(save_names.names) n
    where exists (select 1 from private.events e where e.title = n.key)
    on conflict (title) do nothing;
end $$;

revoke all on all tables in schema private from public, anon, authenticated;
revoke execute on function public.get_names(text), public.save_names(text, jsonb) from public, authenticated;
grant execute on function public.get_names(text), public.save_names(text, jsonb) to anon;

-- 行程真的刪掉後，短名稱也一起刪
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('names', '32 19 * * *', 'delete from private.names n where not exists (select 1 from private.events e where e.title = n.title)');
  end if;
end $$;
