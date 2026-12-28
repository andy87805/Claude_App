-- 國定假日也照假日的不吵時間。只記和星期幾不一樣的日子：放假的平日（off）、要補班的星期六日（not off）
create table private.holidays (date date primary key, off boolean not null);
revoke all on private.holidays from public, anon, authenticated;

-- 2027 年，人事行政總處公布的辦公日曆。之後的由下面每個月自己抓
insert into private.holidays select d::date, true from unnest(array['2027-01-01', '2027-02-04', '2027-02-05', '2027-02-08', '2027-02-09', '2027-02-10', '2027-03-01', '2027-04-05', '2027-04-06',
  '2027-04-30', '2027-06-09', '2027-09-15', '2027-09-28', '2027-10-11', '2027-10-25', '2027-12-24', '2027-12-31']) d;

create function private.is_day_off(p_day date) returns boolean
language sql stable set search_path = '' as $$
  select coalesce((select off from private.holidays where date = p_day), extract(isodow from p_day) >= 6)
$$;

-- 開始看那天晚上是平日還假日，結束看隔天早上：放假前一晚照平日開始，放假那天早上照假日結束
create or replace function private.is_quiet(p_local timestamp, p_quiet integer[]) returns boolean
language sql stable set search_path = '' as $$
  select p_quiet <> '{}' and exists (
    select 1 from (values (p_local::date - 1), (p_local::date)) n(night),
      lateral (select p_quiet[case when private.is_day_off(night) then 3 else 1 end] as h0, p_quiet[case when private.is_day_off(night + 1) then 4 else 2 end] as h1) q
    where p_local >= night + make_interval(hours => h0 + case when h0 < 12 then 24 else 0 end) and p_local < night + make_interval(hours => 24 + h1)
  )
$$;

-- 收一整年的日曆：[{date: '20270101', isHoliday: true}, …]，一天一列。不完整或不合理就不動，留著原本的
create function private.take_holidays(p_rows jsonb) returns boolean
language plpgsql set search_path = '' as $$
declare v_year integer;
begin
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) not between 365 and 366
    or exists (select 1 from jsonb_array_elements(p_rows) r where (r ->> 'date') !~ '^20\d{6}$' or (r ->> 'date') is null or jsonb_typeof(r -> 'isHoliday') is distinct from 'boolean')
  then return false; end if;
  v_year := left(p_rows -> 0 ->> 'date', 4)::integer;
  -- 每一天剛好一列；放假的平日通常十幾天
  if (select count(*) from generate_series(make_date(v_year, 1, 1), make_date(v_year, 12, 31), '1 day') d
      where to_char(d, 'YYYYMMDD') in (select r ->> 'date' from jsonb_array_elements(p_rows) r)) <> jsonb_array_length(p_rows)
    or jsonb_array_length(p_rows) <> make_date(v_year + 1, 1, 1) - make_date(v_year, 1, 1)
    or (select count(*) from jsonb_array_elements(p_rows) r where (r -> 'isHoliday')::boolean and extract(isodow from (r ->> 'date')::date) < 6) not between 5 and 40
  then return false; end if;

  delete from private.holidays where date between make_date(v_year, 1, 1) and make_date(v_year, 12, 31);
  insert into private.holidays
    select (r ->> 'date')::date, (r -> 'isHoliday')::boolean from jsonb_array_elements(p_rows) r
    where (r -> 'isHoliday')::boolean <> (extract(isodow from (r ->> 'date')::date) >= 6);
  return true;
end $$;

-- 每個月抓今年和明年的（明年的通常六月公布，還沒公布會是 404）。pg_net 是先送出、之後才有結果，所以隔十分鐘再收
create table private.holiday_requests (id bigint primary key);
revoke all on private.holiday_requests from public, anon, authenticated;

create function private.ask_holidays() returns void
language sql set search_path = '' as $$
  delete from private.holiday_requests;
  insert into private.holiday_requests
    select net.http_get('https://cdn.jsdelivr.net/gh/ruyut/TaiwanCalendar/data/' || y || '.json', timeout_milliseconds := 20000)
    from generate_series(extract(year from now())::integer, extract(year from now())::integer + 1) y;
$$;

create function private.read_holidays() returns integer
language plpgsql set search_path = '' as $$
declare
  r record;
  v_taken integer := 0;
begin
  for r in select a.content from net._http_response a join private.holiday_requests q using (id) where a.status_code = 200 loop
    if r.content is json array and private.take_holidays(r.content::jsonb) then v_taken := v_taken + 1; end if;
  end loop;
  delete from private.holiday_requests;
  return v_taken;
end $$;

revoke execute on function private.is_day_off(date), private.is_quiet(timestamp, integer[]), private.take_holidays(jsonb), private.ask_holidays(), private.read_holidays() from public, anon, authenticated;

select cron.schedule('family-trip-holidays-ask', '20 18 2 * *', 'select private.ask_holidays()');
select cron.schedule('family-trip-holidays-read', '30 18 2 * *', 'select private.read_holidays()');
