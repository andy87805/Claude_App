import { expect, test } from 'vitest'
import { LANDMARKS } from '@/art/landmarks'
import { ZONES } from '@/lib/zones'

test('每個可以選的國家都有自己的背景，三個代表物', () => {
  expect(Object.keys(LANDMARKS).sort()).toEqual(ZONES.map(([zone]) => zone).sort())
  expect(new Set(Object.values(LANDMARKS).map((l) => l.sky)).size).toBe(ZONES.length)
  for (const { art } of Object.values(LANDMARKS)) expect(art).toHaveLength(3)
})
