import type { Snapshot, Stay } from '@/lib/types'
import { whereabouts } from '@/lib/where'
import { day, snapshot, stop } from './fixtures'

const stay = (nights: number): Stay => ({ nights, outMin: null, meals: null, paid: null, site: '', booker: null, alt: '' })
const days = (...cities: string[]) => cities.map((city, i) => day(`d${i + 1}`, { city, date: `2027-02-1${i}` }))
const bed = (name: string, dayId: string, nights: number, at: { lat: number; lon: number } | null, more = {}) =>
  stop(name, 'a', { kind: 'stay', dayId, stay: stay(nights), lat: at?.lat ?? null, lon: at?.lon ?? null, ...more })
const A = { lat: 35.7, lon: 139.8 }
const B = { lat: 36.6, lon: 138.2 }
const trip = (list: Snapshot['days'], ...stops: Snapshot['stops']) => whereabouts(snapshot({ days: list, stops })).map(({ by, city, spot }) => [by, city ?? spot?.name ?? null])

test('沒填城市就跟著當晚的住宿；換住宿那天看新的，最後一天看昨晚的', () => {
  expect(trip(days('', '', '', ''), bed('甲旅館', 'd1', 2, A), bed('乙旅館', 'd3', 1, B))).toEqual([
    ['stay', '甲旅館'], ['stay', '甲旅館'], ['stay', '乙旅館'], ['last', '乙旅館'],
  ])
})

test('自己填的城市優先，而且只管那一天；住宿比沿用的城市優先', () => {
  expect(trip(days('台南', '', '高雄'), bed('甲旅館', 'd1', 2, A))).toEqual([['city', '台南'], ['stay', '甲旅館'], ['city', '高雄']])
})

test('住宿沒有位置、已刪除，或那晚沒有住宿：沿用前一天', () => {
  expect(trip(days('', '台南', ''), bed('甲旅館', 'd1', 2, null), bed('乙旅館', 'd3', 1, A, { deleted: true }))).toEqual([['none', null], ['city', '台南'], ['before', '台南']])
  expect(trip(days('', '', ''), bed('甲旅館', 'd1', 1, A))).toEqual([['stay', '甲旅館'], ['last', '甲旅館'], ['before', '甲旅館']])
})

test('同一家飯店的每一天用同一個 key，才不會重複查', () => {
  const keys = whereabouts(snapshot({ days: days('', '', ''), stops: [bed('甲旅館', 'd1', 2, A)] })).map((w) => w.key)
  expect(new Set(keys).size).toBe(1)
})
