import { expect, test } from 'vitest'
import { travelText } from '@/lib/road'
import { schedule } from '@/lib/schedule'
import type { Leg } from '@/lib/types'
import { day, stop } from './fixtures'

test('路上一共多久', () => {
  const stops = [stop('a', 'a0'), stop('b', 'a1'), stop('c', 'a2')]
  const leg = (fromStop: string, toStop: string, minutes: number | null): Leg => ({ fromStop, toStop, mode: 'drive', minutes })
  const say = (legs: Leg[], n = 3) => travelText(schedule(day('d1'), stops.slice(0, n), legs))
  expect(say([leg('a', 'b', 50), leg('b', 'c', 30)])).toBe('路上 1 小時 20 分')
  expect(say([leg('a', 'b', null)])).toBe('還有 2 段沒填時間')
  expect(say([], 1)).toBe('')
})
