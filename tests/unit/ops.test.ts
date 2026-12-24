import { applyOp, dayStops } from '@/lib/ops'
import type { Op, Snapshot } from '@/lib/types'
import { snapshot, stop } from './fixtures'

const find = (s: Snapshot, id: string) => s.stops.find((x) => x.id === id)
const { deleted: _, ...fresh } = stop('n', 'a05')

const cases: [Op, (s: Snapshot) => void][] = [
  [{ t: 'stop.add', stop: fresh }, (s) => expect(dayStops(s, 'd1').map((x) => x.id)).toEqual(['a', 'n', 'b'])],
  [{ t: 'stop.add', stop: fresh, at: { lat: 25, lon: 121, pinned: false } }, (s) => expect(find(s, 'n')).toMatchObject({ lat: 25, lon: 121, pinned: false })],
  [
    { t: 'stop.update', id: 'a', patch: { note: '帶傘', fixedMin: 600 } },
    (s) => expect(find(s, 'a')).toEqual(stop('a', 'a0', { note: '帶傘', fixedMin: 600 })),
  ],
  [
    { t: 'stop.move', id: 'a', dayId: 'd2', rank: 'a7' },
    (s) => expect([dayStops(s, 'd1'), dayStops(s, 'd2')].map((l) => l.map((x) => x.id))).toEqual([['b'], ['a']]),
  ],
  [{ t: 'stop.remove', id: 'a' }, (s) => expect(dayStops(s, 'd1').map((x) => x.id)).toEqual(['b'])],
  [{ t: 'stop.restore', id: 'x' }, (s) => expect(dayStops(s, 'd1').map((x) => x.id)).toEqual(['a', 'b', 'x'])],
  [
    { t: 'day.update', id: 'd2', patch: { city: '台南', mode: 'transit' } },
    (s) => expect(s.days[1]).toMatchObject({ city: '台南', mode: 'transit', startMin: 540 }),
  ],
  [
    { t: 'leg.set', fromStop: 'a', toStop: 'b', mode: 'walk', minutes: 5 },
    (s) => expect(s.legs).toEqual([{ fromStop: 'a', toStop: 'b', mode: 'walk', minutes: 5 }]),
  ],
]

test.each(cases)('applyOp $t：結果正確且原物件不變', (op, check) => {
  const before = snapshot()
  const copy = structuredClone(before)
  check(applyOp(before, op))
  expect(before).toEqual(copy)
})

test.each<Op>([
  { t: 'stop.update', id: 'x', patch: { note: '?' } },
  { t: 'stop.move', id: 'x', dayId: 'd2', rank: 'a7' },
  { t: 'stop.remove', id: 'x' },
  { t: 'stop.move', id: '不存在', dayId: 'd2', rank: 'a7' },
  { t: 'leg.set', fromStop: 'a', toStop: 'x', mode: 'walk', minutes: 5 },
  { t: 'day.update', id: '不存在', patch: { city: '台南' } },
  { t: 'stop.add', stop: { ...fresh, id: 'a' } },
])('對已刪除或不存在的對象沒有作用：$t', (op) => {
  const s = snapshot()
  expect(applyOp(s, op)).toEqual(s)
})

test('鍵相同時，用 id 決定順序', () => {
  const s = snapshot({ stops: [stop('c', 'a1'), stop('a', 'a1'), stop('B', 'a1')] })
  expect(dayStops(s, 'd1').map((x) => x.id)).toEqual(['B', 'a', 'c'])
})

test('改旅程：名稱、日期、時區馬上看到，每天的內容等伺服器排好', () => {
  const s = snapshot()
  const next = applyOp(s, { t: 'trip.update', patch: { name: '東京五天', tz: 'Asia/Tokyo', startDate: '2027-03-01', endDate: '2027-03-02' }, keep: 'order', was: s.trip })
  expect(next).toEqual({ ...s, trip: { ...s.trip, name: '東京五天', tz: 'Asia/Tokyo', startDate: '2027-03-01', endDate: '2027-03-02' } })
})

test('改名後位置清掉重找；名稱沒變就留著', () => {
  const s = snapshot({ stops: [stop('a', 'a0', { lat: 23, lon: 120, pinned: true })] })
  const at = (patch: object) => {
    const { lat, pinned } = applyOp(s, { t: 'stop.update', id: 'a', patch }).stops[0]!
    return [lat, pinned]
  }
  expect([at({ name: '別的地方' }), at({ name: 'a', note: '帶傘' })]).toEqual([[null, false], [23, true]])
})
