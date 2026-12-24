import { expect, test } from 'vitest'
import { applyOp } from '@/lib/ops'
import { COMMON, isRainGear, packIcon, packOf } from '@/lib/pack'
import type { PackItem, Snapshot } from '@/lib/types'
import { snapshot } from './fixtures'

const item = (id: string, more: Partial<PackItem> = {}): PackItem => ({ id, memberId: 'm1', name: id, done: false, ...more })
const mine = (s: Snapshot) => packOf(s, 'm1').map((p) => [p.name, p.done])

test('加、勾、刪自己的東西，不影響家人的', () => {
  let s = snapshot({ packs: [item('證件'), item('傘', { memberId: 'm2' })] })
  s = applyOp(s, { t: 'pack.add', id: 'x', name: '帽子' })
  s = applyOp(s, { t: 'pack.set', id: 'x', done: true })
  s = applyOp(s, { t: 'pack.remove', id: '證件' })
  expect(mine(s)).toEqual([['帽子', true]])
  expect(packOf(s, 'm2')).toHaveLength(1)
})

test('舊快取沒有打包清單，也不會壞', () => {
  const old = snapshot()
  expect(packOf(old, 'm1')).toEqual([])
  expect(mine(applyOp(old, { t: 'pack.set', id: 'x', done: true }))).toEqual([])
  expect(mine(applyOp(old, { t: 'pack.add', id: 'x', name: '帽子' }))).toEqual([['帽子', false]])
})

test('伺服器已經有的東西不會重複', () => {
  const s = snapshot({ packs: [item('x')] })
  expect(applyOp(s, { t: 'pack.add', id: 'x', name: 'x' })).toBe(s)
})

test.each([
  ['手機充電器', 'charger'], ['護照', 'passport'], ['摺疊傘', 'umbrella'], ['防曬乳', 'sunscreen'], ['牙刷', 'toothbrush'],
  ['外套', 'jacket'], ['換洗衣物', 'clothes'], ['感冒藥', 'medicine'], ['行動電源', 'battery'], ['神奇小物', 'box'],
])('%s 的圖示是 %s', (name, icon) => {
  expect(packIcon(name)).toBe(icon)
})

test('常帶的東西都有自己的圖示，雨具認得出來', () => {
  expect(COMMON.filter((n) => packIcon(n) === 'box')).toEqual([])
  expect(COMMON.filter(isRainGear)).toEqual(['雨傘'])
  expect(isRainGear('雨衣')).toBe(true)
})
