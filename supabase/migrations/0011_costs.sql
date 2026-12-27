-- 記帳分帳。設計見 docs/superpowers/specs/2026-12-28-money-offline-push-design.md

create table public.costs (
  id uuid primary key,
  trip_id uuid not null references public.trips on delete cascade,
  seq bigint generated always as identity,
  -- 誰記的
  member_id uuid not null references public.members on delete cascade,
  name text not null,
  amount numeric(12, 2) not null check (amount > 0),
  currency text not null check (currency in ('TWD', 'JPY', 'KRW', 'HKD', 'CNY', 'SGD', 'MYR', 'THB', 'VND', 'AUD', 'GBP', 'EUR', 'USD')),
  -- 1 單位等於幾元台幣，記的時候的匯率
  rate numeric not null check (rate > 0 and rate <= 1000),
  payer uuid not null references public.members on delete cascade,
  -- 平分給這些人
  split uuid[] not null check (cardinality(split) between 1 and 60),
  -- 空的是出發前
  day date,
  -- 還錢：payer 給 split 的那一個人，不算花費
  repay boolean not null default false,
  check (currency <> 'TWD' or rate = 1),
  check (not repay or (cardinality(split) = 1 and split[1] <> payer))
);
create index on public.costs (trip_id);
create index on public.costs (member_id);
create index on public.costs (payer);

-- 只經由 get_trip 讀、apply_op 改
alter table public.costs enable row level security;
revoke all on public.costs from anon, authenticated;

create function private.cost_json(c public.costs) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', c.id, 'name', c.name, 'amount', trim_scale(c.amount), 'currency', c.currency, 'rate', trim_scale(c.rate),
    'payer', c.payer, 'split', to_jsonb(c.split), 'date', c.day, 'repay', c.repay, 'memberId', c.member_id)
$$;

create function private.member_json(m public.members) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', m.id, 'name', coalesce(p.name, m.name), 'guest', m.person_id is null,
    'face', coalesce(m.person_id, m.id), 'seq', coalesce(p.seq, m.seq), 'avatarRev', coalesce(p.avatar_rev, a.rev, 0))
  from (select m.id) x
  left join public.people p on p.id = m.person_id
  left join public.member_avatars a on a.member_id = m.id
$$;

create function private.run_cost_op(p_trip uuid, p_op jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_type text := p_op ->> 't';
  v_me uuid := public.my_member(p_trip);
  v_id uuid;
  v public.costs;
begin
  v_id := (p_op ->> 'id')::uuid;
  if v_id is null or octet_length(p_op::text) > 5000 or v_type not in ('cost.add', 'cost.edit', 'cost.remove') then raise exception 'invalid_input'; end if;
  if v_type = 'cost.add' then
    if (select count(*) >= 1000 from public.costs where trip_id = p_trip) then raise exception 'invalid_input'; end if;
  else
    select * into v from public.costs where id = v_id and trip_id = p_trip;
    if not found then raise exception 'gone'; end if;
    if v.member_id <> v_me and not private.is_family(p_trip) then raise exception 'not_yours'; end if;
    if v_type = 'cost.remove' then
      delete from public.costs where id = v_id;
      return v.name;
    end if;
  end if;

  if jsonb_typeof(p_op -> 'amount') is distinct from 'number' or jsonb_typeof(p_op -> 'rate') is distinct from 'number'
    or jsonb_typeof(p_op -> 'split') is distinct from 'array' or jsonb_typeof(p_op -> 'repay') is distinct from 'boolean'
    or coalesce(jsonb_typeof(p_op -> 'date'), 'null') not in ('string', 'null') then raise exception 'invalid_input'; end if;
  v.name := private.clean(p_op ->> 'name', 1, 40);
  v.amount := (p_op ->> 'amount')::numeric;
  v.currency := p_op ->> 'currency';
  v.rate := (p_op ->> 'rate')::numeric;
  v.payer := (p_op ->> 'payer')::uuid;
  v.split := array(select x::uuid from jsonb_array_elements_text(p_op -> 'split') with ordinality s(x, n) order by n);
  v.day := (p_op ->> 'date')::date;
  v.repay := (p_op ->> 'repay')::boolean;
  -- 付的人和分的人都要是這趟的成員，而且不重複
  if (select count(*) from public.members where trip_id = p_trip and id = any (v.split)) <> cardinality(v.split)
    or not exists (select 1 from public.members where trip_id = p_trip and id = v.payer) then raise exception 'invalid_input'; end if;

  if v_type = 'cost.add' then
    insert into public.costs (id, trip_id, member_id, name, amount, currency, rate, payer, split, day, repay)
    values (v_id, p_trip, v_me, v.name, v.amount, v.currency, v.rate, v.payer, v.split, v.day, v.repay);
  else
    update public.costs set name = v.name, amount = v.amount, currency = v.currency, rate = v.rate, payer = v.payer, split = v.split, day = v.day, repay = v.repay
    where id = v_id;
  end if;
  return v.name;
exception
  when data_exception or integrity_constraint_violation then raise exception 'invalid_input';
end $$;

-- 照 0010 原樣，只多了 cost.*
create or replace function private.run_op(p_trip uuid, p_op jsonb, out label text, out before jsonb, out after jsonb)
language plpgsql security definer set search_path = '' as $$
declare
  v_at jsonb := p_op -> 'at';
  v_stop uuid;
begin
  if p_op ->> 't' = 'trip.update' then
    select * into label, before, after from private.edit_trip(p_trip, p_op);
    return;
  elsif p_op ->> 't' like 'wish.%' then
    label := private.run_wish_op(p_trip, p_op);
    return;
  elsif p_op ->> 't' like 'cost.%' then
    label := private.run_cost_op(p_trip, p_op);
    return;
  end if;
  select * into label, before, after from private.run_item_op(p_trip, p_op);
  if p_op ->> 't' = 'stop.add' then
    v_stop := (p_op #>> '{stop,id}')::uuid;
    if v_at is not null then
      if not private.good_at(v_at) then raise exception 'invalid_input'; end if;
      update public.stops set lat = (v_at ->> 'lat')::double precision, lon = (v_at ->> 'lon')::double precision, pinned = (v_at ->> 'pinned')::boolean
      where id = v_stop and trip_id = p_trip;
    end if;
    if p_op ? 'wish' then
      -- 兩個人同時排同一個，只有第一個成功
      update public.wishes w set stop_id = v_stop
      where w.id::text = p_op ->> 'wish' and w.trip_id = p_trip
        and not exists (select 1 from public.stops s where s.id = w.stop_id and not s.deleted);
      if not found then raise exception 'gone'; end if;
    end if;
  end if;
end $$;

-- 照 0010 原樣，只有最後一行多了帳目
create or replace function private.commit_op(p_trip uuid, p_id uuid, p_op jsonb, p_undo_of uuid) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := private.require_member(p_trip);
  v_rev bigint;
  v record;
  v_last public.changes;
begin
  if p_id is null or jsonb_typeof(p_op) is distinct from 'object' then raise exception 'invalid_input'; end if;
  perform 1 from public.trips where id = p_trip for update;
  select rev into v_rev from public.changes where id = p_id and trip_id = p_trip;
  if found then return v_rev; end if;
  if exists (select 1 from public.changes where id = p_id) then raise exception 'invalid_input'; end if;

  v := private.run_op(p_trip, p_op);
  v_rev := private.bump(p_trip);

  -- 打字會自動存很多次。同一個人 5 分鐘內接著改同一格文字，就合併成一筆，復原時回到打字前
  if p_undo_of is null and p_op ->> 't' in ('stop.update', 'day.update')
    and (select count(*) = 1 and bool_and(k in ('name', 'note', 'title', 'city')) from jsonb_object_keys(p_op -> 'patch') k)
  then
    select * into v_last from public.changes
    where trip_id = p_trip and not merged and op ->> 't' = p_op ->> 't' and op -> 'id' = p_op -> 'id'
      and after ?| array(select jsonb_object_keys(p_op -> 'patch'))
    order by rev desc limit 1;
    if v_last.member_id = v_me and not v_last.undone and v_last.undo_of is null
      and v_last.at > now() - interval '5 minutes' and v_last.after = v.before
    then
      update public.changes set merged = true where id = v_last.id;
      v.before := v_last.before;
      v.label := v_last.label;
    end if;
  end if;

  insert into public.changes (id, trip_id, rev, member_id, op, label, before, after, undo_of, merged)
  values (p_id, p_trip, v_rev, v_me, p_op, v.label, v.before, v.after, p_undo_of,
    -- 打包、想去清單、帳目不列在「最近修改」，只留著認出重送
    split_part(p_op ->> 't', '.', 1) in ('pack', 'wish', 'cost'));
  return v_rev;
end $$;

-- 照 0010 原樣，只加上 costs 和 others
create or replace function public.get_trip(p_trip uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_me uuid := private.require_member(p_trip);
  v_family boolean := private.is_family(p_trip);
begin
  return (
    select jsonb_build_object(
      'trip', jsonb_build_object('id', t.id, 'name', t.name, 'startDate', t.start_date,
        'endDate', t.end_date, 'tz', t.tz, 'rev', t.rev),
      'me', v_me,
      'days', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'date', d.date, 'title', d.title,
          'city', d.city, 'startMin', d.start_min, 'mode', d.mode) order by d.date), '[]')
        from public.days d where d.trip_id = t.id),
      'stops', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'dayId', s.day_id, 'rank', s.rank,
          'name', s.name, 'placeId', s.place_id, 'stayMin', s.stay_min, 'fixedMin', s.fixed_min,
          'sticker', s.sticker, 'note', s.note, 'stamped', s.stamped, 'kind', s.kind, 'stay', s.stay, 'flight', s.flight, 'photo', s.photo, 'deleted', s.deleted,
          'lat', s.lat, 'lon', s.lon, 'pinned', s.pinned) order by s.rank, s.id), '[]')
        from public.stops s where s.trip_id = t.id),
      'legs', (select coalesce(jsonb_agg(jsonb_build_object('fromStop', l.from_stop, 'toStop', l.to_stop,
          'mode', l.mode, 'minutes', l.minutes) order by l.from_stop, l.to_stop), '[]')
        from public.legs l where l.trip_id = t.id),
      'family', v_family,
      'members', private.trip_members(t.id, true),
      'away', case when v_family then private.trip_members(t.id, false) else '[]' end,
      'packs', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'memberId', p.member_id,
          'name', p.name, 'done', p.done) order by p.seq), '[]')
        from public.pack_items p
        join public.members m on m.id = p.member_id
        where p.trip_id = t.id and m.going and not m.removed),
      'wishes', (select coalesce(jsonb_agg(jsonb_build_object('id', w.id, 'name', w.name, 'memberId', w.member_id,
          'lat', w.lat, 'lon', w.lon, 'pinned', w.pinned, 'stopId', w.stop_id,
          'likes', (select coalesce(jsonb_agg(k.member_id order by k.at, k.member_id), '[]')
            from public.wish_likes k join public.members m on m.id = k.member_id
            where k.wish_id = w.id and not m.removed)) order by w.seq), '[]')
        from public.wishes w where w.trip_id = t.id),
      'costs', (select coalesce(jsonb_agg(private.cost_json(c) order by c.seq), '[]') from public.costs c where c.trip_id = t.id),
      -- 帳上有、名單上看不到的人：沒去的家人（給客人看），和已經移除的客人
      'others', (select coalesce(jsonb_agg(private.member_json(m) order by m.seq), '[]') from public.members m
        where m.trip_id = t.id and (m.removed or not (m.going or v_family))
          and exists (select 1 from public.costs c where c.trip_id = t.id and (c.payer = m.id or m.id = any (c.split)))),
      'changes', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'rev', c.rev,
          'memberId', c.member_id, 'memberName', c.name, 'at', c.at, 'op', c.op, 'label', c.label,
          'sameDay', coalesce(c.before -> 'dayId' = c.after -> 'dayId', false), 'undone', c.undone, 'undoOf', c.undo_of) order by c.rev desc), '[]')
        from (
          select ch.*, coalesce(q.name, m.name) as name
          from public.changes ch
          join public.members m on m.id = ch.member_id
          left join public.people q on q.id = m.person_id
          where ch.trip_id = t.id and not ch.merged
          order by ch.rev desc limit 50
        ) c)
    )
    from public.trips t where t.id = p_trip
  );
end $$;

-- 照 0010 原樣，只加上帳目
create or replace function private.save_backups() returns void
language sql volatile set search_path = '' as $$
  insert into private.backups (day, kind, id, data)
  select (now() at time zone 'Asia/Taipei')::date, 'trip', t.id, jsonb_build_object(
    'trip', to_jsonb(t),
    'members', (select coalesce(jsonb_agg(x), '[]') from public.members x where x.trip_id = t.id),
    'faces', (select coalesce(jsonb_agg(x), '[]') from public.member_avatars x where x.trip_id = t.id),
    'invites', (select coalesce(jsonb_agg(x), '[]') from public.invites x where x.trip_id = t.id),
    'days', (select coalesce(jsonb_agg(x), '[]') from public.days x where x.trip_id = t.id),
    'stops', (select coalesce(jsonb_agg(x), '[]') from public.stops x where x.trip_id = t.id),
    'legs', (select coalesce(jsonb_agg(x), '[]') from public.legs x where x.trip_id = t.id),
    'packs', (select coalesce(jsonb_agg(x), '[]') from public.pack_items x where x.trip_id = t.id),
    'wishes', (select coalesce(jsonb_agg(x), '[]') from public.wishes x where x.trip_id = t.id),
    'costs', (select coalesce(jsonb_agg(x), '[]') from public.costs x where x.trip_id = t.id),
    'likes', (select coalesce(jsonb_agg(x), '[]') from public.wish_likes x join public.wishes w on w.id = x.wish_id where w.trip_id = t.id))
  from public.trips t
  union all
  -- 家人的名字和大頭貼。密碼不備份
  select (now() at time zone 'Asia/Taipei')::date, 'family', p.family_id, jsonb_build_object('people', jsonb_agg(to_jsonb(p) order by p.seq))
  from public.people p group by p.family_id
  on conflict (day, kind, id) do update set data = excluded.data
$$;

create or replace function private.restore_backup(p_day date, p_trip uuid) returns void
language plpgsql set search_path = '' as $$
declare v jsonb;
begin
  select data into v from private.backups where day = p_day and kind = 'trip' and id = p_trip;
  if not found then raise exception 'no_backup'; end if;

  insert into public.trips select * from jsonb_populate_record(null::public.trips, v -> 'trip')
  on conflict (id) do update set name = excluded.name, start_date = excluded.start_date, end_date = excluded.end_date, tz = excluded.tz, deleted_at = excluded.deleted_at;
  insert into public.members overriding system value select * from jsonb_populate_recordset(null::public.members, v -> 'members')
  on conflict (id) do update set name = excluded.name, removed = excluded.removed, going = excluded.going;
  insert into public.member_avatars select * from jsonb_populate_recordset(null::public.member_avatars, v -> 'faces') on conflict do nothing;
  insert into public.invites select * from jsonb_populate_recordset(null::public.invites, v -> 'invites') on conflict do nothing;

  delete from public.wishes where trip_id = p_trip;
  delete from public.pack_items p using jsonb_array_elements(v -> 'members') m where p.trip_id = p_trip and p.member_id::text = m ->> 'id';
  delete from public.days where trip_id = p_trip; -- 地點和路段會一起刪除
  insert into public.days overriding system value select * from jsonb_populate_recordset(null::public.days, v -> 'days');
  insert into public.stops overriding system value select * from jsonb_populate_recordset(null::public.stops, v -> 'stops');
  insert into public.legs overriding system value select * from jsonb_populate_recordset(null::public.legs, v -> 'legs');
  insert into public.pack_items overriding system value select * from jsonb_populate_recordset(null::public.pack_items, v -> 'packs');
  insert into public.wishes overriding system value select * from jsonb_populate_recordset(null::public.wishes, v -> 'wishes');
  insert into public.wish_likes select * from jsonb_populate_recordset(null::public.wish_likes, v -> 'likes');
  if v ? 'costs' then -- 0011 之前的備份沒有帳目
    delete from public.costs where trip_id = p_trip;
    insert into public.costs overriding system value select * from jsonb_populate_recordset(null::public.costs, v -> 'costs');
  end if;
  perform private.bump(p_trip);
end $$;

revoke execute on function private.cost_json(public.costs), private.member_json(public.members), private.run_cost_op(uuid, jsonb) from public, anon, authenticated;
