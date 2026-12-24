import { clock, schedule } from '@/lib/schedule'
import type { Leg } from '@/lib/types'
import { day, stop } from './fixtures'

const leg = (fromStop: string, toStop: string, minutes: number | null): Leg => ({ fromStop, toStop, mode: 'drive', minutes })
const times = (...args: Parameters<typeof schedule>) => schedule(...args).map((t) => [clock(t.arrive), clock(t.leave), t.lateBy])

const [a, b, c] = [stop('a', 'a0', { stayMin: 30 }), stop('b', 'a1', { stayMin: 60 }), stop('c', 'a2', { stayMin: 45 })]
const start = day('d1', { startMin: 570 })

test('09:30 出發，停 30 分，路上 20 分 → 10:20 到第二站', () => {
  expect(times(start, [a, b], [leg('a', 'b', 20)])).toEqual([
    ['09:30', '10:00', 0],
    ['10:20', '11:20', 0],
  ])
})

test('缺少路段時間：後面顯示 —，固定 18:00 的站之後恢復推算', () => {
  const dinner = { ...b, fixedMin: 1080 }
  expect(times(start, [a, c, dinner, stop('e', 'a3')], [leg('a', 'c', null), leg('b', 'e', 15)])).toEqual([
    ['09:30', '10:00', 0],
    ['—', '—', 0],
    ['18:00', '19:00', 0],
    ['19:15', '20:15', 0],
  ])
})

test('比固定時間早到，就等到固定時間', () => {
  expect(times(start, [a, { ...b, fixedMin: 660 }], [leg('a', 'b', 20)])[1]).toEqual(['11:00', '12:00', 0])
})

test('應該 18:00 到卻 18:25 才到：lateBy 25，之後從 18:25 推算', () => {
  const late = day('d1', { startMin: 1055 }) // 17:35
  expect(times(late, [a, { ...b, fixedMin: 1080 }, c], [leg('a', 'b', 20), leg('b', 'c', 10)])).toEqual([
    ['17:35', '18:05', 0],
    ['18:25', '19:25', 25],
    ['19:35', '20:20', 0],
  ])
})

test('半夜的固定時間算隔天，不會顯示晚到 23 小時', () => {
  const night = day('d1', { startMin: 1380 }) // 23:00
  expect(times(night, [a, { ...b, fixedMin: 30 }], [leg('a', 'b', 20)])[1]).toEqual(['次日 00:30', '次日 01:30', 0])
})

test('每站帶著從上一站過來的路段，換順序後不會拿錯', () => {
  const legs = [leg('a', 'b', 20)]
  expect(schedule(start, [a, b], legs).map((t) => t.leg)).toEqual([null, legs[0]])
  expect(schedule(start, [b, a], legs).map((t) => t.leg)).toEqual([null, null])
  expect(schedule(start, [], legs)).toEqual([])
})

test('clock', () => {
  expect([clock(545), clock(0), clock(1440 + 20), clock(2880 + 5), clock(null)]).toEqual(['09:05', '00:00', '次日 00:20', '第 3 天 00:05', '—'])
})
