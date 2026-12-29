import { readiness } from '@/lib/ready'
import type { Stay, Stop } from '@/lib/types'
import { day, snapshot, stop } from './fixtures'

const stay = (nights: number, paid: boolean | null): Stay => ({ nights, outMin: null, meals: null, paid, site: '', booker: null, alt: '' })
const hotel = (id: string, dayId: string, nights: number, paid: boolean | null, more: Partial<Stop> = {}) => stop(id, 'a0', { dayId, kind: 'stay', stay: stay(nights, paid), ...more })
const days = ['10', '11', '12', '13'].map((d) => day(`d${d}`, { date: `2027-02-${d}` }))
const spot = { lat: 23, lon: 120 }
const all = (...stops: Stop[]) => readiness(snapshot({ days, stops })).map((c) => [c.id, c.text, c.items.map((i) => i.label)])

test('列出還缺的：沒位置、付款沒確認、沒住宿的晚上、沒行程的日子', () => {
  expect(all(
    hotel('南', 'd10', 2, null), stop('古堡', 'a1', { dayId: 'd10' }), stop('火車', 'a1', { dayId: 'd11', kind: 'ride' }), stop('刪掉的', 'a1', { dayId: 'd12', deleted: true }),
  )).toEqual([
    ['place', '2 個地方沒有地圖位置', ['南', '古堡']],
    ['pay', '1 間住宿的付款還沒確認', ['南']],
    ['sleep', '1 個晚上還沒有住宿', ['2/12']],
    ['empty', '2 天還沒排行程', ['2/12', '2/13']],
  ])
})

test('都有了就是空的；只有住宿沒位置時說清楚是住宿', () => {
  const full = days.map((d) => stop(`s${d.id}`, 'a1', { dayId: d.id, ...spot }))
  expect(all(hotel('南', 'd10', 3, true, spot), ...full)).toEqual([])
  expect(all(hotel('南', 'd10', 3, true), ...full)).toEqual([['place', '1 間住宿沒有地圖位置', ['南']]])
})
