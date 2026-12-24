import { expect, test } from 'vitest'
import { road, travelText } from '@/lib/road'
import { schedule } from '@/lib/schedule'
import type { Leg } from '@/lib/types'
import { day, stop } from './fixtures'

test('一站也畫得出來', () => {
  const { points, path, height } = road(1)
  expect(points).toHaveLength(1)
  expect(path).not.toMatch(/NaN|undefined/)
  expect(height).toBeGreaterThan(0)
})

test('每排 4 站，第二排往回走', () => {
  const { points } = road(6)
  expect(points[4]![0]).toBe(points[3]![0])
  expect(points[4]![1]).toBeGreaterThan(points[3]![1])
  expect(points[5]![0]).toBeLessThan(points[4]![0])
})

test('15 站不會疊在一起，也不會跑出去', () => {
  const { width, height, points } = road(15)
  points.forEach(([x, y], i) => {
    expect(x > 27 && x < width - 27 && y > 27 && y < height).toBe(true)
    for (const [x2, y2] of points.slice(i + 1)) expect(Math.hypot(x - x2, y - y2)).toBeGreaterThanOrEqual(60)
  })
})

test('路上一共多久', () => {
  const stops = [stop('a', 'a0'), stop('b', 'a1'), stop('c', 'a2')]
  const leg = (fromStop: string, toStop: string, minutes: number | null): Leg => ({ fromStop, toStop, mode: 'drive', minutes })
  const say = (legs: Leg[], n = 3) => travelText(schedule(day('d1'), stops.slice(0, n), legs))
  expect(say([leg('a', 'b', 50), leg('b', 'c', 30)])).toBe('路上 1 小時 20 分')
  expect(say([leg('a', 'b', null)])).toBe('還有 2 段沒填時間')
  expect(say([], 1)).toBe('')
})
