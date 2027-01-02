import { dueReminders, expand, layoutWeek, linesNeeded, moveSeries, nextUp, repeatLabel, search, type CalEvent, type Draft } from '@/lib/events'

const ev = (o: Partial<CalEvent>): CalEvent => ({
  id: 'a', title: '測試', start_date: '2027-01-04', end_date: '2027-01-04', start_time: null, end_time: null,
  category: 'other', note: '', repeat: null, repeat_every: 1, repeat_days: null, repeat_until: null, remind: null, mark: null, since: null, skips: [], ...o,
})
const days = (e: CalEvent, from: string, to: string) => expand([e], from, to).map((o) => o.start)

describe('重複', () => {
  test('單次行程只在範圍內出現，跨進範圍的也算', () => {
    const trip = ev({ start_date: '2027-01-02', end_date: '2027-01-05' })
    expect(days(trip, '2027-01-04', '2027-01-10')).toEqual(['2027-01-02'])
    expect(days(trip, '2027-01-06', '2027-01-10')).toEqual([])
  })
  test('每天、每週', () => {
    expect(days(ev({ repeat: 'day' }), '2027-01-01', '2027-01-06')).toEqual(['2027-01-04', '2027-01-05', '2027-01-06'])
    expect(days(ev({ repeat: 'week' }), '2027-02-01', '2027-02-14')).toEqual(['2027-02-01', '2027-02-08'])
  })
  test('每月 31 號，沒有 31 號的月份跳過', () => {
    expect(days(ev({ start_date: '2027-01-31', end_date: '2027-01-31', repeat: 'month' }), '2027-01-01', '2027-05-31')).toEqual(['2027-01-31', '2027-03-31', '2027-05-31'])
  })
  test('每年 2/29 只在閏年出現', () => {
    expect(days(ev({ start_date: '2028-02-29', end_date: '2028-02-29', repeat: 'year' }), '2028-01-01', '2032-12-31')).toEqual(['2028-02-29', '2032-02-29'])
  })
  test('到期日之後不再出現，刪掉的那次也不出現', () => {
    expect(days(ev({ repeat: 'week', repeat_until: '2027-01-18', skips: ['2027-01-11'] }), '2027-01-01', '2027-02-28')).toEqual(['2027-01-04', '2027-01-18'])
  })
  test('重複的跨日行程，從上個範圍延伸進來的也算', () => {
    const o = expand([ev({ start_date: '2027-01-09', end_date: '2027-01-11', repeat: 'week' })], '2027-01-17', '2027-01-23')
    expect(o.map((x) => [x.start, x.end])).toEqual([['2027-01-16', '2027-01-18'], ['2027-01-23', '2027-01-25']])
  })
  test('同一天：全天在前，其餘照時間', () => {
    const o = expand([ev({ id: 'b', start_time: '15:00' }), ev({ id: 'c', start_time: '09:30' }), ev({ id: 'd' })], '2027-01-04', '2027-01-04')
    expect(o.map((x) => x.event.id)).toEqual(['d', 'c', 'b'])
  })
})

describe('每週好幾天、每兩週', () => {
  const mwf = ev({ repeat: 'week', repeat_days: [1, 3, 5] }) // 2027-01-04 是週一
  test('每週一、三、五', () => {
    expect(days(mwf, '2027-01-01', '2027-01-12')).toEqual(['2027-01-04', '2027-01-06', '2027-01-08', '2027-01-11'])
  })
  test('從範圍中間開始也對，第一天以前的不算', () => {
    const late = ev({ start_date: '2027-01-06', end_date: '2027-01-06', repeat: 'week', repeat_days: [1, 3, 5] })
    expect(days(late, '2027-01-03', '2027-01-11')).toEqual(['2027-01-06', '2027-01-08', '2027-01-11'])
    expect(days(mwf, '2027-03-02', '2027-03-06')).toEqual(['2027-03-03', '2027-03-05'])
  })
  test('每兩週：中間那週沒有', () => {
    const e = ev({ repeat: 'week', repeat_every: 2, repeat_days: [1, 3] })
    expect(days(e, '2027-01-01', '2027-02-05')).toEqual(['2027-01-04', '2027-01-06', '2027-01-18', '2027-01-20', '2027-02-01', '2027-02-03'])
    expect(days(e, '2027-01-12', '2027-01-16')).toEqual([])
  })
  test('到期日和刪掉的那次也算進去', () => {
    expect(days({ ...mwf, repeat_until: '2027-01-11', skips: ['2027-01-06'] }, '2027-01-01', '2027-02-01')).toEqual(['2027-01-04', '2027-01-08', '2027-01-11'])
  })
  test('手機裡存的舊資料沒有新欄位，照原本的每週算', () => {
    const { repeat_every: _e, repeat_days: _d, remind: _r, ...old } = ev({ repeat: 'week' })
    expect(days(old as CalEvent, '2027-01-01', '2027-01-12')).toEqual(['2027-01-04', '2027-01-11'])
  })
  test('跨日的行程，從前一週延伸進來的也算', () => {
    const trip = ev({ start_date: '2027-01-08', end_date: '2027-01-10', repeat: 'week', repeat_days: [5] })
    expect(days(trip, '2027-01-17', '2027-01-18')).toEqual(['2027-01-15'])
  })
  test.each([
    [{ repeat: 'day' }, '每天'], [{ repeat: 'week' }, '每週一'], [{ repeat: 'week', repeat_days: [1, 3, 5] }, '每週一、三、五'],
    [{ repeat: 'week', repeat_every: 2, repeat_days: [3] }, '每兩週的週三'], [{ repeat: 'week', repeat_days: [0, 6] }, '每週六、日'],
    [{ repeat: 'month' }, '每月4號'], [{ repeat: 'year' }, '每年1月4日'],
  ] as [Partial<CalEvent>, string][])('說明 %o', (o, text) => expect(repeatLabel(ev(o))).toBe(text))
})

describe('改整個系列', () => {
  const to = (e: CalEvent, o: Partial<Draft>): Draft => { const { id: _i, skips: _s, ...d } = e; return { ...d, ...o } }
  const weekly = ev({ repeat: 'week', skips: ['2027-01-11'] })
  test('沒換日期就不動第一天和刪掉的那幾次', () => {
    expect(moveSeries(weekly, '2027-01-18', to(weekly, { title: '新', start_date: '2027-01-18', end_date: '2027-01-18' })))
      .toMatchObject({ title: '新', start_date: '2027-01-04', end_date: '2027-01-04', skips: ['2027-01-11'] })
  })
  test('週一改週二，整個系列一起移', () => {
    expect(moveSeries(weekly, '2027-01-18', to(weekly, { start_date: '2027-01-19', end_date: '2027-01-19', repeat_days: [2] })))
      .toMatchObject({ start_date: '2027-01-05', skips: ['2027-01-12'] })
  })
  test('一三五裡的週三改週四，只移週三', () => {
    const e = ev({ repeat: 'week', repeat_days: [1, 3, 5], skips: ['2027-01-06', '2027-01-08'] })
    expect(moveSeries(e, '2027-01-13', to(e, { start_date: '2027-01-14', end_date: '2027-01-14', repeat_days: [1, 4, 5] })))
      .toMatchObject({ start_date: '2027-01-04', skips: ['2027-01-07', '2027-01-08'] })
  })
  test('拿掉第一天那個星期幾，就從下一個符合的日子開始', () => {
    const e = ev({ repeat: 'week', repeat_days: [1, 3] })
    expect(moveSeries(e, '2027-01-04', to(e, { repeat_days: [3] }))).toMatchObject({ start_date: '2027-01-06', end_date: '2027-01-06' })
  })
  test('跨日的長度不變', () => {
    const e = ev({ end_date: '2027-01-05', repeat: 'week' })
    expect(moveSeries(e, '2027-01-11', to(e, { start_date: '2027-01-11', end_date: '2027-01-13' }))).toMatchObject({ start_date: '2027-01-04', end_date: '2027-01-06' })
  })
  test('改成不重複時，留下正在看的那一次', () => {
    expect(moveSeries(weekly, '2027-01-18', to(weekly, { start_date: '2027-01-18', end_date: '2027-01-18', repeat: null, repeat_days: null })))
      .toMatchObject({ start_date: '2027-01-18', skips: [] })
  })
})

describe('提醒', () => {
  const due = (e: Partial<CalEvent>, date: string, time: string) => dueReminders([ev(e)], { date, time }).map((r) => [r.at, r.body])
  const dentist = { title: '看牙醫', start_time: '15:00', remind: 30 }
  test('時間到才提醒，晚到幾分鐘也補上，太久就不補', () => {
    expect(due(dentist, '2027-01-04', '14:29')).toEqual([])
    expect(due(dentist, '2027-01-04', '14:30')).toEqual([['2027-01-04 14:30', '今天 15:00']])
    expect(due(dentist, '2027-01-04', '14:39')).toHaveLength(1)
    expect(due(dentist, '2027-01-04', '14:40')).toEqual([])
  })
  test('一天前、半夜開始的，前一天就提醒', () => {
    expect(due({ ...dentist, remind: 1440 }, '2027-01-03', '15:00')).toEqual([['2027-01-03 15:00', '明天 15:00']])
    expect(due({ start_time: '00:10', end_time: '01:00', remind: 30 }, '2027-01-03', '23:41')).toEqual([['2027-01-03 23:40', '明天 00:10–01:00']])
  })
  test('全天的：當天早上 9 點，或前一天晚上 8 點', () => {
    expect(due({ remind: -540 }, '2027-01-04', '09:00')).toEqual([['2027-01-04 09:00', '今天，全天']])
    expect(due({ remind: 240 }, '2027-01-03', '20:00')).toEqual([['2027-01-03 20:00', '明天，全天']])
  })
  test('重複的每一次都提醒，刪掉的那次不提醒，沒設的不提醒', () => {
    const weekly = { ...dentist, repeat: 'week' as const, skips: ['2027-01-11'] }
    expect(due(weekly, '2027-01-18', '14:30')).toHaveLength(1)
    expect(due(weekly, '2027-01-11', '14:30')).toEqual([])
    expect(due({ start_time: '15:00' }, '2027-01-04', '15:00')).toEqual([])
  })
})

describe('搜尋', () => {
  const now = { date: '2027-01-10', time: '12:00' }
  const list = [
    ev({ id: 'old', title: '看牙醫', start_date: '2026-11-03', end_date: '2026-11-03' }), ev({ id: 'older', title: '牙醫回診', start_date: '2026-05-03', end_date: '2026-05-03' }),
    ev({ id: 'new', title: '看牙醫', start_date: '2027-02-01', end_date: '2027-02-01' }), ev({ id: 'note', title: '買東西', note: '牙醫推薦的 Floss', start_date: '2027-01-20', end_date: '2027-01-20' }),
    ev({ id: 'week', title: '部門週會', repeat: 'week' }),
  ]
  const ids = (q: string) => { const r = search(list, q, now); return [r.ahead.map((o) => o.event.id), r.before.map((o) => o.event.id)] }
  test('名稱和備註都找，接下來的由近到遠，以前的由近到遠', () => {
    expect(ids('牙醫')).toEqual([['note', 'new'], ['old', 'older']])
  })
  test('不分大小寫，多個詞都要有', () => {
    expect(ids('floss')).toEqual([['note'], []])
    expect(ids('牙醫 推薦')).toEqual([['note'], []])
    expect(ids('  ')).toEqual([[], []])
  })
  test('重複的行程只列下一次和上一次', () => {
    const r = search(list, '週會', now)
    expect([r.ahead.map((o) => o.start), r.before.map((o) => o.start)]).toEqual([['2027-01-11'], ['2027-01-04']])
  })
})

describe('一週的排版', () => {
  const week = '2027-01-10'
  const lay = (list: CalEvent[], max = 3) => layoutWeek(expand(list, week, '2027-01-16'), week, max)
  test('跨日行程連成一條，單日行程排在它下面', () => {
    const { bars } = lay([ev({ id: 'one', title: '特休', start_date: '2027-01-15', end_date: '2027-01-15' }), ev({ id: 'trip', start_date: '2027-01-14', end_date: '2027-01-16' })])
    expect(bars.map((b) => [b.occ.event.id, b.col, b.span, b.lane])).toEqual([['trip', 4, 3, 0], ['one', 5, 1, 1]])
  })
  test('跨到下一週的行程在週末切開', () => {
    const { bars } = lay([ev({ start_date: '2027-01-08', end_date: '2027-01-20' })])
    expect(bars.map((b) => [b.col, b.span])).toEqual([[0, 7]])
  })
  test('放不下的算進每天的「+n」', () => {
    const list = ['a', 'b', 'c', 'd'].map((id) => ev({ id, start_date: '2027-01-12', end_date: '2027-01-12' }))
    const { bars, more } = lay(list, 2)
    expect(bars).toHaveLength(2)
    expect(more).toEqual([0, 0, 2, 0, 0, 0, 0])
  })
  test('上面的空位會補進去', () => {
    const { bars } = lay([ev({ id: 'x', start_date: '2027-01-10', end_date: '2027-01-11' }), ev({ id: 'y', start_date: '2027-01-13', end_date: '2027-01-13' })])
    expect(bars.map((b) => b.lane)).toEqual([0, 0])
  })
})

describe('名稱長的多佔幾行', () => {
  const week = '2027-01-10'
  const one = (id: string, day: string, title = id) => ev({ id, title, start_date: day, end_date: day })
  const want = (o: { event: CalEvent }) => o.event.title.length
  const rows = (list: CalEvent[], max: number) => layoutWeek(expand(list, week, '2027-01-16'), week, max, (o) => Array.from({ length: want(o) }, (_, i) => i + 1))
  test('有空位就給需要的行數，下面的行程往下移', () => {
    const { bars, more } = rows([one('a', '2027-01-12', '三個字'), one('b', '2027-01-12', '短')], 5)
    expect(bars.map((b) => [b.occ.event.id, b.lane, b.rows])).toEqual([['a', 0, 3], ['b', 3, 1]])
    expect(more).toEqual([0, 0, 0, 0, 0, 0, 0])
  })
  test('空位不夠時輪流分，不會擠掉別的行程', () => {
    const { bars } = rows([one('a', '2027-01-12', '很長的名稱'), one('b', '2027-01-12', '也很長的名稱')], 4)
    expect(bars.map((b) => b.rows)).toEqual([2, 2])
    const full = rows(['a', 'b', 'c'].map((id) => one(id, '2027-01-12', `很長的名稱${id}`)), 3)
    expect(full.bars.map((b) => b.rows)).toEqual([1, 1, 1])
  })
  test('跨日的要每一天下面都有空位', () => {
    const trip = ev({ id: 'trip', title: '兩行', start_date: '2027-01-11', end_date: '2027-01-13' })
    expect(rows([trip], 3).bars.map((b) => b.rows)).toEqual([2])
    const { bars } = rows([trip, one('x', '2027-01-12', 'x'), one('y', '2027-01-12', 'y')], 3)
    expect(bars.map((b) => b.rows)).toEqual([1, 1, 1])
  })
})

describe('一段字要幾行', () => {
  test('中文一個字一格，放滿就換行', () => {
    expect(linesNeeded('看牙醫', 48, 12)).toBe(1)
    expect(linesNeeded('一二三四', 48, 12)).toBe(1)
    expect(linesNeeded('一二三四五', 48, 12)).toBe(2)
  })
  test('英文整個字一起換行，太長的才切開', () => {
    expect(linesNeeded('Team meeting', 50, 12)).toBe(2)
    expect(linesNeeded('internationalization', 50, 12)).toBe(3)
  })
  test('標點不會放在一行的開頭', () => {
    expect(linesNeeded('一二三四，', 48, 12)).toBe(2)
    expect(linesNeeded('一二三四五六七，八', 48, 12)).toBe(3)
  })
})

describe('下一個行程', () => {
  const list = [ev({ id: 'am', start_time: '09:30', end_time: '10:30' }), ev({ id: 'pm', start_time: '15:00' })]
  test('正在進行的優先，結束後換下一個', () => {
    expect(nextUp(list, { date: '2027-01-04', time: '10:00' })).toMatchObject({ state: 'now', occ: { event: { id: 'am' } } })
    expect(nextUp(list, { date: '2027-01-04', time: '10:30' })).toMatchObject({ state: 'next', occ: { event: { id: 'pm' } } })
  })
  test('沒有結束時間的，開始後一小時內算進行中', () => {
    expect(nextUp(list, { date: '2027-01-04', time: '15:59' })).toMatchObject({ state: 'now', occ: { event: { id: 'pm' } } })
    expect(nextUp(list, { date: '2027-01-04', time: '16:00' })).toBeNull()
  })
  test('有時間的行程優先於今天的全天行程', () => {
    expect(nextUp([ev({ id: 'all' }), ...list], { date: '2027-01-04', time: '08:00' })).toMatchObject({ occ: { event: { id: 'am' } } })
    expect(nextUp([ev({ id: 'all' })], { date: '2027-01-04', time: '08:00' })).toMatchObject({ state: 'now', occ: { event: { id: 'all' } } })
  })
})
