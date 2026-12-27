import { expect, test } from 'vitest'
import { cells, dayTitle, news } from '@/lib/board'
import type { Change, Day, Op } from '@/lib/types'
import { snapshot } from './fixtures'

test('字數不夠補空白，太長最後一格是「…」', () => {
  expect(cells('府城到安平', 7, 10)).toEqual(['府', '城', '到', '安', '平', ' ', ' '])
  const long = cells('一二三四五六七八九十甲', 7, 10)
  expect(long).toHaveLength(10)
  expect(long.at(-1)).toBe('…')
  expect(cells('一二三四五六七八九十', 7, 10).at(-1)).toBe('十')
})

test('表情符號不會被切壞', () => {
  expect(cells('👨‍👩‍👧去玩', 3, 10)[0]).toBe('👨‍👩‍👧')
})

test('當天的標題：標題 → 城市 → 第幾天', () => {
  const day = (title: string, city: string) => ({ title, city }) as Day
  expect(dayTitle(day('府城到安平', '台南'), 0)).toBe('府城到安平')
  expect(dayTitle(day('', '台南'), 1)).toBe('第 2 天 台南')
  expect(dayTitle(day('', ''), 2)).toBe('第 3 天')
})

test('家人改了什麼，寫成看板放得下的短句', () => {
  const view = snapshot()
  const [first, second] = view.days as [Day, Day]
  const say = (op: Op, more: Partial<Change> = {}) => news({ memberName: '乙', label: '安平古堡', sameDay: true, undoOf: null, ...more, op } as Change, view)
  expect(say({ t: 'stop.add', stop: {} as never })).toBe('乙加了安平古堡')
  expect(say({ t: 'stop.move', id: 'x', dayId: first.id, rank: 'a0' })).toBe('乙移動安平古堡')
  expect(say({ t: 'stop.move', id: 'x', dayId: second.id, rank: 'a0' }, { sameDay: false })).toBe('乙把安平古堡移到第2天')
  expect(say({ t: 'stop.move', id: 'x', dayId: second.id, rank: 'a0' }, { sameDay: false, label: '國立海洋生物博物館' })).toBe('乙移動國立海洋生物博物館')
  expect(say({ t: 'stop.remove', id: 'x' })).toBe('乙刪了安平古堡')
  expect(say({ t: 'stop.restore', id: 'x' })).toBe('乙救回安平古堡')
  expect(say({ t: 'stop.update', id: 'x', patch: { stayMin: 90 } })).toBe('乙改了安平古堡')
  expect(say({ t: 'stop.update', id: 'x', patch: { stamped: true } })).toBe('乙蓋章安平古堡')
  expect(say({ t: 'day.update', id: second.id, patch: { city: '台南' } }, { label: second.date })).toBe('乙改了第2天')
  expect(say({ t: 'leg.set', fromStop: 'a', toStop: 'b', mode: 'walk', minutes: 5 })).toBe('乙改了路上時間')
  expect(say({ t: 'stop.remove', id: 'x' }, { undoOf: 'c1' })).toBe('乙復原了修改')
  expect(say({ t: 'trip.update', patch: { name: '東京五天' } })).toBe('乙改了旅程名稱')
  expect(say({ t: 'trip.update', patch: { startDate: '2027-02-11', endDate: '2027-02-13' } })).toBe('乙改了日期')
  expect(say({ t: 'trip.update', patch: { tz: 'Asia/Tokyo' } })).toBe('乙改了時區')
  expect(say({ t: 'trip.update', patch: { place: '群馬', tz: 'Asia/Tokyo' } })).toBe('乙改了目的地')
  expect(say({ t: 'trip.update', patch: { name: '東京', tz: 'Asia/Tokyo' } })).toBe('乙改了旅程設定')
  // 那一天後來被拿掉了
  expect(say({ t: 'day.update', id: '不在了', patch: { city: '台南' } })).toBe('乙改了行程')
  expect(say({ t: 'stop.move', id: 'x', dayId: '不在了', rank: 'a0' }, { sameDay: false })).toBe('乙移動安平古堡')
})
