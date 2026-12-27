import { applyOp } from '@/lib/ops'
import type { Snapshot, Stay, Wish } from '@/lib/types'
import { nearDays, wishesLeft } from '@/lib/wishes'
import { day, snapshot, stop } from './fixtures'

const wish = (id: string, more: Partial<Wish> = {}): Wish => ({ id, name: id, memberId: 'm2', lat: null, lon: null, pinned: false, stopId: null, likes: [], ...more })
const stay = (nights: number): Stay => ({ nights, outMin: null, meals: null, paid: null, site: '', booker: null, alt: '' })
const hotel = (id: string, dayId: string, nights: number, lat: number | null) => stop(id, 'a0', { dayId, kind: 'stay', stay: stay(nights), lat, lon: lat === null ? null : 138 })
/** 2/10～2/14：前兩晚在南邊的飯店，再兩晚在北邊的飯店 */
const trip = (more: Partial<Snapshot> = {}) => snapshot({
  days: ['10', '11', '12', '13', '14'].map((d) => day(`d${d}`, { date: `2027-02-${d}` })),
  stops: [hotel('南', 'd10', 2, 35), hotel('北', 'd12', 2, 37), stop('寺', 'a1', { dayId: 'd13' })], ...more,
})

test('加、按愛心、取消、拿掉，馬上反映；重複的不會變兩份', () => {
  const add = { t: 'wish.add', id: 'w', name: '淺草寺', at: { lat: 1, lon: 2, pinned: true } } as const
  let s = applyOp(applyOp(snapshot(), add), add) // 舊的快取沒有 wishes
  expect(s.wishes).toEqual([{ id: 'w', name: '淺草寺', memberId: 'm1', lat: 1, lon: 2, pinned: true, stopId: null, likes: ['m1'] }])
  s = applyOp(s, { t: 'wish.like', id: 'w', on: true })
  expect(s.wishes![0]!.likes).toEqual(['m1'])
  s = applyOp(s, { t: 'wish.like', id: 'w', on: false })
  expect(s.wishes![0]!.likes).toEqual([])
  expect(applyOp(s, { t: 'wish.remove', id: 'w' }).wishes).toEqual([])
})

test('愛心多的在前，一樣多照加入順序；排好的不列，地點刪掉就回來', () => {
  const s = snapshot({ wishes: [wish('一', { likes: ['m1'] }), wish('二', { likes: ['m1', 'm2'] }), wish('三', { likes: ['m2'] }), wish('排好了', { stopId: 'a' }), wish('又刪掉', { stopId: 'x' }), wish('不見了', { stopId: 'zzz' })] })
  expect(wishesLeft(s).map((w) => w.name)).toEqual(['二', '一', '三', '又刪掉', '不見了'])
  expect(wishesLeft(snapshot())).toEqual([])
})

test('離當晚住宿近的日子在前，最近的都標出來；最後一天看前一晚的住宿', () => {
  const rows = nearDays(trip(), wish('w', { lat: 36.9, lon: 138 }), '2026-12-27')
  expect(rows.map((r) => [r.day.id, r.stay?.name, r.km === null ? null : Math.round(r.km), r.best])).toEqual([
    ['d12', '北', 11, true], ['d13', '北', 11, true], ['d14', '北', 11, true], ['d10', '南', 211, false], ['d11', '南', 211, false],
  ])
  expect(rows[1]).toMatchObject({ index: 3, stops: [{ name: '寺' }] })
})

test('沒有位置就照日期排，也不標；旅行中不列過去的日子，結束後全部列出', () => {
  const ids = (w: Wish, today: string, s = trip()) => nearDays(s, w, today).map((r) => r.day.id)
  expect(ids(wish('w'), '2026-12-27')).toEqual(['d10', 'd11', 'd12', 'd13', 'd14'])
  expect(nearDays(trip(), wish('w'), '2026-12-27').some((r) => r.best)).toBe(false)
  expect(ids(wish('w', { lat: 35, lon: 138 }), '2027-02-11')).toEqual(['d11', 'd12', 'd13', 'd14'])
  expect(ids(wish('w'), '2027-03-01')).toHaveLength(5)
  // 只有一間飯店有位置：算得出距離的在前
  expect(ids(wish('w', { lat: 35, lon: 138 }), '2026-12-27', trip({ stops: [hotel('南', 'd10', 2, null), hotel('北', 'd12', 2, 37)] }))).toEqual(['d12', 'd13', 'd14', 'd10', 'd11'])
})
