import { cuts } from '@/lib/shots'

test('一般照片不切；很長的截圖切成幾段，前後重疊，從頭到尾都有', () => {
  expect(cuts(1600, 1200, 8)).toEqual([{ y: 0, h: 1200 }])
  expect(cuts(1000, 1300, 8)).toHaveLength(1)
  for (const [w, h, most] of [[1179, 2556, 2], [1179, 9000, 8], [800, 30_000, 4]] as const) {
    const parts = cuts(w, h, most)
    expect(parts.length).toBeGreaterThan(1)
    expect(parts.length).toBeLessThanOrEqual(most)
    expect(parts[0]!.y).toBe(0)
    expect(parts.at(-1)!.y + parts.at(-1)!.h).toBe(h)
    for (const [i, p] of parts.entries()) if (i) expect(parts[i - 1]!.y + parts[i - 1]!.h - p.y).toBeGreaterThan(40)
  }
  expect(cuts(1179, 9000, 1)).toEqual([{ y: 0, h: 9000 }])
})
