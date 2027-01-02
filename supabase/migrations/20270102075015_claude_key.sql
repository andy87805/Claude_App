-- claude：Claude 連接器用的金鑰，跟 widget 一樣只能讀，但各自一把，換一邊不影響另一邊
alter table private.tokens drop constraint tokens_kind_check;
alter table private.tokens add constraint tokens_kind_check check (kind in ('session', 'widget', 'siri', 'claude'));

create or replace function public.list_events(token text) returns json language plpgsql security definer set search_path = '' as $$
begin
  perform private.need(list_events.token, 'session', 'widget', 'claude');
  return (select coalesce(json_agg(private.show(e) order by e.start_date, e.start_time nulls first, e.id), '[]') from private.events e);
end $$;

create or replace function public.new_key(token text, kind text) returns json language plpgsql security definer set search_path = '' as $$
begin
  perform private.need(new_key.token, 'session');
  if new_key.kind is null or new_key.kind not in ('widget', 'siri', 'claude') then raise sqlstate 'PT400' using message = 'unknown kind'; end if;
  delete from private.tokens t where t.kind = new_key.kind;
  return json_build_object('key', private.issue(new_key.kind));
end $$;
