-- 帳目分類、共用相簿、手機行事曆

-- 空的是 0018 之前記的，由前端從名稱推
alter table public.costs add column kind text check (kind in ('food', 'move', 'stay', 'fun', 'shop', 'other'));
-- 只收 Google 相簿和 iCloud 的分享連結
alter table public.trips add column album text check (album ~ '^https://(photos\.app\.goo\.gl|photos\.google\.com|(www\.|share\.)?icloud\.com)/[!-~]+$' and length(album) <= 400);

-- 和 0014 一樣，在原本的內容上換字；找不到要換的地方就停下來
create function private.patch_function(p_name regprocedure, p_from text, p_to text) returns void
language plpgsql set search_path = '' as $$
declare v text := pg_catalog.pg_get_functiondef(p_name);
begin
  if (length(v) - length(replace(v, p_from, ''))) / length(p_from) <> 1 then raise exception 'cannot patch %', p_name; end if;
  execute replace(v, p_from, p_to);
end $$;

select private.patch_function('private.cost_json(public.costs)', $$'memberId', c.member_id)$$, $$'memberId', c.member_id) || case when c.kind is null then '{}' else jsonb_build_object('kind', c.kind) end$$);
-- 舊版的 APP 改帳目時沒給分類：留著原本的
select private.patch_function('private.run_cost_op(uuid,jsonb)', $$  v.name := private.clean(p_op ->> 'name', 1, 40);$$, $$  v.name := private.clean(p_op ->> 'name', 1, 40);
  if p_op ? 'kind' then v.kind := p_op ->> 'kind'; end if;$$);
select private.patch_function('private.run_cost_op(uuid,jsonb)', 'payer, split, day, repay)', 'payer, split, day, repay, kind)');
select private.patch_function('private.run_cost_op(uuid,jsonb)', 'v.day, v.repay);', 'v.day, v.repay, v.kind);');
select private.patch_function('private.run_cost_op(uuid,jsonb)', 'repay = v.repay', 'repay = v.repay, kind = v.kind');

select private.patch_function('public.get_trip(uuid)', $$'country', coalesce(t.country, ''),$$, $$'country', coalesce(t.country, ''), 'album', coalesce(t.album, ''),$$);
select private.patch_function('private.restore_backup(date,uuid)', 'country = excluded.country,', 'country = excluded.country, album = excluded.album,');
select private.patch_function('private.edit_trip(uuid,jsonb)', $$'place', 'country']$$, $$'place', 'country', 'album']$$);
select private.patch_function('private.edit_trip(uuid,jsonb)', $$'place', coalesce(v.place, ''), 'country', coalesce(v.country, ''));$$, $$'place', coalesce(v.place, ''), 'country', coalesce(v.country, ''), 'album', coalesce(v.album, ''));$$);
select private.patch_function('private.edit_trip(uuid,jsonb)', $$'country', coalesce(v.country, '')), v_patch);$$, $$'country', coalesce(v.country, ''), 'album', coalesce(v.album, '')), v_patch);$$);
select private.patch_function('private.edit_trip(uuid,jsonb)', $$  if v_patch ? 'tz' then$$, $$  if v_patch ? 'album' then v.album := nullif(btrim(v_patch ->> 'album'), ''); end if;
  if v_patch ? 'tz' then$$);
select private.patch_function('private.edit_trip(uuid,jsonb)', 'country = v.country where', 'country = v.country, album = v.album where');

drop function private.patch_function(regprocedure, text, text);

-- 手機的行事曆沒辦法登入，所以每個人每趟旅程有一條猜不到的私人網址。
-- 被移除的客人、刪除的旅程就讀不到
create table private.calendar_links (
  token text primary key default replace(gen_random_uuid()::text, '-', ''),
  member_id uuid not null unique references public.members on delete cascade
);
alter table private.calendar_links enable row level security;
revoke all on private.calendar_links from public, anon, authenticated;

create function public.calendar_link(p_trip uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := private.require_member(p_trip);
  v text;
begin
  insert into private.calendar_links (member_id) values (v_me) on conflict (member_id) do nothing;
  select token into v from private.calendar_links where member_id = v_me;
  return v;
end $$;

-- 不含訂位代號和備註：行事曆會被別的服務讀到
create function public.calendar_feed(p_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('name', t.name, 'tz', t.tz, 'stops', (
    select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'kind', s.kind, 'date', d.date, 'fixedMin', s.fixed_min, 'stayMin', s.stay_min,
      'stay', case when s.kind = 'stay' then jsonb_build_object('nights', s.stay -> 'nights', 'outMin', s.stay -> 'outMin', 'alt', s.stay -> 'alt') end,
      'flight', case when s.flight is not null then jsonb_build_object('no', s.flight -> 'no', 'from', s.flight -> 'from', 'to', s.flight -> 'to') end)
      order by d.date, s.rank, s.id), '[]')
    from public.stops s join public.days d on d.id = s.day_id
    where s.trip_id = t.id and not s.deleted and s.kind in ('flight', 'ride', 'stay')
      -- 沒有要去的家人，看得到全部的航班
      and (s.flight is null or not m.going or coalesce(s.flight -> 'who', '[]') = '[]' or s.flight -> 'who' ? m.id::text)))
  from private.calendar_links k
  join public.members m on m.id = k.member_id and not m.removed
  join public.trips t on t.id = m.trip_id and t.deleted_at is null
  where k.token = p_token
$$;
revoke execute on function public.calendar_link(uuid) from public, anon;
grant execute on function public.calendar_link(uuid) to authenticated;
revoke execute on function public.calendar_feed(text) from public;
grant execute on function public.calendar_feed(text) to anon, authenticated;
