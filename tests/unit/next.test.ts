import { expect, test } from 'vitest'
import { canStamp, daysUntil, nextStop } from '@/lib/next'
import { schedule } from '@/lib/schedule'
import { day, stop } from './fixtures'

const next = (...stamped: (boolean | undefined)[]) =>
  nextStop(schedule(day('d1'), stamped.map((s, i) => stop(`${i + 1}`, `a${i}`, { stamped: s })), []))?.stop.id ?? null

test('下一站是第一個還沒蓋章的', () => {
  expect(next(false, false, false)).toBe('1')
  expect(next(true, false, false)).toBe('2')
  expect(next(true, false, true)).toBe('2')
  expect(next(undefined, false)).toBe('1')
})

test('都蓋完了，或這天沒有地點，就沒有下一站', () => {
  expect(next(true, true)).toBeNull()
  expect(next()).toBeNull()
})

test('今天和之前的日子可以蓋章，還沒到的不行', () => {
  expect(['2027-02-09', '2027-02-10', '2027-02-11'].map((d) => canStamp(d, '2027-02-10'))).toEqual([true, true, false])
})

test('還有幾天出發', () => {
  expect(daysUntil('2027-02-10', '2026-12-25')).toBe(47)
  expect(daysUntil('2027-02-10', '2027-02-10')).toBe(0)
})
