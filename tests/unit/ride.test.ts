import { expect, test } from 'vitest'
import { angle, cross, dot, flight, follow, legsOf, nudge, spot, sunAt, tourOf, turn, type V } from '@/lib/globe'
import { EARLY_SKY, moonAge, moonPath, skyAt, TOP } from '@/lib/sky'
import { COUNTRY_ZONES } from '@/lib/countries'
import { SPOTS } from '@/lib/spots'
import { ZONES } from '@/lib/zones'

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

test('網頁一打開先塗的天空，和後來算的一樣', () => {
  for (let h = 0; h < 24; h++) for (const m of [0, 20, 40]) {
    const root = { dataset: {} as Record<string, string>, style: {} as Record<string, string> }
    const bar = { content: '' }
    const Fake = class { getHours() { return h } getMinutes() { return m } }
    new Function('location', 'document', 'Date', EARLY_SKY)({ pathname: '/' }, { documentElement: root, createElement: () => bar, head: { appendChild() {} } }, Fake)
    const { time } = skyAt(at(h, m))
    expect([root.dataset.sky, root.style.background, bar.content]).toEqual([time, TOP[time], TOP[time]])
  }
})

const D = Math.PI / 180
const close = (a: V, b: V) => a.forEach((x, i) => expect(x).toBeCloseTo(b[i]!, 5))

test('太陽在哪裡的正上方：夏至在北回歸線，冬至在南回歸線，台灣中午在台灣這邊', () => {
  expect(Math.asin(sunAt(new Date('2026-06-21T12:00Z'))[1]) / D).toBeCloseTo(23.4, 0)
  expect(Math.asin(sunAt(new Date('2026-12-21T12:00Z'))[1]) / D).toBeCloseTo(-23.4, 0)
  const taipei = spot(25, 121.5)
  expect(dot(sunAt(new Date('2026-12-28T12:00+08:00')), taipei)).toBeGreaterThan(0.6)
  expect(dot(sunAt(new Date('2026-12-28T00:30+08:00')), taipei)).toBeLessThan(-0.6)
})

test('每個可以選的國家都知道在地球哪裡', () => {
  const zones = [...COUNTRY_ZONES.map(([, tz]) => tz), ...ZONES.map(([tz]) => tz)]
  expect(zones.length).toBeGreaterThan(200)
  expect(zones.filter((tz) => !SPOTS[tz])).toEqual([])
})

test('從台灣出發，第一站是下一趟要去的國家；一個國家一站，太近的不重複', () => {
  const lands = (...to: [string?, string?]) => tourOf(...to).map((s) => s.land)
  expect(lands('JP', 'Asia/Tokyo')).toEqual(['TW', 'JP', 'US', 'FR', 'TH', 'AU'])
  expect(lands('GB', 'Europe/London')).toEqual(['TW', 'GB', 'JP', 'US', 'TH', 'AU'])
  expect(lands('CH', 'Europe/Zurich')).toEqual(['TW', 'CH', 'JP', 'US', 'TH', 'AU'])
  // 沒有旅程、台灣旅行、不知道在哪裡：直接環遊世界
  for (const to of [[], ['', ''], ['TW', 'Asia/Taipei'], ['', 'Etc/UTC']] as [string?, string?][]) expect(lands(...to)).toEqual(['TW', 'JP', 'US', 'FR', 'TH', 'AU'])
})

test.each([['JP', 'Asia/Tokyo'], ['HK', 'Asia/Hong_Kong'], ['CL', 'America/Santiago']])('去 %s 的飛行一路連續，每一站都真的飛到，繞一圈回到台灣', (land, tz) => {
  const stops = tourOf(land, tz)
  const legs = legsOf(stops)
  legs.forEach((l, i) => {
    close(flight(legs, l.start).at, stops[i]!.at)
    close(flight(legs, l.land + 0.1).at, stops[(i + 1) % stops.length]!.at)
  })
  let last = flight(legs, 0).at
  for (let t = 0; t < legs.at(-1)!.end + 2; t += 1 / 30) {
    const f = flight(legs, t)
    expect(angle(f.at, last)).toBeLessThan(0.03)
    expect(Math.hypot(...f.at)).toBeCloseTo(1, 5)
    expect(dot(f.at, f.nose)).toBeCloseTo(0, 5)
    last = f.at
  }
})

test('地球跟著飛機轉：飛機一直在上面、機頭朝右；用手指轉也不會變形', () => {
  const f = flight(legsOf(tourOf('JP')), 7)
  const view = follow(f.at, f.nose)
  close(turn(view, f.at), [0, 0.56, Math.sqrt(1 - 0.56 ** 2)])
  close(turn(view, f.nose), [1, 0, 0])
  for (const m of [view, nudge(view, 1.1, -0.4)]) close(cross(m[0], m[1]), m[2])
  // 往右撥，正面的東西往右走
  const front: V = [view[2][0], view[2][1], view[2][2]]
  expect(turn(nudge(view, 0.3, 0), front)[0]).toBeGreaterThan(0.2)
  expect(turn(nudge(view, 0, 0.3), front)[1]).toBeLessThan(-0.2)
})
