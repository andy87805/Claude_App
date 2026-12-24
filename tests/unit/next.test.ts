import { expect, test } from 'vitest'
import { daysUntil, nextStop } from '@/lib/next'
import { schedule } from '@/lib/schedule'
import { day, stop } from './fixtures'

const at = (h: number, m = 0) => h * 60 + m
const a = stop('a', 'a0', { stayMin: 60, fixedMin: at(9) })
const b = stop('b', 'a1', { stayMin: 60, fixedMin: at(11) })
const today = schedule(day('d1'), [a, b], [])

test('今天：還沒離開的第一站', () => {
  expect(nextStop(today, true, at(9, 30))?.stop.id).toBe('a')
  expect(nextStop(today, true, at(10, 30))?.stop.id).toBe('b')
})

test('今天都走完了，停在最後一站', () => {
  expect(nextStop(today, true, at(13))?.stop.id).toBe('b')
})

test('時間還不知道的站，當作還沒到', () => {
  const unknown = schedule(day('d1'), [a, stop('b', 'a1')], [])
  expect(nextStop(unknown, true, at(23))?.stop.id).toBe('b')
})

test('不是今天就看第一站，沒有地點就沒有', () => {
  expect(nextStop(today, false, at(13))?.stop.id).toBe('a')
  expect(nextStop([], true, 0)).toBeNull()
})

test('還有幾天出發', () => {
  expect(daysUntil('2027-02-10', '2026-12-25')).toBe(47)
  expect(daysUntil('2027-02-10', '2027-02-10')).toBe(0)
})
