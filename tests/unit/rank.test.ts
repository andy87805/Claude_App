import { rankAt, rankBetween } from '@/lib/rank'
import { stop } from './fixtures'

test('連續插在同一處 200 次，順序仍正確且長度小於 200', () => {
  const first = rankBetween(null, null)
  let hi = rankBetween(first, null)
  for (let i = 0; i < 200; i++) {
    const k = rankBetween(first, hi)
    expect(k > first && k < hi).toBe(true)
    hi = k
  }
  expect(hi.length).toBeLessThan(200)
})

test('一直加在最後 200 次，順序正確', () => {
  let last = rankBetween(null, null)
  for (let i = 0; i < 200; i++) {
    const k = rankBetween(last, null)
    expect(k > last).toBe(true)
    last = k
  }
  expect(last.length).toBeLessThan(40)
})

test('同一處產生 50 個鍵，至少 35 個不同', () => {
  expect(new Set(Array.from({ length: 50 }, () => rankBetween('a1', 'a2'))).size).toBeGreaterThanOrEqual(35)
})

test('rankAt 可以插在最前、中間、最後和空的一天', () => {
  const s = [stop('a', 'a1'), stop('b', 'a2')]
  expect(rankAt(s, 0) < 'a1').toBe(true)
  const mid = rankAt(s, 1)
  expect(mid > 'a1' && mid < 'a2').toBe(true)
  expect(rankAt(s, 2) > 'a2').toBe(true)
  expect(rankAt([], 0)).toBeTruthy()
})

test('前後鍵相同時，rankAt 仍能產生可用的鍵', () => {
  const s = [stop('a', 'a1'), stop('b', 'a1'), stop('c', 'a2')]
  const r = rankAt(s, 1)
  expect(r > 'a1' && r < 'a2').toBe(true)
})
