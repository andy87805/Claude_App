import { expect, test } from 'vitest'
import { busOf, WINDOW } from '@/components/home/bus'
import { bounce, seat } from '@/lib/bounce'
import { moonAge, moonPath, skyAt } from '@/lib/sky'

const at = (h: number, m = 0) => new Date(2026, 11, 28, h, m)

test.each([[0, 'night'], [4, 'night'], [5, 'dawn'], [6, 'dawn'], [7, 'day'], [15, 'day'], [17, 'dusk'], [19, 'night'], [23, 'night']])('%i 點的天空是 %s', (h, time) =>
  expect(skyAt(at(h)).time).toBe(time))

test('太陽和月亮由左往右走，中間最高，整天都在畫面裡', () => {
  expect(skyAt(at(9)).x).toBeLessThan(skyAt(at(15)).x)
  expect(skyAt(at(12)).y).toBeGreaterThan(skyAt(at(8)).y)
  expect(skyAt(at(20)).x).toBeLessThan(skyAt(at(4)).x)
  expect(skyAt(at(0)).y).toBeCloseTo(1)
  for (let h = 0; h < 24; h++) {
    const { x, y } = skyAt(at(h, 40))
    expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThanOrEqual(1)
    expect(y).toBeGreaterThanOrEqual(0); expect(y).toBeLessThanOrEqual(1)
  }
})

test('月亮的圓缺和真的一樣', () => {
  // 2026-08-28 月偏食（滿月）、2026-08-12 日全食（新月）
  expect(moonAge(new Date('2026-08-28T04:18Z'))).toBeCloseTo(0.5, 1)
  const dark = moonAge(new Date('2026-08-12T17:37Z'))
  expect(Math.min(dark, 1 - dark)).toBeLessThan(0.03)
  // 上弦亮右邊（先畫右半圈），下弦亮左邊
  expect(moonPath(0.25, 10)).toContain('A10 10 0 0 1 0 10')
  expect(moonPath(0.75, 10)).toContain('A10 10 0 0 0 0 10')
})

test('座位的彈簧：頂一下會彈起來再停好；卡頓很久、連續亂頂都不會飛出窗外', () => {
  const s = seat(3)
  s.v = -200
  bounce(s, 0, 1 / 60)
  expect(s.at).toBeLessThan(-1)
  for (let i = 0; i < 240; i++) bounce(s, 0, 1 / 60)
  expect(Math.abs(s.at)).toBeLessThan(0.05)
  for (let i = 0; i < 300; i++) {
    bounce(s, i % 2 ? 9000 : -9000, i % 7 ? 1 / 60 : 5)
    expect(Math.abs(s.at)).toBeLessThanOrEqual(12)
  }
})

test.each([[0, 1, 4], [3, 1, 4], [5, 1, 5], [6, 2, 4], [9, 2, 5], [12, 2, 6]])('%i 位家人的巴士：%i 層、每層 %i 個窗戶，不疊在一起', (n, rows, cols) => {
  const bus = busOf(n)
  expect(bus.windows).toHaveLength(rows * cols)
  expect(bus.windows.length).toBeGreaterThanOrEqual(n)
  for (const [i, a] of bus.windows.entries()) {
    expect(a.x - WINDOW / 2).toBeGreaterThan(bus.left)
    for (const b of bus.windows.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(WINDOW + 2)
  }
})
