import { expand, layoutWeek, linesNeeded, nextUp, type CalEvent } from '@/lib/events'

const ev = (o: Partial<CalEvent>): CalEvent => ({
  id: 'a', title: '測試', start_date: '2027-01-04', end_date: '2027-01-04', start_time: null, end_time: null,
  category: 'other', note: '', repeat: null, repeat_until: null, skips: [], ...o,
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
  const rows = (list: CalEvent[], max: number) => layoutWeek(expand(list, week, '2027-01-16'), week, max, want)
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
