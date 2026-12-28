-- 行程預設沒有時間：前一晚的通知只寫自己填的，不再寫當天預設的 09:00
create or replace function private.push_tomorrow(p_now timestamptz) returns void
language plpgsql set search_path = '' as $$
declare
  r record;
  v_first public.stops;
  v_names text[];
  v_stays text[];
begin
  for r in
    select p.*, d.id as day_id, d.date - p.start_date + 1 as no, d.date
    from private.push_people p join public.days d on d.trip_id = p.trip_id
    where p.tomorrow and (p_now at time zone case when d.date = p.start_date then 'Asia/Taipei' else p.tz end) >= d.date - interval '4 hours'
      and (p_now at time zone case when d.date = p.start_date then 'Asia/Taipei' else p.tz end) < d.date - interval '3 hours'
  loop
    select array_agg(s.name order by s.rank, s.id) into v_names from public.stops s
    where s.day_id = r.day_id and not s.deleted and s.kind not in ('stay', 'memo', 'todo') and private.rides(s.flight, r.member_id);
    select array_agg(s.name order by s.rank, s.id) into v_stays from public.stops s
    where s.day_id = r.day_id and not s.deleted and s.kind = 'stay';
    if v_names is null and v_stays is null then continue; end if;

    select * into v_first from public.stops s
    where s.day_id = r.day_id and not s.deleted and s.kind not in ('stay', 'memo', 'todo') and private.rides(s.flight, r.member_id)
    order by s.rank, s.id limit 1;
    perform private.push_say(r.user_id, 'tomorrow:' || r.trip_id || '@' || r.date, p_now, 4 * 3600, r.trip_id,
      case when v_names is null then '明天入住' || v_stays[1]
        when v_first.kind = 'flight' then coalesce('明天 ' || private.clock_text(v_first.fixed_min) || ' 起飛', '明天要搭飛機')
        else coalesce('明天 ' || private.clock_text(v_first.fixed_min) || case when v_first.kind = 'ride' then ' 出發' else ' 開始' end, '明天的行程') end,
      '第 ' || r.no || ' 天' || coalesce('：' || array_to_string(v_names[1:4], '、'), '')
        || case when cardinality(v_names) > 4 then '，還有 ' || cardinality(v_names) - 4 || ' 個' else '' end
        || case when v_names is not null and v_stays is not null then '，入住' || v_stays[1] else '' end);
  end loop;
end $$;
