-- 旅程、成員、行程的資料表。寫入只能透過函式；讀取由 RLS 限制為該旅程的成員。

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table public.trips (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  start_date date not null,
  end_date date not null,
  tz text not null,
  rev bigint not null default 1,
  created_at timestamptz not null default now()
);

create table public.invites (
  code_hash text primary key,
  trip_id uuid not null references public.trips on delete cascade,
  active boolean not null default true
);
create index on public.invites (trip_id);

create table public.trip_recovery (
  trip_id uuid primary key references public.trips on delete cascade,
  code_hash text not null
);

create table public.members (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips on delete cascade,
  seq bigint generated always as identity,
  name text not null,
  is_owner boolean not null default false,
  removed boolean not null default false
);
create index on public.members (trip_id);

-- 一個人可以有好幾支手機；同一支手機在一趟旅程裡只能是一個人
create table public.member_sessions (
  user_id uuid not null references auth.users on delete cascade,
  trip_id uuid not null references public.trips on delete cascade,
  member_id uuid not null references public.members on delete cascade,
  primary key (user_id, trip_id)
);
create index on public.member_sessions (member_id);
create index on public.member_sessions (trip_id);

create table public.member_avatars (
  member_id uuid primary key references public.members on delete cascade,
  trip_id uuid not null references public.trips on delete cascade,
  data text not null,
  rev bigint not null default 1
);
create index on public.member_avatars (trip_id);

create table public.days (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips on delete cascade,
  date date not null,
  title text not null default '',
  city text not null default '',
  start_min integer not null default 540 check (start_min between 0 and 1439),
  mode text not null default 'drive' check (mode in ('drive', 'transit', 'walk')),
  unique (trip_id, date)
);

create table public.stops (
  id uuid primary key,
  trip_id uuid not null references public.trips on delete cascade,
  day_id uuid not null references public.days on delete cascade,
  rank text collate "C" not null,
  name text not null,
  place_id text,
  stay_min integer not null check (stay_min between 0 and 1440),
  fixed_min integer check (fixed_min between 0 and 1439),
  sticker text not null,
  note text not null default '',
  deleted boolean not null default false
);
create index on public.stops (trip_id);
create index on public.stops (day_id);

create table public.legs (
  from_stop uuid not null references public.stops on delete cascade,
  to_stop uuid not null references public.stops on delete cascade,
  trip_id uuid not null references public.trips on delete cascade,
  mode text not null check (mode in ('drive', 'transit', 'walk')),
  minutes integer check (minutes between 0 and 1440),
  primary key (from_stop, to_stop)
);
create index on public.legs (trip_id);
create index on public.legs (to_stop);

create table public.changes (
  id uuid primary key,
  trip_id uuid not null references public.trips on delete cascade,
  rev bigint not null,
  member_id uuid not null references public.members on delete cascade,
  at timestamptz not null default now(),
  op jsonb not null,
  label text not null default '',
  before jsonb,
  after jsonb,
  undone boolean not null default false,
  -- 連續打字時，較早的幾筆併進最新那筆。資料列留著，重送時才認得出來
  merged boolean not null default false,
  undo_of uuid references public.changes on delete cascade
);
create index on public.changes (trip_id, rev desc);
create index on public.changes (member_id);
create index on public.changes (undo_of);

-- 目前登入的人在這趟旅程是哪位成員；不是成員則為 null
create function public.my_member(p_trip uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select s.member_id
  from public.member_sessions s
  where s.user_id = (select auth.uid()) and s.trip_id = p_trip
$$;

create function private.require_member(p_trip uuid) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare v uuid := public.my_member(p_trip);
begin
  if v is null then raise exception 'not_member'; end if;
  return v;
end $$;

-- 去掉前後空白，並檢查長度
create function private.clean(p text, p_min integer, p_max integer) returns text
language plpgsql immutable set search_path = '' as $$
declare v text := regexp_replace(coalesce(p, ''), '^\s+|\s+$', '', 'g');
begin
  if char_length(v) not between p_min and p_max then raise exception 'invalid_input'; end if;
  return v;
end $$;

create function private.hash(p text) returns text
language sql immutable set search_path = '' as $$
  select encode(sha256(convert_to(p, 'UTF8')), 'hex')
$$;

create function private.new_code() returns text
language sql volatile set search_path = '' as $$
  select encode(sha256(uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid())), 'hex')
$$;

create function public.create_trip(
  p_name text, p_start date, p_end date, p_tz text, p_my_name text, p_others text[]
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_trip uuid;
  v_me uuid;
  v_other text;
  v_invite text := substr(private.new_code(), 1, 32);
  v_recovery text := upper(substr(private.new_code(), 1, 16));
begin
  if auth.uid() is null then raise exception 'not_member'; end if;
  if p_start is null or p_end is null or p_end < p_start or p_end - p_start > 29 then
    raise exception 'invalid_input';
  end if;
  if cardinality(coalesce(p_others, '{}')) > 9 then raise exception 'trip_full'; end if;
  if p_tz is null or not exists (select 1 from pg_catalog.pg_timezone_names where name = p_tz) then
    raise exception 'invalid_input';
  end if;

  insert into public.trips (name, start_date, end_date, tz)
  values (private.clean(p_name, 1, 40), p_start, p_end, p_tz)
  returning id into v_trip;

  insert into public.days (trip_id, date)
  select v_trip, p_start + i from generate_series(0, p_end - p_start) i;

  insert into public.members (trip_id, name, is_owner)
  values (v_trip, private.clean(p_my_name, 1, 40), true)
  returning id into v_me;

  foreach v_other in array coalesce(p_others, '{}') loop
    insert into public.members (trip_id, name) values (v_trip, private.clean(v_other, 1, 40));
  end loop;

  insert into public.member_sessions (user_id, trip_id, member_id) values (auth.uid(), v_trip, v_me);
  insert into public.invites (trip_id, code_hash) values (v_trip, private.hash(v_invite));
  insert into public.trip_recovery (trip_id, code_hash) values (v_trip, private.hash(v_recovery));

  return jsonb_build_object(
    'tripId', v_trip,
    'inviteCode', v_invite,
    'recoveryCode', regexp_replace(v_recovery, '(.{4})(.{4})(.{4})(.{4})', '\1-\2-\3-\4')
  );
end $$;

create function public.my_trips() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', t.id, 'name', t.name, 'startDate', t.start_date, 'endDate', t.end_date
  ) order by t.start_date, t.created_at), '[]')
  from public.trips t
  join public.member_sessions s on s.trip_id = t.id
  where s.user_id = (select auth.uid())
$$;

create function public.get_trip(p_trip uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_me uuid := private.require_member(p_trip);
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
          'sticker', s.sticker, 'note', s.note, 'deleted', s.deleted) order by s.rank, s.id), '[]')
        from public.stops s where s.trip_id = t.id),
      'legs', (select coalesce(jsonb_agg(jsonb_build_object('fromStop', l.from_stop, 'toStop', l.to_stop,
          'mode', l.mode, 'minutes', l.minutes) order by l.from_stop, l.to_stop), '[]')
        from public.legs l where l.trip_id = t.id),
      'members', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name,
          'isOwner', m.is_owner,
          'joined', exists (select 1 from public.member_sessions x where x.member_id = m.id),
          'avatarRev', coalesce(a.rev, 0)) order by m.seq), '[]')
        from public.members m
        left join public.member_avatars a on a.member_id = m.id
        where m.trip_id = t.id and not m.removed),
      'changes', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'rev', c.rev,
          'memberId', c.member_id, 'memberName', c.name, 'at', c.at, 'op', c.op, 'label', c.label,
          'sameDay', coalesce(c.before -> 'dayId' = c.after -> 'dayId', false), 'undone', c.undone, 'undoOf', c.undo_of) order by c.rev desc), '[]')
        from (
          select ch.*, m.name
          from public.changes ch
          join public.members m on m.id = ch.member_id
          where ch.trip_id = t.id and not ch.merged
          order by ch.rev desc limit 50
        ) c)
    )
    from public.trips t where t.id = p_trip
  );
end $$;

-- 權限：前端只能讀，寫入一律走函式
do $$
declare t text;
begin
  foreach t in array array['trips', 'invites', 'trip_recovery', 'members', 'member_sessions',
    'member_avatars', 'days', 'stops', 'legs', 'changes'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
  foreach t in array array['members', 'member_avatars', 'days', 'stops', 'legs', 'changes'] loop
    execute format('grant select on public.%I to authenticated', t);
    execute format('create policy "成員可讀" on public.%I for select to authenticated
      using (public.my_member(trip_id) is not null)', t);
  end loop;
end $$;

grant select on public.trips to authenticated;
create policy "成員可讀" on public.trips for select to authenticated using (public.my_member(id) is not null);

revoke execute on all functions in schema public, private from public, anon, authenticated;
grant execute on function
  public.my_member(uuid),
  public.create_trip(text, date, date, text, text, text[]),
  public.my_trips(),
  public.get_trip(uuid)
to authenticated;
